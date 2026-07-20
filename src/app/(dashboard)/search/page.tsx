import Link from "next/link";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import type { TableName } from "@/features/resources/config";

type Row = Record<string, unknown>;
const contracts: Array<{ table: TableName; title: string; slug: string; fields: string; search: string[]; label: (row: Row) => string }> = [
  { table: "products", title: "Products", slug: "products", fields: "id,sku,name", search: ["sku", "name", "brand"], label: (row: Row) => `${String(row.sku ?? "")} · ${String(row.name ?? "Produk")}` },
  { table: "suppliers", title: "Suppliers", slug: "suppliers", fields: "id,code,name", search: ["code", "name"], label: (row: Row) => `${String(row.code ?? "")} · ${String(row.name ?? "Supplier")}` },
  { table: "goods_receipts", title: "Receiving", slug: "receiving", fields: "id,receipt_number,status", search: ["receipt_number", "reference_number"], label: (row: Row) => String(row.receipt_number ?? "Receipt") },
  { table: "outbound_orders", title: "Outbound", slug: "outbound", fields: "id,outbound_number,status", search: ["outbound_number", "customer_name"], label: (row: Row) => String(row.outbound_number ?? "Outbound") },
  { table: "stock_transfers", title: "Transfers", slug: "transfers", fields: "id,transfer_number,status", search: ["transfer_number"], label: (row: Row) => String(row.transfer_number ?? "Transfer") },
];

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const query = await searchParams;
  const term = (query.q ?? "").replace(/[%(),]/g, "").trim().slice(0, 100);
  const supabase = await createClient();
  const results = term.length >= 2 ? await Promise.all(contracts.map(async (contract) => {
    const { data } = await supabase.from(contract.table).select(contract.fields).or(contract.search.map((field) => `${field}.ilike.%${term}%`).join(",")).limit(8);
    return { ...contract, rows: (data ?? []) as unknown as Row[] };
  })) : [];
  const total = results.reduce((sum, result) => sum + result.rows.length, 0);
  return <><PageHeader eyebrow="Global search" title={term ? `Hasil untuk “${term}”` : "Search"} description={term ? `${total} hasil dari data yang dapat Anda akses.` : "Cari SKU, barcode, nomor dokumen, supplier, atau transfer."} /><form className="relative mb-5 max-w-xl"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737987]" size={17} /><input name="q" defaultValue={term} autoFocus className="h-11 w-full rounded-[6px] border border-[#c9ccd4] bg-white pl-10 pr-3 text-sm shadow-sm" placeholder="Masukkan minimal 2 karakter…" /></form>{results.map((result) => result.rows.length ? <Card key={result.table} className="mb-4"><CardContent><h2 className="mb-3 text-sm font-bold">{result.title}</h2><div className="divide-y divide-[#eceef2]">{result.rows.map((row) => <Link key={String(row.id)} href={`/${result.slug}/${String(row.id)}`} className="flex items-center justify-between py-2.5 text-sm font-semibold hover:text-[#1060ff]"><span>{result.label(row)}</span><span className="text-xs font-normal text-[#737987]">{String(row.status ?? "Lihat detail")}</span></Link>)}</div></CardContent></Card> : null)}{term.length >= 2 && !total ? <div className="rounded-[6px] border border-[#dfe1e6] bg-white py-16 text-center"><Search className="mx-auto text-[#969ba6]" /><p className="mt-3 font-semibold">Tidak ada hasil</p><p className="mt-1 text-sm text-[#737987]">Periksa ejaan atau gunakan kata yang lebih umum.</p></div> : null}</>;
}
