import type { InventorySyncReport } from "@/lib/inventory-sync-note";
import {
  INVENTORY_EAT_TYPES,
  INVENTORY_EAT_TYPE_LABELS,
  INVENTORY_STATUSES,
  INVENTORY_STATUS_LABELS,
  MAX_INVENTORY_NAME,
  inventoryCategory,
} from "@/lib/inventory";
import type { Database } from "@/server/db";
import { openNotionRead, type NotionListedPage } from "./client";
import { readInventoryNotionConfig } from "./config";
import { normalizeNotionId } from "./ids";
import { displayText } from "./text";

export function mapInventoryPage({ properties, fetchError }: NotionListedPage) {
  const name = displayText(properties["食材"])?.replaceAll("\0", "").trim();
  if (fetchError || !name) return null;
  const status = displayText(properties["状态"]);
  const eatType = displayText(properties["食用方式"]);
  const date = properties["买入日期"]?.date?.start?.match(
    /^\d{4}-\d{2}-\d{2}(?=$|T)/,
  )?.[0];
  return {
    canonical_name: name
      .slice(0, MAX_INVENTORY_NAME)
      .replace(/[\uD800-\uDBFF]$/u, "")
      .trimEnd(),
    status:
      INVENTORY_STATUSES.find(
        (value) => INVENTORY_STATUS_LABELS[value] === status,
      ) ?? "in_stock",
    eat_type:
      INVENTORY_EAT_TYPES.find(
        (value) => INVENTORY_EAT_TYPE_LABELS[value] === eatType,
      ) ?? "cook",
    category: inventoryCategory(displayText(properties["分类"])),
    bought_at:
      date &&
      !date.startsWith("0000-") &&
      new Date(date).toJSON()?.slice(0, 10) === date
        ? date
        : null,
    note: displayText(properties["备注"])?.replaceAll("\0", "") || null,
  };
}

export async function syncInventoryFromNotion(getDatabase: () => Database) {
  const config = readInventoryNotionConfig();
  if (!config) return null;
  const pages = await openNotionRead({
    ...config,
    signal: AbortSignal.timeout(20_000),
  }).listInventoryPages();
  return applyInventoryPages(getDatabase(), pages);
}

export async function applyInventoryPages(
  db: Database,
  pages: NotionListedPage[],
) {
  const listed = new Map<string, ReturnType<typeof mapInventoryPage>>();
  for (const page of pages) {
    if (!page.archived && !page.inTrash) {
      listed.set(normalizeNotionId(page.id), mapInventoryPage(page));
    }
  }
  const payload = [...listed].map(([notion_page_id, fields]) => ({
    notion_page_id,
    ...fields,
  }));

  // Neon HTTP runs this batch in one transaction. Take the lock before the
  // statement takes its snapshot so concurrent syncs and fallback writes
  // cannot change the name owners or removal counts during reconciliation.
  const [, rows] = await db.$client.transaction([
    db.$client.query("lock table inventory_items in share row exclusive mode"),
    db.$client.query(inventoryReconciliation, [JSON.stringify(payload)]),
  ]);
  const row = rows[0];
  if (!row) throw new Error("库存同步未返回结果。");
  return {
    finishedAt: new Date().toISOString(),
    added: Number(row.added),
    updated: Number(row.updated),
    markedOut: Number(row.marked_out),
    collisions: Number(row.collisions),
    held: row.held === true,
  } satisfies InventorySyncReport;
}

// Resolve against the original owners. If a name is freed by a rename in
// this run, a different page can claim it on the next run.
const inventoryReconciliation = `
  with listed as (
    select * from jsonb_to_recordset($1::jsonb) as page(
      notion_page_id text, canonical_name text, status inventory_status,
      eat_type inventory_eat_type, category text, bought_at date, note text
    )
  ), candidates as (
    select listed.*, coalesce(linked.id, named.id) as existing_id,
      row_number() over (
        partition by listed.canonical_name order by listed.notion_page_id
      ) as name_rank
    from listed
    left join inventory_items linked using (notion_page_id)
    left join inventory_items named on named.canonical_name = listed.canonical_name
    where listed.canonical_name is not null and (
      named.id is null or named.id = linked.id or
      (linked.id is null and named.notion_page_id is null)
    )
  ), updated as (
    update inventory_items as item set
      canonical_name = page.canonical_name, status = page.status,
      eat_type = page.eat_type, category = page.category, bought_at = page.bought_at,
      note = page.note, notion_page_id = page.notion_page_id, updated_at = now()
    from candidates as page
    where page.name_rank = 1 and item.id = page.existing_id
    returning item.id
  ), added as (
    insert into inventory_items (
      canonical_name, status, eat_type, category, bought_at, note, notion_page_id
    )
    select canonical_name, status, eat_type, category, bought_at, note, notion_page_id
    from candidates where name_rank = 1 and existing_id is null
    returning id
  ), stocked as (
    select item.id, listed.notion_page_id is null as missing
    from inventory_items as item left join listed using (notion_page_id)
    where item.notion_page_id is not null and item.status <> 'out'
  ), removal_guard as (
    select
      (count(*) > 0 and not exists (select 1 from listed))
      or count(*) filter (where missing) > greatest(3, count(*) * 0.20)
      as held
    from stocked
  ), marked_out as (
    update inventory_items as item set status = 'out', updated_at = now()
    from stocked, removal_guard
    where item.id = stocked.id and stocked.missing and not removal_guard.held
    returning item.id
  )
  select (select count(*) from added) as added,
    (select count(*) from updated) as updated,
    (select count(*) from marked_out) as marked_out,
    (select count(*) from listed where canonical_name is not null) -
      (select count(*) from candidates where name_rank = 1) as collisions,
    held
  from removal_guard
`;
