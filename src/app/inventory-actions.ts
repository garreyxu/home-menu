"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireSession } from "@/lib/auth/require-session";
import {
  parseInventoryDetails,
  parseInventoryItem,
  parseInventoryStatus,
} from "@/lib/inventory-input";
import { getDb } from "@/server/db";
import { inventoryItems } from "@/server/db/schema";
import { MenuInputError } from "@/server/week";

async function mutate(write: () => Promise<void>) {
  await requireSession();
  try {
    await write();
    revalidatePath("/inventory");
    return { ok: true } as const;
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof MenuInputError)
      return { ok: false, error: error.message } as const;
    console.error("[inventory] Could not update inventory.");
    return { ok: false, error: "库存没能更新，请再试一次。" } as const;
  }
}

function itemById(id: unknown) {
  if (
    typeof id !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
  ) {
    throw new MenuInputError("找不到这项食材。");
  }
  return eq(inventoryItems.id, id);
}

export async function addInventoryItem(form: FormData) {
  return mutate(async () => {
    const item = parseInventoryItem({
      name: form.get("name"),
      status: form.get("status"),
      boughtAt: form.get("boughtAt") ?? undefined,
      note: form.get("note"),
    });
    const [created] = await getDb()
      .insert(inventoryItems)
      .values(item)
      .onConflictDoNothing({ target: inventoryItems.canonicalName })
      .returning({ id: inventoryItems.id });
    if (!created) throw new MenuInputError("库存里已经有同名食材。");
  });
}

export async function changeInventoryStatus(id: string, value: unknown) {
  return mutate(async () => {
    const status = parseInventoryStatus(value);
    const [updated] = await getDb()
      .update(inventoryItems)
      .set({ status })
      .where(itemById(id))
      .returning({ id: inventoryItems.id });
    if (!updated) throw new MenuInputError("这项食材已被删除，请刷新库存。");
  });
}

export async function editInventoryItem(id: string, form: FormData) {
  return mutate(async () => {
    const details = parseInventoryDetails({
      boughtAt: form.get("boughtAt"),
      note: form.get("note"),
    });
    const [updated] = await getDb()
      .update(inventoryItems)
      .set(details)
      .where(itemById(id))
      .returning({ id: inventoryItems.id });
    if (!updated) throw new MenuInputError("这项食材已被删除，请刷新库存。");
  });
}

export async function deleteInventoryItem(id: string) {
  return mutate(async () => {
    await getDb().delete(inventoryItems).where(itemById(id));
  });
}
