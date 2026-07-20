import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { csvCell } from "../src/lib/csv.ts";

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

function relation(value) {
  if (Array.isArray(value)) return value[0] ?? {};
  return value ?? {};
}

async function localSession(baseUrl, email, password) {
  if (typeof email !== "string" || typeof password !== "string") throw new Error("Credential QA tidak lengkap.");
  const credentialCheck = z.object({ email: z.email(), password: z.string().min(6).max(128) }).safeParse({ email, password });
  if (!credentialCheck.success) throw new Error(`Credential QA tidak valid: email_length=${email.length}, password_length=${password.length}, fields=${credentialCheck.error.issues.map((issue) => issue.path.join(".")).join(",")}.`);
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
    redirect: "manual",
  });
  if (!response.ok) {
    const body = await response.text();
    let message = "";
    try { message = JSON.parse(body).error ?? ""; } catch { message = ""; }
    throw new Error(`Login HTTP QA gagal dengan status ${response.status}: ${message || "respons tidak valid"}.`);
  }
  const setCookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie")].filter(Boolean);
  const cookie = setCookies.map((value) => value.split(";", 1)[0]).join("; ");
  if (!cookie) throw new Error("Login HTTP QA tidak menghasilkan session cookie.");
  return cookie;
}

async function request(baseUrl, cookie, route, body) {
  const response = await fetch(`${baseUrl}${route}`, {
    method: body ? "POST" : "GET",
    headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  return { response, text: await response.text() };
}

loadEnvironment();
const baseUrl = process.argv[2] ?? "http://localhost:3000";
const admin = createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Service-role access here is limited to read-only QA discovery. Every permission
// assertion below signs in through the application and executes as that user.
const users = check(await admin.auth.admin.listUsers({ page: 1, perPage: 1000 }), "Daftar akun QA").users;
const qaUsers = users.filter((user) => String(user.user_metadata?.full_name ?? "").startsWith("QA "));
const qaUserIds = qaUsers.map((user) => user.id);
if (!qaUserIds.length) throw new Error("Akun role QA tidak ditemukan.");

const preparedQaUsers = [];
for (const user of qaUsers) {
  const preparedEmail = `qa-${user.id.slice(0, 8)}@stockflow.example.com`;
  const passwordReset = await admin.auth.admin.updateUserById(user.id, {
    email: preparedEmail,
    email_confirm: true,
    password: required("TEST_ADMIN_PASSWORD"),
  });
  if (passwordReset.error) throw new Error(`Password akun QA tidak dapat disiapkan: ${passwordReset.error.message}`);
  preparedQaUsers.push({ ...passwordReset.data.user, email: preparedEmail });
}

const assignments = check(await admin.from("user_roles").select("user_id,roles(code,name)").in("user_id", qaUserIds), "Role akun QA");
const userByRole = new Map();
for (const assignment of assignments) {
  const role = relation(assignment.roles);
  const user = preparedQaUsers.find((candidate) => candidate.id === assignment.user_id);
  if (role.code && user?.email) userByRole.set(role.code, user);
}

const expectedRoles = ["warehouse_manager", "supervisor", "inventory_staff", "picker", "packer", "viewer"];
for (const role of expectedRoles) if (!userByRole.has(role)) throw new Error(`Akun QA ${role} tidak ditemukan.`);

const [transfer, picking, packing, warehouse] = await Promise.all([
  admin.from("stock_transfers").select("id").eq("transfer_number", "TRF-JKT-202607-00002").single(),
  admin.from("picking_lists").select("id").eq("picking_number", "PICK-JKT-202607-00001").single(),
  admin.from("packing_orders").select("id").eq("packing_number", "PACK-JKT-202607-00001").single(),
  admin.from("warehouses").select("id").eq("code", "BDG").single(),
]);
const ids = {
  transfer: check(transfer, "Transfer QA").id,
  picking: check(picking, "Picking QA").id,
  packing: check(packing, "Packing QA").id,
  warehouse: check(warehouse, "Warehouse QA").id,
};

const deniedCases = [
  ["warehouse_manager", `/api/transfers/${ids.transfer}`, { action: "complete" }, 200],
  ["supervisor", "/api/admin/users/invite", { email: "permission-denied@example.invalid", full_name: "Permission Denied", role_code: "viewer", warehouse_ids: [] }, 403],
  ["inventory_staff", `/api/picking/${ids.picking}`, { action: "start" }, 403],
  ["picker", `/api/packing/${ids.packing}`, { action: "start" }, 403],
  ["packer", `/api/picking/${ids.picking}`, { action: "start" }, 403],
  ["viewer", `/api/transfers/${ids.transfer}`, { action: "ship" }, 403],
];

const permissionResults = [];
for (const [role, route, body, expectedStatus] of deniedCases) {
  const user = userByRole.get(role);
  const cookie = await localSession(baseUrl, user.email, required("TEST_ADMIN_PASSWORD"));
  const { response, text } = await request(baseUrl, cookie, route, body);
  const safeMessage = (() => { try { return JSON.parse(text).error ?? ""; } catch { return ""; } })();
  permissionResults.push({ role, status: response.status, expected_status: expectedStatus, passed: response.status === expectedStatus, safe_message: !safeMessage || !/[0-9a-f]{8}-[0-9a-f-]{27}/i.test(safeMessage) });
}

const adminCookie = await localSession(baseUrl, required("TEST_ADMIN_EMAIL"), required("TEST_ADMIN_PASSWORD"));
const exportResources = ["inventory", "movements", "receiving", "outbound", "transfers", "stock-adjustments", "stock-opname"];
const exportResults = [];
for (const resource of exportResources) {
  const { response, text } = await request(baseUrl, adminCookie, `/api/export/${resource}?warehouse=${ids.warehouse}`);
  exportResults.push({
    resource,
    status: response.status,
    csv: response.headers.get("content-type")?.startsWith("text/csv") ?? false,
    no_store: response.headers.get("cache-control")?.includes("no-store") ?? false,
    no_internal_uuid: !/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(text),
    no_organization_id: !/organization_id/i.test(text),
    rows: Math.max(0, text.split(/\r?\n/).filter(Boolean).length - 1),
  });
}

const formulaInputs = ["=1+1", "+SUM(A1:A2)", "-10", "@command", "\t=HYPERLINK(\"https://example.invalid\")"];
const formulaSafe = formulaInputs.every((value) => csvCell(value).startsWith("\"'"));

const report = {
  permission_handlers: permissionResults,
  exports: exportResults,
  csv_formula_injection_safe: formulaSafe,
  ok: permissionResults.every((item) => item.passed && item.safe_message)
    && exportResults.every((item) => item.status === 200 && item.csv && item.no_store && item.no_internal_uuid && item.no_organization_id)
    && formulaSafe,
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!report.ok) process.exitCode = 1;
