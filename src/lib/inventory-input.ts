import { MenuInputError, pacificDateIso } from "@/server/week";
import {
  INVENTORY_EAT_TYPES,
  INVENTORY_STATUSES,
  MAX_INVENTORY_NAME,
  MAX_INVENTORY_NOTE,
} from "./inventory";

export function parseInventoryStatus(value: unknown) {
  const status = INVENTORY_STATUSES.find((status) => status === value);
  if (!status) throw new MenuInputError("请选择有效的库存状态。");
  return status;
}

export function parseInventoryEatType(value: unknown) {
  if (value == null || value === "") return "cook";
  const eatType = INVENTORY_EAT_TYPES.find((type) => type === value);
  if (!eatType) throw new MenuInputError("请选择有效的食用方式。");
  return eatType;
}

export function parseInventoryDetails(input: {
  boughtAt: unknown;
  note?: unknown;
}) {
  const { boughtAt, note } = input;
  if (boughtAt !== null && boughtAt !== "") {
    if (
      typeof boughtAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(boughtAt) ||
      boughtAt.startsWith("0000-")
    ) {
      throw new MenuInputError("请填写有效的购买日期。");
    }
    const date = new Date(boughtAt);
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== boughtAt
    ) {
      throw new MenuInputError("请填写有效的购买日期。");
    }
  }
  if (
    note != null &&
    (typeof note !== "string" ||
      note.length > MAX_INVENTORY_NOTE ||
      note.includes("\0"))
  ) {
    throw new MenuInputError("请填写有效的备注，最多 500 个字符。");
  }
  return { boughtAt: boughtAt || null, note: note?.trim() || null };
}

export function parseInventoryItem(
  input: { name: unknown; status: unknown; boughtAt?: unknown; note?: unknown },
  now = new Date(),
) {
  const name = typeof input.name === "string" ? input.name : "";
  const canonicalName = name.trim();
  if (
    !canonicalName ||
    canonicalName.length > MAX_INVENTORY_NAME ||
    /\p{Cc}/u.test(name)
  ) {
    throw new MenuInputError("请填写有效的食材名称，最多 200 个字符。");
  }
  return {
    canonicalName,
    status: parseInventoryStatus(input.status),
    ...parseInventoryDetails({
      boughtAt:
        input.boughtAt === undefined ? pacificDateIso(now) : input.boughtAt,
      note: input.note,
    }),
  };
}
