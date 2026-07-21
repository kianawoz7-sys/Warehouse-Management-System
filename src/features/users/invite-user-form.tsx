"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, MailPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

const schema = z.object({
  email: z.email("Email tidak valid."),
  full_name: z.string().trim().min(2, "Nama wajib diisi."),
  phone: z.string().trim().max(30).optional(),
  role_code: z.string().min(1, "Pilih role."),
  warehouse_ids: z.array(z.string().uuid()).max(50),
});

type Values = z.infer<typeof schema>;
type Option = { value: string; label: string };

export function InviteUserForm({ roles, warehouses, serviceAvailable }: { roles: Option[]; warehouses: Option[]; serviceAvailable: boolean }) {
  const [result, setResult] = useState("");
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: "", full_name: "", phone: "", role_code: "", warehouse_ids: [] } });

  async function submit(values: Values) {
    setResult("");
    try {
      const response = await fetch("/api/admin/users/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        const message = payload.error ?? "Undangan belum berhasil dibuat.";
        setResult(message);
        toast.error(message);
        return;
      }
      toast.success("Undangan user berhasil dibuat.");
      setResult(payload.message ?? "Undangan dikirim ke email pengguna.");
      form.reset();
    } catch {
      const message = "Koneksi ke server terputus. Silakan coba lagi.";
      setResult(message);
      toast.error(message);
    }
  }

  return <Card>
    <CardHeader>
      <h2 className="flex items-center gap-2 font-bold"><MailPlus size={18} />Undang pengguna</h2>
      <p className="mt-1 text-xs text-[#737987]">Supabase Authentication akan mengirim email undangan. StockFlow tidak pernah meminta atau menyimpan password user.</p>
    </CardHeader>
    <CardContent>
      {!serviceAvailable ? <div className="rounded-[6px] border border-[#f1d49d] bg-[#fff9ed] p-4 text-sm leading-6 text-[#704000]">
        <p className="font-semibold">Layanan undangan Auth belum tersedia.</p>
        <p className="mt-1">Buat user melalui Supabase Authentication, lalu kembali ke halaman ini untuk mengatur profile, role, dan warehouse.</p>
      </div> : <form className="grid gap-4 md:grid-cols-2" onSubmit={form.handleSubmit(submit)}>
        <div><label className="mb-1 block text-sm font-semibold">Email *</label><Input type="email" autoComplete="email" {...form.register("email")} />{form.formState.errors.email ? <p className="mt-1 text-xs text-[#c5181e]">{form.formState.errors.email.message}</p> : null}</div>
        <div><label className="mb-1 block text-sm font-semibold">Nama lengkap *</label><Input autoComplete="name" {...form.register("full_name")} />{form.formState.errors.full_name ? <p className="mt-1 text-xs text-[#c5181e]">{form.formState.errors.full_name.message}</p> : null}</div>
        <div><label className="mb-1 block text-sm font-semibold">Telepon</label><Input autoComplete="tel" {...form.register("phone")} /></div>
        <div><label className="mb-1 block text-sm font-semibold">Role *</label><select className="h-10 w-full rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm" {...form.register("role_code")}><option value="">Pilih role</option>{roles.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{form.formState.errors.role_code ? <p className="mt-1 text-xs text-[#c5181e]">{form.formState.errors.role_code.message}</p> : null}</div>
        <div className="md:col-span-2"><p className="mb-2 text-sm font-semibold">Warehouse assignment</p><div className="grid gap-2 sm:grid-cols-2">{warehouses.map((option) => <label key={option.value} className="flex items-center gap-2 rounded-[5px] border border-[#e1e3e7] p-2 text-sm"><input type="checkbox" value={option.value} className="size-4 accent-[#1060ff]" {...form.register("warehouse_ids")} />{option.label}</label>)}</div></div>
        {result ? <p className="md:col-span-2 rounded bg-[#f4f5f7] p-3 text-sm" role="status">{result}</p> : null}
        <div className="md:col-span-2 flex justify-end"><Button disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? <><Loader2 size={15} className="animate-spin" />Mengirim...</> : "Kirim Undangan"}</Button></div>
      </form>}
    </CardContent>
  </Card>;
}
