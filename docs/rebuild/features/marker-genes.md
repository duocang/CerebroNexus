# Marker genes 页

旧实现：`inst/viewer/marker_genes/`（`UI.R`、`server.R`）；表与选择器由共用的 `cerebroResultPageServer()` 提供（`utility_functions.R`）。共用能力见 `_common-stats.md` 的 RES、TBL。数据由 `getMarkerGenes()`（`R/getMarkerGenes.R`）算好存进数据集，Viewer 不在线算 marker。

页面里有 1 张 DT 表（`marker_genes_table`）。没有图。输入：方法、分组变量、子组（可选）、两个格式开关；**不用细胞选区**。

| ID | 能力 | 可观察的验收点 | 数据来自 | 需要 R |
|---|---|---|---|---|
| MRK-001 | 页面仅当数据集至少有一个 marker 方法时可见 | 无 marker 的数据集：侧栏没有该页；有的有 | `manifest.pages` 含 `markers`；`tables[kind=marker_genes]` | 否 |
| MRK-002 | 先选方法（默认第一个方法），再选分组变量（默认该方法的第一个分组变量），显示该（方法，分组变量）的 marker 表 | 打开页面时方法、分组变量都选中第一项；切方法后分组变量候选变为该方法有结果的分组变量 | `tables/`：`kind=marker_genes`，`key=[方法, 分组变量]` | 是 |
| MRK-003 | 表的列按存储原样显示：第一列是分组变量（该变量的 level），其后 `gene` 和统计列（`p_val`、`avg_log2FC`、`pct.1`、`pct.2`、`p_val_adj` 等，随检验方法不同）；若数据集生成时知道物种（人、小鼠），最后一列 `on_cell_surface`（逻辑值，蛋白是否在细胞表面） | 列集合 = 存储表的列集合；`on_cell_surface` 为逻辑列时按 TBL-008 着色 | 同上 | 是 |
| MRK-004 | 子组筛选与"显示全部子组"开关（RES-002、RES-003）：默认只看第一个子组 | 默认行数 = 第一个子组的行数；开关开后 = 全表行数 | 同上 | 是 |
| MRK-005 | 数字格式化与颜色高亮开关（TBL-007、TBL-008）；`p_val` 列画数据条，`pct.*` 列画百分比数据条，`avg_log2FC` 列用渐变 | 开关存在、默认开 | 同上 | 否 |
| MRK-006 | 下载 CSV 或 Excel，文件名 `marker_genes_by_<方法>_<分组变量>`；当前页面上的表有列筛选、列显示菜单、拖动重排 | 文件名与行数符合 | 同上 | 是 |
| MRK-007 | 存储结果为状态 `no_markers_found`（该分组变量没有任何基因过阈值）时，显示"没有 marker 基因通过已保存的阈值。请换方法或分组变量。"而不是空表 | 对应数据集显示该句 | 同上；`tables` 条目要能表示"状态"而不是表 | 是 |
| MRK-008 | 方法列表为空：显示"没有可用的 marker 方法"；数据集没有 marker 结果：显示"该数据集不含 marker 结果，请选择含 marker 结果的数据集"；方法下没有分组变量：显示"没有 marker 结果，请换方法"；选定的分组变量没有结果：显示"该分组变量没有 marker 结果，请换方法或分组变量" | 各情形显示对应句子（措辞可改，语义不可丢） | 同上 | 是 |
| MRK-009 | Info 按钮，说明 marker 来自 `FindAllMarkers()`（每组对其余所有组）、阈值（logFC、表达细胞比例、p 值、校正 p 值）、可选的检验、`on_cell_surface` 的来源（UniProt） | 弹窗非空 | 静态文案 | 否 |
| MRK-010 | 切换数据集时，方法、分组变量、子组的选择回到新数据集的第一项（旧实现保留旧输入直到选择器更新，用 `req(... %in% ...)` 防止旧值落到新数据集上） | 切数据集后不出现"旧方法不存在"的错误，选择为新数据集的默认值 | — | 否 |

## 旧实现里不列入的内容

- 单选行（TBL-012）。
- "Show results for all subgroups"开关之外没有其他筛选选项。

## 给规格的反馈

- `tables/` 的条目要能区分"表"和"状态字符串"（MRK-007、ENR-007），规格 4.11 的 `tables` 条目字段（`id`、`kind`、`key`、`n_rows`、`columns`、`res`）没有留位置；建议状态用 `n_rows = 0` 加 `status` 字段，由 F-18 定。
