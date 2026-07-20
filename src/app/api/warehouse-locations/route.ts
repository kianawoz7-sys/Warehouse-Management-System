import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ warehouse_id: z.uuid(), parent_id: z.string().uuid().or(z.literal("")).optional(), code: z.string().trim().min(2).max(50), name: z.string().trim().min(2).max(100), location_type: z.enum(["receiving", "storage", "picking", "packing", "shipping", "damaged", "quarantine", "return"]), capacity: z.coerce.number().min(0).optional(), can_store_stock: z.boolean() });
const updateStorageSchema = z.object({ id: z.uuid(), can_store_stock: z.boolean() });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data lokasi tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess(); assertPermission(access, PERMISSIONS.warehouseManage);
    const supabase = await createClient();
    if (parsed.data.parent_id) {
      const { data: parent } = await supabase.from("warehouse_locations").select("warehouse_id").eq("id", parsed.data.parent_id).maybeSingle();
      if (!parent || String((parent as Record<string, unknown>).warehouse_id) !== parsed.data.warehouse_id) return NextResponse.json({ error: "Parent harus berada di warehouse yang sama." }, { status: 400 });
    }
    if (!access.organizationId) return NextResponse.json({ error: "Organization profile tidak tersedia." }, { status: 409 });
    const payload = { ...parsed.data, parent_id: parsed.data.parent_id || null, organization_id: access.organizationId, status: "available" };
    const { data, error } = await supabase.from("warehouse_locations").insert(payload).select("id,parent_id,code,name,location_type,status,can_store_stock").single();
    if (error) throw error;
    return NextResponse.json({ location: data }, { status: 201 });
  } catch (error) { return NextResponse.json({ error: toUserMessage(error) }, { status: 403 }); }
}

export async function PATCH(request: Request) {
  const parsed = updateStorageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Perubahan lokasi tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess(); assertPermission(access, PERMISSIONS.warehouseManage);
    const supabase = await createClient();
    const { data, error } = await supabase.from("warehouse_locations").update({ can_store_stock: parsed.data.can_store_stock }).eq("id", parsed.data.id).eq("location_type", "storage").select("id,parent_id,code,name,location_type,status,can_store_stock").maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Lokasi storage tidak ditemukan." }, { status: 404 });
    return NextResponse.json({ location: data });
  } catch (error) { return NextResponse.json({ error: toUserMessage(error) }, { status: 403 }); }
}
