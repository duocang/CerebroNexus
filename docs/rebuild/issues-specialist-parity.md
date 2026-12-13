# 专科页对齐（FP-04 至 FP-06）：取舍、没做的和还要在运行时验证的

分支 `rebuild/specialist-parity`。范围：Trajectory、Immune repertoire、HLA & TCR motifs、Trekker、Clonal UMAP。每一项有单元测试（vitest、testthat）；e2e 文件按新界面改过，但本文写成时没有在真机上跑过，见第 6 节。

## 1. 做了什么

| 编号 | 内容 | 位置 |
| --- | --- | --- |
| VP-05 对齐 | 页头（标题、副标题、琥珀色 Info 按钮和对话框）、箱子外壳、旧文案：Trajectory、Immune、HLA、Trekker 四页 | `srcts/src/pages/scatter/pageheader.tsx`、`box.tsx`，各页目录 |
| FP-04 | IMR-006 组顺序可拖；IMR-019 配对散点的 facet 与两层；Clonal UMAP 选项卡；两个会话同时第一次打开同一数据集只读一次 | `clonal/`，`R/vapp_immune_pair.R`、`vapp_immune_*.R` |
| FP-05 | HLA 范围（单个等位基因、Class I × II 配对）、队列筛选、携带者着色、Network data 超过 25,000 行滚动、按分组列汇总节点（Q-009 第 1 条）、四个并列选项卡、引擎读取 HLA 声明 | `hla/`，`R/vapp_derive_hla.R`，`R/eng_ingest*.R`、`eng_steps_attach.R`，`inst/cnx/recipe.schema.json` |
| FP-06 | 页头与 Info（带示意图，TRK-016）、外部组织学图片配置（TRK-010）、邻域（Niche radius）与克隆型信息、旧文案 | `trekker/`，`R/vapp_derive_trekker.R`，`R/vapp_config.R` |

## 2. 新增的契约

都已追加到 `contracts.md` 最后一节：派生值 `hla_typing`、`trekker_image`，配方 `content.hla`，HLA 范围的语义，应用设置 `trekker_image`。

## 3. 取舍（和旧 Viewer 不一样的地方，以及为什么）

**HLA**

1. **范围图是诱导子图，版面沿用。** 范围内的图取全细胞图上"有范围内细胞的节点"。汉明距离 1 的边只由 CDR3 对决定，所以与重建等价（`hla-scope.test.ts` 里有节点与边的逐项核对）。版面位置不重算：好处是切换范围不动图、不发请求；代价是范围很小时节点分布稀疏。旧页面每次重算版面。
2. **分型只用库里存的那份。** `hla_typing` 派生值读 `vapp_hla_stored_typing()`；在 Data & QC 选项卡上传的分型只留在那个选项卡的会话里，不进 Motif Network。旧页面是同一个会话里共享的。
3. **Class II 一侧只有 HLA-DRB1，配对需要谱系列。** 没有谱系列（`hla.lineage_column`）的数据集，配对选项不出现，范围说明里写原因（`NO_LINEAGE`）。
4. **队列筛选在浏览器里按元数据列做。** 只有等位基因和携带者清单来自 R。引擎建的数据集 `hla.filters` 为空时，改用清单里 `groups.columns` 里列出等级的分类列（至多 24 级）。
5. **节点按分组列汇总在浏览器里算**（`colourscope.ts` 的 `singles`、`distribution`），测试证明与写入器的 `<col>`、`<col>_dist` 两列相等（`hla-scope.test.ts`）。引擎路径当时没有写这些列，所以不依赖写入器。
6. **"Split motifs by V gene"不是开关**，由写入器的 `receptor_key` 在建数据时定死。
7. **最小基序、读数、"Show unconnected"留在工具栏**，没有挪进设置抽屉的 Analysis 分节：抽屉现在不是粘性的（粘性行为属于 VP-05 框架）。
8. **旧的 1,300 行 HLA 指南和免疫的分页指南没有搬**，Info 里只有简短说明和"这页报告的是共现，不是限制性"的警告。
9. **图着色没有分组（optgroup）**：`ui/Select` 不支持。
10. **Network data 的滚动模式**（超过 25,000 行）用"Sort by"下拉加每列一个过滤输入框，不是可点的表头。25,000 行以内仍是分页表，行为不变。
11. **"Recommended initial cohort"**（图集级数据自动取子集）没做。

**Immune / Clonal UMAP**

12. "Group results by"只有一个控件；Clone definition 选择留在 Clonal 选项卡。
13. 旧的各页指南不搬。

**Trekker**

14. **外部图片放在应用设置里，不在配方里。** `config.json` 的数据集条目可写 `trekker_image: {file, label?, bounds?}`（`file` 相对应用目录，PNG 或 JPEG）。R 把它复制到派生目录，浏览器通过派生值 `trekker_image` 取到地址、大小。理由：旧页面也是应用选项（`spatial_images[[dataset]]$trekker`），图片不属于数据集本身。代价：Builder 的配方和打包还不会写这一项，目前要手工编辑 `config.json`。旧的 `viewport_bounds`、预设（偏移、缩放、翻转、旋转）没搬，改用设置里的 Picture 滑块（都只在本次访问内有效）。
15. **缺 `bounds` 时按图片长宽比放进核的范围正中，不拉伸。** 旧页面缺 bounds 时怎么放没有逐项核对。有 bounds 时 `affine` 与写入器一致（第一行像素在最小 y）。**方向未在真机上对过**，见第 6 节。
16. **页内图片优先于数据集自带的**，自带的留在设置的 Picture 下拉里可选。外部图片默认透明度 0.5，自带那张被选时按 1。
17. **邻域是浏览器里对全部核做的线性扫描**（半径内的核按细胞类型计数，含被点的核本身）。几十万核时一次点击要扫一遍：未测。半径单位按核的坐标单位当作 µm。
18. **免疫克隆型只显示"Gene"定义下的克隆**（与 Clonal UMAP 的起始定义一致），不随页面选项变。数据集没有免疫块时不显示这一节。夹具里的 Trekker 数据没有免疫块，所以这一节只有单元测试（合成数据），没有真数据。
19. 没做：Trekker 的 Linked views 面板、Moran 角标与 "Spatial pattern" 弹窗、面板头信息钮、Insights 折叠头的三行结构（见 `visual-diff.md` TK-09、TK-10）。

**共用**

20. 本地保留了 `PageHeader`、`Dialog`、`InfoButton`（`scatter/pageheader.tsx`）和 `Box`、`Gear`、`Switch`（`scatter/box.tsx`），与 `vp05-frame` 的 `@cnx/ui` 同名部件并存，合并后换掉。
21. 选区状态行、Share、Trajectory 的 Split by、组标签、点边框、保持方形：框架的事，没做。

## 4. 没做的

- HLA 页的上述第 7 至 11 项。
- Trekker：第 19 项。
- Builder 与配方里没有 `trekker_image` 的输入；`content.hla` 的声明已进配方和引擎，但没有在 Builder 界面里露出。
- FP-09 的七个数据集（`Projects/data/large-examples/cnx-content/`）：单元测试用的是 `tests/specialist-fixtures` 里的夹具，没有用它们做数值核对。`hla-dextramer` 的 HLA 声明已由引擎读取，但没有用它的真数据跑过。
- 没有做性能测量：邻域扫描、HLA 范围切换、25,000 行以上的虚拟滚动的耗时都是"未测"。

## 5. 单元测试覆盖

- TS：`hla-scope.test.ts`（范围、队列、配对、携带者着色、诱导子图、派生值只请求一次、节点汇总等于写入器、无分组等级时的替代列）、`hla-table-view.test.tsx`（滚动模式、范围内行、配对一侧列）、`hla.test.ts`（四个选项卡）、`trekker.test.ts`（外部图片的解析与摆放、先于自带图片、邻域逐点核对、克隆索引、新文案）、`trekker-page.test.tsx`（页头与 Info 示意图）、`dataset.test.ts`（完整地址原样返回）、`clonal.test.ts`。
- R：`test-vapp-derive-hla.R`、`test-vapp-derive-trekker.R`（设置检查、复制、地址按内容、无设置）、`test-eng-ingest.R`、`test-eng-attach.R`（HLA 声明）、`test-v2-compute-immune-pair.R`、`test-v2-module-hla.R`。

## 6. 还要在真机上验证的清单（本文写成时未做）

- [ ] 按新界面改过的 e2e 文件逐个跑：`tests/e2e/specialist/{trajectory,clonal,immune,hla,trekker}.e2e.mjs`、`tests/e2e/stats/hla.e2e.mjs`（含 `helpers.mjs` 的 `R_TAB.hla_tcr_motifs`）。
- [ ] HLA：用 `hla-dextramer`（FP-09）在真实 Shiny 里选一个等位基因，核对范围内节点数、携带者着色图例、配对（Class I × II）、队列筛选；`hla_typing` 请求只发一次。
- [ ] HLA Network data：用超过 25,000 行的数据看滚动模式的流畅度与排序、过滤。
- [ ] Trekker 外部图片：在 `config.json` 写 `trekker_image`，看图片位置与方向（有 bounds 与无 bounds 各一次）、与数据集自带图片的切换、浏览器里图片的地址与内容类型。
- [ ] Trekker 邻域：大数据集点击核的响应时间。
- [ ] Trekker 页头 Info 对话框与示意图的样子，对照旧页面并排截图。
- [ ] Trajectory、Immune、HLA 页头的并排截图（`visual-diff.md` 的 TJ、IR、HL 项）。
- [ ] 两个会话同时第一次打开同一数据集（IMR 的"只读一次"）：服务端日志里只有一次读取。
- [ ] 与 `vp05-frame` 的共用部件合并后，换掉本地的 PageHeader、Dialog、InfoButton、Box、Gear、Switch，核对页面没有变样。
- [ ] 在 Windows 的真 GPU 上看一遍 Trekker 的图片叠加。

## 7. 要问负责人的

1. Trekker 外部图片放在 `config.json` 里是否可以，还是应该进配方（Builder 里让作者选图）？
2. HLA 范围沿用全细胞版面是否可接受，还是要对范围重算版面（要在 R 或浏览器里加一个力导向步骤）？
3. 是否要把 Data & QC 上传的分型接进 Motif Network（需要一个会话级的派生值）？
