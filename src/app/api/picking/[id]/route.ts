import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, assertWarehouseAccess, PERMISSIONS } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign"), assigned_user_id: z.uuid() }),
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("confirm_item"), item_id: z.uuid(), picked_quantity: z.number().nonnegative().finite() }),
  z.object({ action: z.literal("complete") }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id: pickingId }, parsed] = await Promise.all([params, request.json().catch(() => null).then((body) => schema.safeParse(body))]);
  if (!parsed.success) return NextResponse.json({ error: "Permintaan picking tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.pickingManage);
    const supabase = await createClient();
    const listResult = await supabase.from("picking_lists").select("id,organization_id,warehouse_id,outbound_order_id,assigned_user_id,status,started_at").eq("id", pickingId).maybeSingle();
    if (listResult.error || !listResult.data) throw listResult.error ?? new Error("Picking list tidak ditemukan.");
    const list = listResult.data;
    if (!access.organizationId || list.organization_id !== access.organizationId) return NextResponse.json({ error: "Picking task berada di organisasi lain." }, { status: 403 });
    assertWarehouseAccess(access, list.warehouse_id);
    if (parsed.data.action === "assign") {
      if (list.status === "assigned" && list.assigned_user_id === parsed.data.assigned_user_id) return NextResponse.json({ ok: true, already_processed: true });
      if (!["pending", "assigned"].includes(list.status)) return NextResponse.json({ error: "Picker tidak dapat diubah setelah picking dimulai." }, { status: 409 });
      const profile = await supabase.from("profiles").select("id").eq("id", parsed.data.assigned_user_id).eq("organization_id", access.organizationId!).eq("is_active", true).maybeSingle();
      if (profile.error || !profile.data) return NextResponse.json({ error: "Picker aktif tidak ditemukan pada organization ini." }, { status: 409 });
      const update = await supabase.from("picking_lists").update({ assigned_user_id: parsed.data.assigned_user_id, status: "assigned" }).eq("id", pickingId);
      if (update.error) throw update.error;
    } else if (parsed.data.action === "start") {
      if (["in_progress", "completed"].includes(list.status)) return NextResponse.json({ ok: true, already_processed: true, status: list.status });
      if (!["pending", "assigned"].includes(list.status)) return NextResponse.json({ error: "Picking sudah dimulai atau telah selesai." }, { status: 409 });
      if (!list.assigned_user_id) return NextResponse.json({ error: "Assign picker sebelum memulai picking." }, { status: 409 });
      const now = new Date().toISOString();
      const update = await supabase.from("picking_lists").update({ status: "in_progress", started_at: list.started_at ?? now }).eq("id", pickingId).in("status", ["pending", "assigned"]);
      if (update.error) throw update.error;
    } else if (parsed.data.action === "confirm_item") {
      if (list.status !== "in_progress") return NextResponse.json({ error: "Mulai picking sebelum mengonfirmasi quantity." }, { status: 409 });
      const itemResult = await supabase.from("picking_list_items").select("id,outbound_order_item_id,required_quantity").eq("id", parsed.data.item_id).eq("picking_list_id", pickingId).maybeSingle();
      if (itemResult.error || !itemResult.data) throw itemResult.error ?? new Error("Item picking tidak ditemukan.");
      if (parsed.data.picked_quantity > Number(itemResult.data.required_quantity)) return NextResponse.json({ error: "Picked quantity tidak boleh melebihi required quantity." }, { status: 409 });
      const itemStatus = parsed.data.picked_quantity === Number(itemResult.data.required_quantity) ? "completed" : parsed.data.picked_quantity > 0 ? "short" : "in_progress";
      const itemUpdate = await supabase.from("picking_list_items").update({ picked_quantity: parsed.data.picked_quantity, status: itemStatus }).eq("id", itemResult.data.id).eq("picking_list_id", pickingId);
      if (itemUpdate.error) throw itemUpdate.error;
      const siblingResult = await supabase.from("picking_list_items").select("picked_quantity").eq("picking_list_id", pickingId).eq("outbound_order_item_id", itemResult.data.outbound_order_item_id);
      if (siblingResult.error) throw siblingResult.error;
      const totalPicked = (siblingResult.data ?? []).reduce((total, row) => total + Number(row.picked_quantity), 0);
      const outboundItemUpdate = await supabase.from("outbound_order_items").update({ picked_quantity: totalPicked }).eq("id", itemResult.data.outbound_order_item_id).eq("outbound_order_id", list.outbound_order_id);
      if (outboundItemUpdate.error) throw outboundItemUpdate.error;
    } else {
      assertPermission(access, PERMISSIONS.outboundComplete);
      if (list.status === "completed") return NextResponse.json({ ok: true, already_processed: true, status: list.status });
      const itemsResult = await supabase.from("picking_list_items").select("outbound_order_item_id,required_quantity,picked_quantity").eq("picking_list_id", pickingId);
      if (itemsResult.error) throw itemsResult.error;
      const items = itemsResult.data ?? [];
      if (!items.length || items.some((item) => Number(item.picked_quantity) !== Number(item.required_quantity))) return NextResponse.json({ error: "Seluruh item harus fully picked sebelum menyelesaikan picking." }, { status: 409 });
      const totals = new Map<string, number>();
      for (const item of items) totals.set(item.outbound_order_item_id, (totals.get(item.outbound_order_item_id) ?? 0) + Number(item.picked_quantity));
      for (const [outboundItemId, quantity] of totals) {
        const update = await supabase.from("outbound_order_items").update({ picked_quantity: quantity }).eq("id", outboundItemId).eq("outbound_order_id", list.outbound_order_id);
        if (update.error) throw update.error;
      }
      const now = new Date().toISOString();
      const [listUpdate, orderUpdate] = await Promise.all([
        supabase.from("picking_lists").update({ status: "completed", started_at: list.started_at ?? now, completed_at: now }).eq("id", pickingId).eq("status", "in_progress"),
        supabase.from("outbound_orders").update({ status: "picked" }).eq("id", list.outbound_order_id).eq("status", "picking"),
      ]);
      if (listUpdate.error) throw listUpdate.error;
      if (orderUpdate.error) throw orderUpdate.error;
    }
    revalidatePath(`/picking/${pickingId}`);
    revalidatePath("/picking");
    revalidatePath(`/outbound/${list.outbound_order_id}`);
    revalidatePath("/outbound");
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("picking:workflow", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
