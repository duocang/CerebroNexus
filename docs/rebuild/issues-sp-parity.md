# Spatial 页对齐旧 Viewer（VP-05）与功能补齐（FP-01、FP-02）：取舍与待办

分支 `rebuild/sp-parity-spatial`（基线 `a55f4952a`，并入 `rebuild/vp05-frame-projection` 的 `c99fbd53a`）。对照表是 `visual-diff.md` 的 E 节，处理过的条目末尾有 `〔本分支 sp-parity：…〕` 标注。

**这一轮没有跑浏览器、e2e、Shiny 应用和任何性能测量**（机器在做 Windows 性能测量）。以下"做了"指代码写好、单元测试和类型检查通过；"待跑"见末节。

## 做了什么

### FP-01

| 项 | 做法 |
|---|---|
| Sample / ROI（SPT-007、008） | `scope.ts`：样本与 ROI 列取自清单 `spatial.sample_column`、`roi_column`。只在选一个 section 时出现。默认第一个 sample；一个 section 只有一个 ROI 时默认该 ROI，多个则 "Separate ROIs"。选一个这个 section 里没有的 sample 时跳到第一个有它的 section；选一个没有当前 sample 的 section 时，sample 改成该 section 的第一个。 |
| 视图（view） | 为了不改渲染器、拾取器、旗标和底图的代码，Sample / ROI / Split 一律做成"子集 section"：`SectionData` 带自己的键（`000~s1~r2~x0`），像素与缓存仍按 `baseOf(sec)` 共用。面板键 = 视图键 + 可选 `#c<通道>`。 |
| Split by（SPT-009） | 单视图时按一个分类列拆成每个水平一个面板；候选是清单里水平数 2 到 500 的列（不含 Sample 列，分组列在前）。 |
| 网格里的 Embedding（SPT-004） | 网格里可放一个二维投影面板，排第一，点大小固定，不随缩放变，y 轴向上。 |
| 组轮廓（SPT-016） | `hulls.ts`（凸包，先用八个极值点去掉内部点，再单调链）；颜色是各水平的颜色，填充 0.08、线 0.7、线宽 1.5，画在点下面；隐藏的水平、被过滤的细胞不计入；点数不足三个角的水平没有轮廓。只在单 section、按分类列着色时出现。探针 `overlays.hulls` 是有轮廓的水平个数。 |
| 组标签（SPT-017） | 取各水平细胞的 x、y 分量中位数（≥ 200,000 个细胞时用 256 格直方图），面板宽 < 260 不写，超过 18 个字符截断，字号取作者的 `label_size`（默认 11），夹在面板内，隐藏水平不写。DOM 叠层，PNG 里同样写上。探针 `overlays.labels` 是写出的名字。 |
| 点外圈与暗底图描边（SPT-018） | 渲染器的点片元着色器多了环（`uRim`、`uRimFrac`）。"Draw border around cells" 是 `rgba(90,90,90,.42)`、宽 0.7；"Outline points on dark pictures"（默认开）按底图 16×16 平均亮度 < 0.35 判暗，白环随点大小由 2 px 起长、8 px 满。 |
| RGB 分通道（SPT-014） | 下拉 "RGB display"：Merged / Split channels。分开后每个通道一个面板（标题 "R: gene · section"），只显示该通道，其余两个通道取 0；三个面板共用一个空间与一份细胞。 |
| PNG（SPT-020） | 每个面板右上角的 PNG 钮、页头 Share 对话框和 PaneBar 的下载钮：从画布里切出该面板（`cropImage`），加图例、组标签和一行说明，文件名 `spatial-<面板>-<时间>.png`。探针 `lastExport` 带 `labels`。 |
| 悬停缩略图（SPT-003） | 指到 Sections 列表里一项，旁边出现该 section 的小图：最多 20,000 个细胞（等距抽样），按当前着色列上色。 |
| 线宽 | `render/overlay.ts`：线宽（CSS 像素 × 设备像素比）≤ 1.5 设备像素时仍用 GL `LINES`；更宽时每条线段画成一个实例化的四边形（TRIANGLE_STRIP，顶点位置从 RG32F 纹理里取），宽于 2.5 设备像素时加方形端帽。多边形填充用 TRIANGLE_FAN（凸多边形），轮廓用同一套线。 |
| Moran's I | 在显示的细胞上算：`vapp_derive_moran.R` 多接受 `only: [{column, level}]`（列须是分类列、水平须存在，按列名排序后入缓存键）；没有限定时请求与原来逐字相同，缓存键不变。 |

### VP-05

页头（PageHeader、Info、Share、Settings 用 vp05-frame 的共用件）、PaneBar、SelectionStatus（Focus、Clear、Table）、水平图例、术语（"Display mode"、"Sync zoom"、"Embedding"、"Point opacity"、"Show % of cells"、Appearance 与 Data 的 info 原文、Moran 的冒号加粗标签与弹窗）。Focus 是新写的 `focusSelection`：把该面板（及随它动的面板）缩放到它里面的已选细胞。

### FP-02

代码、脚本和一轮在负载很高的机器上的参考测量（结果见"FP-02 测量结果"）。三个大 demo（allen、cosmx、xenium-prime）的清单里都没有 `boundaries` 和 `molecules`，所以测量用的是合成数据：`tools/perf/spatial/make-overlay-data.mjs <源.cnx> <目标.cnx>` 复制一份 .cnx（`expr`、`cells`、图片目录用 junction，不占盘），给细胞最多的 section 加正六边形的 `bounds.bin`（每个细胞一个，默认 6 个顶点）、20 万个随机分子 `mol.bin`（60 个基因）和 `mol.genes.txt.gz`，并改清单。真实数据的边界形状和分子分布不同，数字只说明路径的量级。`tests/e2e/spatial/overlay-perf.e2e.mjs` 对 allen、cosmx、xenium-prime 各取细胞边界最多的 section，记下页面打开、开关 "Cell boundaries"、选第一个分子基因、再选第二个基因的时间，以及平移时的帧率（有无叠加层）和主线程最长任务。边界与分子点的读取和绘制路径没有改。唯一的优化是 `push()`：遮罩、`shown`、`inView`、各面板的 flags 和拾取的 skip 数组按依赖缓存（`memo.ts`），平移缩放时不再对全部细胞重算（见下面"优化前后"）。

## 因新架构而与旧版不同（已写进 visual-diff.md）

- Sample 和 ROI 来自清单声明的列，不是在 R 里运行时找；ROI 与底图的对应用"该 ROI 细胞范围中点落在哪张图的 `roi` 框里"。
- 一个 sample 占了整个 section、或 section 只有一个 ROI 时，视图就是整个 section（键同 section id，探针 `section`、`nPoints` 不变）。
- Split by 的候选列按清单里的水平数，不是各列在当前 section 里实际的水平数。
- "ALL_ROIS" 视图（"All ROIs" 且有多个 ROI）保留全部细胞，但只用没有 ROI 框的底图，与旧 Viewer 一致。
- 点大小 "Auto" 关闭时，点是固定的 CSS 像素（数据集建议值 × 滑块）；打开时按 section 的密度和面板大小。
- 渲染器只有 WebGL2，宽线用实例化四边形，没有 CPU 路径。

## 没做（原因）

- 底图编辑区（SP-10、C-23）：区块名 "Background image"、数字框、Lock aspect ratio、Copy alignment as preset、会话说明、section 页签、文案差异（Opacity 等）都还是原样；底图下拉仍在 Settings 里，没有搬到工具栏。原因：量大，且要先并排看原版截图。
- Sections 的 chips 字段（SP-03）：vp05-frame 没做共用的 chips 多选，仍是复选框列表。
- 基因选择器收成工具栏单个下拉（SP-08、C-25）：未做。
- SP-13（Group filters info 原文）、SP-15（覆盖层区的排版）、SP-17（画布下方的 "Plot of selected cells"）：未做。
- 底图列表缩略图（SPT-022 的图片部分）：只做了 section 的缩略图，没有图片列表的缩略图。
- 一个视图里 "All ROIs" 的分子点没有按 ROI 裁剪（分子点文件不带 ROI 列）。
- "Auto" 开关的位置在 "Groups and points" 区，不在 Point size 滑块右上。
- PNG 里没有色标（连续着色的色条）。
- Moran 的 `only` 过滤在 R 端按"该列在这些细胞上等于该水平"，与前端子集一致；多个限定同时有时前端按 Sample、ROI、Split 顺序，R 端按列名排序，只影响缓存键，不影响结果。

## 要问负责人

1. SP-02 的 Info 正文：现在是 Projection 页文本按空间页改写的版本。要不要逐字用旧 `cerebroProjectionInfo`（里面只讲降维）？
2. "ALL_ROIS" 的底图规则（只用无 ROI 框的图）在新数据上是否合适，有没有 ROI 框的清单样例可以核对？
3. Sample 默认第一个 sample 会使 Moran 的值与"整个 section"的参考值不同（`tests/reference/spatial` 的参考是整个 section）。有多个 sample 的数据集在 `reference.e2e.mjs` 里怎么处理：参考改成按第一个 sample，还是页面在做参考比对时选"全部"？tiny 样例里 section 000 有多个 sample，所以单元测试里的 Moran 请求已带 `only`。

## FP-02 测量结果（参考值，不是干净机器上的数）

- 环境：Windows，Chrome `--use-angle=d3d11`（真实 GPU），合成叠加层数据（见上），测量时机器负载很高：CPU 约 90% 到 97%，约 5 个其他 agent 同时在跑 e2e，浏览器和 node 进程各约 36 个。**这些数字只作参考，干净机器上的数留给协调者统一安排的测量窗口。**
- 第一轮（优化前）：

| 数据集（section） | 细胞数 | 边界顶点 | 打开 ms | 开边界 ms | 开分子 ms | 换基因 ms | fps 无叠加/边界/分子 | 最长任务 ms |
|---|---|---|---|---|---|---|---|---|
| xenium-prime（000） | 63 162 | 378 972 | 3475 | 264 | 243 | 107 | 63.7 / 64.4 / 65 | 72 |
| cosmx（005） | 150 101 | 900 606 | 2993 | 224 | 247 | 189 | 64.9 / 65.2 / 64 | 53 |
| allen（031，全集 3.94M 细胞） | 120 186 | 721 116 | 3319 | 270 | 243 | 150 | 39 / 44.3 / 45.2 | 808 |

- 优化后（`push()` 缓存；只重测 allen 和 xenium-prime，机器仍忙）：allen 打开 11 335、边界 329、分子 623、换基因 222、fps 48.9 / 56.6 / 60.2、最长任务 1025；xenium-prime 打开 3797、边界 224、分子 297、换基因 223、fps 59.6 / 60 / 59.6、最长任务 63。两轮之间的差别在这种负载下的噪声之内（打开时间从 3.3 s 到 11.3 s 就是负载造成的），**不能据此说缓存更快**；allen 的平移 fps 无叠加时 39 到 48.9，方向与预期一致，但没有受控对比。
- 帧率接近 60 可能是被垂直同步封顶，看不出余量。
- 没测：与旧 Viewer 的基线对比（规格 10.5 的"不慢 5% 或 50 ms"）；100 万点的平移 fps（最大的单面板是 allen 的 12 万细胞）；dpr = 2；干净机器。换基因（块已缓存，预算 100 ms）在这次负载下 107 到 223 ms，**超过预算，但无法区分是负载还是代码**，需要在干净机器上重测。
- 结果文件：`C:\Users\wangx\Projects\catch\spatial-perf\out-all2.json`（优化前）、`out-memo.json`（优化后）。

## 待跑（本机空出来之后）

1. （已跑）`test/render.test.ts` 在真实 Chrome（软件 GL）里 20/20 通过，包括三条新像素测试，GLSL 能编译。dpr = 2 没测。
2. （部分已跑）`npm run e2e:spatial` 7/7 通过（Windows Chrome）。`e2e:spatial:reference` 没跑：它需要 9 个参考数据集，且多 sample 数据集的 Moran 参考见上面第 3 个问题。
3. SPT-C-04（Sample / ROI）、SPT-C-08（组轮廓，`overlays.hulls`）还没有 e2e；各写一条：选 Sample 后 `nPoints` 与清单参考一致；组轮廓数等于至少有 3 个不共线点的水平数。
4. 在 dpr = 2 的屏幕上看宽线：边界（1 CSS px）应是 2 设备像素的三角形线，没有断口；缩放时不闪。
5. 暗底图描边：有荧光底图的数据集（xenium-prime？）上点小于 2 px 无环，8 px 满环。
6. PNG：单面板、网格里的一个面板、有组标签时文字位置与屏幕一致；高 dpr 下清晰。
7. FP-02 在干净机器上重测，并加旧 Viewer 基线和 100 万点平移（合成数据，路径指向 `make-overlay-data.mjs` 的输出目录，如 `catch\spatial-perf`）：
   `CNX_E2E_CNX=<输出目录> CNX_E2E_NAMES=allen,cosmx,xenium-prime CNX_PERF_OUT=<catch 下的文件> node --test --test-timeout=1200000 tests/e2e/spatial/overlay-perf.e2e.mjs`。
   对照规格 10.5：不比旧 Viewer 慢 5% 或 50 ms（取大者）；块已缓存时换基因 100 ms；100 万点平移缩放不低于 30 fps。`push()` 的遮罩已缓存；剩下的可疑处是 `visiblePolygons` 对每个多边形查一次遮罩、边界顶点超过百万时的上传、allen 上最长主线程任务 0.8 到 1 s（打开与开关叠加层时）。有了干净机器的数字再决定要不要按视口裁剪或分块。
8. `R` 测试在 WSL 里：`test-vapp-derive-moran.R` 已在 WSL 跑过（8 项全过）；全套 R 测试没有跑。

## 检查结果（提交时）

- `cd srcts && npm run build && npm run all`（`CNX_NO_BROWSER=1`，像素测试跳过）：类型、lint、vitest、check-style、check-dist 通过；`build.test.ts`、`rules.test.ts` 偶发超时，单独重跑通过。
- `Rscript tools/check_rebuild_rules.R ../rebuild-VPS`：no violations。

## FP-02 Windows D3D11 复测 2026-12-15

使用 catch/spatial-perf 的三份合成叠加层，实际细胞数据。fp43d.json 一轮 3/3 通过。全景下小于 4 像素的轮廓不画，三组全景轮廓数均为 0。用工具栏放大至轮廓可见，再放大两步，给 Settings 抽屉留空间。平移采用往返路径，避免下一组开始时视野已移开。首轮和两轮排查分别见 fp43、fp43b、fp43c 日志，原测法在全景或抽屉打开后等待轮廓超时。以下时间为毫秒。帧率统计浏览器动画帧。

| 数据集 | 总点数 | 单切片点数 | 打开 | 普通 fps | 开轮廓 | 轮廓 fps | 开分子 | 再换基因 | 分子 fps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| allen | 3938808 | 120186 | 2531 | 53.4 | 69 | 66.0 | 88 | 31 | 66.2 |
| cosmx | 793744 | 150101 | 1694 | 66.0 | 37 | 65.9 | 40 | 16 | 66.2 |
| xenium-prime | 63162 | 63162 | 1653 | 65.6 | 36 | 66.0 | 59 | 45 | 66.2 |

换基因均在 100 ms 内。选定切片没有百万点，不能用于证明百万点平移帧率。打开时间含页面加载和等待稳定，仍缺相同脚本的旧版对照。
