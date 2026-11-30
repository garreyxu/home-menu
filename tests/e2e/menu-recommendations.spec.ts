import { randomBytes } from "node:crypto";
import { e2eCredentials, login } from "./credentials";
import { inventoryChip, inventoryDetails } from "./inventory-helpers";
import {
  dataAction,
  expect,
  persistMenuAction,
  test,
  waitForMenuActions,
} from "./fixtures";

const credentials = e2eCredentials();
test.skip(!credentials, "E2E_USERNAME and E2E_PASSWORD are not set");
test.setTimeout(90_000);

test("hides the week-board trigger when there is no stock", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, credentials!.username, credentials!.password);
  await page.goto("/inventory");
  // Preview stock is shared with the household and other specs.
  test.skip(
    (await page.locator("section [data-inventory-item]").count()) > 0,
    "Shared inventory already has stock",
  );
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "周菜单推荐", exact: true }),
  ).toHaveCount(0);
});

test("swaps recommendations, fills open main meals and fits three viewports", async ({
  page,
  world,
  dataRequest,
}) => {
  const week = world.weeks[0];
  const stock = `菠菜 [e2e:${world.runId}:${randomBytes(8).toString("hex")}]`;
  const names = [stock];
  const set = page.getByRole("region", { name: "周菜单推荐", exact: true });
  const cards = set.getByRole("listitem");
  const headings = cards.getByRole("heading");
  const board = page.getByRole("region", { name: "一周菜单" });
  const chip = inventoryChip(page, stock);
  const details = inventoryDetails(page, stock);
  const spinachCard = cards
    .filter({
      has: page.getByText(`先用：${stock}`, { exact: true }),
    })
    .first();
  const swapBatch = set.getByRole("button", { name: "换一批" });

  try {
    expect(
      (
        await dataAction(dataRequest, "seed-weekly-recommendations", {
          week,
          names,
        })
      ).status(),
    ).toBe(200);
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, credentials!.username, credentials!.password);
    await page.goto(`/inventory?week=${week}`);
    await page.getByText("手动补充（兜底）", { exact: true }).click();
    const form = page.getByRole("form", { name: "添加食材" });
    await form.getByLabel("名称", { exact: true }).fill(stock);
    await form.getByLabel("日期", { exact: true }).fill("2020-01-01");
    await form.getByRole("button", { name: "＋添加" }).click();
    await chip.click();
    await expect(details.getByText("该先用", { exact: true })).toBeVisible();

    await page.goto(`/?week=${week}`);
    await board.getByRole("link", { name: "周菜单推荐", exact: true }).click();
    await expect(page).toHaveURL(
      `/inventory?week=${week}#weekly-recommendations`,
    );
    await expect(cards).toHaveCount(4);

    await expect(spinachCard).toBeVisible();

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
      { width: 3440, height: 1440 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(
        spinachCard.getByText("库存已有 1 样", { exact: true }),
      ).toBeVisible();
      await expect(
        spinachCard.getByText("还差 1 样", { exact: true }),
      ).toBeVisible();
      await expect
        .poll(
          () =>
            page.evaluate(
              () =>
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
            ),
          { message: `horizontal overflow at ${viewport.width}` },
        )
        .toBeLessThanOrEqual(1);
    }

    const initial = await headings.allTextContents();
    await cards.first().getByRole("button", { name: "换一道" }).click();
    await expect(headings.first()).not.toHaveText(initial[0]);
    const singleSwap = await headings.allTextContents();
    expect(singleSwap.slice(1)).toEqual(initial.slice(1));

    await swapBatch.click();
    await expect(headings.first()).not.toHaveText(singleSwap[0]);
    const rotated = await headings.allTextContents();
    expect(rotated.every((name) => !singleSwap.includes(name))).toBe(true);

    await persistMenuAction(page, () =>
      cards.first().getByRole("button", { name: "加入周菜单" }).click(),
    );
    await expect(set.getByRole("status")).toContainText("已加到 周日午餐");
    await expect(
      cards.getByRole("heading", { name: rotated[0], exact: true }),
    ).toHaveCount(0);
    const batch = await headings.allTextContents();
    await persistMenuAction(page, () =>
      set.getByRole("button", { name: "全部加入" }).click(),
    );
    await expect(set.getByRole("status")).toContainText(
      "已加到 周日晚餐、周一午餐、周一晚餐、周二午餐",
    );
    await waitForMenuActions(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/?week=${week}`);
    for (const name of [rotated[0], ...batch]) {
      await expect(
        board.locator("[data-item-id]").filter({ hasText: name }),
      ).toHaveCount(1);
    }

    await page.goto(`/inventory?week=${week}`);
    await chip.click();
    await details.getByRole("button", { name: "删除" }).click();
    await expect(chip).toHaveCount(0);
  } finally {
    try {
      await waitForMenuActions(page);
    } finally {
      try {
        expect(
          (
            await dataAction(dataRequest, "cleanup", { weeks: world.weeks })
          ).status(),
        ).toBe(200);
      } finally {
        expect(
          (
            await dataAction(dataRequest, "cleanup-weekly-recommendations", {
              week,
              names,
            })
          ).status(),
        ).toBe(200);
      }
    }
  }
});

test("leaves recommendations empty when stock runs out and reports unavailable swaps", async ({
  page,
  world,
  dataRequest,
}) => {
  const week = world.weeks[0];
  const stock = `菠菜 [e2e:${world.runId}:${randomBytes(8).toString("hex")}]`;
  const names = [stock];
  const region = page.getByRole("region", { name: "周菜单推荐", exact: true });
  const cooking = page.getByRole("region", { name: "需要烹饪的推荐菜" });
  const cookingCards = cooking.getByRole("listitem");
  const short = "库存里能做的就这些了，补点食材再来";

  try {
    expect(
      (
        await dataAction(dataRequest, "seed-weekly-recommendations", {
          week,
          names,
          short: true,
        })
      ).status(),
    ).toBe(200);
    await login(page, credentials!.username, credentials!.password);
    await page.goto(`/inventory?week=${week}`);
    await expect(region).toHaveText(short);
    await expect(cooking).toHaveText(short);
    await expect(cooking.getByRole("heading")).toHaveCount(0);
    await page.getByText("手动补充（兜底）", { exact: true }).click();
    const form = page.getByRole("form", { name: "添加食材" });
    await form.getByLabel("名称", { exact: true }).fill(stock);
    await form.getByRole("button", { name: "＋添加" }).click();

    const cards = region.getByRole("listitem");
    await expect(cards.getByRole("heading")).toHaveText([`推荐1 ${stock}`]);
    await expect(cookingCards.getByRole("heading")).toHaveText([
      `推荐1 ${stock}`,
    ]);
    await expect(cooking.getByText(short, { exact: true })).toBeVisible();
    await expect(region.getByText(short, { exact: true })).toBeVisible();
    for (const action of ["换一道", "换一批"]) {
      await region.getByRole("button", { name: action }).click();
      await expect(region.getByRole("status")).toHaveText(
        "没有别的能用库存做的菜了",
      );
      await expect(cards.getByRole("heading")).toHaveText([`推荐1 ${stock}`]);
    }
    await inventoryChip(page, stock).click();
    await inventoryDetails(page, stock)
      .getByRole("button", { name: "没了", exact: true })
      .click();
    await expect(cards).toHaveCount(0);
    await expect(cookingCards).toHaveCount(0);
    await expect(cooking).toHaveText(short);
    await expect(cooking.getByRole("heading")).toHaveCount(0);
    await expect(region).toHaveText(short);
  } finally {
    expect(
      (
        await dataAction(dataRequest, "cleanup-weekly-recommendations", {
          week,
          names,
        })
      ).status(),
    ).toBe(200);
  }
});
