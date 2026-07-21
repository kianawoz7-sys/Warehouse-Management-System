import Link from "next/link";
import { Building2, Mail, Phone, ShieldCheck, UserRound } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import type { UserAdminDetail } from "./admin-data";
import { UserAdminEditor } from "./user-admin-editor";

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "US";
}

export function UserDetail({ user, canManage, isSelf }: { user: UserAdminDetail; canManage: boolean; isSelf: boolean }) {
  return <>
    <PageHeader eyebrow="User management" title={user.fullName} description="Profile, role, permission, dan akses warehouse pengguna." />
    <div className="space-y-4">
      <Card><CardContent className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="grid size-20 shrink-0 place-items-center rounded-full bg-[#dce8ff] bg-cover bg-center text-xl font-bold text-[#0c56c9]" style={user.avatarUrl ? { backgroundImage: `url(${JSON.stringify(user.avatarUrl).slice(1, -1)})` } : undefined}>{user.avatarUrl ? <span className="sr-only">Avatar {user.fullName}</span> : initials(user.fullName)}</div>
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-bold">{user.fullName}</h2><StatusBadge status={user.isActive ? "Active" : "Inactive"} /></div><p className="mt-2 flex items-center gap-2 text-sm text-[#626878]"><Mail size={15} />{user.email}</p>{user.phone ? <p className="mt-1 flex items-center gap-2 text-sm text-[#626878]"><Phone size={15} />{user.phone}</p> : null}</div>
        <div className="grid gap-1 text-sm sm:text-right"><span className="text-xs text-[#737987]">Last sign in</span><span className="font-semibold">{user.lastSignInAt ? formatDate(user.lastSignInAt, true) : "Belum tersedia"}</span></div>
      </CardContent></Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card><CardHeader><h2 className="flex items-center gap-2 font-bold"><ShieldCheck size={18} />Role assignment</h2><p className="mt-1 text-xs text-[#737987]">{user.roles.length} role aktif</p></CardHeader><CardContent className="space-y-2">{user.roles.length ? user.roles.map((role) => <Link key={role.id} href={`/roles/${role.id}`} className="flex items-center justify-between rounded-[6px] border border-[#e1e3e7] p-3 hover:bg-[#f8f9fb]"><span><span className="block text-sm font-semibold">{role.name}</span><span className="technical-number text-xs text-[#737987]">{role.code}</span></span><StatusBadge status={role.isSystem ? "Built-in" : "Custom"} /></Link>) : <p className="py-8 text-center text-sm text-[#737987]">Belum ada role assignment.</p>}</CardContent></Card>
        <Card><CardHeader><h2 className="flex items-center gap-2 font-bold"><Building2 size={18} />Warehouse assignment</h2><p className="mt-1 text-xs text-[#737987]">{user.warehouses.length} warehouse dapat diakses</p></CardHeader><CardContent className="space-y-2">{user.warehouses.length ? user.warehouses.map((warehouse) => <Link key={warehouse.id} href={`/warehouses/${warehouse.id}`} className="flex items-center justify-between rounded-[6px] border border-[#e1e3e7] p-3 hover:bg-[#f8f9fb]"><span><span className="block text-sm font-semibold">{warehouse.code} · {warehouse.name}</span><span className="text-xs capitalize text-[#737987]">{warehouse.status}</span></span></Link>) : <p className="py-8 text-center text-sm text-[#737987]">Tidak ada warehouse assignment.</p>}</CardContent></Card>
      </div>

      <Card><CardHeader><h2 className="flex items-center gap-2 font-bold"><UserRound size={18} />Permission summary</h2><p className="mt-1 text-xs text-[#737987]">Gabungan permission dari seluruh role user.</p></CardHeader><CardContent>{user.permissions.length ? <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{user.permissions.map((permission) => <div key={permission.code} className="rounded-[6px] border border-[#e1e3e7] p-3"><p className="technical-number text-xs font-semibold text-[#202329]">{permission.code}</p><p className="mt-1 text-xs leading-5 text-[#737987]">{permission.description || permission.name}</p></div>)}</div> : <p className="py-8 text-center text-sm text-[#737987]">User belum memiliki permission.</p>}</CardContent></Card>

      <Card><CardHeader><h2 className="font-bold">Metadata profile</h2></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2"><div><p className="text-xs font-semibold text-[#737987]">Created at</p><p className="mt-1 text-sm font-medium">{formatDate(user.createdAt, true)}</p></div><div><p className="text-xs font-semibold text-[#737987]">Updated at</p><p className="mt-1 text-sm font-medium">{formatDate(user.updatedAt, true)}</p></div></CardContent></Card>

      {canManage ? <UserAdminEditor userId={user.id} initial={{ fullName: user.fullName, phone: user.phone, avatarUrl: user.avatarUrl, isActive: user.isActive, roleIds: user.roles.map((role) => role.id), warehouseIds: user.warehouses.map((warehouse) => warehouse.id) }} roles={user.roleOptions} warehouses={user.warehouseOptions} isSelf={isSelf} /> : null}
    </div>
  </>;
}
