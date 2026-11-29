import { pacificDateIso } from "@/server/week";
import { MAX_INVENTORY_NAME } from "./inventory";

export const MAX_SCAN_ROWS = 30;
export const MAX_REVIEW_ROWS = 100;
export const MAX_SCAN_BYTES = 8 * 1024 * 1024;
export type ScanMode = "receipt" | "ingredients";

export type IngredientAlias = {
  rawText: string;
  canonicalName: string;
  source: "user" | "model";
};

export type IntakeNames = {
  aliases: readonly IngredientAlias[];
  canonicalNames: readonly string[];
};

export type IntakeRow = {
  rawText: string;
  canonicalName: string;
  status: "in_stock" | "low";
  boughtAt: string;
  note: string;
};

export function normalizeIntakeRawText(text: string) {
  return text.trim().replace(/\s+/gu, " ");
}

export function isIntakeName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= MAX_INVENTORY_NAME &&
    !/\p{Cc}/u.test(value)
  );
}

export function intakeNameResolver({ aliases, canonicalNames }: IntakeNames) {
  const key = (value: string) => normalizeIntakeRawText(value).toLowerCase();
  const byRaw = new Map<string, IngredientAlias>();
  const byName = new Map(canonicalNames.map((name) => [key(name), name]));
  for (const alias of aliases) {
    const rawKey = key(alias.rawText);
    if (!byRaw.has(rawKey) || alias.source === "user") byRaw.set(rawKey, alias);
    byName.set(key(alias.canonicalName), alias.canonicalName);
  }
  return (rawText: string) =>
    byRaw.get(key(rawText))?.canonicalName ?? byName.get(key(rawText)) ?? "";
}

export function voiceIntakeRows(
  transcript: string,
  names: IntakeNames,
  now = new Date(),
): IntakeRow[] {
  const resolve = intakeNameResolver(names);
  const boughtAt = pacificDateIso(now);
  return transcript
    .replace(
      /(^|还有|以及|和|[、,，。；;\s])\s*(?:(?:我(?:们)?)?(?:刚刚?|今天)?买了|(?:我(?:们)?)?(?:家里|冰箱(?:里)?)(?:还)?有)[：:\s]*/gu,
      "$1",
    )
    .split(/(?:还有|以及|和|[、,，。；;\s])+/u)
    .filter(isIntakeName)
    .slice(0, MAX_REVIEW_ROWS)
    .map((rawText) => ({
      rawText,
      canonicalName: resolve(rawText),
      status: "in_stock",
      boughtAt,
      note: "",
    }));
}
