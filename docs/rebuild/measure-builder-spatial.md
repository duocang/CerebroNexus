# Builder 空间预览核对

2026-12-15，WSL 正确性检查。安装本轮 R 包到临时目录，CNX_E2E_LIB 和 R_LIBS 同指该目录。运行 tests/e2e/builder/spatial.e2e.mjs，使用 small_spatialdata.zip 和本机生成的 PNG。选择器由测试提供选中的文件。构建和打开 Viewer 均走真实实现。

- b13flow43g.log 一项通过。选图到预览 4037 ms，包含选择器模拟等待。缩放提交到配方 192 ms。与另一台测量程序有重叠，只用于检查交互顺序。缺 Windows 空闲机测量和 59 切片列表计时。
- 首次加载切片时，对齐控件只检查了一次尚未填充的切片表。改为订阅面板状态，载入后相机初始化就会触发重查。覆盖不完整时有 BI-P11，修改 Scale X 和 Scale Y 后无此问题，任务数未变。对照 b13trace43.log、b13flow43e 至 g。前两轮打开应用失败后让 Builder 和输出应用共用本轮安装目录，并在浏览器上下文等新页面。
- pix43b.log 六个场景均通过。分别核对旋转、上下翻转、双向缩放、平移、组合以及 8200 × 300 图像。编辑后预览与装配成品逐像素完全一致，复位与初始画面一致。没有新增图片请求。首次大图测试等待第 0 层超时，检查发现双方均选用了第 2 层。现在等双方在同级显示并逐像素比较。

## 2026-12-16 预览与装配复核

在 WSL 运行 `node --test ../tests/e2e/builder/alignment.e2e.mjs`。首次向 Windows 挂载目录写入时，组合用例的原子改名报 `Permission denied`（tenpix.log）。把 CNX_E2E_TMP 指向 WSL 临时目录，tenlocal.log 10/10 通过。每例检查编辑前后有明显变化、编辑预览与成品逐像素相同、复位还原、会话复用、网络请求零次。WebGL2，800 × 600，设备像素比 1。

| 输入 | 操作和结果 |
| --- | --- |
| Visium breast crop，405 个点 | 用本机 RDS 和 H&E 原图走引擎装配。修改 338985 像素，预览和成品相差 0 |
| Xenium mouse brain，2000 个细胞 | 原始坐标 y 向上，添加 DAPI。修改 315592 像素，预览和成品相差 0 |
| 三个切片、每片一图 | 调整首片，其他片保留原始位置，比较当前显示画面 |
| ROI | 图像范围为 [3,37,2,28]，编辑和复位均无差异 |
| 其余六组 | 旋转、翻转、双向缩放、平移、组合变换、8200 × 300 图 |

flow31.log 的十个浏览器用例覆盖原六组、对齐控件、图片列表、按切片设置、从新建到打开 Viewer 的完整流程。本次只验正确性，性能预算另测。

### 问题逐项复核

- flowlinux.log 三条完整流程全部通过。首次添加图到预览 2934 ms，按 Enter 到配方确认 99 ms。另两次添加分别是 Visium 的 3335 ms、宽图的 3186 ms。包含本机文件选择器替身，不用于预算。
- sec59.log 测试从装载组件到滚动、删除第 59 项并核对 58 个名称、截图及浏览器退出共 727 ms，包含打包与浏览器启动，不能视为纯列表渲染耗时。按项目所有者最新指示，单独计时归最终测量窗口。
- p05b.log 两项通过，涵盖名称校验、非正单位、键盘修改、替换、跨切片共享。p14test.log 第二项验证失效样本列阻塞、修正和三个区域编辑，第一项定位 Range 超时已在 p05b 重跑。serialfull.log 原 Builder 套件串行 115/115，无跳过。
- BI-P17 首次运行 p17.log 在最终报告得到 `"left_out": []`。引擎只汇总了 ingest.json，现一并读取已经载入的 assemble.json 的说明并去重。p17fixed.log 对照通过后，清理 Windows 挂载目录报 ENOTEMPTY。改用 WSL 原生目录，flowlinux.log 在 View report 看到 8201 × 300 减为 4101 × 150 的说明。reportfix.log 的构建、报告、装配、Builder 共 668 条 R 断言通过。
- allrim.log 的 npm run all 前端 117 个文件 1818 项通过，包含类型、规则、样式与产物核对。上述补测只修改 R、浏览器用例和文档。

rb13final.log 十个 R 文件 1516 条断言通过，含 Visium、Xenium、SpatialExperiment、十二切片 AnnData 和 SpatialData 逐项核对。0 失败、0 警告、0 跳过。报告修正的补跑见 reportfix.log。
