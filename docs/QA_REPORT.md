# StockFlow Final Hardening & QA Report

Tanggal pengujian: 20 Juli 2026  
Environment: aplikasi Next.js lokal dengan project Supabase remote yang sudah tersedia  
Hasil akhir: **PASS dengan dua keterbatasan historis/kontrak yang terdokumentasi**

Tidak ada migration, reset database, perubahan schema destruktif, atau service role untuk workflow operasional pada pekerjaan ini.

## Ringkasan eksekutif

- Login, akses profil/organisasi, seluruh halaman operasional utama, filter dashboard/inventory, laporan, CSV, dan logout diuji melalui browser dengan sesi authenticated.
- Saldo akhir persis sesuai expected result dan tidak berubah setelah retry workflow.
- Tidak ada quantity negatif, reservation aktif tersisa, balance pada warehouse/location yang salah, movement dengan arah lokasi yang tidak valid, atau duplicate idempotency key.
- Seluruh dokumen uji berada pada status terminal yang benar. Packing berada pada `ready_to_ship`, yaitu status terminal packing yang dipakai schema aktual sebelum outbound dikirim.
- Enam role operasional diuji dari sisi menu, database permission, warehouse access, dan penolakan server handler. Akun QA sementara dihapus setelah pengujian.
- Lint, typecheck, dan production build lulus.

## Inventory akhir

| Warehouse | Produk | Location | On hand | Reserved | Available | Damaged | Quarantine |
|---|---|---|---:|---:|---:|---:|---:|
| BDG · Gudang Bandung | Logitech G102 | BDG-A-01-01 | 8 | 0 | 8 | 1 | 0 |
| JKT · Gudang Jakarta | Logitech G102 | JKT-A-01-01 | 35 | 0 | 35 | 0 | 0 |
| JKT · Gudang Jakarta | Redragon K552 | JKT-A-01-01 | 18 | 0 | 18 | 0 | 0 |
| JKT · Gudang Jakarta | Kingston SSD 500GB | JKT-A-01-02 | 30 | 0 | 30 | 0 | 0 |

Hasil integrity check:

- Negative balance: 0.
- Balance dengan location milik warehouse lain: 0.
- Reservation: 4 record, seluruhnya `consumed`; reservation aktif: 0.
- Saldo sebelum dan sesudah seluruh retry request: identik.

Audit dapat diulang dengan:

```powershell
node scripts/audit-final-state.mjs
```

## Inventory movement

| Movement type | Jumlah |
|---|---:|
| RECEIVE | 3 |
| PUTAWAY | 3 |
| SHIP | 4 |
| TRANSFER_OUT | 1 |
| TRANSFER_IN | 1 |
| DAMAGED | 1 |
| ADJUSTMENT_OUT | 1 |
| ADJUSTMENT_IN | 2 |
| **Total** | **16** |

Seluruh movement memiliki product, quantity positif, reference type, reference ID, actor, dan timestamp. Source/destination location yang relevan juga lengkap; mismatch location terhadap warehouse: 0.

Reservation tidak membuat movement `RESERVE` pada database aktual. Jejak reservasi disimpan pada `inventory_reservations`; seluruh record untuk order uji sudah `consumed`.

Temuan historis:

- Terdapat dua pasangan signature SHIP lama: `MOV-JKT-202607-00007` dengan `MOV-JKT-202607-00011`, serta `MOV-JKT-202607-00008` dengan `MOV-JKT-202607-00012`.
- Dua `ADJUSTMENT_IN` bertipe outbound recovery telah mengompensasi pasangan pertama sehingga saldo akhir benar.
- Record tersebut tidak dihapus atau ditulis ulang karena merupakan histori audit existing. Handler saat ini memakai terminal-state guard, conditional update, dan idempotency key saat kontrak database menyediakannya. Duplicate idempotency key saat audit: 0.

## Dokumen uji

| Dokumen | Status akhir | Actor/timestamp relevan | Action invalid tersembunyi | Retry aman |
|---|---|---|---|---|
| GR-JKT-202607-00001 | Completed | Ya | Ya | Ya |
| OUT-JKT-202607-00001 | Completed | Ya | Ya | Ya |
| PICK-JKT-202607-00001 | Completed | Ya | Ya | Ya |
| PACK-JKT-202607-00001 | Ready to Ship | Ya | Ya | Ya |
| TRF-JKT-202607-00002 | Completed | Ya | Ya | Ya |
| ADJ-JKT-202607-00001 | Completed | Ya | Ya | Ya |
| ADJ-BDG-202607-00002 | Completed | Ya | Ya | Ya |
| OPN-BDG-202607-00002 | Completed | Ya | Ya | Ya |

`ADJ-JKT-202607-00001` tetap memakai nomor historis lama walaupun warehouse akhirnya BDG. Sesuai aturan sebelumnya, nomor completed document tidak diubah otomatis. Adjustment berikutnya sudah membuktikan prefix final warehouse yang benar melalui `ADJ-BDG-202607-00002`.

Detail completed document tampil read-only dan menggunakan nomor dokumen, nama actor, SKU/nama produk, kode/nama warehouse, serta kode/nama location. UUID internal tidak tampil pada UI utama.

## Idempotency dan retry

Setiap request berikut dikirim dua kali, disertai refresh dan perbandingan saldo/movement sebelum-sesudah:

| Workflow | Hasil retry |
|---|---|
| Receive | Terminal gate menolak `403`; tidak ada mutation |
| Putaway | `200` / already processed |
| Complete receipt | `200` / already processed |
| Reserve | Terminal gate menolak `403`; tidak ada mutation |
| Finish reservation | `200` / already processed |
| Create picking | `200` / existing picking dikembalikan |
| Complete picking | `200` / already processed |
| Create packing | `200` / existing packing dikembalikan |
| Ready packing | `200` / already processed |
| Ship outbound | `200` / already processed |
| Complete outbound | `200` / already completed |
| Transfer ship | `200` / already processed |
| Transfer receive | `200` / already processed |
| Transfer complete | `200` / already processed |
| Process adjustment | `200` / already processed |
| Complete stock opname | `200` / already processed |

Movement tetap 16 dan seluruh saldo tetap sama setelah rangkaian retry.

## Permission dan security

Akun sementara untuk Warehouse Manager, Supervisor, Inventory Staff, Picker, Packer, dan Viewer diuji dengan authenticated anon client. Pemeriksaan meliputi profile aktif, organization, role, `has_permission`, warehouse access, RLS read, menu yang terlihat, dan server handler. Tujuh akun QA sementara, termasuk akun super-admin QA browser, telah dihapus setelah pengujian.

Hasil server-handler test:

| Role | Request uji | Expected | Actual |
|---|---|---:|---:|
| Warehouse Manager | Retry complete transfer | 200 | 200 |
| Supervisor | Invite user tanpa `user.manage` | 403 | 403 |
| Inventory Staff | Start picking | 403 | 403 |
| Picker | Start packing | 403 | 403 |
| Packer | Start picking | 403 | 403 |
| Viewer | Ship transfer | 403 | 403 |

Perbaikan penting pada audit ini: access context sebelumnya tidak selalu memperoleh permission built-in karena nested `role_permissions` terlindungi. Access context kini meminta keputusan dari function `has_permission` database aktual ketika join tersebut tidak terlihat oleh role pengguna. UI dan handler server sekarang memakai keputusan permission yang sama.

Security checks:

- Supabase browser/server clients menggunakan generic `Database` dari `src/types/database.types.ts`.
- CRUD dan workflow normal memakai authenticated user serta RLS, bukan service role.
- Service role hanya direferensikan oleh server-only invitation/admin tooling dan script diagnosis QA.
- `NEXT_PUBLIC_SERVICE_ROLE` tidak ada.
- Nilai service role tidak ditemukan pada `.next/static` production client bundle.
- `.env*` di-ignore dan tidak ada credential yang ditulis ke source/report.
- Mutation yang diaudit memvalidasi session, permission, organization, dan warehouse scope.
- Expected permission denial kini menghasilkan HTTP `403`; diagnostic development dicatat tanpa secret.

## Browser smoke test

Browser QA mencakup login, dashboard, warehouses, location hierarchy, products, categories, units, suppliers, inventory, receiving list/detail, outbound list/detail, picking list/detail, packing list/detail, transfers list/detail, adjustments list/detail, stock opname list/detail, approvals, notifications, audit logs, users, roles, reports, movement report, settings, dan logout.

Hasil penting:

- Seluruh 30 route yang diuji berhasil render dengan data remote.
- Detail GR, outbound, transfer, adjustment, dan stock opname menampilkan relasi manusiawi tanpa UUID mentah.
- Dashboard filter BDG menampilkan current inventory `8`; dashboard semua warehouse menampilkan `91`.
- Inventory dengan filter BDG hanya menampilkan Logitech G102 di BDG, on hand/available `8`, damaged `1`, tanpa row JKT.
- Search `MSE-LOGI-001` mengembalikan satu row yang benar.
- Toggle “Tampilkan saldo kosong” mempertahankan filter warehouse dan query state.
- Laporan menampilkan delapan entry termasuk inventory movement dan stock opname variance.
- Logout menghapus sesi dan mengembalikan browser ke halaman login.

## Dashboard dan reports

Dashboard memakai data remote untuk produk aktif, current inventory, low stock, inbound/outbound hari ini, transfer in transit, adjustment pending, approval pending, recent transfer, recent activity, produk aktif, dan chart movement. Nama actor dan nomor dokumen ditampilkan sebagai label manusiawi.

CSV yang diuji dengan filter BDG:

| Export | HTTP | Row data | Internal UUID | Cache |
|---|---:|---:|---|---|
| Inventory | 200 | 1 | Tidak ada | private, no-store |
| Inventory movement | 200 | 3 | Tidak ada | private, no-store |
| Receiving | 200 | 0 | Tidak ada | private, no-store |
| Outbound | 200 | 0 | Tidak ada | private, no-store |
| Transfers | 200 | 1 | Tidak ada | private, no-store |
| Adjustments | 200 | 3 | Tidak ada | private, no-store |
| Stock opname variance | 200 | 1 | Tidak ada | private, no-store |

Receiving dan outbound bernilai 0 untuk filter BDG karena dokumen uji kedua modul berada di JKT. Header tetap tersedia dan sesuai filter aktif. Seluruh export memakai whitelist kolom UI, membuang null byte, dan memberi prefix apostrophe pada nilai yang diawali `=`, `+`, `-`, atau `@`, termasuk setelah whitespace, untuk mencegah spreadsheet formula injection.

Suite HTTP/CSV dapat diulang selama akun QA role tersedia dengan:

```powershell
node --experimental-strip-types scripts/final-qa.mjs
```

## UX states dan UI cleanup

- Route dashboard dan resource memiliki loading skeleton.
- Global error boundary dan data-table error state menyediakan “Coba lagi”.
- Tabel tanpa data memiliki empty state; form/selector penting memiliki empty guidance.
- Mutation menampilkan toast sukses/gagal dan menangani network failure.
- Ship, complete, transfer, putaway-all, adjustment process/delete, picking complete, packing ready, dan stock opname review memakai confirmation prompt.
- App shell memiliki sidebar desktop dan drawer navigasi mobile; tabel memakai overflow hanya pada data yang memang lebar.
- Copy pengguna tidak lagi menampilkan istilah RPC, RLS, foreign key, `organization_id`, atau schema Supabase.
- Nama location yang malformed seperti `Bin -A-01-01` dibersihkan pada presentation layer tanpa mengubah code database.

## Bug yang ditemukan dan diperbaiki

1. Permission role built-in tidak selalu muncul pada access context karena join yang dilindungi. Ditambahkan fallback ke function `has_permission` remote.
2. Dashboard masih berisi metric placeholder dan label activity/transfer mentah. Query diganti dengan data remote serta resolver actor/dokumen/warehouse.
3. Filter warehouse belum konsisten pada dashboard, inventory, reports, dan export. Query/filter state sekarang diteruskan end-to-end.
4. Inventory, movement, list, detail, dan export masih berpotensi menampilkan foreign-key UUID. Ditambahkan relation resolver dan whitelist kolom publik.
5. CSV sebelumnya belum memiliki kontrak sanitizer yang dapat diuji terpisah. Sanitizer dipindahkan ke helper dan diuji dengan payload formula.
6. Transfer permission denial sempat dipetakan menjadi `400`. Handler sekarang mengembalikan `403` untuk authorization failure.
7. Expected permission denial pada development log sebelumnya terlihat sebagai error object kosong. Logging sekarang menghasilkan diagnostic aman dan menandainya sebagai warning.
8. Beberapa workflow belum konsisten pada organization/warehouse guard, retry terminal state, double click, dan confirmation. Guard serta idempotent response ditambahkan pada receiving, outbound, picking, packing, transfer, adjustment, dan stock opname.
9. Copy form masih menyebut RPC/RLS/foreign key/Supabase. Copy diganti dengan bahasa operasional.
10. Loading route-level belum merata. Skeleton dashboard/resource ditambahkan.

## Quality gates

| Gate | Hasil |
|---|---|
| `npm run lint` | PASS |
| `npm run typecheck` | PASS |
| `npm run build` | PASS |
| Development server | PASS |
| Browser smoke test | PASS |
| Final remote inventory audit | PASS |
| Permission handler suite | PASS |
| CSV/filter/security suite | PASS |

Production build berhasil mengompilasi seluruh page dan route handler. Runtime log yang muncul selama QA berasal dari expected permission-denial request dan invalid refresh token setelah akun QA sementara diubah/dihapus; tidak ada unhandled UI crash pada route smoke test.

## Administration QA — 21 Juli 2026

Modul Users, Roles, dan Settings diuji lagi terhadap Supabase remote setelah perapian Administration. Tidak ada migration atau perubahan inventory dalam pengujian ini.

- `/users` menampilkan nama, email, role, warehouse access, status, last sign in, created at, dan action tanpa UUID pada tabel utama.
- `/users/[id]` menampilkan profile, role, warehouse, permission summary, metadata, serta editor multi-role dan multi-warehouse.
- Perubahan phone, tambahan role Picker, dan tambahan warehouse JKT disimpan melalui authenticated handler + RLS, tetap ada setelah browser refresh, lalu dikembalikan ke nilai awal.
- Email Auth tetap tidak berubah ketika payload update profile menyertakan field email tambahan.
- Account inactive ditolak saat membuka dashboard, lalu dapat diaktifkan kembali oleh admin berizin.
- `/roles` dan `/roles/[id]` menampilkan built-in status, jumlah user, grouped permission matrix, dan daftar user. Update permission custom role dapat di-retry tanpa duplikasi; built-in role ditolak dengan HTTP 409.
- `/settings` tidak lagi menampilkan JSON mentah. Browser mengubah threshold/currency dari `5 / IDR` ke `6 / USD`, memverifikasi persistence setelah refresh, lalu mengembalikannya ke `5 / IDR`.
- `updated_by` dan `updated_at` terisi saat Settings disimpan.
- Invite page tidak memiliki input password dan tidak mengekspos service role. Service role hanya dipakai pada server-only Supabase Auth administration; profile dan assignment tetap menggunakan authenticated session + RLS.
- Warehouse Manager, Supervisor, Inventory Staff, Picker, Packer, dan Viewer diuji untuk menu visibility, warehouse access, route protection, dan server-handler denial. Enam akun Auth sementara dihapus setelah pengujian.
- Chrome headless tidak mencatat runtime exception atau failed local request pada halaman Administration yang diuji.
- Audit inventory sebelum dan sesudah Administration QA identik: JKT Logitech `35`, Redragon `18`, Kingston `30`; BDG Logitech `8`, reserved `0`, damaged `1`.

Suite dapat diulang dengan development server aktif:

```powershell
node scripts/qa-administration.mjs verify http://localhost:3000
node scripts/qa-administration.mjs cleanup http://localhost:3000
```

Keterbatasan kontrak remote: schema aktual belum menyediakan authenticated INSERT policy atau RPC audit untuk perubahan `profiles`, `user_roles`, `user_warehouses`, `roles`, `role_permissions`, dan `system_settings`; trigger `write_audit_log` juga tidak terpasang pada tabel tersebut. Karena migration dilarang dan service role tidak boleh dipakai untuk CRUD normal, perubahan Administration belum dapat menghasilkan record `audit_logs` yang persisten. Handler development mencatat actor/target/count tanpa secret, tetapi ini bukan pengganti audit database. Gap ini harus diselesaikan pada kontrak database resmi sebelum klaim audit Administration penuh.

## Keterbatasan nyata

1. Dua pasangan historical SHIP signature tetap ada di audit log remote. Saldo telah dikompensasi dan benar, tetapi record histori tidak dihapus karena perubahan destruktif dilarang.
2. RPC reservation remote tidak menyediakan request/idempotency parameter yang dapat mengikat retry parsial secara durable. Retry pada dokumen terminal aman dan UI mencegah double click, tetapi jaminan durable untuk request reserve identik yang masih aktif memerlukan kontrak database baru; hal itu sengaja tidak dibuat pada pekerjaan ini.
3. Responsive classes dan mobile navigation telah diaudit, tetapi tidak ada visual-regression matrix lintas perangkat/browser. Browser QA utama dilakukan pada desktop viewport.
4. Script `final-qa.mjs` memerlukan akun role QA sementara. Akun yang dipakai pada laporan ini sudah dihapus dan harus diprovision ulang untuk menjalankan suite permission yang sama.

Tidak ada keterbatasan di atas yang mengubah saldo final atau membuka mutation tanpa permission pada skenario yang diuji.
