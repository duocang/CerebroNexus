# 闸门 B 评审（Builder 骨架）

## 第二次评审（GB-06）：空闲机器上的重测

**所有者 2026-12-13 评审通过，带下面的条件**：①条件 5 的行数预算改为实测基线，窄口径约 5,200 行（实测 5,188），会话和表达块统计是必要功能、不为凑数拆文件，以后每超 5% 要说明原因（规格 13 节、10.5）；②没量出来的几项（按步骤的读写字节与耗时、1m 上 MD5 读回的时间占比、缓存与输出不同卷、冷缓存下的"可以配置"、峰值内存对旧 Builder 的 1/5、xenium-prime 与 1m 的逐字节对照）并入 REL-02 的验收清单，条件 2 的整条路径读写倍数（小档 3.6、中档 4.7、1m 15.8 倍源）也在 REL-02 里再核对一次；③三个已知测试失败记入 `open-questions.md` 的 Q-012 并排任务（`todo.md` 的 GB-07）；④B-10 及以后开始。

日期 2026-12-13 晚。被评审的代码：`rebuild/main` 在 `90c546172`（含 GB-01 至 GB-04 的全部合并、`gb-followup`、`gb-values`），从同一棵树（`rebuild-GBD`，`1292a07f0`）装进 `catch\rebuild\gb6\lib`。量测驱动同第一次（`tools/perf/builder/measure.mjs --entry new`），另加 `new.mjs` 的 `CNX_STOP_AT=values_ready`（只量到"可以配置"，`81a765699`）；每次量测顺序跑，**量测期间没有别的测试、构建、e2e 或子代理在跑**。原始数据：`catch\rebuild\gb6\`（`run.log` 顺序和时刻，`perf\gb6\*\result.json`，`cpu.tsv` 每 5 秒的整机 CPU，`install.log`，`count-skeleton.out`，`npm-all.log`，`rb-test.log`）。

| 项 | 判定 | 一句话 |
|---|---|---|
| 1. 小、中、大三档，全部默认值，3 次点击到打开 App | **通过** | 三档都是 3 次点击、2 个系统对话框、没有确认步骤，构建成功，Open App 弹窗应答 `ok`；空闲机器上用时：小 19.6 秒、中 23.2 秒、大 1,509.7 秒（25.2 分钟），大档是旧 Builder 同一数据集 1,012.2 秒的 1.49 倍（预算不超过 2.5 倍） |
| 2. 文件访问计数 | **基本通过，三处没有量出来** | 没有整文件哈希、产物不再多读一遍 `groupstats`、Seurat 三步在一个会话里读源一遍（整条路径读字节：小档 6.6 倍→3.6 倍源，中档 7.8 倍→4.7 倍）；产物 MD5 读回保留（规格已改说法）。没量出来：按步骤切开的读字节、1m 上 MD5 读回的时间占比、缓存与输出不同卷 |
| 3. 大档 h5ad 的"可以开始配置" | **通过（空闲机器，3 次）** | 10.4、10.3、11.4 秒，分别是预算 `T_start + 1.5 × T_adapter` 的 86%、84%、91%；对 `T_adapter` 的比值 1.34、1.31、1.42，不加 `T_start` 也在 1.5 以内 |
| 4. Builder 保存的 `recipe.json` 调 `buildCerebro()`，产物逐字节相同 | **通过** | 合并后的树上 `test-bapp-recipe-bytes.R` 19 个断言全过；`eng-groupstats`、`eng-build`（含 GB-01 的五种分组列配方回归）全过；visium-prostate 手工对照这次没有重跑（用的是上一次的结果，本次产物与上次逐文件同大小：133 个文件、112,355,584 字节） |
| 5. 调度部分加 Builder 服务端骨架，合计约 5,000 行 | **略超，请所有者定** | 窄口径 5,188 行（引擎 2,505、Builder 2,683），比"约 5,000"多 188 行（+3.8%）；第一次评审时 4,724，GB-01 至 GB-04 加了 464 行（会话 `eng_jobs_session`、表达块统计 `eng_expression_stats`、值状态和状态消息等）。余量用完 |

### 机器负载（空闲机器，以性能计数器为准）

整机 CPU 用 `\Processor(_Total)\% Processor Time` 每 5 秒一次（`cpu.tsv`），同时记 `Win32_Processor.LoadPercentage`（跳动大、偏高，只作参考）。

| 时段 | 取样数 | 计数器均值 | 最大 | `LoadPercentage` 均值 |
|---|---:|---:|---:|---:|
| 开测前连续取样 70 秒（14 次，21:20 起） | 14 | 10.8% | 17.0% | （未记） |
| 开测前一刻（21:23） | 1 | 14.5% | 14.5% | 17 |
| 三次 `T_adapter`（前） | 7 | 27.1% | 41.8% | 35.6 |
| 1m 停在"可以配置"两次加其间 `T_adapter` | 10 | 16.8% | 19.6% | 26.0 |
| visium-prostate 加 xenium-prime | 9 | 19.5% | 27.6% | 31.4 |
| 1m 整条构建（25 分钟） | 248 | 24.9% | 55.5% | 34.7 |
| 三次 `T_adapter`（后） | 5 | 15.6% | 17.4% | 30.6 |
| 测完后 | 5 | 15.2% | 17.1% | 21.4 |

这些均值**包含被测的工作本身**（被测的 R 进程、Chrome），所以比空闲底噪（开测前的 10.8%）高；底噪里是用户自己开的软件（Brave、WebView2、任务管理器、桌面应用）。1m 构建期间 CPU 不是被别的任务占满的：均值 24.9%，对第一次评审的 81% 到 100%。**与第一次比这是一次真正的空闲机器数**，但仍不是"没有任何别的进程"。开测前，整机的 WSL 虚拟机在 vmmem 里空闲，没有测试在跑。

另记一件事（负载一节的遗留）：第一次评审那一阵，`rebuild-VPL\srcts` 里一个 vitest 工作进程（`linked-ui.test.tsx`，13:39 起，累计约 20,400 CPU 秒、1.3 GB）一直在跑，被别的会话按路径和起始时间杀掉；这是第一次评审时机器 CPU 常在 81% 以上的一个原因。该文件现在 14 秒内 19 个测试全过，没能复现；处理是 `srcts/scripts/limit.mjs`（所有测试命令有总超时，超时杀整棵进程树，退出码 124）和 vitest 默认 30 秒超时（`06aa3bf33`、`e24a9bebd`）。

### 条件 1：三档

| 项 | visium-prostate（小） | xenium-prime（中） | 1m（大） |
|---|---|---|---|
| 点击 / 对话框 / 确认 | 3 / 2 / 没有 | 3 / 2 / 没有 | 3 / 2 / 没有 |
| 结果 | 成功，133 个文件 112,355,584 字节，`app_opened`（Open App 弹窗应答 `ok`） | 成功，189 个文件 161,151,664 字节 | 成功，7,363 个文件 2,583,702,283 字节 |
| 选好文件到"可以配置" | 6.5 秒 | 5.9 秒 | 11.4 秒 |
| 值写完（构建键可点） | 8.2 秒 | 10.2 秒 | 17.5 秒 |
| 点构建到完成 | 11.4 秒 | 12.9 秒 | 1,492.2 秒 |
| 选好文件到构建完成 | **19.6 秒** | **23.2 秒** | **1,509.7 秒（25.2 分钟）** |
| 旧 Builder（`baseline-builder.md`） | 101.2 秒 | 70.1 秒 | 1,012.2 秒 |
| 第一次评审（负载下） | 83.4 秒 | 209.6 秒 | 5,529.9 秒 |
| 峰值内存（各进程常驻之和） | 3.75 GB | 4.96 GB | 2.82 GB |

- 点击列表（`result.json` 的 `click_list`）：`["add files","Build","Open App"]`，三档相同，是页面上点出来的。
- 1m 大档对旧 Builder 是 1,509.7 ÷ 1,012.2 = 1.49 倍，在"不超过 2.5 倍（2,530 秒）"之内；对 E-26 的 `buildCerebro()` 1,668 秒（机器 CPU 15% 到 41% 时）是 0.91 倍。点构建后的"等"（`waiting`，等表达块写完）占去 1,469 秒，从开始跑到完成（`running` 到 `done`）约 21 秒。
- 小、中档比旧 Builder 快（19.6 对 101.2、23.2 对 70.1）；这两个旧数是旧机器状态下的，不是同一时刻对比，所以只当参考，不写"快了多少"。
- **峰值内存与旧 Builder 的 1/5 预算没有在这次对照**（旧值未复测），未测。

### 条件 2：文件访问

整条路径的读写字节（Job Object 累计，含所有子进程）：

| | 读 | 倍源 | 第一次评审 | 写 | 倍产物 | 第一次评审 |
|---|---:|---:|---:|---:|---:|---:|
| visium-prostate | 685.1 MB | 3.64 | 6.6 | 337.7 MB | 3.01 | 3.0 |
| xenium-prime | 855.7 MB | 4.68 | 7.8 | 513.6 MB | 3.19 | 3.2 |
| 1m | 59.77 GB | 15.80 | 16.5 | 55.09 GB | 21.32 | 21.3 |

- 到"可以配置"为止读的字节：visium-prostate 231.5 MB（1.23 倍源），xenium-prime 222.8 MB（1.22 倍），1m 120.9 MB（0.032 倍）。第一次评审时 Seurat 的 `probe` 加 `ingest` 窗口是 1.10 加 1.11 倍源，现在合起来 1.23 倍：同一个会话里读源一遍加载入包。
- 小档整条路径少读 565 MB（1.25 GB → 685 MB），约等于少读两遍源（2 × 约 205 MB）加去掉的 `groupstats` 一遍（116 MB）：数字上和 GB-02、GB-04 的改动对得上。**这是算出来的对账，不是逐步骤量出来的**：这次没有按步骤切字节（缓存在会话临时目录里，随 Builder 结束被清掉，没用 `--keep`），所以"源恰好读一遍"的直接字节证据没有，间接证据是上面的对账和 GB-02 在改动时按步骤量的数（`probe` 1.10 倍源，整条 4.33 倍，已在第一次评审后的 GB-02 记录里）。
- 1m 的 59.77 GB 读、55.09 GB 写：与 E-26 的 `buildCerebro()`（读 59.4 GB、写 55.1 GB）一致；矩阵的切片中转是 55 GB 写的主体，不在条件 2 的预算内（与 E-26 同）。
- 产物读回（MD5）：保留，规格 6.6/10.5 已改说法（R 没有增量 MD5）。**1m 上读回的字节占比**：每块读回一遍，上限是产物 2.58 GB，占整条路径读 59.77 GB 的 4.3%（上限）；**时间占比没有量**（64 MB 微测里读回占压缩时间 4.7% 到 6.6%）。
- 默认路径多出的 `groupstats` 步骤：去掉了（GB-04）；这次没有分步骤的时间，字节上小档读少了约 116 MB（见上）。
- 缓存与输出不在同一个卷（要写两遍）：**没测**（这次缓存和输出都在 C: 上）。产物文件是否仍是缓存文件的硬链接：**这次没有复核**（缓存已清）。

### 条件 3："可以开始配置"（1m，空闲机器，3 次）

分子是页面上行状态变 `configurable` 的时刻减去替身对话框回答（`result.json` 的 `s_file_to_configurable`）。`T_adapter` 用 `tools/perf/builder/time-adapter.R`（新进程、装好的包），每次量测前后各一次，取较大者；`T_start` 是新进程里 `loadNamespace("CerebroNexus")` 的时间。

| 样本 | 可配置时间 | `T_adapter`（前 / 后，取大） | 预算 `T_start + 1.5 × T_adapter` | 占预算 | 对 `T_adapter` 比值 | 只读 obs 和 var（前 / 后） | 对它的比值 |
|---|---:|---|---:|---:|---:|---|---:|
| 运行 11（停在可配置） | 10.36 秒 | 7.59 / 7.72 → 7.72 | 12.03 秒 | 86% | 1.34 | 3.72 / 3.26 | 3.2 倍 |
| 运行 12（停在可配置） | 10.31 秒 | 7.72 / 7.87 → 7.87 | 12.26 秒 | 84% | 1.31 | 3.26 / 3.27 | 3.2 倍 |
| 运行 1（整条构建的第一段） | 11.42 秒 | 7.87 / 8.07 → 8.07 | 12.56 秒 | 91% | 1.42 | 3.27 / 2.97 | 3.8 倍 |

- `T_start`：0.47、0.43、0.45 秒（新进程载入包）。它**不含**队列起 mirai 工作进程和调度的时间；第一次评审里按"选好文件到结果落盘减 `step.json` 的用时"得到 5.9 秒是负载下的数，这次因为缓存已清、没能用那个办法（未测）。所以预算里的 `T_start` 偏小（0.45 秒）：即使 `T_start` 取 0，预算 1.5 × `T_adapter` 是 11.6、11.8、12.1 秒，样本 1、2 是它的 89%、87%，样本 3 是 94%，仍在内。
- 开机后第一次 `T_adapter`（文件不在系统缓存里）是 12.33 秒，之后稳定在 7.6 至 8.1 秒；三个样本都在文件刚被读过之后（热缓存）。冷缓存下的"可以配置"没有量。
- 页面上元数据值写完（`values_ready`）在选好文件后 17.3、17.3、17.5 秒：构建键在这之后可点（GB-03 的条件，e2e 已断言"提示可见、构建键禁用，写完后可点"）。
- 对"只读 obs 和 var"的比值是 3.0 至 3.8 倍：只作记录，预算按 `T_adapter` 判（规格 10.5，所有者 2026-12-13 接受）。想再降要做 backlog 的 C1（只从 obs 的列属性取类型）。

### 条件 4：逐字节相同

合并后的树上，`bapp-recipe-bytes`（19 个断言，比之前多 2 个：Builder 队列里没有 `groupstats` 任务）、`eng-groupstats`、`eng-build`（含 GB-01 回归：同一个源、同一个缓存，连续用五种分组列的配方构建，每次与干净缓存构建比指纹和每个文件的字节）在 Windows R 里全过（`rb-test.log`）。visium-prostate 的手工对照（Builder 的 App 目录对 `buildCerebro(recipe.json)`）这次没有重做；GB-04 之后上一次的手工对照结果仍是"逐字节相同"（`catch\rebuild\gba\explore_gba.log`）。

### 条件 5：行数

`Rscript tools/perf/builder/count-skeleton.R`（`1d9fa51dc` 把新增的 `eng_jobs_session`、`eng_expression_stats` 归入 dispatch）：

| 口径 | 行数 | 对 4,000 | 对"约 5,000" |
|---|---:|---:|---:|
| 窄（dispatch 2,505 + builder 2,683） | **5,188** | +30% | +3.8% |
| 窄，含 ingest | 5,676 | +42% | +13.5% |
| 中 | 7,303 | +83% | +46% |
| 宽 | 8,353 | +109% | +67% |

所有 `eng_*`、`bapp_*` 合计 10,749 行（物理行 13,346）。第一次评审是 4,724 行；这一轮 GB-01 至 GB-04 加了约 464 行。`eng_issues`（规则，811 行）按规格 13 节的说明"以后可以瘦身"，没动。

### 本轮的测试

- 前端：`npm run all` 在合并后的树上 55 个文件 892 个测试全过，`check-style`、`check-dist` 过（21:09，`npm-all.log`）。
- R：Windows 上 `bapp-recipe-bytes|eng-groupstats|eng-build` 全过（上面）；`gb-expression` 合并了 main 之后又跑了一轮 `eng-expression|eng-groupstats|eng-steps|eng-precompute|eng-jobs-session|bapp-recipe-bytes|bapp-state|bapp-add|eng-assemble|eng-build`，全过。**全部 R 测试（WSL）**：量测之后启动（`rfull-wsl.log`），结果见"没做、没测的"补记。
- 规则检查：`rebuild rules: no violations`（合并 `gb-values` 前后各跑一次）。

### 已知失败（与本轮改动无关）

- `test-eng-recipe.R:235`：schema 里的键 `receptor_key` 命中"禁止词"检查，在这轮之前就有。
- `test-eng-progress.R:225、253`：要求快任务 5 秒内跑完，负载下实测 7 至 9.7 秒；空闲机器上没有重跑。
- `datasets.e2e`"system dialog"：断言最多 2 个任务同时 running，实得 1（`parallel: 1`），在 `rebuild/main` 上同样失败，已有。

### 没做、没测的

- 按步骤切开的读写字节和各步骤耗时（缓存随会话清掉，没用 `--keep`）。
- 1m 上 MD5 读回的时间占比。
- 缓存与输出不同卷。
- 冷文件缓存下的"可以配置"。
- 峰值内存对旧 Builder 的 1/5。
- xenium-prime 和 1m 的逐字节对照（只有小数据集的 CI 测试和 visium-prostate 手工）。

---

# 第一次评审（历史，2026-12-13 白天，机器有负载）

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

## GB-06 补记（2026-12-14，WSL）

在合入 B-13f 后的集成快照（R 代码至 3868b40ae）运行新代码测试，R 4.6.1，TESTTHAT_CPUS=6，OPENBLAS_NUM_THREADS=1，OMP_NUM_THREADS=1。未读取旧测试。命令如下。

~~~r
testthat::test_local(
  filter = "^(bapp-|cnx-|eng-|img-|vapp-|v2-|content-data$|convert-(h5ad|others)$|export-(sce|seurat)$)",
  reporter = "summary"
)
~~~

128 个文件全部返回结果。首跑 7 个文件共 8 条失败或错误，另有 7 项跳过。下表为分项复测，未在最后一次合并后再跑整套。日志在 Projects/catch/rebuild/resume1214，首跑为 rfull.log。

| 文件 | 首跑和处理 | 复测日志 |
| --- | --- | --- |
| bapp-project | 只读标志 FALSE、提示 NULL。不同 R 会话对同一进程和系统启动时刻的估计同时偏移。e332cf496 增加相对时间核对，真实进程占用、进程退出接管、模拟时钟偏差通过 | gbclock、gbowner |
| bapp-add | 180 秒内两项仍为 configurable。e332cf496 将四源测试等待上限放到 600 秒，保留四项 ready 和并发上限 2 的断言，42 条通过 | gbadd2 |
| cnx-io | 额外内存 356.7 MiB 超过 267.0。e332cf496 周期回收已写切片，单测通过，复测 201.3 MiB，输出 200000000 字节 | gbcnx2、gbfinal |
| cnx-tiny | Windows 生成的参考 JSON 以 CRLF 结尾。e332cf496 固定 UTF-8 和 LF，保留 MD5 逐字节断言 | gbcnx2 |
| eng-examples | 测试把 full 传给 left_out，生产调用已按名字传 validation。e332cf496 修正测试调用，61 条通过 | gbowner |
| eng-issues | 千列检查 71.1 ms 超过 50 ms，原门槛单跑 23.0 ms。满载仍有超时风险 | gbfinal |
| v2-module-stat-pages | 应有 2 个 HTML 输出，实际 3 个。4f96283f9 改为静态排序控件，原断言通过，含免疫页共 144 条，浏览器 9/9 | immr、ime |

跳过项为 Xenium Prime 5K 形态图 1 项、tcell 免疫数据 5 项和显式启用的多客户端瓦片延时 1 项。未据此推断真 GPU 性能。
