# Enriched pathways 页

旧实现：`inst/viewer/enriched_pathways/`（`UI.R`、`server.R`）；表与选择器共用 `cerebroResultPageServer()`。共用能力见 `_common-stats.md` 的 RES、TBL。数据由 `getEnrichedPathways()`（Enrichr，`R/getEnrichedPathways.R`）或 `performGeneSetEnrichmentAnalysis()`（GSVA）算好存进数据集；Viewer 不在线算。

页面里有 1 张 DT 表（`enriched_pathways_table`）。没有图。**不用细胞选区**。

| ID | 能力 | 可观察的验收点 | 数据来自 | 需要 R |
|---|---|---|---|---|
| ENR-001 | 页面仅当数据集至少有一个富集方法时可见 | 无富集结果的数据集没有该页 | `manifest.pages` 含 `pathways`；`tables[kind=enriched_pathways]` | 否 |
| ENR-002 | 选方法（默认第一个，如 Enrichr、GSVA）和分组变量（默认该方法第一个），显示该（方法，分组变量）的富集表 | 同 MRK-002 | `tables/`：`kind=enriched_pathways`，`key=[方法, 分组变量]` | 是 |
| ENR-003 | Enrichr 表的列：分组变量、`db`（Enrichr 库，因子）、`Term`、`Overlap`、`P.value`、`Adjusted.P.value`、`Old.P.value`、`Old.Adjusted.P.value`、`Odds.Ratio`、`Combined.Score`、`Genes` 等，按存储原样；当列里同时有 `Term`、`Old.P.value`、`Old.Adjusted.P.value` 时，两个 Old 列默认隐藏（可通过列显示菜单打开）；其他方法的表按存储原样、不隐藏任何列 | Enrichr 表初始看不到 Old 两列，列显示菜单里可勾选 | 同上 | 是 |
| ENR-004 | 子组筛选与"显示全部子组"开关（RES-002、RES-003） | 同 MRK-004 | 同上 | 是 |
| ENR-005 | 数字格式化与颜色高亮开关（TBL-007、TBL-008）；p 值列数据条、整数列渐变 | 同 MRK-005 | 同上 | 否 |
| ENR-006 | 下载 CSV 或 Excel，文件名 `enriched_pathways_by_<方法>_<分组变量>`；列筛选、列显示菜单、重排 | 同 MRK-006 | 同上 | 是 |
| ENR-007 | 存储结果为状态时显示对应说明：`no_markers_found` → "Enrichr 需要已保存的 marker 基因，请换方法或分组变量"；`no_pathways_found` → "Enrichr 在该分组变量下没有找到富集的通路，请换方法或分组变量"；`no_gene_sets_enriched` → "没有基因集通过已保存的 GSVA 阈值，请换方法或分组变量" | 对应状态的数据集显示对应句 | 同上；状态的表示见 `marker-genes.md` 的反馈 | 是 |
| ENR-008 | 无方法、无结果、无分组变量等情形的说明（措辞见 `marker-genes.md` MRK-008，把"marker"换成"通路富集"） | 同 MRK-008 | 同上 | 是 |
| ENR-009 | 计算表格时显示进度条（"Processing enriched pathways table..."，筛选、渲染两个阶段）；这是旧实现里唯一带进度的结果页，用户能力是"大表不会让页面无反馈地卡住" | 大表打开时有进度或加载反馈 | — | 否 |
| ENR-010 | Info 按钮，说明 Enrichr（用该组全部 marker 基因查 Enrichr，按组合得分排序；默认不显示重叠基因列）和 GSVA（基因集变异分析，p 值与校正 p 值的算法出处），及子组、数字格式化、颜色高亮选项 | 弹窗非空 | 静态文案 | 否 |

## 给规格或旧文案的反馈

- 旧 Info 文案说 GSVA 的基因列和富集分数列默认隐藏，但代码只隐藏上面的两个 Old 列；GSVA 的基因列靠 TBL-004（>200 字符的列自动隐藏）隐藏，分数列并不隐藏。新实现按"文案的意思"还是"代码的行为"做，由实现者在功能清单里记下一种；本文按代码行为列（ENR-003）。
