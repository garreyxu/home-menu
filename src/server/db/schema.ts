import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { INVENTORY_EAT_TYPES, INVENTORY_STATUSES } from "../../lib/inventory";
import type { RecipeBlock } from "@/lib/recipe-blocks";
import { MEALS } from "../meals";

export const mealEnum = pgEnum("meal", MEALS);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    sortOrder: integer("sort_order").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("categories_sort_order_idx").on(table.sortOrder)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    notionPageId: text("notion_page_id").unique(),
    name: text("name").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    description: text("description"),
    // Nullable and unused. Cards do not show stored photos.
    // notion_page_id is the stable key if a picture is fetched later.
    photoKey: text("photo_key"),
    cookTime: text("cook_time"),
    ingredients: text("ingredients"),
    rating: text("rating"),
    tried: boolean("tried").notNull().default(false),
    cuisines: jsonb("cuisines")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    mainIngredient: text("main_ingredient"),
    body: jsonb("body"),
    // Normalized page body for the in-site recipe. Null until a sync or seed writes it.
    recipeBlocks: jsonb("recipe_blocks").$type<RecipeBlock[]>(),
    // True when the dish was imported with cooking steps.
    hasBody: boolean("has_body").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("dishes_category_id_idx").on(table.categoryId),
    index("dishes_name_idx").on(table.name),
  ],
);

export const notionSyncRuns = pgTable(
  "notion_sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    status: text("status").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    heartbeatAt: timestamp("heartbeat_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true, mode: "date" }),
    added: integer("added").notNull().default(0),
    updated: integer("updated").notNull().default(0),
    deleted: integer("deleted").notNull().default(0),
    inactivated: integer("inactivated").notNull().default(0),
    imported: integer("imported").notNull().default(0),
    tried: integer("tried").notNull().default(0),
    noSteps: integer("no_steps").notNull().default(0),
    errored: integer("errored").notNull().default(0),
    seedsRetired: integer("seeds_retired").notNull().default(0),
    wouldRemove: integer("would_remove").notNull().default(0),
    removalsSkipped: boolean("removals_skipped").notNull().default(false),
    noStepPages: jsonb("no_step_pages")
      .$type<{ pageId: string; name: string | null; url: string }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    erroredPages: jsonb("errored_pages")
      .$type<{ pageId: string; name: string | null; url: string }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    onWall: integer("on_wall").notNull().default(0),
    processed: integer("processed").notNull().default(0),
    total: integer("total"),
    skipped: jsonb("skipped")
      .$type<{ pageId: string; name: string | null; reason: string }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    warnings: jsonb("warnings")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    error: text("error"),
  },
  (table) => [
    uniqueIndex("notion_sync_runs_one_running_idx")
      .on(table.status)
      .where(sql`${table.status} = 'running'`),
    check(
      "notion_sync_runs_status",
      sql`${table.status} in ('running', 'succeeded', 'failed', 'partial')`,
    ),
  ],
);

export const weeklyMenus = pgTable(
  "weekly_menus",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    weekStart: date("week_start", { mode: "string" }).notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "weekly_menus_week_start_is_sunday",
      sql`extract(dow from ${table.weekStart}) = 0`,
    ),
  ],
);

export const shoppingChecks = pgTable(
  "shopping_checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    weeklyMenuId: uuid("weekly_menu_id")
      .notNull()
      .references(() => weeklyMenus.id, { onDelete: "cascade" }),
    ingredient: text("ingredient").notNull(),
    checkedAt: timestamp("checked_at", {
      withTimezone: true,
      mode: "date",
    }).defaultNow(),
    checkedBy: text("checked_by"),
  },
  (table) => [
    unique("shopping_checks_week_ingredient_unique").on(
      table.weeklyMenuId,
      table.ingredient,
    ),
  ],
);

export const menuItems = pgTable(
  "menu_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    weeklyMenuId: uuid("weekly_menu_id")
      .notNull()
      .references(() => weeklyMenus.id, { onDelete: "cascade" }),
    dayOfWeek: smallint("day_of_week").notNull(),
    meal: mealEnum("meal").notNull(),
    dishId: uuid("dish_id").references(() => dishes.id),
    customName: text("custom_name"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("menu_items_slot_dish_unique").on(
      table.weeklyMenuId,
      table.dayOfWeek,
      table.meal,
      table.dishId,
    ),
    check(
      "menu_items_day_of_week_range",
      sql`${table.dayOfWeek} >= 0 and ${table.dayOfWeek} <= 6`,
    ),
    index("menu_items_dish_id_idx").on(table.dishId),
    check(
      "menu_items_kind",
      sql`(${table.dishId} is not null and ${table.customName} is null) or (${table.dishId} is null and ${table.customName} is not null and ${table.customName} = btrim(${table.customName}) and char_length(${table.customName}) between 1 and 40)`,
    ),
    uniqueIndex("menu_items_slot_custom_unique")
      .on(
        table.weeklyMenuId,
        table.dayOfWeek,
        table.meal,
        sql`lower(btrim(${table.customName}))`,
      )
      .where(sql`${table.customName} is not null`),
  ],
);

export const drinks = pgTable(
  "drinks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    notionPageId: text("notion_page_id").notNull().unique(),
    name: text("name").notNull(),
    baseSpirits: jsonb("base_spirits")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    flavors: jsonb("flavors")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    ingredients: text("ingredients"),
    sourceUrl: text("source_url"),
    tried: boolean("tried").notNull().default(false),
    recipeBlocks: jsonb("recipe_blocks").$type<RecipeBlock[]>(),
    hasBody: boolean("has_body").notNull().default(false),
    // Base64 image copied at sync time. Never a Notion URL.
    photo: text("photo"),
    photoType: text("photo_type"),
    photoFingerprint: text("photo_fingerprint"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("drinks_name_idx").on(table.name)],
);

export const inventoryStatusEnum = pgEnum(
  "inventory_status",
  INVENTORY_STATUSES,
);
export const ingredientAliasSourceEnum = pgEnum("ingredient_alias_source", [
  "user",
  "model",
]);

export const inventoryEatTypeEnum = pgEnum(
  "inventory_eat_type",
  INVENTORY_EAT_TYPES,
);

export const inventoryItems = pgTable(
  "inventory_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    canonicalName: text("canonical_name").notNull().unique(),
    status: inventoryStatusEnum("status").notNull(),
    eatType: inventoryEatTypeEnum("eat_type").notNull().default("cook"),
    notionPageId: text("notion_page_id"),
    category: text("category"),
    boughtAt: date("bought_at", { mode: "string" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("inventory_items_notion_page_id_unique")
      .on(table.notionPageId)
      .where(sql`${table.notionPageId} is not null`),
  ],
);

export const ingredientAliases = pgTable("ingredient_aliases", {
  id: uuid("id").primaryKey().defaultRandom(),
  rawText: text("raw_text").notNull().unique(),
  canonicalName: text("canonical_name").notNull(),
  source: ingredientAliasSourceEnum("source").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const categoriesRelations = relations(categories, ({ many }) => ({
  dishes: many(dishes),
}));

export const dishesRelations = relations(dishes, ({ one, many }) => ({
  category: one(categories, {
    fields: [dishes.categoryId],
    references: [categories.id],
  }),
  menuItems: many(menuItems),
}));

export const weeklyMenusRelations = relations(weeklyMenus, ({ many }) => ({
  items: many(menuItems),
}));

export const menuItemsRelations = relations(menuItems, ({ one }) => ({
  weeklyMenu: one(weeklyMenus, {
    fields: [menuItems.weeklyMenuId],
    references: [weeklyMenus.id],
  }),
  dish: one(dishes, {
    fields: [menuItems.dishId],
    references: [dishes.id],
  }),
}));
