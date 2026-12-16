# 行为契约清单（S-16）

规格第 11 节：端到端测试（Playwright）只测行为契约，观察点只来自只读的调试接口 `window.__cnxProbe`（Builder 是 `window.__bldProbe`）。本文是这些契约的清单，供 P-04、G-08、SP-08、L-06、T-05、B-22 写测试用。

- 契约写的是"用户做什么、能观察到什么"，不涉及旧实现的内部结构（旧的 ready 事件、渲染序号、占位帧、服务器端的帧协议一概不出现）。
- 一条契约一个编号，不复用、不改号。测试文件名里带编号。
- 本文是**清单**，不是设计：probe 的字段名是暂定的（第 0.2 节），W-13 定稿时以契约需要的量为准，缺的量列在第 5 节。

---

## 0. 约定

### 0.1 写法

| 项 | 含义 |
|---|---|
| 前置 | 测试开始前的状态。数据集用代号：**A**、**B** 是两个不同的固定小样本数据集（F-23；细胞数、列名、level 都不同）；**G** 是多 section 的流式网格数据集（日常回归用 `eae`，见 `datasets.md`）；**S** 是单 section 空间数据集（`xenium-prime`）；**T** 是带 TCR 和轨迹的数据集（`tcell`）；**K** 是带 Trekker 的小夹具 |
| 参考值 | 期望值只从数值参考取（`tests/reference/<数据集>.json`，S-08）：细胞数、每列每个 level 的细胞数、坐标校验和、固定基因在固定细胞上的表达值、section 的细胞数。测试里不得用"被测代码算出的值"当期望 |
| 等待 | "稳定"指：每个面板 `loaded` 为真，`requests` 里没有未完成的项。契约里的毫秒数是操作之间的间隔，不是等待上限 |
| 无请求 | 指 `probe.requests` 的长度在操作前后不变（HTTP 取数和 `cnx_derive` 都算请求） |
| 面板的"点数" | `panels[i].nPoints` 是该面板里的点的个数（不受显示比例、隐藏影响）；`panels[i].nVisible` 是此刻画出来的点数（扣掉隐藏的 level、被过滤的细胞、显示比例之外的细胞） |

### 0.2 `window.__cnxProbe`（契约用到的形状）

规格第 11 节列出的只有：每个面板的点数、数据集指纹、选中的行号、图例条目、已发出的请求列表。契约需要更多量。下表标"规格"的是规格已列的，标"补"的是本文要求 W-13 增加的（汇总在第 5 节）。全部只读，不暴露可写的东西。

| 路径 | 内容 | 来源 |
|---|---|---|
| `dataset.fingerprint` | 当前数据集的指纹 | 规格 |
| `page` | 当前页面名 | 补 |
| `panels[]` | 每个面板一项 | 规格（点数）、其余补 |
| `panels[i].id`、`.space` | 面板编号；它显示的空间（`proj:<名>`、`section:<编号>`、`traj:<方法>/<名>`、`clonal`、`trekker:space`、`trekker:umap`） | 补 |
| `panels[i].loaded` | 该面板需要的资源是否都已到手并画出 | 补 |
| `panels[i].state` | `loading`、`ready`、`empty`、`error` 之一；`empty` 时附原因文字 | 补 |
| `panels[i].nPoints`、`.nVisible`、`.nSelected` | 点数；此刻画出的点数；其中被选中的点数 | 规格（nPoints）、其余补 |
| `panels[i].drawCount` | 该面板累计重画的次数（只增不减） | 补 |
| `panels[i].colorBy` | `{kind: "category"｜"number"｜"gene"｜"rgb"｜"none", column?, genes?}` | 补 |
| `panels[i].color` | `{ramp, range: [min, max], clip}`（连续着色）；`colorOf(rows)` 返回这些行实际画的颜色 | 补 |
| `panels[i].camera` | 可见范围 `{x0, x1, y0, y1}`；三维时另有 `rot` | 补 |
| `panels[i].coords(rows)` | 这些行在该面板里的坐标（不经渲染的"已上传坐标"） | 补 |
| `panels[i].drawOrder(k)` | 绘制顺序的前 k 个行号 | 补 |
| `panels[i].image` | 底图 `{id, transform: {opacity, dx, dy, sx, sy, rot, flipX, flipY}}` | 补 |
| `panels[i].overlays` | `{hulls: n, labels: n, outlines: n}` 等叠加层数量；Spatial 页是 `{boundaries, molecules}`，见第 7 节 SP-05 覆盖 | 补 |
| `legend[]` | 图例条目：`{label, color, count, hidden}`；连续着色时是色带 `{min, max}` | 规格（条目）、字段补 |
| `selection` | `{n, rows, visibleN, source}`：选区的细胞数、选中的行号（升序）、其中当前未被隐藏或过滤的个数、选区来自哪个面板 | 规格（rows）、其余补 |
| `selectionSummary` | 选区下的组成卡与读数：`{total, composition: [{level, count}], clonotypes: [...]}` | 补 |
| `table` | 选中细胞表：`{open, nRows, columns, loading, error}`；`columns` 里 `@cell` 是条码列。`names(rows)` 实现为另一个成员 `tableCells(rows)`（取表里某几行的每一列文字：`string[][]`，列顺序同 `columns`），因为探针成员返回的是纯数据（C-02 起） | 补（C-02） |
| `lastExport` | 最近一次导出（CSV、Excel、分享 JSON、PNG）的内容摘要：`{kind, nRows, names, json}`；PNG 是 `{kind: "png", file, width, height, legend: {title, items}｜null, note}`（C-04 增加，`legend` 和图上画的是同一份数据）；CSV 和 Excel 是 `{kind: "csv"｜"xlsx", file, url, nRows, columns}`（C-02 增加：页面只知道向 R 要了什么和 R 回的地址，**文件里的条码不在探针里，测试自己去取 `url`**，所以 CT-07 里"CSV 里的 names"是读下载的文件，不是读探针） | 补（PNG：C-04） |
| `filters` | `{hidden: {列: [level…]}, active: [过滤], pct}`；`active` 按加入顺序，一项是 `{kind: "categorical", column, levels: [label…]}` 或 `{kind: "numeric", column, min, max}`（`null` 为不设界）。C-01 把 `groups` 定为 `active` | 补（C-01） |
| `drawnRows(panel)` | 面板此刻画出的行号，升序（扣掉隐藏、过滤、显示比例）。P-04 增加，用于 PRJ-C-03 的"子集"和"刷新不变" | 补（P-04） |
| `summary()` | `{total, composition: [{level, count}]}`：选区的组成卡，只计可见的细胞。即上表的 `selectionSummary`，P-04 定名为 `summary` | 补（P-04） |
| `card()` | 细胞卡：`{stage: none｜hover｜pinned｜detail, row, title, values: {着色列: 取值}, details: {列: 值}｜null}`；`title` 是条码，名字取回前为 `null`；`details` 含 `Barcode`、投影坐标和每个元数据列。C-03 增加 | 补（C-03） |
| `controls` | 控件的当前值：`{gene, genes, rgb, layout, split, columns, …}` | 补 |
| `charts()` | 页面上统计图的数字（不是画出来的形状）：`[{id, kind: "bar"｜"violin", panels: [{title, categories, stats}], empty}]`；`stats` 的键：条形图 `mean`；小提琴 `n`、`mean`、`median`、`q1`、`q3`、`pct`（组内有值的细胞占百分之几），每项一个数，与 `categories` 同序。图还没做出来（不在视野里、没有基因）时没有这一项；没有细胞可画时 `empty` 是原因文字。G-06 增加 | 补（G-06） |
| `stats()` | 统计页（没有面板）显示的内容：纯数据，键由各页定，都有 `kind`（页名）和 `ready`（页面画完、数值稳定）；出错时有 `error`。各页的键见第 7 节的"ST 覆盖"。散点页返回 `{}` | 补（ST-01） |
| `statusLine` | 页面状态行 `{shown, total}` | 补 |
| `requests[]` | 已发出的请求：`{kind: "resource"｜"derive"｜"ws", url｜derive, t0, t1, status}` | 规格 |
| `errors[]` | 页面上显示的错误和控制台错误 | 补 |
| `connection` | `{ws: "open"｜"closed", reconnects}` | 补 |
| `gpu` | `{webgl2: bool, software: bool}` | 补 |

### 0.3 编号

| 前缀 | 范围 |
|---|---|
| `CT-` | 通用契约：审计报告第 7.2 节的 18 条（CT-01 至 CT-18）加后来补的（CT-19 起） |
| `PRJ-C-`、`EXP-C-`、`SPT-C-`、`LNK-C-`、`TRJ-C-`、`CLN-C-`、`TRK-C-` | 各散点页（Projection、Gene expression、Spatial、Linked views、Trajectory、免疫克隆投影、Trekker） |
| `BC-` | Builder 的流程契约（供 B-22） |

---

## 1. 通用契约（审计报告第 7.2 节的 18 条，改写）

旧实现里这 18 条是围绕"服务器推帧、浏览器认领"的竞态写的。新设计里视图状态只在浏览器，数据走 HTTP，迟到的响应只是往 `store` 填了一个键（规格第 8.3 节），所以条目的意思保留（最终状态正确、没有错数据画到屏幕上），观察点改成 probe 里的量。

### 1.1 切换与竞态（审计 1 至 6）

| 编号 | 前置 | 操作 | 可观察结果 | 审计原条 |
|---|---|---|---|---|
| CT-01 | Projection 页，数据集 A 已稳定 | 切到数据集 B；**100 毫秒内**改着色列（B 的另一个分组变量） | 稳定后：`dataset.fingerprint` = B 的指纹；`legend` 的 label 集合 = B 该列的 level 集合，`count` 等于参考值；每个面板 `nPoints` = B 的细胞数；之后 2 秒内每个面板的 `drawCount` 不再增加；`errors` 为空 | 1 |
| CT-02 | 同上 | A→B→A，间隔依次取 0、50、200 毫秒，来回 10 次 | 稳定后 `dataset.fingerprint` = A；`legend` 里没有 B 的 level 文字；`nPoints` = A 的细胞数；`errors` 为空 | 2 |
| CT-03 | Projection 页，数据集 A | 连续改着色列 5 次（间隔 0 毫秒） | 稳定后 `panels[0].colorBy.column` = 第 5 次选的列，`legend` 等于该列的参考值；`drawCount` 单调不减，且稳定后 2 秒内不再增加 | 3 |
| CT-04 | 数据集 A，在 Spatial 页 | 离开 Spatial，到 Data info 页换成数据集 B，再回到 Spatial | `dataset.fingerprint` = B；所有面板 `nPoints` 之和对应 B 的 section 细胞数（参考值）；页面上没有 A 的 section 名 | 4 |
| CT-05 | Spatial 页和 Gene expression 页，各打开一次后稳定；有选区、有隐藏的 level、缩放过 | 切断 websocket（测试里用 Shiny 连接中断），等待 3 秒后恢复 | **断开期间**散点页仍可平移、缩放、框选、改着色（散点页的数据走 HTTP，不依赖 R）；`connection.ws` 依次为 `closed`、`open`；恢复后 `dataset.fingerprint`、各面板 `nPoints`、`selection.rows`、`filters.hidden`、`camera` 都不变；断开期间发起的派生量请求（例如 10 个以上基因的均值）在 `requests` 里以失败结束，面板显示错误和"重试"，重试成功后恢复；`errors` 里没有未处理的异常 | 5 |
| CT-06 | Projection 页，A 的坐标请求被测试故意拖慢（`loaded` 为假） | 在 `loaded` 为假时拖一个框选或套索；然后等 `loaded` 变真，在同一屏幕位置再拖同一个框 | 第一次：`selection.n` 保持 0，`errors` 为空（没有坐标就没有可选的点；工具照常响应，不抛错）；第二次：`selection.n` = 参考坐标里落在框内的细胞数 | 6 |

> CT-06 是改写：旧实现的"首帧完成前套索"依赖占位帧；新设计没有占位值（规格第 8.3 节"未加载就是未决的 Promise"），所以不存在"帧完成前的选区"。契约改成"没有坐标时不报错、不产生选区"。

### 1.2 细胞名延迟（审计 7 至 11）

新设计里选区是行号位图，细胞名只在导出和详情卡片时才取（规格第 8.3 节）；名字资源 `cells/names.txt.gz` 是一个普通资源，按需取。"占位名"这个中间状态不存在，所以审计里"名字到达前"的各条改成"名字尚未取回时做同样的操作，结果与名字已取回时相同"。测试里用拖慢 `cells/names` 请求的办法制造"尚未取回"。

| 编号 | 前置 | 操作 | 可观察结果 | 审计原条 |
|---|---|---|---|---|
| CT-07 | 流式网格数据集 G，Spatial 页，第一批 section 刚画出；`cells/names` 请求被拖慢 | 立刻套索一个框；打开选中细胞表；导出 CSV | `selection.n` = 参考坐标里落在框内的细胞数；`table.nRows` = `selection.n`；`lastExport.nRows` = `selection.n`；表里和 CSV 里的 `names` 全部属于该数据集的真实条码集合，没有空串、没有行号当名字；表在名字取回之前显示加载状态而不是错的名字 | 7 |
| CT-08 | Projection 页，`cells/names` 请求被拖慢 | 悬停一个细胞，再点击它并打开详情卡 | 名字取回后：卡的标题 = 该行的真实条码（与参考值相同）；`requests` 里对 `cells/names` 的请求在一个数据集指纹下**只有 1 次**，不因悬停、点击、详情而重复 | 8 |
| CT-09 | 同 CT-07 的拖慢，已选中 N 个细胞 | 切到 Linked views（选区保持），再回来打开选中细胞表 | Linked views 里 `selection.n` = N；`table.nRows` = N；名字取回后 `table.names` 的集合 = 选区行号对应的条码集合（参考值） | 9 |
| CT-10 | 同 CT-07 的拖慢，已选中 N 个细胞 | 改着色列；再改一个分组过滤再改回 | 每一步之后 `selection.rows` 与操作前逐项相同（选区是行号位图，改着色和过滤不改它）；`selection.visibleN` 等于 `selection.rows` 里仍通过过滤的个数 | 10 |
| CT-11 | Linked views 页，已选中 N 个细胞 | 分别在名字取回前后导出分享视图（JSON） | 两次 `lastExport.json` 的选区部分逐字节相同；其中的细胞名全部是真实条码，个数 = N，没有空串。名字尚未取回时"分享"按钮不可用（LNK-084：工作区没画好不能导出），取回后才可用 | 11 |

### 1.3 隐藏、过滤与显示掩码（审计 12 至 16）

"显示掩码"在新设计里是浏览器里的派生量（规格第 8.2 节的 `derive`），按输入对象的身份记忆化；隐藏状态在视图状态里按列名记（`hidden: 列名 → 隐藏的 level 序号`，规格第 8.3 节）。

| 编号 | 前置 | 操作 | 可观察结果 | 审计原条 |
|---|---|---|---|---|
| CT-12 | Projection 页，按分类列 X 着色，稳定 | 点图例里一个 level（计数为 c）隐藏；再把着色列换成另一个分类列 Y；再换回 X | 隐藏后：`panels[0].nVisible` = `nPoints` − c；`legend` 里该项 `hidden` 为真，其余项 `count` 不变。换到 Y：`nVisible` = `nPoints`（隐藏记在列 X 名下，Y 没有隐藏）；换回 X：该 level 仍隐藏，`nVisible` = `nPoints` − c。三步都不产生新的 `requests` | 12 |
| CT-13 | 同上，已隐藏一个 level | 切到数据集 B，再切回 A | 回到 A 后 `filters.hidden` 为空，`nVisible` = `nPoints`，所有 level 可见（数据集切换时页面状态按新数据集重置，PRJ-116） | 13 |
| CT-14 | Projection 页，按分类列 X 着色并按列 Z 拆分（每个 level 一个面板）；Z 与 X 是两个不同的列 | 隐藏 X 的一个 level | 各拆分面板的 `nVisible` 之和 = `nPoints` 之和 − c；拆分面板各自的点数不变（`nPoints`）。**待确认**：旧审计原条写的是"参考面板仍显示全部细胞"，功能清单里只有免疫克隆的拆分有"全局面板"（IMR-010）；这一条对 Projection 页的拆分先按上面写，对克隆页见 CLN-C-04 | 14 |
| CT-15 | 流式网格 G，Spatial 页，各 section 面板按到达顺序逐个画出 | 在第一批 section 画出后、其余 section 还在加载时隐藏一个 level；等所有 section 画完 | 全部面板（包括后到的）`nVisible` = 该 section 里不属于该 level 的细胞数（参考值：每个 section 每个 level 的细胞数）；图例里 `count` 的总和 = 全部 section 的可见细胞数（按细胞去重，见 CT-19） | 15 |
| CT-16 | Projection 页，按列 X 着色；对分组变量 Z 设了过滤，只留一个 level | 在画布上套索一个框 | `selection.rows` = 参考坐标里落在框内、且 Z 取值通过过滤的细胞的行号；它是"通过过滤的细胞"的子集，没有被过滤掉的细胞 | 16 |

### 1.4 通用（审计 17、18）与后补

| 编号 | 前置 | 操作 | 可观察结果 | 审计原条 |
|---|---|---|---|---|
| CT-17 | Gene expression 页，数据集 A，单基因着色，稳定 | 选参考值里的一个基因 g；读参考值里 3 个固定细胞 r1、r2、r3 | `panels[0].color.range` = 画出的细胞中 g 的最小最大（按当前截取规则）；对这 3 个细胞，`panels[0].colorOf([r1,r2,r3])` 等于"参考值 → 按当前色带和范围映射"算出的颜色，逐通道误差 ≤ 1/255 | 17 |
| CT-18 | 流式网格 G，Spatial 页，选 m 个 section | 稳定 | `panels` 里 section 面板的个数 = m；每个面板的 `nPoints` = 参考值里该 section 的细胞数（逐面板相等，不是总和相等） | 18 |
| CT-19 | 一个细胞被多个 section 包含的数据集（`Xenium` 小夹具里 fov 与它的着色副本；见 `open-questions.md` Q-006 的 `fix/spatial-legend-unique-cells`），Spatial 页，选这两个 section | 按分类列着色，读图例 | `legend` 各项 `count` 之和 = 这些 section 的**不同行号**的个数（一个细胞只算一次）；与 Linked views 里同一选择的图例计数相同；选区计数同样按细胞计 | 后补（Q-006） |
| CT-20 | 任一散点页，稳定 | 改颜色（色板里改一个 level 的颜色）、隐藏一个 level、拖动显示比例滑块 | 每一步：`requests` 长度不变；对应面板 `drawCount` 在下一个动画帧内（≤ 100 毫秒）增加；规格第 10.5 节"一帧内完成，不发任何请求" | 规格 10.5 |
| CT-21 | 任一散点页，没有可用 GPU（浏览器关硬件加速，`gpu.software` 为真）；选 3 个面板 | 稳定 | `panels.length` ≤ 2 并有提示；打开设置里的"显示全部面板"后 `panels.length` = 3；`gpu.webgl2` 为假（建不出 WebGL2）时散点页用 Canvas 2D 后备画出（`gpu.backend` 为 `"canvas2d"`，点数有上限，FP-11），统计页照常可用（PRJ-118、规格第 8.7 节） | 规格 8.7 |
| CT-22 | 任一散点页 | 导出分享 JSON；在一个新的会话里打开它 | `selection.rows`、`filters`、`panels[i].colorBy`、`camera` 与导出时相同；JSON 里没有表达值、图片像素、文件路径；JSON 超过 5 MB、嵌套深度超限、含未知字段、基因名或条码不存在时给出明确错误，`errors` 非空且页面状态不变（PRJ-134、LNK-082） | PRJ-134 |

---

## 2. 各散点页的契约

每页 5 至 10 条，只写这一页特有的、通用契约没覆盖的行为。括号里是功能清单的条目。

### 2.1 Projection（PRJ-C）

| 编号 | 前置 | 操作 | 可观察结果 |
|---|---|---|---|
| PRJ-C-01 | 数据集 A 没有作者预设；打开 Projection 页 | 稳定 | （PRJ-002）`panels[0].space` = 第一个投影；`colorBy.column` = `main_group`，其次 `cell_type`，其次第一个分组变量；`nPoints` = 细胞数；`legend` 的 `count` 之和 = 细胞数；每项 `color` 等于清单里该列该 level 的颜色 |
| PRJ-C-02 | 数据集 A 有 2 个以上投影，已有选区 n、隐藏了一个 level | 切换投影 | （PRJ-001、PRJ-123）`panels[0].space` 变；`coords` 与新投影的参考坐标校验和一致；`selection.rows`、`filters.hidden` 不变；`camera` 回到全貌 |
| PRJ-C-03 | 数据集 A，显示比例 100% | 把显示比例依次设为 10%、50%、10%；整页刷新；再设 10% | （PRJ-105、规格第 8.4 节）`nVisible` 约为 `nPoints` 的 10%、50%（差不超过 1 个百分点）；10% 画出的行是 50% 画出的行的子集；两次 10% 画出的行号完全相同（种子由指纹决定，刷新不变）；整个过程不产生新的 `requests` |
| PRJ-C-04 | 数据集 A，选了一个框，`selection.n` = N | 隐藏框内一个 level（框内有 h 个该 level 的细胞） | （PRJ-102、PRJ-124）`selection.rows` 不变，`selection.visibleN` = N − h，选区状态栏和组成卡的总数写 N − h；组成卡各行 `count` 之和 = `selection.visibleN`；再点一次图例显示该 level 后恢复 N |
| PRJ-C-05 | 数据集 A，设置里把分组过滤调到 0 个细胞（对一个列同时去掉全部 level） | 稳定 | （PRJ-117、PRJ-127）`panels[0].state` = `empty`，原因文字含 "No cells match these filters"；`statusLine.shown` = 0；`nVisible` = 0；恢复一个 level 后 `state` 回到 `ready` |
| PRJ-C-14 | 数据集 A；Projection 页 | 打开 Group filters，用 cell_type 的 chip 菜单取消一个 level，再点 All；Split by 选 sample；改 Columns；关 Sync zoom；Split by 选 None | （PJ-05、PJ-09）chip 文字是"列 n/N"，菜单有 All、None 和每个 level 的色点与复选框，全选即没有这个过滤；Split by 后 `panels.length` = 该列有细胞的 level 数（软件 GL 下要勾"Show all panels"，否则只画 2 个并有提示），每个面板只画自己的 level，图例计数是各面板之和；Sync zoom 开时一个面板放大所有面板的 `camera` 一起变，关了只有它自己变；Split by None 后回到单面板，着色列、过滤、隐藏的 level 和选区带回 |
| PRJ-C-06 | 数据集 A 有一个三维投影 | 选三维投影；尝试套索；用旋转工具拖动；点复位 | （PRJ-121、PRJ-114）套索无效，`selection.n` 不变；旋转后 `camera.rot` 变化、`coords` 不变；复位后 `camera.rot` 回到初始值 |
| PRJ-C-07 | 数据集 A，选区 N 个细胞 | 点"按 Z 拆分"（Z 有 k 个 level，k ≤ 100）；打开同步缩放；在一个面板里放大 | （PRJ-125）`panels.length` = k；每个面板 `nPoints` = 该 level 的细胞数（参考值）；放大后所有面板 `camera` 一起变；`selection.rows` 不变；k > 100 时只画前 100 个并有提示 |
| PRJ-C-08 | 数据集 A | 悬停一个细胞；点击它；点"关闭"；再点"详情" | （PRJ-111 至 PRJ-113、CP-12 至 CP-14）悬停卡标题是"Cell: 条码"，行为着色列在前的至多 6 个分组列的取值（与参考值相同）；点击后卡片固定；"关闭"后卡片消失但 `selection.rows` 仍含该行；"详情"打开居中的非模态对话框（`.cnx-details-dialog`，宽 400 px），分 Position、Details、Meta data 三节，元数据值与参考值逐项相等，固定卡此时隐藏，× 或 Esc 关闭后卡片阶段为 `none`；这一串操作不发 `derive` 请求（元数据从 `meta/` 取） |
| PRJ-C-09 | 数据集 A；Projection 页 | 打开选中细胞图的"要比较的变量"选一个分类列和一个数值列 | （PRJ-005）分类：各 level 的计数条之和 = `selection.visibleN`；数值：选中与未选中的两个分布的点数分别为 `selection.visibleN` 和其余可见细胞数 |
| PRJ-C-11 | 数据集 A | 框选一批细胞；点"Show table"；用 Column visibility 菜单选一个原来没显示的列；下载 CSV；下载 Excel；清空选区 | （PRJ-006、PRJ-007、CP-01 至 CP-04、CP-11）盒子"Table of selected cells"在选中后出现，折叠态显示"n selected cells"和"Show table"；`table.nRows` = `selection.visibleN`；表的前几行（`tableCells`）与文件里的条码和分类值逐项相同；新选的列读到后才有值；CSV 表头 = 所选列（条码列叫 `barcode`），行数 = `selection.n`，每行的条码与分类值与参考值相同；`lastExport` 是 `{kind: "csv", nRows: selection.n, columns}`；Excel 文件有内容（zip）；清空选区后整个表格盒子消失（PRJ-007） |
| PRJ-C-12 | 数据集 A；视口宽 1500 | 点"Settings"；展开"Data"的说明；把"Show % of cells"设为 50；抽屉开着时在画布上用 Box 工具拖一下；用抽屉标题栏的把手（拖动，或 ← → 键、Home、End）移动抽屉；Esc；再打开；把窗口缩到 600 宽 | （PRJ-135、SHL-503、CP-19）抽屉里有 Appearance、Data、Group filters 三节，说明按钮展开文字；"Show % of cells"改后状态行的显示数变小；宽屏（> 900 px）抽屉**非模态**，没有遮罩，画布在抽屉开着时仍接收拖动（`selection.n` > 0），≥ 1400 px 且抽屉在右边缘时页面右侧让出抽屉宽度，画布不被盖住；把手可水平拖动，← → 各移 24 px，Home 到最左、End 回到右边缘，Esc 关闭，位置在再开时保留；窄屏（≤ 900 px）抽屉模态，宽度等于窗口宽度；外观设置在 `ViewState.appearance` 里，随 `serializeState` 保存和恢复（单元测试）；Group labels、Draw border、Keep plots square 是页面的显示选项，不在 `ViewState` 里 |
| PRJ-C-13 | 数据集 A，Projection 页 | 到 Colour management 页，展开 cell_type，把第一个 level 的颜色改成 #123456；回 Projection；再回去点 Reset cell_type，再回 Projection | （SHL-601）改颜色这一步没有新的请求；Projection 的图例第一个 level 是 #123456、其余不变；Reset 后与改之前相同。颜色由壳持有（按数据集记，切走再切回还在），进 `ViewState.palette`，并随 `cnx_view` 的 `palette` 发给 R；统计页还没有，所以"统计图一致变化"要等 C-06 之后的各统计页 |
| PRJ-C-10 | 数据集 A | 用工具栏下载 PNG | （PRJ-133）下载的图宽高与画布一致，图例随图一起存（`lastExport.kind` = `png`） |

### 2.2 Gene expression（EXP-C）

| 编号 | 前置 | 操作 | 可观察结果 |
|---|---|---|---|
| EXP-C-01 | 数据集 A，Gene expression 页，没选基因 | 稳定；然后选一个基因；再清空 | （EXP-006）`colorBy.kind` = `none`、图例写"未选基因"；选基因后 `gene`；清空后回到 `none`，没有造"假表达列"（`requests` 里没有对应的 `expr/` 请求） |
| EXP-C-02 | 选 3 个基因，均值模式（≤ 9 个） | 稳定，随后读 3 个固定细胞 | （EXP-011、规格第 9.3 节）`colorOf(rows)` 等于这 3 个基因在这些细胞上参考值的均值按色带映射的颜色；**没有** `cnx_derive` 请求（≤ 9 个基因在浏览器里算） |
| EXP-C-03 | 同上，改成 10 个基因 | 稳定 | （规格第 9.3 节）出现**且只出现一次** `kind = expr_mean` 的 `derive` 请求；结果与 EXP-C-02 的口径一致（参考值的 10 基因均值）；改回 9 个基因后不再发 `derive` 请求 |
| EXP-C-04 | 选 4 个基因，分面板；然后共享色阶／各自配色 | 稳定后切换"面板颜色" | （EXP-012、EXP-013）`panels.length` = 4，按基因名标注；共享色阶时 4 个面板 `color.range` 完全相同；各自配色时每个面板 `color.range` = 自己基因的范围；缩放一个面板，其余同步 |
| EXP-C-05 | 选 10 个基因后点分面板；或底图是三维投影时选 4 个基因分面板 | 稳定 | （EXP-012）页面提示"分面板只支持二维投影下的 2–9 个基因"，`panels.length` = 1，退回均值着色 |
| EXP-C-06 | 输入一个真实基因名（大小写与数据集不同）和一个不存在的基因名 | 稳定 | （EXP-003、EXP-004）真实基因被识别、显示数据集里的拼写；提示"数据集中未找到：…"含假基因；图只画真实基因 |
| EXP-C-07 | RGB 模式：通道 R、G、B 各选一个基因；取参考值里 3 个细胞（分别在 R、G、B 基因上最高） | 稳定 | （EXP-014）这 3 个细胞的 `colorOf` 分别以红、绿、蓝通道为主；每个通道按**自己基因的最大值**归一（把某通道基因换成放大 10 倍的值，该通道颜色不变，这里用另一个固定基因对检查）；布局选"分开通道"后 `panels.length` = 设了基因的通道数 |
| EXP-C-08 | 基因列表 `A,B,C,D`；然后进入 RGB；手动把 G 通道清空；离开 RGB | 稳定 | （EXP-016）进入 RGB 时 `controls.rgb` = [A,B,C]；清空后 G 通道保持空；离开时通道里的基因追加进 `controls.genes`，不重排、不丢原有项 |
| EXP-C-09 | 单基因着色，开"表达最高的在最上面"；取参考值里一对位置相同的细胞（一个高表达，一个低表达） | 稳定；再关开关 | （EXP-017）`drawOrder` 里高表达细胞排在低表达之后（盖在上面）；关开关后 `drawOrder` 回到数据集顺序；偏好设置里的同名开关同步变化（`controls`） |
| EXP-C-10 | 单基因着色，块已在缓存里；再换另一个基因 | 换基因 | （规格第 10.5 节）换基因后 `drawCount` 在 100 毫秒内增加；该基因的块在缓存里时不产生新的 `resource` 请求 |
| EXP-C-11 | 数据集 A，选 2 个基因（均值模式） | 悬停一个细胞；点击；点 Details；再勾"每个基因一个面板"悬停 | （EXP-024，CT-08 的一部分）卡的标题是该行条码；`card().values` 里有 `Mean of 2 genes`，这个数放到当前色带上就是 `colorOf` 给该细胞的颜色（误差 4 个 8 位级以内，数字只显示有限位）；详情里同一行有同样的值；分面板后每个基因一行（`G001`、`G002`）；卡不发 `derive` 请求 |
| EXP-C-12 | 数据集 A，选 3 个基因；对 `sample` 设过滤只留一个 level | 框选；再换基因、勾分面板、去掉过滤；另试套索 | （CT-16、CT-10、EXP-024）`selection.rows` = 参考坐标里落在框内且通过过滤的细胞（按相机算）；`panels[0].nSelected` = 其个数；之后每一步 `selection.rows` 与之前逐项相同；套索围同一个矩形得到同一批行；Clear 后 `selection.n` = 0。选区是行号位图，与面板坐标无关 |
| EXP-C-13 | 数据集 A，选 3 个基因，框选 | 打开表；勾分面板；下载 CSV | （EXP-024、CT-07 的表部分）表的行数 = `selection.visibleN`，最后一列是 `Mean of 3 genes`，其值放到色带上就是 `colorOf` 的颜色；分面板后最后三列是三个基因，三者的平均 = 均值列；R 生成的 CSV 表头 = 表的列（`@cell` 写成 `barcode`），行数 = `selection.n`，条码同参考，每个基因的值与表一致（0.01 以内）；`lastExport.columns` = 表的列；没有失败的 `derive` 请求 |
| EXP-C-14 | 数据集 A，选 3 个基因，分面板，全选，打开表；然后换分组列、框选一部分、加过滤 | 把图下面的统计图滚到视野里 | （EXP-021 至 EXP-023）`charts()` 里有 `by_gene`、`by_group`、`in_selection`：条形图是三个基因按均值从高到低，均值 = 表里该基因全部细胞的平均；分组小提琴一个基因一个面板，每个 level 一个，`n` = 数据集里该 level 的细胞数（`counts`），`mean`、`median`、`pct` 与表里的值按分组算出的相同；换分组列后 `categories` 与 `n` 同参考；选区图的 `n` = [`selection.visibleN`，其余被画出的细胞数]；过滤后三张图都只含被画出的细胞；全部被过滤掉时 `empty` 非空、`errors` 为空 |
| EXP-C-15 | 数据集 A，选 1 个基因 | 鼠标停在列表里另一个没选的基因上；移开再回来；然后清空并选它；另试选中的基因，和带过滤时的悬停 | （EXP-005，G-07）`controls.preview` 有 `{gene, n, nonzero, max, mean, bins}`，`n` = 被画出的细胞数，`bins` 之和 = `nonzero`；视图没变：`controls.genes`、`colorBy`、各面板 `drawCount` 不变，没有新的 `derive` 请求，只读该基因的 1 个块；再悬停同一个基因没有新的块请求；选中它不再读块，它的 `color.range[1]` 等于卡上的 `max`（基因索引里的最大值）；已选中的基因悬停没有卡；带过滤时卡的 `n` 是留下的细胞数 |
| EXP-C-16 | 11 个数据集，选参考里的 3 个基因；再选 `stats/<名>/most-expressed-genes.json` 表里第一个 level 的基因（≤ 9 个），分面板，分组列选该表的列 | 看统计图 | （S-09、G-06）条形图每个基因的 `mean` = 参考里 `values[基因].sum / n_cells`（相对 1e-4）；分组小提琴里该 level 的 `n` = `tests/reference/<名>.json` 的 level 计数，`pct` = 参考表里该基因该 level 的百分数（绝对差 ≤ 1e-3） |
| CT-06（Gene expression） | 数据集 A，坐标请求被拖慢 | 在 `loaded` 为假时框选；放行后再框选 | 第一次 `selection.n` = 0、`errors` 为空；第二次 `selection.rows` = 参考坐标里落在框内的细胞 |
| CT-08（Gene expression） | 数据集 A，`cells/names` 被拖慢 | 悬停、点击、Details | 名字回来前卡标题为 `null`，回来后 = 条码；`cells/names` 只被请求 1 次 |

### 2.3 Spatial（SPT-C）

| 编号 | 前置 | 操作 | 可观察结果 |
|---|---|---|---|
| SPT-C-01 | 单 section 数据集 S，Spatial 页 | 稳定 | （SPT-001）`panels.length` = 1，`nPoints` = 该 section 的细胞数；`coords` 与参考坐标一致，**y 向下**（参考坐标里 y 最小的细胞在画面最上方，即其面板坐标 y 也最小） |
| SPT-C-02 | 流式网格 G，选 m 个 section，选一个整体 UMAP 面板 | 在一个 section 面板里框选 | （SPT-002、SPT-004、LNK-041）所有含这些细胞的面板 `nSelected` 一致于"这些细胞在该面板里的个数"；`selection.rows` 是细胞（行号），不是面板里的坐标；在 UMAP 面板里框选同样使各 section 面板高亮 |
| SPT-C-03 | 流式网格 G | 在 Sections 里依次改选、改顺序、改列数、开关同步缩放 | （SPT-005、SPT-006）`requests` 里**没有** `derive` 请求，也没有重复取已缓存的 section 坐标；面板顺序等于选择顺序；列数设 2 时每行 2 个面板 |
| SPT-C-04 | 有 Sample 列且 Sample 多于 1 个的数据集，有 ROI 列的数据集 | 选一个 Sample；ROI 选"分开的 ROI" | （SPT-007、SPT-008）选 Sample 后面板里只有该样本的细胞（`nPoints` = 参考值）；"分开的 ROI"后 `panels.length` = ROI 个数，各自 `nPoints` = 该 ROI 的细胞数；列名来自清单里 `spatial.sections` 的声明 |
| SPT-C-05 | 带底图的 section | 选一张图；再选"无"；再选另一张 | （SPT-021、SPT-022）未选图时 `requests` 里没有图片资源；选中后才出现对该图的请求，且按面板的像素大小选图片层；每个 section 最多一张（`panels[i].image` 至多一项） |
| SPT-C-06 | 带底图的 section，选一张图 | 把 X 缩放调到 1.5、水平平移调到 0.1、旋转 30°；点"重置为预设" | （SPT-023、SPT-024）`panels[i].image.transform` 对应改变，**没有新的请求**；重置后与预设一致；改动不写回数据集（重新打开页面后恢复预设） |
| SPT-C-07 | 单 section，基因表达着色，基因 g | 稳定 | （SPT-015、规格第 9.3 节）出现一个 `derive` 请求（`morans_i`，参数为 section 与基因）；画布角上的 Moran's I = 参考值（1e-6 内）；细胞数 > 2000 时注明抽样；多 section 网格里不出现该值 |
| SPT-C-08 | 单 section，按分类列着色，打开"按组轮廓" | 稳定 | （SPT-016）`panels[0].overlays.hulls` = 该列中至少有 3 个不共线点的 level 的个数（参考值）；点数不足或共线的 level 没有轮廓 |
| SPT-C-09 | 多 section 数据集，选 2 个 section，其中一个 section 面板里隐藏一个 level | 稳定 | （SPT-012）两个面板共用同一着色列和隐藏状态：两面板 `nVisible` 都按该 level 扣除；`legend` 总数按细胞去重（CT-19） |
| SPT-C-10 | Spatial 页；在该页改点大小；再切到 Projection 页 | 稳定 | （PRJ-110、SPT-019）Spatial 的点大小/透明度**不与**其他散点页共享：Projection 页的值不变；反之在 Projection 改点大小，Gene expression 页的值随之变，Spatial 不变（`controls`） |

| SPT-C-11 | 带细胞边界和分子点的 section（tiny 的 `s_a`：21 个多边形、63 个顶点；400 个分子点、10 个基因、`truncated`），Spatial 页 | 设置里的 Cells 钮（VIV-19 起默认 outlines，旧的 Cell boundaries 开关已并入，按 outlines、filled、off 轮换；以下"打开前"改为"关着时"）；隐藏一个 level；打开 Molecules，选一个基因，再加一个基因 | （SPT-901、SPT-902）打开前 `panels[i].overlays.boundaries.on` 为假、`polygons` 为 0，且没有对 `bounds.bin`、`mol.bin` 的请求；打开后 `polygons`、`vertices` 等于未隐藏细胞在 `bounds.bin` 里的多边形数与顶点数（参考值从文件按 packed 布局读）；隐藏一个 level 后被隐藏细胞的多边形不再计入；选基因后 `overlays.molecules.points` 等于 `mol.bin` 的 `start` 里这些基因的段长之和，`mol.bin` 只请求一次；没有边界或分子点的 section，其面板的 `available` 为假，设置里没有对应控件 |

### 2.4 Linked views（LNK-C）

| 编号 | 前置 | 操作 | 可观察结果 |
|---|---|---|---|
| LNK-C-01 | 带免疫数据和 Trekker 数据的数据集各一个（T、K），以及一个两者都没有的数据集 A | 打开 Linked views | （LNK-003）T 有克隆面板，K 有 Trekker 面板，A 两者都没有；`panels[i].space` 里能看到 `clonal`、`trekker:space` |
| LNK-C-02 | 选 2 个投影、2 个 section | 稳定 | （LNK-001、LNK-002）`panels.length` = 4，各面板 `space` 与选择一一对应；`nPoints` = 参考值；三维投影的条目带 "3-D" 标记 |
| LNK-C-03 | 同上 | 在其中一个投影面板里套索一批细胞 | （LNK-041、LNK-043）所有面板 `nSelected` 一致于"选区里在该面板里有位置的细胞数"；覆盖统计 `selectionSummary.coverage[i]` = 该数；没有 TCR 的细胞不在克隆面板、不在某 section 的细胞不在该面板，所以这些数可以小于 `selection.n`；三维面板上不能套索 |
| LNK-C-04 | 同上，已有选区 | 点放大某个面板，再点"回到总览" | （LNK-005）放大后其余面板变缩略条但仍联动：在放大的面板里改选区，缩略条的 `nSelected` 同步；`selection.rows` 在放大和回到总览前后不变 |
| LNK-C-05 | 连续数值着色列；有 1%–99% 截取 | 切换颜色范围：全范围、1–99%、2–98%、5–95% | （LNK-032）`color.range` 依次等于参考值里该列相应分位数；`legend` 色带两端标 ≤/≥（非全范围时）；没有新的请求 |
| LNK-C-06 | 同上，开"交叉视图高亮"；关悬停提示开关 | 指向一个面板里的一个细胞 | （LNK-033）其他面板里同一个细胞高亮（`panels[i].overlays.highlight` 含该行）；悬停提示关着时仍高亮；关高亮开关后不高亮 |
| LNK-C-07 | 已有选区 | 点"聚焦选区"；再点一次 | （LNK-044）每个面板 `camera` 刚好包住选区在该面板里的点；再点一次恢复聚焦前的 `camera`；清除选区也恢复 |
| LNK-C-08 | 工作区在载入中（数据没画完） | 观察"分享视图"按钮；画完后导出再导入 | （LNK-084、LNK-081、LNK-082）载入中按钮不可用并有提示；画完后导出的 JSON 导入后 `selection.rows`、面板组合、基因着色、背景对齐与导出时相同；基因在数据集里不存在时给出错误且状态不变 |
| LNK-C-09 | 无 GPU；或分面板基因数 × 空间数 > 12 | 稳定 | （LNK-006）无 GPU 时 `panels.length` ≤ 2；基因分面板的总面板数被限制到 12 并有提示；拆分与分面板同时使用时总数受同一上限 |
| LNK-C-10 | 数据集有 Trekker，选区非空；设置里"Niche 半径"250 | 点一个细胞核，再把半径改成 100 | （LNK-061）邻域条形图各项之和 = 半径内的细胞数（由参考坐标算得）；改半径后重算；有套索选区时邻域高亮让位于选区 |

### 2.5 Trajectory（TRJ-C）

| 编号 | 前置 | 操作 | 可观察结果 |
|---|---|---|---|
| TRJ-C-01 | 三个数据集：有受支持方法的轨迹的 T、只有不受支持方法轨迹的、没有轨迹的 | 看页面列表 | （TRJ-001、TRJ-003）只有第一个有 Trajectory 页；第二个没有页面（或显示"没有可显示的轨迹"，二选一，以功能清单为准） |
| TRJ-C-02 | 数据集 T，Trajectory 页 | 选一个方法和一条轨迹 | （TRJ-002、TRJ-004）默认第一个受支持方法和第一条轨迹；`nPoints` = 该轨迹的 `rows` 长度（只含有 pseudotime 的细胞）；`coords` 与轨迹坐标一致；边条数（`lines.segments`，见 T 组覆盖）= 边集的长度 |
| TRJ-C-03 | 同上 | 着色依次选 State、Pseudotime、一个分组变量 | （TRJ-005）State 与分组变量是分类图例（可隐藏），Pseudotime 是连续色带 `{min, max}`；默认是全局默认着色分组，没有则 `state` |
| TRJ-C-04 | 同上 | 框选 N 个点；打开选中细胞表 | （TRJ-016、TRJ-009）`selection.rows` 是**全数据集**行号（`rows.u32` 映射后）；`table.nRows` = N；`table.names` 与主投影里同名细胞一致；表里有 `DR_1`、`DR_2`、`pseudotime`、`state` 列 |
| TRJ-C-05 | 首次打开 Trajectory 页，尚未向下滚动 | 记录 `requests`；再滚动到下方三个区块 | （TRJ-015）首次打开只发投影需要的请求；滚动后才出现"分布""状态与分组""表达指标"所需的请求；不可见时不请求 |
| TRJ-C-06 | 页面稳定，选了方法 M2 和轨迹 R2；数据集内有 M1、M2 | 切到另一个数据集 B（B 没有 M2） | （TRJ-017、PRJ-116）选择回到 B 的默认；`errors` 为空，不出现"方法不可用"之类的错误；旧选择不残留 |
| TRJ-C-07 | 作者设了 `variable_to_compare = TRUE` 的数据集 | 打开"沿 pseudotime 的分布"的变量下拉 | （TRJ-020、TRJ-011）`controls.variableChoices` 只含分组变量；缺省设置时含 `state` 和全部元数据列（不含细胞条码） |
| TRJ-C-08 | 作者在构建时预设了组标签、点边框、保持方形 | 打开页面 | （TRJ-019）`controls` 初始值等于预设；没有预设的用内置默认 |

### 2.6 免疫克隆投影（CLN-C）

"克隆投影"指免疫组库页的 Clonal UMAP 选项卡（IMR-007 至 IMR-013）和 Linked views 里的克隆面板（LNK-051 至 LNK-053）。

| 编号 | 前置 | 操作 | 可观察结果 |
|---|---|---|---|
| CLN-C-01 | 数据集 T，免疫组库页 | 打开页面（不点任何按钮） | （IMR-003、IMR-007）默认落在 Clonal UMAP；首次进入就画；`panels[0].nPoints` = 默认投影的细胞数，其中画成灰色背景的是"Other cells"，有受体的细胞按扩增等级着色 |
| CLN-C-02 | 同上 | 稳定后读图例 | （IMR-008）图例只列实际出现的档位，顺序固定 Single、Small、Medium、Large、Hyperexpanded；每档 `color` 等于 `#c7dcf0`、`#8bb8de`、`#5e9bc7`、`#2f6fd6`、`#1d4ea0`；灰色为 `#D9D9D9`；各档 `count` 与参考值相等 |
| CLN-C-03 | 同上 | 把克隆型定义由 gene 改成 aa | （IMR-009）各档细胞数按新定义重算（参考值：每种定义下各档计数）；图例随之变化；是否发 `derive` 请求以功能清单为准（`immune/` 里存四种定义的克隆型编码时不发） |
| CLN-C-04 | 同上，Split by 选一个分组列（k 个 level；列里有 NA） | 稳定 | （IMR-010）`panels.length` = k + 2：前两个是全局视图（标题 "All cells · N cells with receptor"，一个按分组列着色、一个按扩增等级着色），其余每个 level 一个面板，标题 "<组名> · N cells with receptor"；有 NA 时提示 "N cells have no value in `col` and are not drawn."；面板数有上限，超出截断并提示。**在 Clonal UMAP 里隐藏一个扩增等级时，k 个分组面板和两个全局面板的 `nVisible` 如何变，以此条为准**（CT-14 的"参考面板"待确认就在这里解决） |
| CLN-C-05 | 同上 | 悬停一个有受体的细胞 | （IMR-013）悬停卡只含细胞名和扩增等级两项 |
| CLN-C-06 | 同上 | 开关组标签、点描边、保持正方形 | （IMR-012）`requests` 长度不变；`drawCount` 增加 |
| CLN-C-07 | 同上 | 在 Clonal UMAP 里套索 | （IMR-011、LNK-052）状态条 `selection.n` = 落在框内且有受体的细胞数；选区读数 `selectionSummary.clonotypes` 最多 8 行，每行有序号、克隆型、选区内细胞数、克隆总大小，且按选区内细胞数降序 |
| CLN-C-08 | Linked views 里的克隆面板，选区读数里有若干行 | 点读数表的一行 | （LNK-053）`selection.n` = 该克隆型的全部细胞数（跨所有面板）；`selection.source` = "Clonotype table"；各面板 `nSelected` 一致；没有 TCR 的细胞不在克隆面板，所以克隆面板的 `nSelected` ≤ `selection.n`（覆盖统计显示） |

### 2.7 Trekker（TRK-C）

| 编号 | 前置 | 操作 | 可观察结果 |
|---|---|---|---|
| TRK-C-01 | 数据集 K（带 Trekker）和 A（没有） | 看页面列表 | （TRK-001）只有 K 有 Trekker 页 |
| TRK-C-02 | K，Trekker 页，视图选"并排" | 稳定 | （TRK-002、TRK-003）`panels.length` = 2，`space` 为 `trekker:space` 和 `trekker:umap`，两者 `nPoints` 相等且都等于核数；在一个面板里框选 N 个核，两个面板 `nSelected` 都是 N，`selection.rows` 一致 |
| TRK-C-03 | 同上，视图选"过渡"；滑块在 0 | 把滑块拖到 0.5、1、再回 0 | （TRK-004）`coords` 在 0 时等于 UMAP 参考坐标放进组织坐标框后的位置（一个固定的线性变换：缩放取两个方向较小的比值、中心对齐，由两套坐标的外框算出），在 1 时等于物理空间参考坐标，0.5 时是两者的线性插值（相对误差 ≤ 1e-4，float32）；**拖动期间没有新的请求，`controls.gpu` 里每次移动只多一次上传，内容是每核一个字节的标志位（共 N 字节），没有坐标上传** |
| TRK-C-04 | 同上 | 着色依次选：细胞类型（默认）、基因 g、一个 Trekker 连续字段 | （TRK-005、TRK-007、TRK-009）细胞类型数 = 类型名数；基因着色 `color.range` = 参考值的最小最大；Trekker 字段着色 `color.range` = 该字段在清单里声明的 `min`、`max` |
| TRK-C-05 | 同上 | 点一个核，打开"细胞检查器" | （TRK-012）卡里的条码、位置、元数据值与参考值逐项相同；`requests` 里**没有** `derive` 请求（元数据从 `meta/` 取） |
| TRK-C-06 | 同上 | 展开"数据与 QC"；展开"Moran's I"并点第一行的"在图中显示" | （TRK-014、TRK-015）六张统计卡的数值等于参考值（总核数、各比例）；Moran's I 表行数 = 数据里的 `moran` 记录数，按排名升序；点击后 `panels[i].colorBy.genes` = 该基因 |
| TRK-C-07 | 同上；设置里"Dissolve least-confident"20% | 稳定 | （LNK-062）最不可信的 20% 的核在 `panels[i].color` 里被淡化（`colorOf` 的 alpha 低于其余）；开"Mark positioning evidence"后出现标记和图例；这些操作不发新请求 |
| TRK-C-08 | 同上；带组织学图片 | 开关背景图，改不透明度和对齐 | （TRK-010、TRK-011）`panels[i].image` 随之变化，**没有新的请求**（图本身只在首次选用时取一次）；没有图片时只画点 |

---

## 3. Builder 的流程契约（草稿，供 B-22）

依据：规格第 6.11、10.5 节和闸门 B 的五项，问题编号取自 `features/builder-input.md` 第 3 节。观察点是 `window.__bldProbe`（规格第 11 节：配方版本、问题列表、各数据集状态、任务列表）加两类外部计数：点击数（测试驱动方自己数）和文件访问计数（按进程统计读写字节数，S-20 的做法）。这一节只列契约，不展开步骤；B-22 写测试时逐条细化。

### 3.1 `window.__bldProbe` 暂定形状

| 路径 | 内容 | 来源 |
|---|---|---|
| `recipe.version`、`recipe.json` | 配方版本；当前配方的 JSON（只读副本） | 规格 |
| `problems[]` | `{code, level: "block"｜"warn", dataset, field, acknowledged}` | 规格 |
| `datasets[i]` | `{id, name, status, statusHistory[]}`；`status` 取值见规格第 6.11 节末尾的八种；另有 `values`（`pending`、`ready`）、`columns`、`reductions`、`assays`、`detected`、`pictures`（B-13e，空间图片的事实：`[{section, label, width, height, bytes, kind, error}]`，规格 6.12.1） | 规格 |
| `jobs[]` | `{id, step, dataset, state: "queued"｜"running"｜"done"｜"failed"｜"cancelled", cached: bool, progress}` | 规格 |
| `buildState` | `{enabled: bool, blocking: n, running: bool}` | 补 |
| `output` | 输出栏的只读摘要和位置 | 补 |
| `preview` | 当前数据集预览的只读摘要：`{dataset, kind: "projection"｜"spatial", sections[]（spatial 时，各面板的切片名）, status, cells, drawn, projection, colorBy, legend[], requests, errors[]}`；没有预览时 `null`（FP-08） | 补 |
| `clicks`（测试侧） | 测试驱动方记录的点击次数和系统对话框次数 | 外部 |
| `io`（测试侧） | 各进程对源文件、缓存、输出的读写字节数、整文件哈希次数 | 外部（S-20 的计数器） |

### 3.2 契约

| 编号 | 前置 | 操作 | 可观察结果 | 依据 |
|---|---|---|---|---|
| BC-01 | 一个 Seurat 文件，全部默认值，Builder 刚启动 | 添加文件（1 次点击加 1 次系统对话框）；等 `datasets[0].status` = `ready`；点"构建"（第一次加 1 次选目录的对话框）；构建完点"打开 App" | 点击总数 ≤ 3，没有任何确认对话框；`problems` 里没有阻塞项；产物目录里有 `app.R`、`config.json`、`datasets/<名>.cnx/` | 规格 6.11、10.5；闸门 B-1 |
| BC-02 | 同上，小、中、大三档各一个（`visium-prostate`、`xenium-prime`、`1m`） | 同 BC-01 | 源文件被完整读取的遍数 = 1（Seurat/SCE 源：读源字节约 1.1 倍源，含载入包，三步在同一个工作进程里）；**没有**对源文件的整文件哈希（`io.hashCount` = 0）；产物字节不被读回内存（校验只读清单；写表达块时对刚写出的文件算 MD5 是例外，读回约 1.0 倍产物，在页缓存里，见规格 4.13）；缓存与输出同卷时产物字节只写 1 遍 | 规格 10.5；闸门 B-2 |
| BC-03 | 大 h5ad（`1m`） | 添加文件 | `datasets[0].statusHistory` 依次经过 排队→读取文件头→可配置→就绪（可以跳过排队）；`status` = `可配置` 从 `probe` 做完起（此时 `values` = `pending`，`columns` 和 `reductions` 已有；`ingest` 做完后 `values` = `ready`），从选好文件到这一刻的时间在规格 10.5 的新预算内（实测）；此时不依赖值的控件可用（名字、列清单、输出），依赖值的（分组与颜色、预览、默认值）在 `values` = `ready` 时才出现，不必等表达矩阵写完；`values` = `pending` 期间 `buildState.enabled` 为假、`blocking` 不变（构建键禁用，状态条不报"有项目需要处理"），`values` 变 `ready` 后不用刷新页面就可点（`tests/e2e/builder/workspace.e2e.mjs` 用夹具 `values.R` 控制，不靠时机） | 规格 6.11、10.5；闸门 B-3 |
| BC-04 | 同时添加 3 个不同大小的文件 | 一次选多个 | 三个数据集并行读入，受工作进程数和内存预算限制；排队只出现在 `jobs[]` 里（服务端），界面没有额外的排队控件；一个读入失败不影响另外两个（失败的数据集 `status` = 出错，`problems` 有对应编号，如 BI-S01 至 BI-S05） | 规格 6.9、6.11 |
| BC-05 | 读入完成的数据集 | 看默认值 | 默认值与 S-19 的"默认值核对表"一致（每个样本数据集一份参考）；物种自动识别；识别不出时 `problems` 里是 BI-C07（提醒），**不是**阻塞，除非勾选了依赖物种的分析（那时是 BI-C06 阻塞） | 规格 6.11；BI-C06、BI-C07 |
| BC-06 | 默认值已填好，`problems` 里有一条提醒 | 任意编辑一个字段（改名、改颜色、勾选分析）；再点"知道了"确认提醒；再编辑别的字段；再改变提醒所依据的事实 | 每次编辑后 `problems` 在下一次状态更新里重算，没有"检查"动作；"知道了"后 `recipe.json.datasets[i].acknowledged` 含该编号（及依据的事实），该提醒的 `acknowledged` 为真；编辑别的字段不让它再出现；依据的事实变了它才重新出现；`buildState.enabled` 当且仅当 `blocking` = 0 | 规格 6.5、6.11 |
| BC-07 | 数据集已就绪，已构建过一次 | 只改一个分组的颜色（或名字、默认投影），再点构建 | `jobs[]` 里 `ingest`、`expression`、`groupstats` 等昂贵步骤全部 `cached` 为真，只有 `assemble`、`package` 重新跑；耗时与细胞数基本无关，且不慢于旧基线 7 秒；改颜色到**预览更新**在一帧内、不发请求（预览用 Viewer 的渲染模块） | 规格 6.6、10.5 |
| BC-08 | 数据集已就绪 | 勾选"线粒体比例"和"marker 基因" | 勾选后立即在后台开始（`jobs[]` 里出现对应分析步骤，`state` 依次 queued→running→done），状态在该数据集页面上可见；失败时（例如断网时的富集）错误全文可见，用户可重试或取消勾选（BI-A11）；不等到点"构建" | 规格 6.11；BI-A10、BI-A11 |
| BC-09 | 配置没有变化，已构建过 | 再点一次构建 | 5 秒内完成（缓存全命中，推测值，实测后改）；产物指纹与上一次相同（逐字节相同的 `manifest.json`） | 规格 10.5 |
| BC-10 | 一次 Builder 构建成功 | 取 Builder 保存的 `recipe.json`，用同一份调 `buildCerebro()`（无界面入口） | 两个产物目录的每个文件逐字节相同（`build.json` 除外：它不参与指纹，规格 4.1） | 规格 3.1、6.14；闸门 B-4 |
| BC-11 | 读入或分析正在运行（大文件、marker 计算） | 点取消 | `jobs[]` 里该任务 `state` = `cancelled`；输出目录没有半成品，目标路径要么不存在、要么保持原样；再次添加或重试可以成功；没有残留的临时目录（下次启动时按规格 6.13 清理） | 规格 6.9、6.13 |
| BC-12 | 一个已构建的 Project，源文件在构建之后被修改（字节数或修改时间变了） | 打开 Project | 该数据集 `status` = "源文件已变化"，`problems` 有 BI-S06（提醒，不进构建）；用户可选重新读入；不读源文件内容就能显示配置 | 规格 6.5、6.11 |
| BC-13 | 一个已保存的 Project | 关掉再打开 | 打开到可以编辑 ≤ 3 秒（推测，S-20 实测后改），**不读源文件**；源文件已被移动时 `problems` 有 BI-S07（阻塞），用户重新指向后恢复；配方写盘 ≤ 50 毫秒，自动保存在每次编辑后发生 | 规格 6.10、10.5 |
| BC-14 | 一次发布到已存在的目标 | 在"目标改名为 `.previous`"与"临时目录改名为目标"之间强行终止进程；再启动 | 启动时发现目标不存在而 `.previous` 存在，把 `.previous` 改回来；目标位置不会处于既没有旧版也没有新版的状态；输出位置被另一个活着的构建占用时拒绝并说明 | 规格 6.7 |
| BC-15 | 启用登录，设了账户 | 构建；然后在同一会话里重建；再把 Builder 关掉重开 | 同一会话里重建不必重输账户；账户没变时沿用上次的登录数据库；`recipe.json`、Project 目录、产物里的任何文本文件**不含**密码明文（以文件内容检查，不是看源码）；登录数据库文件权限为 0600 | 规格 6.7、6.13 |
| BC-16 | 公开演示模式 | 尝试上传文件、浏览服务器路径、读示例数据以外的文件 | 上传被拒；服务器路径浏览被拒；只能读示例数据；同时使用人数超限时拒绝；限制清单逐条见 `builder-trust.md` 的 D1 至 D11 | 规格 6.13 |
| BC-17 | 本地模式，页面没有访问令牌 | 直接访问 Builder 的网址 | 被拒绝；带令牌可以访问；启动器默认只绑 127.0.0.1，绑其他地址有警告 | 规格 6.13 |
| BC-18 | 构建完成 | 点"打开 App"、"打开所在目录"、"复制路径"、"复制报告" | 打开的 App 能启动并显示该数据集（`dataset.fingerprint` = 产物指纹）；复制出的报告字段齐全且**不含**本机绝对路径（E-25） | 规格 6.11、6.7 |
| BC-19 | R 发来的状态消息里某个数据集没有 `values`（别的版本或 bug；同一版本里 R 对每个数据集、每个状态都带） | 页面收到这条消息 | 这条状态不被采用（页面保留上一个状态，没有状态时仍是"Waiting for R"）；页面显示这条错误（`[data-field="fault"]`，`role="alert"`，文字含 `bld_state.datasets[i].values is missing or of the wrong kind`），探针的 `errors` 里有它；不把缺的 `values` 当作 `ready` | 规格 6.12.1；`srcts/test/builder-bridge.test.ts`、`srcts/test/builder.test.tsx` |
| BC-20 | `ingest` 做完的数据集 | 读 `bld_state.datasets[i].meta`；`values` 还是 `pending` 的数据集 | `meta` 是 `{url, fingerprint}`，`url` 的文件有 `columns`、`defaults`、`options`、`palettes`、`left_out`；`pending` 的数据集 `meta` 为 `null`，页面只显示列名和类型；文件不全时页面显示 `MetaError`（`[data-field="meta.error"]`） | 规格 6.12.1；`tests/testthat/test-bapp-meta.R`、`srcts/test/builder-meta.test.tsx`、`tests/e2e/builder/meta.e2e.mjs` |
| BC-21 | 已加载一个空间数据集 | 给切片添加图片，首次加载完成 | 标志点可见。即使焦点切片编号没变，对齐面板也会随图片出现。覆盖不足时显示 BI-P11 | tests/e2e/builder/spatial.e2e.mjs |
| BC-22 | 图片未覆盖全部细胞 | 在预览里修改两个方向的缩放 | 配方收到对齐值，不新增后台作业。图片覆盖全部点后解除 BI-P11，可构建并打开 Viewer | tests/e2e/builder/spatial.e2e.mjs |
| BC-23 | 同一张图的预览与导出 | 分别旋转、翻转、缩放、平移及组合编辑并复位 | 编辑复用原有会话，不重新请求原图，预览和成品像素一致，复位恢复初始画面 | tests/e2e/builder/alignment.e2e.mjs |
| BC-24 | 两个切片、第一片设为像素范围 | Apply to all sections | 两片共享文件，独立保留范围和对齐 | tests/e2e/builder/picturelist.e2e.mjs |
| BC-25 | 已保存的样本列在新源中消失 | 载入失效的列名，再选择有效列 | BI-P15 阻止构建，更正后解除 | tests/e2e/builder/sectionlooks.e2e.mjs |
| BC-26 | 宽 8201 像素的图 | 构建后打开 View report | 显示原尺寸、缩小次数和新尺寸，用户可继续使用应用 | tests/e2e/builder/spatial.e2e.mjs |
| BC-27 | 59 个可用切片、1 个无效切片 | 滚动列表并去掉最后一项 | 显示无效原因，最多挂载 13 行，其余 58 项顺序不变 | tests/e2e/builder/sections.e2e.mjs |

---

## 4. 契约与功能清单的对应

| 契约 | 覆盖的功能清单条目 |
|---|---|
| CT-01 至 CT-06 | PRJ-116、PRJ-117 |
| CT-07 至 CT-11 | PRJ-111 至 PRJ-113、PRJ-134、LNK-081、LNK-084 |
| CT-12 至 CT-16 | PRJ-101、PRJ-102、PRJ-121、PRJ-125、PRJ-126 |
| CT-17、CT-18、CT-19 | EXP-011、SPT-001、SPT-002 与 Q-006 |
| CT-20 | 规格 10.5 |
| CT-21 | PRJ-118、规格 8.7 |
| CT-22 | PRJ-134、LNK-081、LNK-082 |
| PRJ-C-* | PRJ-001 至 PRJ-007、PRJ-101 至 PRJ-135 |
| EXP-C-* | EXP-001 至 EXP-018、EXP-021 至 EXP-024 |
| SPT-C-* | SPT-001 至 SPT-025、SPT-901、SPT-902 |
| LNK-C-* | LNK-001 至 LNK-084 |
| TRJ-C-* | TRJ-001 至 TRJ-020 |
| CLN-C-* | IMR-003、IMR-007 至 IMR-013、LNK-051 至 LNK-053 |
| TRK-C-* | TRK-001 至 TRK-017、LNK-061 至 LNK-063 |
| BC-* | 规格 6.11、10.5、6.13；`builder-input.md` 的问题编号 |

没有契约覆盖的功能清单条目（留给单元和模块测试，不进端到端）：纯静态文案（页面说明、Info 弹窗）、统计页的数值输出（S-09 的参考抓取和模块测试覆盖，不走 `__cnxProbe`）。

---

## 5. probe 需要的量（W-13、B-03 的输入）

规格第 11 节只列了五类（面板点数、指纹、选中的行号、图例条目、请求列表）。契约另外需要下列量；它们都是**只读**的，不暴露可写的东西。

| 量 | 用在 | 说明 |
|---|---|---|
| `page`、`panels[i].id`、`.space` | 全部页面契约 | 面板显示的是什么空间 |
| `panels[i].loaded`、`.state`（`loading`/`ready`/`empty`/`error`） | CT-01、CT-06、PRJ-C-05 | "稳定"的定义；空状态的原因文字 |
| `panels[i].nVisible`、`.nSelected` | CT-12 至 CT-16、LNK-C-03、TRK-C-02 | 扣掉隐藏、过滤、显示比例后画出的点数；其中被选中的数 |
| `panels[i].drawCount` | CT-01、CT-03、CT-20 | 累计重画次数；用来断言"没有迟到的重画"和"一帧内完成" |
| `panels[i].colorBy`、`.color{ramp,range,clip}`、`.colorOf(rows)` | CT-17、EXP-C-*、LNK-C-05、TRK-C-04 | 实际画出的颜色（与渲染一致），不是控件的值 |
| `panels[i].camera{x0,x1,y0,y1,rot}` | PRJ-C-02、PRJ-C-06、LNK-C-07 | 可见范围与三维旋转 |
| `panels[i].coords(rows)` | PRJ-C-02、SPT-C-01、TRJ-C-02、TRK-C-03 | 这些行**已上传**的坐标，用来核对坐标与参考一致、y 向下、过渡插值 |
| `panels[i].drawOrder(k)` | EXP-C-09 | 绘制顺序的前 k 个行号 |
| `panels[i].image`（`id`、`transform`） | SPT-C-05、SPT-C-06、TRK-C-08 | 底图与对齐参数 |
| `panels[i].overlays`（`hulls`、`edges`、`labels`、`highlight`） | SPT-C-08、TRJ-C-02、LNK-C-06 | 叠加层的数量与内容 |
| 图例条目的 `{label, color, count, hidden}` 和连续着色的 `{min, max}` | CT-01、CT-12、CT-19 | 规格只说"图例条目"，字段要定 |
| `selection{n, rows, visibleN, source}` | CT-06 至 CT-16 | `rows` 升序；`visibleN` 把隐藏和过滤考虑在内；`source` 是来源面板或 "Clonotype table" |
| `selectionSummary{total, composition[], clonotypes[], coverage[]}` | PRJ-C-04、PRJ-C-09、LNK-C-03、CLN-C-07 | 组成卡、克隆型读数、覆盖统计 |
| `table{open, nRows, columns, loading, error}` + `tableCells(rows)` | CT-07、CT-09、TRJ-C-04、PRJ-C-11 | 选中细胞表的内容；`tableCells` 取指定行的文字 |
| `lastExport{kind, nRows, names, json}` | CT-07、CT-11、CT-22、PRJ-C-10 | 最近一次导出（CSV、Excel、PNG、分享 JSON）的摘要；CSV/Excel 给行数和名字，JSON 给内容 |
| `filters{hidden, groups, pct}` | CT-05、CT-12、CT-13 | 隐藏的 level（按列名）、分组过滤、显示比例 |
| `controls`（基因、RGB 通道、拆分列、列数、变量候选、点大小等的当前值） | EXP-C-08、SPT-C-10、TRJ-C-07、TRJ-C-08 | 控件的值；不暴露内部状态对象 |
| `statusLine{shown, total}` | PRJ-C-05 | 页面状态行 |
| `errors[]` | 几乎所有契约 | 页面显示的错误加控制台错误 |
| `connection{ws, reconnects}` | CT-05 | websocket 状态 |
| `gpu{webgl2, software}` | CT-21 | 渲染环境（测试里要能强制关硬件加速） |
| `requests[]` 的字段：`kind`（`resource`/`derive`/`ws`）、`url` 或 `derive` 的 `kind`、起止时间、状态 | CT-05、CT-08、CT-20、SPT-C-03、EXP-C-03 | 规格只说"已发出的请求列表"；要能按 kind 过滤、按 URL 数 `cells/names` 的次数 |
| 测试侧开关：能拖慢指定资源（`cells/names`、坐标）的请求 | CT-06 至 CT-11 | 不属于 probe，是测试夹具（Playwright 的路由拦截） |
| `__bldProbe.buildState`、`.output` | BC-01、BC-06 | 见第 3.1 节 |

---

**L 组覆盖**（Linked views 页，`tests/e2e/linked/linked.e2e.mjs`，tiny 样例；真实数据集见 `tests/e2e/linked/reference.e2e.mjs`；单元侧 `srcts/test/linked.test.ts`、`srcts/test/shell.test.tsx`）：LNK-C-02、03、04、05、06、07、08，LNK-C-09 的"无 GPU 时面板数 ≤ 2"一半，CT-11、CT-13（Linked 页的数据集切换重置）、CT-22（Linked 页一侧），另加分享链接（L-04）和切回恢复（L-05，CT-09 的页面切换部分）。LNK-C-01、LNK-C-10 与 LNK-C-09 的"分面板基因数 × 空间数 > 12"在分支 `rebuild/lnk-parity-linked` 上实现了（`tests/e2e/linked/parity.e2e.mjs`、`srcts/test/linked-parity.test.ts`、`linked-ui.test.tsx`），取舍见 `issues-lnk-parity.md`；LNK-C-01 一处与字面不同：克隆面板和 Trekker 面板要在 "Clonal and Trekker" 里勾选才出现，不是打开页面就有（理由：LNK-C-02 要求 tiny 样例选 2 投影 2 section 时正好 4 个面板）。几处写法与契约字面不同，以这里为准：
- **颜色范围**（LNK-C-05）：`color.range` 是该列的类型 7 分位数（R、numpy 的默认，线性插值）：1–99% 是 Q(0.01) 到 Q(0.99)。参考文件里没有分位数，e2e 用原始列文件自己排序算；基因按全部细胞（没有值的算 0）算。`legend[0].bar = {label, ramp, min, max, clipped}`，几乎常数的列退回全范围、`clipped` 为假。
- **选区与 `nSelected`**（LNK-C-03）：`summary.coverage[i]` 是第 i 个面板里被选中的点数；探针的 `controls.rects` 给出每个面板在画布上的矩形和是否缩略（测试用来定位鼠标，也用来核对放大后的布局）。"同一帧"的测法：在页面里逐帧读探针，第一次看到 `selection.n > 0` 的那一帧里，所有面板的 `nSelected` 已经是最终值。选区会读一次 `cells/names.txt.gz`（静态文件，不经 R），为了让"保存视图"能在文件里列条码（CT-11）；除此之外选区不产生请求，没有 `derive`。
- **交叉高亮**（LNK-C-06）：`overlays.highlight` 只在"别的"面板里有值，指针所在面板为空；"悬停提示"开关是外壳的 Preferences 里的 "Cell tooltips"（`shell.prefs.tooltips`），页面据此调 `session.setTooltips`；关着时 `controls.tooltips` 为 false、不出现 `.cnx-cellcard`，其他面板的 `overlays.highlight` 仍有值。
- **保存与载入**（LNK-C-08、CT-11、CT-22）：保存视图的文件格式见规格 8.6。名字（选区细胞的条码）没取回前"保存视图"和"复制链接"不可用（按钮 `disabled`，画布上方的提示条 `[data-view-wait]` 写明在等什么）；`lastExport` 是 `{kind: "json", file, json}`（文件）或 `{kind: "link", url, withSelection, note}`（链接）。载入出错时 `errors()` 里有写明字段路径的信息（`$.state.panels[1].space.id "zzz" is not a section of this data set` 这一类），页面状态（选区、面板、相机）不变；`controls.viewNote` 是最近一次保存、载入、分享说的话（`{kind: "info" | "error", text}`）。
- **链接**（L-04）：`#view=<base64url(deflate-raw)>`，片段不发给服务器；长度上限 8000 个字符，选区太大时去掉选区重做并写 `note`，去掉还超过则报错。
- **切回恢复**（L-05）：同一数据集内换页再回来，视图（面板、相机、着色与颜色范围、过滤、隐藏、选区、外观、底图）与离开时相同，`requests` 不增加；切换数据集清掉全部保存的视图（与 CT-13 一致，见本文第 6 节第 3 条）。

## 6. 发现的规格问题与待确认

这些**没有改规格**；由主会话判断。

1. **选区在隐藏和过滤下的定义前后不一致。** PRJ-123 说"选区在改变…分组过滤后保持不变"，PRJ-102 说"隐藏的 level 也从选区里排除"，PRJ-126 说过滤作用于选区。规格第 8.3 节选区是行号位图、与可见性无关。本文按"存的选区 = 行号位图，不受着色和过滤影响；有效选区 = 选区 ∩ 可见"写（`selection.rows` 与 `selection.visibleN`），但这是**契约层面的决定**，需要规格第 8.3 节明确写一句。
2. **审计第 14 条的"参考面板"没有对应物。** 功能清单里只有免疫克隆的拆分有"全局面板"（IMR-010）；Projection 的拆分（PRJ-125）没有。CT-14 按"拆分不改变各面板的点数，隐藏扣掉可见数"写，CLN-C-04 的括号里记了待确认。
3. **数据集切换时页面状态重置，与规格"每页每数据集一个视图状态"并存。** PRJ-116 说切换后重置；规格第 8.3 节说视图状态每页每数据集一个对象（切回页面恢复，L-05）。CT-13 按"切换数据集再切回，隐藏的 level 全部可见"写，即数据集切换重置；"切回页面"（同数据集换页再回来）恢复。若要在切回数据集时恢复，要改 CT-13 和 PRJ-116。
4. **无坐标时的套索。** 旧实现的"首帧完成前套索"依赖占位帧；新设计没有占位值，CT-06 改成"没有坐标就没有可选的点，不报错"。
5. **`panels[i].colorOf(rows)` 是 probe 里最敏感的量**：它必须读渲染实际用的缓冲和色带，不能从控件值反推，否则 CT-17、EXP-C-07 变成自说自话。W-13 实现时要读 GPU 侧的数据（或渲染器保留的 CPU 副本）。
6. **旧的"ready 事件"和"renderKey"在新设计里不存在**，审计第 1、3 条里"2 秒内 ready 事件不再增加"改成了 `drawCount` 稳定。如果 W-07 不提供 `drawCount`，这两条要另想观察办法。
7. **`cnx_derive` 的失败路径在 CT-05 里依赖"断线时 R 不可用"**：规格第 9.4 节说资源或派生量失败时 Promise 被拒绝、面板显示错误和"重试"。CT-05 把这一条当作契约的一部分，P-04 要有对应的实现。
8. **Linked views 里"拆分 + 分面板 + 多 section"的面板数上限 12 与 100 并存**（LNK-006 和 PRJ-125）：契约 LNK-C-09 只测 12 的一条，100 的由 PRJ-C-07 测；两者怎么合并写进规格没有明说。

---

## 7. P-04 的落实（里程碑 M2）

测试在 `tests/e2e/projection/`（`npm run e2e`，在 `srcts/` 下；需要系统 Chrome 和 R）：`harness.mjs` 用 `tests/protocol-samples/tiny.cnx` 做数据集 A，复制一份改掉作者预设和 `cell_type` 的 level 名（加后缀 " (B)"，指纹因此不同）做数据集 B；起 R 的 Viewer，用 Playwright 开页面，只通过 `window.__cnxProbe` 观察。期望值读自样例文件本身（level、计数、编码、坐标），不取被测代码的结果。

**M2 覆盖**：PRJ-C-01、02、03、04、06；CT-01、02、03、06、12、13。C-02 之后另有 PRJ-C-12（设置抽屉；点背景只关抽屉，不穿透；拖动表头换边的指针拖动没有自动测，只测了按钮换边）。C-02 之后另有 PRJ-C-11（选中细胞表：行与列、按需取列、R 生成的 CSV/Excel；这一条同时第一次在真实 Shiny 会话里走通了派生量，发现并修了"答复在事件循环里读 reactiveVal 而失败"的错，R 单元测试补了一条）。CT-07/CT-09 里的"流式网格、`cells/names` 被拖慢"部分要等 Spatial 页和测试夹具，未测。C-04 之后另有 PRJ-C-10（下载的 PNG 宽高与画布的设备像素一致，`lastExport.kind` = `png`，图上的图例与屏幕上的一致：标签、颜色、计数相同，颜色的实心点在图里能找到）。C-03 之后另有 PRJ-C-08（悬停卡、点击钉住并选中该细胞、关闭保留选区、详情含每一列，不发 derive 请求；免疫组库和 Trekker 的附加内容等那些页面做了再补）。C-01 之后另有 PRJ-C-05（分类过滤和数值过滤叠加；一个列全去掉得到空面板和原因文字，留一个 level 就恢复）。

**G-01 至 G-05 覆盖**：EXP-C-01、04、05、06、08、10（tiny 样例，`tests/e2e/expression/expression.e2e.mjs`）；EXP-C-02、03、07、09 与 CT-17（11 个样例数据集，`tests/e2e/expression/reference.e2e.mjs`，逐数据集用数值参考里 20 个固定基因在 10 个固定细胞上的值核对 `colorOf`）。探针的 `legend` 在没选基因时是一条 "No gene chosen"；`controls` 的键：`projection`、`genes`、`missing`、`facets`、`scale`、`rgb`（RGB 关闭时为 `null`，空通道为 `null`）、`layout`、`topFirst`、`notice`。均值用的色带是 viridis，色阶下限固定为 0（没有"截取"，所以 CT-17 里的 clip 取默认）。多面板时 `drawOrder` 用第一个面板的顺序（绘制顺序按空间存，不按面板存）。EXP-C-10 的 100 ms 在测试里含探针往返，量到的是上界。EXP-C-09 的"一对位置相同的细胞"没有在参考里，改为对 10 个固定细胞两两比较：值大的一定排在后面。

**G-06 至 G-08 覆盖**：EXP-C-11 至 EXP-C-15、CT-06 与 CT-08 的 Gene expression 页部分，CT-10、CT-16（tiny 样例，`tests/e2e/expression/cells.e2e.mjs`，`npm run e2e:expression` 一并跑）；EXP-C-16（11 个数据集，`reference.e2e.mjs`，`stats/<名>/most-expressed-genes.json` 的百分数与 `tests/reference/<名>.json` 的计数）。探针新增 `charts()`（见上表）；`controls` 增加键：`tool`、`groupColumn`（分组小提琴用的列）、`expressionColumns`（页面此刻给卡和表的表达列名）、`preview`（悬停基因的卡，没有时 `null`）。选区在画布上把没选中的细胞调暗（`dimUnselected`），所以选区看得见。**未覆盖**：EXP-025（选中细胞图按变量比较，即 PRJ-005 在本页的形式）没做；RGB 模式下"选中与其余"的小提琴按选中/其余着色而不是按通道着色；EXP-C-14 的过滤条件只测了分类过滤。表里的表达列只有显示用的有效位数，与 R 的 CSV 比较时允许 0.01 的误差。

**SP-01 至 SP-08 覆盖**：SPT-C-01、02、03、05、06（tiny 样例，`tests/e2e/spatial/spatial.e2e.mjs`）；SPT-C-07 与基因着色、RGB（9 个空间数据集，`tests/e2e/spatial/reference.e2e.mjs`，颜色对数值参考里的固定细胞、Moran's I 对 `tests/reference/spatial/<name>.json`，后者由旧 `morans_i()` 在同样的细胞上算出）。SPT-C-09 的"两个面板共用隐藏状态"只有单元测试。**未覆盖**：SPT-C-04（Sample/ROI 未做）、SPT-C-08（组轮廓未做）、SPT-C-10（Spatial 的外观设置是页面自己的，未在 e2e 里与其他页对照）。探针新增：`panels[i].section`、`panels[i].image`（`id`、`level`、`transform`）；`controls` 的键：`sections`、`columns`、`sync`、`colorBy`、`mode`、`gene`、`channels`、`topFirst`、`moran`、`pointSize`、`opacity`、`pct`、`images`、`notice`。
偏差：（1）section 带图片时默认显示第一张图，选"无"后保持无（SPT-021 如此，SPT-C-05 的"未选图时没有图片请求"指选了"无"之后）；（2）一个 section 重新勾选时回到它的完整视图（含作者预设的旋转和翻转），不沿用旧相机；（3）Moran's I 的结果是 `{value, n, of}`，不只是数；（4）无 GPU 时同时只画 2 个面板，网格里在视口外的面板不读不画。

**M2 不覆盖**（依赖 GATE-A 之后才有的功能，不能现在写出会通过的测试）：

| 契约 | 缺的功能 |
|---|---|
| PRJ-C-07 | 拆分与多面板 |
| PRJ-C-09 | 选区图表 |
| CT-22 | 分享 JSON |
| CT-04、05 | 页面切换的状态恢复、断线重连 |
| CT-07 至 CT-11 | 选中细胞表与导出 |
| CT-14 至 CT-16 | 拆分、过滤与选区的相互作用 |
| CT-21 | 无 GPU 模式 |

**与第 0.2 节、第 6 节的偏差**

1. 图例在 probe 里按面板分组：`legend()` 返回 `[{panel, items:[{label, color, count, hidden}]}]`；契约里写的"`legend` 的 label 集合"读 `legend()[0].items`。
2. 列是按需加载的：切到一个还没用过的着色列会发一次取数请求。CT-12 要求"三步都不产生新的 requests"，所以测试先把第二个列用过一次（这是页面行为，不是缺陷）。
3. `legend` 里 `hidden` 对应的是**当前着色列**的隐藏。CT-12 的"隐藏记在列 X 名下"据此落实：`hidden` 按列名保存，但只有当前着色列的隐藏起作用（规格 8.4 已写）。P-02 原先的做法是别列的隐藏继续生效，与 CT-12 不符，已改。
4. Select 控件的选项用 `mousedown` 选中；端到端测试用 Playwright 的真实点击或页面内派发的 `mousedown`（`pick`，用于契约规定了操作间隔的 CT-01、CT-02、CT-03），不直接改状态。
5. CT-01 的"100 毫秒内"：新数据集的页面在加载完成前不显示着色控件，`pick` 在控件出现的第一时刻就操作；测试不断言这个间隔的大小，只断言结果。

**ST-01 至 ST-06 覆盖**（统计页，`tests/e2e/stats/`，观察点只有 `window.__cnxProbe.stats()`；这些页没有面板，所以没有 PRJ/EXP 那样的契约编号，验收对象是功能清单条目和 S-09 的参考）：

- **Data info**（`stats()`：`{kind: "data_info", ready, name, description, organism, date, source, cards: [{label, value}], samples: {column, total, missing, items: [{label, count, percent}]} | null, annotation: 同形 | null, candidates: [列名], explore: [{page, title, detail}]}`）：DIN-001 至 DIN-004、DIN-006、DIN-007 在 tiny 样例上逐项测；DIN-008 测"打开页面没有发往 `expr/` 和 `cells/` 的请求"；11 个样例数据集的细胞数、基因数、各分组的 level 数与参考一致（`tests/e2e/stats/datainfo.e2e.mjs`、`srcts/test/stats-datainfo.test.ts`）。
- **Groups**（`stats()`：`{kind: "groups", ready, groups: [列名], first, second, secondChoices, plot: "Bar chart" | "Sankey plot", percent, showTable, notice, composition: {kind: "bar", categories, series, values, percent} | {kind: "sankey", sources, targets, links: [[源, 目标, 数]]} | null, table: {columns, rows: [[level, 细胞数, ...各列]], percent} | null, metrics: {opened, tabs: [{metric, column, title}], tab, empty, groups: [{group, n, mean, q1, median, q3, lowerFence, upperFence, min, max, approximate}] | null}}`）：GRP-001 至 GRP-009、GRP-012 至 GRP-016 在 tiny 样例上逐项测；11 个样例数据集在 `srcts/test/stats-groups.test.ts` 里与 `tests/reference/stats/<名>/groups.json` 对表（长表/宽表计数与占比、全部细胞与 1000 细胞子集的小提琴 n、均值、中位数、最小、最大），端到端测试（`tests/e2e/stats/groups.e2e.mjs`）在 11 个数据集上核对页面列出的分组、提示语和第一对列的宽表行数与细胞数总和。
- **Marker genes、Most expressed genes、Enriched pathways**（R 做的页，三页同形；`stats()`：`{kind: "marker_genes" | "most_expressed_genes" | "enriched_pathways", ready, first: {label, value, choices: [{value, label}]} | null, second: 同形 | null, subgroup: 同形 | null, showAll: 布尔 | null, format: 布尔 | null, highlight: 布尔 | null, note, message, table: {columns, rows, info, total, unfiltered, pageLength, filters, columnMenu} | null, downloads: [文件按钮的文字]}`）：`ready` 在没有 `shiny-busy` 且有表（服务端分页的第一页已到、信息行以 "Showing" 开头）或有一句说明时为真；`table.rows` 是当前页显示的行（文字），`total` 是过滤后的行数，`unfiltered` 是过滤前的行数；页被隐藏时 `first` 等为 `null`。MRK-001 至 MRK-010、ENR-002、ENR-007、MEG-002 至 MEG-007 由 `tests/e2e/stats/rpages.e2e.mjs` 测；"每张存储的标记基因表的行数等于旧表"在 ms、eae 上逐表对（只有这两个真实样例有标记基因表）。

**ST-07 至 ST-16 覆盖**（R 做的非表页：Immune repertoire、HLA & TCR motifs、Extra material、Gene ID conversion、About；`tests/e2e/stats/{immune,hla,misc,tasks}.e2e.mjs`，观察点只有 `window.__cnxProbe.stats()`）：这五页同形，`stats()` 是 `{kind: 页 id, ready, controls: {<控件 id 去掉 "<页>-" 前缀>: {type: "select" | "checkbox" | "radio" | "number" | "text", value, choices?}}, texts: {<文字输出 id 去掉前缀>: 文字}, figures: {<图 id>: {traces: [{type, name, n}], message}}, tables: {<表 id>: {columns, rows, info, total, unfiltered, pageLength, filters, columnMenu}}, downloads: [按钮文字]}`。控件只列可见的；一组 radio 是一个控件（id 是组名）；表只认 id 以 `-table` 结尾、DT 信息行以 "Showing" 开头的；`ready` 在没有**可见**的 `.recalculating`（藏在 `conditionalPanel` 里的输出永远不算）且页有内容时为真。

- **Immune repertoire**（`kind: "immune_repertoire"`）：控件 `tab`、`receptor`、`definition`、`chain`、`group`、`order`、`scale`、`metric` 等；图 `figure`（每个单位一条轨迹，`name` 是单位名）；文字 `message`、`note`、`has_repertoire`。IMR-001、IMR-005、IMR-014 至 IMR-016 在 tiny 样例上测，对参考见 `tests/testthat/test-v2-compute-immune*.R`。
- **HLA & TCR motifs**（`kind: "hla_tcr_motifs"`）：控件 `tab`（associations、data_qc）、`allele`、`chain`、`feature_type`、`search`、`feature`；表 `summary`、`breadth`、`matrix`、`coverage`、`preview`、`mapping`、`qc`；文字里的 `has_untyped`、`has_unmatched` 是标志输出。
- **Extra material**（`kind: "extra_material"`）：控件 `category`、`file`、`sheet`、`plot`、`format`、`highlight`、`interactive`；表 `table`。
- **Gene ID conversion**（`kind: "gene_id_conversion"`）：控件 `organism`（mouse、human）；表 `table`（小鼠 53,379 行，人 58,288 行，`pageLength` 50，`filters` 为假）。
- **About**（`kind: "about"`）：文字 `version`、`citation_version`。
- **后台计算**（ST-16）：A 会话打开要算很久的页时，B 会话的请求照常应答；`tasks.e2e.mjs` 在两个会话上测，数字见 issues-st.md 第 11 节。主进程忙碌的段由 `serve.R` 的 `CNX_HEARTBEAT=1` 写进日志，`CNX_TASK_WORKERS` 设 worker 数。

**SP-05 覆盖**：SPT-C-11（`tests/e2e/spatial/spatial.e2e.mjs`，tiny 样例；单元侧 `srcts/test/overlays.test.ts` 与 `srcts/test/render.test.ts`）。

- 探针：Spatial 页每个面板有 `overlays: {boundaries: {available, on, polygons, vertices}, molecules: {available, on, genes, points, truncated}}`。`available` 是该 section 的清单里有没有这份数据；`on` 是开关；`polygons`、`vertices` 是此刻画出的多边形数与顶点数（开关关着或文件还没到时为 0）；`genes` 是已选基因里该 section 的基因字典有的那些（按字典的拼写），`points` 是画出的点数，`truncated` 是清单里该 section 的 `molecules.truncated`。`controls` 里另有 `boundaries`（开关）和 `molecules`（已选基因，开关关着时为空）。
- 画哪些细胞的轮廓：只画当前**画出来**的细胞，即没有被隐藏的 level、没有被过滤、也在"显示比例"之内的细胞（与 `nVisible` 同一个掩码）。轮廓是多边形的线框，顶点首尾相连，一个细胞可以有多个多边形（片段）；线宽是 1 个设备像素（WebGL 的线宽），颜色取 `--cnx-point-boundary`（深色主题另有值）。
- 分子点：开关 Molecules 打开后才读基因字典（`mol.genes.txt.gz`）并出现基因框；选了基因才读 `mol.bin`，整个文件只读一次，换基因只用 `start` 切出该基因的一段（单基因是文件数组的视图，不复制）。没选基因不画。点小（2 个 CSS 像素）、圆形、颜色取 `--cnx-point-molecule`。每个面板最多画 200,000 个点（写入器本来就把每个 section 限在这个数内，多基因合起来也不会超过）。
- `truncated` 为真时，设置里写一行 "A sample of the molecules is drawn (s_a: 400 of 5,000)."：写的是文件里的点数和原来的点数（`total_count`）；没有别的提示。
- 多个 section 同时在视口里时，基因框列出它们字典的并集；一个基因只在有它的 section 里画。
- 两个叠加层画在细胞点之上，同一面板、同一相机，不另开面板；三维相机的面板不画（Spatial 页只有二维）。

**T 组覆盖**（专科散点页，`tests/e2e/specialist/`，`npm run e2e:specialist`；数值核对在 `srcts/test/trajectory*.test.ts`）：

- Trajectory：TRJ-C-01 至 TRJ-C-08 全部覆盖（`trajectory.e2e.mjs`，tiny 样例加几个改过清单的变体）。TRJ-C-01 的"二选一"取两种都做：清单 `pages` 里没有 `trajectory` 的数据集没有这一页；`pages` 里有但没有受支持轨迹的，页面显示 "There is no trajectory to show."（`data-empty="trajectory"`）。夹具 `fixture-trajectory` 的六条轨迹对 S-09 的数值参考由单元测试核对（点数、边数、每个状态的 pseudotime、状态与分组、指标小提琴），e2e 只核对点数和边数。
- 探针的改动：`ProbePanel.lines: {segments}`（轨迹边、以后网络的边的条数），**代替**契约 TRJ-C-02 里写的 `overlays.edges`（`overlays` 的类型是 Spatial 页的 `{boundaries, molecules}`，不把别的页的叠加层塞进去）；`stats()` 在 Trajectory 页返回 `{distribution, states, metrics}` 三个对象，每个有 `opened`（这个区块是否已经靠近过屏幕）；`controls` 的键：`method`、`name`、`colorBy`（`state`/`pseudotime`/列名）、`methods`、`names`、`variableChoices`、`groupLabels`、`pointBorder`、`keepSquare`、`pointSize`、`opacity`、`pct`。`panels[i].space` 是 `traj:<方法>/<名字>`。
- TRJ-C-05 的"首次打开只发投影需要的请求"：页面首次画出时，请求只有清单、`traj/<id>/` 的文件和默认着色列；视口矮于 700 px 时三个区块都不在屏幕附近，`stats().*.opened` 为 `false`。区块按 `distribution`、`states`、`metrics` 的顺序滚进视口后各自读自己的列。
- TRJ-C-07 里的 `variable_to_compare` 读法见 `issues-specialist.md` 第 1 节第 2 条。
- **未覆盖**：TRJ-007 的组标签、点边框、保持方形、Split by（Projection 页还没有，见 issues-specialist.md）；TRJ-010 分享按钮；TRJ-C-04 的"表里的颜色高亮开关"。
- Clonal UMAP：CLN-C-01 至 CLN-C-05、CLN-C-07 覆盖（`clonal.e2e.mjs`，tiny 样例）；各档计数对数据文件另行数出的数（vitest 与 e2e 各一份），大数据（tcell 加合成免疫块，397,810 个细胞）的图例六行对 R 的计数逐项相等，见 `measure-specialist.md`。CLN-C-04 的"隐藏一个等级"取 `issues-specialist.md` 第 2 节第 1 条的读法；有 NA 的分组列用把 `stage` 加进 `groups.columns` 的变体测。没有图形硬件时分屏只画 2 个面板，e2e 先勾选"Show all panels"。
- 探针的改动：`ProbeSummary.clonotypes: [{rank, clone, selected, size}]`（选区读数，最多 8 行，`clone` 写成 "Clone N"）；`panels[i].space` 是 `clonal:<TCR|BCR>`；`stats().clonal` 是 `{receptor, definition, cellsWithReceptor, levels, shownPanels, withReceptor, lead}`；`controls` 的键：`receptor`、`receptors`、`projection`、`projections`、`splitBy`、`splitChoices`、`definition`、`showBackground`、`notice`、`groupLabels`、`pointBorder`、`keepSquare`。拆分时 `panels[i].label` 是面板标题。
- **未覆盖**：CLN-C-06（组标签、点描边、保持方形：Projection 页还没有）、CLN-C-08（Linked views 里的克隆面板还没有）。
- Motif network（HLA 页的第一个选项卡）：contracts.md 原来没有 HLA 契约，T-03 定义 HLA-C-01 至 HLA-C-07，全部在 `hla.e2e.mjs` 覆盖：HLA-C-01 页面只在清单有 `hla` 时列出、副标题为固定句子；HLA-C-02 默认链 TRB（`controls.chains` = [TRA, TRB]）、切到只有 1 个节点的 TRA 显示 "No CDR3 motif clusters..." 提示、守卫链显示写入器的原话且不画；HLA-C-03 滑块与"显示孤立点"改变的节点数、边数（`lines.segments`）、基序数（`stats().network.motifs`）与 `tests/specialist-fixtures/motif-reference.json` 相等，且不发请求；HLA-C-04 换着色不改节点和边、不发请求，基序多于 12 个时图例 Auto 隐藏，Always show / Hide，MHC 与来源样本的固定颜色；HLA-C-05 节点直径（`stats().network.diameters`）和设置里的 "Node size" 比例；HLA-C-06 悬停卡片标题为 CDR3，行为 Cells、Motif、Max mismatches、V gene、J gene；HLA-C-07 框选按节点计数、选区细胞为节点代表的细胞。
- 探针的改动：`panels[i].space` 是 `network:<链>`；`controls` 增加 `chain`、`chains`、`minSize`、`showUnconnected`、`colourBy`、`colourChoices`、`legend`、`nodeScale`、`message`；`stats().network` 是 `{chain, nodes, edges, motifs, unconnected, selectedNodes, minSize, showUnconnected, legendOff, message, nPoints, shown, lead, diameters}`。
- Network data（HLA 页的第二个选项卡，ST-12）：HLA-C-08 至 HLA-C-11 在 `hla.e2e.mjs` 覆盖。HLA-C-08 三个选项卡的顺序，节点粒度的列、细胞粒度的列，没有网络的链写明原因且没有表和下载；HLA-C-09 链、最小基序大小、孤立点跟着 Motif Network 变（不发请求，行数等于 `motif-reference.json` 的节点数；motif cluster 编号对 `network-table-reference.json` 的核对在 vitest `hla-table.test.ts`），图上选的节点就是表的行、回到图时选区还在、清除后回到全部；HLA-C-10 每页 25 行、列过滤回到第一页、表头排序、samples 单元格是第一个样本加省略号（悬停是完整列表，过滤看完整列表）、样本名里的 HTML 按文本显示不执行（`window.__owned` 不出现）；HLA-C-11 Download CSV 是表当前列出的行（含过滤）、全部列、完整样本列表、文件名随粒度，空表只有表头。
- 探针的改动：`stats()` 在 Network data 页返回 `{kind: "hla_network_table", ready, chain, chains, grain, grains, unit, minSize, showUnconnected, selectedNodes, message, columns, rows, total, unfiltered, pageLength, page, filters, sorting, exported}`。
- 分析包（HLA-019，R 页签）：`tests/e2e/stats/hla.e2e.mjs` 点 "Download analysis (tables + manifest)"，读 zip（`helpers.mjs` 的 `readZip`），核对文件名、6 个文件、tiny TRB 的 5 个节点 3 条边 2 个基序、manifest 字段、最小基序大小 3 时 3 个节点、切到 TRA 时 0 条边；R 侧 `test-v2-compute-hla-package.R`（与旧 `hla_*` 逐项相等）和 `test-v2-module-hla.R`。
- **未覆盖**：按 V 基因拆分、allele/pair 范围、队列筛选、HLA 携带者着色（ST-10 至 ST-12 的这几项，见 `issues-specialist.md` 第 3 节与 `issues-st.md` 第 13 节）。
- Trekker：TRK-C-01 至 TRK-C-08 全部在 `trekker.e2e.mjs` 覆盖（14 个用例），数值对 `tests/specialist-fixtures/trekker-reference.json`（由 `make-trekker.R` 从真实的 `demo_trekker.crb` 数出，1,000 个核；组织学图片是合成的）。TRK-C-01 的"没有 Trekker 的数据集"用 tiny 去掉 `trekker` 的变体；TRK-C-02 加 tiny 样例（60 个核）和单面板的坐标核对；TRK-C-03 的 0、0.5、1、0.25、0 各点的 `coords` 对另算的帧相等，并断言 `controls.gpu` 每次移动只多一次 N 字节的上传（没有坐标）、`stats().trekker.uploads` 不变，另有一个用例在 0.5 处点选；TRK-C-04 用 spatial_purity、xspace_concordance、position_confidence、Dgkb、Myelination 的范围；TRK-C-05 点第 3 个核，另点一个有证据图的核；TRK-C-06 的位置表、来源行、示例图张数、Moran 的排名与 I 值；TRK-C-07 的淡化恰好 200 个核，`colorOf` 为 9 位；TRK-C-08 的图片不透明度、显示开关、旋转不发请求，没有图片的变体里 `controls.picture` 为 `null`。
- 探针的改动：`panels[i].space` 是 `trekker:space`、`trekker:umap` 或 `trekker:transition`（过渡面板的 `label` 为 "UMAP → Spatial"）；`controls` 增加 `view`、`mix`、`colourBy`、`colourChoices`、`gene`、`meta`、`dissolve`、`evidence`、`picture`（没有图片时 `null`）和 `gpu: {bufferUploads, bufferBytes}`（到目前为止送进 GPU 缓冲的次数与字节）；`stats().trekker` 是 `{view, nuclei, mix, colour, gene, meta, suggested, metaChoices, fields, types, clusters, dissolved, evidence: {on, nuclei}, moran, inspector, insights: {open, tab}, uploads}`，其中 `inspector` 是当前检查器的 `{row, title, barcode, tissue, umap, positioning, evidence, meta}` 或 `null`。
- **未覆盖**：TRK-010 的外部图片配置、TRK-016 的信息按钮、邻域与免疫信息、Linked views 里的 Trekker 面板、没有 QC 记录/Moran 表/证据图时的提示文字；见 `issues-specialist.md` 第 4 节。
- 与统计页合并：`immune_repertoire`、`hla_tcr_motifs` 的页面是散点页加第二个选项卡（"Repertoire statistics"、"Association and QC"，装着 R 出的整页），IMR/HLA 的统计契约在那个选项卡里验证；打开这两页做统计契约时要先点该选项卡（见 `issues-specialist.md` 第 5 节）。

## 专科页对齐（FP-04 至 FP-06，`issues-specialist-parity.md`）

- 新的派生值 `hla_typing`：无参数，答案 `{typing, source_type, unit, alleles: [{allele, locus, class, n_carrier, n_noncarrier, n_untyped, carriers, non_carriers}]}`（JSON，自成一个文件）。携带者的判定与 Associations 选项卡相同（`vapp_hla_status()`）；只用库里存的分型，Data & QC 选项卡上传的分型不进 Motif Network。清单的 `hla.typing` 为假时浏览器不发这个请求。
- 新的派生值 `trekker_image`：无参数，答案 `{image: false}`，或 `{image: true, url, width, height, label?, bounds?, viewport_bounds?, align?}`；`url` 是 `<前缀>/derived/<指纹>/trekker-<内容哈希>.png|jpg`。图片来自应用设置里该数据集的 `trekker_image: {file, label?, bounds?, viewport_bounds?, align?}`（`file` 相对应用目录，PNG 或 JPEG，`bounds` 为 `[xmin, xmax, ymin, ymax]`，单位同核的坐标；缺 `bounds` 时按图的长宽比放进核的范围正中）。浏览器端图片优先于数据集里自带的那张，自带的留在设置的 Picture 选择里。`Dataset.url()` 对已经是完整地址（以 `/`、`//` 或协议开头）的路径原样返回。
- `viewport_bounds` 使用与 `bounds` 相同的四个数值和严格递增的两个区间，只指定初始视野。它不改变组织图与点的对应关系，也不改变 UMAP。Trekker 与 Linked views 在登记空间面板前读取该值。
- `align` 是可选的非空对象。图片绕中心按 `scale_x`、`scale_y` 正数比例缩放，按 `flip_x`、`flip_y` 布尔值翻转，按 `rotation` 逆时针旋转，最后按 `dx`、`dy` 平移，y 正向朝上。`opacity` 在 0 到 1 之间。未指定的变换取恒等，手动调整仍只影响本次会话。非法区间、零缩放、非布尔翻转、重复或未知字段在读取设置时拒绝。
- 配方新增 `content.hla`：`receptor_key`（`cdr3` 或 `v_gene+cdr3`）、`tcr_selection`、`tcr_selection_detail`、`observation_unit`（`cell` 或 `analysis_unit`）、`lineage_column`；引擎在摄取和附加免疫库时把它们交给 `add_hla()`。
- HLA 范围（scope）的契约：范围内的图是全细胞图在"有范围内细胞的节点"上的诱导子图（汉明距离 1 的边只由 CDR3 对决定，与重建等价），版面沿用全细胞图的位置；队列筛选在浏览器里按元数据列做；Class II 一侧只有 HLA-DRB1；配对需要谱系列。探针：`controls.network` 增加 `scope`、`allele`、`pairI`、`pairII`、`cohort`、`scopeNotes`、`cohortLine`、`alleles`、`cellsInScope`；Network data 的快照增加 `scrolled`、`scope`、`scopeNotes`，滚动模式（超过 25,000 行）下 `pageLength` 为 `null`。
- HLA 页是四个并列选项卡（Motif Network、Network data、HLA Associations、Data & QC）；后两个由 R 页签装载，隐藏的单选钮由 TS 设置。
- Trekker 页头：标题 Trekker、副标题 `[data-subtitle=trekker]`、Info 对话框（带示意图 `svg[data-figure=trekker]`）；`controls.picture` 现在是 `{id, label, external, shown, opacity}`。
**FP-13 覆盖**（轨迹进 Projection 页和 Gene expression 页的投影下拉，Gene expression 页的 Share 里的 PNG；`tests/e2e/projection/trajectory.e2e.mjs`、`tests/e2e/expression/share.e2e.mjs`，`npm run e2e:fp13`；单元侧 `srcts/test/trajectory-space.test.ts`、`srcts/test/select-groups.test.tsx`）：

- 下拉的内容（FPT-C-01）：投影之后是轨迹，名字写成 `<method> // <name>`（method 是清单里的方法名原样，旧页同写法，如 `paga // paga_1`），只列 Trajectory 页认得的方法（`methodChoices`，顺序同清单）。有轨迹时下拉有两个标题 "Projections"、"Trajectories"（标题不是选项，`role=presentation`，不能选，键盘上下跳过它）。没有轨迹（或只有不认得的方法）时：Projection 页是没有标题的平列表（旧 Overview 页就是平列表）；Gene expression 页仍有 "Projections" 一个标题（旧页的分组列表空了一组，只剩第一组的标题）。
- 选中轨迹后（FPT-C-02）：空间 id 是 `trajectory:<清单里的轨迹 id>`（不会与投影 id 相撞），探针 `panels[i].space` 是 `traj:<method>/<name>`（与 Trajectory 页同写法），`controls.projection` 是空间 id。只画轨迹上的细胞，位置是 Trajectory 页读到的那份坐标（`traj/<id>/xy.f32`，同一个读取函数 `loadTrajectory`），轨迹的边画在点之下，颜色与线宽同 Trajectory 页；`panels[i].lines.segments` 是边的条数（没有边的轨迹没有 `lines`）。不在轨迹上的细胞按"隐藏"处理：`nVisible`、状态行 `shown`、图例计数、`drawnRows`、选区（套索、框选只会选到轨迹上的细胞）、表、表达图表都只算轨迹上的细胞；`nPoints` 与状态行 `total` 仍是数据集的细胞数。"显示比例"是全体细胞的一个固定子集，在轨迹上取到的是其中属于轨迹的那些。换回投影后每个细胞都画出，没有边。
- 卡片（FPT-C-03）：悬停或点击轨迹上的细胞，卡片多两行 `State`、`Pseudotime`（两位小数），与旧 Gene expression 页的悬停一致。
- Gene expression 页的 Share（FPT-C-04）：页头 "Share" 按钮在 "Settings" 之前，打开 "Share view" 对话框，里面有 "Image" 一节和 "Download PNG"（与 Projection 页同一个 `ShareButton`、`ShareDialog`）。PNG 与画布同大（设备像素），文件名 `gene-expression-<空间名>-<时间>.png`；每个面板在左上角写面板名，有色标的面板（一个或几个基因的表达着色）紧接着写色标：最小值、viridis 渐变条、最大值（数字写法同屏幕上的，`toPrecision(4)`）；没选基因的面板写 "No gene chosen"，RGB 的面板写 "RGB"，二者没有色标；左下角写坐标轴范围（同 Projection 页的写法）。探针 `lastExport()`：`{kind: "png", file, width, height, legend: null, note, keys: [{label, min, max}]}`，没有色标的面板 `min`、`max` 为 `null`。
- 探针的改动：`ProbePngExport.keys`；Gene expression 页的面板也有 `lines`。
- **未覆盖**：轨迹空间里选中细胞的表没有 `State`、`Pseudotime` 列（Trajectory 页的表有）；Gene expression 页的 Share 里没有 JSON 视图配置（Projection 页的 Share 里目前也只有 PNG）；RGB 面板的 PNG 不画三个通道的色标。

## 无 WebGL2 的 Canvas 2D 后备（FP-11，`issues-fp11.md`）

补充 CT-21（那一行不改）和 W 组的渲染契约（W-07、W-08 的读像素测试对后备同样成立，下面逐条写明）。

- **选择**：`createRenderer(canvas)` 先试 `getContext("webgl2")`；返回 `null` 或抛错时在同一个画布上取 2D 上下文，返回 `Renderer` 接口的同一个实现（`srcts/src/render/canvas2d*.ts`），页面、状态、`derive`、`interact` 不知道换了后端。`getContext` 仍只在 `render` 模块里。软件渲染的 WebGL2（SwiftShader、WARP）仍走 WebGL2。
- **探针**：`gpu()` 是 `{webgl2, software, backend, capped}`。WebGL2 页：`{webgl2: true, software: 视渲染器名, backend: "webgl2", capped: 0}`；后备页：`{webgl2: false, software: true, backend: "canvas2d", capped: n}`，`n` 是上一帧里因点数上限而没画全的面板数（没有页面的统计页仍是 `{webgl2: false, software: false}`，没有 `backend`）。后备的 `software` 为真，所以 CT-21 的"没有 GPU 时同时只画 2 个面板、有提示、可在设置里解除"对它同样成立。
- **点的上限**（后备独有，规格 8.7）：每个面板最多画 100,000 个点；相机在 200 毫秒内动过时最多 20,000 个；超过时在要画的点（扣掉隐藏、显示比例之外、没有颜色的）里取固定随机序号最小的那些，顺序不变，面板右下角写 "Showing N of M cells (no WebGL2)"。相机停下 200 毫秒后重画一次，补回 100,000 个（`drawCount` 因此多一次）。线、多边形、底图不限。
- **W-07/W-08 在后备上的对应**：分类色、隐藏的 level、数值色带（缺失值为灰 `#b3b3b3`）、三基因按各自最大值归一、隐藏标志、绘制顺序（后画的在上）、不选中的点按 0.2 淡化、显示比例（按固定随机序号，与 WebGL2 取同一批点）、y 向下的 section、`mix` 的两处位置插值、每点自己的大小、三维相机（点落在 `project3` 算的位置，近的略大）、底图（仿射含旋转、不透明度）、折线、多边形、叠加的点、点的外环（边框、`rim`）、`snapshot`（返回按 alpha 预乘的字节，设备像素）、面板挪动或删除后原处清空、显示 `dpr`：都有读像素的测试（`srcts/test/render-canvas2d.test.ts`，在 `--disable-3d-apis` 的 Chrome 里），并与 WebGL2 画同样的场景对比：整块面板有 5% 以内的像素相差超过 64（点的边缘不是同一批像素；本机实测 0 到 2.7%，13 个场景），孤立的点在 2D（平移、缩放、旋转、翻转）和 3D 相机下的墨迹中心相差不到 0.3 像素、墨迹量相差不到 10%。
- **页面级**（`tests/e2e/canvas2d/canvas2d.e2e.mjs`，`npm run e2e:canvas2d`，Chrome 参数 `--disable-3d-apis`，另开带 WebGL2 的 Chrome 做对照）：Projection、Gene expression（无基因、一个基因、三基因 RGB）、Spatial（单 section 加 `rgb` 底图、加细胞轮廓）、Linked views 的画布与 WebGL2 页相比，相差超过 64 的像素不到 0.05 至 0.12；`gpu` 为上面的形状；状态、点数、可见点数、`color` 与 WebGL2 页相同；后备页上悬停出卡片并可钉住选中、套索选出框里的细胞并与 `nSelected` 一致、PNG 与画布同大且逐像素等于画布叠在页面背景上（图例框处除外）。
- **没有的**：点数上限在页面级没有 e2e（tiny 样例只有几百个细胞），只有读像素测试用 `maxPoints` 选项覆盖；其余未测项见 `issues-fp11.md`。

## 瓦片层（VIV-13，`srcts/src/render/tiletypes.ts`）

大显微图（清单里 `kind: "tiled"` 的图片）交给渲染器的方式。`render` 只收"解码后的样本"：页面把清单和视图状态翻译成 `TileLayer`（`PanelSpec.tiles`），把 `store` 解出的瓦片用 `putTile` 放进来；选哪些瓦片、何时取、取消，是 `derive`（VIV-13b）和 `pages/spatial`（VIV-13e）的事，渲染器不取数、不留 CPU 样本。两个后端（WebGL2：VIV-13c、13d；Canvas 2D：VIV-13h）实现同一份约定；WebGL2 的纹理缓存见本节末的"WebGL2 的瓦片缓存"（VIV-13c），Canvas 2D 的做法见本节末的"Canvas 2D 的瓦片合成"（VIV-13h）。

**接口**（`Renderer`，`render/index.ts` 导出）：

| 项 | 约定 |
|---|---|
| `PanelSpec.tiles?: TileLayer` | 画在 `image` 之上、点之下；`image` 与 `tiles` 可同时给 |
| `putTile(image, key, tile)` | `image` 是 `TileLayer.id`。`tile` 为 `null` 表示文件里没有这一块：之后 `hasTile` 为 `true`，这一处什么也不画，也不退到更粗的层去补。已有的同键瓦片被替换。键超出该层的范围、样本类型不是图的 `dtype`、已有 `TILE_IMAGE_LIMIT`（4）张图时再放第五张，抛 `RenderError` |
| `hasTile(image, key)` | `putTile` 放过且之后没被淘汰、没被 `dropTiles` 清掉 |
| `dropTiles(image)` | 释放这张图的全部瓦片 |
| `tileStats()` | `{images, tiles, bytes, uploads, evictions, drawn}`（调试与测试用；`bytes` 不超过 `TILE_BUDGET_BYTES`） |

**类型**：`TileLayer`（`id`；`matrix` 是第 0 层像素到 section 坐标的六个数，含剪切、已含用户对齐，与 `ImageLayer.matrix` 同义；`opacity`；`width`、`height`、`dtype`、`rgb`；`levels[{width, height, tileW, tileH}]`；`channels[{index, visible, color, min, max, colormap, side}]`；`plane {z, t}`；`split?`）、`TileKey {level, x, y, z, t, channel}`（`level`、`x`、`y` 是 `derive` 的 `TileRef`，`levels[]` 的元素是 `derive` 的 `TileLevel`：几何只在 `derive/tiles.ts` 声明一次，`render` 导入并再导出；`derive` 不能导入 `render`，所以方向只能这样）、`DecodedTile`（与 `store` 的同形：`{width, height, samples, data}`，`render` 不能导入 `store`，两份结构相同，`srcts/test/tile-types.test.ts` 核对互相可赋值）。缺字段（没有 `levels`、`channels` 为空、`min` 不小于 `max`、`rgb` 图没有通道 0）时两个后端都给明确的 `RenderError`，不用默认值补。

**常量**：`TILE_BUDGET_BYTES` 256 MB（渲染器里瓦片的字节预算）、`MAX_TILES_PER_DRAW` 256、`MAX_INFLIGHT` 6、`TILE_IMAGE_LIMIT` 4、`CANVAS2D_MAX_CHANNELS` 8。

**边缘瓦片**：图的右边和下边的瓦片是整块存的（`tileW x tileH` 个样本），超出该层 `width`、`height` 的部分不画（读像素时只当没有）。条带层是一块宽的瓦片：`tileW` 等于层宽，`tileH` 是虚拟瓦片的行数，最后一个虚拟瓦片只存实有的行（`DecodedTile.height` 比 `tileH` 小）。`DecodedTile.height` 行以外没有样本，不画。

**一个通道一个像素怎么变成颜色**（参考实现 `srcts/test/helpers/tile-reference.ts` 与两个后端都这样做，与 8.8.0 相同）：

1. 面板上的设备像素，取其中心，经面板的变换和 `matrix` 的逆变换，得到第 0 层的位置 `(u, v)`；落在 `[0, width) x [0, height)` 以外的不画（背景）。
2. 取样是最近邻：该层的像素是 `floor(u levelWidth / width)`、`floor(v levelHeight / height)`；该通道在 `levels` 里（最细的优先）第一个已有这块瓦片的层给出样本。`putTile(…, null)` 的位置不再往粗层找。
3. 样本过窗口：`v = (sample - min) / (max - min)`，钳到 0 至 1，再 `k = floor(v 255 + 0.5)`（0 至 255）。
4. 颜色：有 `colormap`，查 256 级表（`colormaps.ts`，`k` 级是 `colormapColor(name, k / 255)` 取整），低于窗口下端的样本也取表的第 0 项；没有 `colormap`，是 `color` 乘 `k / 255`（黑到 `color`），样本不高于 `min` 的什么也不加。
5. 各通道相加，红、绿、蓝各自钳在 255；图范围内（有任一可见通道的瓦片）每个像素不透明（黑底），没有瓦片的地方透明。有 `split` 时 `side` 为 `left` 的通道只画在线的左边（设备像素中心小于线）、`right` 的只画右边（中心在线上算右边）；线的位置与方向见下面"拆分线"一节。
6. `opacity` 乘合成结果，再与面板背景按 alpha 合成（Q-016 第 1 条，待确认）。
7. `rgb` 图：只有通道 0，没有窗口和色带，红、绿、蓝直接取前三个样本（16 位的取 `round(v 255 / 65535)`），第四个样本忽略，一律不透明。

**读像素判据**（13c、13d、13f、13g、13h、13i、13j 共用）：面板固定 256 x 192 CSS 像素，DPR 1 和 2 各一遍；夹具是 `srcts/test/helpers/tile-fixture.ts` 的合成金字塔（每个像素的值有解析式，瓦片边界、层、通道、Z、T 都能分辨；边缘瓦片超出层的部分填一个不会出现在图里的值，画出来就看得见）；真实 Chrome 加 SwiftShader（沿用 `render.test.ts` 的做法，没有 Chrome 时跳过），`renderer.snapshot(rect)` 读出，与 `renderReference(…)` 逐像素比：整数缩放、不旋转的视图，每个通道的差不超过 1（0 至 255）；旋转、剪切、非整数缩放的视图，差大于 2 的像素不超过 0.5%（Canvas 2D 为 1%），且都落在瓦片边或图边的一个像素内。参考实现和两个后端都用 256 级查表（值先量化到 0 至 255 再查）。参考实现只在测试里，除 256 级色带表外与生产代码不共用代码；色带表另与 8.8.0 的 `colormapColor` 在 t 取 0、0.25、0.5、0.75、1 时逐个比（相差不超过 1，`srcts/test/colormaps.test.ts`）。

**WebGL2 的瓦片缓存**（VIV-13c，`srcts/src/render/tilecache.ts`，`TileCache`；`renderer.ts` 只委托）：

- **纹理**：每个瓦片每个通道一个纹理，键是 `图|z|t|层|列|行|通道`；`UNPACK_ALIGNMENT` 上传时设 1。样本类型到格式：u8 R8UI、i8 R8I、u16 R16UI、i16 R16I、u32 R32UI、i32 R32I、f32 R32F（最近邻取样，整数纹理用 `usampler2D`/`isampler2D`）；`rgb` 的 u8 用 RGB8（3 个样本）和 RGBA8（4 个样本，按 0 至 1 的 `sampler2D` 读），16 位的用 RGB16UI、RGBA16UI。字节数按宽 x 高 x 每像素字节记（`TileTexture` 带 `sampler`，13d 据此选着色器）。
- **归属**：瓦片属于图，不属于面板：同一张图在几个面板里共用，只上传一次；`removePanel` 不丢瓦片；`dropTiles(图)` 和 `dispose` 才删纹理。`putTile(…, null)` 只记"没有这块"（`hasTile` 为真，没有纹理，不占字节，不重取）。同键再放一块则替换（同一个纹理对象重新 `texImage2D`）。
- **预算与淘汰**：预算 `TILE_BUDGET_BYTES`（`RendererOptions.tileBudgetBytes` 可改，给测试用）。放一块之后超出则按"最近一次被画"的最久未用淘汰；刚放进来的那块、被面板点名的块不淘汰，所以全被点名时可超出预算一块。面板用 `TileCache.pin(面板 id, 图, 键…)` 点名它这一帧要画的块（替换它上一次的点名，也算"被画"），13d 在画之前调，`removePanel` 取消该面板的点名。多级的图的最粗层常驻，只要所有图的最粗层字节合计不超过预算一半（Q-016 第 5 条，按最近用过的图先算）；一级的图没有更粗的层可退，不适用。
- **图的个数**：已有瓦片的图最多 `TILE_IMAGE_LIMIT`（4）张；第 5 张图的 `putTile` 抛 `RenderError`（写明已有哪几张），已有的图不动；`dropTiles` 腾出位置后可再放。
- **检查**：`checkTileLayer`（`render/tilelayer.ts`，两个后端共用）在 `setPanel` 收到 `tiles` 时检查字段，缺字段、`levels` 或 `channels` 为空、`min` 不小于 `max`、`rgb` 图不是只有通道 0、矩阵奇异、不透明度越界等都抛 `RenderError`，写明字段；`putTile` 检查键的范围（图已在某个面板里时按其 `levels`）、样本类型和样本数与图的 `dtype`、`rgb` 一致、瓦片宽等于该层 `tileW` 且行数不超过 `tileH`、数据长度。出错时不动已有的瓦片。
- **探针**：`gpu()` 在渲染器收到过瓦片数据（`tileUploads` > 0）之后多出 `tileTextures`、`tileBytes`、`tileUploads`、`tileEvictions`（`Renderer.stats` 里一直有这四个字段，初值 0）；没放过瓦片时 `gpu()` 仍是 `{webgl2, software, backend, capped}`。
- **上下文丢失**：`putTile` 在上下文丢失后抛 `RenderError`（"the WebGL2 context is lost…"），`dispose` 不抛；丢失后页面要换渲染器并重新放瓦片。

**WebGL2 的多通道加色绘制**（VIV-13d，`srcts/src/render/tiledraw.ts`、`tileshaders.ts`；`renderer.ts` 的 `drawPanel` 在 `pictures.draw`（底图，`imagelayer.ts`）之后调 `TileDrawer.draw`，点和叠加层仍在其后）：

- **选瓦片**：渲染器自己用 `derive` 的 `visibleTiles`（`maxTiles` 为 `MAX_TILES_PER_DRAW`）选这一帧要画的层和瓦片，页面不用告诉它；选中层的瓦片加最粗层的全部瓦片。即使最粗层也超过 256 块（`truncated`）时 `flush` 抛 `RenderError`（写明图的 id）。三维相机的面板不画瓦片。
- **每个可见通道一趟**：一块瓦片是一个四边形（顶点着色器按"层像素 -> 第 0 层像素 -> `matrix` -> 相机"变换，含剪切；四边形只盖该层的宽高以内、已存行数以内的部分，所以边缘瓦片的补位值和条带层最后一块不存在的行不会画出来）。片元着色器由像素反推出该瓦片自己的 texel（`texelFetch` 最近邻，`usampler2D`、`isampler2D`、`sampler2D` 按 `TileTexture.sampler` 选），只在落在瓦片内时才画，所以相邻瓦片不会重复叠加；样本过窗口 `(v-min)/(max-min)` 钳到 0 至 1，量化成 0 至 255，查 256 级表（通道色：`fadeBytes`；色带：`colormapBytes`，表按"色带名或颜色"缓存，最多 48 张），输出不透明。通道之间 `blendFunc(ONE, ONE)` 相加，红绿蓝各自钳在 255，alpha 钳在 1。32 位整数样本在着色器里转成 float，超过 2^24 的值有舍入（窗口宽时至多差一级）。
- **先粗后细的效果用深度做**：同一通道里，选中层的瓦片先画并写深度，最粗层的瓦片后画、在已被细层画过的地方深度测试失败，所以细层盖住粗层而不是与之相加；细层某块还没到（`hasTile` 为假）的地方显示最粗层。文件里没有的块（`putTile(…, null)`）只写深度不写颜色，这一处什么也不画，也不退到粗层。每个通道开始前清深度。
- **改设置不取数不传瓦片**：`visible`、`color`、`min`、`max`、`colormap` 只改 uniform 或查表（颜色或色带第一次出现时传一张 256x1 的小表，计入 `stats.textureUploads`，不计 `tileUploads`），重画一帧；`tileUploads` 不变。
- **不透明度与底色**（Q-016 第 1 条，待确认）：面板背景透明、不透明度为 1、没有 `image` 时，通道直接加进清空的面板；否则（有底色、有底图、`opacity` 小于 1）先加进一张面板大小的离屏纹理（带深度缓冲，随面板大小重建），再按 `opacity` 以预乘 alpha 盖到面板上。结果与参考实现一致：图范围内每个像素不透明，没有瓦片的地方不动。
- **每帧点名**：每次画之前 `TileCache.pin(面板 id, 图, 键…)` 点名这一帧要画的所有（可见通道 x 选中层加最粗层）瓦片。
- **计数**：`stats.tilesDrawn`（累计，一块瓦片的一个通道算一次）、`tileStats().drawn`（该面板最近一次画的次数）。
- **`rgb` 图**（VIV-13f，`render/tilergb.ts`）：`TileDrawer.draw` 在 `layer.rgb` 时只取 `channels[0]`（`visible`、`min`、`max`、`color`、`colormap`、`side` 一律不读，改它们既不报错也不改画面），只画一趟，不查窗口和色带表；片元着色器按 `TileTexture.sampler` 选：`float`（RGB8、RGBA8，直接取 0 至 1 的前三个样本）或 `uint`（RGB16UI、RGBA16UI，`round(v 255 / 65535)` 再除以 255）；第四个样本不读，输出 alpha 为 1（缺口 8 按建议）。四边形、深度（先细后粗，文件里没有的块只写深度）、边缘和条带层按存储行数裁剪、不透明度和底色的离屏路径都与单通道图是同一套。`rgb` 图只有一个通道、不读 `side`，所以 `split` 对它没有作用（拆分线只切单通道的图，见"拆分线与 Z/T 平面"一节）。
- **未处理**：上下文丢失后的重画由页面重放瓦片（同上）；真 GPU 上的用时和软件 WebGL2 对 `R32F`、整数纹理 `texelFetch` 的差异未测。

**没有处理的**：上下文丢失（记在 `issues-fp11.md`）：瓦片丢失后由页面重新放进来，渲染器只保证不崩并报明确的错误（VIV-13c，见上）。

**拆分线与 Z/T 平面**（VIV-13g，`srcts/src/render/tilesplit.ts`；`tileshaders.ts`、`tiledraw.ts` 各加几行）：

- **线的位置**：`TileLayer.split.x` 是第 0 层的 x（像素）；线在屏幕上是竖线，x 取第 0 层的点 `(split.x, height / 2)` 经 `matrix` 和面板的变换后的设备像素 x（`splitEdge`），所以相机平移、缩放、旋转、翻转时线始终过图上同一个点，不随屏幕固定（缺口 7 的建议）。Canvas 2D 路径用同一个点（`canvas2dtiles.ts`：`compose(from, matrix)` 的 `a split.x + c height/2 + e`），两边的数相同（`render-tiles-split.test.ts` 在 DPR 1、1.5、2 与旋转、剪切、翻转下核对到 0.01 像素）。
- **着色器**：片元着色器多两个 uniform，`uSplitX`（线在当前帧缓冲里的设备像素 x，与 `gl_FragCoord.x` 同一个坐标）和 `uSide`（这一趟的通道：-1 左、1 右、0 两边）。`uSide` 为 -1 且 `gl_FragCoord.x >= uSplitX`、或为 1 且 `gl_FragCoord.x < uSplitX` 的片元 `discard`。直接画进画布时 `gl_FragCoord` 是画布设备像素，所以 `uSplitX` 是线相对面板左边的距离加面板的设备 x；经离屏纹理合成时 `gl_FragCoord` 是纹理自己的坐标（从 0 起），`uSplitX` 不加面板的 x。没有 `split` 时 `uSide` 一律 0，`side` 被忽略。写深度的程序（文件里没有的块）不切：同一通道的粗细层在被切掉的一侧都不画。
- **改位置的代价**：改 `split.x` 只改 uniform，不取数、不上传（`tileUploads`、`textureUploads` 不变），一次 `flush` 一帧。
- **Z/T 平面**：平面在瓦片键里（`keyOf`），换平面只换这一帧要画的键，着色器不变；别的平面的纹理留在设备上，由预算按最久未用淘汰，回到看过的平面不取数、不上传；没到的平面什么也不画（不借别的平面的瓦片）。`TileSource.update` 的 `plane` 一变，旧平面未发出的请求不发、已发出的取消，新平面的缺块才取；单平面的图地址里没有 z、t。
- **整图缩略（概览的技术基础）**：同一张图可以在第二个小面板里画（同一个 `TileLayer.id`）；整图适配进 160 x 120 时 `visibleTiles` 选最粗层，所以只画最粗层的瓦片，不另取、不另传（主面板点名的最粗层纹理就是它的），`TileSource.update` 多一个面板时已持有的瓦片不再请求。界面是 VIV-15。

**Canvas 2D 的瓦片合成**（VIV-13h，`srcts/src/render/canvas2dtiles.ts`、`canvas2dtilecompose.ts`、`canvas2dtilestore.ts`；`canvas2d.ts` 只委托）：

- **接口同上**：`putTile`、`hasTile`、`dropTiles`、`tileStats` 与 WebGL2 路径同义，检查同样的字段（`checkTileLayer` 共用），错误信息同形。不同的只有一点：样本要在 CPU 里读，所以渲染器按引用留着收到的 `DecodedTile`（不复制），字节数按 `data.byteLength` 记，`TILE_BUDGET_BYTES` 内最久未画的先出；面板点名的瓦片、刚放进来的瓦片不出，最粗层在合计不超过预算一半时常驻（规则同纹理缓存）。
- **画法**：面板的每个设备像素取中心，经面板变换和 `matrix` 的逆回到第 0 层的位置，每个显示的通道各取最近邻样本（先在 `visibleTiles` 选的那一层找，没有再找最粗层；`putTile(…, null)` 的位置不再往粗层找），过窗口、查 256 级表，相加并各通道钳在 255；图范围内有任一通道的瓦片就不透明，没有就透明；`opacity` 作用于合成结果再按 alpha 盖在面板背景和 `image` 上；次序：背景、`image`、瓦片、`overlay` 下层、点、`overlay` 上层。只画二维相机（三维相机的面板不画瓦片，与 `image` 相同）。逐像素而不是逐瓦片 `drawImage`：瓦片边缘在非整数位置上抗锯齿会留缝，逐像素的结果与 `tile-reference.ts` 同一个公式。
- **有 `split` 时**：竖线在屏幕上的 x 取第 0 层的点 `(split.x, height / 2)` 经 `matrix` 和面板变换后的 x，`left` 的通道只画在线左边（像素中心小于它），`right` 的只画右边；与 WebGL2 路径同一个约定，见"拆分线"一节（VIV-13g 已核对两边的数是同一个）。
- **通道上限**：显示的通道多于 `CANVAS2D_MAX_CHANNELS`（8）时只画前 8 个，面板左下角写 "Showing 8 of N channels (no WebGL2)"（也在 PNG 里），`stats.channelsCapped[面板]` 为 `{drawn, of}`；`rgb` 图只有 1 个通道。
- **合成的缓存与相机移动**：每个面板记着上一次的合成（设备像素大小的画布）、合成时的视图和内容（层的字段去掉 `opacity`，加该图瓦片的变动次数）。同内容同视图的帧直接画它（只改 `opacity` 在此列），`stats.tileComposes` 不增；相机在 `CANVAS2D_SETTLE_MS` 内动过时，把它按新旧视图的差移位缩放地画出来（不合成），面板停下后重画一次并重合成；面板大小变了、没有旧的合成时仍当场合成。
- **探针**：`Renderer.stats`（后备）多 `channelsCapped` 和 `tileComposes`；`gpu()` 的形状不变。
- **读像素的判据与测试**：`srcts/test/render-canvas2d-tiles.test.ts`（node，合成函数与 `tile-reference.ts` 逐像素比，8 项，另 6 项是样本存储）和 `render-canvas2d-tiles-browser.test.ts`（Chrome 加 `--disable-3d-apis`，渲染器的 `snapshot` 与参考比，DPR 1 和 2，9 项）。与 WebGL2 路径（13d，软件 WebGL2）同页同夹具的对照在 `render-canvas2d-tiles-vs-webgl2.test.ts`（4 项）：整数缩放两者逐字节相同，旋转、翻转、剪切、非整数缩放差大于 2 的像素占 0.027% 至 0.260%，不超过 1%。

**叠加顺序、不透明度与导出**（VIV-13i，两个后端同一份约定；`render-tiles-order.test.ts`、`render-tiles-export.test.ts`）：

- **次序**（一个面板，由下到上）：面板背景 -> `image`（`rgb` 底图）-> `tiles` -> `overlay` 的下层（多边形的填充与边线、`lines.below` 为真的线）-> 点 -> `overlay` 的上层（`lines.below` 不为真的线、`overlay.points`）。WebGL2 在 `renderer.ts` 的 `drawPanel`，Canvas 2D 在 `canvas2d.ts` 的 `drawPanel`，写法一一对应。点不透明时盖住下面所有层，到字节；`image` 与 `tiles` 同在时 `tiles` 在上，只在有瓦片的范围内盖住 `image`（`opacity` 小于 1 时两层相混）。
- **不透明度**：`ImageLayer.opacity` 与 `TileLayer.opacity` 都按"该层颜色乘不透明度，再以预乘 alpha 盖在下面"（Q-016 第 1 条，待确认）；0 时该层什么也不画，1 时不透明（`tiles` 在图范围内）。点的不透明度是 `PanelSpec.opacity`，与这两个无关。
- **GL 状态**：每一趟（`image`、每个通道的瓦片、离屏合成、轮廓、点）画完，混合函数 `(ONE, ONE_MINUS_SRC_ALPHA)`、深度测试关、颜色与深度写入开、帧缓冲为画布、视口和裁剪盒为本面板的矩形；相邻面板因此不串色，一个面板与它单独画时逐字节相同，画布上面板以外的地方不被改。
- **`tileStats().waiting`**（两个后端同值）：每个面板当前视野所需的那一层的瓦片，乘可见通道（`rgb` 图一个），`putTile` 还没给过的块数（给过 `null` 的算给过，更粗层的块不算，同一张图在几个面板里同一块只算一次，三维相机或没有 `tiles` 的面板不算）。0 表示此刻保存的图已含屏幕上这个视野会有的全部瓦片。页面保存图之前用 `pages/spatial/tilesettle.ts` 的 `settleTiles({ idle, waiting, flush })`：等瓦片源的 `idle()`（交付在 `idle` 解决之前，所以那时 `putTile` 都已做完），最多 `SETTLE_LIMIT_MS`（20 秒），画一帧，返回 `{ complete, waiting, timedOut }`；失败的请求让 `complete` 为假。`downloadPanelPng` 多一个可选的 `settle` 参数，先等它再 `flush`。
- **导出**：Spatial 页的 PNG 是 `flush` 后把画布上该面板的矩形裁下（`cropImage`），铺在页面的底色上写字（`composeImage`），再 `pngOf`；所见即所得，所以图和屏幕一致由渲染器保证。只有这一个面板导出入口会带瓦片图（SVG、PDF 导出只有统计图表，不含面板）。
- **证据**（真 Chrome，软件 WebGL2，`snapshot` 读像素；期望值由各层的参数与 `renderReference` 算出，不读渲染器）：9 个探针（背景、瓦片、`image`、两者重叠、多边形、线、点、点与线重叠、点心）在不透明度 1、背景透明；背景不透明加 `image` 与 `tiles` 各 0.5；线在点上并加 `overlay.points`，DPR 1 和 2 各一遍，两个后端都对，点与线盖住的像素与期望相差不超过 1，其余不超过 2；`image` 与 `tiles` 的不透明度 0、0.5、1 共 9 种、背景透明和不透明各一遍，DPR 1；两个后端整个面板差大于 2 的像素：无点无线时 0，有点有线时 DPR 1 的 0.800%、DPR 2 的 0.48%（点与线的抗锯齿不同，不超过 1%）。四个相接的面板（直接画、离屏合成、点、瓦片越过面板边）每个与单独画时相差 0 字节，面板以外 0 字节（两个后端、DPR 1 和 2）。`snapshot` 与按页面做法（`cropImage`）从画布读出的同一矩形相差不超过 1（全不透明的面板 0），PNG 文件在背景色上与 `snapshot` 相差不超过 2。未测：真 GPU，非整数 DPR，三维相机。

## 通道控件与图像视图状态（VIV-14，`srcts/src/state/imageviews.ts`、`derive/{channels,contrast,readout}.ts`、`pages/spatial/channel*.ts(x)`）

**状态**：`ViewState.imageViews: Record<"<section>/<图片>", ImageView>`（必有字段；没有图片的选择时是 `{}`）。`ImageView = { channels: Record<"<通道号>", ChannelView> }`，`ChannelView = { visible?, color?: "#rrggbb", window?: [低, 高], colormap?: 九种之一 | null, range?: "data" | "full" }`，缺的字段就是作者预设（清单 `channels`）；`colormap: null` 是"明确不用色带"（预设里有色带时与"没写"不同）。改动函数（`setChannel`、`setChannels`、`resetChannel`、`resetImageView`）返回新对象，字段设为 `undefined` 即回到预设，空了的通道和图片自动删掉；`restoreState` 逐字段校验并报字段路径（`imageViews.sec/he.channels.0.color …`）。Z、T、概览、拆分、轮廓（VIV-15、16）以后往 `ImageView` 加字段。Linked views 的保存视图 `state.imageViews` 必有，键必须是数据集里某个 section 的某张图片。

**`derive`**：`resolveChannels(预设, 视图)`（按输入对象身份记忆化）给出 `ChannelSetting[]`（字段同 `render` 的 `TileChannel`，另有 `name`、`range`，`side` 暂恒为 `both`）；通道号超出预设或窗口低端不低于高端报 `DeriveError`。`channelStats(层, dtype, 取瓦片)`：自动对比度 = 最粗层所有大于 0 的样本的第 0.05 与 99.95 百分位（每块瓦片按 `floor(sqrt(像素数/65536))` 抽样，与 8.8.0 逐个相同；`NaN` 不计；全 0 的通道窗口 0 至 1，float 为 0 至 1e-6）、数据最小最大值、64 格直方图（计数取对数画）。`valuesAt`/`spotsAt`：某位置每个通道的值，取最细的、瓦片已在手的层；`pointerOnPicture` 把面板像素换成图上的位置；`scaleBar`/`cssPerPixel`/`niceLength`：取整长度的比例尺（1000 µm 起换 mm）。滑块两端 `sliderRange`（数据范围或类型全范围）、步长 `sliderStep`、拖动保持低端不越过高端 `dragWindow`。

**页面部件**（`pages/spatial/`，不依赖某一页，Spatial、Linked views 与 Builder 预览可共用）：`ChannelReader`（`channelstats.ts`）在渲染器已持有某通道最粗层全部瓦片时，向调度器的 `decoded` 取同一份答案算统计，从不自己发请求；`read(u, v, 通道, 平面)` 只读渲染器已持有的瓦片；`PointerReadout` 只显示指针此刻所在位置的答案。`ChannelPanel`（`channelpanel.tsx`，只收 props）：左上角"Channels"钮，面板里有 All、None、Reset、指针读数行和通道行（虚拟滚动，行高 `ROW_HEIGHT` 124 px、列表高 `LIST_HEIGHT` 264 px）；`ChannelRow`：勾选、名字、颜色、直方图（SVG，不用画布）、两个窗口滑块与数值、Auto、色带下拉、Range 钮；`ScaleBarView`。`ChannelControl`（`channelcontrol.tsx`）把它们接到页面的 `state` 信号、`ChannelReader`、`PointerReadout`。样式在 `pages/spatial/channels.css`（原 `.cv-ome-*`），尺寸变量 `--cnx-channels-width`、`--cnx-hist-height`。

**页面接入点（VIV-19 做）**：每个有 `tiled` 图片的 section 面板上，`<ChannelControl image={清单图片} viewKey={imageViewKey(section, 图片 id)} state={session.state} reader plane …>`；`TileLayer.channels` 用 `resolveChannels(...)` 的结果（`ChannelSetting` 可直接当 `TileChannel`）；调度器 `changed` 时调 `reader.refresh(显示的通道, 平面)`（`has` 用渲染器的 `hasTile(图, 键)`，`decoded` 用 `TileSource.decoded`）；面板打开时指针移动调 `pointerOnPicture` 再 `PointerReadout.moveTo`；比例尺用 `scaleBar(图.physical_size, cssPerPixel(...))`。`pages/spatial/session.ts` 已 783 行，VIV-19 接入前要先按职责拆。

## Z/T 平面、概览与拆分（VIV-15，`state/imagestack.ts`、`derive/{planes,split,overview}.ts`、`pages/spatial/{planesliders,splithandle,overview,pictureview}`）

**状态**（`ImageView` 多四个字段，缺省即默认，默认值不写入）：`z`、`t`（从 0 起的整数，缺省第一个平面；超出图的 `size_z`、`size_t` 时 `derive` 报 `DeriveError`，不挪到最近的平面）；`overview`（`false` 是用户把概览收起了，缺省为显示）；`split`（`{ on, x }`，`x` 是 level 0 宽度的份数，0.01 至 0.99，与旧版相同；收起分隔线时 `x` 不是 0.5 才留着，再打开回到原处）；`ChannelView.side`（`left`、`right`、`both`，缺省 `both`）。改动函数 `setPlane`、`setOverview`、`setSplit`、`setSplitX`、`resetChannels`（通道面板的 Reset：只把通道放回作者的，平面、概览、分隔线不动；整张图的 `resetImageView` 仍全清），都返回新对象、字段回到默认时删掉、空了的图片自动删掉；`restoreState` 逐字段校验并报字段路径（`imageViews.sec/he.split.x must be a number from 0.01 to 0.99`）。Linked views 的保存视图校验只知道图片的 id，**不核对 z、t 是否在图的范围内**：越界时在 `resolvePlane` 处报错，VIV-19 要接住并告诉用户。

**两个勾与 `visible`、`side`**：旧版分隔线在时每个通道有左右两个勾。状态里写成一对 `(visible, side)`：左右都勾是 `visible` 真、`side` 缺省；只勾左是 `side: "left"`；只勾右是 `side: "right"`；都不勾是 `visible` 假。`resolveChannels` 给每个 `ChannelSetting` 多 `left`、`right`（两个勾）：分隔线在时 `visible` 是"任一侧勾了"、`side` 是上面的值，画 `TileChannel` 时直接用；分隔线不在时 `visible` 是左勾、`side` 是 `both`（只勾右的通道不画，旧版也是：右勾留到分隔线回来）。`tickPatch(通道, "left"|"right", 勾上与否, 分隔线在不在)` 给出一次点勾要写的补丁：没有分隔线时只有一个勾，管两侧；有时各管一侧，另一侧不变。通道面板的 All、None 把两侧一起勾上或去掉（旧版只动左侧）。

**`derive`**：`planes.ts` 的 `resolvePlane(图, 视图)`、`planeSliders(图, 平面)`（多于一个平面的 Z、多于一个时间点的 T，彩色图没有）、`planeText`（`5 / 11 · 12 µm`：平面序号（从 1）、总数，Z 且清单的 `physical_size.z` 有值时加上深度 = 平面号（从 0）× 间距，单位取 `physical_size.unit`，空则写 µm；旧版单位固定 µm）、`planeFromSlider`。`split.ts` 的 `splitLine(PicturePlace, 份数)`：屏幕上的竖线，x 是第 0 层的点 `(份数 × 宽, 高 / 2)` 经 `matrix` 与面板相机后的 x（与 `render/tilesplit.ts` 的 `splitEdge` 同一个点，测试在 DPR 1、2 与缩放、旋转、翻转、剪切的 6 个视图上与 `splitEdge` 逐数比，差在 0.001 像素内），旋钮 y 是该点的屏幕 y（离上下边 14 像素以内收回）；`onSplit`（指针离线 9 像素内算抓住）；`splitFromPointer(PicturePlace, 面板 x)`：线放在指针下的份数（夹在 0.01 至 0.99；图的中线在屏幕上竖直即旋转 90 度或 270 度时返回 `null`，线动不了）；`splitPixel(份数, 宽)`（`TileLayer.split.x`）。`overview.ts` 的 `overviewOf(PicturePlace, 长边 = 132)`：概览小面板的大小（长边 132，窄面板 `OVERVIEW_BOX_NARROW` 96，短边按图的形状、不小于 40）与相机（与主面板同旋转、同翻转，所以图在两处同一方向，缩放到整图落进框内、留 `FIT_MARGIN`），`overviewFrame`（主面板的四角在概览里的四点，旋转与翻转相同，所以是长方形，可伸出概览的边）、`overviewTarget(…, 概览像素)`（主相机的中心移到点到的图上位置，点在图外取图内最近点，`matrix` 不可逆返回 `null`）、`pictureInView`（图的四角都在面板内，概览没什么可看，页面此时不显示）、`overviewRect`（概览在画布上的位置：主面板右下角内缩 10 像素）。

**页面部件**（`pages/spatial/`，只收 props）：`PlaneSliders`（每个轴一行：名字、1 至总数的滑块、写出的平面与深度）；`ChannelPanel` 多可选 props `sliders`、`onPlane`、`split`、`onSplit`、`overview`、`onOverview`（给了 `onSplit` 才有 Split 钮，给了 `onOverview` 才有 Overview 钮；分隔线在时每行多一个右勾 `.cnx-channel-right`）；`ChannelControl` 接页面的 `state` 信号，**`plane` 属性取消**（平面从状态来，`resolvePlane`；一张图的 Z、T 只有一处）；彩色图（`rgb`）没有 Split 和滑块。`SplitHandle`（`splithandle.tsx`）：一条 18 像素宽的竖条（`--cnx-split-grip`）盖在线上，只有它收指针，面板其余地方照旧平移、选择；条里是白线与圆钮（旧版 `svg.cv-ome-split`）；拖动时每次 `onDrag(面板 x)`，页面再用 `splitFromPointer` 得份数、`setSplitX` 写入状态（抓住点与线心有偏差时不跳）。`Overview`（`overview.tsx`）：概览框的 DOM 部分，框的大小是 `overviewOf` 的、里面是两层多边形（深色晕边与橙色半透明框，旧版 `drawMinimap` 的 `strokeRect`），按下与拖动时 `onCamera(overviewTarget(…))`，不让 `mousedown`、`click`、`dblclick` 冒到下面的面板。图本身由渲染器画：`pictureview.ts` 的 `overviewPanel(主面板的 PanelSpec, overviewOf, 画布上的位置, 底色)` 给出概览那块 `PanelSpec`（主面板的空间、`share` 0 即不画点、`tiles` 经 `overviewLayer`：同一平面与通道、取左侧勾的、不透明度 1、没有 `split`；`image` 同理），所以概览与主面板同一个 `TileLayer.id`、同一套纹理，不另取瓦片（13g 已测）。`layerChoices(图, 视图)` 给 `TileLayer` 的 `channels`、`plane`、`split`。

**页面接入点（VIV-19 做，接着 VIV-14 一节）**：（1）`TileLayer` 用 `layerChoices(清单图片 + width, state.imageViews[键])` 的 `channels`、`plane`、`split`；`TileSource.update({ plane, channels })` 用同一个 `plane`；`ChannelReader.refresh` 与 `PointerReadout.moveTo` 的平面也用它。（2）`ChannelControl` 不再收 `plane` 属性（见上），`image` 多 `size_z`、`size_t`、`rgb`、`physical_size`（清单里都有）。（3）有 `tiled` 图片的面板上：`splitLine(place, state.split.x)` 得到线，`<SplitHandle line onDrag>` 放在面板的容器里（容器要是定位元素，条的 `left` 以它的左边算）；`onDrag` 里 `splitFromPointer`、`setSplitX`（null 时不动）。（4）`pictureInView(place)` 为假、`overview !== false`、有 `overviewOf` 结果时：`renderer.setPanel("<面板>-overview", overviewPanel(...))`，同时在面板右下角放 `<Overview>`；`onCamera` 写进面板的相机状态。三者不显示时 `removePanel` 概览那块。（5）导出 PNG 不含概览与分隔线（它们是 DOM，不在画布上；旧版也一样）。

**R 端的证据**：`tests/protocol-samples/tile/` 多了 `stack.ome.tif`（2 个通道、3 个 Z 平面、2 个时间点，XYCZT 顺序）和三个样本（`stack-first-plane`、`stack-z2-t1`、`stack-z1-t0-coarse`），R 测试 `test-vapp-tile.R` 照旧让路由重答并逐字节比；`pages-image-views-r.test.ts` 让页面的调度器按状态里的 z=2、t=1 发出与 R 样本相同的查询，R 的应答解出来的数就是文件里那个平面的数。

**与旧版（8.8.0）不同的几处**：（1）分隔线：旧版是图坐标里 `u = 常数` 的直线，旋转的视图里是斜线；新版按 VIV-13g（缺口 7）是屏幕竖线、过图的一个固定点，拖动改的是那一点在屏幕上的 x，图旋转 90 度时线不能拖。（2）概览：旧版是正方形框、里面是点的小地图加图；新版按图的形状、随主面板旋转与翻转，只画图不画点；旧版"面板放大或移过才出现"，新版"图没有全在面板里才出现"（`pictureInView`）。（3）新增 Overview 钮（旧版没有收起概览的办法；`imageViews.overview` 因此有出处）。（4）Split 钮按下的颜色：旧版浅蓝（`#e8f1fb`），新版用 `--cnx-color-accent-soft`（与其他开关一致）。（5）All、None 在分隔线上时动两侧（旧版只动左侧）；通道面板的 Reset 只清通道（旧版没有 Reset）。（6）分隔线圆钮的位置：旧版在可见那段线的中点，新版在图中线与线的交点（离上下边 14 像素内收回）。（7）概览里没有背景图时旧版显示点的小地图（PRJ-115）；这一项不在 VIV-15：新 Viewer 目前没有点的小地图，要做的话放在 Projection 页的任务里，同一个 `overviewFrame`、`overviewTarget` 的算法可以用（框与点击都是相机的函数）。

**2026-12-14 接线复核**。Spatial 和 Linked 已通过 VIV-19 接入。屏幕竖线以保存的图坐标为准，转到中线垂直时左、右端映到同一个横坐标。这时不显示拖钮，提示旋转后可拖，保存位置不变。Overview 可手动收起，缩略图保留底图与视野框，点缩略图 PRJ-115 由 VP-05e 负责。All / None 同步左右，Reset 只还原通道。WSL 复跑 v15a.log 为 6 文件 65 项（包括 WebGL2 读像素及锁定交互），v15b.log 为 7 文件 62 项（R 参考、请求、状态往返、两页接入），日志目录 C:/Users/wangx/Projects/catch/rebuild/resume1214。

## 细胞轮廓（VIV-16，`derive/outlines.ts`、`render` 的 `OverlayLayer.cells`、`pages/spatial/outlines*.ts(x)`）

对应功能 VIV-401 至 VIV-406。轮廓是 `bounds.bin`（规格 4.8：`cell`、`start`、`xy` 三段）里的多边形；每个环一个多边形，一个细胞可有多个环（片段）。分三层，各自能单独测：

- **`derive/outlines.ts`**（纯函数，不碰画布与请求）：`outlineSet(cell, start, xy)` 建索引（每环的外框、按细胞行号的环表、环的典型宽度 `size` = 至多 400 个环的"外框宽高均值"的中位数）；`planOutlines({set, view, shown, colorOf, focus})` 选出当前视野里要画的环，按（颜色，是否变暗）分组，返回 `{reason: "ready" | "small", groups, polygons, vertices, capped}`；`outlineHit(set, view, shown, px, py)` 返回点击处所在的环（`set.cell[环]` 就是 `bounds.bin` 里的行号，一个细胞不在 `shown` 里就不命中，细胞太小时不命中）；`trianglesOf`/`fillTriangles`（耳切法，凹多边形也正确，同一环只算一次）、`sideSegments`（每条边两个顶点号，末点接首点）；`wideEnough`（典型宽度乘每数据单位的像素数 ≥ `OUTLINE_MIN_PX` 4）、`mayBeWideEnough(多边形数, view)`（文件还没读时用 `sqrt(外框面积 / 多边形数)` 估细胞宽度的上界）；`OUTLINE_MAX_DRAW` 30,000、`OUTLINE_MAX_VERTICES` 3,000,000、`outlinesAllowed`、`outlineLimitNotice`。"视野"是 `{camera, bounds, size, yDown}`，旋转与翻转与点同一套（`@cnx/state` 的 `axes2d`、`panelToData`）；少于三个顶点的环既不画也不命中。
- **`render`**：`OverlayLayer.cells = {xy, under: CellPass[], over?: CellPass[]}`，`CellPass = {segments? | triangles?, color, opacity, width?}`。`xy` 是整个 section 的顶点（每个 section 只上传一次，GPU 上按数组身份记），各 pass 只是顶点号：`segments` 描边（宽度 ≤ 1.5 个设备像素是 GL 线，更宽是四边形，与 `lines` 同一条路径）、`triangles` 填充。`under` 按顺序画在瓦片图之后、点之前（与 13i 的"overlay 下层"同一档，在 `polygons` 与 `lines.below` 之前）；`over` 画在点之后（悬停的细胞和选中的细胞的圈）。Canvas 2D 后端同一份输入：填充把全部三角形放进一条路径一次 `fill`（三角形之间无接缝），描边同 `lines`。
- **`pages/spatial/outlines.ts`**（`CellOutlines`，只收 `Dataset` 与三个回调，与页面无关）：`mode`（信号，`"outline" | "fill" | "off"`，默认 `outline`）、`cycle()`（轮廓 → 填充 → 关 → 轮廓；按钮文字 `MODE_LABEL`："Cells: outlines"、"Cells: filled"、"Cells: off"，提示 `MODE_TITLE`）、`layer(request)` 返回 `OverlayLayer.cells`（没有可画的时返回 `undefined`，原因在 `drawn.get(section.id).status`：`off`、`none`、`limit`、`idle`、`reading`、`small`、`ready`）、`hit(request, px, py)` 返回细胞行号或 -1、`notice`（超限时的一句话）、`requests`（已发出的文件请求数）。**文件何时取**：按钮关着不取；section 顶点数超过 3,000,000 不取，`notice` 写 "The outlines of <名> are not shown: it has N vertices and the limit is 3,000,000."；`mayBeWideEnough` 为假（全图视野下细胞不可能到 4 像素）不取；之后只取一次（同 section 的多个视图共用）。读失败走 `failed` 回调，下次绘制重试；文件与清单的多边形数、顶点数不符时报错。一个 section 的视图（ROI、取样）只画它含有的细胞（`sec.rows`）。
- **画法**（沿用 8.8.0 的数值，`OUTLINE_STYLE`）：先一道白色半透明的光晕（不透明度 0.5，宽 2.6，只给没变暗的环），再按（颜色，变暗）分组，每组：填充态先填（不透明度 0.38，变暗 0.04），再描边（宽 1.1，不透明度 0.95，变暗 0.2）；颜色 = 该细胞的点的颜色（`outlinecolors.ts` 的 `pointColor(coloring)`，用与渲染器相同的字节：分类取调色板、数值取 256 级色带、RGB 按各通道最大值归一）；"变暗"= 有选区时不在选区里的细胞（`focus`）；悬停的细胞圈 `#2563eb` 宽 1.8、选中的细胞圈 `#f97316` 宽 2.2，画在点之上，细胞没被画（隐藏、过滤）时不加圈，一个细胞的全部片段都加圈。同一输入（同一视野、同一 `shown`、同一颜色函数）返回同一个对象，所以没变化的重画不向 GPU 送任何数据。
- `OutlineControl`（`outlinecontrol.tsx`，只收 props）：面板左下角的 "Cells" 按钮（样式在 `outlines.css`，变量都是 `var(--cnx-*)`），按下去停止事件冒泡（不触发面板拖动）。

**页面接入点（VIV-19 做，Spatial 页与 Linked views 共用）**：每个 section 面板一个 `CellOutlines`（或每页一个，`mode` 全页共用，和 8.8.0 一致），`OutlineControl` 放在 `sec.boundaries !== null` 的面板上。每次给渲染器 `setPanel` 时：`overlay.cells = outlines.layer({sec, view: {camera, bounds, size: rect, yDown}, shown, colorAt: pointColor(coloring), focus: 选区或 niche 的 `(row) => boolean`（无选区时 `null`）, hover: 悬停细胞的行号或 -1, picked: 选中细胞的行号或 -1})`；`layer` 因文件到达而要重画时调 `hooks.changed`。面板点击先问 `outlines.hit(...)`：命中就按该行号选中（落在细胞内、离中心再远也算），没命中再走原来的最近点命中。取代 SP-05 的 "Cell boundaries" 开关（`SectionOverlays.boundaries`，一色细线，画在点上）：两者同时在会重复取同一个文件，接入时去掉旧开关或让它读 `CellOutlines.setOf`。`SectionOverlays` 在 `session.ts` 里已经 783 行，接入前要先按职责拆。探针：`panels[i].overlays.boundaries` 的 `polygons`、`vertices` 取 `outlines.drawn.get(section.id)`。

**页面接入的实际做法（VIV-19，Spatial 页）**：每页一个 `CellOutlines`（`SpatialSession.outlines`），`mode` 全页共用，默认 `outline`（旧开关默认关）；`outlinelayer.ts` 的 `outlineCells` 在 `push()` 里为每个 2D 面板算 `overlay.cells`（颜色函数与选区函数按面板用 `Memo` 取同一个函数，重画不变则不重传）；悬停与选中的环取自 `CellCard` 的 `stage/row`，卡片换了细胞就重画；`pointer.cellAt` 先问 `session.outlineAt`（`outlines.hit`），命中即该行，没命中才走拾取器。旧 `SectionOverlays` 的 boundaries 开关、`lines` 层与 `overlaydata` 里的 `outlineOf`、`visiblePolygons`、`sameBytes` 已删，`SectionOverlays` 只管分子点。"Cells" 钮有两处：设置抽屉的 "Cells and molecules" 里（所有有轮廓的 section 都有）与带大图的面板角上（`PictureHost.outlines`）；没有大图的面板角上没有按钮（未做）。探针 `controls().boundaries` 与 `overlays.boundaries.on` 现在是 `mode !== "off"`。Linked views 没有轮廓（`boundaries` 恒为 `{available:false}`），本次不接。

**证据**（`derive-outlines.test.ts` 23 项、`derive-outlines-scale.test.ts` 6 项、`pages-outlines.test.ts` 18 项、`render-cells.test.ts` 5 项）：（1）门槛：边长 0.8 单位（3.6 像素）不画、0.9（4.05）画，放大 2 倍后画；（2）上限：`maxDraw` 为 10 时画 10 个并 `capped`；（3）命中：一个环的内部、边缘内侧、凹多边形的凹口外（不命中）、旋转 90 度加水平翻转的相机都对，命中的行号等于环在 `bounds.bin` 里的 `cell`（tiny 样例 21 个环逐个核对）；（4）顶点上限：3,000,000 画、3,000,001 不取不画并有说明；（5）关着按钮或全图视野不发文件请求（`packed` 调用 0 次），放大后恰好 1 次；（6）三角剖分：6 个形状（含凹形、两个反角的箭头、梳形、顺时针、首尾重复）三角形面积之和等于多边形面积、个数为 顶点数 - 2；（7）真 Chrome（软件 WebGL2 与 Canvas 2D 各一遍）：填充 `[255,127.5,127.5]`、凹口不填、点盖住填充、描边在填充之上、`over` 的圈盖住点，每处与期望相差不超过 2；整个面板两个后端相差超过 64 的像素 DPR 1 为 0.893%、DPR 2 为 0.027%；（8）按 xenium5k 的规模（63,162 个细胞、1,577,979 个顶点，按六边形密铺合成，边界取该数据集清单里的）：建索引 10 毫秒（负载下），全图视野不画（细胞约 3.5 像素）且 `mayBeWideEnough` 为假，放大到 2 倍为真；缩放 6、12、40 倍时画出的环数（2,632、678、76）等于逐个环判外框相交的暴力计数；200 次点击全部命中对应细胞（共 16.7 毫秒）。**未测**：真实 xenium5k 的 `bounds.bin`（本机已建的 `xenium-prime.cnx` 没有边界）、与 8.8.0 同视野逐视野对数、真 GPU、三维相机（Spatial 页只有二维）、整页（Spatial 页与 Linked views）的接入与点击选中。

**与 8.8.0 的差别**（都不影响对等，列给 FP-10 对照）：（1）4 像素门槛的"典型宽度"取外框宽高的均值（旧：只取 x 方向宽度）；（2）旧版"缩放或平移过才取文件"，这里改成"细胞宽度上界估计到 4 像素才取"（更不依赖是否动过视野，全图视野下大 section 仍不取）；（3）取环用精确的外框相交（旧：外框外多留一个典型宽度的边），屏幕上看到的环数相同，屏幕外少算；（4）多片段的细胞悬停与选中时所有片段加圈（旧：只有最后一个环）；（5）超限提示由页面显示（旧：只在日志里）；（6）填充用三角剖分（旧：Canvas 2D `fill`，同样的非零填充规则）。

## B-13h Builder 草稿与装配像素（2026-12-14）

- 本地 spatialDraft 只覆盖同一数据集 ID 和预览指纹。未编辑时取配方，按切片名和图片标签解析当前预览中的 ID。applySpatialDraft 作为 SpatialSession 的覆盖入口，沿用 SectionImages、SectionLooks、matrixAlign 和相机，不另建渲染层。旋转和纵向平移沿用 B-13b 的符号换算，保留用户的缩放和中心。清空草稿后恢复清单预设。编辑控件由 B-13j 接入。
- tests/e2e/builder/alignment.R 用 cnxWriter 写同一组点与图。预览仅有基础仿射，另一份由 eng_spatial_align 合入水平翻转、逆时针 30°、横纵 0.8/1.1 倍、右移 2 和下移 1。切片另有 15°、纵向翻转、点大小 7 和透明度 0.5。
- alignment.e2e.mjs 在同一 Chrome 中挂载 SpatialPreview 和 Viewer 的 SpatialSession。lib/pixelcompare.mjs 从 render.snapshot 读 800×600 DPR 1 的 RGBA。初次诊断发现带边框的预览区给了 802×602，现按内框尺寸分配。草稿改变 408,548 个像素，装配对照 480,000 像素中差异 0，最大通道差 0。编辑和还原期间浏览器请求 0，复用原会话，重置差异 0。WSL WebGL2（SwiftShader），真 GPU 未测。日志见 C:/Users/wangx/Projects/catch/rebuild/resume1214/hpixels{,2,3}.log。

## B-13i 切片图片列表（2026-12-14）

在工作区既有的 panels 插槽挂载 Section pictures。源图只读。新增图片使用文件选择器，文件类型由 B-13e 按扩展名和文件内容检查，TIFF 专用入口留给 VIV-10。新增后优先预览最后添加的图，同一切片多张图可切换。套用到全部时只共享文件，其他切片已有的同名图先确认再换文件，保留其各自范围、区域和对齐。新条目以适配方式独立计算。源图同名时先改名。改名和移除后，上一版预览中的旧图不能被标成源图。

WSL，srcts 下运行 npx vitest run test/builderpictures.test.ts（2/2，三个切片分别为像素、每像素 0.5 单位、细胞框）。node --test ../tests/e2e/builder/picturelist.e2e.mjs 使用 small_spatialdata.zip 和真实 R 服务。按键添加 40 × 30 PNG 至 SpatialSession 当前图像的纹理就绪，含模拟选图窗口，首次 11206 ms，补充旧名称误标断言后 14187 ms。同期有其他作业，仅记录 Builder 操作用时。浏览器测试另查空名、重名、改名、换成 24 × 16 JPEG 后 dx 仍为 7、390 × 844 下图片行无横向溢出、确认移除。

## B-13j 图片对齐编辑（2026-12-14）

Sections 预览里选择一张图，展开 Align。拖动默认移动视图，开启 Drag image 后拖图，取消手势恢复已保存值。上下左右每次一个坐标单位，Y 正向上。拖动尚未松开时只改本地草稿，保存后保持预览直到对应的 R 回执。R 拒绝时按服务端值重绘并显示原因。换图以预览指纹重建画布，防止已关闭的渲染器再被使用。数字框回车或失焦提交，滑块松手或停止 300 ms 提交。Center 和 Fit 用 B-13b 公式。Reset 删除 align。配方中的已有图片以从零开始的序号访问，整次提交只写 align。首次给源图设置位置、清除源图最后的设置或同时改范围时，原子地改 images 列表，源图不能改范围。

WSL，测试在 srcts 下用 node --test 运行 ../tests/e2e/builder/aligncontrols.e2e.mjs。200 步鼠标拖动期间不增加预览请求和编辑，松手 1 条编辑。连续 50 次键盘可达的微调，队列保持 3 项，每 50 ms 检查 Builder 进程树，观测到 1 个 R 进程，未观测到新增 R 进程。WebSocket 编辑至状态回执中位数 / 最大值为 376 / 536 ms。与全套检查并行复测为 610 / 2677 ms，未达到预期 100 ms，非空闲数据。旋转、不透明度、移动、缩放、翻转按实际画布截图比较。alignment.e2e.mjs 对照装配结果，480000 像素差异 0，最大通道差 0。仅验证软件 WebGL2 正确性。前两次控件测试因旧预览关闭时更新已释放的空间而超时，按指纹隔离后复测。规则检查曾将命名为 pending 的局部位置草稿识别为任务状态，已明确命名为 placementDraft。

## B-13k 切片、样本和区域预设（2026-12-14）

Spatial sections 用源顺序显示可选切片，报告 BI-P02 的原因。去掉最后一个切片关闭空间内容。直接选择 Include all sections 时删除子集键。Sample 和 ROI 列写入配方。预览切换样本或区域只影响浏览器，点大小、不透明度和角度按当前设置对象保存。软件渲染默认只画两个面板，提示已显示的数量，Show all panels 可展开其余区域。

WSL，Vitest 的 buildersections.test.tsx 和 spatialpresets.test.ts 共 14/14。59 个切片的列表滚到底时可达第 59 个，起始与末尾均不超过 13 行。Viewer 预设优先级用 B-13c 的 presets.cnx。testthat 的 eng-recipe、cnx-presets 共 252 个断言。真实 Builder 的 sectionlooks.e2e.mjs 先设定和移除 Sample 列，再指定 ROI 列并分开预览。A/B/C 三个区域分别读回点大小 6/12/18、不透明度 0.3/0.6/0.9、角度 25/50/75 度。九次修改对应九次编辑，后台任务保持 3 项，每 50 ms 检查进程树未见新 R 进程。首测下拉框缺少明确的可访问名称。随后软件渲染下第三面板受限，补充数量提示与展开开关后复测通过。

## 选中细胞表与 Plot

VP-05e 的单幅与分面图使用同一组部件。接入页负责维护选区和列读取，部件不切换数据集、不改变相机。

- SelectedCellsTable 接收 TableSession。effective 是只读的有效选区，table 提供可见行号、列、排序与显示状态、按需读取和下载。表关闭时只显示选区摘要，打开后才读取列。清空选区移除表。下载通过所在页传入的 bridge 完成。
- SelectedCellsPlot 接收 PlotSession，必需 manifest、reader、effective 和 shown。可传 drawn() 限定可见行，用 colorColumn() 获取当前着色列。调用方负责保持行号和清单对应同一份数据。
- CompositionCard 只接收 rows、selected、total 和 column。分面列与着色列不同时，图例分组只列实际有点的层级，按清单顺序显示。
- PRJ-115 二维点图直接将坐标边界交给 overviewOf、overviewFrame、overviewTarget。缩略图最多采样 4096 点，视野框和点击用完整坐标范围。三维相机继续使用原有旋转控件。

## 大显微图与多通道（VIV-C）

编号与 [功能清单](features/images-viv.md) 一一对应。下表规定可观察行为，验收状态以测试记录为准。未取得的外部样本见 datasets.md。

| 编号 | 清单 | 操作和可观察结果 |
|---|---|---|
| VIV-C-001 | VIV-001 | **金字塔 OME-TIFF 作瓦片背景**：多重染色（CODEX/PhenoCycler、IMC、CyCIF）和全玻片导出（QuPath、bfconvert、vips）原样作为 section 的背景；文件不转码、不内嵌；Viewer 只读视野需要的瓦片，按缩放取与屏幕像素匹配的金字塔层，所以几 GB 的图和小图一样一次打开 |
| VIV-C-002 | VIV-002 | 读 TIFF 结构：经典 TIFF 和 BigTIFF、两种字节序、瓦片或条带存储；金字塔是 SubIFD（OME-TIFF 6）、主 IFD 链里缩小的页（vips 等通用金字塔 TIFF），或"先写完所有通道的全分辨率、再写下一级"的旧 Bio-Formats 排法 |
| VIV-C-003 | VIV-003 | 样本类型：8/16/32 位无符号整数、8/16/32 位有符号整数、32 位浮点；一个通道一个平面（每像素一个样本）；8 位 RGB（每像素 3 或 4 个样本，交错存放）作为一张彩色图 |
| VIV-C-004 | VIV-004 | 压缩：无、LZW、Deflate/ZLIB（含旧码 32946）、PackBits、JPEG（8 位 RGB）、JPEG 2000（8 位和 16 位灰度，Xenium 的写法）；预测器 1 和 2 |
| VIV-C-005 | VIV-005 | **JPEG 2000 解码**：浏览器不能自己解 16 位 JPEG 2000，用 OpenJPEG（WebAssembly，BSD 2 条款）在三个 Web Worker 里解；只在图里有 JPEG 2000 瓦片时才取解码器；只解视野内的瓦片；1,024×1,024 的 16 位瓦片 40 至 200 毫秒（旧实测，Xenium 小鼠脑 25,640×16,652）。Viewer 和 Builder 的对齐预览用同一份解码器 |
| VIV-C-006 | VIV-006 | LZW 和 PackBits 的瓦片也在 Web Worker 里解码，不占主线程 |
| VIV-C-007 | VIV-007 | **条带存储的 TIFF**：一个平面存成几行一条的条带（Bio-Formats 把 H&E 存成逐行条带）时，每个条带一个请求会拖垮读取；改为每约 256 行一组、一个虚拟瓦片，在浏览器里拼回；JPEG 条带每条是一幅完整图片，一条接一条画 |
| VIV-C-008 | VIV-008 | **没有缩小副本的大图被拒绝**：只有一个分辨率层、最小层仍超过 400 个瓦片的 TIFF 不打开（否则要读全部瓦片才能显示），报错写明怎么办（用 `bioformats2raw` 加 `raw2ometiff`，或 `vips tiffsave --tile --pyramid` 转一次） |
| VIV-C-009 | VIV-009 | **文件夹里每个通道一个 TIFF**（Xenium 的 `morphology_focus` 文件夹）：文件夹路径即一张图，每个文件一个通道，按文件名顺序，通道名取自各文件自己的 OME-XML；每个文件都描述整组时（Xenium 3 的写法）按一张图读，不重复计算通道 |
| VIV-C-010 | VIV-010 | **多文件 OME-TIFF**：给主文件，OME-XML 里 `<UUID FileName=…>` 指名的文件在它旁边找；"只含像素"的伴随文件通过它的主文件读；只含 OME-XML 的 `*.companion.ome` 同样读 |
| VIV-C-011 | VIV-011 | 多个文件做一张图的约束与存放：所有文件的宽高和像素类型必须一致（否则报错）；文件按原名放进数据集，Viewer 从各自的文件读各通道的瓦片；RGB 图不能与别的文件合成通道 |
| VIV-C-012 | VIV-012 | 文件被改名（OME-XML 里仍写旧名）时当作单个文件读；一个 OME-TIFF 里三个没有名字的 8 位平面（写入端把 RGB 拆开了）显示为红、绿、蓝 |
| VIV-C-013 | VIV-013 | 没有 OME-XML 的普通金字塔 TIFF 也能读：通道自己起名（单通道 `Channel 1` 之类），颜色按默认色序 |
| VIV-C-014 | VIV-014 | **OME-Zarr（OME-NGFF 0.1 至 0.5）**：一个文件夹，Zarr v2（bioformats2raw、早期 ome-zarr-py）和 v3（0.5）；读金字塔、通道、颜色、显示窗口（`omero` 块）、像素大小；`bioformats2raw` 那种没有 axes 的 0.1 存储从它的第一幅图读；整个存储作为文件夹带进数据集 |
| VIV-C-015 | VIV-015 | Zarr 的块压缩：无、zlib/gzip、Zstd、Blosc（lz4、zstd、zlib；不洗牌或字节洗牌），Zarr v3 的编解码器 bytes、zstd、gzip、blosc、crc32c；在 R 端解开后以原始样本送给浏览器（压缩码 `none`）；64 位浮点降成 32 位送出；Blosc 和 LZ4 的解码与 `R/zarr.R` 一份（测试保证相同） |
| VIV-C-016 | VIV-016 | **Akoya QPTIFF**（Vectra、PhenoImager，PerkinElmer-QPI）：直接读 `.qptiff`，每个波段一页（全分辨率和每个下级），按固定顺序找页；波段名和颜色取自每页自己的 XML（7 色扫描里重名的波段改成不同名）；像素大小取自分辨率标签；缩略图、概览、标签页不用；最后一级是几行一条的条带，不用 |
| VIV-C-017 | VIV-017 | **RGB 图（H&E、8 位 RGB）作为一张彩色图**：不拆通道，没有通道面板；RGB JPEG 金字塔每个瓦片是完整 JPEG |
| VIV-C-018 | VIV-018 | 读图的结构只走目录和 OME-XML，不读像素：打开一个几 GB 的图的描述是秒级的；描述的结果（宽高、类型、通道、像素大小、层）能写进清单，Viewer 不必再读文件头 |
| VIV-C-101 | VIV-101 | **多通道叠加显示**：每个显示的通道有自己的颜色和对比度窗口，各通道相加；没有设置时先显示前 4 个通道，每个按自己数据拉伸 |
| VIV-C-102 | VIV-102 | **通道面板**：图上有"Channels"按钮，打开后每个通道一行：显示/隐藏勾选、名字、颜色；"All"、"None"一键全开全关 |
| VIV-C-103 | VIV-103 | 每通道的**颜色选择**：任意颜色；通道的默认名和颜色取自 OME-XML；文件没给颜色时一个通道为白色，多个通道按固定色序（蓝、绿、红、品红、青、黄、橙、紫、白） |
| VIV-C-104 | VIV-104 | 每通道的**对比度窗口**：下限、上限两个滑块，旁边写数值；"Auto"按钮把窗口恢复为数据的自动窗口；拖滑块时下限不能越过上限 |
| VIV-C-105 | VIV-105 | **自动对比度同 Viv**：窗口取"非零像素"的第 0.05 到第 99.95 百分位（Viv 的 `getChannelStats`），所以大面积黑背景的玻片（Xenium 的形态学图）的窗口贴合组织 |
| VIV-C-106 | VIV-106 | 每通道的**直方图**：最粗层像素的对数计数，叠上窗口的两条线 |
| VIV-C-107 | VIV-107 | **滑块范围二选一**："数据范围"（该通道的最小到最大）或"像素类型的全范围"（如 0 到 65535），按钮切换 |
| VIV-C-108 | VIV-108 | **色图**：每通道可选 9 种色图（viridis、magma、inferno、plasma、hot、jet、bone、copper、greys）代替单一颜色；选了色图后颜色选择器停用；也可在作者预设里指定 |
| VIV-C-109 | VIV-109 | **通道在 GPU 上相加**：每个显示的通道一趟着色，把颜色加到前面画好的像素上，所以改窗口或颜色只在 GPU 上重画瓦片，不遍历像素（建不出 WebGL2 时由 Canvas 2D 后备在 CPU 上做同样的合成，见 VIV-906） |
| VIV-C-110 | VIV-110 | **指针下的数值**：通道面板打开时，面板里列出每个显示通道在指针位置的值；还没取到的瓦片显示省略号 |
| VIV-C-111 | VIV-111 | **比例尺**：文件知道像素大小时，图的角上画一个取整长度的比例尺，随缩放变化（1000 µm 及以上换成 mm） |
| VIV-C-112 | VIV-112 | **作者预设通道**：数据集可以预设显示哪些通道（名字向量），以及每个通道的颜色、显隐、窗口下限和上限、显示名、色图；没有点名的通道一开始隐藏；名字写错、颜色不合法、下限不小于上限、色图不在 9 种之内、出现未知键，都在构建时报错 |
| VIV-C-113 | VIV-113 | 通道设置在换颜色、换过滤、换基因等重画时保持：同一图的渲染器和已取的瓦片不丢（按 section 与图保留，同时最多保留 4 个图的渲染器，超出的最久没用的释放；已解码样本总量超过 256 MB 时按最久未用释放） |
| VIV-C-114 | VIV-114 | **通道设置属于视图状态**：通道的显隐、颜色、窗口、色图、Z/T、拆分位置、概览开关，都在可序列化的视图状态里，分享链接、保存视图、切页回来都能恢复 |
| VIV-C-201 | VIV-201 | **Z 和 T 滑块**：OME-TIFF 或 OME-Zarr 有多个 z 平面或时间点时（Xenium 形态学图有 11 个 z 平面，间隔 3 µm），通道面板里出现 Z、T 滑块，z 写出以 µm 计的深度；每个平面有自己的瓦片，第一次显示时才取，看过的平面不再取 |
| VIV-C-202 | VIV-202 | 任意维度顺序（`DimensionOrder`）的平面都能找到，它们的金字塔也找得到（SubIFD，或层与层相隔一个步长） |
| VIV-C-203 | VIV-203 | 瓦片请求只在图真有 z、t 时才带 z、t；没有的图忽略这两项 |
| VIV-C-204 | VIV-204 | **概览**：面板放大后，角上的小图显示整张背景图（金字塔取最粗层；任何背景图都一样）和视野框，在上面点击或拖动就移动视野；没有背景图时只是点的小地图 |
| VIV-C-205 | VIV-205 | **拆分视图**：通道面板里的"Split"在图上放一条可拖的分隔线；分隔线左边显示左侧勾选的通道，右边显示右侧勾选的通道，同一批像素，用来比较染色或色图；分隔线随缩放和平移；概览里不分 |
| VIV-C-301 | VIV-301 | **按像素大小放置**：金字塔图没有 `bounds` 时：文件知道像素大小且单位是长度（µm、nm、mm、cm），并且细胞落在 `0..宽×大小`、`0..高×大小` 之内，就放在这个矩形里（10x Xenium：0.2125 µm 每像素，细胞坐标是 µm）；否则放在它自己的像素上（`0..宽`、`0..高`） |
| VIV-C-302 | VIV-302 | **没人对齐过的图自动朝向**：四种翻转（无、水平、垂直、两者）里，把图中亮的部分放到细胞下面的那种（图的亮度网格与细胞密度的相关系数）；必须明显优于另外三种才采用；只用一次；用户的对齐控件可以撤销；作者在 `spatial_image_settings` 里设了 `flip_y` 就不猜。Xenium 小鼠脑的图在演示数据的细胞下是倒的，现在自己翻正，演示不再写 bounds |
| VIV-C-303 | VIV-303 | 显式 `bounds`：描述符可以给图覆盖的坐标范围（`xmin`、`xmax`、`ymin`、`ymax`），不再猜 |
| VIV-C-304 | VIV-304 | **对齐控件作用于瓦片图**：不透明度、平移、X/Y 缩放（可锁定宽高比）、旋转、水平和垂直翻转、显隐，与 PNG 底图完全同一套（同 SPT-023 至 SPT-025），作者预设（`flip_x`、`flip_y`、`scale_x`、`scale_y`、`offset_x`、`offset_y`、`rotation`、`image_opacity`）同样适用；平移、缩放、翻转在图自己未旋转的坐标系里以图中心为轴，旋转最后做、绕坐标原点，与 `spatial_plot_rotation` 同法，所以未旋转时存好的对齐，在图和细胞加同一个角度后仍然对齐 |
| VIV-C-305 | VIV-305 | **配准矩阵 `alignment`**：描述符或引用可带一个 3×3 矩阵，把坐标（µm）里的点映到图像的像素；图仍留在自己的像素上，由 Viewer 转、缩放、镜像到细胞上，所以仍能再调；对齐控件从这个配准起步 |
| VIV-C-306 | VIV-306 | **读 Xenium 的 `*_imagealignment.csv`**（Xenium 2.0 的 H&E 图，图像像素既不是 µm 也不在细胞的坐标系里）：这个文件把图像像素映到 Xenium 像素（0.2125 µm），方向与 `alignment` 相反，所以读进来后求逆；`alignment` 也可直接给文件路径；读文件的结果（矩阵）就是对象保存的东西 |
| VIV-C-307 | VIV-307 | **带剪切的配准按剪切画**：配准同时有剪切时，图画成剪切的样子；剪切随放置走，没有控件改它，并随图一起转和缩放；（8.8.0 里先做的"去掉剪切并说明剪切多大"`ccc56c77f` 已被 `bcd554eed` 取代，以后者为准） |
| VIV-C-308 | VIV-308 | **配准矩阵的检查**：必须是 3×3 的数值矩阵，且是仿射（末行 0 0 1、左上 2×2 可逆）；csv 读不了时报错说明；`alignment` 与 `bounds` 同时给时以 `alignment` 为准 |
| VIV-C-309 | VIV-309 | **MERSCOPE 的变换文件**：`micron_to_mosaic_pixel_transform.csv` 以空格分隔、已经是"µm 到像素"的方向，用 `as.matrix(read.table(file))` 作为 `alignment` 给；`images` 文件夹（每个染色一个无金字塔的条带 TIFF、一个 z 平面）整个当一张图，一个文件一个通道 |
| VIV-C-310 | VIV-310 | **一个参考属于一个区域**：图可以只属于 section 的某个区域（旧参数 `roi_field` 与 `roi_value`：细胞数据里哪一列表示区域、这张图是给哪个取值的），两项必须同时给；CosMx 每个视野（fov）有自己的图（5472×3648，不拼接）；图的 `bounds` 用视野的全局像素位置；图与细胞局部坐标上下相反，细胞全局 y 原样，图的顶部在最大 y 处 |
| VIV-C-311 | VIV-311 | 区域参考与"分开的 ROI"面板一起用：每个区域一个面板、各配自己的图（同 SPT-008）；一个 section 有多张区域图时同一面板按区域选图 |
| VIV-C-312 | VIV-312 | **对象自带图的引用**：Cerebro 对象（9.0 里是源对象：Seurat 的 `@misc$cerebro_spatial_images`、SCE 的 `metadata`、SpatialData）可以只记图的路径（相对源文件所在目录）而不是像素；构建时找到这些引用，把文件带进数据集，不需再在 `spatial_images` 里重复；同标签的显式声明优先 |
| VIV-C-401 | VIV-401 | **细胞轮廓**：section 的数据带有细胞的分割多边形（Seurat 导出的 Xenium、Vizgen、CosMx 的 `boundaries`：`cell_barcode`、`x`、`y`、`part`，一环的顶点连续排）时，画在点的下面，颜色与点一致（按组、按表达或任何别的着色），选区之外的变暗，悬停的细胞和选中的细胞加圈 |
| VIV-C-402 | VIV-402 | **"Cells"按钮**：每个有轮廓的面板上，按钮在"轮廓线"（Spatial 默认）、"填充"、"关"之间循环；提示说明三种状态 |
| VIV-C-403 | VIV-403 | **缩放门槛与上限**：轮廓只在细胞在屏幕上至少约 4 像素宽时才画（缩小时不画，不拖慢平移）；一次最多画 30,000 个 |
| VIV-C-404 | VIV-404 | **点轮廓内选中该细胞**：点击落在一个轮廓里就选中那个细胞，不论离它的中心多远 |
| VIV-C-405 | VIV-405 | 轮廓是一份**独立的二进制资源**，浏览器自己取，画之前才取；与点同样旋转；不足三个顶点的环丢弃；一个 section 的轮廓超过 3,000,000 个顶点时整份不显示（只显示一部分会被读成"其余细胞没有轮廓"），并在日志里说明 |
| VIV-C-406 | VIV-406 | 轮廓在 Spatial 页和 Linked views 的 section 面板里都有（8.8.0 只有 Linked views；9.0 两页共用同一渲染模块） |
| VIV-C-501 | VIV-501 | **SpatialData 的图留在存储里**：不是小的三通道图片的图（多重染色、单通道显微图、大图）不再内嵌也不再跳过，而是引用存储里 `images/<名字>` 这一组（OME-Zarr 金字塔）和由它的变换算出的范围，Viewer 分块读；`spatial_images = "reference"` 全部引用，`"auto"`（默认）小的三通道图内嵌、其余引用，也可给标签向量或 `FALSE`；存储是 `.zip` 时先解到临时目录，所以不引用 |
| VIV-C-502 | VIV-502 | **SpatialData 的多个坐标系**：一个图和一个区域在它们共有的任何一个坐标系里相遇，不只是各自列出的第一个（Visium HD 4.0.1 把自己的坐标系排在分割所在的前面，旧版找不到它的 hires 和 lowres 图）；两个区域共有的坐标系视为含糊而不用；`affine` 变换按它指名的轴读 |
| VIV-C-503 | VIV-503 | **同一坐标系里的几种区域合成一个 section**（SpaceM：细胞和烧蚀点）：名字取自坐标系，坐标取自该系，这块玻片的图就能放在它们下面；区域是 labels 元素时坐标取自各 mask 的中心（读 mask 本身，表自带的质心列在源图的坐标系里，不在 mask 的坐标系里）；没有位置的细胞丢掉并说明 |
| VIV-C-504 | VIV-504 | **只读表里的某些区域**：`readSpatialDataAsSCE(regions = )` 和 `convertSpatialDataToCerebro(regions = )` 取表里 `region` 列的一部分（例如只要细胞不要烧蚀点） |
| VIV-C-505 | VIV-505 | **细胞是分割 mask 的 SpatialData**（MIBI-TOF、IMC：表注释一个 labels 元素，不是 shapes）：它们的图也放好；此前被丢掉 |
| VIV-C-506 | VIV-506 | **Xenium V1**：`morphology.ome.tif` 和 `morphology_focus/`：16 位、JPEG 2000、金字塔，原样使用 |
| VIV-C-507 | VIV-507 | **Xenium Prime 5K**：四个单通道文件组成一个多文件 OME-TIFF（DAPI、边界染色、18S、αSMA/Vimentin，34,154×23,912，0.2125 µm，uint16，金字塔），给第一个文件（主文件）读其余 |
| VIV-C-508 | VIV-508 | **Xenium 2.0**：H&E `*_he_image.ome.tif`（逐行条带）配 `*_imagealignment.csv`，用 `alignment` 放置 |
| VIV-C-509 | VIV-509 | **Akoya PhenoCycler/Vectra/PhenoImager**：`.qptiff`，或它的 OME-TIFF 导出，原样使用（同 VIV-016） |
| VIV-C-510 | VIV-510 | **Lunaphore COMET、RareCyte Orion**（OME-TIFF）：原样使用；旧说明里标"仅格式"（没有拿这两种仪器的真文件试过） |
| VIV-C-511 | VIV-511 | **IMC、MIBI-TOF**：steinbock 导出的 OME-TIFF 和 SpatialData 里的图原样使用 |
| VIV-C-512 | VIV-512 | **Visium、Visium HD**：输出里的小 PNG 照旧；全分辨率 H&E 是用户自己的 TIFF，给 PNG 或它的金字塔副本 |
| VIV-C-513 | VIV-513 | **Stereo-seq** ssDNA TIFF：要先转一次金字塔 TIFF（读入时的报错说明怎么转，同 VIV-008）；**Slide-seq、Curio** 没有图，什么都不用做 |
| VIV-C-514 | VIV-514 | **CosMx**：每个视野一张 `CellComposite`（或 `CellOverlay`）JPEG（5472×3648），配 `fov_positions_file.csv`，每视野一个引用（VIV-310）；这些是普通 JPEG，不是金字塔，所以走普通图片的路径，但带区域归属 |
| VIV-C-515 | VIV-515 | **转换指南**：对不是金字塔的图说明怎么转一次：`bioformats2raw input.ext image.zarr`（可直接使用）、`raw2ometiff image.zarr image.ome.tif`、`vips tiffsave input.tif output.tif --tile --pyramid --compression deflate --bigtiff`、Python 的 `tifffile`（`subifds`、`tile`）；指南进用户文档，命令也写进 VIV-008 的报错 |
| VIV-C-516 | VIV-516 | **仪器表如实写"实测到什么程度"**：每个平台标"真文件已试"或"仅格式"，不夸大（旧表：Xenium、Xenium 2.0、Akoya、MIBI-TOF 通过 SpatialData、MERSCOPE、CosMx 为真文件；COMET、Orion、Visium 的 TIFF、Stereo-seq 为仅格式） |
| VIV-C-601 | VIV-601 | **网上的 OME-TIFF**：图的路径可以是 `http(s)` 地址（多文件 OME-TIFF 给主文件的地址；OME-Zarr 存储给存储的地址）。Viewer 用 HTTP 范围请求读 TIFF 的目录和视野内的瓦片（服务器必须发 `Accept-Ranges: bytes`），Zarr 的元数据和块当文件读；不下载、不拷贝，几 GB 的图直接打开；只用 base R，不加新包 |
| VIV-C-602 | VIV-602 | **只读允许的主机**：App 只从被告知的主机取图（`remote_image_hosts = "images.example.org"`，只写主机名，不带协议、端口或路径）；别的主机，或地址里带用户名口令，一律不读 |
| VIV-C-603 | VIV-603 | 文件夹形式的 TIFF 不能是远程的（网页服务器不列目录），报错让用户改用主文件 |
| VIV-C-604 | VIV-604 | **远程瓦片在后台进程里读**：三个后台 R 进程（mirai daemons）各自记住读过的目录，取瓦片时 Viewer 自己的进程不被占住：图的瓦片每块 2 至 9 秒时，别的请求仍在 50 至 80 毫秒内答，本地图 30 至 300 毫秒打开；没有 mirai 时回到在进程内读 |
| VIV-C-605 | VIV-605 | **提前读**：数据集被选中时，其 `spatial_images` 里列的远程地址所需的东西（HEAD 请求和文件的目录链）就在后台进程里读，打开图时等这次读的结果而不是重读；旧：Vanderbilt 8.4 GB 图在 Viewer 进程里要停 3.5 秒，改后最长停顿 0.05 秒、打开 0 秒；只在对象的引用里出现的地址，仍在第一次显示时才读 |
| VIV-C-606 | VIV-606 | 远程文件的状态（大小、修改时间）缓存 5 分钟；本地图只在大小和修改时间仍与描述一致时才送瓦片（改过就 404）；远程不逐瓦片再问 |
| VIV-C-607 | VIV-607 | 远程读的块与上限：目录链按 256 KiB 一块读；Zarr 的单个元数据或块文件大于 200 MB 时拒绝（"比一块图应有的大"） |
| VIV-C-701 | VIV-701 | **按本机路径挂 OME-TIFF**：Builder 里"Choose file on this computer"开系统文件对话框（png、jpg、jpeg、tif、tiff）；选中的 TIFF 保留它自己的路径（不上传、不拷进会话），由 Viewer 的读取器描述，在对齐画布上用 Viewer 的瓦片渲染器预览（经会话的瓦片地址） |
| VIV-C-702 | VIV-702 | 构建时原样拷贝：产物里是 `.tiff`，做大小和 MD5 核对；文件大小上限默认不限（`BUILDER_IMAGE_MAX_BYTES = Inf`），配置了上限时超过报"超过配置的文件大小上限" |
| VIV-C-703 | VIV-703 | 读不了的 TIFF 在 Builder 里显示读取器的原因（同 K 域），而不是笼统的"不支持"；读失败的图进问题列表（阻塞），说明怎么转 |
| VIV-C-704 | VIV-704 | **Builder 里也能给多文件和文件夹、Zarr、网址**：旧 Builder 只收单个 TIFF 文件，多文件 OME-TIFF 明说"Builder 还不装，请用 `createShinyApp(spatial_images=)`"；9.0 只有一个引擎、三个入口（规格决定 16），Builder 与函数入口能力一致，所以选文件或选文件夹、给 Zarr 存储、粘贴网址都要能做 |
| VIV-C-705 | VIV-705 | **Builder 里设置作者预设**：预览的通道面板（同 VIV-102 至 VIV-108）改的颜色、显隐、窗口、色图，可以存为数据集的作者预设（旧：只能用 R 的 `channels =` 写） |
| VIV-C-706 | VIV-706 | **Builder 里输入配准**：配准矩阵（3×3 或 csv 文件，含 Xenium 的 `*_imagealignment.csv`）和区域归属（区域列与取值）可以在 Builder 里给，结果是配方里的字段 |
| VIV-C-707 | VIV-707 | Builder 的对齐预览与 Viewer 同一渲染（同一份瓦片渲染和 JPEG 2000 解码器）：同一组参数两边逐像素一致 |
| VIV-C-708 | VIV-708 | 图像描述（宽高、通道、像素大小、层）在添加图时读出并显示给用户（尺寸、通道数、是否 RGB、是否多文件/远程），构建前就能看到 |
| VIV-C-801 | VIV-801 | **`readOmeTiffInfo(path)`**（导出）：不读像素，返回 `width`、`height`、`dtype`、`rgb`、`channels`（名字和颜色）、`physical_size`（`x`、`y`、`unit`，有 z 间距时还有 `z`）、`size_z`、`size_t`、`levels`（每层宽高和瓦片尺寸，最大的在前）；路径可以是 `.ome.tif(f)`、`.tif(f)`、`.qptiff`、`http(s)` 地址、文件夹、`*.companion.ome`、OME-Zarr 文件夹 |
| VIV-C-802 | VIV-802 | **`spatialImageReference(path, bounds, channels, label, alignment, roi_field, roi_value)`**（导出）：生成对象里的图引用；路径相对对象所在目录；`roi_field` 与 `roi_value` 必须成对；`label` 非空 |
| VIV-C-803 | VIV-803 | **描述符**：`spatial_images` 里叶子可以是路径，或 `list(path, bounds, channels, alignment, roi_field, roi_value)`；`channels` 只对 TIFF 图（旧）有效，9.0 对所有瓦片图有效，对 PNG/JPEG 给了要报错；9.0 里这些字段在配方 `spatial.images` 和导出函数 `exportFromSeurat(spatial_images=)` 里（`createShinyApp()` 不再收，规格 6.7） |
| VIV-C-804 | VIV-804 | **允许的主机选项**：旧 `createShinyApp(cerebro_options = list(remote_image_hosts = …))` 和 `options(cerebro.remote_image_hosts = …)`；9.0 里 `cerebro_options` 取消（`shell.md` 第 10 行），所以改成有类型的参数：配方 `output.remote_image_hosts`（主机名数组）和 `launchCerebro(remote_image_hosts = )` |
| VIV-C-805 | VIV-805 | `readSpatialDataAsSCE(spatial_images=, regions=)`、`convertSpatialDataToCerebro()` 的新参数（VIV-501、VIV-504），保留名字 |
| VIV-C-806 | VIV-806 | 对象里存图引用后，对象的读写保持引用（旧：另存的对象保留配准矩阵）；9.0 没有 `Cerebro` 类，这条落在源适配器：Seurat、SCE、SpatialData 里的引用被 `ingest` 读到并写进数据集 |
| VIV-C-807 | VIV-807 | 演示启动器：`Rscript run-demo.R --data=xenium`（只下载 2.1 GB 的形态学图并挂到 Xenium 示范数据集，作为 "Mouse brain (Xenium)" 的第二个底图，紧挨 PNG）和 `--data=xenium5k`（见 VIV-1102）；9.0 里对应 `downloadDemoData()` 与 A-03 的演示数据 |
| VIV-C-901 | VIV-901 | 瓦片图作为 **Spatial 页单 section 视图**的背景："Background image"下拉里与别的图并列，选中才取，选一张或不选；对齐、不透明度、显隐同 SPT-021 至 SPT-025 |
| VIV-C-902 | VIV-902 | 瓦片图作为 **Linked views 的 section 面板**背景（受"背景图"开关、按 section 各选一张）；一个 OME-Zarr 或文件夹形式的图在 Linked views 里不再因"找文件"失败而不显示 |
| VIV-C-903 | VIV-903 | **section 网格里的瓦片图**：每个 section 面板各选自己的图，网格里最多同时显示的面板内都有瓦片图；59 个 section 的网格不会同时去取所有 section 的瓦片（只取视口内的），瓦片纹理在一个上下文里按字节数淘汰。8.8.0 分支没有网格（网格在基线的后续提交里），9.0 两者要一起工作 |
| VIV-C-904 | VIV-904 | 同一图在多个面板（Spatial 页和 Linked views 的同一 section，或克隆面板）里共用同一份已取的瓦片，不重复取、不重复解码 |
| VIV-C-905 | VIV-905 | 图片相关的页面说明：对齐设置里的作用范围提示（现在调的是哪个 section 的图），通道设置作用于哪个面板的图 |
| VIV-C-906 | VIV-906 | **没有 WebGL2 时**：保留旧的 CPU 合成后备（"没有 WebGL 2 的浏览器用 CPU 循环，像素相同"）。9.0 里它是 `render` 的 Canvas 2D 后端（规格 8.7、决定 8，2026-12-13 所有者决定保留），实现同一个 `Renderer` 接口：只合成视野内的瓦片，按屏幕分辨率逐通道加色，慢但画得出；通道控件、Z/T、概览、拆分、轮廓照常可用，只是一次最多合成 8 个通道、点数有上限（限制写在规格 8.7）；CPU 模拟 WebGL2（SwiftShader、WARP）仍走 WebGL2 路径 |
| VIV-C-907 | VIV-907 | 导出图片（PNG）时包含瓦片图当前所显示的内容；导出的图中通道设置与屏幕一致 |
| VIV-C-908 | VIV-908 | 数据集切换时释放上一个数据集的图像渲染器和瓦片，并取消未完成的瓦片请求 |
| VIV-C-1001 | VIV-1001 | 文件不是 TIFF、目录损坏、数据比文件长 |
| VIV-C-1002 | VIV-1002 | 样本类型不支持（如 64 位） |
| VIV-C-1003 | VIV-1003 | 压缩不支持 |
| VIV-C-1004 | VIV-1004 | 每像素样本数不支持（只支持 1 个，或 8 位 RGB） |
| VIV-C-1005 | VIV-1005 | RGB 存成分开的平面 |
| VIV-C-1006 | VIV-1006 | 预测器不是 1 或 2（浮点预测器） |
| VIV-C-1007 | VIV-1007 | JPEG 瓦片不是 8 位；JPEG 2000 瓦片有多个样本、是有符号或浮点或 RGB |
| VIV-C-1008 | VIV-1008 | 没有图像目录、目录成环、平面没有宽高或没有瓦片/条带 |
| VIV-C-1009 | VIV-1009 | 声明的平面比文件里的多（文件可能不完整）；没有图像描述 |
| VIV-C-1010 | VIV-1010 | 多文件：缺伴随文件；只含像素的文件找不到主文件；文件夹里没有 TIFF；文件大小或类型不同；RGB 与别的合成 |
| VIV-C-1011 | VIV-1011 | 无缩小副本且最小层超过 400 个瓦片 |
| VIV-C-1012 | VIV-1012 | 通道预设：点了不存在的通道；颜色不合法；`visible`、`min`、`max`、`label`、`colormap` 的类型或取值不对；`min` 不小于 `max`；出现未知键 |
| VIV-C-1013 | VIV-1013 | Zarr：没有 multiscales、没有层、层没有数组、轴不是以 y、x 结尾、层尺寸或类型不同、层顺序乱、有过滤器、Fortran 顺序、64 位整数、不支持的编解码器（含分片）、块比形状短 |
| VIV-C-1014 | VIV-1014 | Blosc：不是 c-blosc 1 格式、截断、压缩器不是 lz4/zstd/zlib、位洗牌、delta 过滤 |
| VIV-C-1015 | VIV-1015 | 浏览器不能解 Deflate（没有 `DecompressionStream`） |
| VIV-C-1016 | VIV-1016 | 远程：连不上、HTTP 状态不是 200、不报大小、不接受范围请求、主机不在允许名单、地址带用户名口令、文件比一块应有的大 |
| VIV-C-1017 | VIV-1017 | 描述符：叶子没有 `path`；标签空或重复；路径不是文件或文件夹；扩展名不是 png、jpg、jpeg、svg、TIFF；对 PNG/JPEG 给了 `channels`；未知数据集或 section；`remote_image_hosts` 不是主机名 |
| VIV-C-1018 | VIV-1018 | 把 TIFF 内嵌进对象被拒绝，说明改用 `spatial_images`（图是文件，分块读）；9.0 里这条变成"对象里的 TIFF 作为引用处理" |
| VIV-C-1019 | VIV-1019 | Viewer 里图读不出来时：面板提示"背景不可用：<section>"，日志写原因；未授权的路径或主机的图被拒绝并记一条 |
| VIV-C-1020 | VIV-1020 | 限制（旧实现的已知边界，9.0 要么去掉要么照写进文档）：QPTIFF 最后一级是条带不用；文件夹形式的 TIFF 不能远程；`.zip` 的 SpatialData 里的图不能引用；JPEG 2000 只支持 8、16 位无符号灰度；一次瓦片请求最多 64 个通道；一次绘制要的瓦片超过 256 个时改用更粗的层；同时在途的瓦片请求最多 6 个；轮廓超过 3,000,000 个顶点整份不显示 |
| VIV-C-1021 | VIV-1021 | **旧分支修过的缺陷要有回归测试**：Xenium 对齐文件方向反了（`b91474300`）；SpatialData 只认各自列出的第一个坐标系（`c67c51f1e`）；CosMx 首次放置图上下反了（`db33017e3`）；Linked views 的文件夹背景找文件而不是取瓦片地址（`761b8f6e6`）；远程待读列表用了顶层 `$<-` 赋值（`99f005820`）；多个文件各自描述整组时把通道重复计数（`49c8dbdd1`） |
| VIV-C-1101 | VIV-1101 | **Xenium 小鼠脑形态学图**：`Xenium_V1_FF_Mouse_Brain_Coronal_Subset_CTX_HP_morphology.ome.tif`，2,136,455,319 字节，MD5 `f4cf6eb8469b95df228c089e63092b7e`，BigTIFF，25,640×16,652，0.2125 µm，uint16，1,024 的 JPEG 2000 瓦片，七层；由 `run-demo.R --data=xenium` 下载，挂到 "Mouse brain (Xenium)" 的第二个底图 |
| VIV-C-1102 | VIV-1102 | **Xenium Prime 5K 小鼠脑示范数据集**（`--data=xenium5k`）：63,162 个细胞、5,006 个基因、26 个图聚类、细胞多边形 1,577,979 个顶点、四通道形态学图（多文件 OME-TIFF）；原始包 5,786,076,936 字节，MD5 `2689ba7a7be7b73d70484a6aa9211e13`，不解压 3.7 GB 的转录本；数据集标签 `Mouse brain 5K (Xenium Prime)`，空间条目 `fov`，背景 `Morphology (4 channels)` |
| VIV-C-1103 | VIV-1103 | **Viv 的小测试文件**：Bio-Formats 写的 OME-TIFF、每通道一个 TIFF 的文件夹、OME-Zarr 0.1、0.4、0.5，Viv 的 MIT 许可；以及 JPEG 2000 的两个小夹具 |
| VIV-C-1104 | VIV-1104 | **CosMx NSCLC Lung13**：82,843 个细胞、20 个视野、每视野 5472×3648 的 JPEG；`Lung13_fov_positions_file.csv` |
| VIV-C-1105 | VIV-1105 | **Vanderbilt 肾图**（Viv 示范桶）：8.4 GB，52660×36040，4 通道，远程 |
| VIV-C-1106 | VIV-1106 | **Akoya LuCa-7color**（`.qptiff`，2.1 GB，5 个波段）及它的 OME-TIFF 转换 |
| VIV-C-1107 | VIV-1107 | **Vizgen MERSCOPE 开放样例的裁切**：1,179 个细胞、3,704×3,704 的四种染色马赛克、`micron_to_mosaic_pixel_transform.csv` |
| VIV-C-1108 | VIV-1108 | **Xenium 2.0 人肺 H&E**：`Xenium_V1_humanLung_he_image.ome.tif` 与 `_imagealignment.csv` |
| VIV-C-1109 | VIV-1109 | **SpatialData 样例**：Visium HD 小鼠脑（84,031 个细胞）、Vizgen MERFISH 小鼠脑、SpaceM HeLa/NIH3T3、MIBI-TOF、小鼠肝（6,432×6,432 单通道图） |
| VIV-C-1110 | VIV-1110 | **多 section 空间数据集**（日常回归）：`eae`（52 个 section，图在 `.pictures/`）、`ms`（Xenium，6 个 section）、`allen`（59 个 section）、`cosmx`（8 个）；用来验网格里瓦片图的取数范围 |
| VIV-C-1111 | VIV-1111 | 缺的数据**按"走官方读取路径"构造**：没有真文件的格式（COMET、Orion、Stereo-seq）用 `tifffile`、`vips`、`bioformats2raw` 之类官方工具从公开图像写出符合格式的夹具，不用我们私有的写法；构造脚本放进 `tools/`，来源与许可写进 `datasets.md` |
