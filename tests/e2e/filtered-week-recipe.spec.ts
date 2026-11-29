import { e2eCredentials, login } from "./credentials";
import {
  cleanupWorldAfterEach,
  expect,
  persistMenuAction,
  test,
} from "./fixtures";
import { slotButton } from "./slots";

const credentials = e2eCredentials();
test.skip(!credentials, "E2E_USERNAME and E2E_PASSWORD are not set");
test.use({ hasTouch: false, viewport: { width: 1440, height: 1000 } });
cleanupWorldAfterEach();

test("an illustrated week dish keeps its recipe hero after filtering the wall", async ({
  page,
  world,
}) => {
  await login(page, credentials!.username, credentials!.password);
  await page.goto(`/?week=${world.weeks[0]}`);

  const row = page
    .locator(".dish-grid > li")
    .filter({
      has: page.locator(".dish-card img.dish-art"),
    })
    .first();
  test.skip((await row.count()) === 0, "No illustrated cards on this wall");
  const name = await row.getByRole("heading", { level: 3 }).innerText();
  const category = await row.getAttribute("data-category");
  const otherCategory = world.dishes.find(
    (dish) => dish.category !== category,
  )!.category;

  const slot = page.locator('aside.week-panel [data-slot="1:lunch"]');
  await row.getByRole("button", { name: /^(＋添加|已加 \d+ 次)$/ }).click();
  await persistMenuAction(page, () => slotButton(slot, "周一午餐").click());
  const chip = slot.locator(".week-dish-name");
  await expect(chip).toHaveText(name);

  const filter = page
    .locator('nav[aria-label="菜品分类"]')
    .getByRole("link", { name: otherCategory, exact: true });
  await filter.click();
  await expect(filter).toHaveAttribute("aria-current", "page");
  await expect(row).toHaveCount(0);

  await chip.click();
  const dialog = page.locator(".recipe-panel");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(name);
  const hero = dialog.locator(".recipe-art img.recipe-header-image");
  await expect(hero).toBeVisible();
  await expect(hero).toHaveAttribute("src", /^\/illustrations\/.+/);
  await expect
    .poll(() => hero.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(dialog.locator(".recipe-art-fallback")).toHaveCount(0);
});
