import "server-only";

import { getDb } from "@/server/db";
import { inventoryItems } from "@/server/db/schema";

export function listInventory() {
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

export type InventoryItem = Awaited<ReturnType<typeof listInventory>>[number];
