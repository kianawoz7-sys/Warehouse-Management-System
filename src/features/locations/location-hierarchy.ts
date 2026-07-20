export type WarehouseLocationRow = {
  id: string;
  warehouse_id: string;
  parent_id: string | null;
  code: string;
  name: string;
  location_type: string;
  can_store_stock: boolean;
  status: string;
};

export type HierarchyLocation = WarehouseLocationRow & {
  effective_parent_id: string | null;
  depth: number;
  is_last: boolean;
  display_name: string;
  display_type: string;
};

function inferredParentId(row: WarehouseLocationRow, rows: WarehouseLocationRow[]) {
  if (row.parent_id && rows.some((candidate) => candidate.id === row.parent_id)) return row.parent_id;
  const candidates = rows
    .filter((candidate) => candidate.id !== row.id && row.code.startsWith(`${candidate.code}-`))
    .sort((left, right) => right.code.length - left.code.length);
  return candidates[0]?.id ?? null;
}

export function cleanLocationName(code: string, rawName: string) {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (/^bin\s+-/i.test(name)) {
    const codeWithoutWarehouse = code.split("-").slice(1).join("-");
    return `Bin ${codeWithoutWarehouse}`;
  }
  return name;
}

export function buildLocationHierarchy(input: WarehouseLocationRow[]) {
  const rows = input.map((row) => ({ ...row, effective_parent_id: inferredParentId(row, input) }));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const children = new Map<string, typeof rows>();
  const roots: typeof rows = [];

  for (const row of rows) {
    if (!row.effective_parent_id || !byId.has(row.effective_parent_id)) roots.push(row);
    else children.set(row.effective_parent_id, [...(children.get(row.effective_parent_id) ?? []), row]);
  }

  const compare = (left: WarehouseLocationRow, right: WarehouseLocationRow) => left.code.localeCompare(right.code, "id", { numeric: true });
  const ordered: HierarchyLocation[] = [];
  const visited = new Set<string>();
  const visit = (row: typeof rows[number], depth: number, isLast: boolean) => {
    if (visited.has(row.id)) return;
    visited.add(row.id);
    const descendants = [...(children.get(row.id) ?? [])].sort(compare);
    const receiving = /(^|-)RCV$/i.test(row.code) || row.location_type === "receiving" || /receiving/i.test(row.name);
    const rawType = row.location_type.trim().toLowerCase();
    const displayType = receiving
      ? "Receiving"
      : descendants.length
        ? depth === 0 ? "Zone" : "Rack"
        : rawType === "storage"
          ? "Storage"
          : rawType ? `${rawType.charAt(0).toUpperCase()}${rawType.slice(1)}` : "Other";
    ordered.push({ ...row, depth, is_last: isLast, display_name: cleanLocationName(row.code, row.name), display_type: displayType });
    descendants.forEach((child, index) => visit(child, depth + 1, index === descendants.length - 1));
  };

  roots.sort(compare).forEach((root, index, sorted) => visit(root, 0, index === sorted.length - 1));
  rows.filter((row) => !visited.has(row.id)).sort(compare).forEach((row, index, remaining) => visit(row, 0, index === remaining.length - 1));
  return ordered;
}

export function opnameLocationLabel(location: HierarchyLocation) {
  const prefix = location.depth === 0 ? "" : `${"│   ".repeat(Math.max(0, location.depth - 1))}${location.is_last ? "└── " : "├── "}`;
  return `${prefix}${location.code} · ${location.display_name} · ${location.display_type}`;
}

export function stockOpnameTargetLocationIds(locations: HierarchyLocation[], selectedId: string) {
  const selected = locations.find((location) => location.id === selectedId);
  if (!selected) return [];
  const descendants = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const location of locations) {
      if (location.effective_parent_id === selectedId || (location.effective_parent_id && descendants.has(location.effective_parent_id))) {
        if (!descendants.has(location.id)) {
          descendants.add(location.id);
          changed = true;
        }
      }
    }
  }
  if (descendants.size) return locations.filter((location) => descendants.has(location.id) && ["Storage", "Receiving"].includes(location.display_type) && location.can_store_stock && location.status === "available").map((location) => location.id);
  return ["Storage", "Receiving"].includes(selected.display_type) && selected.can_store_stock && selected.status === "available" ? [selected.id] : [];
}
