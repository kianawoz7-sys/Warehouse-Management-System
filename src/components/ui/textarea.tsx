import * as React from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("min-h-24 w-full resize-y rounded-[6px] border border-[#c9ccd4] bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-[#1060ff] focus:ring-2 focus:ring-[#1060ff]/15", className)} {...props} />;
}
