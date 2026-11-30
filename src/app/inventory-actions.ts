"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireSession } from "@/lib/auth/require-session";
import {
  parseInventoryDetails,
  parseInventoryEatType,
  parseInventoryItem,
  parseInventoryStatus,
} from "@/lib/inventory-input";
import {
  insertInventoryItem,
  removeInventoryItem,
  updateInventoryItem,
} from "@/server/inventory";
import { classifyInventoryName } from "@/lib/inventory-categories";
import { isLeftoverName } from "@/lib/inventory";
import { MenuInputError } from "@/server/week";

async function mutate(write: () => Promise<void>) {
  await requireSession();
  try {
    await write();
    revalidatePath("/inventory");
    revalidatePath("/");
    return { ok: true } as const;
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof MenuInputError)
      return { ok: false, error: error.message } as const;
    console.error("[inventory] Could not update inventory.");
    return { ok: false, error: "库存没能更新，请再试一次。" } as const;
  }
}

function parseItemId(id: unknown) {
  if (
    typeof id !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
  ) {
    throw new MenuInputError("找不到这项食材。");
  }
  return id.toLowerCase();
}

export async function addInventoryItem(form: FormData) {
  return mutate(async () => {
    const item = parseInventoryItem({
      name: form.get("name"),
      status: "in_stock",
      boughtAt: form.get("boughtAt") ?? undefined,
      note: "",
    });
    if (
      !(await insertInventoryItem({
        ...item,
        eatType: form.has("eatType")
          ? parseInventoryEatType(form.get("eatType"))
          : isLeftoverName(item.canonicalName)
            ? "leftover"
            : "cook",
        category: classifyInventoryName(item.canonicalName),
      }))
    )
      throw new MenuInputError("库存里已经有同名食材。");
  });
}

export async function changeInventoryStatus(id: string, value: unknown) {
  return mutate(async () => {
    const status = parseInventoryStatus(value);
    await updateInventoryItem(parseItemId(id), { status });
  });
}

export async function editInventoryItem(id: string, form: FormData) {
  return mutate(async () => {
    const details = parseInventoryDetails({
      boughtAt: form.get("boughtAt"),
      note: form.get("note"),
    });
    await updateInventoryItem(parseItemId(id), {
      ...details,
      ...(form.has("eatType")
        ? { eatType: parseInventoryEatType(form.get("eatType")) }
        : {}),
    });
  });
}

export async function deleteInventoryItem(id: string) {
  return mutate(async () => {
    await removeInventoryItem(parseItemId(id));
  });
}
