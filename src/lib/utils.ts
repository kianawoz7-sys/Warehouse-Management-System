import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(value: unknown, maximumFractionDigits = 2) {
  const number = typeof value === "number" ? value : Number(value ?? 0);
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits }).format(Number.isFinite(number) ? number : 0);
}

export function formatDate(value: unknown, includeTime = false) {
  if (!value) return "—";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", includeTime
    ? { dateStyle: "medium", timeStyle: "short" }
    : { dateStyle: "medium" }).format(date);
}

export function humanize(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function getString(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return value === null || value === undefined ? "" : String(value);
}
