import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { isAuthorizationError, logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  full_name: z.string().trim().min(2, "Nama lengkap wajib diisi.").max(100),
  phone: z.string().trim().max(30),
  avatar_url: z.union([z.literal(""), z.url("Avatar URL tidak valid.").refine((value) => /^https?:\/\//i.test(value), "Avatar URL harus menggunakan HTTP atau HTTPS.")]),
  is_active: z.boolean(),
  role_ids: z.array(z.uuid()).min(1, "Pilih minimal satu role.").max(50).transform((items) => [...new Set(items)]),
  warehouse_ids: z.array(z.uuid()).max(100).transform((items) => [...new Set(items)]),
});

function inList(values: string[]) {
  return `(${values.map((value) => `"${value}"`).join(",")})`;
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const [{ id }, parsed] = await Promise.all([context.params, request.json().then((body) => schema.safeParse(body)).catch(() => schema.safeParse(null))]);
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "ID user tidak valid." }, { status: 400 });
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data user tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.userManage);
    if (!access.organizationId) return NextResponse.json({ error: "Organization aktif tidak tersedia." }, { status: 403 });
    if (id === access.userId && !parsed.data.is_active) return NextResponse.json({ error: "Akun yang sedang digunakan tidak dapat dinonaktifkan." }, { status: 409 });
    const supabase = await createClient();
    const [profileResult, rolesResult, warehousesResult] = await Promise.all([
      supabase.from("profiles").select("id,organization_id,email,full_name,phone,avatar_url,is_active").eq("id", id).eq("organization_id", access.organizationId).maybeSingle(),
      supabase.from("roles").select("id").eq("organization_id", access.organizationId).in("id", parsed.data.role_ids),
      parsed.data.warehouse_ids.length
        ? supabase.from("warehouses").select("id").eq("organization_id", access.organizationId).in("id", parsed.data.warehouse_ids)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (profileResult.error) throw profileResult.error;
    if (!profileResult.data) return NextResponse.json({ error: "User tidak ditemukan pada organization aktif." }, { status: 404 });
    if (rolesResult.error) throw rolesResult.error;
    if (warehousesResult.error) throw warehousesResult.error;
    if ((rolesResult.data ?? []).length !== parsed.data.role_ids.length) return NextResponse.json({ error: "Terdapat role dari organization lain atau role tidak tersedia." }, { status: 400 });
    if ((warehousesResult.data ?? []).length !== parsed.data.warehouse_ids.length) return NextResponse.json({ error: "Terdapat warehouse dari organization lain atau warehouse tidak tersedia." }, { status: 400 });

    const roleUpsert = await supabase.from("user_roles").upsert(parsed.data.role_ids.map((roleId) => ({ user_id: id, role_id: roleId })), { onConflict: "user_id,role_id" });
    if (roleUpsert.error) throw roleUpsert.error;
    const roleDelete = await supabase.from("user_roles").delete().eq("user_id", id).not("role_id", "in", inList(parsed.data.role_ids));
    if (roleDelete.error) throw roleDelete.error;

    if (parsed.data.warehouse_ids.length) {
      const warehouseUpsert = await supabase.from("user_warehouses").upsert(parsed.data.warehouse_ids.map((warehouseId) => ({ user_id: id, warehouse_id: warehouseId })), { onConflict: "user_id,warehouse_id" });
      if (warehouseUpsert.error) throw warehouseUpsert.error;
      const warehouseDelete = await supabase.from("user_warehouses").delete().eq("user_id", id).not("warehouse_id", "in", inList(parsed.data.warehouse_ids));
      if (warehouseDelete.error) throw warehouseDelete.error;
    } else {
      const warehouseDelete = await supabase.from("user_warehouses").delete().eq("user_id", id);
      if (warehouseDelete.error) throw warehouseDelete.error;
    }

    const profileUpdate = await supabase.from("profiles").update({
      full_name: parsed.data.full_name,
      phone: parsed.data.phone || null,
      avatar_url: parsed.data.avatar_url || null,
      is_active: parsed.data.is_active,
    }).eq("id", id).eq("organization_id", access.organizationId).select("id").maybeSingle();
    if (profileUpdate.error) throw profileUpdate.error;
    if (!profileUpdate.data) return NextResponse.json({ error: "Profile tidak dapat diperbarui." }, { status: 409 });

    revalidatePath("/users");
    revalidatePath(`/users/${id}`);
    revalidatePath("/roles");
    for (const roleId of parsed.data.role_ids) revalidatePath(`/roles/${roleId}`);
    if (process.env.NODE_ENV === "development") console.info("[admin:user:update]", {
      actor_user_id: access.userId,
      target_user_id: id,
      role_count: parsed.data.role_ids.length,
      warehouse_count: parsed.data.warehouse_ids.length,
      active: parsed.data.is_active,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("admin:user:update", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: isAuthorizationError(error) ? 403 : 400 });
  }
}
