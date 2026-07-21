import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";

const suite = "administration-202607";
const roleCodes = ["warehouse_manager", "supervisor", "inventory_staff", "picker", "packer", "viewer"];

function loadEnvironment() {
  const file = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(file)) throw new Error(".env tidak ditemukan.");
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Environment ${name} belum tersedia.`);
  return value;
}

function check(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
}

function routeDenied(result) {
  return (result.status >= 300 && result.status < 400) || result.location?.includes("/unauthorized") || result.text.includes("/unauthorized") || result.text.includes("NEXT_REDIRECT") || result.text.includes("Akses tidak diizinkan");
}

async function allAuthUsers(authAdmin) {
  const users = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await authAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (result.error) throw new Error(`Daftar Auth user: ${result.error.message}`);
    users.push(...result.data.users);
    if (result.data.users.length < 1000) break;
  }
  return users;
}

async function localSession(baseUrl, email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
    redirect: "manual",
  });
  if (!response.ok) throw new Error(`Login aplikasi gagal dengan status ${response.status}.`);
  const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [response.headers.get("set-cookie")].filter(Boolean);
  const cookie = cookies.map((value) => value.split(";", 1)[0]).join("; ");
  if (!cookie) throw new Error("Session cookie aplikasi tidak tersedia.");
  return cookie;
}

async function appRequest(baseUrl, cookie, route, { method = "GET", body } = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  return { status: response.status, location: response.headers.get("location"), text: await response.text() };
}

async function authenticatedDatabase(url, anonKey, email, password) {
  const client = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const login = await client.auth.signInWithPassword({ email, password });
  check(login, "Login Supabase admin test");
  return client;
}

async function setupQaUsers({ authAdmin, adminDb, roles, warehouses, password }) {
  const existing = await allAuthUsers(authAdmin);
  const prepared = [];
  for (const roleCode of roleCodes) {
    const email = `qa-administration-${roleCode.replaceAll("_", "-")}@stockflow.example.com`;
    let user = existing.find((candidate) => candidate.user_metadata?.qa_suite === suite && candidate.user_metadata?.qa_role === roleCode);
    if (user) {
      const update = await authAdmin.auth.admin.updateUserById(user.id, { password, email_confirm: true, user_metadata: { ...user.user_metadata, full_name: `QA ${roleCode.replaceAll("_", " ")}`, qa_suite: suite, qa_role: roleCode } });
      if (update.error) throw new Error(`Persiapan Auth user ${roleCode}: ${update.error.message}`);
      user = update.data.user;
    } else {
      const created = await authAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `QA ${roleCode.replaceAll("_", " ")}`, qa_suite: suite, qa_role: roleCode } });
      if (created.error || !created.data.user) throw new Error(`Pembuatan Auth user ${roleCode}: ${created.error?.message ?? "user tidak tersedia"}`);
      user = created.data.user;
    }
    const role = roles.find((item) => item.code === roleCode);
    if (!role) throw new Error(`Role ${roleCode} tidak tersedia.`);
    const assignment = await adminDb.rpc("admin_assign_user", {
      p_user_id: user.id,
      p_full_name: `QA ${roleCode.replaceAll("_", " ")}`,
      p_role_code: roleCode,
      p_warehouse_ids: warehouses.length ? [warehouses[0].id] : [],
    });
    check(assignment, `Assignment ${roleCode}`);
    prepared.push({ id: user.id, email, roleCode, roleId: role.id });
  }
  return prepared;
}

async function cleanup({ authAdmin, adminDb, organizationId }) {
  const users = (await allAuthUsers(authAdmin)).filter((user) => user.user_metadata?.qa_suite === suite);
  for (const user of users) {
    const deleted = await authAdmin.auth.admin.deleteUser(user.id);
    if (deleted.error) throw new Error(`Cleanup Auth user: ${deleted.error.message}`);
  }
  const roles = check(await adminDb.from("roles").select("id").eq("organization_id", organizationId).like("code", "qa_admin_%"), "Daftar role QA");
  if (roles.length) check(await adminDb.from("roles").delete().in("id", roles.map((role) => role.id)), "Cleanup role QA");
  return { auth_users_removed: users.length, custom_roles_removed: roles.length };
}

loadEnvironment();
const mode = process.argv[2] ?? "verify";
const baseUrl = process.argv[3] ?? "http://localhost:3000";
const url = required("NEXT_PUBLIC_SUPABASE_URL");
const anonKey = required("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const password = required("TEST_ADMIN_PASSWORD");
const authAdmin = createClient(url, required("SUPABASE_SERVICE_ROLE_KEY"), { auth: { autoRefreshToken: false, persistSession: false } });
const adminDb = await authenticatedDatabase(url, anonKey, required("TEST_ADMIN_EMAIL"), password);
const adminUser = check(await adminDb.auth.getUser(), "Session admin").user;
const profile = check(await adminDb.from("profiles").select("organization_id").eq("id", adminUser.id).single(), "Profile admin");
if (!profile.organization_id) throw new Error("Organization admin tidak tersedia.");
const organizationId = profile.organization_id;

if (mode === "cleanup") {
  process.stdout.write(`${JSON.stringify({ mode, ...(await cleanup({ authAdmin, adminDb, organizationId })) }, null, 2)}\n`);
  process.exit(0);
}

const [roles, warehouses] = await Promise.all([
  Promise.resolve(check(await adminDb.from("roles").select("id,code,name,is_system").eq("organization_id", organizationId).order("code"), "Role organization")),
  Promise.resolve(check(await adminDb.from("warehouses").select("id,code,name").eq("organization_id", organizationId).eq("status", "active").order("code"), "Warehouse organization")),
]);
const qaUsers = await setupQaUsers({ authAdmin, adminDb, roles, warehouses, password });
if (mode === "setup") {
  process.stdout.write(`${JSON.stringify({ mode, qa_users_ready: qaUsers.length, roles: qaUsers.map((user) => user.roleCode) }, null, 2)}\n`);
  process.exit(0);
}

const adminCookie = await localSession(baseUrl, required("TEST_ADMIN_EMAIL"), password);
const auditBeforeResult = await adminDb.from("audit_logs").select("id", { count: "exact", head: true });
if (auditBeforeResult.error) throw new Error(`Audit count awal: ${auditBeforeResult.error.message}`);
const auditBefore = auditBeforeResult.count ?? 0;
const roleAssignments = check(await adminDb.from("role_permissions").select("role_id,permission_code").in("role_id", roles.map((role) => role.id)), "Permission assignment");
const permissionsByRole = new Map(roles.map((role) => [role.id, new Set(roleAssignments.filter((item) => item.role_id === role.id).map((item) => item.permission_code))]));
const menuContracts = [
  ["Warehouses", "warehouse.view"], ["Products", "product.view"], ["Categories", "product.view"], ["Units / Satuan", "product.view"], ["Suppliers", "supplier.view"],
  ["Inventory", "inventory.view"], ["Receiving", "receiving.view"], ["Outbound", "outbound.view"], ["Picking", "picking.view"], ["Packing", "packing.view"], ["Transfers", "transfer.view"],
  ["Stock Opname", "stock_opname.view"], ["Approvals", "approval.view"], ["Reports", "report.view"], ["Audit Logs", "audit_log.view"], ["Users", "user.view"], ["Roles", "user.view"], ["Settings", "settings.manage"],
];
const target = qaUsers.find((user) => user.roleCode === "viewer");
const viewerRole = roles.find((role) => role.code === "viewer");
if (!target || !viewerRole || !warehouses.length) throw new Error("Target QA viewer atau warehouse tidak tersedia.");
const targetProfile = check(await adminDb.from("profiles").select("full_name,email,phone,avatar_url,is_active").eq("id", target.id).single(), "Target profile");
const targetBody = { full_name: targetProfile.full_name, phone: targetProfile.phone ?? "", avatar_url: targetProfile.avatar_url ?? "", is_active: true, role_ids: [viewerRole.id], warehouse_ids: [warehouses[0].id] };

const roleQa = [];
for (const qaUser of qaUsers) {
  const cookie = await localSession(baseUrl, qaUser.email, password);
  const permissionSet = permissionsByRole.get(qaUser.roleId) ?? new Set();
  const [dashboard, usersPage, rolesPage, settingsPage, userMutation, settingsMutation] = await Promise.all([
    appRequest(baseUrl, cookie, "/dashboard"),
    appRequest(baseUrl, cookie, "/users"),
    appRequest(baseUrl, cookie, "/roles"),
    appRequest(baseUrl, cookie, "/settings"),
    appRequest(baseUrl, cookie, `/api/admin/users/${target.id}`, { method: "PUT", body: targetBody }),
    appRequest(baseUrl, cookie, "/api/settings", { method: "PUT", body: { adjustment_approval_threshold: 5, default_currency: "IDR" } }),
  ]);
  const expectedMenus = menuContracts.filter(([, permission]) => permissionSet.has(permission)).map(([label]) => label);
  const unexpectedMenus = menuContracts.filter(([label, permission]) => !permissionSet.has(permission) && dashboard.text.includes(`>${label}<`)).map(([label]) => label);
  const assignedWarehouses = check(await createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } }).auth.signInWithPassword({ email: qaUser.email, password }), `Login role ${qaUser.roleCode}`);
  const roleClient = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false }, global: { headers: { Authorization: `Bearer ${assignedWarehouses.session.access_token}` } } });
  const warehouseRows = check(await roleClient.from("user_warehouses").select("warehouse_id").eq("user_id", qaUser.id), `Warehouse access ${qaUser.roleCode}`);
  roleQa.push({
    role: qaUser.roleCode,
    dashboard_status: dashboard.status,
    visible_menu_matches: expectedMenus.every((label) => dashboard.text.includes(`>${label}<`)) && unexpectedMenus.length === 0,
    warehouse_assignment_count: warehouseRows.length,
    users_route_status: usersPage.status,
    users_route_protected: permissionSet.has("user.view") ? usersPage.status === 200 && !routeDenied(usersPage) : routeDenied(usersPage),
    roles_route_status: rolesPage.status,
    roles_route_protected: permissionSet.has("user.view") ? rolesPage.status === 200 && !routeDenied(rolesPage) : routeDenied(rolesPage),
    settings_route_status: settingsPage.status,
    settings_route_protected: permissionSet.has("settings.manage") ? settingsPage.status === 200 && !routeDenied(settingsPage) : routeDenied(settingsPage),
    user_handler_status: userMutation.status,
    user_handler_denial_correct: permissionSet.has("user.manage") ? userMutation.status === 200 : userMutation.status === 403,
    settings_handler_status: settingsMutation.status,
    settings_handler_denial_correct: permissionSet.has("settings.manage") ? settingsMutation.status === 200 : settingsMutation.status === 403,
  });
}

const roleCode = `qa_admin_${Date.now().toString(36)}`;
const customRole = check(await adminDb.from("roles").insert({ organization_id: organizationId, code: roleCode, name: "QA Administration Role", description: "Temporary role for Administration QA", is_system: false }).select("id").single(), "Create custom role");
const permissionCodes = ["warehouse.view", "product.view", "user.view"];
const permissionUpdate = await appRequest(baseUrl, adminCookie, `/api/roles/${customRole.id}/permissions`, { method: "PUT", body: { permission_codes: permissionCodes } });
const permissionRetry = await appRequest(baseUrl, adminCookie, `/api/roles/${customRole.id}/permissions`, { method: "PUT", body: { permission_codes: permissionCodes } });
const persistedPermissions = check(await adminDb.from("role_permissions").select("permission_code").eq("role_id", customRole.id).order("permission_code"), "Persisted role permissions");
const roleDetailPage = await appRequest(baseUrl, adminCookie, `/roles/${customRole.id}`);
const builtInRole = roles.find((role) => role.is_system);
const builtInProtection = builtInRole ? await appRequest(baseUrl, adminCookie, `/api/roles/${builtInRole.id}/permissions`, { method: "PUT", body: { permission_codes: [] } }) : { status: 0 };

const originalEmail = targetProfile.email;
const updatedUserBody = { full_name: "QA Viewer Diperbarui", email: "email-must-not-change@example.invalid", phone: "081234567890", avatar_url: "", is_active: true, role_ids: [viewerRole.id, customRole.id], warehouse_ids: warehouses.map((warehouse) => warehouse.id) };
const userUpdate = await appRequest(baseUrl, adminCookie, `/api/admin/users/${target.id}`, { method: "PUT", body: updatedUserBody });
const userRetry = await appRequest(baseUrl, adminCookie, `/api/admin/users/${target.id}`, { method: "PUT", body: updatedUserBody });
const [updatedProfile, updatedRoles, updatedWarehouses, updatedDetail] = await Promise.all([
  adminDb.from("profiles").select("full_name,email,phone,is_active").eq("id", target.id).single(),
  adminDb.from("user_roles").select("role_id").eq("user_id", target.id),
  adminDb.from("user_warehouses").select("warehouse_id").eq("user_id", target.id),
  appRequest(baseUrl, adminCookie, `/users/${target.id}`),
]);
check(updatedProfile, "Updated profile"); check(updatedRoles, "Updated roles"); check(updatedWarehouses, "Updated warehouses");
const inactiveBody = { ...updatedUserBody, is_active: false };
const inactiveUpdate = await appRequest(baseUrl, adminCookie, `/api/admin/users/${target.id}`, { method: "PUT", body: inactiveBody });
const viewerCookie = await localSession(baseUrl, target.email, password);
const inactivePage = await appRequest(baseUrl, viewerCookie, "/dashboard");
const restoredBody = { ...targetBody, full_name: `QA ${target.roleCode.replaceAll("_", " ")}` };
const restoreUser = await appRequest(baseUrl, adminCookie, `/api/admin/users/${target.id}`, { method: "PUT", body: restoredBody });
const restoredPage = await appRequest(baseUrl, adminCookie, `/users/${target.id}`);

const settingsRows = check(await adminDb.from("system_settings").select("setting_key,setting_value").eq("organization_id", organizationId).in("setting_key", ["adjustment_approval_threshold", "default_currency"]), "Settings awal");
const thresholdSetting = settingsRows.find((row) => row.setting_key === "adjustment_approval_threshold");
const currencySetting = settingsRows.find((row) => row.setting_key === "default_currency");
const initialThreshold = Number(thresholdSetting?.setting_value?.quantity ?? 0);
const initialCurrency = String(currencySetting?.setting_value?.code ?? "IDR");
const alternateThreshold = initialThreshold === 6 ? 7 : 6;
const alternateCurrency = initialCurrency === "USD" ? "IDR" : "USD";
const settingsUpdate = await appRequest(baseUrl, adminCookie, "/api/settings", { method: "PUT", body: { adjustment_approval_threshold: alternateThreshold, default_currency: alternateCurrency } });
const persistedSettings = check(await adminDb.from("system_settings").select("setting_key,setting_value,updated_by,updated_at").eq("organization_id", organizationId).in("setting_key", ["adjustment_approval_threshold", "default_currency"]), "Settings tersimpan");
const settingsRefresh = await appRequest(baseUrl, adminCookie, "/settings");
const settingsRestore = await appRequest(baseUrl, adminCookie, "/api/settings", { method: "PUT", body: { adjustment_approval_threshold: initialThreshold, default_currency: initialCurrency } });

const roleCleanup = await adminDb.from("roles").delete().eq("id", customRole.id).eq("is_system", false);
check(roleCleanup, "Cleanup custom role");
const auditAfterResult = await adminDb.from("audit_logs").select("id", { count: "exact", head: true });
if (auditAfterResult.error) throw new Error(`Audit count akhir: ${auditAfterResult.error.message}`);
const auditAfter = auditAfterResult.count ?? 0;
const finalTarget = check(await adminDb.from("profiles").select("full_name,email,is_active").eq("id", target.id).single(), "Target final");

const administration = {
  six_role_qa: roleQa,
  custom_role: {
    create_and_permission_update: permissionUpdate.status === 200,
    retry_idempotent: permissionRetry.status === 200 && persistedPermissions.length === permissionCodes.length,
    detail_has_grouped_matrix: roleDetailPage.status === 200 && ["Master Data", "Inventory Operations", "Administration"].every((label) => roleDetailPage.text.includes(label)),
    built_in_protected: builtInProtection.status === 409,
    removed_after_test: !roleCleanup.error,
  },
  user_management: {
    update_status: userUpdate.status,
    retry_status: userRetry.status,
    name_persisted: updatedProfile.data?.full_name === updatedUserBody.full_name,
    email_immutable: updatedProfile.data?.email === originalEmail,
    multiple_roles_persisted: updatedRoles.data?.length === 2,
    multiple_warehouses_persisted: updatedWarehouses.data?.length === warehouses.length,
    detail_after_update: updatedDetail.status === 200 && updatedDetail.text.includes(updatedUserBody.full_name),
    inactive_update: inactiveUpdate.status === 200,
    inactive_route_blocked: inactivePage.status >= 300 && inactivePage.status < 400,
    restored: restoreUser.status === 200 && restoredPage.status === 200 && restoredPage.text.includes(restoredBody.full_name) && finalTarget.is_active === true,
  },
  settings: {
    update_status: settingsUpdate.status,
    json_shape_persisted: persistedSettings.some((row) => row.setting_key === "adjustment_approval_threshold" && Number(row.setting_value?.quantity) === alternateThreshold) && persistedSettings.some((row) => row.setting_key === "default_currency" && row.setting_value?.code === alternateCurrency),
    updated_by_and_at: persistedSettings.every((row) => row.updated_by === adminUser.id && Boolean(row.updated_at)),
    refresh_status: settingsRefresh.status,
    human_form_present: settingsRefresh.text.includes("Batas approval adjustment") && settingsRefresh.text.includes("Default currency"),
    restored: settingsRestore.status === 200,
  },
  persistent_database_audit_for_admin_changes: auditAfter > auditBefore,
};
administration.ok = roleQa.every((item) => item.dashboard_status === 200 && item.visible_menu_matches && item.warehouse_assignment_count === 1 && item.users_route_protected && item.roles_route_protected && item.settings_route_protected && item.user_handler_denial_correct && item.settings_handler_denial_correct)
  && Object.entries(administration.custom_role).every(([, value]) => value === true)
  && Object.entries(administration.user_management).every(([key, value]) => key.endsWith("status") ? value === 200 : value === true)
  && Object.entries(administration.settings).every(([key, value]) => key.endsWith("status") ? value === 200 : value === true);

process.stdout.write(`${JSON.stringify({ mode, qa_users_ready: qaUsers.length, administration }, null, 2)}\n`);
if (!administration.ok) process.exitCode = 1;
