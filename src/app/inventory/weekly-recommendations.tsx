"use client";

import { useState, useTransition } from "react";
import { addRecommendedDishes } from "@/app/week-actions";
import { StampButton } from "@/components/stamp-button";
import {
  chooseBatch,
  openMainMeals,
  recommendationSize,
  swapBatch,
  swapOne,
  type Recommendation,
  type SwapState,
} from "@/lib/menu-recommendations";
import type { WeekMenuView } from "@/lib/menu-slots";

const shortOnStock = "库存里能做的就这些了，补点食材再来";

export function WeeklyRecommendations({
  pool,
  week,
}: {
  pool: Recommendation[];
  week: WeekMenuView;
}) {
  const [session, setSession] = useState<SwapState & { limit?: number }>(
    () => ({
      batch: chooseBatch(pool, recommendationSize(week)),
      seenIds: new Set(),
    }),
  );
  const [feedback, setFeedback] = useState("");
  const [pending, startTransition] = useTransition();
  const size = recommendationSize(week);
  const limit = Math.min(size, session.limit ?? size);
  const kept = session.batch
    .map(({ id }) => pool.find((dish) => dish.id === id))
    .filter((dish) => dish !== undefined)
    .slice(0, limit);
  const remaining = pool.filter(
    ({ id }) => !kept.some((dish) => dish.id === id),
  );
  const batch =
    kept.length === limit ? kept : chooseBatch([...kept, ...remaining], limit);
  const state = {
    batch,
    seenIds: new Set([
      ...session.seenIds,
      ...session.batch.map(({ id }) => id),
      ...batch.map(({ id }) => id),
    ]),
  };

  function swap(next: SwapState | null, limit = session.limit) {
    if (!next) {
      setFeedback("没有别的能用库存做的菜了");
      return;
    }
    setFeedback("");
    setSession({ ...next, limit });
  }

  function replaceBatch() {
    const next = swapBatch(pool, state, size);
    swap(next, next?.batch.length);
  }

  function add(ids: string[]) {
    startTransition(async () => {
      try {
        const result = await addRecommendedDishes(week.weekStart, ids);
        if (result.added.length > 0) setSession(state);
        setFeedback(
          [
            result.added.length ? `已加到 ${result.added.join("、")}` : "",
            result.message,
          ]
            .filter(Boolean)
            .join("。"),
        );
      } catch {
        setFeedback("没能改菜单，请再试一次。");
      }
    });
  }

  if (batch.length === 0) {
    return (
      <section id="weekly-recommendations" aria-label="周菜单推荐">
        <p className="text-sm text-sumi-soft">{shortOnStock}</p>
      </section>
    );
  }

  return (
    <section
      id="weekly-recommendations"
      aria-labelledby="weekly-recommendations-heading"
      className="frame-panel frame-panel-a scroll-mt-4 space-y-3 bg-paper p-4 [&_button]:motion-reduce:transition-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id="weekly-recommendations-heading"
          className="section-title font-brush text-sumi"
        >
          周菜单推荐
        </h3>
        <div className="flex flex-wrap gap-2">
          <StampButton
            type="button"
            tone="outline"
            disabled={pending}
            onClick={replaceBatch}
          >
            换一批
          </StampButton>
          <StampButton
            type="button"
            disabled={pending}
            onClick={() => add(batch.map(({ id }) => id))}
          >
            全部加入
          </StampButton>
        </div>
      </div>
      <p role="status" className="empty:hidden text-sm text-sumi-soft">
        {pending
          ? "正在添加…"
          : feedback ||
            (openMainMeals(week).length === 0
              ? "这周的午餐和晚餐都排满了。"
              : "")}
      </p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4">
        {batch.map(
          ({ id, name, stockedCount, missingCount, expiringUsed }, index) => (
            <li
              key={index}
              className="frame-card frame-card-a flex min-w-0 flex-col gap-2 bg-paper p-4 wrap-anywhere"
            >
              <h4 className="section-title font-brush text-sumi">{name}</h4>
              <div className="flex flex-wrap gap-2 text-sm font-semibold">
                <span className="rounded border border-rule px-2 py-1 text-matcha">
                  库存已有 {stockedCount} 样
                </span>
                {missingCount > 0 && (
                  <span className="rounded border border-rule px-2 py-1 text-sumi-soft">
                    还差 {missingCount} 样
                  </span>
                )}
              </div>
              {expiringUsed.length > 0 && (
                <p className="text-sm font-semibold text-shu">
                  先用：{expiringUsed.join("、")}
                </p>
              )}
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <StampButton
                  type="button"
                  tone="outline"
                  disabled={pending}
                  onClick={() => swap(swapOne(pool, state, index))}
                >
                  换一道
                </StampButton>
                <StampButton
                  type="button"
                  disabled={pending}
                  onClick={() => add([id])}
                >
                  加入周菜单
                </StampButton>
              </div>
            </li>
          ),
        )}
      </ul>
      {batch.length < size && (
        <p className="text-sm text-sumi-soft">{shortOnStock}</p>
      )}
    </section>
  );
}
