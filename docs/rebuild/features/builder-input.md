# 功能清单：Builder 的输入与配置侧（S-19）

- 任务：TODO S-19。规格：第 3.3、6.5、6.8、6.11 节。输出侧（输出选项、登录材料、构建报告、构建后的动作）见 S-06 的 `builder-output.md`，本文不重复。
- 来源：旧实现 `inst/builder/`（`io.R`、`adapters.R`、`inspect.R`、`recommend.R`、`plan/defaults.R`、`plan/preflight.R`、`plan/freeze.R`、`profile.R`、`content*.R`、`marker_import.R`、`extras.R`、`analysis.R`、`state/*.R`、`spatial_alignment_server.R`）及 `R/viewer_content_contract.R`。位置以函数名为准。
- 取用范围（规格第 3.3 节）：只取"能接受哪些输入、能产出什么、默认值推断规则"。旧界面的阶段、控件、文案、选项名**不记**；下面的"能力"都写成"用户能做到什么"。
- 写法：每条能力一个编号 `BI-<域><nn>`；"配方路径"是规格第 6.5 节的 JSON 路径，`datasets[i]` 省略写成 `d.`；现有配方结构里没有这个字段的，路径前加 `＊`，并在末尾"规格缺口"一节登记。
- 本文是**清单**，不是设计：新 Builder 的页面怎么摆、控件用什么，由 B 组任务决定，只要每条能力能完成、默认值和校验规则不变（或按"不要的项"一节明确取消）。

## 0. 约定

| 项 | 含义 |
|---|---|
| 暂存清单 | `ingest`（和 `probe`）步骤写出的暂存数据集的清单（规格第 6.6 节）。下文的"默认值由暂存清单推出"都指这个 |
| 问题编号 | `BI-<域><nn>`，**稳定**，不复用。配方 `acknowledged` 里记的就是提醒的编号 |
| 级别 | **阻塞**：有一条阻塞问题，"构建"不可用。**提醒**：不阻塞，用户点"知道了"后编号记进 `acknowledged`；只有它依据的事实变了才再出现。**说明**：不进问题列表，只在对应字段旁写明原因（例如某个投影为什么不可选） |
| 处置 | 针对旧实现里已有的检查：**阻塞** / **提醒** / **说明** / **删除**（新设计里不存在，附理由） |
| 域 | S 源与读入、C 核心（细胞、基因、表达、物种）、M 元数据与分组、J 投影、P 空间与 Trekker、I 免疫与 HLA、T 轨迹与表内容、A 分析、K 已有 marker 导入、X 附加表与图片 |

---

## 1. 能接受的输入

### 1.1 数据集文件的格式与识别规则

识别顺序：**先看文件头几个字节，认得就按内容定，不认得再看扩展名**。只读文件头，不读整个文件。（旧：`builder_sniff_format`、`builder_match_format`。）

| 格式 | 内容识别 | 扩展名 | 需要的包 | 读出的东西 |
|---|---|---|---|---|
| RDS | 先看 gzip（`1f 8b`）、bzip2（`BZh`）、xz、zstd 头，或明文序列化头（`X\n`、`A\n`、`A\r\n`、`B\n`）；解开后序列化版本必须是 2 或 3 | `.rds` | 无 | 一个 Seurat 对象，或一个 SingleCellExperiment（含 SpatialExperiment）对象 |
| qs2 | 前 4 字节 `0b 0e 0a c1` | `.qs2` | `qs2` | 同上 |
| h5ad | HDF5 签名在 0、512、1024 或 2048 字节处；顶层有 `obs` 和 `var` | `.h5ad` | `rhdf5` | AnnData，经 `readH5adAsSCE()` |
| h5mu | HDF5 用户块以 `MuData` 开头，或顶层有 `mod` | `.h5mu` | `rhdf5` | MuData，经 `readH5adAsSCE(extra_modalities = "all")`；蛋白（CITE-seq）等其他模态作为额外特征带入 |
| SpatialData | zip 头（`50 4b 03 04` 或 `50 4b 05 06`） | `.zip`（SpatialData 目录的压缩包） | `arrow` | 经 `readSpatialDataAsSCE()` |

- **BI-F01 识别冲突时内容优先**：扩展名是 `.rds` 但内容是 qs2，按 qs2 读。
- **BI-F02 无法识别时给出原因和办法**：HDF5 文件再看顶层，认出 loom（有 `matrix`、`row_attrs`、`col_attrs`）、h5Seurat（有 `assays` 和 `cell.names`/`meta.data`）、10x `.h5`（有 `barcodes`）时，分别告诉用户"本工具不读，怎么转成 `.rds`/`.h5ad`"；认不出内容的 HDF5 请用户改成 `.h5ad` 或 `.h5mu`；其他情况列出支持的格式和扩展名。
- **BI-F03 一个文件一个数据集**：RDS 里是对象列表（无论里面有几个 Seurat 对象）一律拒绝，提示"每个对象存成单独的文件再添加"；对象既不是 Seurat 也不是 SingleCellExperiment 时说明实际类型。
- **BI-F04 SingleCellExperiment 与 SpatialExperiment**：作为一等输入，不要求用户先转成 Seurat。其 `altExp` 里名字是 `adt|prot|protein|antibody|antibodies`（不区分大小写）的实验，其特征并入主特征；spike-in 和重复元件不并入。
- **BI-F05 Seurat 对象**：v3（`Assay`，槽 `counts`、`data`、`scale.data`）和 v5（`StdAssay`，多层）都读。
- **BI-F06 Seurat 的 Visium 图像**：Seurat 里由 Visium 读入产生的 image 记录当作空间 section（规格第 6.8 节的 Seurat 适配器）。
- **BI-F07 新输入类型不在第一版范围**：loom、h5Seurat、10x `.h5`、CSV 计数矩阵、`.qd`（qs2 的 qdata 格式无法保存 S4 对象，不是 Seurat 的容器）。
- **BI-F08 大 h5ad 不再有"只读元数据"这一档**：旧实现里 ≥ 1 GiB 的 h5ad 用元数据读入、构建时再读全量。新设计里读入就是 `probe` 加 `ingest`，表达矩阵走流式写入（规格第 6.3 节），用户看不到这个区别，选项 `cerebro.builder.h5ad_metadata_only_bytes` 和"流式的四个前提条件"都不要（见第 4 节）。

### 1.2 把文件交给 Builder 的方式

- **BI-F10 选本地文件**：系统文件对话框（macOS、Windows、WSL 各有实现），可多选；本地文件**只记路径，不拷贝**（规格第 6.8 节）。配方：`d.source = {kind:"file", path, format, identity}`。
- **BI-F11 服务器路径浏览**：不能弹系统对话框的环境（远程、容器）里，在服务器上列目录、选文件。可访问的根目录由启动参数限定（旧：`builder_server_path_roots()`）；规格第 6.13 节的"写出只发生在三处"同样适用于读取范围的限制，具体根目录集合由 B-05 定。
- **BI-F12 浏览器上传**：上传的文件落在会话上传目录；有 Project 时移进 Project 的 `sources/`。配方：`d.source = {kind:"upload", path:"sources/<名>", …}`。服务端有单文件大小上限（启动参数 `max_file_size`，默认不限），超过时在上传前就告诉用户上限是多少、怎么调（旧：`builder_upload_limit_message()`）。
- **BI-F13 一次添加多个文件**：每个文件一个数据集，并行读入（规格第 6.11 节）。
- **BI-F14 同一个文件可以添加两次**：得到两个数据集，名字按 BI-D01 编号。
- **BI-F15 示例数据**：内置示例目录（`examples_only` 的公开演示模式下是唯一可用的输入）：Trekker、Visium 乳腺癌、Xenium 小鼠脑、PBMC TCR/BCR、完整 Viewer 数据等。部分示例不随包发布，首次使用时下载到用户缓存目录，下载失败要有明确说明。示例带"导入预设"（预选的分组、空间图片、对齐等），由 B-20 保留。配方：`d.source = {kind:"example", id}`。
- **BI-F16 源文件被改动或不见了**：身份是字节数、修改时间、文件编号（规格决定 18），**不做整文件哈希**。身份变了：数据集状态"源文件已变化"，由用户决定重新读入。文件不在：状态"需要重新关联源文件"，用户可以指向新位置，身份核对通过（或用户确认）后继续。

### 1.3 附加输入（不是数据集本身）

| 能力 | 格式与限制 | 旧实现的规则 |
|---|---|---|
| **BI-F20 附加表**（进 `extra_material`） | `.csv`、`.tsv`、`.txt`、`.xls`、`.xlsx`、`.xlsm`；Excel 每个工作表是一张表（需要 `readxl`） | 分隔符：`.tsv` 固定制表符；`.csv`/`.txt` 看首行里逗号、分号、制表符哪个最多；分号分隔时小数点是逗号。所有单元格先按文本读，**一列的值全部无损才转成数字**（带前导零、十六进制、位数太多的保持文本）；制表符文件不处理引号；其他文件里有未闭合的引号就报错，防止吞掉后面的行。Excel 类型猜测用全部行。空表跳过，全部为空则报错 |
| **BI-F21 显微图片**（空间对齐用，也含 Trekker 图） | PNG、JPEG（扩展名不区分大小写，两端空格忽略）；**基线上 TIFF/OME-TIFF 不读**，提示先转成 PNG 或 JPEG。2026-12-13 起 TIFF、OME-TIFF、QPTIFF、OME-Zarr、单通道 TIFF 文件夹、多文件 OME-TIFF 和远程图像由 VIV 组接管（`images-viv.md` 的 A、G、H 组），这一条只管 PNG 和 JPEG | 检查：文件尾标记完整（不是被截断的）、PNG 有像素数据；宽度×高度不超过解码上限（默认不限）；PNG 在不超过 32 兆像素时做一次完整解码确认；记录宽、高、字节数。规格第 4.8 节：PNG/JPEG 原样拷贝字节；长边超过 8,192 像素时写入器缩小并记录 |
| **BI-F22 已有的 marker 表** | `.csv`、`.tsv`、`.xlsx`（每个工作表一个来源）；单文件 ≤ 100 MiB，≤ 1,000,000 行 | 见第 2.9 节 |
| **BI-F23 源对象里自带的内容** | 见第 2.10 节 | 不是用户另外提供的，是 `ingest` 从源里取出来的 |

---

## 2. 用户能决定的事

表头：**能力** 用户能做什么；**取值**；**默认值怎么推出来**；**校验**（失败时的问题编号见第 3 节）；**影响产物**；**配方路径**。默认值规则写成可核对的形式（第 5 节会据此写测试）。

### 2.1 数据集身份

| 编号 | 能力 | 取值 | 默认值 | 校验 | 影响产物 | 配方路径 |
|---|---|---|---|---|---|---|
| BI-D01 | 命名数据集 | 非空文本 | **文件名去掉扩展名**；示例数据用示例的标题。与已有数据集重名（忽略大小写和首尾空格）时，后来者加后缀 ` (2)`、` (3)`… | 非空；全部数据集之间互不重名（忽略大小写和首尾空格），否则阻塞 BI-S08 | 清单 `dataset.name`；App 数据集菜单里的名字 | `d.name` |
| BI-D02 | 调整数据集顺序、删除数据集 | 顺序；删除 | 添加的先后顺序 | 至少留一个数据集才能构建 | 输出里的顺序（也决定 `initial_dataset` 的候选） | `datasets[]` 的顺序；删除即移出数组 |
| BI-D03 | 查看这个数据集读出了什么 | 只读摘要：细胞数、基因数、assay 和 layer、分组候选、投影、有哪些专科内容 | 由暂存清单给出 | — | — | 不进配方（"从源数据推出来的信息"不得进配方，规格第 6.5 节） |

### 2.2 表达矩阵、物种与质控列

| 编号 | 能力 | 取值 | 默认值 | 校验 | 影响产物 | 配方路径 |
|---|---|---|---|---|---|---|
| BI-E01 | 选 assay | 对象里的 assay 名 | Seurat：`DefaultAssay()`；其他格式：主实验 | 必须存在于暂存清单 | `expression[].assay` | `d.expression.assay` |
| BI-E02 | 选 layer | 所选 assay 里**能覆盖全部细胞**的 layer 名 | `data` 在列表里就选 `data`，否则列表里第一个。候选顺序：`data`、`counts`、`scale.data`，其余按原顺序 | 必须在候选里，否则阻塞 BI-C04。**v5 把一个逻辑 layer 拆成按样本的物理 layer（`counts.s1`、`counts.s2`…）时，只有物理 layer 恰好不重叠地覆盖全部细胞才提供逻辑名**（合并后再核对细胞和特征身份）；只覆盖一部分的物理 layer 不提供，防止悄悄丢细胞 | `expression[].layer`；所选 layer 决定写哪一份表达矩阵 | `d.expression.layer` |
| BI-E03 | 确认物种 | `hg`（人）、`mm`（小鼠）、`other` | **自动识别**，识别不出就留空，**不阻塞**（规格第 6.11 节）。规则见下 | 只有勾选了依赖物种的分析（BI-A01）才要求有值 | 清单 `dataset.organism`；决定线粒体、核糖体基因表 | `d.organism` |
| BI-E04 | 选 UMI 计数列和基因数列（质控列） | 元数据里的数值列 | 见下 | 候选为空时这一项可缺（数据集不带该列）；候选非空必须选一个 | 元数据里该列的角色标记（Viewer 的 Data info、质控图用） | `d.meta.roles = {"nUMI":列名, "nGene":列名}` |

**BI-E03 物种识别规则**（`builder_profile_organism`）：

1. 取全部特征名，去掉空值。没有特征 → `other`，置信度 0。
2. 若超过 50% 的特征符合 `^ENS[A-Z]*G[0-9]{6,}`（Ensembl 基因编号）：这些里 `^ENSG[0-9]` 占比 > 0.8 → `hg`；`^ENSMUSG[0-9]` 占比 > 0.8 → `mm`；否则 `other`。
3. 否则，只取以字母开头的非 Ensembl 特征；多于 200 个时均匀抽 200 个。空则 `other`。全大写占比 > 0.8 → `hg`；形如 `^[A-Z][a-z]`（首字母大写）占比 > 0.6 → `mm`；否则 `other`。
4. 界面只把 `hg`、`mm` 当作"识别出来了"；`other` 视为没识别出来，用户自己选。

**BI-E04 质控列规则**（`describe_seurat`）：

- UMI 候选 = 元数据里**可以无损转成数字**的列（数值列，或全部取值都是数字文本的因子/字符列），且列名匹配 `^(nCount|nUMI)|^total[._]?(count|UMI)s?$|^n[._]?counts?$|^(n[._])?UMIs?([._]counts?)?$`（不区分大小写）。优先顺序：`nCount_<assay>`、`nUMI`、`nCount_RNA`、`total_counts`、`n_counts`、`total_UMIs`、`UMI`，其后是其余匹配的列。默认选第一个。
- 基因数候选同理，匹配 `^(nFeature|nGene)|^total[._]?genes?$|^n[._]?genes?([._]by[._]counts)?$|^n[._]?features?$`。优先：`nFeature_<assay>`、`nGene`、`nFeature_RNA`、`n_genes_by_counts`、`n_genes`、`total_genes`。
- 候选是按所选 assay 分别算的：换 assay，默认值跟着变。

### 2.3 元数据、分组与颜色

**所有可以写进 CNX 的元数据列一律保留**（见第 4 节"不要的项"：旧实现里的"保留哪些元数据列"开关实际不起作用）。用户能决定的是哪些列当**分组变量**，以及它们的外观。

| 编号 | 能力 | 取值 | 默认值 | 校验 | 影响产物 | 配方路径 |
|---|---|---|---|---|---|---|
| BI-M01 | 选哪些列作分组变量 | 候选列的子集（至少一个） | **候选 = 同时满足下面全部条件的列**；默认选中见下 | 至少选一个，否则阻塞 BI-M03；所选列不在候选里不可能（由控件保证） | 清单 `groups` | `d.meta.groups` |
| BI-M02 | 选默认着色列（主分组） | 所选分组之一 | 默认选中的分组里的第一个 | 必须在所选分组里 | 清单 `groups.main_group`、`defaults` | `d.meta.main_group` |
| BI-M04 | 排除某些元数据列 | 任意列（但见 BI-M07 的依赖） | 不排除。**无法写成 CNX 的列**（非原子类型：列表列、数据框列）自动排除 | 被分组、默认着色列、细胞周期列、质控列引用的列不能排除，否则阻塞 BI-M05 | 少写这些列 | `d.meta.exclude` |
| BI-M06 | 重命名元数据列 | 新名字（同一数据集内不重名、非空） | 不改 | 唯一、非空 | 清单里的列名；不影响资源路径（规格第 4.1 节：路径不含名字） | `d.meta.rename` |
| BI-M08 | 选细胞周期列 | 分组候选里列名匹配 `(^|[._ -])(cell[._ -]?cycle|phase)([._ -]|$)`（不区分大小写）的列的子集 | **全选这些候选**（不存在则空） | 只能从候选里选 | 清单 `groups.cell_cycle`（Viewer 的细胞周期图用） | ＊`d.meta.cell_cycle` |
| BI-M09 | 选调色板 | `dataset`（来自数据集自带颜色，仅在数据集带颜色时提供）、`cerebro`（Viewer 默认色板）、`distinct`（25 色种子色，之后生成拉开距离的颜色，任意多个 level）、`hue`（Seurat/ggplot2 默认色相）、`okabe_ito`（色盲友好，只有 8 色） | 数据集自带颜色 → `dataset`；否则 `cerebro` | 色板 id 必须在列表里 | 各 level 的默认颜色，清单 `meta[].colors` | ＊`d.meta.palette` |
| BI-M15 | 改一列 level 的顺序 | 该列除缺失值外全部 level 的一个排列（页面上一次把一个 level 前移或后移一位，或回到文件的顺序） | 文件里的顺序（配方里没有这一项） | 必须正好是该列的 level，否则阻塞 BI-M15；缺失值 level 不在里面，固定排最后；不换色（颜色跟 level 名走） | 清单 `meta[].levels`、`counts`、`colors` 的顺序，这一列的编码和分组统计重写 | `d.meta.level_order` |
| BI-M10 | 改个别 level 的颜色 | 分组 → level → `#RRGGBB` | 不改 | 值必须是合法十六进制颜色（`#RGB` 或 `#RRGGBB` 规范化成大写 `#RRGGBB`），非法值在编辑时就拒绝 | 清单 `defaults` 里"各列颜色的覆盖" | `d.meta.colors` |

**BI-M01 分组候选条件**（`.builder_profile_group_reason`；每个不入选的列要说明原因，原因文本见下）：

| 条件（按这个顺序判断，先中先出） | 不入选的原因（给用户看的说明，不进问题列表） |
|---|---|
| 不是原子向量（列表、数据框） | 这种类型不能作 Viewer 分组 |
| 列名匹配质控模式 `^(nCount|nFeature|nUMI|nGene)_?`、`^total[._]?(count|UMI|gene)s?$`、`^n[._]?(count|gene|feature)s?$`、`^n[._]?genes[._]by[._]counts$`、`^(n[._])?UMIs?([._]counts?)?$`、`^percent[._]`、`[._]score$`、`^S\.Score$`、`^G2M\.Score$` | 连续的质控值，作为元数据保留 |
| 非缺失取值少于 2 个 | 只有一个取值 |
| 非缺失取值个数 ≥ 细胞数 | 几乎每个细胞一个值 |
| 取值个数 > 100 | 取值太多（写出具体个数） |
| 不是因子、字符、逻辑、整数（即浮点数） | 连续数值，作为元数据保留 |

**BI-M01 默认选中**（`builder_preselect_group`）：候选里列名（不区分大小写）按此顺序命中的全部选中：`seurat_clusters`、`cell_type`、`celltype`、`cell_class`、`annotation`、`clusters`、`cluster`、`leiden`、`louvain`、`sample`、`orig.ident`。一个都没命中时选**第一个不是空间网格索引**的候选；空间网格索引 = 列名匹配 `^(array_?(row|col)|(image)?(row|col)|in_tissue|x|y|z)$`（Visium 的行列号看起来像分组其实是坐标）。BI-M02 默认取选中列表的第一个。

**其他规则**：

- 分组变量里的缺失值显示为 level `N/A`，**颜色强制为灰 `#898989`**（规格第 4.5 节；旧 Viewer 同）。
- 数据集自带的分组颜色（Seurat `@misc$group_colors`、SCE `metadata()$group_colors`、scanpy `uns[<列>_colors]`）：每个分组一个"level → 颜色"的向量，**只保留所选分组里、全部合法的**，其余忽略。选 `dataset` 色板时，没有颜色的 level 用 `.cerebroExtendPalette` 生成与已有颜色拉开的颜色。
- level 顺序沿用导出逻辑（自然排序）；配方不记 level。
- 同一个来源对象里有名为 `cell_barcode` 的元数据列：旧实现要改名为 `cell_barcode_source`，因为细胞条形码列占了这个名字。新格式里细胞名在 `cells/names.txt.gz`，不占元数据列名，**这条限制删除**（BI-C08）。

### 2.4 投影

| 编号 | 能力 | 取值 | 默认值 | 校验 | 影响产物 | 配方路径 |
|---|---|---|---|---|---|---|
| BI-J01 | 选保留哪些投影 | 可用投影的子集 | **见下** | 可用投影非空时至少保留一个；对象根本没有降维时不要求，数据集不带投影（BI-J05） | 清单 `projections` | `d.projections.exclude`（排除的名字） |
| BI-J02 | 选默认投影 | 保留的投影之一 | 保留列表的第一个（列表已按 UMAP > t-SNE > 其余排序） | 必须在保留的投影里 | 清单 `defaults` 的默认投影 | `d.projections.default` |
| BI-J03 | 选打开 Viewer 时同时显示哪些投影 | 保留投影的非空子集，必含默认投影 | 只含默认投影 | 非空；是保留投影的子集；包含默认投影 | 清单 `defaults` | ＊`d.projections.initial` |

- **可用投影** = 坐标矩阵满足：有行名且与细胞逐一对应（细胞身份有效，见 BI-C01）、数值型、全部有限、至少 2 列。不满足的投影不可选，并写明原因（"不是完整的二维 Viewer 投影"）。三维（≥ 3 列）按规格第 4.5 节的 `dims`。
- **BI-J01 默认保留** = 可用投影里名字**不含** `pca`（不区分大小写）的全部；若这样一个都不剩、且可用投影恰好只有一个，则保留这一个（"孤立的 PCA 作为后备"，并给提醒 BI-J04）。顺序：名字含 `umap` 的排第一（取其中第一个），否则含 `t-sne`/`t_sne`/`tsne` 的第一个，否则可用列表第一个；其余按原顺序。
- 对象没有降维、或只有空间坐标（空间 section 另行处理，见 2.6）时，数据集不带投影，不是错误。

### 2.5 分析（要在构建里算出来的内容）

| 编号 | 能力 | 默认 | 取决于 | 代价 | 配方路径 |
|---|---|---|---|---|---|
| BI-A01 | 线粒体与核糖体基因占比（`addPercentMtRibo`） | 关 | 物种为 `hg` 或 `mm`；所选 assay 有 `counts` layer | 秒级 | `d.analyses.percent_mt_ribo` |
| BI-A02 | 最高表达基因（`getMostExpressedGenes`，对所选分组） | 关 | 所选 assay 有 `counts` layer | 秒级 | `d.analyses.most_expressed` |
| BI-A03 | marker 基因（`getMarkerGenes`，对所选分组、按物种） | 关 | — | 分钟级 | `d.analyses.markers = {mode:"compute"}` |
| BI-A04 | 富集通路（`getEnrichedPathways`，把 marker 基因发给 Enrichr 的九个库） | 关 | 需要 marker 基因：本次勾选了 BI-A03，或源里已经带有 marker 基因；需要联网 | 依赖网络 | `d.analyses.pathways` |

- 分析 BI-A01 到 BI-A04 的**默认值都是"关"**（`analyses = character()`）。
- 只在"依赖"满足时可勾选；不满足时说明原因（"只支持人和小鼠"、"需要 counts layer"、"先选 marker 基因"）。在 BI-A03 取消勾选、而源里又没有 marker 基因时，BI-A04 自动取消。
- 新设计的变化：**勾选后立刻在后台开始**，状态和错误显示在数据集页面上（规格第 6.11 节），不等到构建。
- 分析的输入是暂存数据集，不是源对象（规格第 6.6 节）；数值须与数值参考一致。
- 分析的结果与源里**已有**的同类内容的关系：按第 2.10 节的"处置"选择（保留源里的、用新算的、不要）。旧实现的 `analysis_disposition_conflict`（选了"保留"又要求生成）改成配方层面的互斥：同一类内容只能有一个处置。

### 2.6 空间

适用于有空间 section 的数据集（Seurat 的 images 或 spatial 降维、SCE/SpatialExperiment 的空间坐标、SpatialData、h5ad 里的 `obsm` 空间坐标）。

| 编号 | 能力 | 取值 | 默认值 | 校验 | 影响产物 | 配方路径 |
|---|---|---|---|---|---|---|
| BI-P01 | 决定用哪些 section | 源里识别出的 section 的子集 | 全部有效 section | 无效 section 不可用（原因见第 3 节 BI-P02）；用户可以选择"不要空间内容"（处置为 `filtered`） | 清单 `spatial.sections[]` | `d.spatial.sections`（**要带入的子集**，不是排除列表；按 section 名；不给等于全部）；整体不要则 `d.content.exclude` 含 `spatial`。不提供 section 改名和排序（基线没有，`open-questions.md` Q-014 第 5 条） |
| BI-P03 | 给每个 section 配显微图片（一个 section 可有多张，各有名字） | PNG/JPEG 文件（BI-F21）；TIFF 类大显微图见 `images-viv.md` 的 H 组；图片标签在同一 section 内不重名；图可以只属于某个 ROI（`region`，取 ROI 列的一个值，BI-P08） | 源对象自带的图片（Seurat 的 Visium image、SpatialData 的图、`@misc$cerebro_source_images` 的 PNG）；没有则无图，用点图显示 | 标签唯一、非空；文件可解码（BI-X03）；坐标范围用户可选四种：**适配**（默认：等比缩放并居中，一个方向铺满点的外框，旧 Builder 的默认）、**像素**（细胞坐标就是图像像素：范围 `[0,宽]×[0,高]`）、**物理单位**（给每像素多少单位，范围 = 像素数×该值，必须 > 0）、**取细胞包围盒**（两个方向各自铺满，会拉伸，最后手段，通常不对）；公式和数值例子见规格 4.8.2 | 清单 `images[]`；写入器按规格第 4.8 节处理 | `d.spatial.images`（`[{section, label, file, range, align, region}]`；源自带图片的条目 `file` 为 `null`，只能改 `align`，不能隐藏，与旧 Builder 的"Remove image"只对上传的图有效一致） |
| BI-P04 | 对齐图片与细胞坐标 | 位移 `dx`、`dy`（section 坐标单位的实数，不取整）、缩放 `scale_x`、`scale_y`（> 0，旧版只有一个 `scale`，两个相同即旧行为）、旋转 `rotation`（度，正值在屏幕上逆时针，与旧版同向）、`dy` 正值向上、水平翻转、垂直翻转；图片不透明度 0–1（默认 1，旧默认 0.8 不保留） | 全部取默认；"适配"（Fit）= `range` 取 `fit` 并清掉位移和缩放；Center image = 位移使图片中点落在点的外框中心；Reset = 删掉整个 `align`（目标值见规格 4.8.2） | 数值有限；缩放 > 0；不透明度在 [0,1]；绕图片中点，先缩放翻转、再旋转、最后平移 | 清单 `images[].affine`、`images[].opacity` | `d.spatial.images[…].align`（`{dx, dy, scale_x, scale_y, rotation, flip_x, flip_y, opacity}`，只写和默认不同的）。点不透明度和点大小不在这里，见 BI-P07 |
| BI-P05 | 一张图片套用到所有 section（同一张切片扫描图切出多个 section） | 是/否 | 否 | **只共享图片文件和它自己的尺寸；每个 section 的范围和覆盖统计各算各的**（旧实现里"应用到全部"把整条记录拷过去，范围也一起拷了，导致其余 section 的图片画到几千个单位之外，不显示又不报错） | 同上 | 同上：Builder 展开成每个 section 一条（`file` 相同，`range` 和 `align` 各自记），配方不加共享键；图片只处理一次（按文件身份缓存） |
| BI-P06 | 每个 section 调整初始朝向 | `rotation_degrees`、`flip_x`、`flip_y`（按 section 名；点和图一起转，正值在屏幕上逆时针，绕 section 外框中心）。旧版的"只转点、图不动"和点的 `scale` 没有单独的键（旧界面没有点缩放的控件）：图和点的相对位置用 BI-P04 的旋转调，`open-questions.md` Q-014 第 2、3 条 | 不变换 | section 名必须是已知 section，名字唯一、非空；`rotation_degrees` 是有限的数 | 清单 `spatial.sections[].presets`（`rotation_degrees`、`flip_x`、`flip_y`） | `d.spatial.transform[section]` |
| BI-P07 | 每个 section 的点外观 | `point_opacity`（0.1–1）、`point_size`（1–20，单位同页面的点大小） | 不设（用 Viewer 的默认；旧 Builder 界面的初值是 0.85 和 4，新版没写就没有预设） | 范围内的有限数 | 清单 `spatial.sections[].presets` 的 `point_size`、`point_opacity` | `d.spatial.point[section]` |
| BI-P08 | 圈定感兴趣区域（ROI），区域有自己的点外观、旋转和图片 | ROI 是 ROI 列（BI-P18）的**取值**；每个 section 的每个取值：`rotation_degrees`、`point_opacity`（0.1–1）、`point_size`（1–20）；图属于某个取值用 BI-P03 的 `region` | 无 | 点大小 1–20，不透明度 0.1–1，旋转有限；取值要在 ROI 列里 | 清单 `spatial.sections[].presets.rois`、`images[].roi`（由该取值的细胞外框算出） | `d.spatial.roi[section][取值]` |
| BI-P18 | 声明哪一列是 Sample、哪一列是 ROI（Viewer 的 Sample、ROI 选择只认这两个声明） | 元数据里的分类列 | 按旧 Viewer 的猜法：Sample 取 `sample`、`sample_id`、`orig.ident`，ROI 取 `sample_roi`、`roi`、`roi_id`、`region_of_interest`（不分大小写，按顺序取第一个存在的、没被排除的）；没有就不声明 | 必须是保留的分类列 | 清单 `spatial.sample_column`、`spatial.roi_column` | `d.spatial.sample_column`、`d.spatial.roi_column` |
| BI-P09 | 打开 Spatial 页时多 section 的呈现 | `grid`（全部 section 网格）、`single`（一次一个） | `grid`；只有一个 section 时总是 `single` | 取值之一 | 作者预设 | ＊`d.appearance.display.spatial_layout` |
| BI-P10 | 决定是否使用 Trekker | 源里带有 Trekker 内容（`@misc$trekker`）时，用/不用 | 有且有效则用 | 内容校验见第 3 节 BI-P20 起 | 清单 `trekker` | `d.content.trekker`（见 2.10）；Trekker 的图片和对齐与 BI-P03、P04 相同，section 名固定为 `trekker` |

- **空间对齐的编辑**在浏览器里用 Viewer 的渲染模块完成，结果是上面这组参数；服务端只保存参数（规格第 6.11 节）。
- 对 Visium 等本身是"图像像素坐标"的数据，规格第 4.8 节要求写入器统一坐标系（x 向右、y 向下，单位是第 0 层图片像素）；用户不需要也不应该处理"y 取反"。
- 旧实现里图片有"外置文件"和"嵌入 CRB"两种存法：新格式只有一种（图片是 CNX 里的文件），这个选项取消（见第 4 节）。

### 2.7 轨迹

| 编号 | 能力 | 默认 | 校验 | 配方路径 |
|---|---|---|---|---|
| BI-T01 | 选保留源里哪些轨迹（方法 → 名字） | 全部**可选**轨迹。可选 = 方法受支持（目前只有 `monocle2`）且通过校验（见 BI-T10 起） | 不可选的不出现在可选列表，原因写明（"这个 Viewer 版本不支持"、"没有通过兼容性检查"） | ＊`d.trajectories.exclude` |
| BI-T02 | 选默认轨迹（方法 + 名字） | 保留列表里**第一个方法的第一条** | 必须在保留列表里，否则退回默认 | ＊`d.trajectories.default` |

### 2.8 免疫组库与 HLA

| 编号 | 能力 | 取值 | 默认 | 校验 | 配方路径 |
|---|---|---|---|---|---|
| BI-I01 | 选免疫组库的数据来源 | 源里识别出的候选来源：`unified_misc`（`@misc$immune_repertoire`）、`metadata`（元数据列里的 TCR/BCR 字段）、`legacy_bcr`（`@misc$bcr_data`）、`legacy_tcr`（`@misc$tcr_data`）、用户另外提供的附件 | **只有一个可用来源时自动用它；有多个且证据表明它们等价（互有重叠且没有分歧）时按优先级 `attachment` > `unified_misc` > `metadata` > `legacy_bcr`/`legacy_tcr` 自动选；`legacy_bcr` 与 `legacy_tcr` 同时存在视为互补，两个都用**；有多个但等价性没核实、或有分歧（同一克隆型两边不一致）时**不自动选，阻塞，要用户选一个**（BI-I02） | 所选来源必须就绪（BI-I03） | ＊`d.content.sources.immune_repertoire` |
| BI-I04 | 选 HLA–TCR motif 的数据来源 | 同上，且来源必须同时是完整免疫组库 | 同 BI-I01 的规则，但只在满足"能解析 TCR 片段"的来源里选 | 同上 | ＊`d.content.sources.hla_tcr_motifs` |
| BI-I05 | 选 Immune repertoire 页显示哪些子页 | `Clonal UMAP`（克隆型投影）、`Abundance`、`Diversity`、`Homeostasis`、`Isotype`、`Paired Scatter`、`Clone Sharing`、`Compare`、`SizeDist`；后两项（Compare、SizeDist）需要至少 2 个样本，其余 1 个样本即可 | 全部子页（实际显示 = 所选 ∩ 该数据集样本数支持的；交集为空时显示全部支持的） | 必须是已知子页 id | ＊`d.appearance.immune_tabs` |
| BI-I06 | 使用 HLA 分型 | 源里带有有效 HLA 分型（`@misc$hla_typing`）时，用/不用 | 有且有效则用 | 见 BI-I20 起 | `d.content.hla`（见 2.10） |

### 2.9 已有的 marker 基因表导入

适用于用户手里有现成的差异表达/marker 结果（csv、tsv、xlsx），要让 Marker genes 页显示它们，而不是重新算。

| 编号 | 能力 | 规则 |
|---|---|---|
| BI-K01 | 添加一组来源 | 文件格式见 BI-F22；每个文件（xlsx 里每个工作表）成为一个**来源**，带行数和列名；读不了的来源标明原因 |
| BI-K02 | 给导入起方法名 | 非空，不与该数据集已有的 marker 方法重名 |
| BI-K03 | 选这批表对应哪个分组 | 必须是该数据集的分组变量之一 |
| BI-K04 | 把每个来源对应到 level | 两种映射：**单一**（整个来源属于一个 level：从文件名或工作表名里按"去掉非字母数字、不分大小写"的键去匹配已知 level，恰好一个精确匹配、或恰好一个被包含的 level 时自动推断，否则要用户选；自动推断出来的映射需要用户**确认**一次才算就绪）；**多个**（来源里有一列写着 level，该列非空、全部取值都是已知 level，自动就绪；若来源里已有一列与分组变量同名，直接当作这一列）。取到的 level 以分组变量的 level 为准 |
| BI-K05 | 看覆盖情况 | 已知 level 里没有任何导入行的，**提醒**"No imported rows for: …"，不阻塞 |
| 校验 | 同一方法内：每个来源都就绪；单一映射的来源不能两个指向同一 level；所有来源的列名集合必须一致（因为合成一张表） | 见第 3 节 BI-K 域 |
| 影响产物 | 合成一张表放进 `tables/`（`kind = marker_genes`，`key` = 方法名 + 分组名），Marker genes 页因此可见（即使源里没有 marker） | |
| 配方路径 | ＊`d.analyses.markers = {mode:"import", method, group, sources:[{file, sheet, mapping, level \| column}]}`（规格 6.5 里 `markers.mode` 只举了 `none`，其余取值和字段由本文定义，见规格缺口） | |

### 2.10 源里自带的专科内容的处置

`ingest` 从源里取出**全部**专科内容（规格第 6.6 节）。对每一类，用户可以决定"用不用"。类别 id：`marker_genes`、`most_expressed_genes`、`mean_expression`、`enriched_pathways`、`trajectory`、`gene_lists`、`extra_material`、`immune_repertoire`、`hla`、`spatial`、`trekker`（另有 `hla_tcr_motifs`，依附于免疫）。

| 处置 | 含义 |
|---|---|
| `preserved` | 用源里的，原样（默认，内容存在且有效时） |
| `generated` | 由本次分析生成（BI-A 域），页面因此可见 |
| `converted` | 从源里的另一种形式转换而来（如元数据里的 TCR 字段转成免疫组库） |
| `attached` | 用户另外导入的（BI-K、BI-X） |
| `filtered` | 源里有，但用户选择不要（不写进产物） |
| `stored_only` | 写进产物，但不显示对应页面 |
| `rejected` | 源里有但无效，**不能用**（只读状态，不是用户选项） |

- **默认**：内容存在且有效 → `preserved`（免疫是 `preserved` 或 `converted`，由来源决定）；本次分析会生成同类内容 → `generated`；有导入 → `attached`；内容不存在 → 不适用，页面不出现。
- 内容存在但**无效**时，数据集有一条阻塞问题；用户的出路是选 `filtered` 或 `stored_only`（或修好源再重新读入）。
- 页面可见性不由本文决定：**由写入器按内容算一次**写进清单 `pages`（规格第 4.10 节）。固定可见页：`data_info`、`projection`、`linked_views`、`groups`、`gene_expression`、`gene_id_conversion`、`color_management`、`about`；条件可见页：`marker_genes`、`most_expressed_genes`、`enriched_pathways`、`extra_material`、`immune_repertoire`、`trajectory`、`spatial`、`trekker`、`hla_tcr_motifs`。**一个条件页可见，当且仅当有一项内容状态有效、处置是 `preserved`/`generated`/`converted`/`attached`、并声明了这个页面。**
- 配方路径：＊`d.content.dispositions = {<内容 id>: 处置}`（只记用户改过的）。

### 2.11 附加材料（表）

| 编号 | 能力 | 规则 |
|---|---|---|
| BI-X01 | 把表格文件作为附加材料放进数据集 | 格式见 BI-F20。每张表（Excel 每个工作表）一条记录：显示名（默认：文本文件用文件名去扩展名，Excel 用"工作簿名 · 工作表名"；与已有表重名时加数字后缀 ` 2`、` 3`…）、工作簿名、工作表名。**只在加入构建时才读取表的内容** |
| BI-X02 | 选用其中哪些表 | 至少选中一张才读；选中的表全部为空表是错误 |
| 影响产物 | 写进 `tables/`（`kind = extra_table`），Extra material 页因此可见；显示名只是展示用的元数据 |
| 配方路径 | `d.attachments.tables = [{file:{path, identity}, sheet, name}]` |

### 2.12 外观与作者预设（影响 Viewer 打开时的样子）

这些都是**作者预设**，只影响默认显示，用户在 Viewer 里仍可以改（规格第 4.5 节 `defaults`）。

| 编号 | 能力 | 取值与范围 | 默认 | 配方路径 |
|---|---|---|---|---|
| BI-L01 | 投影页点的大小 | 1–20 | 4 | ＊`d.appearance.point_size` |
| BI-L02 | 投影页点的不透明度 | 0.1–1 | 1 | ＊`d.appearance.point_opacity` |
| BI-L03 | 投影页默认显示的细胞比例 | 10–100（%） | `min(100, max(20, ceil(100 × 1000 / 细胞数)))`，即至少显示约 1000 个细胞；细胞数未知时 20 | ＊`d.appearance.percentage_cells`（新 Viewer 是否仍按比例抽样显示见规格缺口 G-10） |
| BI-L04 | 空间页默认显示的细胞比例 | 同上范围 | 100 | ＊`d.spatial.percentage_cells` |
| BI-L05 | 各页的显示默认 | 见下表 | 见下表 | ＊`d.appearance.display` |
| BI-L06 | 免疫子页的选择 | 见 BI-I05 | | ＊`d.appearance.immune_tabs` |

**BI-L05 显示默认**（`builderViewerDisplayDefaults`；取值与范围是校验规则，范围外或类型不对整个设置被拒绝，不做部分接受）：

| 键 | 取值 | 默认 |
|---|---|---|
| `group_labels`、`draw_border`、`keep_square` | 逻辑 | FALSE |
| `label_size` | 8–24 | 11 |
| `font_family` | `system-ui`、`Arial`、`Georgia` | `system-ui` |
| `color_clip` | 0、0.01、0.02、0.05 | 0.01 |
| `gene_palette` | `cerebro_orange`、`blues`、`greens`、`viridis` | `cerebro_orange` |
| `gene_panel_mode` | `shared`、`distinct` | `shared` |
| `gene_panel_palette` | `default`、`soft` | `default` |
| `projection_group_labels`、`projection_draw_border`、`projection_keep_square` | 逻辑 | FALSE |
| `gene_draw_border`、`gene_keep_square` | 逻辑 | FALSE |
| `gene_plotting_order` | `Input order`、`Highest expression on top` | `Highest expression on top` |
| `gene_show_trend_line` | 逻辑 | TRUE |
| `gene_trend_line_width` | 1–10 | 2 |
| `spatial_group_labels`、`spatial_draw_border`、`spatial_keep_square`、`spatial_region_outlines` | 逻辑 | FALSE |
| `spatial_picture_outline` | 逻辑（深色图片上给点加浅色描边） | TRUE |
| `spatial_layout` | `single`、`grid` | `grid` |
| `trajectory_group_labels`、`trajectory_keep_square` | 逻辑 | FALSE |
| `trajectory_draw_border` | 逻辑 | TRUE |
| `trajectory_density_opacity` | 0–1 | 0.6 |
| `trajectory_show_trend_line` | 逻辑 | TRUE |
| `trajectory_trend_line_width` | 1–10 | 2 |
| `ir_group_labels`、`ir_draw_border`、`ir_keep_square` | 逻辑 | FALSE |
| `ir_scatter_point_size` | 0.1–6 | 1 |
| `ir_scatter_opacity` | 0.1–1 | 0.8 |
| `hla_legend_mode` | `auto`、`always`、`never` | `auto` |
| `hla_node_scale` | 0.3–2.5 | 1 |

规格第 4.5 节 `defaults` 目前只列出"默认投影、默认着色列、点大小、透明度、各列颜色的覆盖"，上表其余项（显示默认、免疫子页、轨迹默认、细胞比例）是否进清单见规格缺口 G-09。

### 2.13 提醒的确认

- **BI-N01 确认一条提醒**：用户点"知道了"，把该提醒的编号记进 `d.acknowledged`。编号对应的事实变了（例如物种由识别不出变成识别出，又变回去），它重新出现。配方路径：`d.acknowledged`。

---

## 3. 检查与问题清单

问题列表是**持续校验**的结果（规格第 6.11 节）：每次编辑后重算，每条有稳定编号、级别、指向的数据集与字段。下表的"旧来源"列出旧实现里对应的检查（用函数名或旧诊断码），"处置"说明新设计里怎么办。**阻塞**条目只要存在，"构建"就不可用；**提醒**可由用户确认（BI-N01）。

### 3.1 源与读入（S）

| 编号 | 触发 | 级别 | 指向字段 | 旧来源 | 处置 |
|---|---|---|---|---|---|
| BI-S01 | 文件格式不认识（BI-F02） | 阻塞 | `source` | `builder_sniff_format` / `builder_match_format` | 阻塞，附转换办法 |
| BI-S02 | 文件不存在、是目录、不可读 | 阻塞 | `source.path` | `builder_validate_source_file` | 阻塞 |
| BI-S03 | 文件为空（0 字节）或被截断 | 阻塞 | `source.path` | 同上；读取错误里的 "error reading from connection" | 阻塞；说明可能是上传或拷贝没完成 |
| BI-S04 | 读这个格式需要的包没装（`qs2`、`rhdf5`、`arrow`、`readxl`） | 阻塞 | `source` | `builder_require_reader` | 阻塞，说出包名与安装办法 |
| BI-S05 | 文件里不是单个 Seurat/SingleCellExperiment 对象（对象列表、其他类型） | 阻塞 | `source` | 读入错误 | 阻塞（BI-F03） |
| BI-S06 | 源文件自读入后变了（身份对不上） | 提醒（不进构建，状态"需要重新读入"） | `source.identity` | 无（旧实现把对象载入内存，没有这个问题） | 新增；规格决定 18 |
| BI-S07 | 源文件找不到（Project 移动后） | 阻塞 | `source.path` | 无 | 新增；用户重新指向（BI-F16） |
| BI-S08 | 数据集名为空，或与另一个数据集同名（忽略大小写和首尾空格） | 阻塞 | `name` | `builder_dataset_name_problem`、`invalid_dataset_name`、`duplicate_dataset_id` | 合并成一条：名字问题 |
| BI-S09 | 数据集个数为 0 | 阻塞 | `datasets` | 旧 `builder_collect_checks` 的"没有数据集" | 阻塞 |
| BI-S10 | 一个文件读入后细胞数为 0 | 阻塞 | `source` | 旧：`inspect` 时的 `ncol == 0` | 阻塞 |
| BI-S11 | 数据集的某一步读失败或被停止（任务出错、被取消） | 阻塞 | `source` | 旧：读入出错时数据集卡片上的错误 | 新增（FP-08）；由 Builder 按队列的状态加入问题列表，不是 `eng_issues()` 的输出；说明是任务的原话；重试或取消后消失 |

### 3.2 核心（C）

| 编号 | 触发 | 级别 | 指向字段 | 旧来源 | 处置 |
|---|---|---|---|---|---|
| BI-C01 | 细胞名缺失、含空值、重复 | 阻塞 | 细胞身份 | 旧：核心条目 `dataset_identity` | 阻塞（规格第 6.6 节：多个数据集间不要求细胞名唯一，只在一个数据集内） |
| BI-C02 | 没有可用表达矩阵（assay/layer 都没有） | 阻塞 | `expression` | 旧核心条目 `expression`；`missing_core_selection` | 阻塞 |
| BI-C03 | 所选 assay 已不存在于源里 | 阻塞 | `expression.assay` | 旧 `missing_core_selection` | 只在源改变后才会发生；编辑时不可能选错 |
| BI-C04 | 所选 layer 不在候选里（BI-E02） | 阻塞 | `expression.layer` | 旧 `missing_layer` | 阻塞 |
| BI-C05 | 表达矩阵不是有限数值（含 NaN/Inf）、特征名重复或为空 | 阻塞 | `expression` | 旧：导出时的矩阵检查 | 阻塞；重复基因名的处理规则由 B-xx/E-xx 定，见规格缺口 G-12 |
| BI-C06 | 物种未识别（BI-E03），且勾选了依赖物种的分析 | 阻塞 | `organism` | 旧：分析准备度 `needs_organism` | 阻塞，仅当依赖项被勾选 |
| BI-C07 | 物种未识别，没有勾选依赖项 | 提醒 | `organism` | 无 | 新增（规格第 6.11 节：识别不出不阻塞） |
| BI-C08 | 有名为 `cell_barcode` 的元数据列 | **删除** | — | `builder_reserved_metadata`（`cell_barcode_source`） | 新格式里细胞名独立存放，不占列名 |
| BI-C09 | UMI 或基因数列候选存在但用户没选（BI-E04） | 提醒 | `meta.roles` | 旧 `missing_qc_selection` | 旧版是阻塞；新版只是少了质控图的输入，降级成提醒——**这是个改变**，见规格缺口 G-11 |

### 3.3 元数据与分组（M）

| 编号 | 触发 | 级别 | 旧来源 | 处置 |
|---|---|---|---|---|
| BI-M03 | 没有选任何分组变量 | 阻塞 | 旧核心条目 `groups` | 阻塞 |
| BI-M05 | 被引用的列被排除（分组、默认着色、细胞周期、质控列） | 阻塞 | 旧 `.builder_metadata_required_columns` 与 `unsupported_required`、`invalid_included_groups` | 新设计里配方只记"排除"和"选中"两份清单，冲突在编辑时就拒绝；留作兜底的阻塞（比如源变了） |
| BI-M06 | 列重命名后重名或为空 | 阻塞 | 无 | 新增 |
| BI-M07 | 候选分组为空（没有任何列满足 BI-M01 的条件） | 阻塞 | 旧 `missing_core_selection` | 阻塞；说明这个数据集不能做分组，给出原因汇总 |
| BI-M11 | 分组列里有 level 个数 > 100 的列被用户强行选中 | **删除** | — | 候选条件已限制，用户选不出来 |
| BI-M12 | 元数据列不能写成 CNX（列表列、数据框列） | 说明（自动排除，不是问题） | `unsupported_metadata` | 说明；只有被依赖时才升级成 BI-M05 |
| BI-M13 | 颜色值不合法 | 阻塞（编辑时拒绝，不会进配方） | `builder_normalize_color_overrides` | 编辑时拒绝 |
| BI-M15 | 一列 level 的顺序与这一列的 level 对不上（列不在文件里、不是分类列、level 超过 256 个、缺 level 或多出 level） | 阻塞（被排除的列不查） | 无 | 新增（B-11） |
| BI-M14 | 自带分组颜色不完整或有非法值 | 说明（该分组改用所选色板） | `builder_profile_group_colors` | 说明 |

### 3.4 投影（J）

| 编号 | 触发 | 级别 | 旧来源 | 处置 |
|---|---|---|---|---|
| BI-J04 | 只剩一个 PCA 投影（作后备） | 提醒 | 旧：`builder_recommend_projections` 的 fallback | 提醒 |
| BI-J05 | 没有任何可用投影 | 提醒（数据集不带投影；Projection 页不出现） | 旧核心条目 `projection` 是**阻塞** | **改变**：见规格缺口 G-13（是否允许没有投影的数据集） |
| BI-J06 | 默认投影不在保留的投影里（用户把默认投影排除了） | 阻塞（编辑时由控件避免，兜底） | `invalid_default_projection`、`invalid_initial_projection(s)` | 状态一致性由构造保证；兜底保留 |
| BI-J07 | 某投影坐标含非有限值 | 说明（该投影不可选，原因写明） | 旧"不是完整的二维 Viewer 投影" | 说明 |

### 3.5 空间与 Trekker（P）

| 编号 | 触发 | 级别 | 旧来源 | 处置 |
|---|---|---|---|---|
| BI-P02 | section 无效（坐标含非有限值、细胞名与数据集无交集、同一 section 内细胞名重复等） | 阻塞（该 section 不可用；用户可选 BI-P01 的"不要空间内容"） | 旧诊断码：`non_finite_coordinates`、`no_canonical_barcode_overlap`、`duplicate_barcodes`、`missing_coordinates`、`empty_section` 等（`spatial_section_diagnostics`） | 阻塞 |
| BI-P11 | 细胞坐标落在图片范围之外（对齐后） | 阻塞 | `spatial_alignment_outside` | 阻塞，说明哪个 section、多少细胞 |
| BI-P12 | 同一 section 内图片标签重名、为空 | 阻塞 | `duplicate_spatial_image_label` | 阻塞 |
| BI-P13 | 图片读不了（BI-X03 的各类原因） | 阻塞 | `invalid_external_spatial_image` 等 | 阻塞；旧版对"文件内容与记录的 md5 不符"也报错：新设计用身份核对取代（BI-S06） |
| BI-P14 | 对齐参数非法（缩放 ≤ 0，不透明度越界，点大小或点不透明度越界，数值非有限；源自带图的条目带 `range`；`units` 缺 `per_pixel`；用外框的 `range` 而点的外框宽或高为 0） | 阻塞（编辑时拒绝，兜底） | `builder_spatial_alignment_validation` | 编辑时拒绝 |
| BI-P15 | 变换/ROI/点外观/图片指向不存在的 section，或 section 重名；`sample_column`、`roi_column`、`region` 指向不存在、已排除或不是分类的列或取值 | 阻塞 | `.spx_coordinate_transform_spec_normalize` 错误 | 编辑时拒绝（需要暂存清单才能判断的，在问题列表里） |
| BI-P16 | 外置图片或 ROI 设置要求"必须在 App 里打开" | **删除** | `external_images_require_app`、`spatial_roi_settings_require_app` | 新格式没有"外置图片"概念，全部是 CNX 里的文件 |
| BI-P17 | 图片过大（长边 > 8,192）被写入器缩小 | 说明（写入器行为，记进构建报告） | 旧：图片字节/像素上限选项 | 说明；不再有"超限拒绝"（规格第 4.8 节） |
| BI-P20 | Trekker 内容缺必要部分（坐标、图、细胞对应）、条形码在数据集外 | 阻塞（处置可改为 `filtered`/`stored_only`） | 旧 Trekker 诊断（`missing_required_columns`、`barcodes_outside_dataset`、……） | 阻塞 |

### 3.6 免疫与 HLA（I）

| 编号 | 触发 | 级别 | 旧来源 | 处置 |
|---|---|---|---|---|
| BI-I02 | 免疫组库有多个候选来源，等价性没核实或有分歧 | 阻塞（用户必须选来源，BI-I01） | 旧：`immune_sources` 的 `divergent`/`unverified_equivalence` 状态 | 阻塞 |
| BI-I03 | 所选来源无效（缺必需列、条形码在数据集外、无任何有效克隆型） | 阻塞（可改为 `filtered`/`stored_only`） | 旧诊断：`missing_required_columns`、`barcodes_outside_dataset`、`no_valid_*` | 阻塞 |
| BI-I20 | HLA 分型缺必需列、条形码在数据集外，或没有任何有效等位基因（`no_valid_alleles`） | 阻塞（可改为 `filtered`/`stored_only`） | 旧 HLA 诊断 | 阻塞 |
| BI-I21 | 样本数不足（<2）使 Compare/SizeDist 子页不可用 | 说明（子页自动不显示） | 旧 `immune_repertoire_tabs` 的 `min_samples` | 说明 |
| BI-I22 | 一部分细胞没有 TCR/BCR 信息 | 说明（只在 Immune repertoire 页上标明覆盖率） | 无 | 新增，数字由 `pages` 之外的 `build.json` 里的统计给 |

### 3.7 轨迹与表内容（T）

| 编号 | 触发 | 级别 | 旧来源 | 处置 |
|---|---|---|---|---|
| BI-T10 | 轨迹方法不受支持（不是 `monocle2`） | 说明（不进可选列表） | `builder_trajectory_options` | 说明 |
| BI-T11 | 轨迹未通过校验（细胞对不上、缺坐标等） | 说明（不进可选列表，写明原因） | `trajectory` 校验 | 说明；若是用户唯一想要的则用 `stored_only` |
| BI-T12 | 表内容（marker 基因、最高表达、通路、基因列表、附加表）格式不合要求 | 阻塞（可改为 `filtered`/`stored_only`） | 旧：各内容的 `status = blocking` | 阻塞 |

### 3.8 分析（A）

| 编号 | 触发 | 级别 | 旧来源 | 处置 |
|---|---|---|---|---|
| BI-A10 | 勾选的分析依赖项不满足（物种、counts layer、先选 marker） | 阻塞（编辑时由控件避免：说明原因，不让勾） | 旧：分析的 `ready`/`reason` | 编辑时不可勾；兜底阻塞 |
| BI-A11 | 分析失败（例如 Enrichr 网络错误），且用户勾了“分析必须成功”（`analyses.must_succeed`） | 阻塞，错误全文可看；用户可重试或取消勾选 | 旧：构建时失败 | **改变**：分析在数据集页面上就开始算，失败即时可见；没勾“必须成功”时见 BI-A13 |
| BI-A13 | 分析失败或被取消，用户没有要求必须成功 | 警告，错误全文可看；用户可重试或取消勾选；构建不等它，产物里没有它，构建报告记一笔 | 无（旧 Builder 构建时一个分析失败整个构建失败） | 新增 |
| BI-A12 | 同一类内容既选"保留源里的"又选"生成" | **删除**（配方里一类内容只有一个处置，不可能冲突） | `analysis_disposition_conflict` | 删除 |

### 3.9 已有 marker 导入（K）

旧诊断码原样映射到新编号，**文本由 B 组决定**；能力是下面这些条件各自能被指出。

| 编号 | 旧诊断码 | 级别 |
|---|---|---|
| BI-K10 | `empty_table`（表为空） | 阻塞（该来源不可用） |
| BI-K11 | `too_many_rows`（> 1,000,000 行）、`file_too_large`（> 100 MiB） | 阻塞（该来源不可用） |
| BI-K12 | `unreadable_table`、`unreadable_workbook`、`unreadable_sheet`、`unsupported_format`、`readxl_missing` | 阻塞（该来源不可用） |
| BI-K13 | `missing_cluster`（来源没映射到 level）、`unknown_cluster`（level 不在分组里）、`unresolved_sources` | 阻塞 |
| BI-K14 | `missing_cluster_column`（多 level 来源缺 level 列）、`mismatched_columns`（来源列名集合不一致） | 阻塞 |
| BI-K15 | `missing_method`、`duplicate_method`（方法名为空/重名） | 阻塞 |
| BI-K16 | `missing_group`（没选分组变量或不在数据集的分组里） | 阻塞 |
| BI-K17 | `missing_sources`（方法下没有来源） | 阻塞 |
| BI-K18 | `duplicate_cluster_assignment`（两个来源映射到同一 level） | 阻塞 |
| BI-K19 | 警告 "No imported rows for: …"（分组里有 level 在导入里没有行） | 提醒 |

### 3.10 附加表与图片（X）

| 编号 | 触发 | 级别 | 旧来源 | 处置 |
|---|---|---|---|---|
| BI-X03 | 图片不可用：格式不是 PNG/JPEG、扩展名与内容不符、被截断、不能解码、尺寸超出解码上限 | 阻塞 | `builder_validate_image`、`builder_image_info`；TIFF/OME-TIFF 被明确拒绝 | 阻塞，TIFF 的提示附转换办法（2026-12-13 起 TIFF 类不再被拒绝，改走 `tiled` 图片，见 `images-viv.md`；这一条只管 PNG、JPEG 的问题，TIFF 的错误码见 VIV-1001 至 1021） |
| BI-X04 | 表文件不可读（空表、未闭合引号、不支持的格式、没装 `readxl`） | 阻塞（该表不可用） | `builder_read_table` 的各错误 | 阻塞 |
| BI-X05 | 表重名（同一数据集内显示名） | 阻塞 → 改为自动加后缀（见 BI-X01），不再是问题 | 旧：`.builder_unique_table_name` | 自动处理，不作问题 |

**BI-X03 的原因文案（B-13e，2026-12-14；`R/bapp_images_check.R` 的 `bapp_picture_text()`）**：问题的 `fact` 是下面的原因码，`message` 是 `Picture '<标签>' of section '<section>': <文案>`，同一句文案也在 `bld_state.datasets[].pictures[].error` 里。文案由文件名、原因和细节拼成（不含目录），格式固定为 `<文件名> <原因>: <细节>. <怎么办>`。

| 原因码 | 原因（文案里的短语） | 怎么办 | 在哪里发现 |
|---|---|---|---|
| `missing` | is not there | 重新选，或把文件放回去 | 主进程（看文件身份） |
| `unsupported` | is not a picture file the Builder uses (PNG, JPEG or TIFF)；选了文件夹时细节是 it is a folder | 存成 PNG、JPEG，或选 TIFF | 主进程（看扩展名，两端空格忽略，大小写不分） |
| `mismatch` | is not the kind of file its name says（`its name says PNG and its content is JPEG`，或 `its first bytes are not those of a PNG, JPEG or TIFF picture`） | 按名字里的格式再存一次，或改名 | 主进程（头几个字节） |
| `truncated` | is cut short（空文件、头不全、没有结束标记、最后一个块超出文件） | 重新拷贝或导出 | 主进程：头不全，或结束标记不在最后 64 KB 且那 64 KB 已是头之后的全部；其余由工作进程读全文件 |
| `undecodable` | cannot be decoded（PNG 头或调色板的 CRC 不对、像素数据头不是 zlib、没有像素数据、解码库报错；TIFF 是描述函数 `img_tiff_info()` 的原话） | 重新导出，或存成 PNG/JPEG | 工作进程（块结构；不超过 32 兆像素的 PNG、JPEG 完整解码一次） |
| `too_large` | is larger than the Builder decodes（`it has W x H pixels and the Builder decodes at most N`） | 缩小，或存成 TIFF | 主进程；上限是选项 `cerebro.builder.image_max_pixels`，默认不限（与基线一样） |
| `unreadable` | cannot be opened（权限等；检查用的进程自己结束了也是这一条） | 看细节 | 主进程或工作进程 |

超过 32 兆像素的 PNG、JPEG 不做完整解码（只看块结构或结束标记）：与基线一致，是为了检查本身不占几个 GB 内存；写入器要缩小它时才会真正解码，那时的错误是装配步骤的错误。JPEG 的 EXIF 方向不改宽高（`pictures[].width`、`height` 是文件里的像素数，与写入器记进清单的一致；基线对方向 5 至 8 会对调，新设计不对调，见 `todo.md` B-13e 备注）。

**问题数合计**：本节共 **66** 条（含"删除"和"说明"类），其中阻塞或提醒进问题列表的约 **50** 条；其余是"说明"（在字段旁写明）和"删除"（新设计里不存在）。

---

## 4. 不要的项（旧 Builder 里有、新设计不保留）

每条给出旧位置、去掉的理由，并说明引用了哪一条规格决定。**不要**不等于"悄悄丢"：下面每条都对应用户可见的行为变化，需要写进发行说明。

| # | 旧功能 | 理由 |
|---|---|---|
| 1 | "保留元数据列"开关与"敏感列"标记（`include`、`attention`、`sensitive` 的推荐逻辑） | 旧代码里推荐函数的最后一个代码块把所有原子列一律设为保留，开关实际无效。新设计就是"全保留，用户可排除"（BI-M04） |
| 2 | `expression_backend`（`embedded`/`h5`）、256 MB 阈值、"数据库式"选择 | CNX 只有一种表达存法（规格第 4.3 节） |
| 3 | `spatial_image_storage`（外置/嵌入） | CNX 里图片就是文件（规格第 4.8 节）；BI-P16 同删 |
| 4 | `.qs` 格式 | `qs` 包已退出 CRAN，只有 `qs2`（BI-F07）；旧文件用户自己转 |
| 5 | h5ad ≥ 1 GiB 的"只读元数据"档、流式的四项前提条件、超大阻塞 | 新架构读入就是 `probe` + `ingest`（BI-F08） |
| 6 | `nomenclature`（基因命名规范字段）及 `invalid_nomenclature` | 在 Viewer 里没有使用 |
| 7 | `snapshot`、`closure_bytes`（把源对象打包进 Project 的机制） | 规格第 6.8 节：不转 Seurat、不快照；Project 只存配方和缓存 |
| 8 | Review（审阅）阶段、`check` 标记、各阶段的"可前进"闸门 | 规格第 6.11 节：单一工作区，无闸门 |
| 9 | Project 的"检查身份"（`check_identity`，比较"已审阅的状态"与"当前状态"） | 同上；新设计的问题列表是实时的，无"过期"概念 |
| 10 | 旧别名 `groups`/`reductions` 与 `included_groups`/`included_projections`，schema 升级代码，`artifact_ready` 载入状态 | 不兼容旧 Project（规格第 3.2 节、不兼容规则） |
| 11 | `NN-name-id.crb` 的文件命名 | 输出是 `<name>.cnx/`，目录名由用户定 |
| 12 | 图片字节/像素上限选项（`cerebro.builder.image_max_bytes` 等） | 规格第 4.8 节：写入器按长边缩放，不再拒绝 |
| 13 | 预览抽样（1000 个/5000 个细胞）用于旧预览 | 新 Viewer 不再有这种预览；Builder 里的预览是真 Viewer（B-xx）；抽样阈值若仍需要见规格缺口 G-10 |
| 14 | `suggested_dir`（上次输出目录的推荐值） | 与 BI-F10 到 F12 一起由 B 组决定；不是输入能力 |
| 15 | 状态一致性错误码（`invalid_included_groups`、`invalid_included_projections`、`invalid_default_group`、`invalid_default_projection`、`invalid_initial_projection(s)`） | 配方只记"排除"和"默认"，冲突在编辑时拒绝；留一条兜底（BI-J06、BI-M05） |
| 16 | `builder_reserved_metadata`（`cell_barcode` 列名占用） | BI-C08 |
| 17 | `external_images_require_app`、`spatial_roi_settings_require_app` | BI-P16 |
| 18 | `analysis_disposition_conflict` | BI-A12 |
| 19 | 示例数据中"不随包发布者下载到哪里"的多套路径 | 统一进用户缓存目录（规格第 6.13 节） |

---

## 5. 默认值的核对方式（每个样例数据集）

默认值规则（第 2 节）要能**不运行旧 Builder** 就核对：写成一个纯函数 `eng_default_recipe(staging_manifest)`（由 E 组实现），输入是暂存清单，输出是配方；单元测试把它与 `tests/reference/defaults/<数据集>.json` 比较，后者由 S-07 选定的数据集用**官方 reader 读出的真实对象**生成（反馈：Builder 输入必须是真实对象），再用人眼核对一遍后入库。

下表是**待填**的核对表，列对应 BI-D01、E01–E04、M01–M02、M08–M09、J01–J02、L03（数据集规格在 S-07 的 `datasets.md` 里确认，此处不填数字）：

| 数据集 | 名字 | assay / layer | 物种 | UMI 列 / 基因数列 | 分组（选中 → 主分组） | 投影（保留 → 默认） | 细胞周期列 | 色板 | 投影页细胞比例 | 空间 section 数 | 专科内容 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1m | | | | | | | | | | | |
| ren | | | | | | | | | | | |
| tcell | | | | | | | | | | | |
| allen | | | | | | | | | | | |
| cosmx | | | | | | | | | | | |
| eae | | | | | | | | | | | |
| ms | | | | | | | | | | | |
| xenium-prime | | | | | | | | | | | |
| visium-dlpfc | | | | | | | | | | | |
| visium-mouse_brain | | | | | | | | | | | |
| visium-breast | | | | | | | | | | | |
| visium-prostate | | | | | | | | | | | |

核对规则：

1. 表里每个数字由测试从参考文件读出，不手抄；文档里只留表头。
2. 默认值有变动（比如把 BI-C09 改为提醒）时，**先改本文，再改测试**，在同一提交里。
3. 测试覆盖"边界"数据集：无投影（BI-J05）、只有 PCA（BI-J04）、没识别出物种（BI-C07）、有多个免疫来源（BI-I02）、有 Visium 图（BI-P03）、v5 分层 layer（BI-E02）。这些是**构造出来的小对象**，不依赖大数据，可进单元测试；12 个样例数据集用于 E2E 与性能。

---

## 6. 规格缺口（本文发现、规格第 6.5 节配方里没有或不明确的）

编号 G-xx。每条写明本文如何暂行处理、需要谁定。**不自行改规格**（规格第 14 节"改判"规则）；这些是规格里**缺项**，不是推翻决定，由主会话在 S-19 合并后决定是否补进规格第 6.5 节。

| 编号 | 缺什么 | 暂行写法（上文用＊标出） |
|---|---|---|
| G-01 | 调色板、各 level 颜色覆盖、重命名列、细胞周期列在配方里的路径。规格第 6.5 节只有 `meta.{groups,main_group,exclude,roles}` | `d.meta.palette`、`d.meta.colors`、`d.meta.rename`、`d.meta.cell_cycle` |
| G-02 | 投影的"保留/默认/初始显示"。规格只有 `projections.exclude/default` | 加 `d.projections.initial` |
| G-03 | 轨迹的保留与默认 | `d.trajectories.{exclude,default}` |
| G-04 | 专科内容的来源选择与处置（`preserved`/`generated`/`converted`/`attached`/`filtered`/`stored_only`）、免疫/HLA 的来源选择 | `d.content.dispositions`、`d.content.sources.*` |
| G-05 | `analyses.markers` 除 `none` 之外的取值（`compute`、`import`）与导入的字段 | 见 BI-K 表 |
| G-06 | `analyses.pathways`、`analyses.percent_mt_ribo`、`analyses.most_expressed` 的字段名 | 暂用这三个名字 |
| G-07 | 空间：`{}` 占位。需要 section 子集、图片（文件/标签/范围方式/对齐）、变换、点外观、ROI、显示比例 | **已定（B-13a，2026-12-13，待所有者确认）**：`d.spatial.{sections, sample_column, roi_column, images, transform, point, roi}`，各键的形状在规格 6.5.1 和 `recipe.schema.json`；`percentage_cells` 取消（规格 4.14） |
| G-08 | `attachments.tables`、`attachments.images` 的条目形状 | `tables: [{file, sheet, name}]` |
| G-09 | `appearance` 里的字段与清单 `defaults` 的对应关系：显示默认（BI-L05）、免疫子页、点大小/透明度是否都进清单（**已定，规格 4.14：都进，`percentage_cells` 取消**） | `d.appearance.{point_size,point_opacity,percentage_cells,display,immune_tabs}` |
| G-10 | 新 Viewer 是否仍按"显示比例"抽样（旧 `overview_percentage_cells_to_show`） | 暂记，由 V 组定；若不抽样则 BI-L03、L04 删除 |
| G-11 | 缺质控列是阻塞还是提醒（BI-C09 旧为阻塞） | 暂定提醒；`meta.roles` 里 nUMI/nGene 放哪 |
| G-12 | 特征名重复、特征名为空、Ensembl 版本后缀等的处理（旧实现靠源对象自己保证唯一） | 暂不规定，E 组定 |
| G-13 | 无投影的数据集是否允许（旧为阻塞） | BI-J05 暂记提醒 |
| G-14 | `source.kind` 的取值与字段：`file`、`upload`、`example`，`identity` 的形状 | 如 BI-F10 至 F12 |
| G-15 | 问题编号与 `acknowledged` 标记的方案：编号是否带参数（如 `BI-C07:<数据集>`）、提醒的"依据的事实"如何识别以便它重新出现 | 暂用裸编号；E 组定 |
| G-16 | `cell_barcode` 保留名是否取消（BI-C08） | 暂按取消 |
| G-17 | 读取范围限制（服务器路径浏览的根目录）是否进规格第 6.13 节"写出只发生在三处"那一类 | B-05 定 |
| G-18 | `meta.roles` 的取值范围：除了 nUMI、nGene，还有没有别的角色（如样本列、批次列） | 暂定只有这两个 |

---

## 7. 条目统计

- 能力条目：BI-F（格式与输入方式）约 14 条；BI-D/E/M/J/A/P/T/I/K/X/L/N 各域 约 81 条（B-13a 加了 BI-P18），合计 **约 95 条**。
- 检查与问题条目：**66 条**（第 3 节）。
- 不要的项：**19 条**（第 4 节）。
- 规格缺口：**18 条**（第 6 节）。

> 条目数是按表行数点的，不是凭印象；见提交说明。
