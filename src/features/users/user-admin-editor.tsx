"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { UserRoleOption, UserWarehouseOption } from "./admin-data";

function sorted(values: Set<string> | string[]) {
  return [...values].sort().join(",");
}

export function UserAdminEditor({ userId, initial, roles, warehouses, isSelf }: {
  userId: string;
  initial: { fullName: string; phone: string; avatarUrl: string; isActive: boolean; roleIds: string[]; warehouseIds: string[] };
  roles: UserRoleOption[];
  warehouses: UserWarehouseOption[];
  isSelf: boolean;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initial.fullName);
  const [phone, setPhone] = useState(initial.phone);
  const [avatarUrl, setAvatarUrl] = useState(initial.avatarUrl);
  const [isActive, setIsActive] = useState(initial.isActive);
  const [roleIds, setRoleIds] = useState(() => new Set(initial.roleIds));
  const [warehouseIds, setWarehouseIds] = useState(() => new Set(initial.warehouseIds));
  const [pending, setPending] = useState(false);
  const changed = useMemo(() => fullName.trim() !== initial.fullName || phone.trim() !== initial.phone || avatarUrl.trim() !== initial.avatarUrl || isActive !== initial.isActive || sorted(roleIds) !== sorted(initial.roleIds) || sorted(warehouseIds) !== sorted(initial.warehouseIds), [avatarUrl, fullName, initial, isActive, phone, roleIds, warehouseIds]);

  function toggle(setter: Dispatch<SetStateAction<Set<string>>>, id: string, checked: boolean) {
    setter((current) => {
      const next = new Set(current);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  }

  async function save() {
    if (!fullName.trim()) { toast.error("Nama lengkap wajib diisi."); return; }
    if (!roleIds.size) { toast.error("Pilih minimal satu role."); return; }
    const accessChanged = isActive !== initial.isActive || sorted(roleIds) !== sorted(initial.roleIds) || sorted(warehouseIds) !== sorted(initial.warehouseIds);
    if (accessChanged && !window.confirm("Perubahan status, role, atau warehouse access dapat memengaruhi akses user. Lanjutkan?")) return;
    setPending(true);
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: fullName, phone, avatar_url: avatarUrl, is_active: isActive, role_ids: [...roleIds], warehouse_ids: [...warehouseIds] }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) { toast.error(payload.error ?? "Perubahan user belum tersimpan."); return; }
      toast.success("Profile, role, dan warehouse access berhasil diperbarui.");
      router.refresh();
    } catch {
      toast.error("Koneksi ke server terputus. Silakan coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return <Card><CardHeader><h2 className="font-bold">Edit profile dan akses</h2><p className="mt-1 text-xs text-[#737987]">Email Auth tidak diubah dari form ini. Kelola perubahan email melalui alur Authentication yang terverifikasi.</p></CardHeader><CardContent className="space-y-5">
    <div className="grid gap-4 md:grid-cols-2">
      <div><label className="mb-1 block text-sm font-semibold">Nama lengkap *</label><Input value={fullName} onChange={(event) => setFullName(event.target.value)} maxLength={100} /></div>
      <div><label className="mb-1 block text-sm font-semibold">Telepon</label><Input value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={30} /></div>
      <div className="md:col-span-2"><label className="mb-1 block text-sm font-semibold">Avatar URL</label><Input type="url" value={avatarUrl} onChange={(event) => setAvatarUrl(event.target.value)} placeholder="https://…" /><p className="mt-1 text-xs text-[#737987]">Kosongkan untuk menggunakan initial nama.</p></div>
      <label className="flex items-center gap-3 rounded-[6px] border border-[#e1e3e7] p-3 text-sm"><input type="checkbox" checked={isActive} disabled={isSelf} onChange={(event) => setIsActive(event.target.checked)} className="size-4 accent-[#1060ff]" /><span><span className="block font-semibold">User aktif</span><span className="text-xs text-[#737987]">{isSelf ? "Akun yang sedang digunakan tidak dapat dinonaktifkan." : "User inactive tidak dapat membuka aplikasi."}</span></span></label>
    </div>
    <div><h3 className="text-sm font-bold">Role assignment</h3><p className="mt-1 text-xs text-[#737987]">Satu user dapat memiliki beberapa role dari organization ini.</p><div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{roles.map((role) => <label key={role.id} className="flex items-start gap-3 rounded-[6px] border border-[#e1e3e7] p-3 text-sm"><input type="checkbox" checked={roleIds.has(role.id)} onChange={(event) => toggle(setRoleIds, role.id, event.target.checked)} className="mt-0.5 size-4 accent-[#1060ff]" /><span><span className="block font-semibold">{role.name}</span><span className="technical-number text-xs text-[#737987]">{role.code}</span></span></label>)}</div></div>
    <div><h3 className="text-sm font-bold">Warehouse assignment</h3><p className="mt-1 text-xs text-[#737987]">Assignment dibatasi pada warehouse milik organization aktif.</p><div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{warehouses.map((warehouse) => <label key={warehouse.id} className="flex items-start gap-3 rounded-[6px] border border-[#e1e3e7] p-3 text-sm"><input type="checkbox" checked={warehouseIds.has(warehouse.id)} onChange={(event) => toggle(setWarehouseIds, warehouse.id, event.target.checked)} className="mt-0.5 size-4 accent-[#1060ff]" /><span><span className="block font-semibold">{warehouse.code} · {warehouse.name}</span><span className="text-xs capitalize text-[#737987]">{warehouse.status}</span></span></label>)}</div></div>
    <div className="flex justify-end"><Button disabled={pending || !changed} onClick={save}>{pending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}Simpan perubahan</Button></div>
  </CardContent></Card>;
}
