import Link from "next/link";
import { ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";

export default async function UnauthorizedPage({ searchParams }: { searchParams: Promise<{ permission?: string; reason?: string }> }) {
  const query = await searchParams;
  return <main className="grid min-h-[100dvh] place-items-center bg-[#f7f8fa] p-6"><div className="w-full max-w-md rounded-[6px] border border-[#dfe1e6] bg-white p-8 text-center shadow-sm"><span className="mx-auto grid size-12 place-items-center rounded-full bg-[#fff0f0] text-[#c5181e]"><ShieldX size={24} /></span><h1 className="mt-4 text-xl font-bold">Akses tidak diizinkan</h1><p className="mt-2 text-sm leading-6 text-[#626878]">{query.reason === "inactive" ? "Akun Anda sedang tidak aktif. Hubungi administrator organisasi." : "Role Anda tidak memiliki permission untuk membuka halaman atau menjalankan tindakan ini."}</p>{query.permission ? <p className="technical-number mt-3 rounded bg-[#f4f5f7] px-2 py-1 text-xs text-[#555b68]">{query.permission}</p> : null}<Button asChild className="mt-6"><Link href="/dashboard">Kembali ke dashboard</Link></Button></div></main>;
}
