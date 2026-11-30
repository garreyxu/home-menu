"use client";

import { Popover } from "@base-ui/react/popover";
import { useState } from "react";
import { shouldUseFirst } from "@/lib/inventory-freshness";
import { compareInventoryNames } from "@/lib/inventory";
import type { listInventory } from "@/server/inventory";
import { InventoryDetails } from "./inventory-forms";

type ChipItem = Awaited<ReturnType<typeof listInventory>>[number] & {
  lowStock?: boolean;
};

export function InventoryChips({
  items,
  today,
  showUseFirst = false,
}: {
  items: ChipItem[];
  today: string;
  showUseFirst?: boolean;
}) {
  return (
    <ul className="flex flex-wrap gap-x-1.5 gap-y-1">
      {items.map((item) => {
        const lowStock = item.lowStock ?? item.status === "low";
        const useFirst = shouldUseFirst(item, today);
        const showBadge = showUseFirst && useFirst;
        return (
          <li key={item.id} className="min-w-0 max-w-full">
            <Popover.Root>
              <Popover.Trigger
                type="button"
                data-inventory-item
                className="focus-ring inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-rule bg-paper px-2.5 py-0.5 text-sm leading-tight text-sumi hover:bg-paper-shade"
                aria-label={
                  lowStock || showBadge
                    ? [
                        item.canonicalName,
                        lowStock && "快没了",
                        showBadge && "该先用",
                      ]
                        .filter(Boolean)
                        .join("，")
                    : undefined
                }
                title={lowStock ? "快没了" : undefined}
              >
                {lowStock && (
                  <span
                    data-low-stock
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-amber-600"
                  />
                )}
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {item.canonicalName}
                </span>
                {showBadge && (
                  <span
                    aria-hidden="true"
                    title="该先用"
                    className="shrink-0 rounded-full bg-rose-50 px-1 text-[10px] leading-none font-bold text-rose-700"
                  >
                    先
                  </span>
                )}
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner
                  sideOffset={6}
                  collisionPadding={12}
                  className="z-50 max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:transform-none!"
                >
                  <Popover.Popup className="max-h-[80dvh] overflow-y-auto rounded-t-md border border-rule bg-paper p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg sm:max-h-[var(--available-height)] sm:w-80 sm:max-w-[var(--available-width)] sm:rounded-md">
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <Popover.Title className="min-w-0 font-bold [overflow-wrap:anywhere] text-sumi">
                        {item.canonicalName}
                      </Popover.Title>
                      <Popover.Close className="focus-ring shrink-0 cursor-pointer px-1 text-sm text-ai">
                        关闭
                      </Popover.Close>
                    </div>
                    <InventoryDetails item={item} useFirst={useFirst} />
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </li>
        );
      })}
    </ul>
  );
}

export function UsedUpInventory({
  items,
  today,
}: {
  items: ChipItem[];
  today: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="focus-ring w-fit cursor-pointer py-2 text-sm font-bold text-ai">
        已用完（{items.length}）
      </summary>
      {open && (
        <InventoryChips
          items={items.toSorted(compareInventoryNames)}
          today={today}
        />
      )}
    </details>
  );
}
