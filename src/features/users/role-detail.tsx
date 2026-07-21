import Link from "next/link";
import { Pencil, ShieldCheck, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import type { RoleAdminDetail } from "./admin-data";
import { PermissionMatrix } from "./permission-matrix";

export function RoleDetail({ role, canManage }: { role: RoleAdminDetail; canManage: boolean }) {
  return <>
    <PageHeader eyebrow="Role management" title={role.name} description="Permission matrix dan daftar user yang menggunakan role ini." actions={canManage && !role.isSystem ? <Button asChild variant="outline"><Link href={`/roles/${role.id}?edit=1`}><Pencil size={15} />Edit role</Link></Button> : undefined} />
    <div className="space-y-4">
      <Card><CardContent className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <div><p className="text-xs font-semibold text-[#737987]">Code</p><p className="technical-number mt-1 text-sm font-bold">{role.code}</p></div>
        <div><p className="text-xs font-semibold text-[#737987]">Built-in status</p><div className="mt-1"><StatusBadge status={role.isSystem ? "Built-in" : "Custom"} /></div></div>
        <div><p className="text-xs font-semibold text-[#737987]">Jumlah user</p><p className="technical-number mt-1 text-sm font-bold">{role.users.length}</p></div>
        <div><p className="text-xs font-semibold text-[#737987]">Updated at</p><p className="mt-1 text-sm font-medium">{formatDate(role.updatedAt, true)}</p></div>
        <div className="sm:col-span-2 xl:col-span-4"><p className="text-xs font-semibold text-[#737987]">Description</p><p className="mt-1 text-sm leading-6">{role.description || "Tidak ada deskripsi."}</p></div>
      </CardContent></Card>

      <PermissionMatrix roleId={role.id} permissions={role.permissions} canEdit={canManage} protectedRole={role.isSystem} />

      <Card><CardHeader><h2 className="flex items-center gap-2 font-bold"><UsersRound size={18} />User dengan role ini</h2><p className="mt-1 text-xs text-[#737987]">{role.users.length} user assignment</p></CardHeader><div className="overflow-x-auto">{role.users.length ? <table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-[#fafafa] text-xs text-[#626878]"><tr><th className="border-b border-[#e6e8ec] px-4 py-3">Nama lengkap</th><th className="border-b border-[#e6e8ec] px-4 py-3">Email</th><th className="border-b border-[#e6e8ec] px-4 py-3">Status</th><th className="border-b border-[#e6e8ec] px-4 py-3">Action</th></tr></thead><tbody>{role.users.map((user) => <tr key={user.id} className="border-b border-[#eceef2] last:border-0"><td className="px-4 py-3 font-semibold">{user.fullName}</td><td className="px-4 py-3 text-[#626878]">{user.email}</td><td className="px-4 py-3"><StatusBadge status={user.isActive ? "Active" : "Inactive"} /></td><td className="px-4 py-3"><Link href={`/users/${user.id}`} className="font-semibold text-[#1060ff] hover:underline">Lihat user</Link></td></tr>)}</tbody></table> : <div className="px-5 py-14 text-center"><ShieldCheck className="mx-auto text-[#858b98]" size={28} /><p className="mt-3 text-sm font-semibold">Belum ada user</p><p className="mt-1 text-xs text-[#737987]">Role ini belum diberikan kepada user mana pun.</p></div>}</div></Card>
    </div>
  </>;
}
