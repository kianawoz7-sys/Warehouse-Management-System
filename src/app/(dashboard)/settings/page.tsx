import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { humanize } from "@/lib/utils";

export default async function SettingsPage() {
  const access = await requireAccess();
  if (!hasPermission(access, PERMISSIONS.settingsView)) redirect("/unauthorized?permission=settings.view");
  const supabase = await createClient();
  const { data, error } = await supabase.from("system_settings").select("id,setting_key,setting_value,description,updated_at").limit(100);
  return <><PageHeader eyebrow="Administration" title="Settings" description="Konfigurasi organisasi dan threshold workflow. Nilai sensitif tidak pernah ditampilkan di client." /><Card><CardHeader><h2 className="font-bold">System settings</h2></CardHeader><CardContent>{error ? <p className="rounded bg-[#fff5f5] p-3 text-sm text-[#a51419]">Pengaturan belum dapat dimuat. Periksa akses tabel system_settings.</p> : data.length ? <dl className="grid gap-4 sm:grid-cols-2">{data.map((row) => <div key={row.id} className="rounded-[5px] border border-[#e1e3e7] p-3"><dt className="text-xs font-semibold text-[#626878]">{humanize(row.setting_key)}</dt><dd className="technical-number mt-1 break-words text-sm font-semibold">{JSON.stringify(row.setting_value)}</dd>{row.description ? <p className="mt-1 text-xs text-[#737987]">{row.description}</p> : null}</div>)}</dl> : <p className="py-10 text-center text-sm text-[#737987]">Belum ada pengaturan organisasi.</p>}</CardContent></Card></>;
}
