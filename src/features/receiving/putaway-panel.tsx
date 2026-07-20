"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownToLine, CheckCircle2, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/utils";

export type PutawayItem = {
  id: string;
  sku: string;
  productName: string;
  receivedQuantity: number;
  putawayQuantity: number;
  remainingQuantity: number;
  sourceLocationCode: string;
  sourceLocationName: string;
  defaultDestinationId: string;
  lastDestinationCode: string;
};

export type PutawayLocation = {
  id: string;
  code: string;
  name: string;
  locationType: string;
};

type WorkflowResponse = { error?: string; completed?: boolean; movement_ids?: string[] };

export function PutawayPanel({ receiptId, receiptStatus, items, destinations, canManage }: {
  receiptId: string;
  receiptStatus: string;
  items: PutawayItem[];
  destinations: PutawayLocation[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [started, setStarted] = useState(receiptStatus === "putaway" || receiptStatus === "completed");
  const [pending, setPending] = useState("");
  const [selections, setSelections] = useState<Record<string, string>>(() => Object.fromEntries(items.map((item) => [item.id, item.defaultDestinationId])));
  const remainingItems = useMemo(() => items.filter((item) => item.remainingQuantity > 0), [items]);
  const allComplete = items.length > 0 && remainingItems.length === 0;
  const readyForAll = remainingItems.length > 0 && remainingItems.every((item) => Boolean(selections[item.id]));

  async function execute(payload: Record<string, unknown>, successMessage: string, pendingKey: string) {
    if ((payload.action === "putaway_all" || payload.action === "complete_receipt") && !window.confirm(payload.action === "complete_receipt" ? "Selesaikan goods receipt ini?" : "Putaway seluruh item ke lokasi yang dipilih?")) return;
    setPending(pendingKey);
    const response = await fetch(`/api/receiving/${receiptId}/putaway`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json() as WorkflowResponse;
    setPending("");
    if (!response.ok) {
      toast.error(result.error ?? "Putaway belum berhasil diproses.");
      return;
    }
    toast.success(successMessage);
    router.refresh();
  }

  if (!started && receiptStatus === "received") {
    return <div className="flex justify-end"><Button size="lg" onClick={() => setStarted(true)}><ArrowDownToLine size={18} />Mulai Putaway</Button></div>;
  }

  return (
    <Card id="putaway" className="border-[#b9d1ff] shadow-[0_5px_20px_rgba(16,96,255,.08)]">
      <CardHeader className="flex flex-col gap-3 border-b border-[#e2eaff] bg-[#f7faff] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-full bg-[#1060ff] text-white"><ArrowDownToLine size={17} /></span><h2 className="font-bold">Putaway barang diterima</h2></div>
          <p className="mt-2 text-xs text-[#626878]">Pindahkan stok dari receiving location ke lokasi penyimpanan yang tersedia.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && receiptStatus !== "completed" ? <Button variant="outline" disabled={!readyForAll || Boolean(pending)} onClick={() => execute({ action: "putaway_all", items: remainingItems.map((item) => ({ item_id: item.id, destination_location_id: selections[item.id] })) }, "Seluruh item berhasil di-putaway.", "all")}>{pending === "all" ? <Loader2 className="animate-spin" size={16} /> : null}Putaway Semua</Button> : null}
          {canManage && receiptStatus !== "completed" ? <Button disabled={!allComplete || Boolean(pending)} onClick={() => execute({ action: "complete_receipt" }, "Goods receipt berhasil diselesaikan.", "complete")}>{pending === "complete" ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}Selesaikan Receipt</Button> : null}
          {receiptStatus === "completed" ? <StatusBadge status="COMPLETED" /> : null}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {!items.length ? <div className="px-6 py-12 text-center text-sm text-[#737987]">Receipt ini tidak memiliki item yang perlu di-putaway.</div> : <div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-left text-sm">
          <thead className="bg-[#fafbfc] text-[11px] uppercase tracking-wide text-[#626878]"><tr><th className="px-4 py-3">Produk</th><th className="px-4 py-3 text-right">Received</th><th className="px-4 py-3 text-right">Belum putaway</th><th className="px-4 py-3">Lokasi asal</th><th className="px-4 py-3">Lokasi tujuan</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Aksi</th></tr></thead>
          <tbody>{items.map((item) => {
            const done = item.remainingQuantity <= 0;
            const partial = item.putawayQuantity > 0 && !done;
            return <tr key={item.id} className="border-t border-[#eceef2] align-top">
              <td className="px-4 py-4"><p className="font-semibold text-[#202329]">{item.productName}</p><p className="mt-1 font-mono text-xs text-[#626878]">{item.sku}</p></td>
              <td className="px-4 py-4 text-right font-mono">{formatNumber(item.receivedQuantity)}</td>
              <td className="px-4 py-4 text-right font-mono font-semibold text-[#b45309]">{formatNumber(item.remainingQuantity)}</td>
              <td className="px-4 py-4"><div className="flex items-start gap-2"><MapPin size={15} className="mt-0.5 shrink-0 text-[#737987]" /><div><p className="font-mono text-xs font-semibold">{item.sourceLocationCode || "-"}</p><p className="mt-0.5 text-xs text-[#737987]">{item.sourceLocationName || "Receiving location tidak tersedia"}</p></div></div></td>
              <td className="px-4 py-4">{done ? <span className="font-mono text-xs">{item.lastDestinationCode || "-"}</span> : <select aria-label={`Lokasi tujuan ${item.productName}`} value={selections[item.id] ?? ""} onChange={(event) => setSelections((current) => ({ ...current, [item.id]: event.target.value }))} disabled={!canManage || Boolean(pending)} className="h-10 min-w-56 rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm outline-none focus:border-[#1060ff]"><option value="">Pilih lokasi tujuan</option>{destinations.map((location) => <option key={location.id} value={location.id}>{location.code} · {location.name} ({location.locationType})</option>)}</select>}</td>
              <td className="px-4 py-4"><StatusBadge status={done ? "COMPLETED" : partial ? "IN_PROGRESS" : "READY"} /></td>
              <td className="px-4 py-4">{canManage && !done && receiptStatus !== "completed" ? <Button size="sm" disabled={!selections[item.id] || Boolean(pending) || !item.sourceLocationCode} onClick={() => execute({ action: "putaway_item", item_id: item.id, destination_location_id: selections[item.id], quantity: item.remainingQuantity }, `${item.productName} berhasil di-putaway.`, item.id)}>{pending === item.id ? <Loader2 className="animate-spin" size={14} /> : null}Simpan Putaway</Button> : <span className="text-xs font-semibold text-[#178443]">Selesai</span>}</td>
            </tr>;
          })}</tbody>
        </table></div>}
      </CardContent>
    </Card>
  );
}
