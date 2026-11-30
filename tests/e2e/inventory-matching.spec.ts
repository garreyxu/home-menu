import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { e2eCredentials, login } from "./credentials";
import { dataAction, expect, test } from "./fixtures";

const credentials = e2eCredentials();
const viewports = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
  { width: 3440, height: 1440 },
];

async function checkOverflow(page: Page) {
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
        {
          message: `horizontal overflow at ${viewport.width} on ${page.url()}`,
        },
      )
      .toBeLessThanOrEqual(1);
  }
}

test.describe("fridge recommendations", () => {
  test.skip(!credentials, "E2E_USERNAME and E2E_PASSWORD are not set");

  test("recommends dishes and updates recommendations when their stock is removed", async ({
    page,
    dataRequest,
  }) => {
    const suffix = `[e2e:${process.env.E2E_RUN_ID}:${randomBytes(8).toString("hex")}]`;
    const spinach = `菠菜 ${suffix}`;
    const names = [spinach, `鸡蛋 ${suffix}`];
    const affordance = page.getByRole("link", { name: /冰箱能做/ });
    const inventoryItems = page.locator("[data-inventory-item]");
    const fixtureRow = inventoryItems.filter({
      has: page.getByRole("heading", { name: spinach, exact: true }),
    });

    try {
      const seed = await dataAction(dataRequest, "seed-inventory-matching", {
        names,
      });
      expect(seed.status(), "inventory matching fixture seed").toBe(200);
      await login(page, credentials!.username, credentials!.password);
      await page.goto("/inventory");

      const fallback = page.getByText("手动补充（兜底）", { exact: true });
      await fallback.click();
      const add = page.getByRole("form", { name: "添加食材" });
      await add.getByLabel("食材名称").fill(spinach);
      await add.getByLabel("库存状态").selectOption("in_stock");
      await add.getByLabel("购买日期").fill("2020-01-01");
      await add.getByRole("button", { name: "＋添加" }).click();
      await expect(fixtureRow).toBeVisible();

      const recommendations = page.getByRole("region", {
        name: "需要烹饪的推荐菜",
      });
      const stirFry = recommendations.getByRole("listitem").filter({
        has: page.getByRole("heading", { name: `炒${spinach}`, exact: true }),
      });
      const almost = recommendations.getByRole("listitem").filter({
        has: page.getByRole("heading", { name: `汤 ${spinach}`, exact: true }),
      });
      await expect(
        stirFry.getByText("现在能做", { exact: true }),
      ).toBeVisible();
      await expect(
        stirFry.getByText(`该先用 ${spinach}`, { exact: true }),
      ).toBeVisible();
      await expect(
        almost.getByText("差 1–2 样", { exact: true }),
      ).toBeVisible();
      await expect(
        almost.getByText(`还缺 ${names[1]}`, { exact: true }),
      ).toBeVisible();
      await checkOverflow(page);
      await stirFry.getByRole("button", { name: "＋添加" }).click();
      const slotPicker = page.getByRole("dialog", { name: /加到哪一顿/ });
      await expect(slotPicker).toBeVisible();
      await slotPicker.getByRole("button", { name: "取消" }).click();

      await page.goto("/");
      await expect(affordance).toBeVisible();
      await checkOverflow(page);
      await affordance.click();
      await expect(recommendations).toBeVisible();

      if (!(await add.isVisible())) await fallback.click();

      // Keep the recommendation list active even after the spinach is removed.
      await add.getByLabel("食材名称").fill(names[1]);
      await add.getByLabel("库存状态").selectOption("in_stock");
      await add.getByRole("button", { name: "＋添加" }).click();
      await expect(
        inventoryItems.getByRole("heading", { name: names[1], exact: true }),
      ).toBeVisible();

      await fixtureRow.getByRole("button", { name: "删除" }).click();
      await expect(fixtureRow).toHaveCount(0);
      await expect(
        stirFry.getByText("差 1–2 样", { exact: true }),
      ).toBeVisible();
      await expect(
        stirFry.getByText(`还缺 ${spinach}`, { exact: true }),
      ).toBeVisible();
    } finally {
      const cleanup = await dataAction(
        dataRequest,
        "cleanup-inventory-matching",
        { names },
      );
      expect(cleanup.status(), "inventory matching fixture cleanup").toBe(200);
    }
  });
});
