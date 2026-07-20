import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";

for (const line of fs.readFileSync(path.resolve(process.cwd(), ".env"), "utf8").split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (!match || process.env[match[1]]) continue;
  let value = match[2];
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  process.env[match[1]] = value;
}

function required(name) {
  if (!process.env[name]) throw new Error(`Environment ${name} belum tersedia.`);
  return process.env[name];
}

const supabase = createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"), { auth: { autoRefreshToken: false, persistSession: false } });
const probes = {
  authentication: () => supabase.from("profiles").select("id,organization_id,email,full_name,is_active").limit(1),
  organizations: () => supabase.from("organizations").select("id,code,name,status,timezone").limit(1),
  roles_permissions: () => supabase.from("user_roles").select("user_id,role_id,roles(id,code,name,role_permissions(permission_code,permissions(code,name)))").limit(1),
  dashboard: () => supabase.from("inventory_movements").select("id,movement_type,quantity,product_id,created_at").limit(1),
  warehouses: () => supabase.from("warehouses").select("id,code,name,status,capacity,manager_user_id").limit(1),
  locations: () => supabase.from("warehouse_locations").select("id,warehouse_id,parent_id,code,name,location_type,status,can_store_stock").limit(1),
  products: () => supabase.from("products").select("id,sku,name,unit_id,category_id,is_active,track_batch,track_serial,track_expiry").limit(1),
  categories_units: async () => {
    const [categories, units] = await Promise.all([
      supabase.from("product_categories").select("id,slug,name,parent_id,is_active").limit(1),
      supabase.from("units").select("id,code,name,symbol").limit(1),
    ]);
    return { error: categories.error ?? units.error };
  },
  suppliers: () => supabase.from("suppliers").select("id,code,name,contact_name,email,phone,is_active").limit(1),
  inventory: () => supabase.from("inventory_balances").select("id,product_id,warehouse_id,location_id,quantity_on_hand,quantity_reserved,quantity_available,quantity_damaged,quantity_quarantine").limit(1),
  receiving: () => supabase.from("goods_receipts").select("id,receipt_number,status,goods_receipt_items(id,product_id,expected_quantity,received_quantity,destination_location_id)").limit(1),
  outbound: () => supabase.from("outbound_orders").select("id,outbound_number,status,outbound_order_items(id,product_id,requested_quantity,reserved_quantity,shipped_quantity),inventory_reservations(id,status,quantity)").limit(1),
  picking: () => supabase.from("picking_lists").select("id,picking_number,status,picking_list_items(id,product_id,source_location_id,required_quantity,picked_quantity)").limit(1),
  packing: () => supabase.from("packing_orders").select("id,packing_number,outbound_order_id,status,package_count,courier,tracking_number").limit(1),
  transfers: () => supabase.from("stock_transfers").select("id,transfer_number,transfer_type,status,stock_transfer_items(id,product_id,source_location_id,destination_location_id,requested_quantity)").limit(1),
  adjustments: () => supabase.from("stock_adjustments").select("id,adjustment_number,adjustment_type,status,stock_adjustment_items(id,product_id,location_id,system_quantity,adjustment_quantity,final_quantity)").limit(1),
  stock_opname: () => supabase.from("stock_opnames").select("id,opname_number,status,stock_opname_items(id,product_id,location_id,system_quantity,counted_quantity,difference)").limit(1),
  approvals: () => supabase.from("approval_requests").select("id,approval_type,reference_type,reference_id,status,requested_by,assigned_approver_id").limit(1),
  notifications: () => supabase.from("notifications").select("id,user_id,title,message,notification_type,is_read,read_at").limit(1),
  audit_logs: () => supabase.from("audit_logs").select("id,user_id,action,entity_type,entity_id,old_data,new_data,created_at").limit(1),
  users: () => supabase.from("profiles").select("id,full_name,email,phone,is_active,user_roles(role_id),user_warehouses(warehouse_id)").limit(1),
  roles: () => supabase.from("roles").select("id,code,name,is_system,role_permissions(permission_code)").limit(1),
  settings: () => supabase.from("system_settings").select("id,setting_key,setting_value,description,updated_at").limit(1),
};

const report = {};
for (const [module, probe] of Object.entries(probes)) {
  const result = await probe();
  report[module] = result.error ? `failed: ${result.error.message}` : "passed";
}
const buckets = await supabase.storage.listBuckets();
report.storage = buckets.error ? `failed: ${buckets.error.message}` : ["adjustment-evidence", "imports", "inventory-documents", "product-images"].every((name) => buckets.data.some((bucket) => bucket.name === name)) ? "passed" : "failed: bucket mismatch";
const failed = Object.values(report).filter((value) => value !== "passed");
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (failed.length) process.exitCode = 1;
