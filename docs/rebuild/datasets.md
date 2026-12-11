# 样本数据集（S-07）

数据都在 `C:\Users\wangx\Projects\data\large-examples\`（WSL：`/mnt/c/Users/wangx/Projects/data/large-examples`），不进仓库。目录约定：`<名>/source/` 官方原始文件，`<名>/builder/` 可直接给 Builder 的输入（官方读取方法读出来的对象），`<名>/viewer/` 是旧格式产物。**重构只用 `builder/` 里的输入；`viewer/` 不读**（规格第 3.2 节）。

下面的数字由 `tools/reference/dataset_stats.R` 从 `builder/` 输入读出（2026-12-11，WSL，nix 环境，R 4.6.2）：

```
Rscript tools/reference/dataset_stats.R <large-examples 目录> <inst/extdata/examples 目录> <输出 tsv>
```

h5ad 只读 HDF5 元数据（不读矩阵），每个不到 1 秒；Seurat/SPE 的 `.rds` 要整个读进内存，`cosmx` 约 35 秒。`nnz` 是表达矩阵（Seurat 取 `counts` 层）的非零值个数。

## 全部数据集

| 名 | 源对象（相对 `large-examples\`） | 格式 | 细胞 | 基因 | 非零值 | section | 内容 |
|---|---|---|---:|---:|---:|---:|---|
| `visium-prostate` | `visium-prostate/builder/prostate_seurat.rds`（0.19 GB） | Seurat | 6,914 | 17,943 | 28,025,463 | 2 | 空间（Visium + H&E）；投影 pca、umap |
| `visium-breast` | `visium-breast/builder/breast_spe.rds`（0.24 GB） | SpatialExperiment | 7,785 | 36,601 | 43,113,542 | 2 | 空间（Visium + H&E）；投影 PCA、UMAP |
| `visium-mouse_brain` | `visium-mouse_brain/builder/mouse_brain_spatialdata.zip`（0.26 GB） | SpatialData | 12,164 | 32,285 | 61,249,018 | 4 | 空间（Visium + H&E） |
| `visium-dlpfc` | `visium-dlpfc/builder/dlpfc_anndata.h5ad`（0.5 GB） | h5ad（CSR） | 47,681 | 33,538 | 82,659,007 | 12 | 空间（Visium + H&E）；pca、umap、spatial |
| `xenium-prime` | `xenium-prime/builder/xenium_prime_seurat.rds`（0.18 GB），`morphology.png/.json` | Seurat | 63,162 | 5,006 | 43,994,789 | 1 | 空间（Xenium Prime 5K，显微图）；umap；另有 4 个对照 assay |
| `cosmx` | `cosmx/builder/cosmx_nsclc_seurat.rds`（0.4 GB） | Seurat | 793,744 | 960 | 97,586,183 | 8 | 空间（CosMx，8 个 fov）；umap |
| `ms` | `ms/builder/MS_xenium_data_v5_with_images_tmap.h5ad`（3.5 GB） | h5ad（CSC） | 660,801 | 266 | 30,873,518 | 6 | 空间（Xenium，显微图）；pca、umap、spatial |
| `eae` | `eae/builder/EAE_rev_ingest_only_new_v4_with_images_tmap.h5ad`（4.3 GB） | h5ad（CSC） | 592,421 | 239 | 9,712,657 | 52 | 空间（原位测序，显微图）；多个 layers；47 个 obs 列 |
| `allen` | `allen/builder/allen_merfish.h5ad`（1.9 GB） | h5ad（CSR） | 3,938,808 | 550 | 569,953,892 | 59 | 空间（MERFISH）；umap（脚本自己算的）、spatial |
| `tcell` | `tcell/builder/tcell_zheng.h5ad`（1.8 GB），`tcr.rds`，`cd8_pseudotime.txt.gz` | h5ad（CSR）+ 附加文件 | 397,810 | 56,060 | 678,848,420 | — | **免疫组库（TCR）**、**轨迹（CD8 拟时序）**；umap |
| `1m` | `1m/builder/mouse_brain_1m.h5ad`（3.7 GB） | h5ad（CSR） | 1,306,127 | 27,998 | 2,624,828,308 | — | 单细胞；umap |
| `ren` | `ren/builder/COVID19_ALL.h5ad`（61.4 GB）+ 注释 csv、临床 xlsx、TCR/BCR tsv | h5ad（CSR）+ 附加文件 | 1,462,702 | 27,943 | 2,319,108,599 | — | **免疫组库（TCR、BCR）**；pca、tsne、har_emb |

小夹具（单元测试和冒烟用，在仓库里）：

| 名 | 位置 | 细胞 × 基因 | 内容 |
|---|---|---|---|
| `pbmc_seurat` | `inst/extdata/examples/pbmc_seurat.rds` | 80 × 230（非零 4,456） | Seurat，pca、umap |
| `pbmc_SCE` | `inst/extdata/examples/pbmc_SCE.rds` | 80 × 230 | SingleCellExperiment，PCA、UMAP |
| AnnData 夹具 | `tests/testthat/fixtures/anndata/` | 小 | CSR、CSC、稠密、zarr、h5mu、airr、spatial、visium、trajectory、pseudotime、SpatialData |
| Builder 夹具 | `inst/builder/fixtures/{complete_viewer,pbmc_tcr_bcr,spatial_alignment,trekker_spatial,xenium_mouse_brain}/` | 小 | 附加表和图片、TCR/BCR、对齐、Trekker（`trekker_4_tissues.qs2`）、Xenium 脑 |

**注意**：`inst/builder/fixtures/` 会在 REL-04 随旧 Builder 一起删除。F-23 要把需要的夹具复制到 `tests/testthat/fixtures/`，不得让新测试指向 `inst/builder/`。

## 四档日常回归

| 档 | 数据集 | 理由 |
|---|---|---|
| 小 | `visium-prostate` | 6,914 个细胞（"几千"），Seurat 对象，有空间和 2 个 section，读入几秒 |
| 中 | `xenium-prime` | 63,162 个细胞，Seurat 对象，单 section 带显微图。**没有恰好约 10 万的数据集**：47,681（`visium-dlpfc`）和 63,162 里取更近的；`cosmx`（79 万）已经是大 |
| 大 | `1m` | 130 万个细胞（≥ 100 万档里文件最小，3.7 GB）；h5ad CSR，非零值 26 亿，是流式写入路径的压力测试；无空间 |
| 多 section 空间 | `eae` | 52 个 section、59 万个细胞、239 个基因；h5ad CSC；显微图外置。网格预算（规格第 10.5 节）用它。极端情况另跑 `allen`（59 个 section、394 万个点） |

### 专科内容（不在四档里，单独覆盖）

| 内容 | 数据集 | 状态 |
|---|---|---|
| 免疫组库（TCR/BCR）、轨迹 | `tcell`（TCR + CD8 拟时序）；`ren`（TCR + BCR，数据极大，只做体积压力） | 源对象可用 |
| Trekker | `inst/builder/fixtures/trekker_spatial/trekker_4_tissues.qs2`（4 个 tissue，带 H&E） | 源对象可用（小夹具）；上线前要复制进 `tests/` |
| HLA 与 motif 网络 | 10x 5′ VDJ + Dextramer 公开数据（`data-raw/bundled/hla_tcr_dextramer.R` 下载约 1.6 GB 到 `data-raw/vdj_10x_dextramer/`，再构建） | **本机没有源对象，未取得**。X-04 前要下载并生成；在此之前 HLA 页的数值参考（S-09）无法抓取 |
| 外部 marker、附加表和图片 | `inst/builder/fixtures/complete_viewer/` | 源对象可用（小夹具） |

## 覆盖核对

| 内容类型 | 被覆盖 | 说明 |
|---|---|---|
| Seurat / SCE / SpatialExperiment / h5ad / SpatialData 五种输入 | 是 | Seurat：prostate、xenium-prime、cosmx；SPE：breast；h5ad：dlpfc、ms、eae、allen、tcell、1m、ren；SpatialData：mouse_brain；SCE：pbmc_SCE |
| 单 section 与多 section 空间 | 是 | xenium-prime；eae、allen |
| 免疫组库 | 是 | tcell、ren |
| 轨迹 | 是 | tcell |
| Trekker | 是（夹具） | 小夹具 |
| HLA | **否（未取得源对象）** | 见上 |
| 显微图外置 / 内嵌 | 是 | eae、ms（外置）；xenium-prime（单图）；Visium 四套（H&E） |

## 已知差异（沿用 `large-examples\README.md`）

- `xenium-prime` 的 Builder 输入是 63,162 个细胞，10x 的细胞表是 63,173；`cosmx` 是 793,744，参考数字是 800,327。原因没有查（可能读取函数丢掉了零计数或没有坐标的细胞）。
- `allen` 作者没有发布嵌入，UMAP 是脚本自己算的。
- `ren` 的 `.h5ad` 是 61.4 GB，在 `/mnt/c` 上 9P 读很慢；只在需要时用。

## 数值参考的存放（S-08 补）

每个数据集的数值参考（`tests/reference/<数据集>.json`）由 `tools/reference/capture.R` 生成；大数据集的参考文件可以不进仓库，生成命令和存放位置写在这里（S-08 完成时填）。
