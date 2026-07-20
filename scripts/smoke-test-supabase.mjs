import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";

function loadEnvironment() {
  const file = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(file)) throw new Error(".env tidak ditemukan.");
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2];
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

loadEnvironment();
const supabase = createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

const report = {
  login: false,
  profile: false,
  organization: false,
  roles_permissions: false,
  dashboard: false,
  warehouses: 0,
  master_create_read: false,
  inventory_rows: 0,
  cleanup: "not-needed",
  logout: false,
};
let testSupplierId = null;

try {
  const loginResult = await supabase.auth.signInWithPassword({ email: required("TEST_ADMIN_EMAIL"), password: required("TEST_ADMIN_PASSWORD") });
  if (loginResult.error) {
    const admin = createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"), { auth: { autoRefreshToken: false, persistSession: false } });
    const usersResult = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const testUser = usersResult.data?.users.find((user) => user.email?.toLowerCase() === required("TEST_ADMIN_EMAIL").toLowerCase());
    const diagnosis = usersResult.error ? "Auth admin API tidak dapat memverifikasi akun" : testUser ? `akun ditemukan, email_confirmed=${Boolean(testUser.email_confirmed_at)}` : "akun tidak ditemukan";
    throw new Error(`Login admin: ${loginResult.error.message} (${diagnosis}).`);
  }
  const auth = loginResult.data;
  if (!auth.user) throw new Error("Login admin tidak menghasilkan user.");
  report.login = true;

  const profile = check(await supabase.from("profiles").select("id,organization_id,full_name,is_active").eq("id", auth.user.id).single(), "Load profile");
  if (!profile.organization_id || !profile.is_active) throw new Error("Profile admin tidak aktif atau belum memiliki organisasi.");
  report.profile = true;

  const organization = check(await supabase.from("organizations").select("id,name,status,timezone").eq("id", profile.organization_id).single(), "Load organization");
  if (!organization.id) throw new Error("Organization tidak ditemukan.");
  report.organization = true;

  const assignments = check(await supabase.from("user_roles").select("role_id,roles(id,code,name,role_permissions(permission_code,permissions(code,name)))").eq("user_id", auth.user.id), "Load roles dan permissions");
  if (!assignments.length) throw new Error("Admin test belum memiliki role.");
  report.roles_permissions = true;

  const [products, balances, movements, transfers, adjustments, approvals] = await Promise.all([
    supabase.from("products").select("id", { count: "exact", head: true }).eq("is_active", true),
    supabase.from("inventory_balances").select("id", { count: "exact", head: true }),
    supabase.from("inventory_movements").select("id").order("created_at", { ascending: false }).limit(5),
    supabase.from("stock_transfers").select("id").order("created_at", { ascending: false }).limit(5),
    supabase.from("stock_adjustments").select("id").eq("status", "pending_approval").limit(5),
    supabase.from("approval_requests").select("id").eq("status", "pending").limit(5),
  ]);
  for (const [index, result] of [products, balances, movements, transfers, adjustments, approvals].entries()) check(result, `Dashboard query ${index + 1}`);
  report.dashboard = true;

  const warehouses = check(await supabase.from("warehouses").select("id,code,name,status").order("name").limit(100), "Load warehouses");
  report.warehouses = warehouses.length;

  const code = `SMOKE-${Date.now().toString(36).toUpperCase()}`;
  const supplier = check(await supabase.from("suppliers").insert({ organization_id: profile.organization_id, code, name: "StockFlow remote smoke test", notes: "Ephemeral record created by authenticated smoke test", is_active: false }).select("id,code,name,is_active").single(), "Create supplier master");
  testSupplierId = supplier.id;
  const savedSupplier = check(await supabase.from("suppliers").select("id,code,name,is_active").eq("id", testSupplierId).single(), "Read supplier master");
  if (savedSupplier.code !== code) throw new Error("Supplier smoke test tidak dapat dibaca kembali.");
  report.master_create_read = true;

  const inventory = check(await supabase.from("inventory_balances").select("id,product_id,warehouse_id,location_id,quantity_on_hand,quantity_reserved,quantity_available").limit(100), "Read inventory");
  report.inventory_rows = inventory.length;

  const cleanup = await supabase.from("suppliers").delete().eq("id", testSupplierId);
  if (cleanup.error) {
    check(await supabase.from("suppliers").update({ is_active: false, notes: "Inactive smoke-test record; automatic cleanup was blocked" }).eq("id", testSupplierId), "Deactivate smoke record");
    report.cleanup = "deactivated";
  } else {
    report.cleanup = "deleted";
    testSupplierId = null;
  }
} finally {
  const logout = await supabase.auth.signOut();
  report.logout = !logout.error;
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
