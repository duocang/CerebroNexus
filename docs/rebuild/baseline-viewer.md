# 旧 Viewer 的计时基线（S-10）

规格第 10.5 节的 Viewer 预算"不慢于旧基线 +5% 或 +50 毫秒（取大者）"，基线在这里。工具在 `tools/perf/viewer/`，用法见该目录的 `README.md`。

## 机器和方法

| 项 | 值 |
|---|---|
| 机器 | i9-12900K，128 GB 内存，Windows 11 专业版（build 26300） |
| 显卡 | NVIDIA GeForce RTX 4060，Chrome 报告 `ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 … Direct3D11 …)`（真 GPU，不是软件渲染）；另有核显 Intel UHD 770 |
| 浏览器 | Chrome 158.0.8127.109（系统装的，`channel: "chrome"`，无头），1280 × 800，参数 `--use-angle=d3d11 --ignore-gpu-blocklist` |
| 驱动 | playwright-core 1.66.0，Node v22.23.1 |
| R | 4.6.1（Windows），shiny 1.15.0 |
| 被测的旧 Viewer | 冻结基线 `cc06cf5e8`（包版本 8.5.18），用 `pkgload::load_all` 加载，`launchCerebro(mode = "closed", crb_file_to_load = …)` |
| 日期 | 2026-12-12 |

方法（两个 Viewer 相同，细节在 `tools/perf/viewer/frames.mjs`）：

- 每个会话新起一个 R 服务进程、一个全新的浏览器 profile；一轮 = 每档 5 个会话；旧、新两个 Viewer 交替跑；跑的时候不做别的事（没有构建、没有测试）。
- 时间从动作发出算起，到画面：用 Chrome 的 screencast 取带合成器时间戳的帧，在 helper 页里把"投影所在的画布"区域逐帧与动作前的画面、最后的画面比较。`visual_ms` = 之后该区域不再与最后画面不同的第一帧；`first_ms` = 该区域已出现最终变化的四分之一的第一帧。表里用 `visual_ms`。
- screencast 本身有开销，且帧到达有约 40 毫秒的下限（旧、新 Viewer 都一样）：低于 100 毫秒的项，两轮之间相差十几毫秒是噪声，不是差别。
- 一个会话里依次做：`first_frame`（从导航开始，浏览器什么都没留）、`colour_by`（"Colour by" 里的下一项）、`switch_dataset`（换到第二个数据集并显示它的投影）、`switch_back`、`page_return`（离开 Projection 页再回来）、`reopen`（关掉页面、新开一页，浏览器缓存有效，R 服务不变）。
- 旧 Viewer 的特殊处：它打开 `crb_file_to_load` 的**最后一个**文件，所以要测的数据集放在最后；换数据集要去 Load data 页，因此旧的 `switch_*` 含"换完再点 Projection 页"；旧的 "Colour by" 也列数值列，"下一项"就是列表里下一项。R 端缓存（服务器写的首页、首屏文件）沿用本机默认位置，所以除了本轮第一个会话外都是"用过的"服务器。

三档（每档第二个数据集用来换）：

| 档 | 数据集 | 细胞 | 第二个数据集 |
|---|---|---:|---|
| small | visium-prostate | 6,914 | visium-breast |
| mid | xenium-prime | 63,162 | visium-prostate |
| large | 1m | 1,306,127 | visium-prostate |

## 结果（毫秒，每格 5 个会话的中位数）

"两轮合计"栏是 10 个会话的中位数，括号里是最小到最大。

| tier | step | round 1 | round 2 | both rounds | rounds differ |
|---|---|---|---|---|---|
| small | first_frame | 1979 | 2002 | 1990 (662–2804) | 1 % (23 ms) |
| small | colour_by | 67 | 80 | 69 (65–81) | 19 % (13 ms) |
| small | switch_dataset | 655 | 593 | 646 (534–776) | 10 % (62 ms) |
| small | switch_back | 1570 | 1740 | 1668 (1389–3197) | 11 % (170 ms) |
| small | page_return | 40 | 34 | 36 (29–50) | 18 % (6 ms) |
| small | reopen | 479 | 484 | 482 (402–825) | 1 % (5 ms) |
| mid | first_frame | 1823 | 1969 | 1851 (1614–2874) | 8 % (146 ms) |
| mid | colour_by | 73 | 69 | 72 (68–88) | 6 % (4 ms) |
| mid | switch_dataset | 36 | 36 | 36 (28–44) | 0 % (0 ms) |
| mid | switch_back | 1537 | 1559 | 1548 (1438–1985) | 1 % (22 ms) |
| mid | page_return | 39 | 39 | 39 (29–46) | 0 % (0 ms) |
| mid | reopen | 426 | 457 | 442 (385–860) | 7 % (31 ms) |
| large | first_frame | 2150 | 1929 | 2004 (796–2685) | 11 % (221 ms) |
| large | colour_by | 80 | 67 | 76 (65–111) | 19 % (13 ms) |
| large | switch_dataset | 41 | 45 | 43 (30–55) | 10 % (4 ms) |
| large | switch_back | 1873 | 1857 | 1865 (1576–2878) | 1 % (16 ms) |
| large | page_return | 42 | 35 | 36 (28–47) | 20 % (7 ms) |
| large | reopen | 434 | 424 | 434 (405–681) | 2 % (10 ms) |

## 验收："同一项连测两轮，中位数相差不超过 10%"

**部分满足。** 18 项里 12 项两轮相差不超过 10%（`small switch_dataset` 是 10.4%，按四舍五入算在内）。超过的 6 项里，4 项是 100 毫秒以下的项（`small` 和 `large` 的 `colour_by`、`page_return`，两轮相差 6 到 13 毫秒，在上面说的噪声之内）；另 2 项是 `small switch_back`（两轮 1570 和 1740，相差 170 毫秒，11%）和 `large first_frame`（2150 和 1929，相差 221 毫秒，11%）。这两项的单次值本身就分散（最小到最大差 2 到 3 倍：旧 Viewer 的首屏和换数据集里有等 R 的部分）。结论：旧基线可用于判断"差几百毫秒"的结论，不能用于判断"差 10%"的结论；与新 Viewer 比时每项都给出了最小到最大。

## 没有测的

- 换基因、网格首图：新 Viewer 还没有这两个功能（G 组、SP 组），之后随各页补测。
- 第四档（多 section 空间，`eae`）：它的项是网格首图，同上。
- "一个会话连续取大数组时，另一个会话的统计页响应"：新 Viewer 还没有统计页。
- 旧 Viewer 的冷启动（清空 R 端缓存后的首次打开）：没有清缓存，见上面"方法"。
