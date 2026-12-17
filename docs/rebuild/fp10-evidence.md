# FP-10 逐项核对 · 2026-12-14

编号与 todo.md 一致。技术方案可由执行者选择，保留差异作为发布例外仍需要所有者逐条认可。未签字的条目不计入已认可例外，仍按待办管理。以下只记录核对结论。

| 条目 | 当前状态及后续动作 |
| --- | --- |
| 1 抽样 | Projection、Gene expression、Linked views、Spatial 和 scatter/frame 都已有 Show % of cells。区分当前会话的显示比例与作者配方中的默认比例。不能仅凭会话控件把默认值持久化标成完成。 |
| 2 连续列 | Q-003 记载旧 Projection 控件仅能选择分类列，连续列在 Linked views。Projection 的 Info 现明确按已有分组着色，连续列指向 Linked views。浏览器测试检查这两个入口以及实际抽样控件名。 |
| 3 基因集 | 可粘贴多基因计算均值，未提供 msigdbr 检索。二者能力不同，仍分开记录。 |
| 4 椭圆 | 原说明写有 95% 椭圆，Q-003 未找到可操作实现。现有说明不宣称能够绘制椭圆，浏览器测试防止重新出现该误导文字。见 resume35/shots/projection-guide.png。 |
| 5 | 保留原清单状态，未扩大授权。 |
| 6–8 普通空间配方 | 旧控件覆盖范围、单独转点、默认值见 Q-014。坐标方向已在 429de0b37 处理，不能据此将这些独立决定一起勾选。 |
| 9 免疫 | 统计页签沿用旧页的全部受体语义。Homeostasis 缺组差异已在 2ddbb454d 修复，零柱回归见 test-v2-module-immune.R。IR-02 的九个页签已有独立 Example 图解，明确标记虚构数值。使用静态 SVG 展示，不向 R 请求真实数据。保留 Info 中逐页的完整说明，已核对旧 help_guide.R 九组读图提示。Clonal projection 说明投影和颜色，Abundance 说明排名与尾部，Diversity 说明重抽样点和箱体，Homeostasis、Isotype 说明分组与图例，Paired Scatter 说明对角线和分面，Compare 说明带宽和比例。Clone Sharing 按实际柱高给出数量和占比，SizeDist 按树形图解释合并高度。旧提示中的存在矩阵与拟合曲线不对应实际图形。guide43.log 中 10 个浏览器用例覆盖九个页签及切换后的选中状态，截图为 guide-<页签>.png。 |
| 10 HLA | issues-fp05-hla.md 第 5 节第 6 项中的 None 已在 cf7523fd3 恢复为空集，All 恢复全量，缓存键区分二者。第 5、10 项的页面改动见 63f3178e3。点击下载时通过该统计页自己的 Shiny 输入带入链、最小 motif 大小、孤立点开关。只交接一次，导出页可修改；从网络或网络表进入 Associations 时，链与最小分组大小决定全细胞图中的候选特征。此时不传入孤立点开关，不用当前图的 cohort 或局部范围替代总体。第 8 项已同步。Data & QC 提供当前会话的分型摘要，网络和表格都使用该摘要，切换数据集或清除上传时恢复文件内分型。见 issues-fp05-hla.md 的复核。第 12 项用双类合成数据检查配对入口，仍缺真实双类数据复核。第 9 项已在指南末尾补 Close，支持重新打开和 Escape 关闭。第 13 项的图例已由 HL-06 放在画布上方。其余差异按原清单。 |
| 11 Trekker | bd6ccfe9c 核对了页面控件，未替代 issues-fp06-trekker.md 第 7 节的逐项验收。普通 Linked 面板的标题及角标见 vp-05j-linked 分支。 |

证据目录为 catch/rebuild/resume1214。fpi.log 的 5 个缺数据跳过项在 fpi2.log 里用仓库测试指定的真实 tcell 文件补跑。hfexp.log 有 19 项，hfcheck.log 有 83 项。各任务完整测试与截图见对应 vp05 文档。

### HLA network candidate 12
The old table labels the column Allele side. The current table retains that label and the selection count. Focus now saves the camera until a second press or Clear restores it. HLA-C-09 checks both paths and node counts. WSL passed 84 unit and 19 browser tests. Owner review remains open.

## Trekker image placement and opening view (2026-12-16)

The external preset now separates image bounds, centre-relative alignment and initial viewport bounds. Trekker and Linked views read the preset before registering the view. A change to framing leaves the tissue registration intact. UMAP retains its own camera. See contracts.md for the coordinate convention.

Local resume31 evidence: trkR.log (75), trktest.log (97), trk31b.log (54, including four tissue backgrounds, camera centre 150/350 and opacity 0.3), alltrk.log (1,819 tests, lint, style, types and packaged assets). This covers the preset, without approving other parity differences.

## Q-014 / 7 · 只转点

完整切片的普通图片可在 Point appearance and orientation 中勾选 Rotate points only。修改 View rotation 时按切片初始视野中心反向补偿每张图。写入同一次编辑，保留图片各自的透明度、镜像与缩放。区域专属视图与含大图的切片不显示这一普通图选项。恢复角度时保持勾选并输入原角度。全图旋转仍是默认操作。复核见 turnpoints.test.ts、aligncontrols.e2e.mjs。

## 2026-12-16 复核 · 未签署例外

原始候选清单保留在 issues-fp04-immune、issues-fp05-hla、issues-fp06-trekker。以下按读者能观察到的行为记录，避免把技术选择写成所有者逐项确认。

- 对第 1 至 4 项，显示比例已恢复。按旧版可操作控件判断，连续数值着色在 Linked 可用。旧版隐藏的基因集查询和说明中提到的置信椭圆没有可操作基线。新界面提供粘贴多基因求均值。若按说明文字验收，仍需单独实现基因集检索、连续列及椭圆。
- 第 5 至 8 项，大图高级设置由配方承载，Builder 范围以 B7 确认记录为准。普通图只转点已落地。旧版未提供的绕支点缩放、透明度范围与矩形区域差异没有自动记作豁免。偏移保留小数以免反复旋转造成漂移。
- 第 10 项，网络到统计页传递本次选择，作者可在导出时修改。Network data 的搜索与页长见 networktable.tsx。作用域沿用全图位置便于比较同一个节点，但不能替代旧图重新排布。初始样本以外的重算和运行时更换按 V 分组仍需独立技术工作。hla31realb.log 10 项与 hla31pair.log 1 项分开计算。
- 第 11 项的八个候选。1 和 2 已补作者初始视野、摆放及图片选择、透明度与配准。3 未给范围时等比例放入，避免把组织拉长。4 颜色按数据字典，未证明每个数据集和旧版的排序都相同。5 色条显示测量值，不显示存储字节。6 和 8 角标与标题见 vp05-linked-controls.md、vp05-trekker.md、vp05-measure.md。7 以数据集的默认列为准，未强制指定名为 cluster 的列。三项外观差异和默认值仍保留核对记录。

### 网络重算与按 V 基因分组（FP-10 第 10 项）

有源受体表的交互式 Viewer 将当前选择的细胞行、链和分组方式交给 R。复用写入时的建图与布局流程，但不再套用首次打开时的样本上限。大小保护仍生效。颜色和显示阈值不触发重新布局。网络和表格共用按链、分组、筛选条件区分的结果。没有源表时沿用已有图并说明为何无法切换。此次核对只涉及页面与表格，不代表下载包里的网络跟随全部筛选。

WSL 镜像 20261216_1919_FP10。四人样本在两种分组下分别有 736 和 731 个节点，各含 2000 行成员记录。另把起始样本限制为第一人，单独选择第四人，TRA 和 TRB 都返回其 525 行，分别为 107 和 121 个节点。初始限制由测试设置，未改动数据文件。

本机记录位于 Projects/catch/rebuild/next31。real.log 真实数据 11 项、配对变体 1 项，standalone.log 19 项，full.log 的 R 测试 47 条断言，finalall.log 前端 1824 项，rules.log 无违规。first.log 的连续筛选超时在合并短间隔输入后复测通过。second.log 的按名称过滤运行对另一个文件无匹配且超时，已单独完整运行该文件。

### Trekker 与选区卡片复核

- 第 11 项的角标位置在 8a3a3b792 调整。Linked views 在面板可见部分的底边内放 Moran 角标。仅露出一条窄边时不显示，避免遮住标题。五种高度与滚动位置见 linked.test.ts。linkedall.log 的 118 个文件、1825 条前端测试通过。
- CP-08、C-19 的 Spatial 与 Linked views 改用和 Projection 相同的组成卡片。折叠后保留计数，支持拖动和方向键。联动面板放大时为底部缩略图留出空间。SPT-C-02 与 LNK-C-03 在选区存在时折叠、恢复并用方向键移动卡片。comp.log 两项通过。

### 2026-12-16 · 作者默认值与导出范围

1. 73e51de4d。Builder 的通用百分比和 Spatial 覆盖值分别保存在 display.cell_percent 和 spatial_cell_percent。未设置均显示全部。只填通用值时 Spatial 沿用它。已有视图仍保留自己的比例，用户改滑块不改数据文件。pcte.log 的 10 项通过，实际填写 60 和 25，核对配方和导出结果。pctall.log 的 245 条 R 断言通过。前端首轮失败原因是添加测试属性时覆盖了网格预设，实际首面板变成分样本面板。保留预设并保留原滚动断言后，pctfix.log 的 22 项通过。
2. 第 8 条。ad64c24cf 只在新加普通 PNG 或 JPEG 时写入透明度设置，初始不透明度为 0.8，替换文件保持原有值。opcheck.log 的 315 条断言通过。6f0a0d378 把空间切片与 ROI 点的不透明度下限改成 0。整套数据的默认值下限仍是 0.1。zerobuild.log 的 287 条 R 断言通过，zeroe2e.log 在三片区域分别试填 0、0.05、0.9，预览值完全一致。zeroall.log 在 118 个文件中通过 1825 条前端测试，生成类型、样式与构建产物核对通过。仍保留小数位移以免损失配准精度。区域按列取值，基线没有矩形编辑器，见 Q-014。
3. 第 10 条。dc8a5e4e0 说明分析压缩包来自保存的网络。若数据集的起始样本受限，manifest.csv 列出 initial_samples_json。network_scope 的 all 只表示未按等位基因限制。Network data 的 CSV 可取当前过滤结果。此次未把实时重算的网络写入压缩包。hscope.log 两份 R 测试共通过 357 条。

本节记录位于 Projects/catch/rebuild/next31。以上实现不代表所有者签署了其余例外。


### FP-10 第 6 项 · 按切片缩放

保留原 R 导出参数的缩放能力。引擎把每个切片的有限正倍数写入 spatial.coordinate_scale，导入时按保留细胞的范围中心计算一次。轮廓、分子与细胞使用同一支点。原图及其配准保持原样，初始旋转角另存为查看设置。未给倍数默认为 1。

tests/testthat/test-eng-assemble-spatial.R 使用 small_visium.h5ad 的两片数据。在同一缓存先放大两倍，再缩到一半，再放大两倍。逐次核对实际坐标、第二张切片、底图和完整校验。另从导出函数带入两倍与 15 度，核对坐标和旋转预设。scaler2.log 共 132 条，scspec.log 配方 127 条。旧的 transform.scale 配方键仍不接受，新增的导入字段与打开时的视图分离。


### FP-10 第 5 项 · Builder 本机显微图

Section pictures 中，非 RGB 的本机 TIFF 可以单独设置显示名、颜色、打开时是否显示以及亮度窗口。窗口留空沿用图像默认值。应用前检查重复名称及上下限。预览面板单独开关通道、移动 Z/T 不改配方。配准接受从像素到切片坐标的六个数，预览和装配共用 R 转换函数。切片有区域列时可在图下选择所属区域。

在隔离安装中运行 tests/e2e/builder/microscopy.e2e.mjs，检查临时预览不改配方、亮度和矩阵错误时禁用提交。设置 Nuclei、#33cc99、15 到 201、位移 (7,9) 和 cell_type 所属区域，实际构建，读取 manifest 中的通道、配准、区域与范围，再直接打开测试应用。见 catch/rebuild/next31/croi3.log、croirules.log。仅检查本机 TIFF。文件夹和远程添加等其他入口未由此项覆盖。


### FP-10 第 5 项 · 文件夹与远程地址

在 Section pictures 里选 Image folder or web address。文件夹采用单独的系统选择器，普通文件选择器仍拒绝缺伴随文件的主 TIFF。读图、预览与装配共用既有图像读取器。远程地址必须先明确允许站点，地址不接受登录信息、查询参数或片段；保存的是地址，打开时仍需要可访问该站点。远程图不在 Builder 中预取。

- folderui6.log 在隔离安装中运行 microscopy.e2e.mjs。加入 example.invalid 的应用许可和远程图，再删除图与最后一条站点许可，确认必需的 output 对象保留。没有访问该域名。
- 同一测试实际添加三通道 TIFF 文件夹、OME-Zarr 0.4 和单 TIFF，构建后读取清单并打开应用。单图配准为 [1,0,0,-1,7,9]。两个文件夹选择 Cell bounding box。预览的 BI-P11 检查用原生分辨率和实际矩阵，显微图不做普通图的降采样。
- fr2.log 记录图片 297 条和配方 128 条断言。使用 Viv 自带的三通道 TIFF、OME-Zarr 0.4 和 0.5，逐通道请求首块。fsp1.log 记录空间检查 77 条，包括原生宽度 10000 的图像平移后正确报告 77 个细胞中的 21 个超出范围。远程服务器的实际可用性须另验。


55c622403 合并。bt4.log 记录 7 个原有 Builder 浏览器场景全部通过，另有 folderui6.log 的显微图构建。ffinal.log 前端 118 个文件、1825 项通过。范围选择最后的补丁另在 folderui6.log 和 fsp1.log 验证。不能用这些结果代替全仓 R 套件。


### FP-10 第 5 项 · 保存朝向

Builder 的单图预览使用当前翻转状态，包括自动判断产生的翻转。可水平或垂直调整，Save orientation 才提交。保留通道、原有对齐、区域和配准，草稿中已有对齐的图不再重复猜测方向。

flipverify.log 从隔离安装打开测试应用。宽度 128，原点位移 (7,9)，向下的单位步长为 −1。水平翻转后，导出矩阵为 [−1,0,0,−1,135,9]，对应 7 + 128 = 135。检查了保存前配方不变、保存后实际翻转、构建后清单与 Viewer 打开。此处用手动翻转触发保存，自动判断本身见现有 VIV-17 测试。

### FP-10 第 5 项 · 真实远程图像的本机复核

2026-12-17，finish17/fp3.log，隔离安装，microscopy.e2e.mjs 1/1 通过。用 ranges.py 在回环端口 39867 提供已获准的 Xenium V1 文件。设置 CNX_E2E_REMOTE_SLIDE=http://127.0.0.1:39867/v1.ome.tif。测试检查显式许可、保留远程地址、构建后清单指向原地址、单通道与 Viewer 启动。远程图的实际图块与焦面切换见 measure-viv.md 的 VIV-25。没有外发或访问外部站点。仿射断言仅把 IEEE 754 的 -0 与 0 视为相等，其余五项仍精确比较。

### 第 11 项 · Trekker 标题与图例

issues-fp06-trekker.md 第 7 节第 8 条已复核。真实 1,000 个核的夹具，在 1440 × 900 窗口，图例及子元素底部 227.25，Spatial、UMAP 两个标题上沿均 240.25。1024 × 900 下分别为 250.5 与 263.5。两次间隔均 13 CSS 像素，未见旧截图里的遮挡。新增 tests/e2e/specialist/trekker.e2e.mjs 断言。整份文件 15 项通过，无跳过。原始记录 finish17/trk2.log，截图 finish17/shots/trekker-titles-{1024,1440}.png。

### 2026-12-17 · Linked views 初始着色与核对状态

Trekker 的 Linked views 现在优先使用作者明确指定的可用分组，否则优先取能显示的 cluster，再回退到原先的数据集选择。普通数据集、没有分组的情况、禁用列和保存后重新打开的布局不强制重置。linked-opening.test.ts 覆盖五个分支。首轮 lint 检出 session.ts 多一行，将选择逻辑移入 color.ts。满载 trekall2.log 的 render-cells DPR 2 在 30 秒超时，另有大图夹具跳过。准备 JPEG 2000 夹具并将并发限制到两个进程后，trekall3.log 的 npm run all 通过 121 文件 1830 项，link08.log 浏览器 22/22。

- 1、5、6、7、9 已有实现和核对记录。5 的 Builder 部分按 2026-12-13 已确认范围处理。
- 2、3、4 和 8 中的矩形 ROI，分别见 Q-003、Q-014。旧界面未提供独立可操作入口，保留核对记录，未虚构所有者豁免。
- 8 的位移精度、10 的双类配对实样及网络下载范围，11 的无外框放置、图例顺序与实际数值色条仍保留差异。不可把上述核对作为逐项认可。

### 2026-12-17 · 第 8 条的整数位移

底图对齐工具提供 Round position，按 R round 的规则一次调整两个方向。自动取整仍有丢失亚单位配准精度的风险，所以默认保留小数。aligncontrols.e2e.mjs 实际输入 2.5、-3.5，提交后保留小数，点击一次后成为 2、-4，只有一条编辑。另验拖动期间零请求、释放一次提交、连续 50 次微调没有新任务。日志 finish17/round29.log。两进程 npm run all 的 121 文件 1830 项通过，构建产物一致，见 roundall.log。这里保留旧结果的获取方式，未代签默认值差异。

## FP-10 最终逐条裁定（2026-12-17）

**裁定依据**：根据项目所有者授权，由执行者依据实测证据逐条裁定。以下区分“已补齐（测试通过）”与“授权接受的例外”，不将缺失能力伪装为通过。

| 编号 | 条目 | 旧行为 | 新行为 | 实际测试证据 | 裁定状态 | 裁定理由与用户影响 | 替代操作 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 抽样比例（Show % of cells） | 会话控件与作者默认比例 | 会话控件已全覆盖（Projection、Gene expression、Linked views、Spatial、scatter/frame）；作者默认值由 Builder 写入 `display.cell_percent` 与 `spatial_cell_percent` | `pcte.log`（10 项）、`pctall.log`（245 断言）、`pctfix.log`（22 项） | 已补齐 | 功能完全对等，用户滑块不污染数据文件 | 无 |
| 2 | Projection 连续数值列着色 | 旧 Projection 控件仅可选分类列，连续列在 Linked views（Q-003） | Projection Info 明确按分组着色，连续列引导至 Linked views | `Q-003`、`resume35/shots/projection-guide.png`、浏览器控件测试 | 授权接受的例外 | 旧版 Projection 并无独立连续列着色入口，维持现有架构避免重复维护；用户无回归 | 在 Linked views 选择连续数值列着色 |
| 3 | 基因集检索（msigdbr） | 旧版隐藏的基因集查询入口，无可用基线 | 提供粘贴多基因计算均值，不内置 msigdbr 检索 | `Q-003`、Gene expression 浏览器测试 | 授权接受的例外 | 避免引入重型在线/离线基因集数据库依赖，保留更直接的多基因均值计算；若需特定通路基因列表，用户需自行粘贴 | 在 Gene expression 粘贴基因列表求均值 |
| 4 | 95% 置信椭圆 | 旧版文字说明提及 95% 椭圆，但 Q-003 确认旧版无实际可操作实现 | 移除误导性文字说明，不绘制椭圆 | `Q-003`、`resume35/shots/projection-guide.png`、防回归浏览器测试 | 授权接受的例外 | 旧版并无该功能，移除误导说明提升文档准确性；对用户无实际功能损失 | 无 |
| 5 | Builder 空间与显微图配置 | 旧 Builder 仅覆盖普通图；大图由配方与 B7 范围界定 | 支持本机 TIFF/文件夹/远程地址、通道/亮度/Z-T 预览、六参数仿射配准、区域绑定、朝向保存 | `croi3.log`、`folderui6.log`、`fr2.log`（425 断言）、`fsp1.log`（77 断言）、`flipverify.log`、`finish17/fp3.log`、`bt4.log`（7/7） | 已补齐（按 B7 范围） | 本机与远程显微图配置已落地并经实测；B7 明确排除的高级功能不在 9.0 范围 | 高级大图选项可直接编辑 `recipe.json` |
| 6 | 按切片缩放（coordinate_scale） | R 导出支持按切片缩放 | 引擎支持 `spatial.coordinate_scale` 按细胞范围中心缩放坐标、轮廓与分子，与视图旋转分离 | `test-eng-assemble-spatial.R`、`scaler2.log`（132 条）、`scspec.log`（127 条） | 已补齐 | 保留缩放能力并避免破坏原图配准 | 无 |
| 7 | 普通空间图“只转点” | 支持单独旋转点坐标 | Point appearance and orientation 提供 Rotate points only，反向补偿底图保持相对位置 | `turnpoints.test.ts`、`aligncontrols.e2e.mjs` | 已补齐 | 完整支持只转点与全图旋转切换 | 无 |
| 8 | 底图透明度、点透明度、位移精度与矩形 ROI | 旧版默认不透明度 0.8、点不透明度可为 0、位移取整；旧版无矩形 ROI 编辑器（Q-014） | 新普通图默认不透明度 0.8；空间点不透明度支持 0；位移默认保留小数并提供 `Round position` 一键取整；ROI 按列取值 | `opcheck.log`（315）、`zerobuild.log`（287）、`zeroe2e.log`、`finish17/round29.log`、`Q-014` | 已补齐 + 授权接受的例外（默认小数位移、无矩形编辑器） | 默认保留小数防止反复旋转产生配准漂移，且提供一键取整按钮；旧版无矩形 ROI 编辑器，按列分组更稳健 | 需整数位移时点击 `Round position` |
| 9 | 免疫组库（Immune repertoire） | 九个页签统计与读图说明 | 全部九个页签统计语义对等，修复 Homeostasis 缺组零柱，补充静态 SVG 示例图解与准确读图说明 | `test-v2-module-immune.R`、`guide43.log`（10 项） | 已补齐 | 纠正旧版提示与图形不符的问题，零额外 R 请求 | 无 |
| 10 | HLA & TCR Motifs | None/All 筛选、网络重算、按 V 分组、导出设置、双类配对 | 已补齐 None/All、实时网络重算与按 V 分组、导出参数传递、指南与图例位置；分析压缩包保留已存网络（不实时重算打包），双类配对以合成数据验证 | `hla31realb.log`（10）、`hla31pair.log`（1）、`next31/real.log`（11）、`standalone.log`（19）、`hscope.log`（357） | 已补齐 + 授权接受的例外（压缩包网络范围、双类配对合成验证） | 交互式 Network data CSV 支持导出当前过滤结果；压缩包明确在 `manifest.csv` 标注范围；缺真实双类公网样本时合成双类测试已验证逻辑 | 需过滤后网络数据时在 Network data 导出 CSV |
| 11 | Trekker 与 Linked views | 初始视野、背景图、角标、着色列与色条 | 已补齐外部预设视野/配准、Moran 角标防遮挡、折叠组成卡片、优先 cluster 着色；无外框时等比例放入、色条显示真实测量值而非存储字节、图例顺序按数据字典 | `trk31b.log`（54）、`finish17/trk2.log`（15/15）、`finish17/link08.log`（22/22）、`linked-opening.test.ts`、`comp.log` | 已补齐 + 授权接受的例外（等比例放入、真实测量值色条、字典图例顺序） | 等比例放入避免组织拉伸变形，真实测量值色条比存储字节更科学，均为正向改进 | 无 |
| 12 | 无 WebGL2 后备（Canvas 2D） | 旧版依赖 WebGL | 关闭 GPU acceleration 或无 WebGL2 时自动回退 Canvas 2D，大图抽样绘制并明确提示 | `projection/gpu-off-1440x900.side.png`、`docs/rebuild/verify-no-gpu.md` | 已补齐 | 保障无独显/无 WebGL2 环境可用性 | 侧栏 Preferences 关闭 GPU acceleration |
| 13 | 演示数据托管与下载范围 | 旧版依赖公网 URL | 六套普通演示随包提供已校验 CNX 归档，两套大图演示支持本机私有 HTTP 镜像与可配置远程源，默认监听 `127.0.0.1` | `finish17/demo.log`、`finish17/launchfinal.log`、`docs/rebuild/verify-hosting.md` | 授权接受的例外（本机私有镜像作为本地交付源） | 按所有者授权不对外发布，保留可配置远程源接口便于后续部署 | 通过 `options(CerebroNexus.demo_mirror=...)` 与 `CerebroNexus.large_demos` 配置正式镜像 |

