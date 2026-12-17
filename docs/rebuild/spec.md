# CerebroNexus 重构规格 v2：Builder 与 Viewer 统筹（全新设计，不背兼容）

- 日期 2026-12-11，第 4 次修订。文件名沿用 `viewer-rebuild-plan-v2.md`，范围是"数据格式、构建引擎、Builder（流程、状态、进程模型、Project 全部重写）、Viewer"。第 4 次修订推翻了上一版"Builder 界面不重写"的决定：优化 Builder 的流程本身是重写的目的之一。第 5 次修订（同日）：两个应用一起开发、一次发布，删除"Builder 晚一个版本"的退路；写明页面形态不是约束（第 3.3 节）。
- 本文自 S-02 起存放在仓库 `docs/rebuild/spec.md`，**以仓库里的副本为准**；改规格就改这一份（原件 `viewer-rebuild-plan-v2.md` 不再更新）。
- 配套文档：
  - 任务清单 `docs/rebuild/todo.md`（下称"TODO"）。本文定规则，TODO 定顺序和验收。
  - 审计报告 `viewer-architecture-audit.md`（不在仓库内，原件在 `C:\Users\wangx\Downloads\`；为什么要重写 Viewer 的证据）。
- 读者：负责实现的工程师或 AI。**本文是规范性文档**：写"必须""不得"的句子是约束，实现与本文冲突时，先改本文（在同一个合并请求里），再改代码。
- 前提：**不考虑对任何旧东西的兼容**。旧 `.crb`、旧 Viewer Pack、H5 sidecar、已保存的视图和分享链接、旧选项名、旧消息协议、旧测试，一概不读、不认、不迁就。旧 `inst/builder/` 的 Project、快照、计划格式同样不读。旧实现只有三个用途：功能清单的来源、数值正确性的参考、性能基线。
- 证据状态：本文基于只读调查写成，没有写过任何代码。唯一做过的实验是 httpuv 范围请求（第 4.7 节）。凡是行数、缩减比例、工作量都是**推测**；凡是速度都**需实测**，且 Viewer 的计时只认 Windows 真 GPU。
- 现状位置基于提交 `801bd38f8`（分支 `perf/spatial-dataset-switch`，包版本 8.5.18）。路径相对仓库根。

---

## 0. 怎么用这份文档

| 你要做的事 | 读哪里 |
|---|---|
| 了解整体设计和为什么 | 第 1、2 节 |
| 写或读数据集文件 | 第 4 节（格式规范）、第 5 节（R 接口） |
| 写构建引擎、导出函数或 Builder | 第 6 节 |
| 写 Viewer 的 R 端 | 第 7、9 节 |
| 写 Viewer 的浏览器端 | 第 8、9 节 |
| 做任何与速度有关的决定 | 第 10 节 |
| 写测试 | 第 11 节 |
| 开分支、提交、验证 | 第 12 节（工程规则，**动手前必读**） |
| 找下一个任务 | TODO 文档 |

术语：

| 词 | 含义 |
|---|---|
| CNX | 新的数据集格式，一个数据集是一个目录 `<名字>.cnx/` |
| 资源 | CNX 目录里的一个文件，在清单里有一条描述 |
| 清单 | `manifest.json` |
| 指纹 | 数据集内容的标识，由清单文件的字节算出 |
| 行号 | 细胞在数据集里的序号，从 0 开始；全数据集只有一套 |
| 散点页 | 以细胞为点的页面：Projection、Gene expression、Spatial、Linked views、Trajectory、Trekker、免疫克隆投影 |
| 统计页 | 其余页面：Groups、Marker genes、富集、免疫组库统计、HLA 等 |
| 旧 Viewer | `inst/viewer/` 下的现有实现 |
| 旧 Builder | `inst/builder/` 下的现有实现 |
| 配方 | 一份 JSON，记录用户对一次构建的全部选择（第 6.5 节） |
| 步骤 | 构建引擎里的一个计算单元，结果按输入键缓存（第 6.6 节） |
| 输入键 | 由一个步骤的全部输入算出的摘要；键相同就不重算 |
| 片段 | 一个步骤写出的若干资源加一份与清单同构的描述（第 5.4 节） |
| 暂存数据集 | `ingest` 步骤的片段：源里的全部内容，未做取舍 |
| 派生量 | 清单里没有、要 R 现算的数组 |

---

## 1. 结论与总览

### 1.1 对四个问题的回答

| 问题 | 回答 |
|---|---|
| 架构调整涉及 Builder 吗，会让它失效吗 | 涉及，而且 Builder 整个重写。旧 Builder 在发布前原样冻结、照常可用；发布时与旧 Viewer 一起删除 |
| 会不会为了迁就现有 Builder 而妥协 | 不会。格式按 Viewer 和性能的需要设计；Builder 按"读一遍、写一遍、随时可构建"重新设计，不保留现有的阶段、快照、计划、协调进程和 Project 结构 |
| Builder 的流程优化在计划里吗 | 在，是重写的目的之一。第 6.4 节列出现状的问题，第 6.5 至 6.14 节是新设计，第 10.5 节有流程预算（点击数、源文件读几遍、产物写几遍、多久可以开始配置） |
| 是不是应该统筹考虑 | 是。统筹的落点有三个：**一份格式规范、一个 R 读写库、一个构建引擎**。导出函数、命令行和 Builder 是同一个引擎的三个入口；Builder 的预览用的就是 Viewer 的前端模块 |
| 性能考虑了吗 | 第 10 节是专门的性能设计，覆盖格式、构建、服务端、浏览器四层，每条有机制和预算 |

### 1.2 整体结构

```
源（Seurat / SCE / h5ad / SpatialData）
        │  源适配器（取字段的现有代码，保留）
        ▼
┌───────────────────────────────────────────────┐
│ 构建引擎（新，R/eng_*.R）                       │
│ 配方 → 步骤（按输入键缓存）→ 组装 → 打包发布    │
└───────────────────────────────────────────────┘
   ▲ 三个入口：导出函数 │ buildCerebro() │ Builder 界面
        │ 只通过写入器落盘
        ▼
┌─────────────────────────────┐
│  CNX 读写库（新，R/cnx_*.R）  │  ← 全项目唯一知道文件布局的代码
└─────────────────────────────┘
        │ 写                         读 │
        ▼                              ▼
   <名字>.cnx/  ──HTTP 静态文件──▶  浏览器（Viewer 前端；Builder 的预览共用同一批模块）
        │                              ▲
        └──── R 端统计页读表 ──────────┘（websocket 上只有 JSON）
```

- **导出函数**（`exportFromSeurat()` 等）、**`buildCerebro()`** 和 **Builder** 是同一个引擎的三个入口，执行同一批步骤。
- **配方**是构建侧唯一的状态。Builder 的界面只是配方的编辑器；Project 只是配方加一个可以删掉的缓存。
- **Viewer** 只读 CNX。浏览器直接取数组；R 端只在统计页和派生量上工作。
- **校验、打包、发布**只依赖清单，不了解数据文件的内部结构。

### 1.3 十四个根本决定

1. 一个数据集是一个目录，Viewer 只读这一种格式；每样数据只存一份。
2. 表达矩阵按基因存成稀疏块，浏览器和 R 读同一批文件。
3. 写入器是流式的：一类数据写完一类，内存里不再组装完整的大对象。
4. 视图状态只在浏览器，是可序列化的不可变对象；R 不保存"浏览器现在画着什么"。
5. 数组走 HTTP 静态文件；websocket 上只有 JSON。大显微图的瓦片是唯一的例外，走一条由 R 处理的 HTTP 路由（决定 27）。
6. 前端用 TypeScript 模块加构建；整页一个 WebGL2 上下文画所有面板；建不出 WebGL2 时用一个小的 Canvas 2D 后备（决定 8，第 8.7 节）。
7. R 端用 Shiny 模块，输入只有数据集、参数、选区。
8. 构建侧只有一个引擎：配方进、数据集出。导出函数、命令行、Builder 是它的三个入口。
9. 源数据只读一遍，直接写成最终格式的资源；不拷快照，不把所有输入转成 Seurat 对象。
10. 构建按步骤缓存，键由输入决定；取舍和改名只在最后的组装里做；贵的步骤在用户配置时就在后台跑。
11. Builder 是一个工作区，不分带门控的阶段；校验持续进行，没有"检查"标记和 Review 阶段。
12. 新的 R 代码全部在包的命名空间里（`R/`），不再有运行时逐个加载的脚本。
13. 新代码在集成分支上开发，完成后一个大版本（9.0.0）整体替换，旧 Viewer、旧 Builder、旧格式代码和它们的测试一起删除。
14. 所有速度结论以实测为准（Viewer 只认 Windows 真 GPU），预算写进验收条件。

### 1.4 代价

- 已有数据集必须从源对象重新导出；已保存的视图和分享链接作废。
- 整体替换之前用户得不到收益；这期间旧 Viewer 只修严重问题、冻结新功能。
- Builder 整个重写：旧 Builder 的 73 个 R 文件、3 个 JS 文件和 88 个测试文件在发布时删除，测试从规格新写。已保存的旧 Project 不能打开。
- 范围比只重写 Viewer 大得多。应对见第 13 节的里程碑和两个闸门。

---

## 2. 现状事实

本节只列对设计有约束力的事实。Viewer 的详细审计见审计报告。

### 2.1 规模

| 部分 | 规模 | 出处 |
|---|---|---|
| Viewer 的 R | 175 个文件，58,672 行 | `inst/viewer/` |
| Viewer 的 JS | 23 个文件，27,116 行，其中 `cell_views.js` 17,746 行；没有任何第三方库文件 | `inst/viewer/www/` |
| Builder 的 R | 73 个文件，87,388 行 | `inst/builder/` |
| Builder 的 JS | 3 个文件，8,038 行 | `inst/builder/www/` |
| 包内 R（导出、格式、入口） | 63 个文件，34,387 行 | `R/` |
| 测试 | 328 个测试文件；其中 Builder 88 个、1,193 个测试 | `tests/testthat/` |
| 2026-10-01 以来的 fix 提交 | 共 348 个；触及 Viewer 182 个，触及 Builder 95 个，触及导出与读写 59 个 | `catch\viewer-arch-audit\fix_files.tsv` |

### 2.2 Builder 现状

**流程**：选文件 → 后台进程读入并存快照 → 配置 → 预览（从源对象采样）→ 冻结计划 → 后台进程执行 → 协调进程校验并原子发布 → 可选地打开生成的 App。重活都不在 Shiny 主进程里（`inst/builder/session.R:567-861`、`inst/builder/build.R:2366`、`inst/builder/coordinator.R:1507`）。

**写出**：Builder 自己不写数据文件，调用包函数：

| 调用点 | 位置 |
|---|---|
| `exportFromSeurat()`，参数 `codec="qs2"`、`viewer_binary="auto"` | `inst/builder/build.R:2048` |
| `createShinyApp()` | `inst/builder/app_bundle/build.R:50-116` |

**但 Builder 深度依赖产物的内部结构**，这些是会失效的部分：

| 依赖 | 位置 |
|---|---|
| 写完后把 `.crb` 读回、挂上 H5、逐项比对细胞、基因、分组、投影、轨迹、空间、图片、页面可见性 | `builder_verify_crb`，`inst/builder/build.R:1034-1538` |
| 用 `HDF5Array::TENxMatrix` 重新打开 H5 sidecar | `inst/builder/build.R:713` |
| 逐个核对 Viewer Pack 资源的 MD5 | `inst/builder/build.R:828-933` |
| 在 Builder 层改写 `.crb`（规范化空间描述） | `inst/builder/build.R:979-1032` |
| 把外部空间图片单独搬到 `.spatial/…` | `inst/builder/build.R:2108-2266` |
| 硬编码产物文件名：`<stem>.h5`、`<stem>.viewer/`、`<stem>.immune.qs2`、`<stem>.spatial` | `inst/builder/plan/assets.R:237-241`、`inst/builder/app_bundle/contract.R:69-158` |
| App 目录的固定结构和白名单校验 | `inst/builder/app_bundle/topology.R:440-452,568-640` |
| Project 的 `.crb` 缓存与复用 | `inst/builder/project.R:5600-5860`、`inst/builder/build.R:2523-2662` |
| 复刻 Viewer 的"哪些页面可见"规则 | `inst/builder/build.R:725-757` |
| 直接加载 Viewer 目录下的文件 | `inst/builder/app.R:292-318`、`inst/builder/worker.R:1289-1335` |

`crb` 一词在 `inst/builder` 下出现 553 次，分布在 40 个文件；30 个 Builder 测试文件提到 `.crb`。

**Builder 界面的结构状况**：`reactiveVal(` 145 处、`observeEvent(` 122 处、`sendCustomMessage(` 82 处、`isolate(` 648 处；存在"浏览器和服务器各存一份再对账"的写法（数据集栏 `inst/builder/server/datasets.R:7-46`，导入队列 `inst/builder/server/project.R:391-421`）。流程、内部管线、Project 的具体问题和 fix 提交的分布见第 6.4 节，那是判它整个重写的依据（决定 12）。

**流式构建**：只有同时满足"输出为 H5、没有分析、没有图片和空间投影、没有 Trekker"时才走流式（`inst/builder/build.R:1857-1880`）；其余情况把整个对象读进内存。流式和非流式写出的数值类型不同（float32 与 double，`R/h5ad_stream.R:643-655`、`R/export_core.R:315-366`）。

### 2.3 数据模型现状

`Cerebro` 是一个 R6 类，26 个公共字段（`R/class-Cerebro.R:48-169`），连同方法一起序列化进 `.crb`。大块数据靠四种附属文件外置：

| 附属 | 内容 | 何时写 |
|---|---|---|
| `<stem>.h5` | 表达矩阵，按细胞×基因存；`/expression/genes` 里放的是细胞名，`/expression/barcodes` 里放的是基因名，轴名与内容相反（`R/cerebro_io.R:220-240`） | 细胞数超过 200,000，或用户指定 |
| `<stem>.viewer/` | Viewer Pack：投影、元数据列、轨迹、空间坐标、免疫编码 | 细胞数达到 100,000，或用户指定 |
| `<stem>.immune.qs2` | 免疫组库表 | H5 模式且行数达到 100,000 |
| `<stem>.spatial/` | 空间分子点 | 有分子数据时 |

Pack **不含**：表达矩阵、marker、富集、最高表达基因、分组均值、树、附加材料、HLA 分型、空间图片、分子点、细胞边界、Trekker。所以新格式比现有 Pack 要多覆盖一大半内容。

空间图片一律以 base64 文本内嵌在 `.crb` 里（`R/spatial_image_manifest.R:484-500`），没有多分辨率。

### 2.4 Viewer 取数方式

逐页调查的结论（位置见审计报告和 TODO 的 S 组任务）：

- 所有读表达矩阵的地方都是"取一个或几个基因，在全部或一部分细胞上的值"。**没有任何功能需要"某个细胞的全部基因"**，也没有在线的差异表达、现算 marker 或伪 bulk；这些都是构建期算好的表。
- 表达值在 Viewer 里不做 log 或缩放；色标范围是所有值的最小和最大。
- 有两处会绕开快速路径去挂载整个矩阵：多基因的逐基因全细胞均值（`inst/viewer/gene_expression/obj_projection_expression_levels.R:277-302`），Trekker 取基因名（`inst/viewer/trekker/server.R:21-31`）。
- 图片经 R 会话下发（`session$registerDataObj`，`inst/viewer/utility_functions.R:6786-6879`），浏览器用 2D 画布画底图。基线上没有瓦片、没有多通道；旧分支 8.7.0、8.8.0 有，9.0 要做（决定 15，`features/images-viv.md`）。
- 点的渲染有 WebGPU 和 WebGL2 两套（`inst/viewer/www/cell_points_gpu.js:237,965`）；没有 GPU 时整页退回 Canvas 2D 逐点画（`inst/viewer/www/cell_views.js` 的 Canvas 路径，点多时按颜色分批），同时显示的面板限制为 2 个。
- 支持三维投影（`inst/viewer/www/cell_views.js:1479,1593`）。
- 统计图大部分用自写的 `cerebro-charts.js`；plotly 只在免疫组库和附加材料里用（6 处 `renderPlotly` 调用（S-04 实测，不含注释））；表格用 DT（18 处）。
- 登录用 shinymanager，没有"按用户过滤数据集"的功能。
- 数据集列表来自 `launchCerebro()` 或 `createShinyApp()` 的参数，没有目录扫描。

---

## 3. 目标、非目标

### 3.1 目标

| 目标 | 指标 |
|---|---|
| 没有接缝类缺陷的立足点 | 设计上不存在"服务器和浏览器各持一份"的视图状态；行为契约测试全过（第 11 节） |
| Viewer 不比旧的慢，且有几处明确更快 | 第 10.5 节的预算 |
| 构建不比旧的慢，内存不更高 | 第 10.5 节的预算 |
| Builder 的流程更短、等待更少 | 第 10.5 节的流程预算：点击数、源文件读几遍、产物写几遍、多久可以开始配置、改一处配置后重建多久 |
| 构建可以脱离界面复现 | Builder 构建出的产物，用同一份配方调 `buildCerebro()` 能得到逐字节相同的结果 |
| 一条数据路径 | 全项目只有 CNX 读写库知道文件布局；除它之外没有任何代码拼数据文件路径 |
| 结构可维护 | 第 12.3 节的硬性规则全部由自动检查守住 |
| 能力齐全 | 功能清单逐项通过（TODO 的 S 组产出清单）。清单记的是能力，不是页面形态（第 3.3 节） |
| 大显微图和多通道图像 | 旧分支 8.7.0、8.8.0 的这部分能力一项不丢（决定 15）：`features/images-viv.md` 逐项通过；第 10.5 节"大显微图和多通道"的预算在 Windows 真 GPU 上对 8.8.0 实测满足 |
| 对等，没有"以后再说" | 以冻结基线 `cc06cf5e8`（包版本 8.5.18）为准，旧 Viewer 和旧 Builder 能做的每一项，9.0 都要有。唯一的例外：项目所有者在聊天里明确说可以不做，并且写进本文和 `todo.md` 的"对等例外"清单（`todo.md` 的 FP 组末尾）。不得把基线已有的功能推到"9.0 之后" |

### 3.2 非目标

- 不换服务端语言，不引入独立后端进程。仍是一个 R 包。
- 不重写分析和统计计算（marker、富集、克隆型统计、HLA 关联）。函数直接取用，重写的是它们周围的接线和落盘。
- 不重写读入函数（h5ad、SpatialData、Seurat、SCE 的读取）和从源对象取字段的逻辑；重写的是它们之上的调度、状态和落盘。
- 不把 Builder 做成多人共用、接受任意上传的托管服务（第 6.13 节）。
- 不给 Builder 增加新的数据处理能力。能力范围以 TODO 的 S-06、S-19 的清单为准。
- 第一版不引入我们自己写的编译语言代码。大显微图要用的 JPEG 2000 解码是第三方预编译的 WebAssembly（OpenJPEG，随包带许可证，只在 `store` 的后台线程里实例化），不算引入编译语言。
- 不提供旧数据的读取或转换。

### 3.3 页面不是约束

Viewer 和 Builder 的页面都为功能和性能服务，可以让步。Builder 本身很重要，能力一项都不能少；但现有 Builder 的页面前端质量差，不作参考，需要改就改。

| 必须守住的 | 可以随意改的 |
|---|---|
| 能力：用户能完成的事（功能清单里的每一条） | 页面怎么分、有几页、叫什么 |
| 数值结果（数值参考） | 用什么控件、控件放在哪、默认展开还是收起 |
| 行为契约里的正确性条目（例如选区在各面板一致） | 点击顺序、对话框、确认步骤 |
| 第 10.5 节的预算 | 文案、选项名、默认值（默认值变了要记进功能清单） |
| 第 12.3 节的硬性规则 | 旧实现里只为旧机器存在的选项（存法、缓存开关、阶段门控），直接不要 |

规则：

- **功能清单按能力写，不按控件写。** 一条的形式是"用户能做到什么，结果在哪里看得到"，不是"某页有某个按钮"。
- 页面设计让实现变复杂、多出一份状态、多出一条数据路径，或者让预算不过时，**改页面**，不为保住旧的页面形态去加机器。改动记进功能清单即可，不需要另行批准。
- 旧 Builder 只取三样：能接受哪些输入、能产出什么、默认值推断的规则。它的阶段划分、控件、文案、选项名一概不取。
- 旧 Viewer 的页面可以沿用，也可以改。第 8 节和第 6.11 节画的布局是起点，不是约束。
- 两个应用一起开发、一次发布（决定 11）。某条线进度紧张时，简化它的页面形态，不砍能力，不拆分发布。

---

## 4. CNX 格式规范（版本 1）

本节是规范。写入器和读取器必须严格按本节实现；浏览器端的类型定义由本节的清单结构生成。

### 4.1 通用规则

1. 一个数据集是一个目录，目录名以 `.cnx` 结尾。
2. 目录里只有三类文件：`manifest.json`、`build.json`、清单里列出的资源。不得有其他文件。
3. 数据集写成后不可修改。要改内容就写一个新目录，指纹随之改变。
4. 二进制数组是没有文件头的原始数组，小端序。类型名：`u8`、`u16`、`u32`、`i32`、`f32`、`f64`。形状写在清单里。
5. 文本一律 UTF-8、LF 换行。
6. 资源路径只用小写字母、数字和 `/ . _ -`，相对路径不超过 64 个字符。名字（列名、投影名、基因名）不出现在路径里，路径用三位数字编号（`000`、`001`…，超过 999 时自然加位）；名字写在清单里。
7. 压缩方式逐资源声明，只有两种：`none` 和 `gzip`。数值数组默认不压缩，表达块和文本默认 gzip。
8. 行号从 0 开始。所有按细胞对齐的数组长度都是 `n_cells`，顺序与 `cells/names.txt.gz` 一致。
9. 缺失值：`f32` 用 NaN；`i32` 用 −2147483648；分类列用一个显式的 level（见 4.4）。
10. 清单里不得出现时间、绝对路径、工具版本、用户名。这些写在 `build.json`，它不参与指纹。唯一的例外是 `tiled` 图片在配方里明写"只记路径"时的 `source.link`（第 4.8.1 节）。

### 4.2 指纹与版本

- **指纹** = `"cnx1-"` 加 `manifest.json` 全部字节的 MD5（32 位十六进制）。清单列出了每个资源的字节数和校验和，所以清单的字节决定了全部内容。
- 写入器必须保证：同样的输入、同样的参数，写出的清单逐字节相同（键的顺序固定、数字格式固定）。唯一的例外是 `tables/` 下的 qs2 文件：它们是 R 的序列化，字节随 R 和 qs2 的版本而变（F-23 实测：Windows R 4.6.1 与 qs2 0.3.1、WSL R 4.6.2 与 qs2 0.5.0 写出的其余所有文件逐字节相同，只有表文件不同），所以含表的数据集在不同环境下写出会得到不同的指纹；同一环境内仍逐字节相同。`build.json` 记录 R 和 qs2 的版本。
- `manifest.json` 顶层有 `"format": "cnx"` 和 `"version": 1`。读取器遇到其他版本必须报错并给出"请用当前版本重新导出"的提示，不得尝试读取。
- 校验和用 MD5，写成 `"md5:<十六进制>"`。前缀保留以后换算法的余地。浏览器不验校验和，只核对字节数。

### 4.3 资源描述

清单里每个资源是这样一个对象：

```json
{"path": "proj/000.f32", "dtype": "f32", "shape": [1300000, 2],
 "bytes": 10400000, "hash": "md5:9a0364b9e99bb480dd25e1f0284c8555", "codec": "none"}
```

- `bytes` 是磁盘上的字节数（压缩后）。`shape` 是解压后的逻辑形状。
- 非数组资源（文本、JSON、图片、R 表、显微图原文件）的 `dtype` 分别是 `text`、`json`、`png` / `jpeg` / `svg`、`qs2`、`tiff`（OME-TIFF、QPTIFF、TIFF，原样拷贝的单个文件），没有 `shape`。
- `tree`：一个目录，里面是很多文件（OME-Zarr 存储、单通道 TIFF 的文件夹、多文件 OME-TIFF）。清单里这一项的 `path` 是目录，`bytes` 是全部文件字节数之和，`hash` 是索引文件的 MD5。目录里每个文件由同名的 `<目录名>.index.json.gz`（`[{path, bytes, hash}]`，路径相对该目录）列出，索引文件属于这一项资源，不算多余文件。`manifest` 级校验核对索引与目录里的文件一一对应、字节数相符；`full` 级核对每个文件的 MD5。只用在 `tiled` 图片（第 4.8.1 节）。
- `packed`：几个数组首尾相接放在一个文件里（基因索引 `index.bin`、`bounds.bin`）。没有 `shape`，有 `parts`：`[{"name", "dtype", "n"}, …]`，按文件里的顺序。每一部分的起始字节必须是它元素大小的整数倍，浏览器才能直接把那一段当类型化数组用而不复制，所以宽的类型排在前面。

### 4.4 目录布局

```
<名字>.cnx/
  manifest.json
  build.json                       工具版本、时间、源文件说明；不参与指纹
  cells/names.txt.gz               细胞名，每行一个
  meta/<id>.u8|u16|u32             分类列的编码
  meta/<id>.levels.json.gz         分类列的 levels（超过 256 个时才单独成文件）
  meta/<id>.f32|i32                数值列
  proj/<id>.f32                    投影坐标，逐点交错（x0,y0,x1,y1… 或 x,y,z）
  expr/<eid>/genes.txt.gz          基因名，每行一个，顺序即基因序号
  expr/<eid>/index.bin             基因索引（见 4.6）
  expr/<eid>/chunks.txt.gz         每块一行：字节数、MD5（清单不逐块列出，见 4.6）
  expr/<eid>/c/<千位>/<块号>.bin.gz  表达块
  groupstats/<eid>/<列id>.mean.f32  各基因在各 level 上的均值，形状 [基因数, level 数]
  groupstats/<eid>/<列id>.pct.f32   各基因在各 level 上的表达细胞比例
  spatial/<sid>/rows.u32           本 section 的细胞在全数据集里的行号，升序
  spatial/<sid>/xy.f32             本 section 的坐标，逐点交错
  spatial/<sid>/img/<iid>/l<k>.<png|jpg>   图片的各个分辨率层（kind 为 rgb）
  spatial/<sid>/img/<iid>/src/…            kind 为 tiled：显微图原文件（tiff 资源，或 tree 资源的目录）；远程图像没有这一项
  spatial/<sid>/img/<iid>/tiles.bin        kind 为 tiled：可选，瓦片位置索引（packed）
  spatial/<sid>/bounds.bin         细胞边界多边形
  spatial/<sid>/mol.bin            分子点
  traj/<tid>/…                     轨迹：rows.u32、xy.f32、pseudotime.f32、state 编码、edges.f32
  immune/<rid>/…                   免疫：按细胞的稀疏列（rows.u32 加编码）
  hla/<cid>/…                      HLA 与 TCR motif 网络：graph.bin、members.bin、nodes.tsv.gz
  trekker/…                        Trekker：两套坐标、分类、字段、图片、info.json
  tables/<id>.qs2                  只给 R 用的表
```

### 4.5 清单结构

清单的完整形式由 `inst/cnx/manifest.schema.json`（JSON Schema draft-07）定义：每个对象的键都列全、不允许其他键（`additionalProperties: false`），可空的项写成显式的 `null`。写入器在发布前用它检查自己生成的每一份清单（`R/cnx_schema.R` 里有一个只实现该 Schema 用到的关键字的小检查器，不依赖 JSON Schema 的 R 包），所以写入器与 Schema 不一致时测试和构建都会失败；`validateCerebro()` 也用它（类别 `schema`）。本节和 4.8 至 4.14 的表是它的说明，两者不一致时以 Schema 为准并同步改正文。

顶层键（顺序固定）：

| 键 | 内容 |
|---|---|
| `format`、`version` | `"cnx"`、`1` |
| `dataset` | `name`、`organism`、`description`、`date_of_analysis`、`observation_unit`（细胞、核、spot 等）、`source`（自由文本，不含路径） |
| `n_cells` | 细胞数 |
| `cells` | `{"names": 资源}` |
| `meta` | 列的数组，见下 |
| `groups` | 对象，一直存在：`columns`（作为分组变量的列名数组，可为空）、`main_group`（默认是第一个分组列，没有分组列时为 `null`）、`cell_cycle`（`null` 或一个分组列名） |
| `projections` | 数组：`id`、`name`、`dims`（2 或 3）、`axes`（轴标题）、`bounds`（每轴一个 `[最小, 最大]`，忽略缺失；整轴缺失为 `null`；取值同 meta 的 `min`/`max`，是 f32 值、9 位有效数字）、`res`。坐标缺失（NA）写成 f32 NaN；行带行名时按细胞名对齐，对不上就报错；不接受无穷 |
| `expression` | 数组，每个元素是一个特征空间，见 4.6 |
| `gene_lists` | 资源（JSON，名字到基因名数组），没有则为 `null` |
| `spatial` | `{"sections": […]}`，见 4.8 |
| `trajectories`、`immune`、`hla`、`trekker` | 见 4.9 |
| `tables` | 数组：`id`、`kind`、`key`（命名对象，字段由 `kind` 定，见 4.11）、`status`（默认 `ok`）、`metric`、`group_by`（结果表的分组变量名，可为 `null`）、`n_rows`、`columns`（数据框才有，否则 `null`）、`res` |
| `defaults` | 作者预设，见 4.14；没有设置时为 `null` |
| `pages` | 这个数据集能显示哪些页面，由写入器按内容算出，见 4.10 |

`meta` 里一列的描述：

| 字段 | 分类列 | 数值列 |
|---|---|---|
| `id`、`name` | 有 | 有 |
| `kind` | `"categorical"` | `"numeric"` |
| `dtype` | `u8`（至多 256 个 level）、`u16`（至多 65,536）、`u32` | `f32` 或 `i32` |
| `levels` | level 名数组（至多 256 个时内联），否则 `levels_res` 指向文件 | 无 |
| `counts` | 每个 level 的细胞数 | 无 |
| `colors` | 每个 level 的默认颜色，或 `null` | 无 |
| `na_level` | 表示缺失的 level 的序号，没有缺失则为 `null` | 无 |
| `min`、`max` | 无 | 有（忽略缺失和无穷；全是缺失时为 `null`；`f32` 列取舍入成 f32 后的值，写成 9 位有效数字，读端按 f32 比较） |
| `res` | 编码数组 | 数值数组 |

- 分类列的编码是 level 的序号，从 0 开始。源数据里的缺失值由写入器追加一个名为 `N/A` 的 level 表示。
- level 的顺序沿用现有导出逻辑（自然排序，`R/export_builders.R:130-190`）。
- 逻辑列写成分类列，levels 为 `["FALSE","TRUE"]`。
- 因子列保留自己的 level 顺序（包括没用到的 level，`counts` 为 0）。已经有名为 `N/A` 的 level 时，缺失值并入它，不再追加。
- 自然排序比较时，同键的字符串按 C locale 的字节序（`order(method = "radix")`）排，所以结果不随平台和 locale 变化；和旧导出相比，只有大小写、标点的相对顺序可能不同（旧的随 locale）。
- `levels` 和 `levels_res` 二选一，只出现一个。读清单的代码必须用 `[["levels"]]` 精确取值，不能用 `$levels`（R 的 `$` 会部分匹配到 `levels_res`）。
- 分类列的颜色在写入时统一成小写 `#rrggbb`；按 level 名给（命名向量，没给的为 `null`）或按 level 顺序给。
- 整数列在全部取值的绝对值不超过 2^31−2 时写成 `i32`，否则写成 `f32`。

### 4.6 表达矩阵

一个数据集可以有多个特征空间（例如 RNA 和空间 assay），但它们**共用同一套细胞行号**。第一版的导出只写一个；空间 section 通过 `expr_id` 指向它用的那个。

每个特征空间在清单里的描述：`id`、`name`、`assay`、`layer`、`n_genes`、`value_dtype`（固定 `f32`）、`codec`、`n_chunks`、`genes`（资源）、`index`（资源，`packed`）、`chunks`（资源，文本）、`chunk_path`（路径模板，`{d}` 和 `{n}` 处填块号整除 1000 和块号）、`groupstats`（数组，可为空：`id`（元数据列的编号）、`mean`、`pct`，各是一个 `f32` 资源，形状 [基因数, level 数]，行是基因、列是该列的 level，顺序与元数据列的 `levels` 相同）。片段里可以有只含统计的表达条目（`stats_only`，见 6.6.4），装配时并入同名特征空间。

**基因索引 `index.bin`**：五个等长数组首尾相接，长度都是基因数 G：

| 顺序 | 数组 | 类型 | 含义 |
|---|---|---|---|
| 1 | `chunk` | u32 | 该基因所在的块号 |
| 2 | `offset` | u32 | 该基因在解压后的块里的字节偏移 |
| 3 | `nnz` | u32 | 非零细胞数 |
| 4 | `max` | f32 | 最大值，按全部细胞算：非零数少于细胞数时零也参与，所以全是负数的基因只要有零，最大值就是 0 |
| 5 | `mean` | f32 | 在全部细胞上的均值（零也计入）；值先取 f32 再用 double 累加 |

**表达块**：解压后是若干基因的记录首尾相接，每个基因的记录是：

1. `nnz` 个 u32：非零细胞的行号，升序，**差分编码**（第一个是绝对值，其后每个是与前一个的差）。
2. `nnz` 个 f32：对应的值。

**分块规则**：按基因序号顺序处理，目标值默认 2 MiB（选项 `cerebro.cnx_chunk_bytes`）。一个基因的记录是 8×`nnz` 字节。

1. 记录达到目标值的基因独占一块：当前块里已有内容就先封掉，再单独封这个基因。
2. 其他基因加进当前块；加完后累计字节达到目标值就封。（所以一块可能比目标值大，但不到两倍。）
3. `nnz` 为 0 的基因不占字节，不触发封块，索引里 `chunk` 和 `offset` 都写 0；读端看到 `nnz` 为 0 就不取块。没有任何非零值时 `n_chunks` 为 0。

块文件路径是 `expr/<eid>/c/<块号整除 1000，三位>/<块号，六位>.bin.gz`。清单不逐块列资源（几千块会让清单变得很大）；`chunks.txt.gz` 每块一行 `<字节数> <MD5>`，manifest 级校验按它核对每个块的存在和大小，full 级核对 MD5。

**取值规则**：只存非零值。稠密矩阵（如缩放后的数据）照样按这个格式写，只是 `nnz` 接近细胞数。

设计理由：

- 按基因存，是因为 Viewer 的所有取数都是按基因的（第 2.4 节）。
- 索引里预存 `max` 和 `mean`，色标范围和"各基因表达水平"柱图不必读数据。
- 行号差分后再 gzip，升序行号的压缩率比不差分高得多（需实测，TODO F-24）。
- 分块而不是一个大文件，是因为 httpuv 的静态文件不支持范围请求（第 4.7 节）。

### 4.7 为什么不用范围请求

已实测 httpuv 1.6.17：`httpuv::staticPath` 对 `Range: bytes=100-199` 返回 200 和完整文件；`If-Modified-Since` 返回 304；响应有 `Last-Modified`，没有 ETag（实验目录 WSL `~/tmp_cerebro/20261211_1613_httpuv-range`）。所以不能依赖范围请求。网址里带指纹，也就不依赖 ETag。`httpuv::staticPathOptions()` 支持自定义响应头（参数 `headers`），用来设不可变缓存。

大显微图的瓦片是这条结论的例外之处：一个 TIFF 有几 GB，不能分块也不能整个下发，所以瓦片走 R 的处理函数、按字节范围读文件（决定 27，第 7.2 节第 4 项）。

### 4.8 空间数据

一个 section 的清单描述：

| 字段 | 内容 |
|---|---|
| `id`、`name` | 编号、显示名 |
| `n` | 点数 |
| `expr_id` | 用哪个特征空间 |
| `rows`、`xy` | 资源 |
| `bounds` | 坐标范围：`[[xmin, xmax], [ymin, ymax]]`，取值同投影的 `bounds` |
| `point_size` | 默认点大小（数据坐标下的直径）。没有给时由写入器算：最多取 2,000 个均匀分布的点，找各自最近邻的距离，取中位数的 0.8 倍 |
| `images` | 图片数组，见下 |
| `boundaries`、`molecules` | 资源或 `null` |
| `presets` | 作者预设，没有则为 `null`；键固定顺序，没给的键不写：`rotation_degrees`（数，度）、`flip_x`、`flip_y`（逻辑）、`point_size`、`point_opacity`、`rois`（B-13a 定稿，待所有者确认，`open-questions.md` Q-014）。前三项是这个 section 打开时视图的初始朝向，**点和图一起转**：先翻转再旋转，`rotation_degrees` 为正时在屏幕上逆时针，绕面板中心（单个 section 的面板中心是 section 外框的中心，ROI 的面板中心是该 ROI 的细胞外框的中心）。`point_size`（1–20）、`point_opacity`（0–1，0 可单独看底图）的单位同 `defaults.point_size`、`defaults.point_opacity`，仅空间切片与 ROI 允许低于 0.1（没选"自动大小"时的像素直径，不是数据坐标）；给了就先于 `defaults` 和页面默认：该 section 打开时控件显示的值等于它，用户改了仍覆盖，"重置"回到它（SPT-019）。Viewer 的读法（B-13c，沿用旧 Viewer 的规则）：不透明度控件的值等于数据集自己的 `defaults.point_opacity` 时，画面板的预设（控件显示的是它所作用的面板的预设），用户移到别的值就画用户的值；点大小控件是各面板起始大小的倍数，预设的像素直径就是起始大小（控件仍显示 1），"自动大小"打开时预设的点大小不起作用；图片的 `opacity` 是图片对齐控件的起点，"重置为预设"回到它。`rois` 是 `{<ROI 列的取值>: {rotation_degrees, point_size, point_opacity}}`（键按字节序；各项含义同上，旋转绕该 ROI 的面板中心），只在清单顶层 `spatial.roi_column` 不为 `null` 时有；某个 ROI 没写的项取 section 的，section 也没写的取 `defaults` |

清单顶层 `spatial` 是 `{sections, sample_column, roi_column}`：后两个是声明哪一列元数据是 Sample、哪一列是 ROI（分类列，可为 `null`），由 `w$set_spatial()` 设；没有 section 时 `spatial` 为 `null`。

**一个 section 的细胞是整个数据集的子集**，一个细胞可以属于多个 section。`rows` 是写入器收到的细胞名或 1 起的行号，写成 0 起、升序、无重复的 u32，坐标按行号顺序重排。`expr` 写成特征空间的名字，`finalize()` 时换成它的 `expr_id`（没给就用第一个特征空间，没有特征空间则为 `null`；名字不存在报错）。坐标必须有限（没有位置的细胞不放进 section）。`y_axis = "up"` 表示源坐标 y 向上（旧代码的 `pixels_y_negated` 就是这一类），写入时取反成 y 向下。暂存片段的 section 用 `source_y_axis` 记录源方向（up/down），装配后删除，最终清单只含统一坐标。

**坐标系**：写入器必须把所有 section 规范成同一种坐标系：x 向右、y 向下、单位是该 section 第 0 层图片的像素（没有图片时是源数据的坐标）。现有代码里的"y 取反"等约定（`R/spatial_image_frame.R:19-47`）在写入时一次性处理掉，Viewer 里不得再有坐标翻转的逻辑。带 `tiled` 图片的 section 例外于"单位是图片像素"：点的坐标保持源坐标（Xenium、CosMx、MERSCOPE 的微米或像素），写入器不为图片改写点，由图片的 `affine` 把图片像素映到这套坐标（第 4.8.1 节）；带 `rgb` 图片的 section 仍按上面的规则。

**图片**：

| 字段 | 内容 |
|---|---|
| `id`、`label` | 编号、显示名 |
| `kind` | `"rgb"`（PNG 或 JPEG 的普通图片，下面各条都适用）或 `"tiled"`（金字塔 OME-TIFF、多通道、Zarr 等大显微图，见第 4.8.1 节） |
| `affine` | 6 个数 `[a, b, c, d, e, f]`：`x' = a·x + c·y + e`，`y' = b·x + d·y + f`，把第 0 层图片的像素（x 向右、y 向下，像素左上角为整数点）映到 section 坐标；没给时为单位变换 |
| `levels` | 数组：每层的 `width`、`height`、`res`。第 0 层是原图；之后每层长宽减半，直到长边不超过 512 |
| `roi` | 这张图只属于某个 ROI 时，是该 ROI 的细胞在这个 section 里的外框 `[xmin, xmax, ymin, ymax]`（section 坐标），否则 `null`；Viewer 在 ROI 面板里显示"没有 `roi` 的图，和外框盖住该 ROI 细胞中点的图"（`imagesForRoi`）。配方里 `images[].region` 给了 ROI 的取值时，装配按这个取值的细胞算出外框写在这里（B-13a；已知局限：两个 ROI 的外框互相盖住对方的中点时，两个面板都会看到这张图） |
| `opacity` | 图片的初始不透明度，0 至 1；可以不写，不写等于 1（B-13a）。用户在页面里改的是视图状态，不写回；"重置"回到它。`rgb` 与 `tiled` 都适用（`tiled` 的通道另有设置，这个数是整张图的） |

- 源图片是 PNG 或 JPEG 时，第 0 层**直接拷贝原文件的字节**，不解码再编码。
- 第 0 层长边超过 8,192 像素时，写入器反复减半直到不超过 8,192（所以落在 4,097 到 8,192 之间），第 0 层不再是原文件；`affine` 的前四个数乘以 2^减半次数（第 0 层的一个像素是原图的 2^k 个像素），并在 `build.json` 的 `image_downscaled` 里记录原尺寸和减半次数（这是 `rgb` 图片的做法；要保留全部像素的大图用 `tiled`，第 4.8.1 节）。
- 减半：每个新像素是它盖住的 2×2 个像素各通道的四舍五入平均；边长是奇数时重复最后一行或一列，图片范围不变，所以新边长是原边长除以 2 向上取整。
- 图片用 R 的 native 光栅（每像素一个整数）处理，内存是普通数值数组的四分之一；PNG 的 alpha 通道保留，JPEG 重新编码质量 0.9。同一个 section 里图片的 `label` 不能重复，`id` 在 section 内从 `000` 起。
- 缩小的层用 `png` 或 `jpeg` 包生成（两者在 Suggests 里），格式与原图相同。

**边界** `bounds.bin`：`packed` 资源，三个数组首尾相接：`cell`（每个多边形所属细胞的行号，u32，0 起）、`start`（每个多边形的顶点起止，u32，长度为多边形数加 1）、`xy`（顶点坐标，f32，逐点交错）。清单里 `boundaries` 是 `{res, n_polygons, n_vertices}`，没有边界时为 `null`。写入器收到的是 `cell`（名字或 1 起行号）、`x`、`y`、可选 `part` 的数据框：多边形按（细胞行号, 细胞内的片段出现顺序）排序，每个多边形内顶点保持给定的顺序；顶点少于 3 个的多边形丢掉，个数记进 `build.json` 的 `boundaries_dropped`；坐标和 section 一样受 `y_axis` 影响；属于不在该 section 里的细胞报错。

**分子点** `mol.bin`：`packed` 资源：`gene`（基因编码，u32，按编码升序）、`start`（每个基因在上面数组里的起点，u32，长度为基因数加 1）、`xy`（坐标，f32 交错）。基因字典是同目录的 `mol.genes.txt.gz`（每行一个，按字节序排）。清单里 `molecules` 是 `{res, genes, n, total_count, truncated}`。上限沿用现状的每 section 200,000 个：超过时在表里均匀取 `round(seq(1, n, length.out = 200000))` 位置的点，`truncated` 为真；调用方已经自己抽过样时可以传 `list(data = , total_count = )` 说明原来有多少。同基因内保持原来的先后顺序。

#### 4.8.1 大显微图（`kind: "tiled"`，决定 15、27）

`tiled` 图片不解码、不缩小、不重新编码：像素留在原文件里（金字塔就是文件自带的），Viewer 按瓦片读。字段（在上表的 `id`、`label`、`affine`、`roi`、`opacity` 之外）：

| 字段 | 内容 |
|---|---|
| `source` | `{format, res, url}`。`format`：`ome-tiff`（单文件，含 BigTIFF、SubIFD 金字塔、Bio-Formats 逐层排法）、`tiff`（普通或条带 TIFF）、`qptiff`（Akoya）、`ome-tiff-multifile`（UUID 关联的多文件，主文件加仅二进制的 companion）、`tiff-folder`（一个文件夹里每个通道一个单通道 TIFF）、`ome-zarr`（NGFF 0.1 至 0.5，Zarr v2 与 v3）。`res` 是原文件资源（`tiff` 或 `tree`）；远程图像没有 `res`，只有 `url`（决定 28）；配方明写"只记路径"（`link`）的图像没有 `res`，只有 `link: {path, bytes}` |
| `width`、`height` | 第 0 层的像素数 |
| `dtype` | 样本类型：`u8`、`u16`、`u32`、`i8`、`i16`、`i32`、`f32`（Zarr 的 f64 由 R 转成 f32） |
| `rgb` | 真时每个像素是 8 位 3 或 4 个交错样本（普通彩色图，如 H&E），只有一个"通道"，没有通道控件 |
| `size_z`、`size_t` | Z 平面数和时间点数，没有时为 1 |
| `physical_size` | `{x, y, z, unit}`：每个像素的物理大小（微米）和 Z 平面的间距（`z`，没有时 `null`），整项没有时为 `null` |
| `channels` | 数组，每项 `{name, color, visible, min, max, colormap}`，是**作者预设**（用户在 Viewer 里改的是视图状态，第 8.3 节）。`min`、`max` 是写入器对最粗层按非零像素的 0.05% 至 99.95% 分位定的初值；`colormap` 为 `null`（用 `color`）或 `viridis`、`magma`、`inferno`、`plasma`、`hot`、`jet`、`bone`、`copper`、`greys` 之一 |
| `levels` | 数组：每层的 `width`、`height`、`tile_w`、`tile_h`，加上浏览器解码要用的 `compression`（TIFF 压缩编号，Zarr 为 1）、`predictor`（1 或 2）、`photometric`、`strips`、`strip_h`（条带并成虚拟瓦片的行数和个数，真瓦片时 `strips` 为 1，`strip_h` 等于 `tile_h`；VIV-01 补充）。最粗层的瓦片数超过 400 的文件拒绝（错误码 `image_too_coarse`，提示怎么转一次金字塔）；不做第 0 层减半 |
| `region` | 图属于 section 的哪个区域：清单顶层 `spatial.roi_column` 的一个取值，或 `null`（整个 section）。CosMx 每个视野（fov）一张图就用它 |
| `index` | 可选：瓦片位置索引（`packed` 资源，布局见 `cnx-format.md` 第 8.1 节：`offsets`、`counts`、`dirs`、`tables`）。本机文件在写入器读完 IFD 链后写下偏移和字节数，服务端之后不再解析 TIFF 头；远程文件和 OME-Zarr 没有，运行时读取并缓存 300 秒 |
| `samples`、`byte_order` | 每像素的样本数（1，`rgb` 时 3 或 4）；未压缩样本的字节序（Zarr 一律 `little`）。浏览器解码要用，所以写在清单里（VIV-01 补充） |
| `affine` | 同上表，6 个数里 `b`、`c` 不为零即含剪切。Xenium 的 `*_imagealignment.csv`（方向相反，写入时求逆）、MERSCOPE 的 `micron_to_mosaic_pixel_transform.csv`、SpatialData 的坐标变换、配方里的配准矩阵，都在写入时换成这 6 个数，Viewer 只认 6 个数 |

- **原文件拷入（默认，自包含）**：显微图的原文件（多文件时全部）原样拷进数据集。拷贝是**流式**的：固定大小的缓冲，一遍读、一遍写，读的同时算 MD5（P-B5），不把整个文件读进内存；不用硬链接，因为源文件属于用户、可能被原地改写。引擎里这一步是缓存步骤 `images`（第 6.6 节），键是各文件的身份；直接用写入器时在 `add_section` 里立刻做。构建报告（`build.json`）记每张图的字节数和这一步多出的时间。多文件的所有文件必须同尺寸同类型，否则构建报错。
- **只记路径（可选，默认关）**：配方里 `spatial.images[].link` 为真时不拷贝，清单只记 `source.link = {path, bytes}`（绝对路径，规格 4.1 第 10 条的唯一例外）；数据集因此不自包含，也不能做 `.cnx.tar`。`manifest` 级校验只核对该路径的文件存在、字节数相符（类别 `link`），文件变了就报错而不是静默读新内容；Viewer 只读 App 的 `linked_image_dirs`（目录名单，默认空）之下的路径，其余返回 403（第 6.13 节）。9.0 不做 Builder 界面，只在配方和 R 接口里可用。
- **摆放**：`range` 的用法同 `rgb`。有 `physical_size` 且细胞坐标是微米、细胞范围落在图内时，`affine` 的缩放是每个像素的微米数，否则按像素放；自动朝向（四种翻转与细胞密度的相关）是 `derive` 里的纯函数，Builder 可把结果存成 `presets`（`flip_x`、`flip_y`、`rotation_degrees`），数据集有预设就不再自动猜。
- **远程图像**：清单只存 `url`，所以数据集不再自包含，也不能做单文件（`.cnx.tar`）里的离线分发；TIFF 文件夹不能是远程的。主机名必须在 App 的 `remote_image_hosts` 里（第 6.13 节）。数据集指纹只含网址文本，不含远程文件的内容。
- **`rgb` 与 `tiled` 可以在同一个 section 里并存**；同一个 section 里图片的 `label` 仍不能重复。网格里先看到的小图（P-C9）：`rgb` 取最小层，`tiled` 取最粗层，不另存缩略图。

#### 4.8.2 图片的摆放与对齐（B-13a 定稿，待所有者确认，`open-questions.md` Q-014）

写入 `affine` 的数分两步算。装配（`R/eng_spatial_place.R`，B-13b）和浏览器（`srcts/src/derive/placement.ts`，B-13b）用**同一个公式**；Viewer 已有的 `imageMatrix`（`srcts/src/pages/spatial/data.ts`，参数 `ImageAlign`）是第二步的同一份实现，**内部公式不改**，配方值经下面的"符号换算"传给它；R 与 TS 对同一输入相差不超过 1e-9。下面的坐标都是**已存的 section 坐标**（x 向右、y 向下，第 4.8 节），所以 y 向上的源（FOV、Xenium）已经取过反，公式里没有"y 取反"。

**第一步：初始放置 `affine0`**，由配方的 `range` 定（没给时是 `fit`）。`w`、`h` 是**原文件**的像素宽高，`[x0, x1] × [y0, y1]` 是该 section 全部点的外框（`bounds`，未减半、未旋转），`W = x1 - x0`，`H = y1 - y0`：

| `range` | `affine0 = [a, b, c, d, e, f]` |
|---|---|
| `pixels` | `[1, 0, 0, 1, 0, 0]`：一个图片像素一个单位，左上角在原点 |
| `units`（`per_pixel = p`） | `[p, 0, 0, p, 0, 0]` |
| `cell_box` | `[W/w, 0, 0, H/h, x0, y0]`：铺满外框，两个方向各自拉伸，长宽比通常变（最后手段） |
| `fit`（默认） | `s = min(W/w, H/h)`；`[s, 0, 0, s, (x0+x1)/2 - s·w/2, (y0+y1)/2 - s·h/2]`：等比缩放，居中，长宽比不变，一个方向铺满外框（旧 Builder 的"适配"，`builder_alignment_fit_bounds`） |
| 给了 `base_affine`（配准矩阵、Xenium 对齐文件，VIV-06 的口子；配方里暂时没有这个键） | `base_affine` 本身，`range` 不起作用 |

`W` 或 `H` 为 0（点在一条线上）而 `range` 要用外框（`cell_box`、`fit`）是错误，装配以 `eng_bad_recipe` 失败（BI-P14 在编辑时拒绝）。第 0 层因超过 8,192 像素减半了 `k` 次（第 4.8 节）时，`affine0` 的前四个数乘以 `2^k`，`e`、`f` 不变；之后第二步里的 `w`、`h` 取**写入后第 0 层**的宽高 `w0`、`h0`。

**第二步：`align`**（配方 `spatial.images[].align`，全部键可省；没给的键取下表的默认值，所以空对象、没有 `align` 都等于不动）。作用于图片的中点 `m = affine0 · (w0/2, h0/2)`：

```
x' = R · S · (x - m) + m + (dx, -dy)       x 是 affine0 作用后的 section 坐标
S  = diag(scale_x · (flip_x ? -1 : 1), scale_y · (flip_y ? -1 : 1))     在 section 的 x、y 方向上，不是图片自己的方向
R  = [[cos t, -sin t], [sin t, cos t]],  t = -rotation · π / 180        section 坐标 y 向下，所以配方的"逆时针为正"要取负号
```

| 键 | 单位和取值 | 默认 | 说明 |
|---|---|---|---|
| `dx`、`dy` | section 坐标单位，**任意实数，不取整**（旧 Builder 取整只是它的滑块步长） | 0 | **`dx` 向右、`dy` 向上为正**（屏幕上看到的方向，与旧 Builder 同向）；section 坐标 y 向下，所以公式里的位移是 `(dx, -dy)` |
| `scale_x`、`scale_y` | > 0 的倍数，无上限 | 1 | 绕中点；旧 Builder 只有一个 `scale`，两个相同即旧行为 |
| `rotation` | 度，任意实数（Builder 界面限 -180 至 180） | 0 | **正值在屏幕上逆时针**（与旧 Builder 同向，也与 `transform.rotation_degrees`、`presets.rotation_degrees` 同向）；绕中点 `m` |
| `flip_x`、`flip_y` | 逻辑 | 假 | 沿 section 的 x（左右）或 y（上下）方向翻转，绕中点 |
| `opacity` | 0 至 1 | 1 | 不进 `affine`，写成清单图片的 `opacity`（第 4.8 节） |

顺序固定：**先缩放和翻转，再旋转，最后平移**（缩放和翻转在 `S` 里同时做，二者可交换）。写进清单的 `affine` 就是整个变换，Viewer 不再有"作者对齐"和"用户对齐"两层：用户在页面里的对齐（`ImageAlign`）是同一个公式叠在清单 `affine` 上，绕**当时的**中点。六个数的展开（`ra = cos t·sx`，`rb = sin t·sx`，`rc = -sin t·sy`，`rd = cos t·sy`，`sx`、`sy` 含翻转的符号，`[a, b, c, d, e, f] = affine0`，`m = (mx, my)`，`t = -rotation·π/180`）：

```
a' = ra·a + rc·b          b' = rb·a + rd·b
c' = ra·c + rc·d          d' = rb·c + rd·d
e' = ra·(e - mx) + rc·(f - my) + mx + dx
f' = rb·(e - mx) + rd·(f - my) + my - dy
```

**符号换算：配方值到 Viewer 的 `imageMatrix`**（Viewer 的 `ImageAlign` 在 y 向下的坐标里，`rotation` 为正顺时针、`dy` 为正向下；它的公式原样保留，调用处换符号）：

| 配方 `align` | `ImageAlign`（传给 `imageMatrix`） |
|---|---|
| `dx` | `dx`（不变） |
| `dy` | `dy = -dy` |
| `rotation` | `rotation = -rotation` |
| `scale_x`、`scale_y` | `sx`、`sy`（不变） |
| `flip_x`、`flip_y` | `flipX`、`flipY`（不变） |
| `opacity` | `opacity`（不变） |

换算只在一个函数里做（B-13b 的 `srcts/src/derive/placement.ts`，反向的 `ImageAlign` 到配方也在那里）；Viewer 页面里用户自己的对齐面板仍是 `ImageAlign` 的符号，不经过配方。

**数值例子**（`pixels`、`fit`、`cell_box`、`units` 的 `affine0` 与对齐后）：图片 400 × 200 像素，点的外框 `[0, 1000] × [0, 600]`（`W = 1000`，`H = 600`）：

| 输入 | 结果 `[a, b, c, d, e, f]` |
|---|---|
| `range = pixels` | `[1, 0, 0, 1, 0, 0]` |
| `range = units`，`per_pixel = 0.5` | `[0.5, 0, 0, 0.5, 0, 0]` |
| `range = cell_box` | `[2.5, 0, 0, 3, 0, 0]` |
| `range = fit`：`s = min(2.5, 3) = 2.5` | `[2.5, 0, 0, 2.5, 0, 50]`；`m = (500, 300)` |
| `fit` 加 `align = {rotation: 90, dx: 10, dy: 5}`（逆时针 90 度，右移 10，上移 5） | `[0, -2.5, 2.5, 0, 260, 795]`：图片中心像素 (200, 100) 落在 (510, 295) = `m + (dx, -dy)`；像素 (0, 0) 落在 (260, 795)：它在 `affine0` 下是 (0, 50)，相对 `m` 为 (-500, -250)，逆时针 90 度到 (-250, 500)，加 `m` 与位移 |
| `fit` 加 `align = {flip_x: true}` | `[-2.5, 0, 0, 2.5, 1000, 50]`：左边缘到右边 |
| `fit` 加 `align = {scale_x: 2}` | `[5, 0, 0, 2.5, -500, 50]`：宽度变为 2000，仍以 500 为中心 |
| `fit` 加 `align = {rotation: 30}`（逆时针 30 度） | `[2.165064, -1.25, 1.25, 2.165064, -58.012702, 333.493649]`（六位小数）；`rotation: -30`（顺时针）是 `[2.165064, 1.25, -1.25, 2.165064, 191.987298, -166.506351]` |
| `fit` 加 `align = {dy: 5}` | `[2.5, 0, 0, 2.5, 0, 45]`：上移 5，所以 `f` 减 5 |

**由公式得出的目标值**（B-13j 的按钮，B-13b 的函数要有）：
- **适配**（Fit）：`range = {mode: "fit"}`，`align` 里的 `dx`、`dy`、`scale_x`、`scale_y` 删掉（旋转和翻转保留）。
- **Round position**：将当前底图的 dx、dy 同时取到最近的整数，恰好在中点时选偶数，与 R 的 round 一致。只在按下按钮时执行，拖动、输入和保存仍保留小数，避免丢失已有配准精度。
- **Center image**：只改 `dx`、`dy`，使中点落在外框中心：`dx = (x0+x1)/2 - mx`，`dy = my - (y0+y1)/2`（`dy` 向上为正）（`m` 用 `affine0` 算，缩放、旋转、翻转不动中点；上例 `cell_box` 下 `m = (500, 300)`，`dx = dy = 0`）。
- **Reset**：删掉整个 `align`。
- **源方向与新增图片**（B-13d）：当片段标记 y 向上时，在应用作者的 align 之前，先把新增图片的基础映射换到已取反的坐标系。pixels 和 units 保持原点，纵向比例取负。fit 和 cell_box 在已存储的外框内绕外框水平中线翻转。源自带图和显式基础仿射已在存储坐标系，不再翻转。手动 flip_y 在校正后额外翻一次，重置恢复自动校正。预览和问题列表用同一公式。
- **细胞是否在图外**（BI-P11）：点 `(x, y)` 用 `affine` 的逆映到图片像素 `(u, v)`，`0 <= u <= w0` 且 `0 <= v <= h0` 为在图内。`affine` 的行列式 `a'·d' - b'·c'` 等于 `affine0` 的行列式乘 `scale_x·scale_y`（翻转只改符号，旋转不变），缩放被 schema 限为 > 0，所以只要 `affine0` 可逆，对齐后也可逆。
- **与 Viewer 一致**：浏览器里的草稿（B-13h）把 `align` 交给 Viewer 的 `SectionImages`，用 `affine0`（预览数据集里的 `affine`，只含 `range`）；装配把同一个 `align` 烧进清单的 `affine`。两边的 `m` 都来自 `affine0` 和第 0 层的宽高，所以结果相同。

### 4.9 专科数据

通用的资源形态只有五种，专科数据都用它们拼：

| 形态 | 构成 |
|---|---|
| 稠密列 | 一个长度为 `n_cells` 的数组 |
| 稀疏列 | `rows.u32`（升序行号）加一个等长的值数组 |
| 点集 | 稀疏列加 `xy.f32` |
| 边集 | `edges.f32`，每条边若干个数 |
| 表 | 一个 qs2 文件 |

| 数据 | 存法 |
|---|---|
| 轨迹（每个方法、每条） | 点集（降维坐标）加稀疏列 `pseudotime.f32`、`state` 编码；边集（起点、终点坐标和权重） |
| 免疫组库 | 每个受体类型：稀疏列（四种克隆型定义下的克隆编号；克隆大小由浏览器数出，不存）；完整明细表进 `tables/` |
| HLA 分型 | 表 |
| TCR motif 网络 | 点是唯一的 CDR3（节点），自带布局坐标；边是 Hamming 距离 1 的两个 CDR3；点属性是文本表 `nodes.tsv.gz` |
| Trekker | 每个核有物理坐标和 UMAP 坐标两套（过渡视图在浏览器里逐点插值，不存向量场）、细胞类型和 cluster 两列分类、若干连续字段；图片按 4.8 的图片规则 |
| 树 | 表（`phylo` 对象） |

#### 轨迹（F-14 定稿）

`w$add_trajectory(method, name, rows, xy, pseudotime, state = NULL, edges = NULL)`。清单 `trajectories` 数组里一条轨迹：

| 字段 | 内容 |
|---|---|
| `id`、`method`、`name`、`n` | 三位编号、方法、名字、点数 |
| `rows` | `traj/<tid>/rows.u32`：本轨迹的细胞在全数据集里的行号，升序（只含有 pseudotime 的细胞） |
| `xy`、`bounds` | `xy.f32`（降维坐标，逐点交错；不做任何翻转）、各轴范围（同投影） |
| `pseudotime` | `{min, max, res}`，`res` 是 `pseudotime.f32` |
| `state` | 分类列的字段（同元数据：`dtype`、`levels` 或 `levels_res`、`counts`、`na_level`、`res`，没有 `colors`）；没有给就是一个 level `cells`；数值型的 state 按数值顺序转成分类 |
| `edges` | `{n, res}` 或 `null`；`res` 是 `edges.f32`，形状 [n, 4]，每行一条线段 `x0, y0, x1, y1` |

方法名不限；受支持的 7 种（`monocle2`、`paga`、`scvelo`、`pseudotime`、`marker_guided`、`illustrative`、`published_pseudotime`）才会让 `pages` 里出现 `trajectory`（TRJ-001）。（方法，名字）不能重复。pseudotime 是 NA、NaN 或无穷的细胞不进轨迹，个数记在 `build.json` 的 `trajectory_cells_without_pseudotime`；一个细胞都没有就报错。**边的名字和权重不存**：没有任何功能读它们（功能清单 `trajectory.md` 的反馈）。

#### 免疫组库（F-15 定稿）

`w$add_immune(repertoire)`，`repertoire` 是按样本命名的表的列表（scRepertoire 的输出：`barcode`、`CTgene`、`CTnt`、`CTaa`、`CTstrict`，其余列照存），或一张带 `sample` 列的表。只能调用一次。清单 `immune` 是 `{samples, receptors}`：`samples` 是样本名数组（Compare 和 SizeDist 要至少两个，IMR-002），`receptors` 数组里每个受体类型（`TCR`、`BCR`，数据里有才有，TCR 在前）一项：

| 字段 | 内容 |
|---|---|
| `id`、`receptor`、`n` | 三位编号、`TCR` 或 `BCR`、有受体的细胞数 |
| `chains` | 数据里出现的链（TRA、TRB、TRG、TRD 或 IGH、IGK、IGL），页面据此生成链的选项，不读明细 |
| `rows` | `immune/<rid>/rows.u32`：有受体的细胞行号，升序 |
| `clones` | `{gene, nt, aa, strict}`，每个是 `clone_<定义>.i32`：与 `rows` 等长，每个细胞在该定义下的克隆编号（从 0 起，按 `rows` 顺序里首次出现编号），该定义下没有克隆的细胞为缺失值 |
| `n_clones` | `{gene, nt, aa, strict}`：各定义的克隆个数 |

- 受体类型按 `CTstrict`（没有就按 `CTgene`）里出现的链判断；同时有 TR 和 IG 链的行算 TCR，个数记在 `build.json` 的 `immune_rows_with_both_receptors`。条形码对不上数据集细胞的行丢掉，个数记在 `immune_rows_not_in_dataset`。
- 一个细胞在某个定义下的克隆，取它在该受体上**第一行（表的顺序，样本按列表顺序）该列非空**的那一行（IMR-009）。四种定义分别取，所以同一个细胞在不同定义下可能来自不同的行。
- **克隆大小不存**：它是同一个编号在 `rows` 上出现的次数，浏览器数一遍即可。Clonal UMAP 的链选择不适用（IMR-005 的链只管统计页）。
- 克隆名字（V/J 基因串、CDR3）不进数组：悬停只显示细胞名和扩增等级（IMR-013），统计页读表。
- 每个样本一张 `immune_repertoire` 表（`key = {sample}`），内容就是传入的那张表。统计页（Abundance、Diversity、Homeostasis、Isotype、Paired Scatter、Clone Sharing、Compare、SizeDist）读这些表，在 R 里算（TODO ST-07 至 ST-09）。Homeostasis 按细胞元数据分组时，保留该列实际出现且非缺失的组。若某组没有克隆，各档比例均显示为零。未使用的因子水平不单列。样本模式保持原有范围。
- **扩增等级**是 `immune/` 的约定常量，Clonal UMAP 和 Linked views 的克隆面板共用：Single（大小 ≤ 1）`#c7dcf0`、Small（≤ 5）`#8bb8de`、Medium（≤ 20）`#5e9bc7`、Large（≤ 100）`#2f6fd6`、Hyperexpanded（> 100）`#1d4ea0`；没有受体的细胞（背景）`#D9D9D9`。R 里是 `CNX_CLONE_BINS` 和 `CNX_CLONE_OTHER_COLOR`，前端从同一份定义生成。
- 实测：100 万行表（四个定义各 1,000 级别以内的克隆）`add_immune()` 5.5 秒（WSL，未调优）。

#### HLA 与 motif 网络（F-16 定稿）

`w$add_hla(repertoire, typing = NULL, metadata = NULL, lineage_column = NULL, tcr_selection = NULL, tcr_selection_detail = NULL, observation_unit = "cell", receptor_key = "cdr3")`。只能调用一次。需要 `igraph` 和 `stringdist`（没有就报错，不静默跳过）。`repertoire` 同 `add_immune`，但每个样本表必须有 `CTgene` 和 `CTaa`。`metadata` 是行数等于细胞数的表（行序同细胞），给出点属性里要汇总的分组列；只有 `set_groups` 声明过的列才被汇总。数据里要有 TRA 或 TRB 链，否则报错（页面可见条件，HLA-001）。

- **写什么**：数据里出现的每条 TCR 链（TRA、TRB、TRG、TRD，按这个顺序）各一个网络，编号 `000` 起。网络是"All cells"范围、默认过滤下的那一张：先用 `hla_choose_initial_samples` 取首批样本（能放进规模保护的全部样本，否则按独立 CDR3 数从大到小加入），在这批样本的细胞上建图。节点是唯一 CDR3（`receptor_key = "v_gene+cdr3"` 时是 V 基因加 CDR3），同长度、Hamming 距离恰为 1 的两个节点连边。布局坐标写入时算好（含孤立点，孤立点排在连通部分下方的网格上），浏览器不做物理模拟。
- **规模保护**：单个长度箱里独立 CDR3 超过 2,500，或总数超过 20,000，不建图。该链仍有清单项，`status` 为 `guard`、`message` 是保护的原文；没有可建的节点时 `status` 为 `empty`。这两种情况没有文件。
- HLA 网络的组筛选沿用 All 与 None 的含义。未设置的列保留所有组，明确取消全部选项的列保留零个细胞，多列按交集筛选。
- **清单 `hla`**：`{chains, initial_samples, filters, color_levels, lineage_column, lineage_declared, tcr_selection, tcr_selection_detail, observation_unit, receptor_key, typing}`。`filters` 是每个可过滤分组列（含 `sample`）的全部取值，`color_levels` 是每个分组列的取值个数（页面据此决定哪些列可以着色，上限 24，HLA-010）。`lineage_column` 是声明的谱系列，没声明时按取值像不像 T 细胞谱系推一个，`lineage_declared` 为假（页面据此显示"inferred"警告，HLA-035）；都没有则为 `null`。`tcr_selection` 取 `association-conditioned`、`synthetic`、`antigen-selected` 或 `null`（HLA-023 的警示）。`observation_unit` 取 `cell` 或 `analysis_unit`。`typing` 表示 `tables/` 里有没有 `hla_typing` 表。
- **每条链**：`{id, chain, status, message, n_cells, n_segments}`；`ok` 时再加 `n_nodes`、`n_edges`、`n_components`、`n_motifs`（大小不小于 2 的分量个数）、`n_shown`（默认视图里的节点数）、`default_min_nodes`（节点数大于 2,000 取 6，大于 500 取 4，否则 2，HLA-004）、`node_columns` 和三个文件：
  - `graph.bin`（packed，4 字节的数全放在一起）：`xy` f32 `[2n]`（布局，x 和 y 交错）、`count` u32 `[n]`（节点的观察数，单细胞是细胞数）、`comp` u32 `[n]`（全图连通分量编号，从 0 起）、`cluster` i32 `[n]`（默认视图里的 motif 编号，不在默认视图里为缺失）、`edges` u32 `[2m]`（节点下标对，从 0 起）。"最小 motif 大小"和"显示孤立点"两个控件在浏览器里只是对 `comp` 的大小做筛选，不用建图。
  - `members.bin`（packed）：`start` u32 `[n+1]` 和 `rows` u32：节点 `i` 的细胞行号是 `rows[start[i] .. start[i+1])`，升序。框选节点得到细胞靠它，不再按细胞名匹配。
  - `nodes.tsv.gz`：表头加 `n` 行，tab 分隔，缺失为空串。列是 `node_id`、`cdr3`、`v_gene`、`j_gene`、`*_dist`（"2 types: A (5), B (2)" 样的分布）、`samples_all`、`sample_origin`、`cdr3_length`、`motif_group`、`motif_size`、`motif_max_mismatch`、`motif_consensus`，以及汇总过的分组列和它们的 `_dist`；有谱系列时再加 `mhc_context` 和 `mhc_context_dist`。`node_columns` 列出实际的列名。
- **不存的**："One HLA allele"和"Class I × Class II pair"两种范围、队列过滤、关联表（HLA-008、007、026 至 029）都要按条件重建图或重算，只在有 R 的 Viewer 里可用（页面据此在无 R 时隐藏这些控件）。HLA 分型进 `tables/` 的 `hla_typing` 表（规范化后的长表，`qc` 属性随表保存）。
- 记入 `build.json`：`hla_rows_not_in_dataset`（条形码对不上细胞的行数）。
- 实测：6 万个细胞、2,248 个独立 CDR3 的 TRB 网络，`add_hla()` 5.4 秒（WSL，未调优），`graph.bin` 53 KB、`members.bin` 249 KB、`nodes.tsv.gz` 34 KB。

#### Trekker（F-17 定稿）

`w$add_trekker(barcodes, xy, umap, cluster, cell_type, fields = NULL, conf = NULL, qc = NULL, meta = NULL, moran = NULL, provenance = NULL, evidence = NULL, examples = NULL, image = NULL, preset = NULL)`。只能调用一次。原则：浏览器要画的东西用数组，要显示的文字和数字放 `trekker/info.json`，图片是文件。旧实现里没有向量场（核对过 TRK-004：过渡视图是两套坐标逐点插值），规格里原来写的"向量场数组"取消。

- **核与坐标**：`barcodes` 是核的条形码，对不上数据集细胞名的核丢掉并记入 `build.json` 的 `trekker_nuclei_not_in_dataset`（全丢则报错）。`xy` 是物理坐标（原样存，不翻转 y），`umap` 是 UMAP 坐标，都是 n×2 的有限数。清单 `trekker` 里：`n`；`rows`（u32，核对应的细胞行号，0 起，按传入顺序）；`xy`、`umap`（f32 `[n,2]`）。
- **分类**：`cluster` 和 `cell_type` 是每个核一个标签（调用方把"cluster 编号对应类型名表"解掉，对应不上时的按位置回退也在调用方，TRK-006）。各自按元数据分类列的规则写成编码加 levels（`trekker/cluster.u8`、`trekker/type.u8`；levels 按自然序，没有颜色字段）。
- **字段**（`fields`）：具名列表，每项是数值向量或 `list(values, label, desc, min, max, by_type)`。每项写 `trekker/field.<id>.f32`（f32，缺失为 NaN，**存真实值，不存旧实现里 0 至 255 的量化值**），清单项 `{id, name, label, desc, min, max, by_type, res}`：`min`/`max` 缺省取数据范围，有限值全无时为 `null`；色标上下限用它们（TRK-009）。`by_type` 是该字段按类型的摘要，一张恰有 `type`（文本）、`n`、`median`、`dispersed`（数，可缺失）四列的表，写成每行一个对象的数组；形状不对在 `add_trekker()` 时就拒绝。没给时清单项没有 `by_type` 键（与 `display` 里没给的键一样，是少数可缺的键）。
- **定位数**（`conf`）：具名列表，每项一个核一个数（`prop_top`、`prop_noise`、`sb_total`、`sb_umi_top`），写进 `trekker/conf.bin`（packed，整数的存 i32，其余 f32）；检查器按行取（TRK-012）。没有则为 `null`。
- **`trekker/info.json`**：`{meta, qc, moran, provenance}`，写入什么就读出什么。`qc` 是供应商的定位 QC 数字（总核数、各比例、位置个数的分布、挽救数等），`moran` 是上游的 Moran's I 表（`gene`、`I`，按给定顺序，名次就是行号），`provenance` 是 `{label, value}` 的列表，QC 页的"来源"栏逐条显示它。**页面不再写死"Pipeline version: missing"这类演示文案**；供应商的参考线（>95%、>60%、<20% 等）是 Viewer 里的常量，不进数据集。
- **图片**：`image` 同 `add_section` 的图片（`file`、`label`、`affine`、`roi`），层级写在 `trekker/img/<iid>/l<k>.png|jpg`，`affine` 是图的像素到 `xy` 所在坐标系的变换；旧实现里的"外框 bounds"和"偏移、缩放"由读入的适配器折成 `affine`。`preset` 是 `rotation_degrees`、`flip_x`、`flip_y`（同 4.8）；不透明度不存，页面默认 0.5。没有图片时 `image` 为 `null`。
- **证据图**：`evidence` 是 `list(barcode, image)` 的列表（缩略图，原始字节、data URI 或文件都可以，必须是 PNG 或 JPEG），写成 `trekker/evidence/<k>.jpg|png`，清单项 `{cell, res}`，`cell` 是核在本表里的行号（0 起）；条形码不在保留的核里的丢掉，记入 `trekker_evidence_not_in_dataset`。`examples`（QC 定位类别的示例图）同理，写到 `trekker/examples/`，清单项 `{class, n, res}`；`class` 一律写成文本（传入 `0L` 得到 `"0"`），`n` 是数或 `null`。
- 实测：旧演示 `demo_trekker.crb`（1,000 个核、3 个字段、50 张证据图、3 张示例图）经 `add_trekker()` 写出后，坐标、证据行号、QC、Moran 条数、文件清单校验都与源一致（`test-cnx-trekker.R` 最后一个用例）。

### 4.10 页面可见性

清单的 `pages` 是一个数组，列出这个数据集能显示的页面（如 `"projection"`、`"expression"`、`"spatial"`、`"trajectory"`、`"immune"`、`"hla"`、`"trekker"`、`"markers"`…）。**只由写入器按内容算一次**。Viewer 和 Builder 都只读这个字段，不得各自再实现判断规则（现状是 Viewer 和 Builder 各有一套，`inst/builder/build.R:725-757`）。

### 4.11 给 R 的表

- 用 qs2（已在 Imports）。内容是普通 data.frame 或列表，不得包含 R6 对象、环境、闭包。唯一的例外是附加材料里的 ggplot 对象和树的 `phylo` 对象。
- 一张表一个文件，按需读取。

| `kind` | `key` | 来源字段 |
|---|---|---|
| `marker_genes` | 方法名、分组名 | `marker_genes` |
| `enriched_pathways` | 方法名、分组名 | `enriched_pathways` |
| `most_expressed_genes` | 分组名 | `most_expressed_genes` |
| `immune_repertoire` | 样本名 | `immune_repertoire` |
| `hla_typing` | — | `hla_typing` |
| `tree` | 分组名 | `trees` |
| `extra_table`、`extra_plot` | 名字 | `extra_material` |
| `experiment`、`parameters`、`technical_info` | — | 同名字段里不属于清单的剩余内容 |
| `samples` | — | 样本表（4.14），每个样本一行 |

`key` 的字段固定：`marker_genes`、`enriched_pathways` 是 `{method, group}`，`most_expressed_genes`、`tree` 是 `{group}`，`immune_repertoire` 是 `{sample}`，`extra_table`、`extra_plot` 是 `{name}`，其余为 `null`；同一 `kind` 加 `key` 不能出现两次。写入器检查这些字段，字段顺序按这里的写，与传入顺序无关。表文件是 `tables/<三位编号>.qs2`，用单线程写（`qs2::qs_save(nthreads = 1)`），同样的内容得到同样的字节。检查内容时，递归看列表、属性和 S4 槽，里面有环境、函数、R6 对象就拒绝，只有 `extra_plot`（ggplot）和 `tree`（phylo）可以带这些。

**基因列表**：`w$add_gene_lists(lists)` 写 `gene_lists.json`（根目录，不压缩，名字到基因名数组），清单的 `gene_lists` 指向它；只能调用一次，空列表等于没有。

分组均值不再是长表（现状是"全部基因 × 全部 level"的长表，`R/convert_core.R:602`），改成 `groupstats/` 下的稠密矩阵。

### 4.12 单文件形式

- `<名字>.cnx.tar`：同一个目录的**不压缩** tar 包，内容逐字节相同。用 R 自带的 `utils::tar` / `utils::untar`。
- 用途：拷贝、分发、Load data 页上传。
- Viewer 打开时解到缓存目录（以指纹命名，已存在就不再解），之后与目录无异。缓存目录是选项 `cerebro.cnx_cache`，默认 `tools::R_user_dir("CerebroNexus", "cache")/cnx`；指纹由 tar 里 `manifest.json` 的 MD5 得到，所以内容相同的两个 tar 解到同一个目录。解包先解到同目录下的临时目录，再改名，两个进程同时解不会互相破坏。
- tar 里的路径就是资源路径（没有外层目录），只有文件、按路径排序；`packCerebro()` 不覆盖已有文件，`unpackCerebro()` 不解到已存在的目录。解包前检查每个条目：绝对路径、盘符、`..`、反斜杠一律拒绝（`cnx_bad_tar`），没有 `manifest.json` 的不是数据集。用 `utils::tar(tar = "internal")`，不依赖系统的 tar 程序。

### 4.13 校验

| 级别 | 检查 | 用在哪 |
|---|---|---|
| `manifest` | 清单可解析、版本正确、每个资源存在且字节数相符、没有多余文件 | Viewer 打开数据集时；Builder 发布前 |
| `full` | 另外核对每个资源的 MD5，并做语义检查：编码小于 level 数、行号升序且小于细胞数、基因索引与块一致、图片尺寸与声明一致（`tiled` 图片核对原文件头里的宽、高、通道数和样本类型） | 写入器的测试；`validateCerebro(level = "full")`；Builder 可选 |

`validateCerebro()` 返回 `{ok, level, path, problems}`，`problems` 是一张表，每个问题一行：`resource`（问题所在的文件路径）、`check`（类别）、`message`。类别：`manifest`（清单读不了、格式或版本不对，此时只报这一条）、`schema`（清单不符合 `manifest.schema.json`，每处不符一行，路径写在 `message` 里，如 `meta[3].res.hash: …`；此时不再检查文件）、`missing`、`size`、`extra`、`listed-twice`、`chunk-list`（`chunks.txt.gz` 与清单不符）；`full` 级再有 `hash`、`shape`（数组大小与形状不符、长度不等于细胞数）、`codes`（编码不小于 level 数、克隆号越界）、`counts`（清单里的 `counts` 不是编码的计数）、`range`（数值列的 `min`/`max` 不是数据的）、`rows`（行号不升序、重复或出界）、`index`（基因索引与块不符：记录长度、最大值、均值、块号、基因名）、`image`（图片尺寸与清单不符、不是 PNG/JPEG）、`table`（表读不出或行数与清单不符）、`graph`（HLA 网络的边出界、成员起点与成员行号对不上、多边形起点与顶点对不上）、`text`（细胞名重复、level 读不出）、`tree`（`tree` 资源的索引读不出或有坏项；索引与目录不符按 `missing`、`size`、`extra`、`hash` 报，见 `cnx-format.md` 第 3 节）。`tiled` 图片各部分彼此不符（来源不是恰好一个、`source.res` 的类型与 `format` 不配、尺寸与层不符、通道与 `rgb` 不配、索引个数不符等）按 `schema` 报，与 Schema 的问题一起，此时不再检查文件。

写入器在写每个资源时登记字节数和 MD5，并分片写出，不在内存里攒出整个资源。R 没有可增量的 MD5，所以 MD5 是资源写完后对刚写出的文件算一遍（文件还在系统缓存里）；F-02 实测：写 1 亿个 f32（381 MB）用 6.2 秒，算它的 MD5 用 0.6 秒，约十分之一，可接受。这是"不得写完再读回来算"的唯一例外；资源之外没有任何第二遍读取。**表达块也是这样**（GB-02 的决定）：压缩进程写完一块 gzip 文件，立刻对这个文件算 MD5（`R/cnx_expr_parallel.R`，页缓存命中，不进 R 的内存）。读回字节数 ≈ 1.0 倍产物。MD5 是清单里每个块必须有的字段，没有别的办法在不读文件的情况下得到压缩后字节的 MD5（用 `memCompress` 自己拼 gzip 要保证逐字节相同，风险大于收益），所以不做成可关闭，改规格措辞。对 1m 时间的影响：在 64 MB 原始数据、压缩后 19.5 MB 的块上，MD5 读回用时是压缩用时的 4.7% 到 6.6%（负载下，本机，两次），而且发生在并行的压缩进程里，不在主线程上；整条 1m 构建上的占比未测。gzip 文件头的操作系统字节固定写 255（未知），同样的输入在 Windows 和 Linux 上写出相同的字节。

### 4.14 功能清单带来的补充（S-04、S-03，按"最少的状态"定）

下列是功能清单发现、第 4 节没有位置的东西。字段名在 F-22 的 `manifest.schema.json` 里写死，与本节冲突时同步修改。

| 内容 | 定法 |
|---|---|
| 样本列 | 清单顶层 `sample_column`（元数据列名，可无）。Data info、免疫组库配对散点、HLA 的分析单位映射都用它 |
| 质控指标列 | `defaults.metrics`：`{nUMI, nGene, mito, ribo, ery}`，每项是元数据列名或无。Groups 页和 Trajectory 页不再写死列名或用正则找 |
| 样本表 | `tables/` 里 `kind` 为 `samples` 的一张表，每个样本一行 |
| 结果表的状态 | `tables/` 每项加可选 `status`：`ok`（默认）、`no_markers_found`、`no_pathways_found`、`no_gene_sets_enriched`。无结果时表为零行，页面按 `status` 显示说明文字 |
| 最高表达基因的指标 | 每张表声明 `metric`（例如 `mean`、`pct`），页面据此写列名 |
| 结果表的第一列 | 一律叫 `group`，分组变量名写在表的描述里（旧实现里是 `cluster` 或分组变量名，不一致） |
| HLA 声明 | `hla.{lineage_column, tcr_selection, observation_unit}`：谱系列、TCR 选择方式（三个取值）、观察单位。页面可见条件是"有 TRA 或 TRB"，不要求 HLA 分型 |
| 克隆扩增等级 | 5 档的边界和颜色是 `immune/` 的约定常量（写进 F-15 的格式文档），Clonal UMAP 与 Linked views 共用 |
| 空间的 Sample 和 ROI 列 | `spatial.sections` 里显式声明哪一列是 sample、哪一列是 ROI，不再按列名猜 |
| 作者预设（G-09） | `defaults` 是一个固定键的对象：`projection`（投影名）、`color_by`（元数据列名）、`point_size`（1–20）、`point_opacity`（0.1–1）、`variable_to_compare`（元数据列名）、`metrics`（上面那一行）、`display`（Builder 功能清单 BI-L05 的显示默认，键和范围见 `CNX_DISPLAY_KEYS`，只记给过的键）、`immune_tabs`（免疫子页 id 数组，按固定顺序）；没给的项是 `null`，Viewer 用自己的默认。`set_defaults()` 只能调用一次，任何一项越界或类型不对整个调用被拒绝（不做部分接受，同旧 Builder）。**各列的颜色不在 `defaults` 里**：颜色写在元数据列上（`add_meta(colors =)`），只有一个位置。旧的"默认显示细胞百分比"（BI-L03、BI-L04）随抽样显示取消（第 10 节），不进清单。 |
| 基因编号转换参考 | 留在包里，不进 CNX |
| Trekker 的 QC 与来源说明 | 由数据驱动，写在 `trekker/` 的元数据里，不写死 |

免疫组库和 HLA 的统计与网络构建在 R 端现算（第 7 节）：这是设计，不是缺口。清单里标"需要 R"的条目就是这个范围。

---

## 5. CNX 读写库（R 接口）

全部放在 `R/cnx_*.R`。**这是全项目唯一可以拼资源路径、读写资源文件的代码。**

### 5.1 写入器

```r
w <- cnxWriter(path, cell_names, overwrite = FALSE)   # 在 path 旁边建临时目录
w$dataset(name, organism, description = NULL, ...)
w$add_meta(name, values, group = FALSE, colors = NULL)
w$set_groups(main_group = NULL, cell_cycle = NULL)   # 两者都必须是已加的分组列
w$add_projection(name, coords, axes = NULL)
w$write_expression(source, gene_names, name = "RNA", assay = NULL, layer = NULL,
                   group_columns = NULL)              # 见第 6.3 节
w$add_gene_lists(lists)
w$add_section(name, rows, xy, expr = NULL, y_axis = "down",
              images = list(list(file, label, affine, roi, region, channels, url)),
              boundaries = NULL, molecules = NULL, presets = NULL, point_size = NULL)
w$set_spatial(sample_column = NULL, roi_column = NULL)
w$add_trajectory(method, name, rows, xy, pseudotime, state = NULL, edges = NULL)
w$add_immune(repertoire); w$add_hla(repertoire, typing, metadata, ...); w$add_trekker(barcodes, xy, umap, cluster, cell_type, ...)
w$add_table(kind, key, data)
w$set_defaults(projection, color_by, point_size, point_opacity, variable_to_compare, metrics, display, immune_tabs)
fingerprint <- w$finalize()   # 写清单、做 manifest 级校验、原子改名
w$abort()                     # 删除临时目录
```

规则：

- 每个 `add_*` / `write_*` 调用**立刻把资源写进临时目录**并登记，不在内存里攒。
- `finalize()` 之前目标路径不存在或保持原样；`finalize()` 用目录改名一次完成。任何错误都调用 `abort()`，不留半成品。
- 写入器负责所有规范化：缺失值、level 顺序、坐标系、类型选择、`pages`。调用方传原始的 R 值。
- 同名重复、长度不符、非法字符一律立刻报错，错误信息指明是哪个调用、哪个名字。
- `add_section` 的图片 `file` 是 PNG 或 JPEG 时写成 `rgb`；是 TIFF、OME-TIFF、QPTIFF、OME-Zarr 目录、单通道 TIFF 的文件夹或多文件 OME-TIFF 的主文件时写成 `tiled`（第 4.8.1 节）；`url` 与 `file` 二选一，是远程图像。`tiled` 只读文件头和 IFD 链，不读第 0 层像素，原文件立刻流式拷进临时目录（固定缓冲，MD5 同时算）；`link = TRUE` 时不拷；`channels` 没给时由写入器按文件里的信息和最粗层的分位数填初值。

### 5.2 读取器

```r
ds <- readCerebro(path)        # 目录或 .cnx.tar；只读清单，毫秒级。开发期间叫 cnx_open_dataset()，包里旧的 readCerebro() 还在读 .crb，REL-05 改名
ds$fingerprint; ds$manifest; ds$n_cells; ds$pages
ds$cell_names()
ds$meta_names(kind = NULL); ds$meta(name, rows = NULL); ds$meta_table(names, rows = NULL)
ds$projection_names(); ds$projection(name)
ds$gene_names(expr = NULL); ds$gene_stats(expr = NULL)
ds$expression(genes, rows = NULL, form = c("sparse", "dense"), expr = NULL)
ds$expression_mean(genes, rows = NULL, expr = NULL)
ds$group_stats(group, what = c("mean", "pct"), expr = NULL)
ds$table(kind, key = NULL); ds$tables()
ds$section_names(); ds$section(name)
ds$read(res, rows = NULL)      # 任何清单里列出的资源：数组、packed、文本、JSON、qs2
ds$resource_path(res)          # 给数据服务用，返回绝对路径；路径不合规或文件不在则报错
```

规则：

- 句柄只读，不持有表达矩阵。小的东西（清单、基因名、基因索引）读一次后缓存在句柄里。
- `rows` 一律是 0 起的行号整数向量，不接受细胞名。需要按名字找行号时用 `ds$rows_of(names)`。
- 读取器不做任何"没有就回退"的事：清单里没有的东西，调用即报错（`cnx_missing_entry`、`cnx_no_expression`）。
- 返回值：`meta()` 的分类列是 `factor`（levels 按清单顺序，缺失 level `N/A` 保持为一个 level）、数值列是数值向量（缺失为 `NA`）；`projection()` 是 n×维数的矩阵，列名是轴标题；`section()` 是 `{id, name, n, expr_id, point_size, presets, entry, rows, xy}`；`tables()` 是 `{id, kind, key, status, n_rows}` 的表，`key` 写成 `字段=值,…`。
- 实测（WSL）：100 万细胞、含 7 列元数据、2 个投影、表达和表的数据集，清单 9 KB，`cnx_open_dataset()` 7 次耗时 0 至 1 毫秒，一次 66 毫秒（垃圾回收），都在 100 毫秒预算内；首次 `cell_names()` 545 毫秒，`meta("cluster")` 27 毫秒，`projection()` 44 毫秒。
- 表达的读取约定（F-10，`R/cnx_expr_read.R`）：`expression(genes, rows, form)` 返回**基因×细胞**（与源矩阵同向），行按 `genes` 给的顺序（可重复），列按 `rows` 给的顺序（`rows` 为空则是文件里的全部细胞）；`rows` 必须不重复。`expression_mean(genes, rows)` 返回每个细胞（或每个 `rows`）的基因均值，是一个长度等于细胞数的向量，一次只解一个基因加进去，不展开成基因×细胞的矩阵；重复的基因按重复次数计权。`gene_stats()` 返回 `gene`、`nnz`、`max`、`mean` 四列。`group_stats(group, what)` 返回带基因名和 level 名的基因×level 矩阵；该分组列在写表达时没有算过统计就报错（`cnx_missing_stats`），要用的话由派生量（第 9.3 节）读表达块算。读一个块只解压到所需的最后一条记录为止；块比索引说的短报 `cnx_corrupt`，块不存在报 `cnx_missing_file`。

### 5.3 其他公开函数

| 函数 | 作用 |
|---|---|
| `validateCerebro(path, level = c("manifest", "full"))` | 第 4.13 节 |
| `packCerebro(dir, file = NULL)`、`unpackCerebro(file, dir = NULL)` | 第 4.12 节 |

### 5.4 片段与组装

构建引擎的每个步骤写出的不是完整数据集，而是一个**片段**：

```r
w <- cnxWriter(path, cell_names, fragment = TRUE)
# … 与 5.1 相同的 add_* / write_* 调用 …
w$finalize()     # 写 fragment.json；不算指纹
```

- 片段是一个目录：若干资源文件加一份 `fragment.json`。`fragment.json` 与清单**同构**（同样的键和资源描述，`format` 为 `cnx-fragment`，没有 `pages`），只含这个步骤写出的部分。片段里不能调用 `dataset()` 和 `set_defaults()`（它们属于组装，`cnx_bad_fragment`）。片段里的 section 不解析特征空间：`expr_id` 为 `null`，`expr_name` 记下它要的名字，由组装解析（特征空间可以在另一个片段里）。
- `ingest` 步骤的片段（暂存数据集）含细胞名、全部元数据列、全部投影、空间内容。浏览器可以把它当作一个没有表达矩阵的数据集直接显示，Builder 的预览靠它。
- 组装：

```r
cnxAssemble(path, fragments,
            select = list(meta = , projections = , sections = , tables = , ...),
            rename = list(...), levels = list(...), colors = list(...),
            dataset = list(...), defaults = list(...),
            groups = list(columns, main_group, cell_cycle), sample_column = NULL,
            pictures = NULL, link = TRUE, overwrite = FALSE)
```

`select`、`rename`、`levels`、`colors` 里的名字是片段里的名字，`defaults` 里的名字是最终的名字；`dataset` 和 `defaults` 是写入器同名方法的参数（列表）。`select` 是按名字的列表（`meta`、`projections`、`expression`、`sections`、`trajectories`（`"<方法>/<名字>"`）、`tables`（按 `kind`）用名字向量，`immune`、`hla`、`trekker`、`gene_lists` 用 `TRUE`/`FALSE`），没提到的全留；只取不排序，各部分的顺序是片段的顺序、片段内的写入顺序。`levels` 是按列名的列表，每项是"新 level 名到它取走的旧 level 的向量"的有序列表（如 `list(B = "A", A = c("B", "C"))`；每个旧 level 恰好出现一次；缺失值的 level `N/A` 可以移动，不能改名或合并）。

规则：

- `groups`（E-16）：片段名字下的分组列清单（顺序即最终顺序）、主分组和细胞周期列。给了它就以它为准，不看各片段自己的声明，并且**只有分组列保留分组统计**（别的列的统计不进数据集）；列必须存在、必须是分类列，否则 `cnx_bad_assemble`。`sample_column` 同理覆盖片段的声明。引擎的 `assemble` 步骤总是给这两个参数，因为"哪些列是分组"是配方的选择，不是源的。
- `select$immune`、`select$hla`、`select$trekker`、`select$gene_lists` 除了 `TRUE`、`FALSE`，还可以是**一个片段的序号**（在 `fragments` 里的位置）：多个片段都带同一类内容时（`ingest` 和 `attach` 都有免疫组库）用它选一个；没带的片段被点名是 `cnx_bad_assemble`。**基因列表**例外：几个片段都带时合并成一份（名字不能重复，`cnx_inconsistent`），因为线粒体和核糖体基因表由分析步骤写、源自带的基因列表由 `ingest` 写。
- `cnxAssemble()` 从各片段里按 `select` 挑资源，重新编号路径，把文件放进新目录（`link = TRUE` 且同一个卷时用硬链接，否则拷贝），写清单，做 manifest 级校验，原子改名，返回指纹。
- 资源描述里的字节数和 MD5 直接沿用片段里的，**不重新读文件**。
- 只存在于清单里的内容（显示名、level 的显示名、颜色、默认值、数据集信息）由参数给出，不重写任何数组。
- 改 level 的顺序、改名或合并 level 会改变编码：`cnxAssemble()` 重写这一列的编码数组和它对应的分组统计矩阵（都很小），其他资源不动。分组统计的新列：只取一个旧 level 的，是旧列的拷贝；合并的，是各旧列按细胞数加权的平均（所以合并后的统计与从数据直接算相差 f32 的舍入）。level 的修改只落在这一列和它的分组统计上，不传到免疫、HLA、表里。
- 片段之间的一致性由 `cnxAssemble()` 检查，不一致即报错（`cnx_inconsistent`）：细胞数和细胞名必须相同；同名的元数据列在几个片段里时（表达步骤为算分组统计必须带上分组列）内容和 level 必须相同，取一份；投影、特征空间、section、轨迹的名字不能重复，免疫、HLA、Trekker、基因列表只能由一个片段带来；两个片段对样本列、主分组、细胞周期列给出不同的值也是不一致。
- 顶层的 `sample_column` 由写入器的 `set_sample_column(列名)` 设（分类列，只能一次），可以放在任何一个片段里。
- 组装时 `build.json` 记 `assembled_files: {linked, copied}`；各片段 `build.json` 里的说明（`trekker_nuclei_not_in_dataset` 等）合并：数相加，其余连接。
- 组装只读片段的 `fragment.json`、`build.json`、`chunks.txt.gz`（核对块文件在不在，算 manifest 级校验），不读任何数组；读字节数记在 `cnx_io_counter`（按 array、packed、text、json），测试用它核对，改 level 的那一列和它的统计矩阵是仅有的数组读。
- 同样的片段加同样的参数，产物逐字节相同。不经片段直接用 5.1 的写入器写出的数据集，与"先写片段再组装"的结果也必须逐字节相同（测试守住）。

公开函数的去留见附录 B。

---

## 6. 构建引擎与 Builder

本节重新设计"从源数据到数据集"的整条路：导出函数、命令行和 Builder 图形界面共用一个构建引擎。Builder 的界面、状态管理、进程模型和 Project 全部重写，不只是换一个落盘格式。

### 6.1 原则

1. **保留**读入和字段组装：`R/h5ad*.R`、`R/spatialdata.R`、`R/visium_objects.R`、`R/zarr.R` 的读取，`R/export_builders.R`、`R/convert_core.R`、`R/seurat_utils.R` 里从源对象算出各字段的逻辑，以及分析函数（`getMarkerGenes()` 等）。它们是对的，有测试。
2. **一个引擎，三个入口**。函数调用（`exportFromSeurat()` 等）、无界面执行（`buildCerebro()`）、图形界面（Builder）执行的是同一批步骤。
3. **源数据只读一遍，产物只写一遍**。读入时直接写成 CNX 资源放进缓存；之后的预览、配置、构建只操作这些资源。
4. **配方是唯一的状态**。用户做的全部选择是一份普通的 JSON；界面编辑它，引擎执行它，Project 保存它。
5. **按步骤缓存，键由输入决定**。结果按键存取，迟到或重复的结果无害。不需要序号、令牌或"是否过期"的判断。
6. **能在后台提前算的就提前算**。用户配置时，后台已经在写表达矩阵、跑分析。
7. **删除**：`R/class-Cerebro.R`、`R/viewer_pack.R`、`R/cerebro_io.R` 的存取与迁移、H5 sidecar 的写入；`inst/builder/` 的全部现有实现（发布时）；为旧数据留的全部分支。

### 6.2 导出函数

`exportFromSeurat()`、`exportFromSCE()`、`convertSeuratToCerebro()`、`convertSCEToCerebro()`、`convertH5adToCerebro()`、`convertSpatialDataToCerebro()` 保留名字。`file` 参数的含义改为 `.cnx` 目录的路径。

删除的参数：`expression_matrix_mode`、`h5_compression_level`、`codec`、`viewer_binary`、`viewer_binary_threshold`、`immune_sidecar`、`immune_sidecar_threshold`、`use_delayed_array`。它们都是在几种存法之间做选择，现在只有一种存法。

内部实现：每个导出函数把参数整理成"只有一个数据集的配方"（源是内存里的对象或一个文件），交给引擎在当前进程里同步执行，不用缓存目录。函数本身不含任何落盘逻辑。

**内存里的对象作为源**（X-01，`R/eng_object.R`、`R/eng_export.R`）：配方是纯数据，装不下对象，所以配方里写 `{kind:"object", id, format}`，对象本身在本进程的登记表里按 `id` 放到构建结束（`eng_object_register()`、`eng_object_release()`）。`id` 只进步骤的键，不写进任何产物，所以同一个对象不论 `id` 是什么都得到同一个数据集；这种源只在登记它的进程里存在，引擎在当前进程里跑它，不交给工作进程；登记表里没有时源的状态是 `missing`。

`exportFromSeurat()` 的新签名：`object, assay = "RNA", slot = "data", file, experiment_name, organism, groups, main_group = NULL, cell_cycle = NULL, nUMI = "nUMI", nGene = "nGene", add_all_meta_data = TRUE, spatial_images = NULL, verbose = FALSE, projections = NULL, spatial_coordinate_transforms = NULL`。`file` 必须以 `.cnx` 结尾（`eng_bad_args`）；返回数据集路径（不可见）。参数到配方的对应：`assay`、`slot` → `expression.assay`、`expression.layer`；`experiment_name` → 数据集名；`organism`；`groups`、`main_group` → `meta.groups`、`meta.main_group`；`nUMI`、`nGene`、`cell_cycle` → `meta.roles`（`nUMI`、`nGene` 用默认名而列不存在时不报错，交给默认规则；显式给了而列不存在是错）；`add_all_meta_data = FALSE` → `meta.exclude` 为分组、主分组、细胞周期、`nUMI`、`nGene` 以外的全部列；`projections` → `projections.exclude`（没点名的）和 `projections.default`（点名的第一个），空向量是全部排除；`spatial_images` 的 `list(path=)` → `spatial.images`，**`bounds` 不再支持**（图片的范围由配方的 `range`、`align` 定）；`spatial_coordinate_transforms` 的旋转写入 `spatial.transform`，缩放写入 `spatial.coordinate_scale`。已删除的内部钩子 `.expression_resolution`、`.finalize_export`、`.on_progress` 也不再有（进度由引擎的 `progress` 给）。引擎的提醒级问题在 `verbose = TRUE` 时作为消息打印。

`exportFromSCE()`（X-02）：`object, assay = "logcounts", file, experiment_name, organism, groups, cell_cycle = NULL, nUMI = "nUMI", nGene = "nGene", add_all_meta_data = TRUE, verbose = FALSE, main_group = NULL, projections = NULL, spatial_reductions = NULL, spatial_split_by = NULL`，同样走 `eng_export_build()`。`assay` 是主实验里的 assay 名，对应配方的 `expression.layer`；`expression.assay` 取主实验的名字（`mainExpName()`，没有就是 `main`）；`spatial_reductions`、`spatial_split_by` → `spatial.reductions`、`spatial.split_by`。

**`convert*` 函数**（X-05、X-06）：`convertH5adToCerebro()`、`convertSeuratToCerebro()`、`convertSCEToCerebro()`、`convertSpatialDataToCerebro()` 也走 `eng_export_build()`，区别是源可以是一个文件路径（配方里的 `{kind:"file", path, format, identity}`，引擎自己读，大文件走分段路径），也可以是对象（Seurat、SCE），并且名字、物种、分组都可以不给：`experiment_name` 取文件名（对象取 `Dataset`），`organism` 由基因名推断（`"Human"`、`"Mouse"` 当作 `"hg"`、`"mm"`），`groups`、`nUMI`、`nGene` 由引擎的默认推断。`result_dir` 改为 `file`（`.cnx` 目录）。签名：

- `convertH5adToCerebro(h5ad_file, file, assay = "X", modality = NULL, experiment_name, organism, groups, main_group, cell_cycle, nUMI, nGene, add_all_meta_data = TRUE, projections, spatial_split_by, verbose = TRUE)`：`assay` 是 `X` 或 `layers` 里的名字（配方的 `expression.layer`），`modality` 是 h5mu 的模态（`expression.assay`）。
- `convertSeuratToCerebro(seurat_file, file, assay = NULL, slot = "data", …, spatial_images, spatial_coordinate_transforms)`：`seurat_file` 是对象或 `.rds`、`.qs2` 路径。
- `convertSCEToCerebro(sce_file, file, assay = "logcounts", …, spatial_reductions, spatial_split_by)`。
- `convertSpatialDataToCerebro(path, file, assay = "X", …)`。

除了上面“删除的参数”，下面这些也不再有，因为引擎一律自己决定或由配方表达：`use_raw`、`gene_names`、`airr`、`airr_sample`、`extra_modalities`、`groups_naming`、`max_group_levels`、`marker_file`、`marker_method`、`most_expressed_genes`、`add_most_expressed_genes`、`bcr_file`、`tcr_file`、`extra_features`、`table`、`spatial_images`（h5ad、SpatialData 的图片永远取源里自带的）。要导入标记基因表、免疫组库文件，写配方（`analyses.markers`、`attachments.immune`）。

### 6.3 表达矩阵的写入

`w$write_expression(source, …)` 接受两种源：

| 源 | 说明 |
|---|---|
| 内存里的稀疏矩阵（基因×细胞） | Seurat、SCE 的常规情况 |
| 分段源（`cnx_cell_source`） | 任何能按细胞段取出稀疏基因×细胞矩阵的东西。接口：`n_cells`、`n_genes`、`read(from, to)`（细胞 `from` 到 `to`，从 1 起、含两端，按写入器的细胞顺序，返回 `n_genes` 行、`to-from+1` 列的稀疏或稠密矩阵，列名忽略）、`nnz`（非零值个数，不知道时为 NA）、可选的 `genes`。h5ad、10x 文件的适配（E 组）实现这个接口，现有的 `.h5adStreamSource`（`R/h5ad_stream.R`）是它的参照 |

两种源走**同一个算法**，由预算（选项 `cerebro.cnx_expr_budget`，默认 2^26 个值，沿用现状）决定细节：

1. 源的非零值总数（`nnz`，已知）不超过预算：一次读入全部细胞，在内存里转成按基因的形式，直接切块写出。
2. 超过预算，或 `nnz` 未知：按细胞分段读，每段（约预算的 1/4 个值；段的细胞数按已见过的最密的细胞调整，所以一段密集的区域不会撑爆内存）按基因排序后追加到"基因片"文件里（基因按序号等分成至多 1024 片，每片一个暂存文件，暂存文件放在目标旁边，写完即删），读完后把相邻的基因片合成一组（一组不超过预算的 1/4 个值；单片超过时独占一组，内存会超出）读回，按基因排序后逐基因交给分块器。内存里的矩阵也是一个源，两条路径都能走。

两条路径的值（f32 舍入后丢掉零）、顺序（细胞行号升序）完全相同，交给同一个分块器，所以产物逐字节相同（测试里 budget 取 20 到 5000、基因数到 2500 时核对了整个目录）。

同一遍里顺带算出：

- 每个基因的 `nnz`、`max`、`mean`（写进基因索引）。
- 当时已知的每个分组列上，各基因在各 level 的均值和表达比例（写进 `groupstats/`）。`write_expression(group_columns = NULL)` 取调用时已用 `group = TRUE` 加入的全部分组列，`character()` 表示一列都不算，给列名则只算这些（必须是分组列）。`mean` 是该 level 全部细胞（零也计入）的值之和除以细胞数，`pct` 是有非零值的细胞数除以细胞数，都按 f32 舍入后的值算；没有细胞的 level（因子里没用到的 level）写 NaN。之后新增的分组列，由读表达块重算，不回头读源。累加器占 2×基因数×level 数×8 字节，level 很多的列（上万个）由调用方挑选，不在这里限制。

块的压缩用 mirai 的后台进程并行（工作进程数沿用 `cerebro.h5ad_stream_workers` 的规则：选项，否则物理核数减 1，至多 4）。工作进程用自己的计算配置（compute profile），不动调用方或 Viewer 已有的 daemons；同时在途的块至多是工作进程数的 2 倍，内存有界；预计块数少于 8 时不开进程。写文件的是同一个函数（`cnx_gz_task()`，只用基础 R），所以字节与进程数无关。

实测（WSL，F-09）：2500 万个非零值（1 万基因×5 万细胞，99 个块，内存路径）写出 `write_expression()` 1 个进程 12.8 s，4 个进程 5.4 s（2.4 倍），指纹相同；带一个 30 个 level 的分组列时 22.9 s 对 16.8 s（分组统计在主进程，约占 10 s，每基因 0.8 ms，未优化）。

结果：流式与非流式的产物**逐字节相同**（同一输入时），数值类型统一为 f32。

**实测（WSL，F-07）**：1 万基因×5 万细胞、2500 万个非零值，值由按块生成的源给出（不在内存里放整个矩阵），预算取非零值数的 1/8（312 万）时，写入过程的 RSS 峰值比开始时高 197 MB；预算取 1/32 时高 135 MB；默认预算（2^26，走内存路径）高 1608 MB；三者指纹相同。1/8 预算下写出 39.2 s，内存路径 38.4 s，1/32 预算 54.4 s（时间含生成源的时间）。内存里已经有 290 MB 的矩阵作源时，分段路径比开始时高约 360 MB，主要是 R 的堆在活数据之上留的回收余量，不随预算变（预算 1/8 和 1/32 都是这个量级），内存路径高 1118 MB。源文件只读一遍。现状里流式有四个前提条件（`inst/builder/build.R:1857-1880`），新设计里任何输入都可以分段写。

### 6.4 现状的问题（设计依据）

本节的"读几遍、写几遍、哈希几遍"原本是读代码得出的；S-20 已用各进程的读写字节数核对（Windows，visium-prostate、xenium-prime、1m 三档走通，eae 构建失败只有读入阶段；数字和方法见 `baseline-builder.md`），与实测不一致处已改在下面的表里。

**用户流程**

| 问题 | 位置 |
|---|---|
| 一个数据集全用默认值，也要点 4 次确认：Finish Checking、Continue to Review、Continue to Build、Build；Review 是只读的独立阶段 | `inst/builder/ui/workflow.R:155-175`、`inst/builder/ui/review_stage.R:181-195` |
| 任何编辑都让"已检查"失效（连改外观也算），然后退回配置页、重新检查、重走 Review | `inst/builder/server/foundation.R:587`、`inst/builder/server/review.R:1351-1381` |
| 输出选项（App 还是只要数据集、初始页、端口、登录）放在 Review 之后，不在"冻结"的内容里 | `inst/builder/server/build.R:109-187` |
| 每次 Build 都要选父目录并新建一个带随机后缀的子目录；登录账户每次重输 | `inst/builder/server/build.R:651-716,459-479` |
| 读入是三层串行（浏览器队列、服务端队列上限为 1、单个后台进程）；预览、读入、构建共用这一个进程 | `inst/builder/server/foundation.R:29`、`inst/builder/www/builder.js:2881-3024` |
| 可选分析只在最终 Build 时运行，分钟级的 marker 或依赖网络的富集出错要到最后才暴露 | `inst/builder/analysis.R:150-230` |
| 预览只抽 1,000 个细胞（空间 5,000），由 Builder 自己的另一套画布代码绘制，与 Viewer 的显示可能不一致 | `inst/builder/preview.R:12-13`、`inst/builder/www/builder-spatial-canvas.js` |
| 从缓存打开的数据集不能编辑，要先读回源文件 | `inst/builder/ui/project.R:845-924` |
| 保存基本靠手动：自动保存只在新增数据集时触发，改配置不触发 | `inst/builder/server/project.R:3218-3259` |

**内部管线**（以一个 5 GB 的 Seurat 文件生成 App 为例）

| 问题 | 位置 |
|---|---|
| 源文件读两遍的说法低估了。实测：快照（把源原样再拷一份，读 1.0 倍源、写 1.0 倍源）发生在 **Save**，不在读入；读入阶段另读 2.3 到 6.5 倍源（RDS）或 2.1 到 2.4 倍（h5ad），因为 Builder 在会话目录里留一份 `object.rds`（xenium 与源逐字节同大，prostate 重新序列化成 4.2 倍源），之后反复读它；RDS 档读入加构建共读 5.9 到 15.4 倍源，1m 达 18.2 倍 | `inst/builder/adapters.R:1627`；实测 `baseline-builder.md` |
| h5ad 为了算身份做一次整文件 MD5。实测与之相符：h5ad 读入阶段读 2.1 倍（1m）、2.4 倍（eae）源；MD5 本身的用时未测 | `inst/builder/adapters.R:413` |
| 所有输入最后都转成 Seurat 对象。实测 Allen 数据打开约 1,300 秒，约九成在这一步，源文件本身 69 秒读完 | `inst/builder/io.R:1926-1946`；实测记录在 `catch\h5ad-stream-profile` |
| 产物写两遍（先写临时目录，再拷进 App，然后删掉临时那份）、完整哈希三遍、读回一到两遍。实测：构建阶段写 2.24 倍（prostate）、2.59 倍（xenium）产物，读 1.67 GB（prostate，扣掉读一遍 `object.rds` 后约 4.0 倍产物），与"两遍写、哈希加读回 4 到 5 倍"相符，未逐文件核对；1m 构建写 12.4 倍产物（流式临时桶文件） | `inst/builder/build.R:2018-2085`、`R/createShinyApp.R:3317-3372`、`inst/builder/app_bundle/request.R:232-543`、`inst/builder/app_bundle/build.R:184` |
| 进程至少七种：界面、数据进程、两个协调进程、两个任务池、Project 的写入与拷贝常驻进程；流式时另有工作进程 | `inst/builder/worker.R:1164`、`inst/builder/server/imports.R:1694-1730`、`inst/builder/async.R`、`inst/builder/project.R:8168-8466` |
| 进程间协议约 950 行，靠 epoch、token、generation、ack 防过期结果 | `inst/builder/worker.R:132-956` |
| Builder 的代码不在包的命名空间里，而是运行时逐个文件加载；为此维护多份文件清单、一套字节码缓存，并在每次构建时核对约 250 个文件的哈希 | `inst/builder/app.R:815-860`、`R/builder_bytecode.R`、`inst/builder/coordinator.R:43-160` |
| `publish.R` 2,969 行，发布主流程约占一成，其余是崩溃恢复、锁和 Windows 路径处理 | `inst/builder/publish.R:2429-2745` |
| Project 两个文件共 14,212 行。缓存的是整份产物，只能整份复用；另有一套只在内存里的复用机制，两套并存 | `inst/builder/project.R`、`inst/builder/server/project.R`、`inst/builder/plan/freeze.R:1237-1382` |
| 打开 Project 后的缓存构建是另起进程把整个构建重跑一遍 | `inst/builder/project.R:6270-6307` |
| 计划可以序列化，但没有对外的无界面执行入口 | `tests/testthat/helper-extra-label-roundtrip.R:59-80` |
| 浏览器和服务器各存一份导入队列和活动状态，靠 nonce、编号映射和握手消息对账 | `inst/builder/server/foundation.R:34-234`、`inst/builder/www/builder.js:37-44` |

**缺陷分布**：2026-10-01 以来触及 Builder 的 fix 提交 95 个，按标题归类（方案作者的归类，未逐个看改动）：Project 18、后台进程与运行时加载 14、读入与格式识别 12、界面与文案 11、检查与默认值推断 10、发布与输出目录 10、与 `.crb` 及附属文件耦合 7、其余 13。前四类里的"Project、进程、发布、产物格式"合计 49 个，约占一半，都落在机器本身而不是数据处理上。

### 6.5 配方

配方是一份 JSON，记录用户的全部选择。结构（版本 1）：

```json
{
  "recipe": 1,
  "name": "my project",
  "datasets": [
    {
      "id": "d01",
      "name": "PBMC",
      "source": {"kind": "file", "path": "D:/data/pbmc.rds", "format": "seurat_rds",
                 "identity": {"bytes": 5368709120, "mtime": "2026-11-02T08:11:09Z", "file_id": "…"}},
      "expression": {"assay": "RNA", "layer": "data"},
      "organism": "hg",
      "meta": {"exclude": [], "rename": {}, "groups": ["seurat_clusters", "sample"],
               "main_group": "seurat_clusters", "colors": {}, "roles": {"nUMI": "nCount_RNA"}},
      "projections": {"exclude": ["pca"], "default": "umap"},
      "spatial": {},
      "analyses": {"percent_mt_ribo": true, "most_expressed": true,
                   "markers": {"mode": "none"}, "pathways": false},
      "attachments": {"tables": [], "images": []},
      "appearance": {},
      "acknowledged": []
    }
  ],
  "output": {"dir": "D:/out", "name": "pbmc_viewer", "kind": "app",
             "initial_dataset": "d01", "initial_page": "projection",
             "welcome": null, "host": "127.0.0.1", "port": 8080,
             "upload_ui": false, "login": false}
}
```

规则：

- 只有普通数据。不得包含密码、运行时状态、从源数据推出来的信息（细胞数、列的取值等，那些在暂存数据集的清单里）。
- 每个可配置项都有默认值的来源：由暂存数据集的清单按固定规则推出（现有规则在 `inst/builder/inspect.R`、`inst/builder/recommend.R`、`inst/builder/plan/defaults.R`，取用）。配方里只记录用户**改过**的和默认值算出后固定下来的选择。
- 源的身份用文件的字节数、修改时间和文件编号，**不做整文件哈希**。身份变了，这个数据集标为"源文件已变化"，由用户决定重新读入。
- 配方有版本号。读到其他版本直接报错，没有迁移代码。
- 字节固定：`eng_recipe_write()` 按 Schema 里的键序写（映射的键按字节序排序），UTF-8、LF、末尾换行，空的可选对象不写；同一配方写出的字节相同。`eng_recipe_edit(recipe, path, value)` 是纯函数：数据集用它的 `id` 寻址，数组整体替换，`value = NULL` 删除该键（默认值重新生效）；改完的配方必须通过检查，否则拒绝（`eng_bad_recipe`）。Schema 是 `inst/cnx/recipe.schema.json`，所有对象都封闭（`additionalProperties: false`），没有密码字段，也没有细胞数、列的取值这类从源推出来的字段（测试按键名核对）。
- 配方的校验是一个纯函数：`(配方, 各数据集的暂存清单) → 问题列表`。每个问题有稳定的编号、级别（阻塞或提醒）、所属的数据集和字段。

#### 6.5.1 配方字段的补充（S-06、S-19 的缺口，按"最少的状态"定）

功能清单（`features/builder-input.md`、`features/builder-output.md`）里每条能力都标了配方路径；上面的示例没有的字段，按下表定。字段的类型和取值范围在 E-01 的 `recipe.schema.json` 里写死；下表与它冲突时以先改的为准并同步另一处。

| 路径（`d.` = `datasets[i]`） | 定法 |
|---|---|
| `d.meta.palette`、`d.meta.colors`、`d.meta.level_order`、`d.meta.rename`、`d.meta.keep` | 调色板名；level 颜色覆盖 `{列: {level: 颜色}}`；level 的顺序 `{列: [level…]}`（B-11，见 6.6 表）；列改名 `{旧名: 新名}`；`keep` 为强制保留的列（旧的"保留元数据列"开关实际不起作用，不再提供，只保留 `exclude`；`keep` 仅在 S-19 确认有意义时再加） |
| `d.meta.roles` | 固定键：`nUMI`、`nGene`、`sample`（各一个列名）、`cell_cycle`（列名的数组，可有多列）。其余角色不设；线粒体、核糖体比例由 `analyses.percent_mt_ribo` 生成的列承担 |
| `d.projections.{exclude, default, linked}` | `default` 同时是"初始显示"（不另设 `initial`）；`linked` 是 Linked views 首次打开时同时显示的投影（名字的数组，非空） |
| `d.trajectories.{exclude, default}` | 轨迹单独一组，不并入 `projections`；轨迹用 `"<方法>/<名字>"` 表示（与 `cnxAssemble()` 一致） |
| `d.content.{exclude, sources}` | `exclude` 是不要的专科内容类别（`marker_genes`、`most_expressed_genes`、`mean_expression`、`enriched_pathways`、`trajectory`、`gene_lists`、`extra_material`、`immune_repertoire`、`hla`、`hla_tcr_motifs`、`spatial`、`trekker`），没列的全带入；`sources.immune_repertoire`、`sources.hla_tcr_motifs` 在有多个来源时记用户的选择（`unified_misc`、`metadata`、`legacy_bcr`、`legacy_tcr`、`attachment`）。旧 Review 阶段的"处置"（preserved、generated、converted、attached、filtered、stored_only）整体取消：带入或不带入只有 `exclude` 一种说法，"生成"和"导入"由 `analyses`、`attachments` 表达，"只存不显示"取消；输出栏的只读摘要由配方加暂存清单现算 |
| `d.analyses.markers` | `{"mode": "none"｜"compute"｜"import", "file": 附件引用}`；`file` 仅 `import` 时有 |
| `d.analyses.{percent_mt_ribo, most_expressed, pathways}` | 布尔 |
| `d.analyses.must_succeed` | 布尔，默认不写。写了 `true` 时这个数据集的分析出错会阻塞构建（BI-A11）；不写时分析出错只是警告（BI-A13），构建照常进行，出错的分析在产物里缺席，并在构建报告的 `left_out` 里记一笔 |
| `d.expression.nomenclature` | 基因按名字还是编号 |
| `d.spatial.split_by`、`d.spatial.reductions` | `split_by` 是 `colData` 的一列，用来把细胞分到 section（SCE 源，`ingest` 的键里有它）；`reductions` 是把哪些降维当作空间坐标的名字数组（SCE 源，同样在 `ingest` 的键里；不给时只认 SpatialExperiment 的 `spatialCoords` 和名为 `spatial` 的降维） |
| `d.spatial.sections` | 要带入的 section 的**名字**（`ingest` 写出的 section 名）子集，不是排除列表（`features/builder-input.md` BI-P01 原写"排除列表"，以装配为准，已改）。不给等于全部有效 section；输出里 section 的顺序是源里的顺序，数组里的顺序没有意义（B-13d 在算键之前排序）；整体不要空间内容用 `content.exclude` 的 `spatial`。**不提供** section 改名和排序（基线没有，Q-014 第 5 条）；以下所有按 section 记的键（`images[].section`、`transform`、`point`、`roi`）都用同一个名字寻址 |
| `d.spatial.sample_column`、`d.spatial.roi_column` | 元数据的列名（必须是保留的分类列），装配时写进清单顶层 `spatial.sample_column`、`spatial.roi_column`，Viewer 的 Sample、ROI 选择只认这两个声明。**默认**（6.5.2）：`sample_column` 取 `sample`、`sample_id`、`orig.ident`，`roi_column` 取 `sample_roi`、`roi`、`roi_id`、`region_of_interest`（都不分大小写，按这个顺序取第一个存在的、没被 `meta.exclude` 排除的分类列，与旧 Viewer 的猜法相同；一个也没有就不声明）。写了就按写的；写的列不存在、被排除或不是分类列是阻塞问题（B-13f 登记，编号由它定）。只影响 `assemble` 和 `package` |
| `d.spatial.images` | `[{section, label, file, range, align, region}]`。`section` 是 section 名，`label` 是图片名（同一 section 内不为空、不重名，BI-P12）。**`file` 是对象（`{path, identity}`，PNG、JPEG；TIFF 类由 VIV 组）**：这是配方里加的图，装配把它放到该 section 后面（`label` 不能与源自带的图重名）。**`file` 是 `null` 或不写**：指该 section 里源自带、名叫 `label` 的图（Visium 的图等），只能改它的 `align`（以及 VIV 的键），没有"隐藏源图片"的键（旧 Builder 的"Remove image"也只对上传的图有效，Q-014 第 6 条）；这类条目写了 `range` 没有意义，是 BI-P14 的编辑时拒绝。一张图用到所有 section（BI-P05）= Builder 展开成每个 section 一条，`file` 相同、`range` 和 `align` 各自记，配方不加共享键（59 个 section 时有 59 条）。大图可用 `url` 代替 file（限 output.remote_image_hosts）；`link` 布尔值仅用于本地 TIFF。`channels` 按原通道名称索引，可设 color、label、visible、min、max、colormap。`registration` 是像素到切片的六元素 affine 或 {format: xenium 或 merscope, file: {path, identity}}，与 range 互斥。矩阵文件按行存 3×3 齐次矩阵，Xenium 从图像像素映到 Xenium 像素，乘 0.2125 转为微米；MERSCOPE 从微米映到图像像素，取逆。先配准再做 align。无显式放置时在物理尺寸和像素尺寸之间按细胞范围选取。 |
| `d.spatial.images[].range` | `{mode: "pixels"｜"units"｜"cell_box"｜"fit", per_pixel}`，`per_pixel` 只在 `units` 时有且必须有，> 0。不写等于 `{mode: "fit"}`（B-13a，旧 Builder 的默认：等比适配并居中；`cell_box` 两个方向各自铺满，会拉伸，是最后手段）。公式见 4.8.2。成像数据（Xenium）的图靠 `align`，不靠 `range` |
| `d.spatial.images[].align` | `{dx, dy, scale_x, scale_y, rotation, flip_x, flip_y, opacity}`，全部可省，只写和默认不同的（"Reset"即删掉整个对象）。Builder 通过文件选择器或 set_picture 新增普通 PNG、JPEG 时显式写入 opacity = 0.8，沿用旧版底图初值。替换文件保留原设置。直接提供配方而未写 opacity、重置后、显微图未指定时仍为 1。单位、默认值、顺序、公式、数值例子见 4.8.2：`dx`、`dy` 是 section 坐标单位的实数，**不取整**；`scale_x`、`scale_y` > 0，默认 1；`rotation` 度，正值在屏幕上逆时针（与 `transform.rotation_degrees` 同向、与旧 Builder 同向），`dy` 正值向上，绕图片中点；`opacity` 0 至 1，默认 1（旧 Builder 默认 0.8，不保留，Q-014 第 1 条）。点的大小和不透明度**不在这里**（旧记录里两者放在一起，新配方分开记，见 `point`） |
| `d.spatial.images[].region` | 这张图只属于该 section 的哪个 ROI：`spatial.roi_column` 的一个取值（字符串）。不写是整个 section 的图。`rgb` 图装配时由它算出清单图片的 `roi` 外框（4.8）；`tiled` 图原样写进 `region`（4.8.1）。要有 `roi_column`，否则是阻塞问题 |
| `d.spatial.coordinate_scale` | 按切片名指定有限正倍数，默认 1。导入时以保留细胞的坐标范围中心为支点缩放细胞、轮廓和分子。保留原始底图的配准，重新计算坐标范围。改变倍数使导入缓存失效。 |
| `d.spatial.transform` | `{<section 名>: {rotation_degrees, flip_x, flip_y}}`，全部可省：这个 section 打开时视图的初始朝向，写进清单 `presets` 的同名三项（4.8）：**点和图一起转**，不改坐标，不改图和点的相对位置。要把图和点的相对位置转一个角度，用 `images[].align` |
| `d.spatial.point` | `{<section 名>: {point_size, point_opacity}}`，`point_size` 1 至 20、`point_opacity` 0.1 至 1，都可省，没写就没有预设（Viewer 用 `defaults`）。写进清单 `presets` 的同名两项（4.8）。单位同 `appearance.point_size`、`appearance.point_opacity` |
| `d.spatial.roi` | `{<section 名>: {<ROI 列的取值>: {rotation_degrees, point_size, point_opacity}}}`，全部可省，范围同上。写进清单 `presets.rois`（4.8）。旧版把 ROI 当作"一个区域矩形"的想法（旧 schema 的 `rect`）取消：基线的 ROI 是 ROI 列的**取值**，设置按 section 再按取值存。需要 `roi_column` |
| `d.attachments.{tables, images, immune, hla}` | `tables`：`[{file, sheet, name}]`；`images`：`[{file, name}]`；`immune`、`hla`：`[{file}]`（用户另外提供的免疫组库文件、HLA 分型表）。`file` 都是 `{path, identity}`，身份与源相同 |
| `d.appearance` | `{point_size, point_opacity, variable_to_compare}`，并在清单 `defaults` 里有对应项（第 4.5 节）。可选 display.cell_percent 和 display.spatial_cell_percent 取 10 至 100，分别是通用和 Spatial 首次显示比例（百分数）。Spatial 未填时沿用通用值，通用值未填时为 100。仅设置有比例控件的点图，既有视图及用户操作优先。全量数据保留，使用绘制时的掩膜，不更改导出数据 |
| `d.acknowledged` | `[{"code": "BI-C07", "fact": "<依据的事实的短字符串>"}]`；依据的事实变了，同一编号作为新问题重新出现 |
| `output.kind` | `"app"` 或 `"datasets"`；`output` 里的键全部可省（`dir`、`name` 没有默认值，缺它们是 E-15 的阻塞问题，不是 Schema 错误） |
| `d.source` | `{kind:"file", path, format, identity}`、`{kind:"upload", path:"sources/<名>", format, identity}`、`{kind:"example", id}`、`{kind:"object", id, format:"seurat"|"sce"}`（内存里的对象，只给导出函数用，见 6.2）；文件的 `format` 取 `seurat_rds`、`seurat_qs2`、`sce_rds`、`sce_qs2`、`h5ad`、`h5mu`、`spatialdata`；`identity` 是 `{bytes, mtime, file_id}`，目录形式的源另有 `files`（E-06 定义） |
| `d.expression.nomenclature` 取值 | `name`（基因名）或 `id`（基因编号） |
| `output.max_upload_mb`、`output.login_timeout_minutes` | 前者仅 `upload_ui` 为真时有意义（封闭 App 固定不接受上传）；后者默认 15，范围 1 至 1440 |
| `output.linked_image_dirs` | 字符串数组：允许 Viewer 读取"只记路径"的图像的目录（第 4.8.1 节），默认空；写进 `config.json`，`launchCerebro(linked_image_dirs = )` 可覆盖 |
| `output.remote_image_hosts` | 字符串数组：允许远程图像（第 4.8.1 节）的主机名，只写主机名，带用户名或口令的网址一律拒绝；默认空，即不允许任何远程图像。写进 App 的 `config.json`，`launchCerebro(remote_image_hosts = )` 可覆盖（决定 28） |
| 取消的旧项 | `display_mode`、`spatial_image_storage`（图片是资源，每种 `kind` 只有一种存法）、`cell_barcode` 保留名、Review 阶段每项内容的状态、免疫组库标签页开关（由暂存清单有什么推出） |

校验级别的两处改判（旧为阻塞，新为提醒）：缺质控列（nUMI/nGene）、没有任何投影。特征名重复时第二个起加 `.1`、`.2` 并提醒；空特征名丢弃并提醒；Ensembl 版本后缀原样保留。

#### 6.5.2 默认值（E-14，`R/eng_defaults.R`）

`eng_default_dataset(manifest, layers, features, source, taken)` 是纯函数：读暂存清单（`ingest` 片段的 `fragment.json`）、探测结果的 `layers` 和基因名，返回一份数据集配置的默认值；不打开任何数组，也不读源文件。`eng_fill_defaults()` / `eng_recipe_resolve()` 把默认值填进配方里**没写**的字段（写了的保持原样，空数组也算写了）。装配前（E-16）用它把默认值固定下来，所以步骤的键里用到的是真正生效的值。

| 项 | 规则 |
|---|---|
| `name` | 文件名去掉扩展名；示例用它的 id；与已有名字重复（不分大小写、不计首尾空格）加 ` (2)`、` (3)` |
| `expression` | `assay` 取 `default_assay`，没有取第一个；`layer` 用 `eng_default_layer()`（与 `expression` 步骤同一个函数） |
| `organism` | Ensembl 编号占一半以上：`ENSG` 占 80% 以上为 `hg`，`ENSMUSG` 占 80% 以上为 `mm`；否则取至多 200 个字母开头的名字：全大写占 80% 以上为 `hg`，首字母大写其余小写占 60% 以上为 `mm`。认不出不写（等于 `other`） |
| 分组候选 | 分类列，且不是质控名（`nCount_*`、`nFeature_*`、`percent.*`、`*score` 等），非缺失的取值数在 2 到 100 之间且少于细胞数。数值列永远不是候选（CNX 里数值列不能分组） |
| `meta.groups` | 候选里名字属于 `seurat_clusters`、`cell_type`、`celltype`、`cell_class`、`annotation`、`clusters`、`cluster`、`leiden`、`louvain`、`sample`、`orig.ident` 的，按这个顺序；一个也没有就取第一个不是网格序号（`array_row`、`x`、`y` 等）的候选，全是网格序号取第一个 |
| `meta.main_group` | `groups` 的第一个 |
| `meta.roles.nUMI`、`nGene` | 数值列（或取值全是整数的文本列）里名字合乎模式的：先 `nCount_<assay>` / `nFeature_<assay>`，再 `nUMI`、`nGene`、`nCount_RNA`、`total_counts`、`n_genes_by_counts` 等常见名，再按清单顺序的第一个 |
| `meta.roles.cell_cycle` | 候选里名字含 `cell_cycle`、`cellcycle` 或 `phase`（前后是分隔符或首尾）的全部 |
| `meta.palette` | 有候选分组列自带颜色为 `dataset`，否则 `cerebro` |
| `projections` | `default`：第一个 UMAP，否则第一个 t-SNE，否则第一个；名字含 `pca` 的列入 `exclude`，全是 PCA 时都留 |
| `spatial.sample_column`、`spatial.roi_column` | 数据集有 section 时：取清单里不在 `meta.exclude` 里的分类列，名字不分大小写地等于 `sample`、`sample_id`、`orig.ident`（Sample）或 `sample_roi`、`roi`、`roi_id`、`region_of_interest`（ROI），按这个顺序取第一个；没有就不写（B-13a，旧 Viewer 的猜法搬到 Builder 里，Viewer 只读清单里的声明） |
| `spatial.images[].range` | `{mode: "fit"}`（4.8.2） |
| `analyses` | 全部默认关闭，不写 |

与旧 Builder 的差异（只列出，不兼容）：整数型数值列不再是分组候选（旧版可把取值少的整数列当分组；CNX 的数值列不能分组）；取值数上限 100 与旧版相同，但"几乎每个细胞一个值"（取值数不少于细胞数）明确排除；`organism` 认不出时不写，而不是写 `other`；PCA 的处理由"默认不勾选"变为配方的 `exclude`。分组判断所需的统计量（每列各 level 的细胞数、有无颜色）全部来自 `ingest` 写进清单的 `counts`、`colors`、`na_level`，超过 256 个 level 的列只有计数没有名字，这类列既不能当分组（超过 100）也不参与质控列的文本数字判断。

#### 6.5.3 问题列表（E-15，`R/eng_issues.R`）

`eng_issues(recipe, staged)` 是纯函数，返回数据框：`code`（`BI-<域><nn>`，稳定）、`level`（`blocking` 或 `warning`）、`dataset`、`field`、`message`、`fact`、`acknowledged`。不读文件、不开数组；配方或暂存清单一变就重算（1,000 列的数据集实测约 14 毫秒，验收为 50 毫秒内）。

`staged` 按数据集 id 给出暂存里已知的东西，每项可省：

| 项 | 内容 |
|---|---|
| `source` | `{state, detail}`；`state` 取 `ok`、`unknown_format`（S01）、`missing`、`directory`、`unreadable`（S02）、`empty`、`truncated`（S03）、`missing_package`（S04，`detail` 是包名）、`not_single_object`（S05）、`changed`（S06，提醒）、`moved`（S07）。`eng_source_state(source, read_before)` 只看文件系统给出其中能判断的几种（不存在、目录、空、不可读、身份变了；读过的文件不见了是 `moved`）。源有阻塞状态时，该数据集不再做别的检查 |
| `manifest`、`layers`、`features` | `ingest` 片段的清单、探测的层、基因名；没有时只做与它们无关的检查。默认值（6.5.2）由它们现算，配方里没写的字段按默认值判断；配方 `meta.exclude`、`projections.exclude` 里的列和投影不参与默认值 |
| `cells`、`expression`、`counts` | 细胞名缺失/重复的个数（C01）；矩阵里非有限值、重复和空的基因名的个数（C05）；没有整数计数层时为 `FALSE`（A10，勾选了线粒体核糖体比例时） |
| `files` | 按路径给导入 marker 的表：`columns`、`levels`（多 level 来源的 level 列的取值），用于 K14、K19 |
| `problems` | 各步骤在内容里发现的问题：`{code, field, message, fact, content?}`。空间 section、免疫、HLA、Trekker、附加表、图片、marker 表、分析失败（P02、P11、P13、P14、P20、I02、I03、I20、T12、A11、K10 至 K12、X03、X04）由这里带入 |

规则：
- 一个内容类别被 `content.exclude` 列出时，属于该类别的问题（P*、I*、T12 带的 `content`）不出现——"不带入"是清单里给出的出路。
- 提醒（`warning`）在配方 `acknowledged` 里有同编号且同 `fact` 的条目时 `acknowledged` 为真；`fact` 变了就不再匹配，问题重新出现。阻塞问题永远不算已确认。
- 配方内部能判断的：S08（名字为空或与前面的重名）、S09、M03、M05（被引用的列被排除、不在文件里、不是分组候选，或主分组不在分组里）、M06、M07、J04 至 J06、P12、P15、A10（pathways 要有 marker；percent_mt_ribo 要有整数计数层：暂存层不是计数时由步骤读源的 `counts` 层补，见 6.6.5；物种须为 hg 或 mm）、K13 至 K19。
- 质控列（nUMI、nGene）缺失是提醒 C09（6.5.1）；物种识别不出是 C07，勾选了依赖物种的分析（`percent_mt_ribo`、`pathways`）时升为阻塞 C06。
- 清单里标为"说明""删除"的条目（M11、M12、M13、M14、J07、P16、P17、I21、I22、T10、T11、A12、X05、C08）不进问题列表。
- 级别表在 `ENG_ISSUE_LEVELS`，不在表里的编号是调用方的错（`eng_bad_plan`）。

### 6.6 步骤、缓存与复用

每个数据集的构建是下面这些步骤。每一步的结果是若干 CNX 资源，放在缓存里，以这一步的**输入键**命名。

| 步骤 | 做什么 | 输入键由什么决定 | 代价 |
|---|---|---|---|
| `probe` | 读文件头：格式、细胞数、基因数、有哪些 assay 和 layer、元数据列名 | 源的身份 | 秒级 |
| `ingest` | 写出细胞名、**全部**元数据列、**全部**降维坐标、空间坐标与图片、轨迹、免疫、HLA、Trekker 等源里自带的内容 | 源的身份、适配器版本 | 秒到分钟 |
| `expression` | 写表达块、基因索引、默认分组列的分组统计 | 源的身份、assay、layer、分块参数、默认分组列（名字与内容哈希，见 6.6.3） | 最贵 |
| `groupstats` | 为配方里、不在默认分组列里的分组列算分组统计（读表达块） | `expression` 的键、该列内容的哈希 | 中 |
| `analysis:<名>` | marker、富集、线粒体与核糖体比例、最高表达基因 | 所依赖步骤的键、分析参数 | marker 分钟级 |
| `attach` | 用户另外提供的表、marker 文件、图片 | 文件身份、导入参数 | 秒级 |
| `images` | 把 `tiled` 图片的原文件流式拷进缓存（固定缓冲，一遍读一遍写，读的同时算 MD5，不解码像素；`link` 和远程图像不做这一步） | 各文件的身份（字节数、修改时间、文件编号）、格式 | 几 GB 的图是分钟级，受磁盘限制；可提前在后台做；报告记字节数和耗时 |
| `assemble` | 按配方挑选和改名资源，写清单，得到 `.cnx` | 以上各键加配方里与该数据集有关的全部字段 | 秒级 |
| `package` | 写 App 的 `config.json`，放入各数据集目录，发布 | 各数据集的指纹加输出选项 | 秒级 |

规则：

- `ingest` 写出的是"暂存数据集"：源里有的全部内容，不做取舍，**唯一的例外**是 6.6.2 里说的两类文本列（和细胞名完全重复的列、每个细胞一个互不相同的大字符串的列）：它们不可能用作分组，写出来只会拖慢构建和读取，所以 `ingest` 跳过并记下列名和原因。其余的取舍（排除哪些列、改什么名、用什么颜色、默认投影）只在 `assemble` 时按配方进行。所以**改名、改颜色、换默认投影、排除一列，只重跑 `assemble`**，不碰源文件，也不重写任何数组。
- 缓存目录：`<缓存>/res/<输入键>/` 下是资源文件和一份资源描述。有 Project 时缓存在 Project 目录里，否则在会话的临时目录里。缓存可以随时整个删掉，代价只是重算。
- `assemble` 把缓存里的资源放进数据集目录时，同一个卷上用硬链接（文件系统支持时用写时复制），否则拷贝。资源写成后不可修改，链接是安全的。
- 输入键相同就不重算。结果按键登记，所以同一步被请求两次、或结果在配方改掉之后才回来，都不需要特殊处理：没人再引用的键留在缓存里，由清理逻辑回收（保留当前配方引用的全部键和最近用过的若干个；可设容量上限）。
- **提前计算**：`ingest` 完成后，`expression` 立刻在后台开始（assay 和 layer 取默认值）；分析在用户勾选后立刻开始。用户改了 assay 或 layer，就取消正在跑的那一步并按新键重跑。磁盘空间不足时不提前算，等用户点构建。
- 显微图的原文件和别的资源一样进缓存（步骤 `images`），`assemble` 同卷时硬链接、跨卷时拷贝（那时几 GB 要多写一遍，报告里记）；只改名、改颜色时 `images` 的键不变，不重拷。
- 分析步骤的输入是暂存数据集（表达块加分组列），不是源对象。需要 Seurat 对象的分析函数在步骤内部临时组装一个最小的对象，用完即弃。结果必须与数值参考一致。

效果：

| 操作 | 重跑的步骤 |
|---|---|
| 改数据集名、列名、颜色、默认投影、外观、作者预设 | `assemble` |
| 新增一个分组列 | `groupstats`（该列）、`assemble` |
| 勾选 marker 分析 | `analysis:markers`、`assemble` |
| 换 assay 或 layer | `expression`、依赖它的分析、`assemble` |
| 源文件变了 | 全部 |
| 什么都没改再点一次构建 | 无（指纹相同，直接复用上次的数据集目录） |

#### 6.6.2 `probe` 与 `ingest` 做什么（E-08，`R/eng_ingest*.R`、`R/eng_steps_probe_ingest.R`）

两步都从配方的 `source` 打开源：先核对身份（`eng_identity_changed()`），变了就报 `eng_source_changed` 并说明哪个字段变了，不读；`kind = "example"` 取包里 `inst/extdata/examples/<id>.*`。

- `probe`：写 `probe.json`：格式、适配器种类、细胞数、assay 和 layer、元数据列名和类型、降维名和维数。不读矩阵，不读图片。
- `ingest`：写 `fragment/`（`cnxWriter(fragment = TRUE)`），不做取舍（唯一的例外见下面"元数据"一条），写进去的是：
  - **元数据**：全部列，按源的顺序，**除了跳过的文本列**（`eng_ingest_skip_reason()`，规则照旧导出的 `.exportShouldSkipExtraMetaColumn`，E-26 追加）：细胞数不少于 1000 的数据集里，字符或因子列，若（a）与细胞名逐个完全相同（因子则每个细胞一个水平），或（b）在内存里占 16 MiB 以上、且不同取值数既大于 2000 又大于细胞数的十分之一，就不写、不排序。原因：每细胞唯一的大字符串（例如 eae 的 `x_exterior`、`y_exterior`，每个细胞一个多边形轮廓的坐标串）不可能用作分组，写出会拖慢构建和读取（eae 的 ingest 里排序这两列占大头）。跳过的列名和原因（`metadata column <名> left out: duplicate cell_barcode` 或 `oversized high-cardinality string column`）记在 `ingest.json` 的 `left_out` 和构建报告 `datasets[].left_out` 里，不静默丢。分组列在 ingest 时还没有选定，所以若配方选了被跳过的列做分组，会得到 BI-M05（"该列不在文件里"，`columns` 取自暂存数据集）；`group_colors()` 里的颜色跟着对应的列（颜色对不上 level 时丢颜色、列照写，记一条说明）。不是向量的列不写。缺失值按写入器的规则成为 `N/A` level。**不声明分组列**：哪些列是分组列由 E-14 推断、配方决定，表达步骤带上自己需要的分组列。
  - **投影**：2 维或 3 维的降维（写入器只收这两种）；其余（PCA 等）记一条说明不写。**某个 section 的坐标来自的那个降维**（源适配器的 `from` 写 `reducedDim.<名>`）不再作为投影写一遍，坐标在 section 里。
  - **section**：每个 section 的点按细胞名对到数据集的行，不在数据集里的点丢掉并说明；行按升序排（写入器要求）；图片、边界、分子点原样交给写入器（`tiled` 图片的原文件由写入器拷入，`ingest` 不读像素）；`expr` 不填（特征空间由组装解析）。
  - **表**：`marker_genes`、`enriched_pathways`（按方法和分组）、`most_expressed_genes`、`tree`；源给的是一句话（"没有找到"之类）时写一张空表并标 `no_markers_found` 或 `no_pathways_found`。`mean_expression` 不写（它由表达矩阵给出）。
  - **轨迹**：每个（方法，名字）一条：`meta` 的行名是细胞名，坐标取 `pseudotime`、`state` 之外的前两列，边取 `source_dim_1/2` 和 `target_dim_1/2` 四列；行名对不上细胞时，行数等于细胞数才按位置，否则这条不写并说明。
  - **免疫组库**：源的统一组库（`immune_repertoire`，按样本的表）经现有的整理函数后交给 `add_immune()`；旧的分开的 TCR、BCR 表**不读**（E-13 作为附加输入导入）。
  - **HLA**：有分型且有带 T 细胞链的组库时 `add_hla()`（要 `igraph` 和 `stringdist`；缺包或不满足条件时记说明，分型表照写成 `hla_typing`）。`metadata` 不传，所以节点属性里没有按分组列的汇总；是否需要在组装时补，留给 E-16。
  - **Trekker**：旧 Trekker 槽的字段（0–255 的字节值还原成真实值）、QC、Moran、证据图和示例图；旧槽里的图片不带入。
  - **附加材料**：`extra_material` 里的表和图写成 `extra_table`、`extra_plot`。
  - 没写进去的东西和原因记在 `ingest.json` 的 `left_out`（一行一条），不静默丢。
- 暂存数据集的用法：片段单独 `cnxAssemble()` 就是一个没有表达矩阵的数据集，通过 `validateCerebro(level = "full")`（测试这样做）。

#### 6.6.3 `expression` 做什么（E-09，`R/eng_steps_expression.R`）

从源读 `expression.assay` 的 `expression.layer`（配方没写就取源自己的默认：assay 取适配器的 `default_assay`；layer 在这个 assay 的可用层里按 `data`、`logcounts`、`X`、`counts` 的顺序取第一个，都没有取第一个），交给写入器的 `write_expression()`，写成 `fragment/`：细胞名、**配方当时的分组列**（`meta.groups`，以 `group = TRUE` 写入）、表达块、基因索引、这些分组列的分组统计。矩阵名取 assay 名，清单里记 `assay` 和实际读的 `layer`。

- **它算哪几列的统计，由键决定，与配方的 `meta.groups` 无关**（GB-01；之前这几列取运行时的 `meta.groups`，键里没有，同一个键的结果可以带不同的统计）。这几列是 `ingest` 结果里的**默认分组列**：`eng_default_groups(eng_group_candidates(清单))`，不应用 `meta.exclude`（所以只由源决定，用户排除一列不改键），按名字的字节序排；每列带它内容的哈希（取自 `ingest` 片段的清单）。它们作为从配方之外传入的值（`eng_expression_input()`）进键、也交给步骤（`ctx$input`）；没有可作分组的列时没有这个值。`eng_plan_with_cache()` 从缓存里的 `ingest` 结果取这个值，所以 `expression` 在 `ingest` 之后才有确定的键（提前计算本来就是 `ingest` 之后才要它）。
- **选了方案 (a) 的一个变体，没有选 (b)**：(b)（`expression` 不算任何统计，全部交给 `groupstats`）会让默认路径每个数据集多一步 `groupstats`、把表达块再读一遍（visium-prostate 15.8 秒、xenium-prime 55.4 秒，负载下），与 GB-04 冲突；(a) 的原样（把配方的 `meta.groups` 放进键）会让"新增一个分组列"重算 `expression`（1m 要 1,000 秒以上），与下面的效果表冲突。所以键里放的是**默认分组列**而不是配方的分组列：默认路径（分组列就是默认值）没有 `groupstats`，配方里多出来的列仍由 `groupstats` 补，`expression` 的键不变。
- 配方的分组列与默认分组列的关系：配方的分组列在默认分组列里的，统计已在块里，不排 `groupstats`；不在里面的（用户加的列，或排除了默认列之后补上来的列），排 `groupstats:<列>`（`eng_build_inputs()` 比较片段清单里已有的统计）。默认分组列里配方没用的，统计留在缓存里，装配只取配方的分组列（`asm$group_ids`）。代价：直接给了不在默认分组列里的分组列的配方（例如 `exportFromSeurat(groups = )`），每个这样的列比以前多一个 `groupstats` 步骤，多读一遍表达块。
- 内存里的矩阵和分段源走同一个写入算法，结果逐字节相同（片段里除了 `build.json` 的创建时间，没有别的差别；测试用 `cerebro.eng_stream_nnz = 1` 加很小的 `cerebro.cnx_expr_budget` 强制分段，与整块读入比较整个目录）。
- 配方里指的 assay 在源里没有、或分组列不在源里时，步骤以 `eng_step_failed` 失败，原因里写明。

#### 6.6.4 `groupstats` 做什么（E-10，`R/eng_steps_groupstats.R`、`R/cnx_writer_groupstats.R`）

给一个后来才有的分组列补各基因在各 level 上的均值和表达比例，不读源：把 `ingest` 和 `expression` 的片段装成一个暂存数据集，从里面读该列的取值和表达块，按 256 个基因一批算 `X %*% 指示矩阵`（均值的和）和 `(X != 0) %*% 指示矩阵`（非零细胞数），除以 level 的细胞数；没有细胞的 level 写 NaN（与 `write_expression()` 一致）。

- 结果是一个**只含统计的片段**：该列（`group = TRUE`）加 `add_group_stats(expression, column, mean, pct)` 写出的 `groupstats/<表达id>/<列id>.mean|pct.f32`，清单里是一条 `stats_only` 的表达条目。`add_group_stats()` 只在片段模式可用，列必须已用 `group = TRUE` 加入，矩阵形状必须是 基因数 × level 数。
- `cnxAssemble()` 不把只含统计的条目当成特征空间，而是把它的统计并入同名特征空间的 `groupstats`（同一列已有统计时，先出现的片段为准）；如果没有任何片段带这个特征空间，装配以 `cnx_inconsistent` 失败。
- 与"表达步骤里同时算"的结果逐字节相同（测试删掉源后跑，再与同时算的结果比较）。列不是分组列（如数值列）时步骤以 `eng_step_failed` 失败，原因里写列名。

#### 6.6.5 两个只读表达块的分析（E-11，`R/eng_steps_analysis.R`）

两步都不打开源：把依赖步骤的片段装成暂存数据集（`eng_staged_open()`，放在步骤目录的 `scratch/`，用完删掉），从表达块算。结果各是一个片段。

- **`analysis:percent_mt_ribo`**（读 `expression`）：每个细胞里线粒体基因、核糖体基因的计数和占该细胞全部计数的比例，写成数值列 `percent_mt`、`percent_ribo`（0–1），旧 `addPercentMtRibo()` 的同一个量（测试用同一个 Seurat 对象对照，容差 1e-5，差来自 f32）。基因表是 `inst/extdata/genes_<mt|ribo>_<hg|mm>_<name|ensembl>.tsv.gz`；`expression.nomenclature` 是 `id` 时用 Ensembl 那张，数据里的标识符去掉 `.<数字>` 版本后缀再比，基因表里有而数据里没有的不算。找到的基因按基因表的顺序写成基因列表 `mitochondrial_genes`、`ribosomal_genes`（`add_gene_lists`）。**计数从哪里来（FP-08，Q-008）**：先看暂存的那一层，是计数（非负整数）就直接用，不多读一遍源；不是计数（默认的 `data` 层是归一化的）时，这一步**自己**再打开 `source`，读 assay 的 `counts` 层，只累加每个细胞的总计数和线粒体、核糖体基因的计数和，不把这一层写进暂存数据集，也不改 `expression.layer`。所以用户勾选这个分析不必手改 `expression.layer`，`analysis:markers` 仍在暂存的归一化层上算（与旧实现相同：基因集合与 marker 在归一化层、占比在计数层）。源里没有 `counts` 层、或那一层不是整数时，步骤失败并说明原因（"关掉 percent_mt_ribo，或换一个有计数的来源"）。**代价**：只对"勾选了且暂存层不是计数"的数据集多读一遍源（决定 19 的一处例外，原因是旧行为要求占比取自计数而 marker 取自归一化层，两者不能共用一层）；默认配置（不勾选）仍是读一遍，S-20 的文件访问次数里要把这种数据集单列测定（未测）。
  - 物种只支持 `hg`、`mm`；别的（含没有）以 `eng_bad_recipe` 失败。
  - **只对原始计数有意义**：暂存的那一层只要有负数或非整数，步骤以 `eng_bad_recipe` 失败，原因里写层名并提示改 `expression.layer` 或关掉这个分析。这是旧 `.getValidatedExpression(…, "counts")` 的对应：新引擎只存一层表达，所以勾选这个分析时配方的 `expression.layer` 必须是计数层（默认值推断 E-14 与 Builder 要据此选层或提醒）。
  - 某一类基因在数据里一个都没有时，不写那一列和那个基因列表，原因记在 `analysis.json` 的 `left_out`（旧实现写全 0 的列和一句"没有找到"的文字，不沿用）。总计数为 0 的细胞该列为 NA。
  - 基因列表在装配里只能由一个片段带（4.11），所以以后 `attach`（E-13）和装配（E-16）要把各片段的基因列表合并，而不是让它们互相冲突。
- **`analysis:most_expressed`**（读 `ingest`、`expression`）：只对 `meta.main_group` 这一列（旧 Builder 对勾选的每个分组都做，新规格只留主分组）。每个有细胞的 level 取前 100 个基因（不足就全部；并列保持基因顺序），值是该基因在这个 level 的平均表达除以全部基因平均表达之和，写成表 `most_expressed_genes`，键 `{group: <列>}`，列是 `<列>`、`gene`、`pct`，`metric` 是 `share_of_expression`，`group_by` 是列名。对计数层这就是旧 `getMostExpressedGenes()` 的"占该组全部转录本的比例"；对别的层是占该层表达总和的比例。平均值取表达步骤已经算好的分组统计，没有（这一列是之后才选的主分组）就从表达块算（取 f32 舍入值，两条路径的表一致）。
  - 没有主分组、列不存在、列是数值列，都以 `eng_bad_recipe` 失败。

#### 6.6.6 marker 与富集（E-12，`R/eng_steps_markers.R`）

决定 19 的落实：Seurat 的 `FindAllMarkers()` 要 Seurat 对象，所以只在 `analysis:markers` 步骤**内部**，把暂存数据集的表达（整层，基因 × 细胞）和分组列装成一个最小的 Seurat 对象（一个名为 `RNA` 的 assay，暂存的那一层当作它的 `data`），不转任何别的东西。

- **`analysis:markers`**（只在 `analyses.markers.mode = "compute"` 时有；导入的 marker 由 `attach` 写）：对 `meta.groups` 的每一列调用 `FindAllMarkers()`，参数与旧 `getMarkerGenes()` 相同（只取上调、`min.pct` 0.70、`logfc.threshold` 0.25、`return.thresh` 0.01、`wilcox`），写成表 `marker_genes`，键 `{method: "cerebro_seurat", group: <列>}`，第一列是分组列，第二列 `gene`，其后是 Seurat 的各列；物种是 `hg` 或 `mm` 时加 `on_cell_surface`。没有 marker 时写零行的表，状态 `no_markers_found`。分组列的缺失值（暂存数据里的 `N/A` 水平）不参与比较；不足两个水平的列不写表，原因记在 `analysis.json` 的 `left_out`。基因名里的 `_` 在 Seurat 里写作 `-`，结果里换回原名；两个名字只差这一点时步骤失败并指出。
- **与旧实现的一致性**（决定 19 的改判条件）：同一份归一化表达上，新旧结果的基因集合、分组水平和 `on_cell_surface` 完全相同，数值列（`p_val`、`avg_log2FC`、`pct.1`、`pct.2`、`p_val_adj`）在相对容差 1e-4 内相同（差来自暂存的 f32）；测试用同一个 Seurat 对象的 `NormalizeData` 结果对照 `getMarkerGenes()`。**不需要改判**：不必为 marker 保留完整的 Seurat 对象。marker 用的是暂存的那一层：配方选了计数层时，`avg_log2FC` 是计数的对数倍数变化，要得到旧的结果，`expression.layer` 要是归一化的层。
- **`analysis:pathways`**：把每个 marker 表里每个分组水平的基因发给 Enrichr 的九个库，取校正 p 值 ≤ 0.05 的条目，每库最多 100 条（并列都留，与旧 `getEnrichedPathways()` 相同），写成表 `enriched_pathways`，键 `{method: "<marker 方法>_enrichr", group: <列>}`，列顺序是分组列、`db`、Enrichr 的各列；没有 marker 或没有条目通过的分组写零行的表，状态 `no_pathways_found`。marker 表取自 `analysis:markers`，导入 marker 时取自 `attach`（所以 `attach` 排在分析步骤之前，且 `analyses.markers.mode = "import"` 时一定有）。
- **联网的错误**：Enrichr 的地址是选项 `cerebro.enrichr_url`（默认 `https://maayanlab.cloud/Enrichr`，不进键）。发第一个请求前先探一次地址（超时 15 秒），连不上就以 `eng_enrichr_unreachable` 失败，消息里有地址；之后每个请求最多三次，答案格式不对（不是各库的表）以 `eng_enrichr_failed` 失败。旧实现在这两种情况下把该分组悄悄当成"没有通路"，新实现不这样：没有网络就是错误，不是空结果。每个请求自带 60 秒超时，所以不会挂起。

#### 6.6.7 `attach`：用户另外提供的东西（E-13，`R/eng_steps_attach.R`、`R/eng_attach_table.R`）

读配方里的附件，检查，写成一个片段。**依赖 `ingest`**：片段要有细胞名（免疫组库要对条形码），marker 导入要对分组列的水平；所以源变了，`attach` 也重做（旧规格写"不含 `attach`"，改成经 `ingest`），它很快，不读表达。附件的文件身份（`file.identity`）与源的处理一样：变了以 `eng_source_changed` 失败，文件没了以 `eng_bad_attachment` 失败。

| 配方 | 写成 | 规则 |
|---|---|---|
| `attachments.tables`（`[{file, sheet, name}]`） | 表 `extra_table`，键 `{name}` | 格式 `.csv`、`.tsv`、`.txt`、`.xls`、`.xlsx`、`.xlsm`。分隔符：`.tsv` 是制表符，其他看首行里逗号、分号、制表符哪个最多；分号分隔时小数点是逗号。所有单元格先按文本读，一列的值全部无损才转成数字（前导零、十六进制、位数太多的保持文本）；制表符文件不处理引号，其他文件有未闭合的引号就报错。Excel 的 `sheet` 缺省取第一个工作表，类型按全部行猜。显示名：配方的 `name`，没有就取文件名去扩展名（工作簿是"工作簿名 · 工作表名"），重名加 ` 2`、` 3`。空表跳过并记一笔；全部为空是错误 |
| `analyses.markers` 的 `mode = "import"` | 表 `marker_genes`，键 `{method, group}` | 来源是 `.csv`、`.tsv`、`.xlsx`，每个来源 ≤ 100 MiB、≤ 1,000,000 行。`single` 的来源整个属于配方的 `level`，`multiple` 的来源用 `column` 那一列的值作水平（该列不再保留）。所有来源合成一张表，第一列是分组列（因子，水平按数据集里的顺序，只留有行的水平），其余列保持各来源的列，各来源的列名集合必须一致。水平必须是数据集该分组列的水平，两个 `single` 来源不能指向同一个水平；数据集里有水平在导入里没有行时只记一笔（"no imported rows for …"），不是错误 |
| `attachments.immune`（`[{file}]`） | 免疫组库 | 文件是 `.rds`，内容是命名列表，每个样本一张表（与 `immune_repertoire` 相同，也就是旧 `addImmuneRepertoire()` 的结果），多个文件的样本合并，样本名不能重复。条形码按数据集的细胞名核对，与 `ingest` 对源里的免疫组库做的一样 |
| `attachments.hla`（`[{file}]`，最多一个） | HLA 分型 | 文件是 `.rds`、`.csv`、`.tsv`、`.txt`，内容是 `hla_normalize_typing()` 接受的任一种形状。同一步里有免疫组库时写成 motif 网络，否则写成表 `hla_typing` |
| `attachments.images`（`[{file, name}]`） | 不写，只检查 | PNG 或 JPEG（附加材料里的普通图片；TIFF 和 OME-TIFF 是 section 背景，遇到时提示改放到 `spatial.images`），读头部确认不是被截断或改了扩展名的文件；宽、高、字节数记在 `analysis.json`。图片作为 section 背景由配方的 `spatial.images` 指定，这里不重复登记（见 open-questions Q-007） |

- 出错的文件以 `eng_bad_attachment` 失败，消息是 `<文件名>: line <行号>: <原因>`（行号能确定时才有：未闭合的引号指向没闭合的那一行，列数与表头不符指向那一行），错误对象带 `file` 和 `line`。
- 同一类内容在 `ingest` 里已经带了，`attach` 又带一份时（免疫组库、HLA、基因列表），装配（E-16）按 `content.sources` 选一份；片段本身不判断。
- 配方里**没有**富集表导入：S-19 没有这一项，`enriched_pathways` 只来自源（`ingest`）和 `analysis:pathways`。

#### 6.6.8 `assemble`：配方变成数据集（E-16，`R/eng_steps_assemble.R`、`R/eng_palette.R`）

读本数据集除 `probe` 外的全部片段（`ingest`、`expression`、`groupstats:*`、`attach`、`analysis:*`，按计划的顺序），把配方（先用 6.5.2 的默认值补全）翻译成 `cnxAssemble()` 的参数，写 `dataset.cnx`（片段文件是硬链接）和 `assemble.json`（指纹、用了哪些片段、链接了几个文件、拷贝了几个、用时、`left_out`）。

| 配方 | 参数 |
|---|---|
| `meta.exclude` | `select$meta` = 全部列去掉它们；分组列、主分组、样本列被排除，或不是分类列，或不在数据里，步骤以 `eng_bad_recipe` 失败，原因写明 |
| `meta.rename` | `rename$meta`（只留保留的列）；`defaults` 里用的是改名后的名字 |
| `meta.groups`、`meta.main_group` | `groups$columns`、`groups$main_group`；`defaults.color_by` 是主分组 |
| `meta.roles.cell_cycle` | `groups$cell_cycle`：清单里只有一列，取所选里第一个是分组列的，有多列时在 `left_out` 记一条 |
| `meta.roles.sample` | `sample_column` |
| `meta.roles.nUMI`、`nGene` | `defaults.metrics.nUMI`、`nGene`；`percent_mt`、`percent_ribo` 两列存在时是 `mito`、`ribo` |
| `meta.level_order` | `levels`（B-11）：`{列: [level…]}`，列名是改名前的；列表必须是该列除缺失值那一个以外的**全部** level 的一个排列，缺失值 level（`N/A`）固定排最后；`cnxAssemble(levels=)` 把每个 level 映射到它自己，重写这一列的编码和它的分组统计，所以只读这一列的编码和统计两个数组；颜色跟 level 名走，改顺序不会换色；只改 `assemble` 和 `package` 的键（分析步骤的键只看 `meta.main_group`、`meta.groups`）。列不在文件里、不是分类列、levels 超过 256 个（清单里没有名字）、列表缺 level 或有多出来的 level：阻塞 `BI-M15`（列被排除时不查）；步骤里再查一次，不符以 `eng_bad_recipe` 失败 |
| `meta.palette`、`meta.colors` | `colors`：`dataset` 不动（保留文件自带的颜色）；其他色板给每个分组列的每个 level（`N/A` 除外）按顺序配色，再用 `meta.colors`（`{列: {level: 颜色}}`，列名是改名前的）覆盖。色板见下 |
| `projections.exclude`、`default` | `select$projections`、`defaults.projection`（默认投影被排除时失败） |
| `trajectories.exclude`、`content.exclude` 的 `trajectory` | `select$trajectories`；`trajectories.default` 清单里没有位置，在 `left_out` 记一条 |
| `spatial.sections`、`content.exclude` 的 `spatial` | `select$sections` |
| `spatial.sample_column`、`roi_column`（6.5.2 补全后） | `spatial = list(sample_column, roi_column)`（`cnxAssemble()` 的新参数，B-13d；列名是改名前的，同 `meta.colors`） |
| `spatial.images[]` 有 `file` | `pictures`：`{section, label, file, range, align, region, opacity}`；`range` 不写按 `fit`，`align` 烧进 `affine`（4.8.2），`opacity` 写进清单图片，`region` 换成清单图片的 `roi` 外框 |
| `spatial.images[]` 没有 `file` | `pictures_source`（新，B-13d）：`{section, label, align}`，只改源自带那张图的 `affine` 和 `opacity`，别的不动；找不到这个 `label` 是阻塞问题 |
| `spatial.transform`、`point`、`roi` | `presets`（按 section 名，`add_section(presets = )` 的内容，4.8）：`transform` 给 `rotation_degrees`、`flip_x`、`flip_y`，`point` 给 `point_size`、`point_opacity`，`roi` 给 `rois` |
| `content.exclude` 的其他类别 | 表的种类（`marker_genes`、`most_expressed_genes`、`enriched_pathways`、`extra_table`/`extra_plot`、`hla_typing`）和 `select$gene_lists`、`immune`、`hla`、`trekker` |
| `content.sources.immune_repertoire`、`hla_tcr_motifs` | 免疫、HLA 在 `ingest` 和 `attach` 两个片段里都有时，`attachment` 取 `attach` 的，其余取 `ingest` 的（`select$immune`、`select$hla` 给片段序号） |
| `name`、`organism`、`source` | `dataset`：名字；物种只写 `hg`、`mm`；源只写文件名，不含路径 |
| `appearance` | `defaults.point_size`、`point_opacity`、`variable_to_compare`、`display`、`immune_tabs` |

**色板**（`eng_palette_colors(id, n)`）：`cerebro`（Viewer 自己的 40 色）、`distinct`（25 个手调的颜色）、`okabe_ito`（8 色）都是"先用它自己的颜色，不够时每多一个 level 取离已选颜色最远的候选"（CIELAB 距离，候选是 sRGB 网格去掉太暗、太亮和灰色的），`hue` 是均匀色相（`grDevices::hcl`）。与旧 Builder 的 `.cerebroExtendPalette()` 同一算法，但这里自成一份，不调用 `inst/`；超过 2,000 个 level 循环使用。颜色在清单里按写入器的规则存成小写。

空间的各键（B-13d）：
- `spatial` 的各键（图片、`transform`、`point`、`roi`、两个列声明）已由 B-13d 实现，不再有 `left_out` 的条目；它们的做法在上面的表里，下面是表里写不下的几处：
  - 放置用 `eng_spatial_affine()`（4.8.2），`cnxAssemble()` 的 `pictures` 在 `R/cnx_assemble_spatial.R` 里调用它；`range` 不写是 `fit`；减半的次数、第 0 层的大小与写入器是同一条规则（长边超过 8,192 就减半），写入器收到的是"原文件像素"的 `affine`（前四个数除以 2^k），它再乘回去，所以进清单的就是 4.8.2 的结果。`opacity` 取 `align.opacity`，单独传。
  - `region`：该 section 里 ROI 列取这个值的细胞，它们的点的外框写成清单图片的 `roi`；少于两个细胞或点不成面积是错误。要有 `roi_column`，取值要是该列的值，否则步骤以 `cnx_bad_assemble` 失败（不写任何文件）。`tiled` 图的 `region` 随 VIV-06。
  - 没有 `file` 的条目（`pictures_source`）只认 `align`（含 `opacity`）；写了 `range` 或 `region` 步骤以 `eng_bad_recipe` 失败，找不到该 `label` 是错误。`align` 叠在这张图自己的 `affine` 上，绕它自己的中点，公式同 4.8.2 第二步；`align` 和 `opacity` 都没写的条目不碰那张图。
  - `presets`：配方里的键盖在片段自带的 `presets` 之上（按键；`rois` 按 ROI 取值再按键），其余保持；`transform`、`point`、`roi` 里的 section 名必须是被带入的 section。ROI 取值要是 ROI 列的值。
  - `sample_column`、`roi_column`：写了的列必须是保留的分类列，否则以 `eng_bad_recipe` 失败；没写的取 6.5.2 的猜法，猜不到就沿用片段自己声明的（通常没有）。`content.exclude` 含 `spatial` 时，所有空间参数都不传。
  - 缓存：这些键只落到 `assemble` 与 `package`（`test-eng-assemble-spatial.R` 对 `eng_plan_diff` 逐键验证，`ingest`、`expression` 的键不变；`test-eng-precompute.R` 验证编辑后不起新任务）。
  - `rgb` 图的金字塔（解码、减半、各层缩小）仍在 `assemble` 的 `cnxAssemble(pictures = )` 里做，**不进 `images` 缓存步骤**（该步骤只管 `tiled`，6.6）：减半后第 0 层长边不超过 8,192，只在 `assemble` 的键变了时重做；B-13g 测一张 100 MB 的 PNG 在 `assemble` 里和预览数据集里各用多少秒，记进 `docs/rebuild/measure-builder-spatial.md`；超过 10 秒再把 `rgb` 也放进 `images` 步骤（键仍是文件身份，`assemble` 硬链接各层）。预览数据集（6.11）用同一个函数、同一个减半，在工作进程里做。
  - **y 向上的源**（FOV、非 Visium 的 Seurat，写入时 y 取反）：用 `xenium-mouse-brain`（2,000 个细胞、1,400×909 的 DAPI 图）算了四种朝向，每种取点在图上的位置，看"每格细胞数"与"该格图像亮度"的相关（40×26 格）：`fit` 不翻转 -0.12，翻 x -0.29，翻 y **0.46**，两个都翻 0.12；`cell_box` 依次是 -0.11、-0.30、**0.52**、0.13；细胞处的平均亮度与整图平均之比，`fit`：不翻转 0.89，翻 y 1.28。**以上为自动换算前的对照。新增图片若直接按 `range` 放置而不换算，会与取反后的点上下镜像**（`test-eng-assemble-spatial.R` 最后一个测试把这个结论固定下来）。B-13d（429de0b37）已在装配时利用暂存片段的 `source_y_axis` 对新增图片自动换算，再应用作者的手动调整。已有放置矩阵的源图不重复翻转。Builder 与脚本共用该逻辑，作者不用为坐标方向额外勾选 `flip_y`。页面上的像素核对在 B-13l。
还没做的，记在 `left_out`（不静默丢）：
- `content.exclude` 的 `mean_expression`：分组统计是 Groups 页和 Expression 页读的，排除它们没有意义，记一条说明。
- `projections.linked`：清单没有位置。
- **HLA 的分组汇总**（6.6.2 留给本步的那一项）：`ingest` 写 HLA 网络时没有传元数据，所以节点上没有按分组列的汇总；在装配时补要重算网络，需要源里的免疫数据，本步不读它们，留作后续（记入 `open-questions.md`）。

**效果**表（6.6）每一行都有测试（`tests/testthat/test-eng-assemble.R`）：改名、颜色、默认投影、外观只让 `assemble` 与 `package` 的键变；新增分组列多一个 `groupstats:<列>`；勾选 marker 多 `analysis:markers`；换 layer 变 `expression`；源变了全部变；什么都没改什么都不变，再构建时 `assemble` 直接复用，产物逐字节相同。

**硬链接的耗时**见 `docs/rebuild/measure-assemble.md`：同一个卷上每个文件约 1 毫秒（NTFS）和 0.3 毫秒（ext4），跨卷拷贝（WSL ext4 到 `/mnt/c`）每个文件约 85 毫秒。缓存和输出应放在同一个卷上。

#### 6.6.9 缓存目录（E-18，`R/eng_cache.R`）

```
<缓存>/res/<键>/           一步的结果，里面有 step.json
<缓存>/res/<键>.tmp-<进程号>  正在写的结果
<缓存>/used/<键>           空文件，修改时间是这个键最后一次被用到的时间
<缓存>/refs/<所有者>.json   这个所有者（一份配方、一个 Project）还要用的键
```

- **写入**：步骤写进 `<键>.tmp-<进程号>`，写完（含 `step.json`）后用一次改名放到 `<键>`。两个进程同时写同一个键，改名只有一个成功；另一个发现键已经在了，丢掉自己的副本。键相同意味着内容相同，所以留下哪一份都对，留下的一定是完整的。名字下只有残留、没有 `step.json` 的目录不算结果，先改名挪开再删。
- **命中**：有 `step.json` 才算命中。命中和新写完都会更新 `used/<键>` 的时间。
- **登记**：`buildCerebro()` 用了缓存目录（`cache` 参数给了）就把本次计划里的全部键写进 `refs/<输出目录>.json`（没有输出目录时用数据集编号）。每个所有者一个文件、整份重写，所以配方不再用的键，在它下一次登记之后就不再受保护。
- **清理**：`eng_cache_clean(cache, keep_recent, max_bytes, stale_after)`，按顺序：删掉 `stale_after` 秒（默认一天）没人写过的 `.tmp-` 和 `.gone-` 目录（进程死了留下的）；删掉没有 `step.json` 的目录；没人引用的结果按最后使用时间从新到旧，保留 `keep_recent` 个（默认 20），其余删；给了 `max_bytes` 且还是超出，再从最旧的没人引用的开始删，直到不超出。**被任何所有者登记的键永远不删**。删一个目录先改名挪出名字再删，别的进程不会读到删了一半的。
- 整个缓存目录随时可以删，之后一切照常，只是重算。
- 清理不自动运行：由调用方（Builder 在关闭 Project 或空闲时）决定何时调用。

#### 6.6.10 提前计算（E-21，`R/eng_precompute.R`）

`eng_precompute(jobs, owner, recipe, current, enabled, free)` 在配方变了或一个任务结束时调用，由缓存里已有的东西决定下一步要什么，交给任务队列（`eng_jobs_want()`）；它自己什么都不算。要的东西分两个所有者：`<owner>/now`（用户在等：所有数据集的 `probe`、当前数据集的 `ingest`）和 `<owner>/ahead`（提前算，优先级靠后）。一步一步往前推：

1. 没有任何结果时：要 `probe`；探测完了，要 `ingest`（当前数据集的在 `now`，其他的在 `ahead`），并用探测出的层补上配方里没写的 assay 和 layer。
2. `ingest` 完成后，要 `expression`（`ahead`；它的键里有默认分组列，从这时的 `ingest` 结果取，`eng_plan_with_cache()`）。**磁盘空间不足时不要**：需要的空间按存储值数的 12 倍字节估计（表达块加分块读时的排序文件），没有探测结果时用文件大小的 2 倍，至少 1 GB；卷上的空闲空间读不到时当作够。
3. `expression` 完成后，用暂存清单把配方里没写的默认值固定下来，再要这个数据集除 `assemble` 以外的全部步骤：配方里不在默认分组列里的分组列的 `groupstats`（默认路径没有）、配方里已勾选的 `analysis:*`、`attach`。**分析在配方里一勾选就排队**，不用等点构建。
4. 总开关：参数 `enabled`（缺省取选项 `cerebro.precompute`，默认 `TRUE`）为 `FALSE` 时，只做第 1 步（配置本身要用的），不提前算。

配方改了（换 assay 或 layer）之后，新一轮调用要的是另一把键：旧的 `expression` 不在要的集合里，排队中的被拿掉，运行中的被取消（6.9.3），依赖它的分析随之不再被要。失败的步骤和用户手动取消的步骤（`jobs$stopped_keys`）不会被再次提前要，直到配方给了它们另一把键；用户手动要（点构建）则不受这个限制。

点构建时，`buildCerebro(cache = <同一个缓存>)` 找到的 `probe`、`ingest`、`expression`、`groupstats`、`analysis:*`、`attach` 全是缓存里已有的，只剩 `assemble` 和 `package` 要跑（构建报告里的 `reused` 逐步可核对）。`buildCerebro()` 与这里用同一套"由探测结果补默认值、由暂存清单固定默认值"的函数（`eng_stage_expression`、`eng_stage_facts`、`eng_stage_resolve`）。

#### 6.6.1 步骤的登记与输入键（E-07，`R/eng_steps*.R`）

每个步骤登记：名字、依赖的步骤、读配方的哪些字段（`fields`，路径相对数据集，`.` 是整个数据集；`except` 扣掉的路径）、版本号、常量参数。**输入键**是这些东西的哈希（`rlang::hash()` 的前 24 个十六进制字符，96 位）：字段的取值（键按字节序排序）、依赖步骤的键、步骤名、版本号、参数、以及从配方之外传入的一个值（`groupstats` 用列内容的哈希；`expression` 用默认分组列的名字和各自内容的哈希，6.6.3）。没有登记的字段改了，任何键都不变。键不含数据集的 `id`，所以两个数据集用同样的源和同样的设置时共用缓存。键的哈希值在 Windows 和 WSL 下相同（测试里钉死了一个值；这个值变了，所有缓存作废，要改的是步骤的版本号）。

计划 `eng_plan(recipe, steps, inputs)`：每个数据集按登记的顺序生成步骤，名字是 `<数据集>/<步骤>`（`d01/expression`），`package` 是整个配方的一步。有的步骤只在配方要求时才有（`attach` 要有附加输入，`analysis:*` 要勾选，`analysis:pathways` 还要有 marker）；`groupstats:<列>` 每个传入的列一步。`eng_run(plan, cache, targets, progress)` 在当前进程里按依赖顺序运行：键已在缓存里的步骤不运行；结果写进 `<缓存>/res/<键>.tmp-<进程号>`，写好 `step.json`（步骤、版本、键、依赖的键）后改名，所以结果要么完整要么没有；没有 `step.json` 的目录当作没做过。步骤失败时抛 `eng_step_failed`（带步骤名和键），不留半成品，之前完成的步骤保留。登记了但还没写的步骤抛 `eng_step_unimplemented`。

各步骤读的字段（路径相对数据集；`assemble` 是整个数据集去掉 `acknowledged`，`package` 是配方的 `output` 去掉 `output.dir`）：

| 步骤 | 依赖 | 读的字段 | 常量 |
|---|---|---|---|
| `probe` | — | `source` | — |
| `ingest` | — | `source` | 适配器版本 `ENG_ADAPTER_VERSION` |
| `expression` | — | `source`、`expression.assay`、`expression.layer`；外部传入：默认分组列（名字和内容哈希） | 块大小、CNX 版本 |
| `groupstats:<列>` | `ingest`、`expression` | —（列内容的哈希由外部传入） | — |
| `attach` | `ingest` | `attachments`、`analyses.markers` | — |
| `analysis:percent_mt_ribo` | `expression` | `organism`、`expression.nomenclature` | — |
| `analysis:most_expressed` | `ingest`、`expression` | `meta.main_group` | 前几名的个数（100） |
| `analysis:markers` | `ingest`、`expression` | `analyses.markers`、`meta.groups`、`organism` | 方法名 `cerebro_seurat` 与 Seurat 的参数 |
| `analysis:pathways` | `analysis:markers`（计算 marker 时），否则 `attach`（导入时） | `analyses.markers`、`analyses.pathways`、`organism` | 九个 Enrichr 库、校正 p 阈值 0.05、每库最多 100 条 |
| `assemble` | 本数据集除 `probe` 外的全部步骤 | `.`（去掉 `acknowledged`） | — |
| `package` | 各数据集的 `assemble` | `output`（去掉 `output.dir`） | — |

改配方的一个字段，键变化的步骤（**改的字段不在任何步骤的 `fields` 里，就只有 `assemble` 和 `package` 变**；表里每一行在 `test-eng-steps.R` 里有对应的测试，每个变化的步骤之外的键都断言不变）：

| 改的字段 | 键变化的步骤 |
|---|---|
| 数据集 `name`、`meta.rename`、`meta.colors`、`meta.palette`、`meta.exclude`、`projections.*`、`trajectories.*`、`content.*`、`spatial.*`、`appearance.*` | `assemble`、`package` |
| `meta.main_group` | `analysis:most_expressed`、`assemble`、`package` |
| `meta.groups` | `analysis:markers`、`analysis:pathways`、`assemble`、`package` |
| `organism` | `analysis:percent_mt_ribo`、`analysis:markers`、`analysis:pathways`、`assemble`、`package` |
| `expression.nomenclature` | `analysis:percent_mt_ribo`、`assemble`、`package` |
| `expression.assay`、`expression.layer` | `expression`、`groupstats:*`、全部 `analysis:*`、`assemble`、`package` |
| `analyses.percent_mt_ribo`、`analyses.most_expressed` | 该分析（出现或消失）、`assemble`、`package` |
| `analyses.markers` | `attach`、`analysis:markers`、`analysis:pathways`、`assemble`、`package` |
| `analyses.pathways` | `analysis:pathways`、`assemble`、`package` |
| `attachments.*` | `attach`、`assemble`、`package` |
| `source`（身份、路径、格式） | `probe`、`ingest`、`expression`、`groupstats:*`、`attach`（经 `ingest`）、全部 `analysis:*`、`assemble`、`package` |
| 分组列的内容（外部传入的哈希） | 该列的 `groupstats:<列>`、`assemble`、`package` |
| 新增一个分组列 | 新增一步 `groupstats:<列>`；`expression` 的键不变 |
| `output.*`（除 `output.dir`） | `package` |
| 配方的 `name`、`output.dir`、数据集的 `acknowledged` | 无 |

关于缺省：步骤读的字段，用户没填而由引擎推断的（assay、layer、主分组），键里要放**实际用的值**，所以调用 `eng_plan()` 的是填好默认值的配方（E-14）；用户之后显式填成同一个值，键会变，多算一次，不算错。

### 6.7 发布与 App 的布局

`createShinyApp()` 和 Builder 的"生成 App"产物相同：

```
<输出目录>/<名字>/
  app.R               固定的几行，调用包里的入口
  config.json         数据集列表、初始数据集、初始页、欢迎语、界面选项
  datasets/<名字>.cnx/
  auth/               登录数据库（启用登录时）
  viewer-auth.env     口令的环境变量文件（启用登录时）
```

只要数据集、不要 App 时，产物是 `<输出目录>/<名字>.cnx/`（多个数据集就是多个目录）。

- 没有 `private-data/`、`spatial-assets/`、`extdata/`、`cerebro_config.rds`。
- 现状把整份 Viewer 源码拷进 App（`R/createShinyApp.R:3320`）。S-14 的结论（`open-questions.md` Q-002）：拷贝是旧布局（运行时 `source()` 的脚本不在包命名空间里）加"目标主机不必装本包"的产品承诺的产物，没有任何提交说明"为什么不能调用已安装的包"，而这条承诺有至少七次缺陷的代价。**新 App 不自带 Viewer 代码**，`app.R` 只调用已安装的包的入口。
  - `config.json` 记录出包时的包版本和 CNX 格式版本；`app.R` 启动时包版本低于它就报错，并说明要装哪个版本。
  - 前提"目标主机能装本包"未测，由 S-12、A-02 验证。**后备做法**（仅当某托管环境不能装本包才启用，不预先实现）：App 目录里放本包的源码压缩包（纯 R 包，装它不需要编译器），`app.R` 首次启动时装进 App 内部的库。第 12.3 节"不得 `source()` 包内的 R 文件"不受影响。
  - A-01 的验收因此是"在装了本包的干净 R 库里能启动，且生成目录里除 `app.R` 外没有 Viewer 源码"。
- **输出位置记在配方里**，选一次即可。再次构建默认写到同一个位置。
- **发布步骤**：在目标旁边的临时目录里组装好 → manifest 级校验 → 把现有的目标改名为 `<名字>.previous`（删除更早的 `.previous`）→ 把临时目录改名为目标。启动时如果发现目标不存在而 `.previous` 存在，说明上次在两次改名之间中断了，把 `.previous` 改回来。没有日志文件、控制目录和多阶段恢复状态机。
- 输出位置被另一个正在运行的构建占用时（目标旁边有带进程号的临时目录且进程还活着），拒绝并说明。
- Windows 的长路径在选定输出位置时预检一次（数据集内部的路径长度有上限，见第 4.1 节，所以可以直接算出最长路径）。
- 启用登录时，账户在本次 Builder 会话的内存里保留到关闭为止，同一会话里重新构建不必重输；密码不写进配方和 Project。重新构建到同一位置且账户没有变化时，沿用上次的登录数据库。

#### 6.7.1 `package` 步骤与发布的实现（E-23，`R/eng_package.R`、`R/eng_publish.R`）

`package` 是整份配方的一步，依赖每个数据集的 `assemble`。它在自己的结果目录里写 `app/`：`datasets/<名字>.cnx/`（对 `assemble` 结果的硬链接，同卷时不拷贝，否则拷贝）、`config.json`、`app.R`。键由 `output` 里除 `dir` 以外的字段、各 `assemble` 的键和包的版本决定，所以改欢迎语、初始页、界面选项只重跑这一步。

`config.json`：

```json
{
  "config": 1,
  "package_version": "9.0.0",
  "cnx_version": 1,
  "name": "App 名字",
  "datasets": [{"id": "d01", "name": "显示名", "path": "datasets/<文件名>.cnx", "fingerprint": "cnx1-…"}],
  "initial_dataset": "d01",
  "initial_page": "projection",
  "welcome": null,
  "host": "127.0.0.1",
  "port": null,
  "upload_ui": false,
  "max_upload_mb": null,
  "login": false
}
```

数据集的文件名是显示名去掉 Windows 不许的字符和结尾的点与空格；忽略大小写后重名或为空是错（`eng_bad_recipe`）。`app.R` 是固定的十来行：检查已安装的包不低于 `package_version`（否则报错并说明要装哪个版本），然后调用 `CerebroNexus:::vapp_app("config.json")`。**V-01 要提供 `vapp_app(config_file)`**，返回 Shiny 应用对象；Viewer 里读 `config.json` 的人以这里的结构为准，要改先改这里。`login` 关闭时是 `false`；开启时是 `{"credentials": "auth/credentials.sqlite", "passphrase_env": "CEREBRO_AUTH_PASSPHRASE", "timeout_minutes": 15}`（超时取配方的 `output.login_timeout_minutes`，默认 15）：只有相对路径、环境变量名和分钟数，没有用户名、口令和绝对路径。登录数据库和口令文件不属于 `package` 步骤，见 6.7.2。

发布（`eng_publish(from, target, validate)`）：
1. 先恢复：目标不存在而 `<目标>.previous` 存在，说明上次在两次改名之间被打断，把它改回来（`eng_publish_recover()`）。
2. 再查占用：目标旁边有 `<目标>.tmp-<进程号>`，进程还活着就拒绝（`eng_output_busy`，说明进程号）；进程已经没了就删掉它。进程是否活着：Linux 看 `/proc/<号>`，Windows 用 `tasklist`，其他系统用 `kill -0`。
3. 在目标旁边组装 `<目标>.tmp-<本进程号>`（硬链接，否则拷贝），用 `validate` 检查（App 是 `config.json` 和 `app.R` 在、清单里每个数据集都通过 `validateCerebro()` 且指纹与 `config.json` 一致；单独的数据集是 `validateCerebro()`），不通过就删掉临时目录并报错，目标不动。
4. 现有目标改名为 `<目标>.previous`（先删更早的），临时目录改名为目标，最后删 `.previous`。任何一步失败，临时目录被删掉，旧目标还在（或被改回来）。写满磁盘时组装失败，同样不留半成品。
5. Windows 长路径在 `buildCerebro()` 发布前预检一次（`eng_output_precheck()`）：输出目录加名字加 `.tmp-` 和十位进程号，再加 `datasets/<文件名>.cnx/` 和数据集内部最长 64 个字符，不超过 259 个字符，否则报 `eng_path_too_long` 并给出算出的长度。

`config.json` 另有两个可选键 `remote_image_hosts`、`linked_image_dirs`（决定 28），没有时不写。`createShinyApp()`（A-01，`R/eng_app.R`）是这一步的另一个入口：输入是已有的 `.cnx` 目录或 `.cnx.tar`，经同一个 `eng_package_config()`、`eng_publish()` 写出同样的布局；它写的登录库在 `auth/credentials.sqlite`，口令只从环境变量取，不写 `viewer-auth.env`。参数与处置见 `features/shell.md` 第 14.1 节。

`buildCerebro()` 的 `output$kind` 默认是 `"app"`：发布到 `<输出目录>/<名字>/`（名字取 `output$name`，没有就取配方名）；`"datasets"` 仍是 `<输出目录>/<名字>.cnx/`。返回值多一项 `app`（App 目录，只要数据集时是 `NULL`）。

#### 6.7.2 登录材料（E-24，`R/eng_login.R`）

账户由调用方在内存里给出（`buildCerebro(accounts=)`：`list(username=, password=)` 的列表或有这两列的数据框），只用于这一次调用。用户名去掉两端空白后不为空且不重复，密码至少 8 位，至多 50 个账户；不合格是 `eng_bad_login`，在读任何源之前就查。配方开了 `output.login` 而没有给账户是 `eng_login_missing`；配方里 `output.login` 与 `output.kind = "datasets"` 同时出现是配方的问题（`eng_bad_recipe`）；没开登录时给的账户不用。

登录文件不属于 `package` 步骤，所以密码和口令不进缓存的任何结果，也不影响步骤的键。它们在发布时加进目标旁边的组装目录（`eng_publish(link=)` 的那一步），再随整个目录一起被校验、改名：

- `auth/credentials.sqlite`：`shinymanager::create_db()` 建的加密库，口令是随机的 32 字节（64 位十六进制，不是任何账户的密码）；
- `viewer-auth.env`：一行 `CEREBRO_AUTH_PASSPHRASE=<64 位十六进制>`。

Linux 上 `auth/` 是 0700，两个文件是 0600；Windows 不另外处理。发布到同一位置时，先看那里已有的登录文件：库能用旁边的口令打开，用户名集合相同，每个密码都用 `scrypt::verifyPassword()` 验证通过，才原样沿用（库、口令、库里的日志都不变）；否则新建库并重新生成口令。比较只看文件本身，不另存密码的摘要。账户的顺序和配方的其他选项都不改变"沿用"的结论。`eng_validate_app()` 在 `config.json` 要求登录而文件缺失时拒绝发布，也拒绝没要求登录却带着 `auth/` 的目录。

#### 6.7.3 构建报告（E-25，`R/eng_report.R`）

`buildCerebro()` 的返回值多一项 `report`，是一份可以转成 JSON 的列表（`eng_report_json()`，Builder 的"复制报告"取它）；有缓存目录时同一份还写在 `<缓存>/reports/<输出位置的哈希>.json`（原子改名；这是缓存里的东西，不在 App 目录里）。内容：

- `schema_version`（1；读到别的版本是 `eng_bad_report`）、`package_version`、`kind`（`datasets`、`app`、`app+login`）、`identity`（各数据集指纹和 `kind` 的哈希：同样的输入得到同样的值）；
- `datasets[]`：`id`、`name`、`fingerprint`、`n_cells`、`expression[]`（每个特征空间的 `name`、`n_genes`）、`files`、`bytes`（数据集目录里的文件个数和字节数）、`left_out[]`（`ingest` 没有写进去的东西和原因，一行一条；没有则为空）、`steps[]`（`step`、`key`、`reused`、`seconds`）。`seconds` 是那个结果当初运行用的时间，写在 `step.json` 里；命中缓存的步骤给的是当初的时间，`reused` 为真，所以不要把它加起来当这次的耗时；
- `output_members[]`：App 目录里不在数据集目录之内的相对路径（`app.R`、`config.json`、`auth/…`、`viewer-auth.env`、`datasets/<名字>.cnx`）；
- `warnings[]`：配方的提醒级别问题（`code`、`dataset`、`field`、`message`、`acknowledged`）。`message` 里的绝对路径换成 `<path>`；`fact` 不进报告。

报告里没有绝对路径、主机名、用户名、进程号、源文件路径，也没有任何密码或口令。这条是检查出来的，不是约定：`eng_report_leaks()` 列出报告里长得像绝对路径的字符串、本机的主机名和用户名、名字里带 `password`、`passphrase`、`secret`、`credential` 的键，测试断言它是空的（`todo` 里"不含绝对路径之外的机器信息"按更严的一边取：绝对路径也不给）。被删掉的旧字段见 `features/builder-output.md` 第 4 节。

### 6.8 源适配器

引擎通过一个统一的接口读源数据，**不再把所有输入转成 Seurat 对象，也不再拷快照**。

```r
src <- eng_source(path_or_object, format = NULL)
src$probe()                 # 文件头信息，不读矩阵
src$cell_names()
src$meta()                  # 全部元数据列
src$embeddings()            # 全部降维坐标
src$layers()                # 可用的 assay 和 layer
src$expression(assay, layer)   # 内存里的稀疏矩阵，或一个流式源
src$spatial(); src$trajectories(); src$immune(); src$hla(); src$trekker(); src$extra()
```

| 适配器 | 底下用什么 |
|---|---|
| Seurat（rds、qs2，或内存里的对象） | 现有的 `R/seurat_utils.R`、`R/export_builders.R` 里取字段的函数 |
| SingleCellExperiment | 现有 `exportFromSCE` 路径里取字段的函数 |
| h5ad、h5mu | 现有的 `readH5adAsSCE()`（大文件用它的只读元数据方式）得到 SCE，再走 SCE 适配器；表达矩阵用流式源。**不经过 `convertSCEToSeurat()`** |
| SpatialData | 现有的 `readSpatialDataAsSCE()`，同上 |

- 适配器只负责"把源里的东西取出来"。规范化（缺失值、level 顺序、坐标系、类型）在 CNX 写入器里。
- 各方法的返回（E-02 定稿，`R/eng_source.R` 顶部有同样的说明）：`probe()` 只看路径（容器种类、字节数、修改时间，不打开对象，坏文件也能 probe）；`format()` 打开源后给出配方里的格式串（`seurat_rds` 等）；`cell_names()` 字符向量；`meta()` 数据框（一行一细胞，行名去掉）；`embeddings()` 以名字为键的矩阵列表，行名是细胞名，可以只覆盖部分细胞；`layers()` 给出每个 assay 的物理层和可以合并出的逻辑层（`counts.1`、`counts.2` 合并成 `counts`）；`expression(assay, layer)` 返回 `dgCMatrix`（基因 × 细胞，列顺序同 `cell_names()`），实际读的层记在属性 `layer`；`spatial()` 返回 section 列表，每个是 `list(name, cells, xy, y_axis, images, boundaries, molecules, from)`，字段就是写入器 `add_section()` 的参数（Visium 的点按"像素行向下"给 `y_axis = "down"`，图片是磁盘上的 PNG 加仿射；FOV 和降维坐标是 `"up"`）；`misc()` 是源里自由形式的结果，`trajectories()`、`immune()`（`unified`、`tcr`、`bcr`）、`hla()`、`trekker()`、`extra()`、`tables()`、`group_colors()` 从它里面取。没有的内容返回 `NULL`。
- SingleCellExperiment 适配器（E-03）：主实验是一个 assay，名字取 `mainExpName()`，没有时叫 `main`；每个 alternative experiment 是另一个 assay，它的特征行叫 `<实验名>:<特征名>`，不会与主实验的特征混淆；assay 的层就是 SCE 的 assay 名。`spatial(split_by = NULL)`：坐标取 SpatialExperiment 的 `spatialCoords()` 或名为 `spatial` 的降维；`split_by` 给细胞数据里的一列，把一张坐标表分成多个 section（默认：SpatialExperiment 按 `sample_id`，其余不拆）；section 名是该列的取值（数字样的按数值排序，其余按字节序），不拆时是坐标的名字。图片来自 `imgData()`（取 hires，没有则 lowres）或 `metadata(sce)$spatial_images`（h5ad 读入时留下的），都写成磁盘上的 PNG，`affine` 由比例因子或边界算出。
- h5ad、h5mu 适配器（E-04，`R/eng_source_h5ad.R`，引擎里唯一可以用 HDF5 包的文件）：用 `readH5adAsSCE(.metadata_only = TRUE, .deferred_facts = FALSE, spatial_images = FALSE)` 读元数据、降维、空间坐标、轨迹、免疫组库和颜色，由 SCE 适配器提供；**不读矩阵**，也不再为 `convertSCEToSeurat()` 预先算每个细胞的总数（`.deferred_facts`，那要把整个 CSR 矩阵读一遍）。显微图在 `spatial()` 里才读。`layers()`：表达模态一个 assay（h5ad 叫 `main`，h5mu 用模态名），层是 `X` 和 `layers/*`；h5mu 的其他模态（抗体等，不含 airr）各是一个 assay，特征行叫 `<模态>:<特征>`。`expression(assay, layer, as)`：非零值不超过 `getOption("cerebro.eng_stream_nnz", 2^26)` 的矩阵读进内存成 `dgCMatrix`；更大的 CSR 矩阵（细胞在行，scanpy 的写法）返回按细胞分块读的流式源（`cnx_cell_source`）；`as = "memory"` 或 `"stream"` 强制；CSC 和稠密矩阵总是整个读入，CSC 要求流式时报 `eng_unsupported_source`。实测见 `measure-source-open.md`：1m（26 亿个非零值）打开加元数据加降维 1.9 s（只读 obs 和 var 要 1.5 s），R 堆峰值 1.2 GB，不随矩阵增长。
- SpatialData 适配器（E-05，`R/eng_source_spatialdata.R`）：`readSpatialDataAsSCE(path, spatial_images = "auto")` 读目录或 zip 形式的存储得到 SCE，再走 SCE 适配器，只把 `kind` 换成 `spatialdata`；没有自己的读取代码。一个 SpatialData 里每个区域（Visium 的每张切片）是一个 section，名字取区域名；没有显微图的存储（单细胞坐标）是一个叫 `spatial` 的 section，`images` 为空。需要 `arrow`（读 parquet 坐标）。存储里的图像（Image 和 Labels 元素，OME-Zarr）作为 `tiled` 图片：多个坐标系各成一组 section，同一坐标系里的几个区域并成一个 section，mask 型区域按 mask 的中心放点，带标签的表（MIBI-TOF、IMC）按标签号对到细胞（VIV-08，`features/images-viv.md` 的 F 组）。
- 源的身份（E-06，`R/eng_source_identity.R`）：`eng_identity(path)` 只读文件系统的元数据（`fs::file_info()`），不打开文件。文件是 `{bytes, mtime, file_id}`：`bytes` 是字节数（数字，可超过 2^31）；`mtime` 是 UTC 时间，写到毫秒、截断（`2026-11-02T08:11:09.123Z`），同一个文件两次读到同样的文本，同一秒内的改写也看得出；`file_id` 是 `<设备号>:<索引>`，文件系统不报告时是 `null`。目录（Zarr、10x）另有 `files`（其下文件个数），`bytes` 是其下文件字节数之和，`mtime` 取目录自己和其下所有文件里最新的，`file_id` 是目录自己的。比较：`eng_identity_equal()` 逐字段比；`eng_source_same()` 在身份之外还比（规范化后的）路径，所以拷到别处的同一文件是另一个源；`eng_identity_changed(path, identity)` 返回变了的字段名，文件不见了是 `"missing"`。实测（E-06，开放问题 19）：同一台机器上，Windows 和 WSL 各自对同一个文件连取两次结果相同；跨系统读同一个文件时 `file_id` 的设备号不同（NTFS 卷号对 WSL 的 9P 设备号），目录的 `mtime` 可差 1 毫秒（9P 的舍入），所以身份只在记录它的那个系统里比较；配方里的路径在另一个系统里本来也不同（`D:/` 对 `/mnt/d/`）。文件编号超过 2^53 时在双精度里丢低位，不影响稳定性。20 GB 的稀疏文件取身份耗时在毫秒级（WSL 实测）。
- Seurat 的 rds、qs2 在 `probe()` 里分不出 Seurat 还是 SingleCellExperiment（要打开对象才知道），所以配方的 `format` 由第一次打开时写入；以后换文件时核对。
- `expression` 做完后，工作进程就可以丢掉源对象（整个对象读入的源：会话结束，进程随之结束）。之后不再需要源，除非用户换 assay 或 layer，那时重新打开源文件（先核对身份）。`probe`、`ingest` 之间不丢：同一个会话里的下一步沿用已读入的对象（第 6.9 节）。
- 浏览器上传的文件先落在会话的上传目录；有 Project 时移进 Project 的 `sources/`。本地选的文件只记路径，不拷贝。

### 6.9 进程模型与任务

只有两种进程：

| 进程 | 做什么 |
|---|---|
| 界面进程（Shiny） | 编辑配方、算问题列表、调度任务、manifest 级校验、发布时的改名。不碰大数据 |
| 工作进程（一个步骤一个新进程，步骤做完进程就结束；**同一个源的前几步可合并**，见下） | 执行第 6.6 节的步骤 |

- **同一个源的前几步可合并**（GB-02）：`probe`、`ingest`、`expression` 都要打开源文件。源是整个对象读入的文件（Seurat、SingleCellExperiment 的 `.rds`、`.qs2`）时，同一个数据集的这三步在**同一个工作进程**里一步接一步地做，进程里读进来的对象被后面的步骤沿用（`eng_read_cache`），所以源文件只读一遍（原来每步一个进程，合计读三遍）。合并的是进程，不是任务：每一步仍是一个任务（步骤、数据集、输入键），仍各自把结果写进缓存、键不变，所以"只改名字颜色再构建"仍全部命中缓存；进度文件和取消标记仍按步骤的键，所以进度和取消按阶段（一步一个阶段）报告；取消一步，进程留着等下一步。其余步骤、h5ad、h5mu、SpatialData 的源仍是一步一个新进程（h5ad 的元数据另见 GB-03）。这个"一个源一个进程"叫**会话**（`R/eng_jobs_session.R`）：第一步开始时起，`expression` 做完且没有别的步骤要它时结束；队列要位置（工作进程数、内存预算）时先让出空闲的会话；等下一步等了超过宽限（选项 `cerebro.session_grace`，10 秒）也结束。会话算一个工作进程，内存按它做过的最大的一步计，直到结束。
- 工作进程数默认 2，可配置。同时进行的 `ingest` 和 `expression` 受内存预算限制（沿用现有按物理内存四分之一估算的做法）：预计放不下就排队。
- **任务**就是"（步骤，数据集，输入键）"。调度规则：用户正在等的优先（当前数据集的 `ingest`、用户点了构建后缺的步骤），提前计算的靠后。
- 任务结果按输入键登记。工作进程崩溃后，重新排队那些键仍被当前配方引用的任务，没有别的恢复逻辑。
- 进度：每个任务写一个进度文件（已完成的部分、总量、当前在做什么），界面进程定时读。取消：写一个取消标记，步骤在检查点退出。
- **没有**协调进程、写入进程、拷贝进程、单独的发布进程，也没有 epoch、token、generation、ack。
- Builder 和引擎的代码都在包的命名空间里（`R/eng_*.R`、`R/bapp_*.R`），工作进程加载的就是已安装的包。所以没有运行时文件清单、没有字节码缓存、没有文件身份核对。

#### 6.9.1 任务队列的实现（E-19，`R/eng_jobs.R`）

- `eng_jobs_start(cache, workers, init, tries)` 不起常驻进程（**会话除外**，见上）：每个任务由 mirai 起一个新的 R 进程，进程先调 `init`（默认 `loadNamespace("CerebroNexus")`，测试里换成 `pkgload::load_all`）再跑那一步，做完就结束；`workers` 是同时运行的任务数上限。**为什么不用常驻进程**（E-20 实测）：R 做完一个大步骤后不把内存还给系统，常驻进程的 RSS 停在峰值上（eae 的 `ingest` 做完后，空闲进程还占 6.5 GB），下一个任务在同一个进程里再涨，预算按"正在跑的任务"数的内存就不对了（两个数据集、预算 9 GB 的实测峰值是 14.6 GB）。每步一个进程的代价是每步多一次启动和加载包（Linux 上约 0.3 秒启动加上加载包的时间，见 `docs/rebuild/measure-budget.md`），对整个对象读入的源还有每步重读一遍整个文件（RDS 每步约 1.1 倍源，闸门 B 实测，合计 3 遍）。所以这一种源的三步合并成会话，会话的内存按做过的最大一步计，结束时随进程一起还给系统。
- `eng_jobs_want(jobs, owner, plan, targets, priority)`：登记要哪些步骤（含它们依赖的）。`owner` 是谁在要（一份配方、一个按钮）；同一个 owner 再次登记就整份替换它原来要的，没人要了的排队任务直接从队列拿掉，正在跑的让它跑完（取消是 E-22），结果仍存进缓存。`priority` 是 `"wanted"`（用户在等）或 `"background"`（提前算）。
- 任务以输入键为身份：缓存里已有的键直接是"完成"；同一个键已经排队或在跑，不再起第二个，优先级取较高的。结果"按键登记"就是写进缓存，不需要另外的登记表，所以**配方在任务运行中被改掉，迟到的结果只是落在它自己的键下，不影响新配方的任何状态**：新配方要的键里没有它，状态里也不出现它。
- 调度：依赖的键都在缓存里才能开始；先 `wanted` 后 `background`，同级按登记的先后；依赖失败的任务随之失败。同时运行的任务数不超过 `workers`。
- 发给工作进程的只是数据：配方、外部输入、步骤编号、缓存目录；工作进程用已加载的包重新生成计划再运行那一步。步骤自己的错误以结果返回（`state = failed`，带信息），所以 mirai 返回错误值就一定是进程本身没了（崩溃、被杀）：这时若还有人要这个步骤、且运行次数小于 `tries`（默认 2），就重新排队，否则失败。没有别的恢复逻辑。
- `eng_jobs_poll(jobs)` 不阻塞：收回完成的、派出能开始的；`eng_jobs_status(jobs, owner)` 给出每个任务的 `key, id, step, dataset, state, priority, tries, reused, error`；`eng_jobs_wait(jobs, owner, timeout)` 是唯一会等的函数，给脚本和测试用，界面定时调 `poll`。
- 规则检查禁止 epoch、generation、nonce、token 这类字段，这里没有。

#### 6.9.2 内存预算与工作进程数（E-20，`R/eng_budget.R`）

- **预算**：选项 `cerebro.memory_budget`（字节），否则物理内存的四分之一，读不到物理内存时 4 GB。物理内存 Linux 读 `/proc/meminfo`，Windows 问 PowerShell，macOS 用 `sysctl`，每个会话只读一次。
- **工作进程数**：选项 `cerebro.workers`，否则 2，但不超过物理核数减 1（留一个核给提问的进程），至少 1。
- **会话空闲保留**（GB-02，所有者 2026-12-13 定默认 10 秒、保持可配置）：选项 `cerebro.session_grace`（秒），默认 10。一个源的会话（第 6.9 节）在等下一步时，没有任何步骤要它、也没有别的任务要它的位置，等满这么久就结束进程；调大则同一个源的步骤间隔更长时仍沿用已读入的对象，调小或设 0 则更早释放内存。在启动队列时读一次（`eng_jobs_start()`）。测试：`tests/testthat/test-eng-jobs-session.R` 的"the grace is the option"（默认 10、选项生效）和"the sweep ends an idle session only once it has waited longer than the option says"（按选项值判断是否结束）。这个包没有单独的面向用户的选项说明页，选项都记在本节（`cerebro.memory_budget`、`cerebro.workers` 同处）。
- **只数 `ingest` 和 `expression`**：它们是读源文件的步骤，其余步骤读的是缓存里已有的块和表。每个任务开始前，队列按下面的估计数它要用多少内存；已在运行的任务的估计加上它不超过预算才开始，否则等。**队首放不下时，后面的小任务也不越过它**（否则大任务会被小任务一直饿着）；没有别的任务在跑时，再大的任务也单独运行。
- **估计**由探测结果（`probe`）和配方里源文件的大小得出，系数取实测的上沿，宁大勿小：估大了只是多等一会儿，估小了可能把机器的内存用光。实测与系数见 `docs/rebuild/measure-budget.md`。
  - `ingest`：1 GB + 8 × 文件字节数（Seurat、SCE、SpatialData 整个对象读入）；h5ad 为 1 GB + 1.3 × 文件字节数。
  - `expression`，整个对象读入的源：1 GB + 24 × 文件字节数。
  - `expression`，h5ad 矩阵读入内存（存储的值不超过 `cerebro.eng_stream_nnz`，默认 2^26）：1 GB + 170 字节 × 存储的值 + 1500 字节 × 细胞数。
  - `expression`，h5ad 分块读（超过上面的值）：3.7 GB + 600 字节 × 细胞数，不随存储的值增长。
- `probe` 的结果里，h5ad 的每个 assay 带 `stored`：每个矩阵存储的值数（稀疏矩阵的非零值数，稠密矩阵的格子数），这是估计要用的事实，所以 `probe` 步骤的版本升到 2。

#### 6.9.3 进度与取消（E-22，`R/eng_progress.R`）

- 每个运行中的任务一个进度文件 `<缓存>/progress/<键>.json`：`done`、`total`、`phase`、`time`。步骤通过上下文里的 `ctx$progress(done, total, phase)` 写，每秒最多五次（一个阶段的最后一次一定写）。`eng_jobs_status()` 给运行中的任务带上 `done`、`total`、`phase`，没报过的是 `NA`。
- 取消是一个标记文件 `<缓存>/cancel/<键>`。步骤在检查点调用 `ctx$check()`，发现标记就以 `eng_cancelled` 退出；执行器删掉半成品（没有 `step.json` 的临时目录）、进度文件和标记，工作进程回到空闲，状态是 `cancelled`（不重试，不算失败）。两个文件都是普通文件，界面进程不需要和工作进程有任何连接。
- 会话里的步骤各有各的进度文件和取消标记（按步骤的键）：取消正在做的一步，会话的进程不退出，下一步接着用；还没开始的步骤被取消，就是从队列里拿掉。
- 检查点：`ingest` 的五个部分之间；`expression` 的每个源块（读入时）和每组基因（写出时），不管矩阵是整个读入内存还是分块读。`expression` 的进度是千分数，读和写合在一起：读占前一半，写占后一半，所以单调上升、最后恰为 100%。内存里整个读入的矩阵没有"块"，写出时每 256 个基因检查一次。
- `eng_jobs_cancel(jobs, keys)`：排队中的任务直接拿出队列，运行中的写标记；取消的任务不再被任何所有者要。**一个所有者重新登记后，没人再要的运行中任务自动被取消**（配方改了，旧步骤的键没人引用了），空出的工作进程去做新的。取消的任务被再次要时重新排队。

### 6.10 Project

Project 是一个目录：

```
<project>/
  recipe.json          配方
  recipe.json.bak      上一次成功写入的配方
  cache/               第 6.6 节的缓存；可以整个删掉
  sources/             浏览器上传的源文件，和用户明确要求"收进项目"的源文件
  attachments/         用户提供的表、marker 文件、图片
  .lock                写锁：进程号、主机名、时间
```

- **自动保存**：配方每次变化后去抖 1 秒写盘。写法是先写临时文件再改名，改名前把当前文件改名为 `.bak`。配方很小，写入是毫秒级，在界面进程里同步完成。没有"未保存的修改"这个状态。
- 没有 Project 时，Builder 照常工作：配方在内存里，缓存在会话临时目录里。"保存为 Project"就是选一个目录，写出配方，并把缓存移过去。
- **打开 Project**：读配方 → 缓存里有各数据集的暂存资源，就立刻可以配置和构建，不读源文件；缓存缺失且源文件在，后台重新 `ingest`；缓存和源文件都不在，标为"需要重新关联源文件"。没有逐个数据集选择"复用、继续、重读、重新关联、跳过、移除"的对话框。
- **锁**：打开时建 `.lock`。发现已有锁且对应进程还活着，就以只读方式打开并说明。进程已死的锁直接接管。WSL 下不同会话估算出的系统启动时刻可能有偏差。项目锁和暂存目录同时记录系统与进程的启动时刻，绝对时间不符时再比对两者的差，避免把同一个存活进程当成复用的进程号。
- **源文件默认只引用，不拷贝**。要一个能整体搬走的目录时，用"把源文件收进项目"这个明确的操作，普通拷贝到 `sources/` 并把配方里的路径改成相对路径。
- 取消的东西：按内容寻址的源文件仓库、配置的分文件存储、产物的代际目录、后台写入时的编辑合并、多轮完整性校验、剪枝的宽限规则、写入与拷贝常驻进程、"先构建后建 Project"的收养路径。

### 6.11 Builder 的界面流程

空间问题（B-13f）：暂存步骤在 `ingest.json` 记录不能使用的 section 名称和原因，只有配方保留它时才阻塞。BI-P11 按能力清单 3.5 属阻塞项，不能通过确认绕过。其事实包含图名、图外数、总数和实际放置的仿射，容许边缘 1e-6 像素的浮点误差。区域图只计该区域内的细胞。不可读的图（BI-P13）沿用 BI-X03 单条错误和原因。减半（BI-P17）记入构建报告。

下面的布局是起点。实现时发现更简单或更快的页面形态，直接改并更新本节（第 3.3 节）。不变的是本节的规则：没有门控阶段、校验持续进行、状态以服务器的配方为准。

**一个工作区，不分带门控的阶段。**

```
┌ 数据集栏 ─┬ 当前数据集 ──────────────────────┬ 输出 ─────────┐
│ PBMC   ● │ 必须确认的（有问题时才展开）      │ 位置、名字     │
│ Brain  ◐ │ 分组与颜色        [实时预览]      │ App 或只要数据集│
│ + 添加    │ 投影、空间对齐                    │ 初始页、登录…  │
│          │ 可选分析（状态：排队/运行/完成）  │ 将要构建的内容 │
│          │ 附加材料、外观                    │（只读摘要）    │
├──────────┴──────────────────────────────────┴───────────────┤
│ 状态条：2 项需要处理 · 后台：正在写表达矩阵 63%     [构建]    │
└──────────────────────────────────────────────────────────────┘
```

- **窄屏（窗口宽度不超过 720 px）**：数据集栏、当前数据集页、输出栏上下叠放，数据集栏横向滚动，状态条固定在窗口底部，"构建"始终在视口内。键盘：数据集栏是一个选项列表（方向键、Home、End 移动，当前项是 Tab 序里的一站），Tab 依次经过当前数据集页、输出栏，最后到"构建"；状态条的"N 项需要处理"跳到第一个阻塞问题所在的数据集和字段。
- **没有"检查"标记，没有 Review 阶段。** 校验是持续自动进行的：配方或暂存清单一变，问题列表就重算。状态条显示阻塞问题的数量，点它跳到第一个。没有阻塞问题时"构建"可用。
- 需要用户明确知情的事（例如"物种无法识别，线粒体比例不会计算"）是一条提醒，用户点"知道了"后把它的编号记进配方的 `acknowledged`。只有它所依据的事实变了，才会再次出现。编辑别的东西不影响它。
- 原来 Review 页的内容变成输出栏里的只读摘要，随配方实时更新，不是一个要"进入"和"退出"的阶段。
- 输出选项从一开始就在配方里，随时可改。
- **添加数据集**：选文件后数据集立刻出现在栏里，状态依次为：读取文件头、可配置（元数据的值和表达矩阵在后台写）、就绪。多个文件并行读入，受工作进程数和内存预算限制。排队只存在于服务端。
- **"可以开始配置"的定义（GB-03，2026-12-13 起）**：数据集的 `probe` 做完，即页面知道**元数据的列名和类型、降维的名字和维数**时，状态就是"可配置"（`configurable`）；`ingest`（写元数据的值、降维坐标、空间坐标等）和 `expression` 仍在后台。原来的定义是 `ingest` 做完，对 1m 来说多等了写 130 万行元数据值的时间（闸门 B 第一次评审：负载下 119 秒对只读 obs 和 var 的 11.4 秒）。`bld_state.datasets[i]` 因此多三个字段：`values`（`pending` 到 `ingest` 做完，之后 `ready`）、`columns`（`[{name, type}]`，取自 `probe.json`）、`reductions`（`[{name, dims}]`）；三个字段在 `probe` 做完之前是 `pending` 和空。
  - **值还在写时页面只让用户做不依赖值的事**：数据集的名字、列清单（名字与类型，只读）和降维清单、输出的位置与选项、取消、问题列表里只由配方决定的项。依赖值的——分组与颜色、预览、默认值（主分组、默认投影、物种）、从暂存内容得出的问题——在 `values` 变成 `ready` 之前不出现，页面在那里写一句"元数据的值正在写入"。`values` 变成 `ready` 时分组与颜色、预览和问题列表里依赖值的项一起出现；配方里的默认值由引擎在表达矩阵也写完、数据集 `ready` 时一次填好（`bapp_ws_adopt`，与以前相同），所以页面从来看不到"一半的"默认值。
  - **构建**要等值写完：只要有数据集的 `values` 还是 `pending`，状态消息里 `build.enabled` 就为假，构建按钮不可点（没有 `ingesting` 这个状态，这就是它的替代）；这不是配方的问题，所以 `build.blocking` 不把它算进去，状态条也不说"有项目需要处理"，页面上"元数据的值正在写入"那一句和后台一行（正在做的步骤）说明原因。所有数据集的 `values` 都是 `ready` 且没有阻塞问题时 `enabled` 才为真；点"构建"后仍等所有数据集 `ready`（表达矩阵写完）才往下做，与以前相同。
  - `probe` 和 `ingest` 同时登记（`ingest` 的键不依赖 `probe`）：同一个数据集的这两步（和 `expression`）在同一个工作进程里接着做（第 6.9 节的会话），h5ad、h5mu 也是——`probe` 一出结果状态就变成可配置，`ingest` 接着在同一个进程里做，不再多起一个进程、多载一遍包、多读一遍 obs 和 var。
- **默认值**：`ingest` 完成后按规则自动填好。物种自动识别；识别不出时不阻塞，只有勾选了依赖物种的分析才要求选择。
- **预览**：直接用 Viewer 的渲染模块画暂存数据集的真实数据（全部细胞，不抽样），和最终 Viewer 里看到的一致。改分组、改颜色时预览在浏览器里即时更新，不经工作进程。
- **空间对齐**：在浏览器里用同一个渲染模块编辑，结果是配方里的一组变换参数。服务端只保存参数。
  - **预览数据集与对齐的分工（B-13a 定稿，待所有者确认）**：预览数据集是 `ingest` 片段加配方里各图（`cnxAssemble(pictures = )`，与装配同一个函数、同一个 `range`、同一个减半，在工作进程里做，不在主进程）。它的键是 `ingest` 的键加每张图的文件身份、`section`、`label`、`range`，**不含** `align`、`transform`、`point`、`roi`、`sections`、`sample_column`、`roi_column`。这些由浏览器里的草稿覆盖：`align` 交给 Viewer 的 `SectionImages`，`transform`、`point`、`roi` 作为 section 和 ROI 的初始朝向与点外观交给 `SpatialSession`（B-13h）。所以拖动、改数、点 Reset 不发请求，也不重做预览数据集；换图、换文件、改 `range` 才重做，新预览做好之前旧的继续显示，失败时预览的位置显示原因，不是空白。
  - **B-13g**：每个数据集同时至多一个预览工作进程，工作区同时运行的预览数不超过其配置的工作进程数。完成时按当前输入键核对，过期产物直接丢弃，再按最新配方生成。元数据文件仍按 ingest 键复用。预览装配整体失败时保留同一暂存片段的上次成功预览，另用 preview_error 显示失败原因；没有旧预览则只显示原因。
  - **减半的图**：第 0 层长边超过 8,192 像素的图，预览画的是写入器减半后的第 0 层（与最终 Viewer 同一层，第 4.8 节）；`bld_state.datasets[].preview.pictures` 给出每张图在预览数据集里第 0 层的宽高和减半次数（6.12.1），页面和测试用它核对"预览与最终是同一层"。
  - 只管 `rgb` 图（PNG、JPEG）。`tiled` 图的预览会话是 VIV-09；源自带的图在 `ingest` 片段里本来就有，不重复放。大显微图 9.0 只做**最小形态**，与旧 Builder 对等（挂单个本机 TIFF），再加通道和 Z/T 轴的自动识别并显示：选一个本机 TIFF（png、jpg、jpeg、tif、tiff），读出尺寸、通道数和名字、Z 与 T 的个数、物理像素并显示，预览画的是真实瓦片（可切 Z/T，通道按文件里的颜色显示）。通道改名、颜色、对比度预设、配准、区域归属、自动朝向存预设、文件夹、Zarr、多文件、网址的添加界面，9.0 的 Builder 里不做，已记在 `docs/backlog.md` 的 B7，项目所有者已认可（2026-12-13，`todo.md` FP-10）；这些能力在配方 `spatial.images` 和 R 接口里全部可用（VIV-06、VIV-26），远程图像的读取（Viewer 端）照常做（`features/images-viv.md` 的 G 组）。
- **可选分析**：勾选后立刻在后台开始，状态和错误显示在该数据集的页面上，不等到构建时才暴露。
- **构建**：点"构建"后，等尚未完成的步骤跑完，然后 `assemble`、`package`、发布。提前计算都已完成时，这一步是秒级的。第一次构建前若没选过输出位置，这时选一次。
- **构建完**：打开 App、打开所在目录、复制路径、复制报告。

一个 Seurat 文件、全部用默认值的最短路径：添加文件（1 次点击加一次系统对话框）→ 等读入 → 构建（1 次点击；第一次加一次选目录的对话框）→ 打开 App（1 次点击）。共 3 次点击。现状是 6 次以上。

数据集栏上的状态只有这些：排队、读取文件头、可配置（后台在算：元数据的值，然后是表达矩阵）、就绪、有阻塞问题、出错、源文件已变化、需要重新关联源文件。共八种（旧的"读入内容"并入可配置，由 `values` 表示）。

### 6.12 Builder 的前端

- Builder 的前端与 Viewer 在同一个 `srcts/` 工程里，是第二个打包入口。共用 `protocol`、`store`、`render`、`interact`、`layout`、`ui`、`charts` 模块。
- Builder 自己的模块：`recipe`（配方的类型、修改函数、与服务器的同步）、`issues`（问题列表的显示）、`jobs`（任务进度的显示）、`builder-pages`（各配置面板）。
- **配方的归属**：权威副本在服务器（它要落盘，要驱动任务）。浏览器的每次编辑是一条"修改"消息（哪个字段改成什么），服务器应用后把新配方的版本号和问题列表发回。浏览器不自己维护第二份队列或活动状态；按钮是否可用由服务器发回的问题列表和任务状态直接决定。
- Builder 的自定义消息只有四种：`bld_edit`（浏览器→服务器，一条修改）、`bld_state`（服务器→浏览器，配方版本、问题列表、各数据集状态）、`bld_jobs`（服务器→浏览器，任务进度，去抖）、`bld_action`（浏览器→服务器，添加文件、构建、取消、打开 App 等动作）。暂存数据集的数组走 HTTP 静态文件，与 Viewer 相同。

#### 6.12.1 消息的形状（B-02、B-03 定稿）

- **工作区是每个 Builder 进程一个，不是每个会话一个**：服务器持有配方、版本号和各数据集源文件的状态。页面刷新或另开一页得到同一份。所以"刷新后恢复到同一状态"不需要浏览器保存任何东西。
- **浏览器→服务器**的两种消息各占一个输入，值是 **JSON 文本**（不让 Shiny 决定数组和 `null` 变成什么 R 值）：
  - `bld_edit`：`{"rid": n, "path": ["datasets", "d01", "name"], "value": "PBMC"}`。`path` 的规则同 `eng_recipe_edit()`（数据集用 `id` 寻址，数组整体替换），`value: null` 删除该键；没有 `value` 键是错。`rid` 是浏览器给这条消息的编号，只用来认出答复，不是新旧判断。
  - `bld_action`：`{"rid": n, "action": "<名字>", …}`。动作登记在工作区的 `actions` 里；没有的名字被拒绝。已有：`sync`（页面刚打开或重连，要一份当前状态）、`recheck_sources`（重新看源文件）、`add_sources`（`{paths: [...]}`，页面上键入的路径，受读取范围限制，见 6.13）、`pick`（`{kind}`，`kind` 为 `dataset_files` 或 `dataset_folder`，打开系统对话框；一次只开一个，选完后同 `add_sources`，但不受读取范围限制，因为路径来自对话框）、`focus`（`{dataset}`，用户正在看的数据集先读；不改变任何东西，不发状态）、`cancel`（可选 `{dataset}`，不给就是全部）、`retry`（可选 `{dataset}`，重新请求失败或被取消的步骤）。浏览器自己选的文件不走动作：走 `bld_state.upload` 给的地址（见下）。构建、取消等后续动作登记在同一处。
- **服务器→浏览器**：
  - `bld_state`：`{version, recipe, issues, datasets, build, upload?, reply?}`。`version` 是配方被改动的次数（没有改变的修改不算）；`recipe` 是 `recipe.json` 那份 JSON 文本；`issues` 是问题列表，每项 `{code, level, dataset, field, message, fact, acknowledged}`（`level` 为 `blocking` 或 `warning`，输出级的问题 `dataset` 为 `null`）；`datasets` 是 `[{id, name, status, detail, values, columns, reductions, ...}]`，`status` 取八种之一：`queued`、`probing`、`configurable`、`ready`、`blocked`、`failed`、`changed`、`relink`；`values` 是 `pending` 或 `ready`（`ingest` 是否已写完元数据的值，见 6.11），**R 对每个数据集、每个状态都带 `values`**（`bapp_state_message()` 是唯一出口），所以缺 `values`、或不是这两个值，只可能来自别的版本或是 bug：前端不兜底（不当作 `ready`），`parseState` 抛 `BridgeError`（`bld_state.datasets[i].values is missing or of the wrong kind`），这条状态不被采用，页面保留上一个状态，并在状态条（还没有状态时在"Waiting for R"下面）显示这条错误（`data-field="fault"`，`role="alert"`）；`columns`、`reductions` 在 `probe` 做完前为空（`null`）；`meta`（B-11）是 `{url, fingerprint}` 或 `null`：`ingest` 做完后，R 把元数据页要的细节（每列的水平、计数、数据集自带的颜色、候选列、各预设的颜色、R 选的默认值、被 `ingest` 跳过的列）一次写成静态文件 `<预览根>/<id>-<ingest key 前十位>.meta.json`，`url` 指向它，页面按 `fingerprint` 读一次（`store.get`，`codec: none`），所以 1,000 列的数据集不会让每条状态都带上这些；`values` 还是 `pending` 时为 `null`，文件缺字段或类型不对时页面抛 `MetaError` 并显示出来，不兜底；`assays`（`[{name, layers, default_layer}]`，取自 `probe.json` 的 `layers`，`layers` 是能覆盖全部细胞的逻辑层、`data`、`counts`、`scale.data` 在前，`default_layer` 是配方没写时 `expression` 步骤取的层）同样在 `probe` 做完前为 `null`；`detected`（`{organism: "hg"|"mm"|null, nomenclature: "name"|"id"}`，由表达矩阵的基因名按 6.5.2 的规则算）在表达矩阵写完前为 `null`，这也是默认值（物种、主分组、默认投影）被写进配方的时刻，页面据此决定投影的选择何时开放（B-10、B-12）；`build` 是 `{enabled, blocking, warnings, running}`，**构建按钮只看 `enabled`**，它为真当且仅当没有阻塞问题、没有构建在跑（BC-06）、且没有数据集的 `values` 还是 `pending`（`blocking` 只数问题）。`upload` 是 `{url, max_bytes}`：这一页上传文件的地址（每个会话一个，由 Shiny 发出，只有被放进来的页知道），`max_bytes` 为 `null` 表示不限（选项 `cerebro.builder.max_upload_bytes`）。页面用 XHR 分块 POST 到 `url`，查询参数 `id`（一次上传的编号）、`name`、`offset`、首块带 `size`、末块带 `done=1`；R 把完成的文件放到工作区草稿目录的 `sources/<名字>` 下，成为 `source = {kind: "upload", path: "sources/<名字>"}` 的数据集（重名自动改名），答复 `{ok, error, bytes}`，格式不认识的返回 422 和原因。`reply` 只在发给提出请求的那一页的那一条里：`{rid, ok, error}`，`ok` 为真时 `error` 也可以有话要说（几个文件里有的不是数据集）；被拒绝的修改只发给提出它的页，状态不变，其余的页不收到任何东西。
  - `bld_jobs`：`{jobs: [{id, step, dataset, state, cached, progress, phase, error}]}`，`progress` 是 0 到 1 或 `null`（保留三位小数）；`state` 取 `queued`、`running`、`cancelling`（已请求停止，任务还没停）、`done`、`failed`、`cancelled`。去抖在服务器：内容与上一条相同不发；距上一条不足 0.25 秒不发（任务开始或结束时立刻发），被压住的在下一次查看时补发，所以页面总是停在最后的状态；工作区有一个定时器（不是每页一个），页面关了构建照旧。
- **空间组加的消息字段和动作（B-13a 定形状，B-13e、B-13g 实现；加的时候 `parseState` 同时更新，缺字段抛 `BridgeError`，不兜底）**：
  - `bld_state.datasets[i].pictures`：数组，与配方 `spatial.images` 同序，每项 `{section, label, width, height, bytes, kind, error}`：`width`、`height` 是文件本身的像素数，`bytes` 是文件字节数，`kind` 是 `"rgb"`（PNG、JPEG）、`"tiled"`（TIFF 类，由 VIV-09 的描述函数给，其余字段同）或 `null`（读不出），`error` 是 `null` 或原因文案（`BI-X03` 登记的几种：被截断、扩展名与内容不符、不能解码、超出解码上限、文件不见了）；读不出时 `width`、`height`、`bytes` 为 `null`。`file` 为 `null` 的条目（源自带的图）取暂存清单里的第 0 层宽高，`bytes` 为 `null`。没有图时是空数组，每个数据集、每个状态都带这个字段。头部的事实（宽高、字节数、类型、文件尾标记）在主进程里只读文件头和尾，完整解码检查在工作进程里，结果按文件身份缓存，同一个文件不重读；会话目录里不留文件的拷贝。
  - `bld_state.datasets[i].preview.pictures`：数组，`preview` 不为 `null` 时有，每项 `{section, label, width, height, halvings, error}`：预览数据集里这张图第 0 层的宽高、减半了几次（第 0 层长边按"向上取整的一半"反复减半，直到不超过 8,192）、做预览时的错误（`null` 或文案）。
  - `bld_action`：`pick` 的 `kind` 多一个 `image_file`（选一个 PNG、JPEG、TIFF 文件，系统对话框；没有系统对话框时用键入的路径或上传，同数据集文件）；`pick_picture`（`{dataset, section, label}`：开对话框，选完等于 `set_picture`）；`set_picture`（`{dataset, section, label, path}`：`path` 是键入的路径（受读取范围限制）或上传后的 `sources/<名>`）。两者都由 R 端读文件的身份，然后做一次配方修改：`spatial.images` 里已有同 `section` 和 `label` 的条目就只换它的 `file`（`range`、`align`、`region` 保留，替换后对齐不丢），没有就追加 `{section, label, file}`；答复是 `reply`，读不出的图仍写进配方（问题列表里是阻塞问题，BI-X03），不是弹窗。
  - **B-13e 的实现（2026-12-14，`R/bapp_images.R`、`R/bapp_images_check.R`）**：配方里图片的 `file` 是 `{path, identity}`（路径规范成正斜杠；上传的是 `sources/<名>`，交给引擎时换成整条路径）。`pictures` 每项的 `section`、`label`、`width`、`height`、`bytes`、`kind`、`error` 七个键一定都在（`null` 照写，页面缺一个就抛 `BridgeError`）；一张图的事实（`bapp_image_facts(path, ws)`）按文件身份（路径加字节数、修改时间、`file_id`）缓存，换身份才重看，缓存最多 256 个、同时最多 2 个检查进程。看两次：**主进程**只读文件头和最后 64 KB（`bapp_image_head()`：扩展名、文件头字节、PNG 头块的 CRC、JPEG 逐段跳到帧头，得到宽高；结束标记；超出 `cerebro.builder.image_max_pixels` 的拒绝），**工作进程**读全文件（`bapp_image_deep()`：PNG 的块结构、JPEG 的结束标记，不超过 32 兆像素的完整解码一次；TIFF 调 `img_tiff_info()`，宽高来自它，在此之前 TIFF 的 `width`、`height` 为 `null`）。这个检查进程是 `mirai` 的一次性进程，PNG 与 JPEG 的检查只带 `bapp_image_worker()` 里那几个只用 base R 的函数，不载入本包；TIFF 先 `init()` 载入本包。检查的答案由定时器取（`bapp_ws_pictures_tick()`，答案变了就发新状态）。选好的文件**不拷贝**，会话目录里没有它的副本。
    - 读不出的图（`error` 不为 `null`）进问题列表：`BI-X03`、阻塞、`dataset` 是数据集、`field` 是 `spatial.images`、`fact` 是原因码（`missing`、`unsupported`、`mismatch`、`truncated`、`undecodable`、`too_large`、`unreadable`，文案见 `features/builder-input.md` 的 BI-X03）；数据集的 `content.exclude` 含 `spatial` 时没有。`set_picture` 对不存在的文件、文件夹、读取范围之外的键入路径、缺数据集或 section、label 是回绝（`reply.ok` 为假，配方不变），读不出的内容仍写进配方。
    - 没有系统对话框时的上传：同一个上传地址，查询里加 `purpose=picture`，R 把它放进会话（或 Project）的 `sources/<名>`（重名加序号），**不**建数据集，答复 `{ok, bytes, path: "sources/<名>"}`，页面再用这个 `path` 发 `set_picture`；`bridge.upload(file, onProgress, "picture")` 返回这个 `path`。配方不再引用它之后（`bapp_pictures_sweep()`，每次定时器检查）就删；一直没被引用的 15 分钟后删。
- 被取消的步骤由工作区记住（队列在没人要时会忘掉任务），数据集显示 `failed`，详情写"……被取消了"，`retry` 把它清掉后重新请求；取消一个数据集会同时停掉它还没开始的后续步骤（`probe` 取消后不会再开 `ingest`）。
- 数据集状态由服务器按"问题列表加任务"算（`bapp_dataset_status()`），先后顺序：任务失败或被取消（`analysis:*` 步骤除外，分析的失败和取消记在分析自己的状态和问题列表上，不让数据集变成 `failed`）→ `failed`；源文件挪走了 → `relink`；源文件本身有阻塞问题 → `blocked`；`probe` 和 `ingest` 都未完成时按 `probe` 是否在跑 `probing`，其余 `queued`（没有任务也是 `queued`）；之后源文件有未确认的变化 → `changed`；有阻塞问题 → `blocked`；`expression` 未完成 → `configurable`；否则 `ready`。

### 6.13 信任模型

现有实现里有大量"父进程不信任子进程、再算一遍"的校验，但没有成文的威胁模型。新设计明确如下：

| 场景 | 约定 |
|---|---|
| 本地使用（默认） | Builder 以用户自己的权限处理用户自己的文件。工作进程与界面进程隔离是为了**稳定**（崩溃、内存），不是安全边界 |
| 公开演示（现有的"只用示例数据"模式，`inst/builder/app.R:238-284`） | 不接受上传，不访问服务器上的任意目录，限制同时使用的人数。这个模式保留 |

无论哪种场景都保留的防护：

- 页面和会话需要本次启动的访问令牌（现有 `inst/builder/access.R` 的功能）。
- 写出只发生在三个地方：用户选的输出位置、Project 目录、会话临时目录。路径规范化后必须在这三处之内；不跟随指向外面的符号链接。
- 密码不落盘到配方和 Project；登录数据库和口令文件的权限按现状设置。
- 发布前由界面进程对产物做 manifest 级校验（它直接看磁盘上的文件）。目的是发现写入不完整或文件损坏，不是防工作进程撒谎：旧实现里所有"父进程复核子进程"的机制出自一次整体导入，没有任何一次"复核抓到子进程错误"的记录，复核自己制造的缺陷倒有五次（S-21，`builder-trust.md`）。
- 读取侧也有限制：服务器路径浏览默认只允许 `~` 之下（可配置根目录）；公开演示模式只允许示例数据。
- 启动器默认只绑定 `127.0.0.1`，绑定其他地址要警告（访问令牌的防护以此为前提）。
- 上传：本地不设上限，源文件按路径引用；公开演示模式不接受上传。公开演示模式的限制清单以 `builder-trust.md` 的 D1 至 D11 为验收清单。
- 启动时清理进程已死的临时目录；发布名被符号链接占用时不跟随。登录凭据文件权限 0600，发布后的目录权限跟随 umask。
- 构建报告不含本机绝对路径（E-25 的验收）。
- 远程图像：Viewer 的 R 端只向 `remote_image_hosts` 里的主机名取数，网址里带用户名或口令的一律拒绝；取数只由 `R/img_remote*.R` 发起，每个出口前必有一道主机检查；Builder 里"添加远程图像"受同一张清单限制；远程文件的大小和修改时间按网址缓存 300 秒（决定 28）。
- 瓦片路由（第 7.2 节第 4 项）只认清单里登记的 section 和图片，请求里不带路径；本机显微图只能来自数据集目录里拷入的文件，或"只记路径"的图像且路径在 App 的 `linked_image_dirs` 之下（默认空，即不读）。

如果以后要把 Builder 作为多人共用、接受任意上传的托管服务，需要另行设计隔离，本规格不覆盖。

### 6.14 无界面入口

```r
buildCerebro(recipe, cache = NULL, workers = 1L, progress = interactive())
```

- `recipe` 是配方（列表，或 JSON 文件的路径）。
- 执行与 Builder 完全相同的步骤，返回每个数据集的指纹、路径和一份构建报告。
- `cache = NULL` 时用临时目录，结束后删除。
- 这是引擎测试、命令行批处理和 Builder 端到端测试的共同入口。Builder 的"构建"按钮做的事情，必须能用 Project 里的 `recipe.json` 调这个函数复现出逐字节相同的产物。

实现（E-17，`R/eng_build.R`）的顺序：
1. 每个源先查状态（`eng_source_state()`）：不存在、不可读、身份变了都不开工（`eng_build_blocked`；身份变了是 `eng_source_changed`）。
2. `probe`；配方没写的 assay 和 layer 由它的结果补上（`expression` 的键里是真正读的那一层）。
3. `ingest`；`expression`（键里带 `ingest` 结果显示的默认分组列）；随后按 6.5.2 补全默认值（物种要用基因名，所以在这一步之后）。
4. `eng_issues()`：有阻塞问题就以 `eng_build_blocked` 拒绝，消息列出每一条，`err$issues` 是数据框；未确认的提醒随结果返回。
5. 配方里的分组列，`expression` 片段没有统计的（默认路径没有），排 `groupstats:<列>`（输入是该列内容的哈希，取自 `ingest` 片段）；然后各数据集的 `assemble`，最后发布。
- 返回 `cerebro_build`：`datasets`（每个数据集的 `id`、`name`、`fingerprint`、`path`、`n_cells`、`expression`、`files`、`bytes`、`steps`——每一步的键、是新算的还是缓存里已有的、当初运行用的秒数，按"第一次遇到"算，所以第一次构建全是新算的）、`app`、`report`（6.7.3）、`issues`、`cache`。
- `cache = NULL` 且配方没有输出目录是错（什么都留不下，`eng_bad_recipe`）。
- **只做到数据集**：`output.kind = "datasets"` 时发布成 `<输出目录>/<名字>.cnx`（一个数据集用 `output.name`，多个用各自的名字；文件名里不能有的字符换成 `_`），临时目录里组好、清单级校验、旧的改名为 `.previous` 再换上；`kind = "app"`（默认）发布成 App 目录，见 6.7。没写输出目录时只放在缓存里。
- `workers`：接受但暂时不用（`buildCerebro()` 在本进程里顺序执行，任务队列的并行在 Builder 里用）；`progress = TRUE` 每步一行消息；`accounts`：开登录时的账户（6.7.2）。
- 不依赖 Shiny：代码规则 `no-shiny-in-engine` 守着，另有测试在一个新进程里跑完整构建后核对 shiny 没有被加载到搜索路径。DESCRIPTION 里 shiny 仍在 Imports（旧 Viewer 的依赖，发布整理时去掉）。
- 与数值参考一致：visium-prostate（6,914 个细胞）和 xenium-prime（63,162 个细胞）只给源文件的配方，构建出的数据集在元数据校验和、投影、20 个固定基因的表达上与参考一致（`tests/testthat/test-eng-build.R`）。

---

## 7. Viewer 服务端（R）

代码全部在包的命名空间里，文件名前缀 `R/vapp_`（决定 21）。`inst/` 下只有静态文件。

### 7.1 状态

| 层级 | 保存什么 |
|---|---|
| 进程级，按指纹 | 数据集句柄（清单、已读入的表）；派生量缓存 |
| 会话级 | 登录身份；统计页的 Shiny 输入 |
| 不存在 | 任何关于"浏览器画了什么、收到了什么、控件现在是什么值"的信息 |

### 7.2 数据服务

1. **提供目录**：把每个可用数据集的目录和派生量缓存目录注册成 httpuv 静态路径。响应头：`Cache-Control: public, max-age=31536000, immutable`（登录模式下用 `private`）；`Content-Encoding: identity`（S-12 实测：httpuv 默认会对静态文件再做 gzip，10 MB 不可压缩数据冷请求中位数 327 ms，声明 identity 后是 51 ms；`.gz` 资源由浏览器端自己解压，也可以改为声明 `gzip` 让浏览器解压，已验证可用，二选一，默认前者）。机制参照 `inst/viewer/core/shared_resources.R:93-110` 和 `inst/viewer/core/early_server.R:107-114`。
2. **告知浏览器**：
   - 无登录：数据集列表直接写进页面 HTML（一段内联的 JSON），并为默认数据集的清单加 `<link rel="preload">`。浏览器不等 websocket 就开始取数。
   - 有登录：会话建立后经 `cnx_datasets` 消息下发，静态路径的前缀里带一段会话令牌，会话结束时注销。
   实现要点（S-12 踩到的）：`removeStaticPath()` 的参数必须带前导斜杠（`"/s-xxx"`），不带时静默无效，所以注销后要有测试断言该前缀返回 404；`onStart` 里取不到 server 对象，用 `later::later(f, 0)` 到下一轮事件循环再加响应头。已验证：路径穿越返回 400，Range 请求返回 200 和完整文件，`If-Modified-Since` 返回 304，没有 ETag。
3. **算派生量**：见第 9.3 节。请求进队列，每个事件循环回合只处理一个，同一个 key 只算一次。
4. **提供瓦片**（`R/vapp_tile_service.R`）：`GET <前缀>/tile/<指纹>/<sid>/<iid>?l=&x=&y=&c=&z=&t=`（登录模式下前缀带会话令牌）；`c` 可列多个通道（最多 64 个）。响应体：`u32` 块数、每块的 `u32` 字节数、各块的字节，缺的块字节数为 0。本机 TIFF 按 `index`（没有时读 IFD 链并缓存）从数据集里的原文件按字节范围读，原样发回压缩字节，由浏览器的后台线程解码；OME-Zarr 由 R 解码块、发回原始样本；远程图像由 3 个后台守护进程（mirai）取，不占主线程，发回同样的字节。响应头 `Cache-Control: public, max-age=31536000, immutable`（登录模式 `private`）。请求越界返回 404，远程主机不在 `remote_image_hosts` 里返回 403。因为 httpuv 的静态路径不支持范围请求（第 4.7 节），所以不能用第 1 项的静态路径；这条路由是 R 的处理函数，会占用主线程片刻，所以第 10.5 节有对应的预算行，超出时按决定 27 的改判条件处理。

### 7.3 统计页模块

- 每页一个 `moduleServer`，签名统一：`function(id, dataset, selection, palette)`。
  - `dataset`：返回数据集句柄的 reactive。
  - `selection`：返回当前选区（行号向量和它的哈希）的 reactive。
  - `palette`：返回浏览器当前配色的 reactive。
- 每页三个文件：`R/vapp_<页>_ui.R`（静态界面）、`R/vapp_<页>_server.R`（接线）、`R/vapp_<页>_compute.R`（不依赖 Shiny 的纯函数）。
- 控件是静态的；选项随数据集变化时用 `update*` 填充。不得用 `renderUI` 生成输入控件。
- 贵的计算用 `bindCache`，键为（指纹、参数、选区哈希）。预计超过 1 秒的用 `ExtendedTask` 加 mirai。
- 表格用 DT 的服务端分页。图沿用 `cerebro-charts`（移植为前端模块，TODO C-06）和 plotly（仅免疫组库和附加材料）。
- 计算函数从旧代码取用时，原样搬进对应的 `_compute.R` 并带上它的单元测试；不改算法。

### 7.4 登录与部署

| 场景 | 做法 |
|---|---|
| 本地 `launchCerebro()` | 无登录；可带一次性网址令牌（现有 `R/viewer_access.R` 的功能保留） |
| `createShinyApp(auth=)` | 继续用 shinymanager |
| Shiny Server、Posit Connect、shinyapps.io | websocket 上只有 JSON；静态路径在本地（Windows R 4.6.1、Shiny 1.15.0、httpuv 1.6.17）已验证可用，包括自定义响应头、10 MB 文件、带令牌前缀的动态注册和注销；**托管环境（Shiny Server、Posit Connect、shinyapps.io）全部未测**，网页文档没有写静态路径是否可用，移交 TODO 的 A-02 用真实部署验证。不可用时的后备方案是经 R 的处理函数发文件（占主线程，估计 M 级工作量），只在验证失败时实现。A-02（`verify-hosting.md`）：本机已验证干净会话启动、只读文件夹、平台给端口、路径前缀路由（真实 Chrome）；平台用 `shiny.port`/`shiny.host` 选项给地址时，App 自己的 `config.json` 地址不得盖过它（`vapp_listen_options()`）；三个平台的真实部署仍未测，清单在该文件 |

---

## 8. Viewer 浏览器端

### 8.1 工具链

- TypeScript 严格模式，ES 模块，esbuild 打包，vitest 做单元测试，eslint 守规则。
- 源码在 `srcts/`，产物在 `inst/web/dist/` 并提交进仓库。用户安装包不需要 node。CI 重新构建并核对产物与提交的一致。
- 两个打包入口：`viewer` 和 `builder`（第 6.12 节）。共用的模块由打包工具拆成共享块，两个应用加载同一份。
- 界面层用 Preact 加 signals，只在 `ui` 和 `pages` 里用。
- 浏览器基线：有 WebGL2；没有时用 Canvas 2D 后备（第 8.7 节），功能相同、较慢、有点数上限。

### 8.2 模块（依赖只能从上往下）

| 模块 | 职责 | 不得做的事 |
|---|---|---|
| `protocol` | 清单、资源描述、控制消息的类型；二进制解码（类型化数组、gzip、差分） | 发请求 |
| `store` | `get(key): Promise`；取数、后台线程解码（含 TIFF 瓦片的 LZW、Deflate、PackBits、JPEG、JPEG 2000）、按字节数淘汰、出错可重试 | 了解页面或视图 |
| `dataset` | 数据集目录、当前数据集、清单、资源网址的拼接 | 持有视图状态 |
| `state` | 视图状态的类型、修改函数、序列化与还原 | 取数 |
| `derive` | 可见掩码、绘制顺序、色域、图例计数、选区统计；显微图的自动对比度（非零像素的 0.05% 至 99.95% 分位）、直方图、自动朝向；按输入对象身份记忆化 | 修改输入 |
| `render` | WebGL2（主）和 Canvas 2D（后备，同一个 `Renderer` 接口，第 8.7 节）：点、底图（含多通道瓦片的逐通道叠加）、边界与轮廓、分子点、覆盖层的合成 | 读状态对象以外的全局变量 |
| `interact` | 相机、悬停命中、套索、框选 | 直接改 DOM |
| `layout` | 面板排布、网格、分面 | |
| `charts` | 统计图：小提琴、柱、密度线、散点、桑基（由 `cerebro-charts.js` 移植）。纯函数，输入数据和样式（颜色、字体由页面给），输出 SVG；Preact 组件 `Chart` 负责图例开关、悬停提示和 SVG/PNG 保存按钮；另有从列算出图输入的函数（小提琴的箱和形状、两列的交叉计数） | 碰画布（PNG 和散点的点要画布，由页面把 `render` 的 `chartHost` 交给它） |
| `ui` | 控件、图例、卡片、表格、抽屉 | 取数、碰 WebGL |
| `pages` | 每个散点页的组装 | |
| `bridge` | 与 Shiny 的全部往来 | |

只有 `bridge` 可以调用 `Shiny.*`。只有 `store` 可以调用 `fetch`。只有 `render` 可以碰 WebGL。只有 `store` 可以实例化 WebAssembly。

统计图（C-06）的画布工作都在 `render`（`render/chartimage.ts`）：散点的点画到画布、导出 PNG 时把 SVG 栅格化。`charts` 只定义接口 `ChartHost`，页面把 `render` 的 `chartHost` 传给 `Chart` 组件。散点导出 SVG 时，点数不超过 2 万的写成矢量形状，更多的要由 `ChartHost` 画成内嵌图片。统计图在浏览器里画，R 端不需要图的输出绑定；统计页（ST-xx）从列里用 `violinPanelOf`、`crossCounts` 等直接算图的输入，是否仍交给 R 算由各页决定。

允许的依赖（`tools/check_rebuild_rules.R` 里的 `MODULE_DEPS` 与此表一致；改一处必须改另一处）：

| 模块 | 允许导入 |
|---|---|
| `protocol` | 无 |
| `store` | `protocol` |
| `dataset` | `protocol`、`store` |
| `state` | `protocol`、`dataset` |
| `derive` | `protocol`、`dataset`、`state` |
| `render`、`interact`、`layout`、`charts` | `protocol`、`state`、`derive` |
| `ui` | `protocol`、`state`、`derive`、`layout`、`charts`、`interact` |
| `bridge` | `protocol`、`dataset`、`state` |
| `pages` | 以上全部 |
| `builder*`（Builder 前端） | 以上全部；共享模块不得导入 `builder*` |

### 8.3 状态模型

- **资源**不可变，到手后不再修改；"版本"就是 key。
- **视图状态**：每页每数据集一个对象，修改即换新对象。结构：

```ts
type ViewState = {
  v: 1
  dataset: string            // 指纹
  page: string
  panels: PanelState[]       // 每个面板：space（投影或 section）、colorBy、camera
  filters: Filter[]          // 分类或数值过滤
  hidden: Record<string, number[]>   // 列名 → 隐藏的 level 序号
  selection: Selection | null        // 行号位图
  appearance: { pointSize: number; opacity: number; pct: number; ... }
  palette: Record<string, string[]>  // 用户改过的颜色
  imageViews: Record<string, ImageView> // "section/底图" → 通道（开关、颜色、范围、色带）、Z、T、概览、拆分、轮廓；只对 tiled 图片有意义
}
```

- **未加载就是未决的 Promise**。渲染由状态算出需要的 key，到了的画，没到的显示骨架。不得有占位值和"是否已请求"的标志。
- **显微图的通道设置**在 `imageViews` 里，是用户的视图状态，随保存视图和分享链接走；清单 `channels` 是作者预设，只是初值：状态里没有某个键就用预设。
- **选区是行号位图**。细胞名只在导出和详情卡片时取。
- **迟到的响应无害**：它只是往 `store` 填了一个 key。不得有序号、令牌、"是否过期"的判断。
- **派生量按输入对象的身份记忆化**。不得手拼缓存键。

### 8.4 渲染

- 整页一块 WebGL2 画布，固定在视口上；每个面板是它上面的一个视口加裁剪区域。文字、图例、坐标轴是叠在上面的 DOM。
- 每个"空间"（一个投影或一个 section）的坐标上传一次，所有显示它的面板共用。
- 着色不重传坐标：

| 着色方式 | 每点属性 | 查表 |
|---|---|---|
| 分类列 | 编码（u8 / u16） | 调色板纹理；改颜色、隐藏某组只更新这张小纹理 |
| 数值列、单基因 | 值（f32） | 色带纹理加范围 uniform；改色标范围只改 uniform |
| RGB 三基因 | 三个值 | 在着色器里按各通道最大值归一 |

- 可见性和选区：每点一个字节的标志缓冲。`hidden` 按列名保存，但只有"当前着色列"的隐藏起作用（契约 CT-12）：换到别的着色列，别列的隐藏不再生效，也不丢；换回来恢复。分组过滤（`filters`）不受着色列影响。
- 显示比例：每个细胞有一个固定的随机序号（由数据集指纹做种子，在浏览器里生成一次），着色器丢弃序号超过比例的点。拖动滑块不重传任何缓冲。
- 绘制顺序：索引缓冲，沿用现有做法（`inst/viewer/www/cell_points_gpu.js:132-194`）。
- 三维投影：正交投影加轨道相机（沿用现状的选择，`inst/viewer/www/cell_views.js:1479`）。
- 底图（`rgb`）：作为纹理在同一个上下文里画，仿射变换是 uniform。按面板在屏幕上的像素大小选图片层。
- 大显微图（`tiled`）：按面板的视口和缩放选金字塔层，只请求视口里的瓦片；每个通道的瓦片是各自的单通道纹理，每个通道一次绘制、加色叠加，对比度窗口、颜色或色带在着色器里做，所以改开关、颜色、范围、色带不取数、不重传；瓦片纹理按字节预算淘汰（默认 256 MB），每帧绘制的瓦片数和在途请求数有上限；最粗层先画，细层到了再盖上；仿射含剪切，与点共用一个相机。建不出 WebGL2 时由 Canvas 2D 后备在 CPU 上合成（第 8.7 节）。
- 用户临时的旋转、翻转是 uniform，不经 R。
- 只重画脏的面板；所有重画合并到一个动画帧里。

### 8.5 后台线程

`store` 维护一个小的 Web Worker 池（数量为逻辑核数减一，上限 4）。在线程里做：取数、gzip 解压（`DecompressionStream`）、差分还原、TIFF 瓦片解码（LZW、Deflate、PackBits、预测器、JPEG、JPEG 2000；JPEG 2000 用第三方预编译的 WebAssembly）、稀疏转稠密、套索的点在多边形内判断、悬停用的网格索引。数组用转移（transfer）交回主线程，不拷贝。

### 8.6 由状态模型直接得到的功能

Spatial 的 Cells 默认显示轮廓线。只在有分割数据、细胞在屏幕上够宽且模式未关闭时读取轮廓。用户可切换填充或关闭。Spatial 与 Linked views 每页同时绘制至多 4 张不同的大图，同一张图的多个面板共用名额。超过时状态行说明省略数，并提示减少 section 或滚动。限制只作用于当前绘制，不删数据。此为资源使用上限，尚未用真 GPU 核定性能。

- 分享链接、保存视图、切回页面恢复：都是"序列化和还原视图状态"，同一段代码。
- 联动视图：多个面板共用同一个选区和过滤对象。
- 切换数据集：浏览器选定后直接取数出图，不等 R。
- 选中细胞表：浏览器按需取各列，虚拟滚动显示；导出大表经派生量请求由 R 生成文件。

**联动视图页的保存视图文件（版本 1，LNK-080 至 LNK-082）**：一个 JSON 文档，`state` 就是 8.3 的视图状态（选区是 base64 位图），外加状态里没有的页面选项（选区的细胞条码列在 `options.selectionNames`，不放进 `state`，这样分享链接和切页保存用的状态不带它）：

```ts
type ViewDocument = {
  format: "cerebronexus-view"; version: 1; page: "linked_views"
  dataset: { fingerprint: string; cells: number }
  state: ViewState                       // 序列化形式：selection = { n, data: base64 }
  options: {
    columns: number | "auto"; enlarged: SpaceRef | null
    clip: 0 | 0.01 | 0.02 | 0.05         // 连续着色两端截取的比例
    crossHighlight: boolean; topFirst: boolean; showAll: boolean
    source: string | null                 // 选区是在哪个面板里画的
    images: Record<string, string | null> // section 编号 → 显示的底图（null 为不显示）
    align: Record<string, ImageAlign>     // "section/底图" → 用户挪动的变换（含剪切）
    selectionNames: string[] | null       // 选区细胞的条码（与位图是同一批细胞）；无选区或超过 10 万个时为 null
  }
}
```

Linked views 的新布局从当前偏好读取“显示全部面板”。保存文件与分享链接保留 `options.showAll`，恢复布局时该值优先，不改其他视图的默认偏好。

读入先整体校验、再改页面，出错时页面原样不动：文件 ≤ 5 MB，嵌套 ≤ 10 层，值 ≤ 30 万个；顶层、`state`、面板、相机、过滤器、`options` 的字段只能是已知的；指纹和细胞数必须与当前数据集一致，否则明确说"这个视图属于另一批细胞"并不载入；面板、列、层级序号、过滤、隐藏、基因、底图、选区位（不得超过细胞数）都对照当前数据集检查，错误信息写出字段路径（如 `$.state.panels[1].space.id`）。条码列表要先取回细胞名才能写：名字没取回、或工作区的面板还在读时，"保存视图"按钮不可用并写明在等什么（CT-11、LNK-084）；载入时每个条码必须是数据集的细胞、不重复、且与位图是同一批细胞（CT-22）。选区超过 10 万个细胞时只存位图，不列条码（文件会超过 5 MB 的上限），保存时对用户说明。

### 8.7 没有图形硬件时

| 情况 | 行为 |
|---|---|
| 有集显或独显 | 正常 |
| 浏览器用 CPU 模拟 WebGL2 | 同一套代码；检测到后自动限制同时画的点数并提示。检测规则：`failIfMajorPerformanceCaveat` 建不出上下文，**或**渲染器名匹配 `SwiftShader|Basic Render Driver|llvmpipe|softpipe|Software|WARP`（S-13 实测只靠前者不够：显式 SwiftShader 和 Firefox 的 WARP 上它都不失败）。点数上限初值 10 万（仅点的绘制，实测 10 万点时 WARP 约 48 帧/秒、SwiftShader 约 77 帧/秒；P-05 用真实页面重测） |
| 建不出 WebGL2 | 用 Canvas 2D 后备（下面）画点、底图和轮廓；显微图（`tiled`）在 CPU 上逐像素合成（VIV-13h，下面）；统计页照常可用 |

**Canvas 2D 后备**（决定 8，FP-11）：建不出 WebGL2 时，`render` 改用同一个 `Renderer` 接口的 Canvas 2D 实现（`srcts/src/render/canvas2d*.ts`）。它只求功能对等，不求速度，也不另起一套渲染架构：状态、`derive`、`interact`、页面代码都不知道换了后端，只有 `render` 里多一组文件（目标合计不超过约 1,200 行，推测）。

- 做：点（分类、数值、RGB 三种着色，隐藏和选区标志，绘制顺序，显示比例用同一个固定随机序号）、二维相机、三维投影（CPU 逐点投影）、`rgb` 底图（`drawImage` 加仿射）、边界与轮廓（折线）、`snapshot` 与 PNG 导出（FP-11，已做，`srcts/src/render/canvas2d*.ts`）。`tiled` 图片的 CPU 合成（VIV-13h，已做，`canvas2dtiles.ts`、`canvas2dtilecompose.ts`、`canvas2dtilestore.ts`）：按面板的设备像素逐像素往回找到每个可见通道的样本（最近邻），窗口和 256 级色带表在 CPU 上算，各通道相加；只读视野内像素落到的瓦片；选层与 WebGL2 路径相同（`derive` 的 `visibleTiles`），细层没到的地方由最粗层顶上；合成结果按面板记着，只改不透明度或重画同一视图不重合成；相机在动时先画上一次的合成（按新旧视图的差移位缩放），停下 `CANVAS2D_SETTLE_MS` 后重合成；改窗口、颜色、色带、通道开关、Z/T 只重合成，不取瓦片。样本由渲染器按引用留着（WebGL2 路径上不留），按 `TILE_BUDGET_BYTES` 最久未用淘汰，规则同纹理缓存。
- 限制（FP-11 定）：每个面板最多画 10 万个点（`CANVAS2D_MAX_POINTS`），超过时在要画的点里按显示比例的随机序号取前 10 万个（顺序不变），并在面板右下角写 "Showing N of M cells (no WebGL2)"，这行字也在 PNG 里；相机在 200 毫秒内动过（平移、缩放、旋转）时再减到 2 万个点（`CANVAS2D_MOVING_POINTS`），停下 200 毫秒后重画一次补回；同时显示的面板数沿用无 GPU 的上限 2（PRJ-118，可在设置里解除；后备的 `device.software` 为真，页面当作没有 GPU）；一次最多合成 8 个通道（`CANVAS2D_MAX_CHANNELS`，超出的只画前 8 个，面板左下角写 "Showing 8 of N channels (no WebGL2)"）；不保证帧率；点的抗锯齿和叠加结果与 WebGL2 路径在像素级不要求相同（契约用容差，不逐像素比）。线和多边形（边界、轮廓）、底图没有数量上限。实测（本机 Chrome，另有别的任务同时在跑，只作量级，见 `issues-fp11.md`）：每点约 5 微秒；10 万点的首帧约 0.6 秒、重画约 0.5 秒，2 万点的一次移动重画约 0.1 秒。
- 检测：`createRenderer` 里 `getContext("webgl2")` 返回 `null` 或抛错（含调用方要求 `failIfMajorPerformanceCaveat` 而被拒），同一个画布改取 2D 上下文，用 `createCanvas2dRenderer`；所有 `getContext` 调用仍只在 `render` 模块里，页面代码不变。上下文丢失后重建失败不处理：WebGL2 路径本来就不处理丢失（画布一旦取过 WebGL2 上下文就不能再取 2D，要换画布，是页面层的事），记在 `issues-fp11.md`。软件渲染的 WebGL2（SwiftShader、WARP）仍走 WebGL2 路径。`Renderer.device` 加 `backend`（`"webgl2"` 或 `"canvas2d"`），`gpu` 探针里 `backend` 为 `"canvas2d"`、`webgl2` 为假、`capped` 是上一帧留了点的面板数。
- 不做：没有第二套"后备专用"的功能；WebGL2 路径里为性能做的缓冲复用、着色器内筛点，在后备里是简单的循环。后备若长到需要自己的渲染架构（超过上面的行数，或要改 `Renderer` 接口），按决定 8 的改判条件停下重估。

这里的 GPU 指开浏览器的机器，与跑 R 的服务器无关。

### 8.8 样式约定（VP-01、VP-03）

**基线：原 Viewer 的设计。** 原 Viewer（`inst/viewer/` 的页面和 R 界面代码、`inst/viewer/www/` 的 `custom.css`、`coordviews.css`、`hla_motifs.css`、`trekker.css`、`auth.css`，以及它们盖在上面的 shinydashboard / AdminLTE 皮肤）怎么设计，新 Viewer 就怎么设计：整体布局、菜单与页面的组织、控件的位置和样子、颜色、字体、间距、图例、按钮、各页版式、术语和文案。新 Viewer 与它保持一致；**偏离必须记录原因**，写进 `docs/rebuild/style-map.md`（样式层面）或 `docs/rebuild/visual-diff.md`（页面结构层面），原因只能是新架构（单上下文、store / render / interact 分层、第 10.5 节性能预算、没有 Bootstrap / shinydashboard / selectize / DataTables / Plotly）确实做不到。不另选一套视觉风格。原 Viewer 没有的东西（深色主题）按新架构的需要加，值由原值派生，同样记录。

Viewer 只有一个样式文件 `srcts/src/pages/style.css`，打包成 `inst/web/dist/viewer.css`；这里的整理只是把原来散在几千行 `!important` 规则里的取值收成一套变量，整理后外观应与原来一致。

- **取值只定义一次**：所有颜色、字号、间距、圆角、线宽、尺寸、阴影、层级和动画时长，都是 `:root` 里的 CSS 变量。规则里只写 `var(--cnx-…)`，不写字面的颜色和长度（`0`、`100%`、`1em` 和媒体查询里的断点除外，变量取不到断点）。`npm run check-style`（`srcts/scripts/check-style.mjs`）检查这一条，以及规则用到的变量都有定义、定义了的都有人用、画布和图表的缺省值与 `:root` 一致。
- **变量的值取自原 CSS**：每个变量的值来自原 CSS 里的哪条规则、哪里合并了近似值、哪里与原值不同，见 `docs/rebuild/style-map.md` 的对应表。原 CSS 里同一用途有几十种近似值（字号 25 种、圆角 15 种），取出现最多的一套并列出被合并的值；新增变量时先在原 CSS 里找对应规则，找不到才新增，并在对应表里写明。
- **变量命名**：`--cnx-<类>-<名>`。类：`color`（颜色，`accent-*` 是原琥珀色的各档）、`font`（字体、字号、字重）、`line-height`、`letter-spacing`、`space`（间距，`0`…`7` 由小到大，2 / 4 / 6 / 8 / 10 / 12 / 16 / 20 px）、`radius`（`xs`、无后缀、`md`、`lg`、`round`）、`shadow`、`opacity`、`duration`、`layer`、`chart`（图表缺省色）、`point`（画布的缺省值，见下）。其余按用途命名（`--cnx-sidebar-width`、`--cnx-control-height`、`--cnx-card-pad-x`）。
- **深色只换变量**：浅色值写在 `:root`，深色值只在 `:root[data-theme="dark"]` 里给同名的 `--cnx-color-*`、`--cnx-point-*`、`--cnx-chart-*` 和 `--cnx-shadow-*` 新值，不复制任何规则。深色值由原浅色值派生（中性色的角色对调，强调色保持色相、深档换成同一色阶的浅档），派生规则见 style-map.md。`data-theme` 由页面设置：侧栏的 Theme 按钮在 `auto`（跟随系统的 `prefers-color-scheme`，系统变了跟着变）、`light`、`dark` 之间切换；换主题后页面发一个 `cnx-theme` 事件，画布重读下面的值并重画。偏好不保存。
- **控件**（`srcts/src/ui`）：每个控件一个类名 `cnx-<控件>`，样式只引用变量；控件不写内联颜色。数据给的颜色（图例的色点、色板）是唯一的内联取值。控件的外观取原 Viewer 里对应部件的样子（box → `cnx-card`、selectize → `cnx-select`、nav-tabs → `cnx-tabs`、DataTables → `cnx-table` 与 `cnx-paged`、图例、滑块、颜色选择），对应关系写在 style-map.md。
- **画布要用的值**：点的缺省大小 `--cnx-point-size`、不透明度 `--cnx-point-opacity`、没有着色时的点色 `--cnx-point-none`，由 `readTokens`（`srcts/src/ui/theme.ts`）在页面打开时读；数据集（`defaults`）自己给了就用数据集的。组成图里"Other"一行的色点用 `--cnx-point-other`，由样式表解析。图表的字体和颜色由 `readChartStyle` 读（`--cnx-font-family`、`--cnx-color-*`、`--cnx-chart-box`、`--cnx-chart-fallback`）。
- **字体与字号**：字体栈用原 Viewer 的系统无衬线（`-apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", "Helvetica Neue", Arial, sans-serif`），基础 14 px / 1.5。字号、字重是一套有限的档（style-map.md），不再逐处写数值。图内文字不属于这里：论文图按作图规范另行处理。
- **改样式要重新构建**：改 `style.css` 或控件后跑 `npm run build`，提交的 `inst/web/dist` 必须一致；R 端启动时给资源加 `?v=` 戳，改了要重启应用才看得到。
- **登录页**：`inst/web/login/login.css` 自成一份，变量以 `--cnx-login-` 为前缀，数值取自原 `auth.css`，字面颜色只能出现在变量定义行里（`tests/testthat/test-v2-module-login.R` 检查）。

S-13 实测（Chrome 158、Edge 158、Firefox 162，RTX 4060 加 Intel UHD 770，100 万点，5 次取中位数；`docs/rebuild/verify-no-gpu.md`）：硬件 2.6 ms；`--disable-gpu` 下 Chrome 和 Edge **仍有 WebGL2**，静默退到 WARP，约 170 ms（5.9 帧/秒）；SwiftShader 92–127 ms；只有显式禁用（`--disable-3d-apis`、`--disable-gpu --disable-software-rasterizer`、Firefox `webgl.disabled`）才建不出 WebGL2。所以"建不出"这一档在真实用户里很少见，"软件渲染"才是常见的差情形。未测：虚拟机、Linux、macOS、有窗口模式；测量时系统负载 25%–88%，软件渲染的数字偏悲观。

---

## 9. 协议

### 9.1 通道

| 方向 | 名称 | 通道 | 内容 |
|---|---|---|---|
| 浏览器→服务器 | `GET <前缀>/<指纹>/<资源路径>` | HTTP | 数据集里的文件 |
| 浏览器→服务器 | `GET <前缀>/derived/<指纹>/<键的哈希>.<扩展名>` | HTTP | 已算好的派生量 |
| 浏览器→服务器 | `GET <前缀>/tile/<指纹>/<sid>/<iid>?l=&x=&y=&c=&z=&t=` | HTTP（R 的处理函数） | 大显微图的瓦片（二进制，第 7.2 节第 4 项） |
| R→浏览器 | `cnx_datasets` | websocket | `[{key, label, fingerprint, base_url}]` |

`base_url` 是 `<前缀>/<指纹>`，即数据集目录的地址，末尾没有斜杠；资源的地址是 `base_url` 加 `/` 加资源路径。
| 浏览器→R | `cnx_derive` | websocket | `{rid, fingerprint, kind, params}` |
| R→浏览器 | `cnx_derived` | websocket | `{rid, res}` 或 `{rid, error}`；`res` 是资源描述加网址 |
| 浏览器→R | `cnx_view`（Shiny 输入） | websocket | `{page, fingerprint, selection, palette}`，只供统计页读取 |

websocket 上全部是 JSON。此外只有统计页自己的 Shiny 输入输出，和 HTTP 上的瓦片响应（二进制）。**不得新增其他自定义消息**；确有需要时先修改本节。

### 9.2 选区的编码

```json
{"n": 1234, "enc": "rows", "data": "<base64 的 u32 数组>", "hash": "…"}
{"n": 400000, "enc": "bits", "data": "<base64 的位图>", "hash": "…"}
```

选中的细胞数少于总数的 1/32 时用 `rows`，否则用 `bits`。`hash` 是内容的哈希，供 R 端做缓存键。发送前去抖 150 毫秒。

### 9.3 派生量

| `kind` | 参数 | 结果 | 为什么要 R 算 |
|---|---|---|---|
| `expr_mean` | 特征空间、基因名数组（10 个及以上） | 长度为细胞数的 f32 数组 | 基因多时浏览器要下载太多块；R 在本地磁盘读 |
| `selection_table` | 选区、列名数组、格式（csv 或 xlsx） | 文件下载地址 | 大表导出 |
| `morans_i` | section、基因 | 一个数 | 现有的统计（`inst/viewer/spatial/out_morans_i.R`） |

- `cnx_derived` 的 `res`：`expr_mean` 是 `{url, dtype: "f32", length}`；`selection_table` 是 `{url, name}`；`morans_i` 是 `{value, n, of}`（`value` 为 null 表示细胞数不足；`n` 是算用的细胞数，`of` 是 section 的细胞数，`n < of` 即抽样；超过 2000 个细胞时用固定种子 42 抽 2000 个，每个细胞取空间上最近的 6 个邻居）。`rid` 由浏览器按会话内递增编号；断线时所有未答的请求被拒绝，重连后的请求用新编号，旧编号的迟到回答被忽略（`srcts/src/bridge/`，样本 `tests/protocol-samples/messages.json`）。
- `selection_table` 的参数是 `{selection, columns, format}`：`selection` 是第 9.2 节的编码（R 解码后验证：`n` 等于细胞数、行号升序且在范围内、不为空），`columns` 是列名数组（`@cell` 代表条码列，文件里表头写 `barcode`；其余是元数据列名，按给定顺序、去重），`format` 是 `csv` 或 `xlsx`（xlsx 超过 1,048,575 行时拒绝，请用 csv）。key 里选区只取行号的哈希。结果文件是 `derived/<指纹>/<哈希>.csv|xlsx`，CSV 用 UTF-8、`\n` 换行、缺失值为空；`res` 是 `{url, name}`，`name` 为 `selection_<行数>_cells.<扩展名>`，页面用 `<a download>` 交给浏览器保存。页面上的表（`srcts/src/pages/projection/table.ts`）列的是"选中且被画出的细胞"（扣掉隐藏和过滤），发给 R 的选区也是这一份，所以表的行数、文件的行数、`selection.visibleN` 相等。
- `selection_table` 的可选参数 `expression`（Gene expression 页用，G-06）：`{space, columns: {列名: [基因名…]}}`。每个列名是一个表达列，值是这些基因在选中细胞上的均值（一个基因就是它自己的值），用 `dataset$expression_mean(基因, rows=选区行号, expr=space)` 算（行号 0 起）。列名必须同时出现在 `columns` 里（它决定列的位置），不得与元数据列名或 `@cell` 重名，基因必须存在于 `space`，否则整个请求被拒绝。没有 `expression` 时参数、key 与以前完全相同；有时 `expression` 进 key。页面上的表里这些列来自页面已有的数值（图上画的值），选了几个基因就有几列：均值模式一列"Mean of N genes"，分面板或 RGB 每个基因（通道）一列；文件里的值由 R 另算，与页面的表一致到页面显示的有效位数。
- 9 个及以下基因的均值在浏览器里算（阈值沿用现状）。
- 派生量的 key = `指纹 / kind / 规范化参数的哈希`。会话、控件值、颜色不进 key。
- 结果写进缓存目录，用与数据集相同的方式提供；浏览器拿到描述后走普通的 `store.get`。
- 新增 `kind` 必须同时满足：浏览器做不了或明显更慢；结果只依赖（指纹、参数）。

### 9.4 错误

资源或派生量失败时，对应的 Promise 被拒绝，该面板显示错误和"重试"。不得有"换一条通道重发"的回退。瓦片失败时，该瓦片留空（较粗的层继续显示），面板角上显示失败的瓦片数和"重试"，不自动重发。

---

## 10. 性能设计

### 10.1 格式层

| 编号 | 机制 | 解决什么 |
|---|---|---|
| P-F1 | 数组是原始小端类型化数组，不压缩 | 浏览器拿到就是可用的缓冲，不解析、不拷贝；可直接上传显卡 |
| P-F2 | 分类列用最窄的整数类型 | 传输和显存 |
| P-F3 | 表达按基因存稀疏块，行号差分加 gzip | 单基因着色只取一块；磁盘体积 |
| P-F4 | 基因索引预存每个基因的最大值、均值、非零数 | 色标和基因柱图不读数据 |
| P-F5 | 分组均值和表达比例存成稠密矩阵 | 最高表达基因、按组统计不读表达矩阵 |
| P-F6 | 图片存原文件字节加缩小层 | 导出不重新编码；网格先显示小图 |
| P-F7 | 网址带指纹，响应头声明不可变 | 二次打开直接用浏览器缓存，不发请求 |
| P-F8 | 每个 section 是独立资源 | 网格按可见性决定先取谁 |
| P-F9 | 细胞名单独成文件且压缩 | 不用就不取 |
| P-F10 | 大显微图存原文件字节（金字塔在文件里），瓦片按字节范围读 | 不重新编码几个 GB 的像素；不丢像素 |
| P-F11 | 本机 TIFF 的瓦片位置索引可预存（`index`） | 打开大图不解析 IFD 链 |

### 10.2 构建层

| 编号 | 机制 | 解决什么 |
|---|---|---|
| P-B1 | 写入器逐类资源落盘，不组装完整对象 | 峰值内存 |
| P-B2 | 表达矩阵统一走"按预算分段"的算法 | 任何输入都能分段写；两条路径产物一致 |
| P-B3 | 源文件只读一遍，同时写块、算基因统计、算分组统计 | 读源文件是最贵的一步（`R/h5ad_stream.R:16-21`） |
| P-B4 | 块的压缩并行 | 写出时间 |
| P-B5 | 写的同时算字节数；MD5 在资源写完后对刚写出的文件算一次（R 没有增量 MD5，见 4.13） | 不读回内存；读回的是页缓存里刚写出的文件，约 1.0 倍产物 |
| P-B6 | 校验只核对清单 | 现状是把产物读回内存逐项比对，并完整哈希三遍 |
| P-B7 | 步骤按输入键缓存；取舍和改名只在组装时做 | 改配置后只重跑受影响的步骤，多数编辑只重跑组装 |
| P-B8 | 图片原样拷贝 | 44 张图重新解码 2.13 秒，对比只算 MD5 0.06 秒（`inst/builder/build.R:2164-2167`） |
| P-B9 | 没有整对象的序列化 | qs2 写大对象的时间和内存 |
| P-B10 | 不拷源文件快照；源的身份用字节数、修改时间、文件编号 | 少读一遍、少写一遍源文件；没有整文件哈希 |
| P-B11 | 不把所有输入转成 Seurat 对象 | 大 h5ad 的打开时间（现状约九成花在这一步） |
| P-B12 | 提前计算：读入后立刻在后台写表达矩阵，分析一勾选就开始 | 用户配置的时间不浪费；点构建后只剩组装 |
| P-B13 | 组装用硬链接把缓存里的资源放进数据集（同卷时） | 产物字节只写一遍 |
| P-B14 | 多个数据集并行读入，受内存预算限制 | 多数据集项目的总时间 |
| P-B15 | 预览在浏览器里画暂存数据集；改分组和颜色不经工作进程 | 配置时的响应 |
| P-B16 | 代码在包的命名空间里，工作进程加载已安装的包 | 没有每次构建核对约 250 个文件哈希，没有字节码缓存 |
| P-B17 | 配方自动保存是一个小文件的写入 | 现状保存要拷源文件和产物 |
| P-B18 | 大显微图流式拷贝（固定缓冲）并顺带算 MD5，缓存步骤 `images` 按文件身份缓存；只读文件头和 IFD 链，不解码像素 | 一遍读、一遍写；几 GB 的图不进内存；只改配置时不重拷 |

### 10.3 服务端

| 编号 | 机制 | 解决什么 |
|---|---|---|
| P-S1 | 数组由 httpuv 的 I/O 线程发送 | 一个用户取大数组不挡其他用户 |
| P-S2 | 打开数据集只读清单 | 启动和切换数据集不解析大文件 |
| P-S3 | 表按页按需读，一张表一个文件 | 进 Marker 页只读 marker 表 |
| P-S4 | `bindCache` 以指纹为键，进程内跨会话共享 | 第二个用户看同一张表不重算 |
| P-S5 | 长计算放后台进程 | 不挡主线程 |
| P-S6 | 派生量请求每回合处理一个 | 一个用户连续请求不饿死别人 |
| P-S7 | 无登录时数据集列表写进页面 | 首屏不等 websocket |
| P-S8 | 瓦片响应声明不可变；远程瓦片由后台守护进程取 | 重复看同一视野不再请求；远程慢不挡主线程 |
| P-S9 | 远程图像在选定数据集时先读头信息（HEAD 加 IFD 链），远程的大小和修改时间缓存 300 秒 | 打开远程图时少等一轮 |

### 10.4 浏览器

| 编号 | 机制 | 解决什么 |
|---|---|---|
| P-C1 | 页面头里预加载清单和默认投影 | 首帧 |
| P-C2 | 取数和解码在后台线程，数组转移不拷贝 | 主线程不卡 |
| P-C3 | 坐标每个空间上传一次，面板共用 | 显存和切换 |
| P-C4 | 改颜色、隐藏组、改色标只更新小纹理或 uniform | 这些操作不重传任何大缓冲 |
| P-C5 | 显示比例用固定随机序号在着色器里筛 | 拖滑块零上传 |
| P-C6 | 交互时只画随机序号靠前的一部分点，停下后画全 | 百万级点平移缩放的帧率 |
| P-C7 | 只重画脏面板，合并到一个动画帧 | 多面板 |
| P-C8 | 滚出视口的面板不画、不取数 | 大网格 |
| P-C9 | 网格里先取可见 section 的小图和坐标 | 网格首图 |
| P-C10 | 套索和悬停用后台线程里的网格索引 | 百万级点的命中测试 |
| P-C11 | `store` 按字节数淘汰；表达块只保留解出的基因 | 内存 |
| P-C12 | 切页面不销毁显卡缓冲 | 切回页面 |
| P-C13 | 选区位图发给 R 前去抖 | 统计页不被拖动中的选区刷屏 |
| P-C14 | 瓦片纹理按字节预算淘汰；每帧绘制和在途请求数有上限；最粗层先画 | 显存和缩放平移时的帧率 |
| P-C15 | 通道合成在着色器里，开关和范围等用 uniform，色带可更新 256×1 查找表 | 改通道设置请求数与原图瓦片上传数（`tileUploads`）均为 0。逐次报告设置变化引起的纹理上传（`textureUploads`），不把调色表算成重传原图 |
| P-C16 | 瓦片解码在后台线程池，JPEG 2000 只在文件里有它时才取解码器 | 主线程不卡；不用的不下载 |

### 10.5 预算

基线由 TODO 的 S-10、S-11、S-20 在动手前测定。预算分两类：相对旧实现的（必须满足）和绝对目标（目标值是推测，闸门 A 实测后改成硬指标或修订）。

**Viewer（Windows 真 GPU，本机）**

| 操作 | 预算 |
|---|---|
| 首帧、切数据集、切回页面、换着色列、换基因、网格首图 | 不慢于旧基线的 +5% 或 +50 毫秒（取大者） |
| 关掉再开（浏览器缓存有效）的首帧 | 明显快于旧基线；目标：不依赖 R 的那部分在 1 秒内（推测） |
| 改颜色、隐藏一组、拖显示比例 | 一帧内完成，不发任何请求 |
| 换基因（块已在缓存） | 100 毫秒内（推测） |
| 百万级点的平移缩放 | 不低于 30 帧每秒（推测） |
| 一个会话连续取大数组时，另一个会话的统计页响应 | 不慢于空闲时的 +10% |
| Canvas 2D 后备（Chrome 用 `--disable-3d-apis` 之类的参数禁掉 WebGL2 后测） | 不设帧率预算；5 万个点以内的 Projection 页，首帧和一次重画各不超过 1 秒；大显微图在后备下第一块瓦片可见不超过 10 秒（推测，FP-11 实测后定） |

**大显微图和多通道（Windows 真 GPU，本机；分母是 8.8.0 在同一机器、同一场景的实测，由 VIV-24 测定；数字都是推测，实测后定）**

| 操作 | 预算 |
|---|---|
| 打开一张大显微图（xenium5k 的 4 通道多文件 OME-TIFF，约 5.8 GB），从选定 section 到第一块瓦片可见 | 不慢于 8.8.0 的 +5% 或 +50 毫秒（取大者） |
| 缩放、平移 | 不低于 30 帧每秒；停下后视野内瓦片到齐的时间不慢于 8.8.0 的 +5% |
| 开关通道、改颜色、改对比度范围、换色带 | 一帧内完成，不发任何请求 |
| 第一次打开某个通道，该通道视野内瓦片到齐 | 不慢于 8.8.0 的 +5% 或 +50 毫秒（取大者） |
| 切 Z 或 T | 不慢于 8.8.0 的 +5% 或 +50 毫秒（取大者） |
| 带轮廓（xenium5k：约 158 万个顶点）时的打开和缩放 | 不慢于 8.8.0 的 +5% |
| 远程图像（先用本机起的支持范围请求的服务器做可重复的替身，再测一次真实站点）：第一块瓦片可见 | 不慢于 8.8.0 的 +5%；R 主线程的停顿有记录 |
| 瓦片路由工作时，另一个会话的统计页响应 | 不慢于空闲时的 +10%（决定 27 的改判条件） |
| 瓦片纹理占用的显存 | 一张图不超过 256 MB（与 8.8.0 的内存预算相同） |

2026-12-17 初测（RTX 4060，Chrome 159，WSL 服务）。[旧版两会话](measure-viv-baseline.md)与[新版测量](measure-viv.md#viv-25--2026-12-17-性能核对)保留起点、窗口和并发负载说明。Prime 单面板缩放拖动为旧 59.94 / 57.51、新 60.38 / 61.72 帧每秒。双面板带轮廓为旧 77.96 / 94.05、新 56.86 / 58.93 帧每秒，未达相对预算。改色、开关、色带和范围均一帧，原图重新上传 0 次。图块服务期间 Marker genes 的中位响应 158.75 ms，空闲 159.10 ms，普通操作符合预算。持续六路取图时，本机为 183.35 / 297.85 ms，回环远程为 175.55 / 233.75 ms，均超出 10%，触发决定 27。本机自含图片改为在应用构建时生成静态图块。仅引用的图像不擅自复制。已授权的 10x V1 真实站点两轮导航至首次上传为 6638.4 / 3357.8 ms，旧版导航至首次绘制为 7290.6 / 14516.2 ms，终点差异见 measure-viv.md。保留上表预算，不因超时下调标准。

**构建**

| 操作 | 现状记录 | 预算 |
|---|---|---|
| 146 万细胞、23 亿个值的 h5ad，流式构建（用 1m 代测，对照旧导出 687.1 秒、峰值 16.56 GB，`baseline-build.md`） | 构建 8.7 分钟，峰值 5.7 GB（`NEWS.md:364-374`）；同机器旧导出 1m：687.1 秒、16.56 GB | **不慢于旧导出的 2.5 倍，峰值内存不高于旧导出的 1/5**（项目所有者决定，2026-12-13）。原先的预算是"时间不慢于 +10%，峰值内存不高于现状"，新引擎实测 1,667.8 秒（2.43 倍）、2.71 GB（0.16 倍）达不到前一半。**这是权衡，不是修复**：内存只有旧的约 16%，构建在步骤之间落盘、可以中断续跑。E-27（第 1 遍并行、第 2 遍并行读切片）做完后重测 1m，目标回到旧的 1.2 倍以内，再把时间预算收紧回 +10% 看能否达到 |
| 构建的整条路径（同一数据集上与旧导出比；原"10 万细胞的构建"一行改口径，项目所有者决定，2026-12-13） | 同一数据集上旧导出的整条路径（S-11 基线，`baseline-build.md`：visium-prostate 30.9 秒、xenium-prime 31.9 秒、eae 159.0 秒）。原来写的 11.3 秒（`NEWS.md:968-974`）只是旧 `buildViewerPack` 一个步骤，与新引擎的整条路径不是同一件事 | 不慢于 +10%。按此口径小、中档已满足（0.50、0.61 倍）；多切片（eae）按 E-28（自然排序）处理，百万级按上一行和 E-27 处理 |
| 构建后的校验 | 读回并比对 | 降到与数据集大小基本无关（只核对清单） |
| 只改元数据后的重建 | 复用 H5 时 7 秒（`NEWS.md:1287-1300`） | 不慢于现状 |
| 磁盘占用 | `.crb` 加各附属文件 | 不超过现状的 1.5 倍；超过则调整块的压缩（决定 2） |
| 大显微图拷入数据集（xenium5k 的 4 个文件，5.8 GB） | 8.8.0 构建时也是原样拷贝（`cf70b23c1`）；时间由 VIV-24 测定 | 与"读一遍、写一遍、同时算 MD5"相同，不慢于 8.8.0 的 +10%；内存不随文件大小增长；`build.json` 记每张图的字节数和耗时 |

**Builder 的流程**（"现状"一栏来自代码调查和以前的计时记录，S-20 重测后以重测为准）

| 项目 | 现状 | 预算 |
|---|---|---|
| 一个 Seurat 文件、全部默认值，从启动到打开 App 的点击数 | 6 次，其中 4 次是确认（实测，三档相同；eae 因标记基因结果要先排除，多 3 次） | 3 次，没有确认 |
| 源文件被完整读取的遍数 | 实测（Windows 字节数）：读入阶段读 2.3 到 6.5 倍源（RDS）、2.1 到 2.4 倍（h5ad，含整文件 MD5 一遍）；构建阶段再读 3.7 到 8.8 倍（RDS）、16.1 倍（1m）；Save 再读 1.0 倍 | 1（RDS：`probe`、`ingest`、`expression` 在同一个工作进程里，约 1.1 倍源，含载入包；闸门 B 第一次评审时三个进程合计读 3 遍，GB-02 改）。Job Object 的读字节里另有对刚写出的产物算 MD5 的读回（约 1.0 倍产物），不算读源 |
| 产物字节被写入的遍数 | 2（临时目录、App 目录） | 缓存与输出在同一个卷时 1；不同卷时 2 |
| 产物被读回内存 | 1 到 2 遍 | 0（校验只读清单）。写表达块时对刚写出的文件算 MD5 是例外：读回约 1.0 倍产物（页缓存，不进 R 的内存，见 4.13） |
| 产物的完整哈希 | 3 遍 | 0 遍额外的（写完每个资源后算一遍，就是上一行的读回，没有第二遍） |
| 大 h5ad 从选好文件到可以开始配置 | 新定义（第 6.11 节）：数据集的 `probe` 做完。**下限由两部分组成**：起一个工作进程并载入包（T_start，实测 3.5 至 6.3 秒，机器有负载）加适配器读一遍文件头（`eng_source()`、`cell_names()`、`meta()`、`embeddings()`、`layers()`，T_adapter，空闲时约 1.9 秒的 E-04 估计是 1.5 秒读 obs 和 var 加其余）；`probe` 不读矩阵，也不写元数据的值（那是 `ingest`，在可配置之后）。实测（GB-03，1m 3.78 GB，机器有其他进程在跑，所以只是参考；`catch\rebuild\gb\time_meta.R` 前后各量一次，取同一状态）：两遍的可配置时间 37.4 秒和 23.5 秒，同一时刻的 T_adapter 为 19.3 至 26.4 秒和 17.9 至 20.8 秒，只读 obs 和 var 为 7.0 至 10.5 秒和 7.2 至 7.7 秒；`probe` 步本身 31.1 秒和 19.9 秒；`ingest` 紧接着在同一个进程里再做 9.5 秒，所以旧定义（`ingest` 做完）对应 47.4 秒和 33.2 秒 | 不超过 T_start + 1.5 × T_adapter（所有者 2026-12-13 接受这个形式；T_adapter 取前后两次量的较大者；两遍实测分别是预算的 82% 和 67%）。**两个量的定义和量法**：**T_start** 是起一个工作进程并载入包的时间，即队列把 `probe` 交给工作进程到该步骤的第一行代码开始执行；量法是同一个任务的"选好文件到结果落盘"减去它的 `step.json` 记的用时（闸门 B 评审第 3 节就是这样得到 5.9 秒的），或在新进程里用装好的包量 `loadNamespace("CerebroNexus")` 加进程启动。**T_adapter** 是适配器读一遍文件头的时间：新进程、装好的包，从 `eng_source(文件)` 到 `probe()`、`cell_names()`、`meta()`、`embeddings()`、`layers()` 都返回，不读矩阵、不写任何值；量法是 `Rscript tools/perf/builder/time-adapter.R <包库> <h5ad 文件> <次数>`（每次一个新进程，输出的 `adapter_s` 就是 T_adapter，同一行的 `obs_var_s` 是只读 obs 和 var 的时间，只作记录），前后各量一组，取较大者。分子（"选好文件到可以开始配置"）用 `tools/perf/builder/measure.mjs --entry new` 的 `configurable` 标记减去替身对话框回答选文件的时刻。**条件（所有者 2026-12-13）**：GB-06 在空闲机器上（量前、量后各记一次整机 CPU 占用，写进测量文档）再量一次，比值（分子减 T_start，再除以 T_adapter）仍须在 1.5 以内，即分子不超过 T_start + 1.5 × T_adapter；超过时回来改设计，不放宽预算。对只读 obs 和 var 的比值（3.0 至 5.4 倍）只作记录：`probe` 要读全部元数据列才知道每一列的类型，比只读 obs 和 var 的索引多，这一部分的减少（只从 obs 的列属性取类型）已记入 `docs/backlog.md` 的 C1，所有者决定先不做 |
| 配置没有变化，再点一次构建 | 重跑构建，或依赖 Project 缓存 | 5 秒内（推测） |
| 只改名字、颜色、默认投影后构建 | 复用 H5 时 7 秒（`NEWS.md:1287-1300`） | 复用未变的步骤，改名不重读细胞矩阵。分别记录清单字节数、文件数和重跑步骤，按同一存储环境复测。10 万细胞的 7 秒预算与 eae 改名 3 秒目标分开核对（见 measure-build.md §4） |
| 提前计算已完成时，从点构建到完成 | 无对应 | 中档数据集 10 秒内（推测） |
| 不做任何配置，从选好文件到构建完成的总时间 | 实测（单次）：visium-prostate 101 秒、xenium-prime 70 秒、1m 1,012 秒；eae 旧 Builder 构建失败，未测 | 不慢于现状 |
| 保存 Project | 实测（单次）：RDS 档 5.4 到 5.6 秒（要拷一份源，读写各 1.0 倍源），1m 28.8 秒（拷 3.78 GB）；以前的记录 20 到 86 秒口径不同 | 配方写盘 50 毫秒内；没有其他要等的 |
| 打开已有 Project 到可以编辑 | 实测（单次，模式"Reload from source file"，保存后数据集是 Not cached）：小档 22 到 25 秒、1m 347 秒，等于重新读一遍源；有缓存时的用时未测 | 缓存在时 3 秒内，不读源文件（推测） |
| 改一个分组的颜色到预览更新 | 经后台进程重新生成预览 | 一帧内，不发请求 |

2026-12-17 [B-23](measure-builder.md) 安装包实测。中档 ready 后首次构建 3.940 秒、配置未变时 1.849–2.608 秒、改名 4.894 秒。合成十二数据集的 Project 保存及打开各 30 次，写入中位 1 ms，打开到可编辑状态中位 165 ms，未计浏览器。1m 全程和 eae 编辑仍保留原目标，列入 REL-02 复测。

**行数预算**（第 13 节闸门 B 条件 5）：引擎调度部分加 Builder 服务端骨架，窄口径约 5,200 行（2026-12-13 实测 5,188 行，`tools/perf/builder/count-skeleton.R`）；新增的会话（`eng_jobs_session`）和表达块统计（`eng_expression_stats`）是必要功能，不为凑数拆分或挪动文件；以后每超出 5%（约 5,460 行）要在合并请求里说明原因。

**规则**：每个合并请求如果触及第 10.1 至 10.4 节的机制，必须在描述里写明测了什么、数字是多少、在什么机器上测的。没测就写"未测"，不得写"应该更快"。

---

## 11. 测试

全部从规格新写。旧 Viewer 的测试随旧 Viewer 一起删除。

| 层 | 测什么 | 工具 | 位置 |
|---|---|---|---|
| 格式 | 写出再读回一致；清单确定性（两次写出逐字节相同）；流式与非流式产物相同；表达块解出的值等于源矩阵；校验能发现每一类损坏 | testthat | `tests/testthat/test-cnx-*.R` |
| 导出 | 每种源对象导出后与数值参考一致 | testthat | `tests/testthat/test-export-*.R` |
| 引擎 | 配方的校验；每个步骤的输入键（改哪个字段让哪些键变）；缓存命中；并行与取消；发布与中断恢复；`buildCerebro()` 的产物与直接导出逐字节相同 | testthat，不启动 Shiny | `tests/testthat/test-eng-*.R` |
| 纯函数 | 统计计算、派生量函数 | testthat，不启动 Shiny | `tests/testthat/test-v2-compute-*.R` |
| 模块 | `testServer`：给定数据集、参数、选区，断言输出 | testthat | `tests/testthat/test-v2-module-*.R` |
| 协议 | 同一批 JSON 样本和二进制样本，R 写出、TypeScript 解码，互相核对 | testthat 加 vitest | `tests/protocol-samples/` |
| 前端模块 | 状态、派生、布局、解码、绘制顺序 | vitest | `srcts/test/` |
| 端到端 | 行为契约（审计报告第 7.2 节的 18 条，加每页 5 到 10 条） | Playwright | `tests/e2e/` |
| 性能 | 第 10.5 节 | Windows 真 GPU 脚本；CI 里查传输字节数 | `tools/perf/` |
| Builder 服务端 | `testServer`：一串 `bld_edit` 和 `bld_action` 之后，配方、问题列表、任务状态符合预期 | testthat | `tests/testthat/test-bapp-*.R` |
| Builder 端到端 | 流程契约：最短路径、多数据集、改配置后重建、取消、打开 Project、源文件变化；点击数和文件读写遍数的断言 | Playwright 加文件访问计数 | `tests/e2e/builder/` |

规则：

- **不得按源码文本做断言**（读源文件再用正则匹配）。测试只能调用函数、驱动模块或驱动浏览器。
- 端到端测试的观察点只来自只读的调试接口 `window.__cnxProbe`（每个面板的点数、数据集指纹、选中的行号、图例条目、已发出的请求列表），不得读内部变量。Builder 的对应接口是 `window.__bldProbe`（配方版本、问题列表、各数据集状态、任务列表）。
- 旧 Builder 的 88 个测试文件不移植。其中验证数据处理结果的断言（读入后细胞数、列类型、默认值推断等）改写成引擎测试；验证旧机器（快照、协调进程、Project 清单、发布日志）的不保留。
- 数值比较的容差：表达值和坐标按 f32 精度（相对误差 1e-6）；计数必须完全相等。
- 测试用的小数据集由一个生成函数现造（`tests/testthat/helper-cnx.R`），另提交一个固定的小样本目录供前端测试使用。

---

## 12. 工程规则（动手前必读）

### 12.1 仓库布局

```
R/cnx_*.R                 CNX 读写库
R/eng_*.R                 构建引擎：配方、源适配器、步骤、缓存、任务、发布
R/export_*.R, convert*.R  导出函数（引擎的薄入口）和取字段的现有逻辑
R/vapp_*.R                Viewer 的 Shiny 端
  vapp_app.R, vapp_data_service.R, vapp_derive_service.R
  vapp_<页>_{ui,server,compute}.R
R/bapp_*.R                Builder 的 Shiny 端
  bapp_app.R, bapp_sync.R（配方同步，唯一发自定义消息的文件）, bapp_jobs.R, bapp_project.R
inst/web/dist/            前端构建产物（提交）：viewer、builder 两个入口和共享块
inst/cnx/manifest.schema.json   清单的 JSON Schema
inst/cnx/recipe.schema.json     配方的 JSON Schema
srcts/                    前端源码（不进 R 包，加入 .Rbuildignore）
  src/<模块>/…
  test/…
tests/testthat/           R 测试
tests/e2e/                Playwright（不进 R 包）
tests/protocol-samples/   R 与前端共用的样本
tools/                    规则检查、构建、计时脚本
docs/rebuild/             本文、TODO、功能清单、行为契约
```

- 新的 R 代码**全部在 `R/` 下**，属于包的命名空间。`inst/` 下不得有新的 R 代码（生成的 App 里那个固定的 `app.R` 模板除外）。R 包的 `R/` 目录不能有子目录，所以用文件名前缀分组。
- 旧的 `inst/viewer/` 和 `inst/builder/` 在发布前原样保留，发布时删除，不改名、不搬迁。

### 12.2 分支与提交

- 集成分支 `rebuild/main`，从当时的主线拉出，定期把主线合进来。所有工作以小的合并请求进入集成分支，一个任务一个分支，命名 `rebuild/<任务编号>-<主题>`。
- 不向上游仓库推送集成分支或开合并请求，除非项目所有者明确要求。
- 提交信息沿用仓库现有风格：英文，`类型(范围): 描述`。**不加任何 AI 署名、共同作者或"由某某生成"的字样。**
- 每次推送前对 R 代码跑 `air format`，并把格式化的改动一并提交。
- 文档用 roxygen2 8.1.1 重新生成，不得手改 `man/*.Rd`。

### 12.3 硬性规则（由 `tools/check_rebuild_rules.R` 自动检查，CI 必过）

下表里"新 R 代码"指 `R/cnx_*.R`、`R/eng_*.R`、`R/vapp_*.R`、`R/bapp_*.R`，VIV 组再加 `R/img_*.R`（显微图的读取：TIFF、Zarr、远程）。

| 规则 | 范围 |
|---|---|
| 不得出现 `<<-` | `R/vapp_*.R`、`R/bapp_*.R` |
| 不得用 `renderUI` 生成输入控件 | `R/vapp_*.R`、`R/bapp_*.R` |
| 不得用 `later::later` 来安排先后顺序 | `R/vapp_*.R`、`R/bapp_*.R` |
| 不得调用 `sendCustomMessage`，`vapp_data_service.R`、`vapp_derive_service.R`、`bapp_sync.R` 除外 | `R/vapp_*.R`、`R/bapp_*.R` |
| 不得出现 `.crb`、`crb_`、`viewer_pack`、`Cerebro$new`；`rhdf5`、`HDF5Array` 只允许出现在读 h5ad 的源适配器里 | 新 R 代码、`srcts/` |
| 不得拼数据集内部的文件路径（`expr/`、`meta/`、`proj/` 等字面量） | `R/cnx_*.R` 之外的所有 R 代码 |
| 不得 `source()`、`sys.source()` 包内的 R 文件；不得维护"运行时要加载的文件清单" | 新 R 代码 |
| 不得依赖 `shiny`：引擎必须能在没有 Shiny 会话时运行 | `R/eng_*.R`、`R/cnx_*.R` |
| 不得出现防过期用的序号字段（`epoch`、`generation`、`nonce`、`token` 作为任务或消息的字段名；访问令牌除外） | `R/eng_*.R`、`R/bapp_*.R`、`srcts/src/builder*` |
| 不得对源文件做整文件哈希（`md5sum`、`digest(file=)` 作用于源路径） | `R/eng_*.R`、`R/bapp_*.R` |
| 配方里不得出现密码字段；`recipe.schema.json` 不得定义这类字段 | 配方 |
| 单个 R 文件不超过 1,000 行；单个 TypeScript 模块文件不超过 800 行 | 新代码 |
| 模块之间没有循环依赖；依赖方向符合第 8.2 节 | `srcts/` |
| `Shiny.` 只出现在 `bridge`；`fetch(` 只出现在 `store`；`getContext(` 只出现在 `render` | `srcts/` |
| `WebAssembly.` 只出现在 `store` | `srcts/` |
| 远程取数（`httr2`、`curl`、`download.file`、`url(`）只出现在 `R/img_remote*.R`；该文件里每个出口前必须调用 `img_host_allowed()`（决定 28） | 新 R 代码 |
| 测试里不得读源码文件做正则匹配 | 新测试 |
| 没有"旧格式""兼容""legacy"分支 | 新代码 |
| 前端不另存一份队列或忙闲状态：不声明名为 `queue`、`pending*`、`inFlight*`、`activeJob*`、`runningJobs`、`busy*`、`isBusy*` 的变量或字段（队列和任务状态只来自 R 的 `bld_state`、`bld_jobs`） | `srcts/src/builder*` |

检查脚本对上表的解释（S-17 定）：

- “新 R 代码”按文件名前缀 `cnx_`、`eng_`、`vapp_`、`bapp_` 划定；`img_` 由 VIV-01 随显微图读取器一起加进脚本的 `NEW_R`。导出和转换文件（`export_*.R`、`convert*.R`）在 X 组改写时加入检查范围（改脚本里的 `NEW_R`）。
- 读 h5ad 的源适配器文件固定命名 `R/eng_source_h5ad*.R`，`rhdf5`、`HDF5Array` 只允许出现在它们里面。
- 数据集内部路径字面量指以 `cells/`、`expr/`、`meta/`、`proj/`、`groupstats/`、`tables/`、`spatial/`、`traj/`、`immune/`、`hla/`、`trekker/`、`images/`、`extra/` 开头的字符串，或 `file.path()` 的第一个参数是它们。新增资源目录时同步改脚本里的 `CNX_DIRS`。
- 检查是逐行的文本匹配，注释里的内容不算。确有规格允许的例外（例如 Builder 的访问令牌），在该行或上一行写注释 `# cnx-rules: allow <规则名>`（TypeScript 用 `//`），并写明理由。
- 规则名：`no-superassign`、`no-renderui-input`、`no-later-order`、`no-custom-message`、`no-old-format`、`hdf5-only-in-h5ad-adapter`、`no-path-literal`、`no-runtime-source`、`no-shiny-in-engine`、`no-staleness-field`、`no-file-hash`、`no-recipe-password`、`max-lines-r`、`max-lines-ts`、`no-module-cycle`、`module-direction`、`bridge-only-shiny`、`store-only-fetch`、`render-only-getcontext`、`wasm-only-in-store`、`remote-fetch-only-in-img-remote`（后两条随 VIV-01 加入脚本）、`no-source-regex-in-tests`、`no-legacy-branch`、`no-builder-local-state`。
- 脚本和样例在 `tools/check_rebuild_rules.R`、`tools/test_check_rebuild_rules.R`、`tools/rules-fixtures/`；CI 在 `.github/workflows/rebuild-rules.yaml`。

### 12.4 验证

- 跑测试、构建、检查：在 WSL 里。项目在 Windows 盘上时，先用 `rsync -a --delete` 同步到 `~/tmp_cerebro/<年月日_时刻_主题>/` 再跑；同步前确认源目录里有 `DESCRIPTION`，源路径用字面的 `/mnt/c/...`。
- Viewer 的计时：只在 Windows 真 GPU 上测。WSL 的数字不算。
- Windows 上的 R 用 `C:\R\R-4.6.1`。
- 临时文件、日志、截图放 `C:\Users\wangx\Projects\catch\` 下的子目录，不放进仓库。
- 改了 `www` 下的 JS 或 CSS 后要重启应用再看效果。

### 12.5 完成的定义

一个任务算完成，必须同时满足：

1. TODO 里该任务的验收条件全部满足，证据（命令输出、数字、截图路径）写在合并请求描述里。
2. 新代码有测试，CI 全过，规则检查全过。
3. 触及性能机制的，有实测数字（第 10.5 节的规则）。
4. 实现与本文不一致的地方，本文已在同一个合并请求里修改。
5. TODO 里该任务已勾选，并注明合并的提交号。

### 12.6 拿不准时

- 本文没写到的细节：按"最少的状态、最少的路径"选，并把选择补进本文。
- 发现本文有错或自相矛盾：停下来改本文，不要绕过去。
- 发现需要的功能不在功能清单里：先查冻结基线。基线有的，补进功能清单并在 `todo.md` 开任务做（第 3.1 节"对等"），不是"不做"；基线没有的，是新想法，记到 `docs/backlog.md`，9.0 不做。
- 页面形态与"实现简单"或预算冲突：改页面，更新功能清单和本文对应的小节（第 3.3 节）。
- 估算和实测冲突：以实测为准，并把数字写回本文。

---

## 13. 里程碑与闸门

工作量用相对大小表示。任务明细见 TODO。

| 里程碑 | 内容 | 大小 | 退出条件 |
|---|---|---|---|
| M0 规格与基线 | 功能清单（Viewer 和 Builder）、行为契约、数值参考、旧基线（Viewer、构建、Builder 流程）、环境验证、规则检查脚本 | L | 此后不再需要运行旧 Viewer 和旧 Builder 来做验证 |
| M1 格式、引擎核心与导出 | CNX 读写库；配方、源适配器、步骤、组装、`buildCerebro()`（进程内、无缓存）；全部导出函数改为引擎的入口；样本数据集重新导出 | XL | 样本数据集符合数值参考；两条表达写入路径产物一致；构建预算满足 |
| M2 骨架与 Projection | 前端工具链和基础模块；R 端数据服务；Projection 页端到端 | XL | **闸门 A** |
| M3 公共功能与 Gene expression | 过滤、图例、选区、表、导出、设置；基因着色 | L | 契约测试全过；预算满足 |
| M4 Spatial | 单 section、底图、网格、边界、分子点 | XL | 网格相关预算满足 |
| M4b 大显微图与多通道（VIV 组） | 金字塔 OME-TIFF、多通道、Zarr、Z/T、概览、拆分、轮廓、配准、远程图像；格式、引擎、Builder、Viewer 四处；演示与验收数据。格式与引擎部分在 M1 之后即可开始，Viewer 部分在 M4 之后 | XL | `features/images-viv.md` 逐项通过；第 10.5 节大显微图预算在 Windows 真 GPU 上对 8.8.0 实测满足 |
| M5 Linked views 与状态 | 联动、保存、分享、恢复 | L | 契约测试全过 |
| M6 专科散点 | Trajectory、免疫克隆投影、motif 网络、Trekker | L | 契约测试全过 |
| M7 统计页 | 全部统计页写成模块；登录 | XL | 每页输出符合数值参考 |
| ME 引擎的缓存、任务与发布 | 缓存目录、工作进程池、调度与提前计算、进度与取消、打包发布。与 M2 并行，M1 完成后即可开始 | L | 引擎测试全过；文件读写遍数符合预算 |
| MB Builder | 先做骨架（外壳、配方同步、添加数据集、任务进度、问题列表、输出栏、构建、预览），过**闸门 B**，再做各配置面板和 Project。骨架依赖 ME 和闸门 A 之前的前端基础模块 | XL | 流程契约全过；流程预算满足；功能清单逐项通过 |
| M8 发布 | 切换两个入口；删除旧 Viewer、旧 Builder、旧格式代码和选项；9.0.0 | L | 功能清单逐项通过；全部预算满足 |
| M9 之后 | R 端和引擎的热点评估 | M | 有数据支持的结论 |

Canvas 2D 后备（FP-11）在闸门 A 之后随 FP 组做，M8 发布前必须完成（对等）。

**闸门 A（M2 结束）是 Viewer 的去留点**，四项都过才继续：

1. Projection 页在全部样本数据集上符合数值参考，行为契约全过。
2. 第 10.5 节 Viewer 预算里与 Projection 有关的全部满足。
3. 单上下文多面板在最大数据集、最多面板的布局下可用（帧率和显存有记录）。
4. 基础设施（前端的 `protocol`、`store`、`dataset`、`state`、`derive`、`bridge` 加 R 的两个服务）合计不超过约 2,500 行。

**闸门 B（Builder 骨架完成）是 Builder 的去留点**，五项都过才继续做配置面板：

1. 小、中、大三档各一个数据集，全部默认值，从启动到打开 App 只需 3 次点击。
2. 文件访问计数符合第 10.5 节：源文件读一遍，没有整文件哈希，产物不读回，同卷时产物字节只写一遍。
3. 大档 h5ad 的"可以开始配置"时间满足第 10.5 节的预算（T_start + 1.5 × T_adapter，定义见第 6.11 节）。
4. 用 Builder 保存下来的 `recipe.json` 调 `buildCerebro()`，产物与 Builder 构建的逐字节相同。
5. 引擎的调度部分（配方、步骤框架、缓存、任务、发布；不含源适配器和分析函数）加 Builder 的服务端骨架，合计约 5,200 行（2026-12-13 实测 5,188 行；以后每超出 5% 要说明原因）。**口径（2026-12-13 评审后改，闸门 B 实测基线，所有者第二次评审定为现状）**：数 `R/` 下不是空行也不是注释行的行（`tools/perf/builder/count-skeleton.R`）；窄口径 = 配方（`eng_recipe`）、步骤框架（`eng_steps*` 的框架部分）、缓存、任务、发布、`buildCerebro()` 入口（`eng_build`），加全部 `bapp_*`；2026-12-13 第一次评审实测 4,724 行，GB-01 至 GB-04 之后实测 5,188 行，所有者第二次评审把预算定为这个基线：约 5,200 行。多出来的是必要功能——会话（`eng_jobs_session`，源只读一遍，GB-02）和表达块统计（`eng_expression_stats`，GB-01/GB-04）、值状态与状态消息；不为凑数拆文件。不含源适配器、分析函数、ingest、默认值与问题规则（`eng_defaults`、`eng_issues`、`eng_palette`）、包装与报告（`eng_package`、`eng_report`、`eng_login`、`eng_export`）、步骤体。原先的 4,000 是推测，没有口径；现状对应的 `worker.R`、`coordinator.R`、`publish.R`、`project.R`、`server/project.R`、`async.R`、`plan/` 合计远超 20,000 行。`eng_issues`（811 行）是最大的一块，记作以后可精简，不为过这一条去拆或挪文件。

任何一个闸门不过就停下来改设计。此时改格式、协议和配方的代价最小。

Viewer 和 Builder 是同一个项目的两条并行工作线，共用格式、读写库、引擎和前端基础模块，在 9.0.0 **一次发布**，没有先后发布的方案。

---

## 14. 决定记录

这些由方案作者统筹定案。带"改判条件"的，只有条件被实测触发才重新讨论。

| # | 决定 | 理由 | 改判条件 |
|---|---|---|---|
| 1 | CNX 目录是唯一格式 | 消除双路径和全部回退 | 无 |
| 2 | 表达按基因分块、行号差分、gzip，f32，浏览器与 R 共用 | 第 4.6 节 | M1 实测（TODO F-24）：冷缓存取单基因比旧路径慢，或磁盘超过预算，则调块大小和压缩；不回到"经 R 取" |
| 3 | TypeScript 加 esbuild，产物随包发布 | 类型检查和模块边界 | 无 |
| 4 | 界面层用 Preact 加 signals | 手写 DOM 是界面类缺陷的主要来源 | M2 发现与 Shiny 外壳有隔离不了的冲突，则退回手写 |
| 5 | 统计页直接写成模块 | 没有新旧并存阶段 | 无 |
| 6 | 发布前旧 Viewer 只修严重问题，不再加跨接缝的优化 | 这些代码在新设计里不存在 | 无 |
| 7 | 旧 Viewer 冻结新功能 | 清单不冻结，重写没有终点 | 无 |
| 8 | **WebGL2 为主；整页一个上下文；建不出 WebGL2 时用一个小的 Canvas 2D 后备**（2026-12-13 改判；原为"第一版只有 WebGL2 一个后端"） | 主路径只有一条，现有 WebGL2 路径已能画全部功能；对等原则：旧版没有 GPU 时 Projection 页和图像都能画（Canvas 2D 与 CPU 合成），项目所有者要求旧功能一项不丢；后备只实现同一个 `Renderer` 接口，慢可以，不为它另起渲染架构 | 闸门 A 上 WebGL2 在最大数据集上帧率不达标，则在同一接口后加 WebGPU 后端；单上下文不可用则退回"每面板一块画布、共享一个离屏上下文"；后备长到需要自己的渲染架构（超过约 1,200 行，或要改 `Renderer` 接口），则停下来重估 |
| 9 | R 的表用 qs2 | 只有 R 读；不加依赖 | 需要让浏览器或其他语言读这些表时再换 |
| 10 | 取消 `.crb` 和 `Cerebro` R6 类；`readCerebro()` 返回只读句柄；没有 `saveCerebro()` | 整对象在内存里组装再序列化，是不能流式、取一个基因也要读整个对象的根源 | 无 |
| 11 | 格式、构建引擎、Builder、Viewer 作为一个项目统筹，一起开发，一次发布 | 四者通过格式耦合，分开做或分开发布必然要留兼容层 | 无 |
| 12 | **Builder 整个重写**：流程、状态、进程模型、Project（上一版判为"不重写，发布后再审计"，已推翻） | 优化流程本身是重写的目的；补做的调查显示，95 个 fix 里约一半落在 Project、进程、发布和产物格式这些机器上，而不是数据处理上（第 6.4 节） | 无 |
| 13 | 新代码在集成分支上开发，不进上游主线，直到发布 | 上游仓库不属于本项目；半成品不应进发布包 | 项目所有者另有安排 |
| 14 | 校验和用 MD5，浏览器不验 | R 自带，不加依赖 | 大数据集上算校验和成为构建瓶颈时换更快的算法 |
| 15 | **做瓦片金字塔和多通道图像，范围见 `features/images-viv.md`**（2026-12-13 改判；原决定为"第一版不做瓦片和多通道图像"） | 项目所有者要求 9.0 包含旧分支 8.7.0、8.8.0 里的这部分功能（旧功能一项不丢） | 无 |
| 16 | 一个构建引擎，三个入口；配方是构建侧唯一的状态 | 界面、命令行、函数调用走同一条路，才能脱离界面测试和复现 | 无 |
| 17 | 步骤按输入键缓存；`ingest` 写出源里的全部内容，取舍只在组装时做；贵的步骤提前在后台跑 | 多数编辑只重跑组装；迟到的结果无害，不需要防过期的协议 | 暂存全部内容的磁盘占用在大数据集上成为问题，则提前计算改为默认关闭、`ingest` 只写配方引用的列 |
| 18 | 不拷源文件快照；源的身份用字节数、修改时间、文件编号 | 快照让每个源文件多读一遍、多写一遍；整文件哈希对 20 GB 的文件是分钟级 | 实际使用里出现"三项都没变但内容变了"的情况，则加首尾各 1 MiB 的抽样哈希，仍不做整文件哈希 |
| 19 | 不把所有输入转成 Seurat 对象；引擎通过源适配器取字段 | 转换是大文件打开时间的主要部分 | 某个分析函数必须要完整的 Seurat 对象且无法由暂存数据集组装，则只在那个分析步骤内部转换 |
| 20 | 进程只有两种：界面进程和一组工作进程。没有协调进程、写入进程、拷贝进程 | 结果按输入键登记后，这些进程存在的理由（串行化写入、防过期、父进程复核）不再成立 | 实测界面进程里的清单校验或发布改名让界面停顿超过 1 秒，则把这两步挪进工作进程 |
| 21 | 新的 R 代码全部在包的命名空间里；没有运行时加载的脚本 | 运行时加载带来文件清单、字节码缓存、文件身份核对三套机器和一批"源码模式与安装模式不一致"的缺陷 | S-14 查明生成的 App 必须能在没装本包的环境里运行，则加一个打包步骤，不回到运行时加载 |
| 22 | Builder 是一个工作区；持续校验加问题列表，取消"检查"标记和 Review 阶段；Builder 前端与 Viewer 共用模块 | 四个门控阶段让默认路径多出三次确认，并且任何编辑都要重走一遍；两套渲染代码让预览与最终显示不一致 | 闸门 B 试用后认为构建前必须有一次明确的确认，则在"构建"上加一个摘要对话框，不恢复阶段门控 |
| 23 | Project 是配方加一个可以删掉的缓存；源文件默认只引用；配方自动保存 | 现状的 Project 是一套内容寻址的仓库，约四分之一的代码在证明文件没变 | 用户需要可整体搬走的目录时用"收进项目"；不恢复内容寻址 |
| 24 | Builder 的信任模型是"本地、单用户"；公开演示模式只读示例数据 | 现状的多重复核没有成文的威胁模型；本地工具里工作进程与界面进程同权限 | 要做托管的多人 Builder 时另行设计隔离 |
| 25 | 旧 Builder 冻结到发布，不做"两种落盘方式"的开发期开关 | 旧 Builder 整个要删，给它接新格式是白做 | 无 |
| 26 | 页面为功能和性能让路；功能清单按能力写；旧 Builder 的界面不作参考 | 项目所有者明确：两个应用的页面都可以让步；Builder 很重要，但它现有的页面前端质量差，需要改就改 | 无 |
| 27 | 大显微图的像素留在原文件里，默认原样（流式）拷入数据集，配方可选只记路径；瓦片由 R 的处理函数按字节范围读，TIFF 瓦片由浏览器后台线程解码（Zarr 由 R 解码）；不预先切成瓦片文件，不转格式 | httpuv 静态路径不支持范围请求（第 4.7 节），而一个 TIFF 有几 GB 不能整个下发；原文件已有金字塔；不转格式就不丢像素，也不用重新编码几个 GB | 瓦片路由使另一个会话的统计页响应慢于空闲时的 +10%（第 10.5 节），则构建时把图切成每个瓦片一个静态文件（磁盘占用另算） |
| 28 | 远程图像在清单里只记网址；允许的主机由 App 的 `remote_image_hosts` 决定，默认空 | 数据集目录要保持自包含和不可变，远程图像是唯一的例外，必须由部署者明确放行；清单里不带口令和本机路径 | 无 |

与更早版本的差别：决定 8 从"WebGPU 优先"改为"只有 WebGL2"，2026-12-13 又补上 Canvas 2D 后备；决定 10 从"保留 `Cerebro` 对象"改为"取消"；决定 12 从"Builder 界面不重写"改为"整个重写"；新增 16 至 28；决定 15 于 2026-12-13 由"不做"改为"做"。

---

## 15. 风险

| 风险 | 说明 | 应对 |
|---|---|---|
| 范围扩大 | 现在包含格式、构建引擎、Builder、Viewer 四块，两个应用都重写 | 四块之间只通过格式、读写接口、配方三处耦合；M1 先把格式和配方定死；Builder 与 Viewer 并行，各有一个闸门；进度紧张时简化页面（第 3.3 节），不拆分发布 |
| 一次性替换 | 发布前没有面向用户的交付 | 集成分支上从 M2 起可日常使用；每个里程碑以测试和预算收口 |
| 功能长尾 | 免疫组库加 HLA 约 14,000 行细节 | 计算函数直接取用；功能清单在 M0 冻结；统计页放最后；页面形态可以简化 |
| 第二系统效应 | 从零写容易顺手加东西 | 清单之外的不做；规则自动检查 |
| Builder 测试重写量 | 88 个测试文件、1,193 个测试全部作废 | 数据处理结果的断言改写成引擎测试（引擎不依赖 Shiny，写起来便宜）；旧机器的测试不保留 |
| Builder 功能长尾 | 空间对齐、免疫与 HLA 导入、附加材料、作者预设各有一批细节 | 功能清单在 M0 冻结（S-06、S-19）；取字段和导入的函数直接取用；闸门 B 之后才做面板；面板以"能完成这项能力的最简单形态"为准，不照旧界面 |
| 提前计算占磁盘 | 暂存全部列加表达矩阵，用户可能最后并不构建 | 磁盘不足时不提前算；缓存有容量上限和清理；决定 17 的改判条件 |
| 身份不做哈希 | 同大小、同修改时间但内容不同的文件会被当成没变 | 决定 18 的改判条件；"重新读入"始终可以手动触发 |
| 硬链接 | 不同卷、不支持硬链接的文件系统、网络盘 | 自动退回拷贝；测试覆盖两种情况 |
| 分析改为读暂存数据 | marker 等函数现在吃 Seurat 对象，改为从表达块组装输入后结果可能有细微差别 | 结果必须与数值参考一致（容差见第 11 节）；不一致就按决定 19 的改判条件处理 |
| 表达分块 | 块大小影响取数速度和文件数；最大数据集可能有近万个块文件 | TODO F-24 实测后定；按千分目录 |
| 磁盘占用 | 不再用 HDF5 的压缩，体积可能上升 | 差分加 gzip；预算 1.5 倍；实测 |
| 只有 WebGL2 做主路径 | 旧实现优先用 WebGPU，原因未查清；后备只在建不出 WebGL2 时用 | 闸门 A 实测；接口留好；Canvas 2D 后备见 FP-11 |
| 没有图形硬件 | 浏览器是否还自动回退到软件渲染未核实 | TODO S-13 实测；三档处理 |
| 静态路径在托管环境下 | Shiny Server、Connect、shinyapps.io 未验证 | TODO S-12；有后备方案 |
| 登录下的静态文件 | 靠带令牌的前缀，网址泄露即可访问直到会话结束 | 需要更强保护时改用经 R 的处理函数 |
| 多个 AI 并行实现时的漂移 | 各自对规格理解不同 | 规格为准、规则自动检查、协议样本两端共用、清单有 JSON Schema |
| 用户侧的断裂 | 旧数据要重新导出，视图和链接作废 | 大版本号；发布说明 |
| 别的分支上的功能 | 区域子集等不在基线上（8.7.0、8.8.0 的图像功能已纳入，决定 15） | S-15 已查清：见 `open-questions.md` Q-006，其余默认不纳入 |
| 大显微图的长尾 | 单文件几 GB；压缩方式和文件布局很多（JPEG 2000、条带、Bio-Formats 变体、Zarr 编码）；R 的处理函数占主线程；拷贝耗时和磁盘占用 | 旧分支的测试和 Viv 的 MIT 夹具带进来（VIV-22）；决定 27 的改判条件；预算在 Windows 真 GPU 上对 8.8.0 实测（VIV-24、VIV-25） |
| 远程图像 | 数据集不再自包含；远程站点的行为（范围请求、跨域、限速）不受控 | 决定 28；只放行名单上的主机；失败的瓦片留空并可重试；用本机的范围请求服务器做可重复的测试（VIV-18） |

---

## 16. 待验证清单

| # | 内容 | 任务 | 影响 |
|---|---|---|---|
| 1 | ~~httpuv 静态文件是否支持范围请求~~ 已测：不支持 | — | 分块文件 |
| 2 | 托管环境和登录模式下静态路径是否可用 | S-12 | 第 7.4 节 |
| 3 | 没有图形硬件时各浏览器的行为；Canvas 2D 后备在关闭 WebGL2 的浏览器里的可用性和点数上限 | S-13；FP-11 | 决定 8 |
| 4 | 现状为什么把 Viewer 源码拷进 App | S-14 | 第 6.7 节 |
| 5 | ~~有多少数据集的 section 表达与主矩阵不一致~~：没有（Q-005）；别的分支上的图像功能：已纳入（决定 15，Q-006） | S-15 已完成 | 第 4.6、4.8 节 |
| 6 | 块大小、压缩方式、磁盘占用、冷热缓存下的取数耗时 | F-24 | 决定 2 |
| 7 | 旧 Viewer 和旧构建的全部基线 | S-10、S-11 | 所有预算的分母 |
| 8 | 单上下文多面板的帧率和显存 | P-05 | 决定 8 |
| 9 | 浏览器端解稀疏表达加着色的耗时 | G-08 | 基因着色是否更快 |
| 10 | 网格按 section 取数的首图和到齐时间 | SP-08 | 网格预算 |
| 11 | 多用户时的互相等待 | REL-02 | P-S1 的实际效果 |
| 12 | `DecompressionStream` 在目标浏览器里的可用性和速度 | W-02 | 表达块和文本的解压 |
| 13 | R 端 gzip 读块的方式（`gzcon` 或 `memDecompress`）和速度 | F-10 | `expr_mean` 的耗时 |
| 14 | R 端耗时分布 | REL-07 | 是否需要 C++ |
| 15 | 旧 Builder 的流程基线：点击数、各阶段耗时、源文件和产物的读写遍数 | S-20 | 第 10.5 节流程预算的分母 |
| 16 | 大 h5ad 不转 Seurat 时，从选文件到可配置的实际时间 | E-04、GATE-B | 决定 19 |
| 17 | marker、富集等分析从暂存数据集取输入，结果是否与现状一致 | E-12 | 决定 19 |
| 18 | Windows（NTFS）和常见 Linux 文件系统上，硬链接近万个块文件的耗时；跨卷时退回拷贝的耗时 | E-16 | P-B13 |
| 19 | 文件的字节数、修改时间、文件编号在 Windows 和 WSL 下是否稳定可取 | E-06 | 决定 18 |
| 20 | 工作进程同时读入两个大数据集时的内存峰值 | E-20 | 默认的工作进程数 |
| 21 | 暂存数据集（全部列）比最终数据集多占多少磁盘 | E-08 | 决定 17 |
| 22 | 旧 Builder 里父进程复核子进程结果的原因（没有成文记录，目前是推测） | S-21 | 第 6.13 节 |
| 23 | 8.8.0 在 Windows 真 GPU 上打开大显微图、缩放平移、切通道、切 Z/T 的用时（预算的分母） | VIV-24 | 第 10.5 节大显微图预算 |
| 24 | R 的瓦片路由发瓦片时，另一个会话统计页的响应变化 | VIV-25 | 决定 27 |
| 25 | 大显微图拷入数据集的耗时和磁盘；是否允许"只记路径、不拷" | VIV-05、VIV-25；所有者（Q-011） | 决定 27、第 4.8.1 节 |

---

## 附录 A：旧字段到新格式的对应

| 旧字段（`R/class-Cerebro.R`） | 新格式里的位置 |
|---|---|
| `version` | `build.json` |
| `experiment` | 清单 `dataset`；剩余内容进 `tables/`（`experiment`） |
| `technical_info` | `group_colors` 进各列的 `colors`；`observation_unit` 进 `dataset`；剩余进 `tables/` |
| `parameters` | `main_group` 进清单；剩余进 `tables/` |
| `groups` | 清单 `groups` 加各列的 `levels` |
| `cell_cycle` | 清单 `cell_cycle` |
| `gene_lists` | 清单 `gene_lists` 指向的 JSON |
| `expression` | `expr/` |
| `expression_backend`、`crb_schema`、`spatial_molecule_backend`、`immune_repertoire_backend`、`cell_fingerprint` | 取消 |
| `meta_data` | `cells/` 加 `meta/` |
| `projections` | `proj/` |
| `most_expressed_genes` | `tables/`（`most_expressed_genes`） |
| `mean_expression` | `groupstats/` |
| `marker_genes`、`enriched_pathways` | `tables/` |
| `trees` | `tables/`（`tree`） |
| `trajectories` | `traj/` |
| `extra_material` | `tables/`（`extra_table`、`extra_plot`） |
| `immune_repertoire` | `immune/` 加 `tables/` |
| `hla_typing` | `tables/`；motif 网络进 `hla/` |
| `spatial` | `spatial/` |
| `trekker` | `trekker/` |

## 附录 B：公开函数的去留

| 函数 | 处理 |
|---|---|
| `exportFromSeurat`、`exportFromSCE`、`convertSeuratToCerebro`、`convertSCEToCerebro`、`convertH5adToCerebro`、`convertSpatialDataToCerebro` | 保留名字；产物改为 CNX；删除存法相关的参数 |
| `readCerebro` | 保留名字；返回只读句柄 |
| `launchCerebro`、`launchCerebroBuilder`、`createShinyApp` | 保留名字；参数按新设计整理（TODO REL-05）。`createShinyApp` 内部是引擎的 `package` 步骤 |
| `exportToH5ad` | 保留；改为从 CNX 读 |
| `addImmuneRepertoire`、`addPercentMtRibo`、`calculatePercentGenes`、`extractMonocleTrajectory`、`getEnrichedPathways`、`getMarkerGenes`、`getMostExpressedGenes`、`performGeneSetEnrichmentAnalysis`、`hla_normalize_typing`、`convertSCEToSeurat`、`readH5adAsSCE`、`readSpatialDataAsSCE`、`downloadDemoData` | 保留（作用于源对象，与格式无关）；`downloadDemoData` 改为下载 CNX |
| `Cerebro`（类）、`saveCerebro`、`convertCerebro`、`buildViewerPack`、`readViewerPack`、`validateViewerPack` | 删除 |
| 新增 | `validateCerebro`、`packCerebro`、`unpackCerebro`、`buildCerebro` |

### 显微图接口去留（VIV-26）

以下例子对应 `vignettes/articles/spatial_analysis.Rmd`。启动入口切换前以
`createShinyApp()` 的参数为准。REL-03、05 切换后，`launchCerebro()` 同名参数沿用相同含义。

| 清单 | 9.0 接口和示例 |
|---|---|
| VIV-801 | 保留 `readOmeTiffInfo("slide.ome.tif")$levels`，只读结构。 |
| VIV-802 | 取消 `spatialImageReference()`。Seurat 的 `@misc$cerebro_spatial_images` 或 SCE 的同名元数据按切片和标签分层。例 `list(s = list(DAPI = list(path = "a.ome.tif", alignment = diag(3))))`。 |
| VIV-803 | 导出函数接受 `spatial_images = list(s = "a.ome.tif")`。多图、channels、roi_field 和 roi_value 放在上述元数据叶子。原 bounds 和应用层 spatial_image_settings 改由配方 range、align 表达。 |
| VIV-804 | `createShinyApp(datasets, "app", remote_image_hosts = "images.example.org", linked_image_dirs = normalizePath("images"))`。不设置时不开放外部地址。 |
| VIV-805 | `readSpatialDataAsSCE("a.zarr", regions = "cells", spatial_images = "reference")`。转换入口同样支持区域、表、图片选择。 |
| VIV-806 | `saveRDS(sce, "slide.rds")` 后用 `readRDS("slide.rds")` 取回配准与引用，文件需仍在原位置。 |
| VIV-807 | `downloadDemoData("Mouse brain (Xenium)")` 后交给建站函数。正式托管和大图示例按 A-03、VIV-21 验收。 |

普通演示包默认使用版本标签和 master 两个路径。部署方可用 R 选项 `CerebroNexus.demo_mirror` 指定同一目录结构的 HTTPS 地址，或仅用于本机测试的 HTTP 回环地址。镜像不能改登记的包大小、MD5 或请求顺序。安装目录只读，发现损坏的随包文件时检查并修复用户缓存。两个大包的单独目录 `CerebroNexus.large_demos` 不随普通镜像更改。


### VP-05c 表单接入约定

Spatial 把已有 Auto 放在 Point size 旁，开启时锁定当前倍率，关闭后继续编辑。保持 0.25–4 倍、各切片预设和缩放算法。Trekker 的 Colour by 按细胞分组、表达与分析、定位指标列出，保留选项标识和顺序。这两处接线随公共控件验收，页面其余调整归 VP-05i、VP-05n。

### VP-05b 面板偏好

外壳与 Projection、Spatial、Clonal UMAP、Linked 的手动开关共用显示全部面板偏好，随 VP-05b 接线，硬件加速可用时隐藏。工厂入口的 WebGL2 探测与实际渲染器共用软件设备判定，避免软件 WebGL2 误报硬件。Linked 恢复已保存布局时使用布局自己的值，不改全局。之后手动操作任一开关仍更新偏好。

### VIV-15 拆分与概览

保持 VIV-13g 的屏幕竖线，切口穿过图中线上的保存位置。若中线恰好竖直，横拖没有唯一解，隐藏拖钮并提示先转动视图，不写入新的切口。概览随图片转动，只在图片超出视野时显示，Overview 可隐藏它。All / None 同时作用于两侧，Reset 只还原通道，避免丢掉当前层面和视野。无图时的点缩略图 PRJ-115 由 Projection 接入。

## Q-011 落地记录（2026-12-17）

第 1、4、7、9 项沿用 2026-12-13 的所有者决定。其余按所有者授权自主选择的技术方案记录，未代签验收。

1. WebGL2 不可用时保留 Canvas 2D，受第 8.7 节限制。
2. Spatial 与 Linked views 共用轮廓。Cells 默认显示轮廓，视口内同时保留最多四张大图。
3. Lung13 以实际压缩包和视野编号为准。实测 CellComposite 下有 20 张图，CellOverlay 不作为唯一目录。
4. 本地显微图默认随数据集拷贝，流式校验。显式外链另计。
5. 远程主机按应用授权，空名单默认拒绝。正式启动器由 REL-03 核对。
6. 决定 27 已触发改判。构建应用时为随包本地图准备静态图块，远程引用按需请求。原图上传与调色表更新分开计数。远程并发指标仍由 REL-02 追踪。
7. VIV-704 至 706 的 Builder 界面部分，9.0 不做，已在 backlog B7，所有者已认可（2026-12-13）。后续已实现的部分保留，实测边界见 measure-viv.md。
8. 自动朝向在浏览器按图和细胞分布计算，手工配准优先。
9. 真数据与构造样本分列。仅下载本次获准样本，未向外发布数据。

### VIV-23 远程 TIFF 的短时复用（2026-12-17）

允许同一应用在五秒内复用成功返回的远程 TIFF 图块。上限 64 条和 16 MiB，先到任一上限就淘汰较早的响应。每次仍检查会话前缀与数据集许可，只有相同指纹、切片、图片与完整查询才命中。超过 1024 字节的查询不缓存。主机许可按应用固定。错误、未完成请求、链接文件和 Zarr 解码结果不进入此缓存。

### 2026-12-17 本机交付验收授权

所有者授权自主验收和裁定。先在 A-03 切换 launchCerebro 到 CNX，解除 A-03 和 REL-03 的循环依赖。REL-03 再清理旧应用并切换 Builder。普通示例使用随包归档，大图由本机私有 HTTP 镜像提供，目录和校验清单由部署者配置，不对外发布。
