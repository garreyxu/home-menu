CREATE TYPE "public"."inventory_eat_type" AS ENUM('ready', 'leftover', 'cook');--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "eat_type" "inventory_eat_type" DEFAULT 'cook' NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "notion_page_id" text;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "category" text;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_items_notion_page_id_unique" ON "inventory_items" USING btree ("notion_page_id") WHERE "inventory_items"."notion_page_id" is not null;