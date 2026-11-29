import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { shoppingChecks } from "@/server/db/schema";

const mocks = vi.hoisted(() => ({
  getWeek: vi.fn(),
  listInventory: vi.fn(),
  getDb: vi.fn(),
}));
vi.mock("@/server/menu", () => ({ getWeek: mocks.getWeek }));
vi.mock("@/server/inventory", () => ({ listInventory: mocks.listInventory }));
vi.mock("@/server/db", () => ({ getDb: mocks.getDb }));

import {
  clearStoredShoppingChecks,
  readShoppingList,
  writeShoppingCheck,
} from "@/server/shopping-list";

const week = "2090-01-01";
const id = "shopping-store-test";
const items = [{ dishName: "炒蛋", ingredients: "鸡蛋，番茄" }];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getWeek.mockResolvedValue({ id, items });
  mocks.listInventory.mockResolvedValue([
    { canonicalName: "鸡蛋", status: "in_stock" },
    { canonicalName: "番茄", status: "low" },
  ]);
});
afterEach(() => vi.unstubAllEnvs());

it("keeps the same three states in memory, including stale overrides and clearing", async () => {
  vi.stubEnv("DATABASE_URL", "");
  await expect(readShoppingList(week)).resolves.toMatchObject({
    checked: ["鸡蛋"],
    autoChecked: ["鸡蛋"],
  });
  await writeShoppingCheck(week, "鸡蛋", false, "family");
  await writeShoppingCheck(week, "番茄", true, "family");
  await expect(readShoppingList(week)).resolves.toMatchObject({
    checked: ["番茄"],
    autoChecked: [],
  });
  mocks.getWeek.mockResolvedValueOnce({ id, items: [] });
  await expect(readShoppingList(week)).resolves.toMatchObject({
    checked: [],
    autoChecked: [],
    stockHints: [],
  });
  await expect(readShoppingList(week)).resolves.toMatchObject({
    checked: ["番茄"],
    autoChecked: [],
  });
  await writeShoppingCheck(week, "鸡蛋", true, "other");
  await expect(readShoppingList(week)).resolves.toMatchObject({
    checked: ["番茄", "鸡蛋"],
    autoChecked: [],
  });
  await clearStoredShoppingChecks(week);
  await expect(readShoppingList(week)).resolves.toMatchObject({
    checked: ["鸡蛋"],
    autoChecked: ["鸡蛋"],
  });
  expect(mocks.getDb).not.toHaveBeenCalled();
});

it("upserts both timestamp states, reads week rows, and clears all overrides by week", async () => {
  vi.stubEnv("DATABASE_URL", "mock");
  const rows = [
    { ingredient: "鸡蛋", checkedAt: null },
    { ingredient: "番茄", checkedAt: new Date() },
    { ingredient: "stale", checkedAt: new Date() },
  ];
  const readWhere = vi.fn().mockResolvedValue(rows);
  const select = vi.fn(() => ({ from: () => ({ where: readWhere }) }));
  const upsert = vi.fn();
  const values = vi.fn(() => ({ onConflictDoUpdate: upsert }));
  const insert = vi.fn(() => ({ values }));
  const deleteWhere = vi.fn();
  const deleteRows = vi.fn(() => ({ where: deleteWhere }));
  mocks.getDb.mockReturnValue({ select, insert, delete: deleteRows });
  const dialect = new PgDialect();

  await expect(readShoppingList(week)).resolves.toMatchObject({
    checked: ["番茄"],
    autoChecked: [],
  });
  expect(select).toHaveBeenCalledWith({
    ingredient: shoppingChecks.ingredient,
    checkedAt: shoppingChecks.checkedAt,
  });
  expect(dialect.sqlToQuery(readWhere.mock.calls[0][0])).toMatchObject({
    params: [id],
  });

  await writeShoppingCheck(week, "鸡蛋", false, "family");
  await writeShoppingCheck(week, "鸡蛋", true, "other");
  const checkedAt = upsert.mock.calls[1][0].set.checkedAt;
  expect(dialect.sqlToQuery(checkedAt).sql).toBe("now()");
  const target = [shoppingChecks.weeklyMenuId, shoppingChecks.ingredient];
  expect(insert).toHaveBeenCalledWith(shoppingChecks);
  expect(values).toHaveBeenNthCalledWith(1, {
    weeklyMenuId: id,
    ingredient: "鸡蛋",
    checkedAt: null,
    checkedBy: "family",
  });
  expect(values).toHaveBeenNthCalledWith(2, {
    weeklyMenuId: id,
    ingredient: "鸡蛋",
    checkedAt,
    checkedBy: "other",
  });
  expect(upsert).toHaveBeenNthCalledWith(1, {
    target,
    set: { checkedAt: null, checkedBy: "family" },
  });
  expect(upsert).toHaveBeenNthCalledWith(2, {
    target,
    set: { checkedAt, checkedBy: "other" },
  });
  expect(deleteRows).not.toHaveBeenCalled();

  await clearStoredShoppingChecks(week);
  expect(deleteRows).toHaveBeenCalledWith(shoppingChecks);
  expect(dialect.sqlToQuery(deleteWhere.mock.calls[0][0])).toMatchObject({
    sql: '"shopping_checks"."weekly_menu_id" = $1',
    params: [id],
  });
});

it("still loads the list and respects explicit checks when inventory fails", async () => {
  vi.stubEnv("DATABASE_URL", "");
  await writeShoppingCheck(week, "番茄", true, "family");
  try {
    mocks.listInventory.mockRejectedValue(new Error("inventory unavailable"));
    await expect(readShoppingList(week)).resolves.toMatchObject({
      checked: ["番茄"],
      autoChecked: [],
      stockHints: [],
    });
  } finally {
    await clearStoredShoppingChecks(week);
  }
});
