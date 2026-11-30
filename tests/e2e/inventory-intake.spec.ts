import { randomBytes } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { e2eCredentials, login } from "./credentials";
import { dataAction, expect, test, waitForMenuActions } from "./fixtures";

const credentials = e2eCredentials();
function scope() {
  return `e2e:${process.env.E2E_RUN_ID}:${randomBytes(8).toString("hex")}`;
}

const reviewRows = (page: Page) => page.locator("[data-intake-row]");
const inventoryRow = (page: Page, name: string) =>
  page.locator("[data-inventory-item]").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });

async function openInventory(page: Page) {
  await login(page, credentials!.username, credentials!.password);
  await page.goto("/inventory");
  await page.getByText("手动补充（兜底）", { exact: true }).click();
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
      page.getByText("浏览器不支持语音输入，请改用手录。"),
    ).toBeVisible();
    await expect(
      page.getByRole("form", { name: "添加食材" }).getByLabel("食材名称"),
    ).toBeEnabled();
  });
});
