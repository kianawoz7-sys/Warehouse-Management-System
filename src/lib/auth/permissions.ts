export const PERMISSIONS = {
  warehouseView: "warehouse.view",
  warehouseManage: "warehouse.manage",
  productView: "product.view",
  productCreate: "product.manage",
  productUpdate: "product.manage",
  supplierView: "supplier.view",
  supplierManage: "supplier.manage",
  inventoryView: "inventory.view",
  inventoryMove: "inventory.move",
  inventoryAdjust: "inventory.adjust",
  receivingView: "receiving.view",
  receivingCreate: "receiving.manage",
  receivingComplete: "receiving.manage",
  outboundView: "outbound.view",
  outboundCreate: "outbound.manage",
  outboundComplete: "outbound.manage",
  pickingView: "picking.view",
  pickingManage: "picking.manage",
  packingView: "packing.view",
  packingManage: "packing.manage",
  transferView: "transfer.view",
  transferCreate: "transfer.manage",
  transferApprove: "transfer.approve",
  opnameView: "stock_opname.view",
  opnameCreate: "stock_opname.manage",
  opnameApprove: "stock_opname.approve",
  approvalView: "approval.view",
  approvalManage: "approval.approve",
  userView: "user.view",
  userManage: "user.manage",
  reportView: "report.view",
  auditView: "audit_log.view",
  settingsView: "settings.view",
  settingsManage: "settings.manage",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export type AccessContext = {
  userId: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  organizationId: string | null;
  organizationName: string;
  roleNames: string[];
  permissions: string[];
  warehouseIds: string[];
  isSuperAdmin: boolean;
  isActive: boolean;
};

export function hasPermission(access: AccessContext, permission?: string) {
  if (!permission) return true;
  return access.isSuperAdmin || access.permissions.includes("*") || access.permissions.includes(permission);
}

export function assertPermission(access: AccessContext, permission: string) {
  if (!access.isActive || !hasPermission(access, permission)) {
    throw new Error("PERMISSION_DENIED");
  }
}

export function hasWarehouseAccess(access: AccessContext, ...warehouseIds: Array<string | null | undefined>) {
  const required = warehouseIds.filter((id): id is string => Boolean(id));
  return access.isSuperAdmin || access.permissions.includes("*") || required.every((id) => access.warehouseIds.includes(id));
}

export function assertWarehouseAccess(access: AccessContext, ...warehouseIds: Array<string | null | undefined>) {
  if (!access.isActive || !access.organizationId || !hasWarehouseAccess(access, ...warehouseIds)) {
    throw new Error("WAREHOUSE_ACCESS_DENIED");
  }
}
