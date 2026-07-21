"use client";

import { useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type PermissionOption = { id: string; code: string; description: string; assigned: boolean };

const permissionGroups = [
  { title: "Master Data", prefixes: ["warehouse.", "product.", "supplier."] },
  { title: "Inventory Operations", prefixes: ["inventory.", "receiving.", "outbound.", "picking.", "packing.", "transfer.", "stock_opname."] },
  { title: "Administration", prefixes: ["approval.", "user.", "report.", "audit_log.", "settings."] },
];

function groupPermissions(permissions: PermissionOption[]) {
  const used = new Set<string>();
  const groups = permissionGroups.map((group) => ({
    title: group.title,
    permissions: permissions.filter((permission) => {
      const matches = group.prefixes.some((prefix) => permission.code.startsWith(prefix));
      if (matches) used.add(permission.id);
      return matches;
    }),
  })).filter((group) => group.permissions.length);
  const remaining = permissions.filter((permission) => !used.has(permission.id));
  if (remaining.length) groups.push({ title: "Lainnya", permissions: remaining });
  return groups;
}

export function PermissionMatrix({ roleId, permissions, canEdit, protectedRole }: { roleId: string; permissions: PermissionOption[]; canEdit: boolean; protectedRole: boolean }) {
  const [selected, setSelected] = useState(() => new Set(permissions.filter((item) => item.assigned).map((item) => item.id)));
  const [pending, setPending] = useState(false);
  const groups = groupPermissions(permissions);
  async function save() {
    if (!window.confirm("Perubahan permission akan langsung memengaruhi menu dan tindakan seluruh user pada role ini. Lanjutkan?")) return;
    setPending(true);
    try {
      const response = await fetch(`/api/roles/${roleId}/permissions`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ permission_codes: [...selected] }) });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) { toast.error(payload.error ?? "Permission belum tersimpan."); return; }
      toast.success("Permission matrix berhasil diperbarui.");
    } catch {
      toast.error("Koneksi ke server terputus. Silakan coba lagi.");
    } finally {
      setPending(false);
    }
  }
  return <Card><CardHeader className="flex flex-row items-center justify-between gap-4"><div><h2 className="font-bold">Permission matrix</h2><p className="mt-1 text-xs text-[#737987]">Permission dikelompokkan berdasarkan area kerja dan berlaku untuk seluruh user pada role ini.</p></div>{canEdit && !protectedRole ? <Button size="sm" onClick={save} disabled={pending}>{pending ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}Simpan</Button> : null}</CardHeader><CardContent>{protectedRole ? <p className="mb-4 rounded-[5px] border border-[#d9e2f5] bg-[#f4f7fd] p-3 text-xs text-[#3f526f]">Built-in role dapat dilihat tetapi dilindungi oleh aturan database dan tidak dapat diubah.</p> : null}<div className="space-y-6">{groups.map((group) => <section key={group.title}><h3 className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-[#626878]">{group.title}</h3><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{group.permissions.map((permission) => <label key={permission.id} className="flex items-start gap-3 rounded-[5px] border border-[#e1e3e7] p-3"><input type="checkbox" checked={selected.has(permission.id)} disabled={!canEdit || protectedRole} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(permission.id); else next.delete(permission.id); return next; })} className="mt-0.5 size-4 accent-[#1060ff]" /><span><span className="technical-number block text-xs font-semibold">{permission.code}</span><span className="mt-1 block text-xs leading-5 text-[#737987]">{permission.description || "Permission operasional"}</span></span></label>)}</div></section>)}</div></CardContent></Card>;
}
