import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess } from "@/lib/auth/access";
import { assertPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { getPublicEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

const schema = z.object({ email: z.email(), full_name: z.string().min(2).max(100), phone: z.string().max(30).optional(), role_code: z.string().min(1).max(100), warehouse_ids: z.array(z.uuid()).max(50) });
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data user tidak valid." }, { status: 400 });
  const access = await requireAccess();
  try { assertPermission(access, PERMISSIONS.userManage); } catch { return NextResponse.json({ error: "Permission ditolak." }, { status: 403 }); }
  if (!access.organizationId) return NextResponse.json({ error: "Akun admin belum terhubung ke organisasi." }, { status: 409 });
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return NextResponse.json({ error: "Service role key belum tersedia. Buat akun Auth melalui Supabase Dashboard." }, { status: 503 });
  const environment = getPublicEnvironment();
  const admin = createAdminClient<Database>(environment.NEXT_PUBLIC_SUPABASE_URL, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: invite, error: inviteError } = await admin.auth.admin.inviteUserByEmail(parsed.data.email, { data: { full_name: parsed.data.full_name } });
  if (inviteError || !invite.user) return NextResponse.json({ error: "Invitation Auth belum berhasil. Email mungkin sudah terdaftar." }, { status: 400 });
  const supabase = await createClient();
  const { error: assignmentError } = await supabase.rpc("admin_assign_user", {
    p_user_id: invite.user.id,
    p_full_name: parsed.data.full_name,
    p_role_code: parsed.data.role_code,
    p_warehouse_ids: parsed.data.warehouse_ids,
  });
  if (assignmentError) return NextResponse.json({ error: "Invitation terkirim, tetapi assignment user belum berhasil. Periksa role dan warehouse yang dipilih." }, { status: 409 });
  if (parsed.data.phone) {
    const { error: profileError } = await supabase.from("profiles").update({ phone: parsed.data.phone }).eq("id", invite.user.id);
    if (profileError) return NextResponse.json({ error: "Invitation dan assignment berhasil, tetapi nomor telepon belum tersimpan." }, { status: 409 });
  }
  return NextResponse.json({ message: "Invitation dikirim dan assignment awal berhasil disimpan." }, { status: 201 });
}
