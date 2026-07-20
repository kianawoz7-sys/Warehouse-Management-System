import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn("h-10 w-full rounded-[6px] border border-[#c9ccd4] bg-white px-3 text-sm text-[#17181c] shadow-sm outline-none placeholder:text-[#858b98] focus:border-[#1060ff] focus:ring-2 focus:ring-[#1060ff]/15 disabled:bg-[#f2f3f5]", className)}
      {...props}
    />
  );
}
