"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleDollarSign, Loader2, Save, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";

const currencies = [
  { code: "IDR", label: "IDR — Rupiah Indonesia" },
  { code: "USD", label: "USD — US Dollar" },
  { code: "SGD", label: "SGD — Singapore Dollar" },
  { code: "MYR", label: "MYR — Malaysian Ringgit" },
] as const;

export function SettingsForm({ initialThreshold, initialCurrency, canManage, updatedAt, updatedBy }: {
  initialThreshold: number;
  initialCurrency: "IDR" | "USD" | "SGD" | "MYR";
  canManage: boolean;
  updatedAt: string | null;
  updatedBy: string;
}) {
  const router = useRouter();
  const [threshold, setThreshold] = useState(String(initialThreshold));
  const [currency, setCurrency] = useState(initialCurrency);
  const [pending, setPending] = useState(false);

  async function save() {
    if (!/^\d+$/.test(threshold)) { toast.error("Batas approval harus berupa integer minimal 0."); return; }
    const quantity = Number(threshold);
    if (!Number.isSafeInteger(quantity) || quantity < 0) { toast.error("Batas approval harus berupa integer minimal 0."); return; }
    if (quantity !== initialThreshold && !window.confirm("Perubahan batas approval akan memengaruhi adjustment berikutnya. Lanjutkan?")) return;
    setPending(true);
    try {
      const response = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adjustment_approval_threshold: quantity, default_currency: currency }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) { toast.error(payload.error ?? "Settings belum tersimpan."); return; }
      toast.success("Settings organisasi berhasil diperbarui.");
      router.refresh();
    } catch {
      toast.error("Koneksi ke server terputus. Silakan coba lagi.");
    } finally {
      setPending(false);
    }
  }

  const changed = threshold !== String(initialThreshold) || currency !== initialCurrency;
  return <div className="space-y-4">
    {!canManage ? <div className="rounded-[6px] border border-[#d9e2f5] bg-[#f4f7fd] px-4 py-3 text-sm text-[#3f526f]">Anda dapat melihat settings, tetapi perubahan membutuhkan permission settings.manage.</div> : null}
    <div className="grid gap-4 xl:grid-cols-2">
      <Card><CardHeader><h2 className="flex items-center gap-2 font-bold"><SlidersHorizontal size={18} />Batas approval adjustment</h2><p className="mt-1 text-xs leading-5 text-[#737987]">Selisih quantity di atas nilai ini membutuhkan approval manager.</p></CardHeader><CardContent><label className="block text-sm font-semibold" htmlFor="adjustment-threshold">Quantity threshold</label><Input id="adjustment-threshold" className="mt-2 max-w-48" type="number" min="0" step="1" inputMode="numeric" value={threshold} disabled={!canManage} onChange={(event) => setThreshold(event.target.value)} /><p className="mt-2 text-xs text-[#737987]">Disimpan sebagai objek setting dengan field quantity.</p></CardContent></Card>
      <Card><CardHeader><h2 className="flex items-center gap-2 font-bold"><CircleDollarSign size={18} />Default currency</h2><p className="mt-1 text-xs leading-5 text-[#737987]">Mata uang standar untuk tampilan nilai dan dokumen organisasi.</p></CardHeader><CardContent><label className="block text-sm font-semibold" htmlFor="default-currency">Currency</label><select id="default-currency" value={currency} disabled={!canManage} onChange={(event) => setCurrency(event.target.value as typeof currency)} className="mt-2 h-10 w-full max-w-sm rounded-[5px] border border-[#c9ccd4] bg-white px-3 text-sm disabled:bg-[#f2f3f5]">{currencies.map((option) => <option key={option.code} value={option.code}>{option.label}</option>)}</select><p className="mt-2 text-xs text-[#737987]">Disimpan sebagai objek setting dengan field code.</p></CardContent></Card>
    </div>
    <Card><CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-semibold text-[#737987]">Terakhir diperbarui</p><p className="mt-1 text-sm font-medium">{updatedAt ? `${formatDate(updatedAt, true)} · ${updatedBy}` : "Belum tersedia"}</p></div>{canManage ? <Button disabled={pending || !changed} onClick={save}>{pending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}Simpan settings</Button> : null}</CardContent></Card>
  </div>;
}
