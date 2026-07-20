const friendlyErrors: Array<[RegExp, string]> = [
  [/permission|row-level security|42501|PERMISSION_DENIED|WAREHOUSE_ACCESS_DENIED/i, "Anda tidak memiliki izin untuk tindakan ini."],
  [/duplicate|unique|23505/i, "Data dengan kode atau nomor tersebut sudah digunakan."],
  [/insufficient|not enough|stock/i, "Stok tersedia tidak mencukupi."],
  [/foreign key|23503/i, "Data masih digunakan oleh transaksi lain dan tidak dapat dihapus."],
  [/session|jwt|auth/i, "Sesi Anda berakhir. Silakan masuk kembali."],
  [/function.*does not exist|PGRST202/i, "Operasi database untuk transaksi ini belum tersedia."],
];

export function toUserMessage(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : typeof error === "string"
      ? error
      : error && typeof error === "object" && "message" in error && typeof error.message === "string"
        ? error.message
        : "";
  return friendlyErrors.find(([pattern]) => pattern.test(message))?.[1]
    ?? "Operasi belum berhasil. Periksa data lalu coba lagi.";
}

export function isAuthorizationError(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : error && typeof error === "object" && "message" in error && typeof error.message === "string"
      ? error.message
      : String(error ?? "");
  return /permission|row-level security|42501|PERMISSION_DENIED|WAREHOUSE_ACCESS_DENIED/i.test(message);
}

export function logServerError(scope: string, error: unknown) {
  if (process.env.NODE_ENV !== "development") return;
  const source = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const diagnostic = {
    name: error instanceof Error ? error.name : undefined,
    code: typeof source.code === "string" ? source.code : undefined,
    message: error instanceof Error ? error.message : typeof source.message === "string" ? source.message : String(error),
    details: typeof source.details === "string" ? source.details : undefined,
    hint: typeof source.hint === "string" ? source.hint : undefined,
  };
  const output = `[${scope}] ${JSON.stringify(diagnostic)}`;
  if (isAuthorizationError(error)) console.warn(output);
  else console.error(output);
}
