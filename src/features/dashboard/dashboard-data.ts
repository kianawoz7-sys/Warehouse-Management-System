import { subDays } from "date-fns";
import { createClient } from "@/lib/supabase/server";
import type { MovementPoint } from "./dashboard-chart";

type Row = Record<string, unknown>;
const incoming = new Set(["RECEIVE", "TRANSFER_IN", "ADJUSTMENT_IN", "RETURN_IN"]);
const outgoing = new Set(["SHIP", "TRANSFER_OUT", "ADJUSTMENT_OUT", "RETURN_OUT", "DAMAGED"]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function number(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function relation(value: unknown): Row | null {
  if (Array.isArray(value)) return (value[0] as Row | undefined) ?? null;
  return value && typeof value === "object" ? value as Row : null;
}

function warehouseLabel(value: unknown) {
  const warehouse = relation(value);
  if (!warehouse) return "—";
  return [warehouse.code, warehouse.name].filter(Boolean).join(" · ") || "—";
}

export async function getDashboardData(days = 30, requestedWarehouseId?: string) {
  const supabase = await createClient();
  const warehouseId = requestedWarehouseId && uuidPattern.test(requestedWarehouseId) ? requestedWarehouseId : null;
  const fromDate = subDays(new Date(), days - 1);
  fromDate.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let balancesQuery = supabase.from("inventory_balances").select("product_id,warehouse_id,quantity_on_hand,quantity_reserved,quantity_available,quantity_damaged,quantity_quarantine").limit(5000);
  let movementsQuery = supabase.from("inventory_movements").select("id,movement_type,quantity,product_id,created_at,source_warehouse_id,destination_warehouse_id").gte("created_at", fromDate.toISOString()).order("created_at", { ascending: true }).limit(5000);
  let transferCountQuery = supabase.from("stock_transfers").select("id", { count: "exact", head: true }).eq("status", "in_transit");
  let adjustmentCountQuery = supabase.from("stock_adjustments").select("id", { count: "exact", head: true }).eq("status", "pending_approval");
  let recentTransfersQuery = supabase.from("stock_transfers").select("id,transfer_number,status,source_warehouse:source_warehouse_id(code,name),destination_warehouse:destination_warehouse_id(code,name),created_at").order("created_at", { ascending: false }).limit(6);
  if (warehouseId) {
    balancesQuery = balancesQuery.eq("warehouse_id", warehouseId);
    movementsQuery = movementsQuery.or(`source_warehouse_id.eq.${warehouseId},destination_warehouse_id.eq.${warehouseId}`);
    transferCountQuery = transferCountQuery.or(`source_warehouse_id.eq.${warehouseId},destination_warehouse_id.eq.${warehouseId}`);
    adjustmentCountQuery = adjustmentCountQuery.eq("warehouse_id", warehouseId);
    recentTransfersQuery = recentTransfersQuery.or(`source_warehouse_id.eq.${warehouseId},destination_warehouse_id.eq.${warehouseId}`);
  }

  const [productsCount, balancesResult, movementsResult, productsResult, transferCount, adjustmentCount, approvalCount, recentAuditResult, recentTransfersResult] = await Promise.all([
    supabase.from("products").select("id", { count: "exact", head: true }).eq("is_active", true),
    balancesQuery,
    movementsQuery,
    supabase.from("products").select("id,sku,name,minimum_stock").eq("is_active", true).limit(1000),
    transferCountQuery,
    adjustmentCountQuery,
    supabase.from("approval_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("audit_logs").select("id,action,entity_type,entity_id,created_at,user_id").order("created_at", { ascending: false }).limit(7),
    recentTransfersQuery,
  ]);

  const balances = (balancesResult.data ?? []) as Row[];
  const movements = (movementsResult.data ?? []) as Row[];
  const products = (productsResult.data ?? []) as Row[];
  const availableByProduct = new Map<string, number>();
  let currentInventory = 0;
  let availableStock = 0;
  for (const balance of balances) {
    const available = number(balance.quantity_available);
    currentInventory += number(balance.quantity_on_hand);
    availableStock += available;
    const productId = String(balance.product_id ?? "");
    availableByProduct.set(productId, (availableByProduct.get(productId) ?? 0) + available);
  }

  const lowStock = products
    .map((product) => ({
      id: String(product.id), sku: String(product.sku ?? "—"), name: String(product.name ?? "Produk"),
      available: availableByProduct.get(String(product.id)) ?? 0, minimum: number(product.minimum_stock),
    }))
    .filter((product) => product.minimum > 0 && product.available <= product.minimum)
    .sort((a, b) => a.available - b.available);

  const datePoints = new Map<string, MovementPoint>();
  for (let index = 0; index < days; index += 1) {
    const date = subDays(new Date(), days - index - 1);
    const key = date.toISOString().slice(0, 10);
    datePoints.set(key, { date: new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short" }).format(date), masuk: 0, keluar: 0 });
  }
  let incomingToday = 0;
  let outgoingToday = 0;
  const movementByProduct = new Map<string, number>();
  for (const movement of movements) {
    const type = String(movement.movement_type ?? "").toUpperCase();
    const quantity = number(movement.quantity);
    const createdAt = new Date(String(movement.created_at));
    const point = datePoints.get(createdAt.toISOString().slice(0, 10));
    if (point && incoming.has(type)) point.masuk += quantity;
    if (point && outgoing.has(type)) point.keluar += quantity;
    if (createdAt >= today && incoming.has(type)) incomingToday += quantity;
    if (createdAt >= today && outgoing.has(type)) outgoingToday += quantity;
    const productId = String(movement.product_id ?? "");
    movementByProduct.set(productId, (movementByProduct.get(productId) ?? 0) + Math.abs(quantity));
  }
  const productName = new Map(products.map((product) => [String(product.id), String(product.name ?? product.sku ?? "Produk")]));
  const topProducts = [...movementByProduct.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, quantity]) => ({ id, name: productName.get(id) ?? "Produk", quantity }));

  const auditRows = (recentAuditResult.data ?? []) as Row[];
  const ids = auditRows.map((row) => String(row.entity_id ?? "")).filter((id) => uuidPattern.test(id));
  const userIds = auditRows.map((row) => String(row.user_id ?? "")).filter((id) => uuidPattern.test(id));
  const empty = Promise.resolve({ data: [], error: null });
  const [profiles, receipts, outbounds, picks, packs, transfers, adjustments, opnames, warehouses, auditProducts] = await Promise.all([
    userIds.length ? supabase.from("profiles").select("id,full_name").in("id", userIds) : empty,
    ids.length ? supabase.from("goods_receipts").select("id,receipt_number").in("id", ids) : empty,
    ids.length ? supabase.from("outbound_orders").select("id,outbound_number").in("id", ids) : empty,
    ids.length ? supabase.from("picking_lists").select("id,picking_number").in("id", ids) : empty,
    ids.length ? supabase.from("packing_orders").select("id,packing_number").in("id", ids) : empty,
    ids.length ? supabase.from("stock_transfers").select("id,transfer_number").in("id", ids) : empty,
    ids.length ? supabase.from("stock_adjustments").select("id,adjustment_number").in("id", ids) : empty,
    ids.length ? supabase.from("stock_opnames").select("id,opname_number").in("id", ids) : empty,
    ids.length ? supabase.from("warehouses").select("id,code,name").in("id", ids) : empty,
    ids.length ? supabase.from("products").select("id,sku,name").in("id", ids) : empty,
  ]);
  const actorNames = new Map(((profiles.data ?? []) as Row[]).map((row) => [String(row.id), String(row.full_name ?? "User")]));
  const entityLabels = new Map<string, string>();
  const addLabels = (rows: Row[], keys: string[], types: string[]) => rows.forEach((row) => {
    const value = keys.map((key) => row[key]).filter(Boolean).join(" · ");
    types.forEach((type) => entityLabels.set(`${type}:${String(row.id)}`, value));
  });
  addLabels((receipts.data ?? []) as Row[], ["receipt_number"], ["goods_receipt", "goods_receipts"]);
  addLabels((outbounds.data ?? []) as Row[], ["outbound_number"], ["outbound_order", "outbound_orders"]);
  addLabels((picks.data ?? []) as Row[], ["picking_number"], ["picking_list", "picking_lists"]);
  addLabels((packs.data ?? []) as Row[], ["packing_number"], ["packing_order", "packing_orders"]);
  addLabels((transfers.data ?? []) as Row[], ["transfer_number"], ["stock_transfer", "stock_transfers"]);
  addLabels((adjustments.data ?? []) as Row[], ["adjustment_number"], ["stock_adjustment", "stock_adjustments"]);
  addLabels((opnames.data ?? []) as Row[], ["opname_number"], ["stock_opname", "stock_opnames"]);
  addLabels((warehouses.data ?? []) as Row[], ["code", "name"], ["warehouse", "warehouses"]);
  addLabels((auditProducts.data ?? []) as Row[], ["sku", "name"], ["product", "products"]);
  const recentAudit: Row[] = auditRows.map((row): Row => ({
    ...row,
    actor_name: actorNames.get(String(row.user_id ?? "")) ?? "Sistem",
    entity_label: entityLabels.get(`${String(row.entity_type ?? "")}:${String(row.entity_id ?? "")}`) ?? "Dokumen terkait",
  }));
  const recentTransfers: Row[] = ((recentTransfersResult.data ?? []) as Row[]).map((row): Row => ({
    ...row,
    source_warehouse_label: warehouseLabel(row.source_warehouse),
    destination_warehouse_label: warehouseLabel(row.destination_warehouse),
  }));

  const errors = [productsCount.error, balancesResult.error, movementsResult.error, productsResult.error, transferCount.error, adjustmentCount.error, approvalCount.error, recentAuditResult.error, recentTransfersResult.error]
    .filter(Boolean).map((error) => error?.message ?? "Query gagal");
  return {
    metrics: {
      activeProducts: productsCount.count ?? 0, currentInventory, availableStock, lowStock: lowStock.length,
      incomingToday, outgoingToday, inTransit: transferCount.count ?? 0,
      pendingAdjustments: adjustmentCount.count ?? 0, pendingApprovals: approvalCount.count ?? 0,
    },
    chart: [...datePoints.values()], lowStock: lowStock.slice(0, 7), topProducts,
    recentAudit, recentTransfers, errors,
  };
}
