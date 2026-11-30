import { rankCookable } from "./inventory-matching";
import type { WeekMenuView } from "./menu-slots";

type CatalogDish = {
  id: string;
  name: string;
  categoryName: string;
  ingredients: string | null;
};

export type Recommendation = {
  id: string;
  name: string;
  meat: boolean;
  stockedCount: number;
  missingCount: number;
  expiringUsed: string[];
};

const meatCategory = /^(猪|牛|鸡|羊|鸭|鹅|鱼|虾|蟹|海鲜)/;

export function openMainMeals({ items }: WeekMenuView) {
  const occupied = new Set(
    items.map(({ dayOfWeek, meal }) => `${dayOfWeek}:${meal}`),
  );
  return Array.from({ length: 7 }, (_, dayOfWeek) =>
    (["lunch", "dinner"] as const).map((meal) => ({ dayOfWeek, meal })),
  )
    .flat()
    .filter(({ dayOfWeek, meal }) => !occupied.has(`${dayOfWeek}:${meal}`));
}

export function recommendationSize(week: WeekMenuView) {
  const open = openMainMeals(week).length;
  return open === 5 ? 5 : Math.min(open || 4, 4);
}

export function recommendationPool(
  catalog: readonly CatalogDish[],
  inventory: Parameters<typeof rankCookable>[1],
  today: string,
  week: WeekMenuView,
) {
  return excludeScheduled(
    rankCookable(catalog, inventory, today)
      .filter(
        ({ dish, stockedCount }) =>
          dish.ingredients?.trim() && stockedCount > 0,
      )
      .map(
        ({
          dish,
          stockedCount,
          missingIngredients,
          expiringUsed,
        }): Recommendation => ({
          id: dish.id,
          name: dish.name,
          meat: meatCategory.test(dish.categoryName.trim()),
          stockedCount,
          missingCount: missingIngredients.length,
          expiringUsed,
        }),
      ),
    week,
  );
}

function excludeScheduled(pool: readonly Recommendation[], week: WeekMenuView) {
  const scheduled = new Set(week.items.map(({ dishId }) => dishId));
  return pool.filter(({ id }) => !scheduled.has(id));
}

export function chooseBatch(pool: readonly Recommendation[], size: number) {
  const batch = pool.slice(0, size);
  const first = batch[0];
  if (batch.length > 1 && batch.every(({ meat }) => meat === first.meat)) {
    const other = pool.find(({ meat }) => meat !== first.meat);
    if (other) batch[batch.length - 1] = other;
  }
  return batch;
}

export type SwapState = {
  batch: Recommendation[];
  seenIds: ReadonlySet<string>;
};

export function swapOne(
  pool: readonly Recommendation[],
  { batch, seenIds }: SwapState,
  index: number,
): SwapState | null {
  const current = batch[index];
  const alternatives = pool.filter(
    ({ id }) => !batch.some((dish) => dish.id === id),
  );
  if (!current || !alternatives.length) return null;
  const unseen = alternatives.filter(({ id }) => !seenIds.has(id));
  const choices = unseen.length ? unseen : alternatives;
  const others = batch.filter((_, i) => i !== index);
  const replacement =
    (others.length && others.every(({ meat }) => meat === others[0].meat)
      ? choices.find(({ meat }) => meat !== others[0].meat)
      : undefined) ?? choices[0];
  const next = batch.map((dish, i) => (i === index ? replacement : dish));
  return {
    batch: next,
    seenIds: new Set([
      ...(unseen.length ? seenIds : batch.map(({ id }) => id)),
      replacement.id,
    ]),
  };
}

export function swapBatch(
  pool: readonly Recommendation[],
  { batch, seenIds }: SwapState,
  size: number,
): SwapState | null {
  const current = new Set(batch.map(({ id }) => id));
  const alternatives = pool.filter(({ id }) => !current.has(id));
  if (!alternatives.length) return null;
  const unseen = alternatives.filter(({ id }) => !seenIds.has(id));
  const visited = alternatives.filter(({ id }) => seenIds.has(id));
  const next = chooseBatch([...unseen, ...visited], size);
  const history =
    unseen.length >= size ? seenIds : new Set(unseen.map(({ id }) => id));
  return {
    batch: next,
    seenIds: new Set([...history, ...next.map(({ id }) => id)]),
  };
}
