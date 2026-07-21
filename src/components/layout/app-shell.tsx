"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  ArchiveRestore, BarChart3, Bell, Boxes, Building2, CheckCheck, ChevronDown, ClipboardCheck,
  FileClock, LayoutDashboard, Menu, Package, PackageCheck, PackageOpen, Ruler, Search, Settings, ShieldCheck,
  ShoppingCart, SlidersHorizontal, Truck, Users, Warehouse, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { AccessContext } from "@/lib/auth/permissions";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";

type WarehouseOption = { id: string; name: string; code: string };
type NotificationItem = { id: string; title: string; message: string; reference_url?: string | null };
type NavigationItem = { href: string; label: string; icon: LucideIcon; permission?: string };
type NavigationGroup = { label: string; items: NavigationItem[] };

const navigationGroups: NavigationGroup[] = [
  { label: "Overview", items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  { label: "Master data", items: [
    { href: "/warehouses", label: "Warehouses", icon: Warehouse, permission: PERMISSIONS.warehouseView },
    { href: "/products", label: "Products", icon: Package, permission: PERMISSIONS.productView },
    { href: "/categories", label: "Categories", icon: Boxes, permission: PERMISSIONS.productView },
    { href: "/units", label: "Units / Satuan", icon: Ruler, permission: PERMISSIONS.productView },
    { href: "/suppliers", label: "Suppliers", icon: Truck, permission: PERMISSIONS.supplierView },
  ] },
  { label: "Operations", items: [
    { href: "/inventory", label: "Inventory", icon: ArchiveRestore, permission: PERMISSIONS.inventoryView },
    { href: "/receiving", label: "Receiving", icon: PackageOpen, permission: PERMISSIONS.receivingView },
    { href: "/outbound", label: "Outbound", icon: ShoppingCart, permission: PERMISSIONS.outboundView },
    { href: "/picking", label: "Picking", icon: ClipboardCheck, permission: PERMISSIONS.pickingView },
    { href: "/packing", label: "Packing", icon: PackageCheck, permission: PERMISSIONS.packingView },
    { href: "/transfers", label: "Transfers", icon: Building2, permission: PERMISSIONS.transferView },
    { href: "/stock-adjustments", label: "Adjustments", icon: SlidersHorizontal, permission: PERMISSIONS.inventoryView },
    { href: "/stock-opname", label: "Stock Opname", icon: CheckCheck, permission: PERMISSIONS.opnameView },
    { href: "/approvals", label: "Approvals", icon: ShieldCheck, permission: PERMISSIONS.approvalView },
  ] },
  { label: "Administration", items: [
    { href: "/reports", label: "Reports", icon: BarChart3, permission: PERMISSIONS.reportView },
    { href: "/audit-logs", label: "Audit Logs", icon: FileClock, permission: PERMISSIONS.auditView },
    { href: "/users", label: "Users", icon: Users, permission: PERMISSIONS.userView },
    { href: "/roles", label: "Roles", icon: ShieldCheck, permission: PERMISSIONS.userView },
    { href: "/settings", label: "Settings", icon: Settings, permission: PERMISSIONS.settingsManage },
  ] },
];

function SidebarContent({ access, onNavigate }: { access: AccessContext; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col bg-[#111318] text-white">
      <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <span className="grid size-8 place-items-center rounded-[5px] bg-[#1060ff]"><PackageCheck size={19} /></span>
        <div><p className="text-sm font-bold leading-4">StockFlow</p><p className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-[#858b98]">Warehouse OS</p></div>
      </div>
      <nav className="flex-1 overflow-y-auto p-3" aria-label="Navigasi utama">
        {navigationGroups.map((group) => {
          const visibleItems = group.items.filter((item) => hasPermission(access, item.permission));
          if (!visibleItems.length) return null;
          return <div key={group.label} className="mb-5 last:mb-0"><p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6f7582]">{group.label}</p><div className="space-y-0.5">{visibleItems.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return <Link key={item.href} href={item.href} onClick={onNavigate} className={cn("relative flex items-center gap-3 rounded-[5px] px-3 py-2 text-sm text-[#b9bdc8] transition hover:bg-white/7 hover:text-white", active && "bg-white/10 font-semibold text-white before:absolute before:-left-3 before:h-5 before:w-[3px] before:bg-[#1060ff]")}><Icon size={17} />{item.label}</Link>;
          })}</div></div>;
        })}
      </nav>
      <div className="border-t border-white/10 px-5 py-3 text-[11px] text-[#737987]">v1.0 · Production workspace</div>
    </div>
  );
}

export function AppShell({ access, warehouses, unreadCount, notifications, children }: { access: AccessContext; warehouses: WarehouseOption[]; unreadCount: number; notifications: NotificationItem[]; children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const warehouse = searchParams.get("warehouse") || "all";
  const crumbs = pathname.split("/").filter(Boolean);
  function selectWarehouse(value: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (value === "all") next.delete("warehouse");
    else next.set("warehouse", value);
    next.delete("page");
    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }
  return (
    <div className="min-h-[100dvh] bg-[#f7f8fa] lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-100 hidden w-64 lg:block"><SidebarContent access={access} /></aside>
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-200 bg-black/45 lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-300 w-[min(86vw,320px)] outline-none lg:hidden">
            <Dialog.Title className="sr-only">Navigasi</Dialog.Title>
            <SidebarContent access={access} onNavigate={() => setMobileOpen(false)} />
            <Dialog.Close className="absolute right-3 top-3 grid size-9 place-items-center rounded text-white hover:bg-white/10" aria-label="Tutup navigasi"><X size={19} /></Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <header className="sticky top-0 z-100 border-b border-[#dfe1e6] bg-white/95 backdrop-blur">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <button className="grid size-9 place-items-center rounded-[5px] border border-[#d8dbe2] lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Buka navigasi"><Menu size={19} /></button>
          <form action="/search" className="relative hidden max-w-md flex-1 md:block"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737987]" size={16} /><input name="q" aria-label="Pencarian global" placeholder="Cari SKU, dokumen, supplier, lokasi…" className="h-9 w-full rounded-[5px] border border-[#d8dbe2] bg-[#fafafa] pl-9 pr-3 text-sm outline-none focus:border-[#1060ff] focus:bg-white" /></form>
          <div className="ml-auto flex items-center gap-2">
            <label className="hidden items-center gap-2 text-xs text-[#626878] sm:flex"><span>Warehouse</span><select value={warehouse} onChange={(event) => selectWarehouse(event.target.value)} className="h-9 max-w-44 rounded-[5px] border border-[#d8dbe2] bg-white px-2 text-sm text-[#202329]"><option value="all">Semua warehouse</option>{warehouses.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger className="relative grid size-9 place-items-center rounded-[5px] border border-[#d8dbe2] hover:bg-[#f5f6f8]" aria-label="Notifikasi"><Bell size={17} />{unreadCount ? <span className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-[#e52228] px-1 text-[9px] font-bold text-white">{unreadCount > 9 ? "9+" : unreadCount}</span> : null}</DropdownMenu.Trigger>
              <DropdownMenu.Portal><DropdownMenu.Content align="end" className="z-300 mt-2 w-[min(92vw,360px)] rounded-[6px] border border-[#dfe1e6] bg-white p-1 shadow-xl">
                <div className="flex items-center justify-between border-b border-[#eceef2] px-3 py-2"><p className="text-sm font-bold">Notifikasi</p><Link href="/notifications" className="text-xs font-semibold text-[#1060ff]">Lihat semua</Link></div>
                {notifications.length ? notifications.map((item) => <DropdownMenu.Item key={item.id} asChild><Link href={item.reference_url || "/notifications"} className="block rounded-[5px] px-3 py-2.5 outline-none hover:bg-[#f5f7fa]"><p className="text-sm font-semibold">{item.title}</p><p className="mt-1 line-clamp-2 text-xs leading-5 text-[#626878]">{item.message}</p></Link></DropdownMenu.Item>) : <p className="px-3 py-7 text-center text-sm text-[#737987]">Tidak ada notifikasi baru.</p>}
              </DropdownMenu.Content></DropdownMenu.Portal>
            </DropdownMenu.Root>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger className="flex h-9 items-center gap-2 rounded-[5px] px-1.5 hover:bg-[#f1f3f6]"><span className="grid size-7 place-items-center rounded-full bg-[#dce8ff] text-xs font-bold text-[#0c56c9]">{access.fullName.slice(0, 2).toUpperCase()}</span><span className="hidden max-w-32 truncate text-sm font-semibold md:block">{access.fullName}</span><ChevronDown size={14} className="text-[#737987]" /></DropdownMenu.Trigger>
              <DropdownMenu.Portal><DropdownMenu.Content align="end" className="z-300 mt-2 w-56 rounded-[6px] border border-[#dfe1e6] bg-white p-1 shadow-xl">
                <div className="border-b border-[#eceef2] px-3 py-2"><p className="truncate text-sm font-semibold">{access.fullName}</p><p className="truncate text-xs text-[#737987]">{access.email}</p><p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-[#1060ff]">{access.roleNames.join(", ")}</p></div>
                <DropdownMenu.Item asChild><Link href="/profile" className="block rounded-[4px] px-3 py-2 text-sm outline-none hover:bg-[#f4f5f7]">Profil saya</Link></DropdownMenu.Item>
                <form action="/api/auth/logout" method="post"><button className="w-full rounded-[4px] px-3 py-2 text-left text-sm text-[#c5181e] hover:bg-[#fff1f1]">Keluar</button></form>
              </DropdownMenu.Content></DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </div>
        <div className="flex h-9 items-center gap-1 border-t border-[#f0f1f3] px-4 text-xs text-[#737987] sm:px-6"><Link href="/dashboard" className="hover:text-[#1060ff]">StockFlow</Link>{crumbs.map((crumb, index) => <span key={`${crumb}-${index}`} className="flex items-center gap-1"><span>/</span><span className={index === crumbs.length - 1 ? "font-semibold text-[#30343b]" : ""}>{/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(crumb) ? "detail" : crumb.replace(/-/g, " ")}</span></span>)}</div>
      </header>
      <main className="mx-auto max-w-[1440px] p-4 sm:p-6">{children}</main>
    </div>
  );
}
