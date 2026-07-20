-- Jalankan SETELAH:
-- 1. stockflow_supabase_v1.sql berhasil dijalankan.
-- 2. Kamu membuat user pertama melalui Supabase Dashboard -> Authentication -> Users.
-- 3. Ganti UUID di bawah dengan UUID user tersebut.

select public.bootstrap_first_admin(
  'PASTE-AUTH-USER-UUID-HERE'::uuid,
  'PT StockFlow Distribution',
  'STOCKFLOW',
  'Denanda Ukky'
);
