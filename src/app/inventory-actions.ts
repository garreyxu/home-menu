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
  upsertConfirmedInventory,
} from "@/server/inventory";
import {
  isIntakeName,
  MAX_REVIEW_ROWS,
  normalizeIntakeRawText,
  type IntakeRow,
} from "@/lib/inventory-intake";
import { ingredientGroup } from "@/lib/ingredient-groups";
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
        eatType: "cook",
        category: ingredientGroup(item.canonicalName),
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

export async function confirmInventoryIntake(rows: IntakeRow[]) {
  return mutate(async () => {
    if (!Array.isArray(rows) || !rows.length || rows.length > MAX_REVIEW_ROWS)
      throw new MenuInputError("请检查校对列表中的食材数量。");
    const items = rows.map((row) => {
      if (!isIntakeName(row?.rawText))
        throw new MenuInputError("请填写有效的原始品名，最多 200 个字符。");
      if (row.status !== "in_stock" && row.status !== "low")
        throw new MenuInputError("请选择有效的库存状态。");
      return {
        ...parseInventoryItem({
          name: row.canonicalName,
          status: row.status,
          boughtAt: row.boughtAt,
          note: row.note,
        }),
        rawText: normalizeIntakeRawText(row.rawText),
      };
    });
    await upsertConfirmedInventory(items);
  });
}
