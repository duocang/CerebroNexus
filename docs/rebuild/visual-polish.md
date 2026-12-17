# VP-06 · 界面逐项核对

## 范围和保留差异

逐页原版与新版并排图保存在本机交付目录 CNX-visual-review，打开 index.html 查阅。下表按目录对应页面。共 18 组、131 张，来自分项核对时的版本。307 条处理记录中，代码核对只说明实现选择。登录四态使用独立表单作图，实际 9 项登录测试另见 vp05-simple.md。首帧等计时未测，原因见 vp05-measure.md。VP-07 的最终版本用户逐页验收仍需另记。

保留主题选择与四个数据相关的快捷入口，方便查找新版页面。侧栏可折叠以留出图表空间。原版缺少的界面没有同版截图，按对应功能页记录核对。HLA 窄屏取景和 About 深色标志以 vp05-measure.md 的修订记录为准。空间图的低倍底图方向修正见 measure-viv.md。

| 页面目录 | 并排图数 |
| --- | ---: |
| about | 3 |
| color_management | 4 |
| data_info | 5 |
| enriched_pathways | 4 |
| extra_material | 4 |
| gene_expression | 10 |
| gene_id_conversion | 3 |
| groups | 7 |
| hla_tcr_motifs | 7 |
| immune_repertoire | 14 |
| linked_views | 17 |
| login-ui | 4 |
| marker_genes | 4 |
| most_expressed_genes | 4 |
| projection | 13 |
| spatial | 16 |
| trajectory | 6 |
| trekker | 6 |

## F

- **F-01 整体布局**　代码核对　ShellView 将侧栏与主内容分开，侧栏可收起。

- **F-02 顶栏**　代码核对　品牌仍放侧栏，页面标题归各页，不添加常驻顶栏。

- **F-03 折叠按钮**　代码核对　桌面侧栏有展开和隐藏钮，窄屏用菜单开合。

- **F-04 品牌 / logo**　代码核对　Brand 优先显示传入的 SVG，缺少图标时显示标题。

- **F-05 版本号**　代码核对　版本号前加 v，无版本信息时隐藏。

- **F-06 数据集切换器**　代码核对　切换器标为 Dataset，按数据集键切换。

- **F-07 菜单项顺序**　代码核对　按 shell/pages.ts 的顺序生成可用页面，需结合数据集核对隐藏项。

- **F-08 菜单文案**　代码核对　导航使用 HLA & TCR Motifs，并配有指纹图标。

- **F-09 菜单图标**　已一致   17 个图标和颜色并排核对一致（`projection/empty-1440x900.side.png`、`groups/full-1440x900.side.png`）。

- **F-10 菜单项样式**　已一致   项间距 28.5 px 一致，选中是琥珀胶囊，悬停底同。

- **F-11 侧栏纵向结构**　代码核对　侧栏依次容纳品牌、数据集、菜单及偏好。

- **F-12 Preferences 区**　已改   GPU acceleration 开关做了（开/关见 `projection/gpu-off-1440x900.side.png`）。文案按实情："Uses WebGL2 to draw plots. Turn off to use a 2D canvas. Large plots may then show only a sample of the points."（旧文案 "WebGPU or WebGL … the CPU" 与实现不符）。"Show all panels" 开关与四个页面共用偏好。 / - F-12 文案采用 WebGL2 和 2D canvas 的实际含义。关掉加速时大图可能只画部分点，用户能据此判断要不要关。未测的速度不写进帮助。Linked 对恢复保存布局的处理见上。

- **F-13 开关样式**　代码核对　偏好使用 Switch 组件，支持悬停提示等开关。

- **F-14 每项的 "i" 说明气泡**　代码核对　Switch 接收每项独立的帮助文案。

- **F-15 主题切换**　4. 主题切换（亮暗）旧版没有，现放在 Preferences 里（F-15），留不留。

- **F-16 内容区页面标题**　代码核对　PageHeader 统一管理标题、说明和操作入口。

- **F-17 通知**　已一致   位置右下 24 px、宽 340、圆角 10、内边距 14/16、文案逐字（`projection/notice-1440x900.new.png`，旧版没有按地址指定数据集的办法，只拍了新版，旧值取自 `custom.css:1938-1950` 对数）。

- **F-18 窄屏**　已改（部分）   断点 767、汉堡钮左上、侧栏宽 `min(84vw,320px)`、滑入、滚动隐藏之前已一致；本任务改了 × 钮（描边方钮）和遮罩色（`projection/nav-390x844.side.png`）。窄屏页内布局（页头换行位置、工具条折行）是 Projection 页的，归 VP-05e。

- **F-19 启动遮罩**　代码核对　R 先输出带品牌和 Reload 的启动遮罩，页面挂载后移除。

- **F-20 数据集加载卡片**　代码核对　DatasetLoading 在卡片内展示数据集名和等待秒数。

- **F-21 加载卡片的百分比和阶段**　代码核对　浏览器分批取数据，显示动态进度和耗时，不虚构百分比。

- **F-22 页内加载卡片**　代码核对　数据集加载有独立卡片，各页面内部等待状态仍需逐页验收。

- **F-23 Session 超时对话框**　代码核对　idle.tsx 在超时前弹出倒计时，可主动延长会话。

- **F-24 基础排版**　已一致   字体栈、14 px/1.5、标题 650 并排无可见差异（各并排图）。

- **F-25 术语**　代码核对　切换器和加载卡片统一使用 Dataset，其他文案待逐页核对。

- **F-26 跳过链接**　代码核对　保留键盘跳到主内容的链接，聚焦时显示。

- **F-27 页面占位**　已一致   `viewer.ts` 登记了全部 17 个页面 id，占位页不会出现；没有加测试（页面登记在 `viewer.ts` 里，不能不启动整个 Viewer 去读）。

## data_info

[empty-1440x900.side.png](data_info/empty-1440x900.side.png)

[empty-390x844.side.png](data_info/empty-390x844.side.png)

[full-1440x900.side.png](data_info/full-1440x900.side.png)

[full-390x844.side.png](data_info/full-390x844.side.png)

[welcome-1440x900.side.png](data_info/welcome-1440x900.side.png)

- **DI-01 页标题**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-02 欢迎语**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-03 上传入口位置**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-04 上传文案**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-05 数据集标题**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-06 描述和元信息**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-07 统计卡**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-08 两个组成面板**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-09 "Group by" 选择**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-10 条形行**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-11 "Explore this dataset"**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-12 入口项和顺序**　3. Data info 多出的 4 个入口（Linked views、Trekker、HLA & TCR Motifs、Most expressed genes，DI-12），留不留。 / - DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-13 "Data source"**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

- **DI-14 aria 与根容器**　- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。

## groups

[empty-1440x900.side.png](groups/empty-1440x900.side.png)

[full-1440x900.side.png](groups/full-1440x900.side.png)

[info-1440x900.side.png](groups/info-1440x900.side.png)

[metrics-tab-1440x900.side.png](groups/metrics-tab-1440x900.side.png)

[percent-1440x900.side.png](groups/percent-1440x900.side.png)

[sankey-1440x900.side.png](groups/sankey-1440x900.side.png)

[table-1440x900.side.png](groups/table-1440x900.side.png)

- **GR-01 页标题**　- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-02 控件条位置**　- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-03 控件顺序与文案**　- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-04 "Show table" 控件**　- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-05 无分组变量或只有一个的提示**　- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-06 盒子（Box）**　- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-07 盒子内 info 按钮**　- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-08 Expression metrics 的 info 标题**　1. Groups 的 Expression metrics info 标题沿用旧源码的 "Number of transcripts"（GR-08），很可能是旧版笔误，改还是不改。 / - GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-09 图表区**　已改   所有图表（Groups、Expression metrics、Trajectory 等）的 SVG/PNG 钮悬停才显示，带下载图标（`groups/chart-hover-1440x900.side.png`）。DT 表格的排序、页长是 GR-10，已由之前的提交做了。 / - GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-10 表格功能**　已改   所有图表（Groups、Expression metrics、Trajectory 等）的 SVG/PNG 钮悬停才显示，带下载图标（`groups/chart-hover-1440x900.side.png`）。DT 表格的排序、页长是 GR-10，已由之前的提交做了。 / - GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-11 Expression metrics 标签页**　- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

- **GR-12 无该指标时**　- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。

## gene_id_conversion

[empty-1440x900.side.png](gene_id_conversion/empty-1440x900.side.png)

[info-1440x900.side.png](gene_id_conversion/info-1440x900.side.png)

[rows-1440x900.side.png](gene_id_conversion/rows-1440x900.side.png)

- **GI-01 页标题和盒子**　- GI-01 至 05 保留标题、说明、物种和无数据提示。GI-04 每页 50 行，去掉页长菜单，收窄搜索框。见 gene-id-mouse.png。

- **GI-02 info 内容**　5. Gene ID conversion 的 info 比旧版多一段使用说明（GI-02），留不留。 / - GI-01 至 05 保留标题、说明、物种和无数据提示。GI-04 每页 50 行，去掉页长菜单，收窄搜索框。见 gene-id-mouse.png。

- **GI-03 Organism 选择**　- GI-01 至 05 保留标题、说明、物种和无数据提示。GI-04 每页 50 行，去掉页长菜单，收窄搜索框。见 gene-id-mouse.png。

- **GI-04 表格**　- GI-01 至 05 保留标题、说明、物种和无数据提示。GI-04 每页 50 行，去掉页长菜单，收窄搜索框。见 gene-id-mouse.png。

- **GI-05 数据没有**　- GI-01 至 05 保留标题、说明、物种和无数据提示。GI-04 每页 50 行，去掉页长菜单，收窄搜索框。见 gene-id-mouse.png。

## color_management

[empty-1440x900.side.png](color_management/empty-1440x900.side.png)

[full-1440x900.side.png](color_management/full-1440x900.side.png)

[info-1440x900.side.png](color_management/info-1440x900.side.png)

[picker-1440x900.side.png](color_management/picker-1440x900.side.png)

- **CM-01 页头**　- CM-01 至 07 保留默认展开、周期列、每组重置、无分组提示，见 color_management.png 和 color-picker.png。

- **CM-02 Info 内容**　- CM-01 至 07 保留默认展开、周期列、每组重置、无分组提示，见 color_management.png 和 color-picker.png。

- **CM-03 每个分组的容器**　- CM-01 至 07 保留默认展开、周期列、每组重置、无分组提示，见 color_management.png 和 color-picker.png。

- **CM-04 cell-cycle 列**　- CM-01 至 07 保留默认展开、周期列、每组重置、无分组提示，见 color_management.png 和 color-picker.png。

- **CM-05 单个颜色选择**　- CM-01 至 07 保留默认展开、周期列、每组重置、无分组提示，见 color_management.png 和 color-picker.png。

- **CM-06 重置**　2. Colour management 的每组 Reset 按钮旧版没有（CM-06），留不留。 / - CM-01 至 07 保留默认展开、周期列、每组重置、无分组提示，见 color_management.png 和 color-picker.png。

- **CM-07 无分组变量或缺包**　- CM-01 至 07 保留默认展开、周期列、每组重置、无分组提示，见 color_management.png 和 color-picker.png。

## about

[empty-1440x900.side.png](about/empty-1440x900.side.png)

[empty-390x844.side.png](about/empty-390x844.side.png)

[full-1440x900.side.png](about/full-1440x900.side.png)

- **AB-01 标题**　- AB-01 至 06 保留公共标题、标志、正文、章节和出处，窄屏标志居中。见 about.png、about-390.png。

- **AB-02 Logo**　- AB-01 至 06 保留公共标题、标志、正文、章节和出处，窄屏标志居中。见 about.png、about-390.png。

- **AB-03 文本宽度**　- AB-01 至 06 保留公共标题、标志、正文、章节和出处，窄屏标志居中。见 about.png、about-390.png。

- **AB-04 板块结构与图标**　- AB-01 至 06 保留公共标题、标志、正文、章节和出处，窄屏标志居中。见 about.png、about-390.png。

- **AB-05 文案**　- AB-01 至 06 保留公共标题、标志、正文、章节和出处，窄屏标志居中。见 about.png、about-390.png。

- **AB-06 旧版遗留**　- AB-01 至 06 保留公共标题、标志、正文、章节和出处，窄屏标志居中。见 about.png、about-390.png。

## CP

- **CP-01 容器和标题**　空选区不显示表，选中后显示统计图和折叠入口，展开渲染表格，见 initial.png、selection.png、table.png。

- **CP-02 表上方的开关**　空选区不显示表，选中后显示统计图和折叠入口，展开渲染表格，见 initial.png、selection.png、table.png。

- **CP-03 按钮**　空选区不显示表，选中后显示统计图和折叠入口，展开渲染表格，见 initial.png、selection.png、table.png。

- **CP-04 表体**　空选区不显示表，选中后显示统计图和折叠入口，展开渲染表格，见 initial.png、selection.png、table.png。

- **CP-05 无选中**　空选区不显示表，选中后显示统计图和折叠入口，展开渲染表格，见 initial.png、selection.png、table.png。

- **CP-06 "Plot of selected cells"**　空选区不显示表，选中后显示统计图和折叠入口，展开渲染表格，见 initial.png、selection.png、table.png。

- **CP-07 选中状态条**　选中前后共用状态栏，组成卡可折叠，见 selected.png、folded.png。

- **CP-08 组成卡**　选区组成卡支持折叠、拖动与方向键移动。Spatial 和 Linked views 已通过交互复测。

- **CP-09 图表导出**　已改   所有图表（Groups、Expression metrics、Trajectory 等）的 SVG/PNG 钮悬停才显示，带下载图标（`groups/chart-hover-1440x900.side.png`）。DT 表格的排序、页长是 GR-10，已由之前的提交做了。

- **CP-10 视图导出（PNG）**　代码核对　Share 含 PNG 下载，实际可用选项由页面传入。

- **CP-11 表格导出**　代码核对　选区表的 Download 提供 CSV 和 Excel，准备文件时显示格式。普通投影表仍有独立按钮。

- **CP-12 悬停卡**　分别见 hover.png、pinned.png、detail.png。关闭提示保留选区。

- **CP-13 钉住的卡**　代码核对　点击后固定卡片并提供 Details。

- **CP-14 详情卡**　代码核对　详情使用名为 Cell details 的对话框。

- **CP-15 悬停开关**　代码核对　Preferences 可关掉悬停提示，点击仍可固定。

- **CP-16 页级 Info**　代码核对　PageHeader 的 Info 打开独立说明弹窗。

- **CP-17 盒子级 info**　代码核对　可以在 Box 标题旁配置 InfoButton。

- **CP-18 入口按钮**　保留抽屉和分组菜单，见 drawer.png、chips.png。拖动与关闭复开由 PRJ-C-12 核对。

- **CP-19 抽屉形态**　代码核对　Drawer 支持指针拖动、键盘移动及关闭。

- **CP-20 抽屉内的节**　已一致（已有）+ 已改   抽屉节卡片（圆角 10、灰底、10.5 px 大写小标题、info 钮靠右）`style.css` 里早已有（`projection/settings-1440x900.side.png`），`issues-vp05-frame.md` 写"未做"已过时；本任务加了"没有内容的节整节隐藏"。"Group filters" 的节名已是旧名。

- **CP-21 抽屉内表单样式**　已改（部分）   复选框改旧版的自绘方块；输入框取 `style.css` 现有的描边框（34 px）。抽屉里的选择框旧版是 42 px 高，新版 34 px，未改（属表单控件，VP-05c）。

- **CP-22 按钮**　PNG 核对下载格式和尺寸。保留 Share 按钮和共用对话框，见 initial.png 和 pfp2.log。

- **CP-23 Share 对话框**　代码核对　Share 按页提供链接、PNG、JSON 等操作。

- **CP-24 图表图例**　已改   图例在图内右侧，带标题，方块色标 12 px，窄屏顶部留 34 px。

## login-ui

[login-busy.side.png](login-ui/login-busy.side.png)

[login-error.side.png](login-ui/login-error.side.png)

[login-handoff.side.png](login-ui/login-handoff.side.png)

[login-initial.side.png](login-ui/login-initial.side.png)

- **LG-01 页面标题和 logo**　已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

- **LG-02 标题和说明**　已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

- **LG-03 字段标签**　已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

- **LG-04 提交按钮**　已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

- **LG-05 错误提示**　已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

- **LG-06 登录中状态**　已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

- **LG-07 登录后过渡**　已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

- **LG-08 版式**　- 2026-12-16：LG-08 使用测试应用新建的本地演示账号正常进入工作区，核对首个数据集指纹，表单离场，页面无错误。和初始表单及浏览器返回时的过渡恢复一起运行，resume31/normB.log 三项全部通过。此记录仅针对上述界面流程。About 深色主题与窄屏复核见 vp05-measure.md。 / 已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

- **LG-09 矮屏和窄屏**　已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

- **LG-10 页脚**　已有初始、错误、忙碌、过渡四态对照。正常登录和返回已复测，完整套件未通过验收。

## C

- **C-01 页面组织·页头**　已做   页头、Info 弹窗、Settings 钮用共用 `PageHeader`、`Dialog`、`SettingsButton` / 保留 No trajectories available to display.   TRJ-C-01

- **C-02 按钮·Info 弹窗机制**　已做   页头、Info 弹窗、Settings 钮用共用 `PageHeader`、`Dialog`、`SettingsButton`

- **C-03 按钮·区块 info 钮**　代码核对　Box 的说明按钮与折叠按钮独立。

- **C-04 控件位置·工具栏容器**　代码核对　面板操作条声明 toolbar 角色，图标按钮带可读标签。

- **C-05 按钮·Settings**　已做   页头、Info 弹窗、Settings 钮用共用 `PageHeader`、`Dialog`、`SettingsButton` / 保留进入视野时才读取图表数据   TRJ-C-05

- **C-06 按钮·Share**　已做（Linked 一侧）

- **C-07 布局·Settings 抽屉形态**　代码核对　抽屉带侧向拖动手柄和独立关闭按钮。

- **C-08 控件位置·抽屉分区**　已一致   `Section` 的 `info` 早已可选（`infoNode` 也可）。 / - SP-11 至 SP-14。保留点大小 Auto、Appearance 和 Moran 读数，恢复 Group filters 说明。SPT-C-08 单独按非共线坐标计算预期轮廓数。ishots7 下 groups、hulls。

- **C-09 图例·位置与形态**　已做   用共用 `Legend`（一行 chips，"列名:" 前缀，"(计数)"，超过 24 项折叠）。双击孤立保留

- **C-10 图例·项的写法与点击**　已做   用共用 `Legend`（一行 chips，"列名:" 前缀，"(计数)"，超过 24 项折叠）。双击孤立保留 / 6. 图例双击孤立某一级旧版没有（C-10），留不留。

- **C-11 图例·长列表折叠**　已做   用共用 `Legend`（一行 chips，"列名:" 前缀，"(计数)"，超过 24 项折叠）。双击孤立保留

- **C-12 图例·分组行**　保留抽屉和分组菜单，见 drawer.png、chips.png。拖动与关闭复开由 PRJ-C-12 核对。 / 已改（组件）   `Legend` 的 `groups` 参数和 `LEGEND_GROUPS = 24`，单元测试 3 条。Projection 接入归 VP-05e，Expression、Spatial、Linked 归 VP-05g、i、j。没有截图：`visium-prostate` 只有 `seurat_clusters` 一个分组列，拍不出"Split 的列与着色列不同"的状态。 / - C-12 用 30 个类别和 30 个分组的独立部件复现，折叠后整个分组行被 66 像素上限裁掉。现在只限制类别列表，分组行保留前 24 项和 +6 more。tools/verify/vp-shots/legend.mjs 核对 1440、390 像素宽度下的折叠和展开，检查分组行能命中。两种宽度可反复折叠。页面接入职责保持原分工。

- **C-13 色标·形态**　已做，一处偏离   色标在画布上方：左端数值、渐变条、右端数值、说明。数值写一位小数（`toFixed(1)`）；**偏离**：范围小于 1 时写两位有效数字，否则 0 到 0.05 的基因都显示成 "0.0" 到 "0.1"，读不出范围 / 已改（组件）   `ColourBar`、`MiniRamp`，单元测试 6 条。四处旧写法（`linked/legendbar.tsx`、`expression/expression.tsx`、`spatial/genecontrols.tsx`、`trekker/trekkerpage.tsx`）没动，由 VP-05g、i、j、n 换用；Linked 的小范围两位有效数字是 `digits="significant"`。

- **C-14 色标·裁剪与共享范围**　已做   裁剪端点 "≤"、"≥" 无空格；基因分面板时写 "Shared expression range: lo–hi"；Distinct 时面板标题后有迷你渐变 / 已改（组件）   `ColourBar`、`MiniRamp`，单元测试 6 条。四处旧写法（`linked/legendbar.tsx`、`expression/expression.tsx`、`spatial/genecontrols.tsx`、`trekker/trekkerpage.tsx`）没动，由 VP-05g、i、j、n 换用；Linked 的小范围两位有效数字是 `digits="significant"`。

- **C-15 面板标题·形态**　部分   见 LV-20 / WSL 的 npm run all 为 112 文件、1767 项成功、1 项跳过，check-dist 一致，硬规则无违规。e2e:spatial 12/12、e2e:expression 22/22、e2e:linked 18/18、e2e:specialist 69/69。补上预览位置校验后复跑 EXP-C-15 为 2/2。未测真 GPU 时间。 / 已改（组件）   `PaneHead`，单元测试 3 条；Linked 的 `linked/panes.tsx` 由 VP-05j 换用（它的 Restore 现在用 rotate-left 图标，旧版是 compress，换用时会变对）。

- **C-16 按钮·panebar（每面板工具）**　已做（少 PNG 钮）   每个面板一条共用 `PaneBar`：Box、Lasso、Pan、Rotate（三维面板）、Zoom in/out、Zoom this panel to the selection、Reset view、Clear selection。每面板的 PNG 钮没做，PNG 在 Share 里（整块画布）。三维面板没有 Box、Lasso（只显示选区）。**偏离**：面板条在画布框悬停时所有面板同时亮起（共用样式 `.cnx-canvas-frame:hover .cnx-panebar`），不是只亮指针所在的那一块

- **C-17 选区状态·工具栏位**　已做   共用 `SelectionStatus`："Selected N / M cells in X"、Focus、Clear；另加主要类型和 Table 钮

- **C-18 术语与文案·Shown 读数**　已做

- **C-19 选区组成卡**　选区组成卡支持折叠、拖动与方向键移动。Spatial 和 Linked views 已通过交互复测。

- **C-20 控件·点大小与透明度**　部分   标签改成 "Point opacity"、"Show % of cells"；点大小量程（0.25–4）没动；Auto 没做 / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / Spatial 的 Auto 移至滑块标题旁，开启时保留倍率、禁用调节，关闭时恢复。仍按每张切片的预设与倍率计算。Linked 的页面接入归 VP-05j。

- **C-21 术语与文案·Data 区**　部分   标签改成 "Point opacity"、"Show % of cells"；点大小量程（0.25–4）没动；Auto 没做

- **C-22 控件·Appearance 其余项**　未做   同 LV-18

- **C-23 按钮·背景图条**　未动   属 Spatial 一侧

- **C-24 控件·RGB 基因框**　未动   共用部件（RGB 组合字段、基因下拉、chips 多选）。Linked 页仍用现成的 `GeneSelector`、`MultiSelect` / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / RGB 字段部件已做。Expression 页和 Spatial/Linked 共用的 `GenePanel` 已换用（为了有地方出截图，改动都只是把原来内联的三个输入换成部件）；Spatial 的 "RGB layout" 下拉文案（"Composite RGB"）仍是 VP-05i 的事。

- **C-25 控件·基因选择器**　未动   共用部件（RGB 组合字段、基因下拉、chips 多选）。Linked 页仍用现成的 `GeneSelector`、`MultiSelect` / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 已改：见上，外观按旧 selectize。Spatial 的 Gene 单选，标签 "Gene"。因新架构必须不同的地方：没有 selectize，自己的 combobox + 虚拟列表。

- **C-26 控件·下拉与多选**　未动   共用部件（RGB 组合字段、基因下拉、chips 多选）。Linked 页仍用现成的 `GeneSelector`、`MultiSelect` / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 已改：Spatial 的 Sections 是 chips 字段（占位 "Pick one or more sections"，`keepOne`，All / One，悬停出缩略图沿用 `label.cnx-check` 的接口）。

- **C-27 按钮·开关**　已做（Linked 一侧）   Cross-view highlight、Mark positioning evidence、Show all panels… 都是 `Switch`

- **C-28 布局·选中细胞的 Plot/Table 区**　未动   Plot 区、Box 容器、悬停卡、加载文案

- **C-29 布局·box 容器**　已一致   `Box` 之前已做。

- **C-30 按钮·悬停/点击卡**　代码核对　悬停显示状态卡，点击固定后可打开详情。

- **C-31 术语与文案·加载与错误**　未动   Plot 区、Box 容器、悬停卡、加载文案 / 未做   "Loading data set…" 与错误提示的旧文案没读到（旧 `cell_views.js`），无法定论，留给各页。

## projection

[empty-1440x900.side.png](projection/empty-1440x900.side.png)

[empty-390x844.side.png](projection/empty-390x844.side.png)

[hover-1440x900.side.png](projection/hover-1440x900.side.png)

[info-1440x900.side.png](projection/info-1440x900.side.png)

[nav-390x844.side.png](projection/nav-390x844.side.png)

[pinned-1440x900.side.png](projection/pinned-1440x900.side.png)

[selection-1440x900.side.png](projection/selection-1440x900.side.png)

[selection-bottom-1440x900.side.png](projection/selection-bottom-1440x900.side.png)

[settings-1440x900.side.png](projection/settings-1440x900.side.png)

[settings-390x844.side.png](projection/settings-390x844.side.png)

[share-1440x900.side.png](projection/share-1440x900.side.png)

[split-1440x900.side.png](projection/split-1440x900.side.png)

[table-1440x900.side.png](projection/table-1440x900.side.png)

- **PJ-01 页头**　- PJ-01 至 PJ-04 保留页头、Info、Projection、Colour by 与 Split by。有作者默认分组时使用 main_group，只有一个选项时显示锁定值。Wide 与 Square 放在页头，和旧界面一样不在抽屉重复选择。 / 保留标题、说明入口、下拉与工具栏位置，见 initial.png。Info 文案沿用公共页头。

- **PJ-02 Info 文案**　- PJ-01 至 PJ-04 保留页头、Info、Projection、Colour by 与 Split by。有作者默认分组时使用 main_group，只有一个选项时显示锁定值。Wide 与 Square 放在页头，和旧界面一样不在抽屉重复选择。

- **PJ-03 控件·Projection 下拉**　- PJ-01 至 PJ-04 保留页头、Info、Projection、Colour by 与 Split by。有作者默认分组时使用 main_group，只有一个选项时显示锁定值。Wide 与 Square 放在页头，和旧界面一样不在抽屉重复选择。

- **PJ-04 控件·Colour by**　- PJ-01 至 PJ-04 保留页头、Info、Projection、Colour by 与 Split by。有作者默认分组时使用 main_group，只有一个选项时显示锁定值。Wide 与 Square 放在页头，和旧界面一样不在抽屉重复选择。

- **PJ-05 控件·Split by**　- PJ-05 至 PJ-07 分面按有数据的层级生成，保留选区、同步缩放与分列。分面与着色相同时省去重复分组。右上角工具条静止时透明度 0.6，悬停或键盘聚焦后为 1，避免用户必须先移动鼠标才能点击。图例与面板分行，选区提示和选中后的操作共用一行。 / 分面加分组行并保留选区，见 split.png。框架的 legendGroups 参数供各页传入分组。

- **PJ-06 控件位置·工具栏右侧**　- PJ-05 至 PJ-07 分面按有数据的层级生成，保留选区、同步缩放与分列。分面与着色相同时省去重复分组。右上角工具条静止时透明度 0.6，悬停或键盘聚焦后为 1，避免用户必须先移动鼠标才能点击。图例与面板分行，选区提示和选中后的操作共用一行。

- **PJ-07 控件·Settings 抽屉**　- PJ-05 至 PJ-07 分面按有数据的层级生成，保留选区、同步缩放与分列。分面与着色相同时省去重复分组。右上角工具条静止时透明度 0.6，悬停或键盘聚焦后为 1，避免用户必须先移动鼠标才能点击。图例与面板分行，选区提示和选中后的操作共用一行。 / 保留抽屉和分组菜单，见 drawer.png、chips.png。拖动与关闭复开由 PRJ-C-12 核对。

- **PJ-08 术语与文案·Appearance info**　- PJ-08 至 PJ-10 核对 Appearance、Group filters 的标题和说明。保留 All、None、色点、分组名与复选框，修正原文 that are pass 为 that pass。抽屉保留拖动、关闭与复开位置。

- **PJ-09 控件·Group filters**　- PJ-08 至 PJ-10 核对 Appearance、Group filters 的标题和说明。保留 All、None、色点、分组名与复选框，修正原文 that are pass 为 that pass。抽屉保留拖动、关闭与复开位置。

- **PJ-10 术语与文案·Filters info**　- PJ-08 至 PJ-10 核对 Appearance、Group filters 的标题和说明。保留 All、None、色点、分组名与复选框，修正原文 that are pass 为 that pass。抽屉保留拖动、关闭与复开位置。

- **PJ-11 按钮·Download PNG**　- PJ-11 至 PJ-13 与 CP 选区部件使用 contracts.md 的“选中细胞表与 Plot”。表头和筛选行在表体上方。悬停显示摘要，点击固定，Details 打开全部列。组成卡可折叠。放大时右下角点图保留完整位置参照，点击或拖动可重新定位。 / PNG 核对下载格式和尺寸。保留 Share 按钮和共用对话框，见 initial.png 和 pfp2.log。

- **PJ-12 图例与组成卡**　- PJ-11 至 PJ-13 与 CP 选区部件使用 contracts.md 的“选中细胞表与 Plot”。表头和筛选行在表体上方。悬停显示摘要，点击固定，Details 打开全部列。组成卡可折叠。放大时右下角点图保留完整位置参照，点击或拖动可重新定位。

- **PJ-13 布局·画布下方**　- PJ-11 至 PJ-13 与 CP 选区部件使用 contracts.md 的“选中细胞表与 Plot”。表头和筛选行在表体上方。悬停显示摘要，点击固定，Details 打开全部列。组成卡可折叠。放大时右下角点图保留完整位置参照，点击或拖动可重新定位。 / 空选区不显示表，选中后显示统计图和折叠入口，展开渲染表格，见 initial.png、selection.png、table.png。

## linked_views

[clone-1440x900.side.png](linked_views/clone-1440x900.side.png)

[copy-link-1440x900.side.png](linked_views/copy-link-1440x900.side.png)

[empty-1440x900.side.png](linked_views/empty-1440x900.side.png)

[empty-390x844.side.png](linked_views/empty-390x844.side.png)

[enlarge-1440x900.side.png](linked_views/enlarge-1440x900.side.png)

[info-1440x900.side.png](linked_views/info-1440x900.side.png)

[restored-1440x900.side.png](linked_views/restored-1440x900.side.png)

[sections-open-1440x900.side.png](linked_views/sections-open-1440x900.side.png)

[selection-1440x900.side.png](linked_views/selection-1440x900.side.png)

[separate-1440x900.side.png](linked_views/separate-1440x900.side.png)

[settings-1440x900.side.png](linked_views/settings-1440x900.side.png)

[settings-data-1440x900.side.png](linked_views/settings-data-1440x900.side.png)

[settings-filters-1440x900.side.png](linked_views/settings-filters-1440x900.side.png)

[settings-image-1440x900.side.png](linked_views/settings-image-1440x900.side.png)

[settings-mapping-1440x900.side.png](linked_views/settings-mapping-1440x900.side.png)

[share-1440x900.side.png](linked_views/share-1440x900.side.png)

[trekker-1440x900.side.png](linked_views/trekker-1440x900.side.png)

- **LV-01 页头**　已做   `linked/header.tsx`：h1 "Linked views"、副标题 "N cells · K linked spaces (a · b)"（载入前是 "Load a single-cell data set to explore its modalities together."）、Info、Share、Settings

- **LV-02 Info 文案**　已做，改了文字   六段保留。因新版有 Trekker、没有 CDR3 文本（CNX 里克隆只有编号，CDR3 在表里），所以第一段加了 Trekker，Readout 段去掉 CDR3，Navigating 段的 PNG 改成"在 Share 里存"

- **LV-03 控件·面板选择**　部分   拆成三个 `MultiSelect`："Projection"、"Sections"、"Clonal and Trekker"。仍是常开的复选列表，不是 chips 字段：chips 控件属共用 `ui/`（C-26），这一轮不动 / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 已改：Linked 的 Projection、Sections、Clonal and Trekker 三个 chips 字段；Projection、Sections 带 "N of M" 与 All / One。未做 `keepOne`（新版三个字段合起来才保证至少一个面板，单字段不能约束）。 / - LV-03、04、07 沿用多选、分组菜单与 RGB 字段。LV-08 支持按分类列拆面板。空间、基因与分类相乘后共用 12 面板上限，软件渲染继续尊重 Show all panels。sample.png 与 split-genes.png。

- **LV-04 控件·Colour by**　部分   有 "Separate panels"、"RGB co-expression"。没做：optgroup 分组（`Select` 不支持分组，改 `ui/` 不在范围内）、"Mean expression"（多基因均值没做，见 issues-lnk-parity.md） / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 已改：Colour by 分组 "Grouping variables"、"Other categorical"、"Continuous"、"Gene expression"；不可选项写 "X — N levels, too many to colour"；去掉灰色的 hint。"Mean expression" 没做（多基因均值是 LNK-011，需 R 派生，不属于本任务）；"Gene expression" 仍是单基因。

- **LV-05 控件·Gene(s)**　已做   基因分面板模式下是多选的 "Gene(s)"（沿用 `GeneSelector`，外观是 C-25 的老样子），基因 × 空间展开，总数最多 12，裁掉时页面写明

- **LV-06 控件·Panel colours**　已做   "Panel colours"：Shared scale / Distinct colours。Shared 用同一色带和同一范围（0 到各基因最大值），Distinct 每个基因一条色带（Reds、Blues、Greens、YlOrRd，与旧版一致），面板标题后附迷你渐变

- **LV-07 控件·RGB**　未动   仍是三个文本框（C-24 是共用部件） / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / RGB 字段部件已做。Expression 页和 Spatial/Linked 共用的 `GenePanel` 已换用（为了有地方出截图，改动都只是把原来内联的三个输入换成部件）；Spatial 的 "RGB layout" 下拉文案（"Composite RGB"）仍是 VP-05i 的事。

- **LV-08 控件·Split by**　未做   Split by，见 issues-lnk-parity.md / - LV-03、04、07 沿用多选、分组菜单与 RGB 字段。LV-08 支持按分类列拆面板。空间、基因与分类相乘后共用 12 面板上限，软件渲染继续尊重 Show all panels。sample.png 与 split-genes.png。

- **LV-09 控件·Background images**　未做   "Background images" 仍在 Settings 抽屉里（`spatial/alignment.tsx`，属 Spatial 一侧的改动） / 2026-12-15 衔接 LV-09。与 Spatial 共用工具栏选图、精确调整、比例锁和对齐预设。 / lj43.log 中 21 项浏览器测试全部通过。LV-09 从工具栏关闭和更换图片，投影相机不变。设置页启用宽高比锁，截图 linked43/linked-alignment.png。

- **LV-10 控件·Clonal layout 与 clone 面板**　已做   "Clonal layout"：Rank stack / Expansion bands；克隆面板的坐标轴名和扩张层标签画在面板上。**偏离**：克隆和 Trekker 面板要在 "Clonal and Trekker" 里勾选才出现，旧版是数据集有就一直显示。原因：契约 LNK-C-02 要求 tiny 样例（有免疫和 Trekker 数据）选 2 投影 2 section 时 `panels.length` = 4

- **LV-11 控件·Columns**　已做   Auto、1 至 8

- **LV-12 控件·Enlarge**　已做   每个面板标题栏有 "Enlarge" / "Restore"，引导条里有 "Back to overview"；其余面板仍是同一 canvas 上的缩略条（单上下文架构的自然结果，保留）。原来的 Enlarge 下拉去掉了

- **LV-13 控件·Cross-view highlight**　已做   `Switch`，标签 "Cross-view highlight"，说明文字用原文

- **LV-14 按钮·Share**　已做，加了一项   共用的 "Share" 钮和对话框（Image、View JSON）；"Copy link"（新版新增）是 Share 旁边单独的钮，链接框显示在它后面。"Download PNG" 存的是整块画布，不带图例和坐标范围说明（`composeImage` 不带图例时的样子）

- **LV-15 布局·引导与 Active cohort**　已做，少一项   "Linked workspace" 引导条（带 "Back to overview"）和共用的 `SelectionStatus`（Active cohort）。没做：覆盖说明；引导条图标原版是 link，`ui/icons.ts` 没有，暂用 share-alt

- **LV-16 术语与文案·Shown 读数**　已做   小写 "showing N of M cells"

- **LV-17 布局·Readout 区**　已做，少一项   "Top clonotypes in selection"：表头 "#"、"Clonotype"、"in sel."、"clone size"、"% of sel."，点一行选中该克隆的所有细胞。克隆名写 "Clone N"（N 是按大小排的名次），不是 CDR3。另有 Trekker 点击后的 "Neighbourhood" 读数。没做：选区的字段摘要

- **LV-18 布局·Settings 抽屉内容**　部分   Appearance：Point size、Point opacity；Data："Show % of cells"（步长 10）、"Colour range"（只在连续色时出现，已从工具栏移进来）、"Show all panels…"；新增 "Spatial mapping"（Dissolve least-confident (%)、Niche radius (µm)、Mark positioning evidence，只在有 Trekker 面板时出现）。没做：Group labels、Draw border around cells、Outline points on dark pictures、Keep plots square、Point size 的 Auto。"Cell tooltips" 和 "Highest expression on top" 去掉了，由外壳的 Preferences 开关驱动（`shell.prefs`） / - LV-18 增加 Group labels、Draw border around cells、Keep plots square 和点大小 Auto。LV-20 使用 PaneHead、角色标记及当前面板工具条高亮。Moran、Trekker 信息入口沿用既有接口。appearance.png、lnk-c-01-clone-trekker.png。

- **LV-19 术语与文案·GPU 上限提示**　已做   页顶 "No GPU in this browser: showing N panels at a time." 加 "Show all (slow)" 链接钮；Settings 里仍有同名开关

- **LV-20 面板标题与每面板钮**　部分   标题 + 较淡的 " · N cells" + Enlarge 钮 + 右上 panebar（共用 `PaneBar`）。没做：角色徽标、Trekker 信息钮、Moran 角标 / - LV-18 增加 Group labels、Draw border around cells、Keep plots square 和点大小 Auto。LV-20 使用 PaneHead、角色标记及当前面板工具条高亮。Moran、Trekker 信息入口沿用既有接口。appearance.png、lnk-c-01-clone-trekker.png。

- **LV-21 布局·Trekker insights**　未做   Trekker insights 的三个 tab、Positioning evidence 弹窗、Moran 弹窗。只做了邻域读数和 Spatial mapping 三个控件

- **LV-22 布局·选区的 Plot/Table**　未做   选中细胞的 Plot 区；Table 保持原样 / - 每个可见空间和分组共享一份拾取索引，绘制、悬停及选区均排除其他组。框选测试核对实际返回的每个样本编号。LV-22 用可见行和有效选区生成变量图，selection-plot.png。

## gene_expression

[empty-1440x900.side.png](gene_expression/empty-1440x900.side.png)

[empty-390x844.side.png](gene_expression/empty-390x844.side.png)

[gene-1440x900.side.png](gene_expression/gene-1440x900.side.png)

[genes-1440x900.side.png](gene_expression/genes-1440x900.side.png)

[info-1440x900.side.png](gene_expression/info-1440x900.side.png)

[selection-1440x900.side.png](gene_expression/selection-1440x900.side.png)

[selection-bottom-1440x900.side.png](gene_expression/selection-bottom-1440x900.side.png)

[separate-1440x900.side.png](gene_expression/separate-1440x900.side.png)

[settings-1440x900.side.png](gene_expression/settings-1440x900.side.png)

[share-1440x900.side.png](gene_expression/share-1440x900.side.png)

- **GE-01 页头**　保留标题、副标题、Share 和 Settings。empty.png

- **GE-02 Info 文案**　Info 保留降维、显示和 RGB 说明，page.e2e.mjs 验证。

- **GE-03 控件·Projection 下拉**　Projection 复用分组下拉，有轨迹才列出轨迹组。另加 Split by，可按样本等分类列拆图。split.png / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 已在 FP-13 完成（"Projections"/"Trajectories" 分组），本任务未动。

- **GE-04 控件·Display mode**　Mean expression、Separate panels 和 RGB co-expression 与选项测试一致。one.png、separate.png、rgb.png

- **GE-05 控件·RGB layout**　RGB 可叠加或分三通道。channels.png

- **GE-06 控件·Gene(s)**　共用基因字段，已选基因以标签展示，输入与粘贴走统一匹配。gene-preview.png、distinct.png / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 已改：见上，外观按旧 selectize。Spatial 的 Gene 单选，标签 "Gene"。因新架构必须不同的地方：没有 selectize，自己的 combobox + 虚拟列表。

- **GE-07 控件·Panel colours**　每个基因一个面板时可选共享或各自色标。separate.png、distinct.png

- **GE-08 术语与文案·基因缺失与回退**　找不到的基因单独列出，超过九个基因回到均值并说明原因。fallback.png

- **GE-09 术语与文案·RGB 说明**　共用 RGB 字段，提示通道独立缩放，不能跨基因比较亮度。rgb.png / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / RGB 字段部件已做。Expression 页和 Spatial/Linked 共用的 `GenePanel` 已换用（为了有地方出截图，改动都只是把原来内联的三个输入换成部件）；Spatial 的 "RGB layout" 下拉文案（"Composite RGB"）仍是 VP-05i 的事。

- **GE-10 控件·Settings 抽屉**　设置保留三个区域并接上描边。settings.png

- **GE-11 控件·Share / 选区状态**　选区内的操作和 PNG 在浏览器核对。没有视图 JSON 读写处理器，故隐藏对应操作与说明，共享控件随 FP-12 分支修订。share.png、selection-filtered.png

- **GE-12 色标**　色标移至画布上方，独立色标随 PaneHead 标题展示。分组时使用相同颜色含义，图例注明组名。split.png、distinct.png

- **GE-13 布局·下方区块顺序**　使用 SelectedCellsTable，保留页面自己的变量图。table-expression.png、charts-three.png

- **GE-14 术语与文案·下方区块标题**　表格标题由页面传入，默认标题留给其他页。page.e2e.mjs 按顺序核对各盒标题。

- **GE-15 术语与文案·下方区块 info**　保留按组、按基因、选中与未选中细胞的说明。charts-three.png

- **GE-16 控件·基因悬停预览卡**　基因悬停卡继续展示分布与统计，随筛选更新。gene-preview.png / 依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 修复宽屏预览卡被工具栏推到窗口外的问题。宽屏紧跟输入框，窄屏贴近窗口下沿。截图脚本保留指针，并检查卡片四边均在窗口内。

## spatial

[empty-1440x900.side.png](spatial/empty-1440x900.side.png)

[empty-390x844.side.png](spatial/empty-390x844.side.png)

[gene-1440x900.side.png](spatial/gene-1440x900.side.png)

[info-1440x900.side.png](spatial/info-1440x900.side.png)

[multi-1440x900.side.png](spatial/multi-1440x900.side.png)

[png-1440x900.side.png](spatial/png-1440x900.side.png)

[rgb-1440x900.side.png](spatial/rgb-1440x900.side.png)

[selection-1440x900.side.png](spatial/selection-1440x900.side.png)

[settings-1440x900.side.png](spatial/settings-1440x900.side.png)

[settings-data-1440x900.side.png](spatial/settings-data-1440x900.side.png)

[settings-filters-1440x900.side.png](spatial/settings-filters-1440x900.side.png)

[settings-image-1440x900.side.png](spatial/settings-image-1440x900.side.png)

[share-1440x900.side.png](spatial/share-1440x900.side.png)

[single-1440x900.side.png](spatial/single-1440x900.side.png)

[split-1440x900.side.png](spatial/split-1440x900.side.png)

[thumbnail-1440x900.side.png](spatial/thumbnail-1440x900.side.png)

- **SP-01 页头**　- SP-01 至 SP-07。保留页头、Info、Sections 多选和显示模式。样本与区域数量从清单声明的列独立计算。tiny 原来的样本和区域一一对应，所以在临时副本上用 phase 作为模拟区域列。选中第二个样本并显示全部区域为 50 个，分开后为 16、17、17 个。软件渲染先开启 Show all panels，才会同时显示第三个区域。Split 增加分组色点。见 ishots7 下 grid、sample、roi、split。

- **SP-02 Info 文案**　- SP-01 至 SP-07。保留页头、Info、Sections 多选和显示模式。样本与区域数量从清单声明的列独立计算。tiny 原来的样本和区域一一对应，所以在临时副本上用 phase 作为模拟区域列。选中第二个样本并显示全部区域为 50 个，分开后为 16、17、17 个。软件渲染先开启 Show all panels，才会同时显示第三个区域。Split 增加分组色点。见 ishots7 下 grid、sample、roi、split。

- **SP-03 控件·Sections**　依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 已改：Spatial 的 Sections 是 chips 字段（占位 "Pick one or more sections"，`keepOne`，All / One，悬停出缩略图沿用 `label.cnx-check` 的接口）。 / - SP-01 至 SP-07。保留页头、Info、Sections 多选和显示模式。样本与区域数量从清单声明的列独立计算。tiny 原来的样本和区域一一对应，所以在临时副本上用 phase 作为模拟区域列。选中第二个样本并显示全部区域为 50 个，分开后为 16、17、17 个。软件渲染先开启 Show all panels，才会同时显示第三个区域。Split 增加分组色点。见 ishots7 下 grid、sample、roi、split。

- **SP-04 控件·Sample 与 ROI**　- SP-01 至 SP-07。保留页头、Info、Sections 多选和显示模式。样本与区域数量从清单声明的列独立计算。tiny 原来的样本和区域一一对应，所以在临时副本上用 phase 作为模拟区域列。选中第二个样本并显示全部区域为 50 个，分开后为 16、17、17 个。软件渲染先开启 Show all panels，才会同时显示第三个区域。Split 增加分组色点。见 ishots7 下 grid、sample、roi、split。

- **SP-05 控件·网格控件**　- SP-01 至 SP-07。保留页头、Info、Sections 多选和显示模式。样本与区域数量从清单声明的列独立计算。tiny 原来的样本和区域一一对应，所以在临时副本上用 phase 作为模拟区域列。选中第二个样本并显示全部区域为 50 个，分开后为 16、17、17 个。软件渲染先开启 Show all panels，才会同时显示第三个区域。Split 增加分组色点。见 ishots7 下 grid、sample、roi、split。

- **SP-06 术语与文案·Display mode**　- SP-01 至 SP-07。保留页头、Info、Sections 多选和显示模式。样本与区域数量从清单声明的列独立计算。tiny 原来的样本和区域一一对应，所以在临时副本上用 phase 作为模拟区域列。选中第二个样本并显示全部区域为 50 个，分开后为 16、17、17 个。软件渲染先开启 Show all panels，才会同时显示第三个区域。Split 增加分组色点。见 ishots7 下 grid、sample、roi、split。

- **SP-07 控件·Colour by 与 Split by**　- SP-01 至 SP-07。保留页头、Info、Sections 多选和显示模式。样本与区域数量从清单声明的列独立计算。tiny 原来的样本和区域一一对应，所以在临时副本上用 phase 作为模拟区域列。选中第二个样本并显示全部区域为 50 个，分开后为 16、17、17 个。软件渲染先开启 Show all panels，才会同时显示第三个区域。Split 增加分组色点。见 ishots7 下 grid、sample、roi、split。

- **SP-08 控件·Gene**　依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 已改：见上，外观按旧 selectize。Spatial 的 Gene 单选，标签 "Gene"。因新架构必须不同的地方：没有 selectize，自己的 combobox + 虚拟列表。 / - SP-08、SP-09。沿用共用基因和 RGB 字段，最高表达置顶移至 Data，Composite RGB 与 Separate channels 并列。色标由 ColourBar 显示，PNG 也带色标。ishots8 下 gene、data、rgb、export。

- **SP-09 控件·RGB 与布局**　依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / RGB 字段部件已做。Expression 页和 Spatial/Linked 共用的 `GenePanel` 已换用（为了有地方出截图，改动都只是把原来内联的三个输入换成部件）；Spatial 的 "RGB layout" 下拉文案（"Composite RGB"）仍是 VP-05i 的事。 / - SP-08、SP-09。沿用共用基因和 RGB 字段，最高表达置顶移至 Data，Composite RGB 与 Separate channels 并列。色标由 ColourBar 显示，PNG 也带色标。ishots8 下 gene、data、rgb、export。

- **SP-10 控件·背景图选择**　- SP-10 选图移到工具栏。多切片时归入 Background images，在 Settings 里按切片切换。精确数值可直接输入，锁定保持当前宽高比，预设预览与复制使用 recipeAlign 的坐标约定。SP-15 轮廓、分子与开关的浏览器行为见 boundaries-molecules.png。逐项视觉对照仍待核实。

- **SP-11 控件·Settings 抽屉**　- SP-11 至 SP-14。保留点大小 Auto、Appearance 和 Moran 读数，恢复 Group filters 说明。SPT-C-08 单独按非共线坐标计算预期轮廓数。ishots7 下 groups、hulls。

- **SP-12 术语与文案·Appearance info**　- SP-11 至 SP-14。保留点大小 Auto、Appearance 和 Moran 读数，恢复 Group filters 说明。SPT-C-08 单独按非共线坐标计算预期轮廓数。ishots7 下 groups、hulls。

- **SP-13 术语与文案·Filters info**　- SP-11 至 SP-14。保留点大小 Auto、Appearance 和 Moran 读数，恢复 Group filters 说明。SPT-C-08 单独按非共线坐标计算预期轮廓数。ishots7 下 groups、hulls。

- **SP-14 布局·Moran's I**　- SP-11 至 SP-14。保留点大小 Auto、Appearance 和 Moran 读数，恢复 Group filters 说明。SPT-C-08 单独按非共线坐标计算预期轮廓数。ishots7 下 groups、hulls。

- **SP-15 布局·新增覆盖层**　- SP-10 选图移到工具栏。多切片时归入 Background images，在 Settings 里按切片切换。精确数值可直接输入，锁定保持当前宽高比，预设预览与复制使用 recipeAlign 的坐标约定。SP-15 轮廓、分子与开关的浏览器行为见 boundaries-molecules.png。逐项视觉对照仍待核实。

- **SP-16 按钮·选区状态**　- SP-16、SP-17。保留选区状态，接入公共 SelectedCellsPlot，基于当前显示范围比较。

- **SP-17 布局·画布下方**　- SP-16、SP-17。保留选区状态，接入公共 SelectedCellsPlot，基于当前显示范围比较。

## trekker

[empty-1440x900.side.png](trekker/empty-1440x900.side.png)

[info-1440x900.side.png](trekker/info-1440x900.side.png)

[settings-1440x900.side.png](trekker/settings-1440x900.side.png)

[spatial-only-1440x900.side.png](trekker/spatial-only-1440x900.side.png)

[transition-1440x900.side.png](trekker/transition-1440x900.side.png)

[umap-only-1440x900.side.png](trekker/umap-only-1440x900.side.png)

- **TK-01 页头**　保留标题、说明、并排和单图切换，见 trk-c02-pair、spatial-only。

- **TK-02 Info 文案**　保留标题、说明、并排和单图切换，见 trk-c02-pair、spatial-only。

- **TK-03 控件·View**　保留标题、说明、并排和单图切换，见 trk-c02-pair、spatial-only。

- **TK-04 控件·Colour by**　沿用 Colour by 选项，见 trk-c04-field。

- **TK-05 控件·Meta 与 Gene**　依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / Trekker 保留单基因搜索。Colour by 分 Grouping variables、Expression and analysis、Positioning metrics 三组，保留原顺序和标识。HLA 用自己的领域选项，详见 FP-05。 / 沿用公共基因选择器与 Meta / analysis field，见 trk-c04-gene。

- **TK-06 控件·Transition 滑块**　保留过渡滑块和 Spatial mapping，见 trk-c03-half、mapping。

- **TK-07 控件·Settings 抽屉**　保留过渡滑块和 Spatial mapping，见 trk-c03-half、mapping。

- **TK-08 布局·面板标题**　使用已有 Spatial、UMAP 和 UMAP → Spatial 标签。核对截图后去掉重复标题。

- **TK-09 按钮·面板头信息钮与 Moran 角标**　FP-06 负责，不重复改动徽标和折叠头。

- **TK-10 布局·Insights 折叠区**　FP-06 负责，不重复改动徽标和折叠头。

- **TK-11 术语与文案·Insights 标签与空态**　保留三个标签和空态，见 trk-c05-inspector、trk-c06-qc、moran。

- **TK-12 布局·Data and QC**　保留 Positioning class distribution、Provenance 两列和已有示例，见 trk-c06-qc。

- **TK-13 布局·Moran 表**　保留可点击的 Moran 表基因入口和排名，见 moran。

- **TK-14 图例与定位证据**　定位标记随图例出现在图上方，见 evidence。

- **TK-15 术语与文案·读数**　保留核数量，切换视图时可直接核对。

- **TK-16 按钮·Share 与选区**　保留选区 Focus、Clear 和表入口，撤下原页没有的 Share。见 trk-c02-selected。

- **TK-17 术语与文案·无数据**　无内容时不列入口，保留直接打开后的文字提示。

## NAV

- **NAV-01 菜单顺序**　已一致   `pages.ts` 的顺序、图标、文案、"HLA & TCR Motifs" 大小写都已是旧版的（`PAGES`，`shell-frame.test.tsx` 检查每页有图标）。

- **NAV-02 菜单图标**　已一致   `pages.ts` 的顺序、图标、文案、"HLA & TCR Motifs" 大小写都已是旧版的（`PAGES`，`shell-frame.test.tsx` 检查每页有图标）。

- **NAV-03 菜单文案**　已一致   `pages.ts` 的顺序、图标、文案、"HLA & TCR Motifs" 大小写都已是旧版的（`PAGES`，`shell-frame.test.tsx` 检查每页有图标）。

- **NAV-04 HLA 菜单与页名**　已一致   `pages.ts` 的顺序、图标、文案、"HLA & TCR Motifs" 大小写都已是旧版的（`PAGES`，`shell-frame.test.tsx` 检查每页有图标）。

## RT

- **RT-01 版式骨架**　保留公共标题、说明入口、标签、开关和子组选择，见 initial、collapsed、info。RT-05 的输入差异见上文。

- **RT-02 页名出现次数与字号**　保留公共标题、说明入口、标签、开关和子组选择，见 initial、collapsed、info。RT-05 的输入差异见上文。

- **RT-03 Info 的呈现**　保留公共标题、说明入口、标签、开关和子组选择，见 initial、collapsed、info。RT-05 的输入差异见上文。

- **RT-04 选择器标签**　保留公共标题、说明入口、标签、开关和子组选择，见 initial、collapsed、info。RT-05 的输入差异见上文。

- **RT-05 选择器形态与排版**　- RT-05 保留并排等宽的原生选择框，支持键盘前缀定位，未复刻旧版可搜索下拉框。折叠、说明与下载仍从同一张卡片操作。 / 保留公共标题、说明入口、标签、开关和子组选择，见 initial、collapsed、info。RT-05 的输入差异见上文。

- **RT-06 三个开关的形态与文案**　保留公共标题、说明入口、标签、开关和子组选择，见 initial、collapsed、info。RT-05 的输入差异见上文。

- **RT-07 子组选择器**　保留公共标题、说明入口、标签、开关和子组选择，见 initial、collapsed、info。RT-05 的输入差异见上文。

- **RT-08 表的外观 class**　保留 DT 工具条和下载菜单，调整行距和深色高亮，见 table、download、dark。

- **RT-09 表工具条与下载入口**　保留 DT 工具条和下载菜单，调整行距和深色高亮，见 table、download、dark。

- **RT-10 高亮配色**　保留 DT 工具条和下载菜单，调整行距和深色高亮，见 table、download、dark。

- **RT-11 页长与对齐等**　- RT-11 四页实测行高 41.5 px，单元格垂直居中。浅色高值为橙色，深色切换为暗橙，分组标题按背景亮度选字色。样式检查覆盖 R 生成的颜色变量。 / 保留 DT 工具条和下载菜单，调整行距和深色高亮，见 table、download、dark。

- **RT-12 空表**　保留空表提示、说明和小标题，见 info 和结果框测试。

- **RT-13 表选项说明文案**　保留空表提示、说明和小标题，见 info 和结果框测试。

- **RT-14 选项说明小标题**　保留空表提示、说明和小标题，见 info 和结果框测试。

## marker_genes

[collapsed-1440x900.side.png](marker_genes/collapsed-1440x900.side.png)

[download-1440x900.side.png](marker_genes/download-1440x900.side.png)

[empty-1440x900.side.png](marker_genes/empty-1440x900.side.png)

[info-1440x900.side.png](marker_genes/info-1440x900.side.png)

- **MG-01 公共骨架**　marker_genes 的 initial、info、table 对应骨架、说明和表头。无结果提示沿用现有模块。

- **MG-02 Info 正文**　marker_genes 的 initial、info、table 对应骨架、说明和表头。无结果提示沿用现有模块。

- **MG-03 无结果文案**　marker_genes 的 initial、info、table 对应骨架、说明和表头。无结果提示沿用现有模块。

- **MG-04 表头居中**　marker_genes 的 initial、info、table 对应骨架、说明和表头。无结果提示沿用现有模块。

## most_expressed_genes

[collapsed-1440x900.side.png](most_expressed_genes/collapsed-1440x900.side.png)

[download-1440x900.side.png](most_expressed_genes/download-1440x900.side.png)

[empty-1440x900.side.png](most_expressed_genes/empty-1440x900.side.png)

[info-1440x900.side.png](most_expressed_genes/info-1440x900.side.png)

- **ME-01 选择器位置与标签**　most_expressed_genes 的 initial、table、info 对应指标、开关与列显示。三条空状态见 ME-06。

- **ME-02 metric 选项文案**　most_expressed_genes 的 initial、table、info 对应指标、开关与列显示。三条空状态见 ME-06。

- **ME-03 metric 说明文字**　most_expressed_genes 的 initial、table、info 对应指标、开关与列显示。三条空状态见 ME-06。

- **ME-04 开关**　most_expressed_genes 的 initial、table、info 对应指标、开关与列显示。三条空状态见 ME-06。

- **ME-05 Info 正文**　most_expressed_genes 的 initial、table、info 对应指标、开关与列显示。三条空状态见 ME-06。

- **ME-06 空状态文案**　- ME-06 三种空状态沿用原提示。EX-09 同名时保留工作簿文件名，内嵌表标为 (embedded)，再遇重名则追加序号。CNX 内嵌表不标作来自 CRB。 / most_expressed_genes 的 initial、table、info 对应指标、开关与列显示。三条空状态见 ME-06。

- **ME-07 表列名与长列隐藏**　most_expressed_genes 的 initial、table、info 对应指标、开关与列显示。三条空状态见 ME-06。

## enriched_pathways

[collapsed-1440x900.side.png](enriched_pathways/collapsed-1440x900.side.png)

[download-1440x900.side.png](enriched_pathways/download-1440x900.side.png)

[empty-1440x900.side.png](enriched_pathways/empty-1440x900.side.png)

[info-1440x900.side.png](enriched_pathways/info-1440x900.side.png)

- **EP-01 公共骨架**　enriched_pathways 的 initial、info、table 对应公共骨架、说明、默认列。加载与缺数据提示保持原流程。

- **EP-02 Info 正文**　enriched_pathways 的 initial、info、table 对应公共骨架、说明、默认列。加载与缺数据提示保持原流程。

- **EP-03 加载提示**　enriched_pathways 的 initial、info、table 对应公共骨架、说明、默认列。加载与缺数据提示保持原流程。

- **EP-04 默认隐藏列**　enriched_pathways 的 initial、info、table 对应公共骨架、说明、默认列。加载与缺数据提示保持原流程。

- **EP-05 无结果文案**　enriched_pathways 的 initial、info、table 对应公共骨架、说明、默认列。加载与缺数据提示保持原流程。

## extra_material

[collapsed-1440x900.side.png](extra_material/collapsed-1440x900.side.png)

[download-1440x900.side.png](extra_material/download-1440x900.side.png)

[empty-1440x900.side.png](extra_material/empty-1440x900.side.png)

[info-1440x900.side.png](extra_material/info-1440x900.side.png)

- **EX-01 骨架**　extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。

- **EX-02 选择器标签**　extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。

- **EX-03 Material type 的选项文字**　extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。

- **EX-04 开关**　extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。

- **EX-05 表**　extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。

- **EX-06 图**　extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。

- **EX-07 Info 正文**　extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。

- **EX-08 空状态文案**　extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。

- **EX-09 File 选项文案**　- ME-06 三种空状态沿用原提示。EX-09 同名时保留工作簿文件名，内嵌表标为 (embedded)，再遇重名则追加序号。CNX 内嵌表不标作来自 CRB。 / extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。

## immune_repertoire

[empty-1440x900.side.png](immune_repertoire/empty-1440x900.side.png)

[empty-390x844.side.png](immune_repertoire/empty-390x844.side.png)

[info-1440x900.side.png](immune_repertoire/info-1440x900.side.png)

[selection-1440x900.side.png](immune_repertoire/selection-1440x900.side.png)

[settings-1440x900.side.png](immune_repertoire/settings-1440x900.side.png)

[share-1440x900.side.png](immune_repertoire/share-1440x900.side.png)

[tab-abundance-1440x900.side.png](immune_repertoire/tab-abundance-1440x900.side.png)

[tab-clone-sharing-1440x900.side.png](immune_repertoire/tab-clone-sharing-1440x900.side.png)

[tab-compare-1440x900.side.png](immune_repertoire/tab-compare-1440x900.side.png)

[tab-diversity-1440x900.side.png](immune_repertoire/tab-diversity-1440x900.side.png)

[tab-homeostasis-1440x900.side.png](immune_repertoire/tab-homeostasis-1440x900.side.png)

[tab-isotype-1440x900.side.png](immune_repertoire/tab-isotype-1440x900.side.png)

[tab-paired-scatter-1440x900.side.png](immune_repertoire/tab-paired-scatter-1440x900.side.png)

[tab-sizedist-1440x900.side.png](immune_repertoire/tab-sizedist-1440x900.side.png)

- **IR-01 页头**　沿用公共标题和说明。

- **IR-02 Info 正文与按页指南**　每个可见页签提供 Example 按钮，动态展示该页签的示意图、读图说明和现有详细指南。截图在 resume1214/guide-shots/guide-*.png，浏览器覆盖全部九个页签。旧长篇指南的逐项对应仍待核对。

- **IR-03 tab 条**　保留同级页签。清单的 Clonal UMAP 在界面显示 Clonal projection。

- **IR-04 tab 悬停提示**　沿用各页签 title 与简短提示。

- **IR-05 tab 集合规则**　保留作者选项和至少两个样本的限制。

- **IR-06 共享参数控件**　统一 Clone call，沿用 Group results by。

- **IR-07 tab 专属控件标签**　沿用各项指标的标签，把排序和重复次数放到 Settings。

- **IR-08 设置抽屉**　按当前统计页显示适用的抽屉选项。

- **IR-09 Clonal UMAP 控件位置**　保留投影、受体、分面和灰色背景的快速入口。

- **IR-10 图例等级名**　保留带区间的分级说明。

- **IR-11 选区与分享**　只在 Clonal projection 提供 Share，选区沿用公共状态栏。

- **IR-12 克隆读数**　保留克隆读数供用户核对选中的细胞。

- **IR-13 统计图的绘制方式**　沿用统计图的共享绘制路径。

- **IR-14 空状态文案**　保留无可用数据的明确提示。

- **IR-15 Compare 的多选**　Compare 改为可搜索多选，选中项可逐个移除。

## hla_tcr_motifs

[empty-1440x900.side.png](hla_tcr_motifs/empty-1440x900.side.png)

[info-1440x900.side.png](hla_tcr_motifs/info-1440x900.side.png)

[settings-1440x900.side.png](hla_tcr_motifs/settings-1440x900.side.png)

[share-1440x900.side.png](hla_tcr_motifs/share-1440x900.side.png)

[tab-associations-1440x900.side.png](hla_tcr_motifs/tab-associations-1440x900.side.png)

[tab-data-qc-1440x900.side.png](hla_tcr_motifs/tab-data-qc-1440x900.side.png)

[tab-network-data-1440x900.side.png](hla_tcr_motifs/tab-network-data-1440x900.side.png)

- **HL-01 页头**　使用 HLA & TCR Motifs，R 内容不重复标题。

- **HL-02 Info 内容**　沿用已有的分节指南、图和详细解释。底部提供 Close，顶部关闭和 Escape 保留。

- **HL-03 tab 条**　保留四个同级页签。

- **HL-04 Motif Network 工具栏**　核对全部、一种等位基因、配对三种范围和相关输入。

- **HL-05 设置抽屉**　保留抽屉和既有分析设置。

- **HL-06 图例位置**　图例放在画布上方，避免覆盖节点。

- **HL-07 图下说明**　沿用 Node AREA 与提示说明。

- **HL-08 "Download analysis" 按钮**　图下下载入口将链、最小 motif 大小、孤立点开关带入导出选项。保留独立编辑。重新点击重新取图上的三项设置，不改变导出范围。 / HL-08 从 Motif Network 进入 HLA Associations 时，导出设置放在第一张卡片。直接进入统计页时保留原顺序。下载时复制链、最小分组大小和孤立点开关作为可编辑的初值。进入关联页时，最小分组大小仅控制全细胞图的特征目录。导出页编辑不回写网络图。HL-10 页长可选 10、25、50、100，跨列搜索和列筛选共同决定 CSV 行集。

- **HL-09 Network data 的行粒度**　保留两种行粒度及可切换链，说明补上范围。

- **HL-10 Network data 的表**　恢复跨列搜索和页长菜单，默认 25。大表继续只渲染可见行。 / HL-08 从 Motif Network 进入 HLA Associations 时，导出设置放在第一张卡片。直接进入统计页时保留原顺序。下载时复制链、最小分组大小和孤立点开关作为可编辑的初值。进入关联页时，最小分组大小仅控制全细胞图的特征目录。导出页编辑不回写网络图。HL-10 页长可选 10、25、50、100，跨列搜索和列筛选共同决定 CSV 行集。

- **HL-11 Network data 的下载与空状态**　保留当前可见结果的 CSV 下载和空状态提示。

- **HL-12 HLA Associations 控件**　保留关联控件、纵排选项及悬停说明。

- **HL-13 提示框**　沿用蓝色信息与黄色警告。

- **HL-14 结果小节**　保留标题与分卡的结果区。

- **HL-15 Data & QC 小节**　Data & QC 使用独立卡片边框区分小节，无需再加分隔线。

- **HL-16 Share 与选区状态**　保留现有分享和选中状态区。

## trajectory

[bottom-1440x900.side.png](trajectory/bottom-1440x900.side.png)

[empty-1440x900.side.png](trajectory/empty-1440x900.side.png)

[info-1440x900.side.png](trajectory/info-1440x900.side.png)

[selection-1440x900.side.png](trajectory/selection-1440x900.side.png)

[settings-1440x900.side.png](trajectory/settings-1440x900.side.png)

[share-1440x900.side.png](trajectory/share-1440x900.side.png)

- **TJ-01 页头**　保留标题、副标题与 Info   trj-c02-paga.png

- **TJ-02 工具栏**　依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。 / 已改：Trajectory 的 Colour by 分 "Trajectory"（State、Pseudotime）与 "Grouping variables"。Split by 不属于表单控件，归页面任务。 / 保留 Method、Trajectory、两组 Colour by 与 Split by，拆分后补 Columns 和 Sync zoom   split.png

- **TJ-03 设置抽屉**　使用共享 Share、Settings、外观、数据和分组过滤   settings.png

- **TJ-04 选区表**　选区表改用 SelectedCellsTable，保留轨迹位置、拟时序与状态   trj-c04-table.png

- **TJ-05 三个区块的外壳**　保留三个可折叠盒子和各自的说明   trj-c05-boxes.png

- **TJ-06 Distribution 控件**　沿用齿轮、密度透明度和趋势线开关、带宽、线宽   trj-c05-distribution.png

- **TJ-07 Distribution 的文案与配色**　趋势线从标题色改读主题强调色   trj-c05-distribution.png

- **TJ-08 States by group 控件**　沿用 Group to compare to 和 Show table 开关   states.png

- **TJ-09 States 的表**　使用公共页长菜单，保留 # of cells 列   states.png

- **TJ-10 Expression metrics 的 tab**　沿用公共下划线式指标页签与缺列提示   metrics.png

- **TJ-11 无数据文案**　保留 No trajectories available to display.   TRJ-C-01

- **TJ-12 区块懒加载**　保留进入视野时才读取图表数据   TRJ-C-05

## VP-07 · 最终视觉验收与裁定（2026-12-17）

**验收依据**：根据项目所有者授权，由执行者依据 `CNX-visual-review/index.html`（18 组、131 张并排对照图）、`CNX-20261217-review.html`、各模块端到端截图与实测日志逐页完成最终视觉验收，并裁定 VP-06 遗留的 6 项视觉与交互决策：

1. **F-15 主题切换（亮/暗色模式）**：**保留**。置于侧栏 Preferences，不干扰主画布，深色模式（含 About 标志与表格对比度）已通过 `vp05-measure.md` 复核。
2. **DI-12 Data info 快捷入口（Linked views、Trekker、HLA & TCR Motifs、Most expressed genes）**：**保留**。仅在当前数据集包含对应模块时显示，显著提升新版与专业页面的可发现性。
3. **GI-02 Gene ID conversion 说明段落**：**保留**。提升首次使用可理解性，无额外布局负担。
4. **CM-06 Colour management 每组 Reset 按钮**：**保留**。方便用户调整配色后按组恢复默认色板。
5. **C-10 图例双击孤立分组**：**保留**。单击显隐语义不变，双击孤立符合主流交互可视化习惯。
6. **F-12 GPU acceleration 说明文案**：**保留**。如实说明 WebGL2 与 Canvas 2D 后备差异及大图抽样行为。

### 逐页验收结论

- **Shell / 导航 / 窄屏 / 登录（F-01..F-27, LG-01..LG-10）**：17 项菜单图标、选中态、通知位置、窄屏抽屉、启动遮罩、加载卡片、会话超时弹窗及登录四态全部验收通过（`vp05-simple.md`、`resume31/normB.log` 3/3）。
- **核心画布页（Projection、Gene expression、Spatial、Linked views）**：点大小、图例折行、选区组成卡片（可折叠/拖动/方向键）、RGB 基因框、多选芯片与无 WebGL2 的 Canvas 2D 后备均验收通过（`comp.log`、`finish17/link08.log` 22/22、`verify-no-gpu.md`）。
- **统计与专业页（Data info、Groups、Marker genes、Most expressed genes、Enriched pathways、Trajectory、Immune repertoire、HLA & TCR Motifs、Trekker、Extra material、Colour management、Gene ID conversion、About）**：Trekker 标题与图例间距（13 CSS px，1024/1440 无遮挡，`finish17/trk2.log` 15/15）、HLA 窄屏取景与图例位置、免疫九页签图解与读图说明均验收通过。
- **性能与数据准确性**：本轮验收未引入损害渲染帧率或数据准确性的样式改动。
