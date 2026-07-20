# Remote schema alignment

Audit date: 2026-07-20. The linked remote Supabase database is the only source of truth.

## Inspection result

- Project link succeeded.
- `supabase db pull` was attempted and did not mutate the project, but Supabase CLI 2.109.1 requires a Docker-backed shadow database and Docker is not installed on this machine.
- The remote project has no `supabase_migrations.schema_migrations` table/history to pull.
- Type generation through the linked project succeeded for the `public` schema and produced `src/types/database.types.ts`.
- A read-only PostgreSQL catalog audit captured 37 public tables, 17 public functions, 86 public RLS policies, four Storage policies, constraints, foreign keys, grants, triggers, and bucket metadata in `docs/remote-schema-audit.json`.
- All 37 public tables have RLS enabled.
- The schema defines no PostgreSQL enum types; workflow values are lower-case text enforced by CHECK constraints. Inventory movement types are upper-case CHECK values.

No `db push`, `migration up`, reset, table drop, or remote schema creation was run.

## Application alignment

- Every Supabase browser, server, proxy, and admin client is parameterized with `Database`.
- Dynamic generic write payloads and nonexistent `updated_by` assumptions were removed. Supported writes now use literal generated `Insert`/`Update` contracts.
- Warehouse, location, product, category, supplier, inventory, document, profile, role, permission, notification, audit, and setting columns were reconciled to the generated types.
- Role assignments use `permission_code`; user invitation uses the actual role code and `admin_assign_user` RPC.
- Receiving uses `receive_goods_receipt_item` with destination location and idempotency key.
- Outbound uses `reserve_outbound_stock` and `finish_inventory_reservation`.
- Storage validation matches the actual private buckets, MIME allowlists, and size limits.

## Module audit

| Module | Actual remote contract used | Current state |
| --- | --- | --- |
| Authentication | Auth, `profiles`, `organizations` | Aligned; remote test login currently blocked by missing test user |
| Dashboard | products, balances, movements, transfers, adjustments, approvals, audit | Aligned |
| Warehouses / locations | `warehouses`, `warehouse_locations`, warehouse RLS | Aligned CRUD |
| Products / categories | `products`, `product_categories`, `units` | Aligned CRUD |
| Suppliers | `suppliers` | Aligned CRUD |
| Inventory | `inventory_balances`, `inventory_movements` | Read-only; atomic mutations only through RPC |
| Receiving | receipts/items + `receive_goods_receipt_item` | Draft CRUD and receive-item RPC aligned |
| Outbound | orders/items/reservations + reserve/finish RPCs | Draft CRUD, reserve, ship/release aligned |
| Picking | picking lists/items | Read aligned; no remote atomic picking transition RPC |
| Packing | packing orders | Read aligned; no remote atomic packing transition RPC |
| Transfers | transfers/items | Draft CRUD aligned; no remote atomic approval/ship/receive transition RPC |
| Adjustments | adjustments/items | Draft CRUD aligned for non-batch/serial items; no dedicated atomic apply/approval RPC |
| Stock opname | opname sessions/items | Draft/read aligned; no atomic count/review/apply RPC |
| Approvals | approval requests | Read aligned; no remote approval-decision RPC |
| Notifications | notifications | Read and mark-read aligned |
| Audit logs | audit logs | Read-only aligned |
| Users / roles | profiles, roles, assignments, permissions, `admin_assign_user` | Aligned |

## Verified database gaps

The remote database does not expose dedicated atomic RPCs for picking transitions, packing transitions, transfer approval/shipping/receiving, adjustment approval/application, stock-opname counting/review/application, or approval decisions. Those state-changing buttons remain unavailable rather than composing non-atomic table writes or inventing function names.

The adjustment draft UI intentionally rejects batch- or serial-tracked products because the current form does not capture the required lot identity. This is an application gap, not a reason to change the remote schema.

## Remote smoke-test status

The smoke script is credential-safe and covers login, profile, organization, role/permission loading, dashboard queries, warehouse read, temporary supplier create/read/cleanup, inventory read, and logout. On 2026-07-20 it stopped at login because the email configured in `TEST_ADMIN_EMAIL` was not present in the linked project's Auth user list. No master data was created; logout completed. Correct the local test account values or provision that Auth user before rerunning `npm run smoke:remote`.

A separate read-only service-client probe executed the application's select shapes against the remote PostgREST API. Authentication/profile, organization, role/permission relations, dashboard, warehouses, locations, products, categories/units, suppliers, inventory, receiving, outbound, picking, packing, transfers, adjustments, stock opname, approvals, notifications, audit logs, users, roles, settings, and Storage bucket discovery all passed. This proves table/column/relation query compatibility, but intentionally does not count as authenticated-user RLS verification.

## Local verification

- `npm run lint`: passed.
- `npm run typecheck`: passed.
- `npm run probe:remote`: every read-only module contract and Storage bucket probe passed.
- `npm run build`: production build passed and generated all application/API routes.
- `npm run dev -- --hostname 127.0.0.1 --port 3101`: server reached Ready; `GET /login` returned HTTP 200 with a complete HTML document and no application runtime error in the server log. The test listener was stopped afterward.
- Repository secret scan (excluding the ignored local `.env`): no JWT, service-role/access token, database password, or test credential value found.
