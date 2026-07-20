-- OBSOLETE DRAFT — DO NOT APPLY. Created before the remote schema was inspected.
create or replace function public.current_organization_id()
returns uuid language sql stable security definer set search_path = public
as $$ select organization_id from public.profiles where id = auth.uid() and is_active = true $$;

create or replace function public.has_permission(permission_code text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    join public.role_permissions rp on rp.role_id = r.id
    join public.permissions p on p.id = rp.permission_id
    where ur.user_id = auth.uid() and (p.code = permission_code or p.code = '*')
  );
$$;

create or replace function public.can_access_warehouse(target_warehouse uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.has_permission('*') or exists (
    select 1 from public.user_warehouses uw where uw.user_id = auth.uid() and uw.warehouse_id = target_warehouse
  );
$$;

revoke all on function public.current_organization_id() from public;
revoke all on function public.has_permission(text) from public;
revoke all on function public.can_access_warehouse(uuid) from public;
grant execute on function public.current_organization_id() to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.can_access_warehouse(uuid) to authenticated;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'organizations','profiles','roles','permissions','role_permissions','user_roles','user_warehouses','warehouses','warehouse_locations',
    'product_categories','units','products','product_barcodes','suppliers','product_suppliers','inventory_balances','inventory_movements',
    'inventory_reservations','goods_receipts','goods_receipt_items','outbound_orders','outbound_order_items','picking_lists','picking_list_items',
    'packing_orders','stock_transfers','stock_transfer_items','stock_adjustments','stock_adjustment_items','stock_opnames','stock_opname_items',
    'approval_requests','notifications','audit_logs','attachments','system_settings'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
end $$;

-- Direct organization tables. Child item tables inherit access through their parent policies/FKs.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'warehouses','warehouse_locations','product_categories','units','products','product_barcodes','suppliers','inventory_balances',
    'inventory_movements','inventory_reservations','goods_receipts','outbound_orders','picking_lists','packing_orders','stock_transfers',
    'stock_adjustments','stock_opnames','approval_requests','attachments','system_settings'
  ] loop
    if not exists (select 1 from pg_policies where schemaname='public' and tablename=table_name and policyname='organization_isolation') then
      execute format('create policy organization_isolation on public.%I for select to authenticated using (organization_id = public.current_organization_id())', table_name);
    end if;
  end loop;
end $$;

do $$
declare item record;
begin
  for item in select * from (values
    ('warehouses','warehouse.manage'), ('warehouse_locations','warehouse.manage'),
    ('product_categories','product.update'), ('units','product.update'), ('products','product.update'), ('product_barcodes','product.update'), ('suppliers','product.update'),
    ('goods_receipts','receiving.create'), ('outbound_orders','outbound.create'), ('picking_lists','outbound.complete'), ('packing_orders','outbound.complete'),
    ('stock_transfers','transfer.create'), ('stock_adjustments','inventory.adjust'), ('stock_opnames','stock_opname.create'),
    ('approval_requests','approval.manage'), ('attachments','inventory.adjust'), ('system_settings','settings.manage')
  ) as permissions(table_name, permission_code) loop
    if not exists (select 1 from pg_policies where schemaname='public' and tablename=item.table_name and policyname='permission_mutation') then
      execute format('create policy permission_mutation on public.%I for all to authenticated using (organization_id = public.current_organization_id() and public.has_permission(%L)) with check (organization_id = public.current_organization_id() and public.has_permission(%L))', item.table_name, item.permission_code, item.permission_code);
    end if;
  end loop;
end $$;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='profiles' and policyname='profile_self_read') then
    create policy profile_self_read on public.profiles for select to authenticated using (id = auth.uid() or organization_id = public.current_organization_id());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='organizations' and policyname='organization_member_read') then
    create policy organization_member_read on public.organizations for select to authenticated using (id = public.current_organization_id());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='permissions' and policyname='permission_catalog_read') then
    create policy permission_catalog_read on public.permissions for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='roles' and policyname='role_org_read') then
    create policy role_org_read on public.roles for select to authenticated using (organization_id = public.current_organization_id());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='role_permissions' and policyname='role_permission_org_read') then
    create policy role_permission_org_read on public.role_permissions for select to authenticated using (exists (select 1 from public.roles r where r.id=role_id and r.organization_id=public.current_organization_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='user_roles' and policyname='user_role_org_read') then
    create policy user_role_org_read on public.user_roles for select to authenticated using (exists (select 1 from public.profiles p where p.id=user_id and p.organization_id=public.current_organization_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='user_warehouses' and policyname='user_warehouse_org_read') then
    create policy user_warehouse_org_read on public.user_warehouses for select to authenticated using (exists (select 1 from public.profiles p where p.id=user_id and p.organization_id=public.current_organization_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='notifications' and policyname='notification_owner') then
    create policy notification_owner on public.notifications for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='audit_logs' and policyname='audit_read_only') then
    create policy audit_read_only on public.audit_logs for select to authenticated using (organization_id = public.current_organization_id() and public.has_permission('audit_log.view'));
  end if;
end $$;

-- No update/delete policy is intentionally defined for inventory_movements and audit_logs.
