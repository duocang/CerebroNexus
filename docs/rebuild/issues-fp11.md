# FP-11 无 WebGL2 的 Canvas 2D 后备：取舍、限制、没做的和未测的

分支 `rebuild/fp11-canvas2d`（基线 `f4bb63baa`，`rebuild/main`）。规格第 8.7 节、决定 8（2026-12-13 改判）、Q-011 第 1 条；契约见 `contracts.md` 末尾的 "无 WebGL2 的 Canvas 2D 后备"。

## 提交

| 提交 | 内容 |
|---|---|
| `34fdfb536` | `srcts/src/render/canvas2d.ts`、`canvas2dpoints.ts`、`canvas2dlayers.ts`、`flags.ts`、`gpureport.ts`；`createRenderer` 先试 WebGL2、取不到就用后备；`Renderer.device.backend`；六处 `gpu` 探针改用 `gpuReport`；`inst/web/dist` |
| `ee50d41f6` | 读像素测试 `srcts/test/render-canvas2d.test.ts`（13 项）、`test/browser/scenes.ts`、`harness.ts` 的 `openSessionWithoutWebgl`、`package.json` 的 `e2e:canvas2d` |
| `68c35f06d` | `tests/e2e/canvas2d/canvas2d.e2e.mjs`（7 项） |
| 本提交 | 本文件、规格 8.7、`contracts.md` 末尾、读像素测试的阈值收紧到 5% |

## 做了什么

- `createRenderer(canvas)`：`getContext("webgl2")` 返回 `null` 或抛错时，在同一个画布上取 2D 上下文，返回同一个 `Renderer` 接口的实现。页面、状态、`derive`、`interact` 没有改（只有 `gpu` 探针那六行读 `backend`）。`getContext` 仍只在 `render` 模块里，`tools/check_rebuild_rules.R` 无违规。三个文件合计 684 行（约 1,200 的预算内），最大的 295 行。
- 点：分类（隐藏的 level）、数值（色带、缺失值灰）、RGB 三基因（按各自最大值归一）；隐藏标志、选中标志与 `dimUnselected`、绘制顺序（`setOrder`）、显示比例（同一个固定随机序号）、`opacity`、`border`、`rim`、每点自己的大小、`mix` 的两处位置插值、二维相机（旋转、翻转、缩放）、三维相机（CPU 逐点投影，近的点略大，与 WebGL2 同一个公式）。
- 底图（`addImage`/`removeImage`/`hasImage`，仿射含旋转与剪切，不透明度）、叠加层（折线、多边形、点，`below` 的先后）、`snapshot`（按 alpha 预乘的字节，设备像素，上行在前）、`resize` 带 `dpr`、面板挪动或删除后原处清空。
- 上限和降级（规格 8.7，数字未改，实测见下）：每个面板最多 10 万个点，相机 200 毫秒内动过时 2 万个，停下 200 毫秒后重画补回；超过时取"要画的点"里固定随机序号最小的那些，在面板右下角写 "Showing N of M cells (no WebGL2)"（这行字也在 PNG 里）。探针 `gpu().capped` 是上一帧留了点的面板数。
- 探针：`gpu()` 是 `{webgl2, software, backend, capped}`（`bridge/probe.ts` 的 `ProbeGpu`；`backend`、`capped` 可缺，没有页面的统计页不给）。后备的 `device` 是 `{name: "Canvas 2D", software: true, backend: "canvas2d"}`，所以各页现有的 `hasGpu()` 把它当作没有 GPU：同时只画 2 个面板并有提示（PRJ-118）。

**对 `Renderer` 接口的改动**：只有 `device` 多了 `backend: "webgl2" | "canvas2d"`（探针要报）。方法和类型没有动，没有触发决定 8 的改判条件。`FLAG_HIDDEN`、`FLAG_SELECTED` 挪到 `flags.ts`（两个后端共用，避免 `renderer.ts` 与 `canvas2d.ts` 互相 import），仍从 `renderer.ts` 和 `index.ts` 导出。

## 与 WebGL2 路径的差别（有意的，或测出来的）

- **点的边缘**：WebGL2 的着色器把点的外 15% 半径渐隐，同样大小的点墨迹量只有整圆的 0.81 至 0.86；后备画圆的半径取名义半径的 0.93（`SOFT_EDGE`），墨迹量与 WebGL2 相差在 3% 内（5、9、20 像素的单点实测）。边缘像素不是同一批，所以对比用容差：13 个场景里整块面板相差超过 64 的像素占 0 至 2.7%（测试阈值 5%）。
- **同色相邻的点合并成一条路径填充**：只在点完全不透明时（不透明度 1、颜色 alpha 255、没有淡化）；半透明的点逐个填充，所以叠加处颜色累积与 WebGL2 一致。随机排列的分类色会几乎每个点一次 `fill`，这是点数上限存在的原因。
- **`rim` 与 `border`**：用描边近似着色器里的混色环（`rim` 的环宽等于给定宽度，`border` 为 0.7 像素、42% 的灰），读像素测试只验证颜色方向（环的颜色在边缘出现），对比场景里相差 1.7%。
- **线宽**：画布的线宽是 CSS 像素，不分"细线 / 四边形线"两档，没有 GL 线的 1 设备像素限制；读像素测试里 6 像素宽的线占 5 至 7 行，细线不超过 2 行。
- **底图的滤波**：放大（一个图像素大于一个设备像素）时用双线性（与 GPU 的线性滤波一致），缩小时用 `imageSmoothingQuality = "high"`；"按面板在屏幕上的像素大小选图片层"仍是页面的事，没有变。
- **没有 `buffer`/`texture` 上传计数**：`stats` 里 `bufferUploads` 等恒为 0；依赖这些计数的契约（TRK-C-03 的"每次移动只多一次 N 字节上传"）只对 WebGL2 页有意义，不在后备页上跑。

## 实测

浏览器：本机 Chrome（`--disable-3d-apis`，`getContext("webgl2")` 为 `null`），画布 1000 × 700，点大小 3，8 种颜色随机排列，`measure.mjs`（`C:\Users\wangx\Projects\catch\rebuild\fpe\`）。每次画完用 `getImageData` 读 1 个像素强制画布刷新，所以包含光栅化。**测量时别的代理在同一台机器上跑 Chrome 和测试，只作量级，不是标准测量。**

| 点数 | 着色 | 首帧 | 重画（改着色，取 5 次中位数） | 相机移动中的一帧（2 万个点） |
|---:|---|---:|---:|---:|
| 10,000 | 分类，不透明 | 772 ms（含冷启动） | 65 ms | 69 ms（没到上限，画了全部 1 万个） |
| 50,000 | 分类，不透明 | 342 ms | 247 ms | 137 ms |
| 100,000 | 分类，不透明 | 562 ms | 518 ms | 92 ms |
| 100,000 | 数值，不透明 | 588 ms | 541 ms | 127 ms |
| 100,000 | 分类，不透明度 0.6 | 434 ms | 451 ms | 98 ms |
| 200,000 | 分类，不透明 | 511 ms | 494 ms | 97 ms |
| 500,000 | 数值，不透明 | 723 ms | 690 ms | 194 ms |

读法：每个点约 5 微秒；5 万点（规格 10.5 要求记录的）首帧约 0.34 秒、一次重画约 0.25 秒（上限内全画）；10 万点上限的一帧约 0.5 秒；点数更多时首帧和重画约 0.5 至 0.7 秒（只画 10 万个，剩下的是一遍筛选），相机移动中的帧 0.1 至 0.2 秒。因为 5 万点到 10 万点之间是线性的，上限 10 万和 2 万没有改。**没有和 WebGL2 路径比这些数，也没有说谁快。**

读像素对比（13 个场景，面板 120 × 100）、孤立点的位置与墨迹对比（6 种相机 × 3 个点：位置相差 0.3 像素内、墨迹量相差 10% 内）、页面级对比（Projection 0.22%、Gene expression 0.25%、Spatial 单 section 加底图 0.23%、加轮廓 0.20%、Linked views 0.54%）的数字见 `contracts.md` 末尾和测试输出。

## 没做的

1. **`tiled` 图片的 CPU 合成：已做（VIV-13h，细节见 `contracts.md` 的"Canvas 2D 的瓦片合成"）。** 下面是做之前写的计划，保留作记录：VIV-13 的 `Renderer` 图像接口还不存在（规格 8.4 的 "大显微图" 一条、todo 的 VIV-13 说明要交接"解码后的样本数组和变换，不只是纹理句柄"）。后备要实现它，需要的东西：每个通道一个单通道样本数组加对比度窗口、颜色或色带、仿射含剪切；只合成视野内的瓦片、按屏幕分辨率逐通道加色；交互时先画上一次的合成。通道数上限 8 随它一起做。VIV-13 定了接口后，在 `canvas2dlayers.ts` 旁加 `canvas2dtiles.ts`，预计 200 至 300 行，总量仍在 1,200 行内。**VIV-13 的作者要把接口的改动通知 FP-11。**
   - 接口已定（VIV-13a）：`PanelSpec.tiles`（`TileLayer`）、`Renderer.putTile`、`hasTile`、`dropTiles`、`tileStats`（`srcts/src/render/tiletypes.ts`），Canvas 2D 里原来是桩，VIV-13h 换成了实现；约定见 `contracts.md` "瓦片层（VIV-13）"，CPU 合成的参考实现在 `srcts/test/helpers/tile-reference.ts`。通道数上限 `CANVAS2D_MAX_CHANNELS` = 8。
2. **上下文丢失后重建失败**：WebGL2 路径本来就不处理上下文丢失（`isContextLost` 只在清空时用），后备也没有。一个画布取过 WebGL2 上下文后不能再取 2D，所以丢失后换后备需要页面换一个新画布，是页面层的事，没有做。瓦片层（VIV-13）同样：WebGL2 路径上瓦片纹理丢失后，渲染器只保证不崩并报明确的错误，由页面重新 `putTile`（渲染器不留样本，`store` 的缓存留着）；VIV-13a 记。
3. **Spatial 页三维面板的坐标轴三脚架**：旧 `drawAxes3D` 的三脚架新版 WebGL2 路径也没有（`srcts/src` 里没有对应代码），不属于 FP-11；对等清单里若要，WebGL2 和后备要一起补。

## 未测

- **瓦片图在后备上的页面级**：VIV-13h 只在渲染器层有读像素测试（`render-canvas2d-tiles*.test.ts`），没有 `--disable-3d-apis` 的整页 e2e（页面还没有把瓦片层接进 `Spatial`，见 VIV-13j）；与 WebGL2 路径的逐像素对照等 VIV-13d；真实低配机器（无 GPU 的笔记本、虚拟机）的用时未测，只有本机 Chrome 的数字（`todo.md` 的 VIV-13h 备注）；DPR 大于 2、8 个通道、整屏 4K 的用时未测。

- **Firefox、Safari、手机浏览器**：只在 Chrome 158 和 Edge 158 上试过（`--disable-3d-apis`；Chrome 另试 `--disable-gpu --disable-software-rasterizer`，`getContext("webgl2")` 同样为 `null`，同样落到后备，画了 100×100 的场景）。Firefox 的 `webgl.disabled` 没有试（playwright-core 不带 Firefox 构建）；规格 8.7 的检测写的是 `getContext` 的返回值，不依赖浏览器，但没有在 Firefox 上跑过。
- **页面级的点数上限和提示**：tiny 样例只有几百个细胞，页面里碰不到上限，没有 e2e；读像素测试用 `maxPoints`、`movingPoints`、`settleMs` 选项覆盖了上限、取哪些点、提示字、移动中的更小上限和停下后的补画。todo 的验收里 "点数限制和提示有 e2e" 因此只做到单元层；要做 e2e 需要一个 10 万个细胞以上的数据集（`inst` 里没有，`data/large-examples` 里有，未用）。
- **`devicePixelRatio` 大于 1 的页面**：读像素测试用 `resize(100, 100, 2)` 验证了 `snapshot` 的大小和中心像素，e2e 都是 1。
- **深色主题**、**窗口缩放时的重画**、**`OffscreenCanvas` 作为画布**（接口接受，没有测）。
- **Linked views 里的 3D 面板（PCA）和 Trekker、克隆、HLA 网络页**：这些页用同一个 `createRenderer`，读像素测试验证了 3D 和叠加层，页面级只跑了 Projection、Gene expression、Spatial、Linked views 四页（Linked views 在后备页上只画 2 个面板，与 SwiftShader 页相同）。
- **构建器的预览（`builder/preview.tsx`、`spatialpreview.tsx`）** 也调 `createRenderer`，没有在无 WebGL2 的浏览器里打开过。

## 环境上的问题（需要主会话知道）

- 任务说明里说 `srcts/node_modules` 是指向 `rebuild-main` 的 junction、已就绪；实际 `rebuild-main/srcts/` 下没有 `node_modules`，junction 悬空，`tsc`、`vitest` 都找不到。我删掉了这个 junction，在本 worktree 里 `npm ci`（198 个包，约 30 秒，`node_modules` 被 git 忽略）。其他用同样 junction 的 worktree 如果也在 `rebuild-main` 上悬空，会遇到同样的问题。
- `render-canvas2d.test.ts` 开两个 Chrome（一个带 WebGL2，一个不带），`afterAll` 里关浏览器在机器负载高时会超过默认的 10 秒，已设 120 秒；全套 `npm run test` 在负载下 `build.test.ts`、`rules.test.ts` 偶尔超时，单独加 `--testTimeout=180000 --hookTimeout=180000` 重跑通过（见下）。

## 验收结果

- `npm run build && npm run all` 的各步：`check-types`、`typecheck`、`lint`、`check-style`、`check-dist` 通过；`vitest run --testTimeout=180000 --hookTimeout=180000`：55 个文件、883 项通过（其中 `render.test.ts` 21 项 WebGL2 读像素在真实 Chrome 上通过，没有改动；`render-canvas2d.test.ts` 13 项）。
- `Rscript tools/check_rebuild_rules.R ../rebuild-FPE`（在 `rebuild-main` 里）：`rebuild rules: no violations`。
- `npm run e2e:canvas2d`（Windows 真实 Chrome 158，`CNX_E2E_TMP=C:/Users/wangx/Projects/catch/rebuild/e2e`）：见汇报。

## 需要所有者决定的

- 点数上限 10 万 / 2 万、面板右下角的提示文字 "Showing N of M cells (no WebGL2)"、停下 200 毫秒后补画：是否照此定。数字按本机的量级定，没有更多依据。
- `tiled` 图片的后备是否仍要做（Q-011 第 1 条的决定里有，等 VIV-13 接口）。
