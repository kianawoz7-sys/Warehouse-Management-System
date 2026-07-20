import type { Metadata } from "next";
import { PackageCheck } from "lucide-react";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = { title: "Masuk" };

export default function LoginPage() {
  return (
    <main className="grid min-h-[100dvh] bg-white lg:grid-cols-[1fr_520px]">
      <section className="relative hidden overflow-hidden bg-[#111318] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "linear-gradient(#506078 1px, transparent 1px), linear-gradient(90deg, #506078 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
        <div className="relative flex items-center gap-3 text-lg font-bold"><span className="grid size-9 place-items-center rounded-[6px] bg-[#1060ff]"><PackageCheck size={21} /></span>StockFlow</div>
        <div className="relative max-w-xl">
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-[#8db4ff]">Warehouse operations platform</p>
          <h1 className="text-4xl font-bold leading-tight">Stok akurat. Pergerakan barang dapat dilacak.</h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-[#b9bdc8]">Kelola penerimaan, penyimpanan, picking, transfer, dan pengiriman dari satu ruang kerja operasional.</p>
        </div>
        <p className="relative text-xs text-[#858b98]">PT StockFlow Distribution · Sistem internal</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12 sm:px-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-3 lg:hidden"><span className="grid size-9 place-items-center rounded-[6px] bg-[#1060ff] text-white"><PackageCheck size={21} /></span><span className="text-lg font-bold">StockFlow</span></div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#1060ff]">Akses aman</p>
          <h2 className="text-3xl font-bold tracking-tight">Masuk ke workspace</h2>
          <p className="mt-2 text-sm leading-6 text-[#626878]">Gunakan akun yang telah dibuat oleh Super Admin.</p>
          <LoginForm />
          <p className="mt-8 border-t border-[#eceef2] pt-5 text-xs leading-5 text-[#737987]">Tidak tersedia pendaftaran publik. Hubungi administrator organisasi jika akses Anda belum aktif.</p>
        </div>
      </section>
    </main>
  );
}
