# 专科页对齐（FP-04 至 FP-06）：取舍、没做的和还要在运行时验证的

分支 `rebuild/specialist-parity`。范围：Trajectory、Immune repertoire、HLA & TCR motifs、Trekker、Clonal UMAP。每一项有单元测试（vitest、testthat）；e2e 文件按合并后的共用页框改过，并在 Windows 上逐个跑过（结果见第 6 节）；真 GPU 下的外观与大数据耗时仍是"未测"。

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

## 6. 运行时验证

### 6.1 已跑（Windows，R 4.6.1，Playwright，一次只跑一个文件）

- `tests/e2e/specialist/`：`trekker` 14/14、`trajectory` 11/11、`clonal` 9/9、`hla` 18/18。
- `tests/e2e/stats/`：`immune` 8/8（九个选项卡由页面的选项卡行切换；样本数据的 `defaults.immune_tabs` 只列三个，所以用 `variant` 换成全部九个）、`hla` 6/6。
- 合并共用页框后 e2e 需要跟着改的地方：散点页的工具按钮要有 `aria-label`（`frame.tsx` 的 `TOOL_NAME`，共用的 `useTool` 按它找按钮）；共用图例是压在画布上沿的一行，会吃掉落在它上面的按下与松开，所以拖框的起止点要避开上沿 60 px；图例改成单选；Switch 的标签不再包住输入框；Immune 与 HLA 的 R 选项卡行由 TS 的选项卡行驱动，R 自己的 `-tab` 单选是隐藏的，探针的 `controls.tab` 不再有。
- 合并后发现并修了一个真问题：HLA 的 Associations 表在第一次读取 immune 行完成后仍是空的（`summary`、`breadth` 表 0 行，分析包的 `allele_overlap.csv` 为空）。原因是 `segments` 用了 `bindCache`，缓存的值表达式不跟踪依赖，键里只有 `fingerprint()` 与 `chain()`，工作进程读完行之后没有任何东西让它重算。键里加了 `loader$ready()`（加载器新导出的"已读好的数据集指纹"）。在此之前这些表是否空，取决于行是否已被同进程里更早的会话读进缓存；我没有在 `rebuild/main` 上专门复现这条路径，所以不下"main 也有这个问题"的结论。这条没有单元测试（要一个异步工作进程，testServer 里不稳），由 e2e 的 HLA-026 至 028 和 HLA-019 守着。

### 6.2 还没做的清单
- [ ] HLA：用 `hla-dextramer`（FP-09）在真实 Shiny 里选一个等位基因，核对范围内节点数、携带者着色图例、配对（Class I × II）、队列筛选；`hla_typing` 请求只发一次。
- [ ] HLA Network data：用超过 25,000 行的数据看滚动模式的流畅度与排序、过滤。
- [ ] Trekker 外部图片：在 `config.json` 写 `trekker_image`，看图片位置与方向（有 bounds 与无 bounds 各一次）、与数据集自带图片的切换、浏览器里图片的地址与内容类型。
- [ ] Trekker 邻域：大数据集点击核的响应时间。
- [ ] Trekker 页头 Info 对话框与示意图的样子，对照旧页面并排截图。
- [ ] Trajectory、Immune、HLA 页头的并排截图（`visual-diff.md` 的 TJ、IR、HL 项）。
- [ ] 两个会话同时第一次打开同一数据集（IMR 的"只读一次"）：服务端日志里只有一次读取。
- [ ] 已换成共用的 PageHeader、Dialog、InfoButton、Switch；本地的 `Box`（带 `bar` 槽）与 `Gear` 按 `vp05-frame` 的答复保留，共用 `Box` 这一轮不加 `bar`/`actions`。并排看一遍页面有没有变样（未做）。
- [ ] 在 Windows 的真 GPU 上看一遍 Trekker 的图片叠加。

## 7. 要问负责人的

1. Trekker 外部图片放在 `config.json` 里是否可以，还是应该进配方（Builder 里让作者选图）？
2. HLA 范围沿用全细胞版面是否可接受，还是要对范围重算版面（要在 R 或浏览器里加一个力导向步骤）？
3. 是否要把 Data & QC 上传的分型接进 Motif Network（需要一个会话级的派生值）？
