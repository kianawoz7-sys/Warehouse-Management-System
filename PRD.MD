# Product Requirements Document

## StockFlow — Warehouse Management System

**Versi:** 1.0
**Status:** Draft MVP
**Jenis Produk:** Web Application
**Target Pengguna:** Distributor, toko dengan gudang, perusahaan logistik kecil-menengah, dan bisnis dengan beberapa lokasi penyimpanan.

---

# 1. Ringkasan Produk

StockFlow adalah sistem manajemen gudang berbasis web untuk membantu perusahaan mencatat dan memantau seluruh pergerakan barang.

Sistem tidak hanya menampilkan jumlah stok, tetapi juga mencatat:

* Barang diterima dari supplier.
* Barang ditempatkan pada lokasi gudang.
* Barang dipindahkan antarrak atau antargudang.
* Barang dipesan dan direservasi.
* Barang diambil, dikemas, dan dikirim.
* Barang rusak, hilang, atau dikembalikan.
* Perbedaan stok berdasarkan hasil stock opname.
* Riwayat perubahan dan pengguna yang melakukan aktivitas.

StockFlow harus dibuat secara modular agar versi awal tetap sederhana, tetapi struktur sistemnya dapat dikembangkan menjadi Warehouse Management System berskala besar.

---

# 2. Tujuan Produk

Tujuan utama StockFlow adalah:

1. Memberikan informasi stok secara akurat dan real-time.
2. Mencatat seluruh pergerakan barang secara transparan.
3. Mengurangi kesalahan pencatatan stok.
4. Membantu staff menemukan lokasi barang di dalam gudang.
5. Mendukung pengelolaan beberapa gudang.
6. Menyediakan histori transaksi dan audit aktivitas.
7. Mempermudah proses penerimaan, pemindahan, dan pengeluaran barang.
8. Menjadi fondasi untuk pengembangan sistem gudang berskala enterprise.

---

# 3. Studi Kasus

Studi kasus awal menggunakan perusahaan fiktif:

## PT StockFlow Distribution

PT StockFlow Distribution merupakan distributor elektronik dan aksesori komputer yang memiliki beberapa gudang.

Perusahaan menyimpan produk seperti:

* Keyboard
* Mouse
* Kabel USB
* Charger
* Monitor
* Laptop
* Komponen komputer
* Aksesori smartphone

Barang datang dari beberapa supplier, ditempatkan pada lokasi tertentu, lalu dikirim berdasarkan pesanan pelanggan.

Setiap gudang memiliki struktur:

```text
Gudang
└── Zona
    └── Rak
        └── Bin
```

Contoh kode lokasi:

```text
JKT-A-01-03
```

Artinya:

* JKT: Gudang Jakarta
* A: Zona A
* 01: Rak 01
* 03: Bin 03

---

# 4. Target Pengguna

## 4.1 Super Admin

Memiliki akses penuh terhadap seluruh organisasi dan gudang.

Kemampuan:

* Mengelola pengguna.
* Mengatur role dan permission.
* Mengelola seluruh gudang.
* Melihat seluruh laporan.
* Mengakses audit log.
* Mengubah pengaturan sistem.

## 4.2 Warehouse Manager

Bertanggung jawab terhadap operasional satu atau beberapa gudang.

Kemampuan:

* Melihat dashboard gudang.
* Mengelola produk dan persediaan.
* Menyetujui penyesuaian stok.
* Menyetujui transfer antargudang.
* Mengelola barang masuk dan barang keluar.
* Melihat performa aktivitas gudang.

## 4.3 Warehouse Supervisor

Mengawasi aktivitas staff gudang.

Kemampuan:

* Memantau penerimaan barang.
* Memantau proses picking dan packing.
* Menyetujui stock adjustment.
* Mengelola stock opname.
* Melihat laporan operasional.

## 4.4 Inventory Staff

Menangani barang dan persediaan.

Kemampuan:

* Menerima barang.
* Menempatkan barang ke lokasi.
* Memindahkan barang.
* Melakukan stock opname.
* Melaporkan barang rusak.
* Melihat stok dan lokasi produk.

## 4.5 Picker

Menangani pengambilan barang berdasarkan picking list.

Kemampuan:

* Melihat tugas picking.
* Melihat lokasi produk.
* Memasukkan jumlah barang yang diambil.
* Menyelesaikan picking list.

## 4.6 Packer

Menangani proses pengemasan.

Kemampuan:

* Melihat barang yang selesai di-picking.
* Memverifikasi barang.
* Memasukkan informasi paket.
* Mengubah status menjadi siap dikirim.

## 4.7 Viewer

Hanya dapat melihat data dan laporan tanpa melakukan perubahan.

---

# 5. Ruang Lingkup MVP

MVP harus memiliki fondasi utama sistem gudang tanpa langsung memasukkan seluruh fitur enterprise.

Fitur MVP meliputi:

1. Authentication.
2. User dan role management.
3. Multi-gudang.
4. Struktur lokasi gudang.
5. Master produk.
6. Master supplier.
7. Inventory balance.
8. Inventory movement.
9. Barang masuk.
10. Barang keluar manual.
11. Transfer stok.
12. Stock adjustment.
13. Stock opname sederhana.
14. Dashboard.
15. Audit log.
16. Notifikasi stok minimum.
17. Export data sederhana.

---

# 6. Teknologi

## 6.1 Frontend

* Next.js
* TypeScript
* Tailwind CSS
* Shadcn UI
* React Hook Form
* Zod
* TanStack Table
* Recharts

## 6.2 Backend

Backend menggunakan:

* Next.js Server Actions
* Next.js Route Handlers
* Supabase JavaScript Client
* PostgreSQL function jika dibutuhkan untuk transaksi kompleks

Arsitektur awal menggunakan modular monolith.

Tidak perlu menggunakan microservices pada MVP.

## 6.3 Database dan Infrastruktur

* Supabase PostgreSQL
* Supabase Authentication
* Supabase Storage
* Supabase Realtime
* Supabase Row Level Security
* Supabase Database Functions
* Supabase Database Trigger
* Vercel untuk deployment aplikasi

---

# 7. Struktur Modul Aplikasi

```text
modules/
├── authentication
├── users
├── roles
├── organizations
├── warehouses
├── warehouse-locations
├── products
├── categories
├── suppliers
├── inventory
├── receiving
├── outbound
├── transfers
├── stock-adjustments
├── stock-opname
├── approvals
├── notifications
├── reports
└── audit-logs
```

---

# 8. Authentication

Authentication menggunakan Supabase Auth.

Metode login MVP:

* Email dan password.

Tidak tersedia public registration.

Pembuatan akun dilakukan oleh Super Admin.

## 8.1 Alur Login

1. Pengguna membuka halaman login.
2. Pengguna memasukkan email dan password.
3. Supabase memvalidasi akun.
4. Sistem mengambil profil, role, dan akses gudang pengguna.
5. Pengguna diarahkan ke dashboard.

## 8.2 User Profile

Setiap akun Supabase Auth harus terhubung dengan tabel `profiles`.

Data profil minimal:

* User ID
* Nama lengkap
* Email
* Nomor telepon
* Foto profil
* Status aktif
* Tanggal dibuat
* Tanggal diperbarui

---

# 9. Organization

Walaupun MVP menggunakan satu perusahaan, sistem harus memiliki tabel `organizations`.

Tujuannya agar pada masa depan sistem dapat mendukung beberapa perusahaan.

Setiap data utama harus memiliki `organization_id`, termasuk:

* Warehouses
* Products
* Suppliers
* Inventory
* Orders
* Transfers
* Audit logs

Pengguna hanya dapat melihat data dari organisasinya sendiri.

---

# 10. Manajemen Gudang

Sistem mendukung beberapa gudang dalam satu organisasi.

Data gudang:

* Nama gudang
* Kode gudang
* Alamat
* Kota
* Provinsi
* Nomor telepon
* Penanggung jawab
* Status aktif
* Kapasitas opsional

Contoh kode gudang:

```text
JKT
BDG
SBY
```

## 10.1 Struktur Lokasi

Setiap gudang memiliki beberapa lokasi penyimpanan.

Struktur:

```text
Warehouse
→ Zone
→ Rack
→ Bin
```

Data lokasi:

* Warehouse ID
* Parent location ID
* Nama lokasi
* Kode lokasi
* Jenis lokasi
* Kapasitas
* Status
* Apakah dapat menyimpan stok

Jenis lokasi:

* Receiving
* Storage
* Picking
* Packing
* Shipping
* Damaged
* Quarantine
* Return

## 10.2 Status Lokasi

* Available
* Full
* Locked
* Maintenance
* Inactive

---

# 11. Master Produk

Setiap produk wajib memiliki:

* Product ID
* SKU
* Nama produk
* Deskripsi
* Kategori
* Merek
* Satuan utama
* Barcode
* Harga beli opsional
* Harga jual opsional
* Berat
* Panjang
* Lebar
* Tinggi
* Minimum stock
* Maximum stock
* Foto
* Status aktif

SKU harus unik dalam satu organisasi.

Contoh:

```text
SKU: ACC-USB-C-001
Nama: Kabel USB-C 1 Meter
Barcode: 8991234567890
Unit: PCS
```

## 11.1 Kategori Produk

Kategori dapat memiliki parent category.

Contoh:

```text
Elektronik
├── Komputer
│   ├── Keyboard
│   ├── Mouse
│   └── Monitor
└── Smartphone
    ├── Charger
    └── Kabel
```

## 11.2 Satuan Produk

MVP menggunakan satu satuan utama untuk setiap produk.

Pengembangan berikutnya dapat mendukung konversi satuan:

```text
1 Karton = 12 Box
1 Box = 10 Pcs
```

## 11.3 Barcode

Satu produk dapat memiliki satu atau beberapa barcode.

Barcode dapat digunakan untuk:

* Pencarian produk.
* Penerimaan barang.
* Pemindahan barang.
* Picking.
* Stock opname.

---

# 12. Supplier

Data supplier:

* Nama supplier
* Kode supplier
* Nama kontak
* Email
* Nomor telepon
* Alamat
* Kota
* Catatan
* Status aktif

Satu produk dapat memiliki beberapa supplier.

Pengembangan selanjutnya dapat menyimpan:

* Harga supplier.
* Lead time.
* Minimum order.
* Supplier utama.

---

# 13. Inventory

Inventory harus disimpan berdasarkan kombinasi:

* Organization
* Warehouse
* Location
* Product
* Batch opsional
* Serial number opsional

## 13.1 Informasi Stok

Sistem menampilkan:

* On Hand
* Reserved
* Available
* Damaged
* Quarantine
* In Transit

Perhitungan utama:

```text
Available Stock = On Hand - Reserved
```

Stok tidak boleh diubah secara langsung dari halaman produk.

Semua perubahan stok wajib dilakukan melalui inventory movement atau stock adjustment.

## 13.2 Inventory Balance

`inventory_balances` menyimpan kondisi stok saat ini.

Data utama:

* Organization ID
* Warehouse ID
* Location ID
* Product ID
* Quantity On Hand
* Quantity Reserved
* Quantity Damaged
* Quantity Quarantine
* Updated At

Kombinasi warehouse, location, dan product harus unik.

## 13.3 Inventory Movement

`inventory_movements` menjadi sumber histori perubahan stok.

Jenis movement:

* RECEIVE
* PUTAWAY
* MOVE
* PICK
* PACK
* SHIP
* TRANSFER_OUT
* TRANSFER_IN
* ADJUSTMENT_IN
* ADJUSTMENT_OUT
* RETURN_IN
* RETURN_OUT
* DAMAGED
* QUARANTINE_IN
* QUARANTINE_OUT

Data movement:

* Movement number
* Product
* Quantity
* Unit
* Source warehouse
* Source location
* Destination warehouse
* Destination location
* Movement type
* Reference type
* Reference ID
* Notes
* Created by
* Created at

Inventory movement tidak boleh dihapus setelah berstatus completed.

---

# 14. Barang Masuk

Barang masuk digunakan untuk mencatat produk yang diterima dari supplier.

## 14.1 Alur Barang Masuk

```text
Draft
→ Confirmed
→ Receiving
→ Partially Received
→ Received
→ Putaway
→ Completed
```

## 14.2 Data Dokumen Barang Masuk

* Receipt number
* Supplier
* Warehouse tujuan
* Reference number
* Tanggal penerimaan
* Status
* Catatan
* Created by
* Approved by

## 14.3 Item Barang Masuk

* Product
* Expected quantity
* Received quantity
* Rejected quantity
* Destination location
* Notes

## 14.4 Proses Receiving

1. Staff memilih dokumen barang masuk.
2. Staff memeriksa produk.
3. Staff memasukkan jumlah barang yang diterima.
4. Staff mencatat barang rusak atau ditolak.
5. Sistem membuat inventory movement.
6. Stok masuk ke receiving location.
7. Staff melakukan putaway ke lokasi penyimpanan.
8. Sistem membuat movement dari receiving ke storage.

---

# 15. Barang Keluar

Pada MVP, barang keluar dapat dibuat secara manual tanpa modul penjualan lengkap.

## 15.1 Alur Barang Keluar

```text
Draft
→ Confirmed
→ Picking
→ Picked
→ Packing
→ Ready to Ship
→ Shipped
→ Completed
```

## 15.2 Data Dokumen Barang Keluar

* Outbound number
* Customer name
* Warehouse
* Reference number
* Shipping address
* Status
* Notes
* Created by
* Completed by

## 15.3 Item Barang Keluar

* Product
* Requested quantity
* Picked quantity
* Shipped quantity
* Source location
* Notes

## 15.4 Reservasi Stok

Ketika dokumen dikonfirmasi:

1. Sistem memeriksa available stock.
2. Sistem membuat inventory reservation.
3. Quantity reserved bertambah.
4. Available stock berkurang.
5. On hand belum berubah.

Ketika barang dikirim:

1. Quantity on hand berkurang.
2. Quantity reserved berkurang.
3. Sistem membuat inventory movement bertipe SHIP.

---

# 16. Picking

Picking list dibuat berdasarkan dokumen barang keluar.

Data picking list:

* Picking number
* Warehouse
* Assigned user
* Status
* Started at
* Completed at

Item picking:

* Product
* Source location
* Required quantity
* Picked quantity
* Status

Status picking:

* Pending
* Assigned
* In Progress
* Completed
* Cancelled

Sistem harus menampilkan lokasi barang agar picker tidak perlu mencari secara manual.

---

# 17. Packing

Setelah picking selesai, barang masuk ke proses packing.

Data packing:

* Packing number
* Outbound ID
* Packer
* Package count
* Weight
* Length
* Width
* Height
* Courier
* Tracking number
* Notes
* Status

Status packing:

* Pending
* In Progress
* Packed
* Ready to Ship

---

# 18. Transfer Stok

Transfer digunakan untuk memindahkan barang.

Jenis transfer:

1. Transfer antarlokasi dalam satu gudang.
2. Transfer antargudang.

## 18.1 Transfer Antarlokasi

Contoh:

```text
Rak A-01
→ Rak B-02
```

Proses:

1. Staff memilih produk.
2. Staff memilih lokasi asal.
3. Staff memilih lokasi tujuan.
4. Staff memasukkan quantity.
5. Sistem memvalidasi stok.
6. Sistem membuat inventory movement.
7. Inventory balance diperbarui.

## 18.2 Transfer Antargudang

Status:

```text
Draft
→ Requested
→ Approved
→ In Transit
→ Received
→ Completed
```

Ketika transfer dikirim:

* Stok gudang asal berkurang.
* Stok masuk ke status in transit.

Ketika diterima:

* Stok in transit berkurang.
* Stok gudang tujuan bertambah.

Data transfer:

* Transfer number
* Source warehouse
* Destination warehouse
* Requested by
* Approved by
* Shipped by
* Received by
* Status
* Notes
* Created at

---

# 19. Stock Adjustment

Stock adjustment digunakan ketika stok sistem berbeda dengan kondisi aktual.

Tipe adjustment:

* Increase
* Decrease
* Damaged
* Lost
* Found
* Correction

Data adjustment:

* Adjustment number
* Warehouse
* Location
* Product
* Current quantity
* Adjustment quantity
* Final quantity
* Reason
* Evidence attachment
* Requested by
* Approved by
* Status

Status:

* Draft
* Pending Approval
* Approved
* Rejected
* Completed

Adjustment dengan jumlah tertentu harus membutuhkan approval.

Contoh aturan MVP:

```text
Selisih 1–5 unit: dapat diproses supervisor.
Selisih lebih dari 5 unit: membutuhkan warehouse manager.
```

Nilai ini harus dapat diubah pada pengaturan sistem.

---

# 20. Stock Opname

Stock opname digunakan untuk membandingkan stok sistem dan stok aktual.

## 20.1 Alur Stock Opname

```text
Draft
→ Counting
→ Review
→ Adjustment Pending
→ Completed
```

## 20.2 Data Stock Opname

* Opname number
* Warehouse
* Zone atau location
* Started at
* Completed at
* Created by
* Reviewed by
* Status
* Notes

## 20.3 Item Stock Opname

* Product
* Location
* System quantity
* Counted quantity
* Difference
* Notes
* Counted by
* Counted at

Perhitungan:

```text
Difference = Counted Quantity - System Quantity
```

Jika terdapat perbedaan, sistem dapat membuat stock adjustment setelah disetujui.

---

# 21. Approval

Approval digunakan untuk proses penting.

Jenis aktivitas yang dapat membutuhkan approval:

* Stock adjustment.
* Transfer antargudang.
* Pembatalan barang keluar.
* Stock opname dengan selisih.
* Penghapusan atau deaktivasi data penting.

Data approval:

* Approval type
* Reference type
* Reference ID
* Requested by
* Assigned approver
* Status
* Decision notes
* Requested at
* Decided at

Status:

* Pending
* Approved
* Rejected
* Cancelled

---

# 22. Dashboard

Dashboard harus menampilkan ringkasan operasional, bukan hanya jumlah total data.

## 22.1 KPI Cards

* Total produk aktif.
* Total stok tersedia.
* Total nilai inventory.
* Barang masuk hari ini.
* Barang keluar hari ini.
* Produk stok rendah.
* Transfer dalam perjalanan.
* Adjustment menunggu approval.

## 22.2 Grafik

* Barang masuk dan keluar selama 7 atau 30 hari.
* Produk dengan movement tertinggi.
* Stok berdasarkan kategori.
* Aktivitas berdasarkan gudang.
* Jumlah adjustment berdasarkan alasan.

## 22.3 Daftar Operasional

* Barang masuk terbaru.
* Barang keluar terbaru.
* Picking menunggu proses.
* Transfer menunggu penerimaan.
* Produk dengan stok minimum.
* Aktivitas pengguna terbaru.

Dashboard harus dapat difilter berdasarkan:

* Gudang.
* Periode.
* Kategori produk.

---

# 23. Notifikasi

Notifikasi MVP menggunakan notifikasi di dalam aplikasi.

Jenis notifikasi:

* Produk mencapai minimum stock.
* Transfer membutuhkan approval.
* Transfer telah sampai.
* Stock adjustment membutuhkan approval.
* Barang masuk belum selesai.
* Picking list baru diberikan.
* Stock opname memiliki selisih.

Data notifikasi:

* User ID
* Title
* Message
* Type
* Reference URL
* Read status
* Created at

---

# 24. Audit Log

Semua aktivitas penting harus tercatat.

Contoh aktivitas:

* Login.
* Membuat produk.
* Mengubah produk.
* Menonaktifkan produk.
* Membuat barang masuk.
* Menyelesaikan barang masuk.
* Membuat transfer.
* Menyetujui transfer.
* Membuat adjustment.
* Menyetujui adjustment.
* Mengubah role pengguna.

Data audit log:

* Organization ID
* User ID
* Action
* Entity type
* Entity ID
* Old data
* New data
* IP address opsional
* User agent opsional
* Created at

Audit log tidak boleh diedit atau dihapus oleh pengguna biasa.

---

# 25. Pencarian dan Filter

Sistem harus memiliki pencarian global.

Data yang dapat dicari:

* SKU.
* Barcode.
* Nama produk.
* Nomor dokumen.
* Supplier.
* Lokasi.
* Nama pengguna.

Filter inventory:

* Gudang.
* Lokasi.
* Kategori.
* Status stok.
* Low stock.
* Produk aktif atau tidak aktif.

---

# 26. Import dan Export

MVP mendukung export:

* Produk ke CSV.
* Inventory ke CSV.
* Inventory movement ke CSV.
* Barang masuk ke CSV.
* Barang keluar ke CSV.
* Stock opname ke CSV.

Import awal:

* Import produk dari CSV.

Import harus memiliki:

* Template file.
* Validasi data.
* Preview data.
* Daftar error.
* Konfirmasi sebelum menyimpan.

---

# 27. File dan Attachment

Supabase Storage digunakan untuk:

* Foto produk.
* Bukti stock adjustment.
* Dokumen barang masuk.
* Dokumen barang keluar.
* Foto barang rusak.
* File import.

Bucket yang disarankan:

```text
product-images
inventory-documents
adjustment-evidence
imports
```

File harus disimpan menggunakan struktur folder organisasi.

Contoh:

```text
organization-id/products/product-id/image.webp
```

---

# 28. Database Utama

Tabel utama yang diperlukan:

```text
organizations
profiles
roles
permissions
user_roles
user_warehouses

warehouses
warehouse_locations

product_categories
products
product_barcodes
product_images
units

suppliers
product_suppliers

inventory_balances
inventory_movements
inventory_reservations

goods_receipts
goods_receipt_items

outbound_orders
outbound_order_items

picking_lists
picking_list_items

packing_orders

stock_transfers
stock_transfer_items

stock_adjustments
stock_adjustment_items

stock_opnames
stock_opname_items

approval_requests
notifications
audit_logs
attachments
system_settings
```

---

# 29. Supabase Row Level Security

Semua tabel bisnis harus menggunakan Row Level Security.

## 29.1 Aturan Dasar

Pengguna hanya dapat mengakses data jika:

```text
auth.uid() terhubung ke profiles
dan organization_id sesuai dengan organisasi pengguna
```

## 29.2 Akses Gudang

Pengguna hanya dapat mengakses gudang yang tercatat pada `user_warehouses`.

Super Admin dan Organization Admin dapat mengakses semua gudang dalam organisasi.

## 29.3 Role Permission

Permission harus dikontrol berdasarkan role.

Contoh permission:

```text
warehouse.view
warehouse.manage

product.view
product.create
product.update
product.delete

inventory.view
inventory.move
inventory.adjust

receiving.view
receiving.create
receiving.complete

outbound.view
outbound.create
outbound.complete

transfer.view
transfer.create
transfer.approve

stock_opname.view
stock_opname.create
stock_opname.approve

user.view
user.manage

report.view
audit_log.view
```

## 29.4 Public Access

Tidak ada tabel operasional yang dapat diakses publik.

Semua akses memerlukan authenticated user.

---

# 30. Database Transaction

Operasi yang mengubah stok harus dijalankan melalui PostgreSQL function atau transaction yang aman.

Contoh operasi:

* Menerima barang.
* Memindahkan stok.
* Menyelesaikan transfer.
* Mengirim barang.
* Menyetujui adjustment.
* Menyelesaikan stock opname.

Transaction harus memastikan:

1. Stok cukup.
2. Inventory balance diperbarui.
3. Inventory movement dibuat.
4. Dokumen diperbarui.
5. Audit log dibuat.
6. Semua proses berhasil atau seluruh perubahan dibatalkan.

Tidak boleh terjadi kondisi inventory balance berubah tetapi inventory movement tidak tercatat.

---

# 31. Business Rules

1. Quantity tidak boleh bernilai negatif.
2. Produk tidak dapat dihapus jika sudah memiliki movement.
3. Produk yang pernah digunakan hanya dapat dinonaktifkan.
4. Gudang yang memiliki stok tidak dapat dihapus.
5. Lokasi yang memiliki stok tidak dapat dihapus.
6. Transfer tidak dapat dibuat menuju gudang yang sama untuk transfer antargudang.
7. Transfer tidak dapat diselesaikan sebelum diterima.
8. Barang keluar tidak dapat melebihi available stock.
9. Stock adjustment harus memiliki alasan.
10. Movement yang completed tidak dapat diedit.
11. Audit log tidak dapat diedit.
12. SKU harus unik dalam satu organisasi.
13. Kode gudang harus unik dalam satu organisasi.
14. Kode lokasi harus unik dalam satu gudang.
15. Nomor dokumen harus unik dalam satu organisasi.

---

# 32. Penomoran Dokumen

Format nomor dokumen:

```text
GR-JKT-202607-00001
OUT-JKT-202607-00001
TRF-JKT-202607-00001
ADJ-JKT-202607-00001
OPN-JKT-202607-00001
PICK-JKT-202607-00001
PACK-JKT-202607-00001
```

Nomor harus dibuat otomatis oleh database.

Nomor tidak boleh dibuat hanya melalui frontend karena dapat menyebabkan duplikasi.

---

# 33. Halaman Aplikasi

```text
/login

/dashboard

/warehouses
/warehouses/new
/warehouses/[id]
/warehouses/[id]/locations

/products
/products/new
/products/[id]
/categories
/suppliers

/inventory
/inventory/movements
/inventory/low-stock
/inventory/adjustments

/receiving
/receiving/new
/receiving/[id]

/outbound
/outbound/new
/outbound/[id]

/picking
/picking/[id]

/packing
/packing/[id]

/transfers
/transfers/new
/transfers/[id]

/stock-opname
/stock-opname/new
/stock-opname/[id]

/approvals
/notifications

/reports
/audit-logs

/users
/roles
/settings
/profile
```

---

# 34. Desain UI

Tampilan harus terasa seperti aplikasi operasional profesional.

Karakter desain:

* Bersih.
* Modern.
* Tidak terlalu banyak efek dekoratif.
* Mudah dibaca.
* Nyaman digunakan dalam waktu lama.
* Desktop-first tetapi tetap responsive.
* Status dokumen memiliki warna yang jelas.
* Data penting ditampilkan dalam tabel.
* Form panjang dibagi menjadi beberapa section.

## 34.1 Sidebar

Menu sidebar:

* Dashboard
* Inventory
* Products
* Receiving
* Outbound
* Picking
* Transfers
* Stock Opname
* Reports
* Approvals
* Users
* Settings

## 34.2 Mobile

Versi mobile harus mendukung aktivitas operasional:

* Melihat tugas picking.
* Scan barcode.
* Melakukan stock count.
* Memindahkan barang.
* Menerima barang.
* Melihat lokasi produk.

---

# 35. Empty State dan Error State

Setiap halaman harus memiliki:

* Loading state.
* Empty state.
* Error state.
* Unauthorized state.
* Confirmation dialog.
* Toast notification.

Contoh empty state:

```text
Belum ada transaksi barang masuk.

Buat dokumen penerimaan pertama untuk mulai mencatat stok.
```

Error tidak boleh hanya ditampilkan pada console.

---

# 36. Non-Functional Requirements

## 36.1 Performance

* Halaman utama harus tampil kurang dari 3 detik pada koneksi normal.
* Tabel menggunakan pagination.
* Query tidak mengambil seluruh data tanpa limit.
* Pencarian menggunakan debounce.
* Dashboard menggunakan query agregasi.
* Gambar menggunakan format teroptimasi.

## 36.2 Security

* Semua tabel menggunakan RLS.
* Service role key tidak boleh berada di client.
* Validasi dilakukan di server.
* Semua input divalidasi dengan Zod.
* File upload dibatasi berdasarkan ukuran dan format.
* Permission tidak hanya disembunyikan dari UI, tetapi juga divalidasi di backend.

## 36.3 Reliability

* Perubahan stok menggunakan transaction.
* Movement tidak dapat dihapus.
* Dokumen completed tidak dapat diedit langsung.
* Database memiliki created_at, updated_at, created_by, dan updated_by jika relevan.

## 36.4 Scalability

Sistem harus dapat menangani:

* Banyak organisasi.
* Banyak gudang.
* Ribuan produk.
* Puluhan ribu inventory movement.
* Banyak pengguna dengan akses gudang berbeda.

---

# 37. Data Dummy untuk Demo

Seed data demo:

## Organization

```text
PT StockFlow Distribution
```

## Warehouses

```text
Gudang Jakarta
Gudang Bandung
Gudang Surabaya
```

## Locations

```text
Receiving Area
Zona A
Zona B
Rak A-01
Rak A-02
Rak B-01
Packing Area
Damaged Area
Shipping Area
```

## Products

Minimal 30 produk dari kategori:

* Keyboard
* Mouse
* Kabel
* Charger
* Monitor
* Laptop
* Storage
* Networking

## Users

* Super Admin
* Warehouse Manager
* Supervisor
* Inventory Staff
* Picker
* Packer
* Viewer

---

# 38. Scope Pengembangan

## Phase 1 — Foundation

* Next.js setup.
* Supabase setup.
* Authentication.
* Organization.
* Profiles.
* Roles dan permissions.
* Gudang.
* Lokasi gudang.
* Produk.
* Kategori.
* Supplier.

## Phase 2 — Inventory Core

* Inventory balance.
* Inventory movement.
* Barang masuk.
* Putaway.
* Transfer lokasi.
* Stock adjustment.
* Dashboard inventory.

## Phase 3 — Outbound Operation

* Barang keluar.
* Reservasi stok.
* Picking.
* Packing.
* Pengiriman.
* Transfer antargudang.

## Phase 4 — Control and Reporting

* Stock opname.
* Approval.
* Audit log.
* Notifications.
* Reports.
* Import dan export CSV.

## Phase 5 — Advanced Features

* Barcode scanner.
* Serial number.
* Batch dan lot number.
* Expired date.
* FIFO.
* FEFO.
* Return management.
* Purchase order.
* Sales order.
* Customer management.
* Integrasi ekspedisi.
* Integrasi marketplace.
* API publik.

---

# 39. Fitur di Luar MVP

Fitur berikut tidak dibuat pada tahap awal:

* Akuntansi.
* Payroll.
* Pengelolaan kendaraan.
* Optimasi rute pengiriman.
* Integrasi marketplace.
* Integrasi ERP eksternal.
* Aplikasi Android native.
* AI forecasting.
* Sistem pembayaran.
* Purchase order kompleks.
* Sales CRM.
* Multi-currency.
* Offline mode.
* IoT warehouse automation.

Struktur database tetap harus mempertimbangkan kemungkinan pengembangan fitur-fitur tersebut.

---

# 40. Acceptance Criteria MVP

MVP dianggap selesai ketika:

1. Admin dapat login.
2. Admin dapat membuat pengguna.
3. Pengguna memiliki role dan akses gudang.
4. Admin dapat membuat beberapa gudang.
5. Admin dapat membuat lokasi bertingkat dalam gudang.
6. Admin dapat membuat produk dan kategori.
7. Staff dapat mencatat barang masuk.
8. Barang masuk menambah inventory balance.
9. Inventory movement tercatat otomatis.
10. Staff dapat memindahkan barang antarlokasi.
11. Staff tidak dapat memindahkan stok melebihi stok tersedia.
12. Staff dapat membuat barang keluar.
13. Barang keluar dapat mereservasi stok.
14. Pengiriman mengurangi stok.
15. Staff dapat membuat transfer antargudang.
16. Staff dapat melakukan stock adjustment.
17. Adjustment tertentu membutuhkan approval.
18. Staff dapat melakukan stock opname.
19. Dashboard menampilkan informasi stok.
20. Semua aktivitas penting masuk ke audit log.
21. Semua tabel bisnis menggunakan RLS.
22. Pengguna tidak dapat mengakses gudang yang tidak diberikan kepadanya.
23. Sistem responsive pada desktop, tablet, dan mobile.
24. Sistem dapat di-deploy ke Vercel.
25. Database dan migration SQL tersimpan di dalam project.

---

# 41. Struktur Folder SQL

Seluruh perubahan Supabase harus disimpan di dalam repository.

```text
supabase/
├── migrations/
│   ├── 001_extensions.sql
│   ├── 002_organizations.sql
│   ├── 003_users_roles.sql
│   ├── 004_warehouses.sql
│   ├── 005_products.sql
│   ├── 006_suppliers.sql
│   ├── 007_inventory.sql
│   ├── 008_receiving.sql
│   ├── 009_outbound.sql
│   ├── 010_transfers.sql
│   ├── 011_stock_adjustments.sql
│   ├── 012_stock_opname.sql
│   ├── 013_approvals.sql
│   ├── 014_notifications.sql
│   ├── 015_audit_logs.sql
│   ├── 016_functions.sql
│   ├── 017_triggers.sql
│   ├── 018_rls.sql
│   └── 019_storage.sql
├── seed/
│   └── demo_data.sql
└── README.md
```

Database tidak boleh hanya dibuat melalui dashboard Supabase tanpa migration SQL.

Semua tabel, function, trigger, policy, bucket, dan konfigurasi penting harus tersedia dalam bentuk SQL agar project dapat dipindahkan ke akun Supabase lain.

---

# 42. Definition of Done

Sebuah fitur dianggap selesai ketika:

* UI selesai.
* Validasi frontend selesai.
* Validasi server selesai.
* Database migration tersedia.
* RLS policy tersedia.
* Loading state tersedia.
* Empty state tersedia.
* Error state tersedia.
* Permission telah diuji.
* Data berhasil disimpan.
* Audit log tercatat jika diperlukan.
* Responsive telah diuji.
* TypeScript tidak memiliki error.
* Build production berhasil.
* Tidak ada service role key pada client.
* Dokumentasi singkat tersedia.

---

# 43. Hasil Akhir yang Diharapkan

StockFlow harus terlihat seperti sistem gudang yang benar-benar dapat digunakan, bukan hanya project CRUD portofolio.

Nilai utama project ini adalah:

* Business logic inventory.
* Database relational yang kompleks.
* Supabase RLS.
* Role dan permission.
* Multi-warehouse.
* Transaction dan inventory movement.
* Approval workflow.
* Audit log.
* Dashboard operasional.
* Struktur modular dan scalable.

Versi pertama harus tetap realistis untuk dikerjakan, tetapi arsitektur dan database-nya tidak boleh membatasi pengembangan sistem pada masa depan.
