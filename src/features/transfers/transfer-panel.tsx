"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Check, CheckCircle2, ClipboardCheck, Loader2, PackageCheck, Send, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/utils";

type TransferAction = "request" | "approve" | "reject" | "ship" | "receive" | "complete";
type Item = {
  id: string;
  sku: string;
  product_name: string;
  source_location_code: string;
  source_location_name: string;
  destination_location_code: string;
  destination_location_name: string;
  requested_quantity: number;
  shipped_quantity: number;
  in_transit_quantity: number;
  received_quantity: number;
  status: string;
};

const successMessages: Record<TransferAction, string> = {
  request: "Transfer berhasil diajukan.",
  approve: "Transfer berhasil disetujui.",
  reject: "Transfer berhasil ditolak.",
  ship: "Transfer berhasil dikirim.",
  receive: "Transfer berhasil diterima.",
  complete: "Transfer berhasil diselesaikan.",
};

export function TransferPanel({ transferId, transferStatus, sourceWarehouse, destinationWarehouse, items, canManage, canApprove }: {
  transferId: string;
  transferStatus: string;
  sourceWarehouse: { code: string; name: string };
  destinationWarehouse: { code: string; name: string };
  items: Item[];
  canManage: boolean;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [pendingAction, setPendingAction] = useState<TransferAction | null>(null);

  async function runAction(action: TransferAction) {
    if (["reject", "ship", "receive", "complete"].includes(action) && !window.confirm(action === "ship" ? "Kirim transfer dan kurangi stok lokasi sumber?" : action === "receive" ? "Terima transfer dan tambahkan stok lokasi tujuan?" : "Lanjutkan tindakan transfer ini?")) return;
    setPendingAction(action);
    try {
      const response = await fetch(`/api/transfers/${transferId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = await response.json() as { error?: string; already_processed?: boolean };
      if (!response.ok) {
        toast.error(result.error ?? "Workflow transfer belum berhasil diproses.");
        return;
      }
      toast.success(result.already_processed ? "Tahap transfer ini sudah diproses sebelumnya." : successMessages[action]);
      router.refresh();
    } catch {
      toast.error("Koneksi ke server terputus. Silakan coba lagi.");
    } finally {
      setPendingAction(null);
    }
  }

  const actionButton = (action: TransferAction, label: string, icon: React.ReactNode, variant: "default" | "outline" | "destructive" = "default") => (
    <Button onClick={() => runAction(action)} disabled={pendingAction !== null} variant={variant}>
      {pendingAction === action ? <Loader2 size={16} className="animate-spin" /> : icon}{label}
    </Button>
  );

  return <div className="space-y-4">
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">Workflow stock transfer</h2>
          <p className="mt-1 text-sm text-[#737987]">{sourceWarehouse.code} · {sourceWarehouse.name} → {destinationWarehouse.code} · {destinationWarehouse.name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {transferStatus === "draft" && canManage ? actionButton("request", "Ajukan Transfer", <Send size={16} />) : null}
          {transferStatus === "requested" && canApprove ? <>
            {actionButton("reject", "Tolak", <Ban size={16} />, "destructive")}
            {actionButton("approve", "Setujui", <Check size={16} />)}
          </> : null}
          {transferStatus === "approved" && canManage ? actionButton("ship", "Kirim Transfer", <Truck size={16} />) : null}
          {transferStatus === "in_transit" && canManage ? actionButton("receive", "Terima Transfer", <PackageCheck size={16} />) : null}
          {transferStatus === "received" && canManage ? actionButton("complete", "Selesaikan Transfer", <CheckCircle2 size={16} />) : null}
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-start gap-3 rounded-[6px] border border-[#dfe1e6] bg-[#fafbfc] p-4">
          {transferStatus === "completed" ? <CheckCircle2 className="mt-0.5 text-[#16834b]" size={19} /> : transferStatus === "cancelled" ? <Ban className="mt-0.5 text-[#a51419]" size={19} /> : <ClipboardCheck className="mt-0.5 text-[#1060ff]" size={19} />}
          <div>
            <p className="font-semibold">{transferStatus === "completed" ? "Transfer telah selesai" : transferStatus === "cancelled" ? "Transfer telah ditolak" : "Tahap aktif: " + transferStatus.replace(/_/g, " ")}</p>
            <p className="mt-1 text-sm text-[#626878]">
              {transferStatus === "draft" ? "Pengajuan memvalidasi ulang stok sumber tanpa mengubah inventory." : null}
              {transferStatus === "requested" ? "Transfer menunggu persetujuan pengguna dengan permission transfer.approve." : null}
              {transferStatus === "approved" ? "Kirim Transfer akan mengurangi stok sumber dan mencatat quantity in transit." : null}
              {transferStatus === "in_transit" ? "Barang sudah keluar dari warehouse asal dan belum masuk ke warehouse tujuan." : null}
              {transferStatus === "received" ? "Barang sudah masuk ke warehouse tujuan. Completion hanya menutup dokumen tanpa mengubah stok." : null}
              {transferStatus === "completed" ? "Seluruh stok telah diterima dan dokumen transfer ditutup tanpa perubahan stok tambahan." : null}
              {transferStatus === "cancelled" ? "Dokumen dibatalkan tanpa perubahan inventory." : null}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card>
      <CardHeader><h2 className="font-bold">Item transfer</h2><p className="mt-1 text-xs text-[#737987]">Quantity in transit dihitung dari shipped quantity dikurangi received quantity.</p></CardHeader>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1040px] text-left text-sm">
          <thead className="bg-[#fafafa] text-xs text-[#626878]"><tr>{["Produk", "Lokasi sumber", "Lokasi tujuan", "Requested", "Shipped", "In Transit", "Received", "Status"].map((label) => <th key={label} className="border-b border-[#e6e8ec] px-4 py-2.5">{label}</th>)}</tr></thead>
          <tbody>{items.map((item) => <tr key={item.id} className="border-b border-[#eceef2] last:border-0">
            <td className="px-4 py-3"><p className="font-semibold">{item.product_name}</p><p className="technical-number text-xs text-[#737987]">{item.sku}</p></td>
            <td className="px-4 py-3"><p className="technical-number font-semibold">{item.source_location_code}</p><p className="text-xs text-[#737987]">{item.source_location_name}</p></td>
            <td className="px-4 py-3"><p className="technical-number font-semibold">{item.destination_location_code}</p><p className="text-xs text-[#737987]">{item.destination_location_name}</p></td>
            <td className="technical-number px-4 py-3">{formatNumber(item.requested_quantity)}</td>
            <td className="technical-number px-4 py-3">{formatNumber(item.shipped_quantity)}</td>
            <td className="technical-number px-4 py-3">{formatNumber(item.in_transit_quantity)}</td>
            <td className="technical-number px-4 py-3">{formatNumber(item.received_quantity)}</td>
            <td className="px-4 py-3"><StatusBadge status={item.status} /></td>
          </tr>)}</tbody>
        </table>
        {!items.length ? <div className="px-5 py-12 text-center text-sm text-[#737987]">Transfer belum memiliki item.</div> : null}
      </div>
    </Card>
  </div>;
}
