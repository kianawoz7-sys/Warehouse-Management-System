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
    const [orderResult, itemsResult] = await Promise.all([
      supabase.from("outbound_orders").select("id,organization_id,warehouse_id,status,completed_by,completed_at").eq("id", outboundId).maybeSingle(),
      supabase.from("outbound_order_items").select("requested_quantity,shipped_quantity").eq("outbound_order_id", outboundId),
    ]);
    if (orderResult.error || !orderResult.data) throw orderResult.error ?? new Error("Outbound order tidak ditemukan.");
    if (itemsResult.error) throw itemsResult.error;
    if (!access.organizationId || orderResult.data.organization_id !== access.organizationId) return NextResponse.json({ error: "Outbound order berada di organisasi lain." }, { status: 403 });
    assertWarehouseAccess(access, orderResult.data.warehouse_id);
    if (orderResult.data.status === "completed") {
      return NextResponse.json({ ok: true, already_completed: true, completed_at: orderResult.data.completed_at });
    }
    if (orderResult.data.status !== "shipped") {
      return NextResponse.json({ error: "Outbound order hanya dapat diselesaikan setelah berstatus shipped." }, { status: 409 });
    }
    const fullyShipped = Boolean(itemsResult.data?.length) && itemsResult.data!.every((item) => Number(item.shipped_quantity) >= Number(item.requested_quantity));
    if (!fullyShipped) {
      return NextResponse.json({ error: "Seluruh item harus terkirim sebelum order dapat diselesaikan." }, { status: 409 });
    }

    const now = new Date().toISOString();
    const updateResult = await supabase
      .from("outbound_orders")
      .update({ status: "completed", completed_by: access.userId, completed_at: now, updated_at: now })
      .eq("id", outboundId)
      .eq("status", "shipped")
      .select("id,status,completed_by,completed_at")
      .maybeSingle();
    if (updateResult.error) throw updateResult.error;
    if (!updateResult.data) {
      const retry = await supabase.from("outbound_orders").select("status,completed_at").eq("id", outboundId).maybeSingle();
      if (retry.error) throw retry.error;
      if (retry.data?.status !== "completed") return NextResponse.json({ error: "Status outbound berubah sebelum dapat diselesaikan." }, { status: 409 });
      return NextResponse.json({ ok: true, already_completed: true, completed_at: retry.data.completed_at });
    }

    // The actual audit_outbound_orders trigger writes audit_logs atomically with
    // this RLS-protected update. No inventory or reservation operation is called.
    revalidatePath(`/outbound/${outboundId}`);
    revalidatePath("/outbound");
    revalidatePath("/dashboard");
    revalidatePath("/audit-logs");
    return NextResponse.json({ ok: true, completed_at: updateResult.data.completed_at });
  } catch (error) {
    logServerError("outbound:complete", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
