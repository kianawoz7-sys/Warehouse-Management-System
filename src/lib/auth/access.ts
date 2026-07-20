import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PERMISSIONS, type AccessContext } from "@/lib/auth/permissions";

type UnknownRow = Record<string, unknown>;

function text(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function nestedRows(value: unknown): UnknownRow[] {
  if (Array.isArray(value)) return value.filter((item): item is UnknownRow => Boolean(item && typeof item === "object"));
  if (value && typeof value === "object") return [value as UnknownRow];
  return [];
}

export const getAccessContext = cache(async (): Promise<AccessContext | null> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: rawProfile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const profile = (rawProfile ?? {}) as UnknownRow;
  const organizationId = text(profile.organization_id) || null;

  const [organizationResult, rolesResult, warehousesResult] = await Promise.all([
    organizationId
      ? supabase.from("organizations").select("id,name").eq("id", organizationId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("user_roles").select("roles(id,name,code,role_permissions(permissions(code)))").eq("user_id", user.id),
    supabase.from("user_warehouses").select("warehouse_id").eq("user_id", user.id),
  ]);

  const roleRows = ((rolesResult.data ?? []) as UnknownRow[]).flatMap((row) => nestedRows(row.roles));
  const roleNames = roleRows.map((role) => text(role.name) || text(role.code)).filter(Boolean);
  const joinedPermissionCodes = roleRows.flatMap((role) =>
    nestedRows(role.role_permissions).flatMap((assignment) =>
      nestedRows(assignment.permissions).map((permission) => text(permission.code)).filter(Boolean),
    ),
  );
  // Operational roles are allowed to use has_permission() but intentionally
  // cannot read the full role-permission catalog through RLS. Use the actual
  // database permission function when that protected join is empty.
  const permissionCodes = joinedPermissionCodes.length
    ? joinedPermissionCodes
    : (await Promise.all([...new Set(Object.values(PERMISSIONS))].map(async (permission) => {
        const { data } = await supabase.rpc("has_permission", { p_permission: permission });
        return data === true ? permission : "";
      }))).filter(Boolean);
  const organization = (organizationResult.data ?? {}) as UnknownRow;
  const warehouseIds = ((warehousesResult.data ?? []) as UnknownRow[])
    .map((row) => text(row.warehouse_id))
    .filter(Boolean);

  return {
    userId: user.id,
    email: user.email ?? text(profile.email),
    fullName: text(profile.full_name) || text(user.user_metadata?.full_name) || user.email?.split("@")[0] || "Pengguna",
    avatarUrl: text(profile.avatar_url) || null,
    organizationId,
    organizationName: text(organization.name, "StockFlow Organization"),
    roleNames: roleNames.length ? roleNames : ["User"],
    permissions: [...new Set(permissionCodes)],
    warehouseIds,
    isSuperAdmin: roleRows.some((role) => text(role.code) === "super_admin"),
    isActive: profile.is_active !== false,
  };
});

export async function requireAccess() {
  const access = await getAccessContext();
  if (!access) redirect("/login");
  if (!access.isActive) redirect("/unauthorized?reason=inactive");
  return access;
}
