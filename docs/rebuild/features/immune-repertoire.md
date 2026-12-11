# 免疫组库页

旧实现：`inst/viewer/immune_repertoire/`（`UI.R`、`tabs.R`、`settings.R`、`param_spec.R`、`help.R`、`help_guide.R`、`server.R`、`data.R`、`encode.R`、`compare_helpers.R`、`paired_scatter_helpers.R`、`visualizations.R`，合计约 8,400 行）。计算靠 scRepertoire（可选依赖，懒加载）加页面自己的整数编码（`encode.R`，Viewer Pack 里存 `immune` 编码）。规格：`immune/<rid>/` 加 `tables/`（4.9、4.11），任务 F-15、T-02、ST-07、ST-08、ST-09。

页面里：1 个细胞视图（Clonal UMAP，`ir_clonalUMAP_projection`）、3 个自绘统计图（`renderCerebroChart`：isotype、clonalAbundance、clonalHomeostasis）、**5 个** plotly（`renderPlotly`：pairedScatter、clonalCompare、clonalDiversity、clonalSizeDistribution、cloneSharing）、1 个静态 ggplot（`ir_plot_pairedScatter_facet`）、1 个帮助页演示图（`ir_demo_plot`）。没有 DT 表。

页面有 9 个选项卡（`tabs.R` 的 `viewerImmuneRepertoireTabs()`）：Clonal UMAP、Abundance、Diversity、Homeostasis、Isotype、Paired Scatter、Clone Sharing、Compare、SizeDist。

| ID | 能力 | 可观察的验收点 | 数据来自 | 需要 R |
|---|---|---|---|---|
| IMR-001 | 页面仅当数据集带免疫组库（TCR 或 BCR）时可见；没有时整页不出现 | 无免疫内容的数据集没有该页 | `manifest.pages` 含 `immune`；`manifest.immune` | 否 |
| IMR-002 | 选项卡集合由数据集作者在 Builder 里挑（`immune_repertoire_tabs`），默认全部 9 个；缺哪个页面就没有哪个选项卡。Compare 和 SizeDist 需要至少 2 个样本，不满足时不显示 | 作者去掉 Abundance 后该选项卡不出现；只有 1 个样本的数据集没有 Compare 和 SizeDist | `manifest.immune.tabs`；样本数 | 否 |
| IMR-003 | 默认落在 Clonal UMAP 选项卡；若作者没有选 Clonal UMAP，则落在第一个可见的选项卡 | 默认选项卡符合两种情形 | 同上 | 否 |
| IMR-004 | 每个选项卡有一句简短提示（鼠标悬停选项卡标题时显示），以及各自的帮助面板和"使用指南"（含用示例数据画的演示图） | 悬停出现提示；帮助面板非空 | 静态文案 | 否 |
| IMR-005 | 全局控件（所有统计选项卡共用）：**克隆型定义**（基因 gene / 核苷酸 nt / 氨基酸 aa / 严格 strict，默认 gene）；**链**（All chains = both，再加数据里存在的 TRA、TRB、TRG、TRD、IGH、IGK、IGL）；**分组列**（元数据里的分类列）。三者改变后图全部重画 | 四种克隆型定义、数据里有的链、各分组列都能选；没有的链不出现在选项里 | `immune/` 的克隆型编码与链；`meta/` 分类列 | 否（旧实现对非 Clonal UMAP 的 plotly 图用 R 计算，见反馈） |
| IMR-006 | 分组的"顺序"控件（Order groups）：用户可拖拽或输入组的顺序，Abundance、Diversity、Compare 等图随之排序；空 = 数据里的顺序 | 改顺序后柱/箱的先后随之改变；刷新后复位 | — | 否 |
| IMR-007 | Clonal UMAP：把克隆扩增等级盖在细胞投影上。控件：Receptor（TCR/BCR）、Projection（数据里可用的投影）、Split by（分组列，可为空）、"显示全部细胞（灰色背景）"、"显示 % 细胞"（0–100，默认 100）、点大小（默认 1）、点不透明度（默认 0.8）。首次进入页面就画（不需要点按钮） | 默认投影上可见两类点：灰色背景的无受体细胞和按扩增等级着色的有受体细胞 | `immune/` 编码；`proj/` | 否 |
| IMR-008 | 扩增等级共 5 档，固定顺序和颜色：Single（0 < X ≤ 1）`#c7dcf0`、Small（1 < X ≤ 5）`#8bb8de`、Medium（5 < X ≤ 20）`#5e9bc7`、Large（20 < X ≤ 100）`#2f6fd6`、Hyperexpanded（100 < X）`#1d4ea0`；灰色背景为"Other cells" `#D9D9D9`；图例列出实际出现的档位；点击图例项可隐藏/显示该档 | 档位边界与旧实现一致（克隆大小是在所选受体、所选克隆型定义下按"有克隆的细胞"数的）；没有任何一个细胞落入的档位不在图例里 | `immune/` 克隆大小列 | 否 |
| IMR-009 | 克隆大小的计数口径：一个细胞取它在所选受体上第一行有克隆的记录；克隆大小在这些细胞上数 | 同一数据集，换克隆型定义后各档细胞数按新定义重算，与旧实现一致 | `immune/` | 否 |
| IMR-010 | "Split by"：每个分组一个面板，面板标题为"<组名> · N cells with receptor"；前两个面板是全局视图（一个按分组列着色，一个按扩增等级着色，标题"All cells · N cells with receptor"）；面板数有上限（`viewer_split_max_panels`），超出时截断并给出提示；有细胞在该列为 NA 时提示"N cells have no value in `col` and are not drawn."；所有细胞都没值时提示并退回不分组 | 选一个有 5 个值的列得到 2+5 个面板；超出上限时出现截断提示；NA 提示的数字等于 NA 细胞数 | `meta/`、`immune/` | 否 |
| IMR-011 | Clonal UMAP 的选区：框选/套索，状态条显示"已选 N 个细胞"；选区在浏览器里完成，与 Projection 页共用同一套选择机制；选区状态条只在 Clonal UMAP 选项卡可见（若作者没选这个选项卡则不出现） | 框选后计数与选中点数一致；切到别的选项卡后状态条不显示 | `cells/`、`immune/` 的行号 | 否 |
| IMR-012 | Clonal UMAP 的外观开关：显示组标签、点描边、保持正方形，与其它散点页同名控件一致；改外观不重新向服务器要数据 | 切换这些开关没有新的数据请求 | — | 否 |
| IMR-013 | Clonal UMAP 的悬停提示只显示细胞名和扩增等级，不显示别的列 | 悬停内容 = 两项 | `immune/` | 否 |
| IMR-014 | Abundance 选项卡（自绘折线/面积图）：每个组一条线，x 为克隆丰度（对数轴），y 为"克隆数"；勾选"Scale (proportion)"后 y 改成归一化密度（面积，填充不透明度 0.5，描边黑色），默认不勾选；悬停显示 Abundance 与 Clones（或 Scaled density）；图例标题为分组列名（无分组时 "Samples"）；丰度直方图只依赖克隆型和链，改"Scale"和"Order"不重新数克隆 | 每组一条线；勾选 Scale 后曲线变密度；改克隆型定义后重新计数 | `immune/` 克隆型编码；`tables/` 的明细（可选） | 否 |
| IMR-015 | Homeostasis 选项卡（自绘堆叠条）：每个组一条柱，按克隆大小分 5 档 Rare、Small、Medium、Large、Hyperexpanded 堆叠占比；上界由"Clone size thresholds"文本框给出（5 个递增数，逗号分隔，默认 `0.0001, 0.001, 0.01, 0.1, 1`）；输入不合法（不是 5 个递增数）时回退默认 | 阈值改变后各档占比随之变化；非法输入不崩溃，按默认画 | `immune/` | 否 |
| IMR-016 | Isotype 选项卡（自绘堆叠条，**仅 BCR**）：每个组一条柱，按 9 种同种型（IGHM、IGHD、IGHG1–4、IGHA1、IGHA2、IGHE，按类别转换顺序）计各自占比，其它记为 "NA"；颜色固定；同种型只由 `CTgene` 决定，**与克隆型定义、链无关**；没有 BCR 数据时显示"No BCR isotype data available. Requires BCR data with CTgene column." | 柱段颜色和顺序固定；改克隆型定义图不变；无 BCR 时出现提示文字 | `immune/` 的 BCR 基因列（`CTgene`） | 否 |
| IMR-017 | Diversity 选项卡（plotly 箱线加抖动点）：度量 12 选 1（shannon 默认、inv.simpson、gini.simpson、norm.entropy、pielou、ace、chao1、gini、d50、hill0、hill1、hill2）；X 轴（元数据列，可空）；bootstrap 次数（3–100，默认 20）；箱子 = 四分位数与 1.5 IQR 须线；点 = bootstrap 值，用固定序列做抖动（同一输入每次画出的点位置相同） | 度量改变后数值变化；bootstrap 次数改变后点数 = 次数 × 组数；同样输入两次画出相同的点 | `immune/`；计算逻辑 `ir_diversity_table()` | **是**（重抽样的计算；旧实现在 R；新实现的"计算在浏览器"还是"预算好"见反馈） |
| IMR-018 | Paired Scatter 选项卡（plotly）：选两个组（X、Y；两者必须不同，相同时提示 "Select two different groups."）或"按样本属性两水平对比"（`ir_pair_compare`，样本表里恰好有 2 个水平的列）；图形口径 proportion/count；点大小按 total/x/y 之一；每个点是一个克隆型，坐标是它在两组里的丰度，在对角线附近；悬停显示克隆型与两组计数 | 选两个相同组时有提示；选两个不同组时点数 = 两组并集克隆型数；点大小口径改变时点大小随之改变 | `immune/` | 否（旧实现在 R；新实现可预算或在浏览器计算） |
| IMR-019 | Paired Scatter 的"分面"（`ir_pair_facet`）：在"按样本属性两水平对比"模式（IMR-018）下可再选一个样本属性列做分面，每个分面水平一个面板，每行最多 4 个面板，页面高度随面板行数增长（每行 420 px，至少 450 px，可滚动）；分面时画的是**静态** ggplot（patchwork 拼图，`ir_plot_pairedScatter_facet`），不分面时是交互 plotly | 选一个有 6 个水平的列得到 6 个面板，2 行；不选分面时回到可交互图 | `immune/`、样本表 | **是**（ggplot 出图；新实现可改前端分面，见反馈） |
| IMR-020 | Clone Sharing 选项卡（plotly 堆叠条，自制计算，不调用 scRepertoire）：克隆型（V+J+CDR3，所选链）分三类：Private（只在 1 个单位出现）、Public (within-group)（≥2 个单位且同组）、Public (cross-group)（跨 ≥2 个组）；无分组时只分 Private 与 Public；"共享单位"（sharing unit）默认 `sample`，否则取第一个可用单位；柱上有计数标签，悬停只对柱响应；图例水平放在图下方 | 三类计数之和 = 克隆型总数；改共享单位后重画；NA 单位和 NA 组不计 | `immune/` | 否（旧实现在 R） |
| IMR-021 | Compare 选项卡（plotly 冲积图，自己用多边形画，不经 ggplotly）：选 ≥2 个组（`ir_compare_samples`，顺序即冲积顺序，**改 Order 不改变它**）；"Proportion (vs counts)"（默认 TRUE）；"Top clones"（默认 10）；选择与分组列不一致时（刚换了分组）保持上一张图直到选择器更新；数据不足时显示一句中文化前的英文提示（`prep$message`）；调色板 "Dark 3" | 选 2 个组得 2 列冲积；Top clones 改变后带数 = 数；勾选 Proportion 改变 y 轴口径 | `immune/`；`ir_compare_table()` | 否（旧实现在 R） |
| IMR-022 | SizeDist 选项卡（plotly 树状图）：把每个单位的克隆大小分布（大小为 1、2、4、8… 的克隆型占比）取"精确经验分布"，用 `hclust(dist())` 聚成树，画成横向矩形树；"Clustering method" 8 选 1（ward.D2 默认、ward.D、single、complete、average、mcquitty、median、centroid；不在列表里回退 ward.D2）；"Threshold"（数值 1–20，默认 1）= 计入分布的最小克隆大小，副标题写"minimum clone size = N"；只有 1 个单位时不聚类，改画该单位的克隆大小柱状分布（x 对数轴，y "Proportion of clonotypes"）；需要 ≥2 个样本才出现该选项卡；改方法不重算分布 | 改方法后树形改变；阈值改变后副标题数字与分布一起变；单单位退化为柱状图；缺 ggdendro 包时提示"Install the ggdendro package to cluster clone-size profiles." | `immune/`（`ir_size_distribution_profile()`） | **是**（hclust 与树的绘制在 R；浏览器端需重写聚类，见反馈） |
| IMR-023 | 所有 plotly 图共用一套模式栏（无 Plotly logo，保留精选工具），并设为一致主题和悬停样式（`cerebro_plotly_theme()`、`cerebro_plotly_hoverlabel()`） | 各图模式栏一致 | — | 否 |
| IMR-024 | 所有统计图的容器尺寸保护：容器宽或高小于约 80 px（隐藏选项卡、布局未完成）时不绘制，等有空间再画，避免"图边距太大"的报错 | 切换选项卡过程中不出现报错弹窗 | — | 否 |
| IMR-025 | 图的缓存：同一组参数（克隆型定义、链、分组列、该选项卡自己的参数、顺序）再次出现时直接复用上一次的结果，不重新计算；出错画的图不进缓存（`ir_plot_failed()`） | 来回切换选项卡时不重复计算；错误图不会被缓存下来 | — | 否 |
| IMR-026 | 错误与空状态：每个绘图块出错时在图框里显示一句话（如 "Compare plot error: …"、"Plot conversion error: …"、"This plot is not available for the current view."），而不是整页报错；没有可画的内容时是居中的灰色说明文字 | 构造一个无数据的组合，图框里是说明文字，其它选项卡不受影响 | — | 否 |
| IMR-027 | 缺少可选包时的提示：未安装 scRepertoire、ggplot2、shinycssloaders 时，设置区和图区显示"需要安装"的警示框和安装命令；包已装但加载失败（缺依赖）时在图框里给出明确错误。**不预热**：启动时不加载 scRepertoire，第一次需要它的图才加载（约 8 秒，90 个包） | 缺包时显示警示框 | — | **是**（旧实现靠 R 包；新实现若所有统计都搬出 R，则此项消失，见反馈） |
| IMR-028 | 旧版 Pack 或无 Pack 的数据集：第一次打开时在后台把免疫组库编码出来（百万细胞约 20 秒），弹出一次警告通知说明原因和补救办法，页面在完成后自动填充；编码结果存到用户缓存，下次会话复用 | 新格式里编码是写入时一次性完成，此项变为"导出时必须带编码"；旧的通知文案不保留 | `immune/` | 否 |
| IMR-029 | 页面顶部的帮助（Info）和选项卡内的"指南"：说明每个选项卡画什么、参数含义、读图方法、示例图 | 内容非空，演示图能画出 | 静态文案 | **是**（演示图用 ggplot，见反馈） |
| IMR-030 | "显示 % 细胞"和 `max_background`（灰色背景点数上限，默认 100,000）：抽样显示部分细胞，抽样可复现；抽样不影响克隆大小的计数 | 设 10% 后点数约为 10%；克隆大小分档与 100% 时一致 | `immune/`、`proj/` | 否 |

## 旧实现里不列入的内容

- `ir_define_with_tab()`：只在对应选项卡激活时才注册 `output`——旧实现的延迟注册技巧，不是能力。新实现只在选项卡切到时才绘制即可。
- `IR_ENCODING_VERSION`、`encoding_cache.R`、`ir_encoded_background()`：旧编码的版本号、磁盘缓存、后台进程编码；新格式写入时一次完成。
- 针对 ggplotly 转换的各种补丁（`ir_render_ggplotly()`、移除 WebGL 转换、去掉重复悬停等）：新实现直接用 plotly 的 trace 画。已经自己用 trace 画的有 Diversity、Compare、Clone Sharing 的部分。
- Compare 里曾经有的 "area" 图形模式：旧实现已删除（代码注释已说明），不列入。
- `viewerControlValue` 在工具栏未绑定前的"暂用值"逻辑：旧实现的重绘去抖技巧；新实现里用同一份状态时无此问题。

## 给规格的反馈

- **plotly 数量**：规格 1.x 写"免疫组库和附加材料里用（9 处 `renderPlotly`）"。在 `inst/viewer` 里 grep `renderPlotly` 有 9 处，但有 3 处是注释；真正的 `plotly::renderPlotly(...)` 调用只有 6 处：免疫组库 5 处（pairedScatter、clonalCompare、clonalDiversity、clonalSizeDistribution、cloneSharing）、附加材料 1 处。TODO 的验收也写 9，应改为 6。
- **统计计算要不要进浏览器**：免疫组库选项卡里 Diversity（bootstrap 重抽样）、SizeDist（hclust 加 ggdendro）、Clone Sharing、Compare、Paired Scatter 都靠 R 当场计算，改参数就重算。规格 4.9 只说 `immune/` 存"按细胞的稀疏列"和"完整明细表进 `tables/`"，没有说这些统计怎么算。必须由规格定：①这些选项卡在没有 R 的静态 Viewer 里不可用（则 `manifest.pages` 要区分"免疫：投影"和"免疫：统计"，Clonal UMAP 不依赖 R）；或②把 Diversity、hclust 等写成前端的可复现实现（工作量大，且随机数结果需要对齐）；或③写入时按"克隆型定义 × 链 × 分组列"预算好每张图的数据（组合爆炸，12 度量 × 4 定义 × 8 链 × N 分组列）。本清单里 IMR-017、IMR-019、IMR-022、IMR-027、IMR-029 标"需要 R"，等规格决定后再收敛。
- **Clonal UMAP 是目前唯一不需要 R 的选项卡**（Viewer Pack 里已有预编码）。T-02 的范围应只含这一个选项卡；"免疫组库统计"归 ST-07/ST-08/ST-09，而这三个任务的"需要 R"问题同上。
- **扩增等级档与颜色**：5 档的边界和颜色写在代码里（`CEREBRO_CLONE_LABELS`、`IR_EXPANSION_COLORS`、`IR_CLONE_BINS`，`clone_contract.R`），Linked views 页的"克隆扩增"着色也共用它们（`bundle.R` 里"No receptor"加这 5 档）。规格里要把这套档位定为 `immune/` 的约定常量，避免两处各写一份。
- **链的集合**：`settings.R` 动态列出数据里有的链（TRA、TRB、TRG、TRD、IGH、IGK、IGL）；`manifest.immune` 要列出每个受体类型里有哪些链，Viewer 才能不读明细就生成选项。
- **克隆型定义（gene/nt/aa/strict）四种的编码**：`immune/` 的稀疏列需要把四种定义的克隆型 id 都存进去；Clonal UMAP 在换定义时要重算克隆大小——这依赖前者。规格 4.9 目前没写。
- **Isotype 只取 `CTgene`**：同种型来自基因调用字符串，而不是单独的列；如果新格式把 `CTgene` 拆成基因列，需要同时存"同种型"这一列的派生。
- **Paired Scatter 的"按样本属性"模式**依赖"样本表"（`ir_sample_meta()`，每个样本一行、含各样本级元数据）。新格式里样本表在哪里没有定义；与 DIN-003（`sample_column`）同一问题。
- **帮助页的演示图**（`ir_demo_plot`，`help_demo_helpers.R`）是用 ggplot 现场画的示意图；新实现若不依赖 R，要么预渲染为静态 SVG/PNG，要么用 `cerebro-charts` 重画。
- **缺包提示（IMR-027）**：Q-001 之外的另一个问题——若新格式把统计全部预算或搬进浏览器，这条提示整体消失。
