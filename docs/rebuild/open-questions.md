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
2. **`spatial.images`、`transform`、`point`、`roi`**：X-03 起 `spatial.images` 里有 `file` 的条目由 `cnxAssemble(pictures = )` 应用（见规格 6.6.8）；`align`、没有 `file` 的条目、`transform`、`point`、`roi` 仍未应用，记在 `left_out`，与 B-13、空间页的图片对齐一起定（B-13a 的决定见 Q-014）。2026-12-13：TIFF 类条目、`channels`、`region`、`registration`、`url` 随 VIV-05、VIV-06 做。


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

2026-12-17 更新。下文保留最初问题。实施选择与所有者决定分别记在 [逐项核对](viv-checklist.md) 和规格末尾 Q-011。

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

## Q-014 空间配方与清单的缺口：B-13a 的决定（2026-12-13，待所有者确认）

B-13（空间）拆分时查到 13 个规格缺口（`todo.md` 的 B-13a 条目）。所有者的标准指示是"问题自己决定"：对标"所有者"的几条（1 至 5、7、11），B-13a 先读旧代码的实际行为，按对等原则（旧版用户可见的行为都要有，确实要舍弃的列出来）定了结论，已写进规格（4.8、4.8.2、6.5.1、6.5.2、6.6.8、6.11、6.12.1）、`recipe.schema.json` 和 `features/builder-input.md` 2.6，全部**待确认**。下面逐项写结论、依据（旧代码的位置）、被舍弃或改变的东西、推翻要花多少。公式、字段名、默认值以规格 4.8.2 和 6.5.1 为准，这里不重抄。

旧代码里读过的：旧 Builder `inst/builder/extras.R`（`builder_alignment_*`、`builder_alignment_viewer_setting`）、`inst/builder/spatial_alignment_server.R`、`inst/builder/www/builder-spatial-canvas.js`、`inst/builder/spatial.R`；`R/spatial_coordinate_transform.R`、`R/spatial_image_manifest.R`；旧 Viewer `inst/viewer/www/background-model.js`、`inst/viewer/utility_functions.R`；新 Viewer `srcts/src/pages/spatial/data.ts` 的 `imageMatrix`、`views.ts` 的 `imagesForRoi`、`srcts/src/state/camera.ts`。

**1. `align` 到 `affine` 的公式（要所有者看）**
- 结论：取 Viewer `imageMatrix` 的公式：绕图片中点，先缩放和翻转、再旋转、最后平移（规格 4.8.2，附六个数的展开和数值例子）。旧 Builder 画布的顺序是同一个（`drawImage`：平移到中心、旋转、翻转、缩放），旧 `builder_alignment_viewer_setting` 的注释写的也是"绕自己的中心旋转，再平移 `(dx, dy)`"，所以结构相同，只有下面几点不同。
- `scale` 改为 `scale_x`、`scale_y`：Viewer 页（SPT-023）有 X、Y 分开的缩放，"复制为预设"要能放进配方；旧的单个 `scale` 是两者相等的特例。
- `dx`、`dy` 是实数，不取整：旧版取整是它的滑块步长（`round(parameters$dx)`），不是想要的行为；`units` 范围下坐标单位可以小于 1，取整会让对齐粗得没法用，也让下面第 3 条的换算不精确。
- 图片不透明度 `opacity` 默认 **1**，清单图片加可省的 `opacity`（不写等于 1）。旧 Builder 的默认是 0.8，并且会导出到旧 Viewer 的初始不透明度（`builder_alignment_viewer_setting` 的 `image_opacity`），所以旧 Builder 导出的数据集图片默认半透明；新版统一一个默认（直接用写入器的数据集本来就是 1），不让"源自带的图"和"手加的图"各有各的默认。要改回 0.8：只改规格 4.8.2 的默认值和 B-13d 的一个常量。
- **方向与旧 Builder 同向（协调者 2026-12-13 定，待所有者确认）**：配方里 `align.rotation` 正值在屏幕上逆时针、`dy` 正值向上，与旧 Builder、与 `transform.rotation_degrees`（相机的朝向）同向，所以同一份配方里两个旋转方向一致。Viewer 已有的 `imageMatrix` **一行不改**：它在 y 向下的坐标里 `rotation` 为正顺时针、`dy` 为正向下，配方值经规格 4.8.2 的"符号换算"传给它（`rotation` 取负、`dy` 取负，其余不变），换算只在 B-13b 的一个函数里。起初（B-13a 第一稿）定的是直接用 `imageMatrix` 的方向，被协调者改成现在这样；要退回去，只改 4.8.2 的换算表、数值例子和 `test-eng-recipe.R` 里的参考实现。

**2. `transform[section].scale`：取消（要所有者看）**
- 依据：旧 Builder 的界面里没有点缩放的控件（`spatial_alignment_server.R` 里只有 `enhance-coordinate_rotation`，`restore_coordinate_controls` 只设旋转，ROI 的 `scale` 写死为 1）；`scale` 只存在于内部的 `.spx_coordinate_transform_spec_normalize`。清单 `presets` 和 Viewer 也没有对应。
- 被舍弃：点绕支点缩放（无界面，只能由 R 内部调用）。进 FP-10 候选清单（第 6 条）。

**3. `transform.rotation_degrees` 的语义（要所有者看）**
- 旧版实际行为：转的是**点**，绕 section 点外框的中心（`pivot_method = "bounds_center"`），图不动（画布注释"the image is fixed in the plane"）；导出时烧进坐标（`.spx_apply_coordinate_transform`），旧 Viewer 的 `spatial_plot_rotation` 同样"只转细胞，图靠自己的 `rotation`"。ROI 的旋转在旧 Viewer 显示时做，绕该 ROI 点外框中心（`rotateSpatialCoordinatesByRoi`），图也不动。
- 结论：配方 `transform[section]` 是**视图的初始朝向**：`rotation_degrees`、`flip_x`、`flip_y`，写进清单 `presets` 同名三项（4.8），**点和图一起转**，不改坐标。支点和方向与旧版一致（外框中心；ROI 用该 ROI 的细胞外框中心；正值逆时针，同旧 `counterclockwise_degrees`）。`flip_x`、`flip_y` 是清单 `presets` 已有的，配方补上（零成本，R 接口用得到）。
- 被舍弃：**"只转点、图不动"作为单独的一个控件**。它的效果用两个量合成能得到，能力没丢：点相对图转 θ（逆时针）= `transform.rotation_degrees += θ`、`align.rotation -= θ`（图再顺时针转回去）、`(dx, dy) += (Δx, -Δy)`，其中 `(Δx, Δy) = R(t = θ) · (m - c) - (m - c)`（`c` 是 section 外框中心，`m` 是图片中点，坐标 y 向下，`R(t)` 是 4.8.2 的矩阵，这里 `t` 直接取 θ 的弧度，因为 `align.rotation = -θ` 时 `t = θ`；`-Δy` 是因为配方的 `dy` 向上为正）。数值例子：`c = (500, 300)`，`m = (100, 100)`，θ = 30°：`align.rotation` 减 30，`(dx, dy)` 增加 `(153.59, 173.21)`。这就是为什么 `dx`、`dy` 不能取整。进 FP-10 候选清单（第 7 条）；所有者不认可时，B-13j、B-13k 里做一个"只转点"的按钮写这三个量，**不用改格式**。

**4. 点大小、点不透明度、ROI（要所有者看；改格式）**
- 结论：清单 `presets` 加 `point_size`（1 至 20）、`point_opacity`（0.1 至 1），单位和范围同 `defaults.point_size`、`defaults.point_opacity`（不是数据坐标）；另加 `rois: {<ROI 列的取值>: {rotation_degrees, point_size, point_opacity}}`（4.8）。配方：`point: {section: {point_size, point_opacity}}`、`roi: {section: {取值: {rotation_degrees, point_size, point_opacity}}}`（6.5.1）。这些进 `presets` 的优先级：作者预设 > `defaults` > 页面默认，用户在页面里改了仍覆盖，"重置"回预设（SPT-019；B-13c 实现）。
- 旧 `roi: {section: [{rect, ...}]}` 取消：基线的 ROI 是 ROI 列的**取值**（`spatial_roi_settings[[section]][[roi]]`），图也属于某个取值（`roi_field`、`roi_value`）；矩形是旧 schema 的猜测，基线没有。图属于哪个 ROI 用配方 `images[].region`（B-13a 先加进 schema，VIV-06 沿用同名键，含义同 4.8.1 的 `region`）；`rgb` 图由装配按该取值的细胞算清单图片的 `roi` 外框，Viewer 的 `imagesForRoi` 本来就按外框盖住 ROI 中点来选图，不用改。已知局限：两个 ROI 的外框互相盖住对方的中点时，两个面板都会看到这张图。
- 被舍弃：点不透明度 0 至 0.1 的区间（Viewer 控件的下限是 0.1，预设不能超出控件）；旧 Builder 界面的初值 0.85、4 不再无条件写出，没写就没有预设；ROI 矩形（旧 schema 里的，基线没有）。

**5. section 的命名与排序：不做（要所有者看）**
- 基线没有（只能选子集）；`cnxAssemble()` 的 `rename$sections` 保留给 R 用户，配方不开口。改名要级联改 `images[].section`、`transform`、`point`、`roi` 里的引用，排序要改 Viewer 的下拉顺序，都是新能力，没有任务靠它。以后要加：`spatial.names` 加一个可选键，`sections` 的数组顺序变得有意义，无迁移。B-13k 因此不做命名和排序（已改 `todo.md`）。
- `features/builder-input.md` BI-P01 写的"排除列表"和规格 6.5.1 写的"带入的子集"二者写反了，以装配（`select$sections`，子集）为准，BI-P01 已改。`sections` 数组里的顺序没有意义，输出是源里的顺序。

**6. 源自带的图片：只改对齐，不加隐藏键**
- 配方 `images` 里 `file` 为 `null`、`label` 是源自带那张图的名字的条目，只能带 `align`（`range` 对它没有意义，B-13f 的 BI-P14 拒绝）。旧 Builder 的"Remove image"也只对上传的图有效，所以对等。装配新增 `pictures_source`（6.6.8）。

**7. "一张图套用到所有 section"（BI-P05）：展开成每个 section 一条（要所有者看）**
- Builder 展开：`file` 相同，`range`、`align` 各 section 各自记，配方不加共享键。59 个 section 时配方里有 59 条，每条一个 `file` 对象（路径与身份）加 `range`、`align`，按每条约 250 字节估，约 15 KB（估算，未量），配方的写盘与键的计算不受影响；图片文件只读一次（身份相同、按身份缓存）。理由：配方是唯一真相，共享键要引入"哪些 section 共享"的第二份状态，且旧版的缺陷正是共享时把范围也共享了（BI-P05 的备注）。

**8. PNG、JPEG 的检查放在哪个进程**
- 头部的事实（宽、高、字节数、类型、文件尾标记）在主进程里只读文件头和尾；完整解码（不超过 32 兆像素时）放工作进程，结果按文件身份缓存在工作区里（不写盘，不拷文件）。事实的形状见 6.12.1 的 `datasets[].pictures`。
- `rgb` 图的金字塔（解码、减半、缩小各层）仍在 `assemble` 的 `cnxAssemble(pictures = )` 里，**`images` 缓存步骤只管 `tiled`**，不扩到 `rgb`：减半后第 0 层长边不超过 8,192，图小；预览数据集用同一个函数，在工作进程里做。触发条件：B-13g 测一张 100 MB 的 PNG 在 `assemble` 和预览里的耗时，超过 10 秒就把 `rgb` 放进 `images` 步骤（键仍是文件身份，`assemble` 硬链接各层）。VIV 组不用为此改 VIV-06。

**9. 大于 8,192 像素的图**：预览数据集用与装配同一个函数、同一个减半，所以预览的第 0 层就是最终 Viewer 看到的那一层；`preview.pictures` 里带减半次数，B-13g 和 B-13l 用它核对。

**10. 预览数据集的键**：`ingest` 的键加各图的文件身份、`section`、`label`、`range`；不含 `align`、`transform`、`point`、`roi`、`sections`、`sample_column`、`roi_column`（6.11）。改这些由浏览器里的草稿覆盖，不重做预览数据集。

**11. `range` 的默认（要所有者看）**
- 新增 `range.mode = "fit"` 并作默认（配方没写 `range` 就是 `fit`）：等比缩放、居中、一个方向铺满点的外框，即旧 Builder 的默认（`builder_alignment_fit_bounds`）。不算成 `align` 的数：那样每张图都带一组 `dx`、`dy`、`scale_x`、`scale_y`，用户一点 Reset 就丢了"适配"的含义，也让 `align` 里的缩放不再是"相对默认的倍数"。`cell_box` 保留，仍是两个方向各自铺满，只是不再默认。`cnxAssemble(pictures = )` 的默认也改成 `fit`（B-13d，现有测试都写明了 `range`）。

**12. `sample_column`、`roi_column`：加进配方**
- 查到的：`ingest` 从不调用 `w$set_spatial()`，所以 Builder 构建的数据集清单里 `spatial.sample_column`、`spatial.roi_column` 总是 `null`，Viewer（`scope.ts` 只读清单里的声明）因此看不到 Sample、ROI 选择；旧 Viewer 是靠固定列名猜的（SPT-007、008）。
- 结论：配方加 `d.spatial.sample_column`、`d.spatial.roi_column`（元数据的分类列名）。默认由 6.5.2 的规则算（旧 Viewer 的猜法搬到 Builder：Sample 取 `sample`、`sample_id`、`orig.ident`，ROI 取 `sample_roi`、`roi`、`roi_id`、`region_of_interest`，不分大小写，取第一个存在且没被排除的分类列）；写了就按写的，用户可以改成别的列（例如 CosMx 的视野列）。只影响 `assemble` 和 `package`。不提供"明确不要"的取值：不想要就排除那一列。这是对旧 Viewer 行为的修复，不是新能力。

**13. y 向上的数据上图与点是否镜像**：2026-12-14 所有者授权选择，采用片段记录源方向、装配时自动换算（规格 4.8.2）。Builder 和脚本共用，页面像素核对在 B-13l。
- **B-13d 的初始对照（2026-12-14，改动前。现已采用下列方案 b，方向只写进暂存片段）**：会镜像。`xenium-mouse-brain`（2,000 个细胞，DAPI 图 1,400×909）按 4.8.2 的公式放置，四种朝向下取细胞在图上的位置，比较"每格细胞数"和"该格亮度"的相关（40×26 格）：`fit` 不翻转 -0.12、翻 x -0.29、翻 y 0.46、两个都翻 0.12；`cell_box` 依次 -0.11、-0.30、0.52、0.13。写入器对 y 向上的源把 y 取反，图是 y 向下的，所以不加 `align.flip_y` 时图与点上下镜像，加了才对得上。`test-eng-assemble-spatial.R` 的最后一个测试固定这个结论。装配没有自动补 `flip_y`。选项：(a) Builder 给 y 向上的 section 加图时默认写 `flip_y = true`；(b) 写入器记下 section 的 y 方向、装配据此翻转；(c) 不处理，由作者用 `flip_y`。(a) 与旧 Builder 行为的关系、(b) 要改清单，都没有评估；页面上的像素核对在 B-13l。

**被舍弃或改变的东西（FP-10 候选，需要所有者认可才算例外）**

| 旧版有 | 9.0 | 说明 |
|---|---|---|
| 点绕支点缩放（`transform.scale`） | 取消 | 旧 Builder 界面里没有控件，只有内部接口（第 2 条） |
| "只转点、图不动"的单独控件 | 由 `transform` 加 `align` 合成，没有单独的键 | 公式见第 3 条；不认可时 B-13j、B-13k 做一个按钮，不改格式 |
| 图片不透明度默认 0.8 | 默认 1 | 默认值，不是功能（第 1 条） |
| `dx`、`dy` 取整 | 实数 | 旧滑块的步长（第 1 条） |
| 点不透明度可到 0 | 下限 0.1 | 控件范围（第 4 条） |
| ROI 矩形（旧 schema） | 取消 | 基线的 ROI 是取值（第 4 条） |

**没做、以后要加的**：section 命名与排序（第 5 条）；`range` 之外的 `base_affine` 来源（VIV-06）；"隐藏源自带图片"（第 6 条）。

## Q-015 导入的附加输入（B-14、B-16，2026-12-14，待所有者定）

B-14（轨迹、免疫、HLA、Trekker）和 B-16（附加材料）做完后留下的七件事。每条写了现在按什么处理；这些都是待所有者定，没有一条改了规格。

1. **Trekker 的外部图像放 `config.json` 还是配方。** **默认处理**：没做，也没有界面；Trekker 面板只显示源里有的、`ingest` 没能读的（`left_out`），可整体开关（`content.exclude` 的 `trekker`）。
2. **默认轨迹（BI-T02）——已实现，待确认。** 协调会话的意见是让装配按 `trajectories.default` 排序。**默认处理**：`assemble` 把默认的那条写在最前面（清单里没有"默认"的位置，Viewer 打开第一条）；其余保持原来的顺序；默认的那条被 `trajectories.exclude` 排除时步骤以 `eng_bad_recipe` 失败，整体排除轨迹时不查。`cnxAssemble(select = list(trajectories = ))` 的顺序现在就是写入的顺序。规格 6.6.8 的表里"`trajectories.default` 在 `left_out` 记一条"那一行因此过时，未改（规格不由 B-14 改）。
3. **免疫和 HLA 附件在配方里没有列对应、样本对应的字段。** 配方 schema 是封闭的，`attachments.immune`、`attachments.hla` 只有文件。**默认处理**：免疫附件是 `.rds` 文件，里面是每个样本一张表的命名列表，按固定的列名读；内容不合格时 `attach` 以 `eng_bad_attachment` 失败，写明文件名和原因；页面显示附件读出的样本；HLA 的谱系列、受体键等声明走 `content.hla`。要不要给附件加列对应、样本对应的字段，要所有者定，加了要改 schema 和 `attach`。
4. **`ingest` 读不了 `metadata`、`legacy_bcr`、`legacy_tcr` 这几种免疫来源（Q-010）。** **默认处理**：面板只给"源自带"和"附加文件"两种，不列读不了的来源；源里单独的 TCR、BCR 表 `ingest` 在 `left_out` 里说"请附加"，页面原样显示。
5. **`attachments.images` 与 `spatial.images` 重复（Q-007）。** **默认处理**：不做界面，也不起作用；图像走 `spatial.images`（B-13）。
6. **浏览器上传附加文件没做。** 要给上传接口加数据集和用途，并把 `sources/` 下的相对路径映射成配方里的文件引用。**默认处理**：附加文件只能用系统对话框或键入的路径（在 Builder 可读的根之下）；没有本机对话框的环境只剩键入路径。
7. **标记基因导入放在 B-16，免疫库选 tab（BI-I05）属于 B-17；BI-K04 的"确认一次"改成了"认不出就拒绝"。** **默认处理**：B-15 管计算的开关和 `mode`，B-16 管 `import`；文件的水平对应由文件名、工作表名或水平列推出，推不出就拒绝并说怎么办，也可以先指定水平再加，对应写进配方后可改。

## Q-016 瓦片渲染（VIV-13）开工前要定的五件事（2026-12-14，VIV-13a，全部按建议先做，待所有者确认）

背景：VIV-13 拆分时查出 14 个规格缺口（`todo.md` 里 VIV-13 条目）；其中第 1 至 5 条要所有者定。13a 到 13j 先按下面的建议做，所有者改判时只改标出的位置。数字常量在 `srcts/src/render/tiletypes.ts`，约定写在 `contracts.md` 的"瓦片层（VIV-13）"一节。

1. **图范围内的不透明度（13d、13i）——待确认，暂按建议。** 图范围内每个像素不透明（各通道色之和，黑底），整张图的 `opacity` 作用于合成结果，再与面板背景按 alpha 合成；`opacity` 小于 1 时先合成到面板大小的离屏纹理再画回。影响截图和 PNG 的底色。参考实现（`srcts/test/helpers/tile-reference.ts`）已照此写。改判（例如黑色当透明，或不透明度只作用于最亮通道）只改参考实现和 13d、13h、13i 里的合成那一步。需要先对照 VIV-24 里 8.8.0 的样子。
2. **色带表（13a）——待确认，暂按建议。** 九种色带（viridis、magma、inferno、plasma、hot、jet、bone、copper、greys）取 8.8.0 的 `COLORMAP_STOPS` 和 `colormapColor`，值先量化到 0 至 255（`floor(v 255 + 0.5)`）再查 256 级表。`RAMPS.greys`（浅到深）与这里的 `greys`（黑到白）方向相反，两者不共用。五个 t 值（0、0.25、0.5、0.75、1）与 8.8.0 逐个相差不超过 1 的测试在 `srcts/test/colormaps.test.ts`，参考值在 `srcts/test/fixtures/colormaps-8.8.0.json`。要写进规格 8.4 或 4.8.1，数值参考交 VIV-22。有色带时低于窗口下端的样本取色带的第一个颜色（不是黑），与 8.8.0 一致。
3. **取样与选层规则（13b、13d）——待确认，暂按建议。** 放大时取最近邻（整数纹理不能线性滤波，与 8.8.0 相同）；选"层像素在屏幕上不大于一个设备像素"的最粗层，含剪切时取仿射的较大奇异值，找不到就用第 0 层；每次要画的瓦片超过 256 个则改用更粗的层。
4. **设备像素比（13b）——待确认，暂按建议。** 选层用设备像素（高分屏更清楚）；代价是 DPR 为 2 时瓦片数最多变 4 倍。VIV-24、VIV-25 要在同一 DPR 下比。
5. **最粗层不淘汰与 256 MB 预算的矛盾（13c）——待确认，暂按建议。** 最粗层的瓦片只在其字节数不超过预算一半（128 MB）时常驻，超过则与普通瓦片一样按最久未用淘汰；4.8.1 里"最粗层不超过 400 块"的拒绝条件另行改成按解码后字节数，不在 13c 里改。

另：第 6 至 14 条（同时画的图的个数 4、拆分线、第四个样本、谁留 CPU 样本、逐通道请求、预取、瓦片地址、软件渲染、上下文丢失）不需要所有者先定，由各自的 13x 项按建议做并在项里记录。

## Q-017 App 里数据集的目录名与"标签可以重复"（A-01，2026-12-14，待所有者定）

**冲突**：SHL-301 说数据集菜单的显示标签可以重复、名字（标识）不能；第 6.7.1 节说 App 里的数据集放在 `datasets/<文件名>.cnx/`，文件名是显示名去掉 Windows 不许的字符，忽略大小写后重名是错（`eng_bad_recipe`）。所以两个数据集显示名相同的配方现在在 `package` 步骤（也在 `createShinyApp()`）被拒绝。

**协调会话的想法**：目录名改用唯一的内部 id（`d01.cnx`），显示名仍可重复。**没有这样做**，因为它不是 `createShinyApp()` 一处的改动：

- 目录名由 `eng_package_names()` 定，`buildCerebro()`、`createShinyApp()`、`eng_validate_app()`、`config.json` 的 `path` 都用它；Builder 生成的 App 与 `createShinyApp()` 的 App 必须同一布局（A-01 的验收），所以得一起改。
- 配方检查（S08：数据集名字为空或重名）和 Builder 的数据集名字输入框现在都把名字当作唯一的；放开重名要同时改这两处和它们的测试。
- 第 6.7.1 节"数据集的文件名是显示名……"那一段、`apps` 里看得见的路径（用户在文件管理器里看到 `datasets/Mouse brain.cnx` 还是 `datasets/d01.cnx`）都要改；已发布的 App 的重建（`eng_publish` 按文件夹整体替换）不受影响。
- 目录用 id 之后，用户从 App 文件夹里认不出哪个是哪个数据集（现在文件夹名就是显示名）。

**默认处理（现状）**：显示名要唯一，重名报错 `eng_bad_recipe`（`createShinyApp()` 报 `eng_bad_app`，说明是哪个名字）。`config.json` 里数据集的 `id`（`d01`……）已经是唯一的稳定标识，Viewer 用它；Viewer 的配置检查（`vapp_check_config`）不要求显示名唯一；两个同名数据集在菜单里怎么显示没有测过。

**要所有者定**：A. 保持现状，把 SHL-301 的"标签可以重复"改成"在 App 里不可以重复"；B. 目录改用 id，放开重名（上面四处一起改，估计 M 级；可以拆成 `eng_package_names` 加配方检查加 Builder 输入框三个任务）。
