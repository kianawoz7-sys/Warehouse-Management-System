# Obsolete schema draft

The SQL files in this directory were created from `PRD.MD` before the actual remote Supabase schema could be inspected.

They are retained only as historical implementation notes and **must never be applied** to any local or remote database. In particular, do not run them through `supabase db push`, `supabase migration up`, the SQL editor, CI, or any deployment process.

The linked remote database, migrations produced by `supabase db pull`, and generated `src/types/database.types.ts` are the only schema sources of truth.
