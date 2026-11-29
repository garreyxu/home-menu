import "server-only";

import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { categories, dishes } from "@/server/db/schema";
import { seedDishes } from "@/server/db/seed-data";
import { localMatchingDishes } from "@/server/e2e-inventory-matching";
import { hasLocalInventory } from "@/server/inventory";

export type InventoryDish = {
  id: string;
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
      name: dishes.name,
      categoryName: categories.name,
      ingredients: dishes.ingredients,
    })
    .from(dishes)
    .innerJoin(categories, eq(categories.id, dishes.categoryId))
    .where(eq(dishes.isActive, true));
}
