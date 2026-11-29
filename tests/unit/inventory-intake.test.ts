import { describe, expect, it } from "vitest";
import {
  normalizeIntakeRawText,
  voiceIntakeRows,
  type IntakeNames,
} from "@/lib/inventory-intake";
import { geminiConfig, parseScanRows } from "@/lib/inventory-scan";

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

  it("sanitizes Gemini JSON and uses saved aliases before model suggestions", () => {
    const items = [
      ...[
        "",
        " ",
        "鸡\u0000蛋",
        "肉".repeat(201),
        "VISA **** 4242",
        "4111 1111 1111 1111",
        "会员号 A001",
        "415-555-0123",
        "电话 12345",
        "地址 鱼街 2 号",
        "$12.99",
        "纸巾",
      ].map((rawText) => ({
        rawText,
        isFood: true,
      })),
      { rawText: "厕纸", isFood: false },
      { rawText: " KS  ORG SPINACH ", canonicalName: "生菜", isFood: true },
      { rawText: "酸奶", canonicalName: "电话 12345", isFood: true },
    ];
    const result = JSON.stringify({ transactionDate: "2026-02-21", items });
    expect(parseScanRows(result, "receipt", names, now)).toEqual([
      {
        rawText: "KS ORG SPINACH",
        canonicalName: "菠菜",
        status: "in_stock",
        boughtAt: "2026-02-21",
        note: "",
      },
      {
        rawText: "酸奶",
        canonicalName: "",
        status: "in_stock",
        boughtAt: "2026-02-21",
        note: "",
      },
    ]);
    expect(parseScanRows(result, "ingredients", names, now)[0].boughtAt).toBe(
      "2026-11-28",
    );
    expect(
      parseScanRows(
        result.replace("2026-02-21", "2026-02-30"),
        "receipt",
        names,
        now,
      )[0].boughtAt,
    ).toBe("2026-11-28");
    expect(() => parseScanRows("not JSON", "receipt", names)).toThrow();
  });

  it("treats a blank key as unconfigured and defaults to Gemini 2.5 Flash", () => {
    expect(geminiConfig({})).toEqual({ key: "", model: "gemini-2.5-flash" });
    expect(
      geminiConfig({ GEMINI_API_KEY: "  ", GEMINI_MODEL: " gemini-test " }),
    ).toEqual({ key: "", model: "gemini-test" });
  });
});
