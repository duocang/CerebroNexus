# 重构基线（S-01）

## 基线提交

| 项 | 值 |
|---|---|
| 基线提交 | `cc06cf5e8`（`docs(viewer): say which grids take Pack geometry files, with the 4e5 timing`） |
| 基线分支 | `perf/spatial-dataset-switch` |
| 规格里写的现状提交 | `801bd38f8`（规格和 TODO 里的行号以它为准；`cc06cf5e8` 在它之后，行号可能再漂移，以函数名为准） |
| 包版本 | 8.5.18 |
| 集成分支 | `rebuild/main`，worktree 在 `C:\Users\wangx\Projects\worktrees\CerebroNexus\rebuild-main` |
| 提交日期 | 2026-12-11 |

## 工具链

| 项 | 版本 |
|---|---|
| WSL 里的 R（验证用，nix 环境 `default.nix`，nixpkgs 2026-11-30） | 4.6.2 (2026-10-29) |
| Windows 上的 R | 4.6.1 (2026-06-24)，`C:\R\R-4.6.1` |
| roxygen2 | 8.1.1（`Config/roxygen2/version`） |
| devtools / pkgdown / testthat | 2.5.2 / 2.2.1 / 3.3.2 |
| node（WSL nix 环境） | v24.22.3 |
| air（Windows） | 0.12.0 |

## 依赖包版本（WSL nix 环境，验证用）

由 `DESCRIPTION` 的 Imports 与 Suggests 列出的包生成（R 自带包随 R 版本）。

| 包 | 版本 | 包 | 版本 | 包 | 版本 |
|---|---|---|---|---|---|
| anndataR | 1.2.3 | jpeg | 0.1.11 | roxygen2 | 8.1.1 |
| arrow | 26.0.1.1 | jsonlite | 2.0.0 | S4Vectors | 0.50.3 |
| base64enc | 0.1.6 | knitr | 1.52 | scales | 1.4.0 |
| cachem | 1.1.0 | later | 1.4.8 | scRepertoire | 2.9.3 |
| callr | 3.8.0 | Matrix | 1.7.6 | Seurat | 6.0.0 |
| chromote | 0.5.1 | methods | 4.6.2 | SeuratObject | 5.4.0 |
| codetools | 0.2.20 | mirai | 2.7.4 | shiny | 1.15.0 |
| colourpicker | 1.3.0 | monocle | 2.40.0 | shinycssloaders | 1.1.0 |
| DelayedArray | 0.38.2 | msigdbr | 26.1.1 | shinydashboard | 0.7.3 |
| devtools | 2.5.2 | parallel | 4.6.2 | shinyjs | 2.1.1 |
| digest | 0.6.39 | patchwork | 1.3.2 | shinymanager | 1.2.0 |
| dplyr | 1.2.1 | pbapply | 1.7.5 | shinytest2 | 0.6.0 |
| DT | 0.34.0 | pkgdown | 2.2.1 | shinyWidgets | 0.9.1 |
| fs | 2.1.0 | plotly | 4.12.1 | SingleCellExperiment | 1.34.0 |
| future.apply | 1.21.0 | png | 0.1.9 | SpatialExperiment | 1.22.0 |
| ggdendro | 0.2.0 | processx | 3.10.0 | stats | 4.6.2 |
| ggplot2 | 4.0.4 | promises | 1.5.0 | stringdist | 0.9.17 |
| glue | 1.8.1 | ps | 1.9.3 | SummarizedExperiment | 1.42.0 |
| GSVA | 2.6.15 | qs2 | 0.4.0 | testthat | 3.3.2 |
| HDF5Array | 1.40.0 | qvalue | 2.44.0 | utils | 4.6.2 |
| htmltools | 0.5.9 | R6 | 2.6.1 | withr | 3.0.3 |
| htmlwidgets | 1.6.4 | readxl | 1.6.0 | writexl | 2.0.1 |
| httpuv | 1.6.17 | rhdf5 | 2.56.1 | xml2 | 1.6.0 |
| httr | 1.4.9 | rlang | 1.3.0 | zip | 3.0.2 |
| igraph | 2.3.4 | rmarkdown | 2.32 |  |  |

## `R CMD check` 基线

- `cc06cf5e8` 本身**未测**：本地 CI 在这个提交上被中途停掉（代码没有改动，重跑没有新信息）。
- 最近一次完整结果是 `6141d6aed`（2026-12-10，包版本同为 8.5.18）：`devtools::check(vignettes = TRUE)`，0 error、0 warning、1 NOTE。NOTE 是 "checking for detritus in the temp directory"，内容是 Chrome 留下的临时目录，与代码无关。
- `rebuild/main` 与 `cc06cf5e8` 的 `R/`、`inst/`、`tests/` 完全相同，起点处的 check 结果以上面为准。第一个改 `R/` 的任务起，在 `rebuild/main` 上跑完整 CI 并与这一行对比。
