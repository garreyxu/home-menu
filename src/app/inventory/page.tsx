import type { Metadata } from "next";
import { EmptyMenu } from "@/components/empty-menu";
import { SceneHeader } from "@/components/scene-header";
import { StampButton } from "@/components/stamp-button";
import { requireSession } from "@/lib/auth/require-session";
import { isInStock, rankCookable } from "@/lib/inventory-matching";
import {
  listInventoryDishes,
  weeklyRecommendationCatalog,
} from "@/server/inventory-catalog";
import { loadWeekMenu } from "@/server/week-menu";
import { firstQueryValue } from "@/lib/category-filter";
import { recommendationPool } from "@/lib/menu-recommendations";
import { WeeklyRecommendations } from "./weekly-recommendations";
import { InventoryRecommendations } from "./inventory-recommendations";
import {
  groupInventory,
  INVENTORY_EAT_TYPE_LABELS,
  isReadyToEat,
} from "@/lib/inventory";
import { shouldUseFirst } from "@/lib/inventory-freshness";
import { siteName } from "@/lib/site";
import { listIngredientAliases, listInventory } from "@/server/inventory";
import { pacificDateIso } from "@/server/week";
import { e2eEnabled } from "@/lib/e2e-guard";
import { inventoryNotionConfigured } from "@/server/notion/config";
import { InventorySyncControl } from "./inventory-sync-control";
import { InventoryIntake } from "./inventory-intake";
import { AddInventoryForm, InventoryRow } from "./inventory-forms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `冰箱库存 · ${siteName}`,
  description: "家里共用的食材库存。",
};

export default async function InventoryPage({
  searchParams,
}: PageProps<"/inventory">) {
  await requireSession();
  const [items, aliases] = await Promise.all([
    listInventory(),
    listIngredientAliases(),
  ]);
  const today = pacificDateIso(new Date());
  const hasStock = items.some(isInStock);
  const weekParam = firstQueryValue((await searchParams).week);
  const [catalog, week] = hasStock
    ? await Promise.all([listInventoryDishes(), loadWeekMenu(weekParam)])
    : [[], null];
  const matches = rankCookable(catalog, items, today);
  const ready = items.filter(isReadyToEat);
  const { groups, out } = groupInventory(items);

  return (
    <div className="overflow-x-clip">
      <SceneHeader
        current="inventory"
        actions={
          <form action="/logout" method="post">
            <StampButton type="submit" tone="outline">
              退出
            </StampButton>
          </form>
        }
      />
      <main className="mx-auto w-full space-y-6 px-4 pt-2 pb-12 min-[1440px]:px-8 min-[2560px]:px-12">
        <h2 className="section-title font-brush text-sumi">冰箱库存</h2>
        {inventoryNotionConfigured() || e2eEnabled(process.env) ? (
          <InventorySyncControl />
        ) : (
          <p className="text-sm text-sumi-soft">尚未配置 Notion 库存同步。</p>
        )}

        <section
          id="ready-to-eat"
          aria-labelledby="ready-to-eat-heading"
          className="frame-panel frame-panel-a space-y-3 bg-paper p-4"
        >
          <h3
            id="ready-to-eat-heading"
            className="section-title font-brush text-sumi"
          >
            马上能吃
          </h3>
          {ready.length ? (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-3">
              {ready.map((item) => (
                <li
                  key={item.id}
                  className="min-w-0 space-y-2 border-t border-rule pt-2"
                >
                  <p className="break-all font-bold text-sumi">
                    {item.canonicalName}
                  </p>
                  <div className="flex flex-wrap gap-2 text-xs font-bold">
                    <span className="frame-tag frame-tag-a px-2 py-1 text-ai">
                      {INVENTORY_EAT_TYPE_LABELS[item.eatType]}
                    </span>
                    {item.status === "low" && (
                      <span className="px-2 py-1 text-sumi-soft">快没了</span>
                    )}
                    {shouldUseFirst(item, today) && (
                      <span className="px-2 py-1 text-shu">该先用</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-sumi-soft">冰箱里暂时没有即食或剩菜。</p>
          )}
        </section>

        <details className="space-y-3 border-y border-rule py-3">
          <summary className="focus-ring min-h-11 w-fit cursor-pointer py-2 font-bold text-ai">
            手动补充（兜底）
          </summary>
          <p className="text-sm text-sumi-soft">
            日常录入请用 Grok Bot 库存助手写入 Notion 库存库，再点「从 Notion
            同步库存」。
          </p>
          <InventoryIntake
            aliases={aliases}
            canonicalNames={items.map((item) => item.canonicalName)}
          />
          <AddInventoryForm today={today} />
        </details>

        {items.length === 0 && <EmptyMenu message="冰箱库存还没记上食材。" />}
        {groups.map(({ group, items }) => (
          <section key={group} aria-labelledby={`inventory-${group}`}>
            <h3
              id={`inventory-${group}`}
              className="section-title mb-2 font-brush text-sumi"
            >
              {group}
            </h3>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4">
              {items.map((item) => (
                <InventoryRow
                  key={item.id}
                  item={item}
                  useFirst={shouldUseFirst(item, today)}
                />
              ))}
            </ul>
          </section>
        ))}
        {out.length > 0 && (
          <details className="frame-panel frame-panel-a bg-paper p-4">
            <summary className="focus-ring section-title min-h-11 cursor-pointer font-brush text-sumi">
              已用完{" "}
              <span className="font-sans text-sm text-sumi-soft">
                （{out.length}）
              </span>
            </summary>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4">
              {out.map((item) => (
                <InventoryRow key={item.id} item={item} useFirst={false} />
              ))}
            </ul>
          </details>
        )}
        {week && (
          <WeeklyRecommendations
            key={week.weekStart}
            pool={recommendationPool(
              e2eEnabled(process.env)
                ? weeklyRecommendationCatalog(catalog, week.weekStart)
                : catalog,
              items,
              today,
              week,
            )}
            week={week}
          />
        )}
        <section
          id="inventory-recommendations"
          aria-labelledby="inventory-recommendations-heading"
          className="space-y-2"
        >
          <h3
            id="inventory-recommendations-heading"
            className="section-title font-brush text-sumi"
          >
            需要烹饪的推荐菜
          </h3>
          {week && matches.length > 0 ? (
            <InventoryRecommendations matches={matches} week={week} />
          ) : (
            <p className="text-sm text-sumi-soft">
              {hasStock
                ? "暂时没有能做或只差一两样的菜。"
                : "记上手头还有的食材，就能按库存找菜。"}
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
