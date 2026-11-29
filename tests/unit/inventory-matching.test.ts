import { describe, expect, it } from "vitest";
import { matchDish, rankCookable } from "@/lib/inventory-matching";
import type { InventoryStatus } from "@/lib/inventory";

const today = "2026-11-29";
const stock = (
  canonicalName: string,
  status: InventoryStatus = "in_stock",
  boughtAt: string | null = null,
) => ({ canonicalName, status, boughtAt });

describe("matchDish", () => {
  it.each([
    "牛腱或牛腩",
    "牛腱/牛腩",
    "牛腱／牛腩",
    "牛腱(或牛腩)",
    "牛腱（ 或 牛腩 ）",
  ])("accepts either side of %s", (ingredients) => {
    const dish = { name: "炖牛肉", ingredients };
    expect(matchDish(dish, [stock("牛腱")], today).status).toBe("ready");
    expect(matchDish(dish, [stock("牛腩", "low")], today).status).toBe("ready");
    expect(
      matchDish(dish, [stock("牛腩", "out")], today).missingIngredients,
    ).toEqual(["牛腱或牛腩"]);
  });

  it("drops notes and optional requirements while keeping names distinct", () => {
    const dish = {
      name: "鸡翅",
      ingredients:
        "鸡中翅（切开），葱（ optional ）, 姜( OPTIONAL ), 蒜（ 可选 ），辣椒(可选)",
    };
    expect(matchDish(dish, [stock("鸡翅")], today).missingIngredients).toEqual([
      "鸡中翅",
    ]);
    expect(matchDish(dish, [stock("鸡中翅")], today).status).toBe("ready");
  });

  it("assumes pantry staples unless the exact canonical item is out", () => {
    const dish = {
      name: "番茄炒蛋",
      ingredients: "番茄，鸡蛋，盐（少许），糖",
    };
    const inventory = [stock("番茄"), stock("鸡蛋")];
    expect(matchDish(dish, inventory, today).status).toBe("ready");
    expect(
      matchDish(dish, [...inventory, stock("盐", "out")], today)
        .missingIngredients,
    ).toEqual(["盐"]);
  });

  it("counts actual stock groups once, including stocked optional ingredients", () => {
    const dish = {
      name: "炖牛肉",
      ingredients: "牛腱或牛腩，牛腱或牛腩，葱（可选），盐",
    };
    const inventory = [stock("牛腱"), stock("牛腩", "low"), stock("葱")];
    expect(matchDish(dish, inventory, today).stockedCount).toBe(2);
    expect(
      matchDish(dish, [...inventory, stock("盐")], today).stockedCount,
    ).toBe(3);
  });

  it.each([null, "", "  "])(
    "requires a stocked dish name for blank ingredients (%s)",
    (ingredients) => {
      const dish = { name: "馒头", ingredients };
      expect(matchDish(dish, [stock("馒头", "low")], today).status).toBe(
        "ready",
      );
      expect(matchDish(dish, [stock("馒头", "out")], today).status).toBe(
        "unknown",
      );
      expect(matchDish(dish, [], today).status).toBe("unknown");
    },
  );

  it("counts unsatisfied groups even when inventory is empty", () => {
    const dish = { name: "炖菜", ingredients: "番茄，鸡蛋，五花肉，盐" };
    expect(matchDish(dish, [], today).status).toBe("missing");
    expect(matchDish(dish, [stock("番茄")], today).missingIngredients).toEqual([
      "鸡蛋",
      "五花肉",
    ]);
    expect(matchDish(dish, [stock("番茄")], today).status).toBe("almost");
    expect(
      matchDish({ ...dish, ingredients: "番茄，盐" }, [], today).status,
    ).toBe("almost");
  });
});

it("ranks use-first dishes, then ready dishes, then by missing count and name", () => {
  const matches = rankCookable(
    [
      { name: "B", ingredients: "鸡蛋" },
      { name: "A", ingredients: "鸡蛋" },
      { name: "差两样", ingredients: "胡萝卜，莲藕" },
      { name: "差一样", ingredients: "黄瓜" },
      { name: "先用番茄", ingredients: "番茄，黄瓜" },
      { name: "先用五花肉", ingredients: "五花肉或番茄" },
      { name: "缺三样", ingredients: "黄瓜，莲藕，胡萝卜" },
      { name: "馒头", ingredients: null },
    ],
    [
      stock("番茄", "low", "2026-11-23"),
      stock("鸡蛋"),
      stock("五花肉", "in_stock", "2026-11-25"),
    ],
    today,
  );
  expect(matches.map(({ dish }) => dish.name)).toEqual([
    "先用五花肉",
    "先用番茄",
    "A",
    "B",
    "差一样",
    "差两样",
  ]);
  expect(matches[0].expiringUsed).toEqual(["五花肉", "番茄"]);
  expect(matches[2].expiringUsed).toEqual([]);
});
