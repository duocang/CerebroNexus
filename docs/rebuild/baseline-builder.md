# 旧 Builder 的流程基线（S-20）

旧 Builder（基线提交 `cc06cf5e8`，包版本 8.5.18）走"一个数据集、全部默认值"路径的实测：点击数、对话框数、各阶段用时、读写字节、峰值内存、保存与打开 Project 的用时。工具在 `tools/perf/builder/`，**换入口即可用于新 Builder**（`--entry new`，适配器 `new.mjs`，目前只覆盖"添加文件、构建"，新 Builder 还没有 Project 的保存与打开，见末节）。

## 方法

| 项 | 内容 |
|---|---|
| 驱动 | `measure.mjs` 用 Playwright 和本机装的 Chrome（无头）操作页面，像人一样点按钮；页面状态靠 DOM 读（数据集行的 `data-load-state`、阶段 `data-workflow-stage`、`#build-stage-status` 的文字）。适配器 `old.mjs`/`new.mjs` 只管怎么启动 Builder 和按钮在哪 |
| 系统对话框 | 替身 `powershell.exe`（`PickStandIn.cs`，用 `build-standin.sh` 编译，放在 PATH 最前）。旧 Builder 通过它弹选文件、选输出目录、选 Project 目录、选 Project 清单四种对话框；替身等 500 毫秒（人选文件的最短时间）再回答，并把"被问、回答"的时间写进日志。别的 PowerShell 脚本（旧 Builder 用它取随机数）原样转给真的 PowerShell |
| 读写字节、内存 | Builder 的 R 进程放进监视器 `tools/perf/build/iomon.py`（Windows Job Object，含所有子进程，累计读写字节是精确值）；每 0.25 秒记一行（累计读写字节、各进程常驻内存之和）。各阶段的字节数是阶段起止时刻两行之差，所以每个端点约有 0.25 秒误差，对 GB 级数字可忽略 |
| 阶段 | 以页面事件为界：选好文件（替身回答）到可以配置（行状态 ready 且进入配置页）；点 Build 到状态出现"Build complete"；点 Save 到出现"Saved · Safe to close"；点 Open 到配置页上所有行都是 ready |
| 两个会话 | 会话 1：添加文件、Finish Checking、Continue to Review、Continue to Build、Build、Save。会话 2：新起一个 Builder，Open 刚保存的 Project（模式"Reload from source file"） |
| 机器 | 与 S-11 相同：Windows 11，i9-12900K，128 GB，R 4.6.1，Chrome 158，源文件热缓存；整机 CPU 运行前 20% 到 46%（OneDrive 等），不是完全空闲 |
| 次数 | 每档 **单次**（只跑必要的次数）；机器上与 S-11 同日测的重复运行之间波动在 8% 到 16%，可作这里的误差参考 |
| 产物 | 输出方式是默认的"CRB 文件加 Viewer App"。点 Open App 会打开浏览器，**没有按**（计入点击数，用时未测） |

读写倍数 = 阶段字节数 ÷ 源文件大小（读）、÷ 产物大小（写）。

## 结果

下面"读"和"写"的括号里是倍数。**读入阶段** = 选好文件到可以配置；**构建阶段** = 点 Build 到完成。

| 项 | visium-prostate | xenium-prime | 1m | eae |
|---|---|---|---|---|
| 源文件 | RDS 188 MB | RDS 183 MB | h5ad 3.78 GB | h5ad 4.27 GB |
| 产物（App 目录） | 218 MB，233 个文件 | 88 MB，230 个文件 | 3.59 GB，244 个文件 | **未测**（构建失败，见下） |
| 点击数（从空页面到 Open App，含 Open App 一次） | 6 | 6 | 6 | **8 次到点 Build，Open App 未测** |
| 对话框数 | 2（选文件、选输出目录） | 2 | 2 | 2 |
| 选好文件 → 可以配置 | 26.3 秒 | 15.7 秒 | 336.4 秒 | 179.7 秒 |
| 　其中 reading → inspecting → validating → preparing → ready（秒） | 0.9 → 12.0 → 13.9 → 14.6 → 23.6 | 0.9 → 7.5 → 9.0 → 9.6 → 13.7 | 1.2 → 321.0 → 324.4 → 328.5 → 335.2 | 0.9 → 121.1 → 153.3 → 156.4 → 176.5 |
| 读入阶段读 | 1.23 GB（6.5 倍） | 0.41 GB（2.3 倍） | 7.94 GB（2.1 倍） | 10.09 GB（2.4 倍） |
| 读入阶段写 | 0.80 GB（4.3 倍源） | 0.19 GB（1.0 倍源） | 0.26 GB（0.07 倍源） | 1.49 GB（0.35 倍源） |
| 构建阶段用时 | 71.1 秒 | 50.2 秒 | 671.6 秒 | **未测**（失败） |
| 　Step 2 至 7（秒）：Preparing、Starting、Building dataset、Packaging Viewer、Verifying、Publishing | 9.0、6.8、18.9、7.1、15.6、8.8 | 6.9、4.2、4.0、5.8、15.6、9.8 | 6.6、6.8、562.8、28.8、51.5、10.8 | 5.8、4.7，第 3 步起失败 |
| 构建阶段读 | 1.67 GB（8.8 倍源，7.6 倍产物） | 0.67 GB（3.7 倍源） | 60.7 GB（16.1 倍源） | 未测 |
| 构建阶段写 | 0.49 GB（2.24 倍产物） | 0.23 GB（2.59 倍产物） | 44.7 GB（12.4 倍产物） | 未测 |
| 读入加构建，读（相对源）/ 写（相对产物） | 2.90 GB（15.4 倍）/ 1.29 GB（5.9 倍） | 1.08 GB（5.9 倍）/ 0.42 GB（4.7 倍） | 68.7 GB（18.2 倍）/ 45.0 GB（12.5 倍） | 未测 |
| 从选好文件到构建完成 | 101.2 秒（含按钮之间的等待） | 70.1 秒 | 1,012.2 秒 | 未测 |
| 峰值内存（会话 1 全程各进程常驻内存之和） | 4.69 GB（构建阶段） | 3.95 GB | 15.99 GB（构建阶段） | 9.15 GB（读入阶段；构建未测） |
| 保存 Project | 5.4 秒（读 0.20 GB、写 0.19 GB，各 1.0 倍源） | 5.6 秒（读 0.19 GB、写 0.18 GB） | 28.8 秒（读 3.79 GB、写 3.78 GB，各 1.0 倍源） | 未测 |
| 打开 Project 到可以编辑（模式 Reload from source file） | 24.7 秒（读 1.27 GB、写 0.81 GB） | 22.0 秒（读 0.44 GB、写 0.19 GB） | 347.1 秒（读 7.98 GB、写 0.26 GB） | 未测 |
| 打开：点 Open 到出现选择窗口 | 3.5 秒 | 4.7 秒 | 2.8 秒 | |

原始数据：`C:\Users\wangx\Projects\catch\rebuild\perf\s20\old\<数据集>-01\result.json`、`results.tsv`，日志 `...\s20\logs\old-<数据集>-1.log`，每个会话的计数器序列在各自 `build\series.tsv` 和 `open\series.tsv`。

### eae：卡在哪一步，为什么

1. **选好文件到可以配置**用了 180 秒（行状态 inspecting 用了约 120 秒）。
2. **默认路径走不通：Finish Checking 按下去什么也不发生。** 数据集摘要写着"Needs attention: Marker Genes"，该 h5ad 里有一份标记基因结果，页面说"This result cannot be used yet. Recompute it or review its source."，Finish Checking 没有任何提示。要继续必须自己展开"Analysis results"卡片，按这份结果上的"Exclude from CRB"，再按一次 Finish Checking。这是 3 个额外点击（脚本里按"打开 Analysis results、Exclude from CRB、再次 Finish Checking"计数，共 8 次到点 Build）。**这本身是旧流程的一个问题**：页面没把人带到阻止它的那一处。
3. **构建失败**：排除标记基因后到了 Build，第 4 步（Building dataset）报错"The staged CRB metadata differs from BuildPlan. Failed during dataset build"。按任务的约定这一档不再往下试，**构建、保存、打开均记"未测"**，也没有深究这个错误是排除标记基因造成的，还是数据本身的问题。
4. 因此 eae 只有"读入阶段"的数字。

### 1m：旧 Builder 能走通，但很慢

读入 5.6 分钟（NEWS 记录同一个文件"4 分钟打开"，同一量级），构建 11.2 分钟，其中第 3 步（Building dataset）占 563 秒；构建阶段读 60.7 GB、写 44.7 GB：大量是流式构建的临时文件（产物只有 3.59 GB）。保存要把 3.78 GB 的源文件原样再拷一份，28.8 秒。

## 与规格第 6.4 节的对照

规格第 6.4 节的遍数是读代码得出的。逐条核对（"读入阶段/构建阶段/保存"的字节拆分见上表）：

| 规格的说法 | 实测 | 结论 |
|---|---|---|
| 一个数据集全用默认值要点 4 次确认（Finish Checking、Continue to Review、Continue to Build、Build） | 三个数据集都是添加文件 1 次、确认 4 次、Open App 1 次，共 6 次；eae 多 3 次（处理标记基因） | **一致**；补一句：有些数据集全默认值走不通，要多点 |
| 源文件读两遍：读入一遍，原样拷成快照又一遍（多写） | 快照发生在 **Save**，不在读入：Save 读 1.0 倍源、写 1.0 倍源（`sources/ds1`，三档都是）。读入阶段本身读 2.3 倍（xenium，其中 1 倍是把源文件原样拷成会话目录里的 `object.rds`，182,776,864 字节与源文件逐字节同大）到 6.5 倍（prostate：`object.rds` 被重新序列化成 800 MB，4.2 倍源）。h5ad 读入阶段读 2.1 到 2.4 倍 | **部分一致**。"读两遍"低估了：RDS 的读入加构建合计读 5.9 到 15.4 倍源，h5ad 的 1m 达 18.2 倍。多出来的主要是 Builder 自己的中间对象（`object.rds`）被反复读和写 |
| h5ad 为了算身份做一次整文件 MD5 | h5ad 读入阶段读 2.1 倍（1m）、2.4 倍（eae）：与"源文件读一遍加整文件一遍"相符。没有对 MD5 单独计时 | **读字节与之相符**；MD5 本身的用时未测 |
| 所有输入最后都转成 Seurat 对象，实测 Allen 打开约 1,300 秒 | ≥ 1 GiB 的 h5ad 现在走"只读元数据"（NEWS 8.5.7），1m 读入 336 秒，会话目录里的 `object.rds` 只有 231 MB（eae 1.38 GB）。Allen 本次未测 | 旧记录的 1,300 秒已不是现状；现状 3 到 6 分钟 |
| 产物写两遍（临时目录、App 目录） | 构建阶段写 2.24 倍（prostate）、2.59 倍（xenium）产物；1m 为 12.4 倍（临时桶文件占大头） | **一致**（RDS 档约 2.2 到 2.6 倍，多出的 0.2 到 0.6 是别的小文件） |
| 完整哈希三遍、读回一到两遍 | 构建阶段读 1.67 GB（prostate）：扣掉读一遍 `object.rds`（0.80 GB），剩 0.87 GB ≈ 4.0 倍产物，在"哈希 3 遍加读回 1 到 2 遍"的 4 到 5 倍范围内 | **字节数相符，未逐文件核对**（没有按文件的读写日志） |
| 进程至少七种 | 会话峰值 11 到 15 个进程（`peak_processes`） | 进程多于规格说的种数，未逐类归因 |
| 保存 Project：以前的记录 20 到 86 秒（10 万细胞，构建后保存） | 5.4 到 5.6 秒（RDS 档，源 0.18 GB）；28.8 秒（1m，源 3.78 GB） | 保存时间由源文件大小决定（要拷一份源）；与旧记录不是同一口径，不能直接比 |
| 从缓存打开的数据集不能编辑，要先读回源文件 | 本次 Open 用的模式是"Reload from source file"（保存后数据集显示 Not cached：缓存要保存后在后台另做，脚本在"Saved · Safe to close"出现后就结束了 Builder，没有等）。小档 22 到 25 秒、1m 347 秒，都等于重新读一遍源（读入阶段的字节数相同） | **有缓存时的打开用时未测** |

## 测量中遇到的坑（给复用这些脚本的人）

- 选 Project 目录的替身必须返回**已存在**的目录，否则旧 Builder 当作选择失败，弹出自己的"Choose project folder"手动输入窗口。
- 点 Save 前要等页面不忙（`shiny-busy` 消失）再等 2 秒，否则选择被拒。
- 旧 Builder 在构建失败时 `#build-stage-status` 的图例里也有"Failed"字样，判断失败要用"Build failed"，不能用"failed"。
- 监视器是被杀掉结束的（Builder 自己不会退出），所以没有 `summary.json`，峰值内存和总字节数都从序列文件算。
- Open 时没有 Finish Checking（已检查过），"可以编辑"的判据是配置页上所有行 ready。

## 新 Builder

`new.mjs` 和 `new-setup.R` 已写，**未在新 Builder 上运行过**（本任务的新 Builder 在 E-26 里只量了 `buildCerebro()`，没有量界面）。适配器按 `tests/e2e/builder/` 的探针（`window.__bldProbe`、`[data-action=add-files]`、`.bld-build`）写；新 Builder 当前没有保存和打开 Project，所以 `new.mjs` 没有 `open`，`measure.mjs` 遇到没有 `open` 的适配器会跳过会话 2。

## 复现

```
bash tools/perf/builder/build-standin.sh <替身目录>
cd srcts && node ../tools/perf/builder/measure.mjs --entry old --lib <装旧包的库> --data <large-examples> \
    --out <输出目录> --dataset visium-prostate --label old --run 1 --standin <替身目录> [--keep]
```
