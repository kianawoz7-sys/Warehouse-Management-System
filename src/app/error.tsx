"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <main className="grid min-h-[70dvh] place-items-center p-6"><div className="max-w-md text-center"><AlertTriangle className="mx-auto text-[#c5181e]" size={36} /><h1 className="mt-4 text-xl font-bold">Halaman belum dapat dimuat</h1><p className="mt-2 text-sm leading-6 text-[#626878]">Terjadi kendala saat memuat data. Tidak ada perubahan yang disimpan.</p><Button className="mt-5" onClick={reset}>Coba lagi</Button></div></main>;
}
