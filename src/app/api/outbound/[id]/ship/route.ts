import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, assertWarehouseAccess, PERMISSIONS } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: outboundId } = await params;
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.outboundComplete);
    const supabase = await createClient();
    const [order, items, picking, packing, reservations] = await Promise.all([
      supabase.from("outbound_orders").select("id,organization_id,warehouse_id,status").eq("id", outboundId).maybeSingle(),
      supabase.from("outbound_order_items").select("requested_quantity,reserved_quantity,picked_quantity,shipped_quantity").eq("outbound_order_id", outboundId),
      supabase.from("picking_lists").select("id").eq("outbound_order_id", outboundId).eq("status", "completed").limit(1).maybeSingle(),
      supabase.from("packing_orders").select("id").eq("outbound_order_id", outboundId).eq("status", "ready_to_ship").maybeSingle(),
      supabase.from("inventory_reservations").select("id,status").eq("outbound_order_id", outboundId),
    ]);
    if (order.error || !order.data) throw order.error ?? new Error("Outbound order tidak ditemukan.");
    if (items.error || picking.error || packing.error || reservations.error) throw items.error ?? picking.error ?? packing.error ?? reservations.error;
    if (!access.organizationId || order.data.organization_id !== access.organizationId) return NextResponse.json({ error: "Outbound order berada di organisasi lain." }, { status: 403 });
    assertWarehouseAccess(access, order.data.warehouse_id);
    const alreadyFullyShipped = Boolean(items.data?.length) && items.data!.every((item) => Number(item.shipped_quantity) >= Number(item.requested_quantity));
    if (["shipped", "completed"].includes(order.data.status)) {
      if (!alreadyFullyShipped) return NextResponse.json({ error: "Status outbound tidak konsisten dengan shipped quantity." }, { status: 409 });
      return NextResponse.json({ ok: true, already_processed: true, status: order.data.status });
    }
    const validItems = Boolean(items.data?.length) && items.data!.every((item) => Number(item.picked_quantity) === Number(item.requested_quantity) && Number(item.reserved_quantity) + Number(item.shipped_quantity) === Number(item.requested_quantity));
    if (order.data.status !== "ready_to_ship" || !validItems || !picking.data || !packing.data) return NextResponse.json({ error: "Ship hanya tersedia setelah fully reserved, picking completed, dan packing ready_to_ship." }, { status: 409 });
    for (const reservation of (reservations.data ?? []).filter((row) => row.status === "active")) {
      const result = await supabase.rpc("finish_inventory_reservation", { p_reservation_id: reservation.id, p_consume: true, p_notes: "Outbound shipped after packing ready_to_ship" });
      if (result.error) {
        const current = await supabase.from("inventory_reservations").select("status").eq("id", reservation.id).maybeSingle();
        if (current.error || current.data?.status !== "consumed") throw result.error;
      }
    }
    const finalItems = await supabase.from("outbound_order_items").select("requested_quantity,shipped_quantity").eq("outbound_order_id", outboundId);
    if (finalItems.error || !finalItems.data?.length || finalItems.data.some((item) => Number(item.shipped_quantity) !== Number(item.requested_quantity))) throw finalItems.error ?? new Error("Shipment quantity belum lengkap.");
    const update = await supabase.from("outbound_orders").update({ status: "shipped", shipped_at: new Date().toISOString() }).eq("id", outboundId).eq("status", "ready_to_ship");
    if (update.error) throw update.error;
    revalidatePath(`/outbound/${outboundId}`);
    revalidatePath("/outbound");
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("outbound:ship", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
