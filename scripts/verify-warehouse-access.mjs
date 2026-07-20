import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";

for (const line of fs.readFileSync(path.resolve(process.cwd(), ".env"), "utf8").split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (!match) continue;
  let value = match[2];
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  process.env[match[1]] = value;
}

const required = (name) => {
  if (!process.env[name]) throw new Error(`Environment ${name} belum tersedia.`);
  return process.env[name];
};

const supabase = createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"), { auth: { autoRefreshToken: false, persistSession: false } });
const expectedUserId = "952ff8d3-d233-4a6b-a8d4-b872258074e4";
const userResult = await supabase.auth.admin.getUserById(expectedUserId);
if (userResult.error || !userResult.data.user) throw new Error(`User auth gagal dimuat: ${userResult.error?.message ?? "user tidak tersedia"}`);
const testUser = userResult.data.user;

const [profileResult, rolesResult] = await Promise.all([
  supabase.from("profiles").select("id,organization_id,is_active").eq("id", testUser.id).single(),
  supabase.from("profiles").select("id,user_roles(roles(code,role_permissions(permission_code)))").eq("id", testUser.id).single(),
]);
if (profileResult.error) throw new Error(`Profile gagal dimuat: ${profileResult.error.message}`);
if (rolesResult.error) throw new Error(`Role gagal dimuat: ${rolesResult.error.message}`);

const assignments = rolesResult.data.user_roles ?? [];
const roles = assignments.flatMap((assignment) => assignment.roles ? Array.isArray(assignment.roles) ? assignment.roles : [assignment.roles] : []);
const permissionCodes = roles.flatMap((role) => role.role_permissions.map((permission) => permission.permission_code));
const warehouseResult = await supabase
  .from("warehouses")
  .select("code,name,address,city,province,postal_code,phone,capacity,manager_user_id,status,organization_id,created_by")
  .eq("organization_id", profileResult.data.organization_id)
  .eq("code", "JKT")
  .single();
if (warehouseResult.error) throw new Error(`Warehouse hasil uji gagal dimuat: ${warehouseResult.error.message}`);
const warehouse = warehouseResult.data;
const report = {
  auth_user_exists: Boolean(testUser.id),
  auth_user_matches_profile: profileResult.data.id === testUser.id,
  profile_active: profileResult.data.is_active,
  organization_present: Boolean(profileResult.data.organization_id),
  super_admin: roles.some((role) => role.code === "super_admin"),
  warehouse_manage: permissionCodes.includes("warehouse.manage"),
  warehouse_view: permissionCodes.includes("warehouse.view"),
  warehouse_created: warehouse.name === "Gudang Jakarta",
  warehouse_payload_normalized: warehouse.code === "JKT"
    && warehouse.address === "Jakarta"
    && warehouse.city === "Jakarta"
    && warehouse.province === "DKI Jakarta"
    && warehouse.postal_code === null
    && warehouse.phone === "089504767429"
    && warehouse.capacity === null
    && warehouse.manager_user_id === null
    && warehouse.status === "active"
    && warehouse.organization_id === profileResult.data.organization_id
    && warehouse.created_by === testUser.id,
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!Object.values(report).every(Boolean)) process.exitCode = 1;
