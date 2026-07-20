"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, ClipboardList, Loader2, LockKeyhole, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/utils";
import { CreatePackingTask } from "@/features/packing/create-packing-task";

type Item = { id: string; sku: string; product_name: string; requested_quantity: number; reserved_quantity: number; picked_quantity: number; shipped_quantity: number };
type Reservation = { id: string; sku: string; product_name: string; location_code: string; location_name: string; quantity: number; status: string };

export function OutboundPickingPanel({ outboundId, outboundStatus, items, reservations, fullyReserved, fullyShipped, picking, packing, canShip, canManage, canComplete, canPack }: {
  outboundId: string;
  outboundStatus: string;
  items: Item[];
  reservations: Reservation[];
  fullyReserved: boolean;
  fullyShipped: boolean;
  picking: { id: string; picking_number: string; status: string; picker_name: string } | null;
  packing: { id: string; packing_number: string; status: string } | null;
  canShip: boolean;
  canManage: boolean;
  canComplete: boolean;
  canPack: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const canCreatePicking = canManage && outboundStatus === "confirmed" && fullyReserved && !picking;

  async function createPickingList() {
    setPending(true);
    const response = await fetch(`/api/outbound/${outboundId}/picking`, { method: "POST" });
    const result = await response.json() as { error?: string; picking_id?: string };
    setPending(false);
    if (!response.ok) {
      toast.error(result.error ?? "Picking list belum berhasil dibuat.");
      return;
    }
    toast.success("Picking list berhasil dibuat.");
    router.refresh();
  }

  async function shipOrder() {
    if (!window.confirm("Proses pengiriman dan konsumsi reservation untuk order ini?")) return;
    setPending(true);
    const response = await fetch(`/api/outbound/${outboundId}/ship`, { method: "POST" });
    const result = await response.json() as { error?: string };
    setPending(false);
    if (!response.ok) { toast.error(result.error ?? "Outbound belum berhasil dikirim."); return; }
    toast.success("Outbound berhasil dikirim.");
    router.refresh();
  }

  async function completeOrder() {
    if (!window.confirm("Selesaikan outbound order ini? Inventory tidak akan berubah lagi.")) return;
    setPending(true);
    const response = await fetch(`/api/outbound/${outboundId}/complete`, { method: "POST" });
    const result = await response.json() as { error?: string; already_completed?: boolean };
    setPending(false);
    if (!response.ok) { toast.error(result.error ?? "Outbound belum berhasil diselesaikan."); return; }
    toast.success(result.already_completed ? "Outbound order sudah selesai." : "Outbound order berhasil diselesaikan.");
    router.refresh();
  }

  return <div className="space-y-4">
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-bold">Workflow picking</h2><p className="mt-1 text-sm text-[#737987]">Reservation tetap terkunci sampai proses picking dan packing selesai.</p></div>
        {canCreatePicking ? <Button onClick={createPickingList} disabled={pending}>{pending ? <Loader2 size={16} className="animate-spin" /> : <ClipboardList size={16} />}Buat Picking List</Button> : null}
        {picking ? <Button asChild><Link href={`/picking/${picking.id}`}>Buka {picking.picking_number}<ArrowRight size={16} /></Link></Button> : null}
        {picking?.status === "completed" && canPack && !packing ? <CreatePackingTask outboundId={outboundId} /> : null}
        {packing ? <Button asChild variant="outline"><Link href={`/packing/${packing.id}`}>Buka {packing.packing_number}<ArrowRight size={16} /></Link></Button> : null}
        {canManage && canShip && outboundStatus === "ready_to_ship" ? <Button onClick={shipOrder} disabled={pending}>{pending ? <Loader2 size={16} className="animate-spin" /> : <Truck size={16} />}Ship</Button> : null}
        {canComplete && fullyShipped && outboundStatus === "shipped" ? <Button onClick={completeOrder} disabled={pending}>{pending ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}Selesaikan Order</Button> : null}
      </CardHeader>
      <CardContent>
        {picking ? <div className="grid gap-3 rounded-[6px] border border-[#dfe1e6] bg-[#fafbfc] p-4 sm:grid-cols-3"><div><p className="text-xs text-[#737987]">Picking</p><p className="mt-1 font-semibold">{picking.picking_number}</p></div><div><p className="text-xs text-[#737987]">Picker</p><p className="mt-1 font-semibold">{picking.picker_name}</p></div><div><p className="text-xs text-[#737987]">Status</p><div className="mt-1"><StatusBadge status={picking.status} /></div></div></div> : <div className="flex items-start gap-3 rounded-[6px] border border-[#dfe1e6] bg-[#fafbfc] p-4"><ClipboardList className="mt-0.5 text-[#1060ff]" size={19} /><div><p className="font-semibold">Belum ada picking list</p><p className="mt-1 text-sm text-[#737987]">{fullyReserved ? "Semua item sudah reserved dan siap dibuatkan tugas picking." : "Picking list dapat dibuat setelah semua requested quantity memiliki reservation aktif."}</p></div></div>}
        {outboundStatus === "completed" ? <div className="mt-3 flex items-start gap-3 rounded-[6px] border border-[#a8dec0] bg-[#f2fbf6] p-4"><CheckCircle2 className="mt-0.5 text-[#16834b]" size={18} /><div><p className="font-semibold">Order telah selesai</p><p className="mt-1 text-sm text-[#626878]">Seluruh tahapan outbound telah diproses dan order ditutup.</p></div></div> : outboundStatus === "shipped" ? <div className="mt-3 flex items-start gap-3 rounded-[6px] border border-[#b9d1ff] bg-[#f3f7ff] p-4"><Truck className="mt-0.5 text-[#1060ff]" size={18} /><div><p className="font-semibold">Pengiriman sudah diproses dan siap diselesaikan</p><p className="mt-1 text-sm text-[#626878]">Seluruh item telah dikirim. Selesaikan order untuk menutup workflow outbound.</p></div></div> : <div className={`mt-3 flex items-start gap-3 rounded-[6px] border p-4 ${canShip ? "border-[#a8dec0] bg-[#f2fbf6]" : "border-[#f1d18b] bg-[#fffaf0]"}`}>{canShip ? <CheckCircle2 className="mt-0.5 text-[#16834b]" size={18} /> : <LockKeyhole className="mt-0.5 text-[#9a6500]" size={18} />}<div><p className="font-semibold">{canShip ? "Order memenuhi gate pengiriman" : "Ship masih terkunci"}</p><p className="mt-1 text-sm text-[#626878]">Wajib fully reserved, picking completed, dan packing berstatus ready_to_ship. {packing ? `Packing ${packing.packing_number}: ${packing.status}.` : "Packing belum tersedia."}</p></div></div>}
      </CardContent>
    </Card>
    <Card><CardHeader><h2 className="font-bold">Item outbound</h2></CardHeader><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[#fafafa] text-xs text-[#626878]"><tr>{["Produk", "Requested", "Reserved", "Picked", "Shipped"].map((label) => <th key={label} className="border-b border-[#e6e8ec] px-4 py-2.5">{label}</th>)}</tr></thead><tbody>{items.map((item) => <tr key={item.id} className="border-b border-[#eceef2] last:border-0"><td className="px-4 py-3"><p className="font-semibold">{item.product_name}</p><p className="technical-number text-xs text-[#737987]">{item.sku}</p></td><td className="technical-number px-4 py-3">{formatNumber(item.requested_quantity)}</td><td className="technical-number px-4 py-3">{formatNumber(item.reserved_quantity)}</td><td className="technical-number px-4 py-3">{formatNumber(item.picked_quantity)}</td><td className="technical-number px-4 py-3">{formatNumber(item.shipped_quantity)}</td></tr>)}</tbody></table></div></Card>
    <Card><CardHeader><h2 className="font-bold">Reservation sumber</h2><p className="mt-1 text-xs text-[#737987]">Hanya reservation yang terkait order ini yang menjadi sumber picking.</p></CardHeader><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[#fafafa] text-xs text-[#626878]"><tr>{["Produk", "Lokasi sumber", "Quantity", "Status"].map((label) => <th key={label} className="border-b border-[#e6e8ec] px-4 py-2.5">{label}</th>)}</tr></thead><tbody>{reservations.map((reservation) => <tr key={reservation.id} className="border-b border-[#eceef2] last:border-0"><td className="px-4 py-3"><p className="font-semibold">{reservation.product_name}</p><p className="technical-number text-xs text-[#737987]">{reservation.sku}</p></td><td className="px-4 py-3"><p className="technical-number font-semibold">{reservation.location_code}</p><p className="text-xs text-[#737987]">{reservation.location_name}</p></td><td className="technical-number px-4 py-3">{formatNumber(reservation.quantity)}</td><td className="px-4 py-3"><StatusBadge status={reservation.status} /></td></tr>)}</tbody></table></div></Card>
  </div>;
}
