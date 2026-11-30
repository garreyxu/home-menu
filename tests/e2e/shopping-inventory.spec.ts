import { e2eCredentials, login } from "./credentials";
import { inventoryChip, inventoryDetails } from "./inventory-helpers";
import { dataAction, expect, persistMenuAction, test } from "./fixtures";
import { openShoppingList } from "./shopping-list-helpers";

test("shopping sinks stock and purchased items, and resets weekly overrides", async ({
  page,
  dataRequest,
  world,
}) => {
  test.setTimeout(120_000);
  const { username, password } = e2eCredentials()!;
  const week = world.weeks[0];
  const tag = `[e2e:${world.runId}:${week}]`;
  const spinach = `菠菜 ${tag}`;
  const egg = `鸡蛋 ${tag}`;
  const tomato = `番茄 ${tag}`;
  const row = (name: string) =>
    page.locator(".shopping-row").filter({
      has: page.getByText(name, { exact: true }),
    });
  const purchased = page.locator(".shopping-purchased");
  try {
    const seed = await dataAction(dataRequest, "seed-shopping-inventory", {
      week,
    });
    expect(seed.status(), "shopping fixture seed").toBe(200);
    await login(page, username, password);
    await page.goto("/inventory");
    await page.getByText("手动补充（兜底）", { exact: true }).click();
    const add = page.getByRole("form", { name: "添加食材" });
    for (const [name, status] of [
      [spinach, "in_stock"],
      [egg, "low"],
    ]) {
      await add.getByLabel("名称", { exact: true }).fill(name);
      await add.getByRole("button", { name: "＋添加" }).click();
      await expect(inventoryChip(page, name)).toBeVisible();
      if (status === "low") {
        await inventoryChip(page, name).click();
        const details = inventoryDetails(page, name);
        await details
          .getByRole("button", { name: "快没了", exact: true })
          .click();
        await expect(
          inventoryChip(page, name).locator("[data-low-stock]"),
        ).toBeVisible();
        await details.getByRole("button", { name: "关闭" }).click();
      }
    }

    await page.goto(`/?week=${week}`);
    let list = await openShoppingList(page);
    const stock = row(spinach).getByRole("checkbox");
    const low = row(egg).getByRole("checkbox");
    const manual = row(tomato).getByRole("checkbox");
    const stockBadge = row(spinach).getByText("库存已有", { exact: true });
    const lowBadge = row(egg).getByText("库存快没了", { exact: true });
    const purchasedTitle = purchased.getByRole("heading");
    await expect(stock).toBeChecked();
    await expect(stockBadge).toBeVisible();
    await expect(low).not.toBeChecked();
    await expect(lowBadge).toBeVisible();
    await expect(purchasedTitle).toHaveText("已购 / 已有（1）");
    await expect(list.getByText("已买 1 / 3", { exact: true })).toBeVisible();

    await persistMenuAction(page, () => manual.check());
    await expect(purchasedTitle).toHaveText("已购 / 已有（2）");
    await expect(purchased.getByText(tomato, { exact: true })).toBeVisible();
    await persistMenuAction(page, () => manual.uncheck());
    await expect(purchased.getByText(tomato, { exact: true })).toHaveCount(0);
    await expect(manual).not.toBeChecked();

    // Each viewport opens the sheet from its own week board.
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
      [3440, 1440],
    ]) {
      await list.getByRole("button", { name: "关闭买菜单" }).click();
      await page.setViewportSize({ width, height });
      list = await openShoppingList(page);
      await expect(stockBadge).toBeVisible();
      await expect(lowBadge).toBeVisible();
      await expect(purchasedTitle).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        await list
          .locator(".shopping-scroll")
          .evaluate((node) => node.scrollWidth - node.clientWidth),
      ).toBeLessThanOrEqual(1);
    }

    await persistMenuAction(page, () => stock.uncheck());
    await expect(purchased).toHaveCount(0);
    await expect(stockBadge).toHaveCount(0);
    await page.reload();
    list = await openShoppingList(page);
    await expect(stock).not.toBeChecked();
    await expect(stockBadge).toHaveCount(0);
    await expect(lowBadge).toBeVisible();

    await persistMenuAction(page, () => stock.check());
    await expect(stock).toBeChecked();
    await expect(stockBadge).toHaveCount(0);
    await persistMenuAction(page, () => low.check());
    await expect(lowBadge).toHaveCount(0);
    await expect(purchasedTitle).toHaveText("已购 / 已有（2）");
    await persistMenuAction(page, () => stock.uncheck());
    await list.getByRole("button", { name: "清空勾选", exact: true }).click();
    await persistMenuAction(page, () =>
      list.getByRole("button", { name: "确认清空" }).click(),
    );
    await expect(stock).toBeChecked();
    await expect(stockBadge).toBeVisible();
    await expect(low).not.toBeChecked();
    await expect(lowBadge).toBeVisible();

    await page.goto("/inventory");
    for (const name of [spinach, egg]) {
      await inventoryChip(page, name).click();
      await inventoryDetails(page, name)
        .getByRole("button", { name: "删除" })
        .click();
      await expect(inventoryChip(page, name)).toHaveCount(0);
    }
  } finally {
    const cleanup = await dataAction(
      dataRequest,
      "cleanup-shopping-inventory",
      { week },
    );
    expect(cleanup.status(), "shopping fixture cleanup").toBe(200);
  }
});
