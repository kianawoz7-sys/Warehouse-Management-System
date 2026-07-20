import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

type Row = Record<string, unknown>;

function mapById(rows: Row[]) {
  return new Map(rows.map((row) => [String(row.id), row]));
}

export async function loadOutboundPickingData(supabase: SupabaseClient<Database>, record: Row, outboundId: string) {
  const warehouseId = String(record.warehouse_id ?? "");
  const profileIds = [record.created_by, record.completed_by].filter(Boolean).map(String);
  const [warehouseResult, profilesResult, itemsResult, reservationsResult, pickingResult, packingResult] = await Promise.all([
    supabase.from("warehouses").select("id,code,name").eq("id", warehouseId).maybeSingle(),
    profileIds.length ? supabase.from("profiles").select("id,full_name").in("id", profileIds) : Promise.resolve({ data: [] as Row[] }),
    supabase.from("outbound_order_items").select("id,product_id,requested_quantity,reserved_quantity,picked_quantity,shipped_quantity,notes").eq("outbound_order_id", outboundId).order("created_at"),
    supabase.from("inventory_reservations").select("id,outbound_order_item_id,product_id,location_id,warehouse_id,quantity,batch_no,serial_no,status").eq("outbound_order_id", outboundId).order("created_at"),
    supabase.from("picking_lists").select("id,picking_number,status,assigned_user_id,started_at,completed_at").eq("outbound_order_id", outboundId).order("created_at").limit(1).maybeSingle(),
    supabase.from("packing_orders").select("id,packing_number,status").eq("outbound_order_id", outboundId).limit(1).maybeSingle(),
  ]);

  const itemRows = (itemsResult.data ?? []) as unknown as Row[];
  // This is deliberately a direct table query (no product/location join). The
  // remote currently also contains repeated historical records with different
  // UUIDs but the same business identity, so collapse only exact display
  // duplicates without mutating reservation history.
  const reservationRows = [...new Map(((reservationsResult.data ?? []) as unknown as Row[]).map((row) => [[
    row.outbound_order_item_id,
    row.product_id,
    row.location_id,
    row.batch_no,
    row.serial_no,
    row.quantity,
    row.status,
  ].map((value) => String(value ?? "")).join("|"), row])).values()];
  const productIds = [...new Set([...itemRows, ...reservationRows].map((row) => String(row.product_id ?? "")).filter(Boolean))];
  const locationIds = [...new Set(reservationRows.map((row) => String(row.location_id ?? "")).filter(Boolean))];
  const [productsResult, locationsResult, pickerResult] = await Promise.all([
    productIds.length ? supabase.from("products").select("id,sku,name").in("id", productIds) : Promise.resolve({ data: [] as Row[] }),
    locationIds.length ? supabase.from("warehouse_locations").select("id,code,name").in("id", locationIds) : Promise.resolve({ data: [] as Row[] }),
    pickingResult.data?.assigned_user_id ? supabase.from("profiles").select("id,full_name").eq("id", pickingResult.data.assigned_user_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const products = mapById((productsResult.data ?? []) as unknown as Row[]);
  const locations = mapById((locationsResult.data ?? []) as unknown as Row[]);
  const profiles = mapById((profilesResult.data ?? []) as unknown as Row[]);
  const warehouse = warehouseResult.data as unknown as Row | null;
  const picking = pickingResult.data as unknown as Row | null;
  const packing = packingResult.data as unknown as Row | null;

  const items = itemRows.map((item) => {
    const product = products.get(String(item.product_id)) ?? {};
    return {
      id: String(item.id),
      sku: String(product.sku ?? "-"),
      product_name: String(product.name ?? "Produk"),
      requested_quantity: Number(item.requested_quantity ?? 0),
      reserved_quantity: Number(item.reserved_quantity ?? 0),
      picked_quantity: Number(item.picked_quantity ?? 0),
      shipped_quantity: Number(item.shipped_quantity ?? 0),
    };
  });
  const reservations = reservationRows.map((reservation) => {
    const product = products.get(String(reservation.product_id)) ?? {};
    const location = locations.get(String(reservation.location_id)) ?? {};
    return {
      id: String(reservation.id),
      outbound_order_item_id: String(reservation.outbound_order_item_id),
      sku: String(product.sku ?? "-"),
      product_name: String(product.name ?? "Produk"),
      location_code: String(location.code ?? "-"),
      location_name: String(location.name ?? "Lokasi"),
      quantity: Number(reservation.quantity ?? 0),
      status: String(reservation.status ?? "unknown"),
    };
  });
  const activeByItem = new Map<string, number>();
  for (const reservation of reservations.filter((row) => row.status === "active")) {
    activeByItem.set(reservation.outbound_order_item_id, (activeByItem.get(reservation.outbound_order_item_id) ?? 0) + reservation.quantity);
  }
  const fullyReserved = items.length > 0 && items.every((item) => item.requested_quantity > 0 && activeByItem.get(item.id) === item.requested_quantity && item.reserved_quantity === item.requested_quantity);
  const fullyShipped = items.length > 0 && items.every((item) => item.shipped_quantity >= item.requested_quantity);
  const pickingCompleted = picking?.status === "completed";
  const packingReady = packing?.status === "ready_to_ship";

  return {
    summaryRecord: {
      outbound_number: record.outbound_number,
      warehouse: warehouse ? `${String(warehouse.code)} · ${String(warehouse.name)}` : "-",
      customer_name: record.customer_name,
      customer_phone: record.customer_phone,
      shipping_address: record.shipping_address,
      reference_number: record.reference_number,
      status: record.status,
      notes: record.notes,
      created_by: profiles.get(String(record.created_by))?.full_name ?? "-",
      completed_by: profiles.get(String(record.completed_by))?.full_name ?? "-",
      created_at: record.created_at,
      updated_at: record.updated_at,
      shipped_at: record.shipped_at,
      completed_at: record.completed_at,
    },
    items,
    reservations,
    fullyReserved,
    fullyShipped,
    picking: picking ? {
      id: String(picking.id),
      picking_number: String(picking.picking_number),
      status: String(picking.status),
      picker_name: String((pickerResult.data as unknown as Row | null)?.full_name ?? "Belum ditugaskan"),
    } : null,
    packing: packing ? { id: String(packing.id), packing_number: String(packing.packing_number), status: String(packing.status) } : null,
    canShip: fullyReserved && pickingCompleted && packingReady,
  };
}
