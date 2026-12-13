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

## 导出的 CNX 数据集（X-08）

所有样本数据集的 CNX 都在一个固定目录：`C:\Users\wangx\Projects\data\large-examples\cnx\<名>.cnx`（WSL：`/mnt/c/Users/wangx/Projects/data/large-examples/cnx/`），一份，不进仓库。**以后的验证（参考核对、页面 e2e、性能）都读这个目录**，不要读 `catch\` 或 `~/tmp_cerebro/` 里的临时副本。这个目录里只放通过 `full` 校验并对上 `tests/reference/<名>.json` 的；没通过的不放进来。

导出：2026-12-12，WSL（nix，R 4.6.2），生成它们的代码是分支 `rebuild/x08-logical-levels` 的 `0c702f61f`（它之后的提交只改核对辅助和文档，不改导出）。每个数据集一行：用时、`full` 校验、核对条数。

| 名 | 用时 | full | 核对条数 | 结果 |
|---|---:|---|---:|---|
| `visium-prostate` | 71.7 s | ok | 208 | 通过 |
| `visium-breast` | 175.7 s | ok | 210 | 通过 |
| `visium-mouse_brain` | 1,139.4 s | ok | 252 | 通过 |
| `visium-dlpfc` | 120.8 s | ok | 361 | 通过 |
| `xenium-prime` | 81.7 s | ok | 231 | 通过 |
| `cosmx` | 204.7 s | ok | 276 | 通过 |
| `ms` | 225.7 s | ok | 473 | 通过 |
| `eae` | 503.9 s | ok | 1,171 | 通过（见下） |
| `allen` | 739.3 s | ok | 1,070 | 通过 |
| `tcell` | 1,579.0 s | ok | 173 | 通过 |
| `1m` | 5,550.2 s | ok | 164 | 通过 |

`ren` 没有导出：它的免疫表来自 tsv 文件，导出脚本不读（Q-010）。

`eae` 的参考是旧导出取的，旧导出把图片像素当作 y（向下）原样保留，其余数据集的参考是向上的 y（存储值取负）。所以 `eae` 的 section 坐标核对用 `ref_y_down = TRUE`（存储的 y 直接和参考比），其余不变。第一次导出时这一项没有，52 个 section 的 y 都对不上；导出文件没有问题，是核对辅助的符号约定不适用于它。

`eae` 的 `x_exterior`、`y_exterior`（每个细胞一个多边形轮廓的坐标串，约 40 个数字，59 万个互不相同的长字符串）不在导出的数据集里：旧导出一直跳过它们（`.exportShouldSkipExtraMetaColumn`），新引擎的 `ingest` 现在按同一条规则跳过（`eng_ingest_skip_reason()`，规格 6.6.2），列名和原因记在 `ingest.json` 和构建报告的 `left_out` 里。`tests/reference/eae.json` 里仍有这两列（参考取自源对象），核对只比数据集里有的列，所以不受影响。

用时只是这一次的记录，不是在受控条件下的测量；`1m` 在 Windows 上同一代码用过 2,231 s，WSL 这次是 5,550 s，差别没有查。

重新生成（三个参数必给，后面可跟数据集名；已有的 `<名>.cnx` 会被替换）：

```
Rscript tools/reexport_all.R <工作副本> <large-examples 目录> <输出目录> [名 ...]
```

按规范在 WSL 里跑（先把工作副本同步到 `~/tmp_cerebro/`），输出目录用 WSL 本地盘，跑完再复制到上面的固定目录。每个数据集一行：用时、`full` 校验、核对条数、OK 或 FAILED，失败时跟着失败的核对。

## 覆盖核对

| 内容类型 | 被覆盖 | 说明 |
|---|---|---|
| Seurat / SCE / SpatialExperiment / h5ad / SpatialData 五种输入 | 是 | Seurat：prostate、xenium-prime、cosmx；SPE：breast；h5ad：dlpfc、ms、eae、allen、tcell、1m、ren；SpatialData：mouse_brain；SCE：pbmc_SCE |
| 单 section 与多 section 空间 | 是 | xenium-prime；eae、allen |
| 免疫组库 | 是 | tcell、ren |
| 轨迹 | 部分 | tcell 的源有 CD8 拟时序文件，但现有的 `.crb` 不含轨迹；数值参考（S-08/S-09）的轨迹由 `tests/testthat/fixtures/anndata/small_trajectory.h5ad`（120 个细胞，两条轨迹）经旧转换器生成的 `.crb` 覆盖（数据集名 `fixture-trajectory`）。大数据上的轨迹参考要等 E 组从 tcell 源重新构建后才有 |
| Trekker | 是（夹具） | 小夹具 |
| HLA | **否（未取得源对象）** | 见上 |
| 显微图外置 / 内嵌 | 是 | eae、ms（外置）；xenium-prime（单图）；Visium 四套（H&E） |

## 已知差异（沿用 `large-examples\README.md`）

- `xenium-prime` 的 Builder 输入是 63,162 个细胞，10x 的细胞表是 63,173；`cosmx` 是 793,744，参考数字是 800,327。原因没有查（可能读取函数丢掉了零计数或没有坐标的细胞）。
- `allen` 作者没有发布嵌入，UMAP 是脚本自己算的。
- `ren` 的 `.h5ad` 是 61.4 GB，在 `/mnt/c` 上 9P 读很慢；只在需要时用。

## 数值参考的存放（S-08、S-09）

参考值从**旧实现**读出：用 `pkgload::load_all` 加载旧包，读每个数据集现成的 `.crb`（旁边的 H5 一起），把新实现必须复现的数字写成 JSON。旧代码只在这里用，新代码不读这些脚本。

| 内容 | 脚本 | 存放 |
|---|---|---|
| S-08 数值参考：细胞/基因数、每个投影每一维的校验和、每个元数据列的签名（分类列的水平计数，数值列的校验和）、20 个固定基因（均匀取自排序后的基因名）的非零数/和/最大值/10 个固定细胞的值、各分析表和空间坐标的行数与列校验和 | `tools/reference/capture.R` | `tests/reference/<数据集>.json` |
| S-09 统计页输出：groups（构成表长/宽、计数/百分比、nUMI/nGene/percent_mt/percent_ribo 的 violin 汇总，`all` 和 1,000 个均匀选取细胞的 `subset` 各一份）、marker-genes、enriched-pathways、most-expressed-genes（存储的表）、extra-material、trajectory、immune-repertoire（逐样本克隆型统计 + scRepertoire 的 clonalAbundance/clonalHomeostasis/clonalDiversity，固定种子，`cloneCall = "aa"`）、data-info | `tools/reference/capture_stats.R` | `tests/reference/stats/<数据集>/<页>.json` |
| 轨迹夹具（见下） | `tools/reference/make_trajectory_fixture.R` | 生成的 `.crb` 不进仓库 |
| 在 WSL 里跑两遍并比对 | `tools/reference/run_batch.sh` | 输出目录由环境变量给 |

所有选取都是固定的（均匀间隔，不用随机数；scRepertoire 用 `set.seed(1)`），数值用 12 位有效数字写出。**同一个数据集连跑两遍，输出字节相同**，`run_batch.sh` 每次都比对并打印 `IDENTICAL` / `DIFFERENT`。

页面里的统计函数（`calculateTableAB`、`formatTableAB`、`compactViolinData`）从 `inst/viewer/` 按名字取出来用，不整个 source。

全部参考文件合计 1.9 MB（S-08 约 1.0 MB，S-09 约 0.9 MB），所以**都进了仓库**，没有放到仓库外的；`tests/reference` 已加进 `.Rbuildignore`，不进 R 包。

### 重新生成

```bash
# WSL 里（路径照 Git Bash 里的写法，不要用 wslpath 转反斜杠路径）
export CNX_REF_SRC=/mnt/c/Users/wangx/Projects/worktrees/CerebroNexus/<检出>
export CNX_REF_DATA=/mnt/c/Users/wangx/Projects/data/large-examples
export CNX_REF_OUT=/mnt/c/Users/wangx/Projects/catch/reference/out
export CNX_REF_WORK=$HOME/tmp_cerebro/<YYYYMMDD_HHMM_reference>
export CNX_REF_NIX=$HOME/ci/CerebroNexus
bash $CNX_REF_SRC/tools/reference/run_batch.sh capture visium-prostate:visium-prostate/viewer/h5/cerebro_prostate_seurat.crb
bash $CNX_REF_SRC/tools/reference/run_batch.sh stats   visium-prostate:visium-prostate/viewer/h5/cerebro_prostate_seurat.crb
```

输出是 `<输出>/<名>.{a,b}.json` 和 `<输出>/stats-<名>.{a,b}/`，两遍相同后拷到 `tests/reference/`。每个数据集的 `.crb` 路径见上面表格的 `viewer/h5/` 目录，都在 `large-examples\<名>\viewer\h5\` 下。

### 状态（2026-12-11，R 4.6.2，nix 环境，scRepertoire 2.10.0）

| 数据集 | S-08 JSON | S-09 页 | 两遍相同 |
|---|---:|---:|---|
| `visium-prostate`（小） | 17,382 B | 23,333 B | 是 |
| `xenium-prime`（中） | 17,055 B | 27,660 B | 是 |
| `1m`（大） | 11,484 B | 31,467 B | 是 |
| `eae`（多 section） | 118,338 B | 55,874 B | 是 |
| `visium-breast` | 15,782 B | 23,377 B | 是 |
| `visium-dlpfc` | 27,058 B | 21,842 B | 是 |
| `visium-mouse_brain` | 20,425 B | 27,257 B | 是 |
| `cosmx` | 20,975 B | 21,832 B | 是 |
| `ms` | 57,568 B | 38,450 B | 是 |
| `allen` | 123,673 B | 136,509 B | 是 |
| `tcell`（免疫） | 227,283 B | 103,523 B | 是 |
| `ren`（免疫 TCR+BCR） | 294,848 B | 277,008 B | 是 |
| `fixture-trajectory`（轨迹，小夹具） | 34,250 B | 155,479 B | 是 |

### 没有覆盖的和要注意的

- **HLA / motif 网络**：没有源对象（要下载约 1.6 GB），没有 HLA 页的参考。X-04 前取得后再补。
- **轨迹**：现有的样本 `.crb` 都不含轨迹，所以轨迹参考只有 `fixture-trajectory`（`small_trajectory.h5ad`，120 个细胞，`paga` 和 `scvelo` 两个方法各 3 条）。大数据的轨迹参考要等 E 组从 tcell 源（`cd8_pseudotime.txt.gz`）重新构建出轨迹后才能抓。
- **来源是现成的 `.crb`，不是源对象**：参考值描述的是旧实现导出的结果。新实现从源对象重新导出，两边的差异里包含旧导出已经丢掉的东西（`xenium-prime`、`cosmx` 的细胞数差见上面“已知差异”）。
- **数据集的页不存在就写 `available: false`**（例如没有免疫组库、没有轨迹）；页面出错时脚本以非零状态退出，不会把 `{"error": ...}` 当参考留下。
- **scRepertoire 版本**：参考用 2.10.0 生成；`baseline.md` 里写的是 2.9.3，两个版本的 `clonalDiversity` 抽样结果可能不同，换版本后要重新生成并比较。
- `fixture-trajectory` 的 `.crb` 要在 WSL 本地文件系统生成（旧转换器要对暂存目录 chmod，`/mnt/c` 上不行）：`Rscript tools/reference/make_trajectory_fixture.R <检出> <WSL 本地目录>`，再把 `.crb` 拷到 `catch\reference\fixtures\trajectory\`。
