# VP-05b 外壳与公共展示部件：各行处理结果

分支 `rebuild/vp-05b-shell`（基线 `29742dfdc`）。依据 `visual-diff.md` 的 F-、NAV-、CP-、C-、GR-09 各行和 `style-map.md` §7 B。并排截图（旧版是基线集，新版此分支，都是 1440x900，窄屏 390x844）在 `C:\Users\wangx\Projects\catch\rebuild\vp05b\`：`before\` 是改动前的新版，`after\` 是改动后（旧、新、并排三张，`<页>\<状态>-<视口>.{old,new,side}.png`）。

## 做了什么

| 内容 | 位置 |
|---|---|
| Preferences 的 "GPU acceleration" 开关（默认开）：关掉后新开的页面和已开的页面（重画一次）都用 Canvas 2D；`createRenderer` 的入参 `forceCanvas2d`，缺省读开关 | `render/backend.ts`（新，28 行）、`render/renderer.ts`（工厂入口两行）、`pages/shell/{state,shell,sidebar}` |
| Preferences 的 "Show all panels"：只在没有 GPU 的浏览器里、或 GPU acceleration 关着时出现；状态 `shell.prefs.showAllPanels` | `pages/shell/{state,sidebar}` |
| 图表右上 "SVG" "PNG" 钮悬停才显示（键盘聚焦也显示，触屏常显），前缀下载图标；图表图例在图内右侧带标题（窄屏顶部留 34 px）；图表悬停卡改旧版的浅色卡 | `charts/chartview.tsx`、`charts/icon.ts`、`style.css` |
| `ui/colourbar.tsx`：`ColourBar`（低端、渐变、高端、说明；`≤`、`≥` 无空格；`shared` 写 "Shared expression range: lo–hi"；`digits="significant"` 是 Linked 的两位有效数字）、`MiniRamp`（Distinct 面板的迷你渐变） | `ui/colourbar.tsx` |
| `ui/panehead.tsx`：`PaneHead`（名称 + 较淡的 " · N cells"、通道色点、迷你渐变、角色徽标槽、`extra` 槽、Enlarge/Restore 钮用 expand/compress 图标） | `ui/panehead.tsx` |
| `Legend` 的 Split by 分组行（`groups` 参数：标题 "名称:"、最多 24 项、"+N more"） | `ui/legend.tsx` |
| `ShareDialog` 的自定内容槽（`children`，写在 Image、View JSON 两节之后、状态行之前） | `ui/share.tsx` |
| 图标 `compress`、`table-cells-large`、`triangle-exclamation`（FA Free，取自 R 包 fontawesome 0.5.3） | `ui/icons.ts` |
| 抽屉里的复选框改旧版的自绘方块（18 px、1.5 px 灰边、选中描边加勾为强调色）；抽屉里没有内容的节整节隐藏 | `style.css` |
| 窄屏侧栏的 × 钮改旧版的描边方钮（36 px、圆角 8、26 px 字、距顶和右 10 px）；侧栏遮罩 `rgba(28,28,30,.36)`（单独的变量，不动对话框和抽屉的遮罩） | `style.css` |
| vp-shots 新状态：`projection` 的 `collapsed`、`gpu-off`、`settings-moved`、`notice`，`groups` 的 `chart-hover`；状态选项 `keepMouse`（不把鼠标移开） | `tools/verify/vp-shots/` |

## 各行结果

处理的取值：已一致 / 已改 / 因新架构保留差异 / 未做；截图名是 `after\` 下的文件。

| 编号 | 处理 | 说明与截图 |
|---|---|---|
| F-09 | 已一致 | 17 个图标和颜色并排核对一致（`projection/empty-1440x900.side.png`、`groups/full-1440x900.side.png`）。 |
| F-10 | 已一致 | 项间距 28.5 px 一致，选中是琥珀胶囊，悬停底同。 |
| F-12 | 已改 | GPU acceleration 开关做了（开/关见 `projection/gpu-off-1440x900.side.png`）。文案按实情："Uses WebGL2 to draw plots. Turn off to use a 2D canvas. Large plots may then show only a sample of the points."（旧文案 "WebGPU or WebGL … the CPU" 与实现不符）。"Show all panels" 开关只做了外壳一半，见下"需要别的子任务接"。 |
| F-17 | 已一致 | 位置右下 24 px、宽 340、圆角 10、内边距 14/16、文案逐字（`projection/notice-1440x900.new.png`，旧版没有按地址指定数据集的办法，只拍了新版，旧值取自 `custom.css:1938-1950` 对数）。 |
| F-18 | 已改（部分） | 断点 767、汉堡钮左上、侧栏宽 `min(84vw,320px)`、滑入、滚动隐藏之前已一致；本任务改了 × 钮（描边方钮）和遮罩色（`projection/nav-390x844.side.png`）。窄屏页内布局（页头换行位置、工具条折行）是 Projection 页的，归 VP-05e。 |
| F-24 | 已一致 | 字体栈、14 px/1.5、标题 650 并排无可见差异（各并排图）。 |
| F-27 | 已一致 | `viewer.ts` 登记了全部 17 个页面 id，占位页不会出现；没有加测试（页面登记在 `viewer.ts` 里，不能不启动整个 Viewer 去读）。 |
| NAV-01 至 NAV-04 | 已一致 | `pages.ts` 的顺序、图标、文案、"HLA & TCR Motifs" 大小写都已是旧版的（`PAGES`，`shell-frame.test.tsx` 检查每页有图标）。 |
| CP-09、GR-09 | 已改 | 所有图表（Groups、Expression metrics、Trajectory 等）的 SVG/PNG 钮悬停才显示，带下载图标（`groups/chart-hover-1440x900.side.png`）。DT 表格的排序、页长是 GR-10，已由之前的提交做了。 |
| CP-20 | 已一致（已有）+ 已改 | 抽屉节卡片（圆角 10、灰底、10.5 px 大写小标题、info 钮靠右）`style.css` 里早已有（`projection/settings-1440x900.side.png`），`issues-vp05-frame.md` 写"未做"已过时；本任务加了"没有内容的节整节隐藏"。"Group filters" 的节名已是旧名。 |
| CP-21 | 已改（部分） | 复选框改旧版的自绘方块；输入框取 `style.css` 现有的描边框（34 px）。抽屉里的选择框旧版是 42 px 高，新版 34 px，未改（属表单控件，VP-05c）。 |
| CP-24 | 已改 | 图例在图内右侧，带标题，方块色标 12 px，窄屏顶部留 34 px。 |
| C-08（备注） | 已一致 | `Section` 的 `info` 早已可选（`infoNode` 也可）。 |
| C-12 | 已改（组件） | `Legend` 的 `groups` 参数和 `LEGEND_GROUPS = 24`，单元测试 3 条。Projection 接入归 VP-05e，Expression、Spatial、Linked 归 VP-05g、i、j。没有截图：`visium-prostate` 只有 `seurat_clusters` 一个分组列，拍不出"Split 的列与着色列不同"的状态。 |
| C-13、C-14 | 已改（组件） | `ColourBar`、`MiniRamp`，单元测试 6 条。四处旧写法（`linked/legendbar.tsx`、`expression/expression.tsx`、`spatial/genecontrols.tsx`、`trekker/trekkerpage.tsx`）没动，由 VP-05g、i、j、n 换用；Linked 的小范围两位有效数字是 `digits="significant"`。 |
| C-15 | 已改（组件） | `PaneHead`，单元测试 3 条；Linked 的 `linked/panes.tsx` 由 VP-05j 换用（它的 Restore 现在用 rotate-left 图标，旧版是 compress，换用时会变对）。 |
| C-29 | 已一致 | `Box` 之前已做。 |
| C-31 | 未做 | "Loading data set…" 与错误提示的旧文案没读到（旧 `cell_views.js`），无法定论，留给各页。 |
| 图标 | 已改 | 三个图标已加。Gene expression 页的 `⚠` 字符（`expression/controls.tsx:83`）是 VP-05g 的文件，该页换成 `Icon name="triangle-exclamation"`。 |
| ShareDialog 槽 | 已改 | `children`，单元测试 1 条；Linked 的 Copy link 由 VP-05j 放进去。 |

## 需要别的子任务接的

- **Show all panels 的同一个状态（F-12）**：外壳里有 `shell.prefs.showAllPanels`，但四处页内状态还是各自的信号：`projection/split.ts` 的 `everyPanel`、`linked/session.ts` 与 `spatial/session.ts` 的 `showAll`、`clonal/session.ts` 的 `everyPanel`，以及各自设置里的开关。这些文件分属 VP-05e、i、j、l，本任务不动。要接的做法：页内把本地信号换成 `shell.prefs.showAllPanels`（页面拿得到 `shell`），页内的开关（Split by 行里的）绑同一个信号，并且只在 `!gpuAvailable() || !shell.prefs.gpu.value` 时显示。2026-12-14 已决定保留 Linked 的 `showAll`。新建布局读取外壳偏好，已保存的布局按保存值恢复；后续同步开关时不得用外壳默认值覆盖恢复值。
- GPU acceleration 关掉时，页面会重建（外壳给页面组件换了 `key`）：页内未保存的状态（选区、相机）丢失；Linked 的 `keepView` 不受影响，别的页没有。这是 Canvas 2D 与 WebGL 不能共用同一个 canvas 元素的结果。
- GPU 开关不保存，刷新页面后恢复为开（旧版也是 Shiny 输入，刷新后恢复）。

## 没做的

- 侧栏、通知等"并排看起来一致"的行没有做像素差异比较，只是并排肉眼看。
- 浏览器没有 GPU 时 Preferences 的 "Show all panels" 的显示：e2e 的 Chrome 能建 WebGL2，无 GPU 的显示条件只在"GPU acceleration 关着"这一支上验过。
- 抽屉在触屏上的拖动、图表悬停钮在触屏上常显（`@media (pointer: coarse)`）未测。
- 图表的颜色块在深色主题下的对比度只看了 Projection 页的深色图（`projection/dark-1440x900.new.png`），图表页的深色未拍。

## 2026-12-14 公共部件复核

- F-12 文案采用 WebGL2 和 2D canvas 的实际含义。关掉加速时大图可能只画部分点，用户能据此判断要不要关。未测的速度不写进帮助。Linked 对恢复保存布局的处理见上。
- C-12 用 30 个类别和 30 个分组的独立部件复现，折叠后整个分组行被 66 像素上限裁掉。现在只限制类别列表，分组行保留前 24 项和 +6 more。tools/verify/vp-shots/legend.mjs 核对 1440、390 像素宽度下的折叠和展开，检查分组行能命中。两种宽度可反复折叠。页面接入职责保持原分工。
- 截图在 C:/Users/wangx/Projects/catch/rebuild/resume1214/bshots。side-legend-* 对比 4e5c85049 与修复后的相同部件夹具，旧 Viewer 没有同一夹具。groups-focus-390x844.png 是 Groups 页键盘聚焦 SVG 时的窄屏截图，图标和分组图例均可见。对应浏览器用例 1/1。触屏与真无 GPU 设备未测。
