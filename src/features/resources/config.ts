import { PERMISSIONS } from "@/lib/auth/permissions";
import type { Database } from "@/types/database.types";

export type TableName = keyof Database["public"]["Tables"];

export type FieldConfig = {
  name: string;
  label: string;
  type: "text" | "textarea" | "number" | "boolean" | "date" | "select" | "relation";
  required?: boolean;
  placeholder?: string;
  options?: Array<{ label: string; value: string }>;
  relation?: { table: TableName; value: string; label: string };
  defaultValue?: string | number | boolean;
  min?: number;
  max?: number;
};

export type ResourceConfig = {
  slug: string;
  table: TableName;
  title: string;
  singular: string;
  description: string;
  viewPermission?: string;
  createPermission?: string;
  updatePermission?: string;
  searchable: string[];
  columns: Array<{ key: string; label: string; kind?: "status" | "number" | "date" | "boolean" | "code" | "hierarchy" | "parent" }>;
  fields: FieldConfig[];
  allowCreate?: boolean;
  allowEdit?: boolean;
  showDetail?: boolean;
  deactivateOnly?: boolean;
  workflow?: "receiving" | "outbound" | "picking" | "packing" | "transfer" | "adjustment" | "opname" | "approval";
  sortColumn?: string;
  emptyState?: { title: string; description: string; actionLabel?: string };
};

const activeField: FieldConfig = { name: "is_active", label: "Status aktif", type: "boolean", defaultValue: true };

export const resources: Record<string, ResourceConfig> = {
  warehouses: {
    slug: "warehouses", table: "warehouses", title: "Warehouses", singular: "Warehouse",
    description: "Kelola gudang, alamat, kapasitas, dan area operasional.",
    viewPermission: PERMISSIONS.warehouseView, createPermission: PERMISSIONS.warehouseManage, updatePermission: PERMISSIONS.warehouseManage,
    searchable: ["name", "code", "city"],
    columns: [{ key: "code", label: "Kode", kind: "code" }, { key: "name", label: "Nama" }, { key: "city", label: "Kota" }, { key: "province", label: "Provinsi" }, { key: "status", label: "Status", kind: "status" }, { key: "updated_at", label: "Diperbarui", kind: "date" }],
    fields: [{ name: "code", label: "Kode warehouse", type: "text", required: true, placeholder: "JKT" }, { name: "name", label: "Nama warehouse", type: "text", required: true }, { name: "address", label: "Alamat", type: "textarea" }, { name: "city", label: "Kota", type: "text" }, { name: "province", label: "Provinsi", type: "text" }, { name: "postal_code", label: "Kode pos", type: "text" }, { name: "phone", label: "Telepon", type: "text" }, { name: "manager_user_id", label: "Manager warehouse", type: "relation", relation: { table: "profiles", value: "id", label: "full_name" } }, { name: "capacity", label: "Kapasitas", type: "number", min: 0 }, { name: "status", label: "Status", type: "select", required: true, options: ["active", "inactive", "maintenance"].map((value) => ({ label: value.replace(/_/g, " ").toUpperCase(), value })) }],
    allowCreate: true, allowEdit: true, deactivateOnly: true,
  },
  categories: {
    slug: "categories", table: "product_categories", title: "Categories", singular: "Kategori",
    description: "Taksonomi produk bertingkat untuk pelaporan dan pencarian.",
    viewPermission: PERMISSIONS.productView, createPermission: PERMISSIONS.productCreate, updatePermission: PERMISSIONS.productUpdate,
    searchable: ["name", "slug"], columns: [{ key: "name", label: "Nama", kind: "hierarchy" }, { key: "slug", label: "Slug", kind: "code" }, { key: "parent_name", label: "Parent", kind: "parent" }, { key: "is_active", label: "Status", kind: "boolean" }],
    fields: [{ name: "name", label: "Nama kategori", type: "text", required: true, placeholder: "Aksesori Komputer" }, { name: "slug", label: "Slug kategori", type: "text", required: true, placeholder: "aksesori-komputer" }, { name: "parent_id", label: "Parent kategori", type: "relation", relation: { table: "product_categories", value: "id", label: "name" } }, { name: "description", label: "Deskripsi", type: "textarea" }, activeField], allowCreate: true, allowEdit: true, deactivateOnly: true,
  },
  units: {
    slug: "units", table: "units", title: "Units", singular: "Satuan",
    description: "Master satuan produk untuk pembelian, penyimpanan, dan transaksi inventory.",
    viewPermission: PERMISSIONS.productView, createPermission: PERMISSIONS.productCreate, updatePermission: PERMISSIONS.productUpdate,
    searchable: ["code", "name", "symbol"],
    columns: [{ key: "code", label: "Kode", kind: "code" }, { key: "name", label: "Nama" }, { key: "symbol", label: "Simbol", kind: "code" }, { key: "updated_at", label: "Diperbarui", kind: "date" }],
    fields: [{ name: "code", label: "Kode satuan", type: "text", required: true, placeholder: "PCS" }, { name: "name", label: "Nama satuan", type: "text", required: true, placeholder: "Pieces" }, { name: "symbol", label: "Simbol", type: "text", placeholder: "pcs" }],
    allowCreate: true, allowEdit: true,
    emptyState: { title: "Belum ada satuan", description: "Tambahkan satuan sebelum membuat produk agar quantity dapat dicatat dengan benar.", actionLabel: "Buat satuan pertama" },
  },
  products: {
    slug: "products", table: "products", title: "Products", singular: "Produk",
    description: "Master SKU, barcode, dimensi, unit, dan batas minimum stok.",
    viewPermission: PERMISSIONS.productView, createPermission: PERMISSIONS.productCreate, updatePermission: PERMISSIONS.productUpdate,
    searchable: ["sku", "name", "brand"],
    columns: [{ key: "sku", label: "SKU", kind: "code" }, { key: "name", label: "Nama" }, { key: "brand", label: "Merek" }, { key: "minimum_stock", label: "Min. stok", kind: "number" }, { key: "track_batch", label: "Batch", kind: "boolean" }, { key: "is_active", label: "Status", kind: "boolean" }, { key: "updated_at", label: "Diperbarui", kind: "date" }],
    fields: [{ name: "sku", label: "SKU", type: "text", required: true, placeholder: "ACC-USB-C-001" }, { name: "name", label: "Nama produk", type: "text", required: true }, { name: "description", label: "Deskripsi", type: "textarea" }, { name: "category_id", label: "Kategori", type: "relation", relation: { table: "product_categories", value: "id", label: "name" } }, { name: "unit_id", label: "Satuan", type: "relation", relation: { table: "units", value: "id", label: "name" } }, { name: "brand", label: "Merek", type: "text" }, { name: "purchase_price", label: "Harga beli", type: "number", min: 0 }, { name: "selling_price", label: "Harga jual", type: "number", min: 0 }, { name: "weight", label: "Berat (kg)", type: "number", min: 0 }, { name: "length", label: "Panjang (cm)", type: "number", min: 0 }, { name: "width", label: "Lebar (cm)", type: "number", min: 0 }, { name: "height", label: "Tinggi (cm)", type: "number", min: 0 }, { name: "minimum_stock", label: "Minimum stock", type: "number", min: 0 }, { name: "maximum_stock", label: "Maximum stock", type: "number", min: 0 }, { name: "track_batch", label: "Track batch", type: "boolean", defaultValue: false }, { name: "track_serial", label: "Track serial", type: "boolean", defaultValue: false }, { name: "track_expiry", label: "Track expiry", type: "boolean", defaultValue: false }, activeField], allowCreate: true, allowEdit: true, deactivateOnly: true,
  },
  suppliers: {
    slug: "suppliers", table: "suppliers", title: "Suppliers", singular: "Supplier",
    description: "Data pemasok, kontak, dan status kerja sama.",
    viewPermission: PERMISSIONS.supplierView, createPermission: PERMISSIONS.supplierManage, updatePermission: PERMISSIONS.supplierManage,
    searchable: ["name", "code", "contact_name", "email"], columns: [{ key: "code", label: "Kode", kind: "code" }, { key: "name", label: "Supplier" }, { key: "contact_name", label: "Kontak" }, { key: "email", label: "Email" }, { key: "phone", label: "Telepon" }, { key: "city", label: "Kota" }, { key: "is_active", label: "Status", kind: "boolean" }],
    fields: [{ name: "code", label: "Kode supplier", type: "text", required: true }, { name: "name", label: "Nama supplier", type: "text", required: true }, { name: "contact_name", label: "Nama kontak", type: "text" }, { name: "email", label: "Email", type: "text" }, { name: "phone", label: "Telepon", type: "text" }, { name: "address", label: "Alamat", type: "textarea" }, { name: "city", label: "Kota", type: "text" }, { name: "notes", label: "Catatan", type: "textarea" }, activeField], allowCreate: true, allowEdit: true, deactivateOnly: true,
  },
  inventory: {
    slug: "inventory", table: "inventory_balances", title: "Inventory", singular: "Saldo inventory",
    description: "Saldo stok terkini per produk, warehouse, dan lokasi. Angka tidak dapat diedit langsung.",
    viewPermission: PERMISSIONS.inventoryView, searchable: ["product_id"],
    columns: [{ key: "sku", label: "SKU", kind: "code" }, { key: "product_name", label: "Produk" }, { key: "warehouse_label", label: "Warehouse" }, { key: "location_label", label: "Location" }, { key: "quantity_on_hand", label: "On Hand", kind: "number" }, { key: "quantity_reserved", label: "Reserved", kind: "number" }, { key: "quantity_available", label: "Available", kind: "number" }, { key: "quantity_damaged", label: "Damaged", kind: "number" }, { key: "quantity_quarantine", label: "Quarantine", kind: "number" }, { key: "updated_at", label: "Updated At", kind: "date" }], fields: [], allowCreate: false, allowEdit: false, sortColumn: "updated_at",
  },
  receiving: {
    slug: "receiving", table: "goods_receipts", title: "Receiving", singular: "Goods receipt", description: "Penerimaan barang supplier sampai putaway ke lokasi penyimpanan.",
    viewPermission: PERMISSIONS.receivingView, createPermission: PERMISSIONS.receivingCreate, updatePermission: PERMISSIONS.receivingComplete, searchable: ["receipt_number", "reference_number"],
    columns: [{ key: "receipt_number", label: "Nomor", kind: "code" }, { key: "supplier_name", label: "Supplier" }, { key: "warehouse_label", label: "Warehouse" }, { key: "receipt_date", label: "Tanggal", kind: "date" }, { key: "status", label: "Status", kind: "status" }, { key: "created_at", label: "Dibuat", kind: "date" }],
    fields: [{ name: "supplier_id", label: "Supplier", type: "relation", required: true, relation: { table: "suppliers", value: "id", label: "name" } }, { name: "warehouse_id", label: "Warehouse tujuan", type: "relation", required: true, relation: { table: "warehouses", value: "id", label: "name" } }, { name: "reference_number", label: "Nomor referensi", type: "text" }, { name: "receipt_date", label: "Tanggal penerimaan", type: "date", required: true }, { name: "notes", label: "Catatan", type: "textarea" }], allowCreate: true, allowEdit: true, workflow: "receiving",
  },
  outbound: {
    slug: "outbound", table: "outbound_orders", title: "Outbound", singular: "Outbound order", description: "Reservasi, picking, packing, dan pengiriman barang pelanggan.",
    viewPermission: PERMISSIONS.outboundView, createPermission: PERMISSIONS.outboundCreate, updatePermission: PERMISSIONS.outboundComplete, searchable: ["outbound_number", "customer_name", "reference_number"],
    columns: [{ key: "outbound_number", label: "Nomor", kind: "code" }, { key: "customer_name", label: "Pelanggan" }, { key: "warehouse_label", label: "Warehouse" }, { key: "status", label: "Status", kind: "status" }, { key: "created_at", label: "Dibuat", kind: "date" }],
    fields: [{ name: "customer_name", label: "Nama pelanggan", type: "text", required: true }, { name: "warehouse_id", label: "Warehouse", type: "relation", required: true, relation: { table: "warehouses", value: "id", label: "name" } }, { name: "reference_number", label: "Nomor referensi", type: "text" }, { name: "shipping_address", label: "Alamat pengiriman", type: "textarea", required: true }, { name: "notes", label: "Catatan", type: "textarea" }], allowCreate: true, allowEdit: true, workflow: "outbound",
  },
  picking: {
    slug: "picking", table: "picking_lists", title: "Picking", singular: "Picking task", description: "Tugas pengambilan barang dengan lokasi sumber yang jelas.", viewPermission: PERMISSIONS.pickingView, updatePermission: PERMISSIONS.pickingManage, searchable: ["picking_number"],
    columns: [{ key: "picking_number", label: "Nomor", kind: "code" }, { key: "outbound_number", label: "Outbound", kind: "code" }, { key: "warehouse_label", label: "Warehouse" }, { key: "picker_name", label: "Picker" }, { key: "status", label: "Status", kind: "status" }, { key: "started_at", label: "Mulai", kind: "date" }, { key: "completed_at", label: "Selesai", kind: "date" }], fields: [], allowCreate: false, allowEdit: true, workflow: "picking",
  },
  packing: {
    slug: "packing", table: "packing_orders", title: "Packing", singular: "Packing order", description: "Antrean pengemasan dan informasi paket siap kirim.", viewPermission: PERMISSIONS.packingView, updatePermission: PERMISSIONS.packingManage, searchable: ["packing_number", "tracking_number"],
    columns: [{ key: "packing_number", label: "Nomor", kind: "code" }, { key: "outbound_number", label: "Outbound", kind: "code" }, { key: "customer_name", label: "Customer" }, { key: "warehouse_label", label: "Warehouse" }, { key: "packer_name", label: "Packer" }, { key: "status", label: "Status", kind: "status" }, { key: "created_at", label: "Dibuat", kind: "date" }], fields: [], allowCreate: false, allowEdit: true, workflow: "packing",
  },
  transfers: {
    slug: "transfers", table: "stock_transfers", title: "Transfers", singular: "Stock transfer", description: "Transfer antarlokasi atau antarwarehouse dengan validasi stok sumber.", viewPermission: PERMISSIONS.transferView, createPermission: PERMISSIONS.transferCreate, updatePermission: PERMISSIONS.transferCreate, searchable: ["transfer_number"],
    columns: [{ key: "transfer_number", label: "Nomor", kind: "code" }, { key: "source_warehouse_label", label: "Asal" }, { key: "destination_warehouse_label", label: "Tujuan" }, { key: "status", label: "Status", kind: "status" }, { key: "created_at", label: "Dibuat", kind: "date" }],
    fields: [{ name: "source_warehouse_id", label: "Warehouse asal", type: "relation", required: true, relation: { table: "warehouses", value: "id", label: "name" } }, { name: "destination_warehouse_id", label: "Warehouse tujuan", type: "relation", required: true, relation: { table: "warehouses", value: "id", label: "name" } }, { name: "notes", label: "Catatan", type: "textarea" }], allowCreate: true, allowEdit: true, workflow: "transfer",
  },
  "stock-adjustments": {
    slug: "stock-adjustments", table: "stock_adjustments", title: "Stock Adjustments", singular: "Stock adjustment", description: "Koreksi stok berbukti dengan approval sesuai ambang organisasi.", viewPermission: PERMISSIONS.inventoryView, createPermission: PERMISSIONS.inventoryAdjust, updatePermission: PERMISSIONS.inventoryAdjust, searchable: ["adjustment_number", "reason"],
    columns: [{ key: "adjustment_number", label: "Nomor", kind: "code" }, { key: "warehouse_label", label: "Warehouse" }, { key: "adjustment_type", label: "Tipe", kind: "status" }, { key: "reason", label: "Alasan" }, { key: "status", label: "Status", kind: "status" }, { key: "created_at", label: "Dibuat", kind: "date" }],
    fields: [{ name: "warehouse_id", label: "Warehouse", type: "relation", required: true, relation: { table: "warehouses", value: "id", label: "name" } }, { name: "adjustment_type", label: "Tipe", type: "select", required: true, options: ["increase", "decrease", "damaged", "lost", "found", "correction"].map((value) => ({ label: value.toUpperCase(), value })) }, { name: "reason", label: "Alasan", type: "textarea", required: true }], allowCreate: true, allowEdit: true, workflow: "adjustment",
  },
  "stock-opname": {
    slug: "stock-opname", table: "stock_opnames", title: "Stock Opname", singular: "Stock opname", description: "Sesi perhitungan fisik, review selisih, dan adjustment terkontrol.", viewPermission: PERMISSIONS.opnameView, createPermission: PERMISSIONS.opnameCreate, updatePermission: PERMISSIONS.opnameCreate, searchable: ["opname_number"],
    columns: [{ key: "opname_number", label: "Nomor", kind: "code" }, { key: "warehouse_label", label: "Warehouse" }, { key: "location_label", label: "Lokasi" }, { key: "status", label: "Status", kind: "status" }, { key: "started_at", label: "Mulai", kind: "date" }, { key: "completed_at", label: "Selesai", kind: "date" }],
    fields: [{ name: "warehouse_id", label: "Warehouse", type: "relation", required: true, relation: { table: "warehouses", value: "id", label: "name" } }, { name: "location_id", label: "Zona atau lokasi", type: "relation", required: true, relation: { table: "warehouse_locations", value: "id", label: "name" } }, { name: "notes", label: "Catatan", type: "textarea" }], allowCreate: true, allowEdit: true, workflow: "opname",
  },
  approvals: {
    slug: "approvals", table: "approval_requests", title: "Approvals", singular: "Approval", description: "Inbox keputusan untuk transaksi yang memerlukan otorisasi.", viewPermission: PERMISSIONS.approvalView, updatePermission: PERMISSIONS.approvalManage, searchable: ["approval_type", "reference_type"],
    columns: [{ key: "approval_type", label: "Tipe" }, { key: "reference_label", label: "Referensi", kind: "code" }, { key: "requested_by_name", label: "Requester" }, { key: "status", label: "Status", kind: "status" }, { key: "requested_at", label: "Diminta", kind: "date" }], fields: [], allowCreate: false, allowEdit: true, workflow: "approval",
  },
  notifications: {
    slug: "notifications", table: "notifications", title: "Notifications", singular: "Notifikasi", description: "Pembaruan operasional dan item yang membutuhkan perhatian.", searchable: ["title", "message", "notification_type"],
    columns: [{ key: "title", label: "Judul" }, { key: "message", label: "Pesan" }, { key: "notification_type", label: "Tipe", kind: "status" }, { key: "is_read", label: "Dibaca", kind: "boolean" }, { key: "created_at", label: "Waktu", kind: "date" }], fields: [], allowCreate: false, allowEdit: false,
  },
  "audit-logs": {
    slug: "audit-logs", table: "audit_logs", title: "Audit Logs", singular: "Audit log", description: "Riwayat immutable untuk aktivitas bisnis penting.", viewPermission: PERMISSIONS.auditView, searchable: ["action", "entity_type", "entity_id"],
    columns: [{ key: "user_name", label: "User" }, { key: "action", label: "Action", kind: "status" }, { key: "entity_type", label: "Entity" }, { key: "entity_label", label: "Dokumen", kind: "code" }, { key: "created_at", label: "Timestamp", kind: "date" }], fields: [], allowCreate: false, allowEdit: false,
  },
  movements: {
    slug: "movements", table: "inventory_movements", title: "Inventory Movements", singular: "Movement",
    description: "Histori immutable perubahan dan perpindahan inventory.", viewPermission: PERMISSIONS.inventoryView,
    searchable: ["movement_number", "movement_type", "reference_type"],
    columns: [{ key: "movement_number", label: "Nomor", kind: "code" }, { key: "movement_type", label: "Tipe", kind: "status" }, { key: "product_label", label: "Produk" }, { key: "quantity", label: "Quantity", kind: "number" }, { key: "source_location_label", label: "Lokasi asal" }, { key: "destination_location_label", label: "Lokasi tujuan" }, { key: "reference_label", label: "Referensi", kind: "code" }, { key: "created_by_name", label: "Dibuat oleh" }, { key: "created_at", label: "Waktu", kind: "date" }],
    fields: [], allowCreate: false, allowEdit: false, showDetail: false,
  },
  users: {
    slug: "users", table: "profiles", title: "Users", singular: "User", description: "Profil pengguna, status, role, dan assignment warehouse.", viewPermission: PERMISSIONS.userView, updatePermission: PERMISSIONS.userManage, searchable: ["full_name", "email"],
    columns: [{ key: "full_name", label: "Nama lengkap" }, { key: "email", label: "Email" }, { key: "role_label", label: "Role" }, { key: "warehouse_access_label", label: "Warehouse access" }, { key: "is_active", label: "Status", kind: "boolean" }, { key: "last_sign_in_at", label: "Last sign in", kind: "date" }, { key: "created_at", label: "Created at", kind: "date" }],
    fields: [{ name: "full_name", label: "Nama lengkap", type: "text", required: true }, { name: "phone", label: "Telepon", type: "text" }, { name: "avatar_url", label: "Avatar URL", type: "text" }, activeField], allowCreate: false, allowEdit: true,
    emptyState: { title: "Belum ada user", description: "Undang user untuk mulai mengatur role dan akses warehouse.", actionLabel: "Undang user" },
  },
  roles: {
    slug: "roles", table: "roles", title: "Roles", singular: "Role", description: "Role terpusat dan matriks permission organisasi.", viewPermission: PERMISSIONS.userView, createPermission: PERMISSIONS.userManage, updatePermission: PERMISSIONS.userManage, searchable: ["name", "code"],
    columns: [{ key: "code", label: "Kode", kind: "code" }, { key: "name", label: "Nama" }, { key: "description", label: "Deskripsi" }, { key: "is_system", label: "Built-in", kind: "boolean" }, { key: "user_count", label: "Jumlah user", kind: "number" }, { key: "created_at", label: "Dibuat", kind: "date" }],
    fields: [{ name: "code", label: "Kode role", type: "text", required: true }, { name: "name", label: "Nama role", type: "text", required: true }, { name: "description", label: "Deskripsi", type: "textarea" }], allowCreate: true, allowEdit: true,
  },
};

export function getResource(slug: string) {
  return resources[slug];
}
