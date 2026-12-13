# 没有图形硬件时的浏览器行为（S-13）

问题：规格第 8.7 节把"开浏览器的机器"分成三档——有硬件 GPU、浏览器用 CPU 模拟 WebGL2、建不出 WebGL2。三档各自在 Chrome、Edge、Firefox 里长什么样，是否能被检测到，软件渲染的帧率多少？

**结论**：三档在 Windows 上都能复现并检测到。**软件渲染画 100 万个点只有 5 至 11 帧/秒**，所以"自动限制同时画的点数"这一档确实需要；10 万点时两种软件渲染器都在 48 帧/秒以上。**没有虚拟机，也没有 Linux/macOS，那些环境未测。** 这些实测只能说明"关掉硬件加速时浏览器会怎样"，不能说明"建不出 WebGL2 在真实用户里有多常见"（决定 8 的改判条件）。

## 方法

测试页 `tools/verify/webgl/index.html`：建 WebGL2 上下文（`antialias:false`，`powerPreference:"high-performance"`）；另试一次 `failIfMajorPerformanceCaveat:true`；读 `WEBGL_debug_renderer_info` 的渲染器名；画 1,000,000 个点（1024×768 画布，点大小 3，开 alpha 混合，两个顶点属性），每帧 `gl.finish()` 加 1 像素 `readPixels` 同步，量 60 帧（先丢 5 帧），取帧耗时中位数。驱动 `tools/verify/webgl/run.R`：每个配置在**私有配置目录**里起一个全新的浏览器进程（不碰用户正在运行的浏览器），页面把结果 POST 回一个本地 httpuv，**每个配置重复 5 次，取各次中位数的中位数**。

```
Rscript tools/verify/webgl/run.R <chrome|edge|firefox> <hw|sw1|sw2|sw3|sw4|sw5> [重复次数] [点数]
```

| 变体 | Chrome / Edge 参数 | Firefox 设置 |
|---|---|---|
| `hw` | `--use-angle=d3d11` | 默认 |
| `sw1` | `--disable-gpu` | `layers.acceleration.disabled`、`gfx.webrender.software` |
| `sw2` | `--disable-gpu --enable-unsafe-swiftshader` | `webgl.disabled` |
| `sw3` | `--use-angle=swiftshader --enable-unsafe-swiftshader` | `webgl.angle.force-warp` |
| `sw4` | `--disable-gpu --disable-software-rasterizer` | — |
| `sw5` | `--disable-3d-apis` | — |

环境：Windows 11；CPU i9-12900K（24 逻辑核）；GPU：NVIDIA GeForce RTX 4060（驱动 32.0.16.2114）、Intel UHD Graphics 770、一个虚拟显示适配器；全部 `--headless=new`（Firefox `--headless`）。版本：Chrome 158.0.8127.109，Edge 158.0.4370.61，Firefox 162.0。

**系统负载**：测量时另有其他任务在跑（WSL 里的数据抓取、其他会话），`Win32_Processor.LoadPercentage` 在各配置前后在 25% 到 88% 之间（见下表最后一列）。软件渲染吃 CPU，**这些帧耗时偏悲观，也不稳**（同一配置各次的范围见表），只作量级判断。硬件渲染受影响小。

## 结果（100 万个点，5 次的中位数）

| 浏览器 | 变体 | WebGL2 | 渲染器 | `failIfMajorPerformanceCaveat` 时失败？ | 帧耗时（最小/中位/最大 ms） | 帧率 | 负载（前→后） |
|---|---|---|---|---|---|---:|---|
| Chrome | `hw` | 有 | ANGLE，NVIDIA GeForce RTX 4060，D3D11 | 否 | 2.3 / 2.6 / 2.9 | 385 | 54→51% |
| Chrome | `sw1` | 有 | ANGLE，Microsoft Basic Render Driver（WARP），D3D11 | **是** | 167 / 169 / 175 | 5.9 | 63→42% |
| Chrome | `sw2` | 有 | ANGLE，Vulkan，SwiftShader | **是** | 91 / 92 / 95 | 10.8 | 63→60% |
| Chrome | `sw3` | 有 | ANGLE，Vulkan，SwiftShader | **否** | 109 / 114 / 118 | 8.8 | 37→25% |
| Chrome | `sw4` | **无** | — | — | — | — | 79→71% |
| Chrome | `sw5` | **无** | — | — | — | — | 69→37% |
| Edge | `hw` | 有 | 同 Chrome `hw` | 否 | 2.3 / 2.6 / 2.9 | 385 | 60→52% |
| Edge | `sw1` | 有 | WARP | 是 | 171 / 172 / 173 | 5.8 | 54→65% |
| Edge | `sw2` | 有 | SwiftShader | 是 | 104 / 109 / 111 | 9.2 | 53→44% |
| Edge | `sw3` | 有 | SwiftShader | 否 | 115 / 127 / 151 | 7.9 | 67→61% |
| Edge | `sw4`、`sw5` | **无** | — | — | — | — | 53→57%、73→60% |
| Firefox | `hw` | 有 | "ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 …), or similar"（**不是真实型号**，Firefox 对页面隐藏） | 否 | 11 / 11 / 11（5 次里只有 2 次返回，见下） | 91* | 54→62% |
| Firefox | `sw1`（只关合成加速） | 有，**仍是硬件** | 同上 | 否 | 7 / 11 / 11 | 91* | 44→76% |
| Firefox | `sw2`（`webgl.disabled`） | **无** | — | — | — | — | 66→62% |
| Firefox | `sw3`（`webgl.angle.force-warp`） | 有 | "Microsoft Basic Render Driver …, or similar" | **否** | 178 / 208 / 216 | 4.8 | 88→88% |

\* Firefox 的计时器精度被浏览器降低（整数毫秒），11 ms 这个数不能当作真实帧耗时，只说明 Firefox 硬件渲染也能轻松画完 100 万点；**没有与 Chrome 的帧率可比的数字**。

Firefox `hw` 和 `sw1` 各有 3 次、1 次在 90 秒内没有返回结果（headless 进程的冷启动问题，不是页面失败；`sw2`、`sw3` 全部返回）。这是测试驱动的不稳定，不是 WebGL 的结果。

## 帧耗时与点数（Chrome，软件渲染，5 次中位数）

| 点数 | WARP（`sw1`） | SwiftShader（`sw2`） |
|---:|---|---|
| 100,000 | 20.7 ms（48 帧/秒） | 13.0 ms（77 帧/秒） |
| 300,000 | 54.5 ms（18 帧/秒） | 32.1 ms（31 帧/秒） |
| 1,000,000 | 169 ms（6 帧/秒） | 92 ms（11 帧/秒） |

约线性。只画点、一个着色器通道的数字；Viewer 的真实帧还有底图、边界、覆盖层，**同样点数下会更慢，未测**。

## 对规格第 8.7 节三档的依据

| 档 | 实测依据 |
|---|---|
| 有硬件 GPU | Chrome、Edge 2.6 ms/帧画 100 万点；Firefox 能画完（精度所限无法给帧耗时） |
| CPU 模拟 | **Chrome 158 / Edge 158 在关掉 GPU（`--disable-gpu`）后不会建不出 WebGL2，而是静默退到 WARP（Windows 自带的软件 D3D11）或 SwiftShader，页面照样拿到 WebGL2。** 100 万点 5 到 11 帧/秒 |
| 建不出 WebGL2 | 只有显式关掉才复现：Chrome/Edge `--disable-gpu --disable-software-rasterizer` 或 `--disable-3d-apis`，Firefox `webgl.disabled`。这时 `getContext("webgl2")` 返回 `null`，测试页正确报告；规格要的"散点页显示说明、统计页照常"的前提（能检测到）成立 |

### 检测"是软件渲染"的办法

单靠 `failIfMajorPerformanceCaveat` **不够**：

- Chrome/Edge 在回退得到的软件渲染上会让它失败（`sw1`、`sw2`），但显式 `--use-angle=swiftshader` 时不失败（`sw3`）。
- Firefox 在 WARP 上也不失败（没有实现该语义）。

必须同时看渲染器名。实测出现过的软件渲染器名：`Microsoft Basic Render Driver`、`SwiftShader`。推荐规则：`failIfMajorPerformanceCaveat` 失败**或**渲染器名匹配 `/SwiftShader|Basic Render Driver|llvmpipe|softpipe|Software|WARP/i`。Firefox 的硬件渲染器名是伪装的（"GTX 980 … or similar"），不会误判为软件；但不能用它判断真实 GPU 型号。**Linux 的 `llvmpipe`、macOS 的软件渲染器名未测，名字来自常识不是实测。**

### 点数上限的数据

要在软件渲染下保持 ≥ 30 帧/秒（仅点的绘制），点数大致上限：SwiftShader 约 30 万，WARP 约 15 万。取 **10 万点**作为"自动限制"的起点：两种渲染器都在 48 帧/秒以上，仍给其他图层留余量。这个数要在 P-05 用真实页面（含图层）重测后再定。

## 没测的

- **虚拟机**：没有。真实虚拟机常见的是 `llvmpipe`（Linux）、VMware SVGA 或 Hyper-V 的 WARP；未测。
- **Linux、macOS** 上的 Chrome、Firefox：未测。
- **非 headless**（有窗口）模式：未测；headless 的 GPU 进程选择可能与有窗口不同。
- **黑名单 GPU / 旧驱动**导致 Chrome 自动禁用 WebGL2 的真实情况：无法在这台机器上复现。
- Firefox 的真实帧耗时：计时器精度所限，需要用 `privacy.reduceTimerPrecision=false` 重测。

## 对规格的建议（本任务不改规格）

1. 第 8.7 节第二档的检测写明：`failIfMajorPerformanceCaveat` 失败或渲染器名匹配软件渲染器正则；两个条件缺一不可（上面的数据）。
2. 第 8.7 节第二档的点数上限写 10 万点作为初值，注明"仅点的绘制，P-05 重测"。
3. （2026-12-13 补记：项目所有者要求保留旧版的 CPU 后备，决定 8 已改为"WebGL2 为主，建不出时用 Canvas 2D 后备"，任务 FP-11；下面的判断只说明这条实测本身没有触发原来的改判条件。）决定 8 的原改判条件（"建不出 WebGL2 的情况在真实使用里不少见，则补 2D 后端"）：这里的实测不触发它——默认配置的 Chrome、Edge 在关掉 GPU 时不会建不出；只有显式禁用才会。真实用户里的比例要靠线上遥测，这里没有。
