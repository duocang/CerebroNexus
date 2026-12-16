# FP-06 Trekker 页补齐：做了什么、数值对照、没做的和要你定的

分支 `rebuild/fp-06-trekker`（基于 `rebuild/fp-04-06-specialist`，已合入其最新提交 bfd306b71），全部本地提交，未推送。旧 Viewer 基线 `base-cc06cf5e8`（cc06cf5e8），只读。

数据：`C:\Users\wangx\Projects\data\large-examples\cnx-content\trekker-demo.cnx`（1,000 个细胞核）。旧参照来自旧 Viewer 的 `demo_trekker.crb`，在 8801 上用 Windows Chrome 逐项读出，生成 `tests/reference/content/pages/trekker-page.json`（提取脚本在 `catch\rebuild\fps\trekker\`，不进仓库）。

## 1. 做了什么

| 项 | 内容 | 位置 |
| --- | --- | --- |
| A1 Linked views 的 Trekker 面板 | 打开时默认是投影加 Trekker 核（没有切片的数据集），面板标题 "Physical (Trekker)"；面板头 info 钮、Moran 角标、证据点说明 | `srcts/src/pages/linked/`（`session.ts`、`panes.tsx`、`trekkerpanel.ts`、`names.ts`、`space.ts`） |
| A2 TK-09 Moran 角标与 "Spatial pattern" 对话框 | 在浏览器里算（6 近邻，最多取样 1,000 个），所有连续着色下都有；Trekker 页与 Linked 页共用 | `trekker/moran.ts`、`trekker/badges.tsx` |
| A3 面板头 info 钮 | 标题 "Trekker coordinate source, QC & Moran's I"，点开是同一份说明 | `trekker/badges.tsx` |
| A4 TK-10 Insights 头 | 三行（TREKKER 小字、标题、副标题）加 chevron，三个选项卡：Cell inspector、Data and QC、Spatial autocorrelation — Moran's I | `trekker/insightsview.tsx`；Linked 页的宿主 `linked/trekkerinsights.ts` |
| A5 TK-08 / TK-12 | 面板标题 "Spatial" / "UMAP" / "UMAP → Spatial"；两个小标题与头部文字按旧版 | `trekker/` |
| A6 TK-14 "Positioning evidence" | 图例小圆点说明加对话框（证据图大图） | `trekker/insightsview.tsx`、`linked/linked.tsx` |
| A7 TK-16 | 选择条里的 Focus（缩放到选中的核，再按一次回到原视图）；"Active cell" / "Picked nucleus <名>" 状态条，Linked 页状态条里也有 Focus 和 Clear | `scatter/frame.tsx`、`scatter/session.ts`、`linked/readout.tsx`、`linked/focus.ts` |
| A8 TK-11 文案 | 邻域标题 "Niche of picked nucleus N neighbours within R µm · by <分组列>"，空结果 "No other nuclei within this radius — increase the niche radius."；QC 卡片、位置表、盐渍（salvage）说明文字按旧版，并改成由数据驱动（见第 4 节） | `trekker/insights.ts`、`linked/readout.tsx` |
| B TRK-012 检查器 | 各行与旧卡片一致，另保留一行 "UMIs in the top bead cluster" | `trekker/inspector.ts` |
| B TRK-014 QC | 六张卡的状态与分块容差、位置表、范围说明、来源行全部取自数据文件里的 QC 记录，不再写死演示文字 | `trekker/insights.ts` |
| B TRK-015 Moran 表 | 12 行加排名，"Show in plot →" 把两个面板改成该基因着色（Trekker 页与 Linked 页都通） | `trekker/insightsview.tsx`、`linked/trekkerinsights.ts` |
| B 邻域 | 不数核自身；距离 ≤ 半径（坐标先四舍五入到 2 位小数）；按 `cell_type`（没有则当前着色分组，再没有则第一个分组）汇总；半径 50 / 100 / 250 / 500 µm 都和旧版一致 | `trekker/neighbours.ts`、`trekker/session.ts` |
| B 克隆型信息 | 抽出 `CloneLookup`，Trekker 页与 Linked 页共用 | `trekker/clones.ts` |
| B Linked 联动 | Linked 页点核后：检查器、邻域、状态条、Moran 角标、Insights 三个选项卡全部联动；证据默认开；有 Insights 时面板保持 560 px 高度，页面可滚动（和旧页面一样） | `linked/` |
| C 外部组织学图片 | `trekker_image` 的位置与朝向按旧规则修正（图片上沿对齐最大 y，即直立）；Linked 页的 Trekker 面板也画这张图 | `trekker/external.ts`、`linked/trekkerpicture.ts` |
| 构建产物 | `inst/web/dist` 重建，各自独立提交（`build(dist):`） | `inst/web/dist/` |

提交（按时间，旧到新）：364f1b1e8、7f256cece、013540690、16a99642c（build）、d3c21cd5d、95c438da9（build）、5ead6b03f、8549f57a3（build）、96abca9f2、92e0cbbbd、a66ee6f0f（build）、bc2f2bc70、5548b6b59（build）、dd4e859d7（合并 fp-04-06-specialist）。没有改 R 代码，也没有改 `docs/rebuild/todo.md`。

## 2. 数值对照（C：FP-09）

新 = `trekker-demo.cnx` 经新 Viewer 读出；旧 = 同一数据集在旧 Viewer（8801）读出；"一致"= 与旧值相等，或在表中写明的容差内。测试在 `tests/e2e/specialist/content-trekker.e2e.mjs`，数据集缺失时整文件跳过。

| 项 | 新 | 旧 | 一致 |
| --- | --- | --- | --- |
| 点数、行映射（`rows.u32` 为恒等） | 1,000，第 n 个核 = 第 n 个细胞 | 1,000 | 是 |
| 细胞类型图例 | Astro 63、DG 77、ExN 372、InN 245、Micro 22、Neuron 89、Oligo 109、OPC 23 | 相同 | 数量一致；顺序、颜色不同，见 FP-10 候选 4 |
| 簇的等级（cluster / seurat_clusters） | 18 级（0 至 17），数量与旧版相同 | 18 级 | 是（旧版按字符串排序，新版按编号） |
| 基因着色范围（色条两端） | Dgkb 0.0–3.5、Plp1 0.0–3.2、Snap25 0.0–2.3、Gad1 0.0–1.8 | 相同 | 是 |
| 字段着色范围 | Myelination −0.3–1.7；nUMI 1391–3529；Spatial purity、Cross-space concordance、Position confidence 与旧版的真实最小最大值相同 | 同左；旧色条对三项 0 至 1 的字段显示字节值 0.0–255.0 | 数值一致；旧色条的 255 是显示缺陷，新版显示真实范围 |
| 八个核的坐标（1、2、3、71、76、250、500、1000） | 物理坐标与 UMAP 坐标 | 同 | 物理坐标一致；UMAP 坐标在 2 号核差 0.1（旧版 12.0，新版 12.1，原值 12.05，旧版经过四舍五入后的存储再读出），测试容差 0.11 |
| 六张 QC 卡 | 总数 11,886；100.00% 在文库；100.00% 有效条形码；84.98%（10,101）至少一个位置；62.43%（7,420）高置信；22.56% 两个及以上位置（警告） | 相同 | 是（状态也一致） |
| 位置表（5 行） | 与旧版相同 | 相同 | 是 |
| 盐渍说明与范围说明里的数字 | 与旧版相同 | 相同 | 数字一致；文字由数据驱动，见第 4 节 |
| 来源（provenance）行 | 取自数据里的 QC 记录与元数据 | 旧版写死的演示文字 | 取值不同，见第 4 节 |
| Moran 角标，9 种着色 | Spatial purity 0.1522、Cross-space concordance 0.1803、Position confidence 0.0469、Myelination 0.0560、nUMI 0.0554、Dgkb 0.2182、Plp1 0.0468、Snap25 0.0384、Gad1 −0.0182 | 相同 | 差在 5e-4 以内 |
| Moran 表 | 12 行加排名，Dgkb 0.2603、Dpp10 0.2554、Tshz2 0.2378、Synpo2 0.2263、Rmst 0.2162、Pdzrn3 0.2146、6530403H02Rik 0.2129、Zfhx3 0.2110、Ntng1 0.2013、Tafa1 0.1927、Vav3 0.1912、Epha6 0.1858 | 相同 | 是 |
| 检查器（1、2、3、500、1000 号核） | 条形码、标题、位置、Spatial purity / Cross-space concordance / Position confidence / bead noise / spatial barcodes / positioning evidence | 同 | 是（旧版条形码行在若干核上显示 "false"，是旧版的缺陷，没有照搬） |
| 250 µm 内邻居数（1、2、3、71、76、250、500、1000 号核） | 5、1、9、5、8、2、8、4 | 5、1、9、5、8、2、8、4 | 是，且不含核自身；按类型与按簇两种汇总的各级数量都一致 |
| 500 号核在 50 / 100 / 500 µm 的邻居数 | 与旧版相同 | 相同 | 是 |
| Linked 页：Moran 角标 | Myelination 0.0559909、Dgkb 0.2181676 | 同 | 是 |
| Linked 页：八次点选 | 邻居数与按簇的各级数量 | 同 | 是 |
| 外部图片，带 `bounds` | 图片拉到 `bounds`，上沿在最大 y，直立；用 `tissue_01_he.jpg` 的两个孔的位置检验 | 旧专用页：图片与范围同时存在才画；Linked 页同理 | 位置与朝向一致（测试用截图亮度在孔的位置检验）；见下 |
| 外部图片，不带 `bounds` | 居中、保持宽高比放进核的范围 | 旧专用页不画；Linked 页拉伸到核的范围 | 不同，见 FP-10 候选 3 |

## 3. 验证记录

- TS：`cd srcts && npm run all` 通过（类型、lint、vitest 1,310 通过 1 跳过、check-style、check-dist）。没有加 `--testTimeout`。
- e2e（Windows Chrome，逐文件跑）：`trekker.e2e.mjs` 14 通过；`content-trekker.e2e.mjs` 17 通过；`linked.e2e.mjs` 13 通过；`parity.e2e.mjs` 5 通过。日志在 `catch\rebuild\fps\trekker\e2e-*.log`。
- R 测试：未跑，这个分支没有改 R。
- `Rscript tools/check_rebuild_rules.R ../rebuild-FPSTRK`：输出 "rebuild rules: no violations"。
- 合并 fp-04-06-specialist 之后重新跑了 `check-dist`（通过）；合并带来的只有 `package.json` 一行脚本。
- 真 GPU 下的外观与耗时：未测。

## 4. 与旧版有意不同的地方

1. 旧版 QC 与来源文字里有写死的演示数据措辞（例如 "The label must be vendor_confidently_positioned."、范围标记的演示说明）。新版文字全部由数据里的 QC 记录与元数据生成，换一个数据集会显示它自己的内容；演示数据以外的数据集不会出现旧文字。
2. 检查器多一行 "UMIs in the top bead cluster"（旧卡片没有，数据里有）。
3. 点击核后检查器自动打开；旧版要再点 "Details"。
4. 旧版把条形码显示成 "false" 的问题没有照搬。

## 5. 截图（D）

目录 `C:\Users\wangx\Projects\catch\rebuild\fps\trekker\`，`old-<nn>-<说明>.png` 与 `new-<nn>-<说明>.png` 成对；旧版是 8801 上的 Windows Chrome，视口 1440x900；新版是 8822 上的新 Viewer。

| 编号 | 状态 | 旧 | 新 |
| --- | --- | --- | --- |
| 01 | 并排默认 | old-01-default-side-by-side | new-01-default-side-by-side |
| 02 | 只看 Spatial | old-02-spatial-only | new-02-spatial-only |
| 03 | 只看 UMAP | old-03-umap-only | new-03-umap-only |
| 04 | Transition（0.5） | old-04-transition | new-04-transition |
| 05 | 基因着色（Dgkb） | old-05-gene-colouring | new-05-gene-colouring |
| 06 | 字段着色（Spatial purity） | old-06-field-colouring | new-06-field-colouring |
| 07a / 07b | 点选核与检查器（Linked 页，500 号核） | old-07a-linked-picked-nucleus、old-07b-linked-inspector | new-07a-linked-picked-nucleus、new-07b-linked-inspector |
| 08a / 08b / 08c | Insights 三个选项卡（Linked 页） | old-08a-insights-cell-inspector、old-08b-insights-data-and-qc、old-08c-insights-moran | 同名的 new-08a、08b、08c |
| 09 | 设置抽屉 | old-09-settings-drawer（Trekker 页） | new-09-settings-drawer |
| 10 | Info 对话框 | old-10-info-dialog | new-10-info-dialog |
| 11a / 11b | 外部图片叠加（带 / 不带 `bounds`） | 未测（旧版读不到 `trekker_image`，只能读作者预设，不在同一输入上） | new-11a-external-image-with-bounds、new-11b-external-image-without-bounds |
| 12 | Linked 页 Trekker 面板 | old-12-linked-trekker-panel | new-12-linked-trekker-panel |
| 13 | 面板头 info 钮 | old-13-linked-panel-info | new-13-linked-panel-info |
| 14 | Linked 页设置抽屉（含 Spatial mapping） | old-14-linked-settings | new-14-linked-settings |
| 16 | Linked 页点选后按 Focus | old-16-linked-focus-pick | new-16-linked-focus-pick |
| 15a 至 15d | Trekker 专用页自己的检查器与 Insights | 未测（旧专用页没有这些） | new-15a-trekker-page-picked-nucleus、new-15b-trekker-page-inspector、new-15c-trekker-page-data-and-qc、new-15d-trekker-page-moran |

看图时注意到的差别（都已列入下面的候选或问题）：新版选项卡是下划线而不是胶囊；旧版 Moran 表铺满整宽，新版只占左边一部分；旧版设置抽屉里 Trekker 页没有 Spatial mapping 分区，Linked 页才有。

## 6. 没做的，以及原因

- 作者预设的对齐参数（`spatial_image_settings[[数据集]]$trekker[[标签]]` 的偏移、缩放、翻转、旋转、透明度）和 `viewport_bounds`：按你定的约束，`trekker_image` 只有 `{file, label?, bounds?}`，这些读不到。新版只有 Picture 滑块。见 FP-10 候选 1。
- Linked 页 Trekker 面板的 Alignment 滑块：同一原因，未做。见候选 2。
- 设置抽屉里点大小的 "Auto"：旧版它属于带切片的 Spatial 与 Linked 页（`cell_views.js` 里只给 spatial_projection 和 linked 两组控件接线）；旧 Linked 页在只有 Trekker 的数据集上这个开关是灰的、只读。旧 Trekker 专用页的抽屉里它显示但没有接线（来自源码判断，没有在页面上逐项测）。新版 Spatial 页有 "Auto point size"，Linked 页与 Trekker 页没有。见问题 1。
- "Positioning evidence" 图例：旧版在图例里，新版是图例下方的一行说明加小圆点（Trekker 页与 Linked 页一致）。外观不同，行为（开关、对话框）相同。

## 7. FP-10 候选

每条：旧行为；新行为；为什么没做或代价；建议。

1. **作者保存的图片对齐预设与 `viewport_bounds`**
   旧：图片位置、缩放、翻转、旋转、透明度，以及初始视窗，来自 `spatial_image_settings` 与 `viewport_bounds`，由作者在 Builder 里存下。
   新：`trekker_image` 只有 `{file, label?, bounds?}`；位置只靠 `bounds`，其余用 Picture 滑块手调。
   原因：要补就得改规格或增加 Builder 输入，你明确说不改。
   建议：如果作者保存对齐是真实需求，在 `trekker_image` 里加一个可选的 `placement`（偏移、缩放、翻转、旋转、透明度）与 `viewport`，Builder 另议。

2. **Linked 页 Trekker 面板的 Alignment 滑块与图片默认不透明度**
   旧：切片图片有 Alignment 滑块（Trekker 图片在旧 Linked 页上是否有，没有逐项测）；旧默认不透明度没有测。
   新：Linked 页没有这些滑块；图片默认不透明度 1，Trekker 页默认 0.5。
   原因：滑块依赖候选 1 的预设；默认值需要先在旧页面上测出来再对齐。
   建议：和候选 1 一起做；先量旧页面的默认不透明度。

3. **不带 `bounds` 的外部图片**
   旧：Trekker 专用页不画；Linked 页把图片拉伸到核的范围。
   新：居中，保持宽高比放进核的范围。
   原因：旧两种行为不一致，其中拉伸会使图片变形。
   建议：保留新行为。

4. **图例的顺序与颜色**
   旧：簇图例按字符串排序；Oligo 与 OPC 的顺序与颜色和新版不同。
   新：按数据的编码顺序，调色板按调色板规则。
   原因：旧顺序是字符串排序的副产品；颜色来自两边调色板的差别。
   建议：保留新行为；若要对齐颜色，需要先在调色板层面定规则。

5. **旧色条显示字节值 0 至 255**
   旧：对 Spatial purity 等字段，色条两端写 0.0 与 255.0。
   新：显示真实范围。
   原因：旧显示是缺陷。
   建议：保留新行为。

6. **Linked 页的 Moran 角标位置**
   旧：角标是每个有连续着色的空间面板上的一个标记（Linked 页只有 Trekker 面板在新版里有，切片面板的 Moran 由 R 派生，不在本任务内）。
   新：位于面板左下，面板高于可见框时可能落在可见区之外。
   原因：面板与框的高度关系还没统一。
   建议：和 Linked 页面板布局一起处理。

7. **Linked 页默认着色列**
   旧：默认 "cluster"，邻域写 "by cluster"。
   新：默认是数据的默认着色（这个数据集是 seurat_clusters），邻域写 "by seurat_clusters"；选 "cluster group" 就写 "by cluster"。
   原因：新版遵循数据集自己的默认着色。
   建议：保留新行为。

8. **共用页框里图例行压住面板标题**
   旧：无此问题。
   新：Trekker 页默认截图里 "Spatial" / "Cell type:" 两行叠在一起（共用页框的问题，不是 Trekker 独有）。
   原因：共用框架 `scatter/frame.tsx`，不在本任务范围。
   建议：由共用框架那边统一修。

## 8. 要你定的

1. 设置抽屉里的点大小 "Auto"：Linked 页与 Trekker 页是否也要有？旧版只有 Spatial 页与带切片的 Linked 页真正生效。我的建议是不加。
2. 点击核后检查器自动打开（旧版要点 "Details"）：保留，还是改回旧行为？
3. Linked 页在没有切片的 Trekker 数据集上默认显示投影加 Trekker 核；有切片时仍是投影加第一个切片。是否合适？
4. 候选 1 的 `trekker_image` 规格扩展，要不要做。
5. Insights 的外观：选项卡是下划线，旧版是胶囊；Moran 表宽度旧版铺满。要不要对齐。

## Trekker image placement and opening view (2026-12-16)

The external preset now separates image bounds, centre-relative alignment and initial viewport bounds. Trekker and Linked views read the preset before registering the view. A change to framing leaves the tissue registration intact. UMAP retains its own camera. See contracts.md for the coordinate convention.

Local resume31 evidence: trkR.log (75), trktest.log (97), trk31b.log (54, including four tissue backgrounds, camera centre 150/350 and opacity 0.3), alltrk.log (1,819 tests, lint, style, types and packaged assets). This covers the preset, without approving other parity differences.

## Linked views / 2 · 2026-12-16

The Linked settings drawer now exposes the same picture adjustments as the standalone Trekker view. The default opacity is 0.5. An explicit opacity takes precedence. The available picture list includes the app image and the embedded one. The registry used to populate only the RGB list, leaving the unified picture list empty. The panel probe now reports the active picture and its transform. trklfull.log 55/55 includes the real tissue orientation, an authored 0.3 changed to 0.65 and a separate default 0.5 check. lastlinked.log 1824/1824 with packaged assets.
