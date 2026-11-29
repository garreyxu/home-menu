import "server-only";

import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import { inventoryItems } from "@/server/db/schema";
import { MenuInputError } from "@/server/week";

export type InventoryItem = Pick<
  typeof inventoryItems.$inferSelect,
  "id" | "canonicalName" | "status" | "boughtAt" | "note"
>;

// Local dev and CI can exercise inventory without Neon. Share the map across
// the page, server actions, and E2E route, including during hot reloads.
function localInventory() {
  const scope = globalThis as typeof globalThis & {
    __homeMenuLocalInventory?: Map<string, InventoryItem>;
  };
  return (scope.__homeMenuLocalInventory ??= new Map<string, InventoryItem>());
}

export function hasLocalInventory() {
  return (
    process.env.VERCEL_ENV === undefined && !process.env.DATABASE_URL?.trim()
  );
}

export async function listInventory() {
  if (hasLocalInventory()) {
    return [...localInventory().values()].sort((a, b) =>
      a.canonicalName.localeCompare(b.canonicalName),
    );
  }
  return getDb()
    .select({
      id: inventoryItems.id,
      canonicalName: inventoryItems.canonicalName,
      status: inventoryItems.status,
      boughtAt: inventoryItems.boughtAt,
      note: inventoryItems.note,
    })
    .from(inventoryItems)
    .orderBy(inventoryItems.canonicalName);
}

export async function insertInventoryItem(item: Omit<InventoryItem, "id">) {
  if (hasLocalInventory()) {
    const items = localInventory();
    for (const existing of items.values()) {
      if (existing.canonicalName === item.canonicalName) return false;
    }
    const id = randomUUID();
    items.set(id, { ...item, id });
    return true;
  }
  const [created] = await getDb()
    .insert(inventoryItems)
    .values(item)
    .onConflictDoNothing({ target: inventoryItems.canonicalName })
    .returning({ id: inventoryItems.id });
  return !!created;
}

export async function updateInventoryItem(
  id: string,
  changes: Partial<Pick<InventoryItem, "status" | "boughtAt" | "note">>,
) {
  if (hasLocalInventory()) {
    const items = localInventory();
    const item = items.get(id);
    if (!item) throw new MenuInputError("这项食材已被删除，请刷新库存。");
    items.set(id, { ...item, ...changes });
    return;
  }
  const [updated] = await getDb()
    .update(inventoryItems)
    .set(changes)
    .where(eq(inventoryItems.id, id))
    .returning({ id: inventoryItems.id });
  if (!updated) throw new MenuInputError("这项食材已被删除，请刷新库存。");
}

export async function removeInventoryItem(id: string) {
  if (hasLocalInventory()) {
    localInventory().delete(id);
    return;
  }
  await getDb().delete(inventoryItems).where(eq(inventoryItems.id, id));
}

export async function removeInventoryItemsByName(names: string[]) {
  if (hasLocalInventory()) {
    const items = localInventory();
    for (const [id, item] of items) {
      if (names.includes(item.canonicalName)) items.delete(id);
    }
    return;
  }
  await getDb()
    .delete(inventoryItems)
    .where(inArray(inventoryItems.canonicalName, names));
}
