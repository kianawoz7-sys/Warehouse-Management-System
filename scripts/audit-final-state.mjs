import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";

for (const line of fs.readFileSync(path.resolve(process.cwd(), ".env"), "utf8").split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (!match) continue;
  let value = match[2].trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  process.env[match[1]] = value;
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Environment ${name} belum tersedia.`);
  return value;
}

function check(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
}

const supabase = createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});
const login = await supabase.auth.signInWithPassword({ email: required("TEST_ADMIN_EMAIL"), password: required("TEST_ADMIN_PASSWORD") });
if (login.error) throw new Error(`Login audit gagal: ${login.error.message}`);

try {
  const [warehouses, products, locations, balances, reservations, movements] = await Promise.all([
    supabase.from("warehouses").select("id,code,name"),
    supabase.from("products").select("id,sku,name"),
    supabase.from("warehouse_locations").select("id,warehouse_id,code,name"),
    supabase.from("inventory_balances").select("product_id,warehouse_id,location_id,quantity_on_hand,quantity_reserved,quantity_available,quantity_damaged,quantity_quarantine"),
    supabase.from("inventory_reservations").select("status,quantity,outbound_order_id,outbound_order_item_id,product_id,warehouse_id,location_id"),
    supabase.from("inventory_movements").select("movement_number,movement_type,product_id,quantity,source_warehouse_id,source_location_id,destination_warehouse_id,destination_location_id,reference_type,reference_id,created_by,created_at,idempotency_key,status").order("created_at"),
  ]);
  const warehouseRows = check(warehouses, "Warehouse");
  const productRows = check(products, "Produk");
  const locationRows = check(locations, "Lokasi");
  const balanceRows = check(balances, "Saldo");
  const reservationRows = check(reservations, "Reservation");
  const movementRows = check(movements, "Movement");
  const warehouseById = new Map(warehouseRows.map((row) => [row.id, row]));
  const productById = new Map(productRows.map((row) => [row.id, row]));
  const locationById = new Map(locationRows.map((row) => [row.id, row]));

  const inventory = balanceRows.filter((row) => Number(row.quantity_on_hand) || Number(row.quantity_reserved) || Number(row.quantity_damaged) || Number(row.quantity_quarantine)).map((row) => ({
    warehouse: warehouseById.get(row.warehouse_id)?.code ?? "UNKNOWN",
    product: productById.get(row.product_id)?.name ?? "UNKNOWN",
    location: locationById.get(row.location_id)?.code ?? "UNKNOWN",
    on_hand: Number(row.quantity_on_hand),
    reserved: Number(row.quantity_reserved),
    available: Number(row.quantity_available),
    damaged: Number(row.quantity_damaged),
    quarantine: Number(row.quantity_quarantine),
  })).sort((a, b) => `${a.warehouse}:${a.product}`.localeCompare(`${b.warehouse}:${b.product}`));

  const expected = [
    ["JKT", "Logitech G102", 35, 0, 0],
    ["JKT", "Redragon K552", 18, 0, 0],
    ["JKT", "Kingston SSD 500GB", 30, 0, 0],
    ["BDG", "Logitech G102", 8, 0, 1],
  ];
  const inventoryMatches = expected.every(([warehouse, product, onHand, reserved, damaged]) => inventory.some((row) => row.warehouse === warehouse && row.product === product && row.on_hand === onHand && row.reserved === reserved && row.damaged === damaged));
  const negativeBalances = balanceRows.filter((row) => [row.quantity_on_hand, row.quantity_reserved, row.quantity_available, row.quantity_damaged, row.quantity_quarantine].some((value) => Number(value) < 0)).length;
  const balanceLocationMismatches = balanceRows.filter((row) => locationById.get(row.location_id)?.warehouse_id !== row.warehouse_id).length;
  const activeReservations = reservationRows.filter((row) => !["consumed", "released", "cancelled"].includes(String(row.status))).length;

  const movementLocationMismatches = movementRows.filter((row) => (row.source_location_id && locationById.get(row.source_location_id)?.warehouse_id !== row.source_warehouse_id)
    || (row.destination_location_id && locationById.get(row.destination_location_id)?.warehouse_id !== row.destination_warehouse_id)).length;
  const movementMissingFields = movementRows.filter((row) => !row.product_id || !(Number(row.quantity) > 0) || !row.reference_type || !row.reference_id || !row.created_by || !row.created_at).length;
  const movementDirectionMissing = movementRows.filter((row) => {
    const type = String(row.movement_type);
    if (["RECEIVE", "TRANSFER_IN", "ADJUSTMENT_IN"].includes(type)) return !row.destination_location_id;
    if (["SHIP", "TRANSFER_OUT", "DAMAGED", "ADJUSTMENT_OUT"].includes(type)) return !row.source_location_id;
    if (type === "PUTAWAY") return !row.source_location_id || !row.destination_location_id;
    return false;
  }).length;
  const movementCounts = Object.fromEntries([...new Set(movementRows.map((row) => row.movement_type))].sort().map((type) => [type, movementRows.filter((row) => row.movement_type === type).length]));
  const idempotencyKeys = movementRows.map((row) => row.idempotency_key).filter(Boolean);
  const duplicateIdempotencyKeys = idempotencyKeys.length - new Set(idempotencyKeys).size;
  const signatures = new Map();
  for (const row of movementRows) {
    const signature = [row.movement_type, row.product_id, Number(row.quantity), row.source_location_id, row.destination_location_id, row.reference_type, row.reference_id].join(":");
    const entries = signatures.get(signature) ?? [];
    entries.push(row.movement_number);
    signatures.set(signature, entries);
  }
  const duplicateSignatures = [...signatures.values()].filter((numbers) => numbers.length > 1);

  const documentQueries = await Promise.all([
    supabase.from("goods_receipts").select("receipt_number,status,created_by,completed_by,completed_at").eq("receipt_number", "GR-JKT-202607-00001").single(),
    supabase.from("outbound_orders").select("outbound_number,status,created_by,shipped_at,completed_by,completed_at").eq("outbound_number", "OUT-JKT-202607-00001").single(),
    supabase.from("picking_lists").select("picking_number,status,assigned_user_id,started_at,completed_at").eq("picking_number", "PICK-JKT-202607-00001").single(),
    supabase.from("packing_orders").select("packing_number,status,packer_user_id,packed_at").eq("packing_number", "PACK-JKT-202607-00001").single(),
    supabase.from("stock_transfers").select("transfer_number,status,requested_by,requested_at,approved_by,approved_at,shipped_by,shipped_at,received_by,received_at,completed_at").eq("transfer_number", "TRF-JKT-202607-00002").single(),
    supabase.from("stock_opnames").select("opname_number,status,created_by,started_at,reviewed_by,completed_at").eq("opname_number", "OPN-BDG-202607-00002").single(),
  ]);
  const documents = documentQueries.map((result, index) => {
    const row = check(result, `Dokumen ${index + 1}`);
    const number = row.receipt_number ?? row.outbound_number ?? row.picking_number ?? row.packing_number ?? row.transfer_number ?? row.opname_number;
    const relevant = Object.entries(row).filter(([key]) => /(_by|_at)$/.test(key));
    return { number, status: row.status, actors_and_timestamps_complete: relevant.every(([, value]) => Boolean(value)) };
  });
  const adjustmentRows = check(await supabase.from("stock_adjustments").select("adjustment_number,status,warehouse_id,adjustment_type,requested_by,requested_at,approved_by,approved_at,completed_at").eq("status", "completed").order("created_at"), "Adjustment completed");
  const adjustments = adjustmentRows.map((row) => ({ number: row.adjustment_number, warehouse: warehouseById.get(row.warehouse_id)?.code ?? "UNKNOWN", type: row.adjustment_type, status: row.status, actors_and_timestamps_complete: Boolean(row.requested_by && row.requested_at && row.approved_by && row.approved_at && row.completed_at) }));

  const report = {
    inventory,
    inventory_matches_expected: inventoryMatches,
    negative_balances: negativeBalances,
    balance_location_mismatches: balanceLocationMismatches,
    reservations: { total: reservationRows.length, active: activeReservations, statuses: Object.fromEntries([...new Set(reservationRows.map((row) => row.status))].map((status) => [status, reservationRows.filter((row) => row.status === status).length])) },
    movements: { total: movementRows.length, by_type: movementCounts, missing_required_fields: movementMissingFields, missing_relevant_direction: movementDirectionMissing, location_warehouse_mismatches: movementLocationMismatches, duplicate_idempotency_keys: duplicateIdempotencyKeys, historical_duplicate_signatures: duplicateSignatures },
    documents,
    adjustments,
  };
  const ok = inventoryMatches && !negativeBalances && !balanceLocationMismatches && !activeReservations && !movementMissingFields && !movementDirectionMissing && !movementLocationMismatches && !duplicateIdempotencyKeys && documents.every((document) => ["completed", "ready_to_ship"].includes(document.status) && document.actors_and_timestamps_complete);
  process.stdout.write(`${JSON.stringify({ ...report, ok }, null, 2)}\n`);
  if (!ok) process.exitCode = 1;
} finally {
  await supabase.auth.signOut();
}
