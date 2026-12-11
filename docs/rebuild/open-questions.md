# 待决问题

需要的功能不在功能清单里、或规格没写到的细节，记在这里（规格第 12.6 节）。每条写明日期、问题、现状、谁来决定。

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

1. **细胞边界与分子点**：浏览器里有绘制代码，R 里有整理函数，导出也写数据，但 Spatial 的 R 端从不调用。规格第 4.8 节和 SP-05 把它们当作要实现的能力。现定：F-13 照写（格式和读写库保留），SP-05 的页面部分**不做**，直到所有者确认。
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
