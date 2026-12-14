# 样式对应表：新 Viewer 的变量与原 Viewer CSS 的规则（VP-03）

规格第 8.8 节：原 Viewer 的设计是基线，新 Viewer 与它一致，偏离须记录原因。本文件是这条规定的账本：`srcts/src/pages/style.css` 里每个变量的值来自原 CSS 的哪条规则；原来散乱的取值合并成了哪一套；哪些地方因新架构无法照原样保留。

读法：

- 原 Viewer 的样式在 `inst/viewer/www/` 下：`custom.css`（4253 行，下称 C）、`coordviews.css`（1574 行，CV）、`hla_motifs.css`（HM）、`trekker.css`（TK）、`auth.css`（AU），页面的 R 代码（`inst/viewer/**/UI.R`、`shiny_UI.R`、`ui_page.R`）和 shinydashboard / AdminLTE 的皮肤。文件:行 指 `rebuild/main` 30b4b79b1 上的原文件，只读。
- 原 CSS 把 AdminLTE 的外观用 `!important` 逐条盖掉，取值在 C 的 `:root`（C:34–96）里有一套名字（`--c-*`、`--r-*`、`--shadow-*`、`--dur`、`--ease`、`--font-sans`），其余是散在规则里的字面值。新变量的值先取 `:root` 里那套，`:root` 没有的取规则里出现最多的值。
- 未测：本表只依据读代码和读 CSS 做成；新旧并排截图要等运行环境空出来（VP-04）。

## 1. 原设计的主要令牌（摘要）

| 项 | 原值 | 来源 |
|---|---|---|
| 主色（强调） | 暖橙 `#f97316`；底色档 `#fff4ec`、`#ffe4d1`、`#fbcfa8`、`#ffb27a`；深档 `#ea6a0f`、`#a74308` | C:54–60 |
| 结构蓝（链接） | `#2f6fd6`，悬停 `#1d4ea0` | C:50–51 |
| 页面背景 | `#f7f7f8`（暖纸色）；卡片、侧栏 `#ffffff` | C:37–38、292–300、530–541 |
| 文字 | 主 `#1c1c1e`，次 `#6b6b70`（再次 `#6f6f75`，已合并） | C:43–45 |
| 线 | 发丝线 `#ececec`，控件线 `#e0e0e0` | C:41–42 |
| 字体 | `-apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", "Helvetica Neue", Arial, sans-serif`；等宽 `"SF Mono", "Cascadia Code", ui-monospace, Menlo, Consolas, monospace` | C:93–95 |
| 字号体系 | 基础 14 px / 行高 1.5；标题 h1 26、h2 20、h3 16、h4 14、h5 13；表格 13、次要 12；图例与说明 11.5；小标 10.5；页标题 18（可视化页）或 22（Data info）；卡片标题 16 | C:104–123、625–640、1316–1324、1778–1789 |
| 圆角 | 6 / 8 / 10 / 14 / 药丸 | C:76–80 |
| 阴影 | 四档，色 `rgba(17,17,26,…)` | C:70–73 |
| 动效 | `.16s` + `cubic-bezier(0.16, 1, 0.3, 1)` | C:83–84 |
| 控件高 | 34 px（工具栏控件、按钮最小高） | C:88、1424 |
| 侧栏宽 | 230 px | C:280、1248 |
| 页边距 | `18px 26px` | C:540 |
| 卡片（box） | 白底、1 px `#ececec`、圆角 14、阴影 1；头 `15px 20px` 下接 1 px 线、标题 16/650；体 `18px 20px` | C:1287–1344 |

出现次数（只数 `custom.css` 与 `coordviews.css`，去掉注释后用 grep 数的行数）：`font-size` 12px 39 行、14px 30、13px 27、11px 23、11.5px 17、12.5px 13、10.5px 10、16px 5；`font-weight` 600 27、650 25、700 16、400 13、500 10；颜色变量 `var(--c-text-2)` 88、`--c-text` 85、`--c-border` 84、`--c-surface` 67、`--c-amber-700` 50。圆角与间距没有逐项计数（未测）。

## 2. 颜色

浅色值全部取自 C 的 `:root`，除非另有说明。

| 变量 | 值 | 来源 | 说明 |
|---|---|---|---|
| `--cnx-color-bg` | `#f7f7f8` | C:37 `--c-bg` | 内容区背景（C:534） |
| `--cnx-color-surface` | `#ffffff` | C:38 `--c-surface` | 卡片、输入框、按钮底 |
| `--cnx-color-sidebar` | `#ffffff` | C:36、299 `--c-white` | 侧栏是白色导轨。表格表头不再用它（原 DataTables 表头透明，C:1782） |
| `--cnx-color-canvas` | `#ffffff` | C:38 | 画布所在的卡片是白色 |
| `--cnx-color-text` | `#1c1c1e` | C:43 | |
| `--cnx-color-muted` | `#6b6b70` | C:44 `--c-text-2` | `--c-text-3`（`#6f6f75`，C:45，36 处使用）与它只差 4/255，合并 |
| `--cnx-color-border` | `#e0e0e0` | C:42 `--c-border-2` | 控件描边 |
| `--cnx-color-border-soft` | `#ececec` | C:41 `--c-border` | 卡片、分隔线。Data info 里的 `#e6e6ea`（C:3379–3386）合并到它 |
| `--cnx-color-hover` | `#f4f4f5` | C:39 `--c-surface-2` | 悬停与凹陷底。数据条轨道的 `#f2f2f5`（C:3391）合并到它 |
| `--cnx-color-pressed` | `#ecebeb` | C:40 `--c-surface-3` | 按下底 |
| `--cnx-color-accent` | `#f97316` | C:58 `--c-amber` | 主色：主按钮、选中下划线、聚焦边 |
| `--cnx-color-accent-soft` | `#fff4ec` | C:54 `--c-amber-50` | 侧栏选中胶囊、悬停行、聚焦光环 |
| `--cnx-color-accent-tint` | `#ffe4d1` | C:55 `--c-amber-100` | |
| `--cnx-color-accent-line` | `#fbcfa8` | C:56 `--c-amber-200` | 开启态的边。Data info 入口卡悬停边 `#f0ba92`（C:3402）合并到它 |
| `--cnx-color-accent-edge` | `#ffb27a` | C:57 `--c-amber-300` | Settings、info 按钮的边（C:834、1491） |
| `--cnx-color-accent-hover` | `#ea6a0f` | C:59 `--c-amber-600` | 主按钮悬停 |
| `--cnx-color-accent-strong` | `#a74308` | C:60 `--c-amber-700` | 选中文字、链接箭头。Data info 箭头 `#b94f05`（C:3401）合并到它 |
| `--cnx-color-on-accent` | `#1c1c1e` | C:1457 `.btn-primary` 文字 | 主色底上的字是深色，不是白色 |
| `--cnx-color-link`、`-link-hover` | `#2f6fd6`、`#1d4ea0` | C:50–51 | |
| `--cnx-color-ok` | `#16a34a` | C:63 | |
| `--cnx-color-warning` | `#d97706` | C:64 | Builder 的"需注意"状态色（原 `notice-line`） |
| `--cnx-color-danger` | `#dc2626` | C:65 | 错误文字、非法输入的边（C:1935）。`--c-error-700`、`--c-error-100` 暂无用处，未引入 |
| `--cnx-color-bar` | `#ef944e` | C:3392 | Data info 条形图的缺省填充（分类有配色时用配色） |
| `--cnx-color-float` | `rgba(255,255,255,.9)` | CV:1176–1178 | 画布上浮出的面板 |
| `--cnx-color-scrim` | `rgba(28,28,30,.48)` | C:1906 | 对话框背景遮罩 |
| `--cnx-color-tip` / `-tip-text` / `-tip-line` / `-tip-fill` | `rgba(28,28,30,.82)`、`#fff`、`rgba(255,255,255,.22)`、`rgba(255,255,255,.12)` | CV:805–843 `.cv-tip`、`.cv-tip-btn` | 悬停卡与图表提示是深色半透明 |
| `--cnx-color-select-line`、`-select-fill` | `#ff7013`、`rgba(255,112,19,.07)` | `cell_views.js:3836–3840` `strokeOutline` | 套索与框选的描边与填充 |
| `--cnx-color-focus` | `#f97316` | C:1431 | 键盘焦点环 |

画布和图表的缺省值：

| 变量 | 值 | 来源 | 说明 |
|---|---|---|---|
| `--cnx-point-none` | `#7b8794` | `cell_views.js:11943` | 没有颜色可用时的点色（图表以外） |
| `--cnx-point-other` | `#cccccc` | `cell_views.js:1270、3148`；`immune_repertoire/server.R:250` | 缺失、"Other" 的灰 |
| `--cnx-point-boundary` | `#1f2937` | `cell_views.js:1973、3781` | 选中细胞的轮廓 |
| `--cnx-point-highlight` | `#0f172a` | `cell_views.js:3872` 悬停环 | |
| `--cnx-point-molecule` | `#ea6a0f` | 原 Viewer 没有分子层 | 取原强调色的深档 `--c-amber-600`；原先的 `#d55e00` 是自选配色 |
| `--cnx-point-size`、`-opacity` | `4`、`1` | `cell_views.js:334–336` `DEFAULT_POINT_SIZE`、`pointOpacity` | 与原值相同 |
| `--cnx-chart-box` | `#555555` | `cerebro-charts.js:18` `BOX` | 小提琴的箱线 |
| `--cnx-chart-fallback` | `#898989` | `cerebro-charts.js:19` `GREY` | 图表里无分组的点 |
| 图表的网格、坐标轴、刻度、标题、底 | 取 `--cnx-color-border-soft`、`-border`、`-muted`、`-text`、`-surface` | `cerebro-charts.js:16–17`：`#ececec #e0e0e0 #6b6b70 #1c1c1e #ffffff`，对应 `--c-border --c-border-2 --c-text-2 --c-text --c-surface` | 与原图表读的是同一组变量 |

## 3. 字体、字号、字重

| 变量 | 值 | 来源 / 合并了什么 |
|---|---|---|
| `--cnx-font-family` | 见 §1 | C:93–94。图表原先另有一条 `"Segoe UI Variable", "Segoe UI", …`（`cerebro-charts.js:13`），并入这一条 |
| `--cnx-font-mono` | 见 §1 | C:95；颜色输入框的 hex、条码 |
| `--cnx-font-size` | 14px | C:105；侧栏项、控件、按钮、`.control-label` |
| `--cnx-font-size-table` | 13px | C:1778 表格、C:1947 通知、C:123 h5；并入 12.5（14 处）、13.5 |
| `--cnx-font-size-small` | 12px | C:1785 表头、C:317 小标题；并入 12.5 的次要文字 |
| `--cnx-font-size-caption` | 11.5px | CV:951 图例、CV:808 悬停卡；并入 11（26 处）、11.5 |
| `--cnx-font-size-micro` | 10.5px | C:1001、CV:164 大写小标；并入 9、9.5、10 的徽标 |
| `--cnx-font-size-title` | 16px | C:1321 box 标题、C:121 h3；并入 17（C:3395 `.dataset-overview h3`） |
| `--cnx-font-size-page` | 18px | C:625–630 可视化页的 h1 |
| `--cnx-font-size-section` | 20px | C:120 h2、C:1885 模态标题 |
| `--cnx-font-size-heading` | 22px | C:543、1262 页标题（Data info）；并入 21 |
| `--cnx-font-size-display` | 26px | C:119 h1、C:3376 数据集标题、C:1410 值卡；并入 28 |
| `--cnx-font-size-stat-max` | 36px | C:3382 `clamp(26px, 2.7vw, 36px)` 的上界 |
| `--cnx-font-weight` / `-medium` / `-strong` / `-heading` / `-bold` | 400 / 500 / 600 / 650 / 700 | 原有 400 450 500 600 650 675 700 750 800 900；450 并入 500，675 并入 650，750 及以上并入 700 |
| `--cnx-line-height`、`-tight` | 1.5、1.25 | C:106；C:114（标题）。1.35、1.45、1.55 并入 1.5 |
| `--cnx-letter-spacing-heading`、`-kicker`、`-display` | `-0.011em`、`0.06em`、`-0.02em` | C:115、1003（小标）、1264（页标题） |

## 4. 间距、形状、尺寸

间距收成 2 / 4 / 6 / 8 / 10 / 12 / 16 / 20 px 一档（`--cnx-space-0` … `-7`）。原来的 3、5、7、9、11、13、14、15、18、22、24 px 各取最近的一档（相差不超过 2 px），个别需要保持不变的整体尺寸另设变量（下表）。这是本次整理中唯一会让某处与原来差 1–2 px 的地方；要全部逐像素一致，需要并排截图后再逐处校。

| 变量 | 值 | 来源 |
|---|---|---|
| `--cnx-page-pad-y`、`-x` | 18px、26px | C:540 `.content-wrapper` |
| `--cnx-card-pad-y`、`-x`、`-head-pad-y` | 18px、20px、15px | C:1314、1338 box 头与体 |
| `--cnx-control-height` | 34px | C:88 `--c-toolbar-control-height`、C:1424 `.btn` |
| `--cnx-control-pad-y`、`-x` | 6px、12px | C:748–749 工具栏控件内边距 |
| `--cnx-button-pad-y`、`-x` | 7px、16px | C:1423 `.btn` |
| `--cnx-button-small-height` | 30px | C:1435 `.btn-sm` |
| `--cnx-nav-pad-y`、`-x`、`-margin-x` | 9px、14px、10px | C:458–460 侧栏项 |
| `--cnx-radius-xs`、`--cnx-radius`、`-radius-md`、`-radius-lg` | 6、8、10、14 px | C:76–79。3、4、5 px（20 处）并入 6 |
| `--cnx-radius-round` | 50% | 色点、圆形按钮 |
| `--cnx-line-width`、`-rule-width`、`-outline-width` | 1px、2px、2px | 描边；下划线 C:1364；焦点环 C:1431 |
| `--cnx-stroke-width` | 1.6px | `cell_views.js:3836` 选区描边 |
| `--cnx-shadow-1` … `-4` | 原值 | C:70–73 |
| `--cnx-shadow-drawer` | `-12px 0 34px rgba(0,0,0,.16)` | C:877 设置抽屉 |
| `--cnx-shadow-focus` | `0 0 0 3px var(--cnx-color-accent-soft)` | C:1564 聚焦光环 |
| `--cnx-sidebar-width`、`-sidebar-narrow` | 230px、320px | C:280；C:2468 起窄屏 `min(84vw, 320px)` |
| `--cnx-drawer-min`、`-max` | 400px、480px | C:869 `clamp(400px, 30vw, 480px)` |
| `--cnx-toolbar-min` | 76px | C:644 |
| `--cnx-control-min` | 140px | C:3718 `--c-field-min` |
| `--cnx-notice-width` | 340px | C:1938 |
| `--cnx-stat-min`、`-panel-min`、`-measure`、`-share-columns` | 145px、350px、85ch、`minmax(80px,1fr) minmax(55px,1.35fr) 100px` | C:3379、3382、3376、3388 Data info |
| `--cnx-about-width`、`-about-logo-width` | 820px、340px | C:3670–3680 |
| `--cnx-dot-size` | 9px | CV:1048 `.cv-dot` |
| `--cnx-ramp-width`、`-ramp-height` | 240px、10px | CV:1154–1157 `.cv-grad` |
| `--cnx-range-input` | 64px | CV:1135 `.cv-img-number` |
| `--cnx-cellcard-width` | 280px | CV:814 `.cv-tip` 最大宽 |
| `--cnx-track-height` | 8px | C:3390 条形轨道 |
| `--cnx-list-max` | 240px | C:453 选项菜单最大高 |
| `--cnx-layer-float/-nav/-scrim/-drawer/-notice/-menu` | 6、1030、1590、1600、1710、3000 | CV:809；C:237；C:870 之下；C:866；C:1872；C:1600 selectize 菜单。只保留相对次序 |
| `--cnx-duration`、`-duration-fast`、`-ease` | `.16s`、`.12s`、`cubic-bezier(.16,1,.3,1)` | C:83–84；C:841、858 |
| `--cnx-opacity-off`、`-ghost` | .45、.7 | CV:145 `.cv-disabled`；CV:1004 隐藏图例项的色点 |

没有从原 CSS 取值、沿用 VP-01 的尺寸变量（新架构自己的部件，原 Viewer 没有对应物）：`--cnx-canvas-min/-tall/-specialist`（画布最小高，原 Viewer 用 `fill_height.js` 按视口量）、`--cnx-preview-width/-height`（Builder 预览）、`--cnx-label-min`、`--cnx-percent-min`、`--cnx-bar-width`、`--cnx-output-width`、`--cnx-target-min`（Builder 的点击目标高度）、`--cnx-swatch-size`（色板）、`--cnx-row-height`（虚拟表的行高 24 px，原 DataTables 一行约 40 px，见 §7）、`--cnx-dialog-width`。

## 5. 部件与原规则的对应

| 新部件（类名） | 对应原部件 | 原规则 |
|---|---|---|
| `.cnx-sidebar`、`.cnx-brand`、`nav button` | 白色导轨、品牌块、圆角菜单项、琥珀选中胶囊 | C:292–309、391–415、454–482 |
| `.cnx-sidebar .cnx-select` | 侧栏数据集选择器 | C:425–453 |
| `#cnx-main` | `.content-wrapper` | C:530–541 |
| `.cnx-notice` | `.shiny-notification`（右下角卡片） | C:1938–1950 |
| `button` | `.btn`、`.btn-default` | C:1418–1451 |
| `.cnx-primary`、`.bld-build` | `.btn-primary` | C:1454–1470 |
| `.cnx-settings-button` | `.cerebro-more-btn`（琥珀 Settings 按钮） | C:825–862 |
| `input`、`select` | `.form-control`、`.selectize-input` | C:1532–1566、730–764 |
| `.cnx-label` | `.control-label` | C:723–729、1658–1671 |
| `.cnx-card` | `.box` + `.box-header` + `.box-body` | C:1287–1344 |
| `.cnx-controls` | `.cerebro-viz-toolbar`（带边框的工具栏卡片） | C:641–653 |
| `.cnx-canvas-frame` | 装画布的 box | C:1287–1301 |
| `.cnx-select`、`.cnx-select-list` | selectize 输入框与下拉 | C:1594–1627 |
| `.cnx-chosen` | selectize 多选的芯片 | C:1629–1656 |
| `.cnx-slider` | `.irs--shiny`（暖色滑块） | C:1680–1690 |
| `.cnx-drawer`、`.cnx-section`（抽屉内） | `.cerebro-settings-drawer`、`.cerebro-settings-section` | C:863–1008 |
| `.cnx-info-button` | `.btn-xs[id$="_info"]` 的 info 钮 | C:1477–1493 |
| `.cnx-table`、`.cnx-paged`、`.cnx-result table.dataTable` | DataTables | C:1775–1863 |
| `.cnx-tabs`、`.cnx-immune-tabs` | `.nav-tabs`（下划线式） | C:1735–1759、1347–1386 |
| `.cnx-legend` | 图例一行 | CV:947–1061 |
| `.cnx-channels`、`.cnx-channel-*`、`.cnx-scale-bar` | 显微图的通道面板与比例尺（`.cv-ome-ctl`、`.cv-ome-panel`、`.cv-ome-row`、`.cv-ome-scale`，8.8.0 `coordviews.css`） | 8.8.0 CV:1263–1420 |
| `.cnx-split*`、`.cnx-overview*`、`.cnx-channel-stack`、`.cnx-channel-plane*`、`.cnx-channel-right` | 拆分分隔线、概览框、Z/T 滑块、右侧勾（`svg.cv-ome-split`、`.cv-mini.has-image`、`.cv-ome-stack`、`.cv-ome-plane*`、`.cv-ome-right`，8.8.0 `coordviews.css`）；偏离：Split 钮按下的颜色旧版浅蓝（`#e8f1fb`、`#9ec5e7`）改为 `--cnx-color-accent-soft`、`--cnx-color-accent-edge`（与别的开关一致）；新变量 `--cnx-split-grip`（分隔线条的宽，18px 即旧版 9px 的左右各一）、`--cnx-split-glow`、`--cnx-color-split-line`、`--cnx-color-split-edge`、`--cnx-color-frame-halo`、`--cnx-color-frame-fill`（取旧版的白线、`#374151` 圆钮边、`rgba(0,0,0,.6)` 晕边、`rgba(249,115,22,.14)` 框填充，暗色主题不另给值） | 8.8.0 CV:556–590、1327–1343 |
| `.cnx-colorbar`、`.cnx-ramp` | `.cv-cbar`、`.cv-grad` | CV:1149–1163 |
| `.cnx-cellcard` | `.cv-tip`、`.cv-tip-pinned`、`.cv-tip-btn` | CV:805–843 |
| `.cnx-composition`、`.cnx-clonotypes`、`.cnx-linked-bar`、`.cnx-spatial-corner` | 画布上的浮出面板 | CV:1167–1183 |
| `.cnx-datainfo` 及其子类 | `.dataset-*` | C:3375–3402 |
| `.cnx-about` | `#about` | C:3670–3712 |
| `.cnx-hla-warning` | 琥珀提示条 | C:777–790 `.cerebro-gene-validation` |
| 登录页 | `auth.css` 的数值 | AU:1–116 |

## 6. 深色主题的派生

原 Viewer 没有深色主题（`prefers-color-scheme`、`data-theme`、"dark" 在五份 CSS 里都不出现）。保留新架构的 `data-theme` 机制，深色值由原浅色值派生，规则如下，不另选配色：

- 中性色角色对调：原文字色 `#1c1c1e` 作卡片底，原背景 `#f7f7f8` 的位置给 `#141416`（比卡片更深），原文字 `#f4f4f5`（即原 `--c-surface-2`）；次要文字 `#a1a1a8`；线 `#2c2c30`、`#3a3a3f`，悬停 `#26262a`，按下 `#303034`，均为同一冷灰色相上的明度递进。
- 强调色 `#f97316` 不变；浅底档（50 / 100 / 200 / 300）换成它在深底上的低亮度混合（`#33210f`、`#4a2c17`、`#6b3a1a`、`#8a4a1f`）；深档文字 `#a74308` 换成同一色阶的浅档 `#ffb27a`（原 `--c-amber-300`），悬停 `#fb8a3c`。
- 链接蓝、状态色用同一色系的 400 档（原值是 Tailwind 的 600 档）：链接 `#7aa7ee`、成功 `#4ade80`、警告 `#f59e0b`、错误 `#f87171`。
- 阴影：原阴影色 `rgba(17,17,26,…)` 在深底上看不见，换成 `rgba(0,0,0,…)` 并加深。
- 画布：点的缺省色在深底上换成可读的一档（none `#9aa5b1`、other `#6b6b70`），轮廓与悬停环取浅色（`#e5e7eb`、`#f9fafb`），分子层取 `#ffb27a`。

深色只改变量，不复制规则（`check-style` 检查：深色块里只能有 `--cnx-color-*`、`--cnx-point-*`、`--cnx-chart-*`、`--cnx-shadow-*`）。深色值未经屏幕核对，对比度未算（未测）。

## 7. 无法保留原样的地方，和还没对齐的地方

分两类：A 是因新架构无法照原样做，B 是纯 CSS 做不到、要改页面结构，留给 VP-05（逐项见 `visual-diff.md`）。

A. 因新架构必须改

1. **图标**：原侧栏每项带 Font Awesome 图标并按页配色（C:483–509）。新架构不带字体图标库；可以用内联 SVG 复刻，这一步要改 TSX，不是样式层的事（见 B）。
2. **选项下拉与多选芯片**：原来是 selectize（含搜索、芯片）。新架构自己写 `Select`（单选，无搜索）；样式已按 selectize 的外观做（输入框、菜单、选中胶囊），行为不同。多基因选择器上万个基因不能全进 DOM，需要自写的虚拟列表（`GeneSelector`），外观收成 selectize 样子由 VP-05 做。
3. **表格行高**：原 DataTables 行约 40 px（`13px` 字、`10px 14px` 内边距）；新虚拟表 `rowHeight` 是 TypeScript 里的数值（24 px），单元格内边距在 CSS 里。要完全一致需同时改 `VirtualTable` 的默认行高，会影响 e2e 对行数的断言，留给 VP-05 与测试一起改。
4. **页面框架**：原 shinydashboard 的 `.main-header`（收成 0 高）、折叠按钮突片、移动端汉堡钮在新架构里没有对应 DOM；CSS 已把窄屏断点（767 px）、侧栏宽度与滑入照原样做，突片和折叠要在 TSX 里加。
5. **数据集加载进度**：原卡片的百分比来自 R 侧加载阶段（`shiny_server.R:1310`）；新架构由浏览器取文件，没有这个阶段（`visual-diff.md` F-21）。
6. **设置抽屉**：原来宽屏时不是模态且可水平拖动（C:863–974、`settings_drawer.js`）；新 `Drawer` 控件是模态加焦点陷阱（规格第 8 节的可访问性约定）。尺寸、圆角、阴影已按原样，行为差异留给 VP-05 裁定。
7. **深色主题**：原 Viewer 没有；见 §6。

B. 纯 CSS 做不到，待 VP-05 改页面结构（清单见 `visual-diff.md`）

- 侧栏的 logo、版本号 "v…" 前缀、Preferences 区、折叠突片；顶部页标题行（h1 + 副标题 + Info 按钮）；box 的 "info" 文字钮与模态；图例改成画布上方一行；Share 钮和对话框；选区状态条的引导态；Data info 的欢迎语；菜单顺序与 "HLA & TCR Motifs" 大小写；开关（materialSwitch）控件；Immune / HLA 的同级 tab 结构。
- 术语与文案（"Dataset" 对 "Data set"、"Point opacity" 对 "Opacity" 等）不属于样式，一律在 `visual-diff.md` 里。

C. 取值上的已知偏差

- 间距收成 8 档，与原值最多相差 2 px（§4）。
- 字号、字重、圆角合并了近似值（§3、§4）；`#6f6f75`、`#e6e6ea`、`#f2f2f5`、`#f0ba92`、`#b94f05` 并入相近的变量，色差在肉眼不可分的范围，但没有并排对过。
- 字体栈的 "Segoe UI Variable"（图表）并入页面字体栈（§3）。
- 画布内部（点、选区、坐标轴文字）是 WebGL / Canvas 绘制，不经 CSS；其颜色走 `readTokens`，已取原值（§2）。

## 8. 还需要运行才能验证的

- 新旧并排截图（同一数据集、同一状态）核对 §2–§5 的取值是否真的看起来一致。
- 深色主题的对比度与观感。
- 窄屏（767 px 以下）侧栏滑入与遮罩。
- 首帧与切换数据集重测（`tools/perf/viewer/measure.mjs`），对照第 10.5 节预算。本次改动只有样式表与 `inst/web/dist` 的重建，对首帧和切换的影响未测。
