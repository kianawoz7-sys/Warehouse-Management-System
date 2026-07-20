import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardAreaLoading() {
  return <div aria-label="Memuat halaman" aria-busy="true"><Skeleton className="h-8 w-52" /><Skeleton className="mt-3 h-4 w-96 max-w-full" /><div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-28 w-full" />)}</div><Skeleton className="mt-4 h-80 w-full" /></div>;
}
