import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { isAuthorizationError, logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ permission_codes: z.array(z.string().min(3).max(100)).max(250) });

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const [{ id }, parsed] = await Promise.all([
    context.params,
    request.json().then((body) => schema.safeParse(body)).catch(() => schema.safeParse(null)),
  ]);
  if (!z.uuid().safeParse(id).success || !parsed.success) return NextResponse.json({ error: "Permission matrix tidak valid." }, { status: 400 });
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.userManage);
    if (!access.organizationId) return NextResponse.json({ error: "Organization aktif tidak tersedia." }, { status: 403 });
    const supabase = await createClient();
    const { data: role, error: roleError } = await supabase.from("roles").select("is_system,organization_id").eq("id", id).eq("organization_id", access.organizationId).maybeSingle();
    if (roleError) throw roleError;
    if (!role) return NextResponse.json({ error: "Role tidak ditemukan." }, { status: 404 });
    if (role.is_system) return NextResponse.json({ error: "Built-in role dilindungi dan tidak dapat diubah." }, { status: 409 });

    const codes = [...new Set(parsed.data.permission_codes)];
    if (codes.length) {
      const { data: validPermissions, error: permissionError } = await supabase.from("permissions").select("code").in("code", codes);
      if (permissionError) throw permissionError;
      if ((validPermissions ?? []).length !== codes.length) return NextResponse.json({ error: "Terdapat permission code yang tidak tersedia." }, { status: 400 });
      const { error: upsertError } = await supabase.from("role_permissions").upsert(codes.map((permissionCode) => ({ role_id: id, permission_code: permissionCode })));
      if (upsertError) throw upsertError;
      const inList = `(${codes.map((code) => `"${code.replace(/"/g, "")}"`).join(",")})`;
      const { error: deleteError } = await supabase.from("role_permissions").delete().eq("role_id", id).not("permission_code", "in", inList);
      if (deleteError) throw deleteError;
    } else {
      const { error: deleteError } = await supabase.from("role_permissions").delete().eq("role_id", id);
      if (deleteError) throw deleteError;
    }
    revalidatePath("/roles");
    revalidatePath(`/roles/${id}`);
    revalidatePath("/users");
    if (process.env.NODE_ENV === "development") console.info("[admin:role:permissions]", { actor_user_id: access.userId, role_id: id, permission_count: codes.length });
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("roles:permissions", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: isAuthorizationError(error) ? 403 : 400 });
  }
}
