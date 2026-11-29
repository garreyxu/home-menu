import { randomBytes } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { e2eCredentials, login } from "./credentials";
import { dataAction, expect, test, waitForMenuActions } from "./fixtures";

const credentials = e2eCredentials();
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1sAAAAASUVORK5CYII=",
  "base64",
);

function scope() {
  return `e2e:${process.env.E2E_RUN_ID}:${randomBytes(8).toString("hex")}`;
}

const reviewRows = (page: Page) => page.locator("[data-intake-row]");
const inventoryRow = (page: Page, name: string) =>
  page.locator("[data-inventory-item]").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });

async function scan(page: Page, button: string, marker: string) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: button, exact: true }).click(),
  ]);
  await chooser.setFiles({
    name: `intake-${marker}.png`,
    mimeType: "image/png",
    buffer: png,
  });
}

async function openInventory(page: Page) {
  await login(page, credentials!.username, credentials!.password);
  await page.goto("/inventory");
}

async function cleanupIntake(
  page: Page,
  request: APIRequestContext,
  names: string[],
  rawTexts: string[],
) {
  try {
    await waitForMenuActions(page);
  } finally {
    const cleanup = await dataAction(request, "cleanup-inventory-intake", {
      names,
      rawTexts,
    });
    expect(cleanup.status(), "intake cleanup status").toBe(200);
  }
}

test.describe("fridge inventory intake", () => {
  test.skip(!credentials, "E2E_USERNAME and E2E_PASSWORD are not set");

  test("appends scans, confirms edits and recalls the saved receipt alias", async ({
    page,
    dataRequest,
  }) => {
    const marker = scope();
    const names = [`有机菠菜 (${marker})`, `番茄 (${marker})`];
    const rawTexts = [`KS ORG SPINACH (${marker})`, `西红柿 (${marker})`];
    try {
      await openInventory(page);
      const intake = page.getByRole("region", { name: "快速入库" });
      const rows = reviewRows(page);
      await scan(page, "扫小票", marker);
      await expect(rows).toHaveCount(1);
      await expect(rows.first().getByLabel("食材名称")).toHaveValue("菠菜");
      await expect(rows.first().getByLabel("购买日期")).toHaveValue(
        "2026-01-12",
      );
      await scan(page, "拍食材", marker);
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(1).getByLabel("食材名称")).toHaveValue("番茄");
      await scan(page, "再扫一张", marker);
      await expect(rows).toHaveCount(3);
      await rows.last().getByRole("button", { name: "移除" }).click();
      await expect(rows).toHaveCount(2);

      for (const viewport of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
        { width: 3440, height: 1440 },
      ]) {
        await page.setViewportSize(viewport);
        await expect(
          intake.getByRole("button", { name: "扫小票" }),
        ).toBeVisible();
        await expect(rows.first()).toBeVisible();
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
          `horizontal overflow at ${viewport.width}`,
        ).toBeLessThanOrEqual(1);
      }

      for (const [index, name] of names.entries()) {
        await rows.nth(index).getByLabel("原始品名").fill(rawTexts[index]);
        await rows.nth(index).getByLabel("食材名称").fill(name);
        await expect(inventoryRow(page, name)).toHaveCount(0);
      }
      await rows.first().getByLabel("库存状态").selectOption("low");
      await rows.first().getByLabel("购买日期").fill("2026-01-13");
      await intake.getByRole("button", { name: "确认入库" }).click();
      await expect(rows).toHaveCount(0);
      const spinach = inventoryRow(page, names[0]);
      await expect(
        spinach.getByRole("button", { name: "快没了", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(
        spinach.getByText("2026-01-13", { exact: true }),
      ).toBeVisible();
      await expect(inventoryRow(page, names[1])).toBeVisible();

      await scan(page, "扫小票", marker);
      await expect(rows.first().getByLabel("原始品名")).toHaveValue(
        rawTexts[0],
      );
      await expect(rows.first().getByLabel("食材名称")).toHaveValue(names[0]);
      await scan(page, "再扫一张", marker);
      await expect(rows).toHaveCount(2);
      await rows.first().getByLabel("备注").fill("先扫的记录");
      await rows.last().getByLabel("备注").fill("最后扫的记录");
      await intake.getByRole("button", { name: "确认入库" }).click();
      await expect(rows).toHaveCount(0);
      await expect(spinach).toHaveCount(1);
      await expect(spinach.getByText("最后扫的记录")).toBeVisible();
    } finally {
      await cleanupIntake(page, dataRequest, names, rawTexts);
    }
  });

  test("reviews and saves an item from Web Speech", async ({
    page,
    dataRequest,
  }) => {
    const marker = scope();
    const names = [`鲜牛奶 (${marker})`];
    const rawTexts = [`牛奶 (${marker})`];
    try {
      await page.addInitScript(() => {
        Object.defineProperty(window, "SpeechRecognition", {
          configurable: true,
          value: class {
            lang = "";
            onresult?: (event: { results: { transcript: string }[][] }) => void;
            onend?: () => void;
            start() {
              queueMicrotask(() => {
                if (this.lang === "zh-CN")
                  this.onresult?.({ results: [[{ transcript: "买了牛奶" }]] });
                this.onend?.();
              });
            }
            abort() {}
          },
        });
      });
      await openInventory(page);
      await page.getByRole("button", { name: "语音输入" }).click();
      const row = reviewRows(page).first();
      await expect(row.getByLabel("原始品名")).toHaveValue("牛奶");
      await row.getByLabel("原始品名").fill(rawTexts[0]);
      await row.getByLabel("食材名称").fill(names[0]);
      await page.getByRole("button", { name: "确认入库" }).click();
      await expect(inventoryRow(page, names[0])).toBeVisible();
      await expect(row).toHaveCount(0);
    } finally {
      await cleanupIntake(page, dataRequest, names, rawTexts);
    }
  });

  test("offers fallback when Web Speech is unavailable", async ({ page }) => {
    await page.addInitScript(() => {
      for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
        Object.defineProperty(window, name, {
          configurable: true,
          value: undefined,
        });
      }
    });
    await openInventory(page);
    await expect(page.getByRole("button", { name: "语音输入" })).toBeDisabled();
    await expect(
      page.getByText("浏览器不支持语音输入，请改用拍照或手录。"),
    ).toBeVisible();
    await expect(
      page.getByRole("form", { name: "添加食材" }).getByLabel("食材名称"),
    ).toBeEnabled();
  });
});
