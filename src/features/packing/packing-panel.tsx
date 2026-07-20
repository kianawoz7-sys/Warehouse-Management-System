"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Box, CheckCircle2, Loader2, PackageCheck, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/utils";

type Item = { id: string; sku: string; product_name: string; picked_quantity: number; packed_quantity: number };

export function PackingPanel({ packingId, status, outbound, items, canManage }: { packingId: string; status: string; outbound: { id: string; outbound_number: string; status: string } | null; items: Item[]; canManage: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function execute(action: "start" | "mark_packed" | "ready_to_ship", success: string) {
    if (action === "ready_to_ship" && !window.confirm("Tandai packing ini siap dikirim?")) return;
    setPending(true);
    const response = await fetch(`/api/packing/${packingId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const result = await response.json() as { error?: string };
    setPending(false);
    if (!response.ok) { toast.error(result.error ?? "Workflow packing belum berhasil diproses."); return; }
    toast.success(success);
    router.refresh();
  }
  return <div className="space-y-4">
    <Card><CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold">Kontrol packing</h2><p className="mt-1 text-sm text-[#737987]">Packing tidak mengubah on-hand maupun reserved stock.</p></div>{outbound ? <Button asChild variant="outline"><Link href={`/outbound/${outbound.id}`}>{outbound.outbound_number}<ArrowRight size={15} /></Link></Button> : null}</CardHeader><CardContent className="flex flex-wrap items-center gap-3">
      {canManage && status === "pending" ? <Button disabled={pending} onClick={() => execute("start", "Packing dimulai.")}>{pending ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}Mulai Packing</Button> : null}
      {canManage && status === "in_progress" ? <Button disabled={pending} onClick={() => execute("mark_packed", "Semua item ditandai packed.")}>{pending ? <Loader2 size={16} className="animate-spin" /> : <Box size={16} />}Tandai Packed</Button> : null}
      {canManage && status === "packed" ? <Button disabled={pending} onClick={() => execute("ready_to_ship", "Packing siap dikirim.")}>{pending ? <Loader2 size={16} className="animate-spin" /> : <PackageCheck size={16} />}Ready to Ship</Button> : null}
      {status === "ready_to_ship" ? <div className="flex items-center gap-2 rounded-[6px] border border-[#a8dec0] bg-[#f2fbf6] px-4 py-2 text-sm font-semibold text-[#12693e]"><CheckCircle2 size={17} />READY TO SHIP</div> : <StatusBadge status={status} />}
    </CardContent></Card>
    <Card><CardHeader><h2 className="font-bold">Produk yang dipacking</h2><p className="mt-1 text-xs text-[#737987]">Quantity berasal dari item outbound yang telah selesai dipicking.</p></CardHeader><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-[#fafafa] text-xs text-[#626878]"><tr>{["Produk", "Picked quantity", "Packed quantity"].map((label) => <th key={label} className="border-b border-[#e6e8ec] px-4 py-2.5">{label}</th>)}</tr></thead><tbody>{items.map((item) => <tr key={item.id} className="border-b border-[#eceef2] last:border-0"><td className="px-4 py-3"><p className="font-semibold">{item.product_name}</p><p className="technical-number text-xs text-[#737987]">{item.sku}</p></td><td className="technical-number px-4 py-3">{formatNumber(item.picked_quantity)}</td><td className="technical-number px-4 py-3">{formatNumber(item.packed_quantity)}</td></tr>)}</tbody></table></div></Card>
  </div>;
}
