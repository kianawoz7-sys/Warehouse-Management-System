import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { isAuthorizationError, logServerError, toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

const schema = z.object({
  adjustment_approval_threshold: z.number().int().min(0).max(1_000_000_000),
  default_currency: z.enum(["IDR", "USD", "SGD", "MYR"]),
});

type SettingInsert = Database["public"]["Tables"]["system_settings"]["Insert"];

export async function PUT(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Settings tidak valid. Gunakan integer minimal 0 dan currency yang tersedia." }, { status: 400 });
  try {
    const access = await requireAccess();
    assertPermission(access, PERMISSIONS.settingsManage);
    if (!access.organizationId) return NextResponse.json({ error: "Organization aktif tidak tersedia." }, { status: 403 });
    const now = new Date().toISOString();
    const rows: SettingInsert[] = [
      {
        organization_id: access.organizationId,
        setting_key: "adjustment_approval_threshold",
        setting_value: { quantity: parsed.data.adjustment_approval_threshold },
        description: "Quantity difference requiring manager approval",
        updated_by: access.userId,
        updated_at: now,
      },
      {
        organization_id: access.organizationId,
        setting_key: "default_currency",
        setting_value: { code: parsed.data.default_currency },
        description: "Default currency",
        updated_by: access.userId,
        updated_at: now,
      },
    ];
    const supabase = await createClient();
    const result = await supabase.from("system_settings").upsert(rows, { onConflict: "organization_id,setting_key" }).select("setting_key,updated_at");
    if (result.error) throw result.error;
    if ((result.data ?? []).length !== rows.length) return NextResponse.json({ error: "Tidak seluruh settings berhasil disimpan." }, { status: 409 });
    revalidatePath("/settings");
    if (process.env.NODE_ENV === "development") console.info("[admin:settings:update]", { actor_user_id: access.userId, setting_keys: rows.map((row) => row.setting_key) });
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("settings:update", error);
    return NextResponse.json({ error: toUserMessage(error) }, { status: isAuthorizationError(error) ? 403 : 400 });
  }
}
