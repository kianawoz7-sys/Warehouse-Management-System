"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, CheckCircle2, ClipboardCheck, ExternalLink, Loader2, Play, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDate, formatNumber } from "@/lib/utils";

type Action = "start" | "finish_counting" | "return_counting" | "approve_results";
type Item = {
  id: string;
  sku: string;
  product_name: string;
  location_code: string;
  location_name: string;
  system_quantity: number;
  counted_quantity: number | null;
  difference: number | null;
  notes: string;
  counted_by: string | null;
  counted_at: string | null;
};

const successMessages: Record<Action, string> = {
  start: "Counting stock opname berhasil dimulai.",
  finish_counting: "Counting selesai dan siap direview.",
  return_counting: "Hasil dikembalikan ke tahap Counting.",
  approve_results: "Hasil stock opname berhasil disetujui.",
};

export function OpnamePanel({ opnameId, status, warehouse, location, createdBy, reviewedBy, items, adjustment, integrityValid, canCount, canReview }: {
  opnameId: string;
  status: string;
  warehouse: { code: string; name: string };
  location: { code: string; name: string };
  createdBy: string;
  reviewedBy: string | null;
  items: Item[];
  adjustment: { id: string; number: string; status: string } | null;
  integrityValid: boolean;
  canCount: boolean;
  canReview: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { quantity: string; notes: string }>>(() => Object.fromEntries(items.map((item) => [item.id, { quantity: item.counted_quantity === null ? "" : String(item.counted_quantity), notes: item.notes }])));

  async function post(body: Record<string, unknown>) {
    const response = await fetch(`/api/stock-opname/${opnameId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json() as { error?: string; already_processed?: boolean; adjustment_id?: string };
    if (!response.ok) throw new Error(result.error ?? "Workflow stock opname belum berhasil diproses.");
    return result;
  }

  async function runAction(action: Action) {
    if (["finish_counting", "approve_results"].includes(action) && !window.confirm(action === "approve_results" ? "Setujui hasil opname ini dan buat adjustment bila terdapat selisih?" : "Selesaikan counting dan lanjutkan ke review?")) return;
    setPending(action);
    try {
      const result = await post({ action });
      toast.success(result.already_processed ? "Tahap stock opname ini sudah diproses sebelumnya." : successMessages[action]);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Koneksi ke server terputus.");
    } finally {
      setPending(null);
    }
  }

  async function saveItem(item: Item) {
    const key = `save:${item.id}`;
    const draft = drafts[item.id];
    const quantity = Number(draft?.quantity);
    if (!draft?.quantity.trim() || !Number.isFinite(quantity) || quantity < 0) {
      toast.error("Quantity hasil hitung wajib berupa angka 0 atau lebih.");
      return;
    }
    setPending(key);
    try {
      await post({ action: "save_count", item_id: item.id, counted_quantity: quantity, notes: draft.notes.trim() });
      toast.success(`Hitungan ${item.sku} berhasil disimpan.`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Koneksi ke server terputus.");
    } finally {
      setPending(null);
    }
  }

  function actionButton(action: Action, label: string, icon: React.ReactNode, variant: "default" | "outline" = "default") {
    return <Button onClick={() => runAction(action)} disabled={pending !== null || !integrityValid} variant={variant}>{pending === action ? <Loader2 size={16} className="animate-spin" /> : icon}{label}</Button>;
  }

  return <div className="space-y-4">
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">Workflow stock opname</h2>
          <p className="mt-1 text-sm text-[#737987]">{warehouse.code} · {warehouse.name} — {location.code} · {location.name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {status === "draft" && canCount ? actionButton("start", "Mulai Counting", <Play size={16} />) : null}
          {status === "counting" && canCount ? actionButton("finish_counting", "Selesaikan Counting", <Check size={16} />) : null}
          {status === "review" && canReview ? <>{actionButton("return_counting", "Kembali ke Counting", <ArrowLeft size={16} />, "outline")}{actionButton("approve_results", "Setujui Hasil Opname", <Check size={16} />)}</> : null}
          {adjustment ? <Button asChild variant="outline"><Link href={`/stock-adjustments/${adjustment.id}`}>Buka Adjustment <ExternalLink size={15} /></Link></Button> : null}
        </div>
      </CardHeader>
      <CardContent>
        {!integrityValid ? <div role="alert" className="rounded-[6px] border border-[#f1b5b7] bg-[#fff5f5] p-4 text-sm text-[#9f151a]">Workflow diblokir karena warehouse dokumen dan lokasi item tidak konsisten.</div> : <div className="flex items-start gap-3 rounded-[6px] border border-[#dfe1e6] bg-[#fafbfc] p-4">{status === "completed" ? <CheckCircle2 className="mt-0.5 text-[#16834b]" size={19} /> : <ClipboardCheck className="mt-0.5 text-[#1060ff]" size={19} />}<div><p className="font-semibold">{status === "completed" ? "Stock opname telah selesai" : `Tahap aktif: ${status.replace(/_/g, " ")}`}</p><p className="mt-1 text-sm text-[#626878]">{status === "draft" ? "Snapshot quantity sudah disimpan. Mulai Counting tidak mengubah inventory." : status === "counting" ? "Isi dan simpan hitungan setiap item sebelum menyelesaikan counting." : status === "review" ? "Review selisih. Inventory belum berubah pada tahap ini." : status === "adjustment_pending" ? `Selisih diteruskan ke ${adjustment?.number ?? "stock adjustment"}; inventory baru berubah setelah adjustment disetujui dan diproses.` : "Dokumen read-only dan tidak dapat memicu perubahan inventory lagi."}</p></div></div>}
      </CardContent>
    </Card>

    <Card>
      <CardHeader><h2 className="font-bold">Count items</h2><p className="mt-1 text-xs text-[#737987]">Created by {createdBy} · Reviewer {reviewedBy ?? "belum ditentukan"}</p></CardHeader>
      <div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-left text-sm"><thead className="bg-[#fafafa] text-xs text-[#626878]"><tr>{["Produk", "Lokasi", "System quantity", "Counted quantity", "Difference", "Notes", "Dihitung oleh", "Aksi"].map((label) => <th key={label} className="border-b border-[#e6e8ec] px-4 py-2.5">{label}</th>)}</tr></thead><tbody>{items.map((item) => {
        const draft = drafts[item.id] ?? { quantity: "", notes: "" };
        const numericDraft = draft.quantity.trim() === "" ? null : Number(draft.quantity);
        const liveDifference = numericDraft !== null && Number.isFinite(numericDraft) ? numericDraft - item.system_quantity : null;
        return <tr key={item.id} className="border-b border-[#eceef2] align-top last:border-0"><td className="px-4 py-3"><p className="font-semibold">{item.sku} · {item.product_name}</p></td><td className="px-4 py-3"><p className="technical-number font-semibold">{item.location_code}</p><p className="text-xs text-[#737987]">{item.location_name}</p></td><td className="technical-number px-4 py-3">{formatNumber(item.system_quantity)}</td><td className="w-40 px-4 py-3">{status === "counting" ? <Input aria-label={`Counted quantity ${item.sku}`} type="number" min="0" step="any" value={draft.quantity} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: { ...draft, quantity: event.target.value } }))} /> : <span className="technical-number">{item.counted_quantity === null ? "-" : formatNumber(item.counted_quantity)}</span>}</td><td className={`technical-number px-4 py-3 font-semibold ${(status === "counting" ? liveDifference : item.difference) && Number(status === "counting" ? liveDifference : item.difference) < 0 ? "text-[#c5181e]" : ""}`}>{status === "counting" ? liveDifference === null ? "-" : formatNumber(liveDifference) : item.difference === null ? "-" : formatNumber(item.difference)}</td><td className="w-72 px-4 py-3">{status === "counting" ? <Input aria-label={`Notes ${item.sku}`} value={draft.notes} maxLength={500} placeholder="Catatan hasil hitung" onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: { ...draft, notes: event.target.value } }))} /> : <span>{item.notes || "-"}</span>}</td><td className="px-4 py-3"><p>{item.counted_by ?? "-"}</p>{item.counted_at ? <p className="mt-1 text-xs text-[#737987]">{formatDate(item.counted_at, true)}</p> : null}</td><td className="px-4 py-3">{status === "counting" && canCount ? <Button size="sm" variant="outline" onClick={() => saveItem(item)} disabled={pending !== null}>{pending === `save:${item.id}` ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}Simpan Hitungan</Button> : "-"}</td></tr>;
      })}</tbody></table>{!items.length ? <div className="px-5 py-12 text-center text-sm text-[#737987]">Stock opname belum memiliki count item.</div> : null}</div>
    </Card>
  </div>;
}
