# 统计页（ST-01 至 ST-16）：设计取舍、缺口和没做的东西

本文记录 M7 里 Data info、Groups、Most expressed genes、Marker genes、Enriched pathways 五页（六项任务，第 1 至 5 节）和 Immune repertoire、HLA、Extra material、Gene ID conversion、About、登录、后台计算（ST-07 至 ST-11、ST-13 至 ST-16，第 6 至 12 节）实现时的取舍。ST-12（HLA 的 Network data 与分析包下载，第 13 节）在 T-03 之后做。规格第 7.3 节、第 8.2 节是依据；与规格不一致处已在同一提交里改了规格或契约。

## 1. 哪些页在浏览器里算，哪些在 R 里

todo 对 ST 组的产物约定是 `R/vapp_<页>_{ui,server,compute}.R` 加两个测试文件。规格第 8.2 节同时写明："统计图在浏览器里画，R 端不需要图的输出绑定；统计页从列里用 `violinPanelOf`、`crossCounts` 等直接算图的输入，是否仍交给 R 算由各页决定"。按功能清单的"需要 R"一列和数据的位置分：

| 页 | 数据在哪 | 谁算 | 理由 |
|---|---|---|---|
| Data info（ST-01） | 清单、分类列的 level 名 | 浏览器 | DIN-008 要求只依赖清单；R 没有任何运行时作用 |
| Groups（ST-02、ST-03） | `meta/` 的分类列和数值列 | 浏览器 | GRP-006、GRP-011 要求切换不回 R；`crossCounts`、`violinPanelOf` 已在 C-06 做了 |
| Most expressed genes（ST-04） | `tables/*.qs2`（只有 R 读得了）、`groupstats/` | R | qs2 是 R 序列化；表要 DT 服务端分页（规格 7.3） |
| Marker genes（ST-05） | `tables/*.qs2` | R | 同上 |
| Enriched pathways（ST-06） | `tables/*.qs2` | R | 同上 |

所以 ST-01 至 ST-03 **没有** `R/vapp_<页>_*.R`：写了也没有人调用，是死代码。它们的"与 S-09 一致"在 TypeScript 单元测试（`srcts/test/stats-*.test.ts`）和真实浏览器测试（`tests/e2e/stats/`）里对 11 个样例数据集核对，没有 `test-v2-compute-<页>.R`。需要 R 侧再算一遍的页（以后若有）再补。

## 2. 探针

`window.__cnxProbe` 加了只读成员 `stats()`（`srcts/src/bridge/probe.ts`，`PageReport.stats`、`ProbeSource.stats`），统计页没有面板，内容是页面显示的数、选择和说明。各页的键见 contracts.md 第 7 节"ST 覆盖"。

## 3. 数据与参考之间已知的差

- **xenium-prime 的 Spatial views**：旧对象（S-09 的参考）列出 3 个空间视图，新导出的 CNX 只有 1 个 section。Data info 的卡片显示清单里的 section 数，参考只报告不比较。
- **水平顺序**：S-09 的参考来自旧对象，level 的顺序是因子顺序（Cluster 1、2、3 …），新导出的 CNX 里同一列按字符串排（Cluster 1、10、11 …）。Groups 的表和柱按数据集里的 level 顺序，所以与参考对表时按 level 名对齐，不比较顺序。
- **旧页的列在新数据里没有**：Groups 只列清单 `groups.columns` 里的分类列。tcell、ms 等样例只登记了 1 个分组，页面显示"At least two grouping variables are needed to compare composition."；cosmx 和 tiny 才有 2 个以上。旧参考的列（例如 eae 的 `sample_id` 对 `condition`）在 `meta/` 里是分类列，测试直接用它们算，不经页面。
- **指标列**：visium 三个样例的 `defaults.metrics` 为空，Groups 的"Expression metrics"显示"Expression metric columns are not available for this data set."，与参考里的 nUMI、nGene 无法对表；tcell 只命名了 nGene。`ery` 指标没有页面用它（旧页也只显示四种）。
- **小提琴的四分位数没有对表**：参考里 `approximate` 全为真（旧页对大分组用估计的分位数），新页对每个分组算全部细胞的精确分位数。测试对 n 精确相等，对均值、中位数、最小、最大按 1e-4 的相对误差比（数值列在 CNX 里存成 float32），q1、q3 和须线不比（未测）；只测同一分组里 最小 ≤ q1 ≤ 中位数 ≤ q3 ≤ 最大。
- **百分比的分母**：一个 level 的全部细胞（包括另一列缺失的），与旧页一致；缺失值 level 不画、不进表。
- **没有选区**：Groups 不理会任何选区（`selection` 在旧页就是"全部细胞"），1000 细胞子集只用于对表。

## 4. R 做的三页（ST-04、ST-05、ST-06）

- **共用一个表页模块。** Marker genes、Enriched pathways、Most expressed genes 的"选结果、选分组、看表、下载"是同一件事，所以 `R/vapp_result_{compute,ui,server,table}.R` 是共用部分，三页各自只有 `vapp_<页>_{compute,ui,server}.R`，写明自己的两个下拉框（方法与分组、分组变量与指标）、说明文字、状态句子和要隐藏的列。todo 的约定是每页三个文件，这里做到了；共用部分不属于任何一页。
- **页怎么到浏览器。** `vapp_ui` 里为每页写一个隐藏的静态块 `#cnx-stat-<页>`（`vapp_stat_pages_ui()`），页被打开时 Preact 的 `RPage` 把块移到页面里并发布 `cnx_view`（`bridge.publishView`，规格第 9 节，没有新的自定义消息）；页不是当前页时 R 端不算（`vapp_stat_page_dataset()`：一页只在自己是打开的页时才取数据集，之后留着最后一个）。没有 R（纯静态包）时页上写"This page is made by R and is not available without it."。
- **下拉框的值无效时退到第一项，不阻塞。** 浏览器回显新选项之前 R 端的 `input$second` 可能还是旧数据集的值；先做过"等浏览器回显再算"，结果是 `updateSelectInput` 之后 DT 留着旧表，改成 `vapp_pick(value, choices)`：值在选项里就用，否则用第一项。
- **第一列的名字。** 规格第 4.11 节把存储的结果表第一列写成 `group`（tiny 样例如此），真实样例（ms、eae）里这一列已经是分组变量的名字（如 `Level0`）。页面把 `group` 改成分组变量的名字，已经是别的名字时不动；下载文件用显示的名字。
- **文件名**与旧页一致：`marker_genes_by_<方法>_<分组>`、`enriched_pathways_by_<方法>_<分组>`、`stored_expression_score_<分组>` 或 `mean_expression_<分组>`；除字母数字和 `._-` 以外的连续字符换成 `_`。CSV 与 XLSX 都按页面当前的行（过滤、排序之后的 `input$table_rows_all`）写；XLSX 用 `writexl`（Suggests），超过 1,048,575 行时给出说明而不是写坏的文件。
- **数字格式、高亮、隐藏列**按旧页（TBL-007、TBL-008）：数值列取 3 位有效数字或科学计数（整数列不格式化），p 值类列、百分比列、逻辑列、分组列各有自己的高亮；`Old.*` 列（Enrichr）和超过 200 个字符的文本列默认隐藏，可由 "Column visibility" 按钮打开；`±Inf` 显示为 `±999`。**TBL-012 不做**（旧页的行内小图，规格没有对应项）。
- **颜色。** 第一列是分组水平时按浏览器发来的调色盘上色，没有就用数据集里的颜色，再没有就不上色。DT 没有暗色主题，表区域在暗色下仍是浅底（`.cnx-result` 里的变量定了前景和背景，DT 自己的边框不跟）。
- **Most expressed genes 的指标。** 规格第 4.11 节写存储的表 `metric` 是 `share_of_expression`（列 `pct`），tiny 样例是 `mean`；页面按 `metric` 选标签："Stored expression score"（存储值，不做数字格式化，按水平内降序、并列保持基因顺序）和"Mean expression"（从 `groupstats` 的 `mean` 现算，需要选表达空间）。没有存储表而有分组统计时用 `pct` 乘 100 当"占比"。
- **没有真实样例带最高表达基因表和富集表。** 13 个真实样例只有 ms 和 eae 有标记基因表（scanpy 的 wilcoxon），所以：Marker genes 的"每张表的行数、列、各数值列的和与 md5"逐表对了参考（`test-v2-compute-markers.R`、`rpages.e2e.mjs` 的真实数据一组）；Most expressed genes 只对到 ms 的 `sample_id` 分组统计（`group_stats(…, "pct")` 乘 100 的行数、总和、最小、最大、前几行，与参考一致）；Enriched pathways **没有任何参考表**，只测了 tiny 样例里的表与状态句子（ENR-002、ENR-007）。
- **真实样例里的 `pct` 列。** 表里整数值的 `pct.2` 列被当作整数列（旧页的 `findColumnsInteger` 同样），不做小数格式化。

## 5. 没测的和没做的

- **未测：** 暗色主题下的三页外观；cosmx、xenium、1m、allen、tcell、visium 系、dlpfc、mouse_brain 上三页的浏览器测试（这些样例没有存储的结果表，页上是一句说明，只在 tiny 和 ms、eae 上用浏览器测过）；浏览器测试用的是 Windows 上的真实 Chrome（任务要求真实浏览器），没有在 WSL 里的 Chrome 上重复。
- **ST-02 与 ST-03 在同一个提交**：`groups.tsx` 引用小提琴盒（`metricsbox.tsx`），拆开会有一个提交编译不过。
- **没改旧文件**，只有两处现有文件的小改动：`srcts/src/pages/projection/columnreader.ts`（`manifest` 构造参数改成公开只读，Groups 要读清单里的 `groups.columns`）和 `R/vapp_app.R`（`vapp_ui` 里加三页的块，`vapp_server` 里调 `vapp_stat_pages_session`）。

## 6. Immune repertoire（ST-07、ST-08、ST-09）

- **整页由 R 出，图用 R 的 plotly。** 规格第 7.3 节本来就把 plotly 留给免疫组库和附加材料。理由：链过滤（`both`/`TRA`/`TRB`）、克隆定义（gene/nt/aa/strict）、Isotype 都要读 `immune/` 表里的字符串，只有 R 读得了 qs2；放到浏览器里要先把整张堆叠表搬过去。页的形状与 ST-04 至 ST-06 相同（隐藏的静态块、`rPage`、`cnx_view`）。
- **文件。** `vapp_immune_compute.R`（克隆、丰度、稳态、多样性的纯计算）、`vapp_immune_stats.R`（多样性自举、共享、比较、散点、克隆大小）、`vapp_immune_data.R`（读 `immune/` 表并堆叠）、`vapp_immune_plot.R`、`vapp_immune_compare_plot.R`、`vapp_immune_{ui,server}.R`。计算不碰 Shiny。
- **参考。** 13 个真实样例的 CNX 里**没有一个**带免疫组库（只有 tiny）。所以参考用旧对象 `cerebro_tcell_zheng.immune.qs2`（187 个样本、168,900 行）：丰度、稳态、同型、多样性（对参考的差在 3.5e-13 之内）、共享、比较按 S-09 的 `tests/reference/stats/tcell/immune_repertoire.json` 的字段对表；旧文件不在时测试跳过。
- **没做：** Clonal UMAP 页签（归 Projection 的 T-02）；IMR-006 的拖动排序；IMR-019 的分面和两层的配对散点。
- **图的建造放进后台。** 187 个样本的 Abundance 图有 188 条轨迹，`plotly_build` 要 3.3 s（Diversity 189 条 2.6 s），所以多于 30 条轨迹的图在 worker 里建好再交给 `renderPlotly`（第 12 节）。
- **顺手改的：** `scale=TRUE` 的密度线不再带 `marker`，plotly 对"mode 里没有 markers 却给了 marker"每次建图都警告。

## 7. HLA & TCR motifs（ST-10、ST-11；ST-12 见第 13 节）

- **这一节只做两个页签：HLA Associations 和 Data & QC。** Motif Network 是 T-03，Network data 是 ST-12（第 13 节）；R 的页签进同一个 `rPage` 块的整合不在这里。
- **没有真实的 HLA 数据，也没有 HLA 参考。** 11 个真实样例都没有 `hla/`，只有 tiny 样例（`tcr_selection` 为 "synthetic"），所以验收是：tiny 样例加合成数据，计算结果与旧的 `hla_*` 函数逐项相等（旧函数只当测试里的对照，新代码不调用；`R/hla_typing.R` 是保留的包代码，写入器也用，可以调用）。
- **特征**取 CNX 里存的 All-cells 网络里显示的节点（`cluster` 非 NA）：motif 组件（最大的在前，标签 "<id> (N CDR3)"）或 CDR3 节点。重叠按堆叠的免疫行解析出的片段算。
- **只做描述，不做推断。** 没有 p 值，从不说 "restriction"；副标题固定为 "Exploratory HLA context and association — not inferred restriction."，三条选择说明（`VAPP_HLA_SELECTION`）照 `manifest.hla.tcr_selection` 给出。
- **没做：** 范围（scope）、队列过滤和 Class I × II 配对（规格 4.9 里是只在 R 里的功能）；
- **锁定特征列表**最多 300 个，超出时用搜索框缩小（`VAPP_HLA_FEATURE_LIMIT`）。
- **上传**只在 `config$upload_ui` 为真时出现，只活在当前会话，数据集的指纹变了就清掉。
- **表**：实时的两张（summary、breadth）用服务端 DT 加 `replaceData`；`DT::replaceData` 只对服务端表有效，客户端表会报 JS 错误（做过，改了）。
- **页面规则的教训：** Shiny 不渲染藏在 `conditionalPanel` 里的输出，它们一直带 `.recalculating`。所以（1）不能按输出自己是否为空来用 CSS 隐藏它（死锁，已去掉）；（2）用 `output.has_x === 'yes'` 这样的标志输出（`suspendWhenHidden = FALSE`）；（3）探针的忙碌判断只数**可见**的 `.recalculating`（`rpage/generic.ts`）。

## 8. Extra material（ST-13）

- **参考为空。** S-09 对所有数据集都没有 `extra_material` 的参考，所以只测 tiny 样例（`test-v2-compute-extra.R`、`test-v2-module-extra.R`、`misc.e2e.mjs`）。
- **EXM-007 公式中和**：以 `=`、`+`、`-`、`@` 开头的文本（前面可有空白）前面加一个 `'`，单元格和列名都做。**只对 Extra material 的表**（显示和下载）；其他页的下载不做，因为那会改数据。
- **工作簿的页**在清单里叫 "<工作簿> · <页>"，按 " · " 分出文件和页；只有一个文件时不显示 File 选择，只有一种材料时不显示 Material type 选择。
- **过滤行**在单元格数达到 2e6 时关掉。
- **没做：** 优先用 WebGL 的偏好；旧页的 "(from CRB)" 后缀不要了。
- **读缓存**保留最近 8 个材料（`VAPP_EXTRA_KEEP`），错误用 `vapp_bad_extra` 类。
- 改了现有的 `vapp_result_datatable`：加 `filter = TRUE` 参数（`FALSE` 时 `filter = "none"`），默认行为不变。

## 9. Gene ID conversion 与 About（ST-14）

- **Gene ID：** 表来自 `inst/extdata/{mm10,hg38}_gene_ID_name.tsv.xz`，用 `system.file(..., package = "CerebroNexus")` 找。**整张表送到浏览器**（`server = FALSE`，小鼠 53,379 行、人 58,288 行），这样 Copy/Excel/CSV/Print 导出全部行（选了行则只导出所选行，用 Select 扩展）。`dom` 是 `"Bfrtlip"`（要有 `l`，否则 `pageLength` 在探针里读不到）。DT 对这么大的客户端表会警告，在 `preRenderHook` 里关掉（出图时才查，包在 `datatable()` 外面没用；`DT.warn.size` 要给 `FALSE`，给 `Inf` 仍当真）。
- **计算时间**（Windows，其他任务同时在跑）：读表并整理小鼠 0.61 s、人 0.29 s；在 `tasks.e2e.mjs` 里一个会话来回切物种，每次到表重画约 1 s（见第 11 节）。这一步在主进程，没有放进后台（未单独为它测不加载的主进程阻塞）。
- **About：** 版本取 `config$package_version`，没有就 "unknown"；外链 `target="_blank" rel="noopener noreferrer"`；标志是内嵌的 `inst/web/login/logo.svg`，带 `aria-label`。
- **服务器函数的形参：** 页的 `server` 可以多一个 `config` 形参，`vapp_stat_pages_session(input, registry, config)` 会传 App 的配置（HLA 和 About 用）。

## 10. 登录（ST-15）

- 文件：`vapp_login_limit.R`（失败次数与锁定）、`vapp_login_brand.R`、`vapp_login.R`，静态资源 `inst/web/login/`。登录相关的名字避开规则禁用的词（epoch、generation、nonce、token）。
- **没做：** "一次性授权"的加固；浏览器级别的锁定测试、登录页截图是**未测**。
- 单元测试：`test-v2-compute-login.R`（41 条）、`test-v2-module-login.R`（23 条）。

## 11. 后台计算（ST-16）

- **做法。** `vapp_task_run(函数名字符串, 参数)` 返回 promise。有 worker 时（`options(cerebro.viewer_task_workers = n)`，默认 `min(2, 物理核 - 1)`，0 表示在本进程算）把任务交给 mirai 的 `cnx-viewer-tasks` 配置（带 dispatcher），worker 先跑 `cerebro.viewer_task_init`（默认 `loadNamespace("CerebroNexus")`；源码树里的测试和 e2e 设成 `pkgload::load_all`）。会话里用 `ExtendedTask` 取结果。App 结束时 `vapp_task_stop`。
- **哪些放进后台：** 只放实测超过 1 s 的。Windows、其他任务同时在跑、tcell 免疫组库（187 个样本、168,900 行；`catch/rebuild/st2/perf/immune187.cnx`）：堆叠 187 张表冷读 3.38 s 到 6.2 s（机器忙闲不同）；Abundance 图建图 3.3 s、Diversity 2.6 s、Compare 0.75 s。其余都在 1 s 以下：丰度 0.22 至 0.44、稳态 0.11、同型 0.00 至 0.04、多样性 0.11（100 次自举 0.5 至 0.9）、共享 0.01、比较 0.06 至 0.11、散点 0.06 至 0.08、克隆大小 0.70 至 0.97；HLA 等位基因汇总 0.14 至 0.23、重叠 0.09 至 0.11、矩阵 0.08 至 0.14。HLA 片段解析 TRB 原来 3.96 s，向量化后 0.94 s，不再放进后台（但它要的堆叠行来自后台的读）。
- **放进后台的两件事：** (1) 读并堆叠一个数据集的免疫组库行（`vapp_immune_job_rows`，`vapp_immune_loader` 用 `ExtendedTask`，结果存在进程级的 `vapp_immune_store`，留 2 个数据集，第二个会话直接用）；(2) 多于 30 条轨迹的 plotly 图在 worker 里 `plotly_build`（`vapp_immune_figure`，建好的图与直接建的 JSON 相同，测试里比过）。
- **验收（两个真实浏览器会话，`tests/e2e/stats/tasks.e2e.mjs`，同一个 App 进程服务 A 和 B）：** A 打开 Immune repertoire（行还没读过，要算）；B 在 Gene ID conversion 页来回切物种（每次要回 R 一次，重画 5 万多行的表）并计时。主进程里用 `later` 心跳记下"超过 0.5 s 没有应答任何会话"的段。数字是**其他任务同时在跑**时一次运行的：

  | | 不用 worker（0） | 2 个 worker |
  |---|---|---|
  | B 空闲时每次切换（中位 / 最大，n=8） | 1149 / 1925 ms | 1416 / 2774 ms |
  | A 算的时候 B 每次切换（次数） | 7 | 28 |
  | A 算的时候 B 每次切换（中位 / 最大） | 1810 / **8244** ms | 1177 / **3188** ms |
  | 主进程最长连续忙 | **7.29 s**（另有 5.86 s） | **2.86 s** |
  | A 打开到出图 | 22.9 s | 40.9 s |

  结论：有 worker 时 B 的最长等待从 8.2 s 降到 3.2 s，主进程最长一段从 7.3 s 降到 2.9 s，B 在同一段时间里完成的切换从 7 次增到 28 次。**代价：** A 自己等得更久（22.9 s 到 40.9 s）：worker 要先启动并 `load_all` 源码树（实测 `vapp_task_start_workers` 在第一次调用时阻塞主进程约 0.85 s，worker 里装载包的时间没有单独量），数据要回传；用已安装的包做 `init` 会不会快一些**未测**。
- **剩下的主进程负担**（B 的 3.2 s 里）：worker 把 168,900 行回传后在主进程反序列化（约 0.9 s，单独量过：序列化 0.19 s、反序列化 0.89 s、54 MB），建好的图再转 JSON（0.4 至 1.2 s），以及 B 自己那次重画表的 0.6 至 1 s。
- **没做：** 两个会话同时第一次打开同一个数据集时会各堆叠一次（没有合并成一个任务）；其他页的 1 s 以下的计算留在主进程。
- 测试：`test-v2-module-task.R`（有 worker 的真实 mirai 进程、不阻塞、读一次并缓存、已缓存时不再读、失败时的句子、图在 worker 里建）；其余测试用 `helper-vapp-task.R` 把 worker 数设成 0（在本进程算）。

## 12. ST-07 起没测的和没做的

- **未测：** 暗色主题下 ST-07 至 ST-14 各页的外观；登录页的浏览器测试与截图；真实样例里的 HLA（没有）、免疫组库（只有旧对象 tcell）、Extra material（没有）；已安装的包做 worker 的 `init` 时的 A 打开时间；WSL 里的 Chrome（e2e 用 Windows 上的真实 Chrome）；单元测试在 Windows 的 R 4.6.1 上跑过，WSL 上的 `rtest.sh` 另跑。
- **改了的现有文件：** `R/vapp_result_table.R`（`filter` 参数）、`R/vapp_stat_pages.R`、`R/vapp_app.R`、`R/vapp_immune_data.R`、`tests/e2e/projection/harness.mjs`（`startApp(extra)` 合并配置，如 `upload_ui`）、`tests/e2e/projection/serve.R`（worker 的 `init`、`CNX_TASK_WORKERS`、`CNX_HEARTBEAT`）。

## 13. HLA 的 Network data 与分析包（ST-12）

- **Network data 在浏览器里算，不经 R。** 功能清单 HLA-020 至 HLA-022 写明"需要 R：否"，ST-10 的 R 模块注释也把网络及其表当浏览器视图。表读 `hla/<链>/` 里的 `graph.bin`、`members.bin` 和 `nodes.tsv.gz`，与 Motif Network 同一份数据。分析包（HLA-019）在 R 里做，因为分型和重叠只在 R 里有（`hla_typing` 是 qs2，浏览器读不了）；下载按钮在 R 页签 "Association and QC" 的新小节 "Analysis package"。
- **三个选项卡共用一个 `HlaLink`（`hla/link.ts`）。** 换选项卡会销毁页签的会话，所以链、最小基序大小、孤立点、着色和选中的节点放在页面级的链接里：Network data 的行就是 Motif Network 当前图的行；在图上选了节点，表只列这些节点，回到图时选区还在，清除后表回到全部。选区读 `HlaLink.selected`，不另发请求。
- **表的语义照旧的 `network_table.R`。** 节点粒度的列：CDR3、V、J、`<单位复数>`、motif cluster、（有谱系列时的）MHC context、清单里声明的注释列（谱系列在前，然后是 `color_levels` 的键，去掉 `sample`；一个节点有多个取值时显示 `_dist` 的分布字符串）、samples（第一个样本加省略号，完整列表在悬停里）、sample origin。细胞粒度：sample、CDR3、V、J、MHC context、注释。"motif cluster" 的编号与 igraph 对显示图的连通分量编号一致（从 1 起，按分量里第一个节点），这一点由 `tests/specialist-fixtures/network-table-reference.json` 对夹具网络 min 2 至 10 乘孤立点有无共 36 个视图逐个核对（`make-network-table.R` 用 `hla_finalize_motif_graph()` 生成）。每页 25 行，每列有包含式（不分大小写）的过滤框，点表头排序。
- **与功能清单不同的两处：** (a) 一个节点有多个取值时，清单写 "k types" 加一个 `_dist` 列，我按旧代码在单元格里写分布字符串（没有多出的列）；(b) CSV 是表当前列出的行，**包括列过滤的结果**（旧 CSV 不看列过滤），文件名 `hla_network_node.csv` / `hla_network_cell.csv`，全部列、完整文本，空表给只有表头的文件。
- **细胞粒度的取舍：** V、J 是节点级的（数据里没有每个细胞自己的 V/J）；sample、谱系和注释优先读数据集里每个细胞的元数据列（`ColumnReader`），没有这一列时回到节点的 `samples_all` 和节点级取值；同一个（节点，细胞）对只列一次。
- **分析包是一个 zip：** `manifest.csv`、`nodes.csv`、`edges.csv`、`motifs.csv`，有分型时加 `hla_typing.csv`，锁定了特征时加 `allele_overlap.csv`（没锁时 manifest 的 `allele_overlap` 一行写"not written: no feature is locked"）。`manifest.csv` 记录数据集、版本、链、节点/边/基序数、最小基序大小、是否含孤立点、分型来源（`hla_input_channel`）、显示的等位基因、分析单位数、解释警告。文件名 `hla_tcr_motifs_<链>_<日期>.zip`。
- **包里的网络用包自己的两个控件，不跟 Motif Network 的滑块。** "Minimum motif size of the package"（默认取所选链的 `default_min_nodes`）和 "Include unconnected CDR3s in the package"；R 看不到浏览器里的滑块（R 页签和图是两个独立的会话），所以没有把图上的设置带进 zip，manifest 记下实际用的参数。**范围固定为全部细胞**：清单里只存了全部细胞的网络，等位基因/配对范围和队列筛选的网络没有存，包不声称任何别的范围。
- **R 侧的几处：** `zip` 包在 Suggests，下载时 `rlang::check_installed("zip")`，没装会提示安装；没有免疫表时 `n_analysis_units` 回到清单的 `hla$filters$sample`；R 页签的链选择框不再只在有分型时出现（无分型的数据集也可以下载网络表）；R 的两个包控件的标签带 "of the package" / "in the package"，是因为页面里 R 页签和图的控件同时在 DOM 里，同名标签会让按标签取元素的测试取到两个。
- **未做：** 单个等位基因/配对范围的网络表，队列筛选，会话里上传的分型随 zip 的 manifest 通道（只有 stored 通道有测试；上传的 `hla_input_channel` 单元测试里覆盖，e2e 没有）；Network data 的虚拟滚动（表是分页的，每页 25 行）；图片/截图导出。
- **未测：** 暗色主题下 Network data 的外观；真实的 HLA 数据（11 个真实样例都没有 `hla/`，只有 tiny 样例和合成夹具）；超过 2.5 万行的表的速度（没测，不下速度结论）；R 的单元测试只在 Windows 的 R 4.6.1 上跑过（`wt.sh`），WSL 上没跑；托管环境；Network data 的 e2e 只在 Windows 的 Chrome 上跑。

## ST-17 统计页的四个基线失败（2026-12-14）

原记录在 vp-shots.md 末尾。复现及回归日志在 C:/Users/wangx/Projects/catch/rebuild/resume1214，均为 WSL。没有改生产数据、数值参考或性能门槛。

1. DIN-006。stbase.log 的顺序差来自测试仍按旧位置列页面。保持 13 项的独立期望，并与侧栏可见项逐项对照，仍实际点击跳转。
2. visium-prostate 的 marker 表。stempty.log 复现 Cannot read properties of undefined (reading 'choices')。参考表集为空，清单无 marker 页，请求该页时按 SHL-206 回到 Data info。原条件 undefined !== null 提前放行。现核对清单、落点、侧栏与探索按钮、浏览器错误。
3. xenium-prime 同样没有 marker 表，独立复现同一错误并核对回退。非空样本必须先到正确页面且有表，再执行原有全部断言。stfour.log 5/5，包括 ms 8 表、eae 3 表，stmarkers.log 为 11 套样本。两个无表场景也在完整统计套件内。
4. ST-16。原失败为 workers: 12.84 s against 8.37 s。断言比较整个进程从启动到第三会话打开后的最长忙段，原日志没有标明发生在读表、初始化还是第三次打开，且固定写着有并发负载。无法从旧记录证明负载是唯一原因。保留完整进程及第二会话的全部断言，增加并发区间单独记录、未知负载标记，并让首个会话出错时立即报告。原脚本单跑及改动后整套均未复现倒挂。stall.log 与 shots/tasks-timing.json 中第二个会话在两个后台进程时切换了 18 次，零后台进程时 7 次。本项只验证 R 会话并发，未测 Windows Viewer 速度。时间比较仍可能受机器负载影响。

完整 npm run e2e:stats（CNX_E2E_CNX 指向 large-examples/cnx，CNX_E2E_IMMUNE 指向 immune187.cnx，不限样本）为 33 套、66/66，0 跳过。原始失败保留在 stbase.log、stempty.log 和前次基线。
