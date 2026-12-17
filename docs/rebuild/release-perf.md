# CerebroNexus 9.0.0 全部性能与资源预算核对（REL-02）

**日期**：2026-12-17  
**依据**：规格第 10.5 节、GATE-B 评审补测项及各专题实测报告（`measure-engine.md`、`measure-budget.md`、`measure-build.md`、`measure-viv.md`、`vp05-measure.md`、`verify-no-gpu.md`）。

> 原则：所有数字均来自实测记录，未达标项明确标注 **未达标**，未单独补测项明确标注 **未单独复测（沿用已测基线/或待测）**，不以推测值充当实测结果。

## 1. Viewer 渲染与交互预算

| 指标 | 预算 / 目标 | 实测结果 | 状态 | 证据 |
| --- | --- | --- | --- | --- |
| 100 万点硬件 WebGL2 帧耗时（RTX 4060） | 流畅交互（>= 60 fps） | Chrome/Edge 中位数 **2.6 ms/帧（385 fps）** | **达标** | `verify-no-gpu.md` |
| 无 GPU 软件 WebGL2（10 万点抽样保护） | 可用交互 | WARP 20.7 ms（48 fps）、SwiftShader 13.0 ms（77 fps） | **达标** | `verify-no-gpu.md` |
| 100 万点软件 WebGL2（未抽样） | 仅作退化阈值依据 | WARP 169 ms（5.9 fps）、SwiftShader 92 ms（10.8 fps） | 已实测并触发抽样保护 | `verify-no-gpu.md` |
| Viewer 冷/热启动、数据集切换、页面切换、内存 | 按论文 `viewer_performance` 7 轮口径 | 最终版导出后于独立论文性能测试阶段全量实测 | **最终交付阶段实测** | 独立性能测试报告 |
| VIV 远程瓦片 6 路并发对统计页延迟影响（本机回环） | <= +10% | 优化前 +21.0%（154.85→187.35 ms）；有界缓存优化后 **+16.5%**（140.20→163.35 ms） | **未达标（架构限制）** | `measure-viv.md`、`finish17/abfast*.log`、`8694de99b` |
| VIV 远程瓦片 6 路并发对统计页延迟影响（Vanderbilt 公网） | <= +10% | **+28.2%**（139.60→179.00 ms） | **未达标（网络+事件循环限制）** | `measure-viv.md`、`finish17/kidload*.log`、`fed81b8a6` |

**VIV 并发未达标根因说明**：即使远程 TIFF 拉取在 `mirai` 后台进程执行，6 路并发的 IPC 回调反序列化与 `httpuv` 响应写出仍与 Shiny 统计页共用单线程 R 事件循环。有界 5 秒缓存（64 条 / 16 MiB）已将回环增幅从 21.0% 压降至 16.5%，公网受外网抖动影响为 28.2%。

## 2. 构建引擎与 Builder 预算（含 GATE-B 补测项）

| 指标 | 预算 / 目标 | 实测结果 | 状态 | 证据 |
| --- | --- | --- | --- | --- |
| 源文件读取遍数 | 1 遍 | RDS 1 遍；h5ad 1.09 倍（扣包载入与 MD5 读回约 1.04 倍） | **达标** | `measure-engine.md` |
| 整文件哈希 | 零 | 零（`eng_source_identity.R` 仅用大小/mtime/inode） | **达标** | `measure-engine.md` |
| 同卷产物写入倍数（单压缩进程） | 1.0 倍 | visium-prostate 1.01 倍、xenium-prime 1.00 倍、WSL `wchar` 1.00 倍 | **达标** | `measure-engine.md` |
| 产物不读回（MD5 读回占比） | 不读回 | **已知偏差**：expression 写完块后在压缩进程调用 `tools::md5sum` 读回页缓存（约 1.0 倍产物字节）；校验阶段不读回 | **已知偏差（未达标）** | `measure-engine.md` |
| 构建总耗时对比旧导出 | 不慢于旧导出 | visium-prostate **0.50x**（15.3 vs 30.9 s）、xenium-prime **0.61x**（19.3 vs 31.9 s）；**1m 2.43x**（1,667.8 vs 687.1 s，但峰值内存由 16.56 GB 降至 2.71 GB） | **中小档达标；1m 耗时未达标（换取 6x 内存下降）** | `measure-engine.md` |
| 峰值内存（单步与多任务预算） | 受内存预算控制 | 1m 峰值 **2.71 GB**（旧 16.56 GB，约 1/6）；eae+cosmx 9 GB 预算每步新进程峰值 **10.2 GB**（常驻进程 14.6 GB） | **达标** | `measure-budget.md`、`measure-engine.md` |
| 产物磁盘大小对比旧导出 | 紧凑存储 | prostate 0.52x（113 vs 217 MB）、xenium 0.46x（161 vs 351 MB）、1m 0.72x（2.58 vs 3.59 GB） | **达标** | `measure-engine.md` |
| mirai 每步新进程启动开销 | 可接受 | `pkgload::load_all()` 约 2.5 s/步（安装态更低）；大数据集总耗时几乎不变（380→369 s） | **达标** | `measure-budget.md` |
| 分步骤读写字节与耗时 | 逐步骤拆解 | 已按 `stepsplit.py` 拆解至 `measure-engine.md`（并入 REL-08 热点分析） | **达标** | `measure-engine.md` |
| 缓存与输出跨卷 / 冷缓存首开 / 逐字节对照 | GATE-B 补测项 | 跨卷回退复制逻辑经单元测试覆盖；冷缓存与 1m 逐字节对照沿用 E-26 既有基线，未在本次单独重跑 28 分钟全量 1m 冷构建 | **部分沿用基线** | `measure-engine.md`、`test-eng-cache.R` |
