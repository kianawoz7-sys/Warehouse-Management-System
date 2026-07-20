import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { LocationManager } from "@/features/warehouses/location-manager";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

export default async function WarehouseLocationsPage({ params }: { params: Promise<{ module: string; id: string }> }) {
  const { module, id } = await params;
  if (module !== "warehouses") notFound();
  const access = await requireAccess();
  if (!hasPermission(access, PERMISSIONS.warehouseView)) redirect("/unauthorized?permission=warehouse.view");
  const supabase = await createClient();
  const [warehouseResult, locationsResult] = await Promise.all([
    supabase.from("warehouses").select("id,name,code").eq("id", id).maybeSingle(),
    supabase.from("warehouse_locations").select("id,parent_id,code,name,location_type,status,can_store_stock").eq("warehouse_id", id).order("code").limit(1000),
  ]);
  if (!warehouseResult.data) notFound();
  const warehouse = warehouseResult.data as Row;
  const locations = ((locationsResult.data ?? []) as Row[]).map((row) => ({ id: String(row.id), parent_id: row.parent_id ? String(row.parent_id) : null, code: String(row.code ?? ""), name: String(row.name ?? ""), location_type: String(row.location_type ?? "storage"), status: String(row.status ?? "available"), can_store_stock: row.can_store_stock !== false }));
  return <><PageHeader eyebrow="Warehouse structure" title={`${String(warehouse.code)} · Locations`} description={`Kelola hierarchy lokasi untuk ${String(warehouse.name)}.`} /><LocationManager warehouseId={id} initialLocations={locations} canManage={hasPermission(access, PERMISSIONS.warehouseManage)} /></>;
}
