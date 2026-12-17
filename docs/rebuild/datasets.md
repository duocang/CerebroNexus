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
| HLA 与 motif 网络 | 10x 5′ VDJ + Dextramer 公开数据（`data-raw/bundled/hla_tcr_dextramer.R` 下载约 1.6 GB 到 `data-raw/vdj_10x_dextramer/`，再构建） | 已有（FP-09）：`hla-dextramer`（旧演示 `.crb` 的值重建，2,000 细胞）；原始 10x 数据（约 1.6 GB）仍没有下载 |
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
| 免疫组库 | 是 | tcell、ren（旧 `.crb` 的参考）；`pbmc-tcr-bcr`、`hla-dextramer`、`complete-viewer`（从源重建，对上旧实现的数字） |
| 轨迹 | 部分 | tcell 的源有 CD8 拟时序文件，但现有的 `.crb` 不含轨迹；数值参考（S-08/S-09）的轨迹由 `tests/testthat/fixtures/anndata/small_trajectory.h5ad`（120 个细胞，两条轨迹）经旧转换器生成的 `.crb` 覆盖（数据集名 `fixture-trajectory`）。大数据上的轨迹参考要等 E 组从 tcell 源重新构建后才有 |
| Trekker | 是 | `trekker-demo`、`trekker-4-tissues`、`complete-viewer`（见“专科内容的验收数据”） |
| HLA | 是（`hla-dextramer`、`complete-viewer`） | 见“专科内容的验收数据”；10x 公开数据的原始文件仍没有下载，`hla-dextramer` 用旧 `.crb` 的值重建 |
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

- **HLA / motif 网络**：S-09 的统计页参考里没有 HLA 页；FP-09 补了 `tests/reference/content/hla-dextramer.json`（分型、携带者、motif 网络）。
- **轨迹**：现有的样本 `.crb` 都不含轨迹，所以轨迹参考只有 `fixture-trajectory`（`small_trajectory.h5ad`，120 个细胞，`paga` 和 `scvelo` 两个方法各 3 条）。大数据的轨迹参考要等 E 组从 tcell 源（`cd8_pseudotime.txt.gz`）重新构建出轨迹后才能抓。
- **来源是现成的 `.crb`，不是源对象**：参考值描述的是旧实现导出的结果。新实现从源对象重新导出，两边的差异里包含旧导出已经丢掉的东西（`xenium-prime`、`cosmx` 的细胞数差见上面“已知差异”）。
- **数据集的页不存在就写 `available: false`**（例如没有免疫组库、没有轨迹）；页面出错时脚本以非零状态退出，不会把 `{"error": ...}` 当参考留下。
- **scRepertoire 版本**：参考用 2.10.0 生成；`baseline.md` 里写的是 2.9.3，两个版本的 `clonalDiversity` 抽样结果可能不同，换版本后要重新生成并比较。
- `fixture-trajectory` 的 `.crb` 要在 WSL 本地文件系统生成（旧转换器要对暂存目录 chmod，`/mnt/c` 上不行）：`Rscript tools/reference/make_trajectory_fixture.R <检出> <WSL 本地目录>`，再把 `.crb` 拷到 `catch\reference\fixtures\trajectory\`。

## 专科内容的验收数据

FP-09（2026-12-13）。免疫组库、HLA、Trekker、附加材料（表和图）、带显微图片的空间页，原来只有夹具单元测试，理由是"没有真实数据"。这个理由不再成立：旧仓库里有手工做的数据，下面先说清它们是什么、怎么做的，再说这次做出来的七套验收数据。

### 旧仓库里有什么（冻结基线 `cc06cf5e8`）

| 内容 | 位置 | 怎么做的 | 能还原成官方对象吗 |
|---|---|---|---|
| PBMC 1,000 细胞，3 个免疫样本（307/301/320 行 = 928 行）、附加表 `cluster_cell_counts`、轨迹 `monocle2/B_cell_maturation`、marker 方法 `cerebro_seurat` | `inst/extdata/examples/example.crb` | 旧导出 | 表达、投影、元数据、免疫表能；轨迹和 marker 表只在 `.crb` 里 |
| PBMC TCR/BCR Seurat（1,000 细胞，免疫列 `CTgene/CTnt/CTaa/CTstrict` 在元数据里） | `inst/builder/fixtures/pbmc_tcr_bcr/pbmc_tcr_bcr.rds` | Builder 夹具；与 `example.crb` 是同一批细胞、同样的 928 行（逐行核对过） | 本身就是官方 Seurat |
| HLA + 抗原选择的 TCR（2,000 细胞、100 基因，4 个样本 492/510/473/525 行，14 行 HLA-A/B 分型，`genotyped`，声明了 `receptor_key=v_gene+cdr3`、`tcr_selection=antigen-selected`、`lineage_column=cell_type`） | `inst/extdata/examples/demo_hla_tcr_dextramer.crb`；做法在 `data-raw/bundled/hla_tcr_dextramer.R`（要下载约 1.6 GB 的 10x 5′ VDJ + Dextramer 公开数据，本机没有） | 从 10x 公开数据抽样 | 只在 `.crb` 里；重建官方对象要靠 `.crb` 的值（见下） |
| HLA 的另外两条数据线 | `data-raw/bundled/hla_tcr_bulk.R`（Zenodo 1248193，349 MB，不随包发布）、`hla_tcr_synthetic.R`（完全合成，30 个供体、5,010 细胞，不随包发布） | 脚本 | 两者都没有生成过的文件；合成的那条随时可以生成（未做） |
| Trekker 1,000 个核（3 个字段、50 张证据图、3 个质控示例、质控 23 个数值、moran 12 个值） | `inst/extdata/examples/demo_trekker.crb`；`data-raw/bundled/trekker.R` | 合成 | 只在 `.crb` 里；旧 `@misc$trekker` 形式 |
| 四个组织的 Trekker 风格 Seurat（SlideSeq 图像，5,020 细胞）+ 4 张 H&E | `inst/builder/fixtures/trekker_spatial/trekker_4_tissues.qs2`、`tissue_01..04_he.jpg`；`data-raw/fixtures/builder_spatial.R` | 合成 | 本身就是官方 Seurat（qs2） |
| 附加表和图、外部 marker、免疫、HLA、Trekker、6 个 FOV 的合成大全 Seurat（180 细胞） | `inst/builder/fixtures/complete_viewer/`（`complete_viewer_data.rds`、3 个 marker 文件、2 个附加文件、7 张 section 图）；`data-raw/fixtures/builder_core.R` | 合成；内容放在 `@misc`（`immune_repertoire`、`hla_typing`、`trekker`、`extra_material`、……） | 本身就是官方 Seurat |
| 真实 10x Visium 乳腺裁剪（405 spots）+ H&E | `inst/builder/fixtures/spatial_alignment/`；`data-raw/fixtures/builder_visium.R` | 从 10x 公开数据裁剪 | 本身就是官方 Seurat |
| 真实 10x Xenium 小鼠脑子集（2,000 细胞）+ DAPI 图 | `inst/builder/fixtures/xenium_mouse_brain/`；`data-raw/fixtures/builder_real.R` | 从 10x 公开数据抽样 | 本身就是官方 Seurat |
| 其余演示 `.crb` | `demo_spatial.crb`（Xenium 500）、`demo_spatial_visium.crb`（+ `demo_spatial_visium_he.png`）、`demo_spatial_slideseq.crb`、`demo_spatial_merfish.crb`（内嵌 9392×5721 DAPI 镶嵌图）、`demo_spatial_xenium.crb`（+ `spatial/xenium/dapi.png`）；`data-raw/bundled/spatial*.R` | 抽样 | 空间图片这一类已被上面的 Visium、Xenium 数据覆盖；这几个未单独做（未做） |
| 单元测试夹具 | `tests/testthat/fixtures/anndata/*.h5ad`（`small_airr`、`small_trajectory`、`small_spatial`、`small_visium` ……）、`hla-graph-guard-*.rds`、`hla-parser-*.rds`；测试辅助 `helper-immune-repertoire.R`（`make_ir_seurat`）、`helper-builder-content-*-fixtures.R`、`helper-synthetic-spatial.R`、`test-hla-*` 里的 `make_overlap_typing` 等 | 小而合成，只检查"写进去的和夹具一致" | 不作验收数据 |
| 大数据里的专科内容 | `large-examples\tcell\viewer\h5\cerebro_tcell_zheng.immune.qs2`（187 个样本、168,900 行）；`ren` 的 TCR/BCR tsv（GSE158055）；`cosmx\source\*_SMI_Flat_data.tar.gz`（8 个 1.1–1.8 GB，里面大概有 CellComposite 图片，**未测**）；`xenium-prime\builder\morphology.png` | 来源见各自目录的说明 | `tcell` 的免疫表只在旧 `.crb` 的旁路文件里（Builder 源 `tcr.rds` 的细胞名一个也对不上 h5ad，见 Q-010）；其余见下 |

没有找到的：**任何带 `@misc$hla_typing` 的真实队列数据**（只有 `demo_hla_tcr_dextramer.crb` 里的 14 行）；**真实 Trekker 数据**（只有合成的）；**`ren` 之外的 TCR/BCR tsv**。搜过的地方：`tests/`、`tools/`、`data-raw/`、`inst/extdata/`、`inst/app.R`、`inst/builder/fixtures/`、测试辅助、`large-examples` 的 `source/` 和 `builder/` 和 `viewer/`、旧 `.crb` 的内容。

### 七套验收数据

每一套都是"官方对象 + 在 Builder 里另外给的文件"，经 `buildCerebro()` 导出，`validateCerebro(path, "full")` 通过，并且和从**旧实现**读出的数字（`tests/reference/content/<名>.json`）对得上。

- 输入：`C:\Users\wangx\Projects\data\large-examples\content-inputs\<名>\`（WSL：`/mnt/c/Users/wangx/Projects/data/large-examples/content-inputs/`），共 7 个目录、0.2–1.9 MB 每个，不进仓库。生成：`tools/reference/content_inputs.R <基线检出> <输入目录> [名 ...]`（只加载旧包，基线只读）。
- CNX：`C:\Users\wangx\Projects\data\large-examples\cnx-content\<名>.cnx`（和 `cnx\` 里那 11 个分开，没有覆盖它们）。导出和核对：`tools/reference/content_export.R <检出> <输入目录> <输出目录> [名 ...]`；配方里每个数据集的改动在 `tools/reference/content_specs.R`。
- 数值参考：`tests/reference/content/<名>.json`，由 `tools/reference/capture_content.R <基线检出> <输入目录> <旧 crb 目录> <输出> [名 ...]` 从旧实现读出；检查在 `tests/testthat/helper-content.R`，测试在 `tests/testthat/test-content-data.R`（CNX 不在本机时跳过；`CNX_CONTENT_DATA` 指向 CNX 目录，`CNX_CONTENT_INPUTS` 指向输入目录）。

| 名 | 内容类型 | 输入怎么来的 | 旧实现里数字从哪来 | 核对 |
|---|---|---|---|---|
| `complete-viewer` | 附加表（2 张 xlsx 的 3 个表、1 张 csv、`@misc` 里的表和图）、外部 marker（csv/tsv/xlsx）、免疫（TCR 122、BCR 58，6 个样本）、HLA（TRA、TRB 网络）、Trekker（90 点）、轨迹、6 个 FOV section 里的 7 张图（a_1 两张、a_2 两张、b_1 三张） | 基线夹具原样复制：`complete_viewer_data.rds` + 3 个 marker 文件 + 2 个附加文件 + 7 张图 | 旧 `exportFromSeurat()` 导出同一个对象；附加文件用 readxl/read.csv 读 | full=ok，748 条核对，通过 |
| `pbmc-tcr-bcr` | 免疫（TCR 350、BCR 578，3 个样本）、附加表 `cluster_cell_counts` | `pbmc_tcr_bcr.rds` 原样；`immune.rds`（每个样本一张表）由它元数据里的 `CT*` 列拆出；`cluster_cell_counts.csv` 由 `example.crb` 的表导出 | 核心部分是旧 `exportFromSeurat()`；免疫和附加表是 `example.crb`（同一批 1,000 细胞，928 行逐行一致） | full=ok，279 条核对，通过 |
| `hla-dextramer` | 免疫（4 个样本，TCR 2,000）、HLA 分型（14 行，HLA-A/B）、HLA 的 TRA/TRB motif 网络 | 用官方构造函数从 `demo_hla_tcr_dextramer.crb` 重建 Seurat（`CreateSeuratObject` + `CreateDimReducObject`）；`immune.rds`、`hla_typing.rds` 来自 `.crb` 的免疫表和分型表 | 旧 `.crb` 本身；网络用旧函数 `hla_choose_initial_samples`、`hla_build_motif_graph_raw` 现算（TRA/TRB，cdr3 与 v_gene+cdr3 各一份） | full=ok，322 条核对，通过 |
| `trekker-demo` | Trekker（1,000 个核、3 个字段、50 张证据图、3 个质控示例、质控和 moran） | 同上重建 Seurat，`@misc$trekker` 放旧 `.crb` 的 Trekker 槽 | 旧 `.crb` 本身 | full=ok，368 条核对，通过 |
| `trekker-4-tissues` | 带多张图片的空间 section（`slice1` 上 4 张 H&E）、SlideSeq 图像坐标 | 夹具原样复制：`trekker_4_tissues.qs2` + 4 张 jpg | 旧 `exportFromSeurat()`（该对象只有 `counts` 层） | full=ok，244 条核对，通过 |
| `visium-breast-crop` | Visium 空间 + H&E 图 | 夹具原样复制（真实 10x 裁剪） | 旧 `exportFromSeurat()` | full=ok，189 条核对，通过 |
| `xenium-mouse-brain` | Xenium 空间 + DAPI 图 | 夹具原样复制（真实 10x 子集） | 旧 `exportFromSeurat()` | full=ok，235 条核对，通过 |

各套核对的具体内容：免疫是每个样本每列（`barcode`、`CTgene`、`CTnt`、`CTaa`、`CTstrict`）的校验和（行先按这五列排序，行是集合，不看顺序）、每种受体的行数和四种克隆定义下的唯一克隆数；HLA 是分型表的校验和、每个等位基因的携带者、携带者汇总、网络节点/边/连通分量/motif 数；Trekker 是点数、坐标、投影、聚类、类型、字段、置信列、质控、moran、证据图的细胞和质控示例的类；附加表是每个表每列的校验和，附加表图片按名字取，marker 表是每个层级的校验和，图片是宽高。

重新生成（WSL，一次一个进程）：

```bash
# 1. 输入（只读基线检出）
Rscript tools/reference/content_inputs.R <基线检出> <输入目录> [名 ...]
# 2. 数值参考（旧实现；旧 crb 目录放旧导出器写的 .crb，WSL 本地盘）
Rscript tools/reference/capture_content.R <基线检出> <输入目录> <旧 crb 目录> tests/reference/content [名 ...]
# 3. 导出 + full 校验 + 核对（新实现）
Rscript tools/reference/content_export.R <检出> <输入目录> <输出目录> [名 ...]
```

用时（2026-12-13，WSL，nix，R 4.6.2，同时机器上有别的计时在跑，只是记录不是测量；含导出、`full` 校验和核对）：`complete-viewer` 24–131 s，`pbmc-tcr-bcr` 27–54 s，`hla-dextramer` 21–38 s，`trekker-demo` 3 s，`trekker-4-tissues` 10 s，`visium-breast-crop` 2 s，`xenium-mouse-brain` 3 s。`complete-viewer` 的 24 s 和 131 s 是两次运行，差别没有查。

### 另一个输入：`tcell` 的免疫表

`tools/reference/content_inputs.R <基线检出> <输入目录> tcell-immune` 把旧 `.crb` 旁的 `cerebro_tcell_zheng.immune.qs2`（187 个样本、168,900 行）转成 `content-inputs\tcell-immune\immune.rds`，格式与下面的 `attachments.immune` 相同。这是目前 `tcell` 免疫表唯一的来源。用它重建带免疫的 `tcell` 要重跑 `tcell` 的 h5ad 构建（约 26 分钟，本机现在不能跑）；**这一步没做**，所以现有的 `cnx\tcell.cnx` 仍然没有免疫页。

### 在 Builder 里"另外给文件"的格式

引擎读 Seurat 的 `@misc`（`immune_repertoire`、`hla_typing`、`trekker`、`extra_material`、……）和配方里的 `attachments`。要给文件的内容格式如下（规格 6.6.7，Q-007）：

| 配方位置 | 文件 | 格式 |
|---|---|---|
| `attachments.immune` | `.rds` | 命名列表，名字是样本，每个元素一张表，列 `barcode`、`CTgene`、`CTnt`、`CTaa`、`CTstrict`（scRepertoire 的 `combineTCR`/`combineBCR` 之后的列；一个细胞一行）。`tools/reference/content_inputs.R` 的 `make_pbmc_tcr_bcr` 是怎么从元数据列拆出它的示例 |
| `attachments.hla` | `.rds`/`.csv`/`.tsv`/`.txt` | 长表：`sample`、`donor_id`、`locus`、`copy`、`allele`、`resolution`，另有 `source_type`（`genotyped` 等）；`make_hla_dextramer` 写的 `hla_typing.rds` 是示例（14 行） |
| `attachments.tables` | `.csv`/`.tsv`/`.txt`/`.xls`/`.xlsx` | 一个文件一张表（xlsx 每个工作表一张） |
| `analyses.markers`（`mode = "import"`） | 同上 | `sources = [{file, sheet, mapping = "single", level}]` |
| `spatial.images` | `.png`/`.jpg` | `[{section, label, file, range{mode: pixels\|units\|cell_box\|fit}, align{flip_y, ...}}]` |
| Trekker | 没有文件形式 | 只能放在 Seurat 的 `@misc$trekker`（旧槽结构：`barcodes`、`x`、`y`、`ux`、`uy`、`clusters`、`celltype`、`fields`、`conf`、`moran`、`evidence`、`qc`、`qc_examples`、`meta`），`make_trekker_demo` 是示例 |

### 已知限制和这次发现的差距

做这些数据时发现、没有在本分支里改的（都不是数据问题，是新引擎和旧实现的差别）：

1. **HLA 声明没有进配方。** 旧 `demo_hla_tcr_dextramer.crb` 声明了 `receptor_key = "v_gene+cdr3"`、`tcr_selection = "antigen-selected"`、`lineage_column = "cell_type"`；引擎读不到这些（`R/eng_*.R` 和配方 schema 里没有 `receptor_key`、`tcr_selection`、`observation_unit`、`lineage_column`），所以 `hla-dextramer.cnx` 写的是 `receptor_key = "cdr3"`，没有抗原选择声明和谱系列。核对里网络数字取的是与 CNX 声明一致的那一份（`cdr3`）。FP-05 要处理。
2. **元数据里的免疫列不读。** BI-I01 的 `metadata` 来源（Seurat 元数据里的 `CTgene/CTnt/CTaa/CTstrict`）`ingest` 不读（只读 `@misc$immune_repertoire` 和 `attachments.immune`），所以 `pbmc_tcr_bcr.rds` 必须另给 `immune.rds`。
3. **没有"厂商 Seurat → Trekker"的读取。** `trekker_4_tissues.qs2` 是 Trekker 风格的 SlideSeq Seurat，只得到空间页，没有 Trekker 页；Trekker 页只从 `@misc$trekker` 来。
4. **（B-13d 已应用 `align`，下面两句是当时的状态；结论见 `open-questions.md` Q-014 第 13 条：`xenium-mouse-brain` 的图与点上下镜像，要 `flip_y`，页面核对在 B-13l）** `spatial.images` 的 `align` 当时还没有应用（`assemble.json` 的 `left_out`："the picture is placed without it"）。图片只按 `range` 放。`y` 向上的数据（FOV、非 Visium 的 Seurat）存储时 y 取了负，所以这类数据上的图可能和点上下镜像；从代码推断，**没有在页面里看过**（需要 Chrome，未测）。Visium 数据（`visium-breast-crop`）存储的 y 本来向下、和图同向，按代码推断没有这个问题；`xenium-mouse-brain` 的图是否镜像，同样未测。要和 B-13、SP、FP-01 一起处理。
5. **附加表里的文本列读 csv 会变成数字。** 旧附加表里 `cluster` 是文本（"0"…"8"），新引擎读 `cluster_cell_counts.csv` 得到数字，值一样；核对按文本比。是否要在读 csv 时保留前导零和标签类的列，没有定。
6. **现有 `cnx\` 里 11 个数据集没有免疫、轨迹、HLA、Trekker 内容。** `tcell` 的免疫表要先重建（见上）；`tcell` 的轨迹（`cd8_pseudotime.txt.gz`）和 `ren` 的 TCR/BCR（tsv，引擎只收 `.rds`）也没有走过。
7. **`hla-dextramer` 和 `trekker-demo` 的输入是重建的 Seurat。** 官方原始数据（10x 公开数据，约 1.6 GB）没有下载，这两套只能用旧 `.crb` 里的值，用官方构造函数（`CreateSeuratObject`、`CreateDimReducObject`）重建对象，再经引擎读入。它们是"官方对象"，但不是原始数据直接读出。
8. **CosMx 的 CellComposite 图片可能在 `cosmx\source\*_SMI_Flat_data.tar.gz` 里，没有解压看过（未测）**；`cosmx` 的 builder 对象不带图片。

### 没有做的（要大数据、Windows 或 Chrome）

- 带免疫的 `tcell` 重建（约 26 分钟，大数据）；`ren`、`allen`、`1m`、`eae`、`cosmx` 的任何构建。
- 页面级检查（免疫页、HLA 页、Trekker 页、附加材料页、空间图片叠加是否镜像）：需要 Chrome，没有跑。
- 带图片的大空间数据（CosMx 图片、`eae`/`ms` 的显微图）的 CNX 重建。
- `hla_tcr_synthetic.R` 的 30 供体合成数据和 `hla_tcr_bulk.R` 的 Zenodo 数据：没有生成，也就没有大样本量的 HLA 参考。

## 大显微图的验收数据（VIV-20，2026-12-15）

根目录为 Projects/data/large-examples。用 tools/reference/image_inventory.py 读本地压缩包清单，未连接外部站点。原有 xenium-prime.cnx 与 cosmx.cnx 在 WSL 的 validateCerebro(level = "full") 均通过，见 ex20.log。前者 63,162 个细胞、1 个 section、1 张原有背景，后者 793,744 个细胞、8 个 section、0 张图。

### 通过 Seurat 源文件重建

xenium-prime/source/outs.zip 中仅提取 morphology_focus 目录下编号 0000 至 0003 的四个 OME-TIFF 及单文件 morphology.ome.tif，校验 zip CRC。使用 xenium-prime/builder/xenium_prime_seurat.rds、Xenium assay、cluster、mm，section 名 fov。目录里的图片单独放置，运行 Rscript tools/reference/xenium_focus.R <根目录> <四文件目录> <新目录.cnx>。单文件重建沿用相同参数，把 spatial_images 的 fov 值换成 morphology.ome.tif。两份本机结果位于 WSL ~/tmp_cerebro/20261215_0039_focus_gAN0Ce，均通过 full 校验。没有覆盖原有数据。

| 输出 | 实测 | manifest.json 的 MD5 |
| --- | --- | --- |
| focus.cnx | 34,154 × 23,912，4 通道，8 层，x 每像素 0.2125，y 每像素 −0.2125 | 825ff7ca198417d4cdc44ed66a7c2fa5 |
| morphology.cnx | 34,154 × 23,912，13 个 Z 平面，8 层 | ed4f458f09ff6c914f1cf90876318c6a |

四张 focus 原件各自的 MD5 在 ex20.log。单文件 4,675,216,073 字节，MD5 b03f15ca5043ca6ae660a7cd38e99bc0。见 inventory43b.log、build20b.log、single20.log。本机原件与旧发布整包的校验对象不同，不能认作旧包哈希核对。初次脚本使用 Mouse 被引擎拒绝，修正为物种代码 mm。首次清点假设 manifest 储存 fingerprint，改为直接计算清单字节的 MD5。

### 已知缺项

cosmx/source/Lung13_SMI_Flat_data.tar.gz 含 20 个 FOV 的 CellComposite、CellOverlay、CellLabels 和 CompartmentLabels，各 20 张，另有位置等 4 个 CSV。已核实其中的 Lung13，另外七个切片没有使用这批图片。检查了 large-examples、all-demos-app/spatial-assets 和现有清单，未找到可按旧文档校验的两份完整发布包（VIV-1101、VIV-1102）。没有下载 LuCa-7color、MERSCOPE、Xenium 肺 H&E、Vanderbilt 或 SpaceM、MIBI-TOF、IMC。QPTIFF、条带及 RGB 的替代夹具见 test-cnx-tiled-writer.R、test-img-tiff.R；Zarr 见 test-img-zarr.R；远程服务见 test-img-remote.R 的本机夹具；JPEG 2000 见 srcts/test/fixtures/j2k。相应平台覆盖及旧版全量数值对照仍待核实。

### 2026-12-15 追加核对 · VIV-07

在已有 Seurat 对象的 misc$cerebro_spatial_images 或 SCE 的 metadata 中按切片、图片标签声明 path。支持外层 histology_image_ref、roi_field、roi_value。显式配方优先。h5ad 使用 uns/spatial 下各切片的 metadata/source_image_path。图片由 images 步骤处理，ingest 只记录引用。仅对主动声明的本机路径生效。

- Xenium Prime 5K 在 fov 切片声明四文件 focus 目录，重新导出并通过 full 校验。63,162 个点，34154 × 23912，8 层 4 通道。与手动提供同一目录的输出一致，affine 均为 [0.2125, 0, 0, -0.2125, 0, 0]，尚未对旧版相同输入重新跑数。
- CosMx 原有 Seurat 对象没有单独的 fov 列。tools/reference/cosmx_lung.R 在内存中按细胞名尾段增加分组，给 Lung13 绑定本机位置表和 CellComposite 文件夹，不修改原件。全量导出通过 full 校验。tools/reference/cosmx_lung.py 独立以旧版位置公式逐个复核 20 张 JPEG 和 82,800 个点。其他七个切片没有对应图包，未给它们绑定 Lung13 的图。
- MERSCOPE 本机缺完整采集目录，使用 32 × 24 合成 TIFF 与 micron_to_mosaic_pixel_transform.csv 检查逆变换。这是合成样本，没有取得真实裁剪数据。

### VIV-20 本机验收清单

可用数据的入口为 Projects/tmp/CerebroNexus-large-20261215/App/datasets/。先用 tools/reference/xenium_focus.R、tools/reference/cosmx_lung.R 从上面的原始文件和 Seurat 对象构建，再用 tools/reference/cosmx_lung.py 核对视野归属。两份数据集都通过 full，见 newpics43.log。xenium-prime.cnx 的 manifest MD5 为 825ff7ca198417d4cdc44ed66a7c2fa5，cosmx.cnx 为 05ebd95db80cc218b45ef6ee2b715546。四个 focus 原件按 0000 到 0003 排列的 MD5 分别为 edf92f29a2bffb9f59c467428e9e3cde、1a74a7b81826b4d989d67fc285432859、08ef1e4a6ff1376337de0c787fe8de4a、b347a2dce57932565022be0b235ed447。

逐项查过 8.8.0 的 data-raw/DATASETS.md、data-raw/large-demo/README.md 和两份 prepare_viewer_xenium 脚本。以下外部文件均未单独取得下载同意，未下载。旧包的校验值仅作识别，不能拿拆出的 TIFF 或新版 manifest 校验值代替。下表区分了已有数据、合成测试与未覆盖内容。

| 清单 | 文件与出处 | 核验范围 |
| --- | --- | --- |
| 1101、506 | 10x Xenium V1 小鼠脑，旧包 2,136,455,319 字节，MD5 f4cf6eb8469b95df228c089e63092b7e | 已核对原图，见文末。JPEG 2000 解码用 srcts/test/fixtures/j2k 中 8、16 位块，单文件和多层读取另有真实 Prime 文件 |
| 1102、507 | 10x Xenium Prime 5K，旧包 5,786,076,936 字节，MD5 2689ba7a7be7b73d70484a6aa9211e13 | 本机四通道、63,162 个细胞和原始轮廓均已通过正式写入与浏览器核对，见下文。旧包的同视野计数和载入时间未验证 |
| 1103 | Viv 第三方小样本 | 6c13f9a80 已引入，tests/testthat/fixtures/viv/ 下 24 个数据与元数据文件，详见 README.md、LICENSE、ATTRIBUTION.md。test-img-tiff-multifile.R 和 test-img-zarr.R 使用原始夹具，合成测试独立。 |
| 1104、514 | CosMx NSCLC Lung13 | 全部 20 个原始视野。当前 Seurat 输入 82,800 个点全部在框内，比旧说明的 82,843 少 43，不补造坐标 |
| 1105、601–604 | Vanderbilt 肾图，约 8.4 GB | test-img-remote.R 的本机服务覆盖请求行为。未测公网延迟和该图本身 |
| 1106、509 | Akoya LuCa-7color，约 2.1 GB | QPTIFF 仅合成目录结构，未做真实光谱对比 |
| 1107 | Vizgen MERSCOPE，1,179 个细胞的裁剪 | 仅合成坐标变换，未取得原裁剪 |
| 1108、508 | 10x Xenium 2.0 人肺 H&E | 条带解码与配准仅合成检查 |
| 1109、501–505、511 | SpatialData 的 SpaceM、MIBI-TOF、IMC | 仅小型存储和合成区域、mask 测试。未验旧版相同样本的切片数和位置 |

本项完成的是数据清点和可用样本构造。平台对等、演示托管和旧版测速分别记在 VIV-07、08、21、24。

### VIV-07 · 8.8.0 配准复核

在 WSL 运行 tools/reference/platform_registration.R，参数为 99f005820 的独立源码目录、已导出的两套 CNX 所在目录和 Lung13 原始目录。Xenium Prime 的四通道焦面图与旧函数读取平台矩阵后的逆变换一致。CosMx 的 20 个 FOV 逐个按原始位置表换算到显示坐标，再经旧函数读取，20 个映射均一致。原始区域与 82,800 个点的覆盖检查见 tools/reference/cosmx_lung.py。

这是矩阵读取和方向检查。Xenium 采用按显示轴方向生成的单位配准 CSV，CosMx 从原始位置表生成矩阵。旧版自带流程导出的图片为合成 PNG，不能由此推断两个完整应用的画面一致。未补入外部 MERSCOPE 裁剪。

#### SpatialData 的本地对照

在 8.8.0 的独立副本中运行 `readSpatialDataAsSCE("tests/testthat/fixtures/anndata/small_sd_visium.zarr")`。
两张切片 sec1、sec2 分别有 30、24 个细胞。图像为 36×40、32×36 像素，坐标范围从原点到
(360,400)、(320,360)，所以两张图的像素到切片变换均为 (10,0,0,10,0,0)。
新版在 `test-eng-source-spatialdata.R` 核对这些值，并单独选择 sec2 导出。
真实小鼠脑 Visium 走原有的数字参考对照。双区域掩膜、分块质心、坐标系顺序和输入输出轴顺序不同的变换
使用本地构造的样本，未取得 SpaceM、MIBI-TOF、IMC 的原始存储，不能据此推断这些样本已实测。

### VIV-1111 · COMET、Orion 和 Stereo-seq 的格式夹具

在仓库镜像根目录以 Python 3、NumPy 和 tifffile（实测 2026.11.26）运行 `python tools/verify/viv-platforms.py`。输入为 tests/testthat/fixtures/viv/multi-channel.ome.tif，版权 2020 viv，MIT 许可见同目录 LICENSE 和 ATTRIBUTION.md。裁剪、抽取、镜像并改变位深，写出两个不同通道顺序的多通道 OME-TIFF（SubIFD），再从同一通道重复取块写出普通 TIFF 和带缩略层的 TIFF。没有联网，也没有使用 CNX 写入器生成参考。输出位于 tests/testthat/fixtures/platform-images。

test-img-platform-formats.R 检查两层所有通道同一地标的数值，平面版因 576 块触发转换提示，金字塔版可读且地标相同。仅证明这些存储格式，不涉及仪器特有标签、信号值、真实组织对齐或生物学验证。

### VIV-1110 · 四套本机多切片输入

令 CNX_E2E_CNX 指向含 .cnx 目录的本地父目录。运行 `node --test tests/e2e/viv/sections.e2e.mjs`。Allen 59、EAE 52、MS 6、CosMx 8。真实输入各自只在首页打开一个切片，切换到最后一张时核对切片编号、点数、实际请求范围与错误。EAE、MS 有普通 RGB 图，Allen 和 CosMx 此副本无底图。大图的可见面板取数与滚动释放使用 pages-viv19-spatial.test.ts 的 59 切片夹具独立核对，不把这些真实输入算作 59 张真实显微大图。

### Xenium Prime 5K 实物复核 · VIV-1102

将本机 large-examples 目录、从厂商 outs.zip 解出的四张 morphology_focus 图所在目录、全新输出路径和该压缩包依次传给 tools/reference/xenium_focus.R。第四个参数启用原始轮廓。输入的 Seurat 对象仅有 centroids。脚本按 cell_id 筛选厂商坐标，确认每个中心都有至少三个有限坐标顶点，在内存中加入 Seurat 分割层。正式引擎负责坐标方向、写入及校验。原对象与压缩包不变。

本机 WSL 的 ~/tmp_cerebro/20261216_1946_Xenium-evidence/prime.cnx 已逐文件比对，清单 MD5 为 c86061420079d008638350a5d7546721。full 通过，63,162 个细胞、63,162 个多边形、1,577,979 个顶点。焦面 34154 × 23912，四通道八层。此清单摘要不等于旧版压缩包摘要。

CNX_PRIME 指向该目录时，tests/e2e/viv/prime.e2e.mjs 在 1440 × 900 窗口核对四个通道。放大六次后有 1,441 个多边形、36,001 个顶点，关闭后为零，恢复后统计一致。bounds.bin 只请求一次。日志见 Projects/catch/rebuild/next31 的 xsource.log、keepprime.log、xbr.log 和 prime-real.png。没有用本机样本替代 Xenium V1，也未做计时验收。


### VIV-20、21、23 · Xenium V1 小鼠脑

2026-12-16 所有者单独许可从 10x Genomics 下载这一个文件。本机验收使用，未再分发。

- <https://cf.10xgenomics.com/samples/xenium/1.0.2/Xenium_V1_FF_Mouse_Brain_Coronal_Subset_CTX_HP/Xenium_V1_FF_Mouse_Brain_Coronal_Subset_CTX_HP_morphology.ome.tif>
- 原图存放于 `C:/Users/wangx/Projects/data/large-examples/xenium-v1/source/`，2,136,455,319 字节，MD5 `f4cf6eb8469b95df228c089e63092b7e`，与历史来源记录一致。
- `tools/reference/xenium_v1.R` 读取本机 content-inputs 里同组织的 2,000 个细胞与 DAPI 缩略图。原始对象不含轮廓。全分辨率 25,640 × 16,652，单通道，11 个焦面，七级分辨率。
- 在 WSL 用 tifffile 读取最小级，沿焦面取最大值，将灰度 PNG 缩到 400 × 260。两图像素的 Pearson 相关系数为 0.821，上下翻转后为 −0.072。两张原始图方向一致，转换到查看器坐标时只做一次纵轴转换。

### VIV-016、1106 五波段格式对照

tools/verify/viv-platforms.py 通过 tifffile 使用已随包的 Viv multi-channel.ome.tif（MIT，见 tests/testthat/fixtures/platform-images/ATTRIBUTION.md）。把三个通道平移生成五个可区分波段，同一组值分别写入带缩略图与总览的 Deflate QPTIFF 和无压缩 OME-TIFF。两次生成的两个文件各自 SHA-256 一致。test-img-platform-formats.R 逐块解码比较 118×62 和 59×31 两层全部 50 块，包括不满 32 像素的边缘。此测试未使用 Akoya 厂商原图，不证明真实设备兼容。

### 2026-12-17 授权后的真实样本复核

本节更新上表 1105、1106、1109 的缺件记录。工作目录为 WSL ~/tmp_cerebro/20261217_viv_data。原件和衍生文件均不入库。
- [Viv 肾图](https://viv-demo.storage.googleapis.com/Vanderbilt-Spraggins-Kidney-MxIF.ome.tif)，8,448,652,550 字节。仅范围读取。
- [Open Microscopy LuCa 原件](https://downloads.openmicroscopy.org/images/Vectra-QPTIFF/perkinelmer/PKI_scans/LuCa-7color_Scan1.qptiff)，2,090,277,544 字节，SHA-256 为 0a0558670a479d826f13e467fd7e50cb6d691c9b4009d86bf579d1a0f3c526dc。以 LuCa.qptiff 存放。
- [scverse 示例](https://spatialdata.scverse.org/en/latest/tutorials/notebooks/datasets/README.html) 从 https://exampledata.scverse.org/spatialdata/spatialdata-sandbox/ 取 {样本名}_spatialdata_0.7.1.zip 和 .checksum，SHA-256 校验通过后解到 {样本名}/data.zarr。使用 merfish、mibitof、mouse_liver、spacem_helanih3t3 和 visium_hd_4.0.1_io。另取的 visium_hd_3.0.0_io 只有网格表，未当作小鼠脑分割数据。
- 1107、1108 仍缺指定的 1,179 细胞裁剪和人肺 H&E 配准对。10x 官方 Xenium_V1_human_Lung_2fov_outs.zip 目录仅有形态图，见 lungdir2.log。

### VIV-1108 人肺原件（2026-12-17）

从 [10x 官方预览页](https://www.10xgenomics.com/datasets/preview-data-ffpe-human-lung-cancer-with-xenium-multimodal-cell-segmentation-1-standard) 对应的 https://cf.10xgenomics.com/samples/xenium/2.0.0/Xenium_V1_humanLung_Cancer_FFPE/ 下载三个同名文件，公共前缀 Xenium_V1_humanLung_Cancer_FFPE。原件留在 WSL ~/tmp_cerebro/20261217_viv_data。he_image.ome.tif 1,190,771,046 字节，he_imagealignment.csv 126 字节，cells.csv.gz 8,761,571 字节。SHA-256 见 finish17/lungdata.log。此项更新前面缺人肺原件的记录。

### VIV-1107 Vizgen 原厂裁切（2026-12-17）

[厂家 VPT smallset](https://github.com/Vizgen/vizgen-postprocessing/tree/43858195547c68d6589e003ab3cc39d3ea2a4dd6/tests/vpt/data/smallset) 中的 cell_metadata.csv、micron_to_mosaic_pixel_transform.csv 和 images 下的三个 z0 文件。Git blob SHA-1 均与同一提交匹配，见 finish17/vzdown.log。保存在 WSL ~/tmp_cerebro/20261217_viv_data/merscope。997 个细胞，3953 × 3960，三染色。旧记录中的 1179 个细胞、3704 × 3704、四染色裁切没有可核对的原件地址，仍独立追踪。
