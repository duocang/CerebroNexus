# 功能清单：Spatial 页

- 范围：旧 `inst/viewer/spatial/`、`ui_background_image_editor.R`，以及它用到的共用引擎。散点页共用能力见 `projection.md`（`PRJ-1xx`），Linked views 里的空间面板见 `linked-views.md`；本页只列**这一页特有**的能力，并写明哪些共用能力在这一页同样可用。
- 写法与列含义同 `projection.md`。"section"指数据集里一块空间坐标（一张切片、一个 FOV、一个 Visium 样本……）。
- 编号：`SPT-0xx`。
- 大显微图和多通道（金字塔 OME-TIFF、Zarr、通道控件、Z/T、概览、拆分、轮廓、配准、远程图像）是旧分支 8.7.0、8.8.0 的能力，不在本清单（本清单以基线为准），9.0 要做，见 `images-viv.md`（VIV-）：它扩展 SPT-021 至 SPT-025 和 SPT-008，并把 SPT-901（细胞边界）转为"做"。
- 注意：规格 SP-05（边界与分子点）旧 Viewer 里**用户够不到**，见文末观察 1，清单里单列为"待确认"。

---

## A. 选择要看的 section

| 编号 | 能力 | 验收点 | 资源 | R |
|---|---|---|---|---|
| SPT-001 | **单 section 视图**：只选一个 section 时，在一张画布里按空间坐标画该 section 的细胞（"x 向右、y 向下"，数据坐标约定见规格第 4.8 节），不另拉伸坐标 | 画布上点的相对位置与 section 的 `xy.f32` 一致 | `spatial/<sid>/rows.u32`、`spatial/<sid>/xy.f32` | 否 |
| SPT-002 | **section 网格**：在"Sections"里选多个 section（可多选，可按选择顺序排列），每个 section 一个面板，所有面板共享着色、过滤、选区和悬停；选一个就回到单 section 视图。打开数据集时由作者预设决定默认是单 section 还是全部 section 的网格（只有一个 section 时只有单视图） | 选 3 个 section 出现 3 个面板；选区跨面板一致 | `spatial/<sid>/*` | 否 |
| SPT-003 | 指向 Sections 列表里还没选的一项，弹出该 section 的小预览（点的缩略图，最多抽样 2 万个细胞），不用先把它加进来 | 指向未选 section 时出现缩略图；图里的点分布与该 section 的坐标一致 | `spatial/<sid>/xy.f32` | 否（抽样在浏览器） |
| SPT-004 | 网格里可加一个"整体嵌入"面板：选一个投影（UMAP 等），与各 section 面板一起画，细胞跨面板联动；选"无"则只有 section。仅在数据集有 2 个及以上 section 时提供 | 选了 UMAP 后网格里多一个投影面板，在其中框选会在各 section 面板里高亮同一批细胞 | `proj/<id>.f32` | 否 |
| SPT-005 | 网格的列数（自动或 1 到 section 数，上限 8）和"同步缩放"（所有 section 面板一起缩放平移）；面板形状可在"方形"和"贴合各自切片"间切换 | 列数设为 2 时每行 2 个面板；同步缩放打开后缩放一个面板其余同步 | — | 否 |
| SPT-006 | 面板很多时的上限：无 GPU 的浏览器同时只显示 2 个面板，页面提示，可在偏好里或提示按钮上解除（同 PRJ-118）。网格的面板一律是预先画好、再按选择排布，挑 section、换列数、换顺序不再向 R 要数据 | 无 GPU 时选 3 个 section 只出 2 个并有提示；换列数时无新的数据请求 | — | 否 |
| SPT-007 | **Sample**（样本）选择：当 section 的元数据里有样本列（`sample`、`sample_id`、`orig.ident`，按此顺序取第一个存在的）且样本多于一个时，出现 Sample 下拉，只显示该样本的细胞，默认 section 取含该样本的第一个 section。Sample 和 ROI 只在单 section 视图（含数据集只有一个 section）出现，进入网格后隐藏。打开时默认第一个样本；换数据集重置 | 选了样本 B 后画出的细胞全部来自样本 B | `meta/*`（样本列）、`spatial/<sid>/rows.u32` | 否 |
| SPT-008 | **ROI**（感兴趣区域）选择：当 section 的元数据里有 ROI 列（`sample_roi`、`roi`、`roi_id`、`region_of_interest`）时，出现 ROI 下拉："全部 ROI"、"分开的 ROI"（多个 ROI 时，每个 ROI 一个面板，各配自己的底图）、或某一个 ROI。默认：只有一个 ROI 时选它，多个时"分开"，没有时"全部" | 选"分开的 ROI"后面板数等于 ROI 数；选一个 ROI 后只出该 ROI 的细胞 | `meta/*`（ROI 列） | 否 |
| SPT-009 | 按"拆分"：单 section 视图下可按一个分类列拆成多个面板（规则同 PRJ-125，但候选列限于当前 section（含 Sample/ROI 范围）里取值至少 2 个、少于细胞数的列，且排除样本列）；section 网格时不提供（面板已经是 section） | 单 section 下拆分出现；多选 section 后拆分控件消失 | `meta/<id>.*` | 否 |

## B. 显示内容

| 编号 | 能力 | 验收点 | 资源 | R |
|---|---|---|---|---|
| SPT-011 | **显示模式**三选一：按组着色（"Groups"）、基因表达（"Gene expression"，单基因）、RGB 共表达（三通道基因） | 切换模式后画布按对应方式着色 | — | 否 |
| SPT-012 | 按组着色：选一个分组变量，颜色同 PRJ-003；图例同 PRJ-101、PRJ-102（隐藏 level 也影响选区）。默认着色列同 PRJ-002；可选的列只有数据集登记的分组变量 | 图例颜色与分组颜色一致 | `meta/<id>.*` | 否 |
| SPT-013 | 基因表达着色：选一个基因，按其表达着色，色带标注基因名；基因按需搜索（同 EXP-003 的匹配规则，但每次只选 1 个；指向列表里的基因同样弹出预览卡，同 EXP-005，RGB 的三个通道框也一样）；"表达最高的在最上面"同 EXP-017 | 画布上每个点的值等于该基因在该细胞的表达 | `expr/<eid>/…` | 否 |
| SPT-014 | RGB 共表达：三个通道各选一个基因，混色、图例和"通道独立缩放"说明同 EXP-014；布局二选一"合成"或"分开通道"（分开时每个通道一个面板，网格里是每个 section 每个通道一个面板） | 同 EXP-014、EXP-015 | `expr/<eid>/…` | 否 |
| SPT-015 | **Moran's I**：单 section 视图、基因表达着色时，画布角上显示该基因的空间自相关值（Moran's I，每个细胞取空间上最近的 6 个邻居）；超过 2000 个细胞时取固定种子的抽样并写出"（2000 个细胞的抽样）"；细胞数不足时写"not enough cells"；信息按钮解释数值含义（接近 +1 成块、接近 0 无结构、负值交错）。同一基因、同一 section 下数值稳定 | 对同一基因重复打开数值不变；数值与数值参考一致（保留 3 位小数） | `spatial/<sid>/xy.f32`、`expr/<eid>/…` | 是（kNN 在 R 里算，规格 SP-06 / 派生量服务） |
| SPT-016 | **按组轮廓**（"Outline group regions"）：按组着色时可打开，为每个 level 画凸包（半透明填充和轮廓，颜色同 level）；只有一两个点或共线的组不画 | 开启后每个有至少 3 个不共线点的 level 有一个多边形，顶点是该 level 点集的凸包 | `spatial/<sid>/xy.f32`、`meta/<id>.*` | 是（凸包） |
| SPT-017 | 按组着色时的**组标签**：同 PRJ-108。仅按组着色时出现；基因/RGB 模式下没有 | 开启后每个 level 一个标签 | 同 PRJ-108 | 否 |
| SPT-018 | "深色底图上点加描边"（默认开）：底图是荧光等深色图时，点画一圈浅色边以免看不见 | 深色底图下点有浅色描边，关闭后没有 | — | 否 |
| SPT-019 | 点大小（含"自动"）、不透明度、"显示 N%"、边框、面板形状：同 PRJ-103 至 PRJ-107；但本页的点大小和不透明度是 Spatial 自己的设置，**不与 Projection、Gene expression、Trajectory 共享**；作者可以为每个 section 和 ROI 预设点大小和不透明度，预设优先于页面默认 | 在 Projection 改点大小后 Spatial 不变；带 section 预设的数据集切到该 section 时控件值等于预设 | 清单 `defaults`、`spatial.<sid>` | 否 |

## C. 底图（组织图片）

| 编号 | 能力 | 验收点 | 资源 | R |
|---|---|---|---|---|
| SPT-021 | **底图**：section 带有图片时，可在细胞后面画组织图片（H&E、荧光、SVG 示意图等）。单 section 视图里用下拉选一张或不选（只能选一张）；section 网格里每个 section 各选自己的图（分组下拉，每个 section 最多一张）；选 ROI 分开显示时每个 ROI 选自己的图。打开时默认选第一张图（换 section、样本、ROI 范围时重新取默认；用户清空后保持清空） | 选图后画布底部出现该图；清空后消失；换 section 回到默认图 | `spatial/<sid>/img/<iid>/L<k>.<png|jpg>` | 否 |
| SPT-022 | 图片有两个来源：数据集里自带的图片，和作者额外配置的图片（作者可为某个数据集、section、ROI 配图，按需出现在列表里）。图片仅在被选中时才取，列表里指向某一张时弹出缩略预览 | 未选的图不下载；指向某张图出现缩略图 | `spatial/<sid>/img/…` | 否 |
| SPT-023 | **对齐调整**（"Background image"设置节，有图片时出现）：对当前 section 的当前图调节不透明度、水平和垂直平移、X 和 Y 缩放（可锁定宽高比）、旋转（−180 到 180 度）、水平和垂直翻转、显示/隐藏该图；数值既可拖滑块也可直接输入。对齐是**一张图相对于一个 section 的属性**：同一 section 换图、同一图换 section 各自独立保存，不串用 | 调节后画布上图片位置与数值一致；换到另一张图，数值回到该图自己的预设 | `spatial/<sid>/img/…`、清单里的对齐预设 | 否 |
| SPT-024 | **重置为预设**：把当前图的对齐恢复为作者给的预设；**复制对齐为预设**：把当前对齐输出成一段文本，作者可粘贴回配置作为新预设。对齐的修改只在当前会话有效（页面上有说明），不写回数据集 | 重置后数值等于预设；复制得到的文本包含当前七项数值 | 清单里的对齐预设 | 否 |
| SPT-025 | 多 section 对齐时，设置里有一个作用范围提示：现在调的是哪一个 section 的图 | 点另一个 section 的面板后调节作用于它 | — | 否 |

## D. 本页同样具备的共用能力

- 选区与选区下的图、表：PRJ-121 至 PRJ-124 与 PRJ-005、PRJ-006（表和图下方，名称"Table/Plot of selected cells"）。选区**跨 section**：网格里选的是细胞，不是面板里的坐标。
- 分组过滤：PRJ-126、PRJ-127（本页按"当前 Sample、FOV/section、ROI 过滤后"的细胞再抽样，见点设置说明）。
- 悬停、钉住、详情：PRJ-111 至 PRJ-113；复位、缩放、PNG、分享视图：PRJ-131 至 PRJ-135（分享的 JSON 含 section、sample、ROI、显示模式、基因、底图选择和对齐）。
- 数据集切换与加载状态：PRJ-116、PRJ-117；设置抽屉：PRJ-135。
- 图例：PRJ-101、PRJ-102。

## 待确认：旧 Viewer 里用户够不到、但规格要求的能力

| 编号 | 能力 | 现状 |
|---|---|---|
| SPT-901 | 细胞边界（分割多边形）：在细胞位置上画每个细胞的轮廓 | 见观察 1 |
| SPT-902 | 分子点（转录本位置）：显示所选基因的分子点，上限每 section 200,000 个 | 见观察 1 |

## 实现与旧说明不符的观察

1. **边界与分子点在旧 Viewer 里没有入口。** 浏览器引擎有绘制代码（`singleCellBoundaries()`、`singleMolecules()` 读 `extra.cell_boundaries`、`extra.molecule_points`），R 里有整理函数（`spatial_cell_boundaries()`、`spatial_molecule_overlay()`，有单元测试），导出时数据也写进 `.crb`（`<stem>.spatial/` 旁路文件），但 Spatial 的 R 端从不调用这两个整理函数，所以页面上没有"显示细胞边界/分子点"的控件，也没有任何数据流到这条绘制路径。验证方式：全仓库 `grep` 这两个函数名，在 `inst/viewer/` 里只出现在定义处，没有调用处。**规格需决定**：规格第 4.8 节与 SP-05 把它们当作要实现的能力；是否算"旧 Viewer 的现有功能"决定它是不是"新增能力"。我把它们放进待确认表，没有算进 SPT-0xx。
2. **Sample、ROI 的列名是写死的**（样本 `sample`/`sample_id`/`orig.ident`，ROI `sample_roi`/`roi`/`roi_id`/`region_of_interest`）。新格式的清单里 `spatial.sections` 应该显式声明 sample 与 ROI 来自哪一列（规格第 4.8 节），否则读者会继续依赖列名猜测。
3. 旧 `spatial_projection_to_display`、`spatial_projection_fov` 是旧输入名（保存的视图和测试夹具里仍在设置），只记能力（选哪些 section），不记输入名。
4. Moran's I 在多 section 网格里不显示；旧页面只在单 section 视图里算（SPT-015）。Linked views 里的 Trekker 面板另有一个 Moran's I 排行（见 `linked-views.md` 与 `trekker.md`）。
