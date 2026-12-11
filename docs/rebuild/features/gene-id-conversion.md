# Gene ID conversion 页

旧实现：`inst/viewer/gene_id_conversion/`（`UI.R`、`server.R`）；表数据 `viewerGeneIdTable()`（`shiny_server.R`）读 `inst/extdata/mm10_gene_ID_name.tsv.xz`、`hg38_gene_ID_name.tsv.xz`。

页面里有 1 张 DT 表（`gene_info`，**不经 `prettifyTable()`**，自己调 `DT::datatable()`）。没有图。与数据集内容无关，每个数据集都有这页。**不用细胞选区**。

| ID | 能力 | 可观察的验收点 | 数据来自 | 需要 R |
|---|---|---|---|---|
| GID-001 | 选物种：`mouse` 或 `human`（默认 `mouse`），显示该物种的"基因 ID ↔ 基因符号"对照表（Gencode、Ensembl、Havana ID 对基因符号和类型）；参考版本：小鼠 M16，人 27 | 切物种后表行数变化；两个表的列相同 | 包自带的两个参考文件（不是数据集资源） | 是（读 tsv.xz，进程内缓存一次） |
| GID-002 | 表可分页（默认 50 行，菜单 15/30/50/100）、可搜索、可横向滚动；**没有**每列筛选行 | 有全局搜索框，没有列筛选 | 同上 | 是 |
| GID-003 | 可多选行；下载与复制：按钮 `copy`、`excel`、`csv`、`print` | 4 个按钮存在；选中行后复制得到所选行 | 同上 | 否（浏览器） |
| GID-004 | 懒渲染（`deferRender`）：几万行的表不卡 | 打开页面不阻塞其他页 | — | 否 |
| GID-005 | Info 按钮：说明映射的 ID 类型和参考版本 | 弹窗非空 | 静态文案 | 否 |

## 给规格的反馈

- GID-001 的物种只有两种且列表固定；新实现要决定这两个参考文件放哪里（规格没提）。因为它不属于任何数据集，**不进 CNX**；建议放 `inst/extdata/`（现状位置）并由 R 读，不新增 R 代码到 `inst/`（规格 12.1 只禁新 R 代码）。
- GID-003 的"复制""打印"是 Gene ID 表独有；其他 DT 表只有 CSV/Excel（TBL-006）。是否统一，由实现者在 ST-14 决定并记入本清单。
