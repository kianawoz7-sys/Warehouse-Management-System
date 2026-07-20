import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, assertWarehouseAccess, PERMISSIONS } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

const optionalNumber = z.number().nonnegative().finite().nullable().optional();
const schema = z.object({
  package_count: z.number().int().positive().max(10000),
  weight: optionalNumber,
  length: optionalNumber,
  width: optionalNumber,
  height: optionalNumber,
  courier: z.string().trim().max(100).optional(),
  tracking_number: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(1000).optional(),
});
type PackingInsert = Database["public"]["Tables"]["packing_orders"]["Insert"];

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id: outboundId }, parsed] = await Promise.all([params, request.json().catch(() => null).then((body) => schema.safeParse(body))]);
  if (!parsed.success) return NextResponse.json({ error: "Data packing tidak valid. Periksa jumlah paket dan dimensi." }, { status: 400 });
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.packingManage);
    assertPermission(access, PERMISSIONS.outboundComplete);
    if (!access.organizationId) return NextResponse.json({ error: "Organization aktif tidak tersedia." }, { status: 403 });
    const supabase = await createClient();
    const [orderResult, pickingResult, itemsResult, existingResult] = await Promise.all([
      supabase.from("outbound_orders").select("id,organization_id,warehouse_id,status").eq("id", outboundId).eq("organization_id", access.organizationId).maybeSingle(),
      supabase.from("picking_lists").select("id,status").eq("outbound_order_id", outboundId).eq("status", "completed").limit(1).maybeSingle(),
      supabase.from("outbound_order_items").select("requested_quantity,picked_quantity").eq("outbound_order_id", outboundId),
      supabase.from("packing_orders").select("id,packing_number,status").eq("outbound_order_id", outboundId).maybeSingle(),
    ]);
    if (orderResult.error || !orderResult.data) throw orderResult.error ?? new Error("Outbound order tidak ditemukan.");
    assertWarehouseAccess(access, orderResult.data.warehouse_id);
    if (pickingResult.error || itemsResult.error || existingResult.error) throw pickingResult.error ?? itemsResult.error ?? existingResult.error;
    if (!pickingResult.data || !itemsResult.data?.length || itemsResult.data.some((item) => Number(item.picked_quantity) !== Number(item.requested_quantity))) return NextResponse.json({ error: "Packing task hanya dapat dibuat setelah seluruh item selesai dipicking." }, { status: 409 });
    if (existingResult.data) {
      if (orderResult.data.status === "picked") {
        const orderUpdate = await supabase.from("outbound_orders").update({ status: "packing" }).eq("id", outboundId).eq("status", "picked");
        if (orderUpdate.error) throw orderUpdate.error;
      }
      revalidatePath(`/picking/${pickingResult.data.id}`);
      revalidatePath(`/outbound/${outboundId}`);
      revalidatePath("/outbound");
      revalidatePath("/packing");
      return NextResponse.json({ packing_id: existingResult.data.id, packing_number: existingResult.data.packing_number, existing: true });
    }
    if (orderResult.data.status !== "picked") return NextResponse.json({ error: "Outbound belum siap memasuki tahap packing." }, { status: 409 });
    const input = parsed.data;
    const insert: PackingInsert = {
      id: outboundId,
      organization_id: access.organizationId,
      outbound_order_id: outboundId,
      warehouse_id: orderResult.data.warehouse_id,
      packer_user_id: access.userId,
      packing_number: "",
      package_count: input.package_count,
      weight: input.weight ?? null,
      length: input.length ?? null,
      width: input.width ?? null,
      height: input.height ?? null,
      courier: input.courier || null,
      tracking_number: input.tracking_number || null,
      notes: input.notes || null,
      status: "pending",
    };
    const packingInsert = await supabase.from("packing_orders").insert(insert).select("id,packing_number,status").single();
    if (packingInsert.error) {
      if (packingInsert.error.code === "23505") {
        const existing = await supabase.from("packing_orders").select("id,packing_number,status").eq("outbound_order_id", outboundId).maybeSingle();
        if (existing.data) {
          const orderUpdate = await supabase.from("outbound_orders").update({ status: "packing" }).eq("id", outboundId).eq("status", "picked");
          if (orderUpdate.error) throw orderUpdate.error;
          revalidatePath(`/picking/${pickingResult.data.id}`);
          revalidatePath(`/outbound/${outboundId}`);
          revalidatePath("/outbound");
          revalidatePath("/packing");
          return NextResponse.json({ packing_id: existing.data.id, packing_number: existing.data.packing_number, existing: true });
        }
      }
      throw packingInsert.error;
    }
    const orderUpdate = await supabase.from("outbound_orders").update({ status: "packing" }).eq("id", outboundId).eq("status", "picked");
    if (orderUpdate.error) throw orderUpdate.error;
    revalidatePath(`/picking/${pickingResult.data.id}`);
    revalidatePath(`/outbound/${outboundId}`);
    revalidatePath("/outbound");
    revalidatePath("/packing");
    return NextResponse.json({ packing_id: packingInsert.data.id, packing_number: packingInsert.data.packing_number }, { status: 201 });
  } catch (error) {
    logServerError("packing:create", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
