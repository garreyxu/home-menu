import { revalidatePath } from "next/cache";
import { requireApiSession } from "@/lib/auth/require-session";
import { e2eEnabled } from "@/lib/e2e-guard";
import type { InventorySyncReport } from "@/lib/inventory-sync-note";
import { getDb } from "@/server/db";
import { syncInventoryFromNotion } from "@/server/notion/inventory-sync";

export const maxDuration = 30;

function json(body: InventorySyncReport | { error: string }, status = 200) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export async function POST(request: Request) {
  const denied = await requireApiSession();
  if (denied) return denied;
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return json({ error: "请从库存页开始同步。" }, 403);
  }

  try {
    const report = e2eEnabled(process.env)
      ? {
          finishedAt: new Date().toISOString(),
          added: 1,
          updated: 2,
          markedOut: 0,
          collisions: 0,
          held: false,
        }
      : await syncInventoryFromNotion(getDb);
    if (!report) return json({ error: "尚未配置 Notion 库存同步。" }, 503);
    revalidatePath("/inventory");
    revalidatePath("/");
    return json(report);
  } catch {
    return json({ error: "Notion 库存同步失败，请稍后再试。" }, 500);
  }
}
