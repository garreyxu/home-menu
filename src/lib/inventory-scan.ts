import { pacificDateIso } from "@/server/week";
import { parseInventoryDetails } from "./inventory-input";
import {
  intakeNameResolver,
  isIntakeName,
  MAX_SCAN_ROWS,
  normalizeIntakeRawText,
  type IntakeNames,
  type IntakeRow,
  type ScanMode,
} from "./inventory-intake";

export function geminiConfig(env: {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}) {
  return {
    key: env.GEMINI_API_KEY?.trim() || "",
    model: env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  };
}

function isFoodText(value: unknown): value is string {
  if (!isIntakeName(value)) return false;
  // Reject numeric lines, payment and receipt metadata even if marked as food.
  return (
    /\p{L}/u.test(value) &&
    !/(?:\d[\s().+*xX-]*){7,}|[*xX]{2,}\s*\d{4}|会员|卡号|银行卡|电话|地址|收银|小计|合计|找零|税额|价格|纸巾|洗洁精|洗衣液|购物袋|\b(?:card|visa|mastercard|payment|auth(?:orization)?|member(?:ship)?|loyalty|phone|tel|address|subtotal|total|tax|change|cashier|price|paper towels?|detergent|dish soap|shopping bags?)\b/iu.test(
      value,
    )
  );
}

export function parseScanRows(
  text: string,
  mode: ScanMode,
  names: IntakeNames,
  now = new Date(),
  mockSuffix = "",
): IntakeRow[] {
  const result = JSON.parse(text);
  if (!result || !Array.isArray(result.items))
    throw new Error("Invalid scan response");

  let boughtAt = pacificDateIso(now);
  if (mode === "receipt" && typeof result.transactionDate === "string") {
    try {
      boughtAt =
        parseInventoryDetails({ boughtAt: result.transactionDate }).boughtAt ??
        boughtAt;
    } catch {
      // Invalid or ambiguous dates use today's Pacific date.
    }
  }

  const resolve = intakeNameResolver(names);
  const rows: IntakeRow[] = [];
  for (const item of result.items) {
    if (item?.isFood !== true || !isFoodText(item.rawText)) continue;
    const rawText = normalizeIntakeRawText(item.rawText) + mockSuffix;
    const canonicalName =
      resolve(rawText) ||
      (isFoodText(item.canonicalName)
        ? normalizeIntakeRawText(item.canonicalName)
        : "");
    rows.push({
      rawText,
      canonicalName,
      status: "in_stock",
      boughtAt,
      note: "",
    });
    if (rows.length === MAX_SCAN_ROWS) break;
  }
  return rows;
}
