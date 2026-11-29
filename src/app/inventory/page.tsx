import type { Metadata } from "next";
import { EmptyMenu } from "@/components/empty-menu";
import { SceneHeader } from "@/components/scene-header";
import { StampButton } from "@/components/stamp-button";
import { requireSession } from "@/lib/auth/require-session";
import { isInStock, rankCookable } from "@/lib/inventory-matching";
import { listInventoryDishes } from "@/server/inventory-catalog";
import { loadWeekMenu } from "@/server/week-menu";
import { firstQueryValue } from "@/lib/category-filter";
import { recommendationPool } from "@/lib/menu-recommendations";
import { WeeklyRecommendations } from "./weekly-recommendations";
import { InventoryRecommendations } from "./inventory-recommendations";
import { groupInventory } from "@/lib/inventory";
import { shouldUseFirst } from "@/lib/inventory-freshness";
import { siteName } from "@/lib/site";
import { listIngredientAliases, listInventory } from "@/server/inventory";
import { pacificDateIso } from "@/server/week";
import { e2eEnabled } from "@/lib/e2e-guard";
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
        <InventoryIntake
          scanConfigured={
            Boolean(process.env.GEMINI_API_KEY?.trim()) ||
            e2eEnabled(process.env)
          }
          aliases={aliases}
          canonicalNames={items.map((item) => item.canonicalName)}
        />
        <AddInventoryForm today={today} />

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
            pool={recommendationPool(catalog, items, today, week)}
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
            现在能做啥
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
