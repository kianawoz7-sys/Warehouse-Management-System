"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Loader2, Play, UserRoundCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/utils";
import { CreatePackingTask } from "@/features/packing/create-packing-task";

type Item = { id: string; sku: string; product_name: string; source_location_code: string; source_location_name: string; required_quantity: number; picked_quantity: number; status: string };

export function PickingPanel({ pickingId, status, assignedUserId, outbound, packing, items, pickers, canManage, canPack }: {
  pickingId: string;
  status: string;
  assignedUserId: string | null;
  outbound: { id: string; outbound_number: string; status: string } | null;
  packing: { id: string; packing_number: string; status: string } | null;
  items: Item[];
  pickers: Array<{ id: string; name: string }>;
  canManage: boolean;
  canPack: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState("");
  const [pickerId, setPickerId] = useState(assignedUserId ?? "");
  const [quantities, setQuantities] = useState<Record<string, number>>(() => Object.fromEntries(items.map((item) => [item.id, item.picked_quantity || item.required_quantity])));
  const allComplete = items.length > 0 && items.every((item) => item.picked_quantity === item.required_quantity);

  async function execute(payload: Record<string, unknown>, success: string, key: string) {
    if (payload.action === "complete" && !window.confirm("Selesaikan picking setelah seluruh quantity dikonfirmasi?")) return;
    setPending(key);
    const response = await fetch(`/api/picking/${pickingId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json() as { error?: string };
    setPending("");
    if (!response.ok) { toast.error(result.error ?? "Workflow picking belum berhasil diproses."); return; }
    toast.success(success);
    router.refresh();
  }

  return <div className="space-y-4">
    <Card><CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold">Kontrol picking</h2><p className="mt-1 text-sm text-[#737987]">Konfirmasi pengambilan tanpa mengurangi on-hand atau reservation.</p></div>{outbound ? <Button asChild variant="outline"><Link href={`/outbound/${outbound.id}`}>{outbound.outbound_number}<ArrowRight size={15} /></Link></Button> : null}</CardHeader><CardContent className="flex flex-wrap items-end gap-3">
      {canManage && ["pending", "assigned"].includes(status) ? <><div><label className="mb-1 block text-xs font-semibold text-[#626878]">Assign Picker</label><select aria-label="Assign Picker" value={pickerId} onChange={(event) => setPickerId(event.target.value)} className="h-10 min-w-56 rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm"><option value="">Pilih picker</option>{pickers.map((picker) => <option key={picker.id} value={picker.id}>{picker.name}</option>)}</select></div><Button variant="outline" disabled={!pickerId || Boolean(pending)} onClick={() => execute({ action: "assign", assigned_user_id: pickerId }, "Picker berhasil ditugaskan.", "assign")}>{pending === "assign" ? <Loader2 size={16} className="animate-spin" /> : <UserRoundCheck size={16} />}Assign Picker</Button></> : null}
      {canManage && ["pending", "assigned"].includes(status) ? <Button disabled={!assignedUserId || Boolean(pending)} onClick={() => execute({ action: "start" }, "Picking dimulai.", "start")}>{pending === "start" ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}Mulai Picking</Button> : null}
      {canManage && status === "in_progress" ? <Button disabled={!allComplete || Boolean(pending)} onClick={() => execute({ action: "complete" }, "Picking selesai. Outbound siap masuk packing.", "complete")}>{pending === "complete" ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}Selesaikan Picking</Button> : null}
      {status === "completed" ? <StatusBadge status="COMPLETED" /> : null}
      {status === "completed" && outbound && canPack && !packing ? <CreatePackingTask outboundId={outbound.id} /> : null}
      {packing ? <Button asChild><Link href={`/packing/${packing.id}`}>Buka {packing.packing_number}<ArrowRight size={15} /></Link></Button> : null}
    </CardContent></Card>
    <Card><CardHeader><h2 className="font-bold">Item picking</h2></CardHeader><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-[#fafafa] text-xs text-[#626878]"><tr>{["Produk", "Lokasi sumber", "Required", "Picked", "Status", "Aksi"].map((label) => <th key={label} className="border-b border-[#e6e8ec] px-4 py-2.5">{label}</th>)}</tr></thead><tbody>{items.map((item) => <tr key={item.id} className="border-b border-[#eceef2] last:border-0"><td className="px-4 py-3"><p className="font-semibold">{item.product_name}</p><p className="technical-number text-xs text-[#737987]">{item.sku}</p></td><td className="px-4 py-3"><p className="technical-number font-semibold">{item.source_location_code}</p><p className="text-xs text-[#737987]">{item.source_location_name}</p></td><td className="technical-number px-4 py-3">{formatNumber(item.required_quantity)}</td><td className="px-4 py-3">{status === "in_progress" && item.status !== "completed" ? <Input aria-label={`Picked quantity ${item.product_name}`} className="w-28" type="number" min="0" max={item.required_quantity} step="any" value={quantities[item.id] ?? 0} onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: Number(event.target.value) }))} /> : <span className="technical-number">{formatNumber(item.picked_quantity)}</span>}</td><td className="px-4 py-3"><StatusBadge status={item.status} /></td><td className="px-4 py-3">{canManage && status === "in_progress" && item.status !== "completed" ? <Button size="sm" disabled={Boolean(pending) || (quantities[item.id] ?? 0) < 0 || (quantities[item.id] ?? 0) > item.required_quantity} onClick={() => execute({ action: "confirm_item", item_id: item.id, picked_quantity: quantities[item.id] ?? 0 }, `${item.product_name} berhasil dikonfirmasi.`, item.id)}>{pending === item.id ? <Loader2 size={14} className="animate-spin" /> : null}Konfirmasi quantity</Button> : item.status === "completed" ? "Selesai" : "-"}</td></tr>)}</tbody></table></div></Card>
  </div>;
}
