import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const destructiveTypes = new Set(["damaged", "decrease", "lost"]);
const querySchema = z.object({
  warehouse_id: z.uuid(),
  product_id: z.uuid().optional(),
  adjustment_type: z.enum(["increase", "decrease", "damaged", "lost", "found", "correction"]),
});

function numberLabel(value: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 4 }).format(value);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    warehouse_id: url.searchParams.get("warehouse_id"),
    product_id: url.searchParams.get("product_id") || undefined,
    adjustment_type: url.searchParams.get("adjustment_type"),
  });
  if (!parsed.success) return NextResponse.json({ error: "Parameter lokasi adjustment tidak valid." }, { status: 400 });
  if (destructiveTypes.has(parsed.data.adjustment_type) && !parsed.data.product_id) {
    return NextResponse.json({ error: "Pilih produk untuk memuat stok lokasi." }, { status: 400 });
  }

  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.inventoryAdjust);
    const supabase = await createClient();
    const locationsResult = await supabase
      .from("warehouse_locations")
      .select("id,code,name")
      .eq("warehouse_id", parsed.data.warehouse_id)
      .eq("can_store_stock", true)
      .eq("status", "available")
      .order("code")
      .limit(500);
    if (locationsResult.error) throw locationsResult.error;
    const locations = locationsResult.data ?? [];

    let unit = "unit";
    const availableByLocation = new Map<string, number>();
    if (parsed.data.product_id) {
      const [balancesResult, productResult] = await Promise.all([
        locations.length
          ? supabase
            .from("inventory_balances")
            .select("location_id,quantity_on_hand,quantity_reserved")
            .eq("warehouse_id", parsed.data.warehouse_id)
            .eq("product_id", parsed.data.product_id)
            .eq("batch_no", "")
            .eq("serial_no", "")
            .in("location_id", locations.map((location) => location.id))
          : Promise.resolve({ data: [], error: null }),
        supabase.from("products").select("unit_id").eq("id", parsed.data.product_id).maybeSingle(),
      ]);
      if (balancesResult.error || productResult.error) throw balancesResult.error ?? productResult.error;
      for (const balance of balancesResult.data ?? []) {
        const available = Number(balance.quantity_on_hand) - Number(balance.quantity_reserved);
        availableByLocation.set(balance.location_id, (availableByLocation.get(balance.location_id) ?? 0) + available);
      }
      if (productResult.data?.unit_id) {
        const unitResult = await supabase.from("units").select("code,symbol").eq("id", productResult.data.unit_id).maybeSingle();
        if (unitResult.error) throw unitResult.error;
        unit = unitResult.data?.symbol || unitResult.data?.code || unit;
      }
    }

    const destructive = destructiveTypes.has(parsed.data.adjustment_type);
    const options = locations
      .map((location) => ({ ...location, available: availableByLocation.get(location.id) ?? 0 }))
      .filter((location) => !destructive || location.available > 0)
      .map((location) => ({
        value: location.id,
        available: location.available,
        label: parsed.data.product_id
          ? `${location.code} — ${location.name} — Available ${numberLabel(location.available)} ${unit}`
          : `${location.code} — ${location.name}`,
      }));
    return NextResponse.json({ locations: options });
  } catch (error) {
    logServerError("adjustment:locations", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
