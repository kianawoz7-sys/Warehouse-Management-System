import Link from "next/link";
import { ArrowRight, ClipboardCheck, Download, PackageOpen, Route, SlidersHorizontal, Truck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { redirect } from "next/navigation";

const reports = [
  { title: "Current inventory", description: "Saldo on hand, reserved, available, damaged, dan quarantine.", resource: "inventory", icon: PackageOpen },
  { title: "Low stock", description: "Produk yang telah mencapai batas minimum stok.", resource: "inventory", query: "low_stock=true", icon: SlidersHorizontal },
  { title: "Inventory movements", description: "Histori movement lengkap dengan produk, lokasi, referensi, dan actor.", resource: "movements", icon: Route },
  { title: "Receiving", description: "Dokumen penerimaan dan progres putaway supplier.", resource: "receiving", icon: PackageOpen },
  { title: "Outbound", description: "Reservasi, picking, packing, dan pengiriman.", resource: "outbound", icon: Truck },
  { title: "Transfers", description: "Transfer lokasi dan antarwarehouse beserta statusnya.", resource: "transfers", icon: ArrowRight },
  { title: "Adjustments", description: "Koreksi stok, alasan, approval, dan evidence.", resource: "stock-adjustments", icon: ClipboardCheck },
  { title: "Stock opname variance", description: "Perbedaan system quantity dengan hasil hitung fisik.", resource: "stock-opname", icon: ClipboardCheck },
];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ warehouse?: string }> }) {
  const query = await searchParams;
  const access = await requireAccess();
  if (!hasPermission(access, PERMISSIONS.reportView)) redirect("/unauthorized?permission=report.view");
  const suffix = (reportQuery?: string) => {
    const params = new URLSearchParams(reportQuery ?? "");
    if (query.warehouse) params.set("warehouse", query.warehouse);
    const text = params.toString();
    return text ? `?${text}` : "";
  };
  return <><PageHeader eyebrow="Control & reporting" title="Reports" description="Laporan operasional menggunakan data aplikasi yang sama dan mengikuti filter serta akses pengguna." /><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{reports.map((report) => <Card key={report.title}><CardContent><span className="grid size-10 place-items-center rounded-[5px] bg-[#edf3ff] text-[#0c56c9]"><report.icon size={19} /></span><h2 className="mt-4 font-bold">{report.title}</h2><p className="mt-2 min-h-10 text-sm leading-5 text-[#626878]">{report.description}</p><div className="mt-5 flex gap-2"><Button asChild variant="outline" size="sm"><Link href={`/${report.resource}${suffix(report.query)}`}>Buka laporan<ArrowRight size={14} /></Link></Button><Button asChild variant="ghost" size="sm"><a href={`/api/export/${report.resource}${suffix(report.query)}`}><Download size={14} />CSV</a></Button></div></CardContent></Card>)}</div><p className="mt-5 rounded-[6px] border border-[#d9e2f5] bg-[#f4f7fd] px-4 py-3 text-xs leading-5 text-[#3f526f]">Export dibatasi maksimal 5.000 baris per permintaan untuk menjaga stabilitas. Gunakan filter sebelum export untuk dataset besar.</p></>;
}
