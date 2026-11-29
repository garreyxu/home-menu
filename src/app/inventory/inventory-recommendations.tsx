"use client";

import { useState, useTransition } from "react";
import { addDishToSlot } from "@/app/week-actions";
import { AddToDay } from "@/components/add-to-day";
import { slotLabel, type WeekMenuView } from "@/lib/menu-slots";
import type { DishMatch } from "@/lib/inventory-matching";
import type { Meal } from "@/server/meals";

type Recommendation = DishMatch & {
  dish: { id: string; name: string };
};

export function InventoryRecommendations({
  matches,
  week,
}: {
  matches: Recommendation[];
  week: WeekMenuView;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [updatedWeek, setUpdatedWeek] = useState<WeekMenuView | null>(null);
  const [feedback, setFeedback] = useState("");
  const [pending, startTransition] = useTransition();
  const items =
    updatedWeek?.weekStart === week.weekStart ? updatedWeek.items : week.items;

  function add(dishId: string, dayOfWeek: number, meal: Meal) {
    startTransition(async () => {
      const result = await addDishToSlot({
        dishId,
        dayOfWeek,
        meal,
        weekStart: week.weekStart,
      });
      if (!result.ok) {
        setFeedback(result.error);
        return;
      }
      setUpdatedWeek(result.week);
      setFeedback(
        result.added ? `已加到 ${slotLabel(dayOfWeek, meal)}` : "这顿已经有了",
      );
    });
  }

  return (
    <>
      <p role="status" className="text-sm text-sumi-soft">
        {pending ? "正在添加…" : feedback}
      </p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4">
        {matches.map(({ dish, status, missingIngredients, expiringUsed }) => (
          <li
            key={dish.id}
            className="frame-card frame-card-a flex min-w-0 flex-col gap-2 bg-paper p-4 wrap-anywhere"
          >
            <h4 className="section-title font-brush text-sumi">{dish.name}</h4>
            <p
              className={
                status === "ready"
                  ? "text-sm font-semibold text-matcha"
                  : "text-sm font-semibold text-sumi-soft"
              }
            >
              {status === "ready" ? "现在能做" : "差 1–2 样"}
            </p>
            {missingIngredients.length > 0 && (
              <p className="text-sm text-sumi-soft">
                还缺 {missingIngredients.join("、")}
              </p>
            )}
            {expiringUsed.length > 0 && (
              <p className="text-sm font-semibold text-shu">
                该先用 {expiringUsed.join("、")}
              </p>
            )}
            <div className="mt-auto pt-1">
              <AddToDay
                standalone
                dishId={dish.id}
                dishName={dish.name}
                items={items}
                open={openId === dish.id}
                onOpenChange={(open) =>
                  setOpenId(open && !pending ? dish.id : null)
                }
                onToggle={(day, meal) => add(dish.id, day, meal)}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
