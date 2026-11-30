import type { Page } from "@playwright/test";

export function inventoryChip(page: Page, name: string) {
  return page
    .locator(":is(#inventory-stock, #ready-to-eat) [data-inventory-item]")
    .filter({
      has: page.getByText(name, { exact: true }),
    });
}

export function inventoryDetails(page: Page, name: string) {
  return page.getByRole("dialog", { name, exact: true });
}
