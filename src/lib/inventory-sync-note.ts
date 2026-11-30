import { formatSyncStamp } from "./sync-note";

export type InventorySyncReport = {
  finishedAt: string;
  added: number;
  updated: number;
  markedOut: number;
  collisions: number;
  held: boolean;
};

export function inventorySyncSummary(report: InventorySyncReport) {
  const { finishedAt, added, updated, markedOut, collisions, held } = report;
  return [
    `库存同步 ${formatSyncStamp(finishedAt)}，新增 ${added}，更新 ${updated}，标记没了 ${markedOut}。`,
    collisions ? `有 ${collisions} 项同名冲突，已跳过。` : "",
    held ? "Notion 库存为空或缺失项过多，暂时保留现有库存。" : "",
  ]
    .filter(Boolean)
    .join(" ");
}
