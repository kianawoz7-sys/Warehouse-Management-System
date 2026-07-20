import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, assertWarehouseAccess, PERMISSIONS } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ action: z.enum(["start", "mark_packed", "ready_to_ship"]) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id: packingId }, parsed] = await Promise.all([params, request.json().catch(() => null).then((body) => schema.safeParse(body))]);
  if (!parsed.success) return NextResponse.json({ error: "Permintaan packing tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.packingManage);
    const supabase = await createClient();
    const packingResult = await supabase.from("packing_orders").select("id,organization_id,warehouse_id,outbound_order_id,status,packed_at").eq("id", packingId).maybeSingle();
    if (packingResult.error || !packingResult.data) throw packingResult.error ?? new Error("Packing task tidak ditemukan.");
    const packing = packingResult.data;
    if (!access.organizationId || packing.organization_id !== access.organizationId) return NextResponse.json({ error: "Packing task berada di organisasi lain." }, { status: 403 });
    assertWarehouseAccess(access, packing.warehouse_id);
    if (parsed.data.action === "start") {
      if (["in_progress", "packed", "ready_to_ship"].includes(packing.status)) return NextResponse.json({ ok: true, already_processed: true, status: packing.status });
      if (packing.status !== "pending") return NextResponse.json({ error: "Packing task sudah dimulai atau selesai." }, { status: 409 });
      const update = await supabase.from("packing_orders").update({ status: "in_progress" }).eq("id", packingId).eq("status", "pending");
      if (update.error) throw update.error;
    } else if (parsed.data.action === "mark_packed") {
      if (["packed", "ready_to_ship"].includes(packing.status)) return NextResponse.json({ ok: true, already_processed: true, status: packing.status });
      if (packing.status !== "in_progress") return NextResponse.json({ error: "Mulai packing sebelum menandai item packed." }, { status: 409 });
      const update = await supabase.from("packing_orders").update({ status: "packed", packed_at: packing.packed_at ?? new Date().toISOString() }).eq("id", packingId).eq("status", "in_progress");
      if (update.error) throw update.error;
    } else {
      assertPermission(access, PERMISSIONS.outboundComplete);
      if (!["packed", "ready_to_ship"].includes(packing.status)) return NextResponse.json({ error: "Packing harus berstatus packed sebelum ready to ship." }, { status: 409 });
      if (packing.status === "packed") {
        const update = await supabase.from("packing_orders").update({ status: "ready_to_ship" }).eq("id", packingId).eq("status", "packed");
        if (update.error) throw update.error;
      }
      const orderUpdate = await supabase.from("outbound_orders").update({ status: "ready_to_ship" }).eq("id", packing.outbound_order_id).in("status", ["packing", "picked"]);
      if (orderUpdate.error) throw orderUpdate.error;
    }
    revalidatePath(`/packing/${packingId}`);
    revalidatePath("/packing");
    revalidatePath(`/outbound/${packing.outbound_order_id}`);
    revalidatePath("/outbound");
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("packing:workflow", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
