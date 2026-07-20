import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

type Row = Record<string, unknown>;

function rowMap(rows: Row[]) {
  return new Map(rows.map((row) => [String(row.id), row]));
}

export async function loadOpnameDetailData(
  supabase: SupabaseClient<Database>,
  record: Row,
  opnameId: string,
) {
  const [warehouseResult, selectedLocationResult, itemsResult, adjustmentResult] = await Promise.all([
    supabase.from("warehouses").select("id,code,name").eq("id", String(record.warehouse_id)).maybeSingle(),
    record.location_id
      ? supabase.from("warehouse_locations").select("id,code,name,warehouse_id,location_type").eq("id", String(record.location_id)).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("stock_opname_items").select("id,product_id,location_id,system_quantity,counted_quantity,difference,counted_by,counted_at,notes,batch_no,serial_no").eq("stock_opname_id", opnameId).order("created_at"),
    supabase.from("stock_adjustments").select("id,adjustment_number,status").eq("id", opnameId).maybeSingle(),
  ]);
  const error = warehouseResult.error ?? selectedLocationResult.error ?? itemsResult.error ?? adjustmentResult.error;
  if (error) throw error;
  const itemRows = (itemsResult.data ?? []) as unknown as Row[];
  const productIds = [...new Set(itemRows.map((item) => String(item.product_id)))];
  const locationIds = [...new Set(itemRows.map((item) => String(item.location_id)))];
  const profileIds = [...new Set([record.created_by, record.reviewed_by, ...itemRows.map((item) => item.counted_by)].filter(Boolean).map(String))];
  const [productsResult, locationsResult, profilesResult] = await Promise.all([
    productIds.length ? supabase.from("products").select("id,sku,name").in("id", productIds) : Promise.resolve({ data: [] as Row[], error: null }),
    locationIds.length ? supabase.from("warehouse_locations").select("id,code,name,warehouse_id,location_type").in("id", locationIds) : Promise.resolve({ data: [] as Row[], error: null }),
    profileIds.length ? supabase.from("profiles").select("id,full_name").in("id", profileIds) : Promise.resolve({ data: [] as Row[], error: null }),
  ]);
  const relatedError = productsResult.error ?? locationsResult.error ?? profilesResult.error;
  if (relatedError) throw relatedError;
  const products = rowMap((productsResult.data ?? []) as unknown as Row[]);
  const locations = rowMap((locationsResult.data ?? []) as unknown as Row[]);
  const profiles = rowMap((profilesResult.data ?? []) as unknown as Row[]);
  const warehouse = (warehouseResult.data ?? {}) as unknown as Row;
  const selectedLocation = (selectedLocationResult.data ?? {}) as unknown as Row;
  const items = itemRows.map((item) => {
    const product = products.get(String(item.product_id));
    const location = locations.get(String(item.location_id));
    const counter = profiles.get(String(item.counted_by ?? ""));
    return {
      id: String(item.id),
      sku: String(product?.sku ?? "-"),
      product_name: String(product?.name ?? "Produk tidak ditemukan"),
      location_code: String(location?.code ?? "-"),
      location_name: String(location?.name ?? "Lokasi tidak ditemukan"),
      location_warehouse_id: String(location?.warehouse_id ?? ""),
      system_quantity: Number(item.system_quantity ?? 0),
      counted_quantity: item.counted_quantity === null ? null : Number(item.counted_quantity),
      difference: item.difference === null ? null : Number(item.difference),
      notes: item.notes ? String(item.notes) : "",
      counted_by: counter ? String(counter.full_name ?? "Pengguna") : null,
      counted_at: item.counted_at ? String(item.counted_at) : null,
    };
  });
  const adjustment = adjustmentResult.data as unknown as Row | null;
  return {
    summaryRecord: {
      opname_number: record.opname_number,
      warehouse: warehouse.id ? `${String(warehouse.code)} · ${String(warehouse.name)}` : "Warehouse tidak ditemukan",
      location: selectedLocation.id ? `${String(selectedLocation.code)} · ${String(selectedLocation.name)}` : "Seluruh warehouse",
      status: record.status,
      created_by: String(profiles.get(String(record.created_by ?? ""))?.full_name ?? "Pengguna tidak ditemukan"),
      reviewed_by: record.reviewed_by ? String(profiles.get(String(record.reviewed_by))?.full_name ?? "Pengguna tidak ditemukan") : "Belum direview",
      started_at: record.started_at,
      completed_at: record.completed_at,
      notes: record.notes,
      created_at: record.created_at,
      updated_at: record.updated_at,
    },
    warehouse: { code: String(warehouse.code ?? "-"), name: String(warehouse.name ?? "Warehouse") },
    location: { code: String(selectedLocation.code ?? "-"), name: String(selectedLocation.name ?? "Seluruh warehouse") },
    createdBy: String(profiles.get(String(record.created_by ?? ""))?.full_name ?? "Pengguna tidak ditemukan"),
    reviewedBy: record.reviewed_by ? String(profiles.get(String(record.reviewed_by))?.full_name ?? "Pengguna tidak ditemukan") : null,
    integrityValid: itemRows.length > 0 && items.every((item) => item.location_warehouse_id === record.warehouse_id) && (!record.location_id || selectedLocation.warehouse_id === record.warehouse_id),
    adjustment: adjustment ? { id: String(adjustment.id), number: String(adjustment.adjustment_number), status: String(adjustment.status) } : null,
    items,
  };
}
