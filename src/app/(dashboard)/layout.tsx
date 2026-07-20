import { AppShell } from "@/components/layout/app-shell";
import { requireAccess } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const access = await requireAccess();
  const supabase = await createClient();
  const [warehousesResult, notificationsResult, unreadResult] = await Promise.all([
    supabase.from("warehouses").select("id,name,code").eq("status", "active").order("name").limit(100),
    supabase.from("notifications").select("id,title,message,reference_url").eq("is_read", false).order("created_at", { ascending: false }).limit(5),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("is_read", false),
  ]);
  const warehouses = ((warehousesResult.data ?? []) as Row[]).map((item) => ({ id: String(item.id), name: String(item.name), code: String(item.code) }));
  const notifications = ((notificationsResult.data ?? []) as Row[]).map((item) => ({ id: String(item.id), title: String(item.title), message: String(item.message), reference_url: item.reference_url ? String(item.reference_url) : null }));
  return <AppShell access={access} warehouses={warehouses} unreadCount={unreadResult.count ?? 0} notifications={notifications}>{children}</AppShell>;
}
