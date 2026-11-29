import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { e2eCredentials, login } from "./credentials";
import { dataAction, expect, test } from "./fixtures";

const credentials = e2eCredentials();

function row(page: Page, name: string) {
  return page.locator("[data-inventory-item]").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });
}

async function submit(page: Page, click: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/inventory" &&
        response.request().method() === "POST" &&
        !!response.request().headers()["next-action"],
    ),
    click(),
  ]);
  expect(response.status()).toBe(200);
}

test.describe("fridge inventory", () => {
  test.skip(!credentials, "E2E_USERNAME and E2E_PASSWORD are not set");

  test("redirects logged-out visitors back to inventory after login", async ({
    page,
  }) => {
    await page.goto("/inventory");
    await expect(page).toHaveURL(/\/login\?/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/inventory");
  });

  test("opens inventory from the main nav and supports manual inventory management", async ({
    page,
    dataRequest,
  }) => {
    const suffix = `(e2e:${process.env.E2E_RUN_ID}:${randomBytes(8).toString("hex")})`;
    const spinach = `菠菜 ${suffix}`;
    const pantry = `鸡精 ${suffix}`;
    try {
      await login(page, credentials!.username, credentials!.password);
      await page
        .getByRole("navigation", { name: "主菜单" })
        .getByRole("link", { name: "库存" })
        .click();
      await expect(page).toHaveURL(/\/inventory$/);
      await expect(
        page
          .getByRole("navigation", { name: "主菜单" })
          .getByRole("link", { name: "库存" }),
      ).toHaveAttribute("aria-current", "page");

      const fallback = page.getByText("手动补充（兜底）", { exact: true });
      const add = page.getByRole("form", { name: "添加食材" });
      await expect(add).toBeHidden();
      await expect(
        page.getByRole("button", { name: /扫小票|拍食材/ }),
      ).toHaveCount(0);

      const ready = page.getByRole("region", { name: "马上能吃" });
      const cookable = page.getByRole("region", { name: "需要烹饪的推荐菜" });
      const sync = page.getByRole("button", { name: "从 Notion 同步库存" });
      await sync.click();
      await expect(
        page.getByRole("status").filter({ hasText: "库存同步" }),
      ).toHaveText(/库存同步 .* PT，新增 1，更新 2，标记没了 0/);
      await fallback.click();
      for (const name of [spinach, pantry]) {
        await add.getByLabel("食材名称").fill(name);
        await add.getByLabel("库存状态").selectOption("in_stock");
        if (name === spinach)
          await add.getByLabel("食用方式").selectOption("leftover");
        await add.getByLabel("购买日期").fill("2020-01-01");
        await add.getByLabel("备注").fill("放在上层");
        await submit(page, () =>
          add.getByRole("button", { name: "＋添加" }).click(),
        );
        await expect(row(page, name)).toContainText("放在上层");
      }

      const leftover = ready.getByRole("listitem").filter({ hasText: spinach });
      await expect(leftover.getByText("剩饭剩菜")).toBeVisible();
      await expect(leftover.getByText("该先用")).toBeVisible();
      await expect(ready.getByText(pantry, { exact: true })).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: /扫小票|拍食材/ }),
      ).toHaveCount(0);

      await add.getByLabel("食材名称").fill(`  ${spinach}  `);
      await submit(page, () =>
        add.getByRole("button", { name: "＋添加" }).click(),
      );
      await expect(add.getByRole("alert")).toHaveText("库存里已经有同名食材。");
      await expect(row(page, spinach)).toHaveCount(1);

      const item = row(page, spinach);
      await expect(item.getByText("该先用")).toBeVisible();
      await expect(row(page, pantry).getByText("该先用")).toHaveCount(0);

      for (const viewport of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
        { width: 3440, height: 1440 },
      ]) {
        await page.setViewportSize(viewport);
        await expect(item).toBeVisible();
        await expect(ready).toBeVisible();
        await expect(cookable).toBeVisible();
        await expect(sync).toBeVisible();
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(
          overflow,
          `horizontal overflow at ${viewport.width}`,
        ).toBeLessThanOrEqual(1);
      }

      await submit(page, () =>
        item.getByRole("button", { name: "快没了", exact: true }).click(),
      );
      await expect(
        item.getByRole("button", { name: "快没了", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(leftover.getByText("快没了")).toBeVisible();
      await submit(page, () =>
        item.getByRole("button", { name: "没了", exact: true }).click(),
      );
      const usedUp = page
        .locator("details")
        .filter({ has: page.locator("summary", { hasText: "已用完" }) });
      const usedUpSummary = usedUp.locator("summary", { hasText: "已用完" });
      await expect(
        usedUp.locator("[data-inventory-item]").filter({ hasText: spinach }),
      ).toHaveCount(1);
      await expect(item).toBeHidden();
      await expect(leftover).toHaveCount(0);
      await usedUpSummary.click();
      await expect(item).toBeVisible();
      await submit(page, () =>
        item.getByRole("button", { name: "有", exact: true }).click(),
      );
      await expect(
        item.getByRole("button", { name: "有", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(
        usedUp.locator("[data-inventory-item]").filter({ hasText: spinach }),
      ).toHaveCount(0);

      await item.getByText("编辑", { exact: true }).click();
      await item.getByLabel("购买日期").fill("2020-01-02");
      await item.getByLabel("备注").fill("移到下层");
      await submit(page, () =>
        item.getByRole("button", { name: "保存" }).click(),
      );
      await expect(item.getByText("2020-01-02", { exact: true })).toBeVisible();
      await expect(item.getByText("移到下层", { exact: true })).toBeVisible();
      await submit(page, () =>
        item.getByRole("button", { name: "删除" }).click(),
      );
      await expect(item).toHaveCount(0);

      const pantryItem = row(page, pantry);
      await submit(page, () =>
        pantryItem.getByRole("button", { name: "没了", exact: true }).click(),
      );
      await expect(
        usedUp.locator("[data-inventory-item]").filter({ hasText: pantry }),
      ).toHaveCount(1);
      if (!(await pantryItem.isVisible())) await usedUpSummary.click();
      await submit(page, () =>
        pantryItem.getByRole("button", { name: "删除" }).click(),
      );
      await expect(pantryItem).toHaveCount(0);
    } finally {
      const cleanup = await dataAction(dataRequest, "cleanup-inventory", {
        names: [spinach, pantry],
      });
      expect(cleanup.status(), "inventory cleanup status").toBe(200);
    }
  });
});
