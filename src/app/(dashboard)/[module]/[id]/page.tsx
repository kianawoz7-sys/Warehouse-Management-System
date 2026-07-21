import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { ResourceForm } from "@/features/resources/resource-form";
import { DetailView } from "@/features/resources/detail-view";
import { getRelationOptions, getResourceRecord } from "@/features/resources/queries";
import { getResource, type TableName } from "@/features/resources/config";
import { requireAccess } from "@/lib/auth/access";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { loadRoleAdminDetail, loadUserAdminDetail } from "@/features/users/admin-data";
import { RoleDetail } from "@/features/users/role-detail";
import { UserDetail } from "@/features/users/user-detail";
import { PutawayPanel } from "@/features/receiving/putaway-panel";
import { loadReceivingDetailData } from "@/features/receiving/putaway-data";
import { OutboundPickingPanel } from "@/features/outbound/outbound-picking-panel";
import { loadOutboundPickingData } from "@/features/outbound/outbound-picking-data";
import { PickingPanel } from "@/features/picking/picking-panel";
import { loadPickingDetailData } from "@/features/picking/picking-data";
import { PackingPanel } from "@/features/packing/packing-panel";
import { loadPackingDetailData } from "@/features/packing/packing-data";
import { TransferPanel } from "@/features/transfers/transfer-panel";
import { loadTransferDetailData } from "@/features/transfers/transfer-data";
import { AdjustmentPanel } from "@/features/adjustments/adjustment-panel";
import { loadAdjustmentDetailData } from "@/features/adjustments/adjustment-data";
import { OpnamePanel } from "@/features/opname/opname-panel";
import { loadOpnameDetailData } from "@/features/opname/opname-data";

type Row = Record<string, unknown>;
const relatedContracts: Record<string, Array<{ title: string; table: TableName; foreignKey: string }>> = {
  warehouses: [{ title: "Location hierarchy", table: "warehouse_locations", foreignKey: "warehouse_id" }],
  products: [{ title: "Inventory per location", table: "inventory_balances", foreignKey: "product_id" }, { title: "Movement history", table: "inventory_movements", foreignKey: "product_id" }],
  suppliers: [{ title: "Produk yang dipasok", table: "product_suppliers", foreignKey: "supplier_id" }],
  receiving: [{ title: "Receipt items", table: "goods_receipt_items", foreignKey: "goods_receipt_id" }],
  outbound: [{ title: "Outbound items", table: "outbound_order_items", foreignKey: "outbound_order_id" }, { title: "Inventory reservations", table: "inventory_reservations", foreignKey: "outbound_order_id" }],
  picking: [{ title: "Picking items", table: "picking_list_items", foreignKey: "picking_list_id" }],
  packing: [],
  transfers: [{ title: "Transfer items", table: "stock_transfer_items", foreignKey: "stock_transfer_id" }],
  "stock-adjustments": [{ title: "Adjustment items", table: "stock_adjustment_items", foreignKey: "stock_adjustment_id" }],
  "stock-opname": [{ title: "Count items", table: "stock_opname_items", foreignKey: "stock_opname_id" }],
  "audit-logs": [],
  roles: [{ title: "Permission assignments", table: "role_permissions", foreignKey: "role_id" }],
  users: [{ title: "Role assignments", table: "user_roles", foreignKey: "user_id" }, { title: "Warehouse assignments", table: "user_warehouses", foreignKey: "user_id" }],
};

export default async function ResourceDetailPage({ params, searchParams }: { params: Promise<{ module: string; id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const [{ module, id }, query] = await Promise.all([params, searchParams]);
  if (id === "new") notFound();
  const config = getResource(module);
  if (!config) notFound();
  const access = await requireAccess();
  if (!hasPermission(access, config.viewPermission)) redirect(`/unauthorized?permission=${encodeURIComponent(config.viewPermission ?? "")}`);
  if ((module === "users" || module === "roles") && !access.organizationId) redirect("/unauthorized?reason=organization");
  if (module === "users") {
    const user = await loadUserAdminDetail(id, access.organizationId!);
    if (!user) notFound();
    return <UserDetail user={user} canManage={hasPermission(access, PERMISSIONS.userManage)} isSelf={id === access.userId} />;
  }
  if (module === "roles") {
    const role = await loadRoleAdminDetail(id, access.organizationId!);
    if (!role) notFound();
    const canManageRole = hasPermission(access, PERMISSIONS.userManage);
    if (query.edit === "1" && canManageRole && !role.isSystem) {
      const relations = await getRelationOptions(config, access.organizationId);
      return <><PageHeader eyebrow="Roles" title={`Edit ${role.name}`} description="Perubahan role dibatasi pada organization aktif." /><ResourceForm config={config} initial={{ id: role.id, code: role.code, name: role.name, description: role.description, is_system: role.isSystem }} relations={relations} products={[]} locations={[]} mode="edit" id={id} /></>;
    }
    return <RoleDetail role={role} canManage={canManageRole} />;
  }
  const { record, error } = await getResourceRecord(config, id);
  if (!record && !error) notFound();
  if (!record) return <><PageHeader title={config.singular} /><div className="rounded-[6px] border border-[#f1b5b7] bg-[#fff5f5] p-5 text-sm text-[#a51419]">{error}</div></>;
  const recordStatus = String(record.status ?? "").toLowerCase();
  const canEdit = Boolean(config.allowEdit && hasPermission(access, config.updatePermission) && !(["receiving", "outbound", "transfers", "stock-adjustments", "stock-opname"].includes(module) && recordStatus !== "draft"));
  if (query.edit === "1" && canEdit && config.fields.length) {
    const relations = await getRelationOptions(config, access.organizationId);
    return <><PageHeader eyebrow={config.title} title={`Edit ${config.singular}`} description="Perubahan divalidasi berdasarkan akses organisasi dan warehouse aktif." /><ResourceForm config={config} initial={record} relations={relations} products={[]} locations={[]} mode="edit" id={id} /></>;
  }
  const supabase = await createClient();
  const showPutaway = module === "receiving" && ["received", "putaway", "completed"].includes(recordStatus);
  const hasCustomWorkflow = showPutaway || ["outbound", "picking", "packing", "transfers", "stock-adjustments", "stock-opname"].includes(module);
  const related = await Promise.all((hasCustomWorkflow ? [] : relatedContracts[module] ?? []).map(async (contract) => {
    const { data } = await supabase.from(contract.table).select("*").or(`${contract.foreignKey}.eq.${id}`).limit(100);
    return { title: contract.title, rows: (data ?? []) as Row[] };
  }));
  const locationResult = module === "receiving"
    ? await supabase.from("warehouse_locations").select("id,code,name").neq("status", "inactive").order("code").limit(500)
    : { data: [] };
  const locations = ((locationResult.data ?? []) as Row[]).map((row) => ({ value: String(row.id), label: `${String(row.code ?? "")} · ${String(row.name ?? "Lokasi")}` }));
  const receivingData = module === "receiving" ? await loadReceivingDetailData(supabase, record, id, showPutaway) : null;
  const outboundData = module === "outbound" ? await loadOutboundPickingData(supabase, record, id) : null;
  const pickingData = module === "picking" ? await loadPickingDetailData(supabase, record, id) : null;
  const packingData = module === "packing" ? await loadPackingDetailData(supabase, record) : null;
  const transferData = module === "transfers" ? await loadTransferDetailData(supabase, record, id) : null;
  const adjustmentData = module === "stock-adjustments" ? await loadAdjustmentDetailData(supabase, record, id) : null;
  const opnameData = module === "stock-opname" ? await loadOpnameDetailData(supabase, record, id) : null;
  let primaryContent: React.ReactNode = null;
  if (showPutaway && receivingData) primaryContent = <PutawayPanel receiptId={id} receiptStatus={recordStatus} items={receivingData.items} destinations={receivingData.destinations} canManage={hasPermission(access, PERMISSIONS.receivingComplete)} />;
  if (outboundData) primaryContent = <OutboundPickingPanel outboundId={id} outboundStatus={recordStatus} items={outboundData.items} reservations={outboundData.reservations} fullyReserved={outboundData.fullyReserved} fullyShipped={outboundData.fullyShipped} picking={outboundData.picking} packing={outboundData.packing} canShip={outboundData.canShip} canManage={hasPermission(access, PERMISSIONS.outboundComplete) && hasPermission(access, PERMISSIONS.pickingManage)} canComplete={hasPermission(access, PERMISSIONS.outboundComplete)} canPack={hasPermission(access, PERMISSIONS.packingManage) && hasPermission(access, PERMISSIONS.outboundComplete)} />;
  if (pickingData) primaryContent = <PickingPanel pickingId={id} status={recordStatus} assignedUserId={record.assigned_user_id ? String(record.assigned_user_id) : null} outbound={pickingData.outbound} packing={pickingData.packing} items={pickingData.items} pickers={pickingData.pickers} canManage={hasPermission(access, PERMISSIONS.pickingManage)} canPack={hasPermission(access, PERMISSIONS.packingManage) && hasPermission(access, PERMISSIONS.outboundComplete)} />;
  if (packingData) primaryContent = <PackingPanel packingId={id} status={recordStatus} outbound={packingData.outbound} items={packingData.items} canManage={hasPermission(access, PERMISSIONS.packingManage)} />;
  if (transferData) primaryContent = <TransferPanel transferId={id} transferStatus={recordStatus} sourceWarehouse={transferData.sourceWarehouse} destinationWarehouse={transferData.destinationWarehouse} items={transferData.items} canManage={hasPermission(access, PERMISSIONS.transferCreate)} canApprove={hasPermission(access, PERMISSIONS.transferApprove)} />;
  if (adjustmentData) primaryContent = <AdjustmentPanel adjustmentId={id} status={recordStatus} warehouse={adjustmentData.warehouse} items={adjustmentData.items} integrityValid={adjustmentData.integrityValid} canManage={hasPermission(access, PERMISSIONS.inventoryAdjust)} canApprove={hasPermission(access, PERMISSIONS.inventoryAdjust) || hasPermission(access, PERMISSIONS.approvalManage)} canCancel={hasPermission(access, PERMISSIONS.approvalManage)} />;
  if (opnameData) primaryContent = <OpnamePanel opnameId={id} status={recordStatus} warehouse={opnameData.warehouse} location={opnameData.location} createdBy={opnameData.createdBy} reviewedBy={opnameData.reviewedBy} items={opnameData.items} adjustment={opnameData.adjustment} integrityValid={opnameData.integrityValid} canCount={hasPermission(access, PERMISSIONS.opnameCreate) || hasPermission(access, PERMISSIONS.inventoryAdjust)} canReview={hasPermission(access, PERMISSIONS.opnameApprove) || hasPermission(access, PERMISSIONS.inventoryAdjust)} />;
  const displayName = String(record.name ?? record.receipt_number ?? record.outbound_number ?? record.transfer_number ?? record.adjustment_number ?? record.opname_number ?? record.picking_number ?? record.packing_number ?? config.singular);
  const summaryRecord = receivingData?.summaryRecord ?? outboundData?.summaryRecord ?? pickingData?.summaryRecord ?? packingData?.summaryRecord ?? transferData?.summaryRecord ?? adjustmentData?.summaryRecord ?? opnameData?.summaryRecord;
  return <><PageHeader eyebrow={config.title} title={displayName} description={`Detail ${config.singular.toLowerCase()} dan data operasional terkait.`} /><DetailView config={config} record={record} summaryRecord={summaryRecord} related={related} locations={locations} canEdit={canEdit} hideRecordId primaryContent={primaryContent} /></>;
}
