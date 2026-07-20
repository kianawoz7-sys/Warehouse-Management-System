import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertWarehouseAccess, hasPermission, PERMISSIONS, type AccessContext } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({
    action: z.literal("save_count"),
    item_id: z.uuid("Item stock opname tidak valid."),
    counted_quantity: z.number("Quantity hasil hitung wajib berupa angka.").min(0, "Quantity hasil hitung tidak boleh negatif."),
    notes: z.string().trim().max(500, "Catatan maksimal 500 karakter.").optional(),
  }),
  z.object({ action: z.literal("finish_counting") }),
  z.object({ action: z.literal("return_counting") }),
  z.object({ action: z.literal("approve_results") }),
]);

type Client = Awaited<ReturnType<typeof createClient>>;
type Opname = Database["public"]["Tables"]["stock_opnames"]["Row"];
type OpnameItem = Database["public"]["Tables"]["stock_opname_items"]["Row"];

async function loadOpname(supabase: Client, id: string) {
  const [opnameResult, itemsResult] = await Promise.all([
    supabase.from("stock_opnames").select("*").eq("id", id).maybeSingle(),
    supabase.from("stock_opname_items").select("*").eq("stock_opname_id", id).order("created_at"),
  ]);
  const error = opnameResult.error ?? itemsResult.error;
  if (error) throw error;
  return {
    opname: opnameResult.data as Opname | null,
    items: (itemsResult.data ?? []) as OpnameItem[],
  };
}

async function validateScope(supabase: Client, opname: Opname, items: OpnameItem[]) {
  if (!items.length) throw new Error("Stock opname belum memiliki count item.");
  const locationIds = [...new Set([opname.location_id, ...items.map((item) => item.location_id)].filter((value): value is string => Boolean(value)))];
  const productIds = [...new Set(items.map((item) => item.product_id))];
  const [warehouseResult, locationsResult, productsResult, balancesResult] = await Promise.all([
    supabase.from("warehouses").select("id,code,name").eq("id", opname.warehouse_id).maybeSingle(),
    supabase.from("warehouse_locations").select("id,warehouse_id,code,name,status,can_store_stock").in("id", locationIds),
    supabase.from("products").select("id,sku,name").in("id", productIds),
    supabase.from("inventory_balances").select("id,product_id,location_id,batch_no,serial_no,quantity_on_hand,quantity_reserved,quantity_available,quantity_damaged").eq("warehouse_id", opname.warehouse_id).in("product_id", productIds).in("location_id", locationIds),
  ]);
  const error = warehouseResult.error ?? locationsResult.error ?? productsResult.error ?? balancesResult.error;
  if (error) throw error;
  const locations = new Map((locationsResult.data ?? []).map((location) => [location.id, location]));
  const products = new Map((productsResult.data ?? []).map((product) => [product.id, product]));
  const balances = new Map((balancesResult.data ?? []).map((balance) => [[balance.product_id, balance.location_id, balance.batch_no || "", balance.serial_no || ""].join(":"), balance]));
  const mapping = items.map((item) => ({
    item,
    location: locations.get(item.location_id),
    product: products.get(item.product_id),
    balance: balances.get([item.product_id, item.location_id, item.batch_no || "", item.serial_no || ""].join(":")),
  }));
  if (process.env.NODE_ENV === "development") {
    console.info(`[stock-opname:workflow:mapping] ${JSON.stringify({
      opname: { id: opname.id, number: opname.opname_number, status: opname.status, warehouse: warehouseResult.data, selected_location_id: opname.location_id },
      items: mapping.map(({ item, location, product, balance }) => ({
        item_id: item.id,
        location,
        product,
        snapshot: { system: item.system_quantity, counted: item.counted_quantity, difference: item.difference },
        current_balance: balance ? { id: balance.id, on_hand: balance.quantity_on_hand, reserved: balance.quantity_reserved, available: balance.quantity_available, damaged: balance.quantity_damaged } : null,
      })),
    })}`);
  }
  if (!warehouseResult.data) throw new Error("Warehouse stock opname tidak ditemukan.");
  if (opname.location_id && locations.get(opname.location_id)?.warehouse_id !== opname.warehouse_id) {
    throw new Error("Lokasi stock opname tidak termasuk dalam warehouse yang dipilih.");
  }
  for (const { location, product } of mapping) {
    if (!location || location.warehouse_id !== opname.warehouse_id) throw new Error("Lokasi stock opname tidak termasuk dalam warehouse yang dipilih.");
    if (!product) throw new Error("Produk stock opname tidak ditemukan.");
  }
  return mapping;
}

function canCount(access: AccessContext) {
  return hasPermission(access, PERMISSIONS.opnameCreate) || hasPermission(access, PERMISSIONS.inventoryAdjust);
}

function canReview(access: AccessContext) {
  return hasPermission(access, PERMISSIONS.opnameApprove) || hasPermission(access, PERMISSIONS.inventoryAdjust);
}

function revalidateOpname(id: string) {
  revalidatePath(`/stock-opname/${id}`);
  revalidatePath("/stock-opname");
  revalidatePath("/stock-adjustments");
  revalidatePath("/approvals");
  revalidatePath("/audit-logs");
}

async function ensureCorrectionAdjustment(supabase: Client, opname: Opname, items: OpnameItem[], userId: string, now: string) {
  const differences = items.filter((item) => Number(item.difference) !== 0);
  const reason = `Koreksi hasil ${opname.opname_number}`;
  const adjustmentInsert: Database["public"]["Tables"]["stock_adjustments"]["Insert"] = {
    id: opname.id,
    organization_id: opname.organization_id,
    adjustment_number: "",
    warehouse_id: opname.warehouse_id,
    adjustment_type: "correction",
    reason,
    status: "pending_approval",
    requested_by: userId,
    requested_at: now,
  };
  const insertResult = await supabase.from("stock_adjustments").upsert(adjustmentInsert, { onConflict: "id", ignoreDuplicates: true });
  if (insertResult.error) throw insertResult.error;
  const existingResult = await supabase.from("stock_adjustments").select("id,organization_id,warehouse_id,adjustment_type,status,adjustment_number").eq("id", opname.id).maybeSingle();
  if (existingResult.error) throw existingResult.error;
  const adjustment = existingResult.data;
  if (!adjustment || adjustment.organization_id !== opname.organization_id || adjustment.warehouse_id !== opname.warehouse_id || adjustment.adjustment_type !== "correction") {
    throw new Error("Adjustment hasil opname bertabrakan dengan dokumen lain.");
  }
  if (!["pending_approval", "approved", "completed"].includes(adjustment.status)) {
    throw new Error("Status adjustment hasil opname tidak valid untuk dilanjutkan.");
  }

  const adjustmentItems: Database["public"]["Tables"]["stock_adjustment_items"]["Insert"][] = differences.map((item) => ({
    id: item.id,
    organization_id: opname.organization_id,
    stock_adjustment_id: opname.id,
    product_id: item.product_id,
    location_id: item.location_id,
    batch_no: item.batch_no,
    serial_no: item.serial_no,
    system_quantity: item.system_quantity,
    adjustment_quantity: Number(item.difference),
    final_quantity: Number(item.counted_quantity),
    reason: item.notes || reason,
  }));
  const itemsResult = await supabase.from("stock_adjustment_items").upsert(adjustmentItems, { onConflict: "id", ignoreDuplicates: true });
  if (itemsResult.error) throw itemsResult.error;
  const storedItemsResult = await supabase.from("stock_adjustment_items").select("id,product_id,location_id,system_quantity,adjustment_quantity,final_quantity").eq("stock_adjustment_id", opname.id);
  if (storedItemsResult.error) throw storedItemsResult.error;
  if ((storedItemsResult.data ?? []).length !== differences.length) throw new Error("Item adjustment hasil opname belum lengkap.");
  for (const source of differences) {
    const stored = (storedItemsResult.data ?? []).find((item) => item.id === source.id);
    if (!stored || stored.product_id !== source.product_id || stored.location_id !== source.location_id || Number(stored.system_quantity) !== Number(source.system_quantity) || Number(stored.adjustment_quantity) !== Number(source.difference) || Number(stored.final_quantity) !== Number(source.counted_quantity)) {
      throw new Error("Item adjustment hasil opname tidak konsisten dengan hasil counting.");
    }
  }

  const approvalInsert: Database["public"]["Tables"]["approval_requests"]["Insert"] = {
    id: opname.id,
    organization_id: opname.organization_id,
    approval_type: "stock_adjustment",
    reference_type: "stock_adjustment",
    reference_id: opname.id,
    requested_by: userId,
    requested_at: now,
    request_notes: reason,
    status: "pending",
  };
  const approvalResult = await supabase.from("approval_requests").upsert(approvalInsert, { onConflict: "id", ignoreDuplicates: true });
  if (approvalResult.error) throw approvalResult.error;
  return adjustment;
}

function workflowError(error: unknown) {
  const message = error instanceof Error ? error.message : error && typeof error === "object" && "message" in error ? String(error.message) : "";
  if (/permission|row-level security|42501/i.test(message)) return "Anda tidak memiliki izin menjalankan workflow stock opname ini.";
  if (/lokasi stock opname|count item|belum dihitung|quantity hasil hitung|adjustment hasil opname|produk stock opname|warehouse stock opname/i.test(message)) return message;
  return toUserMessage(error);
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "ID stock opname tidak valid." }, { status: 400 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Aksi stock opname tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    const supabase = await createClient();
    const { opname, items } = await loadOpname(supabase, id);
    if (!opname) return NextResponse.json({ error: "Stock opname tidak ditemukan." }, { status: 404 });
    if (!access.organizationId || opname.organization_id !== access.organizationId) return NextResponse.json({ error: "Stock opname berada di organisasi lain." }, { status: 403 });
    assertWarehouseAccess(access, opname.warehouse_id);
    await validateScope(supabase, opname, items);
    const now = new Date().toISOString();
    const payload = parsed.data;
    const action = payload.action;

    if (action === "start") {
      if (!canCount(access)) return NextResponse.json({ error: "Anda tidak memiliki izin memulai counting." }, { status: 403 });
      if (opname.status === "counting") return NextResponse.json({ status: "counting", already_processed: true });
      if (opname.status !== "draft") return NextResponse.json({ error: "Stock opname tidak lagi berstatus draft." }, { status: 409 });
      const result = await supabase.from("stock_opnames").update({ status: "counting", started_at: now }).eq("id", id).eq("status", "draft").select("id").maybeSingle();
      if (result.error) throw result.error;
      revalidateOpname(id);
      return NextResponse.json({ status: "counting", already_processed: !result.data });
    }

    if (action === "save_count") {
      if (!canCount(access)) return NextResponse.json({ error: "Anda tidak memiliki izin menyimpan hasil counting." }, { status: 403 });
      if (opname.status !== "counting") return NextResponse.json({ error: "Hasil hitung hanya dapat disimpan saat status Counting." }, { status: 409 });
      const item = items.find((candidate) => candidate.id === payload.item_id);
      if (!item) return NextResponse.json({ error: "Count item tidak termasuk dalam stock opname ini." }, { status: 404 });
      const countedQuantity = payload.counted_quantity;
      const result = await supabase.from("stock_opname_items").update({
        counted_quantity: countedQuantity,
        counted_by: access.userId,
        counted_at: now,
        notes: payload.notes?.trim() || null,
      }).eq("id", item.id).eq("stock_opname_id", id).select("id,difference").maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) return NextResponse.json({ error: "Count item tidak berhasil diperbarui." }, { status: 409 });
      revalidateOpname(id);
      return NextResponse.json({ saved: true, difference: result.data.difference });
    }

    if (action === "finish_counting") {
      if (!canCount(access)) return NextResponse.json({ error: "Anda tidak memiliki izin menyelesaikan counting." }, { status: 403 });
      if (opname.status === "review") return NextResponse.json({ status: "review", already_processed: true });
      if (opname.status !== "counting") return NextResponse.json({ error: "Stock opname tidak sedang dalam tahap Counting." }, { status: 409 });
      if (items.some((item) => item.counted_quantity === null)) return NextResponse.json({ error: "Semua item wajib dihitung sebelum counting diselesaikan." }, { status: 400 });
      const result = await supabase.from("stock_opnames").update({ status: "review" }).eq("id", id).eq("status", "counting").select("id").maybeSingle();
      if (result.error) throw result.error;
      revalidateOpname(id);
      return NextResponse.json({ status: "review", already_processed: !result.data });
    }

    if (action === "return_counting") {
      if (!canReview(access)) return NextResponse.json({ error: "Anda tidak memiliki izin mengembalikan hasil ke Counting." }, { status: 403 });
      if (opname.status === "counting") return NextResponse.json({ status: "counting", already_processed: true });
      if (opname.status !== "review") return NextResponse.json({ error: "Hanya hasil pada tahap Review yang dapat dikembalikan." }, { status: 409 });
      const result = await supabase.from("stock_opnames").update({ status: "counting", reviewed_by: null }).eq("id", id).eq("status", "review").select("id").maybeSingle();
      if (result.error) throw result.error;
      revalidateOpname(id);
      return NextResponse.json({ status: "counting", already_processed: !result.data });
    }

    if (!canReview(access)) return NextResponse.json({ error: "Anda tidak memiliki izin menyetujui hasil stock opname." }, { status: 403 });
    if (["adjustment_pending", "completed"].includes(opname.status)) return NextResponse.json({ status: opname.status, already_processed: true, adjustment_id: opname.status === "adjustment_pending" ? id : undefined });
    if (opname.status !== "review") return NextResponse.json({ error: "Stock opname harus berada pada tahap Review." }, { status: 409 });
    if (items.some((item) => item.counted_quantity === null || item.difference === null)) return NextResponse.json({ error: "Semua item wajib dihitung sebelum hasil disetujui." }, { status: 400 });
    const hasDifference = items.some((item) => Number(item.difference) !== 0);
    if (!hasDifference) {
      const result = await supabase.from("stock_opnames").update({ status: "completed", reviewed_by: access.userId, completed_at: now }).eq("id", id).eq("status", "review").select("id").maybeSingle();
      if (result.error) throw result.error;
      revalidateOpname(id);
      return NextResponse.json({ status: "completed", already_processed: !result.data });
    }
    const adjustment = await ensureCorrectionAdjustment(supabase, opname, items, access.userId, now);
    const result = await supabase.from("stock_opnames").update({ status: "adjustment_pending", reviewed_by: access.userId }).eq("id", id).eq("status", "review").select("id").maybeSingle();
    if (result.error) throw result.error;
    revalidateOpname(id);
    return NextResponse.json({ status: "adjustment_pending", adjustment_id: adjustment.id, adjustment_number: adjustment.adjustment_number, already_processed: !result.data });
  } catch (error) {
    logServerError("stock-opname:workflow", error);
    return NextResponse.json({ error: workflowError(error) }, { status: 400 });
  }
}
