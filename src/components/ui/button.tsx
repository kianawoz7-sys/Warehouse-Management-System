import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-[6px] px-3 text-sm font-semibold transition duration-200 disabled:pointer-events-none disabled:opacity-50 active:translate-y-px",
  {
    variants: {
      variant: {
        default: "bg-[#1060ff] text-white shadow-sm hover:bg-[#0c56e9] hover:shadow",
        outline: "border border-[#c9ccd4] bg-white text-[#202329] hover:border-[#9da2af] hover:bg-[#fafafa]",
        ghost: "text-[#414651] hover:bg-[#eef1f6] hover:text-[#17181c]",
        destructive: "bg-[#e52228] text-white hover:bg-[#c91d22]",
      },
      size: {
        default: "h-9",
        sm: "h-8 min-h-8 px-2.5 text-xs",
        lg: "h-11 px-4",
        icon: "size-9 min-h-9 px-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}
