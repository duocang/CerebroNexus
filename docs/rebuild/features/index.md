# 功能清单（专科页与统计页）索引

任务 S-04。本目录下每个文件是一个页面（或一组共用能力）的能力清单，条目编号稳定、永不重用；验收点是"可观察的"，即不看旧代码也能判定。被删的条目留编号并写"已取消"，不重新编号。

| 文件 | 前缀 | 条数 | 页面 |
|---|---|---:|---|
| `_common-stats.md` | TBL / RES / CHT | 12 + 8 + 6 = 26 | 所有统计页共用：表格能力、结果页（方法/分组/子组）能力、自绘图共用能力 |
| `groups.md` | GRP | 17 | Groups |
| `marker-genes.md` | MRK | 10 | Marker genes |
| `enriched-pathways.md` | ENR | 10 | Enriched pathways |
| `most-expressed-genes.md` | MEG | 8 | Most expressed genes |
| `extra-material.md` | EXM | 12 | Extra material |
| `data-info.md` | DIN | 8 | Data info |
| `gene-id-conversion.md` | GID | 5 | Gene ID conversion |
| `about.md` | ABT | 5 | About |
| `trajectory.md` | TRJ | 20 | Trajectory |
| `trekker.md` | TRK | 17 | Trekker |
| `immune-repertoire.md` | IMR | 30 | Immune repertoire |
| `hla-tcr-motifs.md` | HLA | 40 | HLA & TCR motifs |
| `images-viv.md` | VIV | 133 | 金字塔图像与多通道图像（旧分支 8.7.0、8.8.0 的功能；Viewer、Builder、引擎共用，不是一个页面） |
| 合计 | | 341 | |

散点页（Projection、Gene expression、Spatial、Linked views）、Colour management 与 Builder 的能力清单归 S-03、S-05、S-06、S-19，不在本目录；本目录引用它们时写"见 S-03"。`images-viv.md`（2026-12-13 加入，决定 15）是例外：它不属于任何一页，横跨 Spatial 与 Linked views 的底图、Builder 的空间配置和源适配器，由 TODO 的 VIV 组负责。它在基线（`cc06cf5e8`）之上，来源是旧分支 8.7.0、8.8.0。

## 盘点数字（`grep` 实际清点，与 TODO 对照）

清点范围：`inst/viewer/**/*.R`，剔除注释。清点日期 2026-12-11，基线 `cc06cf5e8`。

| 项目 | TODO 写的 | 实际 | 说明 |
|---|---:|---:|---|
| DT 表（`DT::renderDataTable` 调用点） | 18 | **18** | 一致。下表逐点列出 |
| plotly 图（`plotly::renderPlotly` 调用点） | 9 | **6** | `grep renderPlotly` 有 9 行，其中 3 行是注释（`immune_repertoire/visualizations.R:152`、`:284` 与 `utility_functions.R:853` 的说明文字）；真正的调用只有 6 处：免疫组库 5（pairedScatter、clonalCompare、clonalDiversity、clonalSizeDistribution、cloneSharing）、附加材料 1 |
| 自绘统计图（`renderCerebroChart` 调用点） | 15 | **14 个调用点，约 21 张图** | 14 处调用；其中 Groups 的"表达指标"一处按 4 个指标循环出 4 张图（nUMI、nGene、percent_mt、percent_ribo），Trajectory 的"表达指标"一处按 5 个指标循环出 5 张图（外加 percent_ery）。**"15"对不上任何一种口径**（调用点 14，`cerebroChartOutput` 声明点 10，展开循环后的图 21），我没有凑数；如果 TODO 作者另有所指请告知 |
| 细胞视图（`cerebroCellViewOutput`） | 7 | **7** | 一致。expression_projection、overview_projection、spatial_projection 归 S-03；trajectory_projection、trekker_projection、ir_clonalUMAP_projection、hla_motif_network 在本目录 |

另有（不计入上表）：静态 ggplot 输出 `renderPlot` 3 处（`ir_plot_pairedScatter_facet`、免疫组库帮助页的 `ir_demo_plot`、附加材料的 `extra_material_plot_plain`）；Linked views 页有自己的一套细胞视图机制（`coordviews_*`），归 S-03。

## 18 处 DT 表 → 条目

逐个调用点（`grep -rn "renderDataTable(" inst/viewer`，剔除注释）：

| # | 位置（旧代码） | 页面与用途 | 条目 |
|---:|---|---|---|
| 1 | `overview/out_projection.R:28` | Projection：选中细胞表 | S-03 |
| 2 | `gene_expression/UI_table_of_selected_cells.R:55` | Gene expression：选中细胞表 | S-03 |
| 3 | `spatial/out_projection.R:28` | Spatial：选中细胞表 | S-03 |
| 4 | `coordinated_views/server.R:1455` | Linked views：选中细胞表 | S-03 |
| 5 | `trajectory/selected_cells_table.R:31` | Trajectory：选中细胞表 | TRJ-009 |
| 6 | `trajectory/states_by_group.R:146` | Trajectory：状态与分组交叉表 | TRJ-013 |
| 7 | `groups/composition.R:98` | Groups：组成表 | GRP-008、GRP-009 |
| 8 | `utility_functions.R:7153`（`cerebroResultPageServer()`） | Marker genes 与 Enriched pathways 的结果表（**一个调用点，两个页面**） | TBL-001..011、RES-001..006；MRK-003..006、ENR-003..006 |
| 9 | `most_expressed_genes/table.R:214` | Most expressed genes：结果表（有自己的表，不走共用函数） | MEG-005..007 |
| 10 | `extra_material/content.R:111` | Extra material：附加表 | EXM-004..007 |
| 11 | `gene_id_conversion/server.R:9` | Gene ID conversion：映射表 | GID-001..004 |
| 12 | `hla_tcr_motifs/network_table.R:300` | HLA：Network data 表 | HLA-020..022 |
| 13 | `hla_tcr_motifs/associations.R:356`（`hla_overlap_live_table`，被调用 2 次） | HLA：Observed overlap summary 与 Per-unit breadth（**一个调用点，两张表**） | HLA-026、HLA-027、HLA-029 |
| 14 | `hla_tcr_motifs/associations.R:486` | HLA：Analysis-unit × allele matrix | HLA-028 |
| 15 | `hla_tcr_motifs/data_qc.R:182` | HLA：Coverage 表 | HLA-032 |
| 16 | `hla_tcr_motifs/data_qc.R:210` | HLA：标准化分型预览 | HLA-033 |
| 17 | `hla_tcr_motifs/data_qc.R:232` | HLA：样本到分析单位映射 | HLA-033 |
| 18 | `hla_tcr_motifs/data_qc.R:302` | HLA：QC 警告表 | HLA-034 |

按"页面上看得见的表"计是 20 张（第 8 行算 2 张、第 13 行算 2 张），按调用点计才是 18。**规格和 TODO 里的"18"应注明按调用点计**。另有一处 grep 命中是注释（`utility_functions.R:853`），不计。

## 6 处 plotly 图 → 条目

| # | 图 | 条目 |
|---:|---|---|
| 1 | 免疫组库 pairedScatter | IMR-018 |
| 2 | 免疫组库 clonalCompare（冲积图） | IMR-021 |
| 3 | 免疫组库 clonalDiversity | IMR-017 |
| 4 | 免疫组库 clonalSizeDistribution | IMR-022 |
| 5 | 免疫组库 cloneSharing | IMR-020 |
| 6 | 附加材料的交互图 | EXM-009 |

## 14 个自绘图调用点 → 条目

| # | 图 | 页面 | 条目 |
|---:|---|---|---|
| 1 | `coordviews_selected_cells_plot` | Linked views | S-03 |
| 2 | `expression_by_gene` | Gene expression | S-03 |
| 3 | `expression_by_group` | Gene expression | S-03 |
| 4 | `expression_in_selected_cells` | Gene expression | S-03 |
| 5 | `groups_by_other_group_plot` | Groups 组成（柱/桑基） | GRP-005..007 |
| 6 | Groups 表达指标（循环 4 张） | Groups 小提琴 | GRP-012..015 |
| 7 | `ir_plot_isotype` | 免疫组库 | IMR-016 |
| 8 | `ir_plot_clonalAbundance` | 免疫组库 | IMR-014 |
| 9 | `ir_plot_clonalHomeostasis` | 免疫组库 | IMR-015 |
| 10 | `overview_details_selected_cells_plot` | Projection | S-03 |
| 11 | `spatial_details_selected_cells_plot` | Spatial | S-03 |
| 12 | `trajectory_distribution_along_pseudotime_plot` | Trajectory | TRJ-011、TRJ-012 |
| 13 | Trajectory 表达指标（循环 5 张） | Trajectory | TRJ-014 |
| 14 | `states_by_group_plot` | Trajectory | TRJ-013 |

所有自绘图的共用能力（工具条、图例点击、悬停、坐标轴格式、导出）见 `CHT-001..006`。

## 7 个细胞视图 → 条目

| # | 视图 | 条目 |
|---:|---|---|
| 1 | `overview_projection` | S-03 |
| 2 | `expression_projection` | S-03 |
| 3 | `spatial_projection` | S-03 |
| 4 | `trajectory_projection` | TRJ-004..008 |
| 5 | `trekker_projection` | TRK-002..012 |
| 6 | `ir_clonalUMAP_projection` | IMR-007..013 |
| 7 | `hla_motif_network` | HLA-015..018 |

## 页面可见规则（旧实现，`shiny_server.R` 的 `toggleConditionalTab`）

写入器按这张表算 `manifest.pages`（规格 4.8，Viewer 与 Builder 都只读这个字段）。

| 页面 | 可见条件 |
|---|---|
| Data info、Groups、Gene expression、Gene ID conversion、Colour management、About | 总是 |
| Projection（Overview） | 有至少一个投影 |
| Linked views | `viewerLinkedViewsAvailable()` 为真 |
| Marker genes | 至少一个 marker 方法 |
| Most expressed genes | 至少一个分组变量有最高表达表 |
| Enriched pathways | 至少一个富集方法 |
| Extra material | 至少一类附加材料 |
| Immune repertoire | 有免疫组库（TCR 或 BCR） |
| Trajectory | 至少一个**受支持方法**的轨迹（Monocle 2、PAGA (scanpy) 等，其余方法的轨迹存在但不显示） |
| Spatial | 有空间坐标 |
| Trekker | 有 Trekker 槽 |
| HLA & TCR motifs | 免疫组库里有 TRA 或 TRB 链；**不要求 HLA 分型** |

## 本任务发现的规格问题（汇总；未改规格，详见各文件末尾的"给规格的反馈"）

1. plotly 数 9 应为 6（规格 1.x 与 TODO 验收都写 9）；自绘图"15"对不上，实际 14 个调用点、约 21 张图。
2. `tables/` 里的结果需要能表达"状态字符串"（`no_markers_found`、`no_pathways_found`、`no_gene_sets_enriched`），建议结果表带 `status` 字段（F-18）。
3. 最高表达基因表的 `pct` 指标没有定义（页面上只说是比例，没有分子分母），建议 `manifest` 里按表声明 `metric` 与定义。
4. 各结果表的第一列命名不一致（`cluster` 与分组变量名），建议新格式统一为"列名 = 分组变量名"。
5. 附加材料的"公式中性化"（`=`、`+`、`-`、`@` 开头加 `'`）旧实现只作用于外部表，应作用于所有可下载的表。
6. `manifest` 缺 `sample_column`（样本列）和 `defaults.metrics`（mito/ribo/ery/nUMI/nGene 列）：Groups 用固定列名，Trajectory 用正则表。
7. Groups 的百分比分母包含第二分组里 NA 的细胞，需要在规格里写明是故意还是缺陷。
8. Enriched pathways 的 Info 文案与代码不一致（GSVA 列的隐藏）。
9. Trekker 的 QC 与来源文案是演示数据的写死文字，新实现必须由数据驱动（F-17 要定 QC 记录的字段集）。
10. 规格 4.9 与 T-04 的"向量场"在旧实现里没有对应物，唯一接近的是 UMAP 到空间的过渡动画（两套坐标插值）。
11. Gene ID conversion 的参考文件不属于 CNX，要么带进来、要么说明该页需要 R；它的表有复制和打印按钮而其它表没有。
12. **免疫组库与 HLA 的统计和网络构建全部是 R 现算**（Diversity bootstrap、SizeDist hclust、Clone Sharing、Compare、Paired Scatter、motif 网络按等位基因范围重建、关联表、HLA 上传标准化）。规格 4.9 只定了 `immune/` 与 `hla/` 的"预算好的一张图"，没有回答这些在无 R 的 Viewer 里怎么办。需要在 M0 里决定三个方案之一：搬进浏览器、写入时预算、或标注"需要 R"并在 `manifest.pages` 里区分能力。清单里标"需要 R"的条目就是具体清单。
13. 扩增等级 5 档的边界与颜色（`CEREBRO_CLONE_LABELS`）是 Clonal UMAP、Linked views 共用的常量，应写成 `immune/` 的约定常量。
14. HLA 页的三个数据集级声明（谱系列、`tcr_selection` 及其三个取值、观察单位）要在 `manifest.hla` 里有位置；`tcr_selection` 的三个取值和警示文案是页面行为，应写进规格的枚举表。
15. HLA 页可见条件是"有 TRA/TRB"，不是"有 HLA 分型"；规格的 `pages` 字段要用同一条件。
16. 样本表（每个样本一行、含样本级元数据）在新格式里没有位置，免疫组库的 Paired Scatter、HLA 的分析单位映射、Data info 的样本组成都依赖它。
17. Q-001：pkgdown 会把整个 `docs/` 发布到 gh-pages，`docs/rebuild/` 会被公开（见 `open-questions.md`）。
