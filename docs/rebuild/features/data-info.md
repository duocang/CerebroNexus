# Data info 页

旧实现：`inst/viewer/load_data/`（`UI.R`、`overview_ui.R`、`sample_info.R`、`select_file.R`、`preferences.R`）和 `inst/viewer/core/dataset_overview.R`（汇总计算）。上传、欢迎语、偏好选项属于外壳，见 S-05 的 `shell.md`；本文只记数据集概览。

没有 DT、plotly、自绘图；页面里有两个 HTML 条形列表（样本组成、细胞注释）。**不用细胞选区**。每个数据集都有这页，是默认首页。

| ID | 能力 | 可观察的验收点 | 数据来自 | 需要 R |
|---|---|---|---|---|
| DIN-001 | 显示数据集名称、描述（若有）、物种（`hg` → Human、`mm` → Mouse，其他原样）、导出日期（若有）；缺的项不占位 | 缺描述的数据集没有描述段 | `manifest.dataset`（`name`、`description`、`organism`、`date_of_analysis`） | 否 |
| DIN-002 | 数字卡片：细胞数、基因数、样本数、空间视图数；值缺失、非有限或为负的卡片不显示；千分位格式 | 卡片数值 = `n_cells`、表达特征数、样本列 level 数、空间 section 数 | `manifest.n_cells`、`manifest.expression[0].n_genes`、`meta`（样本列）、`spatial.sections` | 否 |
| DIN-003 | "样本组成"条形列表：每个样本一行，标签、占比条、细胞数和百分比（一位小数）；按细胞数降序；条的颜色是该样本在颜色管理里的颜色（没有可用颜色时用强调色）；样本列缺失值的细胞不计，显示"N 个无注释的细胞已排除"。样本列 = 实验设置里指定的样本列，没有则用名为 `sample` 的列，都没有则无此区块 | 各样本细胞数之和 + 缺失 = 总细胞数；排序和百分比正确 | `meta/`（样本列的 `counts`、`na_level`） | 否 |
| DIN-004 | "细胞注释"区块：选一个"分组"（候选 = 所有分组变量去掉样本列），显示同样的条形列表；默认第一个；颜色取该分组的颜色 | 候选集合 = 分组变量 − 样本列；切分组后条形随之变化 | `meta/` 分类列的 `counts`、`manifest.groups` | 否 |
| DIN-005 | 条形列表数据一次汇总，不为每个细胞做字符串处理（百万细胞、数百个 level 也能秒开）：这是预算要求，不是功能 | 预算见规格 10.5 | — | 否 |
| DIN-006 | "探索此数据集"：一排跳转入口，每项带一句说明：Projection（列出投影名）、Gene expression（有表达矩阵时）、Groups（有分组变量或样本列时）、Spatial（有空间）、Trajectory、Immune repertoire、Marker genes、Enriched pathways、Extra material（对应页面可见时），点击跳到该页 | 入口集合 = 可见的数据页；点击后页面切换 | `manifest.pages` | 否 |
| DIN-007 | "数据来源"文本（若有） | 有来源的数据集显示它 | `manifest.dataset.source`（规格 4.5 要求不含路径） | 否 |
| DIN-008 | 概览只依赖清单，不读表达矩阵、不读细胞名；数据集还没完全载入时就能画出 | 打开数据集第一屏时没有对 `expr/` 或 `cells/` 的请求 | `manifest` | 否 |

## 旧实现里不列入的内容

- "上传 `.crb`/`.rds`"、欢迎语、`preferences_options`：外壳（S-05）。
- `dataset_open_*` 跳转的 `updateTabItems` 实现：实现手段，能力是 DIN-006。
- 旧文案"Select input data (.crb or .rds file)"：新格式没有 `.crb`。

## 给规格的反馈

- DIN-002 的"样本数"在旧实现里是样本列的 level 数，不是"出现的 level"；新格式 `meta.counts` 可能含 0 计数的 level，必须只数 `counts > 0` 的（旧 `summarize()` 就是这样）。
- DIN-003 需要"样本列是哪一列"。规格 4.5 的 `groups` 里有 `main_group` 但没有 `sample_column`；建议 `dataset` 里加 `sample_column`（旧：`experiment$sample_column`）。
