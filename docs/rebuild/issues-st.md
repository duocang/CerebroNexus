# 统计页（ST-01 至 ST-06）：设计取舍、缺口和没做的东西

本文记录 M7 里 Data info、Groups、Most expressed genes、Marker genes、Enriched pathways 五页（六项任务）实现时的取舍。规格第 7.3 节、第 8.2 节是依据；与规格不一致处已在同一提交里改了规格或契约。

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
