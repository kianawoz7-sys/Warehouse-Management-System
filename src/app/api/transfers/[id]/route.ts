import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, assertWarehouseAccess, PERMISSIONS } from "@/lib/auth/permissions";
import { isAuthorizationError, logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

const requestSchema = z.object({
  action: z.enum(["request", "approve", "reject", "ship", "receive", "complete"]),
});

type Client = Awaited<ReturnType<typeof createClient>>;
type TransferUpdate = Database["public"]["Tables"]["stock_transfers"]["Update"];
type Transfer = {
  id: string;
  organization_id: string;
  transfer_number: string;
  transfer_type: string;
  source_warehouse_id: string;
  destination_warehouse_id: string;
  status: string;
};
type TransferItem = {
  id: string;
  product_id: string;
  source_location_id: string;
  destination_location_id: string | null;
  requested_quantity: number;
  shipped_quantity: number;
  received_quantity: number;
  batch_no: string;
  serial_no: string;
  expiry_date: string | null;
  notes: string | null;
};

function inventoryKey(item: Pick<TransferItem, "product_id" | "source_location_id" | "batch_no" | "serial_no">) {
  return [item.product_id, item.source_location_id, item.batch_no || "", item.serial_no || ""].join(":");
}

async function loadTransfer(supabase: Client, transferId: string) {
  const [{ data: rawTransfer, error: transferError }, { data: rawItems, error: itemsError }] = await Promise.all([
    supabase
      .from("stock_transfers")
      .select("id,organization_id,transfer_number,transfer_type,source_warehouse_id,destination_warehouse_id,status")
      .eq("id", transferId)
      .maybeSingle(),
    supabase
      .from("stock_transfer_items")
      .select("id,product_id,source_location_id,destination_location_id,requested_quantity,shipped_quantity,received_quantity,batch_no,serial_no,expiry_date,notes")
      .eq("stock_transfer_id", transferId)
      .order("created_at"),
  ]);
  if (transferError) throw transferError;
  if (itemsError) throw itemsError;
  return {
    transfer: rawTransfer as Transfer | null,
    items: (rawItems ?? []) as unknown as TransferItem[],
  };
}

async function validateLocations(supabase: Client, transfer: Transfer, items: TransferItem[]) {
  const locationIds = [...new Set(items.flatMap((item) => [item.source_location_id, item.destination_location_id]).filter(Boolean) as string[])];
  const { data, error } = await supabase
    .from("warehouse_locations")
    .select("id,warehouse_id,status,can_store_stock")
    .in("id", locationIds);
  if (error) throw error;
  const locations = new Map((data ?? []).map((location) => [location.id, location]));
  for (const item of items) {
    const source = locations.get(item.source_location_id);
    const destination = item.destination_location_id ? locations.get(item.destination_location_id) : null;
    if (!source || source.warehouse_id !== transfer.source_warehouse_id || !source.can_store_stock || source.status === "inactive") {
      throw new Error("Lokasi sumber item tidak valid untuk warehouse asal.");
    }
    if (!destination || destination.warehouse_id !== transfer.destination_warehouse_id || !destination.can_store_stock || destination.status !== "available") {
      throw new Error("Lokasi tujuan item tidak valid atau tidak tersedia.");
    }
  }
}

async function validateSourceStock(supabase: Client, transfer: Transfer, items: TransferItem[], useRemaining = false) {
  const required = new Map<string, number>();
  for (const item of items) {
    const quantity = useRemaining
      ? Math.max(0, Number(item.requested_quantity) - Number(item.shipped_quantity))
      : Number(item.requested_quantity);
    required.set(inventoryKey(item), (required.get(inventoryKey(item)) ?? 0) + quantity);
  }
  const productIds = [...new Set(items.map((item) => item.product_id))];
  const locationIds = [...new Set(items.map((item) => item.source_location_id))];
  const { data, error } = await supabase
    .from("inventory_balances")
    .select("product_id,location_id,batch_no,serial_no,quantity_on_hand,quantity_reserved")
    .eq("warehouse_id", transfer.source_warehouse_id)
    .in("product_id", productIds)
    .in("location_id", locationIds);
  if (error) throw error;
  const available = new Map<string, number>();
  for (const balance of data ?? []) {
    const key = [balance.product_id, balance.location_id, balance.batch_no || "", balance.serial_no || ""].join(":");
    available.set(key, (available.get(key) ?? 0) + Number(balance.quantity_on_hand) - Number(balance.quantity_reserved));
  }
  const insufficient = [...required].some(([key, quantity]) => quantity > 0 && (available.get(key) ?? 0) + 0.000001 < quantity);
  if (insufficient) throw new Error("Stok tersedia pada lokasi sumber tidak mencukupi untuk quantity transfer.");
}

async function updateStatus(supabase: Client, transferId: string, fromStatus: string, values: TransferUpdate) {
  const { data, error } = await supabase
    .from("stock_transfers")
    .update(values)
    .eq("id", transferId)
    .eq("status", fromStatus)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

async function shipItems(supabase: Client, transfer: Transfer, items: TransferItem[]) {
  await validateSourceStock(supabase, transfer, items, true);
  for (const item of items) {
    const remaining = Math.max(0, Number(item.requested_quantity) - Number(item.shipped_quantity));
    if (remaining <= 0.000001) continue;
    const { error: movementError } = await supabase.rpc("post_inventory_movement", {
      p_movement_type: "TRANSFER_OUT",
      p_product_id: item.product_id,
      p_quantity: remaining,
      p_source_warehouse_id: transfer.source_warehouse_id,
      p_source_location_id: item.source_location_id,
      p_batch_no: item.batch_no || "",
      p_serial_no: item.serial_no || "",
      p_expiry_date: item.expiry_date ?? undefined,
      p_reference_type: "stock_transfer_item",
      p_reference_id: item.id,
      p_notes: item.notes || `Transfer keluar ${transfer.transfer_number}`,
      p_idempotency_key: `stock-transfer:${transfer.id}:${item.id}:transfer-out:v1`,
    });
    if (movementError) throw movementError;
    const { error: itemError } = await supabase
      .from("stock_transfer_items")
      .update({ shipped_quantity: Number(item.requested_quantity) })
      .eq("id", item.id)
      .lt("shipped_quantity", Number(item.requested_quantity));
    if (itemError) throw itemError;
  }
}

async function receiveItems(supabase: Client, transfer: Transfer, items: TransferItem[]) {
  for (const item of items) {
    const remaining = Math.max(0, Number(item.shipped_quantity) - Number(item.received_quantity));
    if (remaining <= 0.000001) continue;
    if (!item.destination_location_id) throw new Error("Lokasi tujuan item belum dipilih.");
    const { error: movementError } = await supabase.rpc("post_inventory_movement", {
      p_movement_type: "TRANSFER_IN",
      p_product_id: item.product_id,
      p_quantity: remaining,
      p_destination_warehouse_id: transfer.destination_warehouse_id,
      p_destination_location_id: item.destination_location_id,
      p_batch_no: item.batch_no || "",
      p_serial_no: item.serial_no || "",
      p_expiry_date: item.expiry_date ?? undefined,
      p_reference_type: "stock_transfer_item",
      p_reference_id: item.id,
      p_notes: item.notes || `Transfer masuk ${transfer.transfer_number}`,
      p_idempotency_key: `stock-transfer:${transfer.id}:${item.id}:transfer-in:v1`,
    });
    if (movementError) throw movementError;
    const { error: itemError } = await supabase
      .from("stock_transfer_items")
      .update({ received_quantity: Number(item.shipped_quantity) })
      .eq("id", item.id)
      .lt("received_quantity", Number(item.shipped_quantity));
    if (itemError) throw itemError;
  }
}

function transferErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : error && typeof error === "object" && "message" in error ? String(error.message) : "";
  if (/stok tersedia|insufficient available source stock|source inventory balance/i.test(message)) return "Stok tersedia pada lokasi sumber tidak mencukupi untuk transfer.";
  if (/lokasi sumber/i.test(message)) return "Lokasi sumber item tidak valid untuk warehouse asal.";
  if (/lokasi tujuan|invalid destination/i.test(message)) return "Lokasi tujuan item tidak valid atau tidak tersedia.";
  if (/permission|row-level security|42501/i.test(message)) return "Anda tidak memiliki izin untuk memproses tahap transfer ini.";
  return toUserMessage(error);
}

function revalidateTransfer(transferId: string) {
  revalidatePath(`/transfers/${transferId}`);
  revalidatePath("/transfers");
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  revalidatePath("/audit-logs");
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "ID transfer tidak valid." }, { status: 400 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Aksi transfer tidak valid." }, { status: 400 });

  try {
    const access = await requireAccess();
    const action = parsed.data.action;
    assertPermission(access, action === "approve" || action === "reject" ? PERMISSIONS.transferApprove : PERMISSIONS.transferCreate);
    const supabase = await createClient();
    const { transfer, items } = await loadTransfer(supabase, id);
    if (!transfer) return NextResponse.json({ error: "Stock transfer tidak ditemukan." }, { status: 404 });
    if (!access.organizationId || transfer.organization_id !== access.organizationId) return NextResponse.json({ error: "Stock transfer berada di organisasi lain." }, { status: 403 });
    assertWarehouseAccess(access, transfer.source_warehouse_id, transfer.destination_warehouse_id);
    if (!items.length) return NextResponse.json({ error: "Stock transfer belum memiliki item." }, { status: 409 });
    if (transfer.source_warehouse_id === transfer.destination_warehouse_id && transfer.transfer_type === "inter_warehouse") {
      return NextResponse.json({ error: "Warehouse asal dan tujuan harus berbeda." }, { status: 409 });
    }

    const now = new Date().toISOString();
    if (action === "request") {
      if (transfer.status !== "draft") return NextResponse.json({ already_processed: true, status: transfer.status });
      await validateLocations(supabase, transfer, items);
      await validateSourceStock(supabase, transfer, items);
      const changed = await updateStatus(supabase, id, "draft", { status: "requested", requested_by: access.userId, requested_at: now });
      revalidateTransfer(id);
      return NextResponse.json({ requested: changed, already_processed: !changed });
    }

    if (action === "approve" || action === "reject") {
      const targetStatus = action === "approve" ? "approved" : "cancelled";
      if (transfer.status === targetStatus) return NextResponse.json({ already_processed: true, status: transfer.status });
      if (action === "approve" && ["in_transit", "received", "completed"].includes(transfer.status)) return NextResponse.json({ already_processed: true, status: transfer.status });
      if (transfer.status !== "requested") return NextResponse.json({ error: "Transfer tidak lagi berstatus requested." }, { status: 409 });
      const values = action === "approve"
        ? { status: targetStatus, approved_by: access.userId, approved_at: now }
        : { status: targetStatus };
      const changed = await updateStatus(supabase, id, "requested", values);
      revalidateTransfer(id);
      return NextResponse.json({ status: targetStatus, already_processed: !changed });
    }

    if (action === "ship") {
      if (["in_transit", "received", "completed"].includes(transfer.status) && items.every((item) => Number(item.shipped_quantity) >= Number(item.requested_quantity))) {
        return NextResponse.json({ shipped: true, already_processed: true, status: transfer.status });
      }
      if (!["approved", "in_transit"].includes(transfer.status)) return NextResponse.json({ error: "Transfer harus disetujui sebelum dikirim." }, { status: 409 });
      await validateLocations(supabase, transfer, items);
      await shipItems(supabase, transfer, items);
      const refreshed = await loadTransfer(supabase, id);
      const fullyShipped = refreshed.items.every((item) => Number(item.shipped_quantity) >= Number(item.requested_quantity));
      if (!fullyShipped) return NextResponse.json({ error: "Belum semua item berhasil dikirim. Silakan ulangi aksi dengan aman." }, { status: 409 });
      const changed = transfer.status === "approved"
        ? await updateStatus(supabase, id, "approved", { status: "in_transit", shipped_by: access.userId, shipped_at: now })
        : false;
      revalidateTransfer(id);
      return NextResponse.json({ shipped: true, already_processed: transfer.status === "in_transit" && !changed });
    }

    if (action === "receive") {
      if (["received", "completed"].includes(transfer.status) && items.every((item) => Number(item.received_quantity) >= Number(item.shipped_quantity) && Number(item.shipped_quantity) >= Number(item.requested_quantity))) {
        return NextResponse.json({ received: true, already_processed: true, status: transfer.status });
      }
      if (!["in_transit", "received"].includes(transfer.status)) return NextResponse.json({ error: "Transfer harus berstatus in transit sebelum diterima." }, { status: 409 });
      await validateLocations(supabase, transfer, items);
      await receiveItems(supabase, transfer, items);
      const refreshed = await loadTransfer(supabase, id);
      const fullyReceived = refreshed.items.every((item) => Number(item.received_quantity) >= Number(item.shipped_quantity) && Number(item.shipped_quantity) >= Number(item.requested_quantity));
      if (!fullyReceived) return NextResponse.json({ error: "Belum semua item berhasil diterima. Silakan ulangi aksi dengan aman." }, { status: 409 });
      const changed = transfer.status === "in_transit"
        ? await updateStatus(supabase, id, "in_transit", { status: "received", received_by: access.userId, received_at: now })
        : false;
      revalidateTransfer(id);
      return NextResponse.json({ received: true, already_processed: transfer.status === "received" && !changed });
    }

    if (transfer.status === "completed") return NextResponse.json({ completed: true, already_processed: true });
    if (transfer.status !== "received") return NextResponse.json({ error: "Transfer harus diterima sebelum diselesaikan." }, { status: 409 });
    const fullyReceived = items.every((item) => Number(item.received_quantity) >= Number(item.requested_quantity));
    if (!fullyReceived) return NextResponse.json({ error: "Masih ada item transfer yang belum diterima penuh." }, { status: 409 });
    const changed = await updateStatus(supabase, id, "received", { status: "completed", completed_at: now });
    revalidateTransfer(id);
    return NextResponse.json({ completed: true, already_processed: !changed });
  } catch (error) {
    logServerError("transfers:workflow", error);
    return NextResponse.json({ error: transferErrorMessage(error) }, { status: isAuthorizationError(error) ? 403 : 400 });
  }
}
