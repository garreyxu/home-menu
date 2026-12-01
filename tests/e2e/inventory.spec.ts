import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { e2eCredentials, login } from "./credentials";
import { inventoryChip, inventoryDetails } from "./inventory-helpers";
import { dataAction, expect, test } from "./fixtures";

const credentials = e2eCredentials();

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
      const sync = page.getByRole("button", { name: "从 Notion 同步库存" });
      await sync.click();
      await expect(
        page.getByRole("status").filter({ hasText: "库存同步" }),
      ).toHaveText(/库存同步 .* PT，新增 1，更新 2，标记没了 0/);
      await fallback.click();
      const item = inventoryDetails(page, spinach);
      const chip = inventoryChip(page, spinach);
      for (const name of [spinach, pantry]) {
        await add.getByLabel("名称", { exact: true }).fill(name);
        await add.getByLabel("日期", { exact: true }).fill("2020-01-01");
        await submit(page, () =>
          add.getByRole("button", { name: "＋添加" }).click(),
        );
        const added = inventoryDetails(page, name);
        await inventoryChip(page, name).click();
        await expect(added).toContainText("需烹饪");
        await expect(
          added.getByRole("button", { name: "有", exact: true }),
        ).toBeDisabled();
        if (name === spinach) {
          await added.getByText("编辑", { exact: true }).click();
          await added.getByLabel("食用方式").selectOption("leftover");
          await submit(page, () =>
            added.getByRole("button", { name: "保存" }).click(),
          );
          await expect(added).toBeHidden();
        } else {
          await added.getByRole("button", { name: "关闭" }).click();
        }
      }

      const leftover = ready.getByRole("button", {
        name: `${spinach}，该先用`,
        exact: true,
      });
      await expect(
        ready.getByRole("heading", { name: "剩饭剩菜" }),
      ).toBeVisible();
      await expect(leftover.getByTitle("该先用")).toHaveText("先");
      await expect(chip).toHaveCount(1);
      await expect(
        page.locator("#inventory-stock").getByText(spinach, { exact: true }),
      ).toHaveCount(0);
      await leftover.click();
      await expect(item.getByText("该先用")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(ready.getByText(pantry, { exact: true })).toHaveCount(0);

      for (const viewport of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
        { width: 3440, height: 1440 },
      ]) {
        await page.setViewportSize(viewport);
        await expect(leftover).toBeVisible();
        await expect(
          page.locator("#inventory-stock").getByText(pantry, { exact: true }),
        ).toBeVisible();
        await expect(page.getByText("需要烹饪的推荐菜")).toHaveCount(0);
        await expect(page.locator("#inventory-recommendations")).toHaveCount(0);
        await expect(page.locator("#weekly-recommendations")).toHaveCount(0);
        await expect(
          page.getByText("库存里能做的就这些了，补点食材再来"),
        ).toHaveCount(0);
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
            ),
          )
          .toBeLessThanOrEqual(0);
      }

      await add.getByLabel("名称", { exact: true }).fill(`  ${spinach}  `);
      await submit(page, () =>
        add.getByRole("button", { name: "＋添加" }).click(),
      );
      await expect(add.getByRole("alert")).toHaveText("库存里已经有同名食材。");
      await expect(chip).toHaveCount(1);
      await chip.click();
      await expect(item.getByText("该先用")).toBeVisible();
      await submit(page, () =>
        item.getByRole("button", { name: "快没了", exact: true }).click(),
      );
      await expect(chip.locator("[data-low-stock]")).toHaveCount(1);
      const lowLeftover = ready.getByRole("button", {
        name: `${spinach}，快没了，该先用`,
        exact: true,
      });
      await expect(lowLeftover.locator("[data-low-stock]")).toBeVisible();
      await expect(lowLeftover.getByTitle("该先用")).toBeVisible();
      await submit(page, () =>
        item.getByRole("button", { name: "没了", exact: true }).click(),
      );
      await expect(chip).toHaveCount(0);
      await expect(ready.getByText(spinach, { exact: true })).toHaveCount(0);
      const usedUp = page
        .locator("details")
        .filter({
          has: page.locator("summary", { hasText: "已用完" }),
        })
        .filter({ hasNot: page.locator("summary", { hasText: "手动补充" }) });
      await usedUp.locator("summary").click();
      await usedUp.getByRole("button", { name: spinach, exact: true }).click();
      await submit(page, () =>
        item.getByRole("button", { name: "有", exact: true }).click(),
      );
      await expect(chip).toBeVisible();
      await expect(item).toBeHidden();
      await expect(usedUp.getByText(spinach, { exact: true })).toHaveCount(0);

      await chip.click();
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
      await expect(chip).toHaveCount(0);
    } finally {
      const cleanup = await dataAction(dataRequest, "cleanup-inventory", {
        names: [spinach, pantry],
      });
      expect(cleanup.status(), "inventory cleanup status").toBe(200);
    }
  });

  test("groups inventory in Notion order and supports leftover overrides", async ({
    page,
    dataRequest,
  }) => {
    const viewports = [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
      { width: 3440, height: 1440 },
    ];
    const categories = [
      "蔬菜",
      "肉蛋",
      "海鲜",
      "速食/熟食",
      "水果/零食",
      "奶制品",
      "主食/干货",
      "调料",
      "其他",
    ];
    const names: string[] = [];

    try {
      await page.setViewportSize(viewports[0]);
      await login(page, credentials!.username, credentials!.password);
      await page.goto("/inventory");
      await page.getByText("手动补充（兜底）", { exact: true }).click();
      const add = page.getByRole("form", { name: "添加食材" });
      const nameField = add.getByLabel("名称", { exact: true });
      const toggle = add.getByRole("checkbox", { name: "剩菜" });
      const stock = page.locator("#inventory-stock");
      const leftovers = page
        .getByRole("region", { name: "马上能吃" })
        .getByRole("region", { name: "剩饭剩菜" });

      async function addItem(name: string, leftover: boolean) {
        await expect(toggle).toBeChecked({ checked: leftover });
        names.push(name);
        await submit(page, () =>
          add.getByRole("button", { name: "＋添加" }).click(),
        );
        await expect(nameField).toHaveValue("");
        await expect(toggle).not.toBeChecked();
      }

      const suffix = () =>
        `(e2e:${process.env.E2E_RUN_ID}:${randomBytes(8).toString("hex")})`;
      for (const base of [
        "未知食材",
        "酱油",
        "大米",
        "牛奶",
        "苹果",
        "肉包",
        "虾",
        "菠菜",
      ]) {
        const name = `${base} ${suffix()}`;
        await nameField.fill(name);
        await addItem(name, false);
      }

      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        const leftover = `in-n-out leftover ${suffix()}`;
        await nameField.fill(leftover);
        await addItem(leftover, true);
        await expect(
          leftovers.getByText(leftover, { exact: true }),
        ).toBeVisible();

        const ribs = `牛肋排 ${suffix()}`;
        await nameField.fill(ribs);
        await addItem(ribs, false);
        await expect(
          stock
            .getByRole("region", { name: "肉蛋" })
            .getByText(ribs, { exact: true }),
        ).toBeVisible();

        await expect(stock.getByRole("heading")).toHaveText(categories);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(viewport.width);
      }

      const optedOut = `in-n-out leftover ${suffix()}`;
      await nameField.fill(optedOut);
      await toggle.uncheck();
      await nameField.fill("牛肋排");
      await nameField.fill(optedOut);
      await addItem(optedOut, false);
      await expect(stock.getByText(optedOut, { exact: true })).toBeVisible();
      await expect(leftovers.getByText(optedOut, { exact: true })).toHaveCount(
        0,
      );

      const optedIn = `牛肋排 ${suffix()}`;
      await nameField.fill(optedIn);
      await toggle.check();
      await nameField.fill("in-n-out leftover");
      await nameField.fill(optedIn);
      await addItem(optedIn, true);
      await expect(leftovers.getByText(optedIn, { exact: true })).toBeVisible();
    } finally {
      for (let index = 0; index < names.length; index += 2) {
        const cleanup = await dataAction(dataRequest, "cleanup-inventory", {
          names: names.slice(index, index + 2),
        });
        expect(cleanup.status(), "inventory cleanup status").toBe(200);
      }
    }
  });

  test("shows ready-to-eat stock once and opens its details across viewport sizes", async ({
    page,
    dataRequest,
  }) => {
    const name = `肉包 (e2e:${process.env.E2E_RUN_ID}:${randomBytes(8).toString("hex")})`;
    try {
      await login(page, credentials!.username, credentials!.password);
      await page.goto("/inventory");
      const fallback = page.getByText("手动补充（兜底）", { exact: true });
      await fallback.click();
      const add = page.getByRole("form", { name: "添加食材" });
      const nameField = add.getByLabel("名称", { exact: true });
      await nameField.fill(name);
      await submit(page, () =>
        add.getByRole("button", { name: "＋添加" }).click(),
      );
      await expect(nameField).toHaveValue("");
      const chip = inventoryChip(page, name);
      await expect(chip).toBeVisible();
      await chip.click();
      const details = inventoryDetails(page, name);
      await details.getByText("编辑", { exact: true }).click();
      await details.getByLabel("食用方式").selectOption("ready");
      await submit(page, () =>
        details.getByRole("button", { name: "保存" }).click(),
      );
      await expect(details).toBeHidden();
      await fallback.click();

      const ready = page.getByRole("region", { name: "马上能吃" });
      const instant = ready.getByRole("region", {
        name: "即食/速食",
        exact: true,
      });
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
        { width: 3440, height: 1440 },
      ]) {
        await page.setViewportSize(viewport);
        await expect(
          instant.getByRole("heading", { name: "即食/速食", exact: true }),
        ).toBeVisible();
        await expect(instant.getByText(name, { exact: true })).toBeVisible();
        await expect(page.getByText(name, { exact: true })).toHaveCount(1);
        await chip.click();
        await expect(details).toContainText("即食/速食");
        await details.getByRole("button", { name: "关闭" }).click();
        await expect(details).toBeHidden();
        await expect(
          ready.getByText("冰箱里暂时没有即食或剩菜。", { exact: true }),
        ).toHaveCount(0);
        await expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
          )
          .toBeLessThanOrEqual(0);
      }
      await chip.click();
      await submit(page, () =>
        details.getByRole("button", { name: "删除" }).click(),
      );
      await expect(chip).toHaveCount(0);
    } finally {
      const cleanup = await dataAction(dataRequest, "cleanup-inventory", {
        names: [name],
      });
      expect(cleanup.status(), "inventory cleanup status").toBe(200);
    }
  });

  test("shows compact stock and opens chip details at phone and desktop widths", async ({
    page,
    dataRequest,
  }) => {
    const suffix = `(e2e:${process.env.E2E_RUN_ID}:${randomBytes(8).toString("hex")})`;
    const low = `菠菜 ${suffix}`;
    const out = `鸡精 ${suffix}`;
    const fresh = `菠菜 (e2e:${process.env.E2E_RUN_ID}:${randomBytes(8).toString("hex")})`;
    try {
      await login(page, credentials!.username, credentials!.password);
      await page.goto("/inventory");
      const fallback = page.getByText("手动补充（兜底）", { exact: true });
      await fallback.click();
      const add = page.getByRole("form", { name: "添加食材" });
      for (const [name, status, boughtAt] of [
        [low, "low", "2020-01-01"],
        [out, "out", "2026-11-29"],
        [fresh, "in_stock", ""],
      ]) {
        await add.getByLabel("名称", { exact: true }).fill(name);
        await add.getByLabel("日期", { exact: true }).fill(boughtAt);
        await submit(page, () =>
          add.getByRole("button", { name: "＋添加" }).click(),
        );
        await expect(add.getByLabel("名称", { exact: true })).toHaveValue("");
        await inventoryChip(page, name).click();
        const details = inventoryDetails(page, name);
        await details.getByText("编辑", { exact: true }).click();
        await details.getByLabel("食用方式").selectOption("leftover");
        await details.getByLabel("备注").fill("放在上层");
        await submit(page, () =>
          details.getByRole("button", { name: "保存" }).click(),
        );
        await expect(details).toBeHidden();
        if (status !== "in_stock") {
          await inventoryChip(page, name).click();
          await submit(page, () =>
            details
              .getByRole("button", {
                name: status === "low" ? "快没了" : "没了",
                exact: true,
              })
              .click(),
          );
          if (status !== "out")
            await details.getByRole("button", { name: "关闭" }).click();
        }
        await expect(details).toHaveCount(0);
      }
      await fallback.click();

      const chip = inventoryChip(page, low);
      const details = inventoryDetails(page, low);
      const ready = page.getByRole("region", { name: "马上能吃" });
      const useFirstChip = ready.getByRole("button", {
        name: `${low}，快没了，该先用`,
        exact: true,
      });
      const freshChip = ready.getByRole("button", { name: fresh, exact: true });
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
        { width: 3440, height: 1440 },
      ]) {
        await page.setViewportSize(viewport);
        await expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
          )
          .toBeLessThanOrEqual(0);
        await expect(useFirstChip.getByTitle("该先用")).toBeVisible();
        await expect(freshChip).toBeVisible();
        await expect(freshChip.getByTitle("该先用")).toHaveCount(0);
        await expect(page.getByText(out, { exact: true })).toHaveCount(0);
        await expect(chip.locator("[data-low-stock]")).toBeVisible();
        await expect(chip).toHaveAttribute("title", "快没了");
        await expect(details).toHaveCount(0);
        await chip.click();
        await expect(details.getByText("放在上层")).toBeVisible();
        await expect(details.getByText("2020-01-01")).toBeVisible();
        await expect(details.getByText("最近更新")).toBeVisible();
        await expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
          )
          .toBeLessThanOrEqual(0);
        if (viewport.width === 390) {
          const panel = (await details.boundingBox())!;
          expect(panel.y + panel.height).toBeCloseTo(viewport.height, 0);
        }
        await page.keyboard.press("Escape");
        await expect(details).toHaveCount(0);
        await expect(chip).toBeFocused();
      }
      for (const key of ["Enter", "Space"]) {
        await chip.press(key);
        await expect(details).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(details).toHaveCount(0);
      }
    } finally {
      for (const names of [[low, out], [fresh]]) {
        const cleanup = await dataAction(dataRequest, "cleanup-inventory", {
          names,
        });
        expect(cleanup.status(), "inventory cleanup status").toBe(200);
      }
    }
  });
});
