import { INGREDIENT_GROUPS } from "./ingredient-groups";

export const MAX_INVENTORY_NAME = 200;
export const MAX_INVENTORY_NOTE = 500;

export const INVENTORY_STATUSES = ["in_stock", "low", "out"] as const;
export type InventoryStatus = (typeof INVENTORY_STATUSES)[number];
export const INVENTORY_STATUS_LABELS: Record<InventoryStatus, string> = {
  in_stock: "有",
  low: "快没了",
  out: "没了",
};

export const INVENTORY_EAT_TYPES = ["ready", "leftover", "cook"] as const;
export type InventoryEatType = (typeof INVENTORY_EAT_TYPES)[number];
export const INVENTORY_EAT_TYPE_LABELS: Record<InventoryEatType, string> = {
  ready: "即食/速食",
  leftover: "剩饭剩菜",
  cook: "需烹饪",
};

export function inventoryCategory(category: string | null | undefined) {
  return INGREDIENT_GROUPS.find((group) => group === category) ?? null;
}

export function isReadyToEat(item: {
  status: InventoryStatus;
  eatType?: InventoryEatType;
}) {
  return (
    item.status !== "out" &&
    (item.eatType === "ready" || item.eatType === "leftover")
  );
}

const nameOrder = new Intl.Collator("zh-Hans-u-co-pinyin");

export function compareInventoryNames(
  a: { canonicalName: string },
  b: { canonicalName: string },
) {
  return nameOrder.compare(a.canonicalName, b.canonicalName);
}

export function groupInventory<
  T extends {
    canonicalName: string;
    status: InventoryStatus;
    category?: string | null;
  },
>(items: readonly T[]) {
  const groups = INGREDIENT_GROUPS.map((group) => ({
    group,
    items: [] as (T & { lowStock: boolean })[],
  }));
  const out: T[] = [];
  for (const item of items) {
    if (item.status === "out") {
      out.push(item);
      continue;
    }
    const category = inventoryCategory(item.category) ?? "其他";
    groups[INGREDIENT_GROUPS.indexOf(category)].items.push({
      ...item,
      lowStock: item.status === "low",
    });
  }
  for (const group of groups) group.items.sort(compareInventoryNames);
  return { groups: groups.filter(({ items }) => items.length > 0), out };
}
