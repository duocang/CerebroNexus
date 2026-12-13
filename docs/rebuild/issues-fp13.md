# FP-13：轨迹进投影下拉，Gene expression 页的 Share PNG

分支 `rebuild/fp13-traj-png`（从 rebuild/main 2e100a6a6 建）。契约在 `contracts.md` 末尾的"FP-13 覆盖"，编号 FPT-C-01 至 FPT-C-04。

## 1. 先看旧 Viewer 怎么做的（结论）

- **旧 Projection（Overview）页的下拉不列轨迹**：`overview/UI_projection_main_parameters.R` 的 "Projection" 选项只有 `availableProjections()`，是一张平列表。
- **旧 Gene expression 页的下拉列轨迹**：`gene_expression/UI_projection_controls.R` 的 "Projection" 选项是分组列表，"Projections" 组是投影，"Trajectories" 组是 `available_trajectories()`，每项写成 `method // name`（`shiny_server.R` 里 `paste(method, "//", name)`）。选中轨迹后只画轨迹上的细胞（`obj_projection_cells_to_show.R`：轨迹的行），轨迹的边画成黑线（`func_projection_update_plot.R`：`trajectory_lines`），悬停多两行 State 与 Pseudotime；没有投影时默认选第一条轨迹。`visual-diff.md` 的 GE-03 记着这一条"轨迹是否入此下拉请主线定"。
- 所有者的话是"轨迹要进 Projection 页的下拉"。按旧行为，对等的缺口在 **Gene expression 页**（它的下拉叫 "Projection"，旧版就有轨迹组）；Projection 页旧版没有。两页都做了：Gene expression 页是对等，Projection 页是所有者要的新增。**若所有者只想要对等，Projection 页那一处可去掉**：`projection.tsx` 里 `spaceOptions(session.choices, false)` 改回原来的 `session.projections` 即可，别处不动。

## 2. 做法

- 轨迹是一种"空间"（`SpaceData`），与投影同列：`srcts/src/pages/projection/trajectoryspace.ts`。空间 id 是 `trajectory:<清单里的轨迹 id>`，坐标是整个数据集细胞数 ×2 的数组：轨迹上的细胞放在轨迹的坐标，其余细胞的坐标是 0，由一个 `present` 字节数组标为"不在轨迹上"。
- 读取共用 Trajectory 页的 `loadTrajectory`（`trajectory/data.ts`），边的线段也共用（把 Trajectory 页私有的 `edgesOf` 提成 `edgeLines`，颜色 `EDGE_COLOR` 一并导出，Trajectory 页改用它）。轨迹页的数据读取没有第二份。
- "不在轨迹上"的细胞并进显示掩码（`onlyOnSpace`），所以隐藏、计数、图例、选区、拾取、表、表达图表、"显示比例"都自然只算轨迹上的细胞，不用另改这些地方。两页各一处：Projection 页 `session.ts` 的 `push()` 和 `drawnRows`；Gene expression 页 `cells.ts` 的 `apply()`。
- 边画在面板的 `overlay.lines` 里（Trajectory 页的同一个机制）；`overlay` 对象在空间的整个生命里是同一个，所以渲染器不重传。
- 下拉：公共的 `Select` 加了可选的 `group`（标题不是选项，不可选）。Gene expression 页总是有标题（旧页如此，没有轨迹时只有 "Projections"）；Projection 页只在有轨迹时才有标题（旧页是平列表）。
- 卡片多 State、Pseudotime 两行（`trajectoryCard`，两页共用）。
- Gene expression 页的 Share：页头加 `ShareButton`（在 Settings 之前）和 `ShareDialog`，只传 `onPng`（与 Projection 页同一对组件）。PNG 用 Projection 页的 `composeImage`、`exportStyle`，把"保存文件"和"坐标范围的一行字"提成 `saveBlob`、`extentNote` 两页共用。`composeImage` 加了可选的 `keys`：每个面板左上角写面板名和色标（最小值、渐变条、最大值），数字写法同屏幕。

## 3. 取舍

1. **非轨迹细胞用"坐标 0 加隐藏"而不是子集空间。** 好处是不动 Projection、Gene expression 两个会话里按全体细胞编号的一切（选区位图、表达列、拾取器的 `rows: null`）。代价是坐标数组多占 n×2 个 float（轨迹页自己的子集空间不占）。没量过；轨迹一般不大，百万细胞的数据集上轨迹有几十万细胞时才有感觉。
2. **表达着色的色标用整个数据集的基因最大值**（基因索引里的 max），不是轨迹上细胞的最大值。轨迹上的最大值要读整个基因列再求，而这一页的设计是"色标不读细胞就知道"。旧页在轨迹上是否用轨迹子集的最大值未核对（读代码看不出，待截图/对数）。
3. **轨迹的边在 Gene expression 页的每个面板上都画**（多基因分面时每个面板一份）。旧页的 `trajectory_lines` 传给了绘图的两处调用（`func_projection_update_plot.R:497,531`），是否每个分面都有未逐一核对。
4. **"显示比例"在轨迹上取到的是全体细胞的固定子集里属于轨迹的部分**，所以 50% 不等于轨迹的一半；轨迹细胞数的 50% 的话要另算一个 rank。没改，与旧页一样用同一个比例（旧页的比例对轨迹行再取子集，具体算法未核对）。
5. **轨迹名用清单里的方法名原样**（`paga`、`monocle2`），不用 Trajectory 页的显示名 "PAGA (scanpy)"，因为旧 Gene expression 页就写 `method // name`。

## 4. 没做的

- 轨迹空间里选中细胞的**表**没有 `State`、`Pseudotime`、`DR_1`、`DR_2` 列（Trajectory 页的表有）。旧 Gene expression 页的表是否有这些列未核对。
- 有投影 id 但清单里**一个投影都没有、只有轨迹**的数据集：Projection 页和 Gene expression 页的 `open()` 仍然要求有投影（`initialChoice` 抛错，"this data set has no projection"），旧 Gene expression 页对这种数据集默认选第一条轨迹（EXP-002）。tiny 和 FP-09 的数据集都有投影，没造这种数据集，没测。要做的话改 `initialChoice` 与 `ExpressionSession.open` 的第一选择。
- Gene expression 页的 Share 里**没有 JSON 视图配置**，只有 PNG（Projection 页的 Share 里目前也是只有 PNG）。
- RGB 模式的 PNG 只写面板名，不画三个通道的色标（屏幕上也只有数字，没有渐变条）。
- Gene expression 页的 PNG 没有分面板单独导出（与 Projection 页一致，整张画布一个文件）。旧版是每个面板可导出一张，是否要补，待所有者。
- 3D 投影与轨迹无关（轨迹是二维）；没改。
- 没有量过任何性能（按规则）。

## 5. 验证

- 单元：`srcts/test/trajectory-space.test.ts`（9 个：选项、空间、Projection 会话、Gene expression 会话、PNG 的画法）、`srcts/test/select-groups.test.tsx`（2 个）。
- e2e（tiny 样例，真 Chrome，WebGL 用 swiftshader）：`tests/e2e/projection/trajectory.e2e.mjs`（9 个全过，含 fixture-trajectory 与 complete-viewer）、`tests/e2e/expression/share.e2e.mjs`（8 个全过）；`npm run e2e:fp13` 一次跑两个。已有的 e2e 在改动后重跑：`e2e:expression` 三个文件 22/22 通过；`projection.e2e.mjs` 21 个里 19 个通过、1 个套件失败（PRJ-C-12 "the settings drawer"，断言 Settings 抽屉里有 "Group filters" 一节，而 Projection 页的该节标题是 "Filters"：`projection/filters.tsx` 的默认标题，不是本分支改的，rebuild/main 上就如此，没有改）。
- 带轨迹的真数据：`tests/specialist-fixtures/fixture-trajectory.cnx`（6 条轨迹，其中两条只含 120 个细胞里的 108 个）和 `C:\Users\wangx\Projects\data\large-examples\cnx-content\complete-viewer.cnx`（1 条，monocle2 // lineage，180 个细胞）已在 Projection 页的 e2e 里用过（"on the data sets of the Trajectory page's tests"）；Gene expression 页只在 tiny 样例上跑了。`large-examples\cnx-content\` 里其余 6 个数据集没有轨迹，`tests/reference/content/*.json` 里也没有轨迹的数字，所以没有对 R 的数字核对；e2e 里的计数对的是数据文件（`traj/<id>/rows.u32`、`xy.f32`、`edges.f32`）。FP-09 的数据集没有跑。

## 6. 待截图清单（原 / 新并排，在有条件时做）

截图已存的（本次 e2e 落在 `C:\Users\wangx\Projects\catch\rebuild\fp13\`，tiny 样例）：`projection-trajectory.png`、`expression-trajectory.png`、`expression-one-gene.png`、`export-gene-expression-*.png`（导出的文件本身）。

要对旧 Viewer 并排的：
1. Gene expression 页的 "Projection" 下拉展开：两个标题的样子（字重、颜色、缩进）对旧 selectize 的 optgroup。
2. Gene expression 页选一条轨迹：边的线宽与颜色，点的大小，悬停卡片里的 State、Pseudotime。
3. Gene expression 页 Share 对话框的版式（与 Projection 页一致，对旧 `cv-config-dialog`）。
4. 导出的 PNG：旧版把图例和色标放在画布下面（`downloadPanelsPNG` 里 key 在面板下方），新版把名字和色标写在每个面板左上角（与屏幕上一致）。这是一处取舍，需要所有者看图决定。
5. Projection 页选一条轨迹：下拉标题（旧页没有）；是否保留要所有者看。

## 7. 要所有者决定的

- Projection 页的轨迹是否保留（旧页没有，见第 1 节）。
- PNG 里色标的位置：每个面板左上角（现在）还是图的下方（旧版）。
- 是否要"每个面板单独导出"。

## 8. 与 rebuild/main 的已知问题

`npm run typecheck`（也就是 `npm run all` 的第二步）在 rebuild/main 2e100a6a6 上就失败：`srcts/src/pages/stats/rpage/read.ts(96,5): error TS2322: Type 'number | null | undefined' is not assignable to type 'number | null'`（来自 7da24646e，`numbers[1]` 在 `noUncheckedIndexedAccess` 下可能是 `undefined`）。不是本分支的改动，没有改它；本分支其余部分的 typecheck、lint、test、check-style、check-dist 单独跑都通过。
