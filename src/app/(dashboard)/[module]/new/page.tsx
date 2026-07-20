import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ResourceForm } from "@/features/resources/resource-form";
import { getRelationOptions } from "@/features/resources/queries";
import { getResource } from "@/features/resources/config";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

export default async function NewResourcePage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const config = getResource(module);
  if (!config?.allowCreate) notFound();
  const access = await requireAccess();
  if (!hasPermission(access, config.createPermission)) redirect(`/unauthorized?permission=${encodeURIComponent(config.createPermission ?? "")}`);
  const supabase = await createClient();
  const [relations, productsResult, locationsResult] = await Promise.all([
    getRelationOptions(config, access.organizationId),
    config.workflow ? supabase.from("products").select("id,sku,name").eq("is_active", true).order("name").limit(500) : Promise.resolve({ data: [] }),
    config.workflow && !["transfer", "adjustment", "opname"].includes(config.workflow) ? supabase.from("warehouse_locations").select("id,code,name").neq("status", "inactive").order("code").limit(500) : Promise.resolve({ data: [] }),
  ]);
  const products = ((productsResult.data ?? []) as Row[]).map((row) => ({ value: String(row.id), label: `${String(row.sku ?? "")}${row.sku ? " · " : ""}${String(row.name ?? "Produk")}` }));
  const locations = ((locationsResult.data ?? []) as Row[]).map((row) => ({ value: String(row.id), label: `${String(row.code ?? "")}${row.code ? " · " : ""}${String(row.name ?? "Lokasi")}` }));
  if (module === "transfers" && (relations.source_warehouse_id?.length ?? 0) < 2) {
    return <><PageHeader eyebrow={config.title} title={`Tambah ${config.singular}`} description="Transfer antargudang membutuhkan warehouse asal dan tujuan yang berbeda." /><Card><CardContent className="py-14 text-center"><h2 className="text-lg font-bold">Tambahkan warehouse tujuan sebelum membuat transfer antargudang.</h2><p className="mx-auto mt-2 max-w-xl text-sm text-[#626878]">Saat ini organisasi hanya memiliki satu warehouse aktif yang dapat dipakai pada form transfer.</p><Button asChild className="mt-5"><Link href="/warehouses/new">Tambah warehouse tujuan</Link></Button></CardContent></Card></>;
  }
  return <><PageHeader eyebrow={config.title} title={`Tambah ${config.singular}`} description="Data divalidasi berdasarkan organisasi, warehouse, dan permission pengguna aktif." /><ResourceForm config={config} relations={relations} products={products} locations={locations} mode="create" /></>;
}
