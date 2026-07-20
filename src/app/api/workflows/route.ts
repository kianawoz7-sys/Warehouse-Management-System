import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, assertWarehouseAccess, PERMISSIONS } from "@/lib/auth/permissions";
import { toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("receive_goods_receipt_item"), item_id: z.uuid(), quantity: z.number().positive().finite(), destination_location_id: z.uuid(), request_id: z.uuid() }),
  z.object({ action: z.literal("reserve_outbound_stock"), item_id: z.uuid(), location_id: z.uuid(), quantity: z.number().positive().finite(), batch_no: z.string().max(100).optional(), serial_no: z.string().max(100).optional() }),
  z.object({ action: z.literal("finish_inventory_reservation"), reservation_id: z.uuid(), consume: z.boolean(), notes: z.string().max(500).optional() }),
]);

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan workflow tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    const supabase = await createClient();
    if (parsed.data.action === "receive_goods_receipt_item") {
      assertPermission(access, PERMISSIONS.receivingComplete);
      const [itemResult, locationResult] = await Promise.all([
        supabase.from("goods_receipt_items").select("receipt:goods_receipt_id(organization_id,warehouse_id)").eq("id", parsed.data.item_id).maybeSingle(),
        supabase.from("warehouse_locations").select("warehouse_id").eq("id", parsed.data.destination_location_id).maybeSingle(),
      ]);
      if (itemResult.error || locationResult.error || !itemResult.data || !locationResult.data) throw itemResult.error ?? locationResult.error ?? new Error("Item atau lokasi tidak ditemukan.");
      const receipt = Array.isArray(itemResult.data.receipt) ? itemResult.data.receipt[0] : itemResult.data.receipt;
      if (!receipt || receipt.organization_id !== access.organizationId || receipt.warehouse_id !== locationResult.data.warehouse_id) throw new Error("WAREHOUSE_ACCESS_DENIED");
      assertWarehouseAccess(access, receipt.warehouse_id);
      const { data, error } = await supabase.rpc("receive_goods_receipt_item", {
        p_goods_receipt_item_id: parsed.data.item_id,
        p_quantity: parsed.data.quantity,
        p_destination_location_id: parsed.data.destination_location_id,
        p_idempotency_key: `receive:${parsed.data.item_id}:${parsed.data.request_id}`,
      });
      if (error) throw error;
      return NextResponse.json({ movement_id: data });
    }
    if (parsed.data.action === "reserve_outbound_stock") {
      assertPermission(access, PERMISSIONS.outboundComplete);
      const [itemResult, locationResult] = await Promise.all([
        supabase.from("outbound_order_items").select("order:outbound_order_id(organization_id,warehouse_id)").eq("id", parsed.data.item_id).maybeSingle(),
        supabase.from("warehouse_locations").select("warehouse_id").eq("id", parsed.data.location_id).maybeSingle(),
      ]);
      if (itemResult.error || locationResult.error || !itemResult.data || !locationResult.data) throw itemResult.error ?? locationResult.error ?? new Error("Item atau lokasi tidak ditemukan.");
      const order = Array.isArray(itemResult.data.order) ? itemResult.data.order[0] : itemResult.data.order;
      if (!order || order.organization_id !== access.organizationId || order.warehouse_id !== locationResult.data.warehouse_id) throw new Error("WAREHOUSE_ACCESS_DENIED");
      assertWarehouseAccess(access, order.warehouse_id);
      const { data, error } = await supabase.rpc("reserve_outbound_stock", {
        p_outbound_order_item_id: parsed.data.item_id,
        p_location_id: parsed.data.location_id,
        p_quantity: parsed.data.quantity,
        p_batch_no: parsed.data.batch_no || "",
        p_serial_no: parsed.data.serial_no || "",
      });
      if (error) throw error;
      return NextResponse.json({ reservation_id: data });
    }
    assertPermission(access, PERMISSIONS.outboundComplete);
    const reservation = await supabase.from("inventory_reservations").select("outbound_order_id,organization_id,warehouse_id,status").eq("id", parsed.data.reservation_id).maybeSingle();
    if (reservation.error || !reservation.data) return NextResponse.json({ error: "Reservation tidak ditemukan." }, { status: 404 });
    if (reservation.data.organization_id !== access.organizationId) throw new Error("PERMISSION_DENIED");
    assertWarehouseAccess(access, reservation.data.warehouse_id);
    if (reservation.data.status !== "active") {
      const expected = parsed.data.consume ? "consumed" : "released";
      if (reservation.data.status === expected) return NextResponse.json({ movement_id: null, already_processed: true });
      return NextResponse.json({ error: "Reservation tidak lagi aktif." }, { status: 409 });
    }
    if (parsed.data.consume) {
      const [items, picking, packing] = await Promise.all([
        supabase.from("outbound_order_items").select("requested_quantity,reserved_quantity,picked_quantity").eq("outbound_order_id", reservation.data.outbound_order_id),
        supabase.from("picking_lists").select("status").eq("outbound_order_id", reservation.data.outbound_order_id).eq("status", "completed").limit(1).maybeSingle(),
        supabase.from("packing_orders").select("status").eq("outbound_order_id", reservation.data.outbound_order_id).eq("status", "ready_to_ship").limit(1).maybeSingle(),
      ]);
      if (items.error || picking.error || packing.error) throw items.error ?? picking.error ?? packing.error;
      const fullyReserved = Boolean(items.data?.length) && items.data!.every((item) => Number(item.reserved_quantity) === Number(item.requested_quantity) && Number(item.picked_quantity) === Number(item.requested_quantity));
      if (!fullyReserved || !picking.data || !packing.data) return NextResponse.json({ error: "Ship hanya tersedia setelah fully reserved, picking completed, dan packing ready_to_ship." }, { status: 409 });
    }
    const { data, error } = await supabase.rpc("finish_inventory_reservation", {
      p_reservation_id: parsed.data.reservation_id,
      p_consume: parsed.data.consume,
      p_notes: parsed.data.notes || undefined,
    });
    if (error) throw error;
    return NextResponse.json({ movement_id: data });
  } catch (error) {
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
