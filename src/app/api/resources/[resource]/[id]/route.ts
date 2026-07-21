import { NextResponse } from "next/server";
import { z } from "zod";
import { getResource } from "@/features/resources/config";
import { resourceSchema } from "@/features/resources/validation";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission } from "@/lib/auth/permissions";
import { toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

type Row = Record<string, unknown>;
type Tables = Database["public"]["Tables"];
type Update<Table extends keyof Tables> = Tables[Table]["Update"];

function text(payload: Row, key: string) { return typeof payload[key] === "string" ? payload[key] as string : ""; }
function optionalText(payload: Row, key: string) { return text(payload, key).trim() || null; }
function optionalNumber(payload: Row, key: string) { const value = payload[key]; return typeof value === "number" && Number.isFinite(value) ? value : null; }
function boolean(payload: Row, key: string, fallback = false) { return typeof payload[key] === "boolean" ? payload[key] as boolean : fallback; }

export async function PATCH(request: Request, context: { params: Promise<{ resource: string; id: string }> }) {
  const { resource, id } = await context.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "ID resource tidak valid." }, { status: 400 });
  const config = getResource(resource);
  if (!config?.allowEdit) return NextResponse.json({ error: "Resource tidak dapat diubah." }, { status: 405 });
  try {
    const access = await requireAccess();
    assertPermission(access, config.updatePermission ?? "");
    const parsed = resourceSchema(config).safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Periksa kembali data yang diisi." }, { status: 400 });
    const payload = parsed.data as Row;
    const supabase = await createClient();

    if (config.workflow && !["picking", "packing", "approval"].includes(config.workflow)) {
      const { data: current, error: currentError } = await supabase.from(config.table).select("*").or(`id.eq.${id}`).maybeSingle();
      if (currentError) throw currentError;
      if (!current) return NextResponse.json({ error: "Data tidak ditemukan." }, { status: 404 });
      if (String((current as Row).status).toLowerCase() !== "draft") return NextResponse.json({ error: "Dokumen yang sudah diproses tidak dapat diedit sebagai draft." }, { status: 409 });
    }

    switch (resource) {
      case "warehouses": {
        const update: Update<"warehouses"> = { code: text(payload, "code"), name: text(payload, "name"), address: optionalText(payload, "address"), city: optionalText(payload, "city"), province: optionalText(payload, "province"), postal_code: optionalText(payload, "postal_code"), phone: optionalText(payload, "phone"), manager_user_id: optionalText(payload, "manager_user_id"), capacity: optionalNumber(payload, "capacity"), status: text(payload, "status") || "active" };
        const { error } = await supabase.from("warehouses").update(update).eq("id", id); if (error) throw error; break;
      }
      case "categories": {
        const update: Update<"product_categories"> = { slug: text(payload, "slug"), name: text(payload, "name"), description: optionalText(payload, "description"), parent_id: optionalText(payload, "parent_id"), is_active: boolean(payload, "is_active", true) };
        const { error } = await supabase.from("product_categories").update(update).eq("id", id); if (error) throw error; break;
      }
      case "units": {
        const update: Update<"units"> = { code: text(payload, "code"), name: text(payload, "name"), symbol: optionalText(payload, "symbol") };
        const { error } = await supabase.from("units").update(update).eq("id", id); if (error) throw error; break;
      }
      case "products": {
        const update: Update<"products"> = { sku: text(payload, "sku"), name: text(payload, "name"), unit_id: text(payload, "unit_id"), category_id: optionalText(payload, "category_id"), description: optionalText(payload, "description"), brand: optionalText(payload, "brand"), purchase_price: optionalNumber(payload, "purchase_price"), selling_price: optionalNumber(payload, "selling_price"), weight: optionalNumber(payload, "weight"), length: optionalNumber(payload, "length"), width: optionalNumber(payload, "width"), height: optionalNumber(payload, "height"), minimum_stock: optionalNumber(payload, "minimum_stock") ?? 0, maximum_stock: optionalNumber(payload, "maximum_stock"), track_batch: boolean(payload, "track_batch"), track_serial: boolean(payload, "track_serial"), track_expiry: boolean(payload, "track_expiry"), is_active: boolean(payload, "is_active", true) };
        const { error } = await supabase.from("products").update(update).eq("id", id); if (error) throw error; break;
      }
      case "suppliers": {
        const update: Update<"suppliers"> = { code: text(payload, "code"), name: text(payload, "name"), contact_name: optionalText(payload, "contact_name"), email: optionalText(payload, "email"), phone: optionalText(payload, "phone"), address: optionalText(payload, "address"), city: optionalText(payload, "city"), notes: optionalText(payload, "notes"), is_active: boolean(payload, "is_active", true) };
        const { error } = await supabase.from("suppliers").update(update).eq("id", id); if (error) throw error; break;
      }
      case "roles": {
        if (!access.organizationId) return NextResponse.json({ error: "Organization aktif tidak tersedia." }, { status: 403 });
        const { data: role, error: roleError } = await supabase.from("roles").select("is_system").eq("id", id).eq("organization_id", access.organizationId).maybeSingle(); if (roleError) throw roleError;
        if (!role) return NextResponse.json({ error: "Role tidak ditemukan pada organization aktif." }, { status: 404 });
        if (role?.is_system) return NextResponse.json({ error: "Built-in role dilindungi dan tidak dapat diubah." }, { status: 409 });
        const update: Update<"roles"> = { code: text(payload, "code"), name: text(payload, "name"), description: optionalText(payload, "description") };
        const { error } = await supabase.from("roles").update(update).eq("id", id).eq("organization_id", access.organizationId); if (error) throw error; break;
      }
      case "users": {
        return NextResponse.json({ error: "Gunakan halaman detail user untuk memperbarui profile dan assignment secara konsisten." }, { status: 405 });
      }
      case "receiving": {
        const update: Update<"goods_receipts"> = { supplier_id: optionalText(payload, "supplier_id"), warehouse_id: text(payload, "warehouse_id"), reference_number: optionalText(payload, "reference_number"), receipt_date: text(payload, "receipt_date"), notes: optionalText(payload, "notes") };
        const { error } = await supabase.from("goods_receipts").update(update).eq("id", id); if (error) throw error; break;
      }
      case "outbound": {
        const update: Update<"outbound_orders"> = { customer_name: text(payload, "customer_name"), warehouse_id: text(payload, "warehouse_id"), reference_number: optionalText(payload, "reference_number"), shipping_address: optionalText(payload, "shipping_address"), notes: optionalText(payload, "notes") };
        const { error } = await supabase.from("outbound_orders").update(update).eq("id", id); if (error) throw error; break;
      }
      case "transfers": {
        const sourceWarehouseId = text(payload, "source_warehouse_id"); const destinationWarehouseId = text(payload, "destination_warehouse_id");
        const update: Update<"stock_transfers"> = { source_warehouse_id: sourceWarehouseId, destination_warehouse_id: destinationWarehouseId, transfer_type: sourceWarehouseId === destinationWarehouseId ? "internal" : "inter_warehouse", notes: optionalText(payload, "notes") };
        const { error } = await supabase.from("stock_transfers").update(update).eq("id", id); if (error) throw error; break;
      }
      case "stock-adjustments": {
        const warehouseId = text(payload, "warehouse_id");
        const { data: currentAdjustment, error: currentAdjustmentError } = await supabase.from("stock_adjustments").select("warehouse_id,adjustment_number").eq("id", id).maybeSingle();
        if (currentAdjustmentError) throw currentAdjustmentError;
        if (!currentAdjustment) return NextResponse.json({ error: "Stock adjustment tidak ditemukan." }, { status: 404 });
        if (currentAdjustment.warehouse_id !== warehouseId) {
          return NextResponse.json({ error: "Warehouse tidak dapat diubah setelah nomor adjustment dibuat. Buat draft baru untuk warehouse yang berbeda." }, { status: 409 });
        }
        const { data: itemLocations, error: itemError } = await supabase.from("stock_adjustment_items").select("location:location_id(warehouse_id)").eq("stock_adjustment_id", id);
        if (itemError) throw itemError;
        const mismatched = ((itemLocations ?? []) as unknown as Array<{ location: { warehouse_id: string } | Array<{ warehouse_id: string }> | null }>).some((item) => {
          const location = Array.isArray(item.location) ? item.location[0] : item.location;
          return !location || location.warehouse_id !== warehouseId;
        });
        if (mismatched) return NextResponse.json({ error: "Warehouse adjustment harus sama dengan warehouse seluruh lokasi item." }, { status: 400 });
        const update: Update<"stock_adjustments"> = { warehouse_id: warehouseId, adjustment_type: text(payload, "adjustment_type"), reason: text(payload, "reason") };
        const { error } = await supabase.from("stock_adjustments").update(update).eq("id", id); if (error) throw error; break;
      }
      case "stock-opname": {
        const warehouseId = text(payload, "warehouse_id");
        const locationId = text(payload, "location_id");
        const locationResult = await supabase.from("warehouse_locations").select("id,warehouse_id").eq("id", locationId).maybeSingle();
        if (locationResult.error) throw locationResult.error;
        if (!locationResult.data || locationResult.data.warehouse_id !== warehouseId) return NextResponse.json({ error: "Lokasi stock opname tidak termasuk dalam warehouse yang dipilih." }, { status: 400 });
        const currentResult = await supabase.from("stock_opnames").select("warehouse_id,location_id").eq("id", id).maybeSingle();
        if (currentResult.error) throw currentResult.error;
        if (currentResult.data && (currentResult.data.warehouse_id !== warehouseId || currentResult.data.location_id !== locationId)) return NextResponse.json({ error: "Warehouse atau lokasi tidak dapat diubah setelah snapshot stock opname dibuat. Buat draft baru untuk scope berbeda." }, { status: 409 });
        const update: Update<"stock_opnames"> = { warehouse_id: warehouseId, location_id: locationId, notes: optionalText(payload, "notes") };
        const { error } = await supabase.from("stock_opnames").update(update).eq("id", id); if (error) throw error; break;
      }
      default: return NextResponse.json({ error: "Operasi edit belum didukung untuk resource ini." }, { status: 405 });
    }
    return NextResponse.json({ id });
  } catch (error) {
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
