import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertWarehouseAccess, hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const requestSchema = z.object({ action: z.enum(["request", "approve", "reject", "cancel_request", "process"]) });
type Client = Awaited<ReturnType<typeof createClient>>;
type Adjustment = { id: string; organization_id: string; adjustment_number: string; warehouse_id: string; adjustment_type: string; status: string; reason: string; requested_by: string | null };
type AdjustmentItem = { id: string; product_id: string; location_id: string; system_quantity: number; adjustment_quantity: number; final_quantity: number; batch_no: string; serial_no: string; expiry_date: string | null; reason: string | null };

async function loadAdjustment(supabase: Client, id: string) {
  const [adjustmentResult, itemsResult, approvalResult] = await Promise.all([
    supabase.from("stock_adjustments").select("id,organization_id,adjustment_number,warehouse_id,adjustment_type,status,reason,requested_by").eq("id", id).maybeSingle(),
    supabase.from("stock_adjustment_items").select("id,product_id,location_id,system_quantity,adjustment_quantity,final_quantity,batch_no,serial_no,expiry_date,reason").eq("stock_adjustment_id", id).order("created_at"),
    supabase.from("approval_requests").select("id,status,requested_by,assigned_approver_id").eq("reference_type", "stock_adjustment").eq("reference_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const error = adjustmentResult.error ?? itemsResult.error ?? approvalResult.error;
  if (error) throw error;
  return { adjustment: adjustmentResult.data as Adjustment | null, items: (itemsResult.data ?? []) as unknown as AdjustmentItem[], approval: approvalResult.data };
}

function balanceKey(item: Pick<AdjustmentItem, "product_id" | "location_id" | "batch_no" | "serial_no">) {
  return [item.product_id, item.location_id, item.batch_no || "", item.serial_no || ""].join(":");
}

async function validateIntegrity(supabase: Client, adjustment: Adjustment, items: AdjustmentItem[], requireAvailable: boolean) {
  if (!items.length) throw new Error("Stock adjustment belum memiliki item.");
  const locationIds = [...new Set(items.map((item) => item.location_id))];
  const productIds = [...new Set(items.map((item) => item.product_id))];
  const [warehouseResult, locationsResult, productsResult, balancesResult] = await Promise.all([
    supabase.from("warehouses").select("id,code,name").eq("id", adjustment.warehouse_id).maybeSingle(),
    supabase.from("warehouse_locations").select("id,code,name,warehouse_id,status,can_store_stock").in("id", locationIds),
    supabase.from("products").select("id,sku,name").in("id", productIds),
    supabase.from("inventory_balances").select("id,product_id,location_id,batch_no,serial_no,quantity_on_hand,quantity_reserved,quantity_available,quantity_damaged").eq("warehouse_id", adjustment.warehouse_id).in("product_id", productIds).in("location_id", locationIds),
  ]);
  const error = warehouseResult.error ?? locationsResult.error ?? productsResult.error ?? balancesResult.error;
  if (error) throw error;
  const warehouse = warehouseResult.data;
  const locations = new Map((locationsResult.data ?? []).map((location) => [location.id, location]));
  const products = new Map((productsResult.data ?? []).map((product) => [product.id, product]));
  const balances = new Map((balancesResult.data ?? []).map((balance) => [[balance.product_id,balance.location_id,balance.batch_no || "",balance.serial_no || ""].join(":"), balance]));
  const mapping = items.map((item) => {
    const location = locations.get(item.location_id);
    const product = products.get(item.product_id);
    const balance = balances.get(balanceKey(item));
    const available = Number(balance?.quantity_available ?? (Number(balance?.quantity_on_hand ?? 0) - Number(balance?.quantity_reserved ?? 0)));
    return { item, location, product, balance, available };
  });
  if (process.env.NODE_ENV === "development") console.info(`[adjustment:workflow:mapping] ${JSON.stringify({ adjustment: { id: adjustment.id, number: adjustment.adjustment_number, status: adjustment.status, type: adjustment.adjustment_type, warehouse }, items: mapping.map(({ item, location, product, balance, available }) => ({ item_id: item.id, location, product, balance: balance ? { id: balance.id, on_hand: balance.quantity_on_hand, reserved: balance.quantity_reserved, available, damaged: balance.quantity_damaged } : null, snapshot: { system: item.system_quantity, adjustment: item.adjustment_quantity, final: item.final_quantity } })) })}`);
  for (const { item, location, balance, available } of mapping) {
    if (!location || location.warehouse_id !== adjustment.warehouse_id) throw new Error("Warehouse adjustment berbeda dengan warehouse lokasi item.");
    if (location.status !== "available" || !location.can_store_stock) throw new Error("Lokasi item tidak tersedia untuk menyimpan inventory.");
    if (!balance && ["damaged", "decrease", "lost"].includes(adjustment.adjustment_type)) throw new Error("Balance inventory lokasi tidak ditemukan.");
    const quantity = Math.abs(Number(item.adjustment_quantity));
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Quantity adjustment tidak valid.");
    if (Math.abs(Number(item.final_quantity) - (Number(item.system_quantity) + Number(item.adjustment_quantity))) > 0.000001) throw new Error("Final quantity item tidak konsisten.");
    if (requireAvailable && ["damaged", "decrease", "lost"].includes(adjustment.adjustment_type) && quantity > available + 0.000001) throw new Error("Available stock lokasi tidak mencukupi untuk adjustment.");
  }
  return mapping;
}

function requireManage(permissions: string[]) {
  if (!permissions.includes(PERMISSIONS.inventoryAdjust) && !permissions.includes("*")) throw new Error("PERMISSION_DENIED");
}

function requireApproval(permissions: string[]) {
  if (![PERMISSIONS.inventoryAdjust, PERMISSIONS.approvalManage, "*"].some((permission) => permissions.includes(permission))) throw new Error("PERMISSION_DENIED");
}

function revalidateAdjustment(id: string) {
  revalidatePath(`/stock-adjustments/${id}`);
  revalidatePath("/stock-adjustments");
  revalidatePath("/approvals");
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  revalidatePath("/audit-logs");
}

async function syncCompletedStockOpname(supabase: Client, adjustmentId: string, userId: string, now: string) {
  const opnameResult = await supabase.from("stock_opnames").select("id,status,reviewed_by").eq("id", adjustmentId).maybeSingle();
  if (opnameResult.error) throw opnameResult.error;
  if (!opnameResult.data || opnameResult.data.status === "completed") return false;
  if (opnameResult.data.status !== "adjustment_pending") return false;
  const updateResult = await supabase.from("stock_opnames").update({
    status: "completed",
    reviewed_by: opnameResult.data.reviewed_by ?? userId,
    completed_at: now,
  }).eq("id", adjustmentId).eq("status", "adjustment_pending").select("id").maybeSingle();
  if (updateResult.error) throw updateResult.error;
  revalidatePath(`/stock-opname/${adjustmentId}`);
  revalidatePath("/stock-opname");
  return Boolean(updateResult.data);
}

async function ensureApprovalRequest(supabase: Client, adjustment: Adjustment, userId: string, now: string) {
  const existing = await supabase.from("approval_requests").select("id,status").eq("reference_type", "stock_adjustment").eq("reference_id", adjustment.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return existing.data;
  const { data, error } = await supabase.from("approval_requests").insert({ id: adjustment.id, organization_id: adjustment.organization_id, approval_type: "stock_adjustment", reference_type: "stock_adjustment", reference_id: adjustment.id, requested_by: userId, requested_at: now, request_notes: adjustment.reason, status: "pending" }).select("id,status").single();
  if (error && error.code !== "23505") throw error;
  if (data) return data;
  const retry = await supabase.from("approval_requests").select("id,status").eq("id", adjustment.id).maybeSingle();
  if (retry.error || !retry.data) throw retry.error ?? new Error("Approval request belum berhasil dibuat.");
  return retry.data;
}

async function processItems(supabase: Client, adjustment: Adjustment, items: AdjustmentItem[]) {
  await validateIntegrity(supabase, adjustment, items, true);
  for (const item of items) {
    const signedQuantity = Number(item.adjustment_quantity);
    const quantity = Math.abs(signedQuantity);
    const movementType = adjustment.adjustment_type === "damaged"
      ? "DAMAGED"
      : adjustment.adjustment_type === "correction"
        ? signedQuantity < 0 ? "ADJUSTMENT_OUT" : "ADJUSTMENT_IN"
        : ["decrease", "lost"].includes(adjustment.adjustment_type) ? "ADJUSTMENT_OUT" : "ADJUSTMENT_IN";
    const outgoing = ["DAMAGED", "ADJUSTMENT_OUT"].includes(movementType);
    const { error } = await supabase.rpc("post_inventory_movement", {
      p_movement_type: movementType,
      p_product_id: item.product_id,
      p_quantity: quantity,
      ...(outgoing ? { p_source_warehouse_id: adjustment.warehouse_id, p_source_location_id: item.location_id } : { p_destination_warehouse_id: adjustment.warehouse_id, p_destination_location_id: item.location_id }),
      p_batch_no: item.batch_no || "",
      p_serial_no: item.serial_no || "",
      p_expiry_date: item.expiry_date ?? undefined,
      p_reference_type: "stock_adjustment_item",
      p_reference_id: item.id,
      p_notes: item.reason || adjustment.reason,
      p_idempotency_key: `stock-adjustment:${adjustment.id}:${item.id}:v1`,
    });
    if (error) throw error;
  }
}

function adjustmentErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : error && typeof error === "object" && "message" in error ? String(error.message) : "";
  if (/warehouse adjustment berbeda|warehouse lokasi/i.test(message)) return "Warehouse adjustment harus sama dengan warehouse lokasi seluruh item.";
  if (/available stock|insufficient|source inventory balance|balance inventory/i.test(message)) return "Available stock lokasi tidak mencukupi untuk adjustment.";
  if (/permission|row-level security|42501/i.test(message)) return "Anda tidak memiliki izin memproses stock adjustment ini.";
  if (/final quantity|quantity adjustment|lokasi item/i.test(message)) return message;
  return toUserMessage(error);
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "ID stock adjustment tidak valid." }, { status: 400 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aksi stock adjustment tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    const supabase = await createClient();
    const { adjustment, items, approval } = await loadAdjustment(supabase, id);
    if (!adjustment) return NextResponse.json({ error: "Stock adjustment tidak ditemukan." }, { status: 404 });
    if (!access.organizationId || adjustment.organization_id !== access.organizationId) return NextResponse.json({ error: "Stock adjustment berada di organisasi lain." }, { status: 403 });
    assertWarehouseAccess(access, adjustment.warehouse_id);
    const action = parsed.data.action;
    const permissions = access.permissions;
    const now = new Date().toISOString();

    if (action === "request") {
      requireManage(permissions);
      if (!["draft", "pending_approval"].includes(adjustment.status)) return NextResponse.json({ already_processed: true, status: adjustment.status });
      await validateIntegrity(supabase, adjustment, items, true);
      await ensureApprovalRequest(supabase, adjustment, access.userId, now);
      if (adjustment.status === "pending_approval") return NextResponse.json({ already_processed: true, status: adjustment.status });
      const { data, error } = await supabase.from("stock_adjustments").update({ status: "pending_approval", requested_by: access.userId, requested_at: now }).eq("id", id).eq("status", "draft").select("id").maybeSingle();
      if (error) throw error;
      revalidateAdjustment(id);
      return NextResponse.json({ requested: Boolean(data), already_processed: !data });
    }

    if (action === "approve" || action === "reject") {
      requireApproval(permissions);
      const targetStatus = action === "approve" ? "approved" : "rejected";
      if (!["pending_approval", targetStatus].includes(adjustment.status)) return NextResponse.json({ error: "Adjustment tidak lagi menunggu approval." }, { status: 409 });
      if (action === "approve") await validateIntegrity(supabase, adjustment, items, true);
      let changed = false;
      if (adjustment.status === "pending_approval") {
        const values = action === "approve" ? { status: targetStatus, approved_by: access.userId, approved_at: now } : { status: targetStatus, decision_notes: "Ditolak melalui workflow stock adjustment." };
        const result = await supabase.from("stock_adjustments").update(values).eq("id", id).eq("status", "pending_approval").select("id").maybeSingle();
        if (result.error) throw result.error;
        changed = Boolean(result.data);
      }
      const approvalId = approval?.id ?? id;
      const approvalUpdate = await supabase.from("approval_requests").update({ status: action === "approve" ? "approved" : "rejected", assigned_approver_id: access.userId, decided_at: now, decision_notes: action === "reject" ? "Ditolak melalui workflow stock adjustment." : null }).eq("id", approvalId).in("status", ["pending", action === "approve" ? "approved" : "rejected"]);
      if (approvalUpdate.error) throw approvalUpdate.error;
      revalidateAdjustment(id);
      return NextResponse.json({ status: targetStatus, already_processed: !changed });
    }

    if (action === "cancel_request") {
      requireApproval(permissions);
      if (adjustment.status === "cancelled") return NextResponse.json({ already_processed: true, status: adjustment.status });
      if (adjustment.status !== "pending_approval") return NextResponse.json({ error: "Hanya permintaan pending yang dapat dibatalkan." }, { status: 409 });
      const result = await supabase.from("stock_adjustments").update({ status: "cancelled", decision_notes: "Permintaan dibatalkan." }).eq("id", id).eq("status", "pending_approval").select("id").maybeSingle();
      if (result.error) throw result.error;
      const approvalUpdate = await supabase.from("approval_requests").update({ status: "cancelled", decided_at: now, decision_notes: "Permintaan dibatalkan." }).eq("id", approval?.id ?? id).eq("status", "pending");
      if (approvalUpdate.error) throw approvalUpdate.error;
      revalidateAdjustment(id);
      return NextResponse.json({ cancelled: true, already_processed: !result.data });
    }

    requireManage(permissions);
    if (adjustment.status === "completed") {
      await syncCompletedStockOpname(supabase, id, access.userId, now);
      revalidateAdjustment(id);
      return NextResponse.json({ completed: true, already_processed: true });
    }
    if (adjustment.status !== "approved") return NextResponse.json({ error: "Adjustment harus disetujui sebelum diproses." }, { status: 409 });
    await processItems(supabase, adjustment, items);
    const result = await supabase.from("stock_adjustments").update({ status: "completed", completed_at: now }).eq("id", id).eq("status", "approved").select("id").maybeSingle();
    if (result.error) throw result.error;
    await syncCompletedStockOpname(supabase, id, access.userId, now);
    revalidateAdjustment(id);
    return NextResponse.json({ completed: true, already_processed: !result.data });
  } catch (error) {
    logServerError("stock-adjustments:workflow", error);
    return NextResponse.json({ error: adjustmentErrorMessage(error) }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "ID stock adjustment tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    if (!hasPermission(access, PERMISSIONS.inventoryAdjust)) return NextResponse.json({ error: "Anda tidak memiliki izin menghapus draft adjustment." }, { status: 403 });
    const supabase = await createClient();
    const current = await supabase.from("stock_adjustments").select("id,status,organization_id,warehouse_id").eq("id", id).maybeSingle();
    if (current.error) throw current.error;
    if (!current.data) return NextResponse.json({ deleted: true, already_deleted: true });
    if (current.data.organization_id !== access.organizationId) return NextResponse.json({ error: "Stock adjustment berada di organisasi lain." }, { status: 403 });
    assertWarehouseAccess(access, current.data.warehouse_id);
    if (current.data.status !== "draft") return NextResponse.json({ error: "Hanya draft adjustment yang dapat dihapus." }, { status: 409 });
    const result = await supabase.from("stock_adjustments").delete().eq("id", id).eq("status", "draft");
    if (result.error) throw result.error;
    revalidateAdjustment(id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    logServerError("stock-adjustments:delete", error);
    return NextResponse.json({ error: adjustmentErrorMessage(error) }, { status: 400 });
  }
}
