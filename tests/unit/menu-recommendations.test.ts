import { describe, expect, it } from "vitest";
import {
  chooseBatch,
  openMainMeals,
  recommendationPool,
  recommendationSize,
  swapBatch,
  swapOne,
  type Recommendation,
} from "@/lib/menu-recommendations";
import { rankStockedRecommendations } from "@/lib/inventory-matching";
import type { WeekMenuView } from "@/lib/menu-slots";

const week: WeekMenuView = { weekStart: "2026-11-29", items: [] };
const ids = (items: Recommendation[]) => items.map(({ id }) => id);
const dish = (
  id: string,
  ingredients: string | null,
  categoryName = "素菜",
) => ({ id, name: id, ingredients, categoryName });

describe("weekly recommendation pool", () => {
  it("ranks use-first ahead of match tiers and excludes scheduled and ineligible dishes", () => {
    const catalog = [
      dish("two", "鸡蛋，豆腐，蘑菇"),
      dish("one", "鸡蛋，豆腐"),
      dish("ready", "鸡蛋，盐"),
      dish("old", "菠菜，豆腐，蘑菇"),
      dish("scheduled", "鸡蛋"),
      dish("unknown", null),
      dish("鸡蛋", null),
      dish("pantry", "盐"),
      dish("out", "豆腐，盐"),
      dish("missing", "豆腐，蘑菇，牛肉"),
    ];
    const inventory = [
      { canonicalName: "菠菜", status: "low", boughtAt: "2026-11-20" },
      { canonicalName: "鸡蛋", status: "in_stock", boughtAt: null },
      { canonicalName: "豆腐", status: "out", boughtAt: null },
    ] as const;

    expect(
      rankStockedRecommendations(catalog, inventory, week.weekStart).map(
        ({ dish }) => dish.id,
      ),
    ).toEqual(["old", "ready", "scheduled", "one", "two"]);
    const pool = recommendationPool(catalog, inventory, week.weekStart, {
      ...week,
      items: [
        {
          id: "1",
          dishId: "scheduled",
          dishName: "scheduled",
          meal: "breakfast",
          dayOfWeek: 0,
        },
        {
          id: "2",
          dishId: null,
          dishName: "ready",
          meal: "lunch",
          dayOfWeek: 0,
        },
      ],
    });
    expect(ids(pool)).toEqual(["old", "ready", "one", "two"]);
    expect(pool[0]).toMatchObject({ expiringUsed: ["菠菜"], missingCount: 2 });
    expect(pool[1].stockedCount).toBe(1);
  });

  it("reserves one place for the other category when both sides are available", () => {
    const pool = recommendationPool(
      [
        dish("甲", "鸡蛋", "猪"),
        dish("乙", "鸡蛋", "鸭肉"),
        dish("丙", "鸡蛋", "海鲜"),
        dish("丁", "鸡蛋，豆腐", "蛋制品"),
      ],
      [{ canonicalName: "鸡蛋", status: "in_stock", boughtAt: null }],
      week.weekStart,
      week,
    );
    expect(chooseBatch(pool, 2).map(({ meat }) => meat)).toEqual([true, false]);
    expect(chooseBatch(pool.slice(0, 3), 2).every(({ meat }) => meat)).toBe(
      true,
    );
  });

  it("counts lunch and dinner openings in slot order and browses when full", () => {
    const all = openMainMeals(week);
    expect(all.slice(0, 3)).toEqual([
      { dayOfWeek: 0, meal: "lunch" },
      { dayOfWeek: 0, meal: "dinner" },
      { dayOfWeek: 1, meal: "lunch" },
    ]);
    const occupied = (count: number): WeekMenuView => ({
      ...week,
      items: [
        { dayOfWeek: 0, meal: "breakfast" as const },
        ...all.slice(0, count),
      ].map((slot, id) => ({
        ...slot,
        id: String(id),
        dishId: null,
        dishName: "聚餐",
      })),
    });
    expect(
      [0, 9, 12, 13, 14].map((count) => recommendationSize(occupied(count))),
    ).toEqual([4, 5, 2, 1, 4]);
  });
});

describe("weekly menu swaps", () => {
  const pool: Recommendation[] = Array.from({ length: 9 }, (_, id) => ({
    id: String(id),
    name: String(id),
    meat: id % 2 === 0,
    stockedCount: 1,
    missingCount: 0,
    expiringUsed: [],
  }));
  const start = {
    batch: pool.slice(0, 4),
    seenIds: new Set(["0", "1", "2", "3"]),
  };

  it("changes just the requested card and exhausts unseen options before wrapping", () => {
    let state = start;
    for (const replacement of ["4", "5", "6", "7", "8", "0"]) {
      const next = swapOne(pool, state, 0);
      expect(next).not.toBeNull();
      if (!next) throw new Error("Expected a replacement");
      expect(ids(next.batch)).toEqual([replacement, "1", "2", "3"]);
      state = { batch: next.batch, seenIds: new Set(next.seenIds) };
    }
  });

  it("rotates whole batches through unseen dishes and wraps deterministically", () => {
    const next = swapBatch(pool, start, 4)!;
    expect(ids(next.batch)).toEqual(["4", "5", "6", "7"]);
    const wrapped = swapBatch(pool, next, 4)!;
    expect(ids(wrapped.batch)).toEqual(["8", "0", "1", "2"]);
    expect(ids(swapBatch(pool, next, 4)!.batch)).toEqual(ids(wrapped.batch));
    expect(wrapped.seenIds).toEqual(new Set(["8", "0", "1", "2"]));
  });

  it("leaves slots empty when only one dish outside the current batch is eligible", () => {
    expect(ids(swapBatch(pool.slice(0, 5), start, 4)!.batch)).toEqual(["4"]);
  });

  it("defines swaps for empty, singleton and undersized pools", () => {
    for (const size of [0, 1, 2]) {
      const small = pool.slice(0, size);
      const state = {
        batch: chooseBatch(small, 4),
        seenIds: new Set(ids(small)),
      };
      expect(state.batch).toHaveLength(size);
      expect(swapOne(small, state, 0)).toBeNull();
      expect(swapBatch(small, state, 4)).toBeNull();
    }
  });
});
