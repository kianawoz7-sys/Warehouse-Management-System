import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { InviteUserForm } from "@/features/users/invite-user-form";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;
export default async function InviteUserPage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  if (module !== "users") notFound();
  const access = await requireAccess();
  if (!hasPermission(access, PERMISSIONS.userManage)) redirect("/unauthorized?permission=user.manage");
  const supabase = await createClient();
  const [rolesResult, warehousesResult] = await Promise.all([supabase.from("roles").select("code,name").order("name").limit(100), supabase.from("warehouses").select("id,code,name").eq("status", "active").order("name").limit(100)]);
  const roles = ((rolesResult.data ?? []) as Row[]).map((row) => ({ value: String(row.code), label: String(row.name) }));
  const warehouses = ((warehousesResult.data ?? []) as Row[]).map((row) => ({ value: String(row.id), label: `${String(row.code)} · ${String(row.name)}` }));
  return <><PageHeader eyebrow="User management" title="Invite user" description="Undangan dan assignment role diproses aman sesuai organisasi aktif." /><InviteUserForm roles={roles} warehouses={warehouses} serviceAvailable={Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)} /></>;
}
