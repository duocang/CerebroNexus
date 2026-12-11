# Trajectory 页

旧实现：`inst/viewer/trajectory/`（`UI.R`、`server.R`、`select_method_and_name.R`、`projection.R`、`projection_plot.R`、`selected_cells_table.R`、`distribution_along_pseudotime.R`、`states_by_group.R`、`expression_metrics.R`）；方法白名单 `viewerSupportedTrajectoryMethods()`、列识别 `getMitoColumn()` 等（`utility_functions.R`）。共用的表与图见 `_common-stats.md`。

页面里有：1 个细胞视图（`trajectory_projection`，WebGL 点图）、2 张 DT 表（选中细胞表 `trajectory_details_selected_cells_table`、状态组成表 `states_by_group_table`）、3 处自绘图的渲染点（沿 pseudotime 的分布 1 处、状态与分组的组成 1 处、表达指标小提琴 1 处且循环出至多 5 张图）。没有 plotly。

一条"轨迹"是（方法，名字）下的一组细胞：只含有 pseudotime 的细胞；每个细胞有降维坐标（`DR_1`、`DR_2`）、`pseudotime`、`state`；另有一组边（起点坐标、终点坐标）。

| ID | 能力 | 可观察的验收点 | 数据来自 | 需要 R |
|---|---|---|---|---|
| TRJ-001 | 页面仅当数据集有至少一个**受支持方法**的轨迹时可见。受支持方法白名单：`monocle2`、`paga`、`scvelo`、`pseudotime`、`marker_guided`、`illustrative`、`published_pseudotime`（共 7 种）；只有其他方法的数据集没有该页 | 仅含未知方法的数据集没有该页 | `manifest.pages` 含 `trajectory`；`manifest.trajectories` | 否 |
| TRJ-002 | 选"方法"（显示名：Monocle 2、PAGA (scanpy)、RNA velocity (scVelo)、Pseudotime、Marker-guided、Illustrative、Published pseudotime），再选"轨迹"（该方法下的名字）；默认第一个受支持方法和它的第一条轨迹；改方法时轨迹名下拉随之更新，若当前名仍存在则保留 | 默认选择 = 第一项；换方法后名下拉候选为新方法的名字 | `manifest.trajectories` | 否 |
| TRJ-003 | 没有可显示的轨迹时显示"没有可显示的轨迹" | 对应情形显示该句 | 同上 | 否 |
| TRJ-004 | 轨迹投影：画该轨迹的全部细胞（只含有 pseudotime 的细胞），坐标是 `DR_1`、`DR_2`；轨迹的边画成一条条深色细线（宽 1），在点的下方；切换方法或轨迹时视图范围重置，其他参数变化时保持当前缩放 | 点数 = 该轨迹有 pseudotime 的细胞数；线段数 = 边数；切轨迹后范围适配新轨迹，改点大小不复位 | `traj/<tid>/xy.f32`、`rows.u32`、`pseudotime.f32`、`edges.f32` | 否（新格式浏览器直接读） |
| TRJ-005 | "着色"可选：`State`、`Pseudotime`，或任一分组变量；默认是全局默认着色分组，没有则 `state`。`State` 与分组变量是分类着色（图例、可隐藏），`Pseudotime` 是连续着色 | 切换着色后图例/色标变化；默认值符合 | `traj/…state`、`pseudotime.f32`、`meta/` | 否 |
| TRJ-006 | 悬停显示（若设置里开了"投影悬停信息"）：细胞的标准悬停列（分组等，同 Projection）加 `State` 和 `Pseudotime`（2 位小数） | 悬停提示里有 State 和 Pseudotime | 同上 + `meta/`、`cells/names` | 否 |
| TRJ-007 | 点大小、点不透明度、"显示 % 细胞"（随机抽样，浏览器端或 R 端）、"组标签"（仅分类着色时）、"点边框"（默认开）、"保持方形"、分组筛选（按每个分组变量选哪些 level，所有筛选取交集）、"拆分显示"（Split by）及其版面。这些与 Projection 页的同名能力一致，不在此重复定义 | 与 `projection.md` 的验收一致 | 同上 | 否 |
| TRJ-008 | 框选/套索选区；选中数显示；选区驱动选中细胞表（TRJ-009）；清空选区可用 | 选区后表和计数出现 | 同上 | 否 |
| TRJ-009 | "选中细胞"表：选区非空时才出现，每个选中细胞一行，列 = 全部元数据列加 `cell_barcode`、轨迹的 `DR_1`、`DR_2`、`pseudotime`、`state`；有 TBL 的全部能力；数字格式化、颜色高亮开关；下载文件名 `trajectory_details_of_selected_cells`；Info 按钮 | 行数 = 选中细胞数；选区变空表消失 | `traj/…` + `meta/` + `cells/names` | 是（旧）；浏览器可直接构（见 C-02） |
| TRJ-010 | 分享按钮（保存/分享当前视图，见 S-03 的 Linked views 与分享一节） | 按钮存在 | — | 否 |
| TRJ-011 | "沿 pseudotime 的分布"框：选"变量"（候选 = `state` 加全部元数据列，受作者选项 `variable_to_compare` 限制，限制规则见 TRJ-020）。**变量为分类**：每个 level 一条核密度曲线（高斯核，默认带宽），横轴 Pseudotime，纵轴 Density，横轴范围 = 全部细胞的 pseudotime 范围，只含 ≥2 个细胞的 level，曲线下填色（不透明度可调，默认来自作者设置 `trajectory_density_opacity`，出厂 0.6）；曲线颜色取该变量的配色。**变量为数值**：散点（x = pseudotime，y = 变量值），点按 `state` 着色，悬停显示 `Transcripts`（nUMI）、`Expressed genes`（nGene），细胞数 ≤ 50,000 时另显示细胞名；可选"趋势线"（默认开）：正态核平滑（`ksmooth`，带宽 1–50 可调、默认 7；512 个点；线宽 1–10、默认 2 或作者设置） | 分类：曲线条数 = 细胞数 ≥2 的 level 数；数值：点数 = 轨迹细胞数；趋势线开关、带宽、线宽改变后图相应改变 | `traj/…` + `meta/` | 是（旧）；浏览器端可算，见 C-06 |
| TRJ-012 | 点大小与点不透明度（来自页面主控件）同步作用在 TRJ-011 的散点上，无需重算 | 改点大小后散点大小改变 | 同上 | 否 |
| TRJ-013 | "状态与分组"框：选"对比分组"（候选 = 全部分组变量加细胞周期列），选"图类型"（柱图/桑基图）、"柱显示"（细胞数/百分比）、"显示表格"。组成图和表与 Groups 页的组成能力同形（见 `groups.md` GRP-005 到 GRP-009），只是第一变量固定为 `state`，细胞限于该轨迹有 pseudotime 的细胞；状态颜色取该轨迹 `state` 的配色，桑基图两层颜色分别取状态与对比分组的颜色；Info 按钮 | 数值与 Groups 的同类能力一致；细胞范围 = 轨迹细胞 | `traj/…state`、`meta/` | 同 GRP |
| TRJ-014 | "表达指标"框：每个指标一个选项卡，每个选项卡一张按 `state` 分组的小提琴图。五个指标：nUMI（Number of transcripts，整数）、nGene（Number of expressed genes，整数）、线粒体比例（Mitochondrial gene expression，百分比）、核糖体比例（Ribosomal gene expression）、红细胞/血红蛋白比例（Erythrocyte gene expression）；nUMI、nGene 两个选项卡总在，缺列时选项卡内显示"没有该列"；后三个只在数据集里能识别出对应列时才有选项卡 | 选项卡集合符合；每组 n、均值、四分位与数值参考一致 | `meta/` 数值列 | 是（旧）；见 C-06 |
| TRJ-015 | 三个下方区块（分布、状态与分组、表达指标）只在投影首次画出后、用户向下滚动到可见时才请求数据和绘制 | 首次打开页面时只发出投影所需的请求；滚动后才出现其余请求 | — | 否（预算行为，规格 10.5） |
| TRJ-016 | 点和选区的行号与 `meta/` 是同一套行号（轨迹细胞是全数据集细胞的子集，`rows.u32` 给出映射） | 轨迹里选 N 个点，选中细胞表里的细胞名与主投影里同名细胞一致 | `traj/…/rows.u32` | 否 |
| TRJ-017 | 切换数据集后，方法、轨迹名、着色的选择回到新数据集的默认；旧选择不在新数据集里时不报错 | 切数据集不出现"方法不可用"错误 | — | 否 |
| TRJ-018 | 页面头部有 Info 按钮（解释页面）和设置抽屉里的"外观""数据""分组筛选"三节，各有说明 | Info 弹窗非空 | 静态文案 | 否 |
| TRJ-019 | 作者在构建时可预设：轨迹页的组标签、点边框、保持方形、密度不透明度、趋势线显示与线宽（`trajectory_*` 显示默认，见 `builderViewerDisplayDefaults()`） | 预设值生效为初始值 | `manifest.defaults` | 否 |
| TRJ-020 | 作者可限制 TRJ-011 的变量候选：`variable_to_compare` 为 TRUE 时只列分组变量；为按数据集名的命名列表时按名取值；缺省列全部元数据列（去掉 `cell_barcode`） | 设为 TRUE 的数据集下拉里只有分组变量 | 应用选项（旧）；新：`manifest.defaults` 或 App 配置 | 否 |

## 旧实现里不列入的内容

- Viewer Pack 的"静态首帧"路径（`trajectory_static_frame`、`trajectory_table_resource`）和进程内共享缓存：为旧机器存在的优化，不是用户能力。
- 另一条"R 建帧"路径：旧实现里的第二套实现，新实现只有一条。
- 由 `cachePlot` 缓存分布/指标图：实现手段。

## 给规格的反馈

- **指标列识别规则不一致。** Groups 页用固定列名（`nUMI`、`nGene`、`percent_mt`、`percent_ribo`），Trajectory 页用正则在元数据列里找（线粒体 11 种写法、核糖体 8 种、红细胞约 20 种，`utility_functions.R` 的 `getMitoColumn()` 等）。新格式应在导出时一次决定"哪一列是线粒体比例"等，记进清单（建议 `defaults.metrics`，含 nUMI、nGene、mt、ribo、ery 各自的列 id），两页都读它。Groups 页没有红细胞指标，是否补上由 ST-03 定。需要改规格 4.5 的 `defaults`。
- 规格 4.9 说轨迹存"点集加稀疏列 `pseudotime.f32`、`state` 编码；边集（起点、终点坐标和权重）"。旧对象里的边有 `weight` 列（`R/extractMonocleTrajectory.R`、`R/h5ad_trajectory.R`），但 Viewer 只用起点、终点坐标（`source_dim_1/2`、`target_dim_1/2`），没有任何功能读权重。F-14 可以不存权重；要存的话需要先在功能清单里有使用方。
- TRJ-009 的选中细胞表在旧实现里把坐标列当"第一和第二列"传给共用表函数再删去（`cerebroSelectedCellsTable`）；新实现不要继承这个约定。
