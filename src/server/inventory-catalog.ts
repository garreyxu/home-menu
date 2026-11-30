import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { categories, dishes } from "@/server/db/schema";
import { seedDishes } from "@/server/db/seed-data";
import {
  localMatchingDishes,
  weeklyFixtureKey,
} from "@/server/e2e-inventory-matching";
import { hasLocalInventory } from "@/server/inventory";

export type InventoryDish = {
  id: string;
  notionPageId?: string | null;
  name: string;
  categoryName: string;
  ingredients: string | null;
};

export async function listInventoryDishes(): Promise<InventoryDish[]> {
  if (hasLocalInventory()) {
    return [
      ...seedDishes.map(({ name, categoryName, ingredients }) => ({
        id: `sample-dish:${name}`,
        name,
        categoryName,
        ingredients: ingredients ?? null,
      })),
      ...localMatchingDishes().values(),
    ];
  }

  return getDb()
    .select({
      id: dishes.id,
      notionPageId: dishes.notionPageId,
      name: dishes.name,
      categoryName: categories.name,
      ingredients: dishes.ingredients,
    })
    .from(dishes)
    .innerJoin(categories, eq(categories.id, dishes.categoryId))
    .where(eq(dishes.isActive, true));
}

// Weekly fixtures have a reserved YYYYMMDD prefix followed by the decimal
// suffix and dish index. Keep them out of other weeks and household rankings.
export function weeklyRecommendationCatalog(
  catalog: InventoryDish[],
  week: string,
) {
  const fixtures = catalog.filter(({ notionPageId }) =>
    /^e2e:[a-z0-9-]+:209\d{26}$/.test(notionPageId ?? ""),
  );
  const key = weeklyFixtureKey(week);
  const scoped = fixtures.filter(({ notionPageId }) =>
    notionPageId?.split(":")[2].startsWith(key),
  );
  return scoped.length
    ? scoped
    : catalog.filter((dish) => !fixtures.includes(dish));
}
