import { z } from "zod";

const nullableText = (label: string, max = 255) => z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? null : value,
  z.string({ error: `${label} harus berupa teks.` }).trim().max(max, `${label} terlalu panjang.`).nullable(),
);

const nullableUuid = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? null : value,
  z.uuid("Manager warehouse tidak valid.").nullable(),
);

const nullableCapacity = z.preprocess(
  (value) => value === "" || value === null || value === undefined ? null : value,
  z.coerce.number({ error: "Kapasitas harus berupa angka." })
    .finite("Kapasitas harus berupa angka yang valid.")
    .min(0, "Kapasitas harus berupa angka 0 atau lebih.")
    .nullable(),
);

export const warehouseSchema = z.object({
  code: z.string({ error: "Kode warehouse wajib diisi." })
    .trim()
    .min(1, "Kode warehouse wajib diisi.")
    .max(50, "Kode warehouse maksimal 50 karakter.")
    .transform((value) => value.toUpperCase()),
  name: z.string({ error: "Nama warehouse wajib diisi." })
    .trim()
    .min(1, "Nama warehouse wajib diisi.")
    .max(100, "Nama warehouse maksimal 100 karakter."),
  address: nullableText("Alamat", 2000),
  city: nullableText("Kota", 100),
  province: nullableText("Provinsi", 100),
  postal_code: nullableText("Kode pos", 20),
  phone: nullableText("Telepon", 30),
  manager_user_id: nullableUuid,
  capacity: nullableCapacity,
  status: z.preprocess(
    (value) => typeof value === "string" ? value.trim().toLowerCase() : value,
    z.enum(["active", "inactive", "maintenance"], { error: "Status warehouse tidak valid." }),
  ),
});

export type WarehouseInput = z.infer<typeof warehouseSchema>;
