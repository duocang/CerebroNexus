# 专科散点页：量了什么、对了什么（T 组：Trajectory、Clonal UMAP、Motif network、Trekker）

机器：i9-12900K，128 GB，Windows 11，Node 22，R 4.6.1，真 Chrome（SwiftShader，没有 GPU）。**测量时机器上有其它任务同时在跑**（Builder、Expression、ST2），所以耗时只是参考，不是预算。没量的写"未测"。

## T-01 Trajectory

### 对数值参考（S-09）

`tests/reference/stats/fixture-trajectory/trajectory.json`（旧 Viewer 对 `small_trajectory.h5ad` 的 6 条轨迹抓的数）。夹具 CNX 由新引擎从同一个 `.h5ad` 建出，放在 `tests/specialist-fixtures/fixture-trajectory.cnx`（`make-fixtures.R` 生成，只有 `build.json` 里的时间戳随次变）。`srcts/test/trajectory-reference.test.ts` 对六条轨迹逐条核对，全部通过：

| 项 | 结果 |
|---|---|
| 轨迹点数 | 4 条是 120（= 参考的 `n_cells`）；`velocity_pseudotime` 两条是 108（参考的 `pseudotime_by_state.n` 之和：36 × 3，另有 12 个细胞没有 pseudotime，不在轨迹里） |
| 边数 | `paga` 三条 3，`scvelo` 三条 48，等于参考 `edges.nrow`（页面的 `panels[0].lines.segments`） |
| 每个状态的 pseudotime（n、均值、中位数、最小、最大） | 六条全部一致，到 1e-6 |
| 状态与分组（宽表：每个状态的细胞数，按 `cell_type`） | 4 条完整轨迹与参考逐格相等；两条 108 的轨迹，页面每格 ≤ 参考，合计 = 轨迹点数（见 issues-specialist.md 第 1 条） |
| 表达指标小提琴（nUMI、nGene 按状态：n、均值、四分位、上下须、最小、最大） | 4 条完整轨迹与参考一致（1e-6）；两条 108 的轨迹 n ≤ 参考 |

### 对 R 自己的公式

`srcts/test/trajectory.test.ts` 用 R 4.6.1 对同一组数（x、y 各 10 个）算出的值核对：`bw.nrd0`（1.25014309671，到 1e-10）、`density(n = 512)` 的 8 个取样点（横轴到 1e-6，纵轴差 < 2e-4：R 和这里都先分箱再插值，所以只到几位）、曲线下面积 ≈ 1、`ksmooth(x, y, "normal", bandwidth = 2/0.3, n.points = 512)` 的 8 个取样点（到 1e-8）。

### 耗时（Node 22，一次，有其它任务同时在跑）

分布框里的两种计算（`gaussianDensity` 对一个 level 的全部细胞、`kernelSmooth` 带宽 7，x 在 0 到 10 内均匀随机）：

| 细胞数 | 密度 | ksmooth |
|---|---|---|
| 50,000 | 16.5 ms | 35.4 ms |
| 100,000 | 14.5 ms | 34.9 ms |
| 1,000,000 | 127.8 ms | 32.5 ms |

ksmooth 在 2 万个细胞以内逐细胞算（R 的做法），超过就先把细胞按 x 汇成 8,192 个箱再算（见 issues-specialist.md 第 3 条）。改成"超过 10 万个才汇箱"时 10 万个细胞要 465 ms，所以阈值取 2 万。

### 页面级耗时

没有带轨迹的大数据（`large-examples/cnx` 里没有一套含轨迹，tcell 的清单 `trajectories` 为空），页面从打开到画出第一帧的耗时只在 tiny 和夹具上跑过（点数 80 到 120），没有量：**未测**。
