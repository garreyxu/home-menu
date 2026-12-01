import { describe, expect, it } from "vitest";
import { shouldUseFirst } from "@/lib/inventory-freshness";
import { classifyInventoryName } from "@/lib/inventory-categories";
import {
  groupInventory,
  groupInventoryForDisplay,
  groupReadyInventory,
  isLeftoverName,
} from "@/lib/inventory";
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

describe("inventory name classification", () => {
  it.each([
    ["牛肋排", "肉蛋"],
    ["鸡胸肉", "肉蛋"],
    ["青菜", "蔬菜"],
    ["eggplant", "蔬菜"],
    ["茄子", "蔬菜"],
    ["米酒", "调料"],
    ["料酒", "调料"],
    ["糖果", "水果/零食"],
    ["bell pepper", "蔬菜"],
    ["青椒", "蔬菜"],
    ["彩椒", "蔬菜"],
    ["肉包", "速食/熟食"],
    ["手抓饼", "速食/熟食"],
    ["in-n-out leftover", "速食/熟食"],
    ["CHICKEN", "肉蛋"],
    ["Beef", "肉蛋"],
    ["Chicken LEFTOVER", "速食/熟食"],
    ["鸡蛋", "肉蛋"],
    ["猪肉", "肉蛋"],
    ["虾", "海鲜"],
    ["鱼", "海鲜"],
    ["牛奶", "奶制品"],
    ["酸奶", "奶制品"],
    ["苹果", "水果/零食"],
    ["米", "主食/干货"],
    ["面", "主食/干货"],
    ["鸡蛋面", "主食/干货"],
    ["酱油", "调料"],
    ["番茄酱", "调料"],
    ["未知食材", "其他"],
  ])("classifies %s as %s", (name, category) => {
    expect(classifyInventoryName(name)).toBe(category);
  });

  it.each([
    ["剩饭", true],
    ["昨晚剩的菜", true],
    ["in-n-out leftover", true],
    ["LEFTOVERS", true],
    ["牛肋排", false],
    ["", false],
  ])("detects leftover names in %j as %s", (name, leftover) => {
    expect(isLeftoverName(name)).toBe(leftover);
  });
});

describe("ready-to-eat inventory grouping", () => {
  const ready = {
    canonicalName: "肉包",
    status: "in_stock",
    eatType: "ready",
  } as const;
  const leftover = {
    canonicalName: "剩饭",
    status: "low",
    eatType: "leftover",
  } as const;

  it.each([
    {
      name: "ready only",
      items: [ready],
      labels: ["即食/速食"],
      emptyMessage: null,
    },
    {
      name: "leftover only",
      items: [leftover],
      labels: ["剩饭剩菜"],
      emptyMessage: null,
    },
    {
      name: "neither",
      items: [],
      labels: [],
      emptyMessage: "冰箱里暂时没有即食或剩菜。",
    },
    {
      name: "both",
      items: [leftover, ready],
      labels: ["即食/速食", "剩饭剩菜"],
      emptyMessage: null,
    },
  ])("renders $name", ({ items, labels, emptyMessage }) => {
    const result = groupReadyInventory(items);
    expect(result.groups.map(({ label }) => label)).toEqual(labels);
    expect(result.emptyMessage).toBe(emptyMessage);
  });

  it("uses the saved category for missing eat types and Notion cook defaults", () => {
    const untyped = {
      canonicalName: "包子",
      status: "low",
      category: "速食/熟食",
    } as const;
    const synced = {
      ...untyped,
      canonicalName: "肉包",
      eatType: "cook",
      notionPageId: "notion-page",
    } as const;
    const overrides = { ...synced, eatType: "leftover" } as const;
    expect(
      groupReadyInventory([
        synced,
        untyped,
        overrides,
        { ...synced, status: "out" },
        { ...synced, notionPageId: null },
        { ...untyped, category: null },
      ]),
    ).toEqual({
      groups: [
        { type: "ready", label: "即食/速食", items: [untyped, synced] },
        { type: "leftover", label: "剩饭剩菜", items: [overrides] },
      ],
      emptyMessage: null,
    });
  });
});

describe("inventory display grouping", () => {
  const bun = {
    id: "bun",
    canonicalName: "肉包",
    category: "速食/熟食",
    status: "in_stock",
    eatType: null,
  } as const;
  const pancake = {
    ...bun,
    id: "pancake",
    canonicalName: "手抓饼",
    eatType: "ready",
  } as const;
  const leftover = {
    ...bun,
    id: "leftover",
    canonicalName: "In-N-Out leftover",
    status: "low",
    eatType: "leftover",
  } as const;
  const ribs = {
    ...bun,
    id: "ribs",
    canonicalName: "牛肋排",
    category: "肉蛋",
    eatType: "cook",
  } as const;

  it("shows each ready item only in its ready group and omits the emptied category", () => {
    const { ready, groups } = groupInventoryForDisplay([
      bun,
      pancake,
      leftover,
      ribs,
    ]);
    expect(ready.groups.map(({ items }) => items)).toEqual([
      [bun, pancake],
      [leftover],
    ]);
    expect(groups).toEqual([
      { group: "肉蛋", items: [{ ...ribs, lowStock: false }] },
    ]);
  });

  it("has no category groups for ready-only stock and keeps used-up items", () => {
    const usedUp = { ...ribs, status: "out" } as const;
    const { groups, out } = groupInventoryForDisplay([bun, usedUp]);
    expect(groups).toEqual([]);
    expect(out).toEqual([usedUp]);
  });
});

describe("inventory grouping", () => {
  it("uses category, sorts by name, puts uncategorized stock last and flags low stock", () => {
    const carrot = {
      canonicalName: "胡萝卜",
      category: "蔬菜",
      status: "low",
    } as const;
    const cabbage = {
      canonicalName: "白菜",
      category: "蔬菜菌菇",
      status: "in_stock",
    } as const;
    const fish = {
      canonicalName: "鱼丸",
      category: "海鲜",
      status: "in_stock",
    } as const;
    const unknown = {
      canonicalName: "未知食材",
      category: null,
      status: "in_stock",
    } as const;
    const missing = {
      canonicalName: "鸡腿",
      category: "肉",
      status: "out",
    } as const;

    expect(groupInventory([unknown, missing, carrot, fish, cabbage])).toEqual({
      groups: [
        {
          group: "蔬菜",
          items: [
            { ...cabbage, lowStock: false },
            { ...carrot, lowStock: true },
          ],
        },
        { group: "海鲜", items: [{ ...fish, lowStock: false }] },
        { group: "其他", items: [{ ...unknown, lowStock: false }] },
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
