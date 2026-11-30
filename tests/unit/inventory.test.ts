import { describe, expect, it } from "vitest";
import { shouldUseFirst } from "@/lib/inventory-freshness";
import { groupInventory } from "@/lib/inventory";
import { parseInventoryItem } from "@/lib/inventory-input";

const today = "2026-03-10";

describe("inventory freshness", () => {
  it.each([
    ["菠菜", "2026-03-05", false],
    ["菠菜", "2026-03-04", true],
    ["五花肉", "2026-03-07", false],
    ["五花肉", "2026-03-06", true],
    ["虾", "2026-03-07", false],
    ["虾", "2026-03-06", true],
  ] as const)(
    "%s bought on %s has hint %s",
    (canonicalName, boughtAt, hint) => {
      expect(
        shouldUseFirst({ canonicalName, boughtAt, status: "low" }, today),
      ).toBe(hint);
    },
  );

  it.each(["鸡精", "八角", "豆腐", "面粉", "苹果"])(
    "does not hint for %s",
    (canonicalName) => {
      expect(
        shouldUseFirst(
          { canonicalName, boughtAt: "2025-01-01", status: "in_stock" },
          today,
        ),
      ).toBe(false);
    },
  );

  it("does not hint for missing dates or out-of-stock items", () => {
    const spinach = { canonicalName: "菠菜", boughtAt: "2026-02-01" };
    expect(shouldUseFirst({ ...spinach, status: "out" }, today)).toBe(false);
    expect(
      shouldUseFirst({ ...spinach, boughtAt: null, status: "in_stock" }, today),
    ).toBe(false);
  });
});

describe("inventory grouping", () => {
  it("uses category, sorts by name, puts uncategorized stock last and flags low stock", () => {
    const carrot = {
      canonicalName: "胡萝卜",
      category: "蔬菜菌菇",
      status: "low",
    } as const;
    const cabbage = {
      canonicalName: "白菜",
      category: "蔬菜菌菇",
      status: "in_stock",
    } as const;
    const fish = {
      canonicalName: "鱼丸",
      category: "肉",
      status: "in_stock",
    } as const;
    const spinach = {
      canonicalName: "菠菜",
      category: null,
      status: "in_stock",
    } as const;
    const missing = {
      canonicalName: "鸡腿",
      category: "肉",
      status: "out",
    } as const;

    expect(groupInventory([spinach, missing, carrot, fish, cabbage])).toEqual({
      groups: [
        { group: "肉", items: [{ ...fish, lowStock: false }] },
        {
          group: "蔬菜菌菇",
          items: [
            { ...cabbage, lowStock: false },
            { ...carrot, lowStock: true },
          ],
        },
        { group: "其他", items: [{ ...spinach, lowStock: false }] },
      ],
      out: [missing],
    });
  });
});

describe("inventory input", () => {
  it.each(["in_stock", "low", "out"])(
    "trims a name, accepts %s and defaults to Pacific today",
    (status) => {
      expect(
        parseInventoryItem(
          { name: "　菠菜  ", status },
          new Date("2026-03-11T06:30:00Z"),
        ),
      ).toEqual({
        canonicalName: "菠菜",
        status,
        boughtAt: today,
        note: null,
      });
    },
  );

  it.each(["", "　 ", "菠菜\n", "菠\u007f菜", "菜".repeat(201)])(
    "rejects invalid names %j",
    (name) => {
      expect(() => parseInventoryItem({ name, status: "low" })).toThrow(
        "食材名称",
      );
    },
  );

  it("rejects unknown status and invalid dates, and accepts a cleared date", () => {
    expect(() => parseInventoryItem({ name: "虾", status: "sold" })).toThrow(
      "库存状态",
    );
    expect(() =>
      parseInventoryItem({ name: "虾", status: "low", boughtAt: "2026-02-29" }),
    ).toThrow("购买日期");
    expect(
      parseInventoryItem({
        name: "虾",
        status: "low",
        boughtAt: "",
        note: " 冷冻 ",
      }),
    ).toMatchObject({
      boughtAt: null,
      note: "冷冻",
    });
  });
});
