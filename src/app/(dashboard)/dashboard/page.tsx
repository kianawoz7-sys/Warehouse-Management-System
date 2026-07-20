import Link from "next/link";
import { AlertTriangle, ArrowDownToLine, ArrowRight, ArrowUpFromLine, Boxes, ClipboardCheck, PackageSearch, Truck } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { MovementChart } from "@/features/dashboard/dashboard-chart";
import { getDashboardData } from "@/features/dashboard/dashboard-data";
import { formatDate, formatNumber, humanize } from "@/lib/utils";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ days?: string; warehouse?: string }> }) {
  const query = await searchParams;
  const days = query.days === "7" ? 7 : 30;
  const data = await getDashboardData(days, query.warehouse);
  const warehouseQuery = query.warehouse ? `&warehouse=${encodeURIComponent(query.warehouse)}` : "";
  const metrics = [
    { label: "Produk aktif", value: data.metrics.activeProducts, icon: Boxes, color: "text-[#1060ff] bg-[#edf3ff]" },
    { label: "Current inventory", value: data.metrics.currentInventory, icon: PackageSearch, color: "text-[#006b1b] bg-[#edf8ef]" },
    { label: "Low stock", value: data.metrics.lowStock, icon: AlertTriangle, color: "text-[#9a5500] bg-[#fff5df]" },
    { label: "Masuk hari ini", value: data.metrics.incomingToday, icon: ArrowDownToLine, color: "text-[#006b1b] bg-[#edf8ef]" },
    { label: "Keluar hari ini", value: data.metrics.outgoingToday, icon: ArrowUpFromLine, color: "text-[#b4161b] bg-[#fff0f0]" },
    { label: "Transfer in transit", value: data.metrics.inTransit, icon: Truck, color: "text-[#0c56c9] bg-[#edf3ff]" },
    { label: "Adjustment pending", value: data.metrics.pendingAdjustments, icon: ClipboardCheck, color: "text-[#854b00] bg-[#fff7e6]" },
    { label: "Approval pending", value: data.metrics.pendingApprovals, icon: ClipboardCheck, color: "text-[#854b00] bg-[#fff7e6]" },
  ];
  return (
    <>
      <PageHeader eyebrow="Operational overview" title="Dashboard" description="Ringkasan real-time pergerakan stok dan pekerjaan yang memerlukan perhatian." actions={<form>{query.warehouse ? <input type="hidden" name="warehouse" value={query.warehouse} /> : null}<select name="days" defaultValue={String(days)} className="h-9 rounded-[5px] border border-[#d8dbe2] bg-white px-3 text-sm" aria-label="Periode dashboard"><option value="7">7 hari</option><option value="30">30 hari</option></select><button className="ml-2 h-9 rounded-[5px] bg-[#1060ff] px-3 text-sm font-semibold text-white">Terapkan</button></form>} />
      {data.errors.length ? <div className="mb-4 flex items-center justify-between gap-3 rounded-[6px] border border-[#f1d49d] bg-[#fff9ed] px-4 py-3 text-sm text-[#704000]"><span>Sebagian metrik belum dapat dimuat. Silakan coba kembali.</span><Link href={`/dashboard?days=${days}${warehouseQuery}`} className="font-semibold underline">Coba lagi</Link></div> : null}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => <Card key={metric.label} className="p-4"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold text-[#626878]">{metric.label}</p><p className="technical-number mt-2 text-2xl font-bold">{formatNumber(metric.value)}</p></div><span className={`grid size-9 place-items-center rounded-[5px] ${metric.color}`}><metric.icon size={18} /></span></div></Card>)}
      </section>
      <section className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,.7fr)]">
        <Card><CardHeader className="flex flex-row items-center justify-between"><div><h2 className="font-bold">Movement inventory</h2><p className="mt-1 text-xs text-[#737987]">Quantity masuk dan keluar · {days} hari</p></div><div className="flex gap-3 text-xs"><span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-[#1060ff]" />Masuk</span><span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-[#e52228]" />Keluar</span></div></CardHeader><CardContent><MovementChart data={data.chart} /></CardContent></Card>
        <Card><CardHeader><h2 className="font-bold">Produk paling aktif</h2><p className="mt-1 text-xs text-[#737987]">Berdasarkan movement periode ini</p></CardHeader><CardContent className="space-y-4">{data.topProducts.length ? data.topProducts.map((product, index) => <div key={product.id} className="flex items-center gap-3"><span className="technical-number grid size-7 place-items-center rounded bg-[#f0f2f5] text-xs font-bold">{index + 1}</span><p className="min-w-0 flex-1 truncate text-sm font-semibold">{product.name}</p><span className="technical-number text-sm">{formatNumber(product.quantity)}</span></div>) : <p className="py-10 text-center text-sm text-[#737987]">Belum ada movement pada periode ini.</p>}</CardContent></Card>
      </section>
      <section className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card><CardHeader className="flex flex-row items-center justify-between"><div><h2 className="font-bold">Low stock</h2><p className="mt-1 text-xs text-[#737987]">Produk pada atau di bawah batas minimum</p></div><Link href={`/inventory?low_stock=true${warehouseQuery}`} className="text-xs font-semibold text-[#1060ff]">Lihat inventory</Link></CardHeader><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-[#fafafa] text-xs text-[#626878]"><tr><th className="px-5 py-2.5">Produk</th><th className="px-3 py-2.5 text-right">Available</th><th className="px-5 py-2.5 text-right">Minimum</th></tr></thead><tbody>{data.lowStock.length ? data.lowStock.map((product) => <tr key={product.id} className="border-t border-[#eceef2]"><td className="px-5 py-3"><p className="font-semibold">{product.name}</p><p className="technical-number text-xs text-[#737987]">{product.sku}</p></td><td className="technical-number px-3 py-3 text-right text-[#b4161b]">{formatNumber(product.available)}</td><td className="technical-number px-5 py-3 text-right">{formatNumber(product.minimum)}</td></tr>) : <tr><td colSpan={3} className="px-5 py-12 text-center text-[#737987]">Tidak ada produk low stock.</td></tr>}</tbody></table></div></Card>
        <Card><CardHeader className="flex flex-row items-center justify-between"><div><h2 className="font-bold">Transfer terbaru</h2><p className="mt-1 text-xs text-[#737987]">Status perpindahan antarwarehouse</p></div><Link href={`/transfers${query.warehouse ? `?warehouse=${encodeURIComponent(query.warehouse)}` : ""}`} className="text-xs font-semibold text-[#1060ff]">Lihat semua</Link></CardHeader><CardContent className="p-0">{data.recentTransfers.length ? data.recentTransfers.map((transfer) => <Link key={String(transfer.id)} href={`/transfers/${String(transfer.id)}`} className="flex items-center gap-3 border-b border-[#eceef2] px-5 py-3 last:border-0 hover:bg-[#fafbfc]"><div className="min-w-0 flex-1"><p className="technical-number truncate text-xs font-semibold text-[#202329]">{String(transfer.transfer_number ?? "Transfer")}</p><p className="mt-1 truncate text-xs text-[#737987]">{String(transfer.source_warehouse_label ?? "—")} → {String(transfer.destination_warehouse_label ?? "—")}</p></div><StatusBadge status={String(transfer.status ?? "DRAFT")} /><ArrowRight size={15} className="text-[#858b98]" /></Link>) : <p className="px-5 py-12 text-center text-sm text-[#737987]">Belum ada transfer.</p>}</CardContent></Card>
      </section>
      <Card className="mt-4"><CardHeader><h2 className="font-bold">Aktivitas terbaru</h2></CardHeader><CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{data.recentAudit.length ? data.recentAudit.map((activity) => <div key={String(activity.id)} className="rounded-[5px] border border-[#e5e7eb] p-3"><div className="flex items-center justify-between gap-3"><StatusBadge status={humanize(String(activity.action ?? "activity"))} /><span className="text-[11px] text-[#737987]">{formatDate(activity.created_at, true)}</span></div><p className="mt-2 text-sm font-semibold">{humanize(String(activity.entity_type ?? "Entity"))} · {String(activity.entity_label ?? "Dokumen terkait")}</p><p className="mt-1 truncate text-xs text-[#737987]">oleh {String(activity.actor_name ?? "Sistem")}</p></div>) : <p className="col-span-full py-8 text-center text-sm text-[#737987]">Belum ada aktivitas yang dapat ditampilkan.</p>}</CardContent></Card>
    </>
  );
}
