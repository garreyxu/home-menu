import { slotButton } from "./slots";
import {
  cleanupWorldAfterEach,
  expect,
  persistMenuAction,
  test,
} from "./fixtures";
import { e2eCredentials, login } from "./credentials";

const credentials = e2eCredentials();
test.skip(!credentials, "E2E credentials are not set");
cleanupWorldAfterEach();

test.describe("desktop recipes", () => {
  test.use({ hasTouch: false, viewport: { width: 1440, height: 1000 } });

  test("mouse click opens a dish, drag moves it, and remove deletes it", async ({
    page,
    world,
  }) => {
    test.setTimeout(90_000);
    const dish = world.dishes.find((entry) => entry.hasRecipe)!;
    const { name } = dish;
    await login(page, credentials!.username, credentials!.password);
    await page.goto(
      `/?week=${world.weeks[0]}&category=${encodeURIComponent(dish.category)}`,
    );

    const board = page.locator("aside.week-panel");
    const source = board.locator('[data-slot="1:lunch"]');
    const target = board.locator('[data-slot="1:dinner"]');
    const chip = board.locator(".week-chip").filter({
      has: page.locator(".week-dish-name", { hasText: name }),
    });
    const dialog = page.locator(".recipe-panel");

    const card = page.locator(".dish-card").filter({
      has: page.getByRole("heading", { name, level: 3, exact: true }),
    });
    await card.getByRole("button", { name: /^(＋添加|已加 \d+ 次)$/ }).click();
    await persistMenuAction(page, () => slotButton(source, "周一午餐").click());
    await expect(chip).toHaveCount(1);
    await chip.locator(".week-dish-name").click();
    await expect(dialog).toHaveAccessibleName(name);
    await expect(dialog.getByRole("button", { name: "移到…" })).toBeVisible();
    await dialog.getByRole("button", { name: "关闭", exact: true }).click();

    const from = (await chip.boundingBox())!;
    const to = (await target.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
      steps: 12,
    });
    await expect(target.locator(".move-hint")).toBeVisible();
    await persistMenuAction(page, () => page.mouse.up());
    await expect(target).toContainText(name);
    await expect(source).not.toContainText(name);
    await expect(dialog).toHaveCount(0);

    await persistMenuAction(page, () => chip.locator(".week-remove").click());
    await expect(chip).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
  });
});
