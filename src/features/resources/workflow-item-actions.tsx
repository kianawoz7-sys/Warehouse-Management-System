"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Row = Record<string, unknown>;
type Location = { value: string; label: string };

export function WorkflowItemActions({ resource, section, row, locations, canManage }: { resource: string; section: string; row: Row; locations: Location[]; canManage: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  const [locationId, setLocationId] = useState(String(row.destination_location_id ?? row.location_id ?? ""));
  const receivingRemaining = Number(row.expected_quantity ?? 0) - Number(row.received_quantity ?? 0) - Number(row.rejected_quantity ?? 0);
  const reserveRemaining = Number(row.requested_quantity ?? 0) - Number(row.reserved_quantity ?? 0);
  const [quantity, setQuantity] = useState(Math.max(0, resource === "receiving" ? receivingRemaining : reserveRemaining));
  if (!canManage) return null;

  async function execute(payload: Row) {
    setPending(true);
    try {
      const body = payload.action === "receive_goods_receipt_item" ? { ...payload, request_id: requestId.current } : payload;
      const response = await fetch("/api/workflows", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json() as { error?: string };
      if (!response.ok) { toast.error(result.error ?? "Workflow belum berhasil diproses."); return; }
      requestId.current = crypto.randomUUID();
      toast.success("Workflow berhasil diproses.");
      router.refresh();
    } catch {
      toast.error("Jaringan bermasalah. Coba lagi dengan aman.");
    } finally {
      setPending(false);
    }
  }

  if (resource === "receiving" && section === "Receipt items" && receivingRemaining > 0) {
    return <div className="mt-2 flex min-w-72 gap-2"><select value={locationId} onChange={(event) => { setLocationId(event.target.value); requestId.current = crypto.randomUUID(); }} className="h-9 min-w-36 rounded border bg-white px-2 text-xs"><option value="">Lokasi tujuan</option>{locations.map((location) => <option key={location.value} value={location.value}>{location.label}</option>)}</select><Input className="h-9 w-24" type="number" min="0.0001" max={receivingRemaining} step="any" value={quantity} onChange={(event) => { setQuantity(Number(event.target.value)); requestId.current = crypto.randomUUID(); }} /><Button size="sm" disabled={pending || !locationId || quantity <= 0} onClick={() => execute({ action: "receive_goods_receipt_item", item_id: row.id, quantity, destination_location_id: locationId })}>{pending ? <Loader2 size={14} className="animate-spin" /> : null}Terima</Button></div>;
  }
  if (resource === "outbound" && section === "Outbound items" && reserveRemaining > 0) {
    return <div className="mt-2 flex min-w-72 gap-2"><select value={locationId} onChange={(event) => setLocationId(event.target.value)} className="h-9 min-w-36 rounded border bg-white px-2 text-xs"><option value="">Lokasi sumber</option>{locations.map((location) => <option key={location.value} value={location.value}>{location.label}</option>)}</select><Input className="h-9 w-24" type="number" min="0.0001" max={reserveRemaining} step="any" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /><Button size="sm" disabled={pending || !locationId || quantity <= 0} onClick={() => execute({ action: "reserve_outbound_stock", item_id: row.id, quantity, location_id: locationId })}>{pending ? <Loader2 size={14} className="animate-spin" /> : null}Reserve</Button></div>;
  }
  if (resource === "outbound" && section === "Inventory reservations" && row.status === "active") {
    return <Button className="mt-2" size="sm" variant="outline" disabled={pending} onClick={() => execute({ action: "finish_inventory_reservation", reservation_id: row.id, consume: false })}>{pending ? <Loader2 size={14} className="animate-spin" /> : null}Release reservation</Button>;
  }
  return null;
}
