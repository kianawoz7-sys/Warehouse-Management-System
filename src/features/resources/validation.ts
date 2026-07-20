import { z } from "zod";
import type { FieldConfig, ResourceConfig } from "./config";
import { categorySchema } from "@/features/categories/category-schema";
import { warehouseSchema } from "@/features/warehouses/warehouse-schema";

function fieldSchema(field: FieldConfig) {
  const required = field.required || field.name === "unit_id";
  let schema: z.ZodType;
  if (field.type === "number") {
    let numberSchema = z.coerce.number({ error: `${field.label} harus berupa angka.` }).finite();
    if (field.min !== undefined) numberSchema = numberSchema.min(field.min, `${field.label} minimal ${field.min}.`);
    if (field.max !== undefined) numberSchema = numberSchema.max(field.max, `${field.label} maksimal ${field.max}.`);
    schema = numberSchema;
  } else if (field.type === "boolean") {
    schema = z.coerce.boolean();
  } else {
    const stringSchema = z.string().trim().max(field.type === "textarea" ? 2000 : 255);
    schema = required ? stringSchema.min(1, `${field.label} wajib diisi.`) : stringSchema;
  }
  return required ? schema : schema.optional().nullable();
}

export function resourceSchema(config: ResourceConfig) {
  if (config.slug === "warehouses") return warehouseSchema;
  if (config.slug === "categories") return categorySchema;
  const shape: Record<string, z.ZodType> = {};
  config.fields.forEach((field) => { shape[field.name] = fieldSchema(field); });
  const schema = z.object(shape);
  if (config.slug === "transfers") {
    return schema.refine((value) => value.source_warehouse_id !== value.destination_warehouse_id, {
      path: ["destination_warehouse_id"],
      message: "Warehouse tujuan harus berbeda dari warehouse asal.",
    });
  }
  return schema;
}

export function validationErrorPayload(error: z.ZodError) {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const field = typeof issue.path[0] === "string" ? issue.path[0] : "form";
    fieldErrors[field] = [...(fieldErrors[field] ?? []), issue.message];
  }
  return { error: error.issues[0]?.message ?? "Data tidak valid.", fieldErrors };
}

export const draftItemSchema = z.object({
  product_id: z.uuid("Pilih produk yang valid."),
  quantity: z.coerce.number().positive("Quantity harus lebih dari 0.").finite(),
  location_id: z.string().uuid().optional().or(z.literal("")),
  source_location_id: z.string().uuid().optional().or(z.literal("")),
  destination_location_id: z.string().uuid().optional().or(z.literal("")),
  notes: z.string().max(500).optional(),
});
