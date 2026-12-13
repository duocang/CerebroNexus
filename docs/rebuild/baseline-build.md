# 旧导出的构建基线（S-11）

旧代码（基线提交 `cc06cf5e8`，包版本 8.5.18）把四档样本数据集各导出一次的耗时、读写字节数、峰值内存和产物大小。工具在 `tools/perf/build/`，换入口（`--entry new`）即测新引擎，E-26 与 X-09 用的就是同一套。

## 口径

| 项 | 内容 |
|---|---|
| 旧入口 | `convertSeuratToCerebro()` 或 `convertH5adToCerebro()`（`expression_matrix_mode = "h5"`，其余用各数据集的参数，见 `tools/perf/build/entries.R`），再 `buildViewerPack(viewer_binary = "always", overwrite = TRUE)`。这是演示用的完整产物：`.crb`、`.h5` 和 `.viewer` 目录。`pack_s` 是后一步的用时 |
| 新入口 | `convert*ToCerebro()`，内部走 `buildCerebro()`；缓存放在本次运行自己的临时目录（与产物同一个卷）。新入口没有第二步，因为 `.cnx` 产物自带 Viewer 所需的全部文件 |
| 数据集 | `visium-prostate`（小，Seurat RDS 188 MB）、`xenium-prime`（中，Seurat RDS 183 MB，约 6.3 万细胞）、`1m`（大，h5ad 3.78 GB，约 130 万细胞、26 亿个值）、`eae`（多切片，h5ad 4.27 GB，59 万细胞）。数据在 `Projects\data\large-examples` |
| 每个数据集一个新进程 | `child.R` 在新的 R 进程里跑一个数据集；`measure.R` 把这个进程放进监视器 `iomon.py` |
| 读写字节 | 监视器的 Windows 实现是一个 Job Object：`JobObjectBasicAndIoAccountingInformation` 给出本进程和**所有子进程（含已经退出的）**累计的读写字节，是精确值，不靠采样。Linux 实现读 `/proc/<pid>/io` 的 `rchar` 与 `wchar`，进程靠环境变量标记找出（mirai 的守护进程会被改挂父进程，按父子关系找不全） |
| 峰值内存 | 每 0.25 秒取一次所有进程的常驻内存（working set）求和，再取最大值；另记 Job 的峰值提交（commit）。常驻内存求和会把进程间共享的页重复计算，但与提交值相差不到 5% |
| 机器 | Windows 11（26300），i9-12900K，128 GB 内存，R 4.6.1，NVMe，C 盘剩 1.5 TB。**机器不是完全空闲**：每次运行前整机 CPU 占用 20% 到 46%（OneDrive、Claude 桌面程序等），空闲内存 58 至 65 GB；每次运行的这两个数在 `results.tsv`（`cpu_pct_before`、`free_mb_before`） |
| 缓存状态 | 源文件**热缓存**（跑之前刚被读过，操作系统文件缓存里有；没有逐次清缓存）。产物写在同一块盘上；每次运行前清空运行目录 |
| 次数 | 小、中、多切片各 **3 次**取中位数；大档（`1m`）旧代码 **1 次**、新引擎 **1 次**（单次，一次 11 分钟到 40 分钟，按任务约定只跑必要的次数） |
| 运行间波动 | 三次的最大最小之差：小档 15%，中档 16%，多切片 8%（见下表的"最小-最大"）。`1m` 只有一次，没有波动数据 |
| 基线开销 | 空的 R 会话 `loadNamespace("CerebroNexus")` 读 14.4 MB（旧）/ 15.7 MB（新），约 1.0 秒；已包含在下表里，不扣除 |

读写倍数 = 字节数 ÷ 源文件大小（读）、÷ 产物大小（写）。

**Windows 计数器包括管道上的进程间通信字节。** 新引擎用 mirai 守护进程并行压缩，原始块从主进程经管道送到守护进程，这部分被算成写。所以新引擎在 Windows 上的写倍数约 3 倍，而真实落盘约 1 倍：同一个数据集（visium-prostate）把压缩进程数设成 1（`options(cerebro.h5ad_stream_workers = 1)`，走本进程）写 0.11 GB，是产物的 1.01 倍；在 WSL 里用 `/proc/<pid>/io` 的 `wchar` 也是 1.00 倍（`storage_write_bytes` 113 MB）。E-26 因此同时报两个口径。

## 旧代码的结果

2026-12-13 实测。"导出"是 `convert*ToCerebro` 的用时，"打包"是 `buildViewerPack`。

| 数据集 | 次数 | 总用时（秒，中位，最小-最大） | 导出 | 打包 | 读（相对源） | 写（相对产物） | 峰值内存（GB，常驻和） | 提交峰值（GB） | 产物 | 文件数 |
|---|---:|---|---:|---:|---|---|---:|---:|---:|---:|
| visium-prostate | 3 | 30.9（27.3-31.9） | 28.3 | 1.1 | 0.89 GB（4.70 倍） | 0.22 GB（1.00 倍） | 3.99 | 4.06 | 217 MB | 26 |
| xenium-prime | 3 | 31.9（29.4-34.6） | 29.7 | 0.9 | 0.94 GB（5.13 倍） | 0.35 GB（1.00 倍） | 4.01 | 4.23 | 351 MB | 27 |
| eae | 3 | 159.0（152.5-164.5） | 143.2 | 12.7 | 5.04 GB（1.18 倍） | 0.24 GB（1.21 倍） | 8.29 | 8.47 | 195 MB | 157 |
| 1m | 1（单次） | 687.1 | 679.9 | 6.3 | 47.0 GB（12.4 倍） | 41.9 GB（11.7 倍） | 16.56 | 16.96 | 3.59 GB | 13 |

分组列：visium-prostate 用 `seurat_clusters`、`tissue`、`section`；xenium-prime 只用 `cluster`；1m 只用 `seurat_clusters`；eae 用 10 列。xenium-prime 和 1m 原来还带 `sample`，它只有一个取值，新引擎按规格拒绝这样的分组列（问题 BI-M05），为了新旧参数一致两边都去掉了，旧的两组参数的结果（xenium 约 33 秒，1m 704 秒与 18.5 GB）留在日志里，不用于对比。

### 各档读写倍数怎么来的

- **小、中档（RDS）读 4.7 到 5.1 倍。** 源文件是 gzip 压缩的 RDS，读一遍就是 1 倍。包本身的载入只占 14 MB（1.5% 以下），其余多出的读来自哪里（旧 Seurat 转换里对对象的反复读是推测）没有逐项归因，因此这个比例只作基线，不作"几遍"的证据；S-20 在 Builder 里量到的才是"遍数"。
- **多切片（h5ad 4.3 GB）读 1.18 倍、写 1.21 倍**：h5ad 只读一遍并流式处理，产物是小的 H5 加 CRB。这一档的旧代码没有多余的整文件读。
- **1m 读 12.4 倍、写 11.7 倍**：这个数据集的非零值 26 亿，超过 R 整数的上限（2^31 − 1），旧代码走流式，把基因按桶分到临时文件（scratch buckets）再合并，临时文件的写和回读被算进去；运行里有 5 个进程，常驻内存和峰值 16.6 GB 是 5 个进程的和（第 50% 的时刻还是 10.5 GB，第 75% 时 5.3 GB）。

### eae 的两列轮廓坐标：旧基线本来就不导出

eae 的 `x_exterior`、`y_exterior`（每个细胞一个多边形轮廓的坐标串，约 40 个数字，59 万个互不相同的长字符串）在旧导出里被直接跳过（`R/export_builders.R` 的 `.exportShouldSkipExtraMetaColumn`：文本列、细胞数不少于 1000，且与细胞名完全重复，或在内存里占 16 MiB 以上且不同取值数既大于 2000 又大于细胞数的十分之一）；上表 eae 的 195 MB 产物和 159.0 秒是在跳过这两列的情况下测的。新引擎的 `ingest` 原先"全部写出"，对这两列要读、排序、写，所以 E-26 里 eae 的新旧对比并不公平；现在新引擎按同一条规则跳过（提交 `d491b0760`，规格 6.6.2），对比才是同一件事。**新引擎 eae "跳过前"的数字（227.8 秒、产物 230 MB、峰值 6.89 GB）保留在 `measure-engine.md` 里。**

## 与 `NEWS.md` 里的同类数字对照

任务的验收是"同一量级，差异有解释"。

| NEWS 记录 | 是什么 | 本次对应的测量 | 对照 |
|---|---|---|---|
| 146 万细胞、23 亿个值的 h5ad（COVID-19 图谱，`ren`），Builder 流式构建 8.7 分钟、5.7 GB（`NEWS.md:366-370`） | Builder 里的流式构建 | `1m`：130 万细胞、26 亿个值，`convertH5adToCerebro` 加打包 687 秒（11.5 分钟）、16.6 GB。`ren`（61 GB）**未测** | 时间同一量级（1.3 倍）：`1m` 值数多 13%；这里的用时含 6.3 秒打包和约 1 秒的包载入。内存差 2.9 倍，**没有解释清**：NEWS 没说 5.7 GB 是什么口径（是否各进程相加、是否含打包），数据集也不同；本次是各进程常驻内存相加。不下结论 |
| 10 万细胞的构建 11.3 秒（`NEWS.md:968-970`） | `buildViewerPack` 一步（"A Build of 100,000 cells with the matrix in the CRB"），**不是**导出 | 本次没有 10 万细胞的数据集。打包一步的用时：visium-prostate 1.1 秒、xenium-prime（6.3 万细胞）0.9 秒、eae（59 万细胞）12.7 秒 | 同一类操作的量级相符（细胞数从 6 万到 59 万，0.9 秒到 12.7 秒，10 万细胞的 11.3 秒带了 CRB 内的矩阵，比这里的 H5 方式重）。**X-09 的"10 万细胞构建"另按新引擎的整条路径重新定口径，见 `measure-build.md`** |
| 只改配置、复用 H5 的缓存构建 7 秒（10 万细胞，`NEWS.md:1295-1300`） | Builder 里 Project 缓存构建的一部分 | **未测**（S-20 在旧 Builder 里量"改配置后再次构建"，见 `baseline-builder.md`） | |

## 没有量的

- 清缓存（冷）的运行：未测，源文件都是热缓存。
- Linux 上的旧代码：未测。新引擎在 WSL 上跑过一次 visium-prostate（49.5 秒，WSL 里源文件放在 ext4 上），只用来校验写字节的口径，见上。
- `ren`（61.4 GB，146 万细胞）：未测。
- 大档只有各一次，没有波动数据。

## 复现

```
powershell -File tools/perf/build/state.ps1    # 开跑前的整机状态：CPU、空闲内存、R/Chrome/node 进程数
Rscript tools/perf/build/measure.R --entry old --lib <装旧包的库> --data <large-examples> --out <输出目录> \
    --datasets visium-prostate,xenium-prime,eae,1m --label old --run 1
Rscript tools/perf/build/measure.R --entry new --lib <装新包的库> ...        # 新引擎，同一套参数
python tools/perf/build/summarize.py <输出目录>/old/results.tsv <输出目录>/new/results.tsv
```

每次运行的计数器序列（`series.tsv`）、摘要（`summary.json`）、`child.json` 和日志在 `<输出目录>/<label>/<数据集>-<次数>/`，本次的在 `C:\Users\wangx\Projects\catch\rebuild\perf\s11\`。

## WSL 对照（1m，单次）

X-08 在 WSL 里导出 1m 用了 5,550 秒，而 Windows 上同一阶段的新引擎（修复前，`9572459e5`）用 2,421 秒。假设是 WSL 里源文件放在 Windows 盘（`/mnt/c`，9P）上，读得慢。

**单次实测（2026-12-13，WSL，修复前的库，源 h5ad 先复制到 WSL 本地盘 ext4，`convertH5adToCerebro`，工具 `tools/perf/build/measure.R` 的 Linux 监视器）：1,921.5 秒**，读 59.70 GB（15.79 倍源）、写 34.09 GB（`wchar`，13.19 倍产物，没有 Windows 管道字节），峰值内存 3.59 GB，产物 2.58 GB、7,361 个文件。比 X-08 的 5,550 秒快 2.9 倍，量级落在约 2,000 秒，**假设成立**：慢的主因是源在 9P 上。注意：这次运行的最后约 12 分钟里，同一个 WSL 里另有我自己的单元测试在跑（几个 R 进程），没有隔离，所以 1,921.5 秒略有偏高的可能；只有一次，没有波动数据。记录：`C:\Users\wangx\Projects\catch\rebuild\perf\logs\wsl-1m-ext4.log`，WSL 里 `~/tmp_cerebro/20261213_1200_perf-linux-check/out/wsl-1m-ext4/`（产物和复制的源已删）。

没有量的：同一份修复后代码在 WSL 里的 1m；9P 上源的对照（本次只量了 ext4，9P 的 5,550 秒来自 X-08，不是本会话的测量，代码和机器负载也不同）。

## visium-mouse_brain（X-08 里 1,139 秒）

**未测**：任务被时间限制，没有在空闲机器上重测。X-08 里它只有约 1.2 万细胞却用了 1,139 秒（visium-dlpfc 121 秒），9P 读源解释不了这个差，怀疑当时机器上有别的负载，但没有证据。已列入"以后要做的测量"。
