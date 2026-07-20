-- ============================================================================
-- StockFlow Warehouse Management System - Supabase Database V1
-- Run once on a NEW / EMPTY Supabase project through SQL Editor.
-- PostgreSQL + Supabase Auth + Storage + RLS
-- ============================================================================

begin;

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. COMMON FUNCTIONS
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 2. TENANT, USER, ROLE, AND PERMISSION TABLES
-- ============================================================================

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null,
  status text not null default 'active'
    check (status in ('active', 'inactive', 'suspended')),
  logo_url text,
  timezone text not null default 'Asia/Jakarta',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (code)
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  full_name text not null default '',
  email text,
  phone text,
  avatar_url text,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.permissions (
  code text primary key,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  is_system boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_code text not null references public.permissions(code) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_code)
);

create table public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

-- ============================================================================
-- 3. WAREHOUSE TABLES
-- ============================================================================

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  address text,
  city text,
  province text,
  postal_code text,
  phone text,
  manager_user_id uuid references public.profiles(id) on delete set null,
  capacity numeric(18,4) check (capacity is null or capacity >= 0),
  status text not null default 'active'
    check (status in ('active', 'inactive', 'maintenance')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.user_warehouses (
  user_id uuid not null references public.profiles(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, warehouse_id)
);

create table public.warehouse_locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  parent_id uuid references public.warehouse_locations(id) on delete restrict,
  code text not null,
  name text not null,
  location_type text not null default 'storage'
    check (location_type in (
      'receiving', 'storage', 'picking', 'packing', 'shipping',
      'damaged', 'quarantine', 'return'
    )),
  capacity numeric(18,4) check (capacity is null or capacity >= 0),
  can_store_stock boolean not null default true,
  status text not null default 'available'
    check (status in ('available', 'full', 'locked', 'maintenance', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (warehouse_id, code),
  check (parent_id is null or parent_id <> id)
);

-- ============================================================================
-- 4. PRODUCT AND SUPPLIER MASTER DATA
-- ============================================================================

create table public.units (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  symbol text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  parent_id uuid references public.product_categories(id) on delete restrict,
  name text not null,
  slug text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, slug),
  check (parent_id is null or parent_id <> id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid references public.product_categories(id) on delete set null,
  unit_id uuid not null references public.units(id) on delete restrict,
  sku text not null,
  name text not null,
  brand text,
  description text,
  purchase_price numeric(18,2) check (purchase_price is null or purchase_price >= 0),
  selling_price numeric(18,2) check (selling_price is null or selling_price >= 0),
  weight numeric(18,4) check (weight is null or weight >= 0),
  length numeric(18,4) check (length is null or length >= 0),
  width numeric(18,4) check (width is null or width >= 0),
  height numeric(18,4) check (height is null or height >= 0),
  minimum_stock numeric(18,4) not null default 0 check (minimum_stock >= 0),
  maximum_stock numeric(18,4) check (maximum_stock is null or maximum_stock >= 0),
  image_url text,
  track_batch boolean not null default false,
  track_serial boolean not null default false,
  track_expiry boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, sku),
  check (maximum_stock is null or maximum_stock >= minimum_stock)
);

create table public.product_barcodes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  barcode text not null,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique (organization_id, barcode)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  contact_name text,
  email text,
  phone text,
  address text,
  city text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.product_suppliers (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  supplier_sku text,
  purchase_price numeric(18,2) check (purchase_price is null or purchase_price >= 0),
  lead_time_days integer check (lead_time_days is null or lead_time_days >= 0),
  minimum_order_qty numeric(18,4) check (minimum_order_qty is null or minimum_order_qty >= 0),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (product_id, supplier_id)
);

-- ============================================================================
-- 5. INVENTORY CORE
-- ============================================================================

create table public.inventory_balances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  batch_no text not null default '',
  serial_no text not null default '',
  expiry_date date,
  quantity_on_hand numeric(18,4) not null default 0 check (quantity_on_hand >= 0),
  quantity_reserved numeric(18,4) not null default 0 check (quantity_reserved >= 0),
  quantity_damaged numeric(18,4) not null default 0 check (quantity_damaged >= 0),
  quantity_quarantine numeric(18,4) not null default 0 check (quantity_quarantine >= 0),
  quantity_available numeric(18,4)
    generated always as (quantity_on_hand - quantity_reserved) stored,
  updated_at timestamptz not null default now(),
  unique (organization_id, warehouse_id, location_id, product_id, batch_no, serial_no),
  check (quantity_reserved <= quantity_on_hand)
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  movement_number text not null,
  movement_type text not null
    check (movement_type in (
      'RECEIVE', 'PUTAWAY', 'MOVE', 'PICK', 'PACK', 'SHIP',
      'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT',
      'RETURN_IN', 'RETURN_OUT', 'DAMAGED',
      'QUARANTINE_IN', 'QUARANTINE_OUT'
    )),
  product_id uuid not null references public.products(id) on delete restrict,
  quantity numeric(18,4) not null check (quantity > 0),
  batch_no text not null default '',
  serial_no text not null default '',
  expiry_date date,
  source_warehouse_id uuid references public.warehouses(id) on delete restrict,
  source_location_id uuid references public.warehouse_locations(id) on delete restrict,
  destination_warehouse_id uuid references public.warehouses(id) on delete restrict,
  destination_location_id uuid references public.warehouse_locations(id) on delete restrict,
  reference_type text,
  reference_id uuid,
  idempotency_key text,
  notes text,
  status text not null default 'completed'
    check (status in ('draft', 'completed', 'cancelled')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (organization_id, movement_number),
  unique (organization_id, idempotency_key)
);

-- ============================================================================
-- 6. RECEIVING
-- ============================================================================

create table public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  receipt_number text not null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  reference_number text,
  receipt_date date not null default current_date,
  status text not null default 'draft'
    check (status in (
      'draft', 'confirmed', 'receiving', 'partially_received',
      'received', 'putaway', 'completed', 'cancelled'
    )),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  approved_by uuid references public.profiles(id) on delete set null,
  completed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (organization_id, receipt_number)
);

create table public.goods_receipt_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  goods_receipt_id uuid not null references public.goods_receipts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  expected_quantity numeric(18,4) not null default 0 check (expected_quantity >= 0),
  received_quantity numeric(18,4) not null default 0 check (received_quantity >= 0),
  rejected_quantity numeric(18,4) not null default 0 check (rejected_quantity >= 0),
  destination_location_id uuid references public.warehouse_locations(id) on delete restrict,
  batch_no text not null default '',
  serial_no text not null default '',
  expiry_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (received_quantity + rejected_quantity <= expected_quantity or expected_quantity = 0)
);

-- ============================================================================
-- 7. OUTBOUND, PICKING, PACKING, AND RESERVATIONS
-- ============================================================================

create table public.outbound_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  outbound_number text not null,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  customer_name text,
  customer_phone text,
  shipping_address text,
  reference_number text,
  status text not null default 'draft'
    check (status in (
      'draft', 'confirmed', 'picking', 'picked', 'packing',
      'ready_to_ship', 'shipped', 'completed', 'cancelled'
    )),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  completed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  shipped_at timestamptz,
  completed_at timestamptz,
  unique (organization_id, outbound_number)
);

create table public.outbound_order_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  outbound_order_id uuid not null references public.outbound_orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  requested_quantity numeric(18,4) not null check (requested_quantity > 0),
  reserved_quantity numeric(18,4) not null default 0 check (reserved_quantity >= 0),
  picked_quantity numeric(18,4) not null default 0 check (picked_quantity >= 0),
  shipped_quantity numeric(18,4) not null default 0 check (shipped_quantity >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (reserved_quantity <= requested_quantity),
  check (picked_quantity <= requested_quantity),
  check (shipped_quantity <= requested_quantity)
);

create table public.inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  outbound_order_id uuid not null references public.outbound_orders(id) on delete cascade,
  outbound_order_item_id uuid not null references public.outbound_order_items(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  batch_no text not null default '',
  serial_no text not null default '',
  quantity numeric(18,4) not null check (quantity > 0),
  status text not null default 'active'
    check (status in ('active', 'released', 'consumed', 'cancelled')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.picking_lists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  picking_number text not null,
  outbound_order_id uuid not null references public.outbound_orders(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  assigned_user_id uuid references public.profiles(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'assigned', 'in_progress', 'completed', 'cancelled')),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, picking_number)
);

create table public.picking_list_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  picking_list_id uuid not null references public.picking_lists(id) on delete cascade,
  outbound_order_item_id uuid not null references public.outbound_order_items(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  source_location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  required_quantity numeric(18,4) not null check (required_quantity > 0),
  picked_quantity numeric(18,4) not null default 0 check (picked_quantity >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'completed', 'short', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (picked_quantity <= required_quantity)
);

create table public.packing_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  packing_number text not null,
  outbound_order_id uuid not null unique references public.outbound_orders(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  packer_user_id uuid references public.profiles(id) on delete set null,
  package_count integer not null default 1 check (package_count > 0),
  weight numeric(18,4) check (weight is null or weight >= 0),
  length numeric(18,4) check (length is null or length >= 0),
  width numeric(18,4) check (width is null or width >= 0),
  height numeric(18,4) check (height is null or height >= 0),
  courier text,
  tracking_number text,
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'packed', 'ready_to_ship', 'cancelled')),
  notes text,
  packed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, packing_number)
);

-- ============================================================================
-- 8. STOCK TRANSFERS
-- ============================================================================

create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  transfer_number text not null,
  transfer_type text not null default 'inter_warehouse'
    check (transfer_type in ('internal', 'inter_warehouse')),
  source_warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  destination_warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  status text not null default 'draft'
    check (status in ('draft', 'requested', 'approved', 'in_transit', 'received', 'completed', 'cancelled')),
  requested_by uuid references public.profiles(id) on delete set null,
  approved_by uuid references public.profiles(id) on delete set null,
  shipped_by uuid references public.profiles(id) on delete set null,
  received_by uuid references public.profiles(id) on delete set null,
  notes text,
  requested_at timestamptz,
  approved_at timestamptz,
  shipped_at timestamptz,
  received_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, transfer_number),
  check (
    transfer_type = 'internal'
    or source_warehouse_id <> destination_warehouse_id
  )
);

create table public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  stock_transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  source_location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  destination_location_id uuid references public.warehouse_locations(id) on delete restrict,
  requested_quantity numeric(18,4) not null check (requested_quantity > 0),
  shipped_quantity numeric(18,4) not null default 0 check (shipped_quantity >= 0),
  received_quantity numeric(18,4) not null default 0 check (received_quantity >= 0),
  batch_no text not null default '',
  serial_no text not null default '',
  expiry_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (shipped_quantity <= requested_quantity),
  check (received_quantity <= shipped_quantity)
);

-- ============================================================================
-- 9. STOCK ADJUSTMENTS
-- ============================================================================

create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  adjustment_number text not null,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  adjustment_type text not null
    check (adjustment_type in ('increase', 'decrease', 'damaged', 'lost', 'found', 'correction')),
  status text not null default 'draft'
    check (status in ('draft', 'pending_approval', 'approved', 'rejected', 'completed', 'cancelled')),
  reason text not null,
  evidence_url text,
  requested_by uuid references public.profiles(id) on delete set null,
  approved_by uuid references public.profiles(id) on delete set null,
  decision_notes text,
  requested_at timestamptz,
  approved_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, adjustment_number)
);

create table public.stock_adjustment_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  stock_adjustment_id uuid not null references public.stock_adjustments(id) on delete cascade,
  location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  system_quantity numeric(18,4) not null default 0 check (system_quantity >= 0),
  adjustment_quantity numeric(18,4) not null check (adjustment_quantity <> 0),
  final_quantity numeric(18,4) not null check (final_quantity >= 0),
  batch_no text not null default '',
  serial_no text not null default '',
  expiry_date date,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (final_quantity = system_quantity + adjustment_quantity)
);

-- ============================================================================
-- 10. STOCK OPNAME
-- ============================================================================

create table public.stock_opnames (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  opname_number text not null,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  location_id uuid references public.warehouse_locations(id) on delete restrict,
  status text not null default 'draft'
    check (status in ('draft', 'counting', 'review', 'adjustment_pending', 'completed', 'cancelled')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, opname_number)
);

create table public.stock_opname_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  stock_opname_id uuid not null references public.stock_opnames(id) on delete cascade,
  location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  system_quantity numeric(18,4) not null default 0 check (system_quantity >= 0),
  counted_quantity numeric(18,4) check (counted_quantity is null or counted_quantity >= 0),
  difference numeric(18,4)
    generated always as (case when counted_quantity is null then null else counted_quantity - system_quantity end) stored,
  batch_no text not null default '',
  serial_no text not null default '',
  counted_by uuid references public.profiles(id) on delete set null,
  counted_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 11. APPROVALS, NOTIFICATIONS, AUDIT, SETTINGS, ATTACHMENTS
-- ============================================================================

create table public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  approval_type text not null,
  reference_type text not null,
  reference_id uuid not null,
  requested_by uuid references public.profiles(id) on delete set null,
  assigned_approver_id uuid references public.profiles(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  request_notes text,
  decision_notes text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  notification_type text not null default 'info',
  reference_url text,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  old_data jsonb,
  new_data jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  file_name text not null,
  file_url text not null,
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.system_settings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  setting_key text not null,
  setting_value jsonb not null default '{}'::jsonb,
  description text,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, setting_key)
);

create table public.document_counters (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_id uuid references public.warehouses(id) on delete cascade,
  document_type text not null,
  period text not null,
  last_number bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (organization_id, warehouse_id, document_type, period)
);

-- ============================================================================
-- 12. INDEXES
-- ============================================================================

create index idx_profiles_organization on public.profiles(organization_id);
create index idx_roles_organization on public.roles(organization_id);
create index idx_warehouses_organization on public.warehouses(organization_id);
create index idx_locations_warehouse on public.warehouse_locations(warehouse_id, parent_id);
create index idx_products_org_name on public.products(organization_id, name);
create index idx_products_category on public.products(category_id);
create index idx_product_barcodes_product on public.product_barcodes(product_id);
create index idx_suppliers_org_name on public.suppliers(organization_id, name);
create index idx_inventory_balance_lookup on public.inventory_balances(warehouse_id, location_id, product_id);
create index idx_inventory_balance_product on public.inventory_balances(organization_id, product_id);
create index idx_inventory_movements_created on public.inventory_movements(organization_id, created_at desc);
create index idx_inventory_movements_product on public.inventory_movements(product_id, created_at desc);
create index idx_inventory_movements_reference on public.inventory_movements(reference_type, reference_id);
create index idx_goods_receipts_status on public.goods_receipts(organization_id, warehouse_id, status);
create index idx_outbound_status on public.outbound_orders(organization_id, warehouse_id, status);
create index idx_reservations_active on public.inventory_reservations(warehouse_id, product_id, status);
create index idx_picking_assigned on public.picking_lists(assigned_user_id, status);
create index idx_transfers_status on public.stock_transfers(organization_id, status);
create index idx_adjustments_status on public.stock_adjustments(organization_id, status);
create index idx_opnames_status on public.stock_opnames(organization_id, status);
create index idx_approvals_assigned on public.approval_requests(assigned_approver_id, status);
create index idx_notifications_user on public.notifications(user_id, is_read, created_at desc);
create index idx_audit_org_created on public.audit_logs(organization_id, created_at desc);

-- ============================================================================
-- 13. AUTHORIZATION HELPERS
-- ============================================================================

create or replace function public.current_organization_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.organization_id
  from public.profiles p
  where p.id = auth.uid()
    and p.is_active = true
  limit 1;
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active = true
      and p.organization_id is not null
  );
$$;

create or replace function public.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    join public.roles r on r.id = ur.role_id
    join public.role_permissions rp on rp.role_id = r.id
    where p.id = auth.uid()
      and p.is_active = true
      and r.organization_id = p.organization_id
      and rp.permission_code = p_permission
  );
$$;

create or replace function public.is_organization_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    join public.roles r on r.id = ur.role_id
    where p.id = auth.uid()
      and p.is_active = true
      and r.organization_id = p.organization_id
      and r.code in ('super_admin', 'warehouse_manager')
  );
$$;

create or replace function public.can_access_warehouse(p_warehouse_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.warehouses w
    join public.profiles p on p.id = auth.uid()
    where w.id = p_warehouse_id
      and w.organization_id = p.organization_id
      and p.is_active = true
      and (
        public.is_organization_admin()
        or exists (
          select 1
          from public.user_warehouses uw
          where uw.user_id = p.id
            and uw.warehouse_id = w.id
        )
      )
  );
$$;

-- ============================================================================
-- 14. AUTH PROFILE TRIGGER
-- ============================================================================

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    id,
    full_name,
    email,
    is_active
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    false
  )
  on conflict (id) do update
  set email = excluded.email,
      updated_at = now();

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert or update of email on auth.users
  for each row execute function public.handle_new_auth_user();

-- Backfill profiles for users created before this script.
insert into public.profiles (id, full_name, email, is_active)
select
  u.id,
  coalesce(u.raw_user_meta_data ->> 'full_name', ''),
  u.email,
  false
from auth.users u
on conflict (id) do nothing;

-- ============================================================================
-- 15. DEFAULT PERMISSIONS AND ROLES
-- ============================================================================

insert into public.permissions (code, name, description) values
  ('warehouse.view', 'View warehouses', 'View warehouses and locations'),
  ('warehouse.manage', 'Manage warehouses', 'Create and update warehouses and locations'),
  ('product.view', 'View products', 'View products, units, categories, and barcodes'),
  ('product.manage', 'Manage products', 'Create and update product master data'),
  ('supplier.view', 'View suppliers', 'View supplier data'),
  ('supplier.manage', 'Manage suppliers', 'Create and update suppliers'),
  ('inventory.view', 'View inventory', 'View balances and inventory movements'),
  ('inventory.move', 'Move inventory', 'Create operational inventory movements'),
  ('inventory.adjust', 'Adjust inventory', 'Create stock adjustments'),
  ('receiving.view', 'View receiving', 'View goods receipts'),
  ('receiving.manage', 'Manage receiving', 'Create and process goods receipts'),
  ('outbound.view', 'View outbound', 'View outbound orders'),
  ('outbound.manage', 'Manage outbound', 'Create and process outbound orders'),
  ('picking.view', 'View picking', 'View picking lists'),
  ('picking.manage', 'Manage picking', 'Process picking lists'),
  ('packing.view', 'View packing', 'View packing orders'),
  ('packing.manage', 'Manage packing', 'Process packing orders'),
  ('transfer.view', 'View transfers', 'View stock transfers'),
  ('transfer.manage', 'Manage transfers', 'Create and process stock transfers'),
  ('transfer.approve', 'Approve transfers', 'Approve inter-warehouse transfers'),
  ('stock_opname.view', 'View stock opname', 'View stock opname documents'),
  ('stock_opname.manage', 'Manage stock opname', 'Create and count stock opname'),
  ('stock_opname.approve', 'Approve stock opname', 'Review and approve differences'),
  ('approval.view', 'View approvals', 'View approval requests'),
  ('approval.approve', 'Decide approvals', 'Approve or reject requests'),
  ('user.view', 'View users', 'View organization users'),
  ('user.manage', 'Manage users', 'Onboard users and assign access'),
  ('report.view', 'View reports', 'View and export reports'),
  ('audit_log.view', 'View audit logs', 'View audit history'),
  ('settings.view', 'View settings', 'View organization settings'),
  ('settings.manage', 'Manage settings', 'Update organization settings')
on conflict (code) do update
set name = excluded.name,
    description = excluded.description;

create or replace function public.seed_default_roles(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_super_admin uuid;
  v_manager uuid;
  v_supervisor uuid;
  v_inventory_staff uuid;
  v_picker uuid;
  v_packer uuid;
  v_viewer uuid;
begin
  insert into public.roles (organization_id, code, name, description)
  values
    (p_organization_id, 'super_admin', 'Super Admin', 'Full organization access'),
    (p_organization_id, 'warehouse_manager', 'Warehouse Manager', 'Manages warehouse operations'),
    (p_organization_id, 'supervisor', 'Warehouse Supervisor', 'Supervises daily operations'),
    (p_organization_id, 'inventory_staff', 'Inventory Staff', 'Handles receiving, movements, and stock counts'),
    (p_organization_id, 'picker', 'Picker', 'Handles picking tasks'),
    (p_organization_id, 'packer', 'Packer', 'Handles packing tasks'),
    (p_organization_id, 'viewer', 'Viewer', 'Read-only operational access')
  on conflict (organization_id, code) do nothing;

  select id into v_super_admin from public.roles where organization_id = p_organization_id and code = 'super_admin';
  select id into v_manager from public.roles where organization_id = p_organization_id and code = 'warehouse_manager';
  select id into v_supervisor from public.roles where organization_id = p_organization_id and code = 'supervisor';
  select id into v_inventory_staff from public.roles where organization_id = p_organization_id and code = 'inventory_staff';
  select id into v_picker from public.roles where organization_id = p_organization_id and code = 'picker';
  select id into v_packer from public.roles where organization_id = p_organization_id and code = 'packer';
  select id into v_viewer from public.roles where organization_id = p_organization_id and code = 'viewer';

  insert into public.role_permissions (role_id, permission_code)
  select v_super_admin, p.code from public.permissions p
  on conflict do nothing;

  insert into public.role_permissions (role_id, permission_code)
  select v_manager, p.code from public.permissions p
  on conflict do nothing;

  insert into public.role_permissions (role_id, permission_code)
  select v_supervisor, p.code
  from public.permissions p
  where p.code not in ('user.manage', 'settings.manage')
  on conflict do nothing;

  insert into public.role_permissions (role_id, permission_code)
  select v_inventory_staff, p.code
  from public.permissions p
  where p.code in (
    'warehouse.view', 'product.view', 'supplier.view',
    'inventory.view', 'inventory.move', 'inventory.adjust',
    'receiving.view', 'receiving.manage',
    'transfer.view', 'transfer.manage',
    'stock_opname.view', 'stock_opname.manage',
    'approval.view'
  )
  on conflict do nothing;

  insert into public.role_permissions (role_id, permission_code)
  select v_picker, p.code
  from public.permissions p
  where p.code in (
    'warehouse.view', 'product.view', 'inventory.view',
    'outbound.view', 'picking.view', 'picking.manage'
  )
  on conflict do nothing;

  insert into public.role_permissions (role_id, permission_code)
  select v_packer, p.code
  from public.permissions p
  where p.code in (
    'warehouse.view', 'product.view', 'outbound.view',
    'picking.view', 'packing.view', 'packing.manage'
  )
  on conflict do nothing;

  insert into public.role_permissions (role_id, permission_code)
  select v_viewer, p.code
  from public.permissions p
  where p.code like '%.view'
     or p.code = 'report.view'
  on conflict do nothing;
end;
$$;

-- Run this ONCE after creating the first user in Supabase Authentication.
-- This function is intentionally unavailable to anon/authenticated API roles.
create or replace function public.bootstrap_first_admin(
  p_user_id uuid,
  p_organization_name text,
  p_organization_code text,
  p_full_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_role_id uuid;
  v_email text;
begin
  if exists (select 1 from public.organizations) then
    raise exception 'Bootstrap is only allowed when no organization exists';
  end if;

  select email into v_email
  from auth.users
  where id = p_user_id;

  if v_email is null then
    raise exception 'Auth user % was not found', p_user_id;
  end if;

  insert into public.organizations (name, code, created_by)
  values (trim(p_organization_name), upper(trim(p_organization_code)), p_user_id)
  returning id into v_organization_id;

  perform public.seed_default_roles(v_organization_id);

  insert into public.profiles (
    id, organization_id, full_name, email, is_active
  )
  values (
    p_user_id, v_organization_id, trim(p_full_name), v_email, true
  )
  on conflict (id) do update
  set organization_id = excluded.organization_id,
      full_name = excluded.full_name,
      email = excluded.email,
      is_active = true,
      updated_at = now();

  select id into v_role_id
  from public.roles
  where organization_id = v_organization_id
    and code = 'super_admin';

  insert into public.user_roles (user_id, role_id)
  values (p_user_id, v_role_id)
  on conflict do nothing;

  insert into public.system_settings (
    organization_id, setting_key, setting_value, description, updated_by
  ) values
    (v_organization_id, 'adjustment_approval_threshold', '{"quantity":5}'::jsonb, 'Quantity difference requiring manager approval', p_user_id),
    (v_organization_id, 'default_currency', '{"code":"IDR"}'::jsonb, 'Default currency', p_user_id)
  on conflict (organization_id, setting_key) do nothing;

  return v_organization_id;
end;
$$;

create or replace function public.admin_assign_user(
  p_user_id uuid,
  p_full_name text,
  p_role_code text,
  p_warehouse_ids uuid[] default array[]::uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_role_id uuid;
  v_email text;
begin
  v_org := public.current_organization_id();

  if v_org is null or not public.has_permission('user.manage') then
    raise exception 'Not authorized to manage users';
  end if;

  select email into v_email from auth.users where id = p_user_id;
  if v_email is null then
    raise exception 'Auth user % was not found', p_user_id;
  end if;

  select id into v_role_id
  from public.roles
  where organization_id = v_org
    and code = p_role_code;

  if v_role_id is null then
    raise exception 'Role code % was not found', p_role_code;
  end if;

  if exists (
    select 1
    from unnest(p_warehouse_ids) x(warehouse_id)
    left join public.warehouses w
      on w.id = x.warehouse_id
     and w.organization_id = v_org
    where w.id is null
  ) then
    raise exception 'One or more warehouses do not belong to the organization';
  end if;

  insert into public.profiles (id, organization_id, full_name, email, is_active)
  values (p_user_id, v_org, trim(p_full_name), v_email, true)
  on conflict (id) do update
  set organization_id = excluded.organization_id,
      full_name = excluded.full_name,
      email = excluded.email,
      is_active = true,
      updated_at = now();

  delete from public.user_roles where user_id = p_user_id;
  insert into public.user_roles (user_id, role_id) values (p_user_id, v_role_id);

  delete from public.user_warehouses where user_id = p_user_id;
  insert into public.user_warehouses (user_id, warehouse_id)
  select p_user_id, x.warehouse_id
  from unnest(p_warehouse_ids) x(warehouse_id)
  on conflict do nothing;
end;
$$;

-- ============================================================================
-- 16. DOCUMENT NUMBERING
-- ============================================================================

create or replace function public.next_document_number(
  p_organization_id uuid,
  p_warehouse_id uuid,
  p_document_type text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period text := to_char(current_date, 'YYYYMM');
  v_warehouse_code text;
  v_next bigint;
  v_warehouse_key uuid;
begin
  if p_organization_id is null then
    raise exception 'organization_id is required';
  end if;

  if p_warehouse_id is null then
    raise exception 'warehouse_id is required for operational documents';
  end if;

  select code into v_warehouse_code
  from public.warehouses
  where id = p_warehouse_id
    and organization_id = p_organization_id;

  if v_warehouse_code is null then
    raise exception 'Warehouse does not belong to organization';
  end if;

  v_warehouse_key := p_warehouse_id;

  insert into public.document_counters (
    organization_id, warehouse_id, document_type, period, last_number
  )
  values (
    p_organization_id, v_warehouse_key, upper(p_document_type), v_period, 1
  )
  on conflict (organization_id, warehouse_id, document_type, period)
  do update set
    last_number = document_counters.last_number + 1,
    updated_at = now()
  returning last_number into v_next;

  return format(
    '%s-%s-%s-%s',
    upper(p_document_type),
    upper(v_warehouse_code),
    v_period,
    lpad(v_next::text, 5, '0')
  );
end;
$$;

create or replace function public.assign_document_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_org uuid;
  v_warehouse uuid;
  v_number_column text;
  v_current_number text;
  v_document_type text;
begin
  v_payload := to_jsonb(new);
  v_document_type := tg_argv[0];
  v_number_column := tg_argv[1];
  v_org := nullif(v_payload ->> 'organization_id', '')::uuid;
  v_warehouse := coalesce(
    nullif(v_payload ->> 'warehouse_id', '')::uuid,
    nullif(v_payload ->> 'source_warehouse_id', '')::uuid
  );
  v_current_number := v_payload ->> v_number_column;

  if v_current_number is null or btrim(v_current_number) = '' then
    new := jsonb_populate_record(
      new,
      jsonb_build_object(
        v_number_column,
        public.next_document_number(v_org, v_warehouse, v_document_type)
      )
    );
  end if;

  return new;
end;
$$;

create trigger goods_receipts_number_trigger
before insert on public.goods_receipts
for each row execute function public.assign_document_number('GR', 'receipt_number');

create trigger outbound_orders_number_trigger
before insert on public.outbound_orders
for each row execute function public.assign_document_number('OUT', 'outbound_number');

create trigger picking_lists_number_trigger
before insert on public.picking_lists
for each row execute function public.assign_document_number('PICK', 'picking_number');

create trigger packing_orders_number_trigger
before insert on public.packing_orders
for each row execute function public.assign_document_number('PACK', 'packing_number');

create trigger stock_transfers_number_trigger
before insert on public.stock_transfers
for each row execute function public.assign_document_number('TRF', 'transfer_number');

create trigger stock_adjustments_number_trigger
before insert on public.stock_adjustments
for each row execute function public.assign_document_number('ADJ', 'adjustment_number');

create trigger stock_opnames_number_trigger
before insert on public.stock_opnames
for each row execute function public.assign_document_number('OPN', 'opname_number');

-- ============================================================================
-- 17. INVENTORY TRANSACTION FUNCTIONS
-- ============================================================================

create or replace function public.post_inventory_movement(
  p_movement_type text,
  p_product_id uuid,
  p_quantity numeric,
  p_source_warehouse_id uuid default null,
  p_source_location_id uuid default null,
  p_destination_warehouse_id uuid default null,
  p_destination_location_id uuid default null,
  p_batch_no text default '',
  p_serial_no text default '',
  p_expiry_date date default null,
  p_reference_type text default null,
  p_reference_id uuid default null,
  p_notes text default null,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_user uuid;
  v_movement_id uuid;
  v_movement_number text;
  v_source_balance public.inventory_balances%rowtype;
  v_destination_balance public.inventory_balances%rowtype;
  v_effective_destination_warehouse uuid;
  v_effective_destination_location uuid;
begin
  v_org := public.current_organization_id();
  v_user := auth.uid();

  if v_org is null then
    raise exception 'Active organization profile is required';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be greater than zero';
  end if;

  if p_movement_type in ('ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'DAMAGED') then
    if not public.has_permission('inventory.adjust') then
      raise exception 'Missing inventory.adjust permission';
    end if;
  elsif not public.has_permission('inventory.move')
    and not public.has_permission('receiving.manage')
    and not public.has_permission('outbound.manage')
    and not public.has_permission('transfer.manage') then
    raise exception 'Missing inventory movement permission';
  end if;

  if not exists (
    select 1 from public.products p
    where p.id = p_product_id
      and p.organization_id = v_org
      and p.is_active = true
  ) then
    raise exception 'Product was not found in the current organization';
  end if;

  if p_source_warehouse_id is not null then
    if not public.can_access_warehouse(p_source_warehouse_id) then
      raise exception 'No access to source warehouse';
    end if;

    if p_source_location_id is null or not exists (
      select 1 from public.warehouse_locations l
      where l.id = p_source_location_id
        and l.warehouse_id = p_source_warehouse_id
        and l.organization_id = v_org
        and l.status <> 'inactive'
    ) then
      raise exception 'Invalid source location';
    end if;
  end if;

  if p_destination_warehouse_id is not null then
    if not public.can_access_warehouse(p_destination_warehouse_id) then
      raise exception 'No access to destination warehouse';
    end if;

    if p_destination_location_id is null or not exists (
      select 1 from public.warehouse_locations l
      where l.id = p_destination_location_id
        and l.warehouse_id = p_destination_warehouse_id
        and l.organization_id = v_org
        and l.status <> 'inactive'
    ) then
      raise exception 'Invalid destination location';
    end if;
  end if;

  if p_movement_type in ('RECEIVE', 'TRANSFER_IN', 'ADJUSTMENT_IN', 'RETURN_IN')
     and p_destination_location_id is null then
    raise exception '% requires a destination', p_movement_type;
  end if;

  if p_movement_type in ('SHIP', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'RETURN_OUT', 'DAMAGED', 'QUARANTINE_IN', 'QUARANTINE_OUT')
     and p_source_location_id is null then
    raise exception '% requires a source', p_movement_type;
  end if;

  if p_movement_type in ('PUTAWAY', 'MOVE', 'PICK', 'PACK')
     and (p_source_location_id is null or p_destination_location_id is null) then
    raise exception '% requires a source and destination', p_movement_type;
  end if;

  if p_idempotency_key is not null then
    select id into v_movement_id
    from public.inventory_movements
    where organization_id = v_org
      and idempotency_key = p_idempotency_key;

    if v_movement_id is not null then
      return v_movement_id;
    end if;
  end if;

  if p_source_location_id is not null then
    select * into v_source_balance
    from public.inventory_balances b
    where b.organization_id = v_org
      and b.warehouse_id = p_source_warehouse_id
      and b.location_id = p_source_location_id
      and b.product_id = p_product_id
      and b.batch_no = coalesce(p_batch_no, '')
      and b.serial_no = coalesce(p_serial_no, '')
    for update;

    if not found then
      raise exception 'Source inventory balance does not exist';
    end if;
  end if;

  if p_movement_type = 'DAMAGED' then
    if v_source_balance.quantity_on_hand < p_quantity then
      raise exception 'Insufficient source stock';
    end if;

    update public.inventory_balances
    set quantity_on_hand = quantity_on_hand - p_quantity,
        quantity_damaged = quantity_damaged + p_quantity,
        updated_at = now()
    where id = v_source_balance.id;

    v_effective_destination_warehouse := p_source_warehouse_id;
    v_effective_destination_location := p_source_location_id;

  elsif p_movement_type = 'QUARANTINE_IN' then
    if v_source_balance.quantity_on_hand < p_quantity then
      raise exception 'Insufficient source stock';
    end if;

    update public.inventory_balances
    set quantity_on_hand = quantity_on_hand - p_quantity,
        quantity_quarantine = quantity_quarantine + p_quantity,
        updated_at = now()
    where id = v_source_balance.id;

    v_effective_destination_warehouse := p_source_warehouse_id;
    v_effective_destination_location := p_source_location_id;

  elsif p_movement_type = 'QUARANTINE_OUT' then
    if v_source_balance.quantity_quarantine < p_quantity then
      raise exception 'Insufficient quarantine stock';
    end if;

    if p_destination_location_id is null then
      raise exception 'QUARANTINE_OUT requires a destination';
    end if;

    update public.inventory_balances
    set quantity_quarantine = quantity_quarantine - p_quantity,
        updated_at = now()
    where id = v_source_balance.id;

    insert into public.inventory_balances (
      organization_id, warehouse_id, location_id, product_id,
      batch_no, serial_no, expiry_date, quantity_on_hand
    ) values (
      v_org, p_destination_warehouse_id, p_destination_location_id, p_product_id,
      coalesce(p_batch_no, ''), coalesce(p_serial_no, ''), p_expiry_date, p_quantity
    )
    on conflict (organization_id, warehouse_id, location_id, product_id, batch_no, serial_no)
    do update set
      quantity_on_hand = inventory_balances.quantity_on_hand + excluded.quantity_on_hand,
      expiry_date = coalesce(excluded.expiry_date, inventory_balances.expiry_date),
      updated_at = now();

    v_effective_destination_warehouse := p_destination_warehouse_id;
    v_effective_destination_location := p_destination_location_id;

  else
    if p_source_location_id is not null then
      if v_source_balance.quantity_on_hand - v_source_balance.quantity_reserved < p_quantity then
        raise exception 'Insufficient available source stock';
      end if;

      update public.inventory_balances
      set quantity_on_hand = quantity_on_hand - p_quantity,
          updated_at = now()
      where id = v_source_balance.id;
    end if;

    if p_destination_location_id is not null then
      insert into public.inventory_balances (
        organization_id, warehouse_id, location_id, product_id,
        batch_no, serial_no, expiry_date, quantity_on_hand
      ) values (
        v_org, p_destination_warehouse_id, p_destination_location_id, p_product_id,
        coalesce(p_batch_no, ''), coalesce(p_serial_no, ''), p_expiry_date, p_quantity
      )
      on conflict (organization_id, warehouse_id, location_id, product_id, batch_no, serial_no)
      do update set
        quantity_on_hand = inventory_balances.quantity_on_hand + excluded.quantity_on_hand,
        expiry_date = coalesce(excluded.expiry_date, inventory_balances.expiry_date),
        updated_at = now();
    end if;

    v_effective_destination_warehouse := p_destination_warehouse_id;
    v_effective_destination_location := p_destination_location_id;
  end if;

  v_movement_number := public.next_document_number(
    v_org,
    coalesce(p_source_warehouse_id, p_destination_warehouse_id),
    'MOV'
  );

  insert into public.inventory_movements (
    organization_id,
    movement_number,
    movement_type,
    product_id,
    quantity,
    batch_no,
    serial_no,
    expiry_date,
    source_warehouse_id,
    source_location_id,
    destination_warehouse_id,
    destination_location_id,
    reference_type,
    reference_id,
    idempotency_key,
    notes,
    status,
    created_by,
    completed_at
  ) values (
    v_org,
    v_movement_number,
    p_movement_type,
    p_product_id,
    p_quantity,
    coalesce(p_batch_no, ''),
    coalesce(p_serial_no, ''),
    p_expiry_date,
    p_source_warehouse_id,
    p_source_location_id,
    v_effective_destination_warehouse,
    v_effective_destination_location,
    p_reference_type,
    p_reference_id,
    p_idempotency_key,
    p_notes,
    'completed',
    v_user,
    now()
  ) returning id into v_movement_id;

  return v_movement_id;
end;
$$;

create or replace function public.receive_goods_receipt_item(
  p_goods_receipt_item_id uuid,
  p_quantity numeric,
  p_destination_location_id uuid,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_item public.goods_receipt_items%rowtype;
  v_receipt public.goods_receipts%rowtype;
  v_movement_id uuid;
  v_new_received numeric;
begin
  v_org := public.current_organization_id();

  if not public.has_permission('receiving.manage') then
    raise exception 'Missing receiving.manage permission';
  end if;

  if p_idempotency_key is not null then
    select id into v_movement_id
    from public.inventory_movements
    where organization_id = v_org
      and idempotency_key = p_idempotency_key;

    if v_movement_id is not null then
      return v_movement_id;
    end if;
  end if;

  select * into v_item
  from public.goods_receipt_items
  where id = p_goods_receipt_item_id
    and organization_id = v_org
  for update;

  if not found then
    raise exception 'Goods receipt item was not found';
  end if;

  select * into v_receipt
  from public.goods_receipts
  where id = v_item.goods_receipt_id
    and organization_id = v_org
  for update;

  if v_receipt.status in ('completed', 'cancelled') then
    raise exception 'Goods receipt can no longer be changed';
  end if;

  if p_quantity <= 0 then
    raise exception 'Quantity must be greater than zero';
  end if;

  v_new_received := v_item.received_quantity + p_quantity;

  if v_item.expected_quantity > 0
     and v_new_received + v_item.rejected_quantity > v_item.expected_quantity then
    raise exception 'Received quantity exceeds expected quantity';
  end if;

  v_movement_id := public.post_inventory_movement(
    p_movement_type := 'RECEIVE',
    p_product_id := v_item.product_id,
    p_quantity := p_quantity,
    p_destination_warehouse_id := v_receipt.warehouse_id,
    p_destination_location_id := p_destination_location_id,
    p_batch_no := v_item.batch_no,
    p_serial_no := v_item.serial_no,
    p_expiry_date := v_item.expiry_date,
    p_reference_type := 'goods_receipt',
    p_reference_id := v_receipt.id,
    p_notes := v_item.notes,
    p_idempotency_key := p_idempotency_key
  );

  update public.goods_receipt_items
  set received_quantity = v_new_received,
      destination_location_id = p_destination_location_id,
      updated_at = now()
  where id = v_item.id;

  update public.goods_receipts gr
  set status = case
    when not exists (
      select 1
      from public.goods_receipt_items gri
      where gri.goods_receipt_id = gr.id
        and gri.expected_quantity > 0
        and gri.received_quantity + gri.rejected_quantity < gri.expected_quantity
    ) then 'received'
    else 'partially_received'
  end,
  updated_at = now()
  where gr.id = v_receipt.id;

  return v_movement_id;
end;
$$;

create or replace function public.reserve_outbound_stock(
  p_outbound_order_item_id uuid,
  p_location_id uuid,
  p_quantity numeric,
  p_batch_no text default '',
  p_serial_no text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_user uuid;
  v_item public.outbound_order_items%rowtype;
  v_order public.outbound_orders%rowtype;
  v_balance public.inventory_balances%rowtype;
  v_reservation_id uuid;
begin
  v_org := public.current_organization_id();
  v_user := auth.uid();

  if not public.has_permission('outbound.manage') then
    raise exception 'Missing outbound.manage permission';
  end if;

  if p_quantity <= 0 then
    raise exception 'Quantity must be greater than zero';
  end if;

  select * into v_item
  from public.outbound_order_items
  where id = p_outbound_order_item_id
    and organization_id = v_org
  for update;

  if not found then
    raise exception 'Outbound item was not found';
  end if;

  select * into v_order
  from public.outbound_orders
  where id = v_item.outbound_order_id
    and organization_id = v_org
  for update;

  if v_order.status in ('shipped', 'completed', 'cancelled') then
    raise exception 'Outbound order can no longer be reserved';
  end if;

  if not public.can_access_warehouse(v_order.warehouse_id) then
    raise exception 'No access to outbound warehouse';
  end if;

  if v_item.reserved_quantity + p_quantity > v_item.requested_quantity then
    raise exception 'Reservation exceeds requested quantity';
  end if;

  select * into v_balance
  from public.inventory_balances b
  where b.organization_id = v_org
    and b.warehouse_id = v_order.warehouse_id
    and b.location_id = p_location_id
    and b.product_id = v_item.product_id
    and b.batch_no = coalesce(p_batch_no, '')
    and b.serial_no = coalesce(p_serial_no, '')
  for update;

  if not found or v_balance.quantity_available < p_quantity then
    raise exception 'Insufficient available stock';
  end if;

  update public.inventory_balances
  set quantity_reserved = quantity_reserved + p_quantity,
      updated_at = now()
  where id = v_balance.id;

  insert into public.inventory_reservations (
    organization_id,
    outbound_order_id,
    outbound_order_item_id,
    warehouse_id,
    location_id,
    product_id,
    batch_no,
    serial_no,
    quantity,
    status,
    created_by
  ) values (
    v_org,
    v_order.id,
    v_item.id,
    v_order.warehouse_id,
    p_location_id,
    v_item.product_id,
    coalesce(p_batch_no, ''),
    coalesce(p_serial_no, ''),
    p_quantity,
    'active',
    v_user
  ) returning id into v_reservation_id;

  update public.outbound_order_items
  set reserved_quantity = reserved_quantity + p_quantity,
      updated_at = now()
  where id = v_item.id;

  update public.outbound_orders
  set status = case when status = 'draft' then 'confirmed' else status end,
      updated_at = now()
  where id = v_order.id;

  return v_reservation_id;
end;
$$;

create or replace function public.finish_inventory_reservation(
  p_reservation_id uuid,
  p_consume boolean,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_res public.inventory_reservations%rowtype;
  v_balance public.inventory_balances%rowtype;
  v_movement_id uuid;
begin
  v_org := public.current_organization_id();

  if not public.has_permission('outbound.manage') then
    raise exception 'Missing outbound.manage permission';
  end if;

  select * into v_res
  from public.inventory_reservations
  where id = p_reservation_id
    and organization_id = v_org
  for update;

  if not found then
    raise exception 'Reservation was not found';
  end if;

  if v_res.status <> 'active' then
    raise exception 'Reservation is not active';
  end if;

  select * into v_balance
  from public.inventory_balances
  where organization_id = v_org
    and warehouse_id = v_res.warehouse_id
    and location_id = v_res.location_id
    and product_id = v_res.product_id
    and batch_no = v_res.batch_no
    and serial_no = v_res.serial_no
  for update;

  if not found or v_balance.quantity_reserved < v_res.quantity then
    raise exception 'Reserved balance is inconsistent';
  end if;

  if p_consume then
    if v_balance.quantity_on_hand < v_res.quantity then
      raise exception 'On-hand stock is insufficient';
    end if;

    update public.inventory_balances
    set quantity_on_hand = quantity_on_hand - v_res.quantity,
        quantity_reserved = quantity_reserved - v_res.quantity,
        updated_at = now()
    where id = v_balance.id;

    update public.inventory_reservations
    set status = 'consumed', updated_at = now()
    where id = v_res.id;

    update public.outbound_order_items
    set reserved_quantity = reserved_quantity - v_res.quantity,
        shipped_quantity = shipped_quantity + v_res.quantity,
        updated_at = now()
    where id = v_res.outbound_order_item_id;

    v_movement_id := gen_random_uuid();

    insert into public.inventory_movements (
      id, organization_id, movement_number, movement_type,
      product_id, quantity, batch_no, serial_no,
      source_warehouse_id, source_location_id,
      reference_type, reference_id, notes,
      status, created_by, completed_at
    ) values (
      v_movement_id,
      v_org,
      public.next_document_number(v_org, v_res.warehouse_id, 'MOV'),
      'SHIP',
      v_res.product_id,
      v_res.quantity,
      v_res.batch_no,
      v_res.serial_no,
      v_res.warehouse_id,
      v_res.location_id,
      'outbound_order',
      v_res.outbound_order_id,
      p_notes,
      'completed',
      auth.uid(),
      now()
    );
  else
    update public.inventory_balances
    set quantity_reserved = quantity_reserved - v_res.quantity,
        updated_at = now()
    where id = v_balance.id;

    update public.inventory_reservations
    set status = 'released', updated_at = now()
    where id = v_res.id;

    update public.outbound_order_items
    set reserved_quantity = reserved_quantity - v_res.quantity,
        updated_at = now()
    where id = v_res.outbound_order_item_id;

    v_movement_id := null;
  end if;

  return v_movement_id;
end;
$$;

-- ============================================================================
-- 18. AUDIT LOG TRIGGER
-- ============================================================================

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_org uuid;
  v_entity_id uuid;
begin
  if tg_op = 'INSERT' then
    v_old := null;
    v_new := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
  else
    v_old := to_jsonb(old);
    v_new := null;
  end if;

  v_org := coalesce(
    nullif(v_new ->> 'organization_id', '')::uuid,
    nullif(v_old ->> 'organization_id', '')::uuid,
    public.current_organization_id()
  );

  v_entity_id := coalesce(
    nullif(v_new ->> 'id', '')::uuid,
    nullif(v_old ->> 'id', '')::uuid
  );

  insert into public.audit_logs (
    organization_id,
    user_id,
    action,
    entity_type,
    entity_id,
    old_data,
    new_data
  ) values (
    v_org,
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    v_entity_id,
    v_old,
    v_new
  );

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

create trigger audit_warehouses
  after insert or update or delete on public.warehouses
  for each row execute function public.write_audit_log();
create trigger audit_locations
  after insert or update or delete on public.warehouse_locations
  for each row execute function public.write_audit_log();
create trigger audit_products
  after insert or update or delete on public.products
  for each row execute function public.write_audit_log();
create trigger audit_suppliers
  after insert or update or delete on public.suppliers
  for each row execute function public.write_audit_log();
create trigger audit_goods_receipts
  after insert or update or delete on public.goods_receipts
  for each row execute function public.write_audit_log();
create trigger audit_outbound_orders
  after insert or update or delete on public.outbound_orders
  for each row execute function public.write_audit_log();
create trigger audit_stock_transfers
  after insert or update or delete on public.stock_transfers
  for each row execute function public.write_audit_log();
create trigger audit_stock_adjustments
  after insert or update or delete on public.stock_adjustments
  for each row execute function public.write_audit_log();
create trigger audit_stock_opnames
  after insert or update or delete on public.stock_opnames
  for each row execute function public.write_audit_log();

-- ============================================================================
-- 19. UPDATED_AT TRIGGERS
-- ============================================================================

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'organizations', 'profiles', 'roles', 'warehouses', 'warehouse_locations',
    'units', 'product_categories', 'products', 'suppliers', 'product_suppliers',
    'goods_receipts', 'goods_receipt_items', 'outbound_orders', 'outbound_order_items',
    'inventory_reservations', 'picking_lists', 'picking_list_items', 'packing_orders',
    'stock_transfers', 'stock_transfer_items', 'stock_adjustments',
    'stock_adjustment_items', 'stock_opnames', 'stock_opname_items',
    'approval_requests', 'system_settings'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      'set_' || v_table || '_updated_at',
      v_table
    );
  end loop;
end $$;

-- ============================================================================
-- 20. ROW LEVEL SECURITY
-- ============================================================================

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.warehouses enable row level security;
alter table public.user_warehouses enable row level security;
alter table public.warehouse_locations enable row level security;
alter table public.units enable row level security;
alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.product_barcodes enable row level security;
alter table public.suppliers enable row level security;
alter table public.product_suppliers enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.goods_receipts enable row level security;
alter table public.goods_receipt_items enable row level security;
alter table public.outbound_orders enable row level security;
alter table public.outbound_order_items enable row level security;
alter table public.inventory_reservations enable row level security;
alter table public.picking_lists enable row level security;
alter table public.picking_list_items enable row level security;
alter table public.packing_orders enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_items enable row level security;
alter table public.stock_adjustments enable row level security;
alter table public.stock_adjustment_items enable row level security;
alter table public.stock_opnames enable row level security;
alter table public.stock_opname_items enable row level security;
alter table public.approval_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.attachments enable row level security;
alter table public.system_settings enable row level security;
alter table public.document_counters enable row level security;

-- Organization and profile policies.
create policy organizations_select
on public.organizations for select to authenticated
using (id = public.current_organization_id());

create policy organizations_update
on public.organizations for update to authenticated
using (id = public.current_organization_id() and public.has_permission('settings.manage'))
with check (id = public.current_organization_id() and public.has_permission('settings.manage'));

create policy profiles_select
on public.profiles for select to authenticated
using (
  id = auth.uid()
  or (
    organization_id = public.current_organization_id()
    and public.has_permission('user.view')
  )
);

create policy profiles_update_admin
on public.profiles for update to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('user.manage')
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('user.manage')
);

create policy permissions_select
on public.permissions for select to authenticated
using (public.is_active_user());

create policy roles_select
on public.roles for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('user.view')
);

create policy roles_manage
on public.roles for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('user.manage')
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('user.manage')
);

create policy role_permissions_select
on public.role_permissions for select to authenticated
using (
  exists (
    select 1 from public.roles r
    where r.id = role_permissions.role_id
      and r.organization_id = public.current_organization_id()
  )
  and public.has_permission('user.view')
);

create policy role_permissions_manage
on public.role_permissions for all to authenticated
using (
  exists (
    select 1 from public.roles r
    where r.id = role_permissions.role_id
      and r.organization_id = public.current_organization_id()
  )
  and public.has_permission('user.manage')
)
with check (
  exists (
    select 1 from public.roles r
    where r.id = role_permissions.role_id
      and r.organization_id = public.current_organization_id()
  )
  and public.has_permission('user.manage')
);

create policy user_roles_select
on public.user_roles for select to authenticated
using (
  user_id = auth.uid()
  or (
    exists (
      select 1 from public.roles r
      where r.id = user_roles.role_id
        and r.organization_id = public.current_organization_id()
    )
    and public.has_permission('user.view')
  )
);

create policy user_roles_manage
on public.user_roles for all to authenticated
using (
  exists (
    select 1 from public.roles r
    where r.id = user_roles.role_id
      and r.organization_id = public.current_organization_id()
  )
  and public.has_permission('user.manage')
)
with check (
  exists (
    select 1 from public.roles r
    where r.id = user_roles.role_id
      and r.organization_id = public.current_organization_id()
  )
  and public.has_permission('user.manage')
);

create policy user_warehouses_select
on public.user_warehouses for select to authenticated
using (
  user_id = auth.uid()
  or (
    exists (
      select 1 from public.warehouses w
      where w.id = user_warehouses.warehouse_id
        and w.organization_id = public.current_organization_id()
    )
    and public.has_permission('user.view')
  )
);

create policy user_warehouses_manage
on public.user_warehouses for all to authenticated
using (
  exists (
    select 1 from public.warehouses w
    where w.id = user_warehouses.warehouse_id
      and w.organization_id = public.current_organization_id()
  )
  and public.has_permission('user.manage')
)
with check (
  exists (
    select 1 from public.warehouses w
    where w.id = user_warehouses.warehouse_id
      and w.organization_id = public.current_organization_id()
  )
  and public.has_permission('user.manage')
);

-- Organization-scoped master tables.
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('units', 'product.view', 'product.manage'),
      ('product_categories', 'product.view', 'product.manage'),
      ('products', 'product.view', 'product.manage'),
      ('product_barcodes', 'product.view', 'product.manage'),
      ('suppliers', 'supplier.view', 'supplier.manage'),
      ('product_suppliers', 'supplier.view', 'supplier.manage'),
      ('attachments', 'inventory.view', 'inventory.move'),
      ('system_settings', 'settings.view', 'settings.manage')
    ) as x(table_name, read_permission, write_permission)
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (organization_id = public.current_organization_id() and public.has_permission(%L))',
      r.table_name || '_select', r.table_name, r.read_permission
    );

    execute format(
      'create policy %I on public.%I for insert to authenticated with check (organization_id = public.current_organization_id() and public.has_permission(%L))',
      r.table_name || '_insert', r.table_name, r.write_permission
    );

    execute format(
      'create policy %I on public.%I for update to authenticated using (organization_id = public.current_organization_id() and public.has_permission(%L)) with check (organization_id = public.current_organization_id() and public.has_permission(%L))',
      r.table_name || '_update', r.table_name, r.write_permission, r.write_permission
    );

    execute format(
      'create policy %I on public.%I for delete to authenticated using (organization_id = public.current_organization_id() and public.has_permission(%L))',
      r.table_name || '_delete', r.table_name, r.write_permission
    );
  end loop;
end $$;

-- Warehouses.
create policy warehouses_select
on public.warehouses for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('warehouse.view')
  and public.can_access_warehouse(id)
);

create policy warehouses_insert
on public.warehouses for insert to authenticated
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('warehouse.manage')
);

create policy warehouses_update
on public.warehouses for update to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('warehouse.manage')
  and public.can_access_warehouse(id)
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('warehouse.manage')
);

create policy warehouses_delete
on public.warehouses for delete to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('warehouse.manage')
  and public.can_access_warehouse(id)
);

create policy locations_select
on public.warehouse_locations for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('warehouse.view')
  and public.can_access_warehouse(warehouse_id)
);

create policy locations_manage
on public.warehouse_locations for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('warehouse.manage')
  and public.can_access_warehouse(warehouse_id)
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('warehouse.manage')
  and public.can_access_warehouse(warehouse_id)
);

-- Inventory balances are read-only from the client. Writes happen through RPC.
create policy inventory_balances_select
on public.inventory_balances for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('inventory.view')
  and public.can_access_warehouse(warehouse_id)
);

create policy inventory_movements_select
on public.inventory_movements for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('inventory.view')
  and (
    (source_warehouse_id is not null and public.can_access_warehouse(source_warehouse_id))
    or (destination_warehouse_id is not null and public.can_access_warehouse(destination_warehouse_id))
  )
);

-- Receiving policies.
create policy goods_receipts_select
on public.goods_receipts for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('receiving.view')
  and public.can_access_warehouse(warehouse_id)
);

create policy goods_receipts_manage
on public.goods_receipts for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('receiving.manage')
  and public.can_access_warehouse(warehouse_id)
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('receiving.manage')
  and public.can_access_warehouse(warehouse_id)
);

create policy goods_receipt_items_select
on public.goods_receipt_items for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('receiving.view')
  and exists (
    select 1 from public.goods_receipts gr
    where gr.id = goods_receipt_items.goods_receipt_id
      and public.can_access_warehouse(gr.warehouse_id)
  )
);

create policy goods_receipt_items_manage
on public.goods_receipt_items for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('receiving.manage')
  and exists (
    select 1 from public.goods_receipts gr
    where gr.id = goods_receipt_items.goods_receipt_id
      and public.can_access_warehouse(gr.warehouse_id)
  )
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('receiving.manage')
  and exists (
    select 1 from public.goods_receipts gr
    where gr.id = goods_receipt_items.goods_receipt_id
      and public.can_access_warehouse(gr.warehouse_id)
  )
);

-- Outbound, reservations, picking, and packing.
create policy outbound_orders_select
on public.outbound_orders for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('outbound.view')
  and public.can_access_warehouse(warehouse_id)
);

create policy outbound_orders_manage
on public.outbound_orders for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('outbound.manage')
  and public.can_access_warehouse(warehouse_id)
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('outbound.manage')
  and public.can_access_warehouse(warehouse_id)
);

create policy outbound_items_select
on public.outbound_order_items for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('outbound.view')
  and exists (
    select 1 from public.outbound_orders o
    where o.id = outbound_order_items.outbound_order_id
      and public.can_access_warehouse(o.warehouse_id)
  )
);

create policy outbound_items_manage
on public.outbound_order_items for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('outbound.manage')
  and exists (
    select 1 from public.outbound_orders o
    where o.id = outbound_order_items.outbound_order_id
      and public.can_access_warehouse(o.warehouse_id)
  )
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('outbound.manage')
  and exists (
    select 1 from public.outbound_orders o
    where o.id = outbound_order_items.outbound_order_id
      and public.can_access_warehouse(o.warehouse_id)
  )
);

create policy reservations_select
on public.inventory_reservations for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('outbound.view')
  and public.can_access_warehouse(warehouse_id)
);

create policy picking_lists_select
on public.picking_lists for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('picking.view')
  and public.can_access_warehouse(warehouse_id)
  and (assigned_user_id is null or assigned_user_id = auth.uid() or public.has_permission('picking.manage'))
);

create policy picking_lists_manage
on public.picking_lists for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('picking.manage')
  and public.can_access_warehouse(warehouse_id)
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('picking.manage')
  and public.can_access_warehouse(warehouse_id)
);

create policy picking_items_select
on public.picking_list_items for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('picking.view')
  and exists (
    select 1 from public.picking_lists pl
    where pl.id = picking_list_items.picking_list_id
      and public.can_access_warehouse(pl.warehouse_id)
  )
);

create policy picking_items_manage
on public.picking_list_items for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('picking.manage')
  and exists (
    select 1 from public.picking_lists pl
    where pl.id = picking_list_items.picking_list_id
      and public.can_access_warehouse(pl.warehouse_id)
  )
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('picking.manage')
  and exists (
    select 1 from public.picking_lists pl
    where pl.id = picking_list_items.picking_list_id
      and public.can_access_warehouse(pl.warehouse_id)
  )
);

create policy packing_orders_select
on public.packing_orders for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('packing.view')
  and public.can_access_warehouse(warehouse_id)
);

create policy packing_orders_manage
on public.packing_orders for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('packing.manage')
  and public.can_access_warehouse(warehouse_id)
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('packing.manage')
  and public.can_access_warehouse(warehouse_id)
);

-- Transfer policies.
create policy transfers_select
on public.stock_transfers for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('transfer.view')
  and (
    public.can_access_warehouse(source_warehouse_id)
    or public.can_access_warehouse(destination_warehouse_id)
  )
);

create policy transfers_manage
on public.stock_transfers for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('transfer.manage')
  and public.can_access_warehouse(source_warehouse_id)
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('transfer.manage')
  and public.can_access_warehouse(source_warehouse_id)
);

create policy transfer_items_select
on public.stock_transfer_items for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('transfer.view')
  and exists (
    select 1 from public.stock_transfers st
    where st.id = stock_transfer_items.stock_transfer_id
      and (
        public.can_access_warehouse(st.source_warehouse_id)
        or public.can_access_warehouse(st.destination_warehouse_id)
      )
  )
);

create policy transfer_items_manage
on public.stock_transfer_items for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('transfer.manage')
  and exists (
    select 1 from public.stock_transfers st
    where st.id = stock_transfer_items.stock_transfer_id
      and public.can_access_warehouse(st.source_warehouse_id)
  )
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('transfer.manage')
  and exists (
    select 1 from public.stock_transfers st
    where st.id = stock_transfer_items.stock_transfer_id
      and public.can_access_warehouse(st.source_warehouse_id)
  )
);

-- Adjustment policies.
create policy adjustments_select
on public.stock_adjustments for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('inventory.view')
  and public.can_access_warehouse(warehouse_id)
);

create policy adjustments_manage
on public.stock_adjustments for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('inventory.adjust')
  and public.can_access_warehouse(warehouse_id)
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('inventory.adjust')
  and public.can_access_warehouse(warehouse_id)
);

create policy adjustment_items_select
on public.stock_adjustment_items for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('inventory.view')
  and exists (
    select 1 from public.stock_adjustments sa
    where sa.id = stock_adjustment_items.stock_adjustment_id
      and public.can_access_warehouse(sa.warehouse_id)
  )
);

create policy adjustment_items_manage
on public.stock_adjustment_items for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('inventory.adjust')
  and exists (
    select 1 from public.stock_adjustments sa
    where sa.id = stock_adjustment_items.stock_adjustment_id
      and public.can_access_warehouse(sa.warehouse_id)
  )
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('inventory.adjust')
  and exists (
    select 1 from public.stock_adjustments sa
    where sa.id = stock_adjustment_items.stock_adjustment_id
      and public.can_access_warehouse(sa.warehouse_id)
  )
);

-- Stock opname policies.
create policy opnames_select
on public.stock_opnames for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('stock_opname.view')
  and public.can_access_warehouse(warehouse_id)
);

create policy opnames_manage
on public.stock_opnames for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('stock_opname.manage')
  and public.can_access_warehouse(warehouse_id)
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('stock_opname.manage')
  and public.can_access_warehouse(warehouse_id)
);

create policy opname_items_select
on public.stock_opname_items for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('stock_opname.view')
  and exists (
    select 1 from public.stock_opnames so
    where so.id = stock_opname_items.stock_opname_id
      and public.can_access_warehouse(so.warehouse_id)
  )
);

create policy opname_items_manage
on public.stock_opname_items for all to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('stock_opname.manage')
  and exists (
    select 1 from public.stock_opnames so
    where so.id = stock_opname_items.stock_opname_id
      and public.can_access_warehouse(so.warehouse_id)
  )
)
with check (
  organization_id = public.current_organization_id()
  and public.has_permission('stock_opname.manage')
  and exists (
    select 1 from public.stock_opnames so
    where so.id = stock_opname_items.stock_opname_id
      and public.can_access_warehouse(so.warehouse_id)
  )
);

-- Approval policies.
create policy approvals_select
on public.approval_requests for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('approval.view')
  and (
    requested_by = auth.uid()
    or assigned_approver_id = auth.uid()
    or public.has_permission('approval.approve')
  )
);

create policy approvals_insert
on public.approval_requests for insert to authenticated
with check (
  organization_id = public.current_organization_id()
  and requested_by = auth.uid()
  and public.has_permission('approval.view')
);

create policy approvals_update
on public.approval_requests for update to authenticated
using (
  organization_id = public.current_organization_id()
  and (
    assigned_approver_id = auth.uid()
    or public.has_permission('approval.approve')
  )
)
with check (organization_id = public.current_organization_id());

-- Notifications belong to the target user.
create policy notifications_select
on public.notifications for select to authenticated
using (user_id = auth.uid() and organization_id = public.current_organization_id());

create policy notifications_update
on public.notifications for update to authenticated
using (user_id = auth.uid() and organization_id = public.current_organization_id())
with check (user_id = auth.uid() and organization_id = public.current_organization_id());

-- Audit logs are read-only through the API.
create policy audit_logs_select
on public.audit_logs for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.has_permission('audit_log.view')
);

-- No direct policies for document_counters. Only SECURITY DEFINER functions use it.

-- ============================================================================
-- 21. STORAGE BUCKETS AND POLICIES
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('inventory-documents', 'inventory-documents', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('adjustment-evidence', 'adjustment-evidence', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('imports', 'imports', false, 10485760, array['text/csv', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update
set file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy stockflow_storage_select
on storage.objects for select to authenticated
using (
  bucket_id in ('product-images', 'inventory-documents', 'adjustment-evidence', 'imports')
  and public.is_active_user()
  and split_part(name, '/', 1) = public.current_organization_id()::text
);

create policy stockflow_storage_insert
on storage.objects for insert to authenticated
with check (
  bucket_id in ('product-images', 'inventory-documents', 'adjustment-evidence', 'imports')
  and public.is_active_user()
  and split_part(name, '/', 1) = public.current_organization_id()::text
);

create policy stockflow_storage_update
on storage.objects for update to authenticated
using (
  bucket_id in ('product-images', 'inventory-documents', 'adjustment-evidence', 'imports')
  and public.is_active_user()
  and split_part(name, '/', 1) = public.current_organization_id()::text
)
with check (
  bucket_id in ('product-images', 'inventory-documents', 'adjustment-evidence', 'imports')
  and public.is_active_user()
  and split_part(name, '/', 1) = public.current_organization_id()::text
);

create policy stockflow_storage_delete
on storage.objects for delete to authenticated
using (
  bucket_id in ('product-images', 'inventory-documents', 'adjustment-evidence', 'imports')
  and public.is_active_user()
  and split_part(name, '/', 1) = public.current_organization_id()::text
);

-- ============================================================================
-- 22. GRANTS AND FUNCTION SECURITY
-- ============================================================================

revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Internal/bootstrap functions are not callable through the public API.
revoke all on function public.bootstrap_first_admin(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.seed_default_roles(uuid) from public, anon, authenticated;
revoke all on function public.next_document_number(uuid, uuid, text) from public, anon, authenticated;

-- Authenticated application RPCs.
revoke all on function public.admin_assign_user(uuid, text, text, uuid[]) from public, anon;
grant execute on function public.admin_assign_user(uuid, text, text, uuid[]) to authenticated;

revoke all on function public.post_inventory_movement(text, uuid, numeric, uuid, uuid, uuid, uuid, text, text, date, text, uuid, text, text) from public, anon;
grant execute on function public.post_inventory_movement(text, uuid, numeric, uuid, uuid, uuid, uuid, text, text, date, text, uuid, text, text) to authenticated;

revoke all on function public.receive_goods_receipt_item(uuid, numeric, uuid, text) from public, anon;
grant execute on function public.receive_goods_receipt_item(uuid, numeric, uuid, text) to authenticated;

revoke all on function public.reserve_outbound_stock(uuid, uuid, numeric, text, text) from public, anon;
grant execute on function public.reserve_outbound_stock(uuid, uuid, numeric, text, text) to authenticated;

revoke all on function public.finish_inventory_reservation(uuid, boolean, text) from public, anon;
grant execute on function public.finish_inventory_reservation(uuid, boolean, text) to authenticated;

-- Read-only helper functions used by RLS.
revoke all on function public.current_organization_id() from public, anon;
revoke all on function public.is_active_user() from public, anon;
revoke all on function public.has_permission(text) from public, anon;
revoke all on function public.is_organization_admin() from public, anon;
revoke all on function public.can_access_warehouse(uuid) from public, anon;
grant execute on function public.current_organization_id() to authenticated;
grant execute on function public.is_active_user() to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.is_organization_admin() to authenticated;
grant execute on function public.can_access_warehouse(uuid) to authenticated;

commit;

-- ============================================================================
-- AFTER RUNNING THIS FILE
-- ============================================================================
-- 1. Open Supabase Dashboard -> Authentication -> Users.
-- 2. Create your first admin account and copy its UUID.
-- 3. Run this separately in SQL Editor, replacing the UUID:
--
-- select public.bootstrap_first_admin(
--   'PASTE-AUTH-USER-UUID-HERE'::uuid,
--   'PT StockFlow Distribution',
--   'STOCKFLOW',
--   'Denanda Ukky'
-- );
--
-- 4. The first account becomes active Super Admin.
-- 5. Disable public sign-ups in Authentication settings if this is an internal app.
-- ============================================================================
