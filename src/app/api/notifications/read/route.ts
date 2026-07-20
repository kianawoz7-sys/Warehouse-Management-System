import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ all: z.boolean().optional(), id: z.uuid().optional() }).refine((value) => value.all || value.id);

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  const access = await requireAccess();
  const supabase = await createClient();
  let query = supabase.from("notifications").update({ is_read: true, read_at: new Date().toISOString() }).eq("user_id", access.userId);
  if (!parsed.data.all && parsed.data.id) query = query.eq("id", parsed.data.id);
  const { error } = await query;
  return error ? NextResponse.json({ error: "Notifikasi belum dapat diperbarui." }, { status: 400 }) : NextResponse.json({ ok: true });
}
