# 新旧 Viewer 逐页结构差异（静态，VP-03 / VP-04 静态部分）

规格第 8.8 节：原 Viewer 的设计是基线，新 Viewer 与它保持一致，偏离须记录原因。本文逐页列出新 Viewer（`rebuild/main` 30b4b79b1 加 VP-03 的样式表改写）与原 Viewer（`inst/viewer/`）在结构、菜单、控件位置、术语与文案上的差异，并给出每一项该怎么处理。取值层面的对应见 `style-map.md`。

## 依据与限度

- 依据只有读代码：原 Viewer 的 R 与 JS 源码（`inst/viewer/**`、`inst/viewer/www/*.css`）和新 Viewer 的 TS 源码（`srcts/src/**`）。两边都没有运行过。
- 并排截图未做（机器上有性能测量在跑，不能启动浏览器与 Shiny）。每一项里和颜色、字号、间距、对齐有关的结论，凡带"待截图确认"的，都等并排截图后才能定。
- 各表的"新 Viewer"列读的是 VP-03 之前的 `style.css`（侧栏灰底、蓝色选中等）。VP-03 已按 `style-map.md` 把这些取值改成原值，所以表里"新版是蓝底、灰底"一类样式描述现在已过时；结构类差异（缺哪个部件、哪段文案不同、哪个控件的形态不同）不受影响。
- 表由三份只读核对合并而成，每份各自覆盖若干页，页内编号互相独立（F-、DI-、GR-、GI-、CM-、AB-、CP-、LG-；C-、PJ-、LV-、GE-、SP-、TK-；NAV-、RT-、MG-、ME-、EP-、EX-、IR-、HL-、TJ-）。引用的文件:行 以那一刻的文件为准，原 Viewer 行号对应 `rebuild/main` 30b4b79b1。

## 判定的含义

- **保留原设计**：新版现状与原设计不同，处理方式是改回原设计（VP-05）。注意这一格表示"应该怎么做"，不是"新版现在已经这样"。
- **保留原设计（已一致）**：代码上确认两边相同，不用动。
- **因新架构必须改（原因）**：原设计在新架构下做不到或代价过大，原因写在括号里。目前共 13 处。
- **待截图确认**：只靠读代码判断不了，等并排截图后再定（31 处）。
- 统计（按"判定"列文字粗数）：保留原设计 274 次（含"已一致"34 次）、因新架构必须改 13 次、待截图确认 31 次。

## 目录

- 第一部分：页面框架与菜单、Data info、Groups、Gene ID conversion、Colour management、About、公共部件（选中细胞表、状态栏、导出、详情卡、info 按钮、设置抽屉、Share、图例）、Login。
- 第二部分：共有部分（工具栏、Settings 抽屉、图例、色标、面板标题、panebar、选区、点大小、背景图、RGB、基因选择器）、Projection、Linked views、Gene expression、Spatial、Trekker。
- 第三部分：菜单位置与图标、结果表页骨架、Marker genes、Most expressed genes、Enriched pathways、Extra material、Immune repertoire、HLA & TCR Motifs、Trajectory。

# 第一部分


> 路径简写：旧文件相对 `inst/viewer/`（`custom.css` 即 `www/custom.css`），新文件相对 `srcts/src/pages/`，`ui/*` 为 `srcts/src/ui/`。`style.css` 读到的是改写前的版本，样式数值只作参照。"VP-05"指按旧设计改新 Viewer 的那一步。

## 1. 页面框架与菜单

### 1.1 整体、侧栏、顶栏

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| F-01 | 整体布局 | shinydashboard `dashboardPage`（`ui_page.R:54`）。侧栏 `position:fixed`、白底 `#fff`、右边线 `#ececec`、宽 230px（`custom.css:292-300,1247`）。`.content-wrapper` 是唯一滚动容器，底色 `#f7f7f8`，padding `18px 26px`（`custom.css:530-545,559`）。 | CSS grid `230px 1fr`（`style.css:136`）。侧栏底 `#f3f4f6`、右边线 `#d1d5db`、padding 12px（`:139`）。`#cnx-main` 底 `#fff`、padding 12px、`overflow:auto`（`:148`）。 | 保留原设计 | 侧栏改白底 + `#ececec` 细线。内容区改 `#f7f7f8` 底，卡片为白色，padding `18px 26px`。单滚动容器新版已满足。 |
| F-02 | 顶栏 | 无。`dashboardHeader(title=NULL)` 被压成 0 高（`ui_page.R:59`，`custom.css:215-231`），不占位。 | 无顶栏。 | 保留原设计（已一致） | 无。 |
| F-03 | 折叠按钮 | 桌面端侧栏右缘垂直居中有一枚 20×42 的突片，右侧圆角 10px，底色 `--c-surface-3`，内有 chevron。悬停变琥珀 `#ffe4d1`。点击后侧栏左移滑出，折叠时突片贴左边（`custom.css:232-272`）。 | 桌面端没有折叠。只有 <720px 才有文字钮 "Menu"（`shell.tsx:119-122`）。 | 保留原设计 | 加边缘突片和折叠态（grid 第一列变 0）。≥720px 也能折叠。窄屏见 F-18。 |
| F-04 | 品牌 / logo | 内联 SVG 字标 `www/cerebronexus.svg`（Cerebro 为 `#1c1c1e`，Nexus 为 `#ea6a0f`），宽 188px，padding `18px 20px 12px`（`ui_page.R:62-82`，`custom.css:391-402`）。 | 纯文字 `<strong>{title}</strong>`（`shell.tsx:125-128`），无 logo。 | 保留原设计 | `inst/web/login/logo.svg` 与 `cerebronexus.svg` md5 相同，可直接复用。把 SVG 随页面或静态资源给到 shell。 |
| F-05 | 版本号 | `"v" + 版本`，绝对定位在 logo 下方，右对齐，宽 188px，9px 字，色 `--c-text-2`（`ui_page.R:43-52`，`custom.css:403-415`）。 | `<small>{version}</small>`，没有 "v" 前缀（`shell.tsx:127`，`start.tsx` 的 `boot.version`）。 | 保留原设计 | 加 "v" 前缀，位置和字号照旧。 |
| F-06 | 数据集切换器 | 标签 **"Dataset"**，selectize。仅 >1 个文件才出现。下方 1px 分隔线，margin `0 14px 10px`，输入框 min-height 40px，选项可换行（`shiny_server.R:1134-1157`，`custom.css:425-453`）。 | 标签 **"Data set"**，自写 `Select`，`entries.length >= 2` 才出现（`shell.tsx:129-136`）。 | 保留原设计 | 标签改 "Dataset"。外观按 selectize 的输入框样式（40px 高、右侧箭头）。type-to-search 是行为，样式不受影响。 |
| F-07 | 菜单项顺序 | Data info → Projection → Linked views → Groups → Marker genes → Most expressed genes → Enriched pathways → Extra material → Immune repertoire → Trajectory → Spatial → Trekker → HLA & TCR Motifs → **Gene expression** → Gene ID conversion → Colour management → About（`ui_page.R:91-160`）。 | Data info → Projection → Linked views → Groups → **Gene expression** → Spatial → Trekker → Trajectory → Immune repertoire → HLA & TCR motifs → Marker genes → Most expressed genes → Enriched pathways → Extra material → Gene ID conversion → Colour management → About（`shell/pages.ts:19-37`）。 | 保留原设计 | 重排 `PAGES`。Gene expression 移到 HLA 之后。Marker、Most expressed、Enriched、Extra 移到 Immune 之前。Immune、Trajectory、Spatial、Trekker、HLA 按旧序。 |
| F-08 | 菜单文案 | 全部文案见 F-07 行。 | 与旧一致，只有两处不同。`HLA & TCR motifs`（旧 `HLA & TCR Motifs`，`ui_page.R:141`）。另外多一个 `Load data` 项（`pages.ts:42`，仅允许上传时出现，且排在最前）。 | 保留原设计 | "Motifs" 的 M 大写。"Load data" 的位置见 DI-03。 |
| F-09 | 菜单图标 | 每项一个 Font Awesome 图标，宽 18px，右距 15px，14px。Data info `info`，Projection `home`，Linked views `link`，Groups `layer-group`，Marker `list-alt`，Most expressed `bullhorn`，Enriched `sitemap`，Extra `gift`，Immune `dna`，Trajectory `route`，Spatial `map-pin`，Trekker `map-marked-alt`，HLA `fingerprint`，Gene expression `signal`，Gene ID `barcode`，Colour `palette`，About `at`（`ui_page.R:91-160`）。图标按页固定色：`#3b82f6` `#f59e0b` `#10b981` `#8b5cf6` `#ec4899` `#14b8a6` `#ca8a04` `#ef4444` `#0891b2` `#06b6d4` `#6366f1` `#84cc16` `#d946ef` `#64748b` `#0d9488` `#2563eb` `#be185d`（`custom.css:483-509`）。 | 无图标，菜单项是纯文字 `<button>`（`shell.tsx:139-152`）。 | 保留原设计 | 用内联 SVG 画同样的 17 个图标和颜色，不必引入 FA 字体。按页 id 对应旧 `data-value`。 |
| F-10 | 菜单项样式 | `a` padding `9px 14px`，margin `2px 10px`，圆角 8px，14px/450。悬停底 `--c-surface-2 #f4f4f5`。**选中**为琥珀胶囊：底 `#fff4ec`，字 `#a74308`，字重 600，无左竖线（`custom.css:454-482`）。 | 按钮 padding `4px 8px`，圆角 4px。悬停 `#e5e7eb`。选中为蓝底 `--cnx-color-accent-soft`，字重 600（`style.css:142-145`）。 | 保留原设计 | 改成上述尺寸，选中用琥珀胶囊。 |
| F-11 | 侧栏纵向结构 | 品牌 → 切换器 → 菜单（可独立滚动）→ **Preferences 块贴底**，上方 1px 分隔线（`custom.css:303-321`）。 | 品牌 → 切换器 → 菜单 → 主题按钮，整个侧栏一起滚动（`shell.tsx:124-156`，`style.css:139`）。 | 保留原设计 | 菜单区 `flex:1; overflow-y:auto`，Preferences 固定在底部。 |
| F-12 | Preferences 区 | 标题 "Preferences"（12px/600，色 `--c-text-2`）。4 个开关（`load_data/preferences.R:6-61`）：① `GPU acceleration`（默认开，提示 "Draws plots with WebGPU or WebGL. Off uses the CPU."）。② `Show all panels`（仅无 GPU 浏览器显示，提示 "This browser has no GPU, so Spatial and Linked views show 2 panels at a time. On shows as many as you pick; it can be slow."）。③ `Cell tooltips`（默认开，提示 "Shows a cell's details on hover. A click still pins them."）。④ `Highest expression on top`（提示 "Gene expression draws the highest values on top. Off keeps the input order."，与 Gene expression 页同名设置双向同步）。 | **整块没有**。只有一个"Theme: auto/light/dark"按钮（`shell.tsx:56-67`）。Gene expression 页和 Linked views 页各有自己的 "Highest expression on top" 复选框（`expression/expression.tsx:182`，`linked/controls.tsx:132`）。 | 保留原设计 | 在 shell 加 Preferences 块，状态存 shell store 并被各页读取。①对应渲染后端开关，③控制悬停卡片是否出现，④替换页内复选框的默认值并双向同步，②看新版是否保留 2 面板上限（见 CP-18）。 |
| F-13 | 开关样式 | 自绘 toggle：30×18px，圆角 10px，关 `#d1d5db`，开琥珀 `#f97316`，滑块 14px 白圆，行高 min 28px，标签 12.5px，开关在右（`custom.css:322-345`）。 | 无开关控件。其他页用原生 checkbox（如 `groups.tsx:198`、`expression.tsx:182`）。 | 保留原设计 | 在 `srcts/src/ui/` 加一个 `Switch`，供 Preferences、Groups 的 "Show table"、选中表的两个开关共用（旧 `materialSwitch`）。 |
| F-14 | 每项的 "i" 说明气泡 | 标签后跟一个 12px 的斜体衬线 "i" 圆环。悬停、聚焦、点击后，在行上方弹出深色气泡（`rgba(17,24,39,.94)`，白字 12px，圆角 8px，宽度同行），点击切换（`custom.css:349-388`）。 | 无。`ui/section.tsx` 的 "i" 是另一种控件，见 CP-05。 | 保留原设计 | 随 Preferences 一起做。 |
| F-15 | 主题切换 | 旧版没有暗色主题，只有一套浅色。 | `ThemeToggle` 按钮 "Theme: auto/light/dark"（`shell.tsx:56-67,156`），`style.css:97-122` 带暗色变量。 | 待截图确认 | 旧无此项，需用户裁定是否保留。保留的话入口建议放进 Preferences 区。 |
| F-16 | 内容区页面标题 | 可视化页和 Groups/Colour management：`div.cerebro-viz-page-heading`，h1 18px/650，加一行 12.5px 灰色副标题和右侧 "Info" 按钮（`shiny_UI.R:100-110`，`custom.css:619-640`）。Data info：`h1 "Data info"` 22px/700（`load_data/UI.R:6`，`custom.css:1261-1268`）。Gene ID、About 无 h1（About 用 `titlePanel` h2）。 | 所有页**都没有**页标题行。只有 Data info 的 h2（数据集名）和 About、Gene ID 的 h2（`datainfo.tsx:134`，`R/vapp_about_ui.R:62`，`R/vapp_geneid_ui.R:11`）。 | 保留原设计 | 每页补页标题行，各页的标题和副标题文案见本文档各页。 |
| F-17 | 通知 | Shiny 通知：右下角 `bottom/right 24px`，宽 340px 的白卡片，圆角 10px，阴影，14px 16px padding（`custom.css:1938-1950`）。文案：`This dataset has a single view. Showing Projection.`、`This page is unavailable for the selected dataset. Showing Data info.`（6s 自动消失，`shiny_server.R:2749-2756`）、`The link names the dataset "…", which this app does not have, so another dataset is shown. Links use the dataset id, not the file name.`（warning，不自动消失，`:1024-1031`）、`The dataset could not be loaded. Choose another dataset or reload the app.`（error，不自动消失，`:1567`）。 | `main` 顶部一条黄色横幅，带 × 关闭，不自动消失（`shell.tsx:158-167`，`style.css:149`）。文案：`This data set has only one view.`、`This page is not available for the selected data set.`、`The data set in the link does not exist; another one is shown.`（`pages.ts:57,59,121`）。加载错误是页内一行红字，替换页面（`shell.tsx:96-100`）。 | 保留原设计 | 位置、卡片样式、自动消失按旧的来。文案按旧版逐字（"dataset"、"Showing Projection."等），链接指向不存在数据集的那条旧文案较长，需要补全。 |
| F-18 | 窄屏 | 断点 **767px**。内容 padding `56px 14px 12px`。汉堡钮固定在**左上**，40×40，白底圆角 8px，三道线。侧栏宽 `min(84vw,320px)`，从左滑入（`.22s`），侧栏右上有 36px 的 × 关闭钮，带遮罩 `rgba(28,28,30,.36)`。页面向下滚动时汉堡钮上滑隐藏（`custom.css:2462-2605,4147-4159`）。 | 断点 **720px**。"Menu" 文字钮固定在**右上**（`style.css:233-238`）。侧栏宽 240px，遮罩 `rgba(0,0,0,.35)`，Esc 或点遮罩关闭（`shell.tsx:77-86`），无 × 钮。 | 保留原设计 | 断点改 767px，汉堡钮左上，侧栏宽 `min(84vw,320px)`，加 × 钮和滚动隐藏。 |
| F-19 | 启动遮罩 | `#cerebro-startup` 全屏：200px logo + "Opening workspace…" + 隐藏的 "Reload" 按钮，底色 `#f7f7f9`（`ui_page.R:303-333`，样式内联在 `:211`）。页面首帧前先显示它。 | 无。页面是空 `<div id="cnx-app">` 直到脚本挂载（`R/vapp_app.R:31`）。 | 保留原设计 | 在静态外壳里放同样的遮罩，shell 挂载后移除。 |
| F-20 | 数据集加载卡片 | 全屏遮罩（侧栏区之外，`left:230px`），模糊，居中卡片宽 430px（`viewer-shell.js:1335-1352`，`custom.css:1988-2036`）：kicker "Loading dataset"，数据集名 20px/675，细节行（默认 "Preparing dataset"），7px 琥珀进度条，左 "N%" 右 "x.x s"。侧栏仍可操作。 | 无。`shell.loading` 时 `main` 里一行灰字 "Loading the data set…"（`shell.tsx:109-110`，`style.css:151`）。 | 保留原设计 | 卡片、"Loading dataset" 文案、数据集名、已用时间按旧的。百分比和阶段细节见下一行。 |
| F-21 | 加载卡片的百分比和阶段 | 百分比和细节来自 R 的 `datasetLoadProgress`（`shiny_server.R:1310,1364`），分阶段如 "Preparing dataset"。 | 数据集由浏览器自己从文件读取，没有 R 侧的加载阶段。 | 因新架构必须改：没有 R 侧加载阶段，进度只能来自浏览器取文件的字节数，或改为不定进度 | 卡片外观不变，只换进度来源。 |
| F-22 | 页内加载卡片 | `.cerebro-page-loader`：宽 400px、min-height 104px、圆角 14px 的卡片，居中偏上 24px，带 spinner，文案 "Preparing data and visualisation…"，400ms 后才显示（`ui_page.R:258-282`，`custom.css:2038-2080`）。 | 各页自己写 `<p class="cnx-loading">Loading…</p>`（`datainfo.tsx:98`，`groups.tsx:183` 等），灰字，无卡片。 | 保留原设计 | 做一个共用的页内加载卡片，400ms 延迟显示，文案按旧的。 |
| F-23 | Session 超时对话框 | 空闲 600s（`shiny_UI.R:379`），剩 60s 时弹原生 `<dialog>`：h2 "Session expiring"，正文 "Your session will end in {N} seconds unless you continue."，按钮 "Continue session"，宽 min(420px,100vw-32px)，圆角 14px（`ui_page.R:178-198`，`custom.css:1891-1924`）。 | 无此对话框。有登录时由 shinymanager 的 `timeout`（默认 15 分钟）直接结束会话，无预警（`R/vapp_login.R:68`）；无登录时无超时。 | 保留原设计 | 对话框是原生 `<dialog>`，不依赖 Bootstrap。倒计时和 `timeOut` 上报需要 R 侧响应，新 `vapp_server` 目前没有这个 handler。 |
| F-24 | 基础排版 | 字体栈 `-apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", "Helvetica Neue", Arial, sans-serif`，14px/1.5，标题字重 650，h1 26px、h2 20px、h3 16px、h4 14px（`custom.css:80-122`）。 | `Arial, Helvetica, "Liberation Sans", sans-serif`，14px/1.4，`--cnx-font-weight-strong:600`（`style.css:55-58,128`）。 | 保留原设计 | 字体栈、行高 1.5、标题 650 和字号按旧。图内字体仍按论文规范，不受影响。 |
| F-25 | 术语 | 统一写 "dataset"（一个词）：标签 "Dataset"、卡片 "Loading dataset"、"Explore this dataset"、aria "Dataset overview"。 | 统一写 "data set"（两个词）：`shell.tsx:131`、`pages.ts:57,59`、`datainfo.tsx:132,168`、`shell.tsx:110`。 | 保留原设计 | 全部改回 "dataset"。 |
| F-26 | 跳过链接 | `cerebro-skip-link` "Skip to main content" → `#main-content`（`ui_page.R:336-340`）。 | 同文案，`cnx-skip` → `#cnx-main`（`shell.tsx:116-118`）。 | 保留原设计（已一致） | 无。 |
| F-27 | 页面占位 | 无占位。 | 没有组件的页显示 "The {label} page is not available in this build yet."（`shell.tsx:70-74`）。 | 待截图确认 | 旧无此项，所有页做完后应不会出现。 |

## 2. Data info

旧页由 `load_data/UI.R`、`select_file.R`、`overview_ui.R` 组成，样式在 `custom.css:3375-3406`。新页是 `stats/datainfo/datainfo.tsx`，样式在 `style.css:316-338`。

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| DI-01 | 页标题 | `h1 "Data info"`，22px/700，letter-spacing -0.02em（`load_data/UI.R:6`，`custom.css:1261-1268`）。 | 无。直接是 h2 数据集名（`datainfo.tsx:134`）。 | 保留原设计 | 补 `h1 Data info`（见 F-16）。 |
| DI-02 | 欢迎语 | `div.cerebro-welcome`：`welcome_message`，默认 "Explore the loaded dataset using the pages in the sidebar."（封闭模式）或 "Please load your data set or explore the pre-loaded data."（可上传模式）。14px 灰字，max-width 720，下方 1px 分隔线，margin `0 0 20px`（`select_file.R:17-24,43-50`，`custom.css:1253-1285`）。 | **没有**。`config$welcome` 被写进配置（`R/vapp_config.R:67`，`R/eng_package.R:72`），但 `boot` 不含它，也没有任何地方渲染。 | 保留原设计 | `boot` 加 `welcome`，Data info 页顶渲染，样式照旧。 |
| DI-03 | 上传入口位置 | 上传控件在 Data info 页顶部，`titlePanel("Load data")` 加 `fileInput`，仅当 `mode != "closed"`（`select_file.R:26-39`）。 | 单独的菜单项 "Load data"，只在允许上传时出现，放在菜单最前（`pages.ts:40-42,48`，`shell.tsx:107-108`）。 | 保留原设计 | 并入 Data info 页顶部，不再单独占一个菜单项。 |
| DI-04 | 上传文案 | 标签 "Select input data (.crb or .rds file)"，按钮 "Browse..."，占位 "No file selected"，接受 `.rds .crb .cerebro`（`select_file.R:31-39`）。 | 标签 "Data set (.cnx.tar)"，接受 `.tar`（`R/vapp_upload.R:79-84`）。 | 因新架构必须改：新格式是 `.cnx.tar`，不再是 `.crb/.rds` | 标签中的格式名随之改。按钮、占位文案保持 "Browse..." / "No file selected"。 |
| DI-05 | 数据集标题 | `h2`（info$label）26px/650，`overflow-wrap:anywhere`（`overview_ui.R:154`，`custom.css:3376`）。 | h2，1.4em≈19.6px/600（`datainfo.tsx:134`，`style.css:318`）。 | 保留原设计 | 26px/650。 |
| DI-06 | 描述和元信息 | 描述 `white-space:pre-line`、max-width 85ch、行高 1.6。meta 为 flex，`gap 8px 22px`，14px，色 `#656872`。organism `hg`→"Human"、`mm`→"Mouse"，日期 "Exported {date}"（`overview_ui.R:155-170`，`custom.css:3377-3378`）。 | 文案一致（`datainfo.tsx:135-140`，`overview.ts:68`）。描述无 `pre-line`、无 85ch，meta 用 `cnx-hint`、gap 12px。 | 保留原设计 | 文案已一致。样式补 `pre-line`、85ch、行高 1.6、22px gap。 |
| DI-07 | 统计卡 | 一个整体：1px 灰线分隔的 auto-fit 网格（`minmax(145px,1fr)`，圆角 14px，底 `#e6e6ea`，格子白底），格内 `padding 20px 24px`。数字 `clamp(26px,2.7vw,36px)`/650，tabular-nums，标签 14px `#656872`。窄屏最后一格奇数时占满一行（`custom.css:3379-3382,4138`）。卡片：Cells、Genes、Samples、Spatial views（`overview_ui.R:73-83,171-179`）。 | 独立小卡片，flex wrap gap 8px，每张圆角 4px，数字 19.6px，标签 12px（`style.css:321-324`）。卡片同样四张、同样条件（`overview.ts:100-107`）。 | 保留原设计 | 改成整体网格 + 大数字。卡片项和判定条件已一致。 |
| DI-08 | 两个组成面板 | 外层 `auto-fit minmax(min(100%,350px),1fr)`，gap 20px，`align-items:start`。面板白底、1px `#e6e6ea`、圆角 14px、padding `22px 24px`，h3 17px/650（`custom.css:3383-3385`）。标题 "Sample composition"（副标 "Cells per sample"）、"Cell annotations"（`overview_ui.R:187-204`）。 | 同样两个面板，标题和副标一致（`datainfo.tsx:153-163`）。网格 `minmax(360px,1fr)` gap 12px，面板圆角 4px，h3 14px/600（`style.css:325-326`）。 | 保留原设计 | 文案已一致。圆角 14px、padding、h3 17px 按旧。 |
| DI-09 | "Group by" 选择 | `selectInput("load_data_annotation", "Group by")`，全宽，selectize（`overview_ui.R:202-207`）。 | `Select label="Group by"`（`datainfo.tsx:162`），宽度按内容。 | 保留原设计 | 面板内全宽。 |
| DI-10 | 条形行 | 行 `grid: minmax(80px,1fr) minmax(55px,1.35fr) 100px`，gap 14px，行距 11px。轨道高 8px，底 `#f2f2f5`，圆角 4px，**默认填充 `#ef944e`**。值 "1,234" 加小字 "12.3%"（`min-width:44px; margin-left:8px`）。标签 13px，`overflow-wrap:anywhere`（`custom.css:3388-3394`）。分类有配色时填充用 Colour management 的颜色（`overview_ui.R:19-31`）。 | `grid: minmax(70px,30%) 1fr auto`，gap 8px。轨道 8px、`border-color-soft`，默认填充 accent 蓝，标签单行省略（`style.css:327-333`）。有配色时用 `palette`（`datainfo.tsx:36`）。 | 保留原设计 | 默认填充 `#ef944e`，列宽、gap、标签换行规则按旧。"X cells without an annotation are excluded." 文案已一致（`datainfo.tsx:44`）。 |
| DI-11 | "Explore this dataset" | `h3 "Explore this dataset"`，卡片网格 `auto-fit minmax(min(100%,240px),1fr)`，gap 10px，卡片白底、1px `#e6e6ea`、圆角 10px、padding `16px 40px 16px 18px`。标题粗体，副标 13px 灰字。箭头 "→" 绝对定位右上（`right:17px; top:18px; #b94f05`）。悬停边 `#f0ba92`、底 `#fff8f3`（`overview_ui.R:216-219`，`custom.css:3395-3402`）。 | `h3 "Explore this data set"`，网格 `minmax(360px,1fr)`，卡片圆角 4px，箭头在右侧垂直居中，无悬停色（`datainfo.tsx:168-179`，`style.css:334-337`）。 | 保留原设计 | 标题改 "dataset"。卡片尺寸、箭头位置、悬停色按旧。 |
| DI-12 | 入口项和顺序 | 固定顺序共 9 项：Projection（副标是投影名用 " · " 连接）、Gene expression、Groups、Spatial、Trajectory、Immune repertoire、Marker genes、Enriched pathways、Extra material。副标文案：`Explore expression across cells`、`Compare cell populations`、`Explore tissue and spatial coordinates`、`Explore cell trajectories`、`Explore receptor repertoires`、`Inspect exported marker results`、`Explore exported enrichment results`、`Browse supporting material`（`overview_ui.R:105-148`）。 | 按菜单顺序列出所有可见数据页。上述 9 项文案**逐字一致**，另外多出 4 项：Linked views（"See several views of the same cells together"）、Trekker（"Explore Trekker spatial data"）、HLA & TCR motifs（"Explore HLA types and TCR motifs"）、Most expressed genes（"Inspect the most expressed genes of each group"）（`overview.ts:123-137,145-155`）。 | 待截图确认 | 旧无这 4 项入口，需用户裁定是否保留。顺序若保留则按旧的固定顺序。 |
| DI-13 | "Data source" | `section.dataset-source`，margin-top 28px，h3 + p（`pre-line`、85ch）（`overview_ui.R:221-227`）。 | 同结构同文案，p 无 pre-line（`datainfo.tsx:182-186`）。 | 保留原设计（已一致） | 补 pre-line 和 85ch。 |
| DI-14 | aria 与根容器 | `tags$section class="dataset-overview" aria-label="Dataset overview"`，上边距 22px，文字色 `#292b30`（`overview_ui.R:149-151`，`custom.css:3375`）。 | `aria-label="Data set overview"`，`max-width: 3×360px`（`datainfo.tsx:132`，`style.css:316`）。 | 保留原设计 | 术语改 "Dataset overview"。旧无 max-width，页面随窗口铺开。 |

## 3. Groups

旧页：`groups/UI.R`、`select_group.R`、`composition.R`、`expression_metrics.R`。新页：`stats/groups/groups.tsx`、`metricsbox.tsx`、`metrics.ts`。

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| GR-01 | 页标题 | `div.cerebro-viz-page-heading > h1 "Groups"`，18px/650（`groups/UI.R:13`，`custom.css:619-631`）。无副标题、无页级 Info 按钮。 | 无。`<section class="cnx-groups" aria-label="Groups">`（`groups.tsx:165`）。 | 保留原设计 | 补 `h1 Groups`。 |
| GR-02 | 控件条位置 | 控件是**独立的工具条卡片** `.cerebro-groups-controls.cerebro-viz-toolbar`，位于两个盒子之上：白底、1px `--c-border`、圆角 10px、min-height 76px、padding `8px 12px 5px`，控件横排 `align-items:flex-end` gap `8px 10px`（`groups/UI.R:14-17`，`custom.css:641-653`）。 | 控件在 "Composition by other group" 这一节**内部**，`div.cnx-controls`（`groups.tsx:172-204`）。 | 保留原设计 | 工具条卡片移到盒子上方，样式按旧。 |
| GR-03 | 控件顺序与文案 | Grouping variable → Group to compare to → Plot type（Bar chart/Sankey plot）→ Bars show（Number of cells/Percent of cells，Sankey 时隐藏）→ Show table（开关）（`select_group.R:40-85`）。 | 顺序和选项文案**逐字一致**（`groups.tsx:174-200`）。 | 保留原设计（已一致） | 无。 |
| GR-04 | "Show table" 控件 | `shinyWidgets::materialSwitch`，status primary，inline，放在 `div.cerebro-groups-switches`（`select_group.R:80-86`）。 | 原生 `<input type=checkbox>` 加文字 " Show table"（`groups.tsx:198-200`）。 | 保留原设计 | 用 F-13 的 `Switch`。 |
| GR-05 | 无分组变量或只有一个的提示 | `p data-composition-unavailable`："No grouping variables are available." 和 "At least two grouping variables are needed to compare composition."（`select_group.R:33-52`）。 | 文案一致，`cnx-hint`（`groups.tsx:20-21,168-171,205-209`）。 | 保留原设计（已一致） | 无。 |
| GR-06 | 盒子（Box） | `cerebroBox`：白底、1px `--c-border`、圆角 14px、阴影 `--shadow-1`、`margin-bottom 18px`。头部 padding `15px 20px`，下方 1px 线，标题 16px/650，右上有折叠按钮（`btn-box-tool`）；体 padding `18px 20px`（`shiny_UI.R:36-48`，`custom.css:1287-1345`）。两个盒子："Composition by other group"、"Expression metrics"。 | 无盒子。`Section` 只是 h4 加 "i" 按钮，下方内容裸排（`ui/section.tsx`，`style.css:191-196`）。 | 保留原设计 | 做一个共用的 `Box`（头部 + 折叠 + info 按钮），Groups 两节、Gene ID、Colour management、选中表都用它。 |
| GR-07 | 盒子内 info 按钮 | 标题后紧跟一个 `btn-xs` 的 "info" 文字钮（`cerebroInfoButton`，`title="Show additional information for this panel."`），透明底、1px `--c-border-2`、12.5px、padding `2px 9px`，悬停琥珀（`shiny_UI.R:50-62`，`custom.css:1479-1493,2845-2849`）。点击弹**模态对话框**（size l），标题 "Composition of group by another group"、正文 "Compare cell groups as bars, a Sankey plot, or a table. Use percentages to compare groups of different sizes. Click a legend item to hide or show a group."（`composition.R:132-148`）。 | 圆形 "i" 按钮（`aria-label="About {title}"`），点击在原地展开一段灰字，没有模态框和标题（`ui/section.tsx:19-27`）。正文文案一致（`groups.tsx:19`）。 | 保留原设计 | 按钮标签 "info"，点击弹模态对话框，标题用旧标题。 |
| GR-08 | Expression metrics 的 info 标题 | `title = "Number of transcripts"`（沿用了第一个标签页的标题，`expression_metrics.R:138-145`）。正文 "Compare transcripts (nUMI/nCounts), expressed genes (nGene/nFeature), and mitochondrial or ribosomal transcript percentages by group." | 正文一致（`metricsbox.tsx:14`），无标题。 | 待截图确认 | 旧标题疑为沿用的笔误，需用户裁定是否照搬。 |
| GR-09 | 图表区 | `cerebro-chart`，悬停才出现右上角 "SVG" "PNG" 小钮（见 CP-12）。表格由 DT 渲染，列名 `# of cells`（`composition.R:117-129`）。 | 图表卡片同样有 SVG/PNG 钮（`charts/chartview.tsx:147-154`）。表格是 `PagedTable`，列名同为 `# of cells`（`composition.ts:149`）。 | 保留原设计 | DT 表格的外观按旧：表头居中（`groups/UI.R:7-9`）、可按列排序、每页 15/30/50/100/1000、页脚 "Showing x to y of z entries"。`PagedTable` 无排序，见 GR-10。 |
| GR-10 | 表格功能 | DT `dom="Brtlip"`，可点表头排序，页长选项 15/30/50/100/1000（`composition.R:119-128`，`utility_functions.R:2992`）。 | 页长选项、"entries"、"Previous/Next"、"Showing x to y of z entries" 都有。**没有排序**（`pagedtable.tsx:29-81`）。 | 保留原设计 | 补表头点击排序。 |
| GR-11 | Expression metrics 标签页 | `tabBox` 标签页（AdminLTE nav-tabs）。标签文案：Number of transcripts、Number of expressed genes、Mitochondrial gene expression、Ribosomal gene expression（`expression_metrics.R:14-37`）。滚到可视区附近才计算。 | 标签文案**逐字一致**，用普通按钮做标签（`metrics.ts:21-26`，`metricsbox.tsx:130-136`）。同样懒加载。 | 保留原设计 | 标签页做成下划线式 nav-tabs 外观。 |
| GR-12 | 无该指标时 | `p "Expression metric columns are not available for this data set."` | 文案一致（`metricsbox.tsx:15`）。 | 保留原设计（已一致） | 无。 |

## 4. Gene ID conversion

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| GI-01 | 页标题和盒子 | 无 h1。一个 `cerebroBox`，标题 **"Convert gene ID <-> gene symbol"** 加 "info" 钮（`gene_id_conversion/UI.R:5-13`）。 | h2 **"Gene ID / symbol conversion"**，下面一个 `<details>` "Info" 折叠（`R/vapp_geneid_ui.R:11-16`）。 | 保留原设计 | 用共用 `Box`，标题改回 "Convert gene ID <-> gene symbol"（`<->` 是旧标题里的字面写法，页面里转义为 `&lt;-&gt;`）。 |
| GI-02 | info 内容 | 点 "info" 弹模态，标题 "Gene ID/symbol conversion"，正文 "Map Gencode, Ensembl and Havana IDs to gene symbols and types. References: mouse M16; human 27."（`server.R:46-53`）。 | 折叠内是两段：同一句话加 "Click rows to select them; the buttons copy, save or print the selected rows, or all rows when none is selected."（`R/vapp_geneid_compute.R:55-64`）。 | 保留原设计 | 模态；第二段是新增的使用说明，保留与否待用户裁定。 |
| GI-03 | Organism 选择 | `selectInput("geneIdConversion_organism", "Organism:", c("mouse","human"))`，selectize，**带冒号**（`UI.R:15-16`）。 | `"Organism"`（无冒号），`selectize=FALSE`，原生 `<select>`（`R/vapp_geneid_ui.R:21-26`）。 | 保留原设计 | 标签 "Organism:"，用与别的页一致的下拉样式。 |
| GI-04 | 表格 | DT bootstrap 风格，`dom="Bfrtip"`（按钮 + 搜索 + 表 + 信息 + 分页，**没有页长菜单**），按钮 `copy excel csv print`，`selection="multiple"`，`pageLength=50`（`server.R:14-30`）。 | `dom="Bfrtlip"`（多了 `l` 页长菜单），按钮同，`class="stripe compact nowrap"`，Select 扩展（`R/vapp_geneid_server.R:5-26`）。 | 保留原设计 | 去掉页长菜单；表格外观按旧的 bootstrap 风格。 |
| GI-05 | 数据没有 | 旧版 Mouse M16 / human 27 两个 tsv。 | 同两个 tsv（`R/vapp_geneid_compute.R:5-14`）。 | 保留原设计（已一致） | 无。 |

## 5. Colour management

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| CM-01 | 页头 | `cerebroVizPageHeader`：h1 "Colour management"（18px/650），灰色副标题 "Set group colours for all CerebroNexus."（实际文案为 "Set group colours used throughout CerebroNexus."）和右侧琥珀 "Info" 按钮（`color_management/UI.R:7-11`，`shiny_UI.R:109-123`）。 | 无页头。只有一行灰字 "The colour of each level of a grouping column, used on every page. A change shows at once."（`colours.tsx:68`）。 | 保留原设计 | 补页头。副标题照 `UI.R:10` 逐字抄：`Set group colours for all CerebroNexus.` 应写成 `Set group colours used throughout CerebroNexus.`；此处以源码为准，VP-05 直接复制 `UI.R:10` 的字符串。 |
| CM-02 | Info 内容 | "Info" 按钮弹模态，标题 "Colours for groups"，正文 "Set group colours for all Viewer pages."（`server.R:166-190`）。 | 无。 | 保留原设计 | 做模态，标题和正文逐字照搬。 |
| CM-03 | 每个分组的容器 | 每个分组变量一个 `box`（`width=4`，三列并排，`collapsible`，**默认展开**），标题 = 分组名（`boxTitle`），不带数量（`server.R:120-130`）。 | `Card` 可折叠、**默认折叠**，标题 `"{name} ({n})"`，折叠钮文字 "Show"/"Hide"（`colours.tsx:23`，`ui/card.tsx:16-24`）。单列竖排。 | 保留原设计 | 用共用 `Box`，每行 3 个，默认展开，标题只写分组名，折叠钮是标题栏右侧的 "−"。数量显示若保留，需用户裁定。 |
| CM-04 | cell-cycle 列 | 除分组变量外，`getCellCycle()` 的列也各有一个盒子（`server.R:134-151`）。 | `groupNames(m)` 只取登记为分组的分类列，没有单独处理 cell-cycle 列（`projection/data.ts:56-59`）。 | 待截图确认 | 看 manifest 里 cell-cycle 列是否登记为分组；若不是则缺。 |
| CM-05 | 单个颜色选择 | 标签在上，下面一个 `colourpicker` 按钮：左边色块、右边 hex 文字（`data-show-colour="both"`），点击弹出 square 调色板。懒创建，靠近屏幕才初始化（`server.R:25-40`，`viewer-shell.js` 中处理 `cerebro-colour-pending`）。 | 标签、**一整排 40 个色块**（`DEFAULT_PALETTE`）加 hex 文本框（`ui/colorpicker.tsx:47-76`，`derive/colors.ts:9-14`）。每个水平都带 40 个按钮。 | 因新架构必须改：新版没有 colourpicker 库，且一个分组可有上千水平（旧注释提到 Allen 图谱 1640 个），每个水平 40 个按钮超出性能预算 | 保留旧的单色块 + hex 形态，点击弹出一个共用的调色板弹层（40 色 + hex 输入）。弹层全页只有一个。 |
| CM-06 | 重置 | 旧版没有每组的重置按钮。 | 每组底部 "Reset {column}" 按钮（`colours.tsx:40`）。 | 待截图确认 | 旧无此项，是否保留由用户裁定。 |
| CM-07 | 无分组变量或缺包 | 缺 colourpicker 包时显示 `alert alert-warning`（`server.R:105-115`）。无分组时无特别提示。 | 无分组时 "This data set has no grouping column."（`colours.tsx:75`）。 | 保留原设计 | 缺包提示是旧版依赖，新版不需要。"no grouping column" 句子保留，改成 "dataset"。 |

## 6. About

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| AB-01 | 标题 | `titlePanel("About CerebroNexus")`（h2）（`about/UI.R:15`）。 | `h2 "About CerebroNexus"`（`R/vapp_about_ui.R:62`）。 | 保留原设计（已一致） | 无。 |
| AB-02 | Logo | 右浮动 PNG `cerebronexus-logo.png`，宽 340px、max-width 35%、margin `12px 24px 16px 32px`，窄屏居中 200px（`about/UI.R:10-15`，`custom.css:3670-3685`）。 | 右浮动内联 SVG，宽 280px、max-width 50%、margin `0 0 12px 20px`（`R/vapp_about_ui.R:30-37`，`style.css:417-418`）。 | 保留原设计 | 宽 340px / 35% / 旧 margin。SVG 与 PNG 是同一图案的不同格式，可保留 SVG。 |
| AB-03 | 文本宽度 | `#about { max-width: 820px }`（`custom.css:3670-3672`）。 | 无限制（`.cnx-about { display:block }`）。 | 保留原设计 | 加 `max-width: 820px`。 |
| AB-04 | 板块结构与图标 | 每个标题和每一行前有 FA 图标，按色分类：版本标签 `fa-tag`（琥珀）、开发者 `fa-users`（蓝）加每人 `fa-user`（灰）、简介 `fa-brain`（粉）、fork `fa-code-branch`（青）、Links `fa-link`（绿）、GitHub `fa-github`、Documentation `fa-book`、Live demo `fa-circle-play`、Citation `fa-quote-left`（紫）、License `fa-scale-balanced`（绿）、Credit `fa-palette`（粉）加 `fa-droplet`（蓝）（`about/server.R:30-117`，`custom.css:3687-3712`）。标题用 `<b>`，板块之间用空行（`<br>`）。 | 无图标。标题是 `h3`，列表是普通 `<ul>`（`R/vapp_about_ui.R:57-118`）。 | 保留原设计 | 用内联 SVG 补图标和颜色。标题改回粗体行，间距按旧（空行）。 |
| AB-05 | 文案 | 版本 "v{version}"；开发者 Michael Heming / Xuesong Wang；简介 "CerebroNexus (CellReportBrowser Nexus) is a Shiny platform for exploring and sharing single-cell and spatial transcriptomics data, with gene-expression, immune-repertoire, trajectory, and HLA-TCR analyses."；fork 句；Links 三条（`CerebroNexus on GitHub` 粗体、`Documentation`、`Live demo`）；Citation "If you used CerebroNexus for your research, please cite:" 后换行 "Michael Heming, Xuesong Wang. *CerebroNexus* [software]. Version X. https://github.com/mihem/CerebroNexus."；License "MIT license." 整体作链接；Credit 为列表项（`about/server.R`）。 | 文案一致，只有三处细节不同。Citation 末尾没有句号；License 的句号在链接外（`MIT license` + `.`）；Links 的 GitHub 没有粗体。另外 Citation 前的 "please cite:" 不换行（`R/vapp_about_ui.R:84-96,100-108`）。 | 保留原设计 | 逐字对齐：Citation 末加 "."、License 句号放进链接、GitHub 粗体、"cite:" 后换行。 |
| AB-06 | 旧版遗留 | 页内有一个隐藏的 "browser" 调试按钮和空的 `about_footer` 输出（`about/UI.R:19-27`）。 | 无。 | 因新架构必须改：调试遗留，不需要保留 | 无需移植。 |

## 7. 公共部件

### 7.1 选中细胞表（selection table）

旧：`overview/UI_selected_cells.R`、`utility_functions.R:6226-6273`、`www/selection-table.js`。新：`projection/tableview.tsx`、`table.ts`、`ui/virtualtable.tsx`。

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| CP-01 | 容器和标题 | 独立盒子 "Table of selected cells" 加 "info" 钮，选中后出现（`utility_functions.R:6226-6231`）。info 标题 "Details of selected cells"，正文含 "Table containing meta data (some columns may be hidden, check the 'Column visibility' button) for cells selected in the plot using the box or lasso selection tool. …"（`:6205-6215`）。 | 小面板 `section.cnx-table-panel`，头部 "{n} selected cells"（`tableview.tsx:32-34`）。无盒子标题、无 info。 | 保留原设计 | 用共用 `Box`，标题 "Table of selected cells" 加 info 模态，正文逐字。 |
| CP-02 | 表上方的开关 | 两个 `materialSwitch`："Automatically format numbers:"、"Highlight values with colours:"，默认开（`utility_functions.R:6233-6252`）。 | 无。 | 保留原设计 | 数值格式化（整数千分位、p 值、logFC、百分比）和数值/分类着色的算法旧 JS 已有（`selection-table.js:44-100`），可直接移植。 |
| CP-03 | 按钮 | DT 按钮 "Column visibility"（菜单，勾选列）、"Download"（菜单，CSV / Excel）、"Hide table"/"Show table"（`selection-table.js:226-232,267-290`）。 | 头部三枚按钮："Download CSV"、"Download Excel"、"Close table"，列选择藏在 `<details>` "Columns (n)" 里（`tableview.tsx:35-48`）。选中栏另有 "Table" 开关按钮（`projection.tsx:246`）。 | 保留原设计 | 按钮名和形态按旧。Excel 在某些页不能导出时给出明确提示。 |
| CP-04 | 表体 | DT 样式：表头可排序、第二行为每列过滤框（文本 / 分类勾选 / 数值范围）、条纹行、分页 15/30/50/100/1000、"Show N entries"、"Showing x to y of z entries"、"Previous/Next"（`selection-table.js:157-215`）。 | 虚拟滚动表，240px 高，无排序、无过滤行、无分页、无格式化和着色（`ui/virtualtable.tsx`，`tableview.tsx:11,53`）。 | 保留原设计 | 旧版同样只把当前页行放进 DOM，不是因架构。排序、过滤行、分页、格式化都要补。虚拟滚动若要保留，可作为 1000 项页长的内部实现。 |
| CP-05 | 无选中 | 盒子不出现（`req(overview_selection_present())`）。 | 表不出现（`tableview.tsx:21-23`）。 | 保留原设计（已一致） | 无。 |
| CP-06 | "Plot of selected cells" | 另一个盒子 "Plot of selected cells"，内有 `selectInput` "Variable to compare:" 和图表，info 标题 "Plot of selected cells"（`utility_functions.R:6258-6273`）。 | 无此盒子。画布内有 "Selection composition" 浮层（见 CP-10），功能不等价。 | 保留原设计 | 补这个盒子（Projection 等页都有）。 |

### 7.2 选中状态栏与组成卡

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| CP-07 | 选中状态条 | 工具条卡片底部一条：未选中时 "**Selection workspace**" + "Drag on the plot to create an active cohort."；有选中时切为 "**Active cohort**" + 数量（"N cells" 等）+ 按钮 "Focus"（`crop-simple` 图标）、"Clear"（`eraser` 图标，红色）。两态同槽占位，不挪动画布（`shiny_UI.R:207-285`，`custom.css:2638-2740`）。Focus 激活态琥珀色。 | 仅选中时出现 `div.cnx-selection-bar`："{n} cells selected"、"Table"、"Focus"、"Clear"，纯文字钮（`projection.tsx:236-253`）。无引导态，无图标。 | 保留原设计 | 加引导态文案，kicker 样式（10.5px、大写、琥珀）、图标，两态同槽。"Table" 钮是新增，旧版靠盒子自动出现。 |
| CP-08 | 组成卡 | `cerebro-selection-composition-card`：标题 "Composition" + "n / 总数" + 折叠钮，可拖动（`⋮` 柄，"Drag to move"）；副标 "Selected cells · by {group}"；每行：色点 + 标签 + 比例条 + "1,234 · 12%"（百分比取整）；超过上限的并入 "Other"（灰 `#aeb5bb`）（`utility_functions.R:2740-2815`）。 | `div.cnx-composition`：h4 "n / m"，列表：色点、标签、数量、百分比一位小数（`projection.tsx:262-276`）。无标题 "Composition"、无折叠、无拖动、无比例条、无 "Other"。 | 保留原设计 | 补齐。 |

### 7.3 导出

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| CP-09 | 图表导出 | 图表右上 "SVG" "PNG" 两个小钮（`title="Download plot as SVG"` / `"Download plot as a png"`），**悬停才显示**（`opacity:0`），钮前带下载图标 `\f019`，11px/600（`cerebro-charts.js:910-915`，`custom.css:3478-3500`）。 | 同标题同文案，**常显**（`charts/chartview.tsx:147-154`，`style.css:308`）。无下载图标。 | 保留原设计 | 悬停显示、前缀图标。 |
| CP-10 | 视图导出（PNG） | 在 **Share 对话框**里："Image" 区，说明 "Download the current view as an image."，按钮 "Download PNG"（`coordinated_views/UI.R:841-860`）。各可视化页都有 Share 钮，包括 Projection。 | Projection 的工具栏里一个 "Download PNG" 钮（`projection.tsx:246`）。别的页除 Linked views 外没有视图导出。 | 保留原设计 | 见 CP-13。 |
| CP-11 | 表格导出 | CSV / Excel 菜单（"Download" → "CSV" / "Excel"），文件名由 `download_file_name` 定。 | 两个独立钮 "Download CSV" "Download Excel"，处理中显示 "Preparing CSV…" / "Preparing Excel…"（`tableview.tsx:36,39`）。 | 保留原设计 | 合并为一个 "Download" 菜单。 |

### 7.4 详情卡（cell card / hover card）

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| CP-12 | 悬停卡 | 深色半透明浮层 `rgba(28,28,30,.82)`、白字 11.5px、圆角 6px、模糊背景、max-width 280px、tabular-nums；内容首行 "Cell: {barcode}"，后接各分组列 `label: value`（最多 `HOVER_MAX_GROUPS` 个）（`coordviews.css:805-822`，`cell_views.js:6549-6583`）。 | 浅色浮层 `--cnx-color-float`、1px 边、圆角 4px、240px 宽 12px 字；首行是粗体 barcode，其后仅显示颜色列的值（`style.css:253-256`，`projection/cardview.tsx:23-37`，`card.ts:95-100`）。 | 保留原设计 | 深色半透明样式；内容改为 "Cell: …" 加多列。列数上限若有，沿用旧值。 |
| CP-13 | 钉住的卡 | 点击后钉住：加琥珀描边环 `0 0 0 1px #f97316`，底部加分隔线和两个按钮 "Details" "Close"（半透明白色边框）（`cell_views.js:6550-6552`，`coordviews.css:824-843`）。 | 钉住后 `border-color: accent`，按钮 "Details" "Close" 为普通按钮（`cardview.tsx:38-49`）。 | 保留原设计 | 描边环和按钮样式按旧。 |
| CP-14 | 详情卡 | 点 "Details" 打开居中的 `cv-card`：宽 min(400px,100%-20px)、圆角 12px、阴影；头部标题 14.5px/650（取分组水平，否则 "Cell"）加 barcode（等宽 11.5px）和 × 钮；正文按段："Clonotype"（有数据时）、"Position"、"Positioning"/"Positioning evidence"（Trekker）、"Meta data"（`cell_views.js:6772-6845`，`coordviews.css:858-905`）。 | 右侧**抽屉**（`Drawer`，带遮罩和焦点陷阱），标题是 barcode，内容是 `dl` 列表：Barcode、坐标、全部元数据列（`cardview.tsx:50-58`，`card.ts:127`）。 | 保留原设计 | 改回居中卡片，头部标题 + barcode 副标，分段标题。 |
| CP-15 | 悬停开关 | Preferences "Cell tooltips" 关闭时不再出现悬停卡（`preferences.R:50-55`，`cell_views.js:16873`）。 | 无开关。 | 保留原设计 | 见 F-12。 |

### 7.5 info 按钮（page info）

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| CP-16 | 页级 Info | 页头右侧 "Info" 钮（`circle-info` 图标，琥珀描边 `#ffb27a`、底 `#fff4ec`、字 `#a74308`、14px/700、高 34px、`margin-left:auto`），点击弹模态（`shiny_UI.R:109-123`，`custom.css:825-850`）。 | 无页级 Info。 | 保留原设计 | 随页头补（见 F-16）。 |
| CP-17 | 盒子级 info | 小 "info" 文字钮，见 GR-07。设置抽屉各节的 info 钮也是同一个（`custom.css:1006-1008`）。 | `Section` 的圆形 "i"（`ui/section.tsx:19-27`，`style.css:194-196`）。 | 保留原设计 | 见 GR-07。 |

### 7.6 设置抽屉（Settings drawer，旧按钮 id 带 `_more_`）

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| CP-18 | 入口按钮 | 琥珀按钮：`sliders` 图标 + "Settings" + 右侧小三角（展开时转 90°），高 34px、padding `0 14px`、1px `#ffb27a`、底 `#fff4ec`、字 `#a74308`/700，`margin-left:auto`，`aria-expanded`（`shiny_UI.R:90-101`，`custom.css:825-862`）。Share 钮在它左边。 | 普通按钮 "Settings"（`class="cnx-settings-button"` 在 `style.css` 里**没有对应规则**），无图标无三角（`projection.tsx:162-165` 等各页）。 | 保留原设计 | 按旧样式。 |
| CP-19 | 抽屉形态 | 固定在右侧，宽 `clamp(400px,30vw,480px)`，整高，左侧圆角 12px，阴影 `-12px 0 34px`。>900px 时**非模态**（页面仍可操作）并可**水平拖动**成浮窗（圆角 12px），≤900px 为模态。标题栏高 52px，居中有拖动手柄（白色小条，悬停气泡 "Drag to move · or use ← → keys"），右侧 × 关闭（`custom.css:863-974`，`settings_drawer.js:72-120`）。 | `Drawer`：宽 360px，**始终模态**（遮罩 + 焦点陷阱），头部 h3 "Settings"，只能左右两侧切换（⇄ 按钮或拖头部放左/右半屏），× 关闭（`ui/drawer.tsx:45-86`，`style.css:185-197`）。 | 保留原设计 | 宽度、非模态、水平任意拖动、手柄样式按旧；≤900px 才用模态。 |
| CP-20 | 抽屉内的节 | 每节是圆角 10px 的灰底卡片（`color-mix(surface-2 72%)`，padding 14px，节间 12px），小标题 10.5px、**大写**、字距 0.06em、色 `--c-text-2`，info 钮靠右；没有内容的节整节隐藏（`custom.css:986-1008`，`settings_drawer.js:42-59`）。节名（Projection 页）：Appearance、Data、Group filters。 | `Section` 无卡片；标题 h4 14px 正常大小写；"i" 钮靠标题。节名：Appearance、Data、**Filters**（`projection.tsx:206-219`，`filters.tsx:36`）。 | 保留原设计 | 卡片、大写小标题；"Filters" 改回 "Group filters"。 |
| CP-21 | 抽屉内表单样式 | 控件都用统一的描边输入框（高 34px 级）、复选框为自绘样式，说明文字 `help-block`（`custom.css:731-820,1019-1040`）。 | 控件为裸 `<input>`/自写 `Select`。 | 待截图确认 | 视觉细节待对照。 |

### 7.7 Share 按钮

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| CP-22 | 按钮 | 琥珀实心 "Share"（`share-alt` 图标），高 30–34px、`#f97316` 底、深色字、700、悬停变 `#a74308` 白字，数据未就绪时 disabled（`shiny_UI.R:176-193`，`custom.css:2746-2800`）。出现在 Projection、Gene expression、Spatial、Linked views、Trajectory、Immune repertoire、HLA & TCR Motifs 页的工具条右侧，位于 "Settings" 之前。 | 只有 Linked views 页有一组 "Save view / Copy link / Load view"（`linked/viewmenu.tsx:130-157`）。别的页**没有**。 | 保留原设计 | 每页补 Share 钮。 |
| CP-23 | Share 对话框 | 原生 `<dialog id=cv-config-dialog>`：kicker "View configuration"，标题 "Share view"，说明 "Download this display state and its selected cell barcodes as JSON, then open it in another compatible CerebroNexus session. Source data stays on this device."；区 "Image"（"Download the current view as an image." + "Download PNG"）；区 "View JSON"（"Download or open a validated view configuration." + "Download JSON" + "Open JSON"）；状态行（`coordinated_views/UI.R:826-905`）。 | 无对话框。Linked views 用 "Save view" / "Copy link" / "Load view" 三个内联钮 + 悬浮提示条 `cnx-view-note`（`viewmenu.tsx:130-157`）。 | 保留原设计 | 对话框、文案、按钮名按旧。新增的 "Copy link" 旧版没有，是否保留由用户裁定。 |

### 7.8 图例

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| CP-24 | 图表图例 | 图内右侧 `.cc-legend`，带标题，窄屏时顶部留 34px 避开工具栏（`custom.css:4140-4147`）。 | 图表右侧独立一栏 `.cnx-chart-legend`，有标题、色点、点击切换（`charts/chartview.tsx:166-180`）。 | 待截图确认 | 视觉待对照。 |

## 8. Login

旧：`auth.R`、`www/auth.css`、`www/auth.js`。新：`R/vapp_login_brand.R`、`R/vapp_login.R`、`inst/web/login/login.css`。两边都由 shinymanager 提供表单，内容文案大部分一致。

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| LG-01 | 页面标题和 logo | `<title>Sign in | CerebroNexus</title>`，logo 232px（`auth.R:155-162`，`auth.css:30`）。 | `<title>Sign in | {config$name}</title>`，logo 220px（`vapp_login_brand.R:22-33`，`login.css:15`）。 | 保留原设计 | logo 232px。 |
| LG-02 | 标题和说明 | h1 "Sign in"（28px/700，字距 -0.025em）、说明 "Use the account provided for this app."（16px，下边距 28px）（`auth.R:180-184`，`auth.css:31-42`）。 | 文案一致，h1 24px，说明 15px，下边距 24px（`vapp_login_brand.R:47-52`，`login.css:41-42`）。 | 保留原设计 | 文案已一致。h1 28px，字距，说明 16px/28px。 |
| LG-03 | 字段标签 | **"Username"**、**"Password"**（`auth.R:518-519`）。 | **没有调用 `shinymanager::set_labels`**，会显示 shinymanager 默认的 "Username:"、"Password:"（带冒号）。 | 保留原设计 | 补 `set_labels("en", …)`，文案同旧。 |
| LG-04 | 提交按钮 | 文案 **"Sign in"**，橙色 `#ff7800` 底、深色字 `#242424`，高 46px，悬停 `#f06e00`，按下 `#e66400`（`auth.R:516-517`，`auth.css:56-62`）。 | 默认文案 "Login"，蓝色 `#0072b2` 底、白字，高 40px（`login.css:56-58`）。 | 保留原设计 | 文案 "Sign in"，橙色，高 46px。 |
| LG-05 | 错误提示 | "Username or password is incorrect. Check your details and try again."，红系 `#fff2f1` 底、`#efc8c4` 边、`#963a30` 字（`auth.R:520`，`auth.css:96-97`）。限流提示 "Too many sign-in attempts. Try again in {n} s."（`auth.R:340`）。 | 默认 "Username or password are incorrect"（语法错的原句）。限流提示一致（`R/vapp_login_limit.R:151-156`）。底 `#fbeccb`、边 `#e69f00`、字 `#7a3300`（`login.css:72-76`）。 | 保留原设计 | 文案和红系配色照旧。 |
| LG-06 | 登录中状态 | 按钮切为 "Signing in…"，禁用，底部有 3px 滑动进度条，`aria-busy`，屏幕阅读器状态行 `#cerebro-auth-status`（`auth.R:190-205`，`auth.css:50-81`，`auth.js:12-25`）。 | 无。 | 保留原设计 | 补 `auth.js` 同等逻辑（新 `inst/web/login/` 没有 js）。 |
| LG-07 | 登录后过渡 | 表单移除后全屏过渡 "Opening workspace…"（带 logo，底 `#f7f7f9`），直到应用出现（`auth.js:55-72`）。 | 无。 | 保留原设计 | 与 F-19 的启动遮罩同一个视觉。 |
| LG-08 | 版式 | 页底 `#f7f7f9`，字体 "Source Sans Pro","Segoe UI",Arial，16px；卡片 max-width **432px**、圆角 **14px**、阴影 `0 8px 28px #20202008`、padding 36px；输入框高 46px、边 `#929298`、圆角 8px；聚焦边 `#bd4800` + 3px 光环（`auth.css:1-55`）。 | 页底 `#f3f4f6`，Arial 15px；卡片 400px、圆角 6px、无阴影、padding 32px；输入框高 40px、边 `#d1d5db`、圆角 6px；聚焦为蓝色 outline（`login.css:19-73`）。 | 保留原设计 | 按旧数值。 |
| LG-09 | 矮屏和窄屏 | ≤480px 缩 padding；高度 ≤600px 时内容靠上（`justify-content:flex-start`）（`auth.css:112-116`）。 | 仅 ≤480px 缩 padding，无矮屏规则（`login.css:77-79`）。 | 保留原设计 | 补矮屏规则。 |
| LG-10 | 页脚 | "Need access? Contact the person who shared this app."，14px 灰字，上方分隔线（`auth.R:166-168`）。 | 文案一致，13px（`vapp_login_brand.R:35-38`，`login.css:76`）。 | 保留原设计 | 14px。 |

## 本组最大的几处结构差异

1. **侧栏的 Preferences 区整块丢失**（F-12、F-13、F-14）：4 个开关（GPU acceleration、Show all panels、Cell tooltips、Highest expression on top）、带 "i" 气泡的开关控件和贴底布局都没有，新版只有一个旧版没有的主题按钮。
2. **菜单外观与顺序**（F-07、F-09、F-10）：没有图标和按页配色，选中是蓝底而不是琥珀胶囊，菜单顺序与旧版不同（Gene expression、Spatial/Trekker/Trajectory/Immune、Marker/Most expressed/Enriched/Extra 的相对位置都变了），"HLA & TCR motifs" 的大小写不同。
3. **没有"盒子"和页标题**（F-16、GR-06、CP-17）：旧版每页是 h1 页头加白色圆角卡片盒子（带折叠钮和 "info" 文字钮，info 弹模态），新版只有裸的 `Section` 加 "i" 展开行，h1 和副标题全无。
4. **Data info 页**（DI-02、DI-07、DI-12、F-25）：欢迎语整段丢失（`config$welcome` 已进配置但没人渲染）；统计卡由整体网格变成分散小卡；Explore 入口多了旧版没有的 4 项；全站 "dataset" 变成 "data set"。
5. **Share、Settings、Info 按钮三件套**（CP-16、CP-18、CP-22、CP-23）：旧版是琥珀色按钮组加 Share 对话框（含 PNG/JSON 导出），新版没有 Share，Settings 是无样式的普通按钮，抽屉始终模态且不能自由拖动。
6. **选中细胞的表、状态条、组成卡**（CP-02、CP-04、CP-06、CP-07、CP-08）：旧版是 "Table of selected cells" 盒子（两个开关、列显隐、排序、过滤行、分页、数值格式化着色）加 "Plot of selected cells" 盒子，新版是只有下载按钮的虚拟滚动表，没有排序过滤和格式化，也没有 "Plot of selected cells"。
7. **详情卡与悬停卡**（CP-12、CP-14）：旧版悬停卡是深色半透明浮层（首行 "Cell: …"），详情是居中卡片；新版是浅色浮层加右侧抽屉。
8. **Login 与运行期对话框**（LG-03 至 LG-08、F-19、F-20、F-23）：新版没有设置 shinymanager 标签，会显示 "Login"、"Username:"、"Username or password are incorrect"；登录按钮由橙色变蓝色；"Signing in…" 状态、"Opening workspace…" 过渡、启动遮罩、数据集加载卡片、Session 超时对话框全部缺失。

# 第二部分


> 路径简写：原 = `inst/viewer/`，新 = `srcts/src/pages/`（`ui/` = `srcts/src/ui/`）。新 Viewer 的样式只读到旧的 `style.css`，凡涉及颜色、字体、间距的新 Viewer 一侧都写"待截图确认"。判定里"已一致"只用于代码上确认相同的项。

## A. 共有部分（工具栏 / Settings 抽屉 / 图例 / 色标 / 面板标题 / panebar / 选区 / 点大小 / 背景图 / RGB / 基因选择器 / 信息按钮）

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| C-01 | 页面组织·页头 | 每页顶部 `cerebroVizPageHeader`：h1 标题 + 单行省略的副标题 + 琥珀色 "Info" 按钮（circle-info 图标）`shiny_UI.R:111-123`；h1 18px/650 `custom.css:625-631`，副标题 12.5px `:633-641` | 五页都没有页头、标题、Info 按钮。`projection.tsx:180-181`、`linked.tsx:239-240`、`expression.tsx:176`、`spatial.tsx:194-195`、`trekker/trekkerpage.tsx:51-52` 都直接从 `.cnx-controls` 开始 | 保留原设计 | VP-05 每页补 h1 + 副标题 + Info 按钮，副标题原文见各页第 1 行 |
| C-02 | 按钮·Info 弹窗机制 | Shiny `modalDialog(size="l", easyClose=TRUE, footer=NULL)`，标题 + 正文 `utility_functions.R:6179-6190` | 无页级弹窗。区块级是 `Section` 的圆形 "i" 钮，点开在区块内展开一段 `<p class="cnx-info">` `ui/section.tsx:11-27` | 因新架构必须改：无 Bootstrap/shinydashboard，`modalDialog` 不可用 | 外观按原设计：居中大弹窗、标题 + 正文、点背景或 Esc 关闭。用自有 `<dialog>` 做一个 Dialog 控件 |
| C-03 | 按钮·区块 info 钮 | 小按钮 `btn-xs cerebro-info-btn`，文字 "info"，title "Show additional information for this panel."，放在 Settings 区块标题行 `shiny_UI.R:49-64,125-135` | 圆形 "i" 钮，`aria-label="About {title}"`，点开内联展开 | 保留原设计 | 文字钮 "info" + 弹窗，不是内联展开段落 |
| C-04 | 控件位置·工具栏容器 | `.cerebro-viz-toolbar` 带边框卡片：border 1px、圆角 `--r-md`、背景 `--c-surface`、padding 8px 12px 5px、min-height 76px、控件底对齐、表单项 `flex:1 1 180px` `custom.css:641-678`；标签在控件上方 `:723` | `.cnx-controls` 容器，再叠一条 `.cnx-bar`（工具 + 状态 + 选区） | 待截图确认 | 新样式表在重写，需对照截图 |
| C-05 | 按钮·Settings | sliders 图标 + "Settings" + 右向三角 caret；琥珀色底/边；高 `--c-toolbar-control-height`；`margin-left:auto` 右置；`aria-expanded` 切换时 caret 旋转 90° `shiny_UI.R:89-101`、`custom.css:825-860`。Share 在左、Settings 在右 `shiny_UI.R:192-198` | 纯文字 "Settings" 钮 `.cnx-settings-button`，无图标、无 caret、无 `aria-expanded` `projection.tsx:196-198` | 保留原设计 | 补图标、caret、琥珀配色、右置 |
| C-06 | 按钮·Share | Projection、Gene expression、Spatial、Linked 都有 "Share"（share-alt 图标），点开 `#cv-config-dialog` `shiny_UI.R:173-190`。Trekker 没有 `trekker/UI.R:26-28` | 只有 Linked 有 "Save view / Copy link / Load view" 三钮 `linked/viewmenu.tsx:250-258`。其余页没有 | 保留原设计 | 见 LV-14 |
| C-07 | 布局·Settings 抽屉形态 | `position:fixed` 靠右、全高、宽 `clamp(400px,30vw,480px)`、左圆角 12px、阴影 `custom.css:863-880`。`aria-modal="false"`，宽屏非模态，页面仍可操作（`isModal()` 另管窄屏）`shiny_UI.R:137-158`、`settings_drawer.js:12-18`。标题栏 52px：标题 "Settings" + "×"（`aria-label="Close Settings"`）。顶部中间有 88px 拖拽把手可水平自由拖动，键盘左右键移 24px `settings_drawer.js:74-110`。Esc 关闭 `:292` | `Drawer` 带全屏 scrim，`aria-modal="true"`，点背景关闭；标题 `<h3>`，"⇄" 钮 + 拖到左/右半屏切边；Tab 焦点圈住 `ui/drawer.tsx:63-89,29-33` | 保留原设计 | 去掉 scrim、改非模态，拖动改为水平自由拖动。"⇄" 钮和半屏切边是新增，要不要留请主线决定 |
| C-08 | 控件位置·抽屉分区 | `cerebroSettingsSection`：标题 span + 右侧 info 钮，内容区 `.cerebro-settings-content`；区内控件都不显示时整区含标题隐藏 `shiny_UI.R:125-135`、`settings_drawer.js:44-56` | `Section`：`<h4>` + "i" 钮 + 内联 `<p>`；Section 的 `info` 为必填，所以每区都有 | 保留原设计 | 原 Linked、Trekker 的抽屉区没有 info 钮，别给所有区强加 |
| C-09 | 图例·位置与形态 | 水平 chips 一行，在画布上方 `.cerebro-cell-view-legend` `cell_views.js:10787-10805`（Linked：`div#cv-legend` 在网格上方 `coordinated_views/UI.R:625`）。前缀标题 "列名:" `cell_views.js:6450-6456` | 画布内浮层 `.cnx-legend-box` 竖排列表，`<h4>` = 列名（无冒号）`ui/legend.tsx:20-40` | 保留原设计 | 横排、画布上方、标题带冒号。浮层是否因单 canvas 必须，没有依据，不判"必须改" |
| C-10 | 图例·项的写法与点击 | 每项 ● + 名称 + `" (计数)"`；只有 1 个水平时不写计数；点击切换显示，隐藏项加 class `off`；没有双击孤立 `cell_views.js:6458-6470` | ● + 名称 + 计数（无括号，千分位）；点击切换，双击或按 I 键只留该项 `ui/legend.tsx:23-37` | 保留原设计 | 计数写成 "(123)"。双击/I 孤立是新增，建议保留 |
| C-11 | 图例·长列表折叠 | 超过 24 项（`LEGEND_LONG`）收成三行可滚动，末尾钮 "Show all N" / "Show less"（`aria-expanded`）`cell_views.js:6471-6490` | 无折叠逻辑，全部项一次列出 | 保留原设计 | 补折叠与按钮文案 |
| C-12 | 图例·分组行 | Split by 时另起一行：标题 "名称:" + 最多 24 项 + "+N more" `cell_views.js:6283-6321` | 无（没有 Split by） | 保留原设计 | 随 Split by 一起补 |
| C-13 | 色标·形态 | `#cv-cbar` flex 行：左端数值 `toFixed(1)`（如 "0.0"）· 渐变条 · 右端数值 · 说明文字（如 "GENE (log-normalised)"，默认 "expression"）`UI.R:626-634`、`cell_views.js:6205-6242`。色板 viridis | `.cnx-colorbar`：标签在最左 + lo + ramp + hi，数值 `toPrecision(4)` `linked/controls.tsx:100-115`、`expression.tsx:286-292`、`spatial/genecontrols.tsx:78-85`、`trekker/trekkerpage.tsx:20-33` | 保留原设计 | 数值格式、说明文字位置对齐原版。色板 id 待核（新 `RAMP` 取值未读） |
| C-14 | 色标·裁剪与共享范围 | 裁剪时端点前缀 "≤"/"≥" 无空格 `cell_views.js:6236-6237`。多基因共享：文字 "Shared expression range:" + "lo–hi"，无渐变 `:6267-6280`。distinct 面板色：标题后跟迷你渐变 `.cv-panel-scale` `:6243-6266` | "≤ "/"≥ " 带空格 `linked/controls.tsx:103-104`。没有 "Shared expression range:"，没有 per-panel 迷你色标（Expression 的色标在面板标签里） | 保留原设计 | 空格与文案改回 |
| C-15 | 面板标题·形态 | 每面板 `.cv-pane-head`：标题（名称 + 较淡较小的 " · N cells"，RGB 通道前缀彩色圆点 `setPaneTitle` `cell_views.js:13600-13620`）+ 角色徽标（默认隐藏）+ Trekker 信息钮 + "Enlarge" 钮 `UI.R:123-171` | 多面板时画布上叠纯文字 `.cnx-panel-label`（`linked.tsx:302-311`、`spatial.tsx:277-288`、`scatter/frame.tsx:280-290`、`expression.tsx:283-294`）。单面板页面完全没有标题。无 " · N cells" 副计数、无徽标、无 Enlarge 钮 | 保留原设计 | 标签已按 `layout.boxes` 定位，补标题栏样式、计数、Enlarge 钮即可。单面板页原版是否显示标题待截图 |
| C-16 | 按钮·panebar（每面板工具） | 面板画布右上角悬停浮出 `.cv-panebar`，图标钮 + 悬停提示（CSS 350ms 延迟）。顺序：Box select（vector-square）、Lasso select（draw-polygon，默认 on）、"Pan · or shift-drag"（up-down-left-right）、"Rotate · 3-D embedding"（cube，仅 3D）；Zoom in（search-plus）、Zoom out（search-minus）、"Zoom this panel to the selection"（crop-simple，有选区才显示）、Reset view（house）、Clear selection（eraser，有选区才显示）、Download PNG（download，小屏标签 "Save"）。小屏收成 "Tools"（sliders）钮 `UI.R:23-116` | 页级一条 `.cnx-tools`，文字钮，在画布上方：Lasso、Box、Pan（3D 为 Rotate、Pan）| Zoom in、Zoom out、Reset view。只有 Projection 有 "Download PNG" `projection.tsx:221-248`、`linked.tsx:257-274`、`expression.tsx:243-259`、`spatial.tsx:238-254`、`scatter/frame.tsx:236-` | 保留原设计 | 图标钮 + 悬停提示 + 画布右上角浮出；顺序 Box 在 Lasso 前。多面板页每个面板各一条。各面板共用一个 canvas，工具条改成按面板矩形定位的 DOM 覆盖层即可，不构成"必须改"。每面板的 Focus/Clear/PNG 钮要补 |
| C-17 | 选区状态·工具栏位 | 工具栏内 `.cerebro-selection-status-slot`。无选区：引导 `arrow-pointer` 图标 + 小标 "Selection workspace" + "Drag on the plot to create an active cohort."。有选区：小标 "Active cohort" + 读数 "Selected **N** / M cells" + 主要类型 "Type · 42%" + "Selected in X" + [Focus（crop-simple）][Clear（eraser）] `shiny_UI.R:200-282`、`cell_views.js:5096-5117` | 有选区才出现 `.cnx-selection-bar`："N cells selected"（Linked 追加 " in X"）+ 按钮：Projection 为 Table、Focus（3D 禁用）、Clear；Linked 为 Focus、Table、Clear；Spatial、Expression、Trekker 为 Table、Clear。无引导文案、无 profile `projection.tsx:252-265`、`linked.tsx:278-293`、`spatial.tsx:258-268`、`expression.tsx:263-273`、`scatter/frame.tsx:259-` | 保留原设计 | 读数改 "Selected N / M cells"；补引导、profile；Spatial、Expression、Trekker 补 Focus。Table 钮是新增 |
| C-18 | 术语与文案·Shown 读数 | Linked `#cv-shown`："showing N of M cells"（小写开头，只在被过滤/抽样时显示）`cell_views.js:3891-3898`、`UI.R:389` | Projection、Expression：`Showing N of M cells`（大写）`projection.tsx:249-251`、`expression.tsx:260-262`。Spatial、Linked、Trekker 同位置是 `session.notice` | 保留原设计 | 小写 "showing …"。其他页的位置待截图 |
| C-19 | 选区组成卡 | `.cerebro-selection-composition-card`：头部有拖动把手、标题 "Composition"、"选中/总数"、折叠钮；副标题 "Selected cells · by <列名>"；最多 5 行 + "Other"，每行 ● 名称 + 横条 + "count · pct%" `cell_views.js:5118-5160` | `.cnx-composition`：`<h4>` "N / M" + 列表（点、名称、count、pct 一位小数）`projection.tsx:279-295` | 保留原设计 | 补 "Composition" 标题、"by 列名"、条形、拖动/折叠、Other 合并（新版是否合并待确认） |
| C-20 | 控件·点大小与透明度 | "Point size"（`viewerLimitedSlider`，限值取 `preferences[["cell_point_size"]]`）+ "Point opacity" `overview/scatter_parameters.R:20-31`。Spatial、Linked 的 Point size 右上带 "Auto" 小开关，title "On: each section gets the size that suits how densely its cells sit and how large its panel is. Off: the slider sets one size." `ui_point_size.R:7-20`。Linked：1–20 step 1，默认 5；Opacity 0.1–1 step 0.1 `UI.R:403-421` | "Point size" 0.25–4 step 0.25（1 = 数据集建议值），"Opacity" 0.1–1 step 0.05；无 Auto 开关 `scatter/frame.tsx:114-115`、`linked/controls.tsx:123-124` | 保留原设计（标签、Auto）；数值尺度待截图确认 | "Opacity" 改回 "Point opacity"，补 Auto。滑块量程是否按原版 1–20，需对照 spec 与实际观感 |
| C-21 | 术语与文案·Data 区 | "Show % of cells"（Linked step 10）`scatter_parameters.R:40-45` | "Cells shown (%)" step 5 `scatter/frame.tsx:118` | 保留原设计 | 标签、步长改回 |
| C-22 | 控件·Appearance 其余项 | "Group labels"（仅 Colour by 为分组时）、"Draw border around cells" `utility_functions.R:6470`、"Keep plots square" `:6480`；Spatial、Linked 另有 "Outline points on dark pictures"；Spatial 另有 "Outline group regions (convex hull)" `spatial/UI_projection_controls.R:127-216`、`UI.R:422-441` | 一项都没有（五页都是） | 保留原设计 | 逐项补回 |
| C-23 | 按钮·背景图条 | 抽屉区 "Background image"（有图才显示）：section 页签、"Image" 下拉（Spatial 不放这个下拉）、小标题 "Alignment"、六个 range + 数字框对（"Opacity"、"Horizontal"、"Vertical"、"Scale X"、"Scale Y"、"Rotation"）、复选 "Show this image"、"Lock aspect ratio"、"Flip horizontally"、"Flip vertically"，按钮 "Reset to preset"、Spatial 另有 "Copy alignment as preset"（附代码预览），底注 "Changes apply only to this session." `ui_background_image_editor.R:109-142,149-262` | 区块标题 "Pictures"。每 section 一个 "Picture" 或 "<name>: picture" 下拉（选项 None + 图）；提示 "Adjusting the picture of {name}"；复选 "Show the picture"；滑块 "Picture opacity"、"Move right"、"Move down"、"Scale X"、"Scale Y"、"Rotation"；复选 "Flip horizontally"、"Flip vertically"；按钮 "Reset to the preset" `spatial/alignment.tsx:161-227` | 保留原设计 | 缺：区块名 "Background image"、数字框、"Lock aspect ratio"、"Copy alignment as preset"、"Changes apply only to this session."、section 页签。文案差：Opacity→Picture opacity、Horizontal→Move right、Vertical→Move down、Show this image→Show the picture、Reset to preset→Reset to the preset |
| C-24 | 控件·RGB 基因框 | 一个 form-group，标签 "Co-expression (R / G / B)"，内含并排三个 selectize，每个带通道色点，占位 "gene"，`aria-label` "Red channel gene" 等 `ui_rgb_fields.R:9-54` | 三个纯 `<input type=text>`，标签 "Red"、"Green"、"Blue"，无色点，无总标签，无下拉检索，`onChange` 才生效 `expression.tsx:217-236`、`spatial/genecontrols.tsx:52-67` | 保留原设计 | 一个组合字段 + 色点 + 可检索下拉。下拉检索走 C-25 的新控件 |
| C-25 | 控件·基因选择器 | selectize 下拉：Expression 为多选（chips 带 remove_button，`create=TRUE`，`maxOptions` 1000，占位无）`gene_expression/UI_projection_input_type.R:13-24`；Spatial 单选 "Gene"，占位 "Select a gene..." `spatial/UI_projection_main_parameters.R:360-371`；Trekker 单选 "Gene"，`create=TRUE`，占位 "search or type a gene..." `trekker/server.R:115-130`。浏览器本地检索全部基因 `gene-selector.js`；悬停选项出预览卡 `gene_expression/obj_gene_preview.R` | `GeneSelector` 常驻大块：标签 "Genes"、文本框（占位 "Search, or paste a list of genes"）+ [Add][Clear] + 已选 chips（×）+ 计数 "N of M genes" + 192px 高虚拟列表 `expression/geneselector.tsx:31-126` | 外观保留原设计；实现因新架构必须改：无 selectize，几万个基因不能全进 DOM，需自有 combobox + 虚拟列表 | 收成工具栏里的单个下拉字段：chips + 弹出的检索列表。标签 "Gene(s)"/"Gene"。悬停预览卡新旧都有 |
| C-26 | 控件·下拉与多选 | 原生/selectize 下拉，标签在上；多选为 selectize chips（remove_button）。Linked 的 Colour by 有分组：optgroup "Grouping variables"、"Other categorical"、"Continuous"、"Gene expression"，不可选项写 "X — N levels, too many to colour" `cell_views.js:8225-8260` | `Select` 自绘 combobox，选项后可带小字 hint。`MultiSelect` 是常开的 fieldset：整列复选框 + 列表下方 [All][None] `ui/select.tsx`、`ui/multiselect.tsx:42-72` | 待截图确认（下拉外观）；多选形态保留原设计 | 工具栏里的多选（Projection、Sections、Panels）应是 chips 字段 + 弹出列表，不是展开的整列复选框 |
| C-27 | 按钮·开关 | `shinyWidgets::materialSwitch`："Cross-view highlight"、"Sync zoom"、"Automatically format numbers:"、"Highlight values with colours:" | 普通复选框 `.cnx-check`；文案也变了 | 外观保留原设计；实现因新架构必须改：无 shinyWidgets | 在 `ui/` 新增 Switch 控件，现有八个控件里没有 |
| C-28 | 布局·选中细胞的 Plot/Table 区 | 画布下方两个 box：`Plot of selected cells`（"Variable to compare:" 下拉 + 图，info 弹窗标题 "Plot of selected cells"，正文 "For categorical colours, bars show the groups in the selected cells. For continuous colours, violin/box plots compare selected and unselected cells."）与 `Table of selected cells`（两个开关 "Automatically format numbers:"、"Highlight values with colours:" + DT，info 弹窗标题 "Details of selected cells"）`utility_functions.R:6205-6277` | 无 Plot 区。Table 点 [Table] 才出现：标题行 "N selected cells" + [Download CSV][Download Excel][Close table]，`<details>` "Columns (n)" `projection/tableview.tsx:74-114` | 保留原设计 | Plot 区补回；Table 区的标题、开关、info 补回。DT 本身因新架构必须改（无 DT/jQuery），用 VirtualTable，外观与按钮位置向原版靠 |
| C-29 | 布局·box 容器 | shinydashboard `box`：标题栏实心、可折叠 `shiny_UI.R:32-47`。标题 `boxTitle(...)` + info 钮 | `Section` 不折叠；`Card`（可折叠）在这五页没用到 `ui/card.tsx` | 因新架构必须改：无 shinydashboard，box 的 DOM 与 JS 折叠不能留，但外观（标题栏 + 折叠钮 + info）按原版 | 用 `Card` 复现标题栏、折叠钮、info 钮 |
| C-30 | 按钮·悬停/点击卡 | `.cv-tip`：悬停短卡 → 点击固定（pinned），按钮 "Details"、"Close"，再大卡 `cell_views.js:6550-6552` | `CellCardView`：悬停卡 → pinned，按钮 "Details"、"Close"，详情用 `Drawer` + `<dl>` `projection/cardview.tsx:17-57` | 待截图确认 | 按钮文案已一致；详情是大卡还是侧抽屉，需看原版实际形态 |
| C-31 | 术语与文案·加载与错误 | "Loading data set…" `cell_views.js:10780` 附近 | "Loading…"、"Unable to update this view: …" | 待截图确认 | 原版错误提示未读到 |

## B. Projection（原 `overview`）

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| PJ-01 | 页头 | h1 "Projection"；副标题 "Explore cells in dimensional-reduction space and colour them by registered groups."；Info `overview/UI_projection.R:6-10` | 无 `projection.tsx:179-181` | 保留原设计 | 见 C-01 |
| PJ-02 | Info 文案 | 标题 "Dimensional reduction"；"Interactive projection of cells into 2-dimensional space based on their expression profile." + 5 条列表（tSNE/UMAP、着色选项、"Confidence ellipses show the 95% confidence regions."、"Samples and clusters can be removed from the plot individually to highlight a contrast of interest."、"Point size, point opacity, and the percentage of displayed cells can be changed in Settings."）+ 末句 "The plot is interactive (drag and zoom) but depending on the computer of the user and the number of cells displayed it can become very slow." `utility_functions.R:6439-6455`、`overview/out_projection.R:1-2` | 无 | 保留原设计 | 原文逐字带过去；其中 "Confidence ellipses" 等描述的功能新版没有，补功能或删句要主线定 |
| PJ-03 | 控件·Projection 下拉 | `selectInput` 标签 "Projection"，选项是 `availableProjections()` 的纯名称 `overview/UI_projection_main_parameters.R:16-21` | 标签 "Projection"，选项 `${p.name} (${p.dims}D)` `projection.tsx:184-189` | 保留原设计 | 去掉 "(2D)"/"(3D)" 后缀 |
| PJ-04 | 控件·Colour by | `selectInput` "Colour by"，选项只含分组变量，默认 `main_group` `UI_projection_main_parameters.R:22-27`、`utility_functions.R:338-383` | "Colour by"，选项 `session.groups` `projection.tsx:190-195` | 保留原设计（已一致） | 默认项待截图确认 |
| PJ-05 | 控件·Split by | "Split by"（None + 列）；选后出现 "Columns"（Auto、1–8）与开关 "Sync zoom"（title "Zoom and pan every split panel together"）`UI_projection_main_parameters.R:28-32`、`core/split_by.R:79-130` | 无 | 保留原设计 | 整套补回，含图例分组行（C-12） |
| PJ-06 | 控件位置·工具栏右侧 | Share + Settings `overview/UI_projection.R:23-29` | 只有 Settings | 保留原设计 | C-05、C-06 |
| PJ-07 | 控件·Settings 抽屉 | Appearance（Point size、Point opacity、Group labels（条件）、Draw border around cells、Keep plots square；info 钮）；Data（"Show % of cells"）；Group filters（info 钮）`overview/UI_projection.R:30-53` | Appearance（Point size、Opacity）；Data（Cells shown (%)）；Filters `projection.tsx:202-220` | 保留原设计 | 区块名 "Group filters"，新为 "Filters"；其余见 C-20 至 C-22 |
| PJ-08 | 术语与文案·Appearance info | 弹窗标题 "Additional parameters for projection"；正文 "The elements in this panel allow you to control what and how results are displayed across the whole tab." + 列表 "Point size: Controls how large the cells should be." / "Point opacity: Controls the transparency of the cells." / "Show % of cells: Using the slider, you can randomly remove a fraction of cells from the plot. This can be useful for large data sets and/or computers with limited resources." `scatter_parameters.R:52-69` | "How the cells are drawn: the size of a point and how see-through it is. Both are part of the view, so a saved or shared view keeps them." `projection.tsx:204` | 保留原设计 | 原文逐字；新文案提到的 "saved or shared view" 只在 Linked 有意义 |
| PJ-09 | 控件·Group filters | 每个分组变量一个 chip 钮 "标签 n/N"，点开弹出菜单：[All][None] + 每级 ●色点 + 名称复选；默认列出全部分组变量，全选即无过滤 `module/group_filters/group_filters_widget.R:5-43` | 区块 "Filters"：初始提示 "Every cell is shown. Add a filter to keep some of them."；"Add a filter" 下拉（占位 "Choose a column…"，hint "N levels"/"number"）；每个过滤一行：展开的 `MultiSelect`（标题 "{col} ({k} of {n})"，无色点，All/None 在列表下）+ "Remove" 钮；数值列用 `NumberRange` `projection/filters.tsx:11-58` | 保留原设计 | chip + 弹出菜单 + 色点 + All/None 在上。数值范围过滤是新增 |
| PJ-10 | 术语与文案·Filters info | 弹窗标题 "Group filters for projection"；"The elements in this panel allow you to select which cells should be plotted based on the group(s) they belong to. For each grouping variable, you can activate or deactivate group levels. Only cells that are pass all filters (for each grouping variable) are shown in the projection." `overview/UI_projection_controls.R:14-23`（原文 "that are pass" 疑似笔误，逐字带还是改，由主线定） | "Keep only the cells that pass every filter. A filter on a category keeps the levels you tick; a filter on a number keeps the cells between the two bounds. The picture, the legend counts and the selection follow." `filters.tsx:48` | 保留原设计 | |
| PJ-11 | 按钮·Download PNG | 在每面板 panebar 与 Share 对话框 "Image" 区 `UI.R:112,859-869` | 工具栏文字钮 "Download PNG"（仅 Projection）`projection.tsx:238-247` | 保留原设计 | 并入 panebar 与 Share 对话框 |
| PJ-12 | 图例与组成卡 | C-09 至 C-12、C-19 | 图例标题为列名，计数无括号 | 保留原设计 | 同 C |
| PJ-13 | 布局·画布下方 | `uiOutput` Plot of selected cells + Table of selected cells `overview/UI.R:26-27` | 仅 Table 面板 `projection.tsx:304` | 保留原设计 | C-28 |

原有而新无：页头、Info、Split by 全套、Share、Group labels、Draw border、Keep plots square、Auto 无（Projection 原版无）、图例折叠、Plot of selected cells、Table 开关与 info、Focus 之外的 panebar 图标钮。新有而原无：数值范围过滤、Table 按需面板、Download PNG 文字钮、图例双击孤立。

## C. Linked views（原 `coordinated_views`）

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| LV-01 | 页头 | h1 "Linked views"；副标题 `#cv-meta`：初始 "Load a single-cell data set to explore its modalities together."，运行时 "N cells · K linked spaces (a · b)"，无面板时 "N cells · no views chosen: pick a projection or a section above"；Info `coordinated_views/UI.R:221-226`、`cell_views.js:8853-8868` | 无 | 保留原设计 | |
| LV-02 | Info 文案 | 弹窗标题 "Linked views"，六段：同一批细胞的多种布局、"Coordinated selection"（含 3D 面板只显示选区不做选区）、"Readout"、"Colouring"、"Navigating"、灰字 "Why this is different. …" `coordinated_views/server.R:1875-1937` | 无 | 保留原设计 | 原文提到 Clonal expansion、clonotype，新版没有这些功能，改文案要主线定 |
| LV-03 | 控件·面板选择 | 两个 selectize 多选：`Projection`（`#cv-pick-proj`）；`Sections`（仅有空间数据时显示）`UI.R:236-251` | 一个 `MultiSelect` "Panels"，常开复选列表；项 "UMAP"/"UMAP (3-D)" + 灰字 "projection"/"section" `linked/controls.tsx:22-27,56-67` | 保留原设计 | 拆回两个 chips 字段；"(3-D)" 标记保留（原 Info 也说 3D 在选择器里标出） |
| LV-04 | 控件·Colour by | selectize，optgroup "Grouping variables"、"Other categorical"、"Continuous"、"Gene expression"（项 "Mean expression"、"Separate panels"、"RGB co-expression"）`cell_views.js:8225-8260` | 平铺列表 + 灰字 hint（"group"/"category"/"continuous"）；末尾 "Gene expression"（hint "one gene"）、"RGB co-expression"（hint "three genes"）`controls.tsx:35-46`、`color.ts:30-45` | 保留原设计 | 分组 optgroup 与 3 个模式名。"Separate panels" 新版没有 |
| LV-05 | 控件·Gene(s) | selectize "Gene(s)"，多选，占位 "select genes..."，remove_button，maxOptions 1000；只在基因模式出现；多基因按 基因 × 空间 展开成网格，上限 12 面板 `UI.R:262-280` | 一个 `GeneSelector`（单基因，常驻大块）`spatial/genecontrols.tsx:34-49` | 保留原设计 | 多基因网格、Panel colours 都缺，见 LV-06 |
| LV-06 | 控件·Panel colours | select "Panel colours"：[Shared scale][Distinct colours] `UI.R:281-291` | 无 | 保留原设计 | 随多基因网格补 |
| LV-07 | 控件·RGB | `cerebroRgbGeneFields`（C-24）`UI.R:294-299` | 三个文本框 | 保留原设计 | C-24 |
| LV-08 | 控件·Split by | "Split by" `UI.R:301-307` | 无 | 保留原设计 | |
| LV-09 | 控件·Background images | 工具栏 selectize 多选 "Background images"（一个 section 一项）`UI.R:311-317` | 只在 Settings 区块 "Pictures" 里 | 保留原设计 | 位置回工具栏，标签 "Background images" |
| LV-10 | 控件·Clonal layout 与 clone 面板 | 分段钮 "Rank stack" / "Expansion bands"（`<br>` 分行），仅有 clone 空间时显示 `UI.R:322-345` | 无（没有 clone 空间，`SpaceRef` 只有 projection/section）| 保留原设计 | 属 Immune 内容，是否在 Linked 中保留请主线定，不是风格问题 |
| LV-11 | 控件·Columns | "Columns"（Auto、1–8，`cerebroColumnsInput`）`UI.R:348-353`、`ui_rgb_fields.R:76-92` | "Columns"（Auto、1–6），仅 ≥2 面板时出现 `controls.tsx:17,75` | 保留原设计 | 补到 8 |
| LV-12 | 控件·Enlarge | 每面板标题栏 "Enlarge"/"Restore" 钮（expand/compress 图标，`aria-pressed`）+ 点标题 + 双击画布；放大后其余面板成缩略条；"Back to overview" 钮（table-cells-large）`UI.R:145-158,547-552`、`cell_views.js:4215-4235` | 工具栏 "Enlarge" 下拉：[None (all the same size)] + 面板；点缩略面板也放大 `controls.tsx:76-86`、`linked.tsx:139-142` | 保留原设计 | 每面板加按钮；缩略条画在同一 canvas 上，这是单上下文架构的自然结果，可保留 |
| LV-13 | 控件·Cross-view highlight | materialSwitch "Cross-view highlight"，title "Highlight the same cell in other linked plots. Cell tooltips are controlled in Preferences; clicking and selection remain available." `UI.R:358-368` | 复选框 "Mark the cell under the pointer in every panel" `controls.tsx:87-89` | 保留原设计 | 文案、开关形态改回 |
| LV-14 | 按钮·Share | "Share"（share-alt），就绪前 disabled，title "The linked workspace is waiting for its plots"；对话框：小标 "View configuration"、标题 "Share view"、隐私句 "Download this display state and its selected cell barcodes as JSON, then open it in another compatible CerebroNexus session. Source data stays on this device."、区 "Image"（"Download the current view as an image." + "Download PNG"）、区 "View JSON"（"Download or open a validated view configuration." + "Download JSON" + "Open JSON"）`UI.R:375-380,830-915` | 工具栏三钮 "Save view"、"Copy link"、"Load view"（title 为等待原因）+ 链接框 + 画布横幅 `viewmenu.tsx:250-275` | 保留原设计 | 一个 "Share" 钮 + `<dialog>`，含 PNG、JSON 下载、JSON 打开；"Copy link" 是新增功能，放进同一对话框。`<dialog>` 本身新旧都能用 |
| LV-15 | 布局·引导与 Active cohort | 引导条：小标 "Linked workspace"（link 图标）+ "Drag in any view to create an active cohort. Use Enlarge to make one view bigger while the others stay linked." + "Back to overview" 钮。Active cohort 条：小标 "Active cohort" · "N / M selected" · 主要类型 · "From X" · 覆盖说明 · [Focus][Clear] `UI.R:528-621`、`cell_views.js:5889-5960` | 无引导；选区条见 C-17 | 保留原设计 | |
| LV-16 | 术语与文案·Shown 读数 | `#cv-shown` "showing N of M cells" | `session.notice` 位 | 保留原设计 | C-18 |
| LV-17 | 布局·Readout 区 | `#cv-readout`：选区后出现字段摘要 + 组成 + "Top clonotypes in selection"（"N of M carry a receptor"，表头 "#"、"Clonotype"、"in sel."、"clone size"、"% of sel."）+ 提示 "Click a clonotype row to select all its cells across every panel." `UI.R:687`、`cell_views.js:6150-6195` | 无（只有画布内 composition 浮层）| 保留原设计 | clonotype 部分随 LV-10 |
| LV-18 | 布局·Settings 抽屉内容 | Appearance（Point size + Auto、Point opacity、Group labels、Draw border around cells、Outline points on dark pictures、Keep plots square）；Data（"Show % of cells"、"Colour range"：Full range / 1-99% / 2-98% / 5-95%，默认 1-99%，仅连续色时显示）；Background image；Spatial mapping（仅 Trekker）；Group filters `UI.R:396-523` | Appearance（Point size、Opacity）；Data（Cells shown (%)、"Show all panels, even without graphics hardware"、"Highest expression on top"）；Pictures；Filters `controls.tsx:118-139` | 保留原设计 | "Colour range" 现在放工具栏 `controls.tsx:74`，应回到 Data 区；其余 C-20 至 C-23 |
| LV-19 | 术语与文案·GPU 上限提示 | 页顶 `.cerebro-cap-note`："No GPU in this browser: showing 2 panels at a time." + 链接钮 "Show all (slow)" `ui_rgb_fields.R:62-74` | 复选框 "Show all panels, even without graphics hardware"；有无提示条未读到 | 待截图确认 | |
| LV-20 | 面板标题与每面板钮 | `cv-ptitle` + 角色徽标 + Trekker 信息钮 + Enlarge + 右上 panebar；Moran 角标 `cv-moran-badge`（点开 Moran's I 对话框）`UI.R:123-215` | 画布上 `.cnx-panel-label`；`data-thumb` 区分缩略面板 | 保留原设计 | C-15、C-16 |
| LV-21 | 布局·Trekker insights | 抽屉与面板都有 Trekker 支持：折叠区 "Trekker insights"、三 tab、"Positioning evidence" 弹窗、"Spatial pattern" Moran 弹窗 `UI.R:693-818,916-949` | 无 | 保留原设计 | Trekker 空间能否放进 Linked 请主线定，不是纯风格问题 |
| LV-22 | 布局·选区的 Plot/Table | `uiOutput("coordviews_selected_cells_UI")` `UI.R:822-825` | Table 面板 | 保留原设计 | C-28 |

原有而新无：页头 + 动态副标题 + Info；Clonal layout 与 clone 面板；Panel colours 与多基因网格；Split by；Background images（工具栏）；per-pane Enlarge/Restore、Back to overview；Linked workspace 引导与 Active cohort 条；Readout（clonotype 表）；Trekker insights；Share 对话框；"Colour range" 在 Data 区；Appearance 的 Group labels、Draw border、Outline points、Keep plots square；Auto 开关。新有而原无：Enlarge 下拉与缩略条；Save/Copy link/Load view 与横幅；"Show all panels…" 与 "Highest expression on top" 复选框；Colour by 的 hint 小字。

## D. Gene expression

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| GE-01 | 页头 | h1 "Gene expression"；副标题 "Explore gene expression across cells in projection or trajectory space."；Info `gene_expression/UI.R:18-22` | 无 `expression.tsx:176` | 保留原设计 | |
| GE-02 | Info 文案 | 标题 "Dimensional reduction"；"Interactive projection of cells into two- or three-dimensional space based on their expression profile." + 4 条 + "Display mode" 段（"Mean expression averages the selected genes per cell. Separate panels shows each gene for 2–9 selected genes in a two-dimensional projection; other cases use mean expression. …"）+ "RGB layout" 段 `gene_expression/out_projection.R:13-37` | 无 | 保留原设计 | |
| GE-03 | 控件·Projection 下拉 | "Projection"，选项分组 "Projections"/"Trajectories" `UI_projection_controls.R:7-12` | "Projection"，选项 `${p.name} (${p.dims}D)`，无轨迹分组 `expression.tsx:180` | 保留原设计 | 去后缀；轨迹是否入此下拉请主线定 |
| GE-04 | 控件·Display mode | 下拉 "Display mode"：[Mean expression][Separate panels][RGB co-expression] `UI_projection_controls.R:20-31` | 两个复选框 "RGB co-expression"、"A panel for each gene"（少于 2 基因禁用）`expression.tsx:196-203` | 保留原设计 | 改回下拉，选项文案逐字 |
| GE-05 | 控件·RGB layout | 下拉 "RGB layout"：[Composite RGB][Separate channels]，仅 RGB 模式 `gene_expression/UI.R:51-62` | 下拉 "Layout"：[Merged][Separate channels] `expression.tsx:225-233` | 保留原设计 | 标签与 "Composite RGB" 选项名改回 |
| GE-06 | 控件·Gene(s) | selectize "Gene(s)"，多选，chips，`create=TRUE` | `GeneSelector` 常驻大块 | 外观保留原设计；实现因新架构必须改 | C-25 |
| GE-07 | 控件·Panel colours | "Panel colours"：[Shared scale][Distinct colours]，仅 Separate panels 且 ≥2 基因 `UI_projection_controls.R:79-92` | "Panel colours"：[Shared scale][Each its own] `expression.tsx:205-213` | 保留原设计 | "Distinct colours" 选项名 |
| GE-08 | 术语与文案·基因缺失与回退 | 缺失：警告图标 + "Not found in this data set:" + 加粗基因名 `out_genes_displayed.R:22-29`。回退："Showing mean expression: Separate panels supports 2–9 genes in a 2D projection." `:18-20` | "Not found in the data set: …" `geneselector.tsx:113`；回退 "Separate panels need a 2D projection and 2 to 9 genes (at most 9 genes)." `expression.tsx:240`、`session.ts:43`（后半句重复）| 保留原设计 | 逐字改回 |
| GE-09 | 术语与文案·RGB 说明 | 小字 "RGB starts with the first three available genes; your full gene list is kept. Each channel uses its own maximum, so brightness is not comparable across genes." `UI_projection_input_type.R:36-39`；图例注 "Each channel is scaled independently to its gene’s expression range." `cell_views.js:6425` | "R + G is yellow, R + B magenta, G + B cyan. Each channel is scaled on its own, so brightness cannot be compared between genes." `expression.tsx:234` | 保留原设计 | |
| GE-10 | 控件·Settings 抽屉 | Appearance（Point size、Point opacity、Draw border around cells、Keep plots square；info 钮）；Data（"Highest expression on top"、"Show % of cells"）；Group filters（info 钮）`gene_expression/UI.R:74-96`、`UI_projection_additional_parameters.R` | 抽屉里只有 Filters `expression.tsx:188-190`；"Highest expression on top" 在工具栏 | 保留原设计 | 补 Appearance 与 Data 两区（Point size、Opacity、Cells shown 在 Expression 页没有入口） |
| GE-11 | 控件·Share / 选区状态 | Share + Settings；选区状态 [Focus][Clear] | 只有 Settings；选区条 Table、Clear（无 Focus）| 保留原设计 | C-05、C-17 |
| GE-12 | 色标 | `#cv-cbar`（单基因，说明 "GENE (log-normalised)"）；多面板共享 "Shared expression range:"；distinct 时每面板迷你色标 | 每个面板标签内一个 `.cnx-colorbar`（min ramp max），无基因时 "No gene chosen" `expression.tsx:283-294` | 保留原设计 | C-13、C-14 |
| GE-13 | 布局·下方区块顺序 | 依次：Details of selected cells（Box）、Expression levels in selected cells、Expression levels by group、Expression levels by gene `gene_expression/UI.R:127-134` | 依次：Table 面板、by gene、by group、in selected cells `expression.tsx:303-304`、`summaryview.tsx:185-198` | 保留原设计 | 顺序对调；Box 外观见 C-29 |
| GE-14 | 术语与文案·下方区块标题 | "Details of selected cells"；"Expression levels in selected cells"；"Expression levels by group"（下拉 "Select a group to show expression by:"）；"Expression levels by gene" `UI_expression_by_group.R:49-56` | 三个 `Section` 标题同名；下拉标签 "Group"；Table 无 "Details of selected cells" 标题 `summaryview.tsx:185-191` | 保留原设计（标题已一致）| 下拉标签改回长句；Table 区加标题 |
| GE-15 | 术语与文案·下方区块 info | by gene："Mean log-normalised expression across all cells for up to 50 selected genes. This comparison is shown only when at least two genes are selected."；by group："Log-normalised expression by group. Mean expression mode averages the selected genes for each cell; Separate panels and RGB modes retain one panel per gene or populated channel."；in selected："This plot compares selected and non-selected cells. Mean expression mode averages …" `UI_expression_by_gene.R:67-71`、`UI_expression_by_group.R:116-120`、`UI_expression_in_selected_cells.R:88-92` | by gene："Mean log-normalised expression across the cells that are drawn, for up to 50 of the chosen genes. It is shown when at least two genes are chosen."；by group："Log-normalised expression of each level of a group. The mean mode averages the chosen genes for each cell; separate panels and RGB keep a panel for each gene or channel."；in selection："Compares the selected cells with the others that are drawn. …" `summaryview.tsx:185,190,196` | 保留原设计 | 原文逐字（selected/chosen、Mean expression mode 等用词系统性不同）；展示形态是弹窗不是内联 |
| GE-16 | 控件·基因悬停预览卡 | 下拉里悬停基因出预览卡 `obj_gene_preview.R` | `PreviewCard`：基因名、"max / mean / N of M cells (x%)"、直方图、无值时 "No cell that is drawn has a value above zero." `summaryview.tsx:210-226` | 待截图确认 | 原版预览卡内容与外观未读到 |

原有而新无：页头、Info；Display mode 下拉；Panel colours 的 "Distinct colours" 选项名；Trajectories 分组；Settings 的 Appearance 与 Data（点大小、透明度、Show % of cells）；Draw border、Keep plots square；Share；Focus；Split by（原版有 `expression_projection_split_by_UI`，含 Columns、Sync zoom）；区块顺序；"Details of selected cells" 标题与两个开关。新有而原无："Add"、"Clear" 钮与已选 chips 外的 "N of M genes" 计数；`PreviewCard` 内部指标；Merged 布局名。

## E. Spatial

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| SP-01 | 页头 | h1 "Spatial"；副标题 "Explore spatial organization, expression, and tissue context."；Info `spatial/UI.R:23-27` | 无 `spatial.tsx:194-195` | 保留原设计 | |
| SP-02 | Info 文案 | 同 `cerebroProjectionInfo`（标题 "Dimensional reduction"）`spatial/out_projection.R:1-2` | 无 | 保留原设计 | 空间页用 2 维投影的描述是否合适，由主线定 |
| SP-03 | 控件·Sections | selectize 多选 "Sections"，占位 "Pick one or more sections"，remove_button；1 项 = 单视图，多项 = 网格 `spatial/UI_projection_main_parameters.R:207-218` | `MultiSelect` "Sections"（展开复选列表），只在 >1 个 section 时显示 `spatial.tsx:198-200` | 保留原设计 | chips 字段 |
| SP-04 | 控件·Sample 与 ROI | 单视图时 "Sample"（多 sample 才出现）、"ROI"（"All ROIs"、"Separate ROIs"、各 ROI）`:220-241` | 无 | 保留原设计 | 数据里是否有 sample/ROI 概念，新版 manifest 是否支持，请主线确认 |
| SP-05 | 控件·网格控件 | 多 section 时：下拉 "Embedding"（None + 投影）、"Columns"（Auto、1–n，n ≤ 8）、开关 "Sync zoom"（title "Zoom and pan every section together"）`:246-289` | "Columns"（Auto、1–8），复选 "Zoom together"；无 Embedding `spatial.tsx:205-211` | 保留原设计 | 术语 "Sync zoom"；补 "Embedding" |
| SP-06 | 术语与文案·Display mode | 下拉 "Display mode"：[Groups][Gene expression][RGB co-expression] `:326-336` | 下拉 "Show"，同三项；无表达数据时不显示 `spatial/genecontrols.tsx:14-25` | 保留原设计 | 标签 "Display mode" |
| SP-07 | 控件·Colour by 与 Split by | Groups 模式："Colour by"（分组变量）；单视图另有 "Split by" `:337-356` | "Colour by" 同条件出现；无 Split by `spatial.tsx:202-204` | 保留原设计 | Split by 补回 |
| SP-08 | 控件·Gene | selectize "Gene"（单选，占位 "Select a gene..."）`:358-372` | `GeneSelector`（标签 "Genes"，多选外观）+ 复选 "Highest expression on top" `genecontrols.tsx:34-49` | 外观保留原设计；实现因新架构必须改 | C-25；"Highest expression on top" 回 Data 区 |
| SP-09 | 控件·RGB 与布局 | RGB 字段 + 下拉 "RGB layout"：[Composite RGB][Separate channels] `:373-394` | 三文本框 + 说明；无 layout 下拉 `genecontrols.tsx:52-67` | 保留原设计 | C-24、GE-05 |
| SP-10 | 控件·背景图选择 | 工具栏：单视图 "Background image"（selectize，占位 "Select..."，只能留一项）；网格 "Background images"（按 section 分组）`:553-590,738-756`、`spatial/UI.R:42-62` | Settings 区 "Pictures" 里每 section 一个 "Picture" 下拉 `alignment.tsx:192-227` | 保留原设计 | 位置回工具栏，标签原文 |
| SP-11 | 控件·Settings 抽屉 | Appearance（Point size + Auto、Point opacity、Group labels、"Outline group regions (convex hull)"、Draw border around cells、"Outline points on dark pictures"、Keep plots square；info 钮）；Data（Show % of cells）；Background image；Group filters（info 钮）`spatial/UI.R:63-110` | Appearance（Point size、Opacity）；Data（Cells shown (%)、Show all panels…）；Pictures；"Cell boundaries and molecules"；Filters `spatial.tsx:221-235` | 保留原设计 | C-20 至 C-23；"Cell boundaries and molecules" 是新增 |
| SP-12 | 术语与文案·Appearance info | 弹窗标题 "Additional parameters for projection"；正文 "…across the whole tab." + "Point size: Controls how large the observations should be." / "Point opacity: Controls the transparency of the observations." / "Show % of cells: Randomly subsamples cells or spots after the active Sample, FOV / section, ROI, and group filters." `spatial/UI_projection_additional_parameters.R:86-98` | "How the cells are drawn: the size of a point (1 is the size the data set suggests) and how see-through it is. These are the Spatial page's own settings." `spatial.tsx:222` | 保留原设计 | 逐字 |
| SP-13 | 术语与文案·Filters info | 标题 "Group filters for projection"；"Choose the group levels to display. Cells must pass every grouping filter to appear in the projection." `UI_projection_controls.R:115-122` | 同 PJ-10 的 Filters info | 保留原设计 | |
| SP-14 | 布局·Moran's I | 画布左上叠层："Moran's I:"（加粗）+ 值 + circle-info 链接（title "What is Moran's I?"，灰色），仅 Gene expression 模式且单 section；点开弹窗标题 "Spatial autocorrelation (Moran's I)"，正文含 "Near +1"、"Near 0"、"Negative" 三条列表 `spatial/UI.R:124-143`、`out_morans_i.R:82-102` | 画布角落 "Moran's I {值}" + "i" 钮，点开内联提示（一段话）`spatial/genecontrols.tsx:86-95`、`moran.ts:8-9` | 保留原设计 | 冒号、circle-info 图标、弹窗与三条列表。值的写法（"(N-cell subsample)"）两边都有，措辞待截图 |
| SP-15 | 布局·新增覆盖层 | 无 | 设置里 "Cell boundaries and molecules"：复选 "Cell boundaries"、"Molecules"、"Molecule genes" 选择器、"Reading the molecule genes…" `spatial/overlaycontrols.tsx:105-137` | 保留原设计 | 新有而原无，保留；需要时按原版 Settings 区的写法排版 |
| SP-16 | 按钮·选区状态 | [Focus][Clear] | Table、Clear，无 Focus `spatial.tsx:258-268` | 保留原设计 | C-17 |
| SP-17 | 布局·画布下方 | Plot of selected cells + Table of selected cells `spatial/UI.R:147-148` | Table 面板 | 保留原设计 | C-28 |

原有而新无：页头、Info、Sample、ROI、Split by、"Embedding"、"Sync zoom" 文案、"Display mode" 文案、"RGB layout" 下拉、Group labels、"Outline group regions (convex hull)"、"Outline points on dark pictures"、Draw border、Keep plots square、Auto 开关、"Lock aspect ratio" 与 "Copy alignment as preset"、Share、Focus、Moran 弹窗、GPU 上限提示条。新有而原无：Cell boundaries、Molecules 覆盖层；Moran 内联提示；"Highest expression on top" 在 Gene 区旁。

## F. Trekker

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| TK-01 | 页头 | h1 "Trekker"；副标题 "Compare physical position with transcriptome space for the same nuclei."；Info（id `trekker_viz_info`）`trekker/UI.R:7-11` | 无 `trekkerpage.tsx:51-52` | 保留原设计 | |
| TK-02 | Info 文案 | 弹窗标题 "Physical space and transcriptome space"；先一张 SVG 示意图，再六段："Every Trekker nucleus has both a physical position … and a transcriptomic position …"、"Linked selection"、"Transition"、"Colour by"、"Inspect"、灰字 "Why this matters. …" `trekker/server.R:407-461` | 无 | 保留原设计 | 示意图也要带过去 |
| TK-03 | 控件·View | 下拉 "View"：[Side by side][Spatial only][UMAP only][Transition] `server.R:84-94` | "View"：[Side by side][Spatial][UMAP][Transition] `trekker/session.ts:32-37` | 保留原设计 | "Spatial only"、"UMAP only" |
| TK-04 | 控件·Colour by | 下拉 "Colour by"：[Cell type][Cluster][Gene expression]、[Meta / analysis field]（有数值列时）+ 各 field 的 label `server.R:95-107` | 同名同顺序 `trekker/colouring.ts:48-56` | 保留原设计（已一致） | |
| TK-05 | 控件·Meta 与 Gene | "Meta / analysis field" 下拉（仅 meta 模式，默认 Myelination）`:108-114`；"Gene" selectize（`create=TRUE`，占位 "search or type a gene..."，默认取建议基因第一个）`:115-130` | 下拉 "Field" `trekkerpage.tsx:58-60`；"Gene" 用 `GeneSelector`（标签 "Gene"，占位 "Search, or paste a list of genes"）`:70-81` | 保留原设计 | 标签 "Meta / analysis field"；基因选择走 C-25 |
| TK-06 | 控件·Transition 滑块 | "Transition (UMAP → Spatial)"，0–1 step 0.01，`ticks=FALSE`，仅 Transition 视图 `:131-141` | "UMAP → Spatial"，同范围，位置在 View 之后、Colour by 之前 `trekkerpage.tsx:56`、`session.ts:38` | 保留原设计 | 标签带 "Transition (…)"，位置在 Colour by 之后 |
| TK-07 | 控件·Settings 抽屉 | 与 Linked 共用 `#cv-more`：Appearance（Point size + Auto、Point opacity、…）；Data；Background image；"Spatial mapping"：滑块 "Dissolve least-confident (%)"（0–95 step 5）、"Niche radius (µm)"（50–500 step 25，默认 250）、复选 "Mark positioning evidence"；Group filters `trekker/UI.R:23-28`、`coordinated_views/UI.R:480-514` | Appearance（Point size、Opacity）；Data；Filters；"Picture"；"Positioning"：滑块 "Dissolve least-confident (%)"（0–50 step 5）、复选 "Mark positioning evidence" `trekkerpage.tsx:87-107` | 保留原设计 | 区块名 "Spatial mapping"；Dissolve 范围 0–95；补 "Niche radius (µm)"（新版没有邻域半径概念，是功能缺口，不是样式）|
| TK-08 | 布局·面板标题 | 两个面板标题 "Spatial"、"UMAP"，Transition 时 "UMAP → Spatial" `server.R:250,269` | `p.label`（pair 时两个面板标签）`scatter/frame.tsx:280-290`、`session.ts:159` | 待截图确认 | 具体标签文字与位置需看截图 |
| TK-09 | 按钮·面板头信息钮与 Moran 角标 | 面板头 circle-info 钮（title "Trekker coordinate source, QC & Moran's I"）；画布角 `cv-moran-badge`，点开对话框 "Spatial pattern" `coordinated_views/UI.R:135-144,204-211,916-935` | 无 | 保留原设计 | |
| TK-10 | 布局·Insights 折叠区 | 折叠头：小标 "Trekker"、粗体 "Trekker insights"、小字 "Cell inspector, positioning quality and spatial autocorrelation"、chevron-down；默认收起；挂在画布下方 `#trekker_shared_insights` `UI.R:693-710`、`trekker/UI.R:40` | 折叠头只有 "Trekker insights"，无小标、小字、chevron；默认收起 `insightsview.tsx:290-293` | 保留原设计 | 补三行结构与 chevron |
| TK-11 | 术语与文案·Insights 标签与空态 | tab "Cell inspector"、"Data and QC"、"Spatial autocorrelation — Moran's I"（长破折号）；空态 "Click a nucleus in any linked cell view to inspect its identity, physical neighbourhood and positioning evidence." `UI.R:719-759` | tab 同前两个；第三个 "Spatial autocorrelation (Moran's I)"；空态 "Click a nucleus to see what is known about it." `insightsview.tsx:126-135` | 保留原设计 | 标点与文案逐字 |
| TK-12 | 布局·Data and QC | 统计卡网格；两列：左 "Positioning class distribution"（小标题）+ 表（"Spatial locations"、"Nuclei"、"Share"、"Handling"）+ 提示块；右 "Provenance"（小标题）+ `<dl>` + 提示块 `UI.R:776-798` | 卡片 + 表（表头 "Locations"）+ 两段 `cnx-note` + `<dl>`；无两个小标题；另有 "Example of … locations" 示例图 `insightsview.tsx:189-248` | 保留原设计 | 补小标题与表头原文；示例图是新增 |
| TK-13 | 布局·Moran 表 | 表头 "#"、"Gene"、"Moran's I" `UI.R:806-813` | 同三列，另有一列 "Show in plot →" 链接钮（仅有基因数据时）`insightsview.tsx:252-284` | 保留原设计 | 新增列是功能新增，建议保留 |
| TK-14 | 图例与定位证据 | 画布上方图例含 "Positioning evidence"（evidence-dot）；点证据缩略图弹 "Positioning evidence" 对话框 `cell_views.js:6345-6347`、`UI.R:937-949` | 复选后下方一行 "Dark dots mark the nuclei that have positioning evidence." `trekkerpage.tsx:109-113`；证据图在 Cell inspector 里点击放大 | 待截图确认 | |
| TK-15 | 术语与文案·读数 | 无 | 工具栏 "N nuclei" 读数 `trekkerpage.tsx:61-63` | 保留原设计 | 新有而原无，是否保留请主线定 |
| TK-16 | 按钮·Share 与选区 | 无 Share；选区状态 [Focus][Clear]；选中单个核时状态 "Active cell" / "Picked nucleus X" `cell_views.js:5936-5940` | 无 Share；选区条 "N nuclei selected" + Table + Clear（无 Focus）`scatter/frame.tsx:259-` | 保留原设计 | C-17 |
| TK-17 | 术语与文案·无数据 | 无 Trekker 数据时侧栏项隐藏 | 页内 "This data set has no Trekker content." `trekkerpage.tsx:16,82-86` | 待截图确认 | 属 spec 范围的新增文案 |

原有而新无：页头、Info（含示意图）、"Niche radius (µm)"、Dissolve 0–95 范围、"Spatial mapping" 区名、面板头信息钮、Moran 角标与 "Spatial pattern" 弹窗、"Positioning evidence" 弹窗、Insights 折叠头的小标/小字/chevron、QC 的两个小标题、Appearance 的 Auto 与其余复选。新有而原无："N nuclei" 读数、Moran 表的 "Show in plot →" 列、QC 示例图、"This data set has no Trekker content."。

## G. 本组最大的几处结构差异

1. 页头整体缺失：五页都没有 h1、副标题、"Info" 钮和对应的弹窗说明文字，原版每页入口的页名与说明全部丢了（C-01、C-02、PJ-02、LV-02、GE-02、SP-02、TK-02）。
2. 工具和选区的位置全变了：原版是每个面板自己的悬停图标 panebar（Box、Lasso、Pan、Zoom、Focus、Reset、Clear、Save）加工具栏里的 "Selection workspace / Active cohort" 条；新版是页级文字钮条，选区条里还混进 Table，Spatial、Expression、Trekker 没有 Focus（C-16、C-17）。
3. Settings 抽屉：原版是琥珀色 sliders + caret 按钮、非模态、可水平拖动的右抽屉，内含 Appearance/Data/Background image/Group filters 并附 info 弹窗；新版是模态 scrim 抽屉、纯文字按钮。Gene expression 的抽屉里只剩 Filters，点大小、透明度、Show % of cells 都没了（C-05、C-07、GE-10）。
4. Appearance 里的开关全部缺失：Auto 点大小、Group labels、Draw border、Outline points、Keep plots square、Outline group regions 一个都没有，Point opacity 被改名 Opacity，量程也变了（C-20、C-22）。
5. 控件形态：原版是 selectize chips 下拉 + materialSwitch，新版 `MultiSelect` 是常开的整列复选框（用于 Panels、Sections），基因框是常驻的大块列表，RGB 是三个裸文本框；这改变了整条工具栏的外观（C-24、C-25、C-26、C-27）。
6. 图例、色标与面板标题：原版图例是画布上方横排 chips（"列名:" 前缀、"(计数)"、>24 项折叠 "Show all N"），色标是 "0.0 ▬ 1.0 说明" 一行；新版是画布内竖排浮层与角落色标，单面板页没有标题，多面板标签没有 Enlarge 钮和 " · N cells"（C-09 至 C-15）。
7. Split by 整套能力缺失（Projection、Gene expression、Spatial、Linked 都有），连带 Columns/Sync zoom 分组行、图例分组行也没有；Spatial 另缺 Sample、ROI、Embedding；Linked 缺 Panel colours、多基因网格、Clonal layout、Readout/clonotype、Trekker insights（PJ-05、SP-04、SP-05、LV-04 至 LV-10、LV-17、LV-21）。
8. 术语与文案批量改写：Share → Save view/Copy link/Load view；Display mode → 复选框；"Spatial only"/"UMAP only" → "Spatial"/"UMAP"；"Distinct colours" → "Each its own"；"Sync zoom" → "Zoom together"；"Background image" → "Pictures"；"Spatial mapping" → "Positioning"；所有 info 文案由原文改写成新句子。需要逐字回退的清单见各表（LV-14、GE-04、GE-07、GE-15、SP-05、C-23、TK-03、TK-07）。

# 第三部分

## 本组页面在菜单中的位置、图标与名称（7 页共用）

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| NAV-01 | 菜单顺序 | Data info, Projection, Linked views, Groups, **Marker genes(5), Most expressed genes(6), Enriched pathways(7), Extra material(8), Immune repertoire(9), Trajectory(10)**, Spatial, Trekker, **HLA & TCR Motifs(13)**, Gene expression, Gene ID conversion, Colour management, About（`inst/viewer/ui_page.R:88-160`） | Data info, Projection, Linked views, Groups, Gene expression, Spatial, Trekker, **Trajectory(8), Immune repertoire(9), HLA & TCR motifs(10), Marker genes(11), Most expressed genes(12), Enriched pathways(13), Extra material(14)**, Gene ID conversion, Colour management, About（`srcts/src/pages/shell/pages.ts:19-37`） | 保留原设计 | 本组 7 页的相对位置都变了。按 manifest 隐藏页后顺序不变。 |
| NAV-02 | 菜单图标 | 每项都有 FontAwesome 图标：list-alt, bullhorn, sitemap, gift, dna, route, fingerprint（`ui_page.R:120-144`） | 纯文字按钮，无图标（`shell.tsx:143-152`） | 保留原设计 | 图标须用内联 SVG 复刻，字体图标依赖 Shiny 的 FontAwesome。 |
| NAV-03 | 菜单文案 | "Marker genes" "Most expressed genes" "Enriched pathways" "Extra material" "Immune repertoire" "Trajectory" | 与左侧逐字相同（`pages.ts:27-32`） | 保留原设计（已一致） | |
| NAV-04 | HLA 菜单与页名 | "HLA & TCR Motifs"（`ui_page.R:141`；页标题 `hla_tcr_motifs/UI.R:18`） | 菜单 "HLA & TCR motifs"（`pages.ts:30`），R 块 h2 "HLA & TCR motifs"（`R/vapp_hla_ui.R:227`） | 保留原设计 | 大小写不同：原 `Motifs`，新 `motifs`。 |

## 三张结果表页的公共骨架（Marker genes / Most expressed genes / Enriched pathways；Extra material 的"表"部分同用）

三页在新 Viewer 里由 R 渲染，是同一个静态块（`R/vapp_result_ui.R`）。原 Viewer 同样共用一套骨架（`shiny_UI.R:72-87`、`utility_functions.R:6496-6590`、`7003-7210`）。下文每页的表只列该页独有项，公共项以 RT 编号引用。

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| RT-01 | 版式骨架 | 页标题 h1 → 白底 1px 边框的工具栏（`cerebro-result-controls cerebro-viz-toolbar`，min-height 76px、圆角 10px，`custom.css:645-654`）里放选择器 → 一个 box（`cerebroBox`：status primary、solidHeader、width 12、**collapsible=TRUE**，`shiny_UI.R:32-47`），box 标题 = 页名 + "info" 按钮，内容在 box 里 | `div.cnx-result` 纵向 flex：h2 → `<details>` → 选择器行 → note → message → 控件行 → 表 → 下载行（`vapp_result_ui.R:12-82`）。没有工具栏框，没有 box，没有折叠键 | 保留原设计 | 要复刻"工具栏框 + 带标题 box + 折叠键"两层结构。AdminLTE 的 box 样式不可用（见 RT-08），须在 viewer.css 里重写。 |
| RT-02 | 页名出现次数与字号 | 页名出现两次：box 外 h1（18px / 650，`custom.css:625-629`），box 标题里再出现一次（`boxTitle`，16px / 650，`custom.css:1316`） | 只有一个 h2，`calc(14px*1.4)`=19.6px（`style.css:392`） | 保留原设计 | |
| RT-03 | Info 的呈现 | box 标题行里的小按钮，文字 `info`（小写），class `btn-xs cerebro-info-btn`，tooltip "Show additional information for this panel."（`shiny_UI.R:49-64`）。点击弹出大号模态框，标题 = info$title，点外面可关，无页脚（`utility_functions.R:6179-6189`） | 标题下方的 `<details>`，`<summary>Info</summary>`，展开后文字内联，最宽 3×360px（`vapp_result_ui.R:17-21`，`style.css:393-394`） | 保留原设计 | 模态可用 `<dialog>` 或 TS 的 Drawer 做，不依赖 Bootstrap。要点：按钮在 box 标题行、文案 `info`、tooltip 原文、弹窗标题 = 页名。 |
| RT-04 | 选择器标签 | "Method"、"Grouping variable"（`utility_functions.R:7041,7051`） | 同（`vapp_result_compute.R` 的 `labels`） | 保留原设计（已一致） | 文案一致。 |
| RT-05 | 选择器形态与排版 | `selectInput`（默认 selectize）、`width="100%"`，放进 `fluidRow(column(6), column(6))`（`utility_functions.R:7036-7058`） | `selectInput(selectize = FALSE)`，原生 `<select>`，flex 行，最小宽 `--cnx-control-min`（`vapp_result_ui.R:25-36`，`style.css:395-399`） | 待截图确认 | 原样子是带可搜索下拉的圆角输入框，各占一半宽。selectize 在无 Bootstrap 的页面里能否正常渲染，只读代码判断不了。 |
| RT-06 | 三个开关的形态与文案 | `shinyWidgets::materialSwitch`（inline、status primary），三个在同一行。标签带冒号："Show results for all subgroups (no pre-filtering):""Automatically format numbers:""Highlight values with colours:"（`utility_functions.R:6502,6509,6516`） | `checkboxInput`，标签无冒号："Show results for all subgroups (no pre-filtering)""Automatically format numbers""Highlight values with colors"（`vapp_result_ui.R:49-73`） | 保留原设计 | 外观是开关而不是方框。冒号、`colours`（英式）与 `colors`（美式）的拼写差异都在内。开关可用 CSS 把 checkbox 画成开关。 |
| RT-07 | 子组选择器 | 条件 `!input.<prefix>_table_filter_switch`，标签 "Filter results for subgroup:"，独占一行（col 12，`utility_functions.R:6546`） | 标签 "Subgroup"，与开关同在一个 flex 行（`vapp_result_ui.R:57-62`） | 保留原设计 | 文案与位置都不同。 |
| RT-08 | 表的外观 class | `class="stripe table-bordered table-condensed"`、`style="bootstrap"`（`utility_functions.R:3152`）；`selection="single"`（点行高亮；规格 TBL-012 标为可删） | `class="stripe compact"`，无 bootstrap 样式，`selection="none"`（`vapp_result_table.R:75`） | 因新架构必须改：新页面不载入 Bootstrap（`R/vapp_app.R:20-34` 只带 viewer.css 与 viewer.js），`table-bordered`/`table-condensed` 不存在 | 须在 viewer.css 里为 DataTables 表复刻"有边框 + 紧凑"。行单选高亮按 TBL-012 可删。 |
| RT-09 | 表工具条与下载入口 | `dom="Bfrtlip"`，按钮 = "Column visibility"（colvis）+ 一个 collection 按钮 **"Download"**（下拉：CSV、Excel）（`utility_functions.R:3120-3139,6576`） | `dom="Bfrtlip"`，按钮只有 colvis（`vapp_result_table.R:81-82`）。下载是表下方两个独立按钮 **"Download CSV"、"Download Excel"**（`vapp_result_ui.R:76-80`） | 保留原设计 | "Download"下拉应回到表工具条里。服务端导出（`vapp_result_server.R:171-204`）可保留，入口由 VP-05 定。 |
| RT-10 | 高亮配色 | 整数/logFC/其他数值列：白 → `#f97316`；数据条 `#2f6fd6`；逻辑列 `#4c9a6b` / `#c05b5b`（`utility_functions.R:3280-3283`，`plotting_functions.R:18-21`） | 白 → `#e69f00`；数据条 `#56b4e9`；逻辑列 `#009e73` / `#d55e00`（`vapp_result_table.R:9,162,177`） | 保留原设计 | 这是 R 里写死的常量，与架构无关。与新样式表的 Okabe-Ito 取舍由 VP-05 定，baseline 是左侧的值。 |
| RT-11 | 页长与对齐等 | 页长菜单 20/50/100，默认 20（`utility_functions.R:6585`）；文本左、因子/逻辑居中、数值右；表头居中；列单元格 `dt-middle` 垂直居中（各页 `UI.R` 的 inlineCSS） | 同（`vapp_result_table.R:5,88`，`style.css:405`） | 保留原设计（已一致） | `style.css` 里没有 `.dt-middle` 规则（计数 0），垂直居中靠不靠得住待截图。 |
| RT-12 | 空表 | `prepareEmptyTable`：`dom="Brtip"`，不写提示文字（`utility_functions.R:3375-3390`） | 空表带提示 "No rows to show."（`vapp_result_table.R:41`） | 待截图确认 | 新有原无。 |
| RT-13 | 表选项说明文案 | `cerebroTableOptionsHelp()`：三段，各以 `<b>Automatically format numbers</b>`、`<b>Highlight values with colours</b>` 起头，各带 `<em>This feature does not work on columns that contain 'NA' values.</em>`；末尾 `<em>Columns can be re-ordered by dragging their respective header.</em>`（`utility_functions.R:6193-6203`） | 重写成另一套短文（`vapp_result_compute.R` 的 `vapp_result_options_info()`），如 "Columns are formatted by what they seem to hold…"、"Columns can be reordered by dragging their header." | 保留原设计 | 按原文逐字还原，含英式 `colours`。 |
| RT-14 | 选项说明小标题 | "Options"（`<h4>Options</h4>`，各页 info 内） | 同 | 保留原设计（已一致） | |

## Marker genes

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| MG-01 | 公共骨架 | `cerebroResultPage("Marker genes", …)`（`marker_genes/UI.R:13-18`） | `vapp_result_ui(id, vapp_markers_source())`（`R/vapp_markers_ui.R`） | 保留原设计 | 见 RT-01 到 RT-13。 |
| MG-02 | Info 正文 | 起句 "Shown here are the marker genes identified for each group - resembling bulk RNA-seq. These genes should help to functionally interpret the role of a given group of cells or find new markers to purify it."。第二段点名 `'FindAllMarkers()'` function by Seurat，说明阈值与 "Statistical analysis can be done using different tests Finally, …"，并说明 8.5.11 起 UniProt、旧数据用 GO:0009986、会漏 CD79A/CD19/CD3E。末段 "Results from other methods and tools can be manually added to the Cerebro object…"（`marker_genes/server.R:25-37`） | 重写："Marker genes found for each group, resembling bulk RNA-seq: genes that help to interpret a group of cells or to find new markers to purify it. They were computed when the data set was made, …"。没有 `FindAllMarkers()`、Seurat、GO:0009986、CD79A 等（`vapp_markers_compute.R:4-19`） | 保留原设计 | 按原文逐字。原文有笔误："different tests Finally" 缺句号，保留还是改正由用户定。 |
| MG-03 | 无结果文案 | no_methods "No marker-gene methods available."；not_included "Marker-gene results are not included in this data set. Choose a data set that includes marker-gene results."；no_groups "No marker results. Choose another method."；no_results "No marker results for this grouping. Choose another method or grouping."；status "No marker genes meet the saved thresholds. Choose another method or grouping."（`marker_genes/server.R:13-20`） | 后四条逐字相同（`vapp_markers_compute.R:27-45`）。**no_methods 那条没有对应**：没有方法时只出现 not_included | 保留原设计 | 原来没有方法时选择器区写 no_methods，结果区另写 not_included，两处各一句。 |
| MG-04 | 表头居中 | inlineCSS `#marker_genes_table .table th {text-align:center}`（`marker_genes/UI.R:6-11`） | `style.css:405` | 保留原设计（已一致） | |

## Most expressed genes

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| ME-01 | 选择器位置与标签 | "Grouping variable" 在页面顶部工具栏（`select_group.R:25-35`）；"Expression metric:" 在 box 内（带冒号，`table.R:130-141`） | 两个选择器同一行：first "Grouping variable"，second "Expression metric"（无冒号，`vapp_mostexpr_compute.R:171`） | 保留原设计 | metric 选择器应在 box 内，标签带冒号。 |
| ME-02 | metric 选项文案 | "Stored expression score (pct)"、"Mean expression"（`table.R:91,96`） | "Stored expression score"、"Mean expression"（`vapp_mostexpr_compute.R:112,115`） | 保留原设计 | 少了 "(pct)"。 |
| ME-03 | metric 说明文字 | 选择器正下方，灰 `#888` 12px，随 metric 切换（`table.R:169-188`）。pct："Gene-ranking values as stored in this data set. The definition and scale of pct depend on the generating method; check the data set's analysis documentation. Values are shown without percentage conversion."。mean："Average expression level per gene. Calculated from normalized read counts across all cells in each group."，再加一行居中斜体 12px 公式 "Mean Expression = Σ(counts) / (Total cells in group)" | `cnx-result-note` 一行灰字（`style.css:400`）。mean："Average expression per gene over all cells of the group. Mean expression = sum of the expression / number of cells in the group."，无斜体公式行、无 Σ。stored 按存储表声明的 metric 分四种说法（`vapp_mostexpr_compute.R:29-50`） | mean 一项保留原设计；stored 一项因新架构必须改：新格式的存储表声明了 `metric`（share_of_expression / mean / pct），原文 "定义取决于生成方法，请查文档" 已不准确 | stored 的兜底（metric 未声明时）说法应回到原句。mean 的两行文案与斜体居中公式要还原。 |
| ME-04 | 开关 | 只有一个可见开关 "Show results for all subgroups (no pre-filtering):"（`table.R:153-159`）。数字格式与高亮不暴露：stored 不格式化，mean 格式化，高亮始终开（`table.R:243-255`） | 三个开关都出现。其中 "Automatically format numbers" 在 stored 下无效果（`format_allowed` 为 FALSE，`vapp_result_server.R:155`，`vapp_mostexpr_compute.R:207`） | 保留原设计 | 新有原无：这页不应出现 format 与 highlight 两个开关。 |
| ME-05 | Info 正文 | "Table showing gene expression statistics for each group. These lists can help to identify/verify the dominant cell types." 加 `<h4>Expression metrics</h4>`，下列 "Stored expression score (pct)"（点名 getMostExpressedGenes / convertSeuratToCerebro）和 "Mean expression"；再加 Options，只有 "Show results for all subgroups" 与 "Columns can be re-ordered…"（`table.R:278-295`） | "Gene expression statistics for each group. Lists like these help to identify or verify the dominant cell types." 小标题 "Stored expression score"，说明改成"the table says it … the note above the table repeats it"；Options 里多出 format/highlight 两段（`vapp_mostexpr_compute.R:9-26`） | 保留原设计 | 逐字还原。stored 段涉及 metric 声明，须与 ME-03 一并定稿。Options 里 format/highlight 两段应去掉。 |
| ME-06 | 空状态文案 | "Expression summaries are not included in this data set. Choose a data set with stored expression summaries."；"This grouping variable has no stored expression summary. Choose another grouping variable."；选择器区另有 "No stored expression summaries available."（`table.R:112-126`，`select_group.R:36`） | 前两条逐字相同（`vapp_mostexpr_compute.R:173-185`）。第三条无 | 保留原设计（已一致，第三条新无） | |
| ME-07 | 表列名与长列隐藏 | 数值列改名 "Stored score" / "Mean expression"；`hide_long_columns = FALSE`（`table.R:232-254`） | 改名同（`vapp_mostexpr_compute.R:208`）。但长列隐藏对所有页一律生效（`vapp_result_compute.R:12,237`） | 保留原设计 | 这页不应隐藏 >200 字符的列。 |

## Enriched pathways

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| EP-01 | 公共骨架 | `cerebroResultPage("Enriched pathways", …)`（`enriched_pathways/UI.R:17-22`） | `vapp_pathways_ui` | 保留原设计 | 见 RT-01 到 RT-13。 |
| EP-02 | Info 正文 | 起句 "At the moment, CerebroNexus supports two different ways to perform pathway enrichment analysis (Enrichr, GSVA). However, in principle results from any method or tool can be added to the Cerebro object." 分 `<b>Enrichr</b>` 与 `<b>GSVA</b>` 两节，写 "Terms are sorted based on the combined score"、"'Column visibility' button"、"Diaz-Mejia and colleagues…"（`enriched_pathways/server.R:41-57`） | 重写："Pathway enrichment for each group, by one or more methods. Other methods may have been added to the data set." 同样分两节，措辞不同，按钮写成 "column visibility button"（`vapp_pathways_compute.R:4-29`） | 保留原设计 | 按原文逐字。原文 GSVA 链接标签有笔误 `<a target='_blank', href=…>`（`server.R:51`），多了逗号，链接可能失效，需用户定。 |
| EP-03 | 加载提示 | `withProgress(message="Processing enriched pathways table...")`，两步细节 "Filtering data..." / "Rendering table..."（`server.R:23`，`utility_functions.R:7193`） | 无 | 保留原设计 | |
| EP-04 | 默认隐藏列 | 含 Term/Old.P.value/Old.Adjusted.P.value 时隐藏两个 Old 列（`server.R:25-36`） | 同（`vapp_pathways_compute.R:20-32`） | 保留原设计（已一致） | |
| EP-05 | 无结果文案 | no_methods "No pathway-enrichment methods available."；not_included "Pathway-enrichment results are not included in this data set."；no_groups "No enrichment results. Choose another method."；no_results "No enrichment results for this grouping. Choose another method or grouping."；三条 status 文案（`server.R:13-22`） | 除 no_methods 外逐字相同（`vapp_pathways_compute.R:49-68`） | 保留原设计（已一致，no_methods 新无） | 同 MG-03。 |

## Extra material

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| EX-01 | 骨架 | 同 RT-01：h1 → 工具栏框（Material type / File / Table 或 Plot，`select_content.R:40-56`）→ box（标题 "Extra material" + info 按钮） | h2 + `<details>` + `cnx-result-choose` 行（`vapp_extra_ui.R:16-71`） | 保留原设计 | |
| EX-02 | 选择器标签 | "Material type:" "File:" "Table:" "Plot:"（均带冒号，`select_content.R:35,143,152,162`） | "Material type" "File" "Table" "Plot"（`vapp_extra_ui.R:37,49,56,65`） | 保留原设计 | 冒号。 |
| EX-03 | Material type 的选项文字 | 取原值，**小写**："tables"、"plots"（`select_content.R:36`，`utility_functions.R:5231-5241`） | 首字母大写："Tables"、"Plots"（`vapp_extra_server.R:30`） | 保留原设计 | 原文小写，按逐字规则还原，是否视为缺陷由用户定。只有一类时不显示该选择器，两边一致。 |
| EX-04 | 开关 | materialSwitch："Automatically format numbers:"、"Highlight values with colours:"、"Make plot interactive:"（`content.R:202-230`） | checkbox："Automatically format numbers"、"Highlight values with colors"、"Make plot interactive"（`vapp_extra_ui.R:76-96`） | 保留原设计 | 同 RT-06。 |
| EX-05 | 表 | 公共表样式，无 "Download" 之外的入口；极大表不带筛选行（≥200 万格） | 同规则（`vapp_extra_server.R:84-90`） | 保留原设计 | 表的外观与下载入口见 RT-08、RT-09。 |
| EX-06 | 图 | `plotly::ggplotly`，勾选时 `toWebGL()`，`cerebro_plotly_toolbar(plot)`；关掉交互则 `renderPlot`。宽 auto、高 70vh（`content.R:317-371`） | `plotly::ggplotly` + `config(displaylogo=FALSE, modeBarButtonsToRemove=c("lasso2d","select2d"))`；plain 图同；高 70vh（`vapp_extra_server.R:132-147`） | 待截图确认 | 模式栏按钮集与悬停主题是否一致，只读代码看不出。 |
| EX-07 | Info 正文 | 标题 "Extra material"，正文 "Browse tables and ggplot2 plots included with this dataset.<br><br>Ask the dataset author for details about this material."（`content.R:381-389`） | "The tables and ggplot2 figures the author of the data set put into it. Ask the author for details about this material."（`vapp_extra_ui.R:6-9`） | 保留原设计 | 用词不同：`dataset`/`data set`，`plots`/`figures`。 |
| EX-08 | 空状态文案 | "No extra material available."（选择器区）；"No extra material is included in this data set."（内容区）；"No non-empty tables available."（`select_content.R:31`，`content.R:188,196`） | "This data set has no extra material."；"No non-empty tables available."（`vapp_extra_server.R:5-8`） | 保留原设计 | 前两条原文已不在；第三条一致。 |
| EX-09 | File 选项文案 | 重名时嵌入表加后缀 " (from CRB)"，同名再用 " — " 去重（`utility_functions.R:5164-5176`） | 取 `unique(groups()$group)`（`vapp_extra_server.R:39`） | 待截图确认 | 后缀是否保留，要看新格式 manifest 的 `group` 值。 |

## Immune repertoire

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| IR-01 | 页头 | `cerebroVizPageHeader`（`immune_repertoire/UI.R:12-16`，`shiny_UI.R:111-123`）：h1 "Immune repertoire"（18px/650）；一行灰色副标题 "Explore clonotype abundance, diversity, overlap, and clonal structure."；琥珀色 "Info" 按钮（电路信息图标，34px 高，`custom.css:825-846`） | TS 页没有 h1、副标题、Info；只有 R 的那个 tab 里有 h2 "Immune repertoire" + `<details>Info`（`vapp_immune_ui.R:78-86`）。Clonal UMAP 这个 tab 上看不到标题与 Info | 保留原设计 | 副标题与 Info 按钮在新 Viewer 里完全没有。 |
| IR-02 | Info 正文与按页指南 | 页头 Info 弹出完整"使用指南"（`help_guide.R`，515 行）。每个 tab 另有：说明行（`ir_help_panel`，`help.R:279-300`，显示 `summary`）+ 蓝色 "Example" 按钮（`help.R:286`），点击弹窗里画示例图（`help.R:~310-345`） | 两段短文（`vapp_immune_ui.R:55-64`）。无 tab 说明行，无 "Example" 按钮，无示例图 | 保留原设计 | 新缺：tab 说明行、"Example" 按钮、示例弹窗、完整指南。规格 IMR-029 记为需要 R。 |
| IR-03 | tab 条 | 一层 9 个同级标签，`tabsetPanel(id="ir_tabs", class="cerebro-analysis-tabs")`（`visualizations.R:110-141`）。标签文字依次为 **"Clonal projection"**（值 Clonal UMAP）、"Abundance"、"Diversity"、"Homeostasis"、"Isotype"、"Paired Scatter"、"Clone Sharing"、"Compare"、"SizeDist" | 两层。外层 TS 按钮条：**"Clonal UMAP"**、"Repertoire statistics"（`immunepage.tsx:18-21,44-52`）。内层 R 单选条（药丸状），8 个标签 Abundance 到 SizeDist（`vapp_immune_ui.R:133-144`，`style.css:409-413`） | 保留原设计 | 要做成 9 个同级 tab；首个标签文字是 "Clonal projection"。"Repertoire statistics" 是新词，原来没有。R 块的内层 radio 可由 TS 端预设后隐藏。 |
| IR-04 | tab 悬停提示 | 每个 tab 链接 `title` = `ir_tab_help[[name]]$short`，如 "Cross-group clonotype sharing"、"Clonal abundance distribution"、"Clonal expansion on the selected cell projection"（`tabs.R:62-84`，`help.R:92+`） | `vapp_immune_tabs()` 里写了 `tip`（如 "Clones private to one unit, or shared"），但没有挂到任何元素上（`vapp_immune_ui.R:10-53`） | 保留原设计 | 悬停提示用原文。 |
| IR-05 | tab 集合规则 | 只显示作者在 Builder 选的 tab，Compare 与 SizeDist 需 ≥2 样本（`tabs.R:15-21`，规格 IMR-002） | R 内层永远是 8 个，不看 `immune_tabs` 与样本数（`vapp_immune_server.R:157`；`immunepage.tsx:20` 标 `always:true`）；只有 Clonal UMAP 受 `immune_tabs` 控制（`:33`） | 保留原设计 | 属功能差异，影响页面组织，列出备查。 |
| IR-06 | 共享参数控件 | 一行带框的工具栏，`ir-flow-controls` 两两流式（`settings.R:90-197`）："Clone call:"（选项为小写 gene/nt/aa/strict，`:121`）、"Chain"（"All chains" + 数据里有的链，`:139`）、"Group results by" 或 "Compare by:"（Paired Scatter 与 Compare，`:164-166`，选项含 "None"）、"Sharing unit:"（`:195`）、"Groups to compare (select ≥ 2):"（selectize 多选，`:311`）。Clone call 在 Clonal UMAP / Isotype / Clone Sharing 隐藏，Chain 在 Clonal UMAP / Isotype 隐藏（`param_spec.R:31-38`） | R 块里一行 `cnx-result-choose`：**"Receptor"**、**"Clone definition"**（Gene / Nucleotide / Amino acid / Strict）、"Chain"、**"Group by"**、**"Order groups"**（`vapp_immune_ui.R:94-132`）。tab 专属控件另见 IR-07 | 保留原设计 | 标签文案要还原："Clone call:"、"Group results by"/"Compare by:"、"Sharing unit:" 等。选项文字小写原样。"Order groups" 原在设置抽屉，新在主行。Receptor 原只在 Clonal UMAP 的参数里。 |
| IR-07 | tab 专属控件标签 | "Scale (proportion)"、"Metric"、"X axis (metadata)"、"Bootstrap iterations"（抽屉）、"Graph"、"Dot size"、"Clone size thresholds"、"Clustering method"、"Threshold"、"Proportion (vs counts)"、"Top clones"、"Order groups"（抽屉）（`param_spec.R:84-192,243-255`） | "Scale (proportion)"、**"Measure"**、**"X axis"**、**"Bootstrap runs"**、"X"、"Y"、"Graph"、"Dot size"、"Clone size thresholds"、"Clustering method"、"Threshold"、"Proportion (vs counts)"、"Top clones"（`vapp_immune_ui.R:145-232`） | 保留原设计 | 三处用词改了："Metric"→"Measure"，"X axis (metadata)"→"X axis"，"Bootstrap iterations"→"Bootstrap runs"。新增 "X"/"Y"（Paired Scatter 的两个组）。 |
| IR-08 | 设置抽屉 | 琥珀色 "Settings" 按钮（sliders 图标 + 小三角，`shiny_UI.R:89-101`，`custom.css:825-860`），旁边 "Share"（仅 Clonal UMAP）。抽屉分节：Appearance（带 info）、Data（仅 Clonal UMAP）、Analysis（带 info）、Group filters（带 info）（`UI.R:29-52`） | Clonal UMAP 里 "Settings" 普通按钮 → 可拖动的抽屉：Appearance（"Point size"、"Opacity"）、Data（"Cells shown (%)"）、Filters、复选框 "Show all panels, even without graphics hardware"（`clonalumap.tsx:122,134-140`，`frame.tsx:109-127`）。R tab 无设置、无 Share | 保留原设计 | 新缺：Share、Analysis 节、Group filters 的标题与 info、"Group labels"、"Draw border around cells"、"Keep plots square"（`param_spec.R:212-222`，`settings.R:183-194`）。标签变了："Point opacity"→"Opacity"，"Show % of cells"→"Cells shown (%)"。新有原无："Show all panels, even without graphics hardware"，待截图确认其归属。 |
| IR-09 | Clonal UMAP 控件位置 | 在设置/参数里：Receptor、Projection、Split by、"Show all cells (grey background)"（`param_spec.R:54-76`，其中 show_all 属抽屉，`:255`） | 全在工具栏：Receptor（>1 时）、Projection、**"Clone definition"**、"Split by"（首项 "None"）、复选框 "Show all cells (grey background)"（`clonalumap.tsx:115-121`） | 保留原设计 | "Clone definition" 在原 Clonal UMAP 上是隐藏的（`param_spec.R:35`）。"Show all cells" 位置变了。 |
| IR-10 | 图例等级名 | "Single (0 < X <= 1)"、"Small (1 < X <= 5)"、"Medium (5 < X <= 20)"、"Large (20 < X <= 100)"、"Hyperexpanded (100 < X)"（`clone_contract.R:59-65`）；色 `#c7dcf0 #8bb8de #5e9bc7 #2f6fd6 #1d4ea0`（`visualizations.R:262-270`） | 名字缩成 "Single"、"Small"、"Medium"、"Large"、"Hyperexpanded"；灰背景 "Other cells"（`clonal/bins.ts:13-24`）。颜色值同 | 保留原设计 | 名称要带括号里的区间。颜色已一致。 |
| IR-11 | 选区与分享 | `cerebroSelectionStatus`（`shiny_UI.R:200-259`）：kicker "Selection workspace" + "Drag on the plot to create an active cohort."；有选区时 "Active cohort" + 计数 + "Focus"、"Clear"。其他 tab 上写 "Selection is available in Clonal projection."（`visualizations.R:550-575`）。"Share" 按钮（`UI.R:31-34`） | 工具栏 + "N cells selected" + "Table" + "Clear"（`frame.tsx:249-270`）。无 Share、无 Focus、无 Selection workspace 引导 | 保留原设计 | 属 Projection 同组范围（vp-diff-viz），此处仅列出。 |
| IR-12 | 克隆读数 | `cerebroCellViewOutput` 只有组成槽（`UI.R:62-65`，`shiny_UI.R:160-170`），没有按克隆列出的表 | 画布右下浮层 "Clones of the selection"：列 "#"、"Clone"、"Selected"、"Size"（`clonalumap.tsx:71-97`，`style.css:225`） | 待截图确认 | 新有原无，只读代码判断不了是否保留。 |
| IR-13 | 统计图的绘制方式 | Abundance、Homeostasis、Isotype 用自绘图表（`cerebro-charts.js`，`ir_fill_plot(chart=TRUE)`）；其余 plotly；图区用 `.cerebro-fill` 随视口铺满（`visualizations.R:38-80`） | R 侧一律 plotly，高度写死 520px（`vapp_immune_ui.R:237`，`vapp_immune_server.R:240-241`） | 待截图确认 | 规格 IMR-014 到 016 要求前三者自绘。观感差异需实机对比。 |
| IR-14 | 空状态文案 | "No immune repertoire data available."（`visualizations.R:102`）；"No immune repertoire data available. Import data with TCR/BCR annotations first."（`settings.R:70`） | "This data set has no immune repertoire."（`vapp_immune_server.R:221`）；TS 里 "This data set has no immune receptor to show."（`clonalumap.tsx:69`）；"None of the tabs of this page is available yet."（`immunepage.tsx:53`，新有原无） | 保留原设计 | 原文逐字。 |
| IR-15 | Compare 的多选 | selectize 标签式多选，提示 "Groups to compare (select ≥ 2):"（`settings.R:311`） | 原生多选列表 `size=5`，标签 "Groups to compare"（`vapp_immune_ui.R:212-219`） | 待截图确认 | 形态不同，是否需要还原 selectize 看实机。 |

## HLA & TCR Motifs

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| HL-01 | 页头 | `cerebroVizPageHeader`（`hla_tcr_motifs/UI.R:17-21`）：h1 "HLA & TCR Motifs"，同一行灰色副标题 "Exploratory HLA context and association — not inferred restriction."，琥珀色 "Info" 按钮 | TS 页：无 h1，副标题是 tabs 上方一行 `<p class="cnx-subtitle">`（`hlapage.tsx:12,32-34`）。R 的 tab 里再有 h2 "HLA & TCR motifs" + 同一句副标题 + `<details>Info`（`vapp_hla_ui.R:227-234`），所以该 tab 副标题出现两次 | 保留原设计 | 副标题文字已一致。要点：标题和 Info 按钮缺失；R tab 里的 h2/副标题须去重。 |
| HL-02 | Info 内容 | Info 按钮弹出完整指南（`help_guide.R`，1351 行）。设置抽屉里还有分节 info：Appearance、Group filters、Evidence status（`UI.R:46,55,63`，`help.R`） | R 里两段短文（`vapp_hla_ui.R:12-20`）。TS 抽屉里 Appearance 一句 info（`motifnetwork.tsx:122`） | 保留原设计 | 新缺：Group filters 与 Evidence status 的 info。 |
| HL-03 | tab 条 | 一层 4 个标签：**"Motif Network"、"Network data"、"HLA Associations"、"Data & QC"**（`UI.R:82,99,114,121`；class `cerebro-analysis-tabs`） | TS 外层 3 个：**"Motif Network"、"Network data"、"Association and QC"**（`hlapage.tsx:19-23`），第 3 个里再套 R 单选 "HLA Associations"/"Data & QC"（`vapp_hla_ui.R:22-25,242-252`） | 保留原设计 | 改成 4 个同级 tab，文字逐字。"Association and QC" 是新词。 |
| HL-04 | Motif Network 工具栏 | `hla_parameters_ui`（`settings.R:59-137`）："Chain"（>1 个时下拉，否则粗体 "Chain: " + 名，`:70-82`）；**"Network scope:"**（All cells / One HLA allele / Class I x Class II pair，两行选项 "名称\|说明"，`:106-110`）；**"Colour by"**（两行选项，`:117`）；条件出现的 "HLA allele" 与两个配对 allele 选择器 | "Chain"（>1 个时下拉，=1 个时纯文字标签，`motifnetwork.tsx:88-93`）；滑块 **"Minimum motif size"**；读数 "N motifs, N nodes, N edges"；复选框 "Show unconnected CDR3s"；**"Colour by"**；"Settings"（`motifnetwork.tsx:94-107`） | 保留原设计 | 新缺：Network scope（及其依赖的 HLA allele、配对 allele 选择器）、两行式选项。新增：滑块和复选框搬到了工具栏（原在抽屉）。"Colour by" 的"carrier" 着色选项新无（`colouring.ts:47-54`）。 |
| HL-05 | 设置抽屉 | "Settings" 琥珀按钮 + "Share"。分节：Appearance（"Legend" 单选三个 inline：Auto / Always show / Hide，加 11px 灰字说明；"Node size" 滑块 + 说明，`settings.R:337-370`）、Analysis（滑块 **"Minimum motif size (nodes)"** 2 到 10；scope 状态；实时读数；**"Split motifs by V gene"**；**"Show unconnected CDR3s"**；被丢弃的分组列提示；**"Edges use Hamming distance 1 (fixed)."**，`:141-205`）、Group filters（"Cohort filters for HLA & TCR Motifs"）、Evidence status（`UI.R:38-66`） | 抽屉只有 Appearance：**"Legend"** 下拉（Auto / Always show / Hide）与 **"Node size"**（`motifnetwork.tsx:121-126`）。无 Share | 保留原设计 | 新缺：Analysis 节（含 "Split motifs by V gene"）、Group filters、Evidence status、Share。"Legend" 原是三项 inline 单选，新是下拉。"(nodes)" 后缀丢了。 |
| HL-06 | 图例位置 | 全宽一行，在画布上方，自动换行（`UI.R:85-88`，`visualizations.R:868`） | 画布内的浮层 `cnx-legend-box`（`frame.tsx:274-278`） | 待截图确认 | 位置在代码层面确实不同，但视觉差距要看实机。 |
| HL-07 | 图下说明 | 灰色 12px："Node AREA is proportional to the number of cells carrying that CDR3, up to N; above that every node is the same size — read the tooltip for the exact count."，图例被隐藏时再追加一句原因（`visualizations.R:822-860`） | "Edges use Hamming distance 1 (fixed). Node area is proportional to the {cells} it stands for up to {N} of them; larger nodes are drawn the same size, so do not compare them by size."，图例被隐藏时追加说明（`motifnetwork.tsx:129-133`） | 保留原设计 | 逐字不同："AREA"、"read the tooltip…" 都改了。Edges 句原在抽屉，新放进此处。 |
| HL-08 | "Download analysis" 按钮 | 在 Motif Network tab 图下方，`btn-sm`，文字 "Download analysis (tables + manifest)"（`UI.R:93-97`） | 在 R tab 的 "Analysis package" 节，并多两个输入 "Minimum motif size of the package"、"Include unconnected CDR3s in the package"（`vapp_hla_ui.R:123-158`） | 保留原设计 | 位置回到 Motif Network tab。两个新输入是原有页面没有的。 |
| HL-09 | Network data 的行粒度 | 标签 "Rows:"，inline 单选 "By motif (node)" / "By cell"，下方灰 12px 说明 "The rows behind the network shown on Motif Network, under the current chain / scope / allele / min-size filters. 'By motif' is one row per CDR3 node; 'By cell' is one row per cell."（`network_table.R:99-122`） | 同标签 "Rows:"、同选项（`networktable.tsx:188-195`）；说明改写，带当前最小 motif 与 "with/without the unconnected CDR3s"（`:197-200`）；多出 "Chain" 下拉 | 保留原设计 | 说明文案须逐字。"Chain" 下拉是新有原无。 |
| HL-10 | Network data 的表 | DT：`style="bootstrap"`、`class="display nowrap"`、顶部筛选行、`pageLength=25`、`scrollX`，默认 dom，故有页长菜单、全局搜索框、"Showing…"、分页（`network_table.R:337-349`）。"samples" 列显示首个样本加省略号，悬停全文 | 自写表：表头按钮排序、筛选行、25 行一页、只有 "Showing…" 与 Previous/Next；**无页长菜单、无全局搜索框**（`networktable.tsx:217-275`）。"samples" 列同样首项加 `…`（`:33-37`） | 保留原设计 | 缺页长菜单与全局搜索框。外观是自写表，不是 DT。 |
| HL-11 | Network data 的下载与空状态 | 表下方 "Download CSV"（`btn-sm`，`UI.R:108-111`）。无行时表里一格 "No rows in the current network scope."（`network_table.R:302-304`） | "Download CSV"（`networktable.tsx:277-280`）；同一句 "No rows in the current network scope." 作为提示段落（`:21,211-215`） | 保留原设计（已一致） | 文案一致，呈现形态不同（原是表里一格）。 |
| HL-12 | HLA Associations 控件 | `fluidRow(column(4), column(3), column(5))`：selectize **"HLA allele:"**（两行选项，带携带者数）；radio **"Feature type:"**（选项 "Motif component"/"CDR3 node"，**纵排** `inline=FALSE`）；selectize **"Locked feature:"**，placeholder "Type to search a motif or CDR3..."，选项如 "M12 (5 CDR3)"。标签后带 ⓘ 提示图标，悬停气泡（`associations.R:12-30,115-122,242-275`；`hla_motifs.css`） | 一行 flex：select "HLA allele"、radio "Feature type"（**横排** inline）、text **"Search the features"**、select "Locked feature"（`vapp_hla_ui.R:83-102`）。标签无冒号、无 ⓘ 提示 | 保留原设计 | 新缺：冒号、ⓘ 悬停提示图标、纵排 radio、placeholder 文字。新有原无："Search the features" 文本框。 |
| HL-13 | 提示框 | 蓝色 `alert alert-info` "Descriptive overlap only." + 正文 "The selected node/motif is locked to the Hamming-1 graph over ALL cells, whatever the network scope. Counts are donor-level only with complete donor mapping, otherwise sample-level. No p-value or restriction claim is produced."；选区警告与 "Features here ignore the network scope." 用黄色 `alert alert-warning`（`associations.R:187-232`） | "Descriptive overlap only." + 另写的正文（"The locked motif or CDR3 comes from the network of all cells. Counts are by donor when every sample has one donor, else by sample…"）。信息框与警告框同为琥珀色样式，无蓝/黄之分（`vapp_hla_ui.R:72-80`，`style.css:424`） | 保留原设计 | 要还原蓝色信息框与黄色警告框的区别与原文。 |
| HL-14 | 结果小节 | 三个 `hla-result-card` 卡片，各含 h4 小标题：Observed overlap summary、Per-unit breadth and {unit} fraction、Analysis-unit × HLA allele matrix，附灰色说明（`associations.R:283-340`） | 三个 `cnx-hla-section`，h3 小标题，标题文字相同（`vapp_hla_ui.R:105-121`）。第二节标题改为程序里的 `breadth_title` | 保留原设计 | 要还原卡片外观（边框/背景）。h4 与 h3 的字号以原为准。 |
| HL-15 | Data & QC 小节 | 小标题 "Provide HLA typing"、"Coverage"、"Normalized active typing preview"、"Sample → analysis-unit mapping"、"Quality control"；按钮 "Clear session override"、"Download CSV template"、"Download normalized CSV"（`data_qc.R:96-155`） | 标题与按钮文字逐字相同（`vapp_hla_ui.R:164-221`） | 保留原设计（已一致） | 分隔线 `tags$hr()` 在新版里没有（`data_qc.R:123,140,154`）。 |
| HL-16 | Share 与选区状态 | "Share" 按钮 + `cerebroSelectionStatus`（Focus / Clear，`portable=FALSE`，`UI.R:36,68-72`） | 通用的选区栏，无 Share、无 Focus（`frame.tsx:249-270`） | 保留原设计 | 同 IR-11。 |

## Trajectory

| 编号 | 项 | 原 Viewer | 新 Viewer | 判定 | 备注 |
|---|---|---|---|---|---|
| TJ-01 | 页头 | h1 "Trajectory" + 灰色副标题 "Explore inferred cell-state transitions and pseudotime." + 琥珀色 "Info" 按钮，弹窗标题 "Trajectory"，正文 "Cells are coloured by the selected metadata. The black line shows the trajectory; pseudotime and state describe each cell's position along it."（`trajectory/UI.R:17-21`，`projection_plot.R:731-736`） | 无标题、无副标题、无 Info（`trajectory.tsx:30-64`） | 保留原设计 | 整个页头缺失。 |
| TJ-02 | 工具栏 | "Method"（Monocle 2 / PAGA (scanpy) / RNA velocity (scVelo) / Pseudotime / Marker-guided / Illustrative / Published pseudotime）、"Trajectory"、**"Colour by"（分两组 optgroup："Trajectory" 下 State、Pseudotime；"Grouping variables" 下是各分组变量）**、**"Split by"**，开启拆分后出现 Columns 与 "Sync zoom"（materialSwitch）（`select_method_and_name.R:43-77`，`core/split_by.R:79-130`） | "Method"（文字同）、"Trajectory"、"Colour by"（扁平：State、Pseudotime、分组名，`trajectory/session.ts:160`）、"Settings" 按钮（`trajectory.tsx:35-40`） | 保留原设计 | 新缺：Split by、Columns、Sync zoom、"Colour by" 的分组标题。Method 文案已一致。 |
| TJ-03 | 设置抽屉 | "Settings" 琥珀按钮 + Share。Appearance（带 info）："Point size"、"Point opacity"、"Group labels"（仅分类着色时）、"Draw border around cells"、"Keep plots square"；Data："Show % of cells"；Group filters（带 info）（`UI.R:34-59`，`projection.R:34-86`）。info 标题 "Additional parameters for projection of trajectory"，正文是带 `<li>` 的列表，说明三个滑块（`projection.R:195-207`）；Group filters 标题 "Group filters for projection of trajectory"（`:229-235`） | 抽屉 "Settings"：Appearance（"Point size"、"Opacity"）、Data（"Cells shown (%)"）、Filters（`trajectory.tsx:49-54`，`frame.tsx:109-127`）。info 是一句话 | 保留原设计 | 标签："Point opacity"→"Opacity"，"Show % of cells"→"Cells shown (%)"。新缺："Group labels"、"Draw border around cells"、"Keep plots square"、Share、info 的原标题与列表正文。 |
| TJ-04 | 选区表 | 选区存在时出现 box "Table of selected cells"（info 按钮、format 与 highlight 开关、DT），在画布下方（`selected_cells_table.R:15-23`，`utility_functions.R:57-70`）；info 标题 "Details of selected cells"（`:36-46`） | 选区栏里的 "Table" 切换按钮，表由通用 `TableView` 画（`frame.tsx:257-264,328`） | 待截图确认 | 形态由 Projection 同组决定，此处仅标注。 |
| TJ-05 | 三个区块的外壳 | 各是一个 `cerebroBox`：标题（`boxTitle`）+ "info" 按钮（可折叠），顺序 Distribution along pseudotime → States by group → Expression metrics（`UI.R:75-89`） | `Section`：h4 标题 + 圆形 "i" 按钮，点击在标题下展开一行灰字（`ui/section.tsx:14-29`，`style.css:191-196`）。标题文字同三个名字，顺序同 | 保留原设计 | 要还原 box 外壳与 "info" 小按钮 + 弹窗。`Section` 的 info 是单字符串，放不下列表/段落，需要扩成可放 HTML。`style.css` 里 `.cnx-distribution`、`.cnx-states`、`.cnx-metrics` 没有任何规则（计数 0）。 |
| TJ-06 | Distribution 控件 | 标题行里一个齿轮下拉（`dropdownButton`，xs，`distribution_along_pseudotime.R:28-69`）装：滑块 "Opacity of density curve"（0 到 1，步长 0.1）、分隔线、"Show trend line"（awesomeCheckbox）、"Bandwidth for trend line"（1 到 50，默认 7）、"Width of line"（1 到 10）。box 内 "Variable to show along pseudotime:"（首项 "state"） | 全部内联在图上方：select **"Variable"**、滑块 "Density opacity"（0.1 到 1，步长 0.05，仅分类变量时）、复选框 **"Trend line"**、"Bandwidth"、"Line width"（后两个仅在趋势线勾选且为数值变量时出现）（`distributionbox.tsx:206-218`） | 保留原设计 | 标签逐个不同；齿轮下拉丢了；不透明度下限 0 变成 0.1；原来趋势线各控件始终可见，新版按变量类型显隐。 |
| TJ-07 | Distribution 的文案与配色 | info 标题 "Distribution along pseudotime"，正文三句（`distribution_along_pseudotime.R:260-268`）；进度提示 "Generating distribution plot..."；趋势线颜色取 `cerebro_plotly_theme()$accent`（`:222`） | `DISTRIBUTION_INFO` 一句话；加载时 "Loading…"；无 2 个以上细胞的组时 "No group has two cells."；趋势线颜色 `style.title`（`distributionbox.tsx:81,173,225`） | 保留原设计 | 趋势线应回到强调色 `#f97316`，不是标题色。 |
| TJ-08 | States by group 控件 | "Group to compare to"、"Plot type"（Bar chart / Sankey plot）、"Bars show"（Number of cells / Percent of cells；Sankey 时隐藏）、materialSwitch **"Show table"**；info 标题 **"Composition of states by another group"**（`states_by_group.R:28-54,198`） | **"Compare with"**、"Plot type"、"Bars show"、复选框 "Show table"（`statesbox.tsx:439-462`）；info 一句话 | 保留原设计 | "Group to compare to" 与 "Compare with" 文案不同。开关外观见 RT-06。 |
| TJ-09 | States 的表 | `prettifyTable`：`dom="Brtlip"`、无筛选、无按钮、数字格式化开、颜色高亮关；列头 "# of cells"（`states_by_group.R:130-190`） | `PagedTable`：页长菜单 15/30/50/100/1000、"Previous/Next"（`stats/pagedtable.tsx:16-80`） | 待截图确认 | 页长菜单默认值与原一致，其余外观需要实机对比。 |
| TJ-10 | Expression metrics 的 tab | 嵌在 box 里的 `tabBox`（下划线式 `nav-tabs-custom`，`custom.css:1346-1385`）：**"Number of transcripts"、"Number of expressed genes"、"Mitochondrial gene expression"、"Ribosomal gene expression"、"Erythrocyte gene expression"**，后三者仅当数据有对应列时出现（`expression_metrics.R:27-60`）。缺列时在 tab 里写 "Column with percentage of erythrocyte/hemoglobin expression not available." 等分条提示 | 按钮条 tab，文字逐字相同（`stats/groups/metrics.ts:22-25`，`metricsbox.tsx:257`）。缺列统一写 "This data set has no such column."（`:248`） | 保留原设计 | tab 文字已一致，样式要复刻下划线式。缺列的提示是原来的分条文案。info 弹窗标题原来是 "Number of transcripts"（`expression_metrics.R:197`），正文 "Compare transcripts (nUMI/nCounts), expressed genes (nGene/nFeature), and mitochondrial, ribosomal or hemoglobin transcript percentages by state."，新版是另一句。 |
| TJ-11 | 无数据文案 | "No trajectories available to display."（`select_method_and_name.R:106`） | "There is no trajectory to show."（`trajectory.tsx:15`） | 保留原设计 | |
| TJ-12 | 区块懒加载 | 滚动到区块附近才出（`UI.R:75-147`） | 同样靠 `useNearScreen`（`distributionbox.tsx:92`，`trajectory.tsx:1-3`） | 保留原设计（已一致） | 行为一致，仅备查。 |

## 本组最大的几处结构差异

1. **三个 TS 页（Immune repertoire、HLA、Trajectory）没有页头：** 没有 h1、没有灰色副标题（HLA 的副标题除外，但被放在 tab 条上方），也没有琥珀色 "Info" 按钮。原来每页都有（`cerebroVizPageHeader`）。
2. **Info 的形态整体改了：** 原来是 box 标题旁的小按钮 `info` + 大号模态框，新版是页内 `<details>` 或圆形 "i" 按钮展开一行灰字。Immune 与 HLA 原有的完整指南（515 行与 1351 行）和 "Example" 示例弹窗都没有。三个结果页的 Info 正文也被整个重写。
3. **tab 层级被拆成两层：** 原来 Immune 是 9 个同级 tab，HLA 是 4 个。新版里 R 渲染的部分被塞进一个外层 tab，再套一圈单选条。新词 "Repertoire statistics"、"Association and QC" 原来没有。"Clonal projection" 变成了 "Clonal UMAP"。
4. **结果表页的骨架被抽掉：** 原来是"工具栏框 + 带标题可折叠的 box"，新版是无框的纵向堆叠。表工具条里的 "Download" 下拉被拆成表下方两个独立下载按钮。开关由 materialSwitch 变复选框，标签冒号和 `colours` 拼写丢了。高亮配色也换成了另一套色值。
5. **HLA 的分析控件缺了一大块：** Network scope（All cells / One HLA allele / Class I x Class II pair）、HLA allele 选择器、"Split motifs by V gene"、Group filters、Evidence status、Share 全部没有。设置抽屉只剩 Legend 与 Node size。Network data 表缺页长菜单与全局搜索框。
6. **Trajectory 的工具栏与抽屉缺项：** 没有 Split by（及 Columns、Sync zoom）、Share、"Group labels"、"Draw border around cells"、"Keep plots square"。三个下方区块的控件标签几乎逐个改过名（"Group to compare to"→"Compare with"，"Show trend line"→"Trend line" 等）。三个区块的 box 外壳变成了 `Section`。
7. **Immune 的控件文案与位置被大面积改写：** "Clone call:"→"Clone definition"，"Group results by"→"Group by"，"Metric"→"Measure" 等。"Order groups" 和 "Bootstrap iterations" 从抽屉搬到主行。克隆等级图例名丢了区间括号。`immune_tabs` 与样本数对 tab 的筛选只对 Clonal UMAP 生效。
8. **菜单与文案细节：** 菜单位置整体后移（NAV-01），图标全无（NAV-02）。"HLA & TCR Motifs" 变成 "HLA & TCR motifs"。Extra material 的类别名从小写 `tables`/`plots` 变成大写。Most expressed genes 的 metric 标签丢了 "(pct)"，且不该出现的 format/highlight 开关出现了。

# 待并排截图确认的事项（汇总）

截图条件：同一数据集（建议 Allen 或 xenium 示例）、同一视口（1440×900 与 390×844 各一套）、同一状态，旧 Viewer 与新 Viewer 各一张。

1. 侧栏：宽度、白底与右线、品牌块、菜单项内边距与选中胶囊、数据集切换器、窄屏汉堡与滑入。
2. 内容区：背景 `#f7f7f8`、页边距 `18px 26px`、白色卡片的圆角与阴影、卡片头尾边距。
3. 工具栏卡片：高度、控件底对齐、标签字号与字重。
4. 按钮：默认、主按钮（深色字在琥珀底上）、Settings、info；悬停与聚焦。
5. 输入框、下拉、多选芯片、滑块。
6. 表格：行高（旧约 40 px，新虚拟表默认 24 px，见 `style-map.md` §7）、表头、悬停、分页。
7. 设置抽屉：宽度、圆角、阴影、模态遮罩。
8. 图例与色标、悬停卡与详情卡。
9. Data info、About、Login。
10. 深色主题全部页面（旧版没有，无对照，只检查可读性与对比度）。
11. 首帧与切换数据集重测（`tools/perf/viewer/measure.mjs`，对第 10.5 节预算）：未测。

以上全部未测。

## 专科页对齐的处理记录（FP-04 至 FP-06，`issues-specialist-parity.md`）

按"保留原设计"处理、已对齐的：TK-01（页头，副标题 `[data-subtitle=trekker]`）、TK-02（Info 与示意图，"Colour by" 一段不再写"约 21k 个基因"这样的固定数字）、TK-03（"Spatial only"、"UMAP only"）、TK-05（"Meta / analysis field"）、TK-06（"Transition (UMAP → Spatial)"，位置在 Colour by 与字段之后）、TK-07（区名 "Spatial mapping"，Dissolve 0–95，新增 "Niche radius (µm)" 50–500 step 25 默认 250，邻域在检查器里列出）、TK-11（第三个选项卡的长破折号与空态原文）。TJ-01、IR-01、HL-01、HL-03 的页头与选项卡同样对齐；HL-03 现在是四个并列选项卡。

必须不同（新架构的原因）：
- TK-12 的 "Example of … locations" 示例图仍是新增；TK-15 的 "N nuclei" 读数保留。
- TK-02 的 Info 正文由浏览器页面直接给出（旧版由 R 的模态窗给出）。
- HL-04 / HL-05：最小基序、读数、"Show unconnected" 留在工具栏而不在抽屉的 Analysis 分节（抽屉没有粘性头，粘性属 VP-05 框架）；"Split motifs by V gene" 由写入器的 `receptor_key` 在建数据时定死，没有开关。
- HL-10：超过 25,000 行时 Network data 用滚动表，排序用 "Sort by" 下拉、过滤用每列一个输入框，不是可点表头。
- HL-02、IR-02：长指南没搬，只有简短 Info。
- 图着色没有分组标题（`ui/Select` 不支持 optgroup）。

仍然缺：TK-08（面板标题要看截图确认）、TK-09、TK-10、TK-12 的两个小标题、TK-16；IR-08、IR-11 与 TJ-03 的设置按钮图标、选区状态行、Share（框架）。
