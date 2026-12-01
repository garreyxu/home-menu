# Changelog

本文件记录本项目的显著变更。格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### Fixed

- 修复库存页「马上能吃」的分组和空态提示，校正茄子、青椒、彩椒、米酒、料酒和糖果的分类，无可推荐菜品时只显示提示。

- 库存页按 Notion 分类顺序分组，缺少有效分类时按名称归类。手动补充支持自动识别剩菜和手动切换。

- 库存页「需要烹饪的推荐菜」只推荐至少匹配一样库存食材的菜，数量不足时显示提示。

- 切换菜品墙分类后，从周菜单打开其他分类的菜，做法仍显示自己的水彩头图。

- 做法的头图随正文滚动，电脑上点击周菜单里的菜即可打开做法。

- 买菜单把包菜归到蔬菜菌菇，把牛肋条、牛肋排等漏分的肉和蔬菜归到正确分类，橄榄油进家里常备

- 酒单入口放在页头原有空白里，不再把一周菜单的下半截推出视口。

- 周菜单里已经排上的菜，切换菜品墙分类后仍显示自己的水彩缩略图；没有插画的菜继续用菜名首字。

### Internal / Tests

- Preview E2E now runs an authentication smoke check by default and skips docs-only PRs. The full preview suite and screenshots are available via manual dispatch.

- 本地开发和 CI 未配置数据库时，冰箱库存可使用进程内存储。

- Preview recipe screenshots capture the numbered step seals under whatever section heading the recipe uses, including 步骤 and workstation titles such as 烹煮.

- CI posts a webhook when the checks and preview-e2e workflows finish. Empty webhook secrets skip the call, and a failed post does not fail CI.

- Add a sticky PR status comment for checks, preview-e2e, and Vercel preview, with stale-head labeling and manual refresh; skip fork PRs.

- Prepare reusable open-source setup and contribution docs; require explicit Neon and Notion project configuration.

- E2E tests seed run-owned dishes and reserved future weeks, isolate parallel tests, and verify cleanup through a guarded test-only API. Await persisted mutations before reload/teardown, delete scoped children before parents, and use short fixture dish names.

### Changed

- 库存页移除「需要烹饪的推荐菜」，推荐集中在菜单页的「周菜单推荐」。
- 库存页「马上能吃」的食材只在该区显示，分类中省略这些食材及因此变空的分组。
- 周菜单只推荐至少匹配一项「有」或「快没了」食材的菜，推荐不足时留空提示，「换一道」「换一批」没有替代菜时保留当前推荐。
- 库存手动补充只需填写名称和日期，日期默认洛杉矶当天，库存状态、食用方式和分类由服务端填写。
- 语音输入移到库存名称框末尾，识别结果填入名称，等待用户提交。

- 「马上能吃」中该先用的食材标签显示小「先」徽标。

- 冰箱库存改为按 Notion 分类排列的紧凑标签。「快没了」以琥珀色圆点提示，「没了」从主视图隐藏，点击标签查看详情。「马上能吃」也采用紧凑标签。

- 手机周菜单按住菜品 450 毫秒后松手打开做法，做法底部可以移到其他餐次或从这顿删掉；按住后再移动超过 8 像素仍拖拽换餐。自定义条目仍打开长按菜单。从菜品墙打开的做法不变。

- 买菜单勾选的食材集中到最底部的「已购 / 已有」，取消勾选即回到原分类或「家里常备」。

- 买菜单对照冰箱库存自动勾选并划掉「库存已有」的食材；快没了的仍待买并标「库存快没了」。

- 周菜单空餐位补全星期与完整餐次的无障碍名称，可选餐位增加点按加菜提示，保持可见内容不变。

- 新增按周汇总的买菜单，支持食材分组、可选与家里常备折叠区，以及全家共享的采购勾选。

- 做法正文中的英文时间单位和可选标记以中文显示；桌面周菜单删除按钮常显，增大点击范围并增加朱红悬停与键盘焦点样式。

- 周菜单长按菜单适配 iOS 安全区域与动态视口，桌面小牌与长按菜单共用操作定义。

- 周菜单表头、长按菜单、移动选餐及无障碍标签的午餐显示统一为「午」。

- 做法隐藏空值、N/A 与默认 option 标签；无插画菜卡仅显示菜名前两个完整字符，避免遮挡已点标记。

- 周菜单菜名最多显示两行并保留完整提示，移动通知统一早餐／午餐／晚餐，做法时间以中文显示。

- 做法章节标题统一常用中文，食材清单改为朱红圆点并隐藏无地址的图片占位。

- 做法面板新增水彩封面、食材标签与添加入口，优化食材和步骤排版；插画边缘融入纸色。

- 修复同餐自定义名称重复：新增去重与唯一索引修复迁移、服务端检查和只读索引报告；手机印章小牌支持两行，弹层防碰撞并固定提交按钮，修正长按、拖拽提示及通知位置。

- 周菜单支持拖拽、键盘移动与手机长按「移到…」，重复餐次提示并回弹；手机长按菜单统一改名与删除，自定义测试改为串行。

- 修复窄屏选餐位测试被展开托盘遮挡的问题，隔离自定义条目测试的同周计数，并增加「寿司外卖」印章小牌截图；名称字数显示去除首尾空白。

- 「＋添加」改为宽桌面周菜单选餐位、窄屏底部餐次表，禁用重复餐次，新增菜品闪烁朱红光晕；无缩略图圆改为宣纸底、朱红边和毛笔字。

- 站名改为御膳房
- 按钮改为「＋添加」
- 周菜单板加宽并撑满视口高度：1440 宽 560、1920 宽 640、3440 宽 760；菜名改为 13px 小牌，× 只在悬停时出现
- 手机（<640）周菜单小牌隐藏缩略图，菜名 12px 最多两行，圆角 6px；星期列 36px
- 周菜单小牌没有插画时（平板及以上），显示同尺寸纸色圆和菜名首字
- 带鱼屏周菜单小牌字号 15px、缩略图 30px
- 「做法」改为朱色
- 手机分类栏隐藏横向滚动条，右侧 24px 渐隐到宣纸底

### Added

- 冰箱库存从 Notion 单向同步，库存页可看「马上能吃」。网站下线扫小票和拍食材入口，日常录入请用 Grok Bot 库存助手写入 Notion 后再同步。

- 库存页可用语音或拍照把食材加入校对列表，确认后才写入冰箱库存，并记住改过的品名对照。

- 可按冰箱库存推荐当周菜单，支持「换一道」「换一批」，以及把推荐菜加入空着的午餐或晚餐。

- 库存页和菜品墙按冰箱存货推荐「现在能做」和只差 1–2 样的菜，并标出库存里该先用的食材。

- 新增全家共用的冰箱库存页，可记录购买日期和备注，手动切换有／快没了／没了。部分食材放久了会标「该先用」。

- 新增只读酒单。登录后可从主导航进入，按基酒筛选，查看配料、步骤和出处。鸡尾酒随菜谱一起从 Notion 同步，不进入一周菜单和买菜单。

- 菜品墙支持「早餐」分类。Notion「主要食材种类」为早餐的菜归入该分类，可以加入任意餐次（含早餐）。分类里没有菜时，分类栏不显示。

- 支持自定义周菜单条目（外卖、聚餐等）：共用选餐表格，桌面弹层、手机底部面板可添加、改名、移餐及删除；同餐名称忽略大小写去重。

- 新 favicon

## [1.0.0] - 2026-11-08

### Added

- Notion 导入同步
- 菜单墙+分类
- 本周菜单
- 家庭账号登录
- 居酒屋换皮
- 53 张水彩插画

### Changed

- Neon 预览分支清理
