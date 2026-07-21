import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { isAuthorizationError, logServerError, toUserMessage } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ email: z.email(), full_name: z.string().trim().min(2).max(100), phone: z.string().trim().max(30).optional(), role_code: z.string().trim().min(1).max(100), warehouse_ids: z.array(z.uuid()).max(50).transform((items) => [...new Set(items)]) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data user tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.userManage);
    if (!access.organizationId) return NextResponse.json({ error: "Akun admin belum terhubung ke organisasi." }, { status: 409 });
    const admin = createAdminClient();
    if (!admin) return NextResponse.json({ error: "Layanan undangan belum tersedia. Buat user melalui Supabase Authentication, lalu kembali untuk mengatur profile, role, dan warehouse." }, { status: 503 });
    const supabase = await createClient();
    const [roleResult, warehouseResult] = await Promise.all([
      supabase.from("roles").select("id,code").eq("organization_id", access.organizationId).eq("code", parsed.data.role_code).maybeSingle(),
      parsed.data.warehouse_ids.length
        ? supabase.from("warehouses").select("id").eq("organization_id", access.organizationId).in("id", parsed.data.warehouse_ids)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (roleResult.error) throw roleResult.error;
    if (!roleResult.data) return NextResponse.json({ error: "Role tidak tersedia pada organization aktif." }, { status: 400 });
    if (warehouseResult.error) throw warehouseResult.error;
    if ((warehouseResult.data ?? []).length !== parsed.data.warehouse_ids.length) return NextResponse.json({ error: "Terdapat warehouse dari organization lain atau warehouse tidak tersedia." }, { status: 400 });

    const invite = await admin.auth.admin.inviteUserByEmail(parsed.data.email, { data: { full_name: parsed.data.full_name } });
    if (invite.error || !invite.data.user) return NextResponse.json({ error: "Invitation Auth belum berhasil. Email mungkin sudah terdaftar." }, { status: 400 });
    const assignment = await supabase.rpc("admin_assign_user", {
      p_user_id: invite.data.user.id,
      p_full_name: parsed.data.full_name,
      p_role_code: parsed.data.role_code,
      p_warehouse_ids: parsed.data.warehouse_ids,
    });
    if (assignment.error) {
      await admin.auth.admin.deleteUser(invite.data.user.id);
      throw assignment.error;
    }
    if (parsed.data.phone) {
      const profileUpdate = await supabase.from("profiles").update({ phone: parsed.data.phone }).eq("id", invite.data.user.id).eq("organization_id", access.organizationId);
      if (profileUpdate.error) {
        const cleanup = await admin.auth.admin.deleteUser(invite.data.user.id);
        if (cleanup.error && process.env.NODE_ENV === "development") console.error("[admin:user:invite:cleanup]", { message: cleanup.error.message });
        throw profileUpdate.error;
      }
    }
    revalidatePath("/users");
    revalidatePath(`/roles/${roleResult.data.id}`);
    if (process.env.NODE_ENV === "development") console.info("[admin:user:invite]", { actor_user_id: access.userId, invited_user_id: invite.data.user.id, role_id: roleResult.data.id, warehouse_count: parsed.data.warehouse_ids.length });
    return NextResponse.json({ message: "Undangan dikirim dan assignment awal berhasil disimpan." }, { status: 201 });
  } catch (error) {
    logServerError("admin:user:invite", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: isAuthorizationError(error) ? 403 : 400 });
  }
}
