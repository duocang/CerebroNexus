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
