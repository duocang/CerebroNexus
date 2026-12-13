# VP-05 Gene expression、结果表页、Extra material、登录（vp05-gene）

分支 `rebuild/vp05-gene-stats`。本文件写取舍、没做的、待截图清单、FP-07 完成情况和待跑清单。凡没在浏览器里跑过的都写"未测"。机器在这段时间不许开 Chrome、跑 e2e、起 Shiny 做测量，所以所有 e2e 都只写没跑，下面有清单。

## 做了什么

### 登录（LG-01 到 LG-10，FP-07 前半）

- `R/vapp_login.R`：`vapp_login_labels()` 把 shinymanager 的文案改成旧版的（"Sign in"、"Username"、"Password"、旧的错误句）。
- `inst/web/login/login.js`（旧 `auth.js` 的移植）：提交后按钮显示 "Signing in…"，`aria-busy`，不让二次提交，状态行 `#cnx-login-status`；登录后 "Opening workspace…" 过渡 `#cnx-login-handoff`。`login.css` 补了对应样式（变量都在文件头）。
- 一次性授权（SHL-106）：`R/vapp_login_grant.R`。链接里的 `?token=` 在服务端换成一次性票据（64 位十六进制，绑定该 token，120 秒，兑换一次，任何一次兑换尝试后都作废，过期的在下一次签发时清掉）。会话只有兑换到票据才启动；换用户、用户被删、超时、登出都会 `session$reload()`。`vapp_login_server()` 返回 `list(user, ready)`，`vapp_server()` 在 `ready` 之后才开始数据服务。
- 测试：`tests/testthat/test-v2-login-grant.R`（票据、token 解析、页面里票据的位置、文案、testServer 下的各种会话：无票据、别人的 token、只能兑换一次、用户变化/被删/超时/登出、未登录时不登出），`test-v2-module-login.R` 加了文案断言。WSL 里通过。
- 浏览器级锁定：`tests/e2e/login/login.e2e.mjs`（`prepare.R` 备好配置）：表单文案/颜色/46px，登录前数据 404，错误提示，忙碌状态，5 次错误后锁定并给 "Too many sign-in attempts. Try again in N s."（正确密码也不行），等 31 秒后能登录且数据只在 `/cnx-<32hex>/` 下，把抓到的 `?token=` 链接在第二个浏览器上下文里重放打不开数据。`npm run e2e:login`。**未跑。**
- `tests/e2e/projection/harness.mjs`：`serve()` 多了 `beforeStart(tmp, config)` 钩子。

### 三张结果表页和 Extra material（R 出的页）

- 骨架（`R/vapp_result_frame.R`、`R/vapp_result_ui.R`）：h1 → 工具栏框（两个选择器）→ 带标题的 box（折叠键、Info 钮）→ 开关行 → 子组选择器 → DT → 隐藏的下载链接。
- 开关换成与公共 `Switch` 同类名的 `div.cnx-switch`，文案逐字。表 class 回到 `stripe table-bordered table-condensed`，旧的配色，空表无提示。
- 表工具条 "Column visibility" + "Download"（CSV / Excel）。表在服务器分页，所以菜单项靠自定义 `action` 去点隐藏的 Shiny 下载链接（DT 的 collection 里嵌按钮必须带 `extend`，所以用 `extend = "csv"/"excel"`）。
- 各页 Info 逐字取自旧版。只改了两处错字：Marker genes 的 "different tests" 后少一个句号，Enriched pathways 的 GSVA 链接里多一个逗号。
- Most expressed genes：选择器位置、metric 标签 "Stored expression score (pct)"、说明与公式（"Mean Expression = Σ(counts) / (Total cells in group)"）。表自己声明 `metric`（新架构），所以已知的三种 metric 有各自的说明，未知的用旧版那句。
- Extra material：标题、四个带冒号的标签、三个开关、Info 与空状态文案、plotly 工具条与旧版一致。
- TS 侧：`stats/rpage/fold.ts`（box 折叠，点击由 `RPage` 的宿主接管）、`downloads.ts`（探针读下载链接；隐藏的链接算"表所在的部分显示时就有"）、`read.ts` 多读 `downloadMenu`。
- 测试：`test-v2-result-frame.R`（新）、各 `test-v2-compute-*`、`test-v2-module-extra.R` 随新文案改，WSL 里通过；vitest `stats-rpage-fold`、`stats-rpage`。e2e `tests/e2e/stats/rpages.e2e.mjs` 已按新结构改（下载走 "Download" 菜单，Info 走对话框，metric 标签），**未跑**。

### Gene expression 页（GE-01 到 GE-15）

- 页头：`PageHeader`（h1、副标题、Info 弹窗逐字"Dimensional reduction"）、`SettingsButton`。
- 工具栏顺序：Projection（去掉 `(nD)`）→ Display mode（Mean expression / Separate panels / RGB co-expression 一个下拉）→ Gene(s)（字段 + 芯片，列表改成字段下的弹出层，焦点在字段内才显示）或 RGB 三个通道（一个组合字段，色点，占位 "gene"，旧的说明句）→ RGB layout（Composite RGB / Separate channels）→ Panel colours（Shared scale / Distinct colours，仅 Separate panels 且至少 2 个基因）。
- 句子：缺失基因 "Not found in this data set:" + 加粗基因名；退回均值 "Showing mean expression: Separate panels supports 2–9 genes in a 2D projection."。
- Settings 抽屉：Appearance（Point size、Point opacity、Keep plots square）、Data（Highest expression on top、Show % of cells）、Group filters；每区有 info，文字逐字。`Show % of cells` 进了 `CellTools` 的 mask 和渲染器的 `share`，所以状态行、选区、图表都按画出来的细胞算。
- 选区状态改用公共 `SelectionStatus`（Active cohort / Focus / Clear / Table）；`focusSelection()` 新增（2D）。
- 工具改成公共 `PaneBar`（图标钮，名称在 aria-label）。
- 下方区块顺序：Details of selected cells、Plot of selected cells、Expression levels in selected cells、by group（下拉 "Select a group to show expression by:"）、by gene；公共 `Box`，三条 info 逐字。
- Preferences 的 "Highest expression on top"（`shell.prefs.highestOnTop`）进入页面，页内开关可以再改（改了不会被偏好覆盖，直到偏好再变）。
- `projection/filters.tsx` 只加了可选的 `title/info/infoTitle` 三个 props（其他页行为不变）；`geneselector.tsx` 加了可选的 `compact`（其他页不变）。这两个文件 vp05-frame 也可能在改，合并时注意。

### FP-07（EXP-025 与 RGB 小提琴）

- EXP-025：Plot of selected cells。有选区时出现，下拉 "Variable to compare:" 列所有元数据列；分类列给选中细胞在各 level 的计数条形图（颜色同 level 的颜色，受过滤和 Show % 影响），数值列给选中对其余的小提琴（轴标题为列名）。算法在 `expression/variable.ts`，调度在 `summarysession.ts` 的 `variable` 一份（选区或过滤变了才重做，基因变了不重做）。探针 `charts()` 多一个 id `by_variable`，`controls().variableColumn`。
- RGB 模式下"选中对其余"的小提琴用通道色：`violinOne` 在序列带通道色时两个 level 都用通道色（与旧版 `plotExpressionSummary(fill = item$color)` 相同），本分支补了单元测试锁住（`expression-summary.test.ts`）。注意：两个小提琴同色，靠横轴的 "selected"/"not selected" 区分，和旧版一样。
- 测试：`expression-summary.test.ts`（新）、`expression-cells.test.ts`（by_variable、显示模式、回退句、Show % 与点大小/不透明度）。e2e `tests/e2e/expression/page.e2e.mjs`（新，已加进 `npm run e2e:expression`）和 `helpers.mjs` 的改动（`check()` 把旧的复选框说法映射到下拉和抽屉开关、`displayMode()`、`showGeneList()`）。**未跑。**

## 取舍

- 无 Bootstrap/selectize：R 页的选择器是原生 `<select>`，开关是 CSS 画的；Gene(s) 是自己的芯片 + 弹出层，没有 `create=TRUE` 的即时建项。
- R 页的下载菜单靠隐藏链接，不是 DT 的客户端导出（表在服务器分页）。
- 其他页共用的 `GeneSelector`、`Filters` 只加可选参数。
- 登录标题里保留 `config$name`（旧版写死 CerebroNexus）。
- Info 里的 `dataset` / `data set` 用词按旧版原样，没统一。

## 没做

- Gene expression：Share 钮和对话框（等 vp05-frame 的导出；`ShareButton/ShareDialog` 已在 `@cnx/ui`，但 PNG 与 View JSON 的处理函数在 Projection 页里）。
- Projection 下拉的 "Projections"/"Trajectories" 分组（本页没有轨迹；公共 `Select` 不支持分组）。
- "Draw border around cells"（渲染器没有描边）。
- "Split by" 面板拆分（旧版有 `viewerSplitBy`，新版整页没有）。
- RGB 三个通道没有下拉检索；失焦才生效。
- Details of selected cells 里的两个开关（Automatically format numbers / Highlight values with colours）和 DT 外观：属 C-28，在 vp05-frame 的 `TableView`/`SelectionTable` 里。我只给它套了 Box 和 Info。
- GE-12 色标（C-13、C-14）、GE-16 预览卡外观没动。
- 警告图标用字符 ⚠，公共图标集里没有 triangle-exclamation。
- R 页：深色主题下高亮渐变从白起，没验证；`toWebGL` 取决于 Preferences 的 GPU 开关，没接。
- 轨迹页等其他页的"Plot of selected cells"没碰（在 Projection / Linked views 那边，LNK-046）。`variable.ts` 是页内的，将来可提到公共处。

## 待截图清单（有机器后）

1. 登录：初始、错误提示、忙碌状态、"Opening workspace…" 过渡、锁定提示、矮屏。
2. Marker genes、Most expressed genes（stored 与 mean 两种）、Enriched pathways、Extra material（表与图）：整页，box 折叠后，Info 弹窗，"Download" 菜单打开，深色主题。
3. Gene expression：空页，单基因，Separate panels（含 Distinct colours），RGB（Composite 与 Separate），缺失基因提示，回退提示，Gene(s) 弹出层，Settings 抽屉三区，选区后的下方各盒（含 Plot of selected cells 的分类与数值两种），Info 弹窗，深色主题。
4. 窄屏（工具栏换行）。

## 待跑清单

- `npm run e2e:login`（约 1 分钟，含 31 秒等待）。
- `npm run e2e:expression`（`expression.e2e.mjs`、`cells.e2e.mjs`、新的 `page.e2e.mjs`）。
- `node --test ../tests/e2e/stats/rpages.e2e.mjs ../tests/e2e/stats/misc.e2e.mjs`（R 页）。
- `npm run e2e:expression:reference`（旧版数值对照；`check()` 与基因弹出层的改动影响它）。
- Gene expression 在真实 GPU 上的 Show % of cells、Keep plots square 的画面（未测）。

## 给 vp05-frame 与主线

- vp05-frame：R 页的 Info 钮依赖委托钩子与 `cnx-icon-*` 精灵（已在 c99fbd53a 里注入）；R 页折叠钩子在 `stats/rpage/fold.ts`，不在 shell 里。`tests/e2e/projection/harness.mjs` 的 `useTool` 现在先找 `aria-label`，再找文字。`SelectionStatus` 在本页的 Table 钮是 children。
- 主线：轨迹要不要进 Projection 下拉；Share 的 PNG 要不要给 Gene expression；e2e 的 "Highest expression on top" 改为开抽屉点开关。
