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

## T-02 Clonal UMAP

机器与时机同上：**有其它任务同时在跑**（Builder、Expression、ST2），耗时只是参考。

### 对数值参考

`tests/reference/stats/*/immune-repertoire.json` 只有每个样本的克隆型数、最大克隆型、单例数、丰度头部、多样性，没有"每个扩增等级有多少细胞"。所以扩增等级的计数无法对那份参考逐格核对，改用下面两种对法：

| 对法 | 数据 | 结果 |
|---|---|---|
| 页面（vitest）对**另行计数**：测试里直接读 `immune/<id>/clone_<定义>.i32`，用 `Map` 数每个克隆号的细胞数，按 1/5/20/100 分档，不调页面的任何函数 | tiny，TCR 120 个细胞、BCR 60 个，四种克隆型定义 | 图例各档计数、"Other cells" 计数全部相等；TCR 打开时 `nPoints` = 300，有克隆的 120；BCR 有克隆的 60 |
| 页面（真 Chrome e2e）对 R 的计数 | 合成数据：tcell.cnx（397,810 个细胞）加一块**合成的**免疫块，170,000 个细胞按抽出来的克隆大小分进 3,716 个克隆；R 用 `tabulate` 与 `cut` 另算每档细胞数，写进 `reference.json`（脚本在 `catch\rebuild\t\make-tcell-immune.R`，不进仓库） | 图例六行与 R 的计数逐项相等：Single 988、Small 2,493、Medium 9,772、Large 44,476、Hyperexpanded 112,216、Other cells 227,865（合计 397,810） |
| 写入器的档位常量对共享文件 | `tests/specialist-fixtures/clone-bins.json`；R 端 `test-cnx-clone-bins.R`，TS 端 `clonal.test.ts` | 两边与同一个 JSON 相等（档位名、上界、颜色、灰色 `#D9D9D9`） |

合成数据的原因：`large-examples/tcell/builder/tcr.rds` 的 `Cell_Name`（例如 `LUNG.NTH13-1010`）与 h5ad 的细胞名（`BC.Elham2018.10X.s1_AAACC...-1`）完全对不上（168,901 个里 0 个在数据集里），`data-raw/external/datasets/tcell_zheng.R` 里读的列 `clone.id` 在这个 `tcr.rds` 里也不存在，所以现有数据里没有能直接用的 TCR（见 issues-specialist.md 第 0 节）。

### 耗时（真 Chrome，SwiftShader，没有 GPU；tcell 加合成免疫块，397,810 个细胞，有其它任务同时在跑）

| 项 | 结果 |
|---|---|
| 从 `goto`（networkidle）到第一帧画完，三次 | 1,404 ms、1,561 ms、1,766 ms（重复打开，浏览器缓存已热） |
| 克隆型定义由 Gene 改成 Amino acid，到图例更新并稳定（含 300 ms 静默等待） | 518 ms，只读 1 个 `clone_aa.i32`，没有 `derive` 请求（e2e 里断言） |

这两项只有一台机器上的少数几次，不是预算，也没有和旧 Viewer 比，不说"更快"。大数据下分屏（Split by）和选区读数的耗时：**未测**。

### e2e

`tests/e2e/specialist/clonal.e2e.mjs`：CLN-C-01 到 CLN-C-05、CLN-C-07 共 9 个用例；与 Trajectory 一起跑 `npm run e2e:specialist`，20 个用例全部通过。CLN-C-06、CLN-C-08 未覆盖（见 issues-specialist.md 第 2 节）。

## T-03 Motif network

机器与时机同上：**有其它任务同时在跑**（Builder、Expression、ST2）。

### 对数值参考

现有的真实数据里没有 HLA 或 TCR 序列网络，`tests/reference/` 里也没有它的参考。所以参考是另做的：`tests/specialist-fixtures/make-motif.R` 造一份合成 TCR 组库（4,000 个细胞，3 个样本，`cell_type` 三类），用 R 写入器的 `add_hla()` 建网络，同时**不用写入器的函数**（不用 igraph、不用 stringdist）另算一遍：同长度的序列逐字母比较 Hamming 距离 1，用并查集求连通分量，对两条链、最小基序大小 2 到 10、"显示孤立点"开与关共 18 个视图各数出节点、边、基序数，写成 `tests/specialist-fixtures/motif-reference.json`。

| 对法 | 数据 | 结果 |
|---|---|---|
| 写入器的清单数字对另算的数 | fixture-motif.cnx | TRA 240 个节点 / 0 条边；TRB 1,369 个节点 / 714 条边 / 819 个连通分量；与参考相等（make-motif.R 里断言） |
| 页面（vitest）对参考 | 两条链 x 18 个视图，共 36 个 | 每个视图的可见节点数、`lines.segments`（边条数）、基序数与参考相等；默认视图的节点数等于清单的 `n_shown`（TRB 514，默认最小基序 4） |
| 页面（真 Chrome e2e）对参考 | 同一夹具，TRB，最小基序 2、3、4、6、10 各开关孤立点 | 节点、边、基序数、读数文字 "N motifs, M nodes, K edges" 与参考相等；滑块和开关改变视图期间 `requests` 没有增加（网络由写入器一次建好，页面只选显示哪些） |
| 页面（vitest）对 tiny 样例 | tiny.cnx（TRB 6 节点 / 3 边 / 3 分量 / 2 基序，默认最小基序 2 显示 5 个） | 相等 |

节点直径：`2 x min(8 x sqrt(n), 40) x 比例`，n <= 25 时面积与细胞数成正比；夹具里最小 16、最大 80（比例 1，探针 `stats().network.diameters`）。

### 耗时

**未测。** 夹具只有 1,369 个节点，没有真实的大网络，页面首次画出、滑块改动的耗时没有量，不给数字。整个 hla.e2e.mjs（9 个用例，含启动 R 服务和浏览器）在 SwiftShader 下约 65 s，包括 30 s 以上的滑块循环，不是预算。

### e2e

`tests/e2e/specialist/hla.e2e.mjs`：HLA-C-01 至 HLA-C-07 共 9 个用例（契约编号是我定的，见 contracts.md "T 组覆盖"）全部通过。

## T-04 Trekker

机器与时机同上：**有其它任务同时在跑**（Builder、Expression、ST2）。

### 对数值参考

数据是真的：`inst/extdata/examples/demo_trekker.crb`（1,000 个核、3 个 Trekker 连续字段、50 张定位证据图、3 张示例图、Moran's I 12 行、QC 23 项，条码、cell_type、cluster、UMAP、物理坐标、表达矩阵都是它自己的）。**组织学图片是假的**：demo 里没有图片，`make-trekker.R` 画了一张 190 x 190 的合成 PNG 来测图片图层（见 issues-specialist.md 第 0 节）。参考 `tests/specialist-fixtures/trekker-reference.json` 由 `make-trekker.R` 从旧的 R 对象直接数出，不经过写入的文件，也不用 TS 里的函数。

| 对法 | 数据 | 结果 |
|---|---|---|
| 页面（vitest）对参考 | fixture-trekker.cnx，1,000 个核 | 并排两个面板各 1,000 个点且行号相同；第 1、2、3、500、1000 个核的物理坐标、UMAP 坐标、条码对参考相等；8 个细胞类型的图例计数（Astro 63、DG 77、ExN 372、InN 245、Micro 22、Neuron 89、Oligo 109、OPC 23）与参考相等；cluster 18 个等级 |
| 同上，连续着色的范围 | 基因 Dgkb | 范围 0 至 3.4657359（取自表达矩阵）；Trekker 字段 spatial_purity 0 至 1、xspace_concordance 0 至 1、position_confidence 0.003 至 0.658（清单声明的范围，与参考相等）；数值元数据 Myelination -0.31628 至 1.70266 |
| 同上，过渡 | 滑块 0、0.5、1、0.25、0 | `coords` 对另算的帧（UMAP 外框与物理外框的较小缩放比、中心对齐）加线性插值相等；GPU 缓冲只上传一次坐标 |
| 同上，淡化 | 最不可信的 20% | 恰好 200 个核被淡化，与另按 prop_top 稳定排序数出的集合相同 |
| 同上，检查器与 QC | 第 1、2、3、500、1000 个核；11,886 核的 QC 记录 | 条码、位置、Bead noise、Spatial barcodes、UMIs in the top bead cluster 与参考相等；六张统计卡的数值（100.00%、100.00%、84.98%、62.43%、22.56%）、位置表（1,785 / 7,420 / 1,755 / 527 / 399）、Moran 12 行及排名、来源行与参考相等 |
| 页面（真 Chrome e2e）对参考 | 同一夹具，加 tiny 样例（60 个核） | 14 个用例全部通过：并排、框选在两个面板里同数（734 个）、视图切换、过渡（5 次移动；0.5 处点选）、着色、检查器、QC 与 Moran、淡化与证据标记、图片 |

过渡期间的 GPU 上传（真 Chrome e2e，`controls.gpu`）：滑块移动 5 次，`bufferUploads` 多 5 次、`bufferBytes` 多 5,000 字节，即每次移动 1,000 字节（每个核一个字节的标志位：画不画、选没选），**没有坐标上传**（一套坐标是 8,000 字节）。渲染器的像素测试（render.test.ts）单独验证：改 `mix` 只改一个 uniform，两套坐标留在 GPU 上，`bufferUploads` 不变。

### 耗时

**未测。** 夹具只有 1,000 个核，页面首次画出、过渡滑块的帧时间都没有量，不给数字，也不说比旧 Viewer 快。trekker.e2e.mjs 整个文件（14 个用例，含启动 R 服务和浏览器）在 SwiftShader 下 49.9 s，不是预算。

### e2e

`tests/e2e/specialist/trekker.e2e.mjs`：TRK-C-01 至 TRK-C-08 共 14 个用例全部通过；`npm run e2e:specialist` 把四个专科 e2e 文件都列进去。
