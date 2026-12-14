# 并排截图工具与旧版基线截图集（VP-05a）

给 VP-05b 起各页子任务用：对**同一数据、同一视口、同一状态**，旧 Viewer（冻结基线 `cc06cf5e8`，只读）和新 Viewer（当前 worktree）各开一个，进到同一页同一状态，存旧、新、左右并排三张 PNG。旧版基线截图已经拍好，页面子任务只需要拍新版，再和基线并排。

工具在 `tools/verify/vp-shots/`，截图和中间产物在 `C:\Users\wangx\Projects\catch\rebuild\vp\`（不进仓库）。

## 前提

- Windows 上跑（真实 GPU 的 Chrome，`--use-angle=d3d11`），Windows R `C:\R\R-4.6.1`（在 PATH 里）、`srcts/node_modules`（worktree 里的联接）、系统 Chrome。只拍图，不计时；机器负载大时单张会慢，但不影响可比性。
- 旧 Viewer 用基线 checkout `C:\Users\wangx\Projects\worktrees\CerebroNexus\base-cc06cf5e8`（`--old-checkout` 可改）。只读运行，工具不会写它。
- 数据在 `C:\Users\wangx\Projects\data\large-examples\`（`--data` 可改）：旧版读 `<名>\viewer\h5\*.crb`，新版读 `cnx\<名>.cnx` 或 `cnx-content\<名>.cnx`。
- `complete-viewer` 的旧 CRB 要先生成一次：`Rscript tools/verify/vp-shots/mkcrb.R`（用基线 checkout 的旧导出器，写到 `catch\rebuild\vp\work\crb\`）。其余旧 CRB 都是现成文件。
- 新版用 `--checkout`（默认是工具所在的 worktree）里的 `inst/web/dist`：改了 TS 先 `cd srcts && npm run build`。

## 用法

```
# 看矩阵：页、状态、视口、数据集
node tools/verify/vp-shots/shots.mjs --list [--pages projection,groups]

# 页面子任务的常规用法：拍新版，旧版用基线集，输出旧、新、并排三张
node tools/verify/vp-shots/shots.mjs --pages projection --states empty,selection --side new --use-baseline \
     --out C:/Users/wangx/Projects/catch/rebuild/vp/<子任务>

# 旧新都重拍（基线集里没有的状态，或要确认旧版此刻的样子）
node tools/verify/vp-shots/shots.mjs --pages projection --states split --side both --out <文件夹>

# 重拍旧版基线集（写进 vp/old/）
node tools/verify/vp-shots/shots.mjs --side old --baseline [--pages ...]

# 同一张拍两遍，报告两遍之间不同的地方（找不稳定的元素）
node tools/verify/vp-shots/shots.mjs --side old --twice --states empty --out <文件夹>
```

| 参数 | 含义 |
|---|---|
| `--pages` `--states` `--viewports` | 逗号分隔，缺省为全部；视口写 `1440x900`、`390x844` |
| `--side old\|new\|both` | 拍哪一边，缺省 `both` |
| `--baseline` | 旧版图写进基线目录（`<基线目录>/<页>/<状态>-<视口>.png`），不加后缀 |
| `--use-baseline` | 旧版图从基线目录读，不起旧 Viewer |
| `--baseline-dir` | 基线目录，缺省 `catch\rebuild\vp\old` |
| `--out` | 输出目录，缺省 `catch\rebuild\vp\out` |
| `--twice` | 每张拍两遍并比较 |
| `--old-checkout` `--checkout` `--data` `--work` | 旧基线 checkout、新版 checkout、数据目录、工作目录 |

输出：`<out>/<页>/<状态>-<视口>.old.png`、`.new.png`、`.side.png`（左旧右新，顶上一条标注两边的提交号）；`<out>/index.tsv` 每张一行（成功或失败，控制台报错、跳过的步骤）。`dark` 状态只有新版（旧版没有深色主题），文件名是 `dark-1440x900.new.png`。环境变量 `VP_DEBUG=1` 打印每一步的用时和启动命令。

## 工作方式

- 每个（数据集、一边）起一个 R 服务（空闲端口，结束时连同子进程一起结束）；每张图一个全新的浏览器上下文，重新打开页面再做状态，所以状态之间互不影响。
- **等到画面不再变化**才截图：每 450 ms 截一次屏，连续三次相同，并且 Shiny 不忙（旧版另要求当前页没有可见的重算中输出；新版这条等待最多 15 s，之后只看画面。新版的表格页要几秒才出表，只看画面会拍到空框）。加载卡片、转圈、控件迟到都因此被等掉。截图时冻结动画和光标。
- 滚动页：`full` 状态把视口拉高到内容高度再拍（只用于内容不随视口高度变的页：Data info、Groups、About、Colour management）；`scroll` 状态滚到页底再拍（Projection、Gene expression、Trajectory 等，旧版图的高度跟视口走，拉高视口会把图拉得很高）。
- 选区用套索画一个矩形（按画布的比例位置，两边同一比例）；悬停、点击取"离目标最近的一个画出来的点"（从截图里找饱和色的点），所以两边落在各自画面里相近的位置。
- 数据集在两个 Viewer 里叫同一个名字（`lib/datasets.mjs` 的 `label`）。

## 加一个状态

每页一个文件 `tools/verify/vp-shots/states/<页>.mjs`，导出 `{ page, dataset, states }`；`states.<名>` 是 `{ desc, viewports?, dataset?, full?, scroll?, old?(c), new?(c) }`。`old`、`new` 是进入状态的动作（空表示页面刚打开的样子），`c.page` 是 Playwright 的页，`c.side` 是 `"old"` 或 `"new"`。公共动作在 `lib/helpers.mjs`（套索、悬停、选下拉、开 Settings/Info/Share、加基因……）。新文件要加进 `states/index.mjs` 的 `FILES`。每页必须有 `empty`；`dark` 由 `index.mjs` 自动加上。

旧版状态动作里常用的 id 在各页文件里能看到（旧 Viewer 的 Shiny 输入 id，如 `overview_projection_more_button`）。

## 每页拍哪些状态

宽 = 1440×900，窄 = 390×844。`dark` 是每页自动加的（`empty` 的深色版），只有新版（旧版没有深色主题），所以基线集里没有它。矩阵共 126 张：旧版基线 109 张（不含 17 张 `dark`），已拍 108 张（下面"没拍到的"）。

窄屏只拍有窄屏规则的页：侧栏（Projection 的 `nav`）、Data info、Projection（`empty`、`settings`）、Linked views、Gene expression、Spatial、Immune repertoire、About。

| 页 | 状态 | 视口 | 数据集 | 说明 |
|---|---|---|---|---|
| data_info | empty | 宽、窄 | visium-prostate | the page as it opens, first screen |
| data_info | full | 宽、窄 | visium-prostate | the whole page in full height |
| data_info | dark | 宽（仅新） | visium-prostate | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| projection | empty | 宽、窄 | visium-prostate | the page as it opens (umap, coloured by the first group) |
| projection | selection | 宽 | visium-prostate | a lasso round the lower right part of the plot: cohort bar, composition card |
| projection | selection-bottom | 宽 | visium-prostate | the same, scrolled to the end of the page (the boxes under the plot) |
| projection | table | 宽 | visium-prostate | selection, then the table of selected cells opened (the button Show table of the table box), scrolled to the end |
| projection | hover | 宽 | visium-prostate | the mouse over a cell: the hover card |
| projection | pinned | 宽 | visium-prostate | a cell clicked: the card stays (pinned) |
| projection | split | 宽 | visium-prostate | Split by seurat_clusters: one panel per level (the new data set groups only that column; the old Viewer also offers tissue and section) |
| projection | settings | 宽、窄 | visium-prostate | the Settings drawer open |
| projection | info | 宽 | visium-prostate | the page's Info dialog |
| projection | share | 宽 | visium-prostate | the Share dialog |
| projection | nav | 窄 | visium-prostate | narrow screen: the navigation slid in |
| projection | dark | 宽（仅新） | visium-prostate | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| linked_views | empty | 宽、窄 | visium-prostate | the page as it opens (a projection and the sections) |
| linked_views | selection | 宽 | visium-prostate | a lasso in the first panel (the others highlight the cells) |
| linked_views | enlarge | 宽 | visium-prostate | the first panel enlarged |
| linked_views | settings | 宽 | visium-prostate | the Settings drawer open |
| linked_views | info | 宽 | visium-prostate | the Info dialog |
| linked_views | share | 宽 | visium-prostate | the Share dialog |
| linked_views | dark | 宽（仅新） | visium-prostate | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| groups | empty | 宽 | pbmc-tcr-bcr | the page as it opens: composition bars |
| groups | full | 宽 | pbmc-tcr-bcr | the whole page in full height (both boxes) |
| groups | sankey | 宽 | pbmc-tcr-bcr | Plot type Sankey plot |
| groups | table | 宽 | pbmc-tcr-bcr | Show table switched on |
| groups | percent | 宽 | pbmc-tcr-bcr | Bars show: Percent of cells |
| groups | info | 宽 | pbmc-tcr-bcr | the Info dialog of the composition box |
| groups | metrics-tab | 宽 | pbmc-tcr-bcr | Expression metrics: the second tab (expressed genes), full height |
| groups | dark | 宽（仅新） | pbmc-tcr-bcr | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| marker_genes | empty | 宽 | complete-viewer | the page as it opens (the first table) |
| marker_genes | info | 宽 | complete-viewer | the Info dialog of the box |
| marker_genes | collapsed | 宽 | complete-viewer | the box collapsed (the minus button of the box header) |
| marker_genes | download | 宽 | complete-viewer | the Download menu of the table open |
| marker_genes | dark | 宽（仅新） | complete-viewer | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| most_expressed_genes | empty | 宽 | complete-viewer | the page as it opens (the first table) |
| most_expressed_genes | info | 宽 | complete-viewer | the Info dialog of the box |
| most_expressed_genes | collapsed | 宽 | complete-viewer | the box collapsed (the minus button of the box header) |
| most_expressed_genes | download | 宽 | complete-viewer | the Download menu of the table open |
| most_expressed_genes | dark | 宽（仅新） | complete-viewer | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| enriched_pathways | empty | 宽 | complete-viewer | the page as it opens (the first table) |
| enriched_pathways | info | 宽 | complete-viewer | the Info dialog of the box |
| enriched_pathways | collapsed | 宽 | complete-viewer | the box collapsed (the minus button of the box header) |
| enriched_pathways | download | 宽 | complete-viewer | the Download menu of the table open |
| enriched_pathways | dark | 宽（仅新） | complete-viewer | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| extra_material | empty | 宽 | complete-viewer | the page as it opens (the first table) |
| extra_material | info | 宽 | complete-viewer | the Info dialog of the box |
| extra_material | collapsed | 宽 | complete-viewer | the box collapsed (the minus button of the box header) |
| extra_material | download | 宽 | complete-viewer | the Download menu of the table open |
| extra_material | dark | 宽（仅新） | complete-viewer | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| immune_repertoire | empty | 宽、窄 | pbmc-tcr-bcr | the page as it opens (Clonal projection) |
| immune_repertoire | tab-abundance | 宽 | pbmc-tcr-bcr | the tab Abundance |
| immune_repertoire | tab-diversity | 宽 | pbmc-tcr-bcr | the tab Diversity |
| immune_repertoire | tab-homeostasis | 宽 | pbmc-tcr-bcr | the tab Homeostasis |
| immune_repertoire | tab-isotype | 宽 | pbmc-tcr-bcr | the tab Isotype |
| immune_repertoire | tab-paired-scatter | 宽 | pbmc-tcr-bcr | the tab Paired Scatter |
| immune_repertoire | tab-clone-sharing | 宽 | pbmc-tcr-bcr | the tab Clone Sharing |
| immune_repertoire | tab-compare | 宽 | pbmc-tcr-bcr | the tab Compare |
| immune_repertoire | tab-sizedist | 宽 | pbmc-tcr-bcr | the tab SizeDist |
| immune_repertoire | selection | 宽 | pbmc-tcr-bcr | Clonal projection with a lasso round the middle |
| immune_repertoire | settings | 宽 | pbmc-tcr-bcr | the Settings drawer open |
| immune_repertoire | info | 宽 | pbmc-tcr-bcr | the Info dialog |
| immune_repertoire | share | 宽 | pbmc-tcr-bcr | the Share dialog |
| immune_repertoire | dark | 宽（仅新） | pbmc-tcr-bcr | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| trajectory | empty | 宽 | complete-viewer | the page as it opens (Monocle 2, lineage) |
| trajectory | bottom | 宽 | complete-viewer | scrolled to the end of the page (distribution, states by group, expression metrics) |
| trajectory | selection | 宽 | complete-viewer | a lasso round the middle of the plot |
| trajectory | settings | 宽 | complete-viewer | the Settings drawer open |
| trajectory | info | 宽 | complete-viewer | the Info dialog |
| trajectory | share | 宽 | complete-viewer | the Share dialog |
| trajectory | dark | 宽（仅新） | complete-viewer | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| spatial | empty | 宽、窄 | visium-prostate | two sections (Visium prostate), the page as it opens |
| spatial | multi | 宽 | visium-prostate | all sections shown as a grid |
| spatial | single | 宽 | xenium-prime | a single section (Xenium Prime, one section with a picture) |
| spatial | selection | 宽 | visium-prostate | a lasso in the first panel |
| spatial | settings | 宽 | visium-prostate | the Settings drawer open |
| spatial | info | 宽 | visium-prostate | the Info dialog |
| spatial | share | 宽 | visium-prostate | the Share dialog |
| spatial | dark | 宽（仅新） | visium-prostate | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| trekker | empty | 宽 | trekker-demo | the page as it opens (Side by side, Cell type) |
| trekker | spatial-only | 宽 | trekker-demo | View: Spatial only |
| trekker | umap-only | 宽 | trekker-demo | View: UMAP only |
| trekker | transition | 宽 | trekker-demo | View: Transition (UMAP to Spatial) |
| trekker | settings | 宽 | trekker-demo | the Settings drawer open |
| trekker | info | 宽 | trekker-demo | the Info dialog |
| trekker | insights | 宽 | trekker-demo | the Trekker insights section opened, scrolled to the end (the old page hides the section for this data set: baseline has no picture) |
| trekker | dark | 宽（仅新） | trekker-demo | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| hla_tcr_motifs | empty | 宽 | hla-dextramer | the page as it opens (Motif Network) |
| hla_tcr_motifs | tab-network-data | 宽 | hla-dextramer | the tab Network data |
| hla_tcr_motifs | tab-associations | 宽 | hla-dextramer | the tab HLA Associations |
| hla_tcr_motifs | tab-data-qc | 宽 | hla-dextramer | the tab Data & QC |
| hla_tcr_motifs | settings | 宽 | hla-dextramer | the Settings drawer open |
| hla_tcr_motifs | info | 宽 | hla-dextramer | the Info dialog |
| hla_tcr_motifs | share | 宽 | hla-dextramer | the Share dialog |
| hla_tcr_motifs | dark | 宽（仅新） | hla-dextramer | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| gene_expression | empty | 宽、窄 | visium-prostate | the page as it opens (no gene chosen) |
| gene_expression | gene | 宽 | visium-prostate | one gene (KLK3) |
| gene_expression | genes | 宽 | visium-prostate | three genes, mean expression |
| gene_expression | separate | 宽 | visium-prostate | three genes in separate panels |
| gene_expression | selection | 宽 | visium-prostate | one gene, then a lasso round the lower right part |
| gene_expression | selection-bottom | 宽 | visium-prostate | the same, scrolled to the end of the page (boxes under the plot) |
| gene_expression | settings | 宽 | visium-prostate | the Settings drawer open, one gene |
| gene_expression | info | 宽 | visium-prostate | the Info dialog |
| gene_expression | share | 宽 | visium-prostate | the Share dialog |
| gene_expression | dark | 宽（仅新） | visium-prostate | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| gene_id_conversion | empty | 宽 | visium-prostate | the page as it opens |
| gene_id_conversion | info | 宽 | visium-prostate | the Info dialog |
| gene_id_conversion | rows | 宽 | visium-prostate | three rows clicked (selected) |
| gene_id_conversion | dark | 宽（仅新） | visium-prostate | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| color_management | empty | 宽 | visium-prostate | the page as it opens (the boxes of the grouping columns) |
| color_management | full | 宽 | visium-prostate | the whole page in full height |
| color_management | info | 宽 | visium-prostate | the Info dialog |
| color_management | picker | 宽 | visium-prostate | the colour picker of the first level opened |
| color_management | dark | 宽（仅新） | visium-prostate | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |
| about | empty | 宽、窄 | visium-prostate | the page as it opens |
| about | full | 宽 | visium-prostate | the whole page in full height |
| about | dark | 宽（仅新） | visium-prostate | the page as it opens, dark theme (new Viewer only: the old one has no dark theme) |


状态里"选区"都是按画布比例位置画的套索（两边同一比例）；悬停和点击落在离目标最近的一个点上。`scroll` 和 `full` 的含义见上面"工作方式"。

## 每页用哪个数据集，两边是不是同一个文件

规则：一页一个数据集，同一页的所有状态用同一个（只有 `spatial/single` 例外，用单 section 的 `xenium-prime`）。数据集在两个 Viewer 里叫同一个名字（`lib/datasets.mjs`）。

| 页 | 数据集 | 旧版读 | 新版读 | 同一文件？ | 为什么 |
|---|---|---|---|---|---|
| Data info、Projection、Linked views、Gene expression、Spatial（`empty`、`multi` 等）、Gene ID conversion、Colour management、About | `visium-prostate` | `visium-prostate/viewer/h5/cerebro_prostate_seurat.crb` | `cnx/visium-prostate.cnx` | **同一个源对象**（`prostate_seurat.rds`），不是同一个文件 | 6,914 个细胞、2 个 section、有 H&E，是最小的空间数据；旧 CRB 由旧导出器、CNX 由 X-08 的新导出器各自从这个 Seurat 对象生成 |
| Spatial（`single`） | `xenium-prime` | `xenium-prime/viewer/h5/cerebro_xenium_prime_seurat.crb` | `cnx/xenium-prime.cnx` | 同一个源对象（`xenium_prime_seurat.rds`），不是同一个文件 | 单 section 带显微图，覆盖"一个 section"的布局 |
| Groups、Immune repertoire | `pbmc-tcr-bcr` | `inst/extdata/examples/example.crb`（基线 checkout） | `cnx-content/pbmc-tcr-bcr.cnx` | **不是同一个文件，也不完全是同一份数据** | 旧演示 `example.crb` 是旧导出器的产物，没有对应的源对象能再导一遍；新 CNX 的核心（细胞、投影、分组）来自 `pbmc_tcr_bcr.rds`（同一批的 1000 个细胞），免疫表和附加表取自 `example.crb`。TCR/BCR 数据和多个分组列只有这个数据集同时有 |
| Marker genes、Most expressed genes、Enriched pathways、Extra material、Trajectory | `complete-viewer` | `catch\rebuild\vp\work\crb\complete-viewer.crb`（`mkcrb.R` 用旧导出器 `exportFromSeurat` 从 `content-inputs/complete-viewer/complete_viewer_data.rds` 导出） | `cnx-content/complete-viewer.cnx` | **同一个源对象，不是同一个文件**；新版多了旧导出器没带的东西 | 旧 Viewer 没有这个数据的现成 CRB，用旧导出器现导（`tools/verify/vp-shots/mkcrb.R`），它只读对象里 `@misc` 的表；新 CNX 由新 Builder 从同一个 rds 加夹具里单独放的 marker 文件、附加文件和 7 张 section 图片构建，这几样旧导出器不读 |
| Trekker | `trekker-demo` | `inst/extdata/examples/demo_trekker.crb` | `cnx-content/trekker-demo.cnx` | 同一份数据，不是同一个文件 | 新 CNX 是用旧 CRB 里的值重建的（FP-09），两边的细胞、投影、坐标一致 |
| HLA & TCR Motifs | `hla-dextramer` | `inst/extdata/examples/demo_hla_tcr_dextramer.crb` | `cnx-content/hla-dextramer.cnx` | 同一份数据，不是同一个文件 | 同上：新 CNX 由旧演示 CRB 的值重建（FP-09） |

没用上的数据集（`lib/datasets.mjs` 里登记了名字，旧 CRB 没有生成，所以拍不了旧版）：`trekker-4-tissues`、`visium-breast-crop`、`xenium-mouse-brain`（要旧 CRB 的话，仿 `mkcrb.R` 用旧导出器再导）；`tcell`、`ren` 的免疫表来自 tsv，旧导出器路径没验证过，未用。

### 同一个数据集在两边能看到的页不一样

拍之前先看这一条，别把它当成页面的差异（它是数据的差异）：

- `visium-prostate`：新 CNX 只提供 Projection、Gene expression、Linked views、Spatial（加公共页 Data info、Gene ID conversion、Colour management、About）；旧版还有 Most expressed genes。分组列新 CNX 只有 `seurat_clusters`，旧版还提供 `tissue`、`section`，所以 Projection 的 `split` 用 `seurat_clusters`，Groups 页换成 `pbmc-tcr-bcr`（`visium-prostate` 的新 CNX 只有一个分组列，Groups 的组成控件被隐藏）。
- 某一边没有这页或这个控件时，工具不报失败：该边不出图，`index.tsv` 里写 `old not offered: …` / `new not offered: …`，另一边照拍。已知的：新版 Trajectory、Immune repertoire、HLA & TCR Motifs 没有 Share 按钮（`share` 状态只有旧版有图）；旧版 Trekker 对 `trekker-demo` 不显示 insights 区（`insights` 状态只有新版有图）。
- 旧 HLA 页的标签是 Motif Network、Network data、HLA Associations、Data & QC；新版是 3 个或 4 个。

## 基线集

`C:\Users\wangx\Projects\catch\rebuild\vp\old\<页>\<状态>-<视口>.png`，共 108 张（98 张宽、10 张窄，20 MB）。基线对应旧版 `cc06cf5e8`；重拍用 `--side old --baseline`。深色主题只有新版，不在这里；`--out` 里的新版图里有深色（`<页>\dark-1440x900.new.png`）。

没拍到的：`trekker/insights-1440x900`（旧版对这个数据不显示 insights 区，见上）。除此之外矩阵里每个旧版状态都有图。

新版对照图（旧、新、并排三张，含每页一张深色、窄屏的新版）：`catch\rebuild\vp\demo\`，是 `--side new --use-baseline` 的输出，只表示工具能跑通，不是验收用的图（新版会变，每个页面子任务自己再拍）。

## 不稳定的元素

对旧版把同一张图拍两遍（各自一个新浏览器上下文，各等到画面不动）再逐像素比（40 px 一格），`--side old --twice`。拍了 34 张：17 页的 `empty`（宽，有窄的也拍了窄）、Projection 的 `selection`、`hover`、`pinned`、`split`，Gene expression 的 `gene`、`genes`，Spatial 的 `multi`、`single`，Trekker 的 `transition`，Immune repertoire 的 `tab-diversity`。

结论：**27 张两遍完全相同（0 像素不同）；其余 7 张只有零星像素不同（最大 0.081 %）**，没有时间、随机色、加载提示一类整块变化（旧版的分组颜色按名字固定，不随机）。有差异的地方：

| 图 | 不同像素 | 位置 | 原因 |
|---|---:|---|---|
| projection/empty（宽、窄） | 0.002 %、0.006 % | 顶部控件条：Wide/Square 分段按钮、Share 按钮；画布列边缘 | 控件的过渡动画/边框抗锯齿，每次差一两个像素 |
| gene_expression/empty（宽） | < 0.001 % | Share 按钮 | 同上 |
| gene_expression/genes（三个基因，宽） | **0.081 %** | 基因选择框里的 chip（"+N more" 和删除叉）；第一个面板左上的标题和图例条（x 240–500，y 160–240） | 选择框里 chip 的排布在重载之间会差一两个像素；面板顶部的标题/图例条同样有亚像素抖动 |
| trajectory/empty | 0.002 % | 顶部控件条、第一块图表的上缘 | 同 projection |
| immune_repertoire/empty（宽） | < 0.001 % | 右上角 Info、Panel shape 按钮 | 同 projection |
| spatial/multi | 0.001 % | 右上角和顶部控件条、几块面板上缘 | 同 projection（再拍一遍时为 0） |

这些差异**每次拍的位置都不一样**（复拍了 4 张：projection/empty、gene_expression/genes 仍有零星差异但位置换了，spatial/multi、trajectory/empty 变成 0 像素），所以不是内容变化，是渲染抖动；对比旧新两张图时，**控件条（y 0–170）里小于 0.01 % 的零星像素差**不要当成页面差异。要判断是不是真差异，建议用 `lib/compose.mjs` 的 `diffPngs` 看是不是集中成块（> 0.1 % 或连成一片），或者直接肉眼看并排图。

稳定的页（拍两遍零像素差）：Data info、Linked views、Spatial（`empty`、`single`）、Gene ID conversion、Colour management、About、Groups、Marker genes、Most expressed genes、Enriched pathways、Extra material、Trekker、HLA & TCR Motifs。

新版没有做这个检查（"未测"）；新版同样是等到画面不动再拍，页面子任务第一次拍新版时建议用 `--side new --twice` 看一遍。

## e2e:stats 基线

`cd srcts && npm run e2e:stats` 跑 `tests/e2e/stats/` 的 7 个文件（datainfo、groups、rpages、immune、hla、misc、tasks，串行，总超时 5400 s）。数据用 `CNX_E2E_NAMES=visium-prostate,xenium-prime` 限定（缺省会把所有 CNX 都跑一遍，太久），`CNX_E2E_TMP` 指到 `catch` 下的文件夹。

基线（本 worktree 当时的 `6ed9a8811`，2026-12-14，机器负载大，约 653 s）：**46 个子测试，42 通过，4 失败**。

| 文件 | 结果 | 失败的 |
|---|---|---|
| datainfo | 3 个子测试，2 通过 1 失败 | 样本数据集 "DIN-006 the links are the visible data pages…"：期望的链接清单含 gene_expression、spatial、trekker、trajectory、immune_repertoire、hla_tcr_motifs 等，页面实际给的是 projection、linked_views、groups、marker_genes…（visium-prostate、xenium-prime 通过） |
| groups | 3/3 通过 | |
| rpages | 3 个子测试，1 通过 2 失败 | visium-prostate 和 xenium-prime 的 "every stored marker table has the rows of the old table"：`Cannot read properties of undefined (reading 'choices')`（`rpages.e2e.mjs:210`）；样本数据集通过 |
| immune | 1/1 通过 | |
| hla | 1/1 通过 | |
| misc（Extra material、Gene ID conversion、About） | 3/3 通过 | |
| tasks | 1 个失败 | ST-16 "workers: 12.84 s against 8.37 s"：时间比较，机器负载大时超线，不是功能问题 |

这是后续改动的**对照线**：之后跑出来的失败只要不超出上面这 4 个，就不是新引入的。DIN-006 和 rpages 的 `choices` 两个是已有失败，没有在这个任务里修（不在范围内）。

## 没做的

- 没拍 Login 页（旧版的登录页），也没拍欢迎/加载消息一类瞬时状态。
- 新版的不稳定元素没测。
- `trekker-4-tissues`、`visium-breast-crop`、`xenium-mouse-brain` 的旧 CRB 没有生成，这三个数据集没用上。
- 大数据集（`allen`、`eae`、`ms`、`1m` 等）没有拍：旧版开这些数据要几分钟到几十分钟，页面子任务需要时用 `--data` 以外的参数自己加状态（在 `lib/datasets.mjs` 里已经登记了名字）。


## VP-05d 散点页对照（2026-12-14）

在 WSL 浏览器中用相同夹具、相同选区，打开 Settings，把抽屉向左移动 16 个键盘步长，让右上角工具条也能看见。视口 1840 × 1080。以下相对路径以 `Projects/catch/rebuild/resume1214` 为根。改动前是集成分支 `2b8713862` 的 CNX 页面；原版 Viewer 的对照另见 VP-04 的范围。

| 页面 | 改动前 | 改动后 | 检查内容 |
| --- | --- | --- | --- |
| Trajectory | dbefore/before-trajectory.png | dshots/frame-trajectory.png | 分组选择、图例、已选细胞和表格 |
| Immune repertoire | dbefore/before-clonal.png | dshots/frame-clonal.png | 克隆读数与构成卡片、选区和设置 |
| HLA | dbefore/before-hla.png | dshots/frame-hla.png | 选区按节点计数，保留节点大小与网络筛选 |
| Trekker | dbefore/before-trekker.png | dshots/frame-trekker.png | 两个面板各自的工具、共同的选区和图例 |

改动后的截图由 `tests/e2e/specialist/harness.mjs` 的 `frameShot` 生成。设置 `CNX_T_SHOTS` 指向目标目录后运行四页测试即可。WSL 只验证行为和页面布局。

完整对照见 [VP-04 截图索引](vp04-evidence.md)。中断后可用 --datasets 加逗号分隔的数据集名续拍。每次使用单独的临时目录。
