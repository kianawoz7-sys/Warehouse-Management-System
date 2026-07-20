export function csvCell(value: unknown) {
  const raw = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  const text = raw.replace(/\0/g, "");
  const injectionSafe = /^[\s\uFEFF]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${injectionSafe.replace(/"/g, '""')}"`;
}
