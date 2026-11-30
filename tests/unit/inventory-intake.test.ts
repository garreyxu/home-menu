import { describe, expect, it } from "vitest";
import {
  normalizeIntakeRawText,
  voiceIntakeRows,
  type IntakeNames,
} from "@/lib/inventory-intake";

const names: IntakeNames = {
  canonicalNames: ["牛肉", "鸡蛋", "牛奶"],
  aliases: [
    { rawText: "青菜", canonicalName: "菠菜", source: "user" },
    { rawText: "青菜", canonicalName: "生菜", source: "model" },
    { rawText: "KS ORG SPINACH", canonicalName: "菠菜", source: "user" },
  ],
};
const now = new Date("2026-11-29T04:00:00Z");

describe("inventory intake", () => {
  it("splits Chinese and English delimiters and strips filler prefixes", () => {
    const rows = voiceIntakeRows(
      "买了牛肉、青菜、鸡蛋、牛奶，还有冰箱里有酸奶 和 豆腐以及家里还有苹果,香蕉 梨",
      names,
      now,
    );
    expect(rows.map((row) => row.rawText)).toEqual([
      "牛肉",
      "青菜",
      "鸡蛋",
      "牛奶",
      "酸奶",
      "豆腐",
      "苹果",
      "香蕉",
      "梨",
    ]);
    expect(rows[0]).toMatchObject({
      status: "in_stock",
      boughtAt: "2026-11-28",
    });
    expect(normalizeIntakeRawText("  KS   ORG SPINACH  ")).toBe(
      "KS ORG SPINACH",
    );
  });

  it("prefers a user alias, matches alias targets, and leaves unknown items pending", () => {
    const rows = voiceIntakeRows("青菜、菠菜、酸奶", names, now);
    expect(rows.map((row) => row.canonicalName)).toEqual(["菠菜", "菠菜", ""]);
  });
});
