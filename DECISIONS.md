# Preview end-to-end tests

Preview E2E runs the authentication smoke test by default and skips docs-only PRs to reduce Vercel CDN requests. The full Playwright suite runs against a local server in `.github/workflows/ci.yml`. Use the manual `full_suite` input to run the full suite and capture screenshots against a preview.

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

## 冰箱库存数据源与录入方式变更（2026-11-29）

- 数据源统一（Notion → Neon 单向同步）：以新建的 Notion「🧊 冰箱库存」数据库（ID：`427758b3-080f-81fd-ae78-dd9e6c1c869c`，Data source：`427758b3-080f-81b2-8654-000b2ed5bd27`）作为唯一数据源。Home Menu 后端沿用菜谱库的同步模式，通过定时任务和手动同步按钮单向同步到现有 Neon `inventory_items` 表，并新增 `eat_type`（对应 Notion「食用方式」：`即食/速食`、`剩饭剩菜`、`需烹饪`）字段，保证 PR #52–#54 已上线的菜谱匹配、买菜单联动和周菜单推荐继续零返工复用。
- 录入主路径变更（替代 PR-5 网站端 Gemini 扫小票方案）：超市小票、冰箱实物拍照及语音录入不再走网站端 Gemini API，改为由 Grok Bot「库存助手」识别图片/语音后直接写入 Notion 库存库（用户随时可在 Notion 手动核对修改）。网站端下线/隐藏 Gemini 扫小票入口，无需配置 Vercel 的 `GEMINI_API_KEY`；`/inventory` 降级为可选查看/兜底页，并在「现在能做啥」中新增「马上能吃（即食/速食 & 剩饭剩菜）」独立区块，与「需要烹饪的推荐菜」分开展示。
- Grok Bot 库存助手写入 Notion，Neon 提供运行时库存。部署配置通过 `NOTION_INVENTORY_DATABASE_ID`、`NOTION_INVENTORY_DATA_SOURCE_ID` 和现有的 `NOTION_TOKEN` 提供。缺少任一库存 ID 时跳过同步。
- 按规范化的页面 ID 更新，再按同名合并未绑定的手录项。同名冲突会跳过并提示。改名时如果目标名称在本轮开始时已被占用，下一轮会重试。新增同名页时按页面 ID 选定一项。
- 单个数据库事务完成合并和标记。消失的已绑定项标为「没了」，手录项保留。空结果或缺失数超过 3 项与已绑定在库总数 20% 中较大的值时，暂停标记并提示。
- 分类只有匹配现有七类的值才作为分组提示，其余按食材名归组。旧数据的食用方式默认为「需烹饪」。
- 每日同步随菜谱任务运行。库存页使用独立接口，只读取 Notion 页面属性，页面会话内显示手动同步结果。
- 移除 Gemini 拍照、小票入口和接口。语音校对与添加表单放在默认收起的「手动补充（兜底）」中。

## 冰箱库存紧凑布局（2026-11-30）

- 库存按 Notion 的「分类」分组，沿用既有分类顺序。未分类的食材放在最后的「其他」组，组内按食材名拼音排序。
- 每组用小标题和横向自动换行的食材标签，宽屏使用整页可用宽度。「有」显示普通标签，「快没了」加琥珀色圆点和无障碍状态提示。「没了」从主视图隐藏，可在手动补充区的「已用完」中管理。
- 点击或用键盘打开标签详情，桌面显示浮层，手机从底部展开。详情包含买入日期、备注、食用方式、状态和最近更新。按 Esc 关闭。
- 「马上能吃」按「剩饭剩菜」和「即食/速食」分组，沿用同样的标签样式。「需要烹饪的推荐菜」保留，「手动补充（兜底）」默认折叠。
- 「马上能吃」中该先用的食材标签显示红色小「先」徽标，可与「快没了」的琥珀色圆点同时显示。

## 周菜单库存推荐与手动补充（2026-11-30）

- 周菜单推荐沿用现有食材匹配和排序，菜品须有食材资料，且至少一组食材匹配标为「有」或「快没了」的库存。
- 推荐数量不足时留空，并显示「库存里能做的就这些了，补点食材再来」。没有符合条件的菜时只显示这句话。
- 「换一道」替换为当前列表外的合格菜品。「换一批」也从当前列表外挑选，数量不足时留空。没有可换的菜时保留当前推荐，并提示「没有别的能用库存做的菜了」。
- 「手动补充（兜底）」只填写必填的「名称」和默认使用洛杉矶当天日期的「日期」。服务端设为「有」和「需烹饪」，沿用食材分类规则，备注留空。
- 语音识别入口放在名称框末尾，监听时显示激活状态。识别文字填入名称框，由用户确认提交。浏览器不支持时隐藏麦克风。
- 「需要烹饪的推荐菜」也要求至少一组食材匹配「有」或「快没了」的库存。

## 冰箱库存分类与剩菜标记（2026-11-30）

- 库存按 Notion「分类」顺序显示：蔬菜、肉蛋、海鲜、速食/熟食、水果/零食、奶制品、主食/干货、调料、其他。
- 优先使用有效的 Notion 分类。分类缺失或无效时，按名称匹配最长关键词，未匹配则归入「其他」。手动补充使用同一规则保存分类，Notion 同步保持单向。
- 手动补充时，名称含「剩」或 `leftover`（不区分大小写）会自动勾选「剩菜」。手动勾选或取消后，以用户选择为准。剩菜显示在「马上能吃」下的「剩饭剩菜」组。

## 「马上能吃」的分组规则（2026-11-30）

- 「有」和「快没了」的库存按食用方式分组，先显示 `ready` 的「即食/速食」，再显示 `leftover` 的「剩饭剩菜」。食用方式缺失且分类为「速食/熟食」时归入「即食/速食」。Notion 同步将空白食用方式存成 `cook`，因此来自 Notion、分类为「速食/熟食」且食用方式为 `cook` 的库存也归入「即食/速食」。省略空组，两组都为空时才显示空态提示。

## 冰箱库存去重（2026-11-30）

- 马上能吃 items are shown only there; category groups exclude them; empty groups hidden.

## 库存页与周菜单推荐（2026-12-01）

- 库存页不再显示『需要烹饪的推荐菜』，推荐只留在菜单页的周菜单推荐；周菜单推荐仍要求至少一样库存食材。

## Kindle 墨水屏专用极简冰箱库存展示页（第二阶段探索）

**已取消 (2026-11-30)**。Garrey 决定在 home-menu 网站内查看全部冰箱库存，取消 Kindle 专用页面及端点。

- 背景：Garrey 有一台闲置的 Kindle 想挂在冰箱上，常驻显示当前库存和即刻推荐。
- 约束与方案（2026-11-29 拍板，替代早先定时静态页构想）：不做定时静态页，改为服务端实时渲染极简 HTML（浅色背景、纯文字大字号、零重型 JS）。每次打开或点击「马上能吃 / 做饭推荐 / 全部库存 / 刷新」时由后端直接实时查 Neon 渲染并返回，既支持点击交互看当下最新库存，又避免 Kindle 浏览器跑重 JS 卡顿。
- 排期与范围：由「Kindle 技术」单独负责，与冰箱库存主项目分开排期，优先级放在主项目之后；属于第二阶段探索，不纳入第一版验收。
