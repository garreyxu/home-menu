import { ingredientGroup, INGREDIENT_GROUPS } from "./ingredient-groups";

export const MAX_INVENTORY_NAME = 200;
export const MAX_INVENTORY_NOTE = 500;

export const INVENTORY_STATUSES = ["in_stock", "low", "out"] as const;
export type InventoryStatus = (typeof INVENTORY_STATUSES)[number];
export const INVENTORY_STATUS_LABELS: Record<InventoryStatus, string> = {
  in_stock: "有",
  low: "快没了",
  out: "没了",
};

export function groupInventory<
  T extends { canonicalName: string; status: InventoryStatus },
>(items: readonly T[]) {
  const groups = INGREDIENT_GROUPS.map((group) => ({
    group,
    items: [] as T[],
  }));
  const out: T[] = [];
  for (const item of items) {
    if (item.status === "out") {
      out.push(item);
    } else {
      groups[
        INGREDIENT_GROUPS.indexOf(ingredientGroup(item.canonicalName))
      ].items.push(item);
    }
  }
  return { groups: groups.filter((group) => group.items.length > 0), out };
}
