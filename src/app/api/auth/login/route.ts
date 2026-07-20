import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ email: z.email(), password: z.string().min(6).max(128) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Email atau password tidak valid." }, { status: 400 });

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (process.env.NODE_ENV === "development") console.error("[auth:login]", { code: error.code, message: error.message });
    return NextResponse.json({ error: "Email atau password salah, atau akun belum aktif." }, { status: 401 });
  }
  return NextResponse.json({ ok: true });
}
