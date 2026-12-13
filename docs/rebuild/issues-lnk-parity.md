# Linked views 对齐旧版与补功能缺口（VP-05 Linked、FP-03）

分支 `rebuild/lnk-parity-linked`（从 `rebuild/main` a55f4952a 建出，中途合入了共用部件 995389191 和 `rebuild/main` a1d1aebbf）。范围是 `srcts/src/pages/linked/`；没有改别人的页面、`shell/` 和 `ui/`，只在 `scripts/check-style.mjs`（见 §2 第 9 条）、`tests/e2e/linked/` 和下面三份文档里动了共享位置。

## 1. 做了什么

### FP-03 功能缺口

| 项 | 做法 | 代码 | 单元测试 | e2e |
|---|---|---|---|---|
| 克隆面板（LNK-003、LNK-051 至 LNK-053、LNK-C-01） | "Rank stack" 与 "Expansion bands" 两种布局；坐标归一到 0..1，坐标轴名和扩张层标签画在面板上；选区的 "Top clonotypes" 表，点一行选中该克隆的全部细胞 | `clone.ts`、`clonepanel.ts`、`space.ts`（`loadCloneSpace`）、`readout.tsx` | `linked-parity.test.ts`（布局、排名、选区计数、整个会话）、`linked-ui.test.tsx` | `parity.e2e.mjs` |
| Trekker 面板（LNK-003、LNK-061、LNK-062、LNK-C-01、LNK-C-10） | 细胞核按组织坐标画；点一个核看邻域（半径 50 至 500 步长 25，默认 250，边界含在内，被点的核不计入）；"Dissolve least-confident (%)"；"Mark positioning evidence" | `trekkerpanel.ts`、`space.ts`（`loadTrekkerSpace`）、`paint.ts`、`pointer.ts`、`settings.tsx` | 同上 | `parity.e2e.mjs` |
| 基因分面板（LNK-012、LNK-C-09） | "Colour by → Separate panels"；基因 × 空间展开，基因在外层循环；总数最多 12，基因超出时裁到 `floor(12 / 空间数)`（至少 1 个）并写明；"Shared scale" 同色带同范围，"Distinct colours" 每个基因一条色带 | `genepanels.ts`、`paint.ts`、`controls.tsx` | `linked-parity.test.ts` | `parity.e2e.mjs` |
| 悬停卡开关（LNK-C-06） | 关着时仍在其他面板标出该细胞，只是不出卡；点击仍固定一张卡。开关是外壳的 Preferences "Cell tooltips" | `pointer.ts`（`hoverAt`）、`linked.tsx` | `linked-parity.test.ts` | `parity.e2e.mjs` |
| 保存视图 | `options.spaces`（克隆布局、基因分面板、放大的基因面板、Trekker 设置）；没有这一段的旧文件按旧默认打开；面板可以是克隆和 Trekker | `view.ts`、`viewapply.ts` | `linked-parity.test.ts`（往返、旧文件、坏字段） | |

### VP-05 对齐旧版

逐项结果写在 `visual-diff.md` 的 "C 组处理结果" 表里（LV-01 至 LV-22，C-xx 里适用的几项）。做了的有：页头与 Info、三个面板选择框、Separate panels 与 Panel colours、克隆布局钮、Columns 1 至 8、Cross-view highlight 开关、Share 对话框、每面板标题栏（Enlarge/Restore、" · N cells"）与工具条、一行图例、色标格式、Linked workspace 与 Active cohort、Top clonotypes 表、GPU 上限提示条、Settings 里的 Data 区与 Spatial mapping 区、小写的 "showing N of M cells"。

## 2. 取舍与偏离

1. **克隆面板和 Trekker 面板是勾选出来的，不是一直有**（LNK-C-01 字面是"打开就有"）。旧版 `baseOrderedSpaces` 有就显示；契约 LNK-C-02 要求 tiny 样例（有免疫和 Trekker 数据）选 2 投影 2 section 时 `panels.length` = 4，两条不能同时成立，选了后者。改回"一直有"只要在 `session.open()` 里把这两种空间加进初始 `panels`，但 LNK-C-02 会变成 6。**请所有者定。**
2. **基因分面板的同一空间的几份副本共用一个相机**：`state.panels` 仍是每个空间一项（`PanelRef = SpaceRef & { gene? }` 只在页面层存在），所以保存视图、相机、过滤都沿用原来的结构；代价是在一个基因面板里缩放，同一空间的其他基因面板同步缩放（旧版也是同步缩放，未逐一对照）。
3. **"Distinct colours" 的色带**：Reds、Blues、Greens、YlOrRd 四条循环，范围仍共用（0 到各基因最大值）。这是读 `cell_views.js` 的结果；"Distinct" 在旧版里是否也共用范围没有在运行中核对。探针里这类面板的 `color.ramp` 写作 `distinct:<序号>`，是我定的字符串。
4. **基因分面板下不做"最高表达在上"的排序**（`setOrder(null)`），因为一个空间的多个面板共用同一份点序，没有一个对所有基因都对的顺序。
5. **Trekker 点击是"挑一个核"，不是选区**：点一个核设 `trekker.pick`、固定卡；邻域用淡化其余核来表示（一个面板只有一层叠加点，被跨面板高亮占着），有选区时邻域让位于选区（LNK-C-10 最后一句）。邻域读数里按"选区组成用的那一列"分类，没有这一列时按细胞类型。
6. **克隆名称是 "Clone N"（N 是按大小排的名次）**：CNX 里克隆只有编号（按出现顺序），CDR3 文本只在 `tables/` 里，页面没有读它。表里的 "Clonotype" 一列因此不是 CDR3。克隆的定义固定用 `DEFAULT_DEFINITION`（"gene"），Linked 页没有改定义的控件。
7. **克隆布局的坐标是页面自己算的**：按大小排名，名次相同的按编号；Bands 用 `cellHash(row)` 抖动，同一个细胞每次落在同一处（旧版同样用细胞号的散列，常数没有逐位对照，**未对**）。
8. **面板条在画布框悬停时所有面板同时亮**（共用样式 `.cnx-canvas-frame:hover .cnx-panebar`），旧版是只亮指针所在的那一块。
9. **`check-style.mjs` 也读 `src/pages/<页>/*.css`**：页面的专属样式放在页面目录里的 `linked.css`（`linked.tsx` 引入，esbuild 打进 `viewer.css`），规则不变（只能用 `var(--cnx-*)`，不能写颜色和长度字面量）。这样不用往 `style.css` 里加一大段，合并时少冲突；代价是动了一个共享脚本（加 8 行）。
10. **"Copy link" 是 Share 旁边的单独钮**，链接框浮在页面右上（`position: fixed`），因为共用的 `ShareDialog` 没有放自定内容的位置，而链接框放进页头会让画布高度变，相机窗口跟着变（e2e L-04 抓到过）。
11. **Share 钮在名字没取回前不可用**（LNK-084），共用 `ShareButton` 没有 `title`，所以不再有"在等什么"的悬停提示，只有画布上的 `[data-view-wait]` 条。
12. **"Colour range" 从工具栏搬进了 Settings 的 Data 区**（LV-18），放在 Select 里，只在颜色是数值或基因时出现。
13. **色标两端数值**：`toFixed(1)`，范围小于 1 时改写两位有效数字（见 visual-diff C-13）。

## 3. 没做

| 项 | 原因 / 缺什么 |
|---|---|
| LV-04 的 optgroup 分组、"Mean expression" | `Select` 不支持分组（`ui/`，不在范围）；多基因均值要 R 派生（≥ 10 个基因），没做（LNK-011） |
| LV-03 的 chips 字段、LV-07 的 RGB 组合字段、C-25 的基因下拉 | 共用部件（C-24 至 C-26），等 `ui/` |
| LV-08 Split by（LNK-009） | 没做；它与基因分面板同时用时总数受同一上限，这条约束也就没实现 |
| LV-09 工具栏里的 "Background images" | 仍在 Settings 里的 `Alignment`（Spatial 一侧的组件） |
| LV-18 里的 Group labels、Draw border、Outline points on dark pictures、Keep plots square、Point size 的 Auto | 新版没有对应的绘制能力或设置；Appearance 区仍是两个滑块 |
| LV-20 的角色徽标、Trekker 信息钮、Moran 角标（LNK-015） | |
| LV-21 Trekker insights（三个 tab、Positioning evidence 弹窗、Moran 弹窗） | `trekker/insightsview.tsx` 绑在 `TrekkerSession` 上；见 §4 |
| Trekker 面板后面的组织图片 | 没读 `trekker/img` |
| LV-22 选中细胞的 Plot 区 | |
| LNK-083 的"含图例和坐标范围"的 PNG | Share 里的 PNG 是整块画布，不带图例 |
| 轨迹（trajectory）面板 | `SpaceRef` 有 `trajectory`，页面没接 |
| 每个面板的 PNG 钮 | 只有 Share 里整块画布的 PNG |
| 旧版 e2e 里没有的新行为：克隆面板的坐标轴名位置、Trekker 淡化的颜色 | 只验到 DOM 和探针字段，没有像素比对 |

## 4. 需要别的目录提供的接口

读了 `srcts/src/pages/trekker/` 和 `clonal/`，只调用它们导出的函数，没改：`loadTrekker`、`loadConf`、`loadInfo`、`fadedCat`、`fadedValues`、`leastConfident`（`trekker/`）；`loadReceptor`、`cloneSizes`、`NO_CLONE`、`DEFAULT_DEFINITION`、`receptorsOf`、`CLONE_BINS`、`expansionOf`（`clonal/`）。还需要：

1. **Trekker insights 的视图部分不依赖 `TrekkerSession`**：`trekker/insights.ts` 的函数是纯函数，可以直接用；`insightsview.tsx` 要的是 `TrekkerSession`。若它改成只要 `{ info, conf, inspector }` 这样一个窄接口，Linked 页可以直接放同一块（LV-21）。
2. **克隆的 CDR3 文本**：需要一个"某个克隆号的 CDR3 与链"的读取函数，才能把 "Clone N" 换成真名。
3. **Trekker 的组织图片与它的对齐**：`trekker/` 里读图片和预设的函数若导出，面板后面才能画图。
4. **`ui/icons.ts` 的图标**：link（Linked workspace）、compress（Restore）、table-cells-large（Back to overview）；现在分别用 share-alt、rotate-left，Back to overview 没有图标。
5. **`ui/`**：chips 多选字段、带 optgroup 的 `Select`、RGB 组合字段、`ShareDialog` 的自定义内容位置（放 Copy link）。

## 5. 运行验证

在这台机器上（有约 5 个代理同时跑 e2e，计时类断言可能偶发失败）跑过：

- `cd srcts && npm run build && npm run all`：见下面"结果"；`test/build.test.ts`、`test/rules.test.ts` 在机器忙时超时（5 秒），加 `--testTimeout=60000` 单独重跑通过。
- 规则检查 `Rscript tools/check_rebuild_rules.R ../rebuild-VPL`：最后一行 "rebuild rules: no violations"。
- `npm run e2e:linked`（`linked.e2e.mjs` 加 `parity.e2e.mjs`，tiny 样例，SwiftShader）：结果见 §7。

没有做：并排截图、性能测量（写作"未测"）、真 GPU。

### 还要做的运行验证清单

- [ ] 并排截图，对照旧版 Linked views：页头与副标题、三个选择框的高度（常开复选列表比旧版的 chips 高很多）、面板标题栏与面板条的重叠（窄面板时面板条放在标题栏下面）、色标与图例的行高、引导条与 Active cohort 条、Settings 抽屉。
- [ ] 真 GPU 上：克隆面板（数十万个点）、Trekker 面板的叠加层、12 个基因面板的帧率（未测）。
- [ ] 在 Windows Chrome 上手点一遍：套索和框选在克隆面板、Trekker 面板里（SwiftShader 下 e2e 只测了框选）；点一个 Trekker 核看邻域和淡化的颜色；Dissolve 滑块；Mark positioning evidence 的标记在淡化时的样子。
- [ ] 真实数据集（Allen、Xenium 一类有免疫或 Trekker 内容的）上：克隆面板的坐标轴名位置、`Rank stack` 在克隆数很多时的宽度；`Expansion bands` 的层标签；表的名次与旧版是否一致。
- [ ] 分享链接和保存视图在带克隆、Trekker、基因面板的视图上往返（单元测试往返了文本，e2e 没有）。
- [ ] 外壳 Preferences 的 "Cell tooltips" 和 "Highest expression on top" 对 Linked 页的作用（`linked.tsx` 里的两个 `useEffect`，只有 e2e 的 "Cell tooltips" 一路覆盖）。
- [ ] 深色主题、窄屏、键盘（面板条按钮、克隆表的行用 Enter 选中）。
- [ ] 旧版 R Viewer 对照：基因分面板的 "Distinct colours" 是否也共用范围、同一空间的基因面板是否同步缩放（§2 第 2、3 条）。

## 6. 给所有者的问题

1. 克隆和 Trekker 面板"一直有"还是"勾选才有"（§2 第 1 条）？改的话 LNK-C-02 要从 4 改成 6。
2. "Clonotype" 一列写 "Clone N" 可以吗，还是要读 `tables/` 里的 CDR3（§4 第 2 条，要定谁来提供读取函数）？
3. 页面专属样式放在页面目录的 `.css` 里、`check-style` 一并检查，这个办法行不行（§2 第 9 条）？
4. Trekker insights 要不要放进 Linked（LV-21），放的话 §4 第 1 条要 `trekker/` 配合。

## 7. 结果

- `npm run build && npm run all`：`check-types`、`typecheck`、`lint`、`check-style`、`check-dist` 通过；`vitest` 730 个里 728 个通过，`build.test.ts` 的 "gives the same bytes twice" 和 `rules.test.ts` 的 "a module may import what spec 8.2 lists and nothing else" 在机器忙时 5 秒超时，加 `--testTimeout=60000` 单独重跑后 14 个全过。
- 规则检查：见提交时的最后一行输出（"rebuild rules: no violations"）。
- `npm run e2e:linked`（tiny 样例，SwiftShader，Windows Chrome）：18 个测试全过（`linked.e2e.mjs` 与 `parity.e2e.mjs`，后者含 LNK-C-01、C-06 开关、C-09、C-10）。
- e2e 里发现并修掉一个布局问题：三个选择框比一行控件高，"Gene(s)" 标签压在选择框上；加了 `.cnx-linked > .cnx-controls { flex: none }`。
- 未测：并排截图、真 GPU、性能。
