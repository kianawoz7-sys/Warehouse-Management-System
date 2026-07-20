import { NextResponse } from "next/server";
import { z } from "zod";
import { buildLocationHierarchy, opnameLocationLabel, type WarehouseLocationRow } from "@/features/locations/location-hierarchy";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const querySchema = z.object({ warehouse_id: z.uuid() });

export async function GET(request: Request) {
  try {
    const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return NextResponse.json({ error: "Warehouse wajib dipilih." }, { status: 400 });
    const access = await requireAccess();
    if (!hasPermission(access, PERMISSIONS.opnameCreate)) return NextResponse.json({ error: "Anda tidak memiliki izin membuat stock opname." }, { status: 403 });
    if (!access.organizationId) return NextResponse.json({ error: "Akun belum terhubung ke organisasi." }, { status: 409 });
    const supabase = await createClient();
    const warehouse = await supabase.from("warehouses").select("id").eq("id", parsed.data.warehouse_id).eq("organization_id", access.organizationId).eq("status", "active").maybeSingle();
    if (warehouse.error) throw warehouse.error;
    if (!warehouse.data) return NextResponse.json({ error: "Warehouse tidak aktif atau tidak dapat diakses." }, { status: 404 });
    const result = await supabase.from("warehouse_locations")
      .select("id,warehouse_id,parent_id,code,name,location_type,can_store_stock,status")
      .eq("organization_id", access.organizationId)
      .eq("warehouse_id", parsed.data.warehouse_id)
      .eq("status", "available")
      .order("code");
    if (result.error) throw result.error;
    const hierarchy = buildLocationHierarchy((result.data ?? []) as WarehouseLocationRow[])
      .filter((location) => ["Zone", "Rack", "Storage", "Receiving"].includes(location.display_type));
    return NextResponse.json({ locations: hierarchy.map((location) => ({ value: location.id, label: opnameLocationLabel(location), code: location.code, type: location.display_type })) });
  } catch (error) {
    return NextResponse.json({ error: toUserMessage(error) }, { status: 400 });
  }
}
