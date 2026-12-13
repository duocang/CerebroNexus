# 闸门 B 评审（Builder 骨架）

日期 2026-12-13。被评审的代码：`rebuild/main`（`5e8ffdf4d`）加本分支两处改动：一处是**测试发现的真实缺陷的修复**（`25b8e3b69`，见条件 4），一处是测试和量测工具（`c3b210fdc`，后面 `eeca82c98` 只给量测驱动加 `R_LIBS`，见"改了什么"）。判定标准是 `spec.md` 第 13 节"闸门 B"的五项，预算数字来自第 10.5 节"Builder 的流程"。

## 结论

**五项里两项通过（条件 1；条件 4 在修复后），三项不通过（条件 2、3、5）。** 所以按规格第 13 节，Builder 的配置面板（B-10 起）现在不该开始，先定下面三项的设计。

| 项 | 判定 | 一句话 |
|---|---|---|
| 1. 小、中、大三档，全部默认值，3 次点击到打开 App | **通过** | 三档（visium-prostate、xenium-prime、1m）都是 3 次点击（添加文件、构建、打开 App）、2 个系统对话框（选文件、选输出文件夹）、没有确认步骤，构建成功，打开的 App 应答。用时不是这一项的判定内容（负载下：小 83 秒、中 210 秒、大 5,530 秒） |
| 2. 文件访问计数（第 10.5 节） | **不通过（四小项里两项不满足）** | 满足：没有整文件哈希；同卷时产物字节只写一遍（三档的产物文件全部是缓存文件的硬链接）。不满足：①Seurat 源文件被读 3 遍（probe、ingest、expression 各一个工作进程各读一遍整个 RDS，每遍约 1.1 倍源），不是 1 遍；h5ad（1m）的 probe 和 ingest 只读 0.02、0.03 倍源，但整条路径的读字节是 16.5 倍源（切片中转，与 E-26 同）；②产物被读回（块写完后 MD5 读回，已知偏差；另外默认路径多出的 `groupstats` 步骤把表达块再读一遍，约 1.0 倍产物，1m 上用 1,099 秒） |
| 3. 大档 h5ad 的"可以开始配置" | **不通过（差一个数量级）** | 1m 从选好文件到"可以配置"，负载下 124.3 秒；同一机器状态下（运行前后各 3 次）只读 obs 和 var 10.8 到 13.9 秒（6 次中位 11.8），预算 1.5 倍是 17.6 秒，实测是它的 10.6 倍；对"适配器总计"（6 次中位 32.2 秒）是 3.9 倍。机器不忙时只能由两处旧数估计：probe 3.8 秒加 ingest 7.9 秒（E-26）对只读 obs 和 var 的 1.5 秒（E-04）约 8 倍，加上两个工作进程各自载入包的时间更多，**这一条估计没有在空闲机器上实测** |
| 4. Builder 保存的 `recipe.json` 调 `buildCerebro()`，产物逐字节相同 | **通过（修复后）；修复前不通过** | 测试发现一处真实的不同：清单里组统计的排列顺序随"哪个步骤先算了哪一列"而变，两个 `manifest.json` 与 `fingerprint` 因此不同，数据块文件逐字节相同。已改 `cnx_assemble_parts.R` 一行（按列排序），assemble 步骤版本升到 2。修复后 2 个数据集（Seurat + h5ad）的整个 App 目录逐字节相同，只有 `build.json` 的 `created`（写入时间）按规格允许不同。进 CI 的测试用很小的数据集；另在 visium-prostate 上手工跑了同一个流程（见下），也逐字节相同 |
| 5. 调度部分加 Builder 服务端骨架，合计不超过约 4,000 行 | **不通过** | 最窄口径（配方、步骤框架、缓存、任务、发布加 `buildCerebro()` 入口，加全部 `bapp_*`）4,724 行（多 18%）；中口径 6,839；宽口径（你的粗算口径）7,885，含 ingest 8,328（约 2 倍）。`bapp_*` 单独 2,478 行，已经占 4,000 的 62% |

**机器负载**：这些测量都在别的代理同时跑 e2e 和构建时做的，Windows 整机 CPU 占用（`Win32_Processor.LoadPercentage`，瞬时取样）：visium-prostate 运行前 85%，xenium-prime 运行前 56%，1m 运行前 85% 到 90%，运行中取样 81% 到 100%，运行后 87% 到 91%（1m 的 92 分钟里别的任务一直在跑）。**所有计时都是"负载下"的参考数**，不能当预算判定的唯一依据；条件 3 的判定靠的是比值（分子分母在同一状态下量），并且差一个数量级，不会因负载翻转。

## 怎么量

- 机器：i9-12900K，128 GB，Windows 11 Pro 10.0.26300，R 4.6.1（`C:\R\R-4.6.1`），Chrome 158，Node 22.23.1，Python 3.12.2。
- 代码：`R CMD INSTALL --no-docs --no-test-load` 装到 `C:\Users\wangx\Projects\catch\rebuild\gb\lib`（本分支 `c3b210fdc` 的 R 代码），Builder 和它的工作进程都用这个库（`CNX_E2E_LIB`、`R_LIBS`）。
- 驱动：`tools/perf/builder/measure.mjs --entry new`（旧 Builder 同一套工具，S-20）：Playwright 加系统 Chrome（无头），像人一样点；Builder 的 R 进程放进 `tools/perf/build/iomon.py`（Windows Job Object，累计读写字节含所有子进程，每 0.25 秒记一行常驻内存之和）。系统文件对话框用 `tools/perf/builder/new-setup.R` 里的替身：等 500 毫秒再回答，写日志（问、答时刻）；输出文件夹的替身立刻回答同一个目录；"打开 App"的目标是只会回答 `ok` 的替身服务（`new.mjs` 现在真的点 Open App，开出弹窗，核对页面是 `ok`，再关掉；这样"3 次点击"是点出来的，不是推算的）。
- 数据：`C:\Users\wangx\Projects\data\large-examples\` 下 `visium-prostate/builder/prostate_seurat.rds`（188 MB）、`xenium-prime/builder/xenium_prime_seurat.rds`（183 MB，旁边的 `morphology.*` 不加：默认路径只有一个文件）、`1m/builder/mouse_brain_1m.h5ad`（3.78 GB）。三个数据集都是"一个数据集、全部默认值"，不改任何设置。
- 次数：每档**一次**（1m 按要求只跑一次）。
- 原始数据：`C:\Users\wangx\Projects\catch\rebuild\gb\perf\gb\<数据集>-01\`（`result.json`、`build\series.tsv`、`build\dialogs.log`、`product\`），命令输出 `...\perf\{prostate,xenium,1m}-1.out`，各步骤的耗时来自缓存里的 `step.json`，各步骤的读写字节由 `catch\rebuild\gb\step_windows.py` 按步骤起止时刻切 `series.tsv`。

## 1. 三档、全部默认值、3 次点击

| 项 | visium-prostate（小） | xenium-prime（中） | 1m（大） |
|---|---|---|---|
| 源 | RDS 188 MB | RDS 183 MB | h5ad 3.78 GB |
| 点击 | **3**：添加文件、构建、打开 App | **3**：同左 | **3**：同左 |
| 系统对话框 | **2**：选文件、选输出文件夹（`dialogs.log`：各问一次；"第二次构建不再问"B-08 的 e2e 另有断言） | **2** | **2** |
| 确认步骤 | **没有**（点击列表里只有这三次；构建按钮一直可用） | **没有** | **没有** |
| 结果 | 构建成功，产物 133 个文件 112,355,584 字节，Open App 弹窗应答 `ok` | 构建成功，189 个文件 161,151,664 字节，应答 `ok` | 构建成功，7,363 个文件 2,583,702,283 字节，应答 `ok`；峰值内存（各进程常驻之和）4.56 GB，最多 6 个进程 |
| 选好文件到"可以配置" | 35.9 秒 | 47.2 秒 | 124.3 秒 |
| 点构建到构建完成 | 47.5 秒 | 162.3 秒 | 5,405.5 秒（90.1 分钟） |
| 选好文件到构建完成 | 83.4 秒 | 209.6 秒 | 5,529.9 秒（92.2 分钟） |
| 旧 Builder（`baseline-builder.md`，S-20） | 点击 6、对话框 2、101.2 秒 | 6、2、70.1 秒 | 6、2、1,012.2 秒 |

**点击数、对话框数、确认数**：三个都按预算（3 次，没有确认）。小、中两档的点击是 `measure.mjs` 在页面上点出来的并计数，不是推算；日志在 `result.json` 的 `click_list`（`["add files","Build","Open App"]`）。

**用时只是参考，且有一处看上去比旧 Builder 慢**：中档 209.6 秒对旧 70.1 秒。这是在整机 CPU 56% 到 100% 时测的，旧数在 20% 到 46% 时测的，所以不能下结论；但值得查的是下面两点，它们与负载无关：

- 点构建之后有一段"等"：`waiting`（等所有数据集 `ready`，即 `expression` 写完）小档 19.9 秒，中档 70.3 秒。数据集到 `configurable` 时 `expression` 才开始（`ingest` 之后），用户零配置地点构建，等的就是它。
- 默认路径多出一个 `groupstats:<列>` 步骤：`expression` 在默认的分组列补全之前已经算完，补全后配方里的分组列统计没有，要再起一个工作进程读一遍表达块：visium-prostate 15.8 秒、xenium-prime 55.4 秒（`step.json` 的 `seconds`，负载下）。这是第 10.5 节"提前计算已完成时，从点构建到完成"之外的、默认路径的固定开销；要去掉需要让 `expression` 知道默认分组列（决定留给你）。

**1m 的用时（负载下，只是参考）**：整条路径 5,530 秒，其中 `expression` 4,183 秒、默认路径多出的 `groupstats` 1,099 秒、`assemble` 40 秒、`package` 29 秒（`step.json`）。对照：旧 Builder 同一数据集 1,012 秒（S-11/S-20，机器 CPU 20% 到 46%），新引擎 `buildCerebro()` 1,668 秒（E-26，CPU 15% 到 41%）。这次整机 CPU 81% 到 100% 的 92 分钟里别的任务一直在跑，所以 3.3 倍于 E-26、5.5 倍于旧 Builder 的数**不能当作"超出 2.5 倍预算"的证据**，也不能当作满足；需要在空闲机器上重测才有结论（第 10.5 节"构建"表 1m 一行已经是 E-26 的数）。耗时的构成与 E-26 同：`expression` 第 1、2 遍的 55 GB 写入占了绝大部分。

## 2. 文件访问计数

| 小项 | 判定 | 证据 |
|---|---|---|
| 没有整文件哈希 | **满足** | 代码：源文件的身份是大小、修改时间、文件编号（`R/eng_source_identity.R`），`R/eng_*.R` 里 `digest` 只用在缓存目录名（`eng_cache.R:112`）。字节上：probe、ingest、expression 三个窗口各读约 1.1 倍源（下表），正好是三次 `readRDS` 加载入包，没有为哈希多出的一遍；h5ad 的 probe 和 ingest 窗口只读 0.02、0.03 倍源（见下） |
| 同卷时产物字节只写一遍 | **满足** | 两档的产物目录里**每一个文件的硬链接数都大于 1**（visium-prostate 133/133 个文件、112,355,584 字节；xenium-prime 189/189 个、161,151,664 字节）：产物是缓存里那份的硬链接，没有再写一遍。Job Object 的写字节是产物的 3.0 倍和 3.2 倍，与 E-26 同一代码"默认并行压缩"那组（2.99、3.19 倍）相同，那是进程间管道字节（`measure-engine.md`），不是落盘字节。**缓存与输出不在同一个卷（要写两遍）没测** |
| 产物不读回 | **不满足** | ①每个表达块写完后用 `tools::md5sum` 读回算哈希（`R/cnx_expr_parallel.R:45`），E-26 已记为已知偏差；②默认路径多出的 `groupstats` 步骤读表达块：visium-prostate 读 115.7 MB，产物 112.4 MB（≈1.0 倍产物），xenium-prime 163.3 MB，产物 161.2 MB（≈1.0 倍）。清单层校验不读数据（0.1 秒，`measure-build.md`） |
| 源文件读一遍 | **不满足（Seurat RDS）；h5ad 未能单独量出** | 按步骤切 Job Object 读字节（下表）：`probe`、`ingest`、`expression` 是三个工作进程，各自 `readRDS` 整个源，每个读 1.1 倍源（含载入包约 20 MB），**合计读源 3 遍**。预算是 1 遍。E-26 里 `buildCerebro()` 在一个进程里读 1 遍，是因为这三步在同一进程里共用了打开的源；Builder 的任务队列让每一步一个新进程（`spec.md` 6.9），这个共用没有了 |

按步骤切开的读写（visium-prostate / xenium-prime；读、写是该步骤起止时间窗内整个 Builder 的字节，窗内只有这一个任务在跑，Builder 主进程的读写很小）：

| 步骤 | 用时（秒） | 读（MB，倍源） | 写（MB） | 用时（秒） | 读（MB，倍源） | 写（MB） |
|---|---:|---:|---:|---:|---:|---:|
| probe | 11.8 | 208.1（1.10） | 0 | 11.1 | 193.4（1.06） | 0 |
| ingest | 14.1 | 209.6（1.11） | 1.8 | 22.6 | 206.0（1.13） | 4.3 |
| expression | 20.2 | 581.3（3.08） | 333.3 | 69.5 | 741.1（4.05） | 508.1 |
| groupstats | 15.8 | 115.7（0.61） | 1.9 | 55.4 | 163.3（0.89） | 1.4 |
| assemble / package | 0.4 / 0.2 | 0 / 1.1 | 0 | 2.7 / 2.4 | 0.1 / 0.1 | 0 |

`expression` 的 3.08 与 4.05 倍里 1 倍是源，其余是块的 MD5 读回和进程间管道字节（与 E-26 的分解一致）；没有进一步拆开。整条路径的读写：visium-prostate 读 1.25 GB（6.6 倍源）、写 0.34 GB（3.0 倍产物）；xenium-prime 读 1.43 GB（7.8 倍）、写 0.51 GB（3.2 倍）。旧 Builder 同样两档的"读入加构建"读 15.4、5.9 倍，写 5.9、4.7 倍产物（`baseline-builder.md`），所以比旧的少，但距预算（读 1 遍）还远。

**h5ad（1m）**：`probe` 窗口读 93.9 MB（0.02 倍源），`ingest` 窗口读 122.7 MB（0.03 倍）、写 28.7 MB：只读元数据，矩阵不碰，这两步不构成"多遍读源"。`expression` 窗口读 59,606 MB（15.8 倍源）、写 55,058 MB：第 1 遍读源，同时把 26 亿个值写进 1,024 个切片临时文件，第 2 遍读回切片再压缩，加上 Windows 的管道字节；源的那一遍（E-26 量出 4.4 GB，1.16 倍源）在这个窗口里**分不出来**，Builder 里没有单独量。`groupstats:seurat_clusters` 窗口读 2,604 MB（≈ 1.0 倍产物 2,584 MB）、用 1,099 秒：把表达块读回一遍。整条路径读 62.6 GB（16.5 倍源）、写 55.1 GB（21.3 倍产物）、峰值内存 4.56 GB；E-26 同代码读 59.4 GB（15.8 倍）、写 55.1 GB（21.3 倍）、峰值 2.71 GB，所以字节上与 `buildCerebro()` 基本一致（多出的约 3 GB 读与 `groupstats` 那一遍的 2.6 GB 加多个工作进程的包载入相当，没有逐项核对）。产物 7,363 个文件**全部**是缓存文件的硬链接。h5ad 的"源读一遍"能确认的只有：probe、ingest 不碰矩阵；矩阵读一遍由 E-26 的数支持，不是这次在 Builder 里测出的。

## 3. 大档 h5ad 的"可以开始配置"

分子：新 Builder 里 1m 从替身对话框回答（选好文件）到 `ingest` 结果落盘（行状态变 `configurable`，规格 6.11）。由 `build/dialogs.log` 和缓存里的 `step.json` 算出（页面上 `configurable` 出现在 `ingest` 结果落盘后约 3.7 秒，是轮询间隔，见下表的页面值）：

| 段 | 秒 | 说明 |
|---|---:|---|
| 选好文件到 probe 结果落盘 | 51.8 | `probe` 的 `step.json` 记 45.9 秒，余下约 5.9 秒是队列起工作进程、载入包 |
| probe 结果到 ingest 结果落盘 | 67.3 | `ingest` 的 `step.json` 记 62.6 秒，余下约 4.7 秒是起工作进程、载入包 |
| 合计（日志算出） | 119.0 | |
| **页面上看到该行变 `configurable`（`measure.mjs` 的标记，采用这个数）** | **124.3** | 比日志多约 5 秒：页面轮询和 `bld_state` 的往返 |

分母（同一机器状态下，用 E-04 的方法，`catch\rebuild\gb\time_meta.R`，新进程、装好的包；1m 运行前 3 次、运行后 3 次，共 6 次）：

| 项 | 3 次（秒） | 中位 | 1.5 倍 | 分子除以分母 |
|---|---|---:|---:|---:|
| 只读 obs 和 var（`.h5adReadDataFrame` 两次） | 前 13.9、11.0、11.4；后 12.8、12.1、10.8 | 11.8 | 17.6 | **10.6 倍**（124.3 ÷ 11.8） |
| 适配器总计（`probe`、`cell_names`、`meta`、`embeddings`） | 前 38.6、31.9、32.5；后 32.8、26.4、29.2 | 32.2 | 48.3 | 3.9 倍 |

另一组在更早的、整机 CPU 51% 到 97% 的状态下量的分母：只读 obs 和 var 8.1、8.5、10.9 秒，适配器总计 26.0、22.4、29.1 秒。对照 E-04（机器不忙）的 1.5 秒和 1.9 秒，同一方法在负载下慢 6 到 17 倍，所以**分母本身随负载剧烈变化**，这是只能报比值的原因。

判定：不论用"只读 obs 和 var"还是"适配器总计"作分母，都超出 1.5 倍预算：分别是 10.6 倍和 3.9 倍（用最小的分母值 10.8 秒和 26.4 秒也是 11.5 倍和 4.7 倍；用最大的 13.9 秒和 38.6 秒是 8.9 倍和 3.2 倍）。**空闲机器上的比值没有测**；用 E-26 的空闲机器数粗估（`probe` 3.8 秒、`ingest` 7.9 秒，合 11.7 秒，对 E-04 的 1.5 秒）约 8 倍，不含两个工作进程各自载入包和队列调度的时间。差一个数量级，按这两个估计都不会落进 1.5 倍。

时间花在哪（负载下，1m）：`probe` 用 45.9 秒是一个单独的工作进程，这一步只回答"这是什么文件"；`ingest` 62.6 秒要读 obs、var、全部降维，再把每个元数据列写成暂存片段（130 万行）。预算的字面是"不超过只读元数据所需时间的 1.5 倍"，两步合起来要做的是读元数据、写暂存、起两次进程，按现在的任务划分落不进 1.5 倍。

**给你定的设计问题**：①`probe` 和 `ingest` 对 h5ad 合成一个任务（省一次起进程和载入包，各约 5 秒，负载下）；②"可以开始配置"不等 `ingest` 写完全部暂存，而是 `probe` 加列名与类型、降维列表就够页面开始配置（页面首先要的是列清单），元数据值在后台写；③把预算改成与 `ingest` 的下限一致的数。

## 4. 配方到产物逐字节相同

测试：`tests/testthat/test-bapp-recipe-bytes.R`（可进 CI：用 `inst/extdata/examples/pbmc_seurat.rds`（80 个细胞）和 `tests/testthat/fixtures/anndata/small_csr.h5ad`（120 个细胞），不依赖大数据；没有 Seurat、mirai、processx、rhdf5 时跳过）。

做法：Builder 的工作区（`bapp_test_ws`）添加两个数据集、全部默认值；构建按钮（`bapp_action_build`，输出文件夹由替身回答）；取 `bld_state.recipe`（规格："与 `recipe.json` 同一份字节"，测试里断言它等于 `eng_recipe_json(ws$recipe)`）写成 `recipe.json`；把 Builder 的 App 目录挪走，**同一份未改的配方**交给 `buildCerebro(<recipe.json 的路径>, cache = 一个新的空缓存)`，在同一个输出位置再建一次；然后比较两个目录：文件和目录的集合，每个文件逐字节（`readBin` 整个文件比较，不是只比大小或清单里的哈希），两边的指纹。

**发现并修复了一处真实的不同**（修复前这个测试失败；`explore_bytes.R` 保留了两份产物，在 `catch\rebuild\gb\bytes\`）：

- 不同的只有 `datasets/pbmc_seurat.cnx/manifest.json`（以及由它得到的 `config.json` 里的指纹 `cnx1-dcccdc22…` 对 `cnx1-64235e02…`）。h5ad 那个数据集和所有数据块文件逐字节相同。
- 原因：清单 `expression[0].groupstats` 里两列统计（列 id 003 和 005）的**顺序不同**，两个文件各自的内容相同。统计由 `expression` 步骤在读块时按"当时配方里的分组列"算（Builder 里是配方顺序），其余由 `groupstats` 步骤后补（`buildCerebro()` 里按列名排序）；`assemble` 按到达顺序写进清单。这一机制由单元测试按"两种来源、两种顺序"复现；Builder 那次里每一列具体来自哪一路，没有逐列核对。读取端按列 id 查，不依赖顺序，所以界面没有任何症状，只有"字节相同"这条规格要求暴露了它。
- 修复：`R/cnx_assemble_parts.R` 的 `cnx_asm_expression()` 在写清单前按列 id 排序（一行）；`assemble` 步骤版本从 1 升到 2（`R/eng_steps_defs.R`），已有缓存里旧顺序的 `assemble` 结果不会被拿来用。回归测试在 `tests/testthat/test-eng-groupstats.R`：同一批列，一边在读块那一遍里算（配方里的列反序），一边由 `groupstats` 步骤后补（片段顺序反序），清单字节必须相同；修复前这个测试失败（`"001" "000"`），修复后通过。
- 相关的未解决点：`expression` 步骤的键里**没有**分组列（`fields = source, expression.assay, expression.layer`），而它算哪几列的统计取决于运行时的配方。同一个键的结果可以带不同的统计（Builder 里先算完时配方里还没有默认分组列）。装配现在不受影响（后补的步骤补齐、顺序排好），但这是缓存键与内容不完全对应的隐患，没有改。

**什么不能"逐字节相同"，以及为什么**：`build.json` 的 `created` 是写入时间（`R/cnx_writer.R` 的 `cnx_write_build_json`），两次构建必然不同；它不在清单和指纹里（`build.json` 是 `extra_ok`）。测试对 `build.json` 逐字段比较，只忽略 `created`，其余字段（`tool_version`、`r_version`、`qs2_version`、`platform`、`fragment`、各 `note`）必须相等。没有其他非确定字段：`config.json`、`app.R`、各数据块、清单、指纹都逐字节相同。测试里另有一个测试检查比较函数本身：改一个字节、少一个文件、改 `build.json` 的其他字段都被发现，只改 `created` 不被发现，没有为让测试通过而放宽。

**结果（修复后）**：2 个数据集、17 个断言全过（`catch\rebuild\gb\test2.log`；合并 `rebuild/main` 之后的树上又跑一次，17 个全过，`test3.log`）；`test-eng-groupstats.R`、`test-eng-steps.R`、`test-eng-assemble.R`、`test-cnx-assemble.R` 在修复后全过（`gs-after.log`，`test-cnx-assemble.R` 有 1 个原有的跳过："no stat on this system"）。

**visium-prostate（手工，不进 CI，数据不在仓库）**：用同一个脚本（`catch\rebuild\gb\explore_bytes.R`，`CNX_SRC` 指向 `prostate_seurat.rds`，用的是修复后的代码）：Builder 的 App 目录与 `buildCerebro(recipe.json, 新缓存)` 的 App 目录都是 133 个文件、112,355,584 字节，比较函数返回空（无任何不同；`config.json` 与清单、指纹都相同；只有 `build.json` 的 `created` 被允许不同）。产物保存在 `catch\rebuild\gb\bytes-prostate\{builder-app,headless-app}`，日志 `explore_prostate.log`。这是一次手工运行，没有写成测试。

**没覆盖**：带 `output.login` 的 App（密码和随机口令每次不同，不可能逐字节相同，规格 6.7.2 也没有要求）；多个预设、分析（markers、pathways）步骤打开时的产物；Builder 里有用户编辑（改名、改颜色）时的配方。

## 5. 调度部分加 Builder 服务端骨架的行数

口径：`R/eng_*.R` 和 `R/bapp_*.R` 的每一个文件各归一类，数**不是空行也不是注释行**的行（注释行指第一个非空白字符是 `#` 的行，roxygen 的 `#'` 也算注释；`}` 单独一行算代码）。脚本：`tools/perf/builder/count-skeleton.R`（在包根目录 `Rscript tools/perf/builder/count-skeleton.R`），输出在 `catch\rebuild\gb\count-skeleton.out`。我的总数是 10,135 行（`eng_*` 7,657、`bapp_*` 2,478），你的粗算 10,062（差 73 行，口径细节不同，`bapp_*` 的 2,478 一致）。

| 类 | 文件（代码行） | 行数 |
|---|---|---:|
| **dispatch**（规格点名的：配方、步骤框架、缓存、任务、发布，加 `buildCerebro()` 入口） | `eng_recipe` 306、`eng_steps` 267、`eng_steps_defs` 111、`eng_steps_run` 119、`eng_cache` 190、`eng_progress` 79、`eng_jobs` 349、`eng_budget` 109、`eng_precompute` 174、`eng_publish` 168、`eng_build` 371、`eng_util` 3 | 2,246 |
| **package**（App 目录文件、报告、登录、内存对象、导出入口） | `eng_package` 126、`eng_report` 148、`eng_login` 179、`eng_object` 36、`eng_export` 282 | 771 |
| **rules**（由配方和暂存数据定的默认值、问题列表、调色板） | `eng_defaults` 362、`eng_issues` 811、`eng_palette` 171 | 1,344 |
| **bodies**（既不是分析也不是源适配器的步骤体） | `eng_steps_probe_ingest` 79、`eng_steps_assemble` 357、`eng_steps_expression` 73、`eng_steps_attach` 314、`eng_attach_table` 223 | 1,046 |
| adapter（规格排除：源适配器） | `eng_source` 259、`eng_source_h5ad` 232、`eng_source_identity` 86、`eng_source_sce` 309、`eng_source_seurat` 183、`eng_source_spatialdata` 6 | 1,075 |
| analysis（规格排除：分析函数） | `eng_steps_analysis` 256、`eng_steps_markers` 403、`eng_steps_groupstats` 73 | 732 |
| ingest | `eng_ingest` 214、`eng_ingest_content` 179、`eng_ingest_spatial` 50 | 443 |
| **builder**（Builder 服务端骨架） | `bapp_add` 248、`bapp_app` 301、`bapp_build` 361、`bapp_jobs` 118、`bapp_pick` 343、`bapp_preview` 92、`bapp_queue` 318、`bapp_sources` 196、`bapp_state` 174、`bapp_sync` 327 | 2,478 |

三种读法，各给不含和含 ingest 两种（ingest 不在 dispatch 里，"含"是加上 `eng_ingest*` 的 443 行）：

| 读法 | 包含的类 | 不含 ingest | 含 ingest | 对 4,000 |
|---|---|---:|---:|---|
| 窄 | dispatch + builder | **4,724** | 5,167 | +18%，+29% |
| 中 | dispatch + package + rules + builder | 6,839 | 7,282 | +71%，+82% |
| 宽（你的粗算口径：所有 `eng_*` 去掉源适配器、分析函数，加 `bapp_*`） | dispatch + package + rules + bodies + builder | **7,885** | 8,328 | +97%，+108% |

**分支后来合并了 `rebuild/main`（`4633a7424`，17:03，在这些测量之后）**，上表是合并前（`eeca82c98`，即 `5e8ffdf4d` 加本分支改动）的树。合并后 `eng_*`、`bapp_*` 又多了约 280 行（`bapp_*` 2,608，`eng_*` 7,804），同一脚本的结果：窄口径 4,862（含 ingest 5,350），中口径 6,977（7,465），宽口径 8,027（8,515），输出在 `catch\rebuild\gb\count-skeleton-merged.out`。判定不变。

**判定：不通过。** 最窄的读法（只算规格点名的几类加入口）4,724 行也比约 4,000 多 18%；要通过只有把 Builder 骨架里的 `bapp_pick`（343，系统对话框）、`bapp_sources`（196，读根目录检查）、`bapp_add`（248）算成"不是骨架"，这与"Builder 的服务端骨架"不符，我不这样算。规格里这个数写的是"推测"。

## 没做、没测的

- **空闲机器上的时间**：所有计时都是负载下的（整机 CPU 56% 到 100%）；条件 3 在空闲机器上的比值、1m 整条路径的用时（对"不慢于旧导出的 2.5 倍"）、中档比旧 Builder 慢的原因（负载还是 `waiting` 加 `groupstats`）都没有结论。
- 条件 3 只测了 1m（一次）；eae、allen 没测。
- 条件 2：缓存与输出在不同卷（应写两遍）；h5ad 里"源只读一遍"没有在 Builder 里单独量出（只有 probe、ingest 不碰矩阵这一点是量出的）；eae；把 Seurat 的三次读合成一次后的字节数。落盘字节（而不是 Job Object 的调用字节）只用硬链接数间接核对了产物，没有拿 ETW 之类的工具量。
- 条件 1：visium-prostate、xenium-prime、1m 各只跑一次，没有重复；没有 eae（旧 Builder 在 eae 上构建失败，新 Builder 未试）；没有真的启动 App（替身，与 B-08 一样，只证明链接被点开、替身应答）；没有保存和打开 Project（新 Builder 还没有，规格 6.10 的保存和打开流程预算整行未测）。
- 条件 4：不覆盖带登录的 App、有用户编辑的配方、多于 2 个数据集（CI 测试）、1m 和 xenium-prime 的回放。
- 第 10.5 节"Builder 的流程"表里与闸门 B 五项无关的行：配置没变时再点构建（5 秒内）、只改名字颜色后构建、提前计算已完成时的构建、改颜色到预览更新，这次没有量。
- `npm run build && npm run all`：本分支没有改 TypeScript，没有跑；规则检查 `rebuild rules: no violations`（对 `25b8e3b69`、`c3b210fdc` 之后的树；其后只改了一个 `.mjs`）。

## 对"通过后才开始 B-10"的建议

闸门 B 的五项现在**不能**全部写通过，规格 13 节的话是"五项都过才继续做配置面板"、"任何一个闸门不过就停下来改设计"。建议的顺序（改动小的在前，每一项都能单独量）：

1. **条件 4**：已经修好并有测试，合并 `25b8e3b69`。同时决定要不要让 `expression` 步骤的键带上它算统计的列（缓存键与内容对应的隐患）。
2. **条件 2 的"源读一遍"**：先决定是接受"RDS 读三遍"还是改设计。可选的改法：Seurat/SCE 的 `probe`、`ingest`、`expression` 在同一个工作进程里连续做（一个源一个任务，三步共用打开的对象，这样 RDS 只读一遍），代价是任务粒度变粗、取消和进度要按阶段报告；或者让 `probe` 只读文件头（RDS 做不到：要反序列化整个对象才知道里面有什么）。h5ad 不受影响。
3. **条件 3**：不是调参能解决的，差一个数量级。要在 6.11 的"可以开始配置"的定义和预算之间二选一：把状态 `configurable` 提前到 `probe` 加列清单之后，或者把预算换成与 `ingest` 的下限一致的数（读元数据 + 写暂存 + 起两个进程）。需要你定，因为它改的是页面从什么时刻起让人配置。
4. **默认路径的 `groupstats` 步骤**：中档多花 55 秒，让 `expression` 步骤读到默认的分组列即可去掉。
5. **条件 5**：4,000 是推测；最窄读法 4,724，宽读法 7,885。要么把预算改成实测基线（并写明口径，例如"窄口径 5,000 行"），要么指出哪些文件可以删（`eng_issues` 811 行是最大的一块）。我不建议为了过这一条去拆文件或挪文件。
6. 机器空闲时把三档各重跑一次（`measure.mjs --entry new`，命令见上；1m 约 30 分钟，E-26 在 CPU 15% 到 41% 时 1,668 秒），得到不受负载影响的条件 3 比值和整条路径用时。这不会改变条件 2、3、5 的判定。

在 1 到 3 定下来之前，不建议开始 B-10 以后的配置面板：条件 3 和 2 的改法会改任务划分和状态定义，面板建在上面会返工。

## 改了什么

- `R/cnx_assemble_parts.R`、`R/eng_steps_defs.R`：条件 4 的修复（`25b8e3b69`），回归测试在 `tests/testthat/test-eng-groupstats.R`。
- `tests/testthat/test-bapp-recipe-bytes.R`：条件 4 的测试（`c3b210fdc`）。
- `tools/perf/builder/count-skeleton.R`：条件 5 的行数脚本。
- `tools/perf/builder/new.mjs`：驱动现在点 Open App、核对弹窗；给工作进程设 `R_LIBS`（不设则任务队列的工作进程找不到装在非默认库里的包，第一次尝试因此 20 分钟没有任何任务开始，已杀掉重来）。

## 所有者对遗留问题的决定（2026-12-13，分支 `rebuild/gb-followup`）

状态：1、2、4、6 做完并提交（分支 `rebuild/gb-followup`）；3、5 当时只定了设计（机器重启，不再开长测试），后来在分支 `rebuild/gb-values` 做完代码，各自的"做了什么"写在下面两条的末尾。

1. **预算形式 `T_start + 1.5 × T_adapter` 接受。** 规格 10.5 已写明两个量各指什么、怎么量（`tools/perf/builder/time-adapter.R`，新增，在装有包的库上跑，只在 3 KB 级的小 h5ad 上试过能出数，1m 未测）。条件：GB-06 在空闲机器上再量一次，（分子减 T_start）除以 T_adapter 仍在 1.5 以内。我把"比值在 1.5 以内"读成这个意思；如果你指的是别的比值，改规格 10.5 那一格的末尾。提交 `3d3dd3243`。
2. **"probe 只从 obs 的列属性取类型"先不做。** 记进 `docs/backlog.md` 的 C1（想法、价值、代价、前提），规格 10.5 指向它。提交 `3d3dd3243`。
3. **接受去掉 `ingesting`（8 个状态）。条件：界面显示"元数据还在后台写"，写完之前不让点构建。——已做（`rebuild/gb-values`，做法见本条末尾）。** 现状（读代码得出）：页面已有 `values.pending` 提示（`datasetpage.tsx`，要 `columns` 非空且状态 `configurable` 或 `ready`）；但 R 端 `bapp_build_state()`（`R/bapp_state.R`）的 `enabled` 只看阻塞问题和是否在构建，**值没写完时构建按钮是可点的**（规格 6.11 还写着"值没写完时点构建只是等得更久"），要改。另外规格 6.12.1 的状态表还写着九种、含 `ingesting`，要同步改成八种。设计：
   - R：`bapp_state_message()` 算出有没有数据集的 `values` 是 `pending`，传给 `bapp_build_state()`，`enabled` 在有 pending 时为假（构建按钮仍只看 `enabled`）；在 `tests/testthat/test-bapp-state.R` 加测试（值 pending 时 `enabled` 为假、阻塞数仍为 0；值 ready 后为真）。已有的 `test-bapp-sync.R`、`test-bapp-jobs.R` 里断言 `enabled` 为真的地方要核对是否在值写完之后。
   - e2e 夹具：`tests/e2e/builder/states.R` 用 `tasks` 函数造任务，但 `bapp_ws_heads()` 在没有队列时返回空，所以夹具里数据集没有 `columns`，页面不显示 `values.pending`。给 `bapp_workspace()` 加一个只给夹具用的 `heads` 参数（和 `tasks` 一样的做法），新建夹具 `tests/e2e/builder/values.R`：一个数据集，`probe` 做完、`ingest` 一直 running，直到工作目录里出现某个文件才变 done（不靠时机）。`workspace.e2e.mjs` 断言：`datasets[0].values === "pending"`，页面有 `[data-field="values.pending"]`，`buildState.enabled === false` 且 `blocking === 0`，`.bld-build` 禁用；写出那个文件后 `values === "ready"`、提示消失、构建可用。
   - 规格 6.11 的"构建不受影响"一条和 6.12.1 的状态表（九种改八种）、`todo.md` 的 GB-03 行同步改。
   - `tools/perf/builder/new.mjs` 在 `configurable` 时就点 Build；构建键现在要等值写完，Playwright 的 click 会自动等到可点，但 `click_build` 的时刻会后移，GB-06 重测前要让它先等 `values === "ready"`。
   - **做了什么（第 3 条）**：`bapp_build_state()`（`R/bapp_state.R`）加参数 `values_pending`，`bapp_state_message()` 在任一数据集 `values` 为 `pending` 时传 `TRUE`，`enabled` 为假，`blocking` 仍只数问题；`bapp_workspace()`（`R/bapp_sync.R`）加只给夹具用的 `heads` 参数，`bapp_ws_heads()` 有它时直接返回；新夹具 `tests/e2e/builder/values.R`：`probe` 做完、`ingest` 一直 running，直到运行目录里出现 `values.written` 才变 done，夹具里的定时器在文件出现时调 `bapp_ws_publish()`（没有队列的工作区没有人看任务）；`workspace.e2e.mjs` 加两条（先断言 `values === "pending"`、提示在、`enabled` 为假、`blocking` 为 0、构建键禁用；写出文件后不刷新页面，`values === "ready"`、提示消失、构建键可点）；`test-bapp-sync.R` 里原来没有任务也断言 `enabled` 为真的那条，改成给出 `ingest` 已完成的任务；`tools/perf/builder/new.mjs` 先等所有数据集 `values === "ready"`（记 `values_ready` 标记）再点构建。规格 6.11、6.12.1（八种状态、`values`）、`contracts.md`（BC-03、新增 BC-19）、`todo.md` 的 GB-03 行同步。
5. **前端对缺少 `values` 的状态消息按 ready 处理——已改（`rebuild/gb-values`，做法见本条末尾）；下面是当时定的原则和设计。** 读 R 端：`bapp_state_message()` 对每个数据集、每个状态都写 `values`（`pending` 或 `ready`），`bapp_ws_state()` 是唯一出口，所以同一版本里**不存在**"启动阶段 `values` 还没到"的消息；缺 `values` 只可能来自旧版本或 bug。按"不做向后兼容"的原则：`parseDataset`（`srcts/src/bridge/bldbridge.ts`）去掉 `x.values === undefined ? "ready"`，改成必须有，缺了抛 `BridgeError("bld_state.datasets[i].values is missing or of the wrong kind")`；`columns`、`reductions` 在 `probe` 做完前本来就是空，保持可空。要补：页面要把这条错误显示出来（现在 `model.faults` 只在探针里能看到，界面不显示）——在状态条的提示里显示最后一条协议错误，状态还没到时在"Waiting for R"下面显示；`srcts/test/builder-bridge.test.ts` 加"缺 values 报错"，`builder.test.tsx` 加"错误显示在界面上"；`srcts/test/helpers/builder-port.ts` 的 `statePayload` 默认数据集行没有 `values`，要补上。代码注释里写清楚原因。
   - **做了什么（第 5 条）**：`parseDataset` 里 `values` 改成必须有（`need(...)`），缺了抛 `BridgeError`（`bld_state.datasets[i].values is missing or of the wrong kind`），代码注释写明原因（R 对每个数据集、每个状态都带 `values`，缺只可能是别的版本或 bug，不兜底）；`BuilderModel.fault`（最后一条协议错误）显示在页面上：状态还没到时在"Waiting for R"下面，有状态时在状态条里，都是 `.bld-error` 的 `<p role="alert" data-field="fault">`，没有新颜色；测试：`builder-bridge.test.ts`（缺 `values` 报错、作为 fault 送出、不当状态）、`builder.test.tsx`（错误显示在界面上的三种情形），`helpers/builder-port.ts` 的 `statePayload` 给每个数据集行补默认 `values: "ready"`。规格 6.12.1、`contracts.md` BC-19。
4. **会话空闲保留默认 10 秒，选项 `cerebro.session_grace` 保持可配置。** 已在规格 6.9.2 与 `cerebro.workers`、`cerebro.memory_budget` 并列写明（这个包没有单独的面向用户的选项说明页）；测试 `tests/testthat/test-eng-jobs-session.R` 新增两个：默认 10、设选项后生效；按选项值判断扫描时结束与否（用假会话记录，不起进程，不靠时机）。整个文件在 Windows R 里通过。提交 `966cac60b`。
6. **取消竞态的确定性测试。** 原来的 `test-bapp-build.R` 里"a build that is cancelled"允许构建太快没取消到，不算覆盖。新增 `tests/testthat/test-bapp-build-look.R`：手工造队列（上游 `expression` 已取消，下游 `assemble` 随后 failed），断言 `bapp_build_look()` 报"the build was cancelled"；另有无取消时报原失败、只有取消、仍在进行三个对照。撤掉 `R/bapp_build.R` 里先看取消的那段后，第一个测试失败（实际 "assemble failed: a step it needs did not finish"），恢复后 6 条断言全部通过。提交 `361facffa`。
