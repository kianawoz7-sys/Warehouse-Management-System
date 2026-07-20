-- OBSOLETE DRAFT — DO NOT APPLY. Created before the remote schema was inspected.
-- The current project already has a live schema; this file is intentionally not auto-applied.
-- All DDL is additive so a fresh project can bootstrap the same application contract safely.

create extension if not exists pgcrypto;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(), name text not null, code text unique,
  is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade, organization_id uuid references public.organizations(id),
  full_name text not null, email text not null, phone text, avatar_url text, is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id),
  code text not null, name text not null, description text, is_system boolean not null default false, created_at timestamptz not null default now(),
  unique (organization_id, code)
);
create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(), code text not null unique, name text not null, description text
);
create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade, permission_id uuid not null references public.permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);
create table if not exists public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade, role_id uuid not null references public.roles(id) on delete cascade,
  primary key (user_id, role_id)
);
create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  code text not null, name text not null, address text, city text, province text, phone text, manager_id uuid references public.profiles(id),
  capacity numeric(20,4) check (capacity is null or capacity >= 0), is_active boolean not null default true,
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create table if not exists public.user_warehouses (
  user_id uuid not null references public.profiles(id) on delete cascade, warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  primary key (user_id, warehouse_id)
);
create table if not exists public.warehouse_locations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), warehouse_id uuid not null references public.warehouses(id),
  parent_id uuid references public.warehouse_locations(id), code text not null, name text not null, location_type text not null,
  capacity numeric(20,4) check (capacity is null or capacity >= 0), status text not null default 'AVAILABLE', can_store_inventory boolean not null default true,
  is_active boolean not null default true, created_by uuid references public.profiles(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (warehouse_id, code)
);
create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), parent_id uuid references public.product_categories(id),
  code text not null, name text not null, description text, is_active boolean not null default true, created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, code)
);
create table if not exists public.units (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), code text not null, name text not null,
  decimal_scale smallint not null default 0 check (decimal_scale between 0 and 4), is_active boolean not null default true, unique (organization_id, code)
);
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), sku text not null, name text not null,
  description text, category_id uuid references public.product_categories(id), unit_id uuid references public.units(id), brand text, barcode text,
  purchase_price numeric(20,4) check (purchase_price is null or purchase_price >= 0), selling_price numeric(20,4) check (selling_price is null or selling_price >= 0),
  weight numeric(20,4) check (weight is null or weight >= 0), length numeric(20,4), width numeric(20,4), height numeric(20,4),
  minimum_stock numeric(20,4) not null default 0 check (minimum_stock >= 0), maximum_stock numeric(20,4) check (maximum_stock is null or maximum_stock >= 0),
  image_path text, is_active boolean not null default true, created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, sku)
);
create table if not exists public.product_barcodes (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), product_id uuid not null references public.products(id) on delete cascade,
  barcode text not null, is_primary boolean not null default false, unique (organization_id, barcode)
);
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), code text not null, name text not null,
  contact_name text, email text, phone text, address text, city text, notes text, is_active boolean not null default true,
  created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, code)
);
create table if not exists public.product_suppliers (
  product_id uuid not null references public.products(id) on delete cascade, supplier_id uuid not null references public.suppliers(id) on delete cascade,
  is_primary boolean not null default false, supplier_sku text, primary key (product_id, supplier_id)
);
create table if not exists public.inventory_balances (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), warehouse_id uuid not null references public.warehouses(id),
  location_id uuid not null references public.warehouse_locations(id), product_id uuid not null references public.products(id),
  quantity_on_hand numeric(20,4) not null default 0 check (quantity_on_hand >= 0), quantity_reserved numeric(20,4) not null default 0 check (quantity_reserved >= 0),
  quantity_damaged numeric(20,4) not null default 0 check (quantity_damaged >= 0), quantity_quarantine numeric(20,4) not null default 0 check (quantity_quarantine >= 0),
  quantity_in_transit numeric(20,4) not null default 0 check (quantity_in_transit >= 0), updated_at timestamptz not null default now(),
  unique (warehouse_id, location_id, product_id), check (quantity_reserved <= quantity_on_hand)
);
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), movement_number text not null,
  movement_type text not null, product_id uuid not null references public.products(id), quantity numeric(20,4) not null check (quantity > 0), unit_id uuid references public.units(id),
  source_warehouse_id uuid references public.warehouses(id), source_location_id uuid references public.warehouse_locations(id),
  destination_warehouse_id uuid references public.warehouses(id), destination_location_id uuid references public.warehouse_locations(id),
  reference_type text, reference_id uuid, notes text, created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(),
  unique (organization_id, movement_number)
);
create table if not exists public.inventory_reservations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), product_id uuid not null references public.products(id),
  warehouse_id uuid not null references public.warehouses(id), location_id uuid references public.warehouse_locations(id), quantity numeric(20,4) not null check (quantity > 0),
  reference_type text not null, reference_id uuid not null, status text not null default 'ACTIVE', created_at timestamptz not null default now()
);

create table if not exists public.goods_receipts (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), receipt_number text,
  supplier_id uuid references public.suppliers(id), warehouse_id uuid not null references public.warehouses(id), reference_number text, receipt_date date not null default current_date,
  status text not null default 'DRAFT', notes text, created_by uuid references public.profiles(id), approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, receipt_number)
);
create table if not exists public.goods_receipt_items (
  id uuid primary key default gen_random_uuid(), goods_receipt_id uuid not null references public.goods_receipts(id) on delete cascade, product_id uuid not null references public.products(id),
  expected_quantity numeric(20,4) not null check (expected_quantity > 0), received_quantity numeric(20,4) not null default 0 check (received_quantity >= 0),
  rejected_quantity numeric(20,4) not null default 0 check (rejected_quantity >= 0), receiving_location_id uuid references public.warehouse_locations(id),
  destination_location_id uuid references public.warehouse_locations(id), notes text
);
create table if not exists public.outbound_orders (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), outbound_number text,
  customer_name text not null, warehouse_id uuid not null references public.warehouses(id), reference_number text, shipping_address text not null,
  status text not null default 'DRAFT', notes text, created_by uuid references public.profiles(id), completed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, outbound_number)
);
create table if not exists public.outbound_order_items (
  id uuid primary key default gen_random_uuid(), outbound_order_id uuid not null references public.outbound_orders(id) on delete cascade, product_id uuid not null references public.products(id),
  requested_quantity numeric(20,4) not null check (requested_quantity > 0), picked_quantity numeric(20,4) not null default 0,
  shipped_quantity numeric(20,4) not null default 0, source_location_id uuid references public.warehouse_locations(id), notes text
);
create table if not exists public.picking_lists (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), picking_number text,
  outbound_order_id uuid references public.outbound_orders(id), warehouse_id uuid not null references public.warehouses(id), assigned_user_id uuid references public.profiles(id),
  status text not null default 'PENDING', started_at timestamptz, completed_at timestamptz, created_at timestamptz not null default now(), unique (organization_id, picking_number)
);
create table if not exists public.picking_list_items (
  id uuid primary key default gen_random_uuid(), picking_list_id uuid not null references public.picking_lists(id) on delete cascade, product_id uuid not null references public.products(id),
  source_location_id uuid not null references public.warehouse_locations(id), required_quantity numeric(20,4) not null check (required_quantity > 0),
  picked_quantity numeric(20,4) not null default 0, status text not null default 'PENDING'
);
create table if not exists public.packing_orders (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), packing_number text,
  outbound_id uuid not null references public.outbound_orders(id), packer_id uuid references public.profiles(id), package_count integer not null default 1 check (package_count > 0),
  weight numeric(20,4), length numeric(20,4), width numeric(20,4), height numeric(20,4), courier text, tracking_number text, notes text,
  status text not null default 'PENDING', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, packing_number)
);
create table if not exists public.stock_transfers (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), transfer_number text,
  source_warehouse_id uuid not null references public.warehouses(id), destination_warehouse_id uuid not null references public.warehouses(id),
  source_location_id uuid references public.warehouse_locations(id), destination_location_id uuid references public.warehouse_locations(id),
  requested_by uuid references public.profiles(id), approved_by uuid references public.profiles(id), shipped_by uuid references public.profiles(id), received_by uuid references public.profiles(id),
  status text not null default 'DRAFT', notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, transfer_number), check (source_warehouse_id <> destination_warehouse_id or source_location_id <> destination_location_id)
);
create table if not exists public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(), transfer_id uuid not null references public.stock_transfers(id) on delete cascade, product_id uuid not null references public.products(id),
  quantity numeric(20,4) not null check (quantity > 0), received_quantity numeric(20,4) not null default 0, source_location_id uuid references public.warehouse_locations(id),
  destination_location_id uuid references public.warehouse_locations(id), notes text
);
create table if not exists public.stock_adjustments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), adjustment_number text,
  warehouse_id uuid not null references public.warehouses(id), location_id uuid references public.warehouse_locations(id), adjustment_type text not null,
  reason text not null, evidence_path text, requested_by uuid references public.profiles(id), approved_by uuid references public.profiles(id),
  status text not null default 'DRAFT', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, adjustment_number)
);
create table if not exists public.stock_adjustment_items (
  id uuid primary key default gen_random_uuid(), stock_adjustment_id uuid not null references public.stock_adjustments(id) on delete cascade,
  product_id uuid not null references public.products(id), location_id uuid references public.warehouse_locations(id), current_quantity numeric(20,4) not null default 0,
  adjustment_quantity numeric(20,4) not null, final_quantity numeric(20,4) generated always as (current_quantity + adjustment_quantity) stored,
  notes text, check (final_quantity >= 0), check (adjustment_quantity <> 0)
);
create table if not exists public.stock_opnames (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), opname_number text,
  warehouse_id uuid not null references public.warehouses(id), location_id uuid references public.warehouse_locations(id), status text not null default 'DRAFT',
  notes text, started_at timestamptz, completed_at timestamptz, created_by uuid references public.profiles(id), reviewed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, opname_number)
);
create table if not exists public.stock_opname_items (
  id uuid primary key default gen_random_uuid(), stock_opname_id uuid not null references public.stock_opnames(id) on delete cascade,
  product_id uuid not null references public.products(id), location_id uuid not null references public.warehouse_locations(id), system_quantity numeric(20,4) not null,
  counted_quantity numeric(20,4) check (counted_quantity >= 0), difference numeric(20,4) generated always as (counted_quantity - system_quantity) stored,
  notes text, counted_by uuid references public.profiles(id), counted_at timestamptz
);
create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), approval_type text not null,
  reference_type text not null, reference_id uuid not null, requested_by uuid not null references public.profiles(id), assigned_approver uuid references public.profiles(id),
  status text not null default 'PENDING', decision_notes text, requested_at timestamptz not null default now(), decided_at timestamptz
);
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), user_id uuid not null references public.profiles(id),
  title text not null, message text not null, type text not null, reference_url text, is_read boolean not null default false, read_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), user_id uuid references public.profiles(id),
  action text not null, entity_type text not null, entity_id uuid, old_data jsonb, new_data jsonb, ip_address inet, user_agent text, created_at timestamptz not null default now()
);
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), entity_type text not null, entity_id uuid not null,
  bucket text not null, path text not null, mime_type text not null, size_bytes bigint not null check (size_bytes > 0), created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.system_settings (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), key text not null, value jsonb not null,
  updated_by uuid references public.profiles(id), updated_at timestamptz not null default now(), unique (organization_id, key)
);

create index if not exists inventory_balances_product_idx on public.inventory_balances(product_id, warehouse_id);
create index if not exists inventory_movements_created_idx on public.inventory_movements(organization_id, created_at desc);
create index if not exists inventory_movements_product_idx on public.inventory_movements(product_id, created_at desc);
create index if not exists notifications_user_unread_idx on public.notifications(user_id, is_read, created_at desc);
create index if not exists audit_logs_org_created_idx on public.audit_logs(organization_id, created_at desc);
