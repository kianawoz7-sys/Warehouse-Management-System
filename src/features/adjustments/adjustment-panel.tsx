"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Check, CheckCircle2, ClipboardCheck, Loader2, Play, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatNumber } from "@/lib/utils";

type AdjustmentAction = "request" | "approve" | "reject" | "cancel_request" | "process";
type Item = {
  id: string;
  sku: string;
  product_name: string;
  location_code: string;
  location_name: string;
  system_quantity: number;
  adjustment_quantity: number;
  final_quantity: number;
  quantity_on_hand: number;
  quantity_reserved: number;
  quantity_available: number;
  quantity_damaged: number;
};

const successMessages: Record<AdjustmentAction, string> = {
  request: "Permintaan approval berhasil dibuat.",
  approve: "Stock adjustment berhasil disetujui.",
  reject: "Stock adjustment berhasil ditolak.",
  cancel_request: "Permintaan adjustment berhasil dibatalkan.",
  process: "Stock adjustment berhasil diproses.",
};

export function AdjustmentPanel({ adjustmentId, status, warehouse, items, integrityValid, canManage, canApprove, canCancel }: {
  adjustmentId: string;
  status: string;
  warehouse: { code: string; name: string };
  items: Item[];
  integrityValid: boolean;
  canManage: boolean;
  canApprove: boolean;
  canCancel: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<AdjustmentAction | "delete" | null>(null);

  async function runAction(action: AdjustmentAction) {
    if (["reject", "cancel_request", "process"].includes(action) && !window.confirm(action === "process" ? "Proses adjustment ini dan terapkan perubahan inventory?" : "Lanjutkan tindakan ini?")) return;
    setPending(action);
    try {
      const response = await fetch(`/api/stock-adjustments/${adjustmentId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const result = await response.json() as { error?: string; already_processed?: boolean };
      if (!response.ok) { toast.error(result.error ?? "Workflow adjustment belum berhasil diproses."); return; }
      toast.success(result.already_processed ? "Tahap adjustment ini sudah diproses sebelumnya." : successMessages[action]);
      router.refresh();
    } catch {
      toast.error("Koneksi ke server terputus. Silakan coba lagi.");
    } finally {
      setPending(null);
    }
  }

  async function deleteDraft() {
    if (!window.confirm("Hapus draft stock adjustment ini? Tindakan ini tidak dapat dibatalkan.")) return;
    setPending("delete");
    try {
      const response = await fetch(`/api/stock-adjustments/${adjustmentId}`, { method: "DELETE" });
      const result = await response.json() as { error?: string };
      if (!response.ok) { toast.error(result.error ?? "Draft belum berhasil dihapus."); return; }
      toast.success("Draft stock adjustment berhasil dihapus.");
      router.push("/stock-adjustments");
      router.refresh();
    } catch {
      toast.error("Koneksi ke server terputus. Silakan coba lagi.");
    } finally {
      setPending(null);
    }
  }

  const actionButton = (action: AdjustmentAction, label: string, icon: React.ReactNode, variant: "default" | "outline" | "destructive" = "default") => <Button onClick={() => runAction(action)} disabled={pending !== null || !integrityValid} variant={variant}>{pending === action ? <Loader2 size={16} className="animate-spin" /> : icon}{label}</Button>;

  return <div className="space-y-4">
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-bold">Workflow stock adjustment</h2><p className="mt-1 text-sm text-[#737987]">{warehouse.code} · {warehouse.name}</p></div>
        <div className="flex flex-wrap gap-2">
          {status === "draft" && canManage ? <><Button variant="destructive" onClick={deleteDraft} disabled={pending !== null}>{pending === "delete" ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}Hapus Draft</Button>{actionButton("request", "Ajukan Approval", <Send size={16} />)}</> : null}
          {status === "pending_approval" && canApprove ? <>{actionButton("reject", "Tolak", <X size={16} />, "destructive")}{actionButton("approve", "Setujui", <Check size={16} />)}</> : null}
          {status === "pending_approval" && canCancel ? actionButton("cancel_request", "Batalkan Permintaan", <Ban size={16} />, "outline") : null}
          {status === "approved" && canManage ? actionButton("process", "Proses Adjustment", <Play size={16} />) : null}
        </div>
      </CardHeader>
      <CardContent>
        {!integrityValid ? <div role="alert" className="flex items-start gap-3 rounded-[6px] border border-[#f1b5b7] bg-[#fff5f5] p-4"><Ban className="mt-0.5 text-[#c5181e]" size={19} /><div><p className="font-semibold text-[#9f151a]">Integritas warehouse dan lokasi tidak valid</p><p className="mt-1 text-sm text-[#626878]">Workflow diblokir karena lokasi item tidak berada di warehouse adjustment yang sama.</p></div></div> : <div className="flex items-start gap-3 rounded-[6px] border border-[#dfe1e6] bg-[#fafbfc] p-4">{status === "completed" ? <CheckCircle2 className="mt-0.5 text-[#16834b]" size={19} /> : <ClipboardCheck className="mt-0.5 text-[#1060ff]" size={19} />}<div><p className="font-semibold">{status === "completed" ? "Adjustment telah selesai" : `Tahap aktif: ${status.replace(/_/g, " ")}`}</p><p className="mt-1 text-sm text-[#626878]">{status === "draft" ? "Pengajuan hanya membuat approval request dan belum mengubah inventory." : status === "pending_approval" ? "Inventory belum berubah sampai adjustment disetujui dan diproses." : status === "approved" ? "Proses Adjustment akan menjalankan movement database secara idempotent." : status === "completed" ? "Dokumen read-only. Adjustment yang selesai tidak dapat diproses kembali." : "Dokumen tidak memiliki aksi stok lanjutan."}</p></div></div>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader><h2 className="font-bold">Item adjustment</h2><p className="mt-1 text-xs text-[#737987]">Snapshot quantity dibandingkan dengan balance lokasi aktual.</p></CardHeader>
      <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-[#fafafa] text-xs text-[#626878]"><tr>{["Produk", "Lokasi", "System", "Adjustment", "Final sellable", "On Hand", "Reserved", "Available", "Damaged"].map((label) => <th key={label} className="border-b border-[#e6e8ec] px-4 py-2.5">{label}</th>)}</tr></thead><tbody>{items.map((item) => <tr key={item.id} className="border-b border-[#eceef2] last:border-0"><td className="px-4 py-3"><p className="font-semibold">{item.sku} · {item.product_name}</p></td><td className="px-4 py-3"><p className="technical-number font-semibold">{item.location_code}</p><p className="text-xs text-[#737987]">{item.location_name}</p></td>{[item.system_quantity,item.adjustment_quantity,item.final_quantity,item.quantity_on_hand,item.quantity_reserved,item.quantity_available,item.quantity_damaged].map((value,index) => <td key={index} className="technical-number px-4 py-3">{formatNumber(value)}</td>)}</tr>)}</tbody></table>{!items.length ? <div className="px-5 py-12 text-center text-sm text-[#737987]">Adjustment belum memiliki item.</div> : null}</div>
    </Card>
  </div>;
}
