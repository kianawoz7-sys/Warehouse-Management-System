import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { DataTable } from "@/features/resources/data-table";
import { getResource } from "@/features/resources/config";
import { listResource } from "@/features/resources/queries";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission } from "@/lib/auth/permissions";
import { NotificationControls } from "@/features/notifications/notification-controls";

export default async function ResourcePage({ params, searchParams }: { params: Promise<{ module: string }>; searchParams: Promise<{ q?: string; page?: string; status?: string; warehouse?: string; show_empty?: string; low_stock?: string }> }) {
  const [{ module }, query] = await Promise.all([params, searchParams]);
  const config = getResource(module);
  if (!config) notFound();
  const access = await requireAccess();
  if (!hasPermission(access, config.viewPermission)) redirect(`/unauthorized?permission=${encodeURIComponent(config.viewPermission ?? "")}`);
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const pageSize = 20;
  const warehouse = query.warehouse ?? "";
  const showEmpty = query.show_empty === "true";
  const lowStock = query.low_stock === "true";
  const result = await listResource(config, { page, pageSize, search: query.q ?? "", status: query.status ?? "", warehouse, showEmpty, lowStock });
  return (
    <>
      <PageHeader eyebrow="Master & operations" title={config.title} description={config.description} />
      {module === "notifications" ? <NotificationControls /> : null}
      <DataTable config={config} rows={result.rows} page={page} pageSize={pageSize} total={result.total} search={query.q ?? ""} status={query.status ?? ""} warehouse={warehouse} showEmpty={showEmpty} lowStock={lowStock} canCreate={Boolean((config.allowCreate || module === "users") && hasPermission(access, module === "users" ? "user.manage" : config.createPermission))} error={result.error} />
    </>
  );
}
