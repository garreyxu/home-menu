import { splitIngredientAlternatives } from "./inventory-matching";
import type { InventoryStatus } from "./inventory";
import {
  ingredientGroup,
  INGREDIENT_GROUPS,
  isPantryIngredient,
  type IngredientGroup,
} from "./ingredient-groups";

export type ShoppingRow = { name: string; dishes: string[]; optional: boolean };
export type ShoppingList = {
  groups: { name: IngredientGroup; rows: ShoppingRow[] }[];
  pantry: ShoppingRow[];
};
export type ShoppingMenuItem = {
  dishName?: string | null;
  ingredients?: string | null;
  customName?: string | null;
};

/** Uses only the synced ingredients property, never recipe bodies. */
export function buildShoppingList(
  items: readonly ShoppingMenuItem[],
): ShoppingList {
  const rows = new Map<string, ShoppingRow>();
  for (const item of items) {
    if (item.customName || !item.dishName || !item.ingredients) continue;
    for (const part of item.ingredients.split(/[，,]/)) {
      const trimmed = part.trim();
      const optional = /(?:\(\s*optional\s*\)|（\s*optional\s*）)\s*$/i.test(
        trimmed,
      );
      const name = trimmed
        .replace(/(?:\(\s*optional\s*\)|（\s*optional\s*）)\s*$/i, "")
        .trim();
      if (!name) continue;
      const row = rows.get(name);
      if (row) {
        row.optional &&= optional;
        if (!row.dishes.includes(item.dishName)) row.dishes.push(item.dishName);
      } else rows.set(name, { name, dishes: [item.dishName], optional });
    }
  }
  const all = [...rows.values()];
  return {
    groups: INGREDIENT_GROUPS.map((name) => ({
      name,
      rows: all.filter(
        (row) =>
          !isPantryIngredient(row.name) && ingredientGroup(row.name) === name,
      ),
    })).filter((group) => group.rows.length),
    pantry: all.filter((row) => isPantryIngredient(row.name)),
  };
}
export function shoppingRows(list: ShoppingList): ShoppingRow[] {
  return [...list.groups.flatMap((group) => group.rows), ...list.pantry];
}

export type ShoppingStockHint = {
  name: string;
  status: "in_stock" | "low";
};

export function mergeShoppingChecks(
  list: ShoppingList,
  overrides: ReadonlyMap<string, boolean>,
  inventory: readonly { canonicalName: string; status: InventoryStatus }[],
) {
  const stock = new Map(
    inventory.map((item) => [item.canonicalName, item.status]),
  );
  const stockHints: ShoppingStockHint[] = [];
  const checked: string[] = [];
  const autoChecked: string[] = [];
  for (const { name } of shoppingRows(list)) {
    const statuses = splitIngredientAlternatives(name).map((part) =>
      stock.get(part),
    );
    const status = statuses.includes("in_stock")
      ? "in_stock"
      : statuses.includes("low")
        ? "low"
        : undefined;
    if (status) stockHints.push({ name, status });
    const override = overrides.get(name);
    const auto = override === undefined && status === "in_stock";
    if (auto) autoChecked.push(name);
    if (override || auto) checked.push(name);
  }
  return { checked, autoChecked, stockHints };
}

export type ShoppingDisplayRow = ShoppingRow & {
  checked: boolean;
  badge?: "库存已有" | "库存快没了";
};

export function shoppingSections(
  list: ShoppingList,
  checked: readonly string[],
  autoChecked: readonly string[],
  stockHints: readonly ShoppingStockHint[],
) {
  const bought = new Set(checked);
  const auto = new Set(autoChecked);
  const low = new Set(
    stockHints.filter(({ status }) => status === "low").map(({ name }) => name),
  );
  const purchased: ShoppingDisplayRow[] = [];
  function remaining(rows: ShoppingRow[]) {
    const open: ShoppingDisplayRow[] = [];
    for (const row of rows) {
      if (bought.has(row.name)) {
        purchased.push({
          ...row,
          checked: true,
          badge: auto.has(row.name) ? "库存已有" : undefined,
        });
      } else {
        open.push({
          ...row,
          checked: false,
          badge: low.has(row.name) ? "库存快没了" : undefined,
        });
      }
    }
    return open;
  }
  const groups = list.groups
    .map(({ name, rows }) => ({ name, rows: remaining(rows) }))
    .filter(({ rows }) => rows.length);
  const pantry = remaining(list.pantry);
  return { groups, pantry, purchased };
}

export function missingShoppingDishes(
  items: readonly ShoppingMenuItem[],
): string[] {
  return [
    ...new Set(
      items
        .filter(
          (item) =>
            !item.customName && item.dishName && !item.ingredients?.trim(),
        )
        .map((item) => item.dishName!),
    ),
  ];
}
