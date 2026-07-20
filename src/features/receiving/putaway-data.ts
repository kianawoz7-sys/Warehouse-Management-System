import type { createClient } from "@/lib/supabase/server";
import type { PutawayItem, PutawayLocation } from "./putaway-panel";

type Row = Record<string, unknown>;
type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export async function loadReceivingDetailData(supabase: SupabaseClient, record: Row, receiptId: string, includePutaway: boolean) {
  const profileIds = [record.created_by, record.approved_by, record.completed_by].filter((value): value is string => typeof value === "string" && Boolean(value));
  const [supplierResult, warehouseResult, profilesResult] = await Promise.all([
    record.supplier_id ? supabase.from("suppliers").select("name").eq("id", String(record.supplier_id)).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("warehouses").select("code,name").eq("id", String(record.warehouse_id)).maybeSingle(),
    profileIds.length ? supabase.from("profiles").select("id,full_name").in("id", profileIds) : Promise.resolve({ data: [] }),
  ]);
  const profileNames = new Map(((profilesResult.data ?? []) as Row[]).map((profile) => [String(profile.id), String(profile.full_name ?? "-")]));
  const summaryRecord: Row = {
    receipt_number: record.receipt_number,
    supplier: supplierResult.data?.name ?? "-",
    warehouse: warehouseResult.data ? `${warehouseResult.data.code} · ${warehouseResult.data.name}` : "-",
    reference_number: record.reference_number,
    receipt_date: record.receipt_date,
    status: record.status,
    notes: record.notes,
    created_by: record.created_by ? profileNames.get(String(record.created_by)) ?? "-" : "-",
    approved_by: record.approved_by ? profileNames.get(String(record.approved_by)) ?? "-" : "-",
    completed_by: record.completed_by ? profileNames.get(String(record.completed_by)) ?? "-" : "-",
    created_at: record.created_at,
    updated_at: record.updated_at,
    completed_at: record.completed_at,
  };
  if (!includePutaway) return { summaryRecord, items: [] as PutawayItem[], destinations: [] as PutawayLocation[] };

  const warehouseId = String(record.warehouse_id);
  const [itemsResult, warehouseLocationsResult] = await Promise.all([
    supabase.from("goods_receipt_items").select("id,product_id,received_quantity,batch_no,serial_no,expiry_date,destination_location_id").eq("goods_receipt_id", receiptId).order("created_at"),
    supabase.from("warehouse_locations").select("id,code,name,location_type,can_store_stock,status").eq("warehouse_id", warehouseId).order("code").limit(1000),
  ]);
  const itemRows = (itemsResult.data ?? []) as Row[];
  const productIds = [...new Set(itemRows.map((item) => String(item.product_id)))];
  const itemIds = itemRows.map((item) => String(item.id));
  const [productsResult, movementsResult] = await Promise.all([
    productIds.length ? supabase.from("products").select("id,sku,name").in("id", productIds) : Promise.resolve({ data: [] }),
    itemIds.length ? supabase.from("inventory_movements").select("reference_id,quantity,destination_location_id,created_at").eq("movement_type", "PUTAWAY").eq("reference_type", "goods_receipt_item").eq("status", "completed").in("reference_id", itemIds).order("created_at") : Promise.resolve({ data: [] }),
  ]);
  const locationRows = (warehouseLocationsResult.data ?? []) as Row[];
  const receivingLocations = locationRows.filter((location) => location.location_type === "receiving" && location.status !== "inactive");
  const destinationRows = locationRows
    .filter((location) => location.can_store_stock === true && location.status === "available" && location.location_type !== "receiving")
    .sort((left, right) => {
      const priority = (value: unknown) => value === "storage" ? 0 : value === "picking" ? 1 : 2;
      return priority(left.location_type) - priority(right.location_type) || String(left.code).localeCompare(String(right.code));
    });
  const products = new Map(((productsResult.data ?? []) as Row[]).map((product) => [String(product.id), product]));
  const movements = (movementsResult.data ?? []) as Row[];
  const locationsById = new Map(locationRows.map((location) => [String(location.id), location]));
  const destinationByCode = new Map(destinationRows.map((location) => [String(location.code), String(location.id)]));
  const desiredDestinations: Record<string, string> = {
    "Logitech G102": "JKT-A-01-01",
    "Redragon K552": "JKT-A-01-01",
    "Kingston SSD 500GB": "JKT-A-01-02",
  };
  const items: PutawayItem[] = itemRows.map((item) => {
    const product = products.get(String(item.product_id)) ?? {};
    const itemMovements = movements.filter((movement) => String(movement.reference_id) === String(item.id));
    const putawayQuantity = itemMovements.reduce((total, movement) => total + Number(movement.quantity), 0);
    const lastMovement = itemMovements.at(-1);
    const source = receivingLocations.find((location) => String(location.id) === String(item.destination_location_id)) ?? receivingLocations[0];
    const productName = String(product.name ?? "Produk");
    const desiredCode = desiredDestinations[productName] ?? "";
    return {
      id: String(item.id),
      sku: String(product.sku ?? "-"),
      productName,
      receivedQuantity: Number(item.received_quantity),
      putawayQuantity,
      remainingQuantity: Math.max(0, Number(item.received_quantity) - putawayQuantity),
      sourceLocationCode: String(source?.code ?? ""),
      sourceLocationName: String(source?.name ?? ""),
      defaultDestinationId: lastMovement?.destination_location_id ? String(lastMovement.destination_location_id) : destinationByCode.get(desiredCode) ?? "",
      lastDestinationCode: lastMovement?.destination_location_id ? String(locationsById.get(String(lastMovement.destination_location_id))?.code ?? "") : "",
    };
  });
  const destinations: PutawayLocation[] = destinationRows.map((location) => ({ id: String(location.id), code: String(location.code), name: String(location.name), locationType: String(location.location_type) }));
  return { summaryRecord, items, destinations };
}
