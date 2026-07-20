"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronRight, Loader2, MapPin, Plus } from "lucide-react";
import { z } from "zod";
import { toast } from "sonner";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";

type Location = {
  id: string; parent_id: string | null; code: string; name: string;
  location_type: string; status: string; can_store_stock: boolean;
};
const schema = z.object({
  code: z.string().trim().min(2, "Kode minimal 2 karakter.").max(50),
  name: z.string().trim().min(2, "Nama wajib diisi.").max(100),
  parent_id: z.string().optional(), location_type: z.string().min(1),
  capacity: z.number().min(0).optional(), can_store_stock: z.boolean(),
});
type Values = z.infer<typeof schema>;

function TreeBranch({ location, all, depth = 0, canManage, pendingId, onEnableStorage }: { location: Location; all: Location[]; depth?: number; canManage: boolean; pendingId: string; onEnableStorage: (location: Location) => void }) {
  const children = all.filter((item) => item.parent_id === location.id);
  return <div><div className="flex items-center gap-2 border-b border-[#eceef2] py-2.5 pr-3" style={{ paddingLeft: `${12 + depth * 24}px` }}>{children.length ? <ChevronRight size={14} className="text-[#737987]" /> : <span className="w-3.5" />}<MapPin size={15} className="text-[#1060ff]" /><span className="technical-number text-xs font-semibold">{location.code}</span><span className="min-w-0 flex-1 truncate text-sm">{location.name}</span><span className="hidden text-xs text-[#737987] sm:block">{location.location_type}</span>{location.location_type === "storage" ? location.can_store_stock ? <StatusBadge status="STORAGE ACTIVE" /> : canManage ? <Button type="button" size="sm" variant="outline" disabled={Boolean(pendingId)} aria-label={`Aktifkan penyimpanan ${location.code}`} onClick={() => onEnableStorage(location)}>{pendingId === location.id ? <Loader2 size={13} className="animate-spin" /> : null}Aktifkan storage</Button> : <StatusBadge status="STORAGE OFF" /> : null}<StatusBadge status={location.status} /></div>{children.map((child) => <TreeBranch key={child.id} location={child} all={all} depth={depth + 1} canManage={canManage} pendingId={pendingId} onEnableStorage={onEnableStorage} />)}</div>;
}

export function LocationManager({ warehouseId, initialLocations, canManage }: { warehouseId: string; initialLocations: Location[]; canManage: boolean }) {
  const [locations, setLocations] = useState(initialLocations);
  const [formError, setFormError] = useState("");
  const [pendingId, setPendingId] = useState("");
  const roots = useMemo(() => locations.filter((item) => !item.parent_id || !locations.some((candidate) => candidate.id === item.parent_id)), [locations]);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { code: "", name: "", parent_id: "", location_type: "storage", capacity: 0, can_store_stock: true } });
  async function submit(values: Values) {
    setFormError("");
    const response = await fetch("/api/warehouse-locations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, warehouse_id: warehouseId }) });
    const result = (await response.json()) as { error?: string; location?: Location };
    if (!response.ok || !result.location) { setFormError(result.error ?? "Lokasi belum tersimpan."); return; }
    setLocations((current) => [...current, result.location!]); form.reset(); toast.success("Lokasi berhasil ditambahkan.");
  }
  async function enableStorage(location: Location) {
    setPendingId(location.id);
    const response = await fetch("/api/warehouse-locations", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: location.id, can_store_stock: true }) });
    const result = await response.json() as { error?: string; location?: Location };
    setPendingId("");
    if (!response.ok || !result.location) { toast.error(result.error ?? "Lokasi belum diperbarui."); return; }
    setLocations((current) => current.map((item) => item.id === location.id ? result.location! : item));
    toast.success(`${location.code} sekarang dapat menyimpan inventory.`);
  }
  return <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(340px,.6fr)]">
    <Card><CardHeader><h2 className="font-bold">Location hierarchy</h2><p className="mt-1 text-xs text-[#737987]">Zone, rack, bin, dan area operasional dalam struktur parent-child.</p></CardHeader><CardContent className="p-0">{roots.length ? roots.map((location) => <TreeBranch key={location.id} location={location} all={locations} canManage={canManage} pendingId={pendingId} onEnableStorage={enableStorage} />) : <div className="py-16 text-center text-sm text-[#737987]">Belum ada lokasi pada warehouse ini.</div>}</CardContent></Card>
    {canManage ? <Card><CardHeader><h2 className="flex items-center gap-2 font-bold"><Plus size={17} />Tambah lokasi</h2></CardHeader><CardContent><form className="space-y-4" onSubmit={form.handleSubmit(submit)}>
      {formError ? <p className="rounded bg-[#fff5f5] p-2 text-sm text-[#a51419]">{formError}</p> : null}
      <div><label className="mb-1 block text-sm font-semibold">Kode *</label><Input placeholder="JKT-A-01-03" {...form.register("code")} />{form.formState.errors.code ? <p className="mt-1 text-xs text-[#c5181e]">{form.formState.errors.code.message}</p> : null}</div>
      <div><label className="mb-1 block text-sm font-semibold">Nama *</label><Input placeholder="Bin 03" {...form.register("name")} /></div>
      <div><label className="mb-1 block text-sm font-semibold">Parent</label><select className="h-10 w-full rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm" {...form.register("parent_id")}><option value="">Root warehouse</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.code} · {location.name}</option>)}</select></div>
      <div><label className="mb-1 block text-sm font-semibold">Tipe</label><select className="h-10 w-full rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm" {...form.register("location_type")}>{["receiving", "storage", "picking", "packing", "shipping", "damaged", "quarantine", "return"].map((type) => <option key={type} value={type}>{type.toUpperCase()}</option>)}</select></div>
      <div><label className="mb-1 block text-sm font-semibold">Kapasitas</label><Input type="number" min="0" {...form.register("capacity", { valueAsNumber: true })} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[#1060ff]" {...form.register("can_store_stock")} />Dapat menyimpan inventory</label>
      <Button className="w-full" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? <><Loader2 size={15} className="animate-spin" />Menyimpan…</> : "Tambah lokasi"}</Button>
    </form></CardContent></Card> : null}
  </div>;
}
