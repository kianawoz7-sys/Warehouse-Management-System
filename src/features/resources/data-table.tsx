"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type VisibilityState } from "@tanstack/react-table";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Columns3, Download, MoreHorizontal, Search } from "lucide-react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { ResourceConfig } from "./config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { formatDate, formatNumber, getString } from "@/lib/utils";

type Row = Record<string, unknown>;

const statusOptions: Record<string, string[]> = {
  warehouses: ["active", "inactive", "maintenance"],
  receiving: ["draft", "confirmed", "receiving", "partially_received", "received", "putaway", "completed", "cancelled"],
  outbound: ["draft", "confirmed", "picking", "picked", "packing", "ready_to_ship", "shipped", "completed", "cancelled"],
  picking: ["pending", "assigned", "in_progress", "completed", "cancelled"],
  packing: ["pending", "in_progress", "packed", "ready_to_ship", "cancelled"],
  transfers: ["draft", "requested", "approved", "in_transit", "received", "completed", "cancelled"],
  "stock-adjustments": ["draft", "pending_approval", "approved", "rejected", "completed", "cancelled"],
  "stock-opname": ["draft", "counting", "review", "adjustment_pending", "completed", "cancelled"],
  approvals: ["pending", "approved", "rejected", "cancelled"],
};

function cellValue(row: Row, column: ResourceConfig["columns"][number]) {
  const value = row[column.key];
  if (column.kind === "hierarchy") {
    const depth = Number(row.category_depth ?? 0);
    return <div className="flex min-w-52 items-center gap-2" style={{ paddingLeft: `${depth * 18}px` }}><span aria-hidden="true" className="w-7 shrink-0 font-mono text-xs text-[#8a909c]">{depth ? row.category_is_last ? "└──" : "├──" : ""}</span><span className={depth === 0 ? "font-semibold text-[#20232a]" : "text-[#3e434d]"}>{getString(row, column.key) || "-"}</span></div>;
  }
  if (column.kind === "parent") return getString(row, column.key) || "-";
  if (column.kind === "status") return <StatusBadge status={getString(row, column.key) || "UNKNOWN"} />;
  if (column.kind === "number") return <span className="technical-number">{formatNumber(value)}</span>;
  if (column.kind === "date") return formatDate(value, true);
  if (column.kind === "boolean") return <StatusBadge status={value === true ? "Active" : value === false ? "Inactive" : "Unknown"} />;
  if (column.kind === "code") return <span className="technical-number text-xs">{getString(row, column.key) || "—"}</span>;
  return getString(row, column.key) || "—";
}

export function DataTable({ config, rows, page, pageSize, total, search, status, warehouse, showEmpty, lowStock, canCreate, error }: { config: ResourceConfig; rows: Row[]; page: number; pageSize: number; total: number; search: string; status: string; warehouse?: string; showEmpty?: boolean; lowStock?: boolean; canCreate: boolean; error?: string }) {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const columns = useMemo<ColumnDef<Row>[]>(() => [
    ...config.columns.map((column): ColumnDef<Row> => ({
      accessorKey: column.key,
      header: ({ column: tableColumn }) => <button className="inline-flex items-center gap-1 font-semibold" onClick={() => tableColumn.toggleSorting(tableColumn.getIsSorted() === "asc")}>{column.label}<ChevronsUpDown size={12} className="text-[#969ba6]" /></button>,
      cell: ({ row }) => cellValue(row.original, column),
    })),
    ...(config.showDetail === false ? [] : [{
      id: "actions", enableHiding: false, header: "", cell: ({ row }) => (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="grid size-8 place-items-center rounded-[5px] hover:bg-[#eef0f3]" aria-label="Aksi baris"><MoreHorizontal size={17} /></DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content align="end" className="z-300 min-w-40 rounded-[6px] border border-[#dfe1e6] bg-white p-1 text-sm shadow-xl"><DropdownMenu.Item asChild><Link href={`/${config.slug}/${String(row.original.id)}`} className="block rounded-[4px] px-3 py-2 outline-none hover:bg-[#f3f4f6]">Lihat detail</Link></DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu.Root>
      ),
    } satisfies ColumnDef<Row>]),
  ], [config]);
  // TanStack Table intentionally exposes stateful callbacks that React Compiler skips.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), onColumnVisibilityChange: setColumnVisibility, state: { columnVisibility } });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const emptyTitle = config.emptyState?.title ?? "Belum ada data";
  const emptyDescription = config.emptyState?.description ?? (search ? "Ubah kata pencarian atau filter yang digunakan." : `Data ${config.title.toLowerCase()} akan tampil di sini.`);
  const emptyActionLabel = config.emptyState?.actionLabel ?? `Buat ${config.singular} pertama`;
  const createActionLabel = config.slug === "users" ? "Undang User" : `Tambah ${config.singular}`;
  const queryForPage = (target: number) => {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (status) params.set("status", status);
    if (warehouse) params.set("warehouse", warehouse);
    if (showEmpty) params.set("show_empty", "true");
    if (lowStock) params.set("low_stock", "true");
    params.set("page", String(target));
    return `/${config.slug}?${params.toString()}`;
  };

  return (
    <div className="rounded-[6px] border border-[#dfe1e6] bg-white shadow-[0_2px_12px_rgba(0,0,0,.04)]">
      <div className="flex flex-col gap-3 border-b border-[#e6e8ec] p-3 md:flex-row md:items-center">
        <form className="relative flex flex-1 items-center gap-2" action={`/${config.slug}`}><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737987]" size={16} /><Input name="q" defaultValue={search} placeholder={config.slug === "inventory" ? "Cari SKU, produk, warehouse, atau lokasi…" : `Cari ${config.title.toLowerCase()}…`} className="pl-9 md:max-w-md" />{status ? <input type="hidden" name="status" value={status} /> : null}{warehouse ? <input type="hidden" name="warehouse" value={warehouse} /> : null}{showEmpty ? <input type="hidden" name="show_empty" value="true" /> : null}{lowStock ? <input type="hidden" name="low_stock" value="true" /> : null}<Button type="submit" variant="outline" size="sm">Cari</Button></form>
        <div className="flex flex-wrap items-center gap-2">
          {config.slug === "inventory" ? <form action="/inventory" className="flex h-9 items-center rounded-[5px] border border-[#d8dbe2] bg-white px-3"><input type="hidden" name="q" value={search} />{warehouse ? <input type="hidden" name="warehouse" value={warehouse} /> : null}{lowStock ? <input type="hidden" name="low_stock" value="true" /> : null}<label className="flex cursor-pointer items-center gap-2 whitespace-nowrap text-sm"><input type="checkbox" name="show_empty" value="true" defaultChecked={showEmpty} onChange={(event) => event.currentTarget.form?.requestSubmit()} className="size-4 accent-[#1060ff]" />Tampilkan saldo kosong</label></form> : null}
          {config.columns.some((column) => column.key === "status") ? <form action={`/${config.slug}`}><input type="hidden" name="q" value={search} />{warehouse ? <input type="hidden" name="warehouse" value={warehouse} /> : null}{showEmpty ? <input type="hidden" name="show_empty" value="true" /> : null}{lowStock ? <input type="hidden" name="low_stock" value="true" /> : null}<select name="status" defaultValue={status} onChange={(event) => event.currentTarget.form?.requestSubmit()} className="h-9 rounded-[5px] border border-[#d8dbe2] bg-white px-2 text-sm"><option value="">Semua status</option>{(statusOptions[config.slug] ?? []).map((item) => <option key={item} value={item}>{item.replace(/_/g, " ").toUpperCase()}</option>)}</select></form> : null}
          <DropdownMenu.Root><DropdownMenu.Trigger asChild><Button variant="outline" size="sm"><Columns3 size={15} />Kolom<ChevronDown size={13} /></Button></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content align="end" className="z-300 min-w-44 rounded-[6px] border border-[#dfe1e6] bg-white p-1 shadow-xl">{table.getAllLeafColumns().filter((column) => column.getCanHide()).map((column) => <DropdownMenu.CheckboxItem key={column.id} checked={column.getIsVisible()} onCheckedChange={(checked) => column.toggleVisibility(Boolean(checked))} className="flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-2 text-sm outline-none hover:bg-[#f3f4f6]"><span className="grid size-3 place-items-center text-[#1060ff]">{column.getIsVisible() ? "✓" : ""}</span>{config.columns.find((item) => item.key === column.id)?.label ?? column.id}</DropdownMenu.CheckboxItem>)}</DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>
          <Button asChild variant="outline" size="sm"><a href={`/api/export/${config.slug}?q=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}&warehouse=${encodeURIComponent(warehouse ?? "")}&show_empty=${showEmpty ? "true" : ""}&low_stock=${lowStock ? "true" : ""}`}><Download size={15} />CSV</a></Button>
          {canCreate ? <Button asChild size="sm"><Link href={`/${config.slug}/${config.slug === "users" ? "invite" : "new"}`}>{createActionLabel}</Link></Button> : null}
        </div>
      </div>
      {error ? <div className="m-4 rounded-[6px] border border-[#f1b5b7] bg-[#fff5f5] p-4"><p className="font-semibold text-[#a51419]">Data belum dapat dimuat</p><p className="mt-1 text-sm text-[#7c3235]">{error}</p><Button asChild variant="outline" size="sm" className="mt-3"><Link href={`/${config.slug}`}>Coba lagi</Link></Button></div> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-[#fafafa] text-xs text-[#555b68]">{table.getHeaderGroups().map((group) => <tr key={group.id}>{group.headers.map((header) => <th key={header.id} className="whitespace-nowrap border-b border-[#e6e8ec] px-4 py-3">{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}</thead>
          <tbody>{rows.length ? table.getRowModel().rows.map((row) => <tr key={row.id} className="border-b border-[#eceef2] transition hover:bg-[#fafbfc] last:border-0">{row.getVisibleCells().map((cell) => <td key={cell.id} className="max-w-72 truncate px-4 py-3.5">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>) : !error ? <tr><td colSpan={columns.length} className="px-6 py-20 text-center"><div className="mx-auto grid size-11 place-items-center rounded-full bg-[#f0f2f5] text-[#737987]"><Search size={20} /></div><p className="mt-3 font-semibold">{search ? "Data tidak ditemukan" : emptyTitle}</p><p className="mt-1 text-sm text-[#737987]">{search ? "Ubah kata pencarian atau filter yang digunakan." : emptyDescription}</p>{canCreate && !search ? <Button asChild size="sm" className="mt-4"><Link href={`/${config.slug}/${config.slug === "users" ? "invite" : "new"}`}>{emptyActionLabel}</Link></Button> : null}</td></tr> : null}</tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 border-t border-[#e6e8ec] px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-[#626878]">{total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} dari ${formatNumber(total)} data` : "0 data"}</p><div className="flex items-center gap-2"><Button asChild={page > 1} variant="outline" size="sm" disabled={page <= 1}>{page > 1 ? <Link href={queryForPage(page - 1)}><ChevronLeft size={15} />Sebelumnya</Link> : <><ChevronLeft size={15} />Sebelumnya</>}</Button><span className="technical-number px-2 text-xs">{page} / {pageCount}</span><Button asChild={page < pageCount} variant="outline" size="sm" disabled={page >= pageCount}>{page < pageCount ? <Link href={queryForPage(page + 1)}>Berikutnya<ChevronRight size={15} /></Link> : <>Berikutnya<ChevronRight size={15} /></>}</Button></div></div>
    </div>
  );
}
