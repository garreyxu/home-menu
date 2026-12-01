import type { Metadata } from "next";
import { MenuPlanner } from "@/components/menu-planner";
import { SceneHeader } from "@/components/scene-header";
import { StampButton } from "@/components/stamp-button";
import { requireSession } from "@/lib/auth/require-session";
import { siteName } from "@/lib/site";
import { firstQueryValue } from "@/lib/category-filter";
import { toHomeWall } from "@/lib/home-wall";
import { illustrationForPage } from "@/server/illustrations";
import { buildDishWall } from "@/server/menu-view";
import { isInStock } from "@/lib/inventory-matching";
import { recommendationPool } from "@/lib/menu-recommendations";
import { e2eEnabled } from "@/lib/e2e-guard";
import { WeeklyRecommendations } from "@/components/weekly-recommendations";
import { listInventory } from "@/server/inventory";
import {
  listInventoryDishes,
  weeklyRecommendationCatalog,
} from "@/server/inventory-catalog";
import { listDishesByCategory } from "@/server/menu";
import { isSundayWeekStart, pacificDateIso, toWeekStart } from "@/server/week";
import { loadWeekMenu } from "@/server/week-menu";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: siteName,
  description: "按分类看家里的菜。",
};

export default async function Home({ searchParams }: PageProps<"/">) {
  await requireSession();

  const params = await searchParams;
  const categoryParam = firstQueryValue(params.category);
  const weekParam = firstQueryValue(params.week);
  const weekQuery =
    weekParam && isSundayWeekStart(weekParam) ? weekParam : null;
  const now = new Date();
  const today = pacificDateIso(now);
  const [catalog, week, inventory] = await Promise.all([
    listDishesByCategory(),
    loadWeekMenu(weekQuery),
    listInventory(),
  ]);
  const hasStock = inventory.some(isInStock);
  const inventoryCatalog = hasStock ? await listInventoryDishes() : [];
  const recommendationCatalog = e2eEnabled(process.env)
    ? weeklyRecommendationCatalog(inventoryCatalog, week.weekStart)
    : inventoryCatalog;
  const built = buildDishWall(catalog, categoryParam);
  const wall = toHomeWall(built, illustrationForPage, catalog);

  return (
    <div className="overflow-x-clip">
      <SceneHeader actions={<LogoutForm />} />
      <MenuPlanner
        wall={wall}
        week={week}
        currentWeekStart={toWeekStart(now)}
        todayIso={today}
        hasStock={hasStock}
        weeklyRecommendations={
          <WeeklyRecommendations
            key={week.weekStart}
            pool={recommendationPool(
              recommendationCatalog,
              inventory,
              today,
              week,
            )}
            week={week}
          />
        }
        categoryParam={categoryParam}
        weekQuery={weekQuery}
      />
    </div>
  );
}

function LogoutForm() {
  // Plain HTML post. A Server Action or router.push would be a client
  // transition and can replay the cached dish wall after logout.
  return (
    <form action="/logout" method="post">
      <StampButton type="submit" tone="outline">
        退出
      </StampButton>
    </form>
  );
}
