import {
  classifyInventoryName,
  INVENTORY_CATEGORIES,
} from "./inventory-categories";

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
  return INVENTORY_CATEGORIES.find((group) => group === category) ?? null;
}

export function isLeftoverName(name: string): boolean {
  return /剩|leftover/i.test(name);
}

const nameOrder = new Intl.Collator("zh-Hans-u-co-pinyin");

export function compareInventoryNames(
  a: { canonicalName: string },
  b: { canonicalName: string },
) {
  return nameOrder.compare(a.canonicalName, b.canonicalName);
}

export const READY_INVENTORY_EMPTY_MESSAGE = "冰箱里暂时没有即食或剩菜。";

export function groupReadyInventory<
  T extends {
    canonicalName: string;
    status: InventoryStatus;
    eatType?: InventoryEatType | null;
    category?: string | null;
    notionPageId?: string | null;
  },
>(items: readonly T[]) {
  const grouped = { ready: [] as T[], leftover: [] as T[] };
  for (const item of items) {
    if (item.status === "out") continue;
    const { eatType } = item;
    if (eatType === "ready" || eatType === "leftover") {
      grouped[eatType].push(item);
    } else if (
      item.category === "速食/熟食" &&
      (eatType == null || (eatType === "cook" && item.notionPageId))
    ) {
      // Notion sync stores a blank eat type as "cook".
      grouped.ready.push(item);
    }
  }
  const groups = (["ready", "leftover"] as const)
    .filter((type) => grouped[type].length > 0)
    .map((type) => ({
      type,
      label: INVENTORY_EAT_TYPE_LABELS[type],
      items: grouped[type].sort(compareInventoryNames),
    }));
  return {
    groups,
    emptyMessage: groups.length === 0 ? READY_INVENTORY_EMPTY_MESSAGE : null,
  };
}

export function groupInventory<
  T extends {
    canonicalName: string;
    status: InventoryStatus;
    category?: string | null;
  },
>(items: readonly T[]) {
  const groups = INVENTORY_CATEGORIES.map((group) => ({
    group,
    items: [] as (T & { lowStock: boolean })[],
  }));
  const out: T[] = [];
  for (const item of items) {
    if (item.status === "out") {
      out.push(item);
      continue;
    }
    const category =
      inventoryCategory(item.category) ??
      classifyInventoryName(item.canonicalName);
    groups[INVENTORY_CATEGORIES.indexOf(category)].items.push({
      ...item,
      lowStock: item.status === "low",
    });
  }
  for (const group of groups) group.items.sort(compareInventoryNames);
  return { groups: groups.filter(({ items }) => items.length > 0), out };
}

export function groupInventoryForDisplay<
  T extends {
    id: string;
    canonicalName: string;
    status: InventoryStatus;
    eatType?: InventoryEatType | null;
    category?: string | null;
    notionPageId?: string | null;
  },
>(items: readonly T[]) {
  const ready = groupReadyInventory(items);
  const readyIds = new Set(
    ready.groups.flatMap(({ items }) => items.map(({ id }) => id)),
  );
  return {
    ready,
    ...groupInventory(items.filter(({ id }) => !readyIds.has(id))),
  };
}
