-- OBSOLETE DRAFT — DO NOT APPLY. Created before the remote schema was inspected.
-- The detailed live implementations may already exist; this migration only adds the role matrix helper.
-- Inventory workflow functions must lock balance rows, validate available quantity, update balances,
-- insert inventory_movements, update the document, and write audit_logs in one transaction.

create or replace function public.set_role_permissions(p_role_id uuid, p_permission_ids uuid[])
returns void language plpgsql security invoker set search_path = public
as $$
begin
  if not public.has_permission('user.manage') then raise exception 'permission denied'; end if;
  if exists (select 1 from public.roles where id = p_role_id and is_system = true) then raise exception 'built-in role is protected'; end if;
  delete from public.role_permissions where role_id = p_role_id;
  insert into public.role_permissions(role_id, permission_id)
  select p_role_id, permission_id from unnest(p_permission_ids) permission_id;
end;
$$;

grant execute on function public.set_role_permissions(uuid, uuid[]) to authenticated;

comment on schema public is 'StockFlow expects RPCs: confirm_goods_receipt, receive_goods_receipt, putaway_goods_receipt, complete_goods_receipt, confirm_outbound_order, ship_outbound_order, cancel_outbound_order, process_stock_transfer, process_stock_adjustment, process_stock_opname, process_picking_list, process_packing_order, decide_approval_request.';
