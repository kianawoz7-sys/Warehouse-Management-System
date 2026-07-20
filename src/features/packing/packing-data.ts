import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

type Row = Record<string, unknown>;

export async function loadPackingDetailData(supabase: SupabaseClient<Database>, record: Row) {
  const [orderResult, warehouseResult, packerResult, itemResult] = await Promise.all([
    supabase.from("outbound_orders").select("id,outbound_number,customer_name,status").eq("id", String(record.outbound_order_id)).maybeSingle(),
    supabase.from("warehouses").select("id,code,name").eq("id", String(record.warehouse_id)).maybeSingle(),
    record.packer_user_id ? supabase.from("profiles").select("id,full_name").eq("id", String(record.packer_user_id)).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("outbound_order_items").select("id,product_id,picked_quantity").eq("outbound_order_id", String(record.outbound_order_id)).order("created_at"),
  ]);
  const itemRows = (itemResult.data ?? []) as unknown as Row[];
  const productIds = [...new Set(itemRows.map((item) => String(item.product_id)).filter(Boolean))];
  const productsResult = productIds.length ? await supabase.from("products").select("id,sku,name").in("id", productIds) : { data: [] as Row[] };
  const products = new Map(((productsResult.data ?? []) as unknown as Row[]).map((product) => [String(product.id), product]));
  const order = orderResult.data as unknown as Row | null;
  const warehouse = warehouseResult.data as unknown as Row | null;
  const packer = packerResult.data as unknown as Row | null;
  const packingFinished = ["packed", "ready_to_ship"].includes(String(record.status));
  return {
    summaryRecord: {
      packing_number: record.packing_number,
      outbound_number: order?.outbound_number ?? "-",
      customer: order?.customer_name ?? "-",
      warehouse: warehouse ? `${String(warehouse.code)} · ${String(warehouse.name)}` : "-",
      packer: packer?.full_name ?? "Belum ditugaskan",
      package_count: record.package_count,
      weight: record.weight,
      dimensions: [record.length, record.width, record.height].some((value) => value !== null && value !== undefined) ? `${record.length ?? "-"} × ${record.width ?? "-"} × ${record.height ?? "-"}` : "-",
      courier: record.courier,
      tracking_number: record.tracking_number,
      notes: record.notes,
      status: record.status,
      packed_at: record.packed_at,
      created_at: record.created_at,
      updated_at: record.updated_at,
    },
    outbound: order ? { id: String(order.id), outbound_number: String(order.outbound_number), status: String(order.status) } : null,
    items: itemRows.map((item) => {
      const product = products.get(String(item.product_id)) ?? {};
      const pickedQuantity = Number(item.picked_quantity ?? 0);
      return { id: String(item.id), sku: String(product.sku ?? "-"), product_name: String(product.name ?? "Produk"), picked_quantity: pickedQuantity, packed_quantity: packingFinished ? pickedQuantity : 0 };
    }),
  };
}
