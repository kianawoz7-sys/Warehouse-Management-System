import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

type Row = Record<string, unknown>;

function rowMap(rows: Row[]) {
  return new Map(rows.map((row) => [String(row.id), row]));
}

function personLabel(profile: Row | undefined, timestamp: unknown, emptyLabel: string) {
  if (!timestamp) return emptyLabel;
  return String(profile?.full_name ?? "Pengguna tidak ditemukan");
}

export async function loadTransferDetailData(
  supabase: SupabaseClient<Database>,
  record: Row,
  transferId: string,
) {
  const [warehousesResult, itemsResult] = await Promise.all([
    supabase
      .from("warehouses")
      .select("id,code,name")
      .in("id", [String(record.source_warehouse_id), String(record.destination_warehouse_id)]),
    supabase
      .from("stock_transfer_items")
      .select("id,product_id,source_location_id,destination_location_id,requested_quantity,shipped_quantity,received_quantity,batch_no,serial_no,expiry_date,notes")
      .eq("stock_transfer_id", transferId)
      .order("created_at"),
  ]);

  if (warehousesResult.error) throw warehousesResult.error;
  if (itemsResult.error) throw itemsResult.error;

  const itemRows = (itemsResult.data ?? []) as unknown as Row[];
  const productIds = [...new Set(itemRows.map((item) => String(item.product_id)).filter(Boolean))];
  const locationIds = [...new Set(itemRows.flatMap((item) => [item.source_location_id, item.destination_location_id]).filter(Boolean).map(String))];
  const profileIds = [...new Set([record.requested_by, record.approved_by, record.shipped_by, record.received_by].filter(Boolean).map(String))];
  const [productsResult, locationsResult, profilesResult] = await Promise.all([
    productIds.length
      ? supabase.from("products").select("id,sku,name").in("id", productIds)
      : Promise.resolve({ data: [] as Row[], error: null }),
    locationIds.length
      ? supabase.from("warehouse_locations").select("id,code,name,warehouse_id").in("id", locationIds)
      : Promise.resolve({ data: [] as Row[], error: null }),
    profileIds.length
      ? supabase.from("profiles").select("id,full_name").in("id", profileIds)
      : Promise.resolve({ data: [] as Row[], error: null }),
  ]);

  const relatedError = productsResult.error ?? locationsResult.error ?? profilesResult.error;
  if (relatedError) throw relatedError;

  const warehouses = rowMap((warehousesResult.data ?? []) as unknown as Row[]);
  const products = rowMap((productsResult.data ?? []) as unknown as Row[]);
  const locations = rowMap((locationsResult.data ?? []) as unknown as Row[]);
  const profiles = rowMap((profilesResult.data ?? []) as unknown as Row[]);
  const sourceWarehouse = warehouses.get(String(record.source_warehouse_id));
  const destinationWarehouse = warehouses.get(String(record.destination_warehouse_id));
  const requestedBy = profiles.get(String(record.requested_by ?? ""));
  const approvedBy = profiles.get(String(record.approved_by ?? ""));
  const shippedBy = profiles.get(String(record.shipped_by ?? ""));
  const receivedBy = profiles.get(String(record.received_by ?? ""));

  return {
    summaryRecord: {
      transfer_number: record.transfer_number,
      transfer_type: record.transfer_type,
      source_warehouse: sourceWarehouse ? `${String(sourceWarehouse.code)} · ${String(sourceWarehouse.name)}` : "Warehouse tidak ditemukan",
      destination_warehouse: destinationWarehouse ? `${String(destinationWarehouse.code)} · ${String(destinationWarehouse.name)}` : "Warehouse tidak ditemukan",
      status: record.status,
      requester: personLabel(requestedBy, record.requested_at, "Belum diajukan"),
      requested_at: record.requested_at,
      approver: personLabel(approvedBy, record.approved_at, "Belum disetujui"),
      approved_at: record.approved_at,
      shipper: personLabel(shippedBy, record.shipped_at, "Belum dikirim"),
      shipped_at: record.shipped_at,
      receiver: personLabel(receivedBy, record.received_at, "Belum diterima"),
      received_at: record.received_at,
      completed_at: record.completed_at,
      notes: record.notes,
      created_at: record.created_at,
      updated_at: record.updated_at,
    },
    sourceWarehouse: {
      code: String(sourceWarehouse?.code ?? "-"),
      name: String(sourceWarehouse?.name ?? "Warehouse asal"),
    },
    destinationWarehouse: {
      code: String(destinationWarehouse?.code ?? "-"),
      name: String(destinationWarehouse?.name ?? "Warehouse tujuan"),
    },
    items: itemRows.map((item) => {
      const product = products.get(String(item.product_id));
      const sourceLocation = locations.get(String(item.source_location_id));
      const destinationLocation = locations.get(String(item.destination_location_id ?? ""));
      const requestedQuantity = Number(item.requested_quantity ?? 0);
      const shippedQuantity = Number(item.shipped_quantity ?? 0);
      const receivedQuantity = Number(item.received_quantity ?? 0);
      const inTransitQuantity = Math.max(0, shippedQuantity - receivedQuantity);
      const status = receivedQuantity >= requestedQuantity
        ? "completed"
        : inTransitQuantity > 0
          ? "in_transit"
          : shippedQuantity > 0
            ? "shipped"
            : "pending";

      return {
        id: String(item.id),
        sku: String(product?.sku ?? "-"),
        product_name: String(product?.name ?? "Produk tidak ditemukan"),
        source_location_code: String(sourceLocation?.code ?? "-"),
        source_location_name: String(sourceLocation?.name ?? "Lokasi tidak ditemukan"),
        destination_location_code: String(destinationLocation?.code ?? "-"),
        destination_location_name: String(destinationLocation?.name ?? "Lokasi tujuan belum dipilih"),
        requested_quantity: requestedQuantity,
        shipped_quantity: shippedQuantity,
        in_transit_quantity: inTransitQuantity,
        received_quantity: receivedQuantity,
        status,
      };
    }),
  };
}
