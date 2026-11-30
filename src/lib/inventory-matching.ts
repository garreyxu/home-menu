import {
  isPantryIngredient,
  normalizeIngredientName,
} from "./ingredient-groups";
import { shouldUseFirst } from "./inventory-freshness";
import type { InventoryStatus } from "./inventory";

type StockItem = {
  canonicalName: string;
  status: InventoryStatus;
  boughtAt: string | null;
};

type MatchableDish = { name: string; ingredients?: string | null };

export type DishMatch = {
  status: "ready" | "almost" | "missing" | "unknown";
  missingIngredients: string[];
  expiringUsed: string[];
  stockedCount: number;
};

export function isInStock(item: StockItem) {
  return item.status === "in_stock" || item.status === "low";
}

const optionalMarker =
  /\(\s*(?:optional|可选)\s*\)|（\s*(?:optional|可选)\s*）/gi;

export function splitIngredientAlternatives(ingredient: string) {
  // Lift parenthesized alternatives, then discard notes before splitting on OR.
  return normalizeIngredientName(
    ingredient.replace(
      /\(\s*或\s*([^()]*)\)|（\s*或\s*([^（）]*)）/g,
      "或$1$2",
    ),
  )
    .split(/[或/／]/)
    .map((name) => name.trim())
    .filter(Boolean);
}

export function matchDish(
  dish: MatchableDish,
  inventory: readonly StockItem[],
  today: string,
): DishMatch {
  const stock = new Map(inventory.map((item) => [item.canonicalName, item]));
  const missing = new Set<string>();
  const expiring = new Set<string>();
  const stockedGroups = new Set<string>();

  function available(name: string, assumePantry: boolean) {
    const item = stock.get(name);
    if (item && isInStock(item)) {
      if (shouldUseFirst(item, today)) expiring.add(item.canonicalName);
      return true;
    }
    return !item && assumePantry && isPantryIngredient(name);
  }

  if (!dish.ingredients?.trim()) {
    const stocked = available(dish.name.trim(), false);
    return {
      status: stocked ? "ready" : "unknown",
      missingIngredients: [],
      expiringUsed: [...expiring],
      stockedCount: Number(stocked),
    };
  }

  for (const part of dish.ingredients.split(/[，,]/)) {
    const withoutOptional = part.replace(optionalMarker, "");
    const optional = withoutOptional !== part;
    const names = splitIngredientAlternatives(withoutOptional);
    if (!names.length) continue;

    // Visit every available alternative so the UI can surface all use-first choices.
    const present = names.map((name) => available(name, true)).some(Boolean);
    if (
      names.some((name) => {
        const item = stock.get(name);
        return item !== undefined && isInStock(item);
      })
    )
      stockedGroups.add(names.join("或"));
    if (!optional && !present) missing.add(names.join("或"));
  }

  return {
    status:
      missing.size === 0 ? "ready" : missing.size <= 2 ? "almost" : "missing",
    missingIngredients: [...missing],
    expiringUsed: [...expiring],
    stockedCount: stockedGroups.size,
  };
}

export function rankCookable<T extends MatchableDish>(
  dishes: readonly T[],
  inventory: readonly StockItem[],
  today: string,
) {
  return dishes
    .map((dish) => ({ dish, ...matchDish(dish, inventory, today) }))
    .filter(({ status }) => status === "ready" || status === "almost")
    .sort(
      (a, b) =>
        Number(b.expiringUsed.length > 0) - Number(a.expiringUsed.length > 0) ||
        a.missingIngredients.length - b.missingIngredients.length ||
        a.dish.name.localeCompare(b.dish.name, "zh-CN"),
    );
}

export function rankStockedRecommendations<T extends MatchableDish>(
  dishes: readonly T[],
  inventory: readonly StockItem[],
  today: string,
) {
  return rankCookable(dishes, inventory, today).filter(
    ({ dish, stockedCount }) => dish.ingredients?.trim() && stockedCount > 0,
  );
}
