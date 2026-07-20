import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, assertWarehouseAccess, PERMISSIONS } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

type PickingInsert = Database["public"]["Tables"]["picking_lists"]["Insert"];
type PickingItemInsert = Database["public"]["Tables"]["picking_list_items"]["Insert"];

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: outboundId } = await params;
  let createdPickingId: string | null = null;
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.outboundComplete);
    assertPermission(access, PERMISSIONS.pickingManage);
    if (!access.organizationId) return NextResponse.json({ error: "Organization aktif tidak tersedia." }, { status: 403 });
    const supabase = await createClient();
    const [orderResult, itemsResult, reservationsResult, existingResult] = await Promise.all([
      supabase.from("outbound_orders").select("id,organization_id,warehouse_id,status").eq("id", outboundId).eq("organization_id", access.organizationId).maybeSingle(),
      supabase.from("outbound_order_items").select("id,product_id,requested_quantity,reserved_quantity").eq("outbound_order_id", outboundId),
      supabase.from("inventory_reservations").select("id,outbound_order_id,outbound_order_item_id,warehouse_id,location_id,product_id,quantity,status").eq("outbound_order_id", outboundId).eq("status", "active"),
      supabase.from("picking_lists").select("id,picking_number,status").eq("outbound_order_id", outboundId).limit(1).maybeSingle(),
    ]);
    if (orderResult.error || !orderResult.data) throw orderResult.error ?? new Error("Outbound order tidak ditemukan.");
    assertWarehouseAccess(access, orderResult.data.warehouse_id);
    if (itemsResult.error) throw itemsResult.error;
    if (reservationsResult.error) throw reservationsResult.error;
    if (existingResult.error) throw existingResult.error;
    if (existingResult.data && orderResult.data.status !== "confirmed") return NextResponse.json({ picking_id: existingResult.data.id, picking_number: existingResult.data.picking_number, existing: true });
    if (!existingResult.data && orderResult.data.status !== "confirmed") return NextResponse.json({ error: "Picking list hanya dapat dibuat dari outbound berstatus confirmed." }, { status: 409 });

    const items = itemsResult.data ?? [];
    const reservations = reservationsResult.data ?? [];
    if (!items.length || !reservations.length) return NextResponse.json({ error: "Reservation aktif untuk outbound ini belum lengkap." }, { status: 409 });
    const itemById = new Map(items.map((item) => [item.id, item]));
    const reservedByItem = new Map<string, number>();
    for (const reservation of reservations) {
      const item = itemById.get(reservation.outbound_order_item_id);
      if (!item || reservation.outbound_order_id !== outboundId || reservation.warehouse_id !== orderResult.data.warehouse_id || reservation.product_id !== item.product_id) {
        return NextResponse.json({ error: "Reservation tidak konsisten dengan outbound order." }, { status: 409 });
      }
      reservedByItem.set(item.id, (reservedByItem.get(item.id) ?? 0) + Number(reservation.quantity));
    }
    const fullyReserved = items.every((item) => Number(item.requested_quantity) > 0 && Number(item.reserved_quantity) === Number(item.requested_quantity) && reservedByItem.get(item.id) === Number(item.requested_quantity));
    if (!fullyReserved) return NextResponse.json({ error: "Seluruh requested quantity harus memiliki reservation aktif sebelum membuat picking list." }, { status: 409 });

    // The order UUID is also the picking UUID. This makes retries and double-clicks
    // converge on one row even though the remote schema has no unique outbound key.
    let pickingList = existingResult.data;
    if (!pickingList) {
      const pickingInsert: PickingInsert = {
        id: outboundId,
        organization_id: access.organizationId,
        outbound_order_id: outboundId,
        warehouse_id: orderResult.data.warehouse_id,
        picking_number: "",
        assigned_user_id: null,
        status: "pending",
      };
      const listInsert = await supabase.from("picking_lists").insert(pickingInsert).select("id,picking_number,status").single();
      if (listInsert.error && listInsert.error.code !== "23505") throw listInsert.error;
      if (listInsert.data) {
        pickingList = listInsert.data;
        createdPickingId = listInsert.data.id;
      } else {
        const retry = await supabase.from("picking_lists").select("id,picking_number,status").eq("outbound_order_id", outboundId).limit(1).maybeSingle();
        if (retry.error || !retry.data) throw retry.error ?? new Error("Picking list gagal dikunci secara idempotent.");
        pickingList = retry.data;
      }
    }
    const pickingItems: PickingItemInsert[] = reservations.map((reservation) => ({
      id: reservation.id,
      organization_id: access.organizationId!,
      picking_list_id: pickingList.id,
      outbound_order_item_id: reservation.outbound_order_item_id,
      product_id: reservation.product_id,
      source_location_id: reservation.location_id,
      required_quantity: Number(reservation.quantity),
      picked_quantity: 0,
      status: "pending",
    }));
    const itemInsert = await supabase.from("picking_list_items").upsert(pickingItems, { onConflict: "id", ignoreDuplicates: true });
    if (itemInsert.error) throw itemInsert.error;
    const orderUpdate = await supabase.from("outbound_orders").update({ status: "picking" }).eq("id", outboundId).eq("status", "confirmed");
    if (orderUpdate.error) throw orderUpdate.error;
    revalidatePath(`/outbound/${outboundId}`);
    revalidatePath("/outbound");
    revalidatePath("/picking");
    return NextResponse.json({ picking_id: pickingList.id, picking_number: pickingList.picking_number }, { status: createdPickingId ? 201 : 200 });
  } catch (error) {
    if (createdPickingId) {
      try {
        const supabase = await createClient();
        const [order, itemCount] = await Promise.all([
          supabase.from("outbound_orders").select("status").eq("id", outboundId).maybeSingle(),
          supabase.from("picking_list_items").select("id", { count: "exact", head: true }).eq("picking_list_id", createdPickingId),
        ]);
        if (order.data?.status === "confirmed" && (itemCount.count ?? 0) === 0) await supabase.from("picking_lists").delete().eq("id", createdPickingId);
      } catch { /* A later retry repairs any incomplete deterministic record. */ }
    }
    logServerError("outbound:create-picking", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
