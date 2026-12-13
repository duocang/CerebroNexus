# 待决问题

需要的功能不在功能清单里、或规格没写到的细节，记在这里（规格第 12.6 节）。每条写明日期、问题、现状、谁来决定。

9.0 之后再做的想法（细胞轮廓、被推后的功能）放在 `docs/backlog.md`，那份清单不会随重构收尾被清掉。

## Q-001 pkgdown 会把 `docs/rebuild/` 一起发布（2026-12-11，S-02）

- 现状：`.github/workflows/pkgdown.yaml` 把整个 `docs/` 部署到 gh-pages，而 pkgdown 的输出目录也是 `docs/`。`docs/rebuild/` 里的规格、任务清单会出现在站点上。
- 影响：发布前（只在本地提交）无影响；若将来推送，规格文件会被公开。
- 候选做法：在 `_pkgdown.yml` 里把 `destination` 改到 `docs/site` 并同步改 workflow 的 `folder`；或发布前把 `docs/rebuild/` 移出 `docs/`。
- 状态：未决，推送之前处理。

## Q-002 现状为什么把 Viewer 源码拷进 App，新 App 要不要自带（2026-12-11，S-14）

**结论：新 App 默认不自带 Viewer 代码，`app.R` 调用已安装的包。但这依赖"目标主机能装本包"这一点，该点未测（S-12、A-02 验证）；因此规格要写明一个后备做法（见末尾）。**

现状（`R/createShinyApp.R` 的 `createShinyApp()`，约 2945–3000 行：`.cerebroPackageResource("viewer")` 整目录拷到 App，`_bundle_app.R` 用 `source()` 加载；HLA 核心再用 `.viewerHLACoreSource()` 从命名空间 deparse 进 `viewer/hla_tcr_motifs/core/hla_core.R`）。

拷贝的原因有三层，按证据强弱：

1. **技术根因：Viewer 不在包的命名空间里。** Viewer 是 `inst/viewer/` 下运行时 `source()` 的脚本（继承自原始 Cerebro 的 `inst/shiny` 布局，`d0a066027`、2026-05-06 把 `createTraditionalShinyApp()` 引入时就是"拷 `shiny/v1.4/` 目录"）。脚本不是包函数，生成的 App 要运行就只能带着它们。规格决定 21 的前提（"代码进命名空间"）一旦成立，这一层原因就消失。
2. **产品承诺：App 在没装本包的环境里运行。** `vignettes/articles/create_a_self_contained_shiny_app.Rmd` 第 84–86 行：交给同事、部署到 Shiny Server、Posit Connect、shinyapps.io 时"不必让对方安装本包"，并且"把 Shiny 源码和数据钉在同一个版本"。`NEWS.md` 把它当作契约：`createShinyApp()` 引入时就叫 "self-contained"（NEWS 约 3089 行），2026-07-18 的 `04e018ad2`（`fix(app): exported app needs no cerebroAppLite`）加了一个"库路径里没有本包"的子进程测试。注意文档自己的限定：自包含指"应用代码和数据"，目标主机仍要装 DESCRIPTION 里 Imports 的那批包，也就是说主机本来就要装一批 R 包，不是什么都不装。
3. **这条承诺的代价有记录：至少七次真实缺陷。** "不装包"迫使共享逻辑在包和 `inst/viewer/` 里各写一份或抽成两边都 `source()` 的文件：`04e018ad2`（cerebroAppLite，2026-07-18）、`1958e59a0`（spatial helper 没装包就打不开，2026-07-09）、`5cac25edd`（R/ 与 inst/ helper 副本漂移测试，2026-07-09）、`569aaf999`（HLA 五个文件曾逐字节拷贝两份，2026-10-19）、`a9f3dafb1`（CRB 读取契约两边共用，2026-10-22）、NEWS 8.5.5 的"侧车读取器在命名空间里，独立 App 没有"、`2625e3d68` / NEWS 8.5.8 的"超过 40 个 level 的 Group 在 App 里报 no package called 'CerebroNexus'"。另外 `core/viewer_pack.R` 里仍有两处带 `requireNamespace()` 保护的包引用（有包走包、没包走回退）。

没有找到的东西：没有任何提交或 NEWS 说明"为什么不能让生成的 App 调用已安装的包"——拷贝是继承来的布局，加上"目标机不装包"的使用场景，而不是一个单独做出的设计决定。

对规格第 6.7 节的建议改动（由主会话改 `spec.md`；本分支未动）：

- 把"是否有必须拷贝的理由由 S-14 查清"改成结论："没有技术上必须拷贝的理由（Viewer 进命名空间后）；产品上的理由是'目标主机不必装本包'，未测，见 S-12 / A-02。"
- `app.R` 的固定模板：`CerebroNexus::` 入口，`config.json` 记录出包时的包版本和 CNX 格式版本；启动时包版本低于该版本就报错并说明要装哪个版本（这对应现有"钉版本"的承诺）。
- **后备做法**（S-12 / A-02 表明某托管环境不能安装本包时才启用，不预先实现）：App 目录里放一份本包的源码压缩包（纯 R 包，装它不需要编译器），`app.R` 首次启动时把它安装到 App 内部的库目录再加载。仍然没有运行时 `source()` 的脚本、没有拷进来的 Viewer 源码，只是把"装包"这一步带进 App；需要主机允许写 App 目录。工作量：约 1 个 M 级任务（打包、首启安装、并发启动加锁、测试）。
- 规格第 12.3 节"不得 `source()` 包内的 R 文件"不受影响；不需要修改。
- 验收补充：A-01 的"在干净的 R 会话里能启动"改成"在一个装了本包的干净 R 库里能启动，且生成目录里没有 `*.R` 以外的 Viewer 源码，只有 `app.R`"。

## Q-003 旧 Viewer 里用户够不到、功能清单里没有的能力（2026-12-11，S-03）

按规格第 12.6 节"需要的功能不在功能清单里：不做，记在这里"。以下四项在旧 Viewer 里代码存在或页面说明里提到，但用户用不到，所以不在清单，暂不做；要做请项目所有者定。

1. **细胞边界与分子点**：浏览器里有绘制代码，R 里有整理函数，导出也写数据，但 Spatial 的 R 端从不调用。规格第 4.8 节和 SP-05 把它们当作要实现的能力。现定：F-13 照写（格式和读写库保留），SP-05 的页面部分**不做**，直到所有者确认。（2026-12-13：细胞边界（轮廓）的页面入口随 VIV 组一并做，见 `features/images-viv.md` 的 VIV-401 至 406 和 Q-011 第 2 条；分子点的入口仍待确认。）
2. **Projection 页按连续数值列着色**：旧界面选不到连续列（页面说明却写了按转录本数、线粒体比例着色）；只有 Linked views 有。现定：Projection 页只按分组变量着色，与旧一致。
3. **Gene expression 的"基因集"模式（msigdbr）**：代码有分支，控件整体隐藏。现定：只做"粘贴一串基因取均值"（G-05）。
4. **页面说明里的"95% 置信椭圆"**：旧实现里没有。不做。

另：旧的"显示细胞百分比"（抽样显示）随新 Viewer 全量交给 GPU 而取消（规格第 6.5.1 节）；若闸门 A 上最大数据集的帧率不达标，再议。

## Q-004 功能清单里"未核实"的条目（2026-12-11，S-03、S-04）

- 单页（Projection、Gene expression）是否应用作者预设的颜色截取范围：旧实现里没查清（EXP-018）。S-16 契约要补测。
- Groups 的百分比分母包含第二分组为 NA 的细胞：需要写明是故意还是缺陷。
- Enriched pathways 的 Info 文案与代码不一致（GSVA 列的隐藏）。
- 附加材料的公式中性化（`=`、`+`、`-`、`@` 开头加 `'`）旧实现只对外部表做，新实现对所有可下载表做。
- Trekker 页的"向量场"：旧实现里没有对应物，只有 UMAP 到空间的过渡动画。T-04 按后者实现。

## Q-005 样本数据集里 section 的表达矩阵是否与主矩阵不一致（2026-12-11，S-15 (1)）

结论：**没有这种情况。** 对 `datasets.md` 里 12 套数据集读到的每个源对象，全部细胞只有一个表达矩阵，section 只是细胞的一个分组（行号区间），没有哪个 section 带自己的矩阵或自己的基因集：

- h5ad（`1m`、`ren`、`tcell`、`allen`、`eae`、`ms`、`visium-dlpfc`）：一个 `X`，形状 = 细胞数 × 基因数；`eae`、`ms`、`visium-dlpfc` 另有 `layers`（`raw`、`normalized`、`scaled`、`transformed`、`counts`），形状与 `X` 相同，是同一批细胞的不同处理，不是 section 专属。
- Seurat（`cosmx`、`xenium-prime`、`visium-prostate`）和 SpatialExperiment（`visium-breast`）：一个默认 assay，所有 section 共用。**唯一的多 assay 例子是 `xenium-prime`**：除默认的 `Xenium`（5,006 个特征）外还有 4 个对照 assay（`BlankCodeword`、`ControlCodeword`、`ControlProbe`、`GenomicControl`）。它们是同一批细胞的另一类特征，不属于某个 section。引擎默认只取配方里选的 assay（`expression.assay`），对照 assay 不进暂存数据集的表达矩阵。
- `visium-mouse_brain`（SpatialData 4 个 Visium 切片）由 `readSpatialDataAsSCE()` 合并成一个 SCE；`tables/table/X` 是一个 12,164 × 32,285 的 CSR。

对规格第 4.6、4.8 节的影响：无需为"section 专属矩阵"设计资源；表达矩阵全数据集一份，按行号取子集（现有设计成立）。如果将来遇到每个 section 基因面板不同的合并数据，那是源适配器合并（取并集、缺的记 0）的问题，不是格式的问题。

## Q-006 当前分支之外尚未并入的 Viewer 与 Builder 功能（2026-12-11，S-15 (2)）

基线 `cc06cf5e8` 是 `perf/spatial-dataset-switch`，比 `mihem/master`（8.5.18）多 70 个提交。除此之外，下列分支上有基线没有的功能。**功能清单（S-03、S-04、S-05、S-19）一律以基线为准，下列都不在清单里**；要不要纳入由项目所有者定。**2026-12-13 起 `8.7.0`、`8.8.0` 两行已纳入 9.0（决定 15 改判），清单见 `features/images-viv.md`，任务见 `todo.md` 的 VIV 组；其余各行仍不在清单里。**

| 分支 | 提交数 | 内容 | 与规格的关系 |
|---|---:|---|---|
| `8.7.0` | 3 | 金字塔 OME-TIFF 作为分块的空间背景（Viewer）；Builder 能按本机路径挂 OME-TIFF | **已纳入 9.0**（2026-12-13，决定 15 改为"做"）：`features/images-viv.md`；VIV 组 |
| `8.8.0`（含 8.7.0） | 24 | Viv 相关：Z/T 轴、概览、拆分、轮廓；剪切配准；一个参考属于一个 section 的某个区域（CosMx fov）；远程图像在后台进程里读取 | **已纳入 9.0**（同上）；其中"区域参考"和"剪切配准"在 `images-viv.md` 的 D 组 |
| `feat/builder-region-subset`（`backup/region-subset-merge-1211`） | 5–6 | Builder：只保留空间 section 里画出的一个区域 | Builder 新能力；规格第 3.2 节"不给 Builder 增加新的数据处理能力" |
| `origin/feat/viewer-ui-refresh` | 15 | Viewer 界面刷新：Cmd+K 页面与基因面板、手机布局、淡入淡出等 | 页面形态，不是能力（第 3.3 节）；只有 Cmd+K 是新能力 |
| `feat/spatial-object-readers`、`tmp/visium-857-rebased`、`origin/feat/visium-image-frame` | 13–18 | Visium/Seurat/SPE 读取器按官方方法读、按缩放系数放置 Visium 图、Seurat fov 的朝向 | 源适配器相关；E-02 至 E-05 的参考，但不是新能力 |
| `ahuiting/issue-281`（`pr305-review`） | 3 | 组织图按标定放置并跨导入保留 | 空间对齐 |
| `wip/bg-editor` | 3 | Spatial 与 Linked views 共用背景图编辑器 | 页面形态 |
| `fix/spatial-legend-unique-cells`（worktree `legend-unique-cells`） | 1 | 一个细胞属于多个 section 时 Spatial 图例只计一次 | **缺陷修复**，已写成契约线索：S-16 要把"图例计数按细胞去重"列为契约 |
| `paper/hla-tcr-reproducible-cases`、`paper/builder-publication-evaluation` | 20、5 | 论文复现与测试 | 与产品功能无关 |
| `feat/large-demo-inputs`、`origin/tmp/应急`、`archive/*`、`backup/*` | — | 演示数据脚本、历史性能工作、备份 | 与功能清单无关 |

建议：
1. 只有 `8.7.0`/`8.8.0` 与规格冲突。**已解决**：2026-12-13 项目所有者要求纳入，决定 15 改为"做瓦片金字塔和多通道图像"，新开里程碑 M4b（VIV 组）。
2. `fix/spatial-legend-unique-cells` 的行为直接放进 S-16（见 SPT 契约）。
3. 区域子集（`builder-region-subset`）若要纳入，需要在 S-19 的清单里补能力并扩 `spatial` 配方；**默认不纳入**。

## Q-007 `attachments.images` 与 `spatial.images` 重复，附件里的免疫组库和 HLA 文件格式规格没写（2026-12-12，E-13）

规格 6.5 的配方有两处图片：`spatial.images`（`{section, file, label, range, align}`，给 section 当背景）和 `attachments.images`（`{file, name}`）。S-19 里图片只有一种用途（BI-F21，空间对齐的显微图片）。E-13 的做法：`attach` 只检查 `attachments.images` 的图片并把宽高记进 `analysis.json`，不写进数据集；背景图只由 `spatial.images` 指定。**建议**：取消 `attachments.images`（它没有对应的功能，也没有页面会显示它），Schema 同步删除；不取消就要说明它的用途。

2026-12-13：TIFF、OME-TIFF 等大显微图只走 `spatial.images`（规格 4.8.1），`attachments.images` 仍只收 PNG、JPEG 的普通图片，上面的建议不变。

`attachments.immune`、`attachments.hla` 的 `[{file}]` 规格没有写文件格式，S-19 也没有（旧 Builder 没有"另外提供免疫组库文件"的输入，BI-I01 只列了来源名 `attachment`）。E-13 的做法写在规格 6.6.7：免疫组库是 `.rds` 的命名列表（每个样本一张表），HLA 分型是 `.rds`、`.csv`、`.tsv`。Cell Ranger 的 `filtered_contig_annotations.csv` 要先用 `addImmuneRepertoire()` 转成这个列表；要不要让 Builder 直接收 contig 文件，是 B 组的事。

## Q-008 计算线粒体与核糖体占比要计数层，而新引擎只存一层表达（2026-12-12，E-11）

旧 `addPercentMtRibo()` 读 `counts`，新引擎的 `expression` 步骤只存一层（默认是归一化的 `data`）。`analysis:percent_mt_ribo` 在暂存的那一层不是计数（有负数或非整数）时失败，并提示改 `expression.layer`。所以勾选这个分析的数据集必须把表达层选成计数层，而 marker（`analysis:markers`）在计数层上算出的是计数的对数倍数变化。两个分析要的层相反。E-14（默认值）和 Builder 要决定：勾选线粒体占比时是否自动选计数层并提醒"marker 也将在计数层上计算"，或者把占比的计算挪到 `ingest` 里读源的计数层（那样占比步骤要读源，与"分析不读源"的决定 19 相左）。**默认**：不自动改，按现状失败并说明。

**FP-08 的选择（2026-12-13）**：不自动改 `expression.layer`，也不挪到 `ingest`；`analysis:percent_mt_ribo` 在暂存层不是计数时，自己读源的 `counts` 层算占比，暂存的层和 marker 不变（spec 6.6.5）。代价是这种数据集多读一遍源，对决定 19 是一处例外，等 S-20 测出文件访问次数后由负责人确认是否接受；若不接受，退路是"自动选计数层并提醒 marker 将在计数层上算"。


## Q-009 HLA 网络的分组汇总，以及配方里空间图片、变换、ROI 的落点（2026-12-12，E-16）

两件事 E-16 没有做，都记在 `assemble.json` 的 `left_out`，没有静默丢：

1. **HLA 节点的分组汇总**：`ingest` 写 HLA 网络时没有元数据，所以节点属性里没有按分组列的汇总。要在装配时补，必须用源里的免疫数据重算网络，但 `assemble` 不读源和免疫数据。默认处理：页面照常显示网络，没有分组汇总。若 HLA 页确实要它，办法是让 `ingest` 知道配方的分组列（改了分组就重跑 `ingest`），或者把免疫数据也存进缓存供 `assemble` 重算；两者都比现在重，等 HLA 页的实际需要出来再定。
2. **`spatial.images`、`transform`、`point`、`roi`**：X-03 起 `spatial.images` 里有 `file` 的条目由 `cnxAssemble(pictures = )` 应用（见规格 6.6.8）；`align`、没有 `file` 的条目、`transform`、`point`、`roi` 仍未应用，记在 `left_out`，与 B-13、空间页的图片对齐一起定。2026-12-13：TIFF 类条目、`channels`、`region`、`registration`、`url` 随 VIV-05、VIV-06 做。


## Q-010 免疫组库、HLA、Trekker、附加材料的样本数值参考（2026-12-12，X-04；2026-12-13 FP-09 更新）

X-04 要每类内容至少一个样本数据集与数值参考一致。原来只有轨迹做到了（`fixture-trajectory`）；其余几类只有夹具单元测试。

**现状（FP-09）**：免疫组库、HLA、Trekker、附加表和图片、带多张图片的空间 section 各有至少一套数据，经 `buildCerebro()` 导出到 `large-examples\cnx-content\<名>.cnx`，通过 `validateCerebro(path, "full")`，并与从旧实现读出的数字（`tests/reference/content/<名>.json`）一致：`complete-viewer`、`pbmc-tcr-bcr`、`hla-dextramer`、`trekker-demo`、`trekker-4-tissues`、`visium-breast-crop`、`xenium-mouse-brain`。输入在 `content-inputs\`，生成脚本在 `tools/reference/content_*.R`、`capture_content.R`，说明在 `docs/rebuild/datasets.md`“专科内容的验收数据”。检查在 `tests/testthat/test-content-data.R`。

**仍然没有的**：

- `tcell` 的免疫表：`builder/tcr.rds` 的 `Cell_Name`（`LUNG.NTH13-1010`）与 h5ad 的细胞名一个都对不上（168,901 行里 0 个），免疫表只在旧 `.crb` 旁的 `cerebro_tcell_zheng.immune.qs2`（187 个样本、168,900 行）。已把它转成 `content-inputs\tcell-immune\immune.rds`（`attachments.immune` 的格式），但带免疫的 `tcell` 要重跑 h5ad 构建（约 26 分钟），没做，`cnx\tcell.cnx` 仍没有免疫页。
- `ren` 的 TCR/BCR 来自 tsv，引擎只收 `.rds`（61 GB 的 h5ad 也没有走过）。
- HLA 声明没有进配方：旧演示 `.crb` 声明了 `receptor_key = "v_gene+cdr3"`、`tcr_selection = "antigen-selected"`、`lineage_column = "cell_type"`，引擎读不到，`hla-dextramer.cnx` 写的是 `receptor_key = "cdr3"`，没有抗原选择声明和谱系列（FP-05）。
- 元数据里的免疫列（BI-I01 `metadata`）`ingest` 不读，必须另给 `immune.rds`；厂商 Seurat（Trekker 风格 SlideSeq）没有到 Trekker 页的读取路径（只认 `@misc$trekker`）。
- `spatial.images` 的 `align` 没有应用，y 向上的数据上的图可能和点镜像（未在页面里看过，需 Chrome，未测）。
- 页面级检查（免疫、HLA、Trekker、附加材料页）没有跑。

`hla-dextramer` 和 `trekker-demo` 的输入是用官方构造函数从旧 `.crb` 的值重建的 Seurat 对象，不是原始数据直接读出（原始 10x 数据约 1.6 GB，没有下载）。

**默认处理**：X-04 的“每类内容有数值参考”以这七套为准；上面“仍然没有的”几项要补，先处理 HLA 声明（FP-05）和 `align`（FP-01），带免疫的 `tcell` 等大数据重建一并做。

## Q-011 大显微图和多通道纳入 9.0 后，需要项目所有者定的几件事（2026-12-13，VIV 范围）

背景：决定 15 改判为"做"（规格第 14 节），范围见 `features/images-viv.md`（133 条）。下面是读旧分支 8.7.0、8.8.0 时碰到的取舍。第 1、4、7 条和第 9 条（验收数据）已由项目所有者决定（2026-12-13，经协调会话转达，未在聊天里直接核对）；其余仍未决，每条写了暂时按什么处理。

1. **没有 WebGL2 时（VIV-906）——已决定（2026-12-13）：保留 CPU 后备。** 决定 8 改为"WebGL2 为主，建不出 WebGL2 时用 Canvas 2D 后备"，对等原则优先。后备只实现同一个 `Renderer` 接口，慢可以，小数据集能画出来、基本交互可用即可，不为它另起渲染架构；限制（点数上限、面板数、通道数）写在规格 8.7。它不只管图像，也管 Projection 页的点（旧版无 GPU 时 Projection 页能画）。读过的旧实现：基线 `cc06cf5e8` 的 `cell_views.js` 里的 Canvas 2D 逐点路径（点多时按颜色分批 `arc`，无 GPU 时同时显示 2 个面板），以及 8.8.0 的图像 CPU 合成。任务：`todo.md` 的 FP-11。
2. **轮廓也放在 Spatial 页（VIV-406）——未决**：旧版只在 Linked views 里画；9.0 两页共用渲染模块，所以两页都有。这让 Q-003 第 1 条里"细胞边界页面入口"转为"做"，分子点仍待确认。
3. **CosMx Lung13 图文件夹名（VIV-1104）——未决**：旧说明写 `CellComposite`，本机压缩包里是 `CellOverlay`（`CellOverlay_F0xx.jpg`），不知是两个版本的包还是笔误。验收数据任务（VIV-20）会核对，以实际包为准。
4. **图文件拷进数据集——已决定（2026-12-13）：拷贝，保持自包含。** 拷贝和 MD5 **流式**做（固定缓冲，不把整个图读进内存），构建报告（`build.json`）写明图占的字节数和多出的时间。配方里留一个"只记路径"选项（`spatial.images[].link`，默认关），9.0 不做界面；开了之后清单记路径，数据集不自包含，Viewer 只读 App 的 `linked_image_dirs` 之下的路径。**需要所有者确认的实现细节**：所有者说"放在 `package` 步骤里"，但 `package` 只是把 `assemble` 的结果硬链接进 App（规格 6.7.1），而清单里要有图的 MD5、指纹也由清单定，所以图必须在 `assemble` 之前拷完。我改成：新增缓存步骤 `images`（规格 6.6），键是文件身份，`assemble` 同卷时硬链接、跨卷时拷贝；这样只改名、改颜色时不重拷，也不在 `package` 里改指纹。流式和报告的要求照做。若所有者一定要在 `package` 里拷，则带大图的数据集要在 `package` 里才定指纹，要改 E-23 和 `assemble` 的产物，我不建议。"只记路径"的 `linked_image_dirs` 名单是我加的（防止清单指到任意文件），默认空。
5. **远程图像的主机名单（决定 28）——未决**：暂定名单是 App 级选项，默认空，写进 `config.json`，`launchCerebro(remote_image_hosts = )` 可覆盖；旧版是 `createShinyApp()`/`launchCerebro()` 的参数。数据集清单里只记网址，所以远程图像的数据集不能离线分发。
6. **瓦片走 R 的路由，不切成静态文件（决定 27）——未决**：这是为了不转格式、不丢像素；代价是 R 主线程要处理瓦片请求。改判条件写在决定 27 里（另一会话的统计页响应慢于空闲时 +10% 就改成构建时切瓦片）。
7. **Builder 先做最小形态——已决定（2026-12-13）。** 与旧 Builder 对等（挂单个本机 TIFF），再加通道和 Z/T 轴的自动识别并显示。9.0 的 Builder 里不做：通道改名、颜色、对比度预设、配准输入、区域归属、自动朝向存预设、文件夹/Zarr/多文件/网址的添加界面，以及远程图像的任何界面。这些已记入 `docs/backlog.md` 的 B7，并写进 `todo.md` FP-10 的对等例外清单（标明所有者已认可）。对应能力在配方 `spatial.images` 和 R 接口里全部保留，所以旧功能没有丢（旧 Builder 本来也不收这些，只有 R 函数收）。远程图像的 Viewer 端读取、允许的主机名单、后台读取照常做（G 组）。**请所有者确认**：旧版远程图像的入口只有 R 接口（`spatial_images=`、`cerebro_options`），9.0 里对应入口是配方的 `spatial.images[].url` 和导出函数，没有 Builder 界面，这样是否算对等。
8. **自动朝向的落点（VIV-3xx）——未决**：旧版在浏览器里首次显示时猜；9.0 同样在浏览器里算（纯函数，放 `derive`）。Builder 不做存预设的界面（见第 7 条），所以数据集里的朝向预设只能由配方 `presets` 或 R 接口给。
9. **验收数据的获取——已决定（2026-12-13）。** 先用本机已有的数据（xenium-prime、cosmx 等）和按官方读取路径构造的小图，覆盖尽量多的功能；确实缺的，下载前逐个把文件名、来源、大小告诉所有者，等明确同意才下载，优先找更小的替代数据；磁盘紧张，同意后下载到 `C:\Users\wangx\Projects\data\large-examples\` 下，并写进 `datasets.md`。任何人和任何任务都不得自己下载。写进 `features/images-viv.md` 的 L 组和 VIV-20、VIV-21。

## Q-012 闸门 B 遗留的三个测试失败（2026-12-13，GB-06）

三个失败在 GB-01 之前就有、与 GB 的改动无关，闸门 B 第二次评审时所有者决定各记一条并排任务（`todo.md` 的 GB-07）：

1. `tests/testthat/test-eng-recipe.R:235`：schema 里的键 `receptor_key` 命中"禁止词"检查。要决定：改键名，还是给这个检查写一条有理由的例外。
2. `tests/testthat/test-eng-progress.R:225、253`：断言"换一个快任务 5 秒内跑完"，负载下实测 7.0 到 9.7 秒（测的是合成步骤的 mirai 工作进程启动）。空闲机器上没有重跑：先在空闲机器上确认，不过再放宽界限，并写明根据。
3. `datasets.e2e`"system dialog"：断言最多 2 个任务同时 running，实得 1（`parallel: 1`）。在 `rebuild/main` 上同样失败。要判断是测试假设过时（默认工作进程数）还是缺陷。

## Q-013 level 的改名（B-11，2026-12-13，待所有者定）

B-11 的产物里有"level 的改名和排序"。排序已做（`meta.level_order`，BI-M15）；改名没做，因为下面几件事要所有者定：

1. **要不要做。** 规格 6.5 与 `cnx-format.md` 说配方不记 level；旧 Builder 没有这个功能；做了就是新功能，不是对等。引擎这头已经有：`cnxAssemble(levels=)` 能改名，也能把几个旧 level 并成一个。
2. **改名后按 level 文本做键的表怎么办。** 标记基因表、最常表达基因表、通路表（以及导入的标记表，`BI-K13` 等检查的是原文里的 level 名）都按 level 文本为键，由 `analysis:*` 步骤在改名前算出；这些步骤的键只看 `meta.main_group`、`meta.groups`，不看 level 名。可选：（a）装配时把这些表里的 level 名也按映射改写（要在 `assemble` 里读并重写这些表，现在它不读）；（b）改名时让这些步骤重算（键要加 `meta.level_names`，代价是分析重跑，与"每种修改只触发 `assemble`"冲突）；（c）只在没开分析时允许改名。
3. **改名的配方形状**：`meta.level_names = {列: {旧名: 新名}}`（列名是改名前的），与 `meta.colors` 并列；颜色键用旧名还是新名要定（`cnxAssemble()` 的 `colors` 按装配前的片段名算）。是否允许把两个 level 改成同一个名字（即合并）：引擎支持，但会让该列的统计重算，页面要说清楚。
4. **缺失值 level（`N/A`）不能改名**（`cnxAssemble()` 已拒绝），页面上它本来就不可编辑。

**默认处理**：不做，直到 1 和 2 有答案。

## Q-015 导入的附加输入（B-14、B-16，2026-12-14，待所有者定）

B-14（轨迹、免疫、HLA、Trekker）和 B-16（附加材料）做完后留下的七件事。每条写了现在按什么处理；这些都是待所有者定，没有一条改了规格。

1. **Trekker 的外部图像放 `config.json` 还是配方。** **默认处理**：没做，也没有界面；Trekker 面板只显示源里有的、`ingest` 没能读的（`left_out`），可整体开关（`content.exclude` 的 `trekker`）。
2. **默认轨迹（BI-T02）——已实现，待确认。** 协调会话的意见是让装配按 `trajectories.default` 排序。**默认处理**：`assemble` 把默认的那条写在最前面（清单里没有"默认"的位置，Viewer 打开第一条）；其余保持原来的顺序；默认的那条被 `trajectories.exclude` 排除时步骤以 `eng_bad_recipe` 失败，整体排除轨迹时不查。`cnxAssemble(select = list(trajectories = ))` 的顺序现在就是写入的顺序。规格 6.6.8 的表里"`trajectories.default` 在 `left_out` 记一条"那一行因此过时，未改（规格不由 B-14 改）。
3. **免疫和 HLA 附件在配方里没有列对应、样本对应的字段。** 配方 schema 是封闭的，`attachments.immune`、`attachments.hla` 只有文件。**默认处理**：免疫附件是 `.rds` 文件，里面是每个样本一张表的命名列表，按固定的列名读；内容不合格时 `attach` 以 `eng_bad_attachment` 失败，写明文件名和原因；页面显示附件读出的样本；HLA 的谱系列、受体键等声明走 `content.hla`。要不要给附件加列对应、样本对应的字段，要所有者定，加了要改 schema 和 `attach`。
4. **`ingest` 读不了 `metadata`、`legacy_bcr`、`legacy_tcr` 这几种免疫来源（Q-010）。** **默认处理**：面板只给"源自带"和"附加文件"两种，不列读不了的来源；源里单独的 TCR、BCR 表 `ingest` 在 `left_out` 里说"请附加"，页面原样显示。
5. **`attachments.images` 与 `spatial.images` 重复（Q-007）。** **默认处理**：不做界面，也不起作用；图像走 `spatial.images`（B-13）。
6. **浏览器上传附加文件没做。** 要给上传接口加数据集和用途，并把 `sources/` 下的相对路径映射成配方里的文件引用。**默认处理**：附加文件只能用系统对话框或键入的路径（在 Builder 可读的根之下）；没有本机对话框的环境只剩键入路径。
7. **标记基因导入放在 B-16，免疫库选 tab（BI-I05）属于 B-17；BI-K04 的"确认一次"改成了"认不出就拒绝"。** **默认处理**：B-15 管计算的开关和 `mode`，B-16 管 `import`；文件的水平对应由文件名、工作表名或水平列推出，推不出就拒绝并说怎么办，也可以先指定水平再加，对应写进配方后可改。
