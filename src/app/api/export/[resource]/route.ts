import { NextResponse } from "next/server";
import { getResource } from "@/features/resources/config";
import { listResource } from "@/features/resources/queries";
import { cleanLocationName } from "@/features/locations/location-hierarchy";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission } from "@/lib/auth/permissions";
import { csvCell } from "@/lib/csv";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

function relation(value: unknown): Row {
  if (Array.isArray(value)) return (value[0] as Row | undefined) ?? {};
  return value && typeof value === "object" ? value as Row : {};
}

function label(parts: unknown[]) {
  return parts.filter((part) => part !== null && part !== undefined && String(part).trim()).map(String).join(" · ") || "—";
}

async function opnameVarianceRows(filters: { search: string; status: string; warehouse: string }) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("stock_opname_items").select("system_quantity,counted_quantity,difference,notes,opname:stock_opname_id(opname_number,status,warehouse_id,warehouse:warehouse_id(code,name)),product:product_id(sku,name),location:location_id(code,name),counter:counted_by(full_name)").limit(5000);
  if (error) return { rows: [] as Row[], error: "Data variance belum dapat dimuat." };
  const search = filters.search.toLocaleLowerCase("id");
  const rows = ((data ?? []) as unknown as Row[]).map((row) => {
    const opname = relation(row.opname);
    const warehouse = relation(opname.warehouse);
    const product = relation(row.product);
    const location = relation(row.location);
    return {
      opname_number: opname.opname_number ?? "—",
      warehouse: label([warehouse.code, warehouse.name]),
      product: label([product.sku, product.name]),
      location: label([location.code, cleanLocationName(String(location.code ?? ""), String(location.name ?? "Lokasi"))]),
      system_quantity: row.system_quantity ?? 0,
      counted_quantity: row.counted_quantity ?? "",
      difference: row.difference ?? "",
      notes: row.notes ?? "",
      counted_by: relation(row.counter).full_name ?? "—",
      status: opname.status ?? "—",
      warehouse_id: opname.warehouse_id,
    };
  }).filter((row) => (!filters.warehouse || row.warehouse_id === filters.warehouse)
    && (!filters.status || String(row.status) === filters.status)
    && (!search || [row.opname_number, row.warehouse, row.product, row.location].some((value) => String(value).toLocaleLowerCase("id").includes(search))));
  return { rows, error: undefined };
}

export async function GET(request: Request, context: { params: Promise<{ resource: string }> }) {
  const { resource } = await context.params;
  const config = getResource(resource);
  if (!config) return NextResponse.json({ error: "Export tidak tersedia." }, { status: 404 });
  const access = await requireAccess();
  if (!hasPermission(access, config.viewPermission)) return NextResponse.json({ error: "Permission ditolak." }, { status: 403 });
  const url = new URL(request.url);
  const search = (url.searchParams.get("q") ?? "").replace(/[%(),]/g, "").trim().slice(0, 100);
  const requestedStatus = url.searchParams.get("status") ?? "";
  const status = /^[a-z0-9_-]{1,100}$/i.test(requestedStatus) ? requestedStatus : "";
  const requestedWarehouse = url.searchParams.get("warehouse") ?? "";
  const warehouse = /^[0-9a-f-]{36}$/i.test(requestedWarehouse) ? requestedWarehouse : "";
  const showEmpty = url.searchParams.get("show_empty") === "true";
  const lowStock = url.searchParams.get("low_stock") === "true";

  let headers: Array<{ key: string; label: string }>;
  let rows: Row[];
  if (resource === "stock-opname") {
    const result = await opnameVarianceRows({ search, status, warehouse });
    if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
    rows = result.rows;
    headers = [
      ["opname_number", "Nomor opname"], ["warehouse", "Warehouse"], ["product", "Produk"], ["location", "Lokasi"],
      ["system_quantity", "System quantity"], ["counted_quantity", "Counted quantity"], ["difference", "Difference"],
      ["notes", "Catatan"], ["counted_by", "Dihitung oleh"], ["status", "Status"],
    ].map(([key, labelText]) => ({ key, label: labelText }));
  } else {
    const result = await listResource(config, { page: 1, pageSize: 5000, search, status, warehouse, showEmpty, lowStock });
    if (result.error) return NextResponse.json({ error: "Data export belum dapat dimuat." }, { status: 400 });
    rows = result.rows;
    headers = config.columns.map((column) => ({ key: column.key, label: column.label }));
    if (resource === "inventory" && lowStock) headers.push({ key: "minimum_stock", label: "Minimum stock" });
  }
  const csv = `\uFEFF${headers.map((header) => csvCell(header.label)).join(",")}\r\n${rows.map((row) => headers.map((header) => csvCell(row[header.key])).join(",")).join("\r\n")}`;
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="stockflow-${resource}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "private, no-store" } });
}
