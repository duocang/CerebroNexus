# VP-05 框架与公共部件、Projection、Data info、Groups、Colour management、About、Gene ID conversion：取舍与待办

分支 `rebuild/vp05-frame-projection`（基线 `a55f4952a`）。对照表是 `docs/rebuild/visual-diff.md`，每个处理过的条目末尾有 `〔本分支：…〕` 标注。

## 提交

| 提交 | 内容 |
|---|---|
| `995389191` | 共用控件：Dialog、InfoButton、PageHeader、SettingsButton、Switch、Box、Font Awesome 内联图标 |
| `788ca9a2c` | 框架（侧栏、Preferences、折叠突片、通知、启动遮罩、加载卡片）、Data info 页顶与上传、Groups、Colour management |
| `c99fbd53a` | 水平图例，PaneBar、SelectionStatus、ShareButton/ShareDialog |
| `7c6a5db6c` | Projection：页头、Share 与 Settings、panebar、选中状态条、图例移到画布上方 |
| `c0f01047e` | About 图标与文案，Gene ID conversion 盒子与模态 info |

## 做了什么（概述）

- 共用控件放在 `srcts/src/ui/`，各页代理可直接用：`Dialog`、`InfoButton`、`Box`、`PageHeader`、`SettingsButton`、`Switch`、`Icon`/`IconSprite`、`PaneBar`、`SelectionStatus`、`ShareButton`/`ShareDialog`、水平 `Legend`。
- R 写的页面（About、Gene ID conversion）用 `data-cnx-info` 钩子开同一个 info 对话框，用外壳注入的图标精灵画图标。
- 外壳暴露 `shell.prefs.tooltips` 和 `shell.prefs.highestOnTop` 两个信号。Projection 已读前者；Gene expression 读后者由 Gene 页代理接。

## 因新架构必须改（已写进 visual-diff.md）

- 没有 "GPU acceleration" 开关（F-12）：渲染器只有 WebGL2，没有 CPU 路径。
- 数据集加载卡片没有百分比（F-21）：数据按需读取，没有整体进度，改为不定进度条加已用时间。
- Colour management 的选色器（CM-05）：没有 colourpicker 库，分类级数可达 1640 以上，改为色块加 hex 按钮，弹出选择器只为打开的那一个创建。
- Projection 的 Info 去掉 "Confidence ellipses" 一条（PJ-02）：新版没有这个功能。
- Share 对话框的 View JSON 节只在页面给了处理器时出现，Projection 没有可导出的 JSON 视图（C-06）。
- 上传控件移到 Data info 顶部，旧地址 `?page=load_data` 映射到 `data_info`（DI-03）。

## 没做（原因）

- Projection：Split by 整套（PJ-05）、Group labels / Draw border / Keep plots square（PJ-07）、Group filters 的 chip 菜单（PJ-09）、Appearance 的 info 文案（PJ-08）。
- 选中细胞表（CP-01 至 CP-04、CP-11）：盒子 "Table of selected cells"、数值格式与着色开关、列过滤行、分页、Column visibility 与 Download 菜单都没做，量大且要先看原版并排截图。表头排序只在 `PagedTable`（Groups 页）做了。
- "Plot of selected cells"（CP-06）、组成卡的拖动与折叠（CP-08）、悬停卡与钉住卡的样式（CP-12、CP-13）、详情改居中对话框（CP-14）：未做，详情仍是右侧抽屉。
- Settings 抽屉非模态、可拖动（CP-19、C-07），抽屉分节样式（CP-20、CP-21），图表导出钮悬停才显示（CP-09、GR-09），图表图例（CP-24）：未做。
- Preferences 项的 "i" 气泡（F-14）。
- Session 超时对话框（F-23）：要 R 端的空闲计时和处理器。
- "Show all panels"（F-12）：留给 Linked/Spatial 代理。
- 其他页的 Share 钮、PageHeader、图例移出画布：由各页代理接入；现在其余页的图例仍叠在画布上（`.cnx-legend-box` 保留）。

## 待截图确认清单（需要运行原 Viewer 和新 Viewer 并排比对）

1. 侧栏：品牌区、版本号位置、菜单项间距与图标颜色（F-09、F-10）、Preferences 区、折叠突片。
2. 窄屏（767 px 以下）：汉堡钮位置、侧栏宽度、遮罩（F-18）。
3. 通知卡片的位置与样式（F-17）。
4. 基础排版（F-24）。
5. Data info：统计卡、两个组成面板、条形行、Explore 卡片（DI-05 至 DI-11、DI-13，样式来自基线，本分支未动）。
6. Groups：控件条顺序与文案（GR-03）、无分组时的提示（GR-05）。
7. Gene ID conversion：盒子内 `.cnx-result-choose` 的边框与盒子叠加是否多一层；DT 外观（GI-04）。
8. About：窄屏居中 200 px 的 logo 规则（AB-04）、图标颜色。
9. Projection：panebar 的静止透明度（`--cnx-panebar-rest` 0.6）与悬停显示；图例一行与折叠（24 项）；选中状态条两态是否占同一个槽、画布不抖动；图标是否与原版同形。
10. 工具条卡片（C-04）、Settings 按钮样式。

## 需要运行才能验证的清单（机器限制期间未跑）

- e2e 已改选择器但没有运行：`tests/e2e/projection/harness.mjs`（`useTool` 按 aria-label）、`projection.e2e.mjs`（Download PNG、`Show % of cells`、`Selected N /`、`showing N of M cells`、`Group filters`、Section info 改为对话框）、`stats/groups.e2e.mjs`、`stats/datainfo.e2e.mjs`、各页 `Dataset` 标签。需要在 Windows Chrome 上跑 projection、stats、linked、trajectory、rpages 的 e2e，修正可能还有的选择器偏差。
- `tests/e2e/projection/projection.e2e.mjs` 的详情抽屉检查（`.cnx-drawer .cnx-details`）没变，因为详情仍是抽屉。
- 性能：panebar 与 SelectionStatus 是普通 DOM，没有每帧重绘；悬停读 `shell.prefs.tooltips.value` 是事件处理里的一次读取。图例移出画布会改变画布框高度，Projection 打开和切换的计时未测，需要在 Windows GPU 上测一次。
- R 单元测试已在 WSL 跑过：`test-v2-module-geneid.R`、`test-vapp-app.R`、`test-vapp-upload.R` 全过。

## 需要用户裁定

1. Groups 的 Expression metrics info 标题沿用旧源码的 "Number of transcripts"（GR-08），很可能是旧版笔误，改还是不改。
2. Colour management 的每组 Reset 按钮旧版没有（CM-06），留不留。
3. Data info 多出的 4 个入口（Linked views、Trekker、HLA & TCR Motifs、Most expressed genes，DI-12），留不留。
4. 主题切换（亮暗）旧版没有，现放在 Preferences 里（F-15），留不留。
5. Gene ID conversion 的 info 比旧版多一段使用说明（GI-02），留不留。
6. 图例双击孤立某一级旧版没有（C-10），留不留。
7. 欢迎语作者给的 HTML 原样放入页面（与旧版一样信任作者），是否要过滤。
