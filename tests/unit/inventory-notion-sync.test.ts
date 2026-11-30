import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Database } from "@/server/db";
import { groupInventory, isReadyToEat } from "@/lib/inventory";
import type { NotionListedPage } from "@/server/notion/client";
import { readInventoryNotionConfig } from "@/server/notion/config";
import {
  applyInventoryPages,
  mapInventoryPage,
  syncInventoryFromNotion,
} from "@/server/notion/inventory-sync";

function page(
  name: string,
  id: string = randomUUID(),
  properties: NotionListedPage["properties"] = {},
): NotionListedPage {
  return {
    id,
    archived: false,
    inTrash: false,
    cover: null,
    properties: {
      食材: { type: "title", title: [{ plain_text: name }] },
      ...properties,
    },
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Notion inventory configuration and mapping", () => {
  it("skips syncing without both inventory IDs and never opens a database", async () => {
    vi.stubEnv("NOTION_INVENTORY_DATABASE_ID", undefined);
    vi.stubEnv("NOTION_INVENTORY_DATA_SOURCE_ID", " ");
    vi.stubEnv("NOTION_TOKEN", undefined);
    const getDb = vi.fn();
    expect(await syncInventoryFromNotion(getDb)).toBeNull();
    expect(getDb).not.toHaveBeenCalled();
    vi.stubEnv("NOTION_INVENTORY_DATABASE_ID", randomUUID());
    expect(readInventoryNotionConfig()).toBeNull();
  });

  it("requires a token and normalizes both configured IDs", () => {
    const databaseId = randomUUID();
    const dataSourceId = randomUUID();
    vi.stubEnv(
      "NOTION_INVENTORY_DATABASE_ID",
      ` ${databaseId.replaceAll("-", "").toUpperCase()} `,
    );
    vi.stubEnv(
      "NOTION_INVENTORY_DATA_SOURCE_ID",
      dataSourceId.replaceAll("-", ""),
    );
    vi.stubEnv("NOTION_TOKEN", " ");
    expect(readInventoryNotionConfig).toThrow("NOTION_TOKEN");
    const token = randomUUID();
    vi.stubEnv("NOTION_TOKEN", ` ${token} `);
    expect(readInventoryNotionConfig()).toEqual({
      databaseId,
      dataSourceId,
      token,
    });
  });

  it("does not write if Notion fails during pagination", async () => {
    const databaseId = randomUUID();
    const dataSourceId = randomUUID();
    vi.stubEnv("NOTION_INVENTORY_DATABASE_ID", databaseId);
    vi.stubEnv("NOTION_INVENTORY_DATA_SOURCE_ID", dataSourceId);
    vi.stubEnv("NOTION_TOKEN", randomUUID());
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ data_sources: [{ id: dataSourceId }] }),
      )
      .mockResolvedValueOnce(
        Response.json({
          results: [page("酸奶")],
          has_more: true,
          next_cursor: "next",
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    const getDb = vi.fn();
    await expect(syncInventoryFromNotion(getDb)).rejects.toThrow();
    expect(getDb).not.toHaveBeenCalled();
    expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      `/v1/databases/${databaseId}`,
      `/v1/data_sources/${dataSourceId}/query`,
      `/v1/data_sources/${dataSourceId}/query`,
    ]);
  });

  it.each([
    ["有", "即食/速食", "in_stock", "ready"],
    ["快没了", "剩饭剩菜", "low", "leftover"],
    ["没了", "需烹饪", "out", "cook"],
    ["", "", "in_stock", "cook"],
  ])("maps %s and %s", (statusLabel, eatLabel, status, eatType) => {
    expect(
      mapInventoryPage(
        page("  菠菜  ", randomUUID(), {
          状态: { type: "status", status: { name: statusLabel } },
          食用方式: { type: "select", select: { name: eatLabel } },
          分类: { type: "rich_text", rich_text: [{ plain_text: "肉蛋" }] },
          买入日期: {
            type: "date",
            date: { start: "2026-11-29T11:00:00.000-08:00" },
          },
          备注: { type: "rich_text", rich_text: [{ plain_text: " 上层 " }] },
        }),
      ),
    ).toEqual({
      canonical_name: "菠菜",
      status,
      eat_type: eatType,
      category: "肉蛋",
      bought_at: "2026-11-29",
      note: "上层",
    });
  });

  it("skips blank titles, caps names, and classifies names when category is missing or unrecognized", () => {
    expect(mapInventoryPage(page("   "))).toBeNull();
    expect(
      mapInventoryPage(page("菜".repeat(201)))?.canonical_name,
    ).toHaveLength(200);
    const unknown = mapInventoryPage(
      page("菠菜", randomUUID(), {
        分类: { type: "select", select: { name: "绿叶菜" } },
      }),
    );
    expect(unknown?.category).toBeNull();
    expect(
      groupInventory([
        {
          canonicalName: "菠菜",
          category: unknown?.category,
          status: "in_stock",
        },
        { canonicalName: "鸡蛋", category: "蔬菜菌菇", status: "low" },
      ]).groups.map(({ group, items }) => [group, items.length]),
    ).toEqual([
      ["蔬菜", 1],
      ["肉蛋", 1],
    ]);
  });

  it("shows only stocked ready and leftover items in the ready-to-eat section", () => {
    expect(
      (
        [
          { status: "out", eatType: "ready" },
          { status: "in_stock", eatType: "cook" },
          { status: "low" },
          { status: "low", eatType: "leftover" },
          { status: "in_stock", eatType: "ready" },
        ] satisfies Parameters<typeof isReadyToEat>[0][]
      ).filter(isReadyToEat),
    ).toEqual([
      { status: "low", eatType: "leftover" },
      { status: "in_stock", eatType: "ready" },
    ]);
  });
});

describe("inventory reconciliation on PostgreSQL", () => {
  const postgres = new PGlite();
  type Query = { statement: string; values?: unknown[] };
  const db = {
    $client: {
      query: (statement: string, values?: unknown[]) => ({ statement, values }),
      transaction: (queries: Query[]) =>
        postgres.transaction(async (tx) => {
          const results = [];
          for (const { statement, values } of queries) {
            const result = await tx.query(statement, values);
            results.push(result.rows);
          }
          return results;
        }),
    },
  } as unknown as Database;

  function apply(...pages: NotionListedPage[]) {
    return applyInventoryPages(db, pages);
  }

  async function stored(name: string) {
    const { rows } = await postgres.query<{
      id: string;
      status: string;
      eat_type: string;
      notion_page_id: string | null;
    }>(
      "select id, status, eat_type, notion_page_id from inventory_items where canonical_name = $1",
      [name],
    );
    return rows[0];
  }

  async function insertLegacy(name: string) {
    await postgres.query(
      "insert into inventory_items (canonical_name, status) values ($1, 'in_stock')",
      [name],
    );
    return stored(name);
  }

  beforeAll(async () => {
    const migration = (path: string) =>
      readFileSync(new URL(`../../drizzle/${path}`, import.meta.url), "utf8");
    await postgres.exec(migration("0011_fridge_inventory.sql"));
    await postgres.exec(
      "insert into inventory_items (canonical_name, status) values ('迁移前食材', 'in_stock')",
    );
    await postgres.exec(migration("0012_inventory_notion_sync.sql"));
    expect(await stored("迁移前食材")).toMatchObject({
      eat_type: "cook",
      notion_page_id: null,
    });
  });
  beforeEach(async () => {
    await postgres.exec("truncate inventory_items");
  });
  afterAll(async () => {
    await postgres.close();
  });

  it("attaches legacy rows, normalizes IDs and renames the same row on repeat sync", async () => {
    const legacy = await insertLegacy("牛奶");
    const id = randomUUID();
    expect(await apply(page("牛奶", id.replaceAll("-", "")))).toMatchObject({
      added: 0,
      updated: 1,
    });
    expect(await stored("牛奶")).toMatchObject({
      id: legacy.id,
      notion_page_id: id,
    });
    expect(await apply(page("鲜牛奶", id))).toMatchObject({
      added: 0,
      updated: 1,
    });
    expect(await stored("牛奶")).toBeUndefined();
    const renamed = await stored("鲜牛奶");
    expect(renamed.id).toBe(legacy.id);
    expect(await apply(page("鲜牛奶", id))).toMatchObject({
      added: 0,
      updated: 1,
      markedOut: 0,
    });
    expect(await stored("鲜牛奶")).toEqual(renamed);
  });

  it("keeps the current owner when another page shares its name or attempts to rename to it", async () => {
    const first = page("酸奶");
    const second = page("榴莲");
    expect(await apply(first, second)).toMatchObject({ added: 2 });
    expect(
      await apply(first, page("酸奶", second.id), page("酸奶")),
    ).toMatchObject({
      added: 0,
      updated: 1,
      collisions: 2,
      markedOut: 0,
    });
    expect((await stored("酸奶")).notion_page_id).toBe(first.id);
    expect((await stored("榴莲")).notion_page_id).toBe(second.id);
  });

  it("marks missing linked items out once and preserves local-only and blank-title rows", async () => {
    const kept = page("剩饭");
    const missing = page("酸奶");
    await insertLegacy("手录鸡蛋");
    await apply(kept, missing);
    const blankTitle = page("", kept.id);
    expect(
      await apply(blankTitle, { ...missing, inTrash: true }),
    ).toMatchObject({ markedOut: 1, held: false });
    expect((await stored("酸奶")).status).toBe("out");
    expect((await stored("手录鸡蛋")).status).toBe("in_stock");
    expect((await stored("剩饭")).status).toBe("in_stock");
    expect(await apply(blankTitle)).toMatchObject({
      markedOut: 0,
      held: false,
    });
  });

  it("holds both an empty result and a drop past the removal ceiling", async () => {
    const pages = ["鸡蛋", "牛奶", "酸奶", "豆腐", "剩饭"].map((name) =>
      page(name),
    );
    await apply(...pages);
    expect(await apply()).toMatchObject({ markedOut: 0, held: true });
    expect(await apply(pages[0])).toMatchObject({ markedOut: 0, held: true });
    expect((await stored("剩饭")).status).toBe("in_stock");
  });
});
