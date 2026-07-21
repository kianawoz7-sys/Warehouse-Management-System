import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { SettingsForm } from "@/features/settings/settings-form";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;
const currencyCodes = new Set(["IDR", "USD", "SGD", "MYR"]);

function relation(value: unknown): Row {
  if (Array.isArray(value)) return (value[0] as Row | undefined) ?? {};
  return value && typeof value === "object" ? value as Row : {};
}

function jsonObject(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
}

export default async function SettingsPage() {
  const access = await requireAccess();
  if (!hasPermission(access, PERMISSIONS.settingsManage)) redirect("/unauthorized?permission=settings.manage");
  if (!access.organizationId) redirect("/unauthorized?reason=organization");
  const supabase = await createClient();
  const { data, error } = await supabase.from("system_settings").select("setting_key,setting_value,updated_at,updater:updated_by(full_name)").eq("organization_id", access.organizationId).in("setting_key", ["adjustment_approval_threshold", "default_currency"]);
  if (error) return <><PageHeader eyebrow="Administration" title="Settings" description="Konfigurasi organisasi tanpa menampilkan nilai sensitif." /><div className="rounded-[6px] border border-[#f1b5b7] bg-[#fff5f5] p-5"><p className="font-semibold text-[#a51419]">Settings belum dapat dimuat</p><p className="mt-1 text-sm text-[#7c3235]">Periksa session dan permission settings.manage, lalu coba kembali.</p><Button asChild variant="outline" size="sm" className="mt-4"><Link href="/settings">Coba lagi</Link></Button></div></>;
  const rows = (data ?? []) as unknown as Row[];
  const thresholdRow = rows.find((row) => row.setting_key === "adjustment_approval_threshold");
  const currencyRow = rows.find((row) => row.setting_key === "default_currency");
  const thresholdValue = Number(jsonObject(thresholdRow?.setting_value).quantity ?? 0);
  const currencyValue = String(jsonObject(currencyRow?.setting_value).code ?? "IDR");
  const latest = [...rows].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0];
  const updater = relation(latest?.updater);
  return <><PageHeader eyebrow="Administration" title="Settings" description="Konfigurasi workflow dan mata uang organisasi dalam form yang aman dan mudah dipahami." /><SettingsForm initialThreshold={Number.isSafeInteger(thresholdValue) && thresholdValue >= 0 ? thresholdValue : 0} initialCurrency={currencyCodes.has(currencyValue) ? currencyValue as "IDR" | "USD" | "SGD" | "MYR" : "IDR"} canManage updatedAt={latest?.updated_at ? String(latest.updated_at) : null} updatedBy={String(updater.full_name ?? "Sistem")} /></>;
}
