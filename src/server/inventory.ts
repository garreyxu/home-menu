import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { ingredientAliases, inventoryItems } from "@/server/db/schema";
import { inventoryCategory } from "@/lib/inventory";
import { normalizeNotionId } from "@/server/notion/ids";
import { MenuInputError } from "@/server/week";

import {
  normalizeIntakeRawText,
  type IngredientAlias,
} from "@/lib/inventory-intake";

export type InventoryItem = Pick<
  typeof inventoryItems.$inferSelect,
  | "id"
  | "canonicalName"
  | "status"
  | "boughtAt"
  | "note"
  | "eatType"
  | "notionPageId"
  | "category"
  | "updatedAt"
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
    return [...localInventory().values()]
      .map((item) => ({
        ...item,
        eatType: item.eatType ?? ("cook" as const),
        notionPageId: item.notionPageId ?? null,
        category: item.category ?? null,
        updatedAt: item.updatedAt ?? null,
      }))
      .sort((a, b) => a.canonicalName.localeCompare(b.canonicalName));
  }
  return getDb()
    .select({
      id: inventoryItems.id,
      canonicalName: inventoryItems.canonicalName,
      status: inventoryItems.status,
      boughtAt: inventoryItems.boughtAt,
      note: inventoryItems.note,
      eatType: inventoryItems.eatType,
      notionPageId: inventoryItems.notionPageId,
      category: inventoryItems.category,
      updatedAt: inventoryItems.updatedAt,
    })
    .from(inventoryItems)
    .orderBy(inventoryItems.canonicalName);
}

type InventoryInput = Omit<
  InventoryItem,
  "id" | "eatType" | "notionPageId" | "category" | "updatedAt"
> &
  Partial<Pick<InventoryItem, "eatType" | "notionPageId" | "category">>;

export async function insertInventoryItem(input: InventoryInput) {
  const item = {
    ...input,
    eatType: input.eatType ?? ("cook" as const),
    notionPageId: input.notionPageId
      ? normalizeNotionId(input.notionPageId)
      : null,
    category: inventoryCategory(input.category),
  };
  if (hasLocalInventory()) {
    const items = localInventory();
    for (const existing of items.values()) {
      if (
        existing.canonicalName === item.canonicalName ||
        (item.notionPageId && item.notionPageId === existing.notionPageId)
      )
        return false;
    }
    const id = randomUUID();
    items.set(id, { ...item, id, updatedAt: new Date() });
    return true;
  }
  const [created] = await getDb()
    .insert(inventoryItems)
    .values(item)
    .onConflictDoNothing()
    .returning({ id: inventoryItems.id });
  return !!created;
}

export async function updateInventoryItem(
  id: string,
  changes: Partial<
    Pick<InventoryItem, "status" | "boughtAt" | "note" | "eatType">
  >,
) {
  if (hasLocalInventory()) {
    const items = localInventory();
    const item = items.get(id);
    if (!item) throw new MenuInputError("这项食材已被删除，请刷新库存。");
    items.set(id, { ...item, ...changes, updatedAt: new Date() });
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

function localAliases() {
  const scope = globalThis as typeof globalThis & {
    __homeMenuLocalAliases?: Map<string, IngredientAlias>;
  };
  return (scope.__homeMenuLocalAliases ??= new Map<string, IngredientAlias>());
}

export async function listIngredientAliases(): Promise<IngredientAlias[]> {
  if (hasLocalInventory()) return [...localAliases().values()];
  return getDb()
    .select({
      rawText: ingredientAliases.rawText,
      canonicalName: ingredientAliases.canonicalName,
      source: ingredientAliases.source,
    })
    .from(ingredientAliases)
    .orderBy(ingredientAliases.rawText);
}

function aliasUpsert(db: ReturnType<typeof getDb>, aliases: IngredientAlias[]) {
  return db
    .insert(ingredientAliases)
    .values(aliases)
    .onConflictDoUpdate({
      target: ingredientAliases.rawText,
      set: {
        canonicalName: sql`excluded.canonical_name`,
        source: sql`excluded.source`,
        updatedAt: sql`now()`,
      },
      setWhere: sql`excluded.source = 'user' or ${ingredientAliases.source} = 'model'`,
    });
}

function saveLocalAlias(alias: IngredientAlias) {
  const map = localAliases();
  if (alias.source === "user" || map.get(alias.rawText)?.source !== "user")
    map.set(alias.rawText, alias);
}

export async function upsertIngredientAlias(alias: IngredientAlias) {
  const normalized = {
    ...alias,
    rawText: normalizeIntakeRawText(alias.rawText),
  };
  if (hasLocalInventory()) saveLocalAlias(normalized);
  else await aliasUpsert(getDb(), [normalized]);
}

export async function deleteIngredientAliases(
  rawTexts: string[],
  canonicalNames?: string[],
) {
  if (hasLocalInventory()) {
    const map = localAliases();
    for (const rawText of rawTexts) {
      const alias = map.get(rawText);
      if (
        alias &&
        (!canonicalNames || canonicalNames.includes(alias.canonicalName))
      )
        map.delete(rawText);
    }
    return;
  }
  await getDb()
    .delete(ingredientAliases)
    .where(
      and(
        inArray(ingredientAliases.rawText, rawTexts),
        canonicalNames
          ? inArray(ingredientAliases.canonicalName, canonicalNames)
          : undefined,
      ),
    );
}

export async function upsertConfirmedInventory(
  rows: (Pick<
    InventoryItem,
    "canonicalName" | "status" | "boughtAt" | "note"
  > & { rawText: string })[],
) {
  const items = new Map<
    string,
    Pick<InventoryItem, "canonicalName" | "status" | "boughtAt" | "note">
  >();
  const aliases = new Map<string, IngredientAlias>();
  for (const { rawText, ...item } of rows) {
    items.set(item.canonicalName, item);
    aliases.set(rawText, {
      rawText,
      canonicalName: item.canonicalName,
      source: "user",
    });
  }

  if (hasLocalInventory()) {
    const inventory = localInventory();
    const ids = new Map(
      [...inventory.values()].map(({ id, canonicalName }) => [
        canonicalName,
        id,
      ]),
    );
    for (const item of items.values()) {
      const id = ids.get(item.canonicalName) ?? randomUUID();
      const previous = inventory.get(id);
      inventory.set(id, {
        ...item,
        id,
        eatType: previous?.eatType ?? "cook",
        notionPageId: previous?.notionPageId ?? null,
        category: previous?.category ?? null,
        updatedAt: new Date(),
      });
    }
    for (const alias of aliases.values()) saveLocalAlias(alias);
    return;
  }

  const db = getDb();
  // Neon HTTP batches execute in one transaction.
  await db.batch([
    db
      .insert(inventoryItems)
      .values([...items.values()])
      .onConflictDoUpdate({
        target: inventoryItems.canonicalName,
        set: {
          status: sql`excluded.status`,
          boughtAt: sql`excluded.bought_at`,
          note: sql`excluded.note`,
          updatedAt: sql`now()`,
        },
      }),
    aliasUpsert(db, [...aliases.values()]),
  ]);
}
