import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

type Row = Record<string, unknown>;

export async function loadPickingDetailData(supabase: SupabaseClient<Database>, record: Row, pickingId: string) {
  const [orderResult, warehouseResult, pickerResult, itemsResult, profilesResult, packingResult] = await Promise.all([
    supabase.from("outbound_orders").select("id,outbound_number,status").eq("id", String(record.outbound_order_id)).maybeSingle(),
    supabase.from("warehouses").select("id,code,name").eq("id", String(record.warehouse_id)).maybeSingle(),
    record.assigned_user_id ? supabase.from("profiles").select("id,full_name").eq("id", String(record.assigned_user_id)).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("picking_list_items").select("id,outbound_order_item_id,product_id,source_location_id,required_quantity,picked_quantity,status,notes").eq("picking_list_id", pickingId).order("created_at"),
    supabase.from("profiles").select("id,full_name").eq("organization_id", String(record.organization_id)).eq("is_active", true).order("full_name").limit(250),
    supabase.from("packing_orders").select("id,packing_number,status").eq("outbound_order_id", String(record.outbound_order_id)).maybeSingle(),
  ]);
  const itemRows = (itemsResult.data ?? []) as unknown as Row[];
  const productIds = [...new Set(itemRows.map((row) => String(row.product_id)).filter(Boolean))];
  const locationIds = [...new Set(itemRows.map((row) => String(row.source_location_id)).filter(Boolean))];
  const [productsResult, locationsResult] = await Promise.all([
    productIds.length ? supabase.from("products").select("id,sku,name").in("id", productIds) : Promise.resolve({ data: [] as Row[] }),
    locationIds.length ? supabase.from("warehouse_locations").select("id,code,name").in("id", locationIds) : Promise.resolve({ data: [] as Row[] }),
  ]);
  const products = new Map(((productsResult.data ?? []) as unknown as Row[]).map((row) => [String(row.id), row]));
  const locations = new Map(((locationsResult.data ?? []) as unknown as Row[]).map((row) => [String(row.id), row]));
  const order = orderResult.data as unknown as Row | null;
  const warehouse = warehouseResult.data as unknown as Row | null;
  const picker = pickerResult.data as unknown as Row | null;
  return {
    summaryRecord: {
      picking_number: record.picking_number,
      outbound_number: order?.outbound_number ?? "-",
      warehouse: warehouse ? `${String(warehouse.code)} · ${String(warehouse.name)}` : "-",
      picker: picker?.full_name ?? "Belum ditugaskan",
      status: record.status,
      started_at: record.started_at,
      completed_at: record.completed_at,
      created_at: record.created_at,
      updated_at: record.updated_at,
    },
    outbound: order ? { id: String(order.id), outbound_number: String(order.outbound_number), status: String(order.status) } : null,
    packing: packingResult.data ? { id: String(packingResult.data.id), packing_number: String(packingResult.data.packing_number), status: String(packingResult.data.status) } : null,
    pickers: ((profilesResult.data ?? []) as unknown as Row[]).map((profile) => ({ id: String(profile.id), name: String(profile.full_name ?? "User") })),
    items: itemRows.map((item) => {
      const product = products.get(String(item.product_id)) ?? {};
      const location = locations.get(String(item.source_location_id)) ?? {};
      return {
        id: String(item.id),
        sku: String(product.sku ?? "-"),
        product_name: String(product.name ?? "Produk"),
        source_location_code: String(location.code ?? "-"),
        source_location_name: String(location.name ?? "Lokasi"),
        required_quantity: Number(item.required_quantity ?? 0),
        picked_quantity: Number(item.picked_quantity ?? 0),
        status: String(item.status ?? "pending"),
      };
    }),
  };
}
