import "server-only";

import { and, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import { categories, dishes } from "@/server/db/schema";
import { hasLocalInventory } from "@/server/inventory";
import type { InventoryDish } from "@/server/inventory-catalog";
import { E2EInputError } from "@/lib/e2e-guard";

export function localMatchingDishes() {
  const scope = globalThis as typeof globalThis & {
    __homeMenuMatchingFixtures?: Map<string, InventoryDish>;
  };
  return (scope.__homeMenuMatchingFixtures ??= new Map<
    string,
    InventoryDish
  >());
}

export async function writeMatchingFixtures(
  runId: string,
  names: string[],
  seed: boolean,
) {
  const ids = [`e2e:${runId}:14`, `e2e:${runId}:15`];
  const [spinach, egg] = names;
  const fixtures = [
    { notionPageId: ids[0], name: `炒${spinach}`, ingredients: spinach },
    {
      notionPageId: ids[1],
      name: `汤 ${spinach}`,
      ingredients: `${spinach}，${egg}`,
    },
  ];

  if (hasLocalInventory()) {
    const saved = localMatchingDishes();
    for (const { notionPageId, name, ingredients } of fixtures) {
      if (seed)
        saved.set(notionPageId, {
          id: notionPageId,
          name,
          ingredients,
          categoryName: "素菜",
        });
      else if (saved.get(notionPageId)?.name === name)
        saved.delete(notionPageId);
    }
    return;
  }

  const db = getDb();
  if (seed) {
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .orderBy(categories.sortOrder)
      .limit(1);
    if (!category) throw new E2EInputError("A catalog category is required");
    await db
      .insert(dishes)
      .values(fixtures.map((dish) => ({ ...dish, categoryId: category.id })));
  } else {
    await db.delete(dishes).where(
      and(
        inArray(dishes.notionPageId, ids),
        inArray(
          dishes.name,
          fixtures.map(({ name }) => name),
        ),
      ),
    );
  }
}
