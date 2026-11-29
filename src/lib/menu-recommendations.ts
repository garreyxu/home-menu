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
    rankCookable(catalog, inventory, today).map(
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
): SwapState {
  const current = batch[index];
  const alternatives = pool.filter(
    ({ id }) => !batch.some((dish) => dish.id === id),
  );
  if (!current || !alternatives.length) return { batch, seenIds };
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
): SwapState {
  const current = new Set(batch.map(({ id }) => id));
  const unseen = pool.filter(({ id }) => !current.has(id) && !seenIds.has(id));
  const visited = pool.filter(({ id }) => !current.has(id) && seenIds.has(id));
  const retained = pool.filter(({ id }) => current.has(id));
  const next = chooseBatch([...unseen, ...visited, ...retained], size);

  // Change positions when retained dishes would otherwise stay in place.
  const collisions = (dishes: Recommendation[]) =>
    dishes.filter(({ id }, index) => id === batch[index]?.id).length;
  let rotated = next;
  for (let offset = 1; offset < next.length && collisions(rotated); offset++) {
    const candidate = [...next.slice(offset), ...next.slice(0, offset)];
    if (collisions(candidate) < collisions(rotated)) rotated = candidate;
  }
  const history =
    unseen.length >= size ? seenIds : new Set(unseen.map(({ id }) => id));
  return {
    batch: rotated,
    seenIds: new Set([...history, ...rotated.map(({ id }) => id)]),
  };
}
