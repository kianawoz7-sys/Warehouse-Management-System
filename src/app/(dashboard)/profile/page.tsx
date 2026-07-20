import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { requireAccess } from "@/lib/auth/access";

export default async function ProfilePage() {
  const access = await requireAccess();
  return <><PageHeader eyebrow="My account" title="Profile" description="Identitas, organisasi, role, dan cakupan warehouse dari session aktif." /><Card><CardHeader className="flex flex-row items-center gap-4"><span className="grid size-14 place-items-center rounded-full bg-[#dce8ff] text-lg font-bold text-[#0c56c9]">{access.fullName.slice(0, 2).toUpperCase()}</span><div><h2 className="font-bold">{access.fullName}</h2><p className="text-sm text-[#626878]">{access.email}</p></div></CardHeader><CardContent className="grid gap-5 sm:grid-cols-2"><div><p className="text-xs font-semibold uppercase text-[#737987]">Organization</p><p className="mt-1 text-sm font-semibold">{access.organizationName}</p></div><div><p className="text-xs font-semibold uppercase text-[#737987]">Account</p><div className="mt-1"><StatusBadge status={access.isActive ? "Active" : "Inactive"} /></div></div><div><p className="text-xs font-semibold uppercase text-[#737987]">Roles</p><p className="mt-1 text-sm font-semibold">{access.roleNames.join(", ")}</p></div><div><p className="text-xs font-semibold uppercase text-[#737987]">Warehouse access</p><p className="technical-number mt-1 text-sm">{access.isSuperAdmin ? "All warehouses" : `${access.warehouseIds.length} assigned`}</p></div></CardContent></Card></>;
}
