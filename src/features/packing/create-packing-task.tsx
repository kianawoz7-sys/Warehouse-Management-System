"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Box, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const optionalNumber = (value: string) => value.trim() === "" ? null : Number(value);

export function CreatePackingTask({ outboundId }: { outboundId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    const response = await fetch(`/api/outbound/${outboundId}/packing`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        package_count: Number(data.get("package_count")),
        weight: optionalNumber(String(data.get("weight") ?? "")),
        length: optionalNumber(String(data.get("length") ?? "")),
        width: optionalNumber(String(data.get("width") ?? "")),
        height: optionalNumber(String(data.get("height") ?? "")),
        courier: String(data.get("courier") ?? ""),
        tracking_number: String(data.get("tracking_number") ?? ""),
        notes: String(data.get("notes") ?? ""),
      }),
    });
    const result = await response.json() as { error?: string };
    setPending(false);
    if (!response.ok) { toast.error(result.error ?? "Packing task belum berhasil dibuat."); return; }
    toast.success("Packing task berhasil dibuat.");
    setOpen(false);
    router.refresh();
  }

  if (!open) return <Button onClick={() => setOpen(true)}><Box size={16} />Buat Packing Task</Button>;
  return <form onSubmit={submit} className="w-full rounded-[6px] border border-[#dfe1e6] bg-[#fafbfc] p-4">
    <div className="mb-4 flex items-center justify-between gap-3"><div><h3 className="font-semibold">Packing task baru</h3><p className="mt-1 text-xs text-[#737987]">Packer otomatis menggunakan user yang sedang login.</p></div><Button type="button" size="icon" variant="ghost" aria-label="Tutup form packing" onClick={() => setOpen(false)}><X size={16} /></Button></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <label className="text-xs font-semibold text-[#626878]">Jumlah paket<Input name="package_count" className="mt-1" type="number" min="1" step="1" defaultValue="1" required /></label>
      <label className="text-xs font-semibold text-[#626878]">Berat<Input name="weight" className="mt-1" type="number" min="0" step="any" placeholder="Opsional" /></label>
      <label className="text-xs font-semibold text-[#626878]">Panjang<Input name="length" className="mt-1" type="number" min="0" step="any" placeholder="Opsional" /></label>
      <label className="text-xs font-semibold text-[#626878]">Lebar<Input name="width" className="mt-1" type="number" min="0" step="any" placeholder="Opsional" /></label>
      <label className="text-xs font-semibold text-[#626878]">Tinggi<Input name="height" className="mt-1" type="number" min="0" step="any" placeholder="Opsional" /></label>
      <label className="text-xs font-semibold text-[#626878] sm:col-span-2">Kurir<Input name="courier" className="mt-1" placeholder="Opsional" /></label>
      <label className="text-xs font-semibold text-[#626878] sm:col-span-2">Nomor resi<Input name="tracking_number" className="mt-1" placeholder="Opsional" /></label>
      <label className="text-xs font-semibold text-[#626878] sm:col-span-2 lg:col-span-5">Catatan<textarea name="notes" className="mt-1 min-h-20 w-full rounded-[5px] border border-[#c9ccd4] bg-white px-3 py-2 text-sm" placeholder="Opsional" /></label>
    </div>
    <div className="mt-4 flex justify-end"><Button type="submit" disabled={pending}>{pending ? <Loader2 size={16} className="animate-spin" /> : <Box size={16} />}Simpan Packing Task</Button></div>
  </form>;
}
