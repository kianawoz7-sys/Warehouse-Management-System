import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

type Row = Record<string, unknown>;

function rowMap(rows: Row[]) {
  return new Map(rows.map((row) => [String(row.id), row]));
}

function balanceKey(productId: unknown, locationId: unknown, batchNo: unknown, serialNo: unknown) {
  return [productId, locationId, batchNo || "", serialNo || ""].map(String).join(":");
}

function personLabel(profile: Row | undefined, timestamp: unknown, emptyLabel: string) {
  if (!timestamp) return emptyLabel;
  return String(profile?.full_name ?? "Pengguna tidak ditemukan");
}

export async function loadAdjustmentDetailData(
  supabase: SupabaseClient<Database>,
  record: Row,
  adjustmentId: string,
) {
  const [warehouseResult, itemsResult, approvalResult] = await Promise.all([
    supabase.from("warehouses").select("id,code,name").eq("id", String(record.warehouse_id)).maybeSingle(),
    supabase
      .from("stock_adjustment_items")
      .select("id,product_id,location_id,system_quantity,adjustment_quantity,final_quantity,batch_no,serial_no,expiry_date,reason")
      .eq("stock_adjustment_id", adjustmentId)
      .order("created_at"),
    supabase
      .from("approval_requests")
      .select("id,status,requested_by,assigned_approver_id,requested_at,decided_at,request_notes,decision_notes")
      .eq("reference_type", "stock_adjustment")
      .eq("reference_id", adjustmentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const firstError = warehouseResult.error ?? itemsResult.error ?? approvalResult.error;
  if (firstError) throw firstError;

  const itemRows = (itemsResult.data ?? []) as unknown as Row[];
  const productIds = [...new Set(itemRows.map((item) => String(item.product_id)).filter(Boolean))];
  const locationIds = [...new Set(itemRows.map((item) => String(item.location_id)).filter(Boolean))];
  const approval = approvalResult.data as unknown as Row | null;
  const profileIds = [...new Set([
    record.requested_by,
    record.approved_by,
    approval?.requested_by,
    approval?.assigned_approver_id,
  ].filter(Boolean).map(String))];
  const [productsResult, locationsResult, profilesResult, balancesResult] = await Promise.all([
    productIds.length ? supabase.from("products").select("id,sku,name").in("id", productIds) : Promise.resolve({ data: [] as Row[], error: null }),
    locationIds.length ? supabase.from("warehouse_locations").select("id,code,name,warehouse_id").in("id", locationIds) : Promise.resolve({ data: [] as Row[], error: null }),
    profileIds.length ? supabase.from("profiles").select("id,full_name").in("id", profileIds) : Promise.resolve({ data: [] as Row[], error: null }),
    productIds.length && locationIds.length
      ? supabase.from("inventory_balances").select("id,product_id,location_id,batch_no,serial_no,quantity_on_hand,quantity_reserved,quantity_available,quantity_damaged,quantity_quarantine").in("product_id", productIds).in("location_id", locationIds)
      : Promise.resolve({ data: [] as Row[], error: null }),
  ]);
  const relatedError = productsResult.error ?? locationsResult.error ?? profilesResult.error ?? balancesResult.error;
  if (relatedError) throw relatedError;

  const warehouse = (warehouseResult.data ?? {}) as unknown as Row;
  const products = rowMap((productsResult.data ?? []) as unknown as Row[]);
  const locations = rowMap((locationsResult.data ?? []) as unknown as Row[]);
  const profiles = rowMap((profilesResult.data ?? []) as unknown as Row[]);
  const balances = new Map(((balancesResult.data ?? []) as unknown as Row[]).map((balance) => [balanceKey(balance.product_id, balance.location_id, balance.batch_no, balance.serial_no), balance]));
  const integrityValid = itemRows.length > 0 && itemRows.every((item) => locations.get(String(item.location_id))?.warehouse_id === record.warehouse_id);

  const items = itemRows.map((item) => {
    const product = products.get(String(item.product_id));
    const location = locations.get(String(item.location_id));
    const balance = balances.get(balanceKey(item.product_id, item.location_id, item.batch_no, item.serial_no));
    return {
      id: String(item.id),
      sku: String(product?.sku ?? "-"),
      product_name: String(product?.name ?? "Produk tidak ditemukan"),
      location_code: String(location?.code ?? "-"),
      location_name: String(location?.name ?? "Lokasi tidak ditemukan"),
      location_warehouse_id: String(location?.warehouse_id ?? ""),
      system_quantity: Number(item.system_quantity ?? 0),
      adjustment_quantity: Number(item.adjustment_quantity ?? 0),
      final_quantity: Number(item.final_quantity ?? 0),
      quantity_on_hand: Number(balance?.quantity_on_hand ?? 0),
      quantity_reserved: Number(balance?.quantity_reserved ?? 0),
      quantity_available: Number(balance?.quantity_available ?? (Number(balance?.quantity_on_hand ?? 0) - Number(balance?.quantity_reserved ?? 0))),
      quantity_damaged: Number(balance?.quantity_damaged ?? 0),
      reason: item.reason ? String(item.reason) : null,
    };
  });

  if (process.env.NODE_ENV === "development") {
    console.info(`[adjustment:mapping] ${JSON.stringify({
      adjustment: { id: adjustmentId, number: record.adjustment_number, warehouse: { id: record.warehouse_id, code: warehouse.code, name: warehouse.name }, status: record.status, type: record.adjustment_type },
      items: itemRows.map((item, index) => ({
        id: item.id,
        product: { id: item.product_id, sku: items[index]?.sku, name: items[index]?.product_name },
        location: { id: item.location_id, code: items[index]?.location_code, name: items[index]?.location_name, warehouse_id: items[index]?.location_warehouse_id },
        balance: { on_hand: items[index]?.quantity_on_hand, reserved: items[index]?.quantity_reserved, available: items[index]?.quantity_available, damaged: items[index]?.quantity_damaged },
        snapshot: { system: item.system_quantity, adjustment: item.adjustment_quantity, final: item.final_quantity },
      })),
      integrity_valid: integrityValid,
      approval: approval ? { id: approval.id, status: approval.status } : null,
    })}`);
  }

  return {
    summaryRecord: {
      adjustment_number: record.adjustment_number,
      warehouse: warehouse.id ? `${String(warehouse.code)} · ${String(warehouse.name)}` : "Warehouse tidak ditemukan",
      adjustment_type: record.adjustment_type,
      reason: record.reason,
      status: record.status,
      requested_by: personLabel(profiles.get(String(record.requested_by ?? "")), record.requested_at, "Belum diajukan"),
      requested_at: record.requested_at,
      approved_by: personLabel(profiles.get(String(record.approved_by ?? "")), record.approved_at, "Belum disetujui"),
      approved_at: record.approved_at,
      completed_at: record.completed_at,
      decision_notes: record.decision_notes,
      evidence_url: record.evidence_url,
      created_at: record.created_at,
      updated_at: record.updated_at,
    },
    warehouse: { code: String(warehouse.code ?? "-"), name: String(warehouse.name ?? "Warehouse") },
    requesterId: record.requested_by ? String(record.requested_by) : null,
    approval: approval ? { id: String(approval.id), status: String(approval.status) } : null,
    integrityValid,
    items,
  };
}
