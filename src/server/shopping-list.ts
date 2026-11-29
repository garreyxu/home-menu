import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { shoppingChecks } from "@/server/db/schema";
import { listInventory } from "@/server/inventory";
import { getWeek } from "@/server/menu";
import {
  buildShoppingList,
  mergeShoppingChecks,
  missingShoppingDishes,
} from "@/lib/shopping-list";

// Match menu.ts's local-only fallback; Vercel without a DB fails in getWeek.
function localChecks() {
  const scope = globalThis as typeof globalThis & {
    __homeMenuShoppingChecks?: Map<string, Map<string, boolean>>;
  };
  return (scope.__homeMenuShoppingChecks ??= new Map());
}
export function clearLocalShoppingWeek(weekId: string) {
  localChecks().delete(weekId);
}
export async function readShoppingList(weekStart: string) {
  const week = await getWeek(weekStart);
  const list = buildShoppingList(week?.items ?? []);
  const [checks, inventory] = await Promise.all([
    !week
      ? new Map<string, boolean>()
      : !process.env.DATABASE_URL?.trim()
        ? (localChecks().get(week.id) ?? new Map<string, boolean>())
        : getDb()
            .select({
              ingredient: shoppingChecks.ingredient,
              checkedAt: shoppingChecks.checkedAt,
            })
            .from(shoppingChecks)
            .where(eq(shoppingChecks.weeklyMenuId, week.id))
            .then(
              (rows) =>
                new Map(
                  rows.map((row) => [row.ingredient, row.checkedAt !== null]),
                ),
            ),
    listInventory().catch(() => []),
  ]);
  return {
    list,
    missing: missingShoppingDishes(week?.items ?? []),
    ...mergeShoppingChecks(list, checks, inventory),
    menuEmpty: !week?.items.length,
  };
}
export async function writeShoppingCheck(
  weekStart: string,
  ingredient: string,
  checked: boolean,
  subject: string,
) {
  const week = await getWeek(weekStart);
  if (!week) return;
  if (!process.env.DATABASE_URL?.trim()) {
    const checks = localChecks().get(week.id) ?? new Map<string, boolean>();
    checks.set(ingredient, checked);
    localChecks().set(week.id, checks);
    return;
  }
  const values = { checkedAt: checked ? sql`now()` : null, checkedBy: subject };
  await getDb()
    .insert(shoppingChecks)
    .values({ weeklyMenuId: week.id, ingredient, ...values })
    .onConflictDoUpdate({
      target: [shoppingChecks.weeklyMenuId, shoppingChecks.ingredient],
      set: values,
    });
}
export async function clearStoredShoppingChecks(weekStart: string) {
  const week = await getWeek(weekStart);
  if (!week) return;
  if (!process.env.DATABASE_URL?.trim()) {
    clearLocalShoppingWeek(week.id);
    return;
  }
  await getDb()
    .delete(shoppingChecks)
    .where(eq(shoppingChecks.weeklyMenuId, week.id));
}
