# Most expressed genes 页

旧实现：`inst/viewer/most_expressed_genes/`（`UI.R`、`select_group.R`、`table.R`）；表和子组选项共用 `cerebroResultTable()`、`cerebroResultSubgroupUI()`。共用能力见 `_common-stats.md` 的 TBL、RES。

页面里有 1 张 DT 表（`most_expressed_genes_table`）。没有图。**不用细胞选区**。

页面名叫"最高表达基因"，但它汇总的是**两种不同的存储量**，旧实现用两个选项区分（MEG-004）：

- `pct`：由 `getMostExpressedGenes()`（每组每基因占该组全部转录本计数的比例，0–1）或由 `convertSeuratToCerebro()`（每组表达该基因的细胞百分比，0–100）存下的值，每组只存前 N 个基因。**不记录是哪个定义**。
- `mean_expr`：每组每基因的平均表达（计数和 ÷ 该组细胞数），存全部基因。

| ID | 能力 | 可观察的验收点 | 数据来自 | 需要 R |
|---|---|---|---|---|
| MEG-001 | 页面仅当数据集有至少一个分组变量的"最高表达基因"表或"平均表达"表时可见 | 都没有的数据集没有该页 | `manifest.pages` 含 `most_expressed`；`tables[kind=most_expressed_genes]`、`groupstats/` | 否 |
| MEG-002 | 选分组变量：候选 = 有存储的最高表达表的分组变量 ∪ 有平均表达的分组变量，默认第一个。候选为空时显示"没有已存储的表达汇总" | 候选集合正确；空集有说明 | 同上 | 否 |
| MEG-003 | 所选分组变量既无最高表达表也无平均表达时，显示"该分组变量没有存储的表达汇总，请换分组变量" | 对应情形显示该句 | 同上 | 否 |
| MEG-004 | 选表达指标：只列所选分组变量实际有的——"Stored expression score (pct)"（`pct`）和"Mean expression"（`mean_expr`）；两者都有时默认 `pct`，切分组变量时保留当前选择（若新分组变量也有它）。每个指标下有一段说明文字：`pct` 说明"按存储值显示，定义与量纲取决于生成方法，不做百分比换算"；平均表达说明"按各组全部细胞平均的归一化表达；公式 Σ(counts) ÷ 该组细胞数" | 指标选项集合 = 实际存在的表；说明文字随指标变化 | `tables/` 或 `groupstats/<eid>/<列id>.mean.f32` | 是（`pct`）；`mean_expr` 在新格式里由 `groupstats/` 的矩阵取得，是否经 R 由 ST-04 定 |
| MEG-005 | 表的列：第一列是分组变量的 level，`gene`，数值列。`pct` 的数值列显示名改为 `Stored score`；`mean_expr` 的显示名改为 `Mean expression`。`pct` 的表**不做自动数字格式化**（避免把 0–1 与 0–100 混淆），`mean_expr` 的表做；两者都不隐藏长列 | 列名、格式符合 | 同上 | 是 |
| MEG-006 | 子组筛选与"显示全部子组"开关（RES-002、RES-003）：子组下拉在"第一列等于所选分组变量"时才出现 | 同 MRK-004 | 同上 | 是 |
| MEG-007 | 颜色高亮、列筛选、列显示菜单、重排（TBL-004、TBL-005、TBL-008）；下载 CSV 或 Excel，文件名 `stored_expression_score_<分组变量>` 或 `mean_expression_<分组变量>` | 文件名符合 | 同上 | 是 |
| MEG-008 | Info 按钮，解释两个指标的区别并提醒 `pct` 的定义由生成方法决定 | 弹窗非空 | 静态文案 | 否 |

## 给规格的反馈

- 规格 4.4 把分组均值改成 `groupstats/` 的稠密矩阵（基因 × level）。MEG-005 要求的表是"长表，每行（level, gene, 值）"。旧表的行序：每个 level 内按值降序，并列时保持基因顺序（`R/convert_core.R` 的 `stack()`）；`pct` 表每个 level 只留前 N 个基因，`mean_expr` 表留全部基因。新实现从矩阵还原长表时要保持这个行序，S-09 请把行序也抓进数值参考。
- 旧实现里，`convertSeuratToCerebro()` 生成的这两张表第一列叫 `cluster`，不等于所选分组变量名，所以 MEG-006 的子组筛选不出现，页面直接显示全部子组的行。`getMostExpressedGenes()` 生成的表第一列是分组变量名，有子组筛选。这是旧数据上的不一致；新格式写入时应统一第一列名为分组变量名（F-18），MEG-006 的验收按"有子组筛选"写。
- `pct` 值没有定义说明，是旧实现的数据缺陷。建议 `tables` 条目加 `metric` 字段（`fraction_of_counts` 或 `percent_of_cells`），由 F-18 决定；不加则 MEG-004 的说明文字只能保持含糊。
