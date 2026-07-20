import Link from "next/link";
import { PackageX } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return <main className="grid min-h-[70dvh] place-items-center p-6"><div className="text-center"><PackageX className="mx-auto text-[#737987]" size={38} /><h1 className="mt-4 text-2xl font-bold">Data tidak ditemukan</h1><p className="mt-2 text-sm text-[#626878]">Record mungkin telah dinonaktifkan atau berada di luar akses warehouse Anda.</p><Button asChild className="mt-5"><Link href="/dashboard">Ke dashboard</Link></Button></div></main>;
}
