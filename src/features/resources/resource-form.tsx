"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { ResourceConfig } from "./config";
import { resourceSchema } from "./validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { toCategorySlug } from "@/features/categories/category-schema";

type LineItem = {
  product_id: string;
  quantity: number;
  available_stock?: number;
  location_id?: string;
  source_location_id?: string;
  destination_location_id?: string;
  notes?: string;
};
type FormValues = { items: LineItem[]; [key: string]: unknown };
type OptionMap = Record<string, Array<{ value: string; label: string }>>;
const itemWorkflows = new Set(["receiving", "outbound", "transfer", "adjustment"]);
const emptyItem = (): LineItem => ({ product_id: "", quantity: 1, location_id: "", source_location_id: "", destination_location_id: "", notes: "" });

export function ResourceForm({ config, initial, relations, products, locations, mode, id }: {
  config: ResourceConfig;
  initial?: Record<string, unknown>;
  relations: OptionMap;
  products: Array<{ value: string; label: string }>;
  locations: Array<{ value: string; label: string }>;
  mode: "create" | "edit";
  id?: string;
}) {
  const router = useRouter();
  const [formError, setFormError] = useState("");
  const [createRequestId] = useState(() => crypto.randomUUID());
  const hasItems = mode === "create" && Boolean(config.workflow && itemWorkflows.has(config.workflow));
  const [items, setItems] = useState<LineItem[]>(hasItems ? [emptyItem()] : []);
  const schema = useMemo(() => resourceSchema(config), [config]);
  const defaults = Object.fromEntries(config.fields.map((field) => [field.name, initial?.[field.name] ?? field.defaultValue ?? (field.type === "boolean" ? false : "")])) as FormValues;
  defaults.items = [];
  const form = useForm<FormValues>({ resolver: zodResolver(schema) as unknown as Resolver<FormValues>, defaultValues: defaults });
  const isCategory = config.slug === "categories";
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const categoryName = useWatch({ control: form.control, name: "name" });
  const sourceWarehouseId = String(useWatch({ control: form.control, name: "source_warehouse_id" }) ?? "");
  const destinationWarehouseId = String(useWatch({ control: form.control, name: "destination_warehouse_id" }) ?? "");
  const adjustmentWarehouseId = String(useWatch({ control: form.control, name: "warehouse_id" }) ?? "");
  const adjustmentType = String(useWatch({ control: form.control, name: "adjustment_type" }) ?? "");
  const opnameWarehouseId = config.workflow === "opname" ? adjustmentWarehouseId : "";
  const opnameLocationId = String(useWatch({ control: form.control, name: "location_id" }) ?? "");
  const initialCategoryName = String(initial?.name ?? "");

  useEffect(() => {
    if (!isCategory || slugManuallyEdited) return;
    const name = String(categoryName ?? "");
    if (mode === "edit" && name === initialCategoryName) return;
    form.setValue("slug", toCategorySlug(name), { shouldDirty: Boolean(name), shouldValidate: Boolean(name) });
  }, [categoryName, form, initialCategoryName, isCategory, mode, slugManuallyEdited]);

  async function submit(values: FormValues) {
    setFormError("");
    if (config.workflow === "transfer") {
      if (!values.source_warehouse_id || !values.destination_warehouse_id || values.source_warehouse_id === values.destination_warehouse_id) {
        form.setError("destination_warehouse_id", { type: "client", message: "Warehouse tujuan harus berbeda dari warehouse asal." });
        setFormError("Warehouse tujuan harus berbeda dari warehouse asal.");
        return;
      }
      const invalidItem = items.find((item) => !item.product_id || !item.source_location_id || !item.destination_location_id || !Number.isFinite(item.quantity) || item.quantity <= 0 || item.available_stock === undefined || item.quantity > item.available_stock);
      if (invalidItem) {
        setFormError(invalidItem.available_stock !== undefined && invalidItem.quantity > invalidItem.available_stock ? "Quantity transfer melebihi available stock lokasi sumber." : "Pilih produk, lokasi sumber, lokasi tujuan, dan quantity yang valid untuk setiap item transfer.");
        return;
      }
    }
    if (config.workflow === "adjustment") {
      const destructive = ["damaged", "decrease", "lost"].includes(String(values.adjustment_type));
      const invalidItem = items.find((item) => !item.product_id || !item.location_id || !Number.isFinite(item.quantity) || item.quantity <= 0 || (destructive && (item.available_stock === undefined || item.quantity > item.available_stock)));
      if (invalidItem) {
        setFormError(destructive && invalidItem.available_stock !== undefined && invalidItem.quantity > invalidItem.available_stock
          ? "Quantity adjustment melebihi available stock lokasi."
          : "Pilih produk, lokasi, dan quantity yang valid untuk setiap item adjustment.");
        return;
      }
    }
    const response = await fetch(`/api/resources/${config.slug}${mode === "edit" ? `/${id}` : ""}`, {
      method: mode === "create" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...values,
        ...(hasItems ? { items } : {}),
        ...(mode === "create" && config.workflow === "adjustment" ? { request_id: createRequestId } : {}),
      }),
    });
    const result = await response.json() as { error?: string; fieldErrors?: Record<string, string[]>; id?: string };
    if (!response.ok) {
      for (const [field, messages] of Object.entries(result.fieldErrors ?? {})) {
        if (messages[0]) form.setError(field, { type: "server", message: messages[0] });
      }
      setFormError(result.error ?? "Data belum berhasil disimpan.");
      return;
    }
    toast.success(`${config.singular} berhasil ${mode === "create" ? "dibuat" : "diperbarui"}.`);
    router.push(`/${config.slug}/${result.id ?? id}`);
    router.refresh();
  }

  function updateItem(index: number, patch: Partial<LineItem>) {
    setItems((current) => current.map((value, itemIndex) => itemIndex === index ? { ...value, ...patch } : value));
  }

  function updateTransferWarehouse(field: "source_warehouse_id" | "destination_warehouse_id", value: string) {
    if (field === "source_warehouse_id") {
      const clearDestination = value === String(form.getValues("destination_warehouse_id") ?? "");
      if (clearDestination) form.setValue("destination_warehouse_id", "", { shouldDirty: true, shouldValidate: true });
      setItems((current) => current.map((item) => ({ ...item, source_location_id: "", available_stock: undefined, ...(clearDestination ? { destination_location_id: "" } : {}) })));
      return;
    }
    setItems((current) => current.map((item) => ({ ...item, destination_location_id: "" })));
  }

  function updateAdjustmentHeader(field: "warehouse_id" | "adjustment_type") {
    setItems((current) => current.map((item) => ({ ...item, location_id: "", available_stock: undefined })));
    if (field === "warehouse_id") form.clearErrors("warehouse_id");
  }

  return (
    <form onSubmit={form.handleSubmit(submit)} className="space-y-4" noValidate>
      {formError ? <div role="alert" className="rounded-[6px] border border-[#f1b5b7] bg-[#fff5f5] px-4 py-3 text-sm text-[#a51419]">{formError}</div> : null}
      <Card>
        <CardHeader>
          <h2 className="font-bold">Informasi utama</h2>
          <p className="mt-1 text-xs text-[#737987]">Kolom bertanda * wajib diisi. Validasi dijalankan kembali di server.</p>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          {config.fields.map((field) => {
            const error = form.formState.errors[field.name]?.message as string | undefined;
            const options = field.type === "relation" ? relations[field.name] ?? [] : field.options ?? [];
            const isTransferWarehouse = config.workflow === "transfer" && (field.name === "source_warehouse_id" || field.name === "destination_warehouse_id");
            const isAdjustmentHeader = config.workflow === "adjustment" && (field.name === "warehouse_id" || field.name === "adjustment_type");
            const isOpnameWarehouse = config.workflow === "opname" && field.name === "warehouse_id";
            const isOpnameLocation = config.workflow === "opname" && field.name === "location_id";
            const visibleOptions = isTransferWarehouse && field.name === "destination_warehouse_id" ? options.filter((option) => option.value !== sourceWarehouseId) : options;
            const required = field.required || field.name === "unit_id";
            return (
              <div key={field.name} className={field.type === "textarea" ? "md:col-span-2" : ""}>
                <label htmlFor={field.name} className="mb-1.5 block text-sm font-semibold">{field.label}{required ? " *" : ""}</label>
                {isOpnameLocation ? <StockOpnameLocationField warehouseId={opnameWarehouseId} value={opnameLocationId} onChange={(value) => form.setValue("location_id", value, { shouldDirty: true, shouldValidate: true })} />
                  : field.type === "textarea" ? <Textarea id={field.name} placeholder={field.placeholder} {...form.register(field.name)} />
                  : field.type === "boolean" ? <label className="flex h-10 items-center gap-2"><input id={field.name} type="checkbox" className="size-4 accent-[#1060ff]" {...form.register(field.name)} /><span className="text-sm text-[#555b68]">Aktif dan dapat digunakan</span></label>
                  : field.type === "select" || field.type === "relation" ? (() => {
                    const registration = form.register(field.name);
                    return <select id={field.name} className="h-10 w-full rounded-[6px] border border-[#c9ccd4] bg-white px-3 text-sm outline-none focus:border-[#1060ff]" {...registration} onChange={(event) => { registration.onChange(event); if (isTransferWarehouse) updateTransferWarehouse(field.name as "source_warehouse_id" | "destination_warehouse_id", event.target.value); if (isAdjustmentHeader) updateAdjustmentHeader(field.name as "warehouse_id" | "adjustment_type"); if (isOpnameWarehouse) form.setValue("location_id", "", { shouldDirty: true, shouldValidate: false }); }}><option value="">Pilih {field.label.toLowerCase()}</option>{visibleOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>;
                  })()
                  : field.name === "slug" && isCategory ? (() => {
                    const registration = form.register(field.name);
                    return <Input id={field.name} type="text" placeholder={field.placeholder} {...registration} onChange={(event) => { setSlugManuallyEdited(true); registration.onChange(event); }} onBlur={(event) => { registration.onBlur(event); form.setValue("slug", toCategorySlug(event.target.value), { shouldDirty: true, shouldValidate: true }); }} />;
                  })()
                    : <Input id={field.name} type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"} min={field.min} max={field.max} step={field.type === "number" ? "any" : undefined} placeholder={field.placeholder} {...form.register(field.name)} />}
                {error ? <p className="mt-1 text-xs text-[#c5181e]">{error}</p> : null}
                {config.slug === "products" && field.name === "unit_id" && options.length === 0 ? <p className="mt-1.5 text-xs text-[#626878]">Belum ada satuan. <Link href="/units/new" className="font-semibold text-[#1060ff] hover:underline">Buat satuan terlebih dahulu</Link>.</p> : null}
              </div>
            );
          })}
        </CardContent>
      </Card>
      {hasItems ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div><h2 className="font-bold">Item transaksi</h2><p className="mt-1 text-xs text-[#737987]">Pilih produk, lokasi, dan quantity yang sesuai untuk transaksi ini.</p></div>
            <Button type="button" variant="outline" size="sm" onClick={() => setItems((current) => [...current, emptyItem()])}><Plus size={15} />Item</Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {items.map((item, index) => (
              <div key={index} className="grid gap-3 rounded-[6px] border border-[#e1e3e7] bg-[#fafbfc] p-3 md:grid-cols-2 xl:grid-cols-6">
                <div className="xl:col-span-2"><label className="mb-1 block text-xs font-semibold">Produk *</label><select value={item.product_id} onChange={(event) => updateItem(index, { product_id: event.target.value, ...(config.workflow === "transfer" ? { source_location_id: "", destination_location_id: "", available_stock: undefined } : {}), ...(config.workflow === "adjustment" ? { location_id: "", available_stock: undefined } : {}) })} className="h-10 w-full rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm"><option value="">Pilih produk</option>{products.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
                {config.workflow !== "transfer" ? <div><label className="mb-1 block text-xs font-semibold">Quantity *</label><Input type="number" min="0.0001" max={config.workflow === "adjustment" && ["damaged", "decrease", "lost"].includes(adjustmentType) ? item.available_stock : undefined} step="any" value={item.quantity} onChange={(event) => updateItem(index, { quantity: Number(event.target.value) })} /></div> : null}
                {config.workflow === "receiving" ? <LocationSelect label="Lokasi tujuan" value={item.destination_location_id} locations={locations} onChange={(value) => updateItem(index, { destination_location_id: value })} /> : null}
                {config.workflow === "transfer" ? <TransferLocationFields item={item} sourceWarehouseId={sourceWarehouseId} destinationWarehouseId={destinationWarehouseId} onChange={(patch) => updateItem(index, patch)} /> : null}
                {config.workflow === "adjustment" ? <AdjustmentLocationField item={item} warehouseId={adjustmentWarehouseId} adjustmentType={adjustmentType} onChange={(patch) => updateItem(index, patch)} /> : null}
                <div className="xl:col-span-2"><label className="mb-1 block text-xs font-semibold">Catatan item</label><Input value={item.notes} onChange={(event) => updateItem(index, { notes: event.target.value })} /></div>
                <button type="button" onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} disabled={items.length === 1} className="mt-5 grid size-10 place-items-center rounded-[5px] text-[#c5181e] hover:bg-[#fff0f0] disabled:opacity-30" aria-label="Hapus item"><Trash2 size={16} /></button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => router.back()}>Batal</Button><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? <><Loader2 size={16} className="animate-spin" />Menyimpan…</> : "Simpan"}</Button></div>
    </form>
  );
}

function StockOpnameLocationField({ warehouseId, value, onChange }: { warehouseId: string; value: string; onChange: (value: string) => void }) {
  const [state, setState] = useState<TransferLocationState>({ key: "", options: [] });
  useEffect(() => {
    if (!warehouseId) return;
    const controller = new AbortController();
    void fetch(`/api/stock-opname-locations?warehouse_id=${encodeURIComponent(warehouseId)}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { locations?: TransferLocationOption[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Lokasi stock opname belum dapat dimuat.");
        setState({ key: warehouseId, options: result.locations ?? [] });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ key: warehouseId, options: [], error: error instanceof Error ? error.message : "Lokasi stock opname belum dapat dimuat." });
      });
    return () => controller.abort();
  }, [warehouseId]);
  const options = state.key === warehouseId ? state.options : [];
  const loading = Boolean(warehouseId && state.key !== warehouseId);
  return <><select id="location_id" value={value} disabled={!warehouseId || loading} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-[6px] border border-[#c9ccd4] bg-white px-3 text-sm outline-none focus:border-[#1060ff] disabled:bg-[#f2f3f5]"><option value="">{loading ? "Memuat lokasi…" : warehouseId ? "Pilih zona atau lokasi" : "Pilih warehouse terlebih dahulu"}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{state.key === warehouseId && state.error ? <p className="mt-1 text-xs text-[#c5181e]">{state.error}</p> : null}</>;
}

function LocationSelect({ label, value, locations, onChange }: { label: string; value?: string; locations: Array<{ value: string; label: string }>; onChange: (value: string) => void }) {
  return <div><label className="mb-1 block text-xs font-semibold">{label}</label><select value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm"><option value="">Belum dipilih</option>{locations.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>;
}

function AdjustmentLocationField({ item, warehouseId, adjustmentType, onChange }: {
  item: LineItem;
  warehouseId: string;
  adjustmentType: string;
  onChange: (patch: Partial<LineItem>) => void;
}) {
  const key = `${warehouseId}:${item.product_id}:${adjustmentType}`;
  const [state, setState] = useState<TransferLocationState>({ key: "", options: [] });

  useEffect(() => {
    if (!warehouseId || !item.product_id || !adjustmentType) return;
    const controller = new AbortController();
    void fetch(`/api/adjustment-locations?warehouse_id=${encodeURIComponent(warehouseId)}&product_id=${encodeURIComponent(item.product_id)}&adjustment_type=${encodeURIComponent(adjustmentType)}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { locations?: TransferLocationOption[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Lokasi adjustment belum dapat dimuat.");
        setState({ key, options: result.locations ?? [] });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ key, options: [], error: error instanceof Error ? error.message : "Lokasi adjustment belum dapat dimuat." });
      });
    return () => controller.abort();
  }, [adjustmentType, item.product_id, key, warehouseId]);

  const options = state.key === key ? state.options : [];
  const loading = Boolean(warehouseId && item.product_id && adjustmentType && state.key !== key);
  return <div className="xl:col-span-2"><label className="mb-1 block text-xs font-semibold">Lokasi *</label><select value={item.location_id} disabled={loading || !warehouseId || !item.product_id || !adjustmentType} onChange={(event) => { const option = options.find((candidate) => candidate.value === event.target.value); onChange({ location_id: event.target.value, available_stock: option?.available }); }} className="h-10 w-full rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm disabled:bg-[#f2f3f5]"><option value="">{loading ? "Memuat lokasi…" : !warehouseId ? "Pilih warehouse" : !item.product_id ? "Pilih produk" : "Pilih lokasi"}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{state.key === key && state.error ? <p className="mt-1 text-xs text-[#c5181e]">{state.error}</p> : null}</div>;
}

type TransferLocationOption = { value: string; label: string; available?: number };
type TransferLocationState = { key: string; options: TransferLocationOption[]; error?: string };

function TransferLocationFields({ item, sourceWarehouseId, destinationWarehouseId, onChange }: {
  item: LineItem;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  onChange: (patch: Partial<LineItem>) => void;
}) {
  const sourceKey = `${sourceWarehouseId}:${item.product_id}`;
  const destinationKey = `${destinationWarehouseId}:${item.product_id}`;
  const [sourceState, setSourceState] = useState<TransferLocationState>({ key: "", options: [] });
  const [destinationState, setDestinationState] = useState<TransferLocationState>({ key: "", options: [] });

  useEffect(() => {
    if (!sourceWarehouseId || !item.product_id) return;
    const controller = new AbortController();
    void fetch(`/api/transfer-locations?kind=source&warehouse_id=${encodeURIComponent(sourceWarehouseId)}&product_id=${encodeURIComponent(item.product_id)}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { locations?: TransferLocationOption[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Lokasi sumber belum dapat dimuat.");
        setSourceState({ key: sourceKey, options: result.locations ?? [] });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setSourceState({ key: sourceKey, options: [], error: error instanceof Error ? error.message : "Lokasi sumber belum dapat dimuat." });
      });
    return () => controller.abort();
  }, [item.product_id, sourceKey, sourceWarehouseId]);

  useEffect(() => {
    if (!destinationWarehouseId) return;
    const controller = new AbortController();
    void fetch(`/api/transfer-locations?kind=destination&warehouse_id=${encodeURIComponent(destinationWarehouseId)}&product_id=${encodeURIComponent(item.product_id)}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { locations?: TransferLocationOption[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Lokasi tujuan belum dapat dimuat.");
        setDestinationState({ key: destinationKey, options: result.locations ?? [] });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setDestinationState({ key: destinationKey, options: [], error: error instanceof Error ? error.message : "Lokasi tujuan belum dapat dimuat." });
      });
    return () => controller.abort();
  }, [destinationKey, destinationWarehouseId, item.product_id]);

  const sourceLocations = sourceState.key === sourceKey ? sourceState.options : [];
  const destinationLocations = destinationState.key === destinationKey ? destinationState.options : [];
  const sourceLoading = Boolean(sourceWarehouseId && item.product_id && sourceState.key !== sourceKey);
  const destinationLoading = Boolean(destinationWarehouseId && destinationState.key !== destinationKey);
  const exceedsAvailable = item.available_stock !== undefined && item.quantity > item.available_stock;

  return <>
    <div><label className="mb-1 block text-xs font-semibold">Quantity *</label><Input type="number" min="0.0001" max={item.available_stock} step="any" value={item.quantity} aria-invalid={exceedsAvailable} onChange={(event) => onChange({ quantity: Number(event.target.value) })} />{exceedsAvailable ? <p className="mt-1 text-xs text-[#c5181e]">Quantity melebihi available stock {item.available_stock}.</p> : null}</div>
    <div><label className="mb-1 block text-xs font-semibold">Lokasi sumber *</label><select value={item.source_location_id} disabled={!sourceWarehouseId || !item.product_id || sourceLoading} onChange={(event) => { const selected = sourceLocations.find((option) => option.value === event.target.value); onChange({ source_location_id: event.target.value, available_stock: selected?.available }); }} className="h-10 w-full rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm disabled:bg-[#f1f2f4]"><option value="">{sourceLoading ? "Memuat lokasi…" : sourceLocations.length ? "Pilih lokasi sumber" : "Tidak ada stok tersedia"}</option>{sourceLocations.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{sourceState.key === sourceKey && sourceState.error ? <p className="mt-1 text-xs text-[#c5181e]">{sourceState.error}</p> : null}</div>
    <div><label className="mb-1 block text-xs font-semibold">Lokasi tujuan *</label><select value={item.destination_location_id} disabled={!destinationWarehouseId || destinationLoading} onChange={(event) => onChange({ destination_location_id: event.target.value })} className="h-10 w-full rounded-[5px] border border-[#c9ccd4] bg-white px-2 text-sm disabled:bg-[#f1f2f4]"><option value="">{destinationLoading ? "Memuat lokasi…" : destinationLocations.length ? "Pilih lokasi tujuan" : "Tidak ada lokasi penyimpanan"}</option>{destinationLocations.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{destinationState.key === destinationKey && destinationState.error ? <p className="mt-1 text-xs text-[#c5181e]">{destinationState.error}</p> : null}</div>
  </>;
}
