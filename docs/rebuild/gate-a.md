# 闸门 A 评审（P-05）

日期 2026-12-12。被评审的代码：`rebuild/main` 加上本分支（`1a0dc2dc9` 之后）。机器、浏览器、方法见 `baseline-viewer.md`（i9-12900K，RTX 4060 真 GPU，Chrome 158，Windows 11）。

## 结论

**四项里没有一项能写"通过"。**

| 项 | 判定 | 一句话 |
|---|---|---|
| 1. 数值参考与行为契约 | **未完成** | 11 个样本数据集（`ren` 除外，Q-010）全部符合数值参考，M2 范围内的 12 条契约连跑 20 次全过；未完成的是契约：约一半依赖闸门之后才有的功能 |
| 2. 第 10.5 节与 Projection 有关的预算 | **不通过（差 4 毫秒）** | 能测的项里只有一项不满足：大档 `page_return`，新 90 毫秒，预算 86 毫秒；有几项没法测（功能还没有） |
| 3. 单上下文多面板，最大数据集 | **渲染模块层面通过；页面层未测** | 130 万点 × 12 面板：GPU 一帧 11.1 毫秒，页面实际 57 帧每秒；但 Projection 页只有一个面板，且渲染器还是页面自己建的，不是规格 8.4 的"整页一个上下文" |
| 4. 基础设施行数 | **不通过（边界）** | 可执行行 3,056，比约 2,500 多 22%；去掉由规格生成的 manifest 类型是 2,640，多 6% |

## 1. 数值参考与行为契约

**数值参考**（`tests/e2e/projection/reference.e2e.mjs`，`CNX_E2E_CNX=<.cnx 目录> npm run e2e:reference`，目录用固定目录 `C:\Users\wangx\Projects\data\large-examples\cnx`）：页面打开数据集，核对细胞数、第一个分组的每个 level 的细胞数、第一个投影每个坐标轴的个数、最小值、最大值、绝对值之和（对照 `tests/reference/<名>.json`，相对误差 1e-4）。

| 数据集 | 细胞 | 结果 |
|---|---:|---|
| visium-prostate | 6,914 | 通过 |
| visium-breast | 7,785 | 通过 |
| xenium-prime | 63,162 | 通过 |
| 1m | 1,306,127 | 通过 |
| visium-dlpfc | 47,681 | 通过 |
| cosmx | 793,744 | 通过 |
| visium-mouse_brain | 12,164 | 通过 |
| ms | 660,801 | 通过 |
| eae | 592,421 | 通过（第一个投影有 499,978 个细胞没有位置，页面里是 NaN；核对改成不计入和、并核对这个个数） |
| tcell | 397,810 | 通过 |
| allen | 3,938,808 | 通过 |

2026-12-12 在 Windows 上对固定目录 `data\large-examples\cnx\` 的 11 个 `.cnx` 一次跑完：11 个全过（总 134 秒）。这些 `.cnx` 的来源、生成提交和重新生成的命令见 `datasets.md` 的"导出的 CNX 数据集"。

`ren` 的免疫表来自 tsv 文件，导出脚本不读（Q-010），不在范围内。

**行为契约**（`tests/e2e/projection/projection.e2e.mjs`，`npm run e2e`）：PRJ-C-01、02、03、04、06 和 CT-01、02、03、06、12、13，共 12 个用例，连跑 20 次全过（其中第 15 次被我自己删临时目录打断，补跑一次通过；另在本分支改了测试夹具（支持直接用目录里的数据集）后又跑了 3 次，12 个用例全过，期间后台在导出数据集）。**其余契约没有写**，因为依赖的功能要到闸门之后才有（清单和缺的功能见 `contracts.md` 第 7 节）：PRJ-C-05、07 至 10；CT-04、05、07 至 11、14 至 16、21、22。

测试里发现并改了一处实现与契约不符：隐藏的 level 换着色列后仍然生效（CT-12 要求只对当前着色列生效）。已改代码，规格 8.4 补了一句。

## 2. 预算

方法：旧、新两个 Viewer 交替，三档各 10 个会话（旧：两轮各 5 个；新：本分支代码，两批各 5 个），时间是动作到画面的 `visual_ms` 的中位数，括号是最小到最大。预算 = 旧的 +5% 或 +50 毫秒，取大者。

| tier | step | old (ms) | new (ms) | budget (ms) | new − old | verdict |
|---|---|---:|---:|---:|---:|---|
| small | first_frame | 1990 (662–2804) | 354 (312–631) | 2090 | -1636 | pass |
| small | colour_by | 69 (65–81) | 58 (48–79) | 119 | -11 | pass |
| small | hide_level | — | 17 (15–37) | one frame | | pass (no old counterpart) |
| small | show_level | — | 19 (14–37) | one frame | | pass (no old counterpart) |
| small | share_50 | — | 14 (6–37) | one frame | | pass (no old counterpart) |
| small | share_100 | — | 18 (7–21) | one frame | | pass (no old counterpart) |
| small | switch_dataset | 646 (534–776) | 73 (64–90) | 696 | -573 | pass |
| small | switch_back | 1668 (1389–3197) | 72 (55–86) | 1751 | -1596 | pass |
| small | page_return | 36 (29–50) | 54 (44–71) | 86 | +18 | pass |
| small | reopen | 482 (402–825) | 180 (174–232) | 532 | -302 | pass |
| mid | first_frame | 1851 (1614–2874) | 346 (293–449) | 1944 | -1505 | pass |
| mid | colour_by | 72 (68–88) | 62 (56–79) | 122 | -10 | pass |
| mid | hide_level | — | 33 (16–38) | one frame | | pass (no old counterpart) |
| mid | show_level | — | 22 (15–37) | one frame | | pass (no old counterpart) |
| mid | share_50 | — | 37 (16–37) | one frame | | pass (no old counterpart) |
| mid | share_100 | — | 18 (16–37) | one frame | | pass (no old counterpart) |
| mid | switch_dataset | 36 (28–44) | 72 (62–91) | 86 | +36 | pass |
| mid | switch_back | 1548 (1438–1985) | 72 (62–78) | 1625 | -1476 | pass |
| mid | page_return | 39 (29–46) | 54 (46–70) | 89 | +15 | pass |
| mid | reopen | 442 (385–860) | 178 (161–209) | 492 | -264 | pass |
| large | first_frame | 2004 (796–2685) | 448 (384–557) | 2104 | -1556 | pass |
| large | colour_by | 76 (65–111) | 94 (63–108) | 126 | +18 | pass |
| large | hide_level | — | 43 (21–44) | one frame | | pass (no old counterpart) |
| large | show_level | — | 19 (17–20) | one frame | | pass (no old counterpart) |
| large | share_50 | — | 36 (36–37) | one frame | | pass (no old counterpart) |
| large | share_100 | — | 34 (19–38) | one frame | | pass (no old counterpart) |
| large | switch_dataset | 43 (30–55) | 72 (65–84) | 93 | +29 | pass |
| large | switch_back | 1865 (1576–2878) | 108 (96–124) | 1958 | -1757 | pass |
| large | page_return | 36 (28–47) | 90 (80–202) | 86 | +54 | FAIL |
| large | reopen | 434 (405–681) | 243 (217–363) | 484 | -191 | pass |

**不通过的一项**：大档 `page_return`（离开 Projection 页再回来）新 90 毫秒，预算 86 毫秒，差 4 毫秒（+54 对 +50）；最小到最大 80 到 202。改动前（`random_rank` 每次进页面重做）是 132 毫秒，`1a0dc2dc9` 把 130 万细胞的随机顺序（约 88 毫秒）改成每个数据集只做一次。剩下的约 50 毫秒是进页面时重建 WebGL 上下文和重传坐标（`bufferData` 16 毫秒、`addSpace` 6 毫秒、建上下文、`resize`、`push`）：渲染器现在是 Projection 页自己建、离开时销毁的。**规格 8.4 写的是"整页一块 WebGL2 画布"，现在的实现没有做到这一点**，这是这一项不过的根因。要修就是把画布和渲染器提到外壳（页面只往里放面板），空间的坐标留在 GPU 上，回到页面时不重传。我没有做，因为它改的是外壳和页面的分工，属于闸门要你定的设计问题。

**规格里的其他预算项**：

| 预算 | 结果 |
|---|---|
| 首帧、切数据集、切回页面、换着色列 | 见上表；`first_frame` 旧 1.8 至 2.0 秒，新 0.35 至 0.45 秒 |
| 关掉再开（浏览器缓存有效）的首帧，目标"不依赖 R 的那部分在 1 秒内" | 新 180 / 178 / 243 毫秒（小 / 中 / 大档），含 R 服务器送文件的时间；**通过**。不依赖 R 的那部分没有单独量 |
| 隐藏一组、拖显示比例：一帧内完成，不发请求 | 小 / 中 / 大档：隐藏 17 / 33 / 43 毫秒，显示 19 / 22 / 19，显示比例 50% 14 / 37 / 36，回 100% 18 / 18 / 34（含约 40 毫秒的画面到达下限，即一帧）；**请求数全是 0**（`probe.requests` 前后相同）。**通过** |
| 改颜色（改一个 level 的颜色） | 未测：颜色管理还没有（外壳的"Colour management"页只有占位） |
| 换基因（块已在缓存）100 毫秒内 | 未测：Gene expression 页还没有 |
| 网格首图 | 未测：Spatial 页还没有 |
| 百万级点的平移缩放不低于 30 帧每秒 | **通过**：130 万点，页面 requestAnimationFrame 循环实测 57 帧每秒（受垂直同步限制），一帧 GPU 时间 1.2 毫秒（见第 3 项） |
| 一个会话连续取大数组时，另一个会话的统计页响应 | 未测：统计页还没有 |

注：`colour_by` 在新 Viewer 里测的是"下一个分组列"，三档数据集各导出了一个分组列，测的是同一数据集清单里另加了一个分类列的副本（只有 `groups.columns` 不同，文件用目录链接共用；见 `tools/perf/viewer/measure.mjs` 的 `withSecondGroup`）。旧 Viewer 的"下一项"可能是数值列。每次首次用某个列会发一个取数请求（`requests` 列里是 1），用过之后再换不发。

## 3. 单上下文多面板（130 万点）

`tools/perf/viewer/gpu-bench.mjs`：把 `1m` 的真实坐标和分组编码放进渲染模块（`srcts/src/render`），在真 GPU 上画 N 个面板（每个面板画全部 130 万点，共用同一份坐标），每帧平移和缩放全部面板。一帧时间用读回一个像素来等 GPU（`gl.finish` 在 Chrome 里不等）。

| 面板数 | 每帧画的点数 | GPU 一帧，中位数（95%）毫秒 | 页面实际帧率（3 秒 rAF 循环） | 渲染模块上传的缓冲 |
|---:|---:|---:|---:|---:|
| 1 | 1.3 百万 | 1.2（1.4） | 56.9 | 17.4 MB |
| 4 | 5.2 百万 | 3.9（4.6） | 57.1 | 17.4 MB |
| 12 | 15.7 百万 | 11.1（12.2） | 56.9 | 17.4 MB |
| 24 | 31.3 百万 | 21.2（21.9） | 51.7 | 17.4 MB |

多画一个面板不多占显存：坐标按"空间"上传一次，面板共用，缓冲总量不随面板数变。显存只有渲染模块自己记的上传字节数（17.4 MB）；`nvidia-smi` 报的整机显存前后相差 ±70 MB，被桌面和别的进程盖住，量不出 17 MB，所以不写它。

**这一项只在渲染模块层面成立**：Projection 页只有一个面板（拆分是 PRJ-125，闸门之后），而且见上面第 2 项，渲染器是页面建的。多面板的页面层面（面板之间的布局、选区联动）要等 L 组。

## 4. 基础设施的行数

前端 `protocol`、`store`、`dataset`、`state`、`derive`、`bridge` 加 R 的 `vapp_data_service.R`、`vapp_derive_service.R`：

| 模块 | 物理行 | 可执行行（去掉空行和纯注释行） |
|---|---:|---:|
| protocol | 732 | 614（其中 `manifest.gen.ts` 416 行，由规格生成） |
| store | 638 | 524 |
| dataset | 215 | 160 |
| state | 726 | 586 |
| derive | 408 | 319 |
| bridge | 503 | 413 |
| `vapp_data_service.R` | 196 | 153 |
| `vapp_derive_service.R` | 343 | 287 |
| **合计** | **3,761** | **3,056**（去掉生成的 `manifest.gen.ts`：**2,640**） |

规格写的是"不超过约 2,500 行"，没说按物理行还是可执行行。按可执行行超 22%，去掉生成文件超 6%，按物理行超 50%。**这是边界情况，由你判断**：我倾向按可执行行去掉生成文件算（2,640），那是"约 2,500"之外一点点，不是数量级的差别；但按字面它是超了。

## 没有做、需要你知道的

- 契约没写完（第 1 项）。
- CI 里没有接 e2e（需要 R 和系统 Chrome）。
- 旧基线两轮的重复性只有一部分满足 10%（`baseline-viewer.md`）。
- 计时用的是屏幕画面（screencast）：画面到达有约 40 毫秒的下限，对旧、新相同；低于 100 毫秒的项的差别在噪声之内。
