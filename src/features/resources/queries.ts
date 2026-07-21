import type { ResourceConfig } from "./config";
import { createClient } from "@/lib/supabase/server";
import { toUserMessage } from "@/lib/errors";
import { cleanLocationName } from "@/features/locations/location-hierarchy";
import { getAuthUsersById } from "@/lib/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

type Row = Record<string, unknown>;

function categoryParentName(row: Row) {
  const parent = row.parent;
  if (Array.isArray(parent)) return String((parent[0] as Row | undefined)?.name ?? "");
  return parent && typeof parent === "object" ? String((parent as Row).name ?? "") : "";
}

function relatedRow(value: unknown): Row {
  if (Array.isArray(value)) return (value[0] as Row | undefined) ?? {};
  return value && typeof value === "object" ? value as Row : {};
}

function label(parts: unknown[]) {
  return parts.filter((part) => part !== null && part !== undefined && String(part).trim()).map(String).join(" · ") || "—";
}

async function resolveDocumentLabels(supabase: SupabaseClient<Database>, rawIds: unknown[]) {
  const ids = [...new Set(rawIds.map(String).filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  const result = new Map<string, string>();
  if (!ids.length) return result;
  const [receipts, outbounds, picks, packs, transfers, adjustments, opnames] = await Promise.all([
    supabase.from("goods_receipts").select("id,receipt_number").in("id", ids),
    supabase.from("outbound_orders").select("id,outbound_number").in("id", ids),
    supabase.from("picking_lists").select("id,picking_number").in("id", ids),
    supabase.from("packing_orders").select("id,packing_number").in("id", ids),
    supabase.from("stock_transfers").select("id,transfer_number").in("id", ids),
    supabase.from("stock_adjustments").select("id,adjustment_number").in("id", ids),
    supabase.from("stock_opnames").select("id,opname_number").in("id", ids),
  ]);
  const add = (rows: Row[], key: string, types: string[]) => rows.forEach((row) => {
    const value = String(row[key] ?? "Dokumen terkait");
    types.forEach((type) => result.set(`${type}:${String(row.id)}`, value));
    if (!result.has(String(row.id))) result.set(String(row.id), value);
  });
  add((receipts.data ?? []) as Row[], "receipt_number", ["goods_receipt", "goods_receipts"]);
  add((outbounds.data ?? []) as Row[], "outbound_number", ["outbound_order", "outbound_orders"]);
  add((picks.data ?? []) as Row[], "picking_number", ["picking_list", "picking_lists"]);
  add((packs.data ?? []) as Row[], "packing_number", ["packing_order", "packing_orders"]);
  add((transfers.data ?? []) as Row[], "transfer_number", ["stock_transfer", "stock_transfers"]);
  add((adjustments.data ?? []) as Row[], "adjustment_number", ["stock_adjustment", "stock_adjustments"]);
  add((opnames.data ?? []) as Row[], "opname_number", ["stock_opname", "stock_opnames"]);
  return result;
}

function categoryHierarchy(input: Row[]) {
  const rows: Row[] = input.map((row): Row => ({ ...row, parent_name: categoryParentName(row) }));
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const children = new Map<string, Row[]>();
  const roots: Row[] = [];
  const compareName = (left: Row, right: Row) => String(left.name ?? "").localeCompare(String(right.name ?? ""), "id", { sensitivity: "base" });

  for (const row of rows) {
    const parentId = row.parent_id ? String(row.parent_id) : "";
    if (!parentId || !byId.has(parentId) || parentId === String(row.id)) {
      roots.push(row);
      continue;
    }
    children.set(parentId, [...(children.get(parentId) ?? []), row]);
  }

  const ordered: Row[] = [];
  const visited = new Set<string>();
  const visit = (row: Row, depth: number, isLast: boolean) => {
    const id = String(row.id);
    if (visited.has(id)) return;
    visited.add(id);
    ordered.push({ ...row, category_depth: depth, category_is_last: isLast });
    const descendants = [...(children.get(id) ?? [])].sort(compareName);
    descendants.forEach((child, index) => visit(child, depth + 1, index === descendants.length - 1));
  };

  const sortedRoots = roots.sort(compareName);
  sortedRoots.forEach((root, index) => visit(root, 0, index === sortedRoots.length - 1));
  rows.filter((row) => !visited.has(String(row.id))).sort(compareName).forEach((row, index, remaining) => visit(row, 0, index === remaining.length - 1));
  return ordered;
}

function safeSearch(value: string) {
  return value.replace(/[%(),]/g, "").trim().slice(0, 100);
}

function safeFilterValue(value: string) {
  return /^[a-z0-9_-]{1,100}$/i.test(value) ? value : "";
}

export async function listResource(config: ResourceConfig, options: { page: number; pageSize: number; search: string; status: string; warehouse?: string; showEmpty?: boolean; lowStock?: boolean }) {
  const supabase = await createClient();
  if (config.slug === "inventory") {
    const from = (options.page - 1) * options.pageSize;
    const search = safeSearch(options.search);
    const warehouse = safeFilterValue(options.warehouse ?? "");
    let searchFilter = "";

    if (search) {
      const [productsResult, warehousesResult, locationsResult] = await Promise.all([
        supabase.from("products").select("id").or(`sku.ilike.%${search}%,name.ilike.%${search}%`).limit(1000),
        supabase.from("warehouses").select("id").or(`code.ilike.%${search}%,name.ilike.%${search}%`).limit(1000),
        supabase.from("warehouse_locations").select("id").or(`code.ilike.%${search}%,name.ilike.%${search}%`).limit(1000),
      ]);
      const searchError = productsResult.error ?? warehousesResult.error ?? locationsResult.error;
      if (searchError) return { rows: [], total: 0, error: toUserMessage(searchError) };
      const filters = [
        productsResult.data?.length ? `product_id.in.(${productsResult.data.map((row) => row.id).join(",")})` : "",
        warehousesResult.data?.length ? `warehouse_id.in.(${warehousesResult.data.map((row) => row.id).join(",")})` : "",
        locationsResult.data?.length ? `location_id.in.(${locationsResult.data.map((row) => row.id).join(",")})` : "",
      ].filter(Boolean);
      if (!filters.length) return { rows: [], total: 0, error: undefined };
      searchFilter = filters.join(",");
    }

    let query = supabase
      .from("inventory_balances")
      .select("*,product:product_id(sku,name,minimum_stock),warehouse:warehouse_id(code,name),location:location_id(code,name)", { count: "exact" });
    if (warehouse) query = query.eq("warehouse_id", warehouse);
    if (!options.showEmpty) query = query.or("quantity_on_hand.neq.0,quantity_reserved.neq.0,quantity_damaged.neq.0,quantity_quarantine.neq.0");
    if (searchFilter) query = query.or(searchFilter);
    const result = options.lowStock
      ? await query.order("updated_at", { ascending: false }).limit(5000)
      : await query.order("updated_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const mappedRows = ((result.data ?? []) as unknown as Row[]).map((row) => {
      const product = relatedRow(row.product);
      const relatedWarehouse = relatedRow(row.warehouse);
      const location = relatedRow(row.location);
      const onHand = Number(row.quantity_on_hand ?? 0);
      const reserved = Number(row.quantity_reserved ?? 0);
      return {
        ...row,
        sku: product.sku ?? "-",
        product_name: product.name ?? "Produk tidak ditemukan",
        minimum_stock: Number(product.minimum_stock ?? 0),
        warehouse_label: label([relatedWarehouse.code, relatedWarehouse.name]),
        location_label: label([location.code, cleanLocationName(String(location.code ?? ""), String(location.name ?? "Lokasi"))]),
        quantity_available: onHand - reserved,
      };
    });
    const lowStockRows = options.lowStock
      ? mappedRows.filter((row) => Number(row.minimum_stock ?? 0) > 0 && Number(row.quantity_available ?? 0) <= Number(row.minimum_stock ?? 0))
      : mappedRows;
    const rows = options.lowStock ? lowStockRows.slice(from, from + options.pageSize) : lowStockRows;
    return { rows, total: options.lowStock ? lowStockRows.length : result.count ?? 0, error: result.error ? toUserMessage(result.error) : undefined };
  }
  if (config.slug === "categories") {
    const { data, error } = await supabase
      .from("product_categories")
      .select("*,parent:parent_id(name)")
      .order("name")
      .limit(1000);
    if (error) return { rows: [], total: 0, error: toUserMessage(error) };
    const search = safeSearch(options.search).toLocaleLowerCase("id");
    const ordered = categoryHierarchy((data ?? []) as unknown as Row[]);
    const filtered = search
      ? ordered.filter((row) => [row.name, row.slug].some((value) => String(value ?? "").toLocaleLowerCase("id").includes(search)))
      : ordered;
    const from = (options.page - 1) * options.pageSize;
    return { rows: filtered.slice(from, from + options.pageSize), total: filtered.length, error: undefined };
  }
  const from = (options.page - 1) * options.pageSize;
  if (config.slug === "receiving") {
    const search = safeSearch(options.search);
    const status = safeFilterValue(options.status);
    const warehouse = safeFilterValue(options.warehouse ?? "");
    let query = supabase.from("goods_receipts").select("*,supplier:supplier_id(code,name),warehouse:warehouse_id(code,name)", { count: "exact" });
    if (search) query = query.or(`receipt_number.ilike.%${search}%,reference_number.ilike.%${search}%`);
    if (status) query = query.eq("status", status);
    if (warehouse) query = query.eq("warehouse_id", warehouse);
    const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const rows = ((data ?? []) as unknown as Row[]).map((row) => {
      const supplier = relatedRow(row.supplier);
      const relatedWarehouse = relatedRow(row.warehouse);
      return { ...row, supplier_name: label([supplier.code, supplier.name]), warehouse_label: label([relatedWarehouse.code, relatedWarehouse.name]) };
    });
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "outbound" || config.slug === "picking") {
    const search = safeSearch(options.search);
    const status = safeFilterValue(options.status);
    const warehouseFilter = safeFilterValue(options.warehouse ?? "");
    if (config.slug === "outbound") {
      let query = supabase.from("outbound_orders").select("*,warehouse:warehouse_id(code,name)", { count: "exact" });
      if (search) query = query.or(config.searchable.map((column) => `${column}.ilike.%${search}%`).join(","));
      if (status) query = query.eq("status", status);
      if (warehouseFilter) query = query.eq("warehouse_id", warehouseFilter);
      const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + options.pageSize - 1);
      const rows = ((data ?? []) as unknown as Row[]).map((row) => {
        const warehouse = relatedRow(row.warehouse);
        return { ...row, warehouse_label: label([warehouse.code, warehouse.name]) };
      });
      return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
    }
    let query = supabase.from("picking_lists").select("*,outbound:outbound_order_id(outbound_number),warehouse:warehouse_id(code,name),picker:assigned_user_id(full_name)", { count: "exact" });
    if (search) query = query.ilike("picking_number", `%${search}%`);
    if (status) query = query.eq("status", status);
    if (warehouseFilter) query = query.eq("warehouse_id", warehouseFilter);
    const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const rows = ((data ?? []) as unknown as Row[]).map((row) => {
      const outbound = relatedRow(row.outbound);
      const warehouse = relatedRow(row.warehouse);
      const picker = relatedRow(row.picker);
      return { ...row, outbound_number: outbound.outbound_number ?? "-", warehouse_label: label([warehouse.code, warehouse.name]), picker_name: picker.full_name ?? "Belum ditugaskan" };
    });
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "packing") {
    const search = safeSearch(options.search);
    const status = safeFilterValue(options.status);
    const warehouseFilter = safeFilterValue(options.warehouse ?? "");
    let query = supabase.from("packing_orders").select("*,outbound:outbound_order_id(outbound_number,customer_name),warehouse:warehouse_id(code,name),packer:packer_user_id(full_name)", { count: "exact" });
    if (search) query = query.or(`packing_number.ilike.%${search}%,tracking_number.ilike.%${search}%`);
    if (status) query = query.eq("status", status);
    if (warehouseFilter) query = query.eq("warehouse_id", warehouseFilter);
    const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const rows = ((data ?? []) as unknown as Row[]).map((row) => {
      const outbound = relatedRow(row.outbound);
      const warehouse = relatedRow(row.warehouse);
      const packer = relatedRow(row.packer);
      return { ...row, outbound_number: outbound.outbound_number ?? "-", customer_name: outbound.customer_name ?? "-", warehouse_label: label([warehouse.code, warehouse.name]), packer_name: packer.full_name ?? "Belum ditugaskan" };
    });
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "transfers") {
    const search = safeSearch(options.search);
    const status = safeFilterValue(options.status);
    const warehouse = safeFilterValue(options.warehouse ?? "");
    let query = supabase
      .from("stock_transfers")
      .select("*,source_warehouse:source_warehouse_id(code,name),destination_warehouse:destination_warehouse_id(code,name)", { count: "exact" });
    if (search) query = query.ilike("transfer_number", `%${search}%`);
    if (status) query = query.eq("status", status);
    if (warehouse) query = query.or(`source_warehouse_id.eq.${warehouse},destination_warehouse_id.eq.${warehouse}`);
    const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const rows = ((data ?? []) as unknown as Row[]).map((row) => {
      const sourceWarehouse = relatedRow(row.source_warehouse);
      const destinationWarehouse = relatedRow(row.destination_warehouse);
      return {
        ...row,
        source_warehouse_label: label([sourceWarehouse.code, sourceWarehouse.name]),
        destination_warehouse_label: label([destinationWarehouse.code, destinationWarehouse.name]),
      };
    });
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "stock-adjustments") {
    const search = safeSearch(options.search);
    const status = safeFilterValue(options.status);
    const warehouse = safeFilterValue(options.warehouse ?? "");
    let query = supabase.from("stock_adjustments").select("*,warehouse:warehouse_id(code,name)", { count: "exact" });
    if (search) query = query.or(`adjustment_number.ilike.%${search}%,reason.ilike.%${search}%`);
    if (status) query = query.eq("status", status);
    if (warehouse) query = query.eq("warehouse_id", warehouse);
    const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const rows = ((data ?? []) as unknown as Row[]).map((row) => {
      const relatedWarehouse = relatedRow(row.warehouse);
      return { ...row, warehouse_label: label([relatedWarehouse.code, relatedWarehouse.name]) };
    });
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "stock-opname") {
    const search = safeSearch(options.search);
    const status = safeFilterValue(options.status);
    const warehouseFilter = safeFilterValue(options.warehouse ?? "");
    let query = supabase.from("stock_opnames").select("*,warehouse:warehouse_id(code,name),location:location_id(code,name)", { count: "exact" });
    if (search) query = query.ilike("opname_number", `%${search}%`);
    if (status) query = query.eq("status", status);
    if (warehouseFilter) query = query.eq("warehouse_id", warehouseFilter);
    const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const rows = ((data ?? []) as unknown as Row[]).map((row) => {
      const warehouse = relatedRow(row.warehouse);
      const location = relatedRow(row.location);
      return {
        ...row,
        warehouse_label: label([warehouse.code, warehouse.name]),
        location_label: label([location.code, cleanLocationName(String(location.code ?? ""), String(location.name ?? "Lokasi"))]),
      };
    });
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "users") {
    const search = safeSearch(options.search);
    let query = supabase.from("profiles").select("*,role_assignments:user_roles(role:roles(id,code,name)),warehouse_assignments:user_warehouses(warehouse:warehouses(id,code,name))", { count: "exact" });
    if (search) query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`);
    const { data, count, error } = await query.order("full_name").range(from, from + options.pageSize - 1);
    const rawRows = (data ?? []) as unknown as Row[];
    const authUsers = await getAuthUsersById(rawRows.map((row) => String(row.id)));
    const rows = rawRows.map((row) => {
      const roles = (Array.isArray(row.role_assignments) ? row.role_assignments : []).map((assignment) => relatedRow(relatedRow(assignment).role)).filter((role) => role.name || role.code);
      const warehouses = (Array.isArray(row.warehouse_assignments) ? row.warehouse_assignments : []).map((assignment) => relatedRow(relatedRow(assignment).warehouse)).filter((warehouse) => warehouse.code || warehouse.name);
      return {
        ...row,
        role_label: roles.map((role) => String(role.name ?? role.code)).join(", ") || "Belum ada role",
        warehouse_access_label: warehouses.map((warehouse) => String(warehouse.code ?? warehouse.name)).join(", ") || "Tidak ada assignment",
        last_sign_in_at: authUsers.get(String(row.id))?.last_sign_in_at ?? null,
      };
    });
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "roles") {
    const search = safeSearch(options.search);
    let query = supabase.from("roles").select("*,user_assignments:user_roles(user_id)", { count: "exact" });
    if (search) query = query.or(`name.ilike.%${search}%,code.ilike.%${search}%`);
    const { data, count, error } = await query.order("is_system", { ascending: false }).order("name").range(from, from + options.pageSize - 1);
    const rows = ((data ?? []) as unknown as Row[]).map((row) => ({ ...row, user_count: Array.isArray(row.user_assignments) ? row.user_assignments.length : 0 }));
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "approvals") {
    const status = safeFilterValue(options.status);
    let query = supabase.from("approval_requests").select("*,requester:requested_by(full_name)", { count: "exact" });
    if (status) query = query.eq("status", status);
    const { data, count, error } = await query.order("requested_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const rawRows = (data ?? []) as unknown as Row[];
    const labels = await resolveDocumentLabels(supabase, rawRows.map((row) => row.reference_id));
    const search = safeSearch(options.search).toLocaleLowerCase("id");
    const rows: Row[] = rawRows.map((row): Row => ({
      ...row,
      requested_by_name: String(relatedRow(row.requester).full_name ?? "User"),
      reference_label: labels.get(`${String(row.reference_type ?? "")}:${String(row.reference_id ?? "")}`) ?? labels.get(String(row.reference_id ?? "")) ?? String(row.reference_type ?? "Dokumen").replace(/_/g, " "),
    })).filter((row) => !search || [row.approval_type, row.reference_type, row.reference_label, row.requested_by_name].some((value) => String(value ?? "").toLocaleLowerCase("id").includes(search)));
    return { rows, total: search ? rows.length : count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "audit-logs") {
    let query = supabase.from("audit_logs").select("*,user:user_id(full_name)", { count: "exact" });
    const search = safeSearch(options.search);
    if (search) query = query.or(`action.ilike.%${search}%,entity_type.ilike.%${search}%`);
    const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const rawRows = (data ?? []) as unknown as Row[];
    const labels = await resolveDocumentLabels(supabase, rawRows.map((row) => row.entity_id));
    const rows = rawRows.map((row) => ({
      ...row,
      user_name: relatedRow(row.user).full_name ?? "Sistem",
      entity_label: labels.get(`${String(row.entity_type ?? "")}:${String(row.entity_id ?? "")}`) ?? labels.get(String(row.entity_id ?? "")) ?? "Dokumen terkait",
    }));
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  if (config.slug === "movements") {
    const search = safeSearch(options.search);
    const warehouseFilter = safeFilterValue(options.warehouse ?? "");
    let query = supabase.from("inventory_movements").select("*,product:product_id(sku,name),source_location:source_location_id(code,name),destination_location:destination_location_id(code,name),creator:created_by(full_name)", { count: "exact" });
    if (search) query = query.or(`movement_number.ilike.%${search}%,movement_type.ilike.%${search}%,reference_type.ilike.%${search}%`);
    if (warehouseFilter) query = query.or(`source_warehouse_id.eq.${warehouseFilter},destination_warehouse_id.eq.${warehouseFilter}`);
    const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + options.pageSize - 1);
    const rawRows = (data ?? []) as unknown as Row[];
    const labels = await resolveDocumentLabels(supabase, rawRows.map((row) => row.reference_id));
    const rows = rawRows.map((row) => {
      const product = relatedRow(row.product);
      const source = relatedRow(row.source_location);
      const destination = relatedRow(row.destination_location);
      return {
        ...row,
        product_label: label([product.sku, product.name]),
        source_location_label: source.code ? label([source.code, cleanLocationName(String(source.code), String(source.name ?? "Lokasi"))]) : "—",
        destination_location_label: destination.code ? label([destination.code, cleanLocationName(String(destination.code), String(destination.name ?? "Lokasi"))]) : "—",
        reference_label: labels.get(`${String(row.reference_type ?? "")}:${String(row.reference_id ?? "")}`) ?? labels.get(String(row.reference_id ?? "")) ?? String(row.reference_type ?? "Dokumen").replace(/_/g, " "),
        created_by_name: relatedRow(row.creator).full_name ?? "Sistem",
      };
    });
    return { rows, total: count ?? 0, error: error ? toUserMessage(error) : undefined };
  }
  let query = supabase.from(config.table).select("*", { count: "exact" });
  const search = safeSearch(options.search);
  if (search && config.searchable.length) query = query.or(config.searchable.map((column) => `${column}.ilike.%${search}%`).join(","));
  const status = safeFilterValue(options.status);
  if (status && config.columns.some((column) => column.key === "status")) query = query.or(`status.eq.${status}`);
  const { data, count, error } = await query.order(config.sortColumn ?? "created_at", { ascending: false }).range(from, from + options.pageSize - 1);
  return { rows: (data ?? []) as Row[], total: count ?? 0, error: error ? toUserMessage(error) : undefined };
}

export async function getResourceRecord(config: ResourceConfig, id: string) {
  const safeId = safeFilterValue(id);
  if (!safeId) return { record: null, error: "ID resource tidak valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from(config.table).select("*").or(`id.eq.${safeId}`).maybeSingle();
  return { record: (data as Row | null), error: error ? toUserMessage(error) : undefined };
}

export async function getRelationOptions(config: ResourceConfig, organizationId?: string | null) {
  const supabase = await createClient();
  const relations = config.fields.filter((field) => field.relation);
  const entries = await Promise.all(relations.map(async (field) => {
    const relation = field.relation!;
    if (config.slug === "categories" && field.name === "parent_id") {
      const { data } = await supabase.from("product_categories").select("id,name,parent_id,parent:parent_id(name)").order("name").limit(1000);
      const options = categoryHierarchy((data ?? []) as unknown as Row[]).map((row) => {
        const depth = Number(row.category_depth ?? 0);
        return { value: String(row.id), label: `${depth ? `${"  ".repeat(Math.max(0, depth - 1))}${row.category_is_last ? "└── " : "├── "}` : ""}${String(row.name ?? row.id)}` };
      });
      return [field.name, options] as const;
    }
    if (config.slug === "products" && field.name === "unit_id") {
      let query = supabase.from("units").select("id,code,name,symbol").order("name").limit(500);
      if (organizationId) query = query.eq("organization_id", organizationId);
      const { data } = await query;
      const options = (data ?? []).map((row) => ({ value: row.id, label: `${row.name}${row.symbol ? ` · ${row.symbol}` : row.code ? ` · ${row.code}` : ""}` }));
      return [field.name, options] as const;
    }
    if (config.slug === "transfers" && relation.table === "warehouses") {
      const { data } = await supabase.from("warehouses").select("id,code,name").eq("status", "active").order("code").limit(500);
      const options = (data ?? []).map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` }));
      return [field.name, options] as const;
    }
    if (config.slug === "stock-opname" && field.name === "location_id") return [field.name, []] as const;
    if (config.slug === "stock-opname" && relation.table === "warehouses") {
      const { data } = await supabase.from("warehouses").select("id,code,name").eq("status", "active").order("code").limit(500);
      return [field.name, (data ?? []).map((row) => ({ value: row.id, label: `${row.code} · ${row.name}` }))] as const;
    }
    const { data } = await supabase.from(relation.table).select(`${relation.value},${relation.label}`).limit(200);
    const options = ((data ?? []) as unknown as Row[]).map((row) => ({ value: String(row[relation.value]), label: String(row[relation.label] ?? row[relation.value]) }));
    return [field.name, options] as const;
  }));
  return Object.fromEntries(entries) as Record<string, Array<{ value: string; label: string }>>;
}
