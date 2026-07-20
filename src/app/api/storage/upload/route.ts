import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const bucketContracts = {
  "product-images": { folder: "products", max: 5 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp"], permission: PERMISSIONS.productUpdate },
  "adjustment-evidence": { folder: "adjustments", max: 10 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp", "application/pdf"], permission: PERMISSIONS.inventoryAdjust },
  "inventory-documents": { folder: "documents", max: 10 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp", "application/pdf"], permission: PERMISSIONS.inventoryView },
  imports: { folder: "imports", max: 10 * 1024 * 1024, mime: ["text/csv", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], permission: PERMISSIONS.productCreate },
} as const;
const metadataSchema = z.object({ bucket: z.enum(["product-images", "adjustment-evidence", "inventory-documents", "imports"]), entityId: z.uuid() });

export async function POST(request: Request) {
  const form = await request.formData();
  const parsed = metadataSchema.safeParse({ bucket: form.get("bucket"), entityId: form.get("entityId") });
  const file = form.get("file");
  if (!parsed.success || !(file instanceof File)) return NextResponse.json({ error: "File atau metadata tidak valid." }, { status: 400 });
  const access = await requireAccess();
  const contract = bucketContracts[parsed.data.bucket];
  try { assertPermission(access, contract.permission); } catch { return NextResponse.json({ error: "Anda tidak memiliki izin upload." }, { status: 403 }); }
  if (file.size > contract.max) return NextResponse.json({ error: `File terlalu besar. Maksimal ${contract.max / 1024 / 1024} MB.` }, { status: 413 });
  if (!(contract.mime as readonly string[]).includes(file.type)) return NextResponse.json({ error: "Format file tidak didukung." }, { status: 415 });
  const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = `${access.organizationId}/${contract.folder}/${parsed.data.entityId}/${randomUUID()}.${extension}`;
  const supabase = await createClient();
  const { error } = await supabase.storage.from(parsed.data.bucket).upload(path, file, { contentType: file.type, upsert: false });
  if (error) return NextResponse.json({ error: "File belum berhasil diunggah. Periksa bucket dan policy Storage." }, { status: 400 });
  return NextResponse.json({ path }, { status: 201 });
}
