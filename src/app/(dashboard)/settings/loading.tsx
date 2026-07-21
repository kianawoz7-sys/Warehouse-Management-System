import { Skeleton } from "@/components/ui/skeleton";

export default function SettingsLoading() {
  return <div aria-label="Memuat settings" aria-busy="true"><Skeleton className="h-8 w-48" /><Skeleton className="mt-3 h-4 w-96 max-w-full" /><div className="mt-6 grid gap-4 xl:grid-cols-2"><Skeleton className="h-56 w-full" /><Skeleton className="h-56 w-full" /></div><Skeleton className="mt-4 h-24 w-full" /></div>;
}
