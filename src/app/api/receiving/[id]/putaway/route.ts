import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, assertWarehouseAccess, PERMISSIONS } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const itemInput = z.object({ item_id: z.uuid(), destination_location_id: z.uuid() });
const requestSchema = z.discriminatedUnion("action", [
  itemInput.extend({ action: z.literal("putaway_item"), quantity: z.number().positive().finite() }),
  z.object({ action: z.literal("putaway_all"), items: z.array(itemInput).min(1).max(100) }),
  z.object({ action: z.literal("complete_receipt") }),
]);

type Client = Awaited<ReturnType<typeof createClient>>;
type Receipt = { id: string; organization_id: string; warehouse_id: string; status: string };
type ReceiptItem = { id: string; goods_receipt_id: string; product_id: string; received_quantity: number; batch_no: string; serial_no: string; expiry_date: string | null; destination_location_id: string | null; notes: string | null };

async function putawayQuantity(supabase: Client, itemId: string) {
  const { data, error } = await supabase.from("inventory_movements").select("quantity").eq("movement_type", "PUTAWAY").eq("reference_type", "goods_receipt_item").eq("reference_id", itemId).eq("status", "completed");
  if (error) throw error;
  return (data ?? []).reduce((total, movement) => total + Number(movement.quantity), 0);
}

async function moveItem(supabase: Client, receipt: Receipt, itemId: string, destinationLocationId: string, requestedQuantity?: number) {
  const [{ data: rawItem, error: itemError }, { data: receivingLocations, error: receivingError }, { data: destination, error: destinationError }] = await Promise.all([
    supabase.from("goods_receipt_items").select("id,goods_receipt_id,product_id,received_quantity,batch_no,serial_no,expiry_date,destination_location_id,notes").eq("id", itemId).eq("goods_receipt_id", receipt.id).maybeSingle(),
    supabase.from("warehouse_locations").select("id,code").eq("warehouse_id", receipt.warehouse_id).eq("location_type", "receiving").neq("status", "inactive").order("code").limit(20),
    supabase.from("warehouse_locations").select("id,code").eq("id", destinationLocationId).eq("warehouse_id", receipt.warehouse_id).eq("can_store_stock", true).eq("status", "available").neq("location_type", "receiving").maybeSingle(),
  ]);
  if (itemError) throw itemError;
  if (receivingError) throw receivingError;
  if (destinationError) throw destinationError;
  if (!rawItem) throw new Error("Item receipt tidak ditemukan.");
  if (!destination) throw new Error("Lokasi tujuan tidak valid atau tidak tersedia.");
  const item = rawItem as ReceiptItem;
  const source = (receivingLocations ?? []).find((location) => location.id === item.destination_location_id) ?? receivingLocations?.[0];
  if (!source) throw new Error("Receiving location warehouse belum tersedia.");

  const alreadyPutaway = await putawayQuantity(supabase, item.id);
  const remaining = Math.max(0, Number(item.received_quantity) - alreadyPutaway);
  if (remaining <= 0) return null;
  const quantity = requestedQuantity ?? remaining;
  if (quantity > remaining + 0.000001) throw new Error("Quantity putaway melebihi quantity yang belum dipindahkan.");
  const idempotencyKey = `putaway:${item.id}:${alreadyPutaway}:${quantity}:${destination.id}`;
  const { data, error } = await supabase.rpc("post_inventory_movement", {
    p_movement_type: "PUTAWAY",
    p_product_id: item.product_id,
    p_quantity: quantity,
    p_source_warehouse_id: receipt.warehouse_id,
    p_source_location_id: source.id,
    p_destination_warehouse_id: receipt.warehouse_id,
    p_destination_location_id: destination.id,
    p_batch_no: item.batch_no || "",
    p_serial_no: item.serial_no || "",
    p_expiry_date: item.expiry_date ?? undefined,
    p_reference_type: "goods_receipt_item",
    p_reference_id: item.id,
    p_notes: item.notes || `Putaway ke ${destination.code}`,
    p_idempotency_key: idempotencyKey,
  });
  if (error) throw error;
  return data;
}

async function receiptIsFullyPutaway(supabase: Client, receiptId: string) {
  const { data: items, error } = await supabase.from("goods_receipt_items").select("id,received_quantity").eq("goods_receipt_id", receiptId);
  if (error) throw error;
  if (!items?.length) return false;
  const states = await Promise.all(items.map(async (item) => Number(item.received_quantity) - await putawayQuantity(supabase, item.id)));
  return states.every((remaining) => remaining <= 0.000001);
}

function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : error && typeof error === "object" && "message" in error ? String(error.message) : "";
  if (/source inventory balance|insufficient available source stock/i.test(message)) return "Stok pada receiving location tidak mencukupi untuk putaway.";
  if (/receiving location/i.test(message)) return "Receiving location warehouse belum tersedia.";
  if (/lokasi tujuan|invalid destination/i.test(message)) return "Lokasi tujuan tidak valid atau tidak tersedia.";
  if (/quantity putaway/i.test(message)) return message;
  return toUserMessage(error);
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "ID receipt tidak valid." }, { status: 400 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan putaway tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.receivingComplete);
    const supabase = await createClient();
    const { data: receipt, error } = await supabase.from("goods_receipts").select("id,organization_id,warehouse_id,status").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!receipt) return NextResponse.json({ error: "Goods receipt tidak ditemukan." }, { status: 404 });
    if (!access.organizationId || receipt.organization_id !== access.organizationId) return NextResponse.json({ error: "Goods receipt berada di organisasi lain." }, { status: 403 });
    assertWarehouseAccess(access, receipt.warehouse_id);

    if (parsed.data.action === "complete_receipt") {
      if (receipt.status === "completed") return NextResponse.json({ completed: true, already_processed: true });
      if (!['received', 'putaway'].includes(receipt.status)) return NextResponse.json({ error: "Status receipt belum dapat diselesaikan." }, { status: 409 });
      if (!await receiptIsFullyPutaway(supabase, receipt.id)) return NextResponse.json({ error: "Masih ada quantity yang belum di-putaway." }, { status: 409 });
      const { error: completeError } = await supabase.from("goods_receipts").update({ status: "completed", completed_by: access.userId, completed_at: new Date().toISOString() }).eq("id", receipt.id).in("status", ["received", "putaway"]);
      if (completeError) throw completeError;
      revalidatePath(`/receiving/${receipt.id}`);
      revalidatePath("/receiving");
      return NextResponse.json({ completed: true });
    }

    if (receipt.status === "completed" && await receiptIsFullyPutaway(supabase, receipt.id)) return NextResponse.json({ movement_ids: [], already_processed: true });
    if (!['received', 'putaway'].includes(receipt.status)) return NextResponse.json({ error: "Putaway hanya dapat dilakukan pada receipt berstatus received atau putaway." }, { status: 409 });
    const movementIds: string[] = [];
    if (parsed.data.action === "putaway_item") {
      const movementId = await moveItem(supabase, receipt, parsed.data.item_id, parsed.data.destination_location_id, parsed.data.quantity);
      if (movementId) movementIds.push(movementId);
    } else {
      for (const item of parsed.data.items) {
        const movementId = await moveItem(supabase, receipt, item.item_id, item.destination_location_id);
        if (movementId) movementIds.push(movementId);
      }
    }
    if (receipt.status === "received") {
      const { error: statusError } = await supabase.from("goods_receipts").update({ status: "putaway" }).eq("id", receipt.id).eq("status", "received");
      if (statusError) throw statusError;
    }
    revalidatePath(`/receiving/${receipt.id}`);
    revalidatePath("/receiving");
    return NextResponse.json({ movement_ids: movementIds });
  } catch (error) {
    logServerError("receiving:putaway", error);
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
