import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const querySchema = z.object({
  warehouse_id: z.uuid(),
  product_id: z.uuid().optional(),
  kind: z.enum(["source", "destination"]),
});

function numberLabel(value: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 4 }).format(value);
}

function destinationPriority(location: { code: string; name: string; location_type: string }) {
  if (location.location_type === "receiving") return 0;
  if (location.location_type === "storage") return 1;
  if (/bin/i.test(`${location.code} ${location.name}`)) return 2;
  return 3;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    warehouse_id: url.searchParams.get("warehouse_id"),
    product_id: url.searchParams.get("product_id") || undefined,
    kind: url.searchParams.get("kind"),
  });
  if (!parsed.success) return NextResponse.json({ error: "Parameter lokasi transfer tidak valid." }, { status: 400 });
  if (parsed.data.kind === "source" && !parsed.data.product_id) return NextResponse.json({ error: "Pilih produk untuk memuat lokasi sumber." }, { status: 400 });

  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.transferCreate);
    const supabase = await createClient();
    const locationsResult = await supabase
      .from("warehouse_locations")
      .select("id,code,name,location_type")
      .eq("warehouse_id", parsed.data.warehouse_id)
      .eq("can_store_stock", true)
      .eq("status", "available")
      .limit(1000);
    if (locationsResult.error) throw locationsResult.error;
    const locations = locationsResult.data ?? [];

    if (parsed.data.kind === "destination") {
      const options = [...locations]
        .sort((left, right) => destinationPriority(left) - destinationPriority(right) || left.code.localeCompare(right.code))
        .map((location) => ({ value: location.id, label: `${location.code} — ${location.name}` }));
      return NextResponse.json({ locations: options });
    }

    const productId = parsed.data.product_id!;
    const [balancesResult, productResult] = await Promise.all([
      locations.length
        ? supabase.from("inventory_balances").select("location_id,quantity_on_hand,quantity_reserved").eq("warehouse_id", parsed.data.warehouse_id).eq("product_id", productId).in("location_id", locations.map((location) => location.id))
        : Promise.resolve({ data: [], error: null }),
      supabase.from("products").select("unit_id").eq("id", productId).maybeSingle(),
    ]);
    if (balancesResult.error || productResult.error) throw balancesResult.error ?? productResult.error;
    const unitResult = productResult.data?.unit_id
      ? await supabase.from("units").select("code,symbol").eq("id", productResult.data.unit_id).maybeSingle()
      : { data: null, error: null };
    if (unitResult.error) throw unitResult.error;
    const unit = unitResult.data?.symbol || unitResult.data?.code || "unit";
    const availableByLocation = new Map<string, number>();
    for (const balance of balancesResult.data ?? []) {
      const available = Number(balance.quantity_on_hand) - Number(balance.quantity_reserved);
      availableByLocation.set(balance.location_id, (availableByLocation.get(balance.location_id) ?? 0) + available);
    }
    const options = locations
      .map((location) => ({ ...location, available: availableByLocation.get(location.id) ?? 0 }))
      .filter((location) => location.available > 0)
      .sort((left, right) => left.code.localeCompare(right.code))
      .map((location) => ({ value: location.id, available: location.available, label: `${location.code} — Available ${numberLabel(location.available)} ${unit}` }));
    return NextResponse.json({ locations: options });
  } catch (error) {
    logServerError("transfer:locations", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: 403 });
  }
}
