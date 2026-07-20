import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getResource } from "@/features/resources/config";
import { buildLocationHierarchy, stockOpnameTargetLocationIds, type WarehouseLocationRow } from "@/features/locations/location-hierarchy";
import { draftItemSchema, resourceSchema, validationErrorPayload } from "@/features/resources/validation";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

type Row = Record<string, unknown>;
type Tables = Database["public"]["Tables"];
type Insert<Table extends keyof Tables> = Tables[Table]["Insert"];
type DraftItem = z.infer<typeof draftItemSchema>;
const itemsSchema = z.array(draftItemSchema).min(1).max(100).optional();
const itemWorkflows = new Set(["receiving", "outbound", "transfer", "adjustment"]);

function text(payload: Row, key: string) {
  return typeof payload[key] === "string" ? payload[key] as string : "";
}
function optionalText(payload: Row, key: string) {
  return text(payload, key).trim() || null;
}
function optionalNumber(payload: Row, key: string) {
  const value = payload[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function boolean(payload: Row, key: string, fallback = false) {
  return typeof payload[key] === "boolean" ? payload[key] as boolean : fallback;
}

function isAdjustmentNumberForWarehouse(value: string, warehouseCode: string) {
  const escapedCode = warehouseCode.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^ADJ-${escapedCode}-\\d{6}-\\d{5}$`).test(value);
}

function resourceCreateErrorMessage(resource: string, error: unknown) {
  const message = error instanceof Error ? error.message : error && typeof error === "object" && "message" in error ? String(error.message) : "";
  if (resource === "stock-opname" && [
    "Lokasi stock opname tidak termasuk dalam warehouse yang dipilih.",
    "Warehouse dan lokasi stock opname wajib dipilih.",
    "Warehouse stock opname tidak aktif atau tidak dapat diakses.",
    "Lokasi stock opname tidak memiliki bin atau storage location yang aktif.",
  ].includes(message)) return message;
  return toUserMessage(error);
}

async function validateTransferDraft(sourceWarehouseId: string, destinationWarehouseId: string, items: DraftItem[], organizationId: string, supabase: Awaited<ReturnType<typeof createClient>>) {
  if (!sourceWarehouseId || !destinationWarehouseId || sourceWarehouseId === destinationWarehouseId) return "Warehouse tujuan harus berbeda dari warehouse asal.";
  if (!items.length) return "Tambahkan minimal satu item transfer.";
  if (items.some((item) => !item.source_location_id || !item.destination_location_id)) return "Lokasi sumber dan lokasi tujuan wajib dipilih untuk setiap item transfer.";

  const warehouseResult = await supabase.from("warehouses").select("id").eq("organization_id", organizationId).eq("status", "active").in("id", [sourceWarehouseId, destinationWarehouseId]);
  if (warehouseResult.error) throw warehouseResult.error;
  if ((warehouseResult.data ?? []).length !== 2) return "Warehouse asal atau tujuan tidak aktif atau tidak dapat diakses.";

  const locationIds = [...new Set(items.flatMap((item) => [item.source_location_id, item.destination_location_id]).filter((value): value is string => Boolean(value)))];
  const locationsResult = await supabase.from("warehouse_locations").select("id,warehouse_id,status,can_store_stock").eq("organization_id", organizationId).in("id", locationIds);
  if (locationsResult.error) throw locationsResult.error;
  const locations = new Map((locationsResult.data ?? []).map((location) => [location.id, location]));
  for (const item of items) {
    const source = locations.get(item.source_location_id!);
    const destination = locations.get(item.destination_location_id!);
    if (!source || source.warehouse_id !== sourceWarehouseId || source.status !== "available" || !source.can_store_stock) return "Lokasi sumber tidak valid untuk warehouse asal.";
    if (!destination || destination.warehouse_id !== destinationWarehouseId || destination.status !== "available" || !destination.can_store_stock) return "Lokasi tujuan tidak valid untuk warehouse tujuan.";
  }

  const productIds = [...new Set(items.map((item) => item.product_id))];
  const sourceLocationIds = [...new Set(items.map((item) => item.source_location_id!))];
  const balancesResult = await supabase.from("inventory_balances").select("product_id,location_id,quantity_on_hand,quantity_reserved").eq("organization_id", organizationId).eq("warehouse_id", sourceWarehouseId).in("product_id", productIds).in("location_id", sourceLocationIds);
  if (balancesResult.error) throw balancesResult.error;
  const availableByProductLocation = new Map<string, number>();
  for (const balance of balancesResult.data ?? []) {
    const key = `${balance.product_id}:${balance.location_id}`;
    availableByProductLocation.set(key, (availableByProductLocation.get(key) ?? 0) + Number(balance.quantity_on_hand) - Number(balance.quantity_reserved));
  }
  for (const item of items) {
    const available = availableByProductLocation.get(`${item.product_id}:${item.source_location_id}`) ?? 0;
    if (item.quantity > available) return `Quantity transfer melebihi available stock lokasi sumber (${available}).`;
  }
  return null;
}

async function validateAdjustmentDraft(warehouseId: string, adjustmentType: string, items: DraftItem[], organizationId: string, supabase: Awaited<ReturnType<typeof createClient>>) {
  if (!warehouseId) return "Warehouse adjustment wajib dipilih.";
  if (!items.length) return "Tambahkan minimal satu item adjustment.";
  if (items.some((item) => !item.location_id)) return "Lokasi wajib dipilih untuk setiap item adjustment.";
  const warehouseResult = await supabase.from("warehouses").select("id").eq("id", warehouseId).eq("organization_id", organizationId).eq("status", "active").maybeSingle();
  if (warehouseResult.error) throw warehouseResult.error;
  if (!warehouseResult.data) return "Warehouse adjustment tidak aktif atau tidak dapat diakses.";

  const locationIds = [...new Set(items.map((item) => item.location_id!).filter(Boolean))];
  const productIds = [...new Set(items.map((item) => item.product_id))];
  const [locationsResult, productsResult, balancesResult] = await Promise.all([
    supabase.from("warehouse_locations").select("id,warehouse_id,status,can_store_stock").eq("organization_id", organizationId).in("id", locationIds),
    supabase.from("products").select("id,track_batch,track_serial").eq("organization_id", organizationId).eq("is_active", true).in("id", productIds),
    supabase.from("inventory_balances").select("product_id,location_id,quantity_on_hand,quantity_reserved").eq("organization_id", organizationId).eq("warehouse_id", warehouseId).eq("batch_no", "").eq("serial_no", "").in("product_id", productIds).in("location_id", locationIds),
  ]);
  const queryError = locationsResult.error ?? productsResult.error ?? balancesResult.error;
  if (queryError) throw queryError;
  const locations = new Map((locationsResult.data ?? []).map((location) => [location.id, location]));
  const products = new Map((productsResult.data ?? []).map((product) => [product.id, product]));
  for (const item of items) {
    const location = locations.get(item.location_id!);
    if (!location || location.warehouse_id !== warehouseId || location.status !== "available" || !location.can_store_stock) return "Lokasi item harus tersedia dan berada di warehouse adjustment yang sama.";
    const product = products.get(item.product_id);
    if (!product) return "Produk adjustment tidak aktif atau berada di organisasi lain.";
    if (product.track_batch || product.track_serial) return "Adjustment produk batch/serial memerlukan identitas lot yang belum tersedia pada formulir ini.";
  }
  if (["damaged", "decrease", "lost"].includes(adjustmentType)) {
    const available = new Map<string, number>();
    for (const balance of balancesResult.data ?? []) {
      const key = `${balance.product_id}:${balance.location_id}`;
      available.set(key, (available.get(key) ?? 0) + Number(balance.quantity_on_hand) - Number(balance.quantity_reserved));
    }
    const required = new Map<string, number>();
    for (const item of items) {
      const key = `${item.product_id}:${item.location_id}`;
      required.set(key, (required.get(key) ?? 0) + item.quantity);
    }
    for (const [key, quantity] of required) if (quantity > (available.get(key) ?? 0) + 0.000001) return `Quantity adjustment melebihi available stock lokasi (${available.get(key) ?? 0}).`;
  }
  return null;
}

async function loadStockOpnameSnapshot(warehouseId: string, locationId: string, organizationId: string, supabase: Awaited<ReturnType<typeof createClient>>) {
  if (!warehouseId || !locationId) throw new Error("Warehouse dan lokasi stock opname wajib dipilih.");
  const [warehouseResult, selectedResult] = await Promise.all([
    supabase.from("warehouses").select("id,code,name").eq("id", warehouseId).eq("organization_id", organizationId).eq("status", "active").maybeSingle(),
    supabase.from("warehouse_locations").select("id,warehouse_id,parent_id,code,name,location_type,can_store_stock,status").eq("id", locationId).eq("organization_id", organizationId).maybeSingle(),
  ]);
  const headerError = warehouseResult.error ?? selectedResult.error;
  if (headerError) throw headerError;
  if (!warehouseResult.data) throw new Error("Warehouse stock opname tidak aktif atau tidak dapat diakses.");
  if (!selectedResult.data || selectedResult.data.warehouse_id !== warehouseId) throw new Error("Lokasi stock opname tidak termasuk dalam warehouse yang dipilih.");

  const locationsResult = await supabase.from("warehouse_locations")
    .select("id,warehouse_id,parent_id,code,name,location_type,can_store_stock,status")
    .eq("organization_id", organizationId)
    .eq("warehouse_id", warehouseId)
    .eq("status", "available")
    .order("code");
  if (locationsResult.error) throw locationsResult.error;
  const hierarchy = buildLocationHierarchy((locationsResult.data ?? []) as WarehouseLocationRow[]);
  const targetLocationIds = stockOpnameTargetLocationIds(hierarchy, locationId);
  if (!targetLocationIds.length) throw new Error("Lokasi stock opname tidak memiliki bin atau storage location yang aktif.");
  const balancesResult = await supabase.from("inventory_balances")
    .select("id,warehouse_id,location_id,product_id,batch_no,serial_no,quantity_on_hand")
    .eq("organization_id", organizationId)
    .eq("warehouse_id", warehouseId)
    .in("location_id", targetLocationIds)
    .order("location_id");
  if (balancesResult.error) throw balancesResult.error;
  if (process.env.NODE_ENV === "development") console.info(`[stock-opname:snapshot] ${JSON.stringify({ warehouse: warehouseResult.data, selected_location: selectedResult.data, target_location_ids: targetLocationIds, balances: (balancesResult.data ?? []).map((balance) => ({ id: balance.id, warehouse_id: balance.warehouse_id, location_id: balance.location_id, product_id: balance.product_id, batch_no: balance.batch_no, serial_no: balance.serial_no, system_quantity: balance.quantity_on_hand })) })}`);
  return { warehouse: warehouseResult.data, selected: selectedResult.data, balances: balancesResult.data ?? [] };
}

export async function POST(request: Request, context: { params: Promise<{ resource: string }> }) {
  const { resource } = await context.params;
  const config = getResource(resource);
  if (!config?.allowCreate) return NextResponse.json({ error: "Resource tidak tersedia." }, { status: 404 });
  try {
    const access = await requireAccess();
    if (!hasPermission(access, config.createPermission)) {
      return NextResponse.json({ error: resource === "warehouses" ? "Anda tidak memiliki izin membuat warehouse." : "Anda tidak memiliki izin membuat data ini." }, { status: 403 });
    }
    if (!access.organizationId) return NextResponse.json({ error: "Akun belum terhubung ke organisasi." }, { status: 409 });
    const raw = await request.json() as Row;
    const headerResult = resourceSchema(config).safeParse(raw);
    if (!headerResult.success) {
      if (process.env.NODE_ENV === "development") console.warn(`[resource:create:${resource}] validation`, { url: request.url, status: 400, issues: headerResult.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) });
      return NextResponse.json(validationErrorPayload(headerResult.error), { status: 400 });
    }
    let items: DraftItem[] | undefined;
    if (config.workflow && itemWorkflows.has(config.workflow)) {
      const itemResult = itemsSchema.safeParse(raw.items);
      if (!itemResult.success) {
        if (process.env.NODE_ENV === "development") console.warn(`[resource:create:${resource}] item-validation`, { url: request.url, status: 400, issues: itemResult.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) });
        return NextResponse.json(validationErrorPayload(itemResult.error), { status: 400 });
      }
      items = itemResult.data;
    }
    const payload = headerResult.data as Row;
    const organizationId = access.organizationId;
    const supabase = await createClient();
    let id = "";

    switch (resource) {
      case "warehouses": {
        if (process.env.NODE_ENV === "development") {
          const [organizationRpc, manageRpc, viewRpc] = await Promise.all([
            supabase.rpc("current_organization_id"),
            supabase.rpc("has_permission", { p_permission: "warehouse.manage" }),
            supabase.rpc("has_permission", { p_permission: "warehouse.view" }),
          ]);
          console.info(`[resource:create:warehouses] ${JSON.stringify({
            active_profile: access.isActive,
            organization_matches_access_context: Boolean(organizationRpc.data) && organizationRpc.data === organizationId,
            super_admin_role: access.roleNames.some((role) => role.toLowerCase().replaceAll(" ", "_") === "super_admin"),
            application_warehouse_manage: hasPermission(access, "warehouse.manage"),
            database_warehouse_manage: manageRpc.data === true,
            database_warehouse_view: viewRpc.data === true,
          })}`);
        }
        id = crypto.randomUUID();
        const insert: Insert<"warehouses"> = { id, organization_id: organizationId, code: text(payload, "code"), name: text(payload, "name"), address: optionalText(payload, "address"), city: optionalText(payload, "city"), province: optionalText(payload, "province"), postal_code: optionalText(payload, "postal_code"), phone: optionalText(payload, "phone"), manager_user_id: optionalText(payload, "manager_user_id"), capacity: optionalNumber(payload, "capacity"), status: text(payload, "status") || "active", created_by: access.userId };
        const result = await supabase.from("warehouses").insert(insert); if (result.error) throw result.error; break;
      }
      case "categories": {
        const insert: Insert<"product_categories"> = { organization_id: organizationId, slug: text(payload, "slug"), name: text(payload, "name"), description: optionalText(payload, "description"), parent_id: optionalText(payload, "parent_id"), is_active: boolean(payload, "is_active", true) };
        const result = await supabase.from("product_categories").insert(insert).select("id").single(); if (result.error) throw result.error; id = result.data.id; break;
      }
      case "units": {
        id = crypto.randomUUID();
        const insert: Insert<"units"> = { id, organization_id: organizationId, code: text(payload, "code"), name: text(payload, "name"), symbol: optionalText(payload, "symbol") };
        const result = await supabase.from("units").insert(insert); if (result.error) throw result.error; break;
      }
      case "products": {
        const insert: Insert<"products"> = { organization_id: organizationId, sku: text(payload, "sku"), name: text(payload, "name"), unit_id: text(payload, "unit_id"), category_id: optionalText(payload, "category_id"), description: optionalText(payload, "description"), brand: optionalText(payload, "brand"), purchase_price: optionalNumber(payload, "purchase_price"), selling_price: optionalNumber(payload, "selling_price"), weight: optionalNumber(payload, "weight"), length: optionalNumber(payload, "length"), width: optionalNumber(payload, "width"), height: optionalNumber(payload, "height"), minimum_stock: optionalNumber(payload, "minimum_stock") ?? 0, maximum_stock: optionalNumber(payload, "maximum_stock"), track_batch: boolean(payload, "track_batch"), track_serial: boolean(payload, "track_serial"), track_expiry: boolean(payload, "track_expiry"), is_active: boolean(payload, "is_active", true), created_by: access.userId };
        const result = await supabase.from("products").insert(insert).select("id").single(); if (result.error) throw result.error; id = result.data.id; break;
      }
      case "suppliers": {
        const insert: Insert<"suppliers"> = { organization_id: organizationId, code: text(payload, "code"), name: text(payload, "name"), contact_name: optionalText(payload, "contact_name"), email: optionalText(payload, "email"), phone: optionalText(payload, "phone"), address: optionalText(payload, "address"), city: optionalText(payload, "city"), notes: optionalText(payload, "notes"), is_active: boolean(payload, "is_active", true) };
        const result = await supabase.from("suppliers").insert(insert).select("id").single(); if (result.error) throw result.error; id = result.data.id; break;
      }
      case "roles": {
        const insert: Insert<"roles"> = { organization_id: organizationId, code: text(payload, "code"), name: text(payload, "name"), description: optionalText(payload, "description"), is_system: false };
        const result = await supabase.from("roles").insert(insert).select("id").single(); if (result.error) throw result.error; id = result.data.id; break;
      }
      case "receiving": {
        const insert: Insert<"goods_receipts"> = { organization_id: organizationId, receipt_number: "", warehouse_id: text(payload, "warehouse_id"), supplier_id: optionalText(payload, "supplier_id"), reference_number: optionalText(payload, "reference_number"), receipt_date: text(payload, "receipt_date"), notes: optionalText(payload, "notes"), status: "draft", created_by: access.userId };
        const result = await supabase.from("goods_receipts").insert(insert).select("id").single(); if (result.error) throw result.error; id = result.data.id;
        await insertItems("receiving", id, items ?? [], organizationId, supabase); break;
      }
      case "outbound": {
        const insert: Insert<"outbound_orders"> = { organization_id: organizationId, outbound_number: "", warehouse_id: text(payload, "warehouse_id"), customer_name: text(payload, "customer_name"), reference_number: optionalText(payload, "reference_number"), shipping_address: optionalText(payload, "shipping_address"), notes: optionalText(payload, "notes"), status: "draft", created_by: access.userId };
        const result = await supabase.from("outbound_orders").insert(insert).select("id").single(); if (result.error) throw result.error; id = result.data.id;
        await insertItems("outbound", id, items ?? [], organizationId, supabase); break;
      }
      case "transfers": {
        const sourceWarehouseId = text(payload, "source_warehouse_id"); const destinationWarehouseId = text(payload, "destination_warehouse_id");
        const transferError = await validateTransferDraft(sourceWarehouseId, destinationWarehouseId, items ?? [], organizationId, supabase);
        if (transferError) return NextResponse.json({ error: transferError }, { status: 400 });
        const insert: Insert<"stock_transfers"> = { organization_id: organizationId, transfer_number: "", source_warehouse_id: sourceWarehouseId, destination_warehouse_id: destinationWarehouseId, transfer_type: "inter_warehouse", notes: optionalText(payload, "notes"), status: "draft", requested_by: access.userId };
        const result = await supabase.from("stock_transfers").insert(insert).select("id").single(); if (result.error) throw result.error; id = result.data.id;
        await insertItems("transfer", id, items ?? [], organizationId, supabase); break;
      }
      case "stock-adjustments": {
        const adjustmentType = text(payload, "adjustment_type"); const reason = text(payload, "reason"); const warehouseId = text(payload, "warehouse_id");
        const adjustmentError = await validateAdjustmentDraft(warehouseId, adjustmentType, items ?? [], organizationId, supabase);
        if (adjustmentError) return NextResponse.json({ error: adjustmentError }, { status: 400 });
        const warehouseResult = await supabase.from("warehouses").select("id,code").eq("id", warehouseId).eq("organization_id", organizationId).eq("status", "active").maybeSingle();
        if (warehouseResult.error) throw warehouseResult.error;
        if (!warehouseResult.data) return NextResponse.json({ error: "Warehouse adjustment tidak aktif atau tidak dapat diakses." }, { status: 400 });

        const rawRequestId = text(raw, "request_id").trim();
        const requestIdResult = rawRequestId ? z.uuid().safeParse(rawRequestId) : { success: true as const, data: crypto.randomUUID() };
        if (!requestIdResult.success) return NextResponse.json({ error: "Request ID adjustment tidak valid." }, { status: 400 });
        const requestId = requestIdResult.data;
        const existingResult = await supabase.from("stock_adjustments").select("id,organization_id,warehouse_id,adjustment_type,adjustment_number").eq("id", requestId).maybeSingle();
        if (existingResult.error) throw existingResult.error;
        if (existingResult.data) {
          const existing = existingResult.data;
          if (existing.organization_id !== organizationId || existing.warehouse_id !== warehouseId || existing.adjustment_type !== adjustmentType) {
            return NextResponse.json({ error: "Request adjustment yang sama sudah digunakan untuk payload berbeda." }, { status: 409 });
          }
          if (!isAdjustmentNumberForWarehouse(existing.adjustment_number, warehouseResult.data.code)) {
            return NextResponse.json({ error: "Nomor adjustment yang tersimpan tidak sesuai dengan warehouse dokumen." }, { status: 409 });
          }
          const existingItems = await supabase.from("stock_adjustment_items").select("id", { count: "exact", head: true }).eq("stock_adjustment_id", existing.id);
          if (existingItems.error) throw existingItems.error;
          id = existing.id;
          if ((existingItems.count ?? 0) === 0) await insertAdjustmentItems(id, items ?? [], organizationId, warehouseId, adjustmentType, reason, supabase);
          break;
        }

        const insert: Insert<"stock_adjustments"> = { id: requestId, organization_id: organizationId, adjustment_number: "", warehouse_id: warehouseId, adjustment_type: adjustmentType, reason, status: "draft" };
        const result = await supabase.from("stock_adjustments").insert(insert).select("id,adjustment_number,warehouse_id").single();
        if (result.error) throw result.error;
        id = result.data.id;
        if (result.data.warehouse_id !== warehouseId || !isAdjustmentNumberForWarehouse(result.data.adjustment_number, warehouseResult.data.code)) {
          await supabase.from("stock_adjustments").delete().eq("id", id).eq("status", "draft");
          throw new Error("Nomor adjustment yang dibuat database tidak sesuai dengan warehouse final.");
        }
        try {
          await insertAdjustmentItems(id, items ?? [], organizationId, warehouseId, adjustmentType, reason, supabase);
        } catch (error) {
          const cleanup = await supabase.from("stock_adjustments").delete().eq("id", id).eq("status", "draft");
          if (cleanup.error && process.env.NODE_ENV === "development") console.error("[resource:create:stock-adjustments:cleanup]", cleanup.error.message);
          throw error;
        }
        if (process.env.NODE_ENV === "development") console.info(`[adjustment:numbering] ${JSON.stringify({ id, warehouse_id: warehouseId, warehouse_code: warehouseResult.data.code, adjustment_number: result.data.adjustment_number, source: "database_trigger" })}`);
        break;
      }
      case "stock-opname": {
        const warehouseId = text(payload, "warehouse_id");
        const locationId = text(payload, "location_id");
        const snapshot = await loadStockOpnameSnapshot(warehouseId, locationId, organizationId, supabase);
        const insert: Insert<"stock_opnames"> = { organization_id: organizationId, opname_number: "", warehouse_id: warehouseId, location_id: locationId, notes: optionalText(payload, "notes"), status: "draft", created_by: access.userId };
        const result = await supabase.from("stock_opnames").insert(insert).select("id,opname_number").single();
        if (result.error) throw result.error;
        id = result.data.id;
        try {
          if (snapshot.balances.length) {
            const rows: Insert<"stock_opname_items">[] = snapshot.balances.map((balance) => ({ organization_id: organizationId, stock_opname_id: id, product_id: balance.product_id, location_id: balance.location_id, batch_no: balance.batch_no, serial_no: balance.serial_no, system_quantity: balance.quantity_on_hand }));
            const itemResult = await supabase.from("stock_opname_items").insert(rows);
            if (itemResult.error) throw itemResult.error;
          }
        } catch (error) {
          const cleanup = await supabase.from("stock_opnames").delete().eq("id", id).eq("status", "draft");
          if (cleanup.error && process.env.NODE_ENV === "development") console.error("[resource:create:stock-opname:cleanup]", cleanup.error.message);
          throw error;
        }
        if (process.env.NODE_ENV === "development") console.info(`[stock-opname:create] ${JSON.stringify({ id, opname_number: result.data.opname_number, warehouse_id: warehouseId, selected_location_id: snapshot.selected.id, item_count: snapshot.balances.length, inventory_changed: false })}`);
        break;
      }
      default: return NextResponse.json({ error: "Operasi create belum didukung untuk resource ini." }, { status: 405 });
    }
    revalidatePath(`/${resource}`);
    if (resource === "warehouses") revalidatePath("/", "layout");
    if (process.env.NODE_ENV === "development") console.info(`[resource:create:${resource}] success ${JSON.stringify({ url: request.url, status: 201, id })}`);
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    logServerError(`resource:create:${resource}`, error);
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    const rawMessage = error instanceof Error ? error.message : error && typeof error === "object" && "message" in error ? String(error.message) : "";
    const stockOpnameValidation = resource === "stock-opname" && resourceCreateErrorMessage(resource, error) === rawMessage;
    const status = code === "42501" ? 403 : code === "23505" ? 409 : stockOpnameValidation ? 400 : 500;
    return NextResponse.json({ error: code === "42501" && resource === "warehouses" ? "Anda tidak memiliki izin membuat warehouse." : resourceCreateErrorMessage(resource, error) }, { status });
  }
}

async function insertItems(workflow: "receiving" | "outbound" | "transfer", parentId: string, items: DraftItem[], organizationId: string, supabase: Awaited<ReturnType<typeof createClient>>) {
  if (!items.length) return;
  if (workflow === "receiving") {
    const rows: Insert<"goods_receipt_items">[] = items.map((item) => ({ organization_id: organizationId, goods_receipt_id: parentId, product_id: item.product_id, expected_quantity: item.quantity, destination_location_id: item.destination_location_id || null, notes: item.notes || null }));
    const { error } = await supabase.from("goods_receipt_items").insert(rows); if (error) throw error; return;
  }
  if (workflow === "outbound") {
    const rows: Insert<"outbound_order_items">[] = items.map((item) => ({ organization_id: organizationId, outbound_order_id: parentId, product_id: item.product_id, requested_quantity: item.quantity, notes: item.notes || null }));
    const { error } = await supabase.from("outbound_order_items").insert(rows); if (error) throw error; return;
  }
  const rows: Insert<"stock_transfer_items">[] = items.map((item) => ({ organization_id: organizationId, stock_transfer_id: parentId, product_id: item.product_id, requested_quantity: item.quantity, source_location_id: item.source_location_id || "", destination_location_id: item.destination_location_id || null, notes: item.notes || null }));
  if (rows.some((row) => !row.source_location_id)) throw new Error("Lokasi sumber wajib dipilih untuk setiap item transfer.");
  const { error } = await supabase.from("stock_transfer_items").insert(rows); if (error) throw error;
}

async function insertAdjustmentItems(parentId: string, items: DraftItem[], organizationId: string, warehouseId: string, adjustmentType: string, reason: string, supabase: Awaited<ReturnType<typeof createClient>>) {
  for (const item of items) {
    const locationId = item.location_id || "";
    if (!locationId) throw new Error("Lokasi wajib dipilih untuk setiap item adjustment.");
    const { data: product, error: productError } = await supabase.from("products").select("track_batch,track_serial").eq("id", item.product_id).single(); if (productError) throw productError;
    if (product.track_batch || product.track_serial) throw new Error("Adjustment produk batch/serial memerlukan identitas lot yang belum tersedia pada formulir ini.");
    const { data: balance, error: balanceError } = await supabase.from("inventory_balances").select("quantity_on_hand").eq("organization_id", organizationId).eq("warehouse_id", warehouseId).eq("product_id", item.product_id).eq("location_id", locationId).eq("batch_no", "").eq("serial_no", "").maybeSingle(); if (balanceError) throw balanceError;
    const systemQuantity = balance?.quantity_on_hand ?? 0; const direction = ["decrease", "damaged", "lost"].includes(adjustmentType) ? -1 : 1; const adjustmentQuantity = direction * item.quantity; const finalQuantity = systemQuantity + adjustmentQuantity;
    if (finalQuantity < 0) throw new Error("Adjustment akan membuat stok negatif.");
    const insert: Insert<"stock_adjustment_items"> = { organization_id: organizationId, stock_adjustment_id: parentId, product_id: item.product_id, location_id: locationId, system_quantity: systemQuantity, adjustment_quantity: adjustmentQuantity, final_quantity: finalQuantity, reason: item.notes || reason };
    const { error } = await supabase.from("stock_adjustment_items").insert(insert); if (error) throw error;
  }
}
