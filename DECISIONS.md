# Fridge inventory recommendations

- Matching reads the active catalog’s synced 「需要食材」 field. It uses the same comma separators as the shopping list. Optional entries never contribute to missing counts. Stocked optional entries and stocked alternatives can contribute to 「该先用」.
- Matching extracts alternatives before discarding ordinary ingredient notes. Any one alternative satisfies its group. The shopping list continues to show `牛腱或牛腩` as one row. Matching uses exact canonical names for stock lookup after stripping recipe-side notes, so 鸡中翅 and 鸡翅 stay distinct.
- Pantry staples are assumed present unless the same canonical inventory name is explicitly marked `out`. Both stocked statuses participate, including items without a purchase date. Freshness uses the Pacific calendar date.
- Dishes with blank ingredient text, such as 馒头, require a stocked dish-name match to be ready. Otherwise they are unknown. The default recommendations omit unknown dishes and dishes missing three or more ingredients.
- The inventory section offers an explicit slot picker for the current week. Home shows up to two ranked dishes beside the dish count and links to the full inventory recommendations, including when a category is selected. Custom menu entries are outside the active catalog.
- Home hides the recommendation link when no items are in stock. Inventory prompts the household to record items in that case. Recommendations rank dishes that use older stock first, then count missing ingredients and break ties by Chinese dish name.

# Fridge inventory and shopping list

- Missing shopping check rows use the inventory default. An existing timestamp means explicitly checked and a null timestamp means explicitly unchecked for that week. The column already permits null, so no migration is needed.
- Only explicit `in_stock` inventory auto-checks a row, including pantry staples. Low stock stays unchecked with a note, and an unlisted pantry staple stays unchecked. Inventory read failures use empty stock.
- Shopping and recommendations share alternative parsing. Shopping keeps one displayed row and looks up exact canonical names, with any `in_stock` match taking precedence over `low`.
- 「清空勾选」 deletes all weekly overrides and reapplies the current inventory defaults.
- 「家里常备」 starts collapsed and counts unchecked staples. Every checked item goes to 「已购 / 已有」 in original list order. Unchecking a staple opens its restored pantry section so the row can retain keyboard focus.

# Weekly menu recommendations (Fridge Inventory PR-4)

- Show four dishes with six or more open lunch/dinner slots, five with exactly five slots, and the open-slot count with one to four. With all slots occupied, show up to four for browsing and report that lunch and dinner are full when adding.
- Meat categories start with 猪、牛、鸡、羊、鸭、鹅、鱼、虾、蟹 or 海鲜. All other categories, including 蛋制品、汤、早餐 and unknown categories, are vegetable/other. Keep freshness and match tier order, reserving one place for the other group when needed and available.
- Count explicitly stocked ingredient groups, including low stock and stocked optional ingredients. Each alternative group counts once. Assumed pantry staples do not count toward this badge.
- Keep seen dish IDs in the mounted page session for the selected week. Swaps favor unseen options, then wrap to earlier options when needed. Batch swaps can retain the other category to keep the mix. Single swaps keep the other cards in place. Batch swaps move retained cards to different positions when possible.
- Fill Sunday through Saturday, lunch before dinner. Custom entries occupy slots and all scheduled catalog IDs are excluded. Batch add stops when slots run out or a concurrent change blocks a write, keeping additions that already succeeded. Breakfast is skipped, and excess dishes stay off the menu.
- Keep 「现在能做啥」 and its slot picker for browsing and choosing a particular meal. Keep the home 「冰箱能做」 teaser for quick matches. The week-board link opens recommendations for the week being viewed.

## PR-5：库存语音与拍照入库

- 拍照用原生 `fetch` 调用 Gemini REST，默认 `gemini-2.5-flash`。图片仅在内存中处理。`e2eEnabled` 时始终走确定性的本地模拟，继续走相同的校验和别名匹配。
- 确认时批量更新库存和别名。Neon 在同一个事务中写入两张表。同名库存的状态、购买日期和备注以校对列表中最后一行为准。同一原始品名的别名也以最后一行为准。
- 原始品名保存前去掉首尾空白，把连续 JavaScript `\s` 空白折叠成一个 ASCII 空格，保留大小写。查找忽略大小写，用户确认的别名优先于模型别名。
- 单次识别最多返回 30 行，校对列表最多保留 100 行。再扫一张沿用最近一次成功识别的模式。服务端接受最多 8 MiB 的图片，部署平台还可能限制整个请求的大小。

## 2026-11-29：Notion 冰箱库存同步

- Grok Bot 库存助手写入 Notion，Neon 提供运行时库存。部署配置通过 `NOTION_INVENTORY_DATABASE_ID`、`NOTION_INVENTORY_DATA_SOURCE_ID` 和现有的 `NOTION_TOKEN` 提供。缺少任一库存 ID 时跳过同步。
- 按规范化的页面 ID 更新，再按同名合并未绑定的手录项。同名冲突会跳过并提示。改名时如果目标名称在本轮开始时已被占用，下一轮会重试。新增同名页时按页面 ID 选定一项。
- 单个数据库事务完成合并和标记。消失的已绑定项标为「没了」，手录项保留。空结果或缺失数超过 3 项与已绑定在库总数 20% 中较大的值时，暂停标记并提示。
- 分类只有匹配现有七类的值才作为分组提示，其余按食材名归组。旧数据的食用方式默认为「需烹饪」。
- 每日同步随菜谱任务运行。库存页使用独立接口，只读取 Notion 页面属性，页面会话内显示手动同步结果。
- 移除 Gemini 拍照、小票入口和接口。语音校对与添加表单放在默认收起的「手动补充（兜底）」中。
