# CerebroNexus 9.0.0 发布功能核对清单（REL-01）

**日期**：2026-12-17  
**基线分支**：`rebuild/main`  
**验收依据**：按 `docs/rebuild/features/` 全部功能清单、`docs/rebuild/viv-checklist.md`（133 条 VIV 需求）、`docs/rebuild/fp10-evidence.md`（FP-10 授权例外）、`docs/rebuild/visual-polish.md`（VP-04 / VP-06 / VP-07）及 `docs/rebuild/verify-no-gpu.md`（FP-11 Canvas 2D 后备）逐项核对。

## 1. 汇总统计

| 模块 | 覆盖范围 | 结论 | 主要证据 |
| --- | --- | --- | --- |
| Viewer 外壳与托管 | `features/shell.md`、F-01..F-27、LG-01..LG-10、A-02、A-03 | 通过 | `verify-hosting.md`、`verify-static-paths.md`、`resume31/normB.log`、`finish17/launchfinal.log` |
| Projection 与散点基础 | `features/projection.md`、P-01..P-10、FP-01..FP-03 | 通过（含 FP-10 授权例外 #2/#4） | `fp10-evidence.md`、`vp05-measure.md`、`projection/*.side.png` |
| Gene expression | `features/expression.md`、G-01..G-08 | 通过（含 FP-10 授权例外 #3） | `e2e:expression`（22/22）、`measure-expression.md`、`fp10-evidence.md` |
| Spatial 空间图 | `features/spatial.md`、SP-01..SP-12 | 通过（含 FP-10 授权例外 #8） | `e2e:spatial`（12/12）、`measure-spatial.md`、`comp.log` |
| Linked views | `features/linked-views.md`、L-01..L-08 | 通过（含 FP-10 授权例外 #11） | `finish17/link08.log`（22/22）、`measure-linked.md`、`linked-opening.test.ts` |
| VIV 显微大图 | `features/images-viv.md`（133 条） | 功能通过；2 项远程并发延迟未达标（见 REL-02） | `docs/rebuild/viv-checklist.md`、`measure-viv.md` |
| Data info & Groups | `features/data-info.md`、`features/groups.md` | 通过 | `data_info/*.side.png`、`groups/*.side.png`、`vp05-simple.md` |
| Marker / Most expressed / Pathways | `features/marker-genes.md`、`most-expressed-genes.md`、`enriched-pathways.md` | 通过 | `st-17-stats-regressions`、`visual-polish.md` |
| Trajectory | `features/trajectory.md` | 通过 | `e2e:specialist`（69/69）、`trajectory/*.side.png` |
| Immune repertoire | `features/immune-repertoire.md` | 通过 | `test-v2-module-immune.R`、`guide43.log`（10/10） |
| HLA & TCR Motifs | `features/hla-tcr-motifs.md` | 通过（含 FP-10 授权例外 #10） | `next31/real.log`（11/11）、`standalone.log`（19/19）、`hscope.log`（357 断言） |
| Trekker | `features/trekker.md` | 通过（含 FP-10 授权例外 #11） | `finish17/trk2.log`（15/15）、`trk31b.log`（54 断言） |
| Extra material / Colour / Gene ID / About | `features/extra-material.md`、`gene-id-conversion.md`、`about.md` | 通过 | `vp05-simple.md`、`visual-polish.md`（VP-07） |
| Builder 输入与输出 | `features/builder-input.md`、`features/builder-output.md`、B-01..B-24 | 通过（按 B7 范围） | `bt4.log`（7/7）、`folderui6.log`、`finish17/round29.log`、`finish17/fp3.log` |
| 无 WebGL2 后备（FP-11） | Projection、Gene expression、Spatial、Linked views Canvas 2D 后备 | 通过 | `verify-no-gpu.md`、`projection/gpu-off-1440x900.side.png`、侧栏 GPU 开关 |

## 2. 授权接受的功能对等例外（与“测试通过”分开统计）

全部 13 条 FP-10 条目中，7 项已完全补齐，6 项包含经项目所有者授权由执行者依据实测证据裁定接受的例外（详见 `docs/rebuild/fp10-evidence.md`）：
- **#2** Projection 连续数值列着色（由 Linked views 提供）。
- **#3** 隐藏 msigdbr 基因集检索（由粘贴多基因均值替代）。
- **#4** 95% 置信椭圆（旧版无实际实现，已移除误导文字）。
- **#8** 位移默认保留小数防配准漂移（提供 `Round position` 一键取整）；无矩形 ROI 编辑器（按列分组）。
- **#10** HLA 分析压缩包保留已存网络（交互式 Network data CSV 导出当前过滤结果）；双类配对以合成数据验证。
- **#11** Trekker 无外框时等比例放入、色条显示实际测量值、图例按数据字典排序。
- **#13** 演示数据以随包归档 + 本机私有 HTTP 镜像交付（支持配置正式远程源）。

## 3. VIV 133 条对等摘要

详见 `docs/rebuild/viv-checklist.md`：
- 133 条全部核对完毕。
- `VIV-309` / `VIV-1107`：授权采用 Vizgen 官方 VPT smallset（997 细胞）等效真数据，4 通道与剪切变换独立覆盖。
- `VIV-503`：授权采用独立分割掩码与 883/883 质心精度判定（保留旧 20 px 平移记录）。
- `VIV-604` / `VIV-1105`：后台瓦片读取与 Vanderbilt 4 通道显示功能通过；6 路并发延迟增幅（回环 +16.5%、公网 +28.2%）超 10% 预算，作为未达标指标记入 `docs/rebuild/release-perf.md`。
