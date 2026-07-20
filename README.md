# StockFlow — Warehouse Management System

StockFlow is a Next.js 16 and Supabase warehouse operations application. The linked remote Supabase project is the only database source of truth; the repository does not create or migrate the remote schema.

## Run locally

Requirements: Node.js 20.9+ and access to the existing Supabase project.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Public registration is disabled.

Quality and remote verification commands:

```bash
npm run lint
npm run typecheck
npm run build
npm run audit:remote
npm run smoke:remote
```

## Environment

Copy `.env.example` to `.env` and provide the local-only values. Never commit `.env`.

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`: browser/SSR client configuration protected by RLS.
- `SUPABASE_SERVICE_ROLE_KEY`: server-only Auth invitation support and smoke-test account diagnosis.
- `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD`: local Supabase CLI link, type generation, and remote catalog audit.
- `TEST_ADMIN_EMAIL` and `TEST_ADMIN_PASSWORD`: authenticated remote smoke test.

Never prefix the service-role key with `NEXT_PUBLIC_`, and never print credentials in logs.

## Database contract

- Generated remote types: `src/types/database.types.ts`.
- Remote catalog snapshot: `docs/remote-schema-audit.json`.
- Alignment status and verified gaps: `docs/REMOTE_SCHEMA_ALIGNMENT.md`.
- `supabase/migrations/` is intentionally empty because the remote project has no recorded Supabase migration history and no locally authored migration may be applied.
- The three pre-inspection SQL drafts are quarantined in `docs/obsolete-schema-draft/` and must never be applied.

All Supabase clients use `Database` as their generic. Application mutations use literal generated table insert/update contracts, actual lower-case CHECK status values, and the real RPC signatures. Inventory balances are not edited directly.

The application uses these remote inventory RPCs:

- `receive_goods_receipt_item`
- `reserve_outbound_stock`
- `finish_inventory_reservation`
- `admin_assign_user` for atomic user profile/role/warehouse assignment

No RPC name is configurable through an environment fallback.

## Modules

The UI covers authentication, dashboard, warehouses and locations, products and categories, suppliers, inventory, receiving, outbound, picking, packing, transfers, adjustments, stock opname, approvals, notifications, audit logs, users, roles, settings, reports, CSV export, and the four actual Storage buckets.

Receiving and outbound item actions call the remote atomic RPCs. Other workflow screens expose the actual tables read-only or as draft CRUD where the remote database has no dedicated atomic transition RPC; see the verified gap list before enabling additional stock-changing buttons.

## Security

The application resolves `profiles`, `organizations`, `user_roles → roles → role_permissions → permissions`, and `user_warehouses` from the authenticated session. Navigation checks are repeated in server routes, while remote RLS remains the final boundary. There is no application-only “super admin” bypass.

Storage uploads are server-validated against the actual private buckets and limits:

- `product-images`: 5 MB, JPEG/PNG/WebP
- `adjustment-evidence`: 10 MB, JPEG/PNG/WebP/PDF
- `inventory-documents`: 10 MB, JPEG/PNG/WebP/PDF
- `imports`: 10 MB, CSV/XLS/XLSX

See `docs/ADMIN_ACCOUNT.md` for non-secret administrator setup notes.
