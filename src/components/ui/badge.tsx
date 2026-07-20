import { cn } from "@/lib/utils";

const tones: Record<string, string> = {
  active: "border-[#b7dfc0] bg-[#edf8ef] text-[#006b1b]",
  completed: "border-[#b7dfc0] bg-[#edf8ef] text-[#006b1b]",
  approved: "border-[#b7dfc0] bg-[#edf8ef] text-[#006b1b]",
  received: "border-[#b7dfc0] bg-[#edf8ef] text-[#006b1b]",
  pending: "border-[#f1d49d] bg-[#fff7e6] text-[#854b00]",
  draft: "border-[#d9dce2] bg-[#f5f6f8] text-[#4c5260]",
  rejected: "border-[#f1b5b7] bg-[#fff0f0] text-[#b4161b]",
  cancelled: "border-[#f1b5b7] bg-[#fff0f0] text-[#b4161b]",
  inactive: "border-[#d9dce2] bg-[#f5f6f8] text-[#626878]",
  in_transit: "border-[#b9cff9] bg-[#edf3ff] text-[#0c56c9]",
  in_progress: "border-[#b9cff9] bg-[#edf3ff] text-[#0c56c9]",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const key = status.toLowerCase().replace(/[\s-]+/g, "_");
  return <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold capitalize", tones[key] ?? "border-[#ccd8f3] bg-[#f1f5ff] text-[#274f9b]", className)}>{status.replace(/_/g, " ")}</span>;
}
