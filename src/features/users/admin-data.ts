import "server-only";

import { getAuthUsersById } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

function related(value: unknown): Row {
  if (Array.isArray(value)) return (value[0] as Row | undefined) ?? {};
  return value && typeof value === "object" ? value as Row : {};
}

export type UserRoleOption = { id: string; code: string; name: string; description: string; isSystem: boolean };
export type UserWarehouseOption = { id: string; code: string; name: string; status: string };
export type UserAdminDetail = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastSignInAt: string | null;
  roles: UserRoleOption[];
  warehouses: UserWarehouseOption[];
  permissions: Array<{ code: string; name: string; description: string }>;
  roleOptions: UserRoleOption[];
  warehouseOptions: UserWarehouseOption[];
};

export async function loadUserAdminDetail(userId: string, organizationId: string): Promise<UserAdminDetail | null> {
  const supabase = await createClient();
  const [profileResult, rolesResult, warehousesResult, roleOptionsResult, warehouseOptionsResult] = await Promise.all([
    supabase.from("profiles").select("id,full_name,email,phone,avatar_url,is_active,created_at,updated_at").eq("id", userId).eq("organization_id", organizationId).maybeSingle(),
    supabase.from("user_roles").select("role_id,role:roles(id,code,name,description,is_system,organization_id)").eq("user_id", userId),
    supabase.from("user_warehouses").select("warehouse_id,warehouse:warehouses(id,code,name,status,organization_id)").eq("user_id", userId),
    supabase.from("roles").select("id,code,name,description,is_system").eq("organization_id", organizationId).order("name"),
    supabase.from("warehouses").select("id,code,name,status").eq("organization_id", organizationId).order("code"),
  ]);
  if (profileResult.error || !profileResult.data) return null;
  if (rolesResult.error || warehousesResult.error || roleOptionsResult.error || warehouseOptionsResult.error) return null;

  const roles = ((rolesResult.data ?? []) as unknown as Row[]).map((assignment) => related(assignment.role)).filter((role) => role.organization_id === organizationId).map((role) => ({
    id: String(role.id), code: String(role.code), name: String(role.name), description: String(role.description ?? ""), isSystem: role.is_system === true,
  }));
  const warehouses = ((warehousesResult.data ?? []) as unknown as Row[]).map((assignment) => related(assignment.warehouse)).filter((warehouse) => warehouse.organization_id === organizationId).map((warehouse) => ({
    id: String(warehouse.id), code: String(warehouse.code), name: String(warehouse.name), status: String(warehouse.status),
  }));
  const roleOptions = ((roleOptionsResult.data ?? []) as Row[]).map((role) => ({ id: String(role.id), code: String(role.code), name: String(role.name), description: String(role.description ?? ""), isSystem: role.is_system === true }));
  const warehouseOptions = ((warehouseOptionsResult.data ?? []) as Row[]).map((warehouse) => ({ id: String(warehouse.id), code: String(warehouse.code), name: String(warehouse.name), status: String(warehouse.status) }));
  const roleIds = roles.map((role) => role.id);
  const permissionResult = roleIds.length
    ? await supabase.from("role_permissions").select("permission_code,permission:permissions(code,name,description)").in("role_id", roleIds)
    : { data: [], error: null };
  if (permissionResult.error) return null;
  const permissionMap = new Map<string, { code: string; name: string; description: string }>();
  for (const assignment of (permissionResult.data ?? []) as unknown as Row[]) {
    const permission = related(assignment.permission);
    const code = String(permission.code ?? assignment.permission_code ?? "");
    if (code) permissionMap.set(code, { code, name: String(permission.name ?? code), description: String(permission.description ?? "") });
  }
  const authUsers = await getAuthUsersById([userId]);
  const profile = profileResult.data;
  return {
    id: profile.id,
    fullName: profile.full_name,
    email: profile.email ?? authUsers.get(userId)?.email ?? "Email belum tersinkron",
    phone: profile.phone ?? "",
    avatarUrl: profile.avatar_url ?? "",
    isActive: profile.is_active,
    createdAt: profile.created_at,
    updatedAt: profile.updated_at,
    lastSignInAt: authUsers.get(userId)?.last_sign_in_at ?? null,
    roles,
    warehouses,
    permissions: [...permissionMap.values()].sort((a, b) => a.code.localeCompare(b.code)),
    roleOptions,
    warehouseOptions,
  };
}

export type RoleAdminDetail = {
  id: string;
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  users: Array<{ id: string; fullName: string; email: string; isActive: boolean }>;
  permissions: Array<{ id: string; code: string; description: string; assigned: boolean }>;
};

export async function loadRoleAdminDetail(roleId: string, organizationId: string): Promise<RoleAdminDetail | null> {
  const supabase = await createClient();
  const [roleResult, permissionsResult, assignedResult, usersResult] = await Promise.all([
    supabase.from("roles").select("id,code,name,description,is_system,created_at,updated_at").eq("id", roleId).eq("organization_id", organizationId).maybeSingle(),
    supabase.from("permissions").select("code,name,description").order("code"),
    supabase.from("role_permissions").select("permission_code").eq("role_id", roleId),
    supabase.from("user_roles").select("user:profiles(id,full_name,email,is_active,organization_id)").eq("role_id", roleId),
  ]);
  if (roleResult.error || !roleResult.data || permissionsResult.error || assignedResult.error || usersResult.error) return null;
  const assigned = new Set((assignedResult.data ?? []).map((item) => item.permission_code));
  const users = ((usersResult.data ?? []) as unknown as Row[]).map((assignment) => related(assignment.user)).filter((user) => user.organization_id === organizationId).map((user) => ({
    id: String(user.id), fullName: String(user.full_name), email: String(user.email ?? "—"), isActive: user.is_active === true,
  })).sort((a, b) => a.fullName.localeCompare(b.fullName));
  const role = roleResult.data;
  return {
    id: role.id,
    code: role.code,
    name: role.name,
    description: role.description ?? "",
    isSystem: role.is_system,
    createdAt: role.created_at,
    updatedAt: role.updated_at,
    users,
    permissions: (permissionsResult.data ?? []).map((permission) => ({ id: permission.code, code: permission.code, description: permission.description ?? permission.name, assigned: assigned.has(permission.code) })),
  };
}
