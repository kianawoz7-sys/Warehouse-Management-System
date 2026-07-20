import { Skeleton } from "@/components/ui/skeleton";

export default function ResourceLoading() {
  return <div><Skeleton className="h-8 w-52" /><Skeleton className="mt-3 h-4 w-96 max-w-full" /><div className="mt-6 rounded-[6px] border border-[#dfe1e6] bg-white p-4"><Skeleton className="h-10 w-full" /><div className="mt-5 space-y-3">{Array.from({ length: 7 }, (_, index) => <Skeleton key={index} className="h-12 w-full" />)}</div></div></div>;
}
