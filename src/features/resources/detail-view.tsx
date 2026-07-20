import Link from "next/link";
import { ArrowRight, Pencil } from "lucide-react";
import type { ResourceConfig } from "./config";
import { WorkflowItemActions } from "./workflow-item-actions";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { formatDate, formatNumber, humanize } from "@/lib/utils";

type Row = Record<string, unknown>;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isInternalValue(key: string, value: unknown) {
  return ["old_data", "new_data", "id", "organization_id"].includes(key)
    || (typeof value === "string" && uuidPattern.test(value) && (key.endsWith("_id") || key.endsWith("_by") || key === "user_id"));
}

function visibleEntries(row: Row) {
  return Object.entries(row).filter(([key, value]) => !isInternalValue(key, value));
}

function display(value: unknown, key: string) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return <StatusBadge status={value ? "Active" : "Inactive"} />;
  if (key.includes("quantity") || key.includes("stock") || key === "capacity") return <span className="technical-number">{formatNumber(value)}</span>;
  if (key.endsWith("_at") || key.endsWith("_date")) return formatDate(value, key.endsWith("_at"));
  if (key === "status") return <StatusBadge status={String(value)} />;
  if (typeof value === "object") return <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-[#f5f6f8] p-2 text-[11px]">{JSON.stringify(value, null, 2)}</pre>;
  return String(value);
}

const timelines: Record<string, string[]> = {
  receiving: ["DRAFT", "CONFIRMED", "RECEIVING", "PARTIALLY_RECEIVED", "RECEIVED", "PUTAWAY", "COMPLETED"],
  outbound: ["DRAFT", "CONFIRMED", "PICKING", "PICKED", "PACKING", "READY_TO_SHIP", "SHIPPED", "COMPLETED"],
  picking: ["PENDING", "ASSIGNED", "IN_PROGRESS", "COMPLETED"],
  packing: ["PENDING", "IN_PROGRESS", "PACKED", "READY_TO_SHIP"],
  transfer: ["DRAFT", "REQUESTED", "APPROVED", "IN_TRANSIT", "RECEIVED", "COMPLETED"],
  adjustment: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "COMPLETED"],
  opname: ["DRAFT", "COUNTING", "REVIEW", "ADJUSTMENT_PENDING", "COMPLETED"],
  approval: ["PENDING", "APPROVED"],
};

export function DetailView({ config, record, summaryRecord, related, locations, canEdit, hideRecordId = false, primaryContent }: { config: ResourceConfig; record: Row; summaryRecord?: Row; related: Array<{ title: string; rows: Row[] }>; locations: Array<{ value: string; label: string }>; canEdit: boolean; hideRecordId?: boolean; primaryContent?: React.ReactNode }) {
  const id = String(record.id);
  const summary = summaryRecord ?? record;
  const status = String(record.status ?? "DRAFT");
  const timeline = config.workflow ? timelines[config.workflow] : undefined;
  const currentIndex = timeline?.indexOf(status.toUpperCase()) ?? -1;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">{config.slug === "warehouses" ? <Button asChild variant="outline"><Link href={`/warehouses/${id}/locations`}>Kelola locations</Link></Button> : null}{canEdit && config.allowEdit && config.fields.length ? <Button asChild variant="outline"><Link href={`/${config.slug}/${id}?edit=1`}><Pencil size={15} />Edit</Link></Button> : null}</div>
      {primaryContent}
      {timeline ? <Card><CardHeader><h2 className="font-bold">Status timeline</h2></CardHeader><CardContent><div className="flex min-w-max items-center overflow-x-auto pb-2">{timeline.map((step, index) => <div key={step} className="flex items-center"><div className="flex flex-col items-center gap-1.5"><span className={`grid size-7 place-items-center rounded-full border text-xs font-bold ${index <= currentIndex ? "border-[#1060ff] bg-[#1060ff] text-white" : "border-[#cfd3da] bg-white text-[#737987]"}`}>{index + 1}</span><span className={`text-[10px] font-semibold ${index <= currentIndex ? "text-[#0c56c9]" : "text-[#858b98]"}`}>{step.replace(/_/g, " ")}</span></div>{index < timeline.length - 1 ? <div className={`mb-5 h-px w-12 sm:w-20 ${index < currentIndex ? "bg-[#1060ff]" : "bg-[#d8dbe2]"}`} /> : null}</div>)}</div></CardContent></Card> : null}
      <Card><CardHeader><h2 className="font-bold">Ringkasan {config.singular.toLowerCase()}</h2>{!hideRecordId ? <p className="mt-1 text-xs text-[#737987]">ID <span className="technical-number">{id}</span></p> : null}</CardHeader><CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">{visibleEntries(summary).map(([key, value]) => <div key={key}><dt className="text-[11px] font-semibold uppercase tracking-wide text-[#737987]">{humanize(key)}</dt><dd className="mt-1 break-words text-sm font-medium">{display(value, key)}</dd></div>)}</CardContent></Card>
      {related.map((section) => {
        const keys = section.rows[0] ? visibleEntries(section.rows[0]).map(([key]) => key).slice(0, 8) : [];
        return <Card key={section.title}><CardHeader><h2 className="font-bold">{section.title}</h2><p className="mt-1 text-xs text-[#737987]">{section.rows.length} data terkait</p></CardHeader><div className="overflow-x-auto">{section.rows.length ? <table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[#fafafa] text-xs text-[#626878]"><tr>{keys.map((key) => <th key={key} className="border-b border-[#e6e8ec] px-4 py-2.5">{humanize(key)}</th>)}<th className="border-b border-[#e6e8ec] px-4 py-2.5">Aksi</th></tr></thead><tbody>{section.rows.map((row, index) => <tr key={String(row.id ?? index)} className="border-b border-[#eceef2] last:border-0">{keys.map((key) => <td key={key} className="max-w-64 truncate px-4 py-3">{display(row[key], key)}</td>)}<td className="px-4 py-3"><WorkflowItemActions resource={config.slug} section={section.title} row={row} locations={locations} canManage={canEdit} /></td></tr>)}</tbody></table> : <div className="px-5 py-12 text-center text-sm text-[#737987]">Belum ada {section.title.toLowerCase()}.</div>}</div></Card>;
      })}
      <Button asChild variant="ghost"><Link href={`/${config.slug}`}>Kembali ke {config.title}<ArrowRight size={15} /></Link></Button>
    </div>
  );
}
