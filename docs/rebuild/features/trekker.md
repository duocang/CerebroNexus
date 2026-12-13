# Trekker 页

旧实现：`inst/viewer/trekker/`（`UI.R`、`server.R`、`helpers.R`）；点图、选区、细胞检查器和 Trekker 洞察区由共用的细胞视图实现（`inst/viewer/www/cell_views.js`，函数 `fillTrekkerInsights`、`trekkerStatsGrid` 等）；洞察区的 HTML 骨架在 `inst/viewer/coordinated_views/UI.R`（`cv-tk-insights`），Linked views 页也用它。数据在旧对象的 `trekker` 槽里（`R/class-Cerebro.R`）。

页面里有 1 个细胞视图（`trekker_projection`，可同时画两个面板）。**没有** DT 表、plotly、自绘统计图；洞察区里有 3 个 HTML 表（定位类别分布表、Moran's I 表、Provenance 键值表）和一组统计卡，属于静态 HTML，不计入"自绘统计图"。Trekker 是单细胞（单核）数据，每个核同时有物理位置和 UMAP 位置。

| ID | 能力 | 可观察的验收点 | 数据来自 | 需要 R |
|---|---|---|---|---|
| TRK-001 | 页面仅当数据集带有 Trekker 内容时可见 | 无 Trekker 的数据集没有该页 | `manifest.pages` 含 `trekker`；`manifest.trekker` | 否 |
| TRK-002 | 选"视图"：并排（空间 + UMAP 两个面板）、仅空间、仅 UMAP、过渡；默认并排。面板标签为 Spatial、UMAP；过渡视图的标签为"UMAP → Spatial" | 四个选项都能显示；并排时有两个面板 | `trekker/` 的两套坐标 | 否 |
| TRK-003 | 两个面板显示**同一批核**（一一对应），共用同一套选择键（细胞条码）；并排视图里在任一面板框选/套索，另一面板同一批核高亮（联动选区）；选中数显示为"N cells selected" | 两个面板的点数相等；在 UMAP 里选一群核，空间面板里同样的核高亮，反之亦然；计数一致 | `trekker/` 点集（行号映射） | 否 |
| TRK-004 | "过渡"视图：一个 0–1 的滑块（步长 0.01，默认 0）把每个核从 UMAP 位置连续移到物理位置，在浏览器里插值，滑动时不请求新数据。两套坐标的单位不同，UMAP 先用一个固定的线性变换放进组织的坐标框（两个方向同一个缩放，使 UMAP 的外框恰好落在物理坐标外框内、两个框的中心重合），再在放好的位置和物理位置之间逐点插值；两套坐标上传一次，滑块只改一个 uniform，不再上传 | 滑块 0 时点在放进组织框的 UMAP 位置，1 时在物理位置，0.5 是两者的线性插值；滑动期间没有网络请求，也没有新的 GPU 坐标上传 | `trekker/` 两套坐标 | 否 |
| TRK-005 | "着色"可选：细胞类型（默认）、cluster、基因表达、"meta/分析字段"（只有数据集含至少一个数值且非常数的元数据列时才有该选项）、以及 Trekker 槽里携带的每个连续字段（如空间纯度、跨空间一致性、定位置信度；标签取自数据，选项数随数据集而变）。细胞类型和 cluster 是分类着色（图例、可隐藏、可按组筛选）；其余是连续着色 | 选项集合 = 固定的三项 + 数据决定的项；分类着色有图例 | `meta/`（数值列）、`trekker/fields` | 否 |
| TRK-006 | 细胞类型由 cluster 编号对应到类型名表得到；对应不上时按位置回退取类型名 | 细胞类型数 = 类型名数；条码顺序不乱 | `trekker/` 的 cluster 与类型名 | 否 |
| TRK-007 | 基因着色：基因选择器先列"建议基因"——数据里存的上游 Moran's I 前几名基因，加 13 个小鼠脑经典标记基因中数据里有的（`Snap25`、`Slc17a7`、`Gad1`、`Gad2`、`Plp1`、`Mbp`、`Aqp4`、`Gfap`、`Cx3cr1`、`C1qa`、`Csf1r`、`Pdgfra`、`Prox1`）；也可输入全部测得基因中的任意一个（不渲染 2 万个选项）；默认选第一个建议基因，没有则第一个基因。选中后两个面板按该基因在这批核上的表达连续着色；基因不在数据里则着色全为空，不报错 | 建议列表 = Moran 基因 ∪ 标记基因 ∩ 数据基因；输入任意存在的基因都能着色；非法基因名不崩溃 | `expr/<eid>/index.bin`、表达块；`trekker/moran` | 否（新格式浏览器直接取表达块） |
| TRK-008 | "meta/分析字段"着色：从数值且非常数的元数据列里选（默认 `Myelination` 若存在，否则第一个），按条码对齐到 Trekker 的核；对不上的核为缺失 | 候选 = 数值非常数列；缺失的核不画色或用中性色 | `meta/` 数值列 | 否 |
| TRK-009 | 连续着色有色标，范围为所用值的最小到最大；"数值字段"着色用 Trekker 字段自带的 `min`/`max` | 色标上下限与数据一致 | 同上 | 否 |
| TRK-010 | 空间面板的背景组织学图片：嵌入数据集的图片，或 App 配置的外部图片（外部优先）；带作者保存的对齐预设（不透明度，默认 0.5，偏移、缩放、翻转、旋转）；没有图片时只画点 | 有图片的数据集空间面板有底图；预设生效 | `trekker/` 图片与对齐；外部图片的配置 | 否 |
| TRK-011 | 点大小、点不透明度、"显示 % 细胞"、分组筛选（对分类着色）、图片控制（显隐、不透明度、对齐）：与 Linked views 共用同一个设置抽屉和同一套客户端状态，在浏览器里应用，改它们不会重建帧 | 改点大小后不产生新的数据请求 | — | 否 |
| TRK-012 | 点击一个核打开"细胞检查器"：标题（该核的着色分类名或"Cell"）、条码、位置（坐标）、定位信息（各个 Trekker 连续字段的值、bead 噪声百分比、空间条码数、"定位证据：有/无"）、定位证据图（缩略图，点击放大；没有则不显示该段）、全部元数据行（按需向服务器取）、若有免疫内容则克隆型信息 | 点击后各段按数据显示；证据图可放大；无证据的核没有该段 | `trekker/`（conf、evidence）、`meta/`、`cells/names` | 否（元数据行旧实现要 R；新格式从 `meta/` 取） |
| TRK-013 | "Trekker 洞察"可折叠区（默认收起），三个选项卡：**细胞检查器**（见 TRK-012）；**数据与 QC**；**空间自相关（Moran's I）** | 区块可展开，选项卡切换有动画（尊重"减少动效"），切换时页面不跳动 | `trekker/qc`、`trekker/moran` | 否 |
| TRK-014 | "数据与 QC"选项卡：六张统计卡（总核数；在 Trekker 文库中的比例，参考 >95%；有效空间条码比例，参考 >95%；至少 1 个位置的比例，参考 >60%；确信定位比例，参考 >40%；2 个以上位置的比例，参考 <20%），每张按是否过参考线标 ok/warn；定位类别分布表（0 个位置"排除，坐标为 0,0 哨兵值"、1 个位置"导入（含挽救）"、2、3、≥4 个位置"排除"，列：位置数、核数、占比、处理方式）；"确信定位 ≠ 恰好一个位置"的提示（挽救的 2 位置和 3 位置的核数和占比）；Provenance 键值（平台/试剂、样本 ID、tile ID、流程版本、坐标来源、坐标单位、DBSCAN eps、minPts、组织学图片有无、Moran's I 来源）；"2+ 位置比例是否超参考线"的提示，措辞约束为"低于/高于供应商参考范围"，**不得对样本是否可用下结论** | 各数值 = 数据里的 QC 记录；缺字段时该块留空而不影响其余块（旧实现逐块容错） | `trekker/qc` | 否 |
| TRK-015 | "Moran's I"选项卡：一张表，列 #（排名）、Gene、Moran's I（4 位小数），来自上游（供应商）的结果；每行有"在图中显示 →"链接，点击把着色切到该基因 | 表行数 = `moran` 记录数；点链接后着色变为该基因 | `trekker/moran` | 否 |
| TRK-016 | 页面头部 Info 按钮：说明物理空间与转录组空间、联动选择、过渡、着色选项、检查器 | 弹窗非空，含示意图 | 静态文案 | 否 |
| TRK-017 | 数据集对象里的条码、cluster、类型名、坐标四者长度对齐；不齐时不画乱的点（旧实现靠 `req` 与长度判断） | 长度不齐的数据集在导出时被拒绝或在校验时报错 | `manifest` 校验（规格 4.13） | 否 |

## 旧实现里不列入的内容

- 在 Trekker 槽里按 0–255 预量化的字段值（`scale = 255`）：旧实现的压缩手段；新格式存 f32，色标范围用 `min`/`max`。
- `trekker_gene_names` 取全部基因名要挂载整个表达矩阵（规格 2.4 已列为要绕开的快速路径）：不是能力。
- 另一份"Trekker 页的 R 建帧"和 Linked views 里的"Trekker 空间"重复构建（`cv_build_trekker_rows`）：旧实现的重复路径，新实现只有一条。

## 给规格的反馈

- **洞察区的文案里有写死的演示内容**：`trekkerProvenance()` 里"Pipeline version: missing (metric absent)""Coordinate source: Location CSV (canonical)""Coordinate unit: µm (per manual; not declared in file)""Histology image: none (not provided in bundle)"以及 `trekkerSalvageFlag()` 里"The label must be `vendor_confidently_positioned`"都是固定字符串，不随数据集变化；`trekkerRangeFlag()` 把"2+ 位置比例是否超过 20%"写成"The vendor's own demo crosses the vendor's own reference line"。这是为某个演示数据写的。新实现要全部数据驱动：QC 字段里有什么就显示什么，没有的显示"未提供"，不写死来源。F-17 要把 QC 记录的字段集定下来（现状至少 `total_nuclei`、`pct_in_lib`、`in_lib`、`pct_valid_sb`、`pct_positioned`、`positioned`、`pct_conf`、`conf`、`pct_2plus`、`n_0`、`n_1`、`n_2`、`n_3`、`n_4p`、`o_1`、`salv_2`、`salv_3`、`assay`、`sample_id`、`tile_id`、`eps`、`min_sb`）。
- 规格 4.9 和 T-04 写 Trekker 有"向量场数组"。旧实现里没有任何向量场的显示或数据：grep 旧 Viewer 和 Trekker 相关 R 代码没有 vector field、quiver 之类的功能。唯一与"向量"相近的是 TRK-004 的过渡视图——每个核从 UMAP 位置到物理位置的位移，由已有的两套坐标（`ux,uy` 与 `x,y`）逐点插值得到，不需要额外的数组。建议 F-17 不存向量场，T-04 去掉这个词；若规格作者另有所指，请明确它的使用方并补进本清单。
- TRK-012 的元数据行在旧实现里是点击后经 R 取一行，新格式应由浏览器从 `meta/` 取（9.0.0 的"行号对齐"保证了这点）；因此检查器不需要 R。
