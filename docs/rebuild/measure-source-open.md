# 打开 h5ad 源的耗时与内存（E-04）

测量：2026-12-12，Windows R 4.6.1，rhdf5，本机 NTFS，文件在
`data/large-examples/<名>/builder/`；脚本在 `catch/rebuild/e02/time_open.R`、
`mem_open.R`。每个数据集在新进程里各量一次（不是多次取中位数，数字只说明量级）。

## `probe()` + `cell_names()` + `meta()` + `embeddings()`

"只读 obs 和 var"是 `.h5adReadDataFrame(ctx, "obs")` 加 `"var"`，是读元数据绕不过的下限。
适配器的总时间（`readH5adAsSCE(.metadata_only = TRUE, .deferred_facts = FALSE,
spatial_images = FALSE)`）还包括：打开文件目录（`h5ls`）、读 var 的列、读 obsm、读轨迹、免疫组库、颜色。

| 数据集 | 细胞数 | 只读 obs 和 var | 适配器总计 | 倍数 | `spatial()` | section（不拆分时） | 降维数 |
|---|---:|---:|---:|---:|---:|---:|---:|
| tcell | 397,810 | 0.8 s | 0.8 s | 1.0 | 0 s | 0 | 1 |
| 1m | 1,306,127 | 1.5 s | 1.9 s | 1.3 | 0 s | 0 | 1 |
| allen | 3,938,808 | 5.6 s | 7.6 s | 1.4 | 0.5 s | 1 | 2 |
| ms | 660,801 | 1.8 s | 6.7 s | 3.7 | 1.3 s | 6 | 5 |
| eae | 592,421 | 4.3 s | 8.9 s | 2.1 | 14.7 s | 52 | 7 |
| visium-dlpfc | 47,681 | 0.4 s | 3.5 s | 8.8 | 24.9 s | 12 | 3 |

结论：除只有 0.4 s 的小文件外都在 4 倍以内。显微图是 `spatial()` 才读的（每张图要解码再编码一次，
12 张 Visium 图 25 s），不拖慢 `meta()` 和 `embeddings()`。适配器总计里剩下的时间是 var 的列、
obsm（全部降维和空间坐标）、轨迹、免疫组库和颜色。全程没有读矩阵（测试里把 `.h5adReadMatrix`、
`.h5adCellTotals`、`.h5adStreamReadBlock` 换成会报错的函数，仍能得到细胞名、元数据、降维、层、空间和 misc）。

`.deferred_facts = FALSE` 是为此加的：原来的元数据模式为了 `convertSCEToSeurat()` 还会
读一遍 CSR 矩阵算每个细胞的总数（1m 上是 26 亿个值），新引擎不要这些。

## 内存

`gc(reset = TRUE)` 之后：打开、`meta()`、`embeddings()`、`layers()`、取流式源、读第一个 5,000 个细胞的块。

| 数据集 | 文件 | 矩阵的非零值 | 源 | 读的块 | R 堆峰值 |
|---|---:|---:|---|---:|---:|
| 1m | 3.5 GB | 2,624,828,308（装进内存要 31 GB） | 流式 | 1,013 万个值 | 1.16 GB |
| allen | 1.9 GB | 569,953,892 | 流式 | 84 万个值 | 1.82 GB |

峰值来自元数据（几百万个细胞的 obs 和 indptr），不随矩阵大小增长。
