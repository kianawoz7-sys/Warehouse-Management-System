import { z } from "zod";

export function toCategorySlug(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const nullableDescription = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? null : value,
  z.string({ error: "Deskripsi harus berupa teks." }).trim().max(2000, "Deskripsi terlalu panjang.").nullable(),
);

const nullableParent = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? null : value,
  z.uuid("Parent kategori tidak valid.").nullable(),
);

export const categorySchema = z.object({
  name: z.string({ error: "Nama kategori wajib diisi." })
    .trim()
    .min(1, "Nama kategori wajib diisi.")
    .max(100, "Nama kategori maksimal 100 karakter."),
  slug: z.string({ error: "Slug kategori wajib diisi." })
    .trim()
    .min(1, "Slug kategori wajib diisi.")
    .transform(toCategorySlug)
    .pipe(z.string().min(1, "Slug kategori wajib diisi.").max(100, "Slug kategori maksimal 100 karakter.").regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug harus menggunakan format lowercase kebab-case.")),
  parent_id: nullableParent,
  description: nullableDescription,
  is_active: z.boolean({ error: "Status kategori tidak valid." }).default(true),
});

export type CategoryInput = z.infer<typeof categorySchema>;
