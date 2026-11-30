"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  addInventoryItem,
  changeInventoryStatus,
  deleteInventoryItem,
  editInventoryItem,
} from "@/app/inventory-actions";
import { StampButton } from "@/components/stamp-button";
import {
  INVENTORY_EAT_TYPES,
  INVENTORY_EAT_TYPE_LABELS,
  INVENTORY_STATUSES,
  INVENTORY_STATUS_LABELS,
  MAX_INVENTORY_NAME,
  MAX_INVENTORY_NOTE,
} from "@/lib/inventory";
import type { InventoryItem } from "@/server/inventory";

export const fieldClass =
  "focus-ring block min-h-11 w-full min-w-0 rounded-sm border border-rule bg-paper px-2 py-1 text-base text-sumi";
export const labelClass =
  "block min-w-0 space-y-1 text-sm font-medium text-sumi";

function InventoryDetailsFields({
  eatType = "cook",
  boughtAt,
  note,
}: {
  eatType?: InventoryItem["eatType"];
  boughtAt: string | null;
  note?: string | null;
}) {
  return (
    <>
      <label className={labelClass}>
        <span>食用方式</span>
        <select className={fieldClass} name="eatType" defaultValue={eatType}>
          {INVENTORY_EAT_TYPES.map((type) => (
            <option key={type} value={type}>
              {INVENTORY_EAT_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        <span>购买日期</span>
        <input
          className={fieldClass}
          type="date"
          name="boughtAt"
          defaultValue={boughtAt ?? ""}
        />
      </label>
      <label className={labelClass}>
        <span>备注</span>
        <input
          className={fieldClass}
          name="note"
          defaultValue={note ?? ""}
          maxLength={MAX_INVENTORY_NOTE}
        />
      </label>
    </>
  );
}

export function AddInventoryForm({ today }: { today: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    startTransition(async () => {
      const result = await addInventoryItem(data);
      if (result.ok) form.reset();
      else setError(result.error);
    });
  }

  return (
    <form
      aria-label="添加食材"
      onSubmit={add}
      className="frame-panel frame-panel-a max-w-5xl bg-paper p-4"
    >
      <fieldset
        disabled={pending}
        className="grid min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,2fr)_auto]"
      >
        <label className={labelClass}>
          <span>食材名称</span>
          <input
            className={fieldClass}
            name="name"
            maxLength={MAX_INVENTORY_NAME}
            required
          />
        </label>
        <label className={labelClass}>
          <span>库存状态</span>
          <select className={fieldClass} name="status" defaultValue="in_stock">
            {INVENTORY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {INVENTORY_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <InventoryDetailsFields boughtAt={today} />
        <StampButton
          type="submit"
          disabled={pending}
          className="justify-self-start"
        >
          ＋添加
        </StampButton>
      </fieldset>
      {error && (
        <p role="alert" className="mt-2 text-sm text-shu">
          {error}
        </p>
      )}
    </form>
  );
}

export function InventoryDetails({
  item,
  useFirst,
}: {
  item: Omit<InventoryItem, "updatedAt"> & { updatedAt: Date | null };
  useFirst: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function submit(
    action: () => ReturnType<typeof deleteInventoryItem>,
    onSuccess?: () => void,
  ) {
    setError("");
    startTransition(async () => {
      const result = await action();
      if (result.ok) onSuccess?.();
      else setError(result.error);
    });
  }

  function edit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    submit(
      () => editInventoryItem(item.id, data),
      () => {
        const details = form.closest("details");
        if (details) details.open = false;
      },
    );
  }

  return (
    <div className="space-y-3">
      {useFirst && <p className="text-xs font-bold text-shu">该先用</p>}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm text-sumi">
        <dt>买入日期</dt>
        <dd>
          {item.boughtAt ? (
            <time dateTime={item.boughtAt}>{item.boughtAt}</time>
          ) : (
            "—"
          )}
        </dd>
        <dt>备注</dt>
        <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {item.note || "—"}
        </dd>
        <dt>食用方式</dt>
        <dd>{INVENTORY_EAT_TYPE_LABELS[item.eatType]}</dd>
        <dt>状态</dt>
        <dd>{INVENTORY_STATUS_LABELS[item.status]}</dd>
        <dt>最近更新</dt>
        <dd>
          {item.updatedAt ? (
            <time dateTime={item.updatedAt.toISOString()}>
              {new Intl.DateTimeFormat("zh-CN", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "America/Los_Angeles",
              }).format(item.updatedAt)}
            </time>
          ) : (
            "—"
          )}
        </dd>
      </dl>
      <div
        role="group"
        aria-label="切换库存状态"
        className="flex flex-wrap gap-2"
      >
        {INVENTORY_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            className="frame-tag frame-tag-a focus-ring min-h-11 cursor-pointer px-3 text-sm font-bold aria-pressed:bg-paper-shade aria-pressed:text-shu disabled:cursor-not-allowed"
            aria-pressed={item.status === status}
            disabled={pending || item.status === status}
            onClick={() => submit(() => changeInventoryStatus(item.id, status))}
          >
            {INVENTORY_STATUS_LABELS[status]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-4 border-t border-rule">
        <details className="min-w-0 flex-1">
          <summary className="focus-ring w-fit cursor-pointer py-3 text-sm font-bold text-ai">
            编辑
          </summary>
          <form
            aria-label="编辑食材"
            onSubmit={edit}
            className="space-y-2 pb-2"
          >
            <fieldset disabled={pending} className="min-w-0 space-y-2">
              <InventoryDetailsFields
                key={JSON.stringify([item.boughtAt, item.note, item.eatType])}
                eatType={item.eatType}
                boughtAt={item.boughtAt}
                note={item.note}
              />
              <StampButton type="submit" tone="outline" disabled={pending}>
                保存
              </StampButton>
            </fieldset>
          </form>
        </details>
        <button
          type="button"
          className="focus-ring min-h-11 cursor-pointer px-2 text-sm font-bold text-shu disabled:cursor-not-allowed"
          disabled={pending}
          onClick={() => submit(() => deleteInventoryItem(item.id))}
        >
          删除
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-shu">
          {error}
        </p>
      )}
    </div>
  );
}
