"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { StampButton } from "@/components/stamp-button";
import {
  inventorySyncSummary,
  type InventorySyncReport,
} from "@/lib/inventory-sync-note";

export function InventorySyncControl() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [report, setReport] = useState<InventorySyncReport | null>(null);
  const [error, setError] = useState("");

  async function sync() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/notion/inventory-sync", {
        method: "POST",
      });
      if (response.status === 401) {
        setError("登录已失效，请重新登录。");
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }
      setReport(result);
      router.refresh();
    } catch {
      setError("Notion 库存同步失败，请稍后再试。");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <StampButton
        type="button"
        tone="outline"
        disabled={pending}
        onClick={sync}
      >
        从 Notion 同步库存
      </StampButton>
      <p role="status" className="empty:hidden text-sm text-sumi-soft">
        {pending ? "正在同步库存…" : report && inventorySyncSummary(report)}
      </p>
      {error && (
        <p role="alert" className="text-sm text-shu">
          {error}
        </p>
      )}
    </div>
  );
}
