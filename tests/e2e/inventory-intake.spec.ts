import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { e2eCredentials, login } from "./credentials";
import { inventoryChip } from "./inventory-helpers";
import { dataAction, expect, test } from "./fixtures";

const credentials = e2eCredentials();

async function openInventory(page: Page) {
  await login(page, credentials!.username, credentials!.password);
  await page.goto("/inventory");
  await page.getByText("手动补充（兜底）", { exact: true }).click();
  return page.getByRole("form", { name: "添加食材" });
}

test.describe("fridge inventory intake", () => {
  test.skip(!credentials, "E2E_USERNAME and E2E_PASSWORD are not set");

  test("fills the add form through the microphone without submitting", async ({
    page,
    world,
    dataRequest,
  }) => {
    const item = `鲜牛奶 (e2e:${world.runId}:${randomBytes(8).toString("hex")})`;
    try {
      await page.addInitScript((transcript) => {
        Object.defineProperty(window, "SpeechRecognition", {
          configurable: true,
          value: class {
            lang = "";
            onresult?: (event: { results: { transcript: string }[][] }) => void;
            onend?: () => void;
            start() {
              window.addEventListener(
                "test-speech-result",
                () => {
                  if (this.lang === "zh-CN")
                    this.onresult?.({ results: [[{ transcript }]] });
                  this.onend?.();
                },
                { once: true },
              );
            }
            abort() {}
          },
        });
      }, item);
      const form = await openInventory(page);
      const name = form.getByLabel("名称", { exact: true });
      const date = form.getByLabel("日期", { exact: true });
      const mic = form.getByRole("button", { name: "语音输入", exact: true });
      const leftover = form.getByRole("checkbox", { name: "剩菜" });
      await expect(form.locator("input, select, textarea")).toHaveCount(3);
      await expect(leftover).not.toBeChecked();
      await expect(name).toHaveAttribute("required", "");
      await expect(date).toHaveAttribute("type", "date");
      await expect(date).toHaveValue(
        new Intl.DateTimeFormat("sv-SE", {
          timeZone: "America/Los_Angeles",
        }).format(new Date()),
      );
      await expect(page.getByRole("region", { name: "快速入库" })).toHaveCount(
        0,
      );
      await expect(
        name.locator("..").getByRole("button", { name: "语音输入" }),
      ).toBeVisible();
      for (const [width, height] of [
        [390, 844],
        [1440, 900],
        [3440, 1440],
      ]) {
        await page.setViewportSize({ width, height });
        const field = (await name.boundingBox())!;
        const icon = (await mic.boundingBox())!;
        expect(icon.x).toBeGreaterThan(field.x);
        expect(icon.x + icon.width).toBeLessThanOrEqual(field.x + field.width);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
        ).toBeLessThanOrEqual(0);
      }
      await mic.click();
      const stop = form.getByRole("button", { name: "停止语音输入" });
      await expect(stop).toHaveAttribute("aria-pressed", "true");
      await stop.click();
      await expect(mic).toHaveAttribute("aria-pressed", "false");
      await mic.click();
      await page.evaluate(() =>
        window.dispatchEvent(new Event("test-speech-result")),
      );
      await expect(name).toHaveValue(item);
      await expect(leftover).not.toBeChecked();
      await expect(inventoryChip(page, item)).toHaveCount(0);
      await form.getByRole("button", { name: "＋添加" }).click();
      await expect(inventoryChip(page, item)).toBeVisible();
      await expect(name).toHaveValue("");
    } finally {
      const cleanup = await dataAction(
        dataRequest,
        "cleanup-inventory-intake",
        {
          names: [item],
          rawTexts: [item],
        },
      );
      expect(cleanup.status()).toBe(200);
    }
  });

  test("hides the microphone when Web Speech is unavailable", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
        Object.defineProperty(window, name, {
          configurable: true,
          value: undefined,
        });
      }
    });
    const form = await openInventory(page);
    await expect(form.getByRole("button", { name: "语音输入" })).toHaveCount(0);
    await expect(form.getByLabel("名称", { exact: true })).toBeEnabled();
  });
});
