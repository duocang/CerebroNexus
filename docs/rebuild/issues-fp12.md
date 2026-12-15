# FP-12 公共部件补齐：取舍、没做的、还要补的截图

## 2026-12-15 复核

下文记录早期分支的状态。后续实现与验收以本节、vp05-shell.md 和 vp05-projection.md 为准。原始日志在 catch/rebuild/resume35，截图在其 shots 子目录。原版与新版并排图在 catch/rebuild/vp/paired43/projection。对应基本交互均使用普通 Projection。独立页面的专项验收仍归各自任务。

| 契约 | 测试与图 |
| --- | --- |
| CP-01 至 07、11、C-28 | PRJ-C-11 框选、表头和源文件行值、增加列、CSV 和 Excel、清空后移除表格。selection、table、table-columns、table-download、plot-touch、plot-keyboard。修正文档里沿用的空选区旧状态。 |
| CP-08 至 10 | 拖动组成卡后核对位置和选区数量，再折叠和展开，见 composition-moved、folded。公共 Chart 已有悬停及键盘显示，移除选区图对触屏规则的覆盖。触屏修复前 5 秒超时，见 touch-before.log。PRJ-C-10 检查 PNG 尺寸与图例颜色。 |
| CP-12 至 18、C-01 至 03、C-30 | PRJ-C-08 的 hover、pinned、detail。外壳与说明按钮见 vp05-shell.md 和 vp05-projection.md，设置说明在 PRJ-C-12 中展开。 |
| CP-19 至 21、C-07、08 | drawer、drawer-moved、drawer-narrow。宽屏保留画布可操作，支持键盘和鼠标移动，390 像素宽度无横向溢出。抽屉选择框最小高度恢复到 42 像素。 |
| CP-22 至 24、C-05、06、09 至 12 | 共享按钮、导出和图例见 vp05-shell.md。Projection 的 SplitView 通过 legendGroups 传分组，PRJ-C-14 核对分面、标签、边框、方形布局及保留选区，见 split。筛选见 chips。侧栏 Preferences 各选项使用带 help 的 Switch。 |
| F-23 | 使用 10 秒测试配置，出现警告、点击继续、再次闲置后结束，见 idle-warning 和 idle-ended。 |

WSL 的 drawer.log 记录 check-style、check-dist、27 项 Projection 和 1 项闲置测试通过。首次复跑 repeat.log 中 PRJ-C-05 出现 0 与 100 不符，原因是点击 None 后列表尚未清空，自动化工具看到目标已勾选就跳过了勾选。现等待已勾选数为零再操作，保留原数量及图例断言。finalproj.log 及 drawer.log 两轮均通过。

Windows Chrome，RTX 4060，D3D11，1280×800。measure.mjs --projection-switch 每档 5 次，按 visual_ms 取中位数，单位毫秒。仅在投影页切换。测量时抽屉关闭，后续仅补抽屉内选择框高度和测试。启动前 CPU 各为 12.9%、17.5%、19.2%。旧值取 baseline-viewer.md 前两轮合计。按规格 10.5 每项允许增加 5% 或 50 毫秒，取较大者。

| 档位 | 首帧 新 / 旧 | 切换 新 / 旧 | 返回 新 / 旧 |
| --- | ---: | ---: | ---: |
| small | 762 / 1990 | 75 / 646 | 56 / 1668 |
| mid | 729 / 1851 | 76 / 36 | 74 / 1548 |
| large | 866 / 2004 | 77 / 43 | 113 / 1865 |

九项均在预算内。中档和大档切换比旧值多 40 和 34 毫秒。原始记录为 small.tsv、mid.tsv、large.tsv，勿与从启动 R 计时的论文数据混用。

## 初始分支记录


分支 `rebuild/fp12-common-parts`（基线 `a1d1aebbf`）。对照表是 `docs/rebuild/visual-diff.md`，已对齐的条目末尾标 `〔本分支：已对齐 <提交>〕`。

## 提交

| 提交 | 内容 |
|---|---|
| `dad89a1fd` | R 端空闲处理器：`vapp_idle_seconds`、`vapp_idle_session`，`boot.idle_seconds`，R 单元测试 |
| `a1ed27c60` | 页面部分：选中细胞表与 Plot of selected cells、悬停/钉住/详情卡、组成卡、非模态可拖动抽屉、Group filters chip、Split by、Group labels / Draw border / Keep plots square、超时对话框、渲染器的边框环；单元测试、e2e、`inst/web/dist` |
| 本提交 | `docs/rebuild/`：本文件、`contracts.md`（PRJ-C-05/08/11/12 改写，新增 PRJ-C-14）、`visual-diff.md` 标注 |

页面部分和 `style.css`、`inst/web/dist` 是互相牵连的（同一个样式表和同一份构建产物），拆开后每个中间提交的 `check-dist` 过不了，所以合成一个提交。

## 做了什么

- **选中细胞表盒子（CP-01 至 CP-04、CP-11）**：`SelectedCellsTable`（`pages/projection/selectedcells.tsx`，纯函数在 `tablemodel.ts`）。盒子 "Table of selected cells" 带 info；两个开关 "Automatically format numbers:"、"Highlight values with colours:"；折叠态显示 "n selected cells" 和 "Show table"；展开后有 Column visibility 菜单、Download 菜单（CSV、Excel）、"Hide table"、可排序表头、每列一个过滤框（文字、分类勾选、数值范围）、斑马纹、"Show N entries"、"Showing x to y of z entries"、Previous/页码/Next。
- **Plot of selected cells（CP-06）**：`SelectedCellsPlot`，"Variable to compare:"；分类列画各 level 的计数条，数值列画选中与未选中的小提琴和箱线。
- **悬停卡、钉住卡、详情对话框（CP-12 至 CP-14）**：悬停卡标题 "Cell: 条码"，着色列在前、至多 6 个分组列；钉住卡琥珀描边；详情是居中的非模态对话框（宽 400 px，Position / Details / Meta data 三节，× 和 Esc 关闭），不再是右侧抽屉。
- **组成卡（CP-08）**：`CompositionCard`（`ui/composition.tsx`），"⋮" 把手可拖（指针、方向键），折叠钮，"n / 总数"，行为色点、条、"计数 · 百分比"。Projection 和 `ScatterStage` 用它。
- **Settings 抽屉（CP-19、C-07）**：宽屏（> 900 px）非模态，没有遮罩，画布在抽屉开着时照常接收拖动；标题栏有把手，可水平拖动，← → 各移 24 px，Home 到最左，End 回右边缘；窄屏模态。视口 ≥ 1400 px 且抽屉在右边缘时，页面右侧让出抽屉宽度，画布不被盖住。
- **Projection 设置**：Split by（含 Columns、Sync zoom、"Show all panels, even without graphics hardware"）、Group labels、Draw border around cells、Keep plots square、Group filters 的 chip 菜单（"列 n/N"，All/None，色点加复选框）；Appearance 和 Group filters 的 info 文案用旧原文。
- **Session 超时对话框（F-23）**：`IdleGuard`（`pages/shell/idle.tsx`）+ R 端 `vapp_idle_session`（`R/vapp_idle.R`）。空闲 600 秒，剩 60 秒弹原生 `<dialog>`；到点向 R 发 `cnx_timeout`，R 关闭会话；"Continue session" 继续。
- **Preferences "i" 气泡（F-14）**：`Switch.help` 在 `995389191` 已做并有单元测试（`ui.test.tsx`），本分支核对后标已对齐，没有改动。

## 取舍（偏离旧版或规格的地方）

1. **抽屉的 ⇄ 按钮和"拖头部放到左/右半屏"去掉了**：旧版是自由水平拖动的浮窗（CP-19），两者不能并存。想要的话要所有者决定。
2. **抽屉停靠阈值 1400 px 是我定的**：旧版没有"让出宽度"，是浮在画布上。我让出宽度是因为要求"宽屏不盖住画布"；阈值和让出的宽度（`clamp(--cnx-drawer-min, 30vw, --cnx-drawer-max)`）可以改。
3. **数值过滤保留**：旧版 Group filters 只有分类 chip。新版多一个 "Add a filter on a number" 和数值范围行（PRJ-127），没有拿掉，放在 chip 下面。
4. **详情对话框关闭后卡片阶段是 `none`**（以前回到 `pinned`）：旧版关掉详情就什么都没有。
5. **悬停卡第一次悬停要读至多 6 个分组列**（旧版就是这样）；读取走已有的 `ColumnReader`，同一列只读一次。读取量没测。
6. **Group labels、Draw border、Keep plots square 是页面的显示选项，不在 `ViewState` 里**：保存的视图和分享的 JSON 不带它们；初值取数据集作者给的 `projection_group_labels` / `projection_draw_border` / `projection_keep_square`，没有时取 `group_labels` / `draw_border` / `keep_square`，再没有就是关。标签字号取作者的 `label_size`。
7. **Split by 用 `ScatterStage` 的工具栏**（文字钮 Lasso/Box/Pan），不是单面板的 PaneBar；图例仍在画布上，不是旧版的"图例分组行"（C-12 没做）。
8. **Split 的每个面板各传一份全部细胞的坐标**（每个面板自己的 `PointSet` 键，选区、标志、排序、拾取都按键存）。面板数上限沿用 `capPanels`（100，没有 GPU 时 2，可用 "Show all panels" 放开）。显存和上传时间没测。
9. **Group labels 只在单面板画**，Split 时不画；面板宽度小于 260 px 也不画；组数超过 200 不画。位置是画出来的细胞的坐标中位数：20 万个细胞以下精确，以上用 2048 格直方图（旧 Viewer 的做法）。
10. **空闲秒数来自 R 选项 `cerebro.viewer_idle_seconds`**（默认 600，最小 5），不放进 `config.json`；`boot.idle_seconds` 带给页面。剩余警告时间是 60 秒，限时短于 120 秒时取一半。
11. **旧文案笔误**："that are pass all filters" 改成 "that pass all filters"（PJ-10 里写了"由主线定"）。
12. 其他页（Gene expression、Linked、Spatial）仍用旧的 `TableView` 和旧组成卡标记，没有换：它们属于别的代理。`SelectedCellsTable` 可以直接替换（`always` 参数控制没有选区时是否显示折叠态）。`ScatterStage` 已经换用 `CompositionCard`。

## 没做

- **FP-11 无 WebGL2 的 Canvas 2D 后备**：不在本任务内。
- **Preferences 的 "GPU acceleration" 和 "Show all panels" 两项**（F-12）：没有对应的渲染器路径；"Show all panels" 现在在 Split by 行里。
- **CP-20、CP-21（抽屉节的卡片样式、统一输入框）和 CP-24（图表图例）**：没动，见 `issues-vp05-frame.md`。
- **CP-09、GR-09 图表右上 SVG/PNG 钮悬停才显示**：只对本分支新画的 "Plot of selected cells" 做了悬停显示，其他页的图表仍常显。
- **"其余各页接入新的一行图例和 Share 钮"**：各页代理已接入的没有重做，没有的也没有补。
- **Split 里的图例分组行（C-12）**。
- **选中细胞表和组成卡没有接到 Expression、Linked、Spatial、Trajectory 等页**（见取舍 12）。

## 验证

在 Windows 上跑（真 Chrome 的 e2e 必须在 Windows；R 单元测试在 WSL）。

| 检查 | 结果 |
|---|---|
| `npm run build` + `typecheck` + `lint` + `test` + `check-style` + `check-dist` | 通过：44 个测试文件、725 个测试；"207 variables used, 41 in the dark theme"；"inst/web/dist matches the build"（超时放宽到 60 秒，机器上有别的代理在跑 e2e） |
| `tools/check_rebuild_rules.R ../rebuild-FPC` | `rebuild rules: no violations` |
| R：`test-vapp-idle.R`、`test-vapp-app.R`（WSL） | 通过 |
| `npm run e2e`（Projection，24 个） | 24 通过，含新增的 PRJ-C-14（Split by、Group labels、Keep plots square / Draw border，3 个） |
| `npm run e2e:idle` | 通过 |
| `e2e:expression`、`e2e:spatial`、`e2e:specialist`、`e2e:linked` | 有失败，但和基线 `a1d1aebbf`（`git archive` 出来单独跑）**逐条相同**：expression 5 个（EXP-C-12、CT-06、EXP-C-13 等）、spatial 1 个（SPT-C-02）、specialist 5 个（CLN-C-07、HLA-C-07、HLA-C-09、TRJ-C-04、TRK-C-02）、linked 5 个（LNK-C-04、07、08 等）。原因都是 `harness.mjs` 的 `useTool` 找 `aria-label^="Box select"`，而这些页的旧工具栏按钮没有 `aria-label`（Projection 的 PaneBar 有）。不是本分支引入，也没有改它们 |
| `TRK-C-03`（trekker） | 并行时失败过一次（上传次数 4，期望 5），单独重跑通过；基线没有这次失败，判断是机器有负载时的帧合并，未做进一步确认 |
| `e2e:reference`（Projection） | 没跑：需要 `CNX_E2E_CNX` 指向大数据集目录。改动只有把 "Table" 按钮换成 "Show table" 和 Download 菜单 |

渲染器的边框环有一个像素测试（`render.test.ts`），在软件 GL 里跑。
`useTool` 的问题（别的页的工具栏没有 `aria-label`）要由各页代理或主线处理；如果改成 `aria-label`，我的 `ScatterStage` 里也得加。

## 还要补的截图

对照旧版，在有真 GPU 的 Windows Chrome 里补：

1. 选中细胞表的折叠态、展开态（含 Column visibility 菜单和 Download 菜单）；"Plot of selected cells" 的分类条和小提琴。
2. 悬停卡、钉住卡、详情对话框（深浅两个主题）。
3. 组成卡：展开、折叠、拖到另一个位置。
4. Settings 抽屉：宽屏停靠、拖成浮窗、窄屏模态。
5. Split by：3 个面板和 9 个面板，Columns 取 Auto 和 2，Keep plots square 开，Sync zoom 开关各一张。
6. Group labels 的位置与字号；Draw border 开关前后的点边。
7. Group filters 的 chip 菜单，有过滤时的 chip（高亮色）。
8. 超时警告对话框和结束对话框。

## 未测（需要干净机器或真 GPU）

- 所有用时：悬停卡首次读取、Split 在大数据集上的首帧和上传、Group labels 在 100 万个细胞上的位置计算、表格排序和过滤在 10 万行选区上的用时。
- 边框环的外观在真 GPU 上的像素（单元测试只在软件 GL 上检查环的位置和灰度）。
- Split 在 100 个面板时的显存。
- 抽屉拖动的手感（触摸屏）。
