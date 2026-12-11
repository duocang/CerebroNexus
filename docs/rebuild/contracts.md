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
| `panels[i].overlays` | `{hulls: n, labels: n, outlines: n}` 等叠加层数量 | 补 |
| `legend[]` | 图例条目：`{label, color, count, hidden}`；连续着色时是色带 `{min, max}` | 规格（条目）、字段补 |
| `selection` | `{n, rows, visibleN, source}`：选区的细胞数、选中的行号（升序）、其中当前未被隐藏或过滤的个数、选区来自哪个面板 | 规格（rows）、其余补 |
| `selectionSummary` | 选区下的组成卡与读数：`{total, composition: [{level, count}], clonotypes: [...]}` | 补 |
| `table` | 选中细胞表：`{nRows, columns, names(rows)}`（`names` 取表里某些行的细胞名） | 补 |
| `lastExport` | 最近一次导出（CSV、Excel、分享 JSON）的内容摘要：`{kind, nRows, names, json}` | 补 |
| `filters` | `{hidden: {列: [level…]}, groups: {列: [level…]}, pct}` | 补 |
| `controls` | 控件的当前值：`{gene, genes, rgb, layout, split, columns, …}` | 补 |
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
| CT-21 | 任一散点页，没有可用 GPU（浏览器关硬件加速，`gpu.software` 为真）；选 3 个面板 | 稳定 | `panels.length` ≤ 2 并有提示；打开设置里的"显示全部面板"后 `panels.length` = 3；`gpu.webgl2` 为假（建不出 WebGL2）时散点页显示说明且统计页照常可用（PRJ-118、规格第 8.7 节） | 规格 8.7 |
| CT-22 | 任一散点页 | 导出分享 JSON；在一个新的会话里打开它 | `selection.rows`、`filters`、`panels[i].colorBy`、`camera` 与导出时相同；JSON 里没有表达值、图片像素、文件路径；JSON 超过 5 MB、嵌套深度超限、含未知字段、基因名或条码不存在时给出明确错误，`errors` 非空且页面状态不变（PRJ-134、LNK-082） | PRJ-134 |

---

