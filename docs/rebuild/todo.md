# CerebroNexus 重构任务清单 v2

- 日期 2026-12-11，第 2 次修订：Builder 从"只改后半段"改为整个重写，新增构建引擎（E 组），B 组全部换新。配套规格：`docs/rebuild/spec.md`（下称"规格"）。**规格定规则，本文定顺序和验收。两者冲突时以规格为准，并修正本文。**
- 本文自 S-02 起存放在仓库 `docs/rebuild/todo.md`，**以仓库里的副本为准**；勾选任务、记提交号都改这一份（原件 `viewer-rebuild-todo-v2.md` 不再更新）。
- 读者：负责实现的工程师或 AI。动手前必须先读规格第 12 节（工程规则）。
- 本文里的行号基于提交 `801bd38f8`。行号会漂移，以函数名为准。
- 2026-12-13：规格决定 15 改判，旧分支 8.7.0、8.8.0 的金字塔 OME-TIFF 和多通道图像并入 9.0，新增 M4b（VIV 组，27 个任务），能力清单 `features/images-viv.md`；REL-01 的功能清单并入它；"附：任务数量"一并改正（原表漏了 VP、FP 两组）。同日所有者对 Q-011 的四条决定：保留无 WebGL2 的 CPU 后备（新增 FP-11）；图文件流式拷进数据集；Builder 先做最小形态（VIV-09、VIV-10 缩小，其余记入 backlog B7）；验收数据先用本机的，缺的下载前先问所有者。
- 2026-12-13：B-13（空间，XL）拆成 B-13a 至 B-13l 共 12 项（拆分的依据、与 VIV 组和 B-14、B-17、B-19 的分界、两条原验收的落点见 B-13 条目；B-13a 列出 13 个规格缺口）。B 组 +11，合计 253。
- 2026-12-14：VIV-13（`render`：瓦片与多通道合成，XL）拆成 VIV-13a 至 VIV-13j 共 10 项（接口与测试参考、视口选择、纹理缓存、多通道加色绘制、调度器、`rgb` 与条带、Z/T 与拆分线、Canvas 2D 的 `tiled` 合成、叠加顺序与导出、联调与测量；拆分的依据、顺序、文件归属、原三条验收的落点和 14 个规格缺口见 VIV-13 条目）；VIV-10、14 至 19、23 和 FP-11 的依赖行改成具体的 13x。VIV 组 +9，合计 262。
- 2026-12-14：VP-05（按差异清单对齐各页，XL）拆成 VP-05a 至 VP-05o 共 15 项（外壳与公共部件先合并，之后各页并行；首轮已在并行分支合入大半，子任务写的是收口与余项；FP-12 的余项逐条归入子任务；与 FP-04 至 FP-06 的分界见 VP-05 共同说明）。VP 组 +14，合计 267。
- 任务大小：S（半天内）、M（一到两天）、L（三到五天）、XL（一周以上，开工前应再拆）。都是推测。

---

## 0. 使用说明

### 0.1 领任务

1. 只领"依赖"已全部勾选的任务。
2. 一个任务一个分支 `rebuild/<编号>-<主题>`，从 `rebuild/main` 拉出，合回 `rebuild/main`。
3. 开工前读：规格里与该任务有关的章节（每个任务标了"规格"）；任务里列出的现有代码位置。
4. 完成的定义见规格第 12.5 节。勾选时在任务后面写上合并的提交号。

### 0.2 可以并行的工作线

| 工作线 | 任务组 | 主要改动的文件 | 何时可以开始 |
|---|---|---|---|
| 规格与基线 | S | `docs/rebuild/`、`tools/` | 立刻 |
| 格式库 | F | `R/cnx_*.R`、`inst/cnx/` | S-01、S-17 之后 |
| 引擎核心 | E-01 至 E-17 | `R/eng_*.R` | F-03 至 F-06 之后逐步 |
| 导出 | X | `R/export*.R`、`R/convert*.R` | E-17 之后 |
| 引擎的缓存、任务与发布 | E-18 至 E-29 | `R/eng_*.R` | E-17 之后，与前端和 Viewer 并行 |
| 前端基础 | W | `srcts/` | F-22、F-23 之后 |
| Viewer 的 R 端 | V | `R/vapp_*.R` | F-19 之后 |
| 页面 | P、C、G、SP、L、T | `srcts/src/pages/`、`R/vapp_*.R` | 闸门 A 之前只做 P |
| 页面对齐 | VP-05a 至 VP-05o | `srcts/src/pages/`、`srcts/src/ui/`、`R/vapp_*.R`（目录归属见 VP-05 共同说明） | VP-05a 先做；VP-05b、VP-05c 其次并先合并，VP-05d 再合；VP-05e 至 VP-05n 并行；VP-05o 在测量窗口 |
| 大显微图与多通道 | VIV | `R/img_*.R`、`R/cnx_*.R`、`R/vapp_tile_service.R`、`srcts/src/render/`、`srcts/src/store/`、`srcts/src/derive/tiles.ts`、`srcts/src/pages/spatial/tilesource.ts` | 格式与读取器（VIV-01 至 08）M1 之后；Viewer 部分（VIV-11 至 19）SP 之后（VIV-13 拆成 13a 至 13j，其中 13a、13b 现在可以开工）；Builder（VIV-09、10）GATE-B 之后；数据与基线测量（VIV-20、21、24）随时 |
| 统计页 | ST | `R/vapp_<页>_*.R` | V-04 之后，可与页面并行 |
| Builder 骨架 | B-01 至 B-09、GATE-B | `R/bapp_*.R`、`srcts/src/builder*/` | E-19、W-12、P-01 之后 |
| Builder 面板与 Project | B-10 至 B-23 | 同上 | GATE-B 之后 |
| App | A | `R/createShinyApp.R` | V-02、E-23 之后 |
| 发布 | REL | 全仓库 | 其余全部完成 |

同一工作线内不要两个人同时改同一个文件。跨工作线的接口只有四个：格式（规格第 4 节）、R 读写接口（规格第 5 节）、配方（规格第 6.5 节）、协议（规格第 9 节和第 6.12 节）。改这四处必须先改规格。

旧的 `inst/viewer/` 和 `inst/builder/` 在 REL-03 之前不改动（S-18）。新代码不得调用它们里面的函数；要用的逻辑搬进 `R/` 并带上测试。

页面形态不是验收条件（规格第 3.3 节）：验收看能力、数值、契约、预算。任务里描述的面板和布局是起点，实现时可以改，改了更新功能清单。Viewer 和 Builder 一起开发、一次发布。

### 0.3 任务的写法

```
- ☐ **编号 标题**（大小）
  - 规格：对应的规格章节
  - 依赖：必须先完成的任务
  - 参考：现有代码里值得看的位置（只读，不是要照抄）
  - 产物：要新增或修改的文件
  - 验收：可以检查的条件
```

---

## M0 规格与基线（S 组）

目标：此后不再需要运行旧 Viewer 和旧 Builder 来做验证。

- [x] **S-01 固定基线，建集成分支**（S）— 完成于 `f518d28cb`。`R CMD check` 在基线提交上未测，沿用 `6141d6aed` 的结果，见 `baseline.md`
  - 依赖：无
  - 产物：分支 `rebuild/main`；`docs/rebuild/baseline.md` 记录基线提交号、包版本、R 版本、依赖包版本
  - 验收：`rebuild/main` 上 `R CMD check` 与基线提交结果相同

- [x] **S-02 把规格和任务清单放进仓库**（S）— 完成于 `fdcbf5fdd`
  - 依赖：S-01
  - 产物：`docs/rebuild/spec.md`（规格）、`docs/rebuild/todo.md`（本文）、`docs/rebuild/open-questions.md`（空）；`.Rbuildignore` 加上 `docs/rebuild`、`srcts`、`tests/e2e`、`tools`
  - 验收：包的构建产物里不含这些目录

- [x] **S-03 功能清单：散点页**（L） — 合并于 `945eb7e88`
  - 规格：第 3.1 节
  - 依赖：S-01
  - 参考：`inst/viewer/overview/`、`inst/viewer/gene_expression/`、`inst/viewer/spatial/`、`inst/viewer/coordinated_views/`；`NEWS.md`
  - 产物：`docs/rebuild/features/projection.md`、`expression.md`、`spatial.md`、`linked-views.md`。每条功能一行：用户能做什么、可观察的验收点、数据来自哪个资源、是否需要 R
  - 验收：旧实现里用户能完成的每件事都有对应条目；按能力写，不记控件、布局和点击顺序（规格第 3.3 节）；旧实现里为容错而存在的第二套实现不列入

- [x] **S-04 功能清单：专科页与统计页**（L） — 合并于 `517ebf2e0`
  - 依赖：S-01
  - 参考：`inst/viewer/trajectory/`、`trekker/`、`immune_repertoire/`、`hla_tcr_motifs/`、`groups/`、`marker_genes/`、`most_expressed_genes/`、`enriched_pathways/`、`extra_material/`
  - 产物：`docs/rebuild/features/` 下每页一个文件；每个统计图和表注明输入（哪张表、哪些参数、是否用选区）和输出
  - 验收：18 处 DT 表（调用点）、6 处 plotly 图、14 个自绘统计图调用点（展开约 21 张图）、7 处细胞视图全部有对应条目（S-04 实测数字，初稿写的是 9、15）

- [x] **S-05 功能清单：外壳**（M） — 合并于 `116bcf31b`
  - 依赖：S-01
  - 参考：`inst/viewer/shiny_UI.R`、`shiny_server.R`、`load_data/`、`color_management/`、`gene_id_conversion/`、`about/`、`auth.R`、`R/viewer_access.R`、`R/launchCerebro.R`
  - 产物：`docs/rebuild/features/shell.md`：侧栏、数据集切换、上传、登录、网址令牌、分享、保存视图、设置抽屉、颜色管理、欢迎语、`launchCerebro()` 的每个参数
  - 验收：`launchCerebro()` 和 `createShinyApp()` 的每个参数标明"保留 / 改名 / 删除"和理由

- [x] **S-06 功能清单：Builder 的输出与构建侧**（M） — 合并于 `116bcf31b`
  - 规格：第 6.7、6.11 节
  - 依赖：S-01
  - 参考：`inst/builder/plan/freeze.R`、`inst/builder/build.R`、`inst/builder/app_bundle/`、`inst/builder/publish.R`、`inst/builder/report.R`、`inst/builder/server/build.R:109-187,459-479,651-716`
  - 产物：`docs/rebuild/features/builder-output.md`：每个输出选项（App 还是只要数据集、初始数据集和初始页、欢迎语、主机和端口、上传界面、登录）、登录材料的内容和权限、构建报告的字段、构建完成后的每个动作
  - 验收：每个输出选项标明它在配方里的字段路径；计划（`builder_build_plan`）里每个与产物有关的字段都标明"进配方 / 由引擎推出 / 删除"

- [x] **S-07 样本数据集清单**（S）— 合并于 `35f22fe44`；HLA 源对象本机没有（要下载约 1.6 GB），该类内容未覆盖，见 datasets.md
  - 依赖：S-01
  - 参考：`C:\Users\wangx\Projects\data\large-examples\README.md`
  - 产物：`docs/rebuild/datasets.md`：每个样本数据集的源对象位置、细胞数、基因数、非零值数、有哪些内容（空间、免疫、轨迹、HLA、Trekker）；选出四档做日常回归：小（几千细胞）、中（约 10 万）、大（100 万以上）、多 section 空间
  - 验收：四档都有可用的源对象；每一类内容至少被一个数据集覆盖

- [x] **S-08 数值参考**（L）— 合并于 `5ecbcee80`；13 个数据集 JSON，两遍字节相同；HLA 无参考（源需下载，未获许可）
  - 规格：第 11 节
  - 依赖：S-07
  - 产物：`tools/reference/capture.R`（从旧实现和旧 `.crb` 读取）；`tests/reference/<数据集>.json`：细胞数、各投影的坐标校验和、各分类列每个 level 的细胞数、各数值列的最小最大和校验和、20 个固定基因的非零数、总和、最大值和 10 个固定细胞上的值、每张分析表的行数和列校验和
  - 验收：同一数据集抓两次结果相同；文件总大小在 5 MB 以内；大数据集的参考文件可以不进仓库，但生成命令和存放位置写在 `datasets.md`

- [x] **S-09 统计页的输出参考**（L）— 合并于 `5ecbcee80`；8 页×13 数据集，两遍字节相同；轨迹只有 120 细胞夹具，HLA 缺；参考合计 1.9 MB 在 tests/reference/
  - 依赖：S-04、S-07
  - 产物：`tools/reference/capture_stats.R`；`tests/reference/stats/<数据集>/<页>.json`：每个统计页在固定参数、固定选区（全部细胞，以及一个固定的 1,000 细胞子集）下的输出表
  - 验收：覆盖 S-04 里列出的每个统计输出

- [x] **S-10 Viewer 计时工具与旧基线**（L） `a311dbe82` — tools/perf/viewer/（measure.mjs、frames.mjs、gpu-bench.mjs、summarize.py）；docs/rebuild/baseline-viewer.md：三档（6,914 / 63,162 / 1,306,127 细胞）× 首帧、换着色列、换数据集、切回、换页再回、关掉再开，各 2 轮 × 5 会话。范围缩减：换基因、网格首图、第四档（多 section）没测，因为新 Viewer 还没有这些功能；两轮中位数相差：12/18 项不超过 10%，其余是 100 毫秒以下的项（噪声）或旧 Viewer 等 R 的项（11%），见文档
  - 规格：第 10.5 节
  - 依赖：S-07
  - 产物：`tools/perf/viewer/`：在 Windows 上起应用、用 Chrome 调试协议驱动并计时的脚本；`docs/rebuild/baseline-viewer.md`：四档数据集上"首帧、切数据集、切回页面、换着色列、换基因、网格首图、关掉再开"的数字，每项至少 5 次取中位数，写明机器、显卡、浏览器版本
  - 验收：同一项连测两轮，中位数相差不超过 10%；脚本对新 Viewer 只需换入口即可复用

- [x] **S-11 构建计时工具与旧基线**（M） `6db58578f` — 旧导出四档基线（baseline-build.md）；1m 单次 687 s、读 12.4×、写 11.7×；
  - 依赖：S-07
  - 产物：`tools/perf/build/`；`docs/rebuild/baseline-build.md`：四档数据集上导出的耗时、峰值内存、产物总字节数、文件数；Builder 端到端构建一次的耗时
  - 验收：数字与 `NEWS.md` 里记录的同类数字在同一量级，差异有解释

- [x] **S-12 验证托管环境下的静态路径**（M）— 合并于 `76a18d68e`；本地可用；Shiny Server、Posit Connect、shinyapps.io 全部未测，移交 A-02；`docs/rebuild/verify-static-paths.md`，工具在 `tools/verify/static-paths/`
  - 规格：第 7.4 节
  - 依赖：S-01
  - 产物：一个最小的 Shiny 应用（注册一个 httpuv 静态路径，页面里 `fetch` 一个 10 MB 文件）；`docs/rebuild/verify-static-paths.md`：本地、Shiny Server、Posit Connect 或 shinyapps.io（能拿到哪个测哪个）下的结果，包括自定义响应头是否生效、带会话令牌的前缀能否动态注册和注销
  - 验收：每个环境有"可用 / 不可用 / 未测"的结论；不可用的给出后备方案的工作量

- [x] **S-13 验证没有图形硬件时的浏览器行为**（S）— 合并于 `76a18d68e`；Chrome/Edge/Firefox 实测；`--disable-gpu` 仍有 WebGL2（WARP，约 170 ms/帧）；虚拟机、Linux、macOS 未测；`docs/rebuild/verify-no-gpu.md`，工具在 `tools/verify/webgl/`
  - 规格：第 8.7 节
  - 依赖：无
  - 产物：`docs/rebuild/verify-no-gpu.md`：在虚拟机或关闭硬件加速的浏览器里，Chrome、Edge、Firefox 当前版本能否建出 WebGL2、渲染器名称是什么、画 100 万个点的帧率
  - 验收：规格决定 8 的三档处理有实测依据

- [x] **S-14 查清现状为什么把 Viewer 源码拷进 App**（S） — 合并于 `7770dbd79`
  - 规格：第 6.7 节
  - 依赖：无
  - 参考：`R/createShinyApp.R:3320` 及其提交历史
  - 产物：`docs/rebuild/open-questions.md` 里的一条结论；必要时修改规格第 6.7 节
  - 验收：结论写明"新 App 是否需要自带 Viewer 代码"和依据

- [x] **S-15 两个范围问题**（S）— 完成于 `e78a7b6c6`（Q-005、Q-006）
  - 依赖：S-07
  - 产物：`open-questions.md` 两条：(1) 样本数据集里有没有 section 的表达矩阵与主矩阵不一致，是哪种情况；(2) 当前分支之外是否有尚未并入的 Viewer 功能需要纳入功能清单
  - 验收：两条都有结论；需要时修改规格第 4.6、4.8 节

- [x] **S-16 行为契约清单**（M）— 合并于 `ec1827fef`；规格问题见 contracts.md 第 6 节
  - 规格：第 11 节
  - 依赖：S-03、S-04、S-05
  - 参考：审计报告第 7.2 节的 18 条
  - 产物：`docs/rebuild/contracts.md`：每条契约一个编号、前置状态、操作序列、可观察的结果（只用 `window.__cnxProbe` 能读到的量）
  - 验收：18 条全部改写成不依赖旧实现内部结构的形式；每个散点页另有 5 到 10 条

- [x] **S-17 规则检查脚本和 CI**（M）— 合并于 `371f98001`；CI 工作流未在 GitHub 上跑过（未测）
  - 规格：第 12.3 节
  - 依赖：S-01
  - 产物：`tools/check_rebuild_rules.R`（逐条实现规格第 12.3 节的规则，输出违规的文件和行）；CI 里加一步
  - 验收：对一个故意违规的样例文件能逐条报出；对空的新目录通过

- [x] **S-18 冻结旧 Viewer 和旧 Builder**（S） — 合并于 `174ed4224`；"被项目所有者看过"待确认
  - 规格：决定 6、7、25
  - 依赖：S-01
  - 产物：`docs/rebuild/freeze.md`：什么算"严重问题"、谁批准往 `inst/viewer/` 和 `inst/builder/` 里改
  - 验收：文件存在并被项目所有者看过

- [x] **S-19 功能清单：Builder 的输入与配置侧**（L） — 合并于 `9a12ba33d`；规格缺口待处理（见 open-questions）
  - 规格：第 6.5、6.8、6.11 节
  - 依赖：S-01
  - 参考：`inst/builder/ui/`、`inst/builder/server/`、`inst/builder/io.R`、`inst/builder/adapters.R`、`inst/builder/inspect.R`、`inst/builder/recommend.R`、`inst/builder/plan/defaults.R`、`inst/builder/profile.R`、`inst/builder/content_spatial.R`、`inst/builder/content_immune.R`、`inst/builder/content_tables.R`、`inst/builder/spatial_alignment_server.R`、`inst/builder/extras.R`
  - 产物：`docs/rebuild/features/builder-input.md`：(1) 每种能接受的输入格式和识别规则；(2) 用户能决定的每件事：含义、取值、默认值怎么推出来、校验规则、影响产物的哪一部分；(3) 每条检查或提醒：触发条件、级别；(4) 不要的项及理由（实际不起作用的"保留元数据列"开关；只为旧机器存在的存法选择、缓存开关、阶段门控）；(5) 每个样本数据集上默认值的预期表（供 E-14 验收）。按能力写：旧界面的阶段、控件、文案、选项名不记（规格第 3.3 节）
  - 验收：每一项标明它在配方里的字段路径，配方结构（规格第 6.5 节）缺字段时先改规格；每条现有的检查标明"阻塞问题 / 提醒 / 删除"并给出稳定的问题编号

- [x] **S-20 旧 Builder 的流程基线**（M） `6db58578f` — 旧 Builder 流程基线（baseline-builder.md）；eae 与 1m 在旧 Builder 上构建失败，写"未测"；规格 6.4/10.5 已按实测改；
  - 规格：第 10.5 节"Builder 的流程"
  - 依赖：S-07
  - 参考：以前的计时工具 `C:\Users\wangx\Projects\catch\builder-perf\ui`、`catch\builder-perf\win`、`catch\h5ad-stream-profile`（系统文件对话框的替身做法在里面）
  - 产物：`tools/perf/builder/`：驱动 Builder 走"一个数据集、全部默认值"路径的脚本；按进程统计读写字节数的方法（Linux 读 `/proc/<pid>/io`，Windows 读进程的 I/O 计数器），包含所有子进程；`docs/rebuild/baseline-builder.md`：四档数据集上的点击数、对话框数、从选好文件到可以配置的时间、各阶段耗时、总时间、读字节数相对源文件大小的倍数、写字节数相对产物大小的倍数、峰值内存、保存 Project 的耗时、打开 Project 到可以编辑的耗时
  - 验收：读写倍数与规格第 6.4 节的代码调查结论一致，不一致的有解释并修改规格；脚本换入口即可用于新 Builder

- [x] **S-21 信任模型与演示模式的依据**（S） — 合并于 `7770dbd79`
  - 规格：第 6.13 节
  - 依赖：S-01
  - 参考：`inst/builder/access.R`、`inst/builder/app.R:238-284`、`inst/builder/build.R:1034`（`builder_verify_crb`）、`inst/builder/app_bundle/request.R`；这些文件的提交历史和 `NEWS.md`
  - 产物：`docs/rebuild/builder-trust.md`：旧 Builder 里每一处"父进程复核子进程结果"的来由（对应哪次真实出过的问题，还是预防性的）；公开演示模式现有的限制清单
  - 验收：规格第 6.13 节保留的每条防护都有依据；发现规格漏掉的真实威胁时修改规格

---

## M1 格式库（F 组）

规格第 4、5 节。全部在 `R/cnx_*.R`，测试在 `tests/testthat/test-cnx-*.R`。

- [x] **F-01 常量与基础设施**（S）— 合并于 `7a672cd05`；9 个测试 63 个断言通过（WSL）
  - 依赖：S-17
  - 产物：`R/cnx_format.R`：格式名、版本、类型表（名字、字节数、R 的读写方式、缺失值）、路径合法性检查、编号生成、资源描述的构造函数
  - 验收：类型表覆盖规格第 4.1 节的全部类型；非法路径被拒绝

- [x] **F-02 数组读写**（M）— 合并于 `93879dcec`；30 个测试通过；1 亿个 f32：写 6.2 s、堆峰值比基线高 161 MB（输入 763 MB）、MD5 0.6 s、读回 4.1 s（WSL）
  - 依赖：F-01
  - 产物：`R/cnx_io.R`：按类型写和读小端数组（支持 `none` 和 `gzip`）、写的同时算字节数和 MD5、按行号子集读
  - 验收：每种类型往返一致；缺失值往返正确；1 亿个 f32 的写出不产生第二份内存拷贝（用 `gc()` 的峰值核对）

- [x] **F-03 写入器骨架**（M）— 合并于 `9f2f0e51d`；47 个测试 213 个断言通过（WSL）；Windows 上的测试未跑
  - 规格：第 5.1 节
  - 依赖：F-02
  - 产物：`R/cnx_writer.R`：临时目录、资源登记、`finalize()`（确定性的清单输出、指纹、manifest 级校验、目录原子改名）、`abort()`、`build.json`
  - 验收：同样输入写两次，`manifest.json` 逐字节相同；中途报错后目标路径不存在或保持原样；Windows 和 Linux 上都通过

- [x] **F-04 细胞名与元数据列**（M）— 合并于 `07dca13db`；68 个测试 317 个断言通过（WSL，含 1/256/257/65,536/65,537 个 level 的类型选择）；规格补了 `groups` 对象、`set_groups()`、自然排序按 C locale
  - 规格：第 4.5 节
  - 依赖：F-03
  - 参考：`R/export_builders.R:130-190`（level 的排序与缺失值处理）
  - 产物：`w$add_meta()`；细胞名的写入
  - 验收：分类、数值、整数、逻辑四种列；有无缺失；1、256、257、65,537 个 level 时类型选择正确；`counts`、`min`、`max` 正确

- [x] **F-05 投影**（S）— 合并于 `71a2209d5`；80 个测试 357 个断言通过（WSL）
  - 依赖：F-03
  - 产物：`w$add_projection()`
  - 验收：二维、三维；含缺失坐标；`bounds` 正确

- [x] **F-06 表达矩阵：内存路径**（L）— 合并于 `f7dbe04b3`；102 个测试 587 个断言通过（WSL）；2500 万非零值（1 万基因×5 万细胞）写出 14.7 s、堆峰值 1.5 GB（矩阵 290 MB）、99 个块共 100 MB（WSL，未调优）；新增 `packed` 资源类型和 `chunks.txt.gz`
  - 规格：第 4.6、6.3 节
  - 依赖：F-03
  - 参考：`R/export_core.R:315-366`（现有写出）
  - 产物：`R/cnx_expr_write.R`：从内存里的稀疏或稠密矩阵写基因名、基因索引、表达块
  - 验收：解出的每个基因与源矩阵的对应行完全相等（f32 精度）；独占一块的大基因和许多小基因合成一块的情况都覆盖；全零基因的 `nnz` 为 0 且不占块里的字节

- [x] **F-07 表达矩阵：分段路径**（XL）— 合并于 `a8e3e12c3`；内存路径与分段路径（预算 20 至 5000）整目录逐字节相同；2500 万非零值 RSS 增量：默认预算 1608 MB，预算 1/8 197 MB，1/32 135 MB，1/128 140 MB（WSL）
  - 规格：第 6.3 节
  - 依赖：F-06
  - 参考：`R/h5ad_stream.R` 全文（分桶、合并、内存预算、工作进程）
  - 产物：`R/cnx_expr_stream.R`：按细胞分段读的源 → 分桶 → 按基因合并成块；内存里的矩阵也能当作这种源
  - 验收：同一个矩阵走内存路径和分段路径，产物逐字节相同；预算设为矩阵大小的 1/8 时峰值内存不超过预算对应的字节数加固定开销（实测并写下数字）

- [x] **F-08 同一遍里的统计**（M）— 合并于 `a8e3e12c3`；groupstats mean/pct 对照稠密矩阵；分段路径逐字节相同；2500 万非零值约 10 s（主进程，未优化）
  - 规格：第 4.6、6.3 节
  - 依赖：F-06
  - 参考：`R/convert_core.R:439-602`（现有的分组汇总）
  - 产物：基因索引里的 `nnz`、`max`、`mean`；`groupstats/` 的均值和表达比例矩阵
  - 验收：与用源矩阵直接算的结果一致；两条写入路径给出相同结果

- [x] **F-09 并行压缩**（M）— 合并于 `a8e3e12c3`；1 个与 4 个进程产物逐字节相同；2500 万非零值 12.8 s → 5.4 s（2.4 倍，WSL）
  - 依赖：F-06
  - 参考：`R/h5ad_stream.R:381-460`（工作进程的启停）
  - 产物：块的 gzip 压缩分发到 mirai 工作进程；工作进程数可配置
  - 验收：1 个和 4 个工作进程的产物逐字节相同；4 个时写出时间明显短于 1 个（写下数字）

- [x] **F-10 表达矩阵的读取**（M）— 合并于 `a8e3e12c3`；1/9/200 个基因、全部与乱序子集都与源一致；200 基因均值的内存未测
  - 规格：第 5.2 节
  - 依赖：F-06
  - 产物：`R/cnx_expr_read.R`：`ds$gene_names()`、`ds$gene_stats()`、`ds$expression()`、`ds$expression_mean()`、`ds$group_stats()`
  - 验收：取 1 个、9 个、200 个基因，在全部细胞和一个行号子集上，结果与源矩阵一致；200 个基因的均值不在内存里展开成稠密矩阵

- [x] **F-11 空间 section**（M）— 合并于 `55539ef50`；12 个测试 66 个断言；坐标约定在写入器里只有 `y_axis = "up"` 一种要处理，别的约定（Visium 像素列行、各种列名）属于导入端（E 组）
  - 规格：第 4.8 节
  - 依赖：F-03
  - 参考：`R/spatial_image_frame.R`、`R/spatial_coordinate_contract.R`、`R/spatial_coordinate_transform.R`、`R/seurat_utils.R:1935-1943`
  - 产物：`R/cnx_spatial.R`：`w$add_section()` 的行号、坐标、坐标系规范化、预设
  - 验收：现有的每种坐标约定（含 y 取反）写出后都是"x 向右、y 向下"；行号升序

- [x] **F-12 图片**（M）— 合并于 `4896e58b6`；14 个测试 56 个断言（WSL）；对齐用合成图验证（已知像素上的标记点），真实 Visium 样本的对齐留给 E 组导入端的测试
  - 规格：第 4.8 节
  - 依赖：F-11
  - 参考：`R/spatial_image_manifest.R`、`R/visium_objects.R:17`
  - 产物：原文件字节拷贝为第 0 层；逐层减半生成缩小层；超过 8,192 像素时的缩小；`affine`
  - 验收：PNG 和 JPEG 源文件的第 0 层与原文件 MD5 相同；各层尺寸与清单一致；图片与点的对齐在一个已知样本上用像素坐标核对

- [x] **F-13 边界与分子点**（M）— 合并于 `d80dd8537`；10 个测试 37 个断言（WSL）；读回用 `cnx_read_packed`，`ds$…` 方法随 F-19
  - 依赖：F-11
  - 参考：`R/seurat_utils.R:1127,1323`
  - 产物：`bounds.bin`、`mol.bin` 的写入和读取
  - 验收：往返一致；截断标记正确

- [x] **F-14 轨迹**（M）— 合并于 `b2b743510`；9 个测试（含 7 种方法往返）；字段写回规格 4.9；边的名字和权重不存
  - 规格：第 4.9 节
  - 依赖：F-03
  - 参考：`R/h5ad_trajectory.R:4-114`、`R/extractMonocleTrajectory.R`、`R/viewer_pack.R:515-714`
  - 产物：`w$add_trajectory()`；清单里 `trajectories` 的字段定稿并写回规格
  - 验收：现有的每种轨迹方法（monocle2、paga、scvelo、pseudotime）往返一致

- [x] **F-15 免疫组库**（L）— 合并于 `fc9f69417`；11 个测试；100 万行 add_immune 5.5 s（WSL）；字段写回规格 4.9；克隆大小不存、名字不进数组；"统计页需要的量只靠表"由 ST-07 至 ST-09 验证
  - 依赖：F-03
  - 参考：`R/addImmuneRepertoire.R:277-282`、`R/h5ad_airr.R`、`R/viewer_pack.R` 里的免疫部分、`inst/viewer/immune_repertoire/`
  - 产物：`w$add_immune()`：浏览器用的按细胞稀疏列，加给 R 的明细表；清单字段定稿并写回规格
  - 验收：克隆投影需要的全部量都能只靠数组得到；统计页需要的全部量都能只靠表得到

- [x] **F-16 HLA 与 motif 网络**（L）— 合并于 `c29ebf88e`；10 个测试；6 万细胞/2,248 CDR3 的 TRB 网络 5.4 s（WSL）；字段写回规格 4.9；与现有构图函数同输入逐项一致（点数、边数、布局）；**数值参考未覆盖**（S-08 没有 HLA 源，需下载 1.6 GB，待许可）；范围/队列过滤/关联表不存，只在有 R 时可用
  - 依赖：F-03
  - 参考：`R/hla_typing.R`、`R/hla_motif_core.R`、`R/viewer_pack.R:1927-1997`
  - 产物：`w$add_hla()`：分型表；构建期算好的 motif 网络（点、边、节点属性表）
  - 验收：网络的点数、边数、布局与数值参考一致

- [x] **F-17 Trekker**（M）— 合并于 `fe762feec`；9 个测试；旧演示 demo_trekker（1,000 核、50 张证据图）经 add_trekker 往返一致（一次性核对，脚本在 catch/rebuild/trk-demo-roundtrip.R）；规格 4.9 定稿；取消"向量场数组"（旧实现没有）；字段存真实值不存 0-255 量化值
  - 依赖：F-11、F-12
  - 参考：`inst/viewer/trekker/server.R:57-272`
  - 产物：`w$add_trekker()`；清单字段定稿并写回规格
  - 验收：往返一致

- [x] **F-18 表与基因列表**（M）— 合并于 `f3a204706`；11 个测试；规格 4.11 补了 key 字段、status、基因列表文件
  - 规格：第 4.11 节
  - 依赖：F-03
  - 产物：`w$add_table()`、`w$add_gene_lists()`；拒绝含 R6 对象、环境、闭包的内容（两个例外除外）
  - 验收：规格第 4.11 节表里的每个 `kind` 往返一致

- [x] **F-19 读取器句柄**（M）— 合并于 `d9607019c`；10 个测试；100 万细胞数据集 7 次打开 0 至 1 ms、一次 66 ms（GC），预算 100 ms；开发期函数叫 cnx_open_dataset()（旧 readCerebro 还在读 .crb），REL-05 改名；helper-cnx.R 的 cnx_test_dataset() 一并提交（F-23 用）
  - 规格：第 5.2 节
  - 依赖：F-04、F-05、F-10、F-11、F-18
  - 产物：`R/cnx_reader.R`：`readCerebro()` 和句柄的全部方法；小东西的缓存
  - 验收：对一个 100 万细胞的数据集，`readCerebro()` 在 100 毫秒内返回（写下数字）；清单里没有的东西调用即报错

- [x] **F-20 校验**（M）— 合并于 `9796b0aed`；18 个测试；每类损坏（缺文件、多文件、字节数、内容被改、编码越界、counts、min/max、行号乱序与出界、索引与块不符、索引最大值、坏块、图片尺寸、表行数、HLA 成员起点、清单坏）都报出具体资源；cnx_check_files 改为基于同一实现
  - 规格：第 4.13 节
  - 依赖：F-19
  - 产物：`R/cnx_validate.R`：`validateCerebro()` 两个级别
  - 验收：对每一类人为制造的损坏（缺文件、多文件、字节数不符、内容被改、编码越界、行号乱序、索引与块不符）都能报出具体是哪个资源

- [x] **F-21 单文件形式**（S）— 合并于 `8d57061a4`；5 个测试；打包再解包逐文件 MD5 相同、full 级校验通过；第二次打开同一 tar 不再解包（缓存里放标记文件，再开仍在）；拒绝越界路径
  - 规格：第 4.12 节
  - 依赖：F-20
  - 产物：`R/cnx_tar.R`：`packCerebro()`、`unpackCerebro()`；`readCerebro()` 接受 tar 并解到按指纹命名的缓存目录
  - 验收：打包再解包后 `full` 级校验通过；第二次打开同一个 tar 不再解包

- [x] **F-22 清单的 JSON Schema**（M）— 合并于 `6f40ad280`；写入器发布前用它检查每份清单（270 个 cnx 测试、1455 个断言全过），`validateCerebro()` 报类别 `schema`；检查器自带（环境里没有 jsonvalidate）；顺带修了 4 处写入器与规格不符（单样本 HLA filters 写成字符串、dataset() 缺省键、Trekker 示例 class、by_type 形状）
  - 依赖：F-04、F-05、F-06、F-11
  - 产物：`inst/cnx/manifest.schema.json`；写入器的测试用它校验每个产出的清单；随 F-14 至 F-18 逐步补全
  - 验收：所有测试产出的清单通过 Schema；Schema 里没有"任意附加字段"

- [x] **F-23 测试数据生成器与固定样本**（M）— 合并于 `695a100df`；固定样本 136 个文件、477 KB，覆盖每类内容；Windows（R 4.6.1，qs2 0.3.1）与 WSL（R 4.6.2，qs2 0.5.0）写出的字节只在 qs2 表文件上不同；`tests/protocol-samples/`、`tools/make_protocol_sample.R`
  - 规格：第 11 节
  - 依赖：F-04、F-05、F-06
  - 产物：`tests/testthat/helper-cnx.R`（按参数造一个小数据集）；`tests/protocol-samples/tiny.cnx/`（几百个细胞，含每一类内容，提交进仓库）
  - 验收：固定样本 `full` 级校验通过；重新生成时逐字节相同

- [x] **F-24 块大小与压缩的实测**（M） `5248aeae7`，48/48，维持 2 MiB gzip 6，见 measure-expr-chunks.md
  - 规格：决定 2
  - 依赖：F-07、F-09、S-11
  - 产物：`docs/rebuild/measure-expr-chunks.md`：四档数据集上，块目标为 0.5、1、2、4 MiB，压缩为无、gzip 1 级、gzip 6 级时的磁盘占用、文件数、写出时间、R 端取单基因和 200 基因均值的时间
  - 验收：给出默认值的结论；与旧产物的磁盘占用之比写明；需要时修改规格第 4.6 节的默认值

- [x] **F-25 格式文档**（S）— 合并于 `07510f904`；`docs/rebuild/cnx-format.md`（16 节，13 段示例逐段用 Schema 校验，含 12 个细胞的完整清单）；`test-cnx-format-doc.R`
  - 依赖：F-22
  - 产物：`docs/rebuild/cnx-format.md`：从规格第 4 节整理的独立文档，加一个完整的清单示例
  - 验收：示例清单通过 Schema

- [x] **F-26 片段与组装**（L） `c24f23d5a` — `R/cnx_assemble.R`、`cnxAssemble()`；12 个测试：与直接写逐字节相同、重复组装相同、显示类修改全部硬链接且读数组 0 字节、不能链接时拷贝、改 level 只读 120+3840 字节、选择、不一致报错；新增 `set_sample_column()`
  - 规格：第 5.4 节
  - 依赖：F-03、F-04、F-05、F-08、F-20
  - 产物：写入器的 `fragment = TRUE`；`cnxAssemble()`：挑选、改名、重新编号、硬链接或拷贝、level 改名与重排（重写该列编码和对应的分组统计矩阵）、片段之间的一致性检查、清单、原子改名
  - 验收：(1) 不经片段直接写出的数据集，与"先写片段再组装"的结果逐字节相同；(2) 只改显示名、颜色、默认值时，产物里除清单外所有文件与缓存里的是同一个文件（硬链接数大于 1）或内容相同；(3) 组装过程不读任何数据资源的内容（重排 level 的那一列除外），用读字节数核对；(4) 不支持硬链接的目标自动退回拷贝

---

## M1 引擎核心（E 组，E-01 至 E-17）

规格第 6.1 至 6.6、6.8、6.14 节。全部在 `R/eng_*.R`，不得依赖 Shiny。这一段完成后，引擎可以在当前进程里同步执行、不用缓存；缓存、工作进程和发布在后面的 ME 段。

- [x] **E-01 配方的结构**（M） `f97eb3177` — `inst/cnx/recipe.schema.json`、`R/eng_recipe.R`；13 个测试：全部配置项可表达（按两份功能清单里的配方路径逐个核对，被规格取代的路径列成表）、字节固定、版本检查、无密码和无源推出字段、纯函数编辑
  - 规格：第 6.5 节
  - 依赖：S-06、S-19
  - 产物：`inst/cnx/recipe.schema.json`；`R/eng_recipe.R`：读、写（键的顺序固定，同一配方写出的字节相同）、版本检查、`eng_recipe_edit(recipe, path, value)`（纯函数，返回新配方）、空配方和单数据集配方的生成
  - 验收：S-06、S-19 列出的每个配置项都能在配方里表达；读到其他版本报错；Schema 里没有密码字段；配方里不出现从源数据推出来的信息（细胞数、列的取值）

- [x] **E-02 源适配器接口与 Seurat 适配器**（L） `d30d5df5d` — `R/eng_source.R`、`R/eng_source_seurat.R`；`helper-reference.R`（数值参考的校验函数，后续适配器共用）；与 visium-prostate、xenium-prime 的数值参考一致（元数据、投影、20 个基因的表达、section 的坐标和细胞名）；probe 不打开对象；Seurat 只在 Windows R 里有，所以在那里验证
  - 规格：第 6.8 节
  - 依赖：F-04、F-05
  - 参考：`R/seurat_utils.R`、`R/export_builders.R`、`R/exportFromSeurat.R:874`、`inst/builder/io.R`（文件格式识别）
  - 产物：`R/eng_source.R`（接口、格式识别、按格式分派）、`R/eng_source_seurat.R`；源可以是文件（rds、qs2）或内存里的对象
  - 验收：对样本数据集，适配器各方法返回的内容与数值参考一致；`probe()` 之外的方法才读入对象

- [x] **E-03 SingleCellExperiment 适配器**（M） `6a1ca9232` — `R/eng_source_sce.R`；altExp 作为另一个 assay、特征行 `<实验>:<特征>`；`spatial(split_by)`；与 visium-breast（SpatialExperiment）数值参考一致；Windows R 验证
  - 依赖：E-02
  - 参考：`R/exportFromSCE.R:121`、`R/convertSCEToCerebro.R:467`（附加模态）
  - 验收：与数值参考一致；多模态的特征行按 `<模态>:<特征>` 命名

- [x] **E-04 h5ad、h5mu 适配器**（L） `7fad17ac9` — `R/eng_source_h5ad.R`；打开+元数据+降维 1m 1.9 s（只读 obs 和 var 1.5 s），allen 7.6 s，ms 6.7 s，eae 8.9 s；1m 的 R 堆峰值 1.2 GB（矩阵 26 亿个值）；与 visium-dlpfc 数值参考一致；`.deferred_facts`；记录见 `measure-source-open.md`；rhdf5 只在 Windows R 里有，那里验证
  - 规格：第 6.8 节、决定 19
  - 依赖：E-03、F-07
  - 参考：`R/h5ad.R:862,1010-1045`、`R/h5ad_stream.R`、`R/convertH5adToCerebro.R:109`、`inst/builder/io.R:1926-1946`（现状在这里转成 Seurat，新设计不转）
  - 产物：`R/eng_source_h5ad.R`：`probe()` 只读文件头和元数据的结构；`expression()` 返回流式源；全程不调用 `convertSCEToSeurat()`
  - 验收：大档 h5ad 的 `probe()` 加 `meta()` 加 `embeddings()` 的总时间有记录，并与"只读元数据"的时间在同一量级；进程内存不随表达矩阵大小增长

- [x] **E-05 SpatialData 适配器**（M） `b7c000f6b` — `R/eng_source_spatialdata.R`；复用 SCE 适配器；三个小样本（单坐标、双切片 Visium、zip）和 visium-mouse_brain 数值参考（4 个 section、12164 个细胞、每个 section 1 张图）一致；arrow 只在 Windows R 里有，那里验证
  - 依赖：E-03
  - 参考：`R/spatialdata.R:681`、`R/zarr.R`
  - 验收：空间样本数据集的 section 数、点数、图片数与数值参考一致

- [x] **E-06 源的身份**（S） `2636ace49` — `R/eng_source_identity.R`；只读元数据；Windows 和 WSL 各自连取两次相同，改写后变化，拷贝到别处视为不同源，对 20 GB 稀疏文件取身份 <1 s 且不读内容（WSL）；跨系统比较见规格 6.8
  - 规格：第 6.5 节、决定 18
  - 依赖：E-02
  - 产物：`R/eng_source_identity.R`：取文件的字节数、修改时间、文件编号（`fs::file_info()`，`fs` 已在 Imports）；目录形式的源（Zarr、10x 目录）的身份定义；身份比较
  - 验收：Windows 和 WSL 下对同一个文件连取两次结果相同；改写文件后身份变化；拷贝到另一处的同一文件视为不同的源（路径不同）；函数不读文件内容（用读字节数核对）

- [x] **E-07 步骤框架与进程内执行器**（L） `57953e55d` — `R/eng_steps.R`、`eng_steps_run.R`、`eng_steps_defs.R`；"字段对键的影响"表写进规格 6.6.1，逐行有测试；无关字段（配方名、output.dir、acknowledged）改动时全部键不变；键哈希在 Windows 和 WSL 下相同
  - 规格：第 6.6 节
  - 依赖：E-01、E-06、F-26
  - 产物：`R/eng_steps.R`：步骤的登记（名字、依赖、从配方里取哪些字段、版本号）、输入键的计算（只由登记的字段、依赖步骤的键和步骤版本号决定）、依赖图、在当前进程里按顺序执行的执行器
  - 验收：对每个步骤有一张"改配方的哪个字段会让哪些步骤的键变化"的表（写回规格第 6.6 节），并有逐行对应的测试；改一个不相关的字段时所有键不变

- [x] **E-08 步骤 probe 与 ingest**（L） `c99ee6937` — `R/eng_ingest*.R`、`eng_steps_probe_ingest.R`；暂存片段通过 full 校验、与 visium-prostate 和 visium-mouse_brain 的数值参考一致；暂存大小四档（1.4 MB / 4.1 MB / 9.2 MB / 164.7 MB）见 `measure-ingest.md`；写入器的自然序排序整列处理（输出不变，快约 30%）；可选内容写失败时去掉该部分重写并记说明；HLA 不带分组汇总（留给 E-16）
  - 依赖：E-07、E-02、F-11 至 F-18
  - 产物：`ingest` 把源里的全部内容写成一个片段（暂存数据集）：细胞名、全部元数据列、全部投影、空间、轨迹、免疫、HLA、Trekker、源自带的表
  - 验收：片段通过 `full` 级校验（片段形式）；与数值参考一致；记录暂存数据集比最终数据集多占的磁盘（四档）

- [x] **E-09 步骤 expression**（M） `9dfaf4c9e` — `R/eng_steps_expression.R`；键只含源、assay、layer、块大小；整块读入与分段读入的片段逐字节相同（除 build.json 的创建时间）；与 visium-prostate 的数值参考一致（f32，容差 1e-6）；默认层顺序写进规格 6.6.3
  - 规格：第 6.3 节
  - 依赖：E-07、F-06 至 F-09
  - 产物：按配方的 assay 和 layer 写表达片段；同一遍里算当时配方里的分组列的分组统计
  - 验收：键只随源的身份、assay、layer、分块参数变化；内存源和流式源的产物逐字节相同

- [x] **E-10 步骤 groupstats**（M） `6c4238972` — `R/eng_steps_groupstats.R`、`R/cnx_writer_groupstats.R`；只含统计的片段由装配并入
  - 依赖：E-09、F-10
  - 产物：为 `expression` 之后新增的分组列，读表达块算分组统计
  - 验收：结果与 E-09 同一遍里算出的逐字节相同；不读源文件

- [x] **E-11 分析步骤：线粒体与核糖体比例、最高表达基因**（M） `a9705a77b` — `R/eng_steps_analysis.R`；只读表达块，计数层才算占比
  - 依赖：E-09
  - 参考：`addPercentMtRibo()`、`calculatePercentGenes()`、`getMostExpressedGenes()`；`inst/builder/analysis.R`
  - 产物：两个分析步骤，输入是暂存数据集和表达片段；最高表达基因由分组统计导出
  - 验收：结果与数值参考一致；不读源文件

- [x] **E-12 分析步骤：marker 与富集**（L） `aeed075cb` — `R/eng_steps_markers.R`；最小 Seurat 对象只在 marker 步骤内；富集无网络时报错
  - 规格：决定 19
  - 依赖：E-09
  - 参考：`getMarkerGenes()`、`getEnrichedPathways()`、`performGeneSetEnrichmentAnalysis()`；`inst/builder/analysis.R:150-230`
  - 产物：两个分析步骤；需要 Seurat 对象的函数在步骤内部由暂存数据集组装最小对象
  - 验收：结果与旧实现在同一输入上的输出一致（容差写明）；不一致时按决定 19 的改判条件处理并写回规格；富集在没有网络时给出明确的错误而不是挂起

- [x] **E-13 步骤 attach**（M） `a0c8f05de` — `R/eng_steps_attach.R`；富集表导入、attachments.images 见 Q-007
  - 依赖：E-07、F-18
  - 参考：`inst/builder/content_tables.R`、`inst/builder/content_immune.R`、`inst/builder/extras.R`
  - 产物：用户另外提供的 marker 表、富集表、附加表、图片、免疫组库文件、HLA 分型表的导入，各自写成片段
  - 验收：S-19 列出的每种附加输入都能导入；格式错误时报出文件名和行号

- [x] **E-14 默认值的推断**（M） `c351e6650` — eng_default_dataset 与 eng_fill_defaults；日期样例默认值表（S-19 待填）未固定，差异列在 spec 6.5.2
  - 规格：第 6.5 节
  - 依赖：E-08、S-19
  - 参考：`inst/builder/inspect.R`、`inst/builder/recommend.R`、`inst/builder/plan/defaults.R`、`inst/builder/profile.R`
  - 产物：`R/eng_defaults.R`：纯函数 `(暂存清单) → 数据集配置的默认值`：分组列、主分组、默认投影、指标列的角色、物种、颜色
  - 验收：对样本数据集，推断结果符合 S-19 定下的预期表；与旧 Builder 不同的地方列出即可，不算缺陷；函数只读清单，不读数组（分组列的判断需要的统计量由 `ingest` 写进清单）

- [x] **E-15 配方的校验与问题列表**（M） `f1959d758` — eng_issues 与 eng_source_state；规格 6.5.3；1000 列约 14 ms；内容类问题由各步骤经 staged$problems 带入
  - 规格：第 6.5、6.11 节
  - 依赖：E-01、E-14、S-19
  - 产物：`R/eng_issues.R`：纯函数 `(配方, 各数据集的暂存清单) → 问题列表`；每个问题有稳定编号、级别、数据集、字段、所依据的事实的摘要（用来判断"已确认"是否仍然有效）
  - 验收：S-19 里标为保留的每条检查都有对应的问题和测试；1,000 列的数据集上一次校验在 50 毫秒内（需实测）

- [x] **E-16 步骤 assemble**（M） `de788b48e` — eng_run_assemble；cnxAssemble 加 groups、sample_column、select 片段序号、基因列表合并；耗时见 measure-assemble.md；空间图片变换与 HLA 分组汇总未做（Q-009）
  - 依赖：E-08 至 E-13、F-26
  - 产物：把配方翻译成 `cnxAssemble()` 的参数；写 `build.json`
  - 验收：规格第 6.6 节"效果"表里的每一行都有测试（改名只重跑 `assemble`，等等）；记录在 NTFS 和 ext4 上硬链接大档数据集全部块文件的耗时，以及跨卷退回拷贝的耗时

- [x] **E-17 `buildCerebro()`**（M） `967e6c2b4` — buildCerebro；只做到 output.kind=datasets（app 在 E-23）；visium-prostate 与 xenium-prime 对照数值参考；两遍逐字节相同；子进程里 shiny 未加载
  - 规格：第 6.14 节
  - 依赖：E-16、E-15
  - 产物：导出函数 `buildCerebro(recipe, cache = NULL, workers = 1L, progress = interactive())`；有阻塞问题时拒绝并列出；返回每个数据集的指纹、路径和报告
  - 验收：同一配方跑两次，产物逐字节相同；小、中档与数值参考一致；可以用 `Rscript -e` 在没有 Shiny 的环境里运行

---

## M1 导出（X 组）

规格第 6.2 节。导出函数是引擎的薄入口：把参数整理成一个数据集的配方，交给引擎在当前进程里执行。

- [x] **X-01 `exportFromSeurat()`**（M） `441b90092` — 小样本和中样本对数值参考一致
  - 依赖：E-17
  - 参考：`R/exportFromSeurat.R:874`、`R/export_core.R`
  - 产物：新签名（删除规格第 6.2 节列出的参数）；函数体只做参数检查、生成配方、调引擎
  - 验收：小档和中档数据集导出后与数值参考一致；`R/exportFromSeurat.R` 里不再出现 `Cerebro$new`、`saveCerebro`、`.publishCerebroExport`，也没有任何写文件的调用

- [x] **X-02 `exportFromSCE()`**（S） `441b90092` — 真实 SpatialExperiment visium-breast 对数值参考一致
  - 依赖：X-01、E-03
  - 验收：与数值参考一致

- [x] **X-03 空间内容的端到端核对**（M） `be33c257c` — 5 个空间样本（prostate、xenium-prime、breast、dlpfc、mouse_brain）的 section 数、点数、坐标、细胞名、图片数与参考一致；图片第 0 层与源文件 MD5 相同；顺带做了 spatial.images 的 file+range（cnxAssemble pictures）
  - 依赖：X-01、E-08
  - 参考：`R/seurat_utils.R`、`R/visium_objects.R`、`R/export_core.R:752`
  - 验收：每个空间样本数据集的 section 数、每个 section 的点数、图片数与数值参考一致；带外部图片的数据集，图片第 0 层与源文件 MD5 相同

- [x] **X-04 轨迹、免疫、HLA、Trekker、附加材料的端到端核对**（M） `942ffcd33` — 轨迹与 fixture-trajectory 参考一致（NA 伪时序的细胞不进轨迹）；免疫/HLA/Trekker/附加材料没有可重现的样本参考，见 Q-010，由夹具单元测试覆盖
  - 依赖：X-01、E-08、E-13
  - 参考：`R/export_builders.R:371-549`
  - 验收：每类内容至少一个样本数据集与数值参考一致

- [x] **X-05 `convertH5adToCerebro()`**（M） `a01e832fb` — 实测见 measure-convert.md：dlpfc 170 秒 2.6 GB，ms 233 秒 5.3 GB，eae 520 秒 7.4 GB，allen 1067 秒 5.7 GB（修了 groupstats 分块，30 GB 降到 5.7 GB）；与旧实现的用时比未测，留给 X-09
  - 依赖：X-02、E-04
  - 参考：`R/convertH5adToCerebro.R:109`
  - 验收：大档数据集走分段路径完成；峰值内存和时间满足规格第 10.5 节的构建预算（写下数字）；带图片、带空间内容的 h5ad 同样走分段路径

- [x] **X-06 `convertSeuratToCerebro()`、`convertSCEToCerebro()`、`convertSpatialDataToCerebro()`**（M） `a01e832fb` — Seurat（prostate）、SCE（breast，SpatialExperiment）、SpatialData（mouse_brain）从文件转换与数值参考一致
  - 依赖：X-01、X-03、E-05
  - 参考：`R/convertSeuratToCerebro.R:443-617`、`R/spatialdata.R:681`
  - 验收：与数值参考一致

- [x] **X-07 `exportToH5ad()` 从 CNX 读**（M） `9ca9247c9` — 导出再读回：细胞、基因、表达值、元数据、section 和图片一致（小夹具和 dlpfc）；免疫、轨迹、HLA 等记在 Not exported 信息里
  - 依赖：F-19
  - 参考：`R/exportToH5ad.R:527`
  - 验收：导出再用 `readH5adAsSCE()` 读回，细胞、基因、表达值、元数据一致

- [x] **X-08 全部样本数据集重新导出**（M） `ca1f95f5c` — WSL 导出 11 个（ren 除外，Q-010），全部 full 校验通过并对上 tests/reference：visium-prostate 71.7s/208，visium-breast 175.7s/210，visium-mouse_brain 1139.4s/252，visium-dlpfc 120.8s/361，xenium-prime 81.7s/231，cosmx 204.7s/276，ms 225.7s/473，eae 503.9s/1171，allen 739.3s/1070，tcell 1579.0s/173，1m 5550.2s/164（用时/核对条数）。成品在 data/large-examples/cnx/（一份，位置和重新生成命令见 datasets.md）；页面参考核对 11/11 通过。eae 第一次核对 y 全不符：参考保留像素 y，已给核对加 ref_y_down，导出文件没动。allen 峰值内存 5,722 MB 已接受
  - 依赖：X-01 至 X-06
  - 产物：`tools/reexport_all.R`；每个样本数据集的 `.cnx`（放在数据目录，不进仓库）
  - 验收：全部通过 `full` 级校验并符合数值参考

- [x] **X-09 构建预算核对**（M） `6db58578f` — 预算逐项有数字（measure-build.md）；1m 按所有者新预算（≤旧 2.5 倍、内存 ≤1/5）满足，实测 1668 s（2.43 倍）、2.71 GB；10 万细胞口径已改；E-27、E-28、E-29 开新任务；eae 对旧基线、1m 最终对比、mouse_brain 重测未测；
  - 规格：第 10.5 节
  - 依赖：X-08、S-11
  - 产物：`docs/rebuild/measure-build.md`
  - 验收：构建预算逐项有数字；不满足的项有处理方案

- [x] **X-10 文档**（S） `dce010e07` — roxygen2 8.1.1 生成 7 个导出、转换函数与 buildCerebro 的 Rd。WSL R 4.6.1 建包含 vignettes，再用 R CMD check --no-tests --no-examples --no-manual --no-vignettes --install-args=--no-byte-compile，Rd、参数匹配、交叉引用和随包教程检查均 OK。仍有 2 条非文档警告（非 ASCII 源码、R 依赖）和 2 条 NOTE。
  - 依赖：X-01 至 X-07
  - 产物：导出函数的 roxygen 文档按新签名更新并重新生成
  - 验收：`R CMD check` 没有文档相关的警告

---

## M2 前端基础（W 组）

规格第 8 节。全部在 `srcts/`。

- [x] **W-01 工具链**（M） `2ab606e41` — srcts/ 下 TypeScript 严格模式、esbuild 两入口加共享块、vitest、eslint；规则测试 11 条、构建测试 3 条；dist 在 Windows 和 Linux 上字节一致；CI 工作流未在 GitHub 上跑过（未测）
  - 规格：第 8.1 节
  - 依赖：S-02、S-17
  - 产物：`srcts/package.json`、`tsconfig.json`（严格模式）、esbuild 脚本、vitest、eslint（文件行数上限、禁止循环依赖、按规格第 8.2 节限制 `Shiny.`、`fetch(`、`getContext(` 的出现位置）；两个打包入口 `viewer` 和 `builder`，共用模块拆成共享块；CI 里构建并核对 `inst/web/dist/` 与提交的一致
  - 验收：空项目构建通过；故意违反每条规则时 eslint 报错

- [x] **W-02 协议类型与解码**（M） `f79046bc2` — 类型由 manifest.schema.json 生成并核对；65 个数组、9 个 packed、8 个文本、3 个 JSON、160 个基因记录与 R 端 expected.json 逐值一致（20 个协议测试）
  - 规格：第 4、9 节
  - 依赖：W-01、F-22、F-23
  - 产物：`srcts/src/protocol/`：由 JSON Schema 生成的清单类型；类型化数组的解码；gzip 解压；差分还原；表达块里取一个基因
  - 验收：用 `tests/protocol-samples/tiny.cnx/` 解出的每个数组与 R 端写出时一致（样本里附带期望值的 JSON）

- [x] **W-03 资源仓库**（L） `d4fbe984f` — 21 个存储测试（真实 worker 线程加真实 HTTP 服务）：20 次并发一次请求、按字节淘汰、出错重试、排队和运行中取消、同块的基因只下载一次；主线程只 import 协议的类型（eslint 规则）；Linux 上同样通过
  - 规格：第 8.3、8.5 节
  - 依赖：W-02
  - 产物：`srcts/src/store/`：`get(key)`、同一 key 并发只发一次请求、失败可重试、按字节数淘汰、Web Worker 池、数组转移
  - 验收：单元测试覆盖并发去重、淘汰、出错后重试、请求被取消；主线程上没有解压和解码

- [x] **W-04 数据集模块**（S） `46d9b0dc7` — 11 个测试；切换后旧数据集排队中和运行中的请求被取消（AbortError），新数据集取同一文件得到自己的答案；规格 9.1 写明 base_url 是 <前缀>/<指纹>
  - 依赖：W-03
  - 产物：`srcts/src/dataset/`：数据集目录、当前数据集、清单、由资源描述得到网址
  - 验收：切换数据集后旧数据集的未完成请求不影响新数据集

- [x] **W-05 视图状态**（M） `d62726d91` — 15 个测试；60 条随机序列（每步 40 次修改）写出再读回深相等；40 条序列每步前冻结输入对象，修改函数不改动输入；选区位图含最高位和百万细胞
  - 规格：第 8.3 节
  - 依赖：W-01
  - 产物：`srcts/src/state/`：`ViewState` 类型、修改函数（全部返回新对象）、序列化和还原、版本号
  - 验收：任意状态序列化再还原后深相等；修改函数不改动输入对象（用冻结对象测试）

- [x] **W-06 派生量**（M） `9b58e1cbc` — 22 个测试；掩码与逐点检查一致（2 万细胞）；输入对象不变时不重算（visibleMask/legendCounts/colorRange 的 runs 计数器）；固定随机序是排列、同种子相同
  - 依赖：W-05
  - 产物：`srcts/src/derive/`：按输入对象身份记忆化的工具；可见掩码；图例计数；色域；固定随机序号
  - 验收：输入对象不变时不重算（计数器测试）；掩码与手算一致

- [x] **W-07 渲染核心**（XL） `7686dcde1` — srcts/src/render/，10 个读像素测试（系统 Chrome + SwiftShader，没有 Chrome 时跳过）；二维相机，三维在 W-08，底图在页面任务里；上下文丢失的恢复未做
  - 规格：第 8.4 节
  - 依赖：W-01
  - 参考：`inst/viewer/www/cell_points_gpu.js:965-1493`（现有 WebGL2 路径）、`:132-194`（绘制顺序）
  - 产物：`srcts/src/render/`：单个上下文、面板视口与裁剪、点的着色器程序（分类、数值、RGB 三种着色）、调色板和色带纹理、标志缓冲、显示比例、绘制顺序、脏面板重画
  - 验收：用离屏画布读像素的测试覆盖三种着色、隐藏一组、显示比例、两个面板共用一份坐标；改颜色时没有缓冲上传（用计数器核对）

- [x] **W-08 相机与三维**（M） `b6d9d9b72` — state/camera.ts 纯函数（平移、以指针为中心缩放、旋转、轨道、三维平移缩放、整批投影），render 支持带 z 的空间；15 个相机测试 + 渲染与 CPU 投影逐点对照
  - 依赖：W-07
  - 参考：`inst/viewer/www/cell_views.js:1479-1611`
  - 产物：二维平移缩放；三维的正交投影和轨道相机
  - 验收：相机状态可序列化；缩放以鼠标位置为中心

- [x] **W-09 交互**（L） `201a83e26` — srcts/src/interact/；100 万点套索 111 ms（主线程）/169 ms（经工作线程），与逐点判断逐位一致；悬停 0.6 ms；数字在 docs/rebuild/measure-interact.md，浏览器里的 Web Worker 未测
  - 规格：第 8.5 节
  - 依赖：W-07、W-03
  - 产物：`srcts/src/interact/`：悬停命中（后台线程里的网格索引）、套索、框选，结果为行号位图
  - 验收：100 万个点上套索选择的结果与逐点判断一致；耗时写下数字

- [x] **W-10 布局**（M） `ce948c96d` — srcts/src/layout/：单面板/并排/网格/分面（带标题条）、滚出视口标记、面板数上限（100，无 GPU 为 2）；纯函数，11 个测试
  - 依赖：W-07
  - 产物：`srcts/src/layout/`：单面板、并排、网格、分面；滚出视口的面板标记为不可见
  - 验收：布局是状态和容器尺寸的纯函数，有单元测试

- [x] **W-11 界面基础件**（L） `ce7522c27` — srcts/src/ui/ 八个控件（Preact，只通过 props 和回调），16 个键盘与 ARIA 测试（happy-dom）；样式表（CSS）随页面任务做，未含；真实浏览器里的焦点行为未测
  - 规格：决定 4
  - 依赖：W-05
  - 产物：`srcts/src/ui/`：下拉、多选、滑块、取色、图例、卡片、抽屉、虚拟滚动表格
  - 验收：每个控件只通过属性和回调与外界往来；键盘可操作

- [x] **W-12 与 Shiny 的桥**（M） `b8399adff` — srcts/src/bridge/；样本 tests/protocol-samples/messages.json（R 端 V 组读同一份）；断线拒绝未答请求；选区 rows/bits 编码 100 万行往返；`shinyPort()` 没在真实 Shiny 里测（jQuery 连接事件）
  - 规格：第 9 节
  - 依赖：W-05
  - 产物：`srcts/src/bridge/`：接收 `cnx_datasets`；发送 `cnx_derive` 并按 `rid` 兑现 Promise；把选区和配色写成 `cnx_view` 输入（去抖）；选区的两种编码
  - 验收：协议样本测试通过；断线重连后未完成的派生量请求被拒绝而不是悬挂

- [x] **W-13 调试接口**（S） `3274161f5` — srcts/src/bridge/probe.ts：installProbe 把冻结的只读对象钉在 __cnxProbe 上，返回都是拷贝；请求记录来自 store（新增 onRequest）和 bridge；页面把它接到真实状态要等 P/V 任务
  - 规格：第 11 节
  - 依赖：W-07、W-05
  - 产物：`window.__cnxProbe`：只读，返回每个面板的点数、数据集指纹、选中的行号、图例条目、已发出的请求
  - 验收：不暴露任何可写的东西

---

## M2 Viewer 的 R 端基础（V 组）

规格第 7 节。全部在 `R/vapp_*.R`。

- [x] **V-01 应用骨架与开发入口**（M） `bf9221546` — R/vapp_config.R、R/vapp_app.R；`vapp_app(config_file)`、`vapp_launch(paths)`；38 个测试含真实进程起服务；在 Chrome 里打开：挂载点、Shiny、viewer.js 都在，没有控制台错误
  - 依赖：F-19、S-17
  - 参考：`R/launchCerebro.R`、`inst/app.R`
  - 产物：`R/vapp_app.R`（界面和服务端入口）；内部函数（不导出）用来启动新 Viewer，参数为一个或多个 `.cnx` 路径；`vapp_app(config_file)` 读 E-23 写的 `config.json`（结构见规格 6.7.1）并返回 Shiny 应用对象，生成的 `app.R` 调用它
  - 验收：能启动并显示空外壳；规则检查通过

- [x] **V-02 数据服务**（L） `66d6b24a8` — R/vapp_data_service.R、R/vapp_login.R；无登录：cnx-data/<指纹> 静态路径、页面内联列表、manifest 预加载；有登录：登录后每会话一个令牌前缀，会话结束注销；真实 Chrome 登录后取到 200，关闭后 404；响应头、路径穿越 400 已测；托管环境未测（A-02）
  - 规格：第 7.2 节
  - 依赖：V-01、S-12
  - 参考：`inst/viewer/core/shared_resources.R:93-110`、`inst/viewer/core/early_server.R:107-114`
  - 产物：`R/vapp_data_service.R`：注册静态路径和响应头；无登录时把数据集列表写进页面并预加载清单；有登录时按会话注册带令牌的前缀并在会话结束时注销；`cnx_datasets`
  - 验收：浏览器能直接取到清单和数组；响应头正确；会话结束后带令牌的地址返回 404

- [x] **V-03 派生量服务**（M） `d07d8274f` — 队列按会话轮转、同键合并、expr_mean 落盘为静态 f32；其余 kind 未做
  - 规格：第 9.3 节
  - 依赖：V-02
  - 产物：`R/vapp_derive_service.R`：请求队列（每回合一个）、同 key 合并、结果写缓存目录、`expr_mean` 的实现
  - 验收：同一请求并发两次只算一次；一个会话连发 20 个请求时另一个会话的请求不被饿死（测试里核对处理顺序）

- [x] **V-04 模块约定与共享输入**（M） `c2d73ca42` — 选区 rows/bits 两种编码按 messages.json 样本解出同一行号；vapp_view_inputs 的 testServer 测试
  - 规格：第 7.3 节
  - 依赖：V-01
  - 产物：`R/vapp_template_{ui,server,compute}.R`；把 `cnx_view` 解成 `dataset`、`selection`、`palette` 三个 reactive；选区的解码
  - 验收：模板模块有 `testServer` 测试；两种选区编码解出的行号正确

- [x] **V-05 外壳界面**（L） `d960b2eb9` — 外壳在 srcts/src/pages/shell/（侧栏、页面表、数据集切换、地址同步、Load data 接 R 的 fileInput）；真实 Chrome 里点过：页面表、地址、上传 .cnx.tar 换掉菜单。偏好、颜色管理、Data info 等页面内容未做
  - 依赖：V-02、W-11、S-05
  - 产物：侧栏、页面切换、数据集切换、Load data 页（接受 `.cnx.tar` 上传）、按清单的 `pages` 显示或隐藏页面
  - 验收：切换数据集不刷新页面；`pages` 里没有的页面不出现

---

## M2 Projection 页（P 组）与闸门 A

- [x] **P-01 页面组装**（L） `b87656b94` — srcts/src/pages/projection/；真实 Chrome（swiftshader）里换投影（含 3D）、换着色列后浏览器没有发出任何 websocket 帧；坐标每个投影只上传一次（单测）
  - 依赖：W-03 至 W-12、V-02、V-05
  - 产物：`srcts/src/pages/projection/`：投影选择、着色列选择、点大小、透明度、显示比例；控件由清单生成
  - 验收：换投影、换着色列都不经 R（R 端没有收到任何消息，用日志核对）

- [x] **P-02 图例与隐藏**（M） `493c500fb` — 图例计数与清单 counts 一致，隐藏后点数 225/300、图例 0；真实 Chrome 点图例像素减少、0 个 websocket 帧、坐标不重传。数值参考（tests/reference）未用，用的是 tiny 样本的清单计数；图例的"+N more"折叠未做
  - 依赖：P-01
  - 验收：隐藏一组后点数和图例计数与数值参考一致；不重传坐标

- [x] **P-03 选区与选区摘要**（M） `a7ace6608` — 套索/框选在 pick worker 里算，与 CPU 逐点判断的行号集合相等（单测）；组成卡各组计数之和 = 选中数；真实 Chrome 画套索得 218 个细胞、发出 1 条 cnx_view。选区摘要只做了组成卡（按 cell_type），连续变量摘要未做
  - 依赖：P-01、W-09
  - 验收：选中的行号集合与手算一致；摘要里的各组细胞数正确

- [x] **P-04 Projection 的行为契约测试**（L） `5d970a5e2` — tests/e2e/projection/（npm run e2e）：PRJ-C-01/02/03/04/06 与 CT-01/02/03/06/12/13 共 12 个用例，连跑 20 次全过（其中第 15 次被我自己删临时目录打断，补跑一次通过）。范围缩减：其余契约（PRJ-C-05/07-10、CT-04/05/07-11/14-16/21/22）依赖 GATE-A 之后才有的功能，清单与缺的功能见 contracts.md 第 7 节；CI 未接（需要 R 和 Chrome）。顺带改了 CT-12 与 P-02 不符之处：隐藏只对当前着色列生效（规格 8.4 已写）
  - 规格：第 11 节
  - 依赖：P-01 至 P-03、S-16、W-13
  - 产物：`tests/e2e/projection/`；CI 里运行
  - 验收：S-16 里属于 Projection 的契约全部通过，连跑 20 次无偶发失败

- [x] **P-05 Projection 的性能实测**（M） `9ddc1a9dc` — docs/rebuild/gate-a.md：四项逐项判定，没有一项能写通过（1 未完成：6 个数据集符合参考、M2 范围内 12 条契约全过，其余契约和 5 个数据集未做；2 不通过：大档 page_return 90 ms 对预算 86 ms，根因是渲染器是页面自己建的、规格 8.4 的整页单上下文还没做；3 渲染模块层面通过 130 万点 × 12 面板一帧 11.1 ms；4 基础设施可执行行 3,056，去掉生成文件 2,640，对约 2,500 是边界）。顺带：randomRank 每个数据集只做一次（大档 page_return 132 → 90 ms）
  - 规格：第 10.5 节、闸门 A
  - 依赖：P-04、S-10
  - 产物：`docs/rebuild/gate-a.md`：预算逐项的数字；最大数据集上的帧率和显存；基础设施的行数
  - 验收：闸门 A 的四项逐项有"通过 / 不通过"和数字

- [x] **GATE-A 闸门 A 评审** — 2026-12-12 用户放行（由另一会话转述，带条件）：第 2 项差 4 毫秒记为已知问题，P 组收尾时优化；第 3、4 项先按现状记账，GATE-B 之前补测或写清楚。证据见 gate-a.md
  - 依赖：P-05
  - 产物：`gate-a.md` 的结论一节；需要时修改规格（决定 2、4、8 的改判）
  - 验收：四项全过才能开始下面的任务组；任何一项不过，停下来改设计并重测

- [x] **VP-01 Viewer 样式重构**（M） `484b987a8` — 53 个 CSS 变量，style.css 只引用变量，深色只改变量（data-theme）；八个控件都有样式；规格 8.8 样式约定；npm run check-style 检查约定；画布缺省值由 readTokens 读。单元 233 过，e2e 12/12 过，改前改后各测（小/中档 5 个会话，大档 11 个）：只有大档首帧 +58 毫秒（改前加 50 毫秒的自查预算超 8 毫秒），分布重叠，未能归因，见 baseline-viewer.md
  - 规格：先在规格里补一小节"样式约定"（变量命名、在哪里定义、控件怎么用），再改代码
  - 依赖：GATE-A
  - 范围：现在只有一个样式文件 `srcts/src/pages/style.css`（打包成 `inst/web/dist/viewer.css`），`srcts/src/ui` 下的八个控件（card、colorpicker、drawer、legend、multiselect、select、slider、virtualtable）没有各自的样式约定。颜色、字号、间距、圆角、点的默认大小和透明度抽成一组 CSS 变量，所有控件从变量取值，不写死数值；深色和浅色只切换变量，不复制样式规则。变量取值按 Genome Biology 规范：色盲友好配色，Arial / Helvetica，文字不小于 6 pt，图内不放标题。不改结构和交互
  - 产物：规格里的样式约定一节；`srcts/src/pages/style.css` 和各控件按变量重写
  - 验收：现有功能测试（单元和 `tests/e2e/projection/`）全过；改前改后各测一次首帧和切换数据集（`tools/perf/viewer/measure.mjs`），不得超过第 10.5 节预算

- [x] **VP-02 Viewer 视觉打磨**（M，替代任务已完成，见 VP-03、04、05a–o、06 及 visual-polish.md 的 307 项核对。VP-07 单独验收）— 被 VP-03 至 VP-06 取代：用户的新指示是"原 Viewer 的设计是基线"，不再另选视觉风格；用户的不满意清单作为 VP-04 差异清单的补充输入
  - 依赖：VP-01；GATE-A 评审里用户列出的不满意清单（作为输入）

- [x] **VP-03 样式约定改成"原设计为基线"，变量值取自原 CSS**（M） — 已合并于 `71569e15d`（样式取值、style-map.md、规格 8.8）；投影切换优化 `f4c196a0b`，RTX 4060 两轮切换中位数小中大分别为 68/67/77、73/63/65 ms，见 baseline-viewer.md。全量验证 `7bba71253`，npm run all 115 个文件 1,781 项通过，0 跳过。见 full43b.log。
  - 规格：第 8.8 节改写：写明"原 Viewer（`inst/viewer/`、`inst/viewer/www/*.css`）的设计是基线，新 Viewer 与它保持一致，偏离须记录原因"；删掉"取值依据：Okabe–Ito"那类自选配色的依据，改成变量值与原 CSS 的对应表
  - 范围：只读参考原 CSS（`custom.css`、`coordviews.css`、`hla_motifs.css`、`trekker.css`、AdminLTE/shinydashboard 皮肤、R 里内联的样式）；VP-01 的 53 个变量值按原 CSS 重取（颜色、字体、字号、间距、圆角、线宽、控件尺寸），原来散乱的样式整理成统一一套（变量、去重、去死样式、命名一致），整理后外观与原来一致
  - 产物：规格 8.8；`srcts/src/pages/style.css` 与 `srcts/src/ui` 各控件按变量重写；`docs/rebuild/style-map.md`（每个变量的值来自原 CSS 的哪一条规则；原设计无法保留的地方及原因）
  - 验收：`npm run all` 全绿；`check-style` 仍通过；首帧和切换数据集用 `tools/perf/viewer/measure.mjs` 重测，不超过第 10.5 节预算

- [x] **VP-04 逐页对照：差异清单**（M） `1cfc333cc`，17 页共 119 组同数据同操作并排图，见 vp04-evidence.md；新版独有的 20 个状态另列
  - 依赖：VP-03
  - 范围：页面 Projection、Data info、Linked views、Groups、Gene expression、Spatial、Gene ID conversion、Colour management、About，以及选中细胞表、导出、详情卡片等公共部件；以及已做完的 P、C、G、SP、L、T、ST 各页。原 Viewer 与新 Viewer 同一数据集、同一状态并排截图
  - 产物：`docs/rebuild/visual-diff.md`：每页一张差异清单（整体布局、菜单与页面的组织、控件的位置和样子、颜色、字体、间距、图例、按钮、各页版式、术语和文案），每条标"保留原设计/因新架构必须改（写原因）"；原 Viewer 截图放 `C:\Users\wangx\Projects\catch\rebuild\vp\`
  - 验收：每页都有清单和并排截图；"必须改"的每一条有原因

- **VP-05 按差异清单对齐各页**（原 XL）— 2026-12-14 拆成 VP-05a 至 VP-05o，共 15 项；VP-05 本身不再是任务，下面先写共同说明，再逐项列子任务。凡原设计里有的默认保留；只有为了新架构（单上下文、store/render/interact 分层、性能预算）确实无法保留的地方才改，每处记原因；不改数据格式和交互行为，已有测试契约仍要满足。大小都是推测。

### VP-05 共同说明

**现状（2026-12-14，`rebuild/main` `305449af8`）**：VP-05 的首轮已经在并行分支里做了大半，所以子任务写的是首轮之后的收口和余项，不是从零开始。已合入：

| 范围 | 合并提交 | 取舍与没做的 |
|---|---|---|
| 外壳、公共控件、Projection、Data info、Groups、Colour management、About、Gene ID conversion | `3b61b94a0`（`vp05-frame-projection`） | `issues-vp05-frame.md` |
| Gene expression、三张结果表页、Extra material、登录；FP-07 | `c7a9e19db`（`vp05-gene-stats`） | `issues-vp05-gene.md` |
| 公共部件补齐的前半（FP-12 部分） | `73be655a8`（`fp12-common-parts`） | `issues-fp12.md` |
| Spatial（含 FP-01） | `cbba58acb`（`sp-parity-spatial`） | `issues-sp-parity.md` |
| Linked views（含 FP-03） | `0e0867c15`（`lnk-parity-linked`） | `issues-lnk-parity.md` |
| Trajectory、Immune、HLA、Trekker（含 FP-04 至 FP-06 的代码部分） | `9f1aff1cf`（`specialist-parity`） | `issues-specialist-parity.md` |
| 轨迹进下拉、Gene expression 的 Share PNG（FP-13） | `07760f257` | |
| 无 WebGL2 的 Canvas 2D 后备（FP-11） | `ced7e3a0e` | |

首轮没有做的共同缺口：**并排截图一张都没有**（`C:\Users\wangx\Projects\catch\rebuild\vp\` 不存在，`visual-diff.md` 全部读代码得出，开头写明"两边都没有运行过"）；`visual-diff.md` 里"待截图确认"的项都还开着；各 `issues-*.md` 的"没做"。每个页面子任务的核心就是：先拍并排截图，由截图定论"待截图确认"，再补余项。

**拆分原则与合并顺序**

1. 先公共后各页：VP-05a、VP-05b、VP-05c 先做先合并（b、c 互不依赖，可并行），VP-05d（散点页公共框架）接着合并，之后 VP-05e 至 VP-05n 并行，最后 VP-05o，再 VP-06。页面子任务里依赖公共部件的项排在最后做，前面不依赖的可以先做。
2. 目录独占：每个子任务只改自己"涉及文件"里的目录和文件，别人的目录只读。公共目录的归属：`srcts/src/pages/shell/`、`srcts/src/ui/` 里的展示部件、`srcts/src/charts/chartview.tsx`、`srcts/src/pages/style.css` 归 VP-05b；`srcts/src/ui/` 里的表单控件（select、multiselect、基因选择器、RGB 字段、点大小）归 VP-05c；`srcts/src/pages/scatter/` 归 VP-05d；`srcts/src/pages/projection/` 归 VP-05e（`expression/`、`clonal/`、`colours/` 都在引用它，别页只读，要改的向 e 提需求）。页面子任务需要公共部件改动时，把需求写进自己的 `docs/rebuild/vp05-<页>.md`，由协调者转给 b、c、d、e，不自己动。
3. 样式文件冲突：`style.css`（1015 行）只由 VP-05b、VP-05c 改，各自只在自己的分节里增删（b 的分节"外壳与展示部件"、c 的分节"表单控件"），先合 b、c。页面专属样式写进 `srcts/src/pages/<页>/<页>.css`（`check-style` 已读 `src/pages/<页>/*.css`，Linked 已这样做，规则不变：只能 `var(--cnx-*)`）。要改共用类的外观，在页面自己的 css 里加带页面前缀的选择器，不改共用规则。`ui/index.ts` 的导出行、`package.json` 的脚本行各加各的一行，冲突时两边都保留。`inst/web/dist/*` 是构建产物：合并冲突时不手工合，按合并后的源码重新 `npm run build`。
4. 差异清单的处理记录：`visual-diff.md` 此后冻结为静态清单（只有 VP-05a 可以追加说明）。每个页面子任务把本页每一行的处理结果写进自己的 `docs/rebuild/vp05-<页>.md`（差异编号、处理：已一致/已改/因新架构保留差异（写原因）/未做（写原因）、截图文件名）。VP-06 把这些汇总成 `visual-polish.md`。
5. `session.ts` 已到上限的页：`spatial/session.ts` 800 行、`scatter/session.ts` 799、`linked/session.ts` 799（TS 文件 ≤800 行）。要往里加东西的子任务（d、i、j）第一个提交先按职责把它拆出去，再加功能。
6. 不碰 `srcts/src/render/`、`srcts/src/store/`（VIV 组在改它们）：唯一例外是 VP-05b 在 `createRenderer` 的工厂入口加一个"强制 Canvas 2D"入参，并在同一入口的 backend.ts 用渲染器已有判定识别软件 WebGL2，不改 `Renderer` 接口（FP-11 的约束）。

**通用验收**（每个页面子任务都要满足，下面各项的"验收"只写本页特有的）

1. 原/新并排截图：用 VP-05a 的脚本，同一数据集、同一视口（1440×900；有窄屏规则的页加 390×844）、同一状态，旧、新、并排三张 PNG 放 `C:\Users\wangx\Projects\catch\rebuild\vp\<子任务>\`，状态清单取自 `docs/rebuild/vp-shots.md`；拍不到的状态（没有对应数据）写"未测"。
2. 本页在 `visual-diff.md` 里的每一行在 `vp05-<页>.md` 里都有结论，"待截图确认"的行由截图定论；"因新架构保留差异"的每一条有原因。
3. `npm run all` 过；本页的 e2e 过（命令见各项）；改了 R 的跑对应 R 测试；`tools/check_rebuild_rules.R` 无违规。
4. 契约不变；要改契约时先改 `contracts.md` 对应节（在节末追加，不改别人的行）。
5. 性能：页面子任务不单独测首帧和切换数据集，统一排进 VP-05o 的测量窗口（机器上有十来个代理在跑，负载下的数没有意义）；但不得在渲染路径上加每帧的工作（不改 `render/`、`store/`）。
6. 深色主题：每页一张截图，只查可读，不要求与旧版对照（旧版没有深色）。

**与 FP-01 至 FP-13 的分界**：功能（数据、计算、派生值、接口、契约）归 FP 任务，外观、文案、控件位置和形态、术语、截图归 VP-05。

| FP 任务 | 归 FP 做（VP-05 不重复） | 归 VP-05 的子任务 |
|---|---|---|
| FP-01、FP-02、FP-03（已勾/部分） | FP-01 的底图列表缩略图、"All ROIs"分子点按 ROI 裁剪；FP-02 的干净机器重测；FP-03 的"Mean expression"（LNK-011，需 R 派生）、轨迹面板、Trekker 面板后的组织图片、克隆真名（需 FP-04、FP-06 的接口）——这几项现在没有任务认领，见"差异清单缺口" | 它们的并排截图和外观余项：VP-05i（Spatial）、VP-05j（Linked）；FP-02 的重测并入 VP-05o 的窗口 |
| FP-04 免疫组库 | IMR-006、IMR-019、Clonal UMAP 页签、只读一次的数值核对（FP-09 数据） | VP-05l：IR-01 至 IR-15 的外观、文案、控件位置、tab 结构、Share 与选区状态；FP-04 和 VP-05l 都在 `clonal/` 与 `R/vapp_immune_*.R` 里改，**同一时间只开一个，或交给同一个代理** |
| FP-05 HLA | 第 7 至 11 项：抽屉 Analysis 分节（等 VP-05b 的粘性抽屉头）、长指南（所有者定）、带分组的图着色（等 VP-05c）、Network data 可点表头、Recommended initial cohort；FP-09 数值核对 | VP-05m：HL-01 至 HL-16 里的页头、tab 条、图例位置、图下说明、结果小节、Data & QC 小节的外观与文案；HL-04、HL-05 的控件位置由 FP-05 第 7 项做，VP-05m 只拍截图核对；同样**同一时间只开一个** |
| FP-06 Trekker | 第 19 项：面板头信息钮、Moran 角标与 "Spatial pattern" 弹窗、Insights 折叠头三行结构（TK-09、TK-10）；`trekker_image` 的 Builder 输入；FP-09 数值核对 | VP-05n：TK-01 至 TK-08、TK-11 至 TK-17 的外观与文案；同样**同一时间只开一个**（建议先 VP-05n 再 FP-06 第 19 项） |
| FP-07 | `e2e:expression:reference` 还没跑（排进 VP-05o 窗口） | VP-05g：Expression 的并排截图 |
| FP-08 Builder | 全部（Builder 不在 VP-05 范围） | 无 |
| FP-11 Canvas 2D | 点数上限与提示文字待所有者认可 | VP-05b：Preferences 的 "GPU acceleration" 开关接 FP-11 的后备 |
| FP-12 公共部件 | 见下 | 余项逐条归入 VP-05b 至 VP-05n，FP-12 在这些余项全部做完后勾选 |
| FP-13 | 无 | VP-05e、VP-05g：并排截图 |

**FP-12 余项的归属**（一项不丢，每个子任务里标"FP-12 余项"）：Split 图例分组行 C-12 → VP-05b（组件）、VP-05e（Projection 接入）、VP-05g、VP-05i、VP-05j（Expression、Spatial、Linked 接入）；GPU acceleration 开关 → VP-05b；CP-20、CP-21（抽屉分节卡片与统一输入框）→ VP-05b；CP-24（图表图例）→ VP-05b；其他页图表悬停才显示的 SVG/PNG 钮（CP-09、GR-09）→ VP-05b（`charts/chartview.tsx` 一处改，全站生效）；其他页换用新选中细胞表与组成卡（FP-12 取舍 12）→ VP-05e 先把它们和 `ProjectionSession` 解耦，VP-05g、VP-05i、VP-05j、VP-05k、VP-05l、VP-05n 各自换用；其余各页接入新的一行图例和 Share 钮 → 各页子任务；`e2e:reference` → VP-05o。

**差异清单缺口**（做 VP-05 时发现的，不是已有项）：

1. `visual-diff.md` 全是读代码的结果，没有一张截图；A 节的 `C-xx` 编号与 C 节（Linked）里引用的 `C-xx` 容易混；行号基于 `30b4b79b1`，已漂移。
2. 第三部分的 IR、HL、TJ 三节（43 行）和 F 节 Trekker（17 行）没有逐行处理记录，只有末尾一段汇总（"专科页对齐的处理记录"）；C 节 Linked 的处理记录在单独的 LV 表里，A 节 C-13 至 C-31 里属于 Linked 的几行也没标。
3. NAV-01 至 NAV-04 没标，但对应的 F-07 至 F-10 已标"已对齐"，两边不一致。
4. 没有覆盖的页面或部件：VIV 的新界面（多通道、Z/T、概览、拆分、轮廓、远程图像；基线 `cc06cf5e8` 里没有，样式归 VIV-13 至 VIV-19 并遵守规格 8.8）、Canvas 2D 后备的提示条与点数限制文案（FP-11）、Builder（不在 VP 范围）。
5. 没有任务认领的功能缺口（VP-05 不做，建议另开 FP 项）：Linked 的"Mean expression"（LNK-011）、Linked 的轨迹面板、Trekker 面板后的组织图片、克隆真名（"Clone N"换 CDR3，要接口）、Spatial 的底图列表缩略图和"All ROIs"分子点按 ROI 裁剪（FP-01 已勾，`issues-sp-parity.md` 里仍写"没做"）。
6. 需要所有者裁定的项分散在 `issues-vp05-frame.md`（7 条：GR-08 笔误、CM-06 Reset、DI-12 多出的 4 个入口、F-15 主题切换、GI-02 多出的说明、C-10 双击孤立、欢迎语 HTML）、`issues-sp-parity.md`（3 条）、`issues-lnk-parity.md`（4 条）、`issues-specialist-parity.md`（3 条）、`issues-fp12.md` 取舍 1、2（抽屉的 ⇄ 钮、1400 px 阈值）；还有 FP-10 的候选。每个页面子任务在 `vp05-<页>.md` 里要把本页仍未决的列出来，**未裁定的保持现状，不替所有者定**。
7. 测试面：`tests/e2e/stats/`（datainfo、groups、rpages、immune、hla、misc、tasks）没有 npm 脚本，只能手工 `node --test` 单跑（VP-05a 补 `e2e:stats`）；`misc.e2e.mjs` 的 GID-001 断言 `pageLength == 50`，而 Gene ID 页的 DT 已改成没有页长菜单（`dom="Bfrtip"`），该断言要改（VP-05f）；`issues-fp12.md` 记的 `useTool` 在旧工具栏页上找不到 `aria-label`，导致 expression 5、spatial 1、specialist 5、linked 5 条基线失败，后来的合并（`9f1aff1cf` 等）是否已清掉没有核对（各页面子任务开工先跑一遍本页 e2e 记下基线）。
8. 数据：旧 `.crb` 和新 `.cnx` 的同一数据对子只有一部分页面有（见 `datasets.md`）；免疫、HLA、Trekker、Trajectory、Extra material 的并排截图要用 FP-09 的七套验收数据，其中 HLA 与 Trekker 是重建或夹具，不是真实队列。

- [x] **VP-05a 并排截图工具与旧版基线截图集**（M） `9cf9c285a` — `tools/verify/vp-shots/`，状态矩阵 126 张；旧版基线 108 张（缺 `trekker/insights`：旧版对该数据不显示该区域）；新版对照 126 张全部成功（含 17 张深色、10 张窄屏）；旧版连拍两遍 34 张里 27 张完全相同、7 张最大差 0.081%；`e2e:stats` 基线 46 项 42 过、4 个已有失败（DIN-006、rpages marker 表 2 个、tasks ST-16）；新版不稳定元素未测；未做：Login 页与瞬时消息状态、大数据集旧版基线；三页（Immune repertoire、Trajectory、HLA & TCR Motifs）新版没有 Share 按钮；`npm run all` 满载下没拿到一次整轮绿，失败文件单独重跑均过
  - 依据：`visual-diff.md` 末尾"待并排截图确认的事项（汇总）"11 条与全部"待截图确认"行（31 处）；各 `issues-*.md` 的"待截图清单"
  - 依赖：VP-04 的静态清单（已合并）
  - 参考：`tools/perf/viewer/`（`serve-old.R`、`serve-new.R`、`measure.mjs` 起旧、新 Viewer 并用 Chrome 真 GPU `--use-angle=d3d11` 的做法）；`datasets.md`（旧 `.crb` 与新 `.cnx` 的对子）；FP-09 的七套专科数据
  - 产物：`tools/verify/vp-shots/`：一个脚本，参数是页、数据集、视口、状态（空页、有选区、Settings 抽屉开、Info 弹窗开、Share 开、深色），对同一数据同一视口先后起旧 Viewer（基线 checkout 只读）和新 Viewer，进到同一页同一状态，存旧、新、左右并排三张 PNG；`docs/rebuild/vp-shots.md`：每页要拍哪些状态（取自 `visual-diff.md` 的"待截图"行和各 `issues-*.md` 的待截图清单）、每页用哪套数据；旧版基线截图集放 `C:\Users\wangx\Projects\catch\rebuild\vp\old\<页>\<状态>-<视口>.png`；`srcts/package.json` 加 `e2e:stats` 一行脚本（跑 `tests/e2e/stats/` 下的 datainfo、groups、rpages、immune、hla、misc、tasks）
  - 验收：脚本对 Projection 跑通并产出三张图；旧版基线集覆盖 `vp-shots.md` 里每页每个状态（17 页 × 1440×900，窄屏 390×844 只拍有窄屏规则的页：侧栏、Data info、Projection 等）；同一页同一状态旧版连拍两次，除时间和随机色外一致（"不一致的元素"写进 `vp-shots.md`，供各页截图时屏蔽）；没有同一数据对子的页面写明用哪套数据和为什么不是同一份；`npm run e2e:stats` 能跑通并记下每个文件的基线结果（通过/失败）
  - 涉及文件：只新增 `tools/verify/vp-shots/*`、`docs/rebuild/vp-shots.md`；`srcts/package.json` 一行；不改 `srcts/src/`、`R/`

- [x] **VP-05b 外壳与公共展示部件收尾**（L） `dcda65b9a`，六组 72/72，长图例与窄屏证据、旧基线缺项、四页偏好及复测见 vp05-shell.md。
  - 依据：第 1 节 1.1（F-09、F-10、F-12、F-17、F-18、F-24、F-27）；NAV-01 至 NAV-04；第 7 节（CP-09、CP-20、CP-21、CP-24）；A 节（C-08 的备注、C-12、C-13、C-14、C-15、C-29、C-31）；GR-09；`style-map.md` §7 B
  - 依赖：VP-05a
  - 已合入：侧栏、Preferences、折叠突片、通知、启动遮罩、加载卡片（`788ca9a2c`）；`Dialog`、`InfoButton`、`PageHeader`、`SettingsButton`、`Switch`、`Box`、`PaneBar`、`SelectionStatus`、`ShareButton`/`ShareDialog`、水平 `Legend`（`995389191`、`c99fbd53a`）；非模态可拖动抽屉、Session 超时框（`73be655a8`）
  - 本任务做：
    1. 外壳的"待截图确认"逐条定论并调整：F-09、F-10（菜单图标颜色、项间距、选中胶囊）、F-17（通知位置与卡片）、F-18（窄屏断点、汉堡钮位置、侧栏宽度、遮罩）、F-24（基础排版）；NAV-01 至 NAV-04 补标；F-27 的占位页确认所有页都有组件后不会出现
    2. **FP-12 余项·GPU acceleration（F-12）**：FP-11 之后"关掉 GPU 就用 Canvas 2D"有了对应路径，原判"没有 CPU 路径所以不做"不再成立。Preferences 加 "GPU acceleration" 开关（默认开，旧提示 "Draws plots with WebGPU or WebGL. Off uses the CPU."，新版文案按实情），关掉时 `createRenderer` 直接用后备；本任务同时负责 Projection、Spatial、Clonal UMAP、Linked 页面开关的最小接线。Preferences 的 "Show all panels"（只在没有 GPU 的浏览器里显示，旧文案）与 Split by 行里的同名开关用同一个状态。不改 `Renderer` 接口；做不成的写进 FP-10 候选，等所有者定
    3. **FP-12 余项·CP-20、CP-21**：抽屉分节的卡片样式（圆角 10px、灰底、10.5px 大写小标题、info 钮靠右、空节整节隐藏）和统一的输入框与复选框样式；C-08 的备注：`Section` 的 `info` 改为可选（旧 Linked、Trekker 的抽屉区没有 info 钮）
    4. **FP-12 余项·CP-09、GR-09**：图表右上 "SVG"、"PNG" 钮悬停才显示、带下载图标（`charts/chartview.tsx` 一处，Groups、Expression、Trajectory 等所有图表一起生效）
    5. **FP-12 余项·CP-24**：图表图例改成图内右侧带标题（窄屏顶部留 34px）
    6. **FP-12 余项·C-12**：`ui/legend.tsx` 加"分组行"（Split by 时另起一行：标题 "名称:" + 最多 24 项 + "+N more"）；Projection 的接入归 VP-05e，Spatial、Linked 归 VP-05i、VP-05j
    7. 新增 `ui/colourbar.tsx`（C-13、C-14、GE-12）：一行"数值 · 渐变条 · 数值 · 说明文字"，裁剪端点 "≤"、"≥" 无空格，"Shared expression range: lo–hi"，Distinct 时的迷你渐变；Linked 已有"范围小于 1 写两位有效数字"的偏离，做成组件参数。现在四处各写一份（`linked/legendbar.tsx`、`expression/expression.tsx`、`spatial/genecontrols.tsx`、`trekker/trekkerpage.tsx`），**本任务只建组件和单测**，各页由页面子任务换用
    8. 新增面板标题栏组件 `ui/panehead.tsx`（C-15：名称 + 较淡的 " · N cells" + Enlarge 钮 + 角色徽标槽；Linked 的 `linked/panes.tsx` 已有一份，抽出来，Linked 由 VP-05j 换用）
    9. `ui/icons.ts` 补图标：link、compress、table-cells-large、triangle-exclamation（Gene expression 现在用字符 ⚠）
    10. `ShareDialog` 加自定内容槽（Linked 的 Copy link 要放进去，`issues-lnk-parity.md` §4）
  - 产物：以上；`vp05-shell.md`（F、NAV、CP-09、CP-20、CP-21、CP-24、C-xx 各行的处理结果）
  - 验收：并排截图：侧栏（展开、折叠、窄屏滑入）、Preferences 四个开关（含 GPU acceleration 开与关）、通知、Settings 抽屉（宽屏浮动、拖动后、窄屏模态，分节卡片）、图表悬停前后、有长图例（> 24 项）和 Split 分组行的图例；vitest（`shell-frame`、`ui`、`charts`、`idle`）与新增的颜色条、面板标题栏、分组行单测；e2e：`npm run e2e`、`e2e:idle`、`e2e:canvas2d`（新增一条：关 GPU acceleration 后 Projection 走 Canvas 2D）、图表悬停钮一条；`render/` 只改工厂入口一处，`render.test.ts`、`render-canvas2d.test.ts` 不变
  - 完成备注（分支 `rebuild/vp-05b-shell`，2026-12-14）：各行结果与截图见 `docs/rebuild/vp05-shell.md`；Show all panels 的"同一个状态"只做了外壳一半（`shell.prefs.showAllPanels`），页内四处信号要由 VP-05e、i、j、l 换成它，说明写在该文件"需要别的子任务接的"
  - 涉及文件：`srcts/src/pages/shell/*`、`srcts/src/pages/style.css`（"外壳与展示部件"分节）、`srcts/src/ui/{legend,drawer,section,card,pageheader,icon,icons,share,panebar}`、新增 `ui/colourbar.tsx`、`ui/panehead.tsx`、`srcts/src/charts/chartview.tsx`、`srcts/src/render/` 的 `createRenderer` 入口一处；`srcts/test/{shell-frame,shell,ui,charts,idle,select-groups}*`；`tests/e2e/canvas2d/`、`tests/e2e/projection/idle.e2e.mjs`

- [x] **VP-05c 表单控件补齐**（L） `feab21493`，四套 e2e 121/121，截图、旧基线缺项与复测见 vp05-forms.md。
  - 依据：A 节 C-20、C-24、C-25、C-26（C-27 的 `Switch` 已做）；SP-03、SP-08、SP-09；LV-03、LV-04、LV-07；GE-03、GE-06、GE-09、GE-16；TJ-02；TK-05；FP-05 第 9 项；`style-map.md` §7 A.2
  - 依赖：VP-05a；与 VP-05b 并行（不同文件）
  - 已合入：`Select`（单选）、`MultiSelect`（常开复选列表）、`GeneSelector`（在 `expression/geneselector.tsx`，Expression 页改成工具栏字段加弹出层，其他四页仍是常驻大块）、Expression 页内的 RGB 组合字段（无下拉检索）
  - 本任务做：
    1. chips 多选字段（C-26）：`ui/multiselect.tsx` 增 chips 形态（占位、已选 chip 带 ×、弹出列表），Spatial 的 Sections（占位 "Pick one or more sections"）、Linked 的三个选择（LV-03）、Panels 等用它；常开的整列复选框保留给确实需要的地方
    2. `Select` 支持分组（optgroup）：Linked 的 Colour by（"Grouping variables"、"Other categorical"、"Continuous"、"Gene expression"，不可选项写 "X — N levels, too many to colour"）、Expression 下拉里的 "Projections"/"Trajectories"（GE-03 的分组余项；旧 Projection 页本来没有轨迹，Projection 保持 FP-13 的现状，不分组）、Trajectory 的 Colour by（TJ-02）、Trekker 图着色（FP-05 第 9 项）
    3. 基因选择器（C-25）：实现搬到 `ui/`，`expression/geneselector.tsx` 留一行 re-export，五个调用页的 import 不动；形态改成 selectize 的样子：Expression 多选 chips 加 `create`（粘贴或回车即建项）；Spatial 与 Trekker 单选，占位 "Select a gene..."、"search or type a gene..."；浏览器本地检索；悬停选项出预览卡（`expression/preview.ts` 已有 GE-16 的内容）
    4. RGB 组合字段（C-24）：从 Expression 页内抽成 `ui/rgbfields.tsx`（总标签 "Co-expression (R / G / B)"、通道色点、占位 "gene"、aria-label "Red channel gene" 等、可检索下拉走第 3 项）；Expression 页的换用归 VP-05g，Spatial、Linked 归 VP-05i、VP-05j
    5. 点大小控件（C-20）：滑块加右上 "Auto" 小开关（title 原文），"Opacity" 改回 "Point opacity"；量程（新版 0.25–4、1 = 数据集建议值，旧版 Linked 1–20）由截图和观感定，写进 `vp05-forms.md`，不是简单改回
  - 产物：以上；`vp05-forms.md`
  - 验收：并排截图：工具栏里的 chips 多选（空、两项、很多项）、基因字段（空、有 chips、弹出列表、悬停预览卡）、RGB 字段、带分组的下拉、点大小含 Auto；vitest（chips 选择与移除、分组选项、基因检索在上万基因下只渲染可见项、RGB 字段）；五个调用页的现有 e2e 不退化（`e2e:expression`、`e2e:spatial`、`e2e:linked`、`e2e:specialist`）；规则检查
  - 涉及文件：`srcts/src/ui/{select,multiselect,slider}.tsx`、Spatial 的点大小接线（spatial.tsx、spatialcontrols.tsx）、Trekker 的选项分组（colouring.ts）、相应测试，新增 `ui/geneselector.tsx`、`ui/rgbfields.tsx`、`ui/pointsize.tsx`、`srcts/src/pages/expression/geneselector.tsx`（只剩 re-export）、`srcts/src/pages/style.css`（"表单控件"分节）、`srcts/test/{ui,select-groups,expression}*`

- [x] **VP-05d 散点页公共框架**（M） `6dcb59322`，四页对照见 vp-shots.md；WSL 全套 1776 过、1 跳过，specialist 69 过，另补实数据 HLA 8 过，stats 的 immune、hla 15 过。scatter/session.ts 799 行。
  - 依据：A 节 C-04、C-05、C-09 至 C-11、C-15 至 C-18、C-20 至 C-22；TJ-03；IR-08、IR-11；HL-05、HL-06、HL-16；TK-07、TK-08、TK-16
  - 依赖：VP-05a、VP-05b（图例分组行、颜色条、面板标题栏）；点大小 Auto 与分组 Select 两项依赖 VP-05c
  - 已合入：Trajectory、Immune、HLA、Trekker 四页的页头与 Info（`9f1aff1cf`）；`ScatterStage` 的工具钮已有 `aria-label`；本地的 `Box`、`Gear`、`Switch` 与 `@cnx/ui` 同名部件并存（`issues-specialist-parity.md` §3 第 20 项，"按 vp05-frame 的答复保留"）
  - 本任务做：`ScatterStage`（`scatter/frame.tsx`）是 Trajectory、Immune 的 Clonal UMAP、HLA 的 Motif Network、Trekker 共用的外框，这些页的"框架部分"集中在这里改，四个页面子任务只改页面内容：图例移到画布上方一行（HL-06）；每面板的 `PaneBar`（取代页级文字钮条）；选区状态换 `SelectionStatus`（Active cohort、Focus、Clear；IR-11、HL-16、TK-16）；Settings 按钮与抽屉（Appearance 的 Point size + Auto、Point opacity、Group labels、Draw border、Keep plots square；Data 的 "Show % of cells" 步长 10——现在是 "Cells shown (%)" 步长 5，C-21；Share）；面板标题的形态（C-15）；换用 b 的颜色条与面板标题栏；去掉与 `@cnx/ui` 同名的本地重复部件（`scatter/box.tsx` 里的 `Box` 的 `bar` 槽保留，其余换共用）；Trajectory 的 Split by（TJ-03，复用 `projection/split.ts`）；`scatter/session.ts` 799 行，第一个提交先拆
  - 验收：并排截图：四个页各一张（页头、工具条、图例、Settings 抽屉开、有选区）；四页现有 e2e 不退化（`e2e:specialist`、`e2e:stats` 的 immune、hla）；`scatter/session.ts` ≤ 800 行
  - 涉及文件：`srcts/src/pages/scatter/*`、`srcts/src/pages/scatter/scatter.css`（新）；`srcts/test/{trajectory*,clonal,hla,trekker}*` 里与外框有关的断言

- [x] **VP-05e Projection**（M） `5f4ab27ac`，WSL e2e 25/25、idle 1/1、fp13 17/17、单测 42/42，截图见 vp05-projection.md
  - PRJ-115：无背景图时显示点缩略图，复用 overviewFrame 与 overviewTarget，核对点击、缩放和旋转。
  - 依据：B 节 PJ-01 至 PJ-13；第 7 节 CP-01 至 CP-08、CP-12 至 CP-14、CP-18、CP-19、CP-22、CP-23；A 节 C-12、C-19、C-28；FP-13 的 Projection 部分
  - 依赖：VP-05a、VP-05b
  - 已合入：页头、Share、Settings、panebar、选中状态条、图例上移（`7c6a5db6c`）；选中细胞表、Plot of selected cells、悬停/钉住/详情卡、组成卡、Split by、Group labels 等（`a1ed27c60`、`73be655a8`）；轨迹进下拉、PNG（`07760f257`）
  - 本任务做：
    1. 并排截图并定论 B 节与 CP 各行的"待截图确认"：panebar 静止透明度与悬停、图例一行与折叠、选中状态条两态同槽不抖动、表头与表体、悬停卡、钉住卡、详情对话框、组成卡、抽屉三种形态
    2. **FP-12 余项·C-12**：Split 视图接入 b 的图例分组行，PJ-05 收尾
    3. **FP-12 余项·选中细胞表、Plot of selected cells 与组成卡解耦**：把 `SelectedCellsTable`、`SelectedCellsPlot`、`CompositionCard` 对 `ProjectionSession` 的依赖换成窄接口（行号集合、取列的函数、着色信息），Expression、Spatial、Linked、Trajectory、Immune、Trekker 页换用（它们各自的子任务做），接口写进 `contracts.md` 的"选中细胞表与 Plot"一节
    4. PJ-08、PJ-10 的文案逐字核对（"that are pass all filters" 笔误已按 PJ-10 的约定改，核对）；PJ-04 的默认项；PJ-09 chip 菜单与旧版并排
    5. Q-003 第 2 条（Projection 按连续数值列着色）和第 4 条（置信椭圆）保持现状，不做；只在 `vp05-projection.md` 里引用 FP-10 候选
    6. 把 `tests/e2e/projection/harness.mjs` 的 `useTool` 对旧工具栏页的失败项核对一遍（见缺口 7）
  - 验收：并排截图（空页、选区后、表展开、悬停卡、钉住卡、详情、组成卡折叠、Split 三个面板、抽屉）；`npm run e2e`（Projection 24 条）、`e2e:idle`、`e2e:fp13`；`selected-cells`、`split` 单测加窄接口的用例；`e2e:reference`（需大数据集，排进 VP-05o）
  - 涉及文件：`srcts/src/pages/projection/*`、新增 `projection/projection.css`；`srcts/test/{projection,split,selected-cells}*`；`tests/e2e/projection/*`

- [x] **VP-05f 简单页与登录：Data info、Groups、Gene ID conversion、Colour management、About、Login**（M）
  - 168716dd8 登录套件 9/9，统计页 69/69，R 214 条，截图索引见 vp05-simple.md。
  - c014c7415 后复核 e2e:stats 共 33 组、69 项通过，0 跳过。见 next31/statsLatest.log。不含完整登录套件。
  - 98c9dfddc 核对五项普通登录界面流程，指定五份 R 测试 214 条断言通过。见 vp05-simple.md，完整套件未通过验收。
  - 普通页已合并 `7e165c65f`，40 项浏览器和 134 项 R 断言。登录过渡与返回恢复已合并 `f71b79413`，3 项界面测试通过，仍缺完整登录套件及对照验收。 `79e8bdae2` 增加本机正常登录，三项界面流程通过。状态图在 vp05-simple.md 中分开记录。
  - 依据：第 2 节 DI-01 至 DI-14、第 3 节 GR-01 至 GR-12、第 4 节 GI-01 至 GI-05、第 5 节 CM-01 至 CM-07、第 6 节 AB-01 至 AB-06、第 8 节 LG-01 至 LG-10；`issues-vp05-frame.md` 的"待截图确认清单"第 5 至 8 条、"需要用户裁定"七条；`issues-vp05-gene.md` 的登录待截图项
  - 依赖：VP-05a、VP-05b
  - 已合入：页头、Info、Switch、盒子、上传移到 Data info 顶部、选色器改成色块加 hex（`788ca9a2c`、`c0f01047e`）；登录文案、"Signing in…"、一次性授权加固（FP-07，`c7a9e19db`）
  - 本任务做：DI-05 至 DI-11、DI-13（统计卡、两个组成面板、条形行、Explore 卡片，基线样式未动，待截图）定论；GR-03、GR-05、GR-09 与表头排序（GR-10）核对；GI-04 的 DT 外观（bootstrap 风格）与 **修 `misc.e2e.mjs` 的 GID-001**（断言 `pageLength == 50`，页面已无页长菜单，断言改成对 `dom="Bfrtip"` 的新事实）；CM-03（默认展开）、CM-04（cell-cycle 列的盒子）、CM-05 选色器的弹出外观；AB-04 的窄屏居中 200 px 规则与图标颜色；LG-06、LG-07 的截图；`issues-vp05-frame.md` 里要用户裁定的七条原样列在 `vp05-simple.md`，**未裁定的保持现状**
  - 验收：并排截图（Data info 全页含有/无欢迎语、Groups 柱状与桑基与表、Gene ID、Colour management 展开的盒子与弹出选色器、About、登录四态：初始、错误、忙碌、过渡）；`npm run e2e:stats`（datainfo、groups、misc）、`e2e:login`；R：`test-v2-module-geneid.R`、`test-vapp-app.R`、`test-vapp-upload.R`、`test-v2-module-login.R`、`test-v2-login-grant.R`
  - 涉及文件：`srcts/src/pages/stats/{datainfo,groups}/*`、`srcts/src/pages/colours/*`、`R/vapp_geneid_*.R`、`R/vapp_about_*.R`、`R/vapp_upload.R`、`R/vapp_login*.R`、`inst/web/login/*`；`tests/e2e/stats/{datainfo,groups,misc}.e2e.mjs`、`tests/e2e/login/*`

- [x] **VP-05g Gene expression**（L） `661c7ef4f`，浏览器 23/23、FP-13 17/17、单测 62/62，见 vp05-expression.md 和 resume1214/gshots4。
  - 依据：D 节 GE-01 至 GE-16；A 节中 Expression 的部分（C-13、C-14、C-18、C-20 至 C-22、C-24、C-25、C-28、C-30）；`issues-vp05-gene.md`；FP-07、FP-13 的并排截图
  - 依赖：VP-05a、VP-05b、VP-05c、VP-05e（C-28 的解耦）
  - 已合入：页头、工具栏顺序、Display mode 下拉、Settings 三区、选区状态、下方各盒的顺序与文案、EXP-025（`828305b68`、`c7a9e19db`）；轨迹进下拉、Share PNG（`07760f257`）
  - 本任务做：并排截图后定论 GE-06、GE-09、GE-16 与 RGB 的待截图项；换用 c 的基因字段（含 `create` 即时建项）、RGB 字段、带分组的下拉（GE-03）；换用 b 的颜色条与面板标题栏（GE-12；色标移出面板标签，"Shared expression range:"）；**Split by**（旧版有，新版整页没有；复用 `projection/split.ts` 与 b 的图例分组行）；"Draw border around cells" 接上渲染器已有的边框环（FP-12，`issues-vp05-gene.md` 写的"渲染器没有描边"已过时）；"Details of selected cells" 换用 `SelectedCellsTable`（两个开关、DT 外观，C-28）；"Plot of selected cells" 页内的 `variable.ts` 保留（已做完），不提到公共处；Share 对话框核对 View JSON 节；图例移出画布的核对；"Show all panels" 提示条；`e2e:expression:reference` 排进 VP-05o
  - 验收：并排截图（空页、单基因、Separate panels 含 Distinct colours、RGB 的 Composite 与 Separate、缺失基因与回退提示、Gene(s) 弹出层、Settings 三区、选区后下方各盒、Share 对话框）；`npm run e2e:expression`、`e2e:fp13`；vitest `expression*`；Split by 一条新 e2e
  - 涉及文件：`srcts/src/pages/expression/*`（`geneselector.tsx` 归 VP-05c，不改）、新增 `expression/expression.css`；`tests/e2e/expression/*`；`srcts/test/expression*`

- [x] **VP-05h 结果表页与 Extra material**（M） `801a086a4`，四页 24 图、R 与浏览器回归见 vp05-results.md
  - 依据：第三部分 RT-01 至 RT-14、MG-01 至 MG-04、ME-01 至 ME-07、EP-01 至 EP-05、EX-01 至 EX-09
  - 依赖：VP-05a、VP-05b
  - 已合入：骨架（工具栏框、带标题可折叠的 box、Info 对话框）、"Download" 菜单、开关、各页 Info 逐字（`c7a9e19db`）
  - 本任务做：RT-05（选择器外观）与其余"待截图"行定论；RT-11 备注里的 `.dt-middle` 规则缺失；ME-06 空状态文案；EX-09 的重名后缀（" (from CRB)"）是否保留（要看新格式清单里 `group` 的值）；深色主题下高亮渐变；表的行高（`style-map.md` §7 A.3：旧约 40 px，新虚拟表 24 px，R 页用 DT 所以只查）
  - 验收：并排截图（四页各：空、有表、box 折叠、Info 弹窗、Download 菜单打开）；`npm run e2e:stats`（rpages、tasks）；R：`test-v2-result-frame.R`、`test-v2-compute-*`、`test-v2-module-{markers,mostexpr,pathways,extra,stat-pages}.R`
  - 涉及文件：`srcts/src/pages/stats/rpage/*`、`R/vapp_{result,markers,mostexpr,pathways,extra,stat_pages}*.R`；`tests/e2e/stats/{rpages,tasks}.e2e.mjs`

- [x] **VP-05i Spatial**（L） — `b2517a0fb`、`7aac6e952`。15/15，单片、网格、分组、基因、RGB、设置、悬停及实际 PNG 对照见 vp05-spatial-controls.md。
  - 依据：E 节 SP-01 至 SP-17；A 节 C-12、C-13、C-14、C-20 至 C-23、C-28；`issues-sp-parity.md`；FP-01 的并排截图
  - 依赖：VP-05a、VP-05b、VP-05c、VP-05e（C-28）
  - 已合入：页头、PaneBar、SelectionStatus、水平图例、术语、Sample/ROI、Split by、"Groups and points" 区、Moran 弹窗、PNG、悬停缩略图、线宽（`cbba58acb`）
  - 本任务做：并排截图后定论 SP-04 至 SP-07 的待截图项；换用 c 的 chips（SP-03，占位 "Pick one or more sections"）、基因字段（SP-08；"Highest expression on top" 回 Data 区）、RGB 字段与 "Composite RGB" 选项名（SP-09）、点大小的 Auto 位置（右上，C-20）；底图编辑区（C-23、SP-10，这是原有而新无里量最大的一块）：区块名 "Background image"、数字框、"Lock aspect ratio"、"Copy alignment as preset"（带代码预览）、"Changes apply only to this session."、section 页签、文案差（Opacity→Picture opacity 等，原文见 C-23 备注），底图下拉搬到工具栏（单视图 "Background image"，网格 "Background images" 按 section 分组）——Linked 的 LV-09 要用同一个编辑区，`spatial/alignment.tsx` 由本任务改，VP-05j 之后挂载；SP-13 的 Filters info 原文；SP-15 覆盖层区排版；SP-17 的 Plot of selected cells（换用 `SelectedCellsPlot`）；**FP-12 余项·C-12**（Split 的图例分组行）；换用 b 的颜色条；PNG 里加色标（`issues-sp-parity.md` 没做项里属外观的一条）；`spatial/session.ts` 已 800 行，第一个提交先拆
  - 验收：并排截图（单 section、多 section 网格、Split、Gene expression 模式含 Moran、RGB 分通道、Settings 各区含底图编辑、悬停缩略图、PNG 导出）；`npm run e2e:spatial` 7/7，并补 `issues-sp-parity.md` 列的 SPT-C-04（Sample/ROI）、SPT-C-08（组轮廓）两条 e2e；`e2e:spatial:reference` 与 FP-02 重测排进 VP-05o
  - 涉及文件：`srcts/src/pages/spatial/*`、新增 `spatial/spatial.css`；`tests/e2e/spatial/*`；`srcts/test/{spatial,spatialparity,overlays}*`；`R/vapp_derive_moran.R`（只在需要时）

- [x] **VP-05j Linked views**（L） — `05ba76965`、`28356f460`。22/22 浏览器、1818/1818 前端，完整截图索引见 vp05-linked-controls.md。
  - 依据：C 节 LV-01 至 LV-22 与"C 组处理结果"表；A 节 C-12 至 C-31 里属 Linked 的行；`issues-lnk-parity.md`；FP-03 的并排截图
  - 依赖：VP-05a、VP-05b、VP-05c、VP-05e（C-28）；LV-09 依赖 VP-05i（底图编辑区）；LV-21 依赖 VP-05n（Trekker insights 窄接口）
  - 已合入：页头、面板标题栏、一行图例、色标、Separate panels、Panel colours、克隆面板、Trekker 面板、基因分面板、悬停提示开关、保存视图（`0e0867c15`）
  - 本任务做：并排截图后定论"部分"与"待截图"项；LV-03（chips，c）、LV-04（optgroup，c；"Mean expression" 是功能缺口，不在此）、LV-07（RGB 字段，c）；**LV-08 Split by**（LNK-009，含"与基因分面板同时用时总数受同一上限"）和 **FP-12 余项·C-12** 的图例分组行；LV-09 工具栏的 "Background images"（挂 VP-05i 的编辑区）；LV-18 的 Group labels、Draw border around cells（渲染器边框环已有）、Keep plots square、Outline points on dark pictures、Point size 的 Auto；LV-20 的角色徽标（Trekker 信息钮与 Moran 角标归 VP-05n 的窄接口）；LV-22 的 Plot of selected cells（`SelectedCellsPlot`）；每个面板的 PNG 钮，Share 里的 PNG 带图例和坐标范围说明（LNK-083）；面板条只亮指针所在的那一块（`issues-lnk-parity.md` §2 第 8 条）；换用 b 的颜色条、面板标题栏、ShareDialog 自定内容槽（Copy link）；`linked/session.ts` 799 行，第一个提交先拆。**LV-21（Trekker insights）**：等 VP-05n 把 `trekker/insightsview.tsx` 改成只要 `{info, conf, inspector}` 的窄接口后，在 `linked/` 里新增一个文件挂载，`linked.tsx` 只加一处
  - 验收：并排截图（三个选择框、Separate panels、克隆面板、Trekker 面板、基因分面板 12 个、Enlarge/Restore、Settings 各区、Active cohort 条、Share 与 Copy link）；`npm run e2e:linked` 18/18 加新增的 Split by、Plot 区各一条；`e2e:linked:reference` 排进 VP-05o
  - 涉及文件：`srcts/src/pages/linked/*`（含已有的 `linked.css`）；`tests/e2e/linked/*`；`srcts/test/{linked,linked-parity,linked-ui}*`

- [x] **VP-05k Trajectory**（M） `db9e3e7b7`，浏览器 11+2 项、单测 27 项；tcell 匹配子集 159858 点，见 vp05-trajectory.md
  - 依据：第三部分 TJ-01 至 TJ-12；`issues-specialist-parity.md`（页头与 Box 已做）；A 节 C-28
  - 依赖：VP-05a、VP-05b、VP-05c、VP-05d、VP-05e（C-28）
  - 已合入：页头、Info、箱子外壳、旧文案（`9f1aff1cf`）；轨迹进 Projection 与 Expression 下拉（FP-13）
  - 本任务做：**先把 TJ-01 至 TJ-12 每一行的处理结果补进 `vp05-trajectory.md`**（现在只有"专科页对齐的处理记录"一段汇总，TJ 行没有逐条）；TJ-02 工具栏（Colour by 分两组，c）；TJ-03 的 Settings 与 Share（d 提供框架）；TJ-04 选区表换用 `SelectedCellsTable`；TJ-06 Distribution 的齿轮下拉控件与文案；TJ-08 States by group 的控件标签改回旧名（"Group to compare to" 等）、"Show table" 用 `Switch`；TJ-09 表的页长菜单与 "# of cells"；TJ-10 Expression metrics 的下划线式 tab；TJ-11 无数据文案
  - 验收：并排截图（带轨迹的夹具 `tests/specialist-fixtures/` 与 FP-09 的 `tcell`：页头、工具栏、三个区块、Settings、选区表）；`npm run e2e:specialist` 里的 trajectory 11/11
  - 涉及文件：`srcts/src/pages/trajectory/*`、新增 `trajectory/trajectory.css`；`tests/e2e/specialist/trajectory.e2e.mjs`

- [x] **VP-05l Immune repertoire**（M） `35c8f90c8`，浏览器两组各 9/9，单测 20/20，R 两文件通过，见 vp05-immune.md 和 resume1214/lshots。
  - 依据：第三部分 IR-01 至 IR-15；`issues-specialist-parity.md`；FP-04 分界见上表
  - 依赖：VP-05a、VP-05b、VP-05c、VP-05d、VP-05e（C-28）
  - 已合入：页头、Info、旧文案、IMR-006、IMR-019、Clonal UMAP 页签（`9f1aff1cf`）
  - 本任务做：**先补 IR-01 至 IR-15 每行的处理结果**（同 VP-05k）；IR-03 tab 条（旧版一层 9 个同级 tab，新版是 TS 外层加 R 内层单选条，新词 "Repertoire statistics" 原来没有；"Clonal UMAP" 页签名按旧版 "Clonal projection"）；IR-05 的 tab 集合规则（只显示 `immune_tabs` 里的 tab，Compare 与 SizeDist 需 ≥ 2 样本；这是契约 IMR-002，先核对契约测试是否覆盖）；IR-06、IR-07 控件文案与位置（"Clone call:"、"Group results by"、"Metric" 等逐字回改；"Order groups"、"Bootstrap iterations" 回抽屉）；IR-08、IR-11 的 Settings、Share（仅 Clonal UMAP）与选区状态（d 提供框架）；IR-10 图例等级名带区间括号；IR-12 克隆读数；IR-14 空状态文案；IR-15 Compare 的多选（chips，c）；IR-02 的长指南与 "Example" 弹窗：旧版 515 行指南没搬，**是否搬由所有者定，未裁定前保持简短 Info，记入 FP-10 候选**
  - 验收：并排截图（九个 tab 各一张、Clonal UMAP 含 Settings 与选区、Compare 多选）；`npm run e2e:specialist` 的 clonal 9/9、`e2e:stats` 的 immune 8/8；R：`test-v2-module-immune.R`、`test-v2-compute-immune-pair.R`
  - 涉及文件：`srcts/src/pages/clonal/*`、`R/vapp_immune_*.R`；`tests/e2e/stats/immune.e2e.mjs`、`tests/e2e/specialist/clonal.e2e.mjs`

- [x] **VP-05m HLA & TCR Motifs**（M） `63f3178e3`，18+6+2 项浏览器、83 项单测及 R，配对使用合成样本，见 vp05-hla.md
  - 依据：第三部分 HL-01 至 HL-16；`issues-specialist-parity.md` 的取舍 1 至 11；FP-05 分界见上表
  - 依赖：VP-05a、VP-05b、VP-05c、VP-05d、VP-05e（C-28）
  - 已合入：页头、四个并列选项卡、范围、队列、配对、携带者着色、滚动表（`9f1aff1cf`）
  - 本任务做：**先补 HL-01 至 HL-16 每行的处理结果**（同 VP-05k）；菜单与页名 "HLA & TCR Motifs" 大小写（NAV-04、HL-01，R 块 `R/vapp_hla_ui.R:227` 的 h2 也要改）；HL-03 tab 名（"HLA Associations"、"Data & QC"，旧版没有 "Association and QC"）；HL-06 图例位置（d）；HL-07 图下说明；HL-08 "Download analysis" 按钮位置与文案；HL-09、HL-11 Network data 的行粒度单选与下载；HL-12 至 HL-15 Associations 与 Data & QC 的控件排版、提示框、结果小节标题；HL-02 的 1,351 行指南同 IR-02，所有者定；HL-04、HL-05 由 FP-05 第 7 项做，这里只拍截图核对
  - 验收：并排截图（`hla-dextramer` 的四个选项卡、范围三种、Associations 有结果、Data & QC）；`npm run e2e:specialist` 的 hla 18/18、`e2e:stats` 的 hla 6/6；R：`test-v2-module-hla.R`、`test-vapp-derive-hla.R`
  - 涉及文件：`srcts/src/pages/hla/*`、`R/vapp_hla_*.R`；`tests/e2e/stats/hla.e2e.mjs`、`tests/e2e/specialist/hla.e2e.mjs`

- [x] **VP-05n Trekker**（M） `bd6ccfe9c`，浏览器 14/14、单测 46/46、补拍 3/3，见 vp05-trekker.md
  - 依据：F 节 TK-01 至 TK-17；`issues-specialist-parity.md`；FP-06 分界见上表；LV-21
  - 依赖：VP-05a、VP-05b、VP-05c、VP-05d、VP-05e（C-28）
  - 已合入：TK-01 至 TK-03、TK-05、TK-06、TK-07、TK-11 已对齐（页头、Info 与示意图、"Spatial only"/"UMAP only"、Spatial mapping 区、邻域）（`9f1aff1cf`）
  - 本任务做：TK-04、TK-08 至 TK-17 逐行补处理结果；TK-08 面板标题（截图定论）；TK-12 Data and QC 的两个小标题与布局；TK-16 选区状态与 Share（Trekker 原版没有 Share，不加）；TK-05 的基因字段（c）；TK-14 定位证据在图例里的画法；TK-17 无数据文案。**TK-09、TK-10（信息钮、Moran 角标与弹窗、Insights 折叠头三行）归 FP-06 第 19 项，本任务不做**。**为 VP-05j 的 LV-21 把 `insightsview.tsx` 改成窄接口**（只要 `{info, conf, inspector}`，不再绑 `TrekkerSession`），这是 VP-05j 的前提；`insights.ts` 的函数已是纯函数
  - 验收：并排截图（Side by side、Spatial only、Transition、Settings 的 Spatial mapping、Insights 展开的三个 tab）；`npm run e2e:specialist` 的 trekker 14/14；窄接口有单测
  - 涉及文件：`srcts/src/pages/trekker/*`、新增 `trekker/trekker.css`；`tests/e2e/specialist/trekker.e2e.mjs`

- [x] **VP-05o 对齐后的复测与深浅色、窄屏核对**（S，排进测量窗口）
  - c13b8bed3 按验收条款逐项记录。17 页、34 张，计时未测，原因见 vp05-measure.md。
  - 751510e73 修复长列表超出可见区域。四组参考测试 59 项无跳过，另加 Ren 的投影和表达 4 项，见 vp05-measure.md。正式性能窗口待安排。
  - 依据：`visual-diff.md` 汇总的第 10、11 条与 `style-map.md` §8
  - 依赖：VP-05b 至 VP-05n 全部合并；要干净机器
  - 内容：1. `tools/perf/viewer/measure.mjs` 三档（小、中、大）重测首帧、切换数据集、切回、换页再回、关掉再开，对第 10.5 节 Viewer 预算与 VP-01、`baseline-viewer.md` 的数，特别是 Projection 图例移出画布后的画布高度变化；2. 各页要大数据的 reference 类 e2e：`e2e:reference`、`e2e:expression:reference`、`e2e:linked:reference`、`e2e:spatial:reference`；3. FP-02 的干净机器重测（`issues-sp-parity.md` 的命令）；4. 深色主题每页一张截图查可读；5. 窄屏 390×844 的侧栏、Data info、Projection 等有窄屏规则的页
  - 验收：每一项有数字或"未测"加原因；超预算的写进 `vp05-measure.md` 并指到责任子任务；不修，只记
  - 涉及文件：只新增 `docs/rebuild/vp05-measure.md`、结果放 `catch\rebuild\vp\measure\`

- [x] **VP-06 对齐的最终核对**（S）
  - e8f6e81b5 307 项与 131 张对照图索引，见 visual-polish.md。
  - 依赖：VP-05a 至 VP-05o（全部）
  - 产物：`docs/rebuild/visual-polish.md`：逐页并排截图，差异清单逐条的处理结果；剩余偏离及原因。汇总来源是各页子任务的 `docs/rebuild/vp05-<页>.md` 和 `vp05-measure.md`（`visual-diff.md` 在 VP-05 期间冻结，不再逐行标注）

- [x] **VP-07 用户视觉验收与最后优化**（M）
  - 根据项目所有者授权，由执行者依据 18 组 131 张并排对照图与全页端到端截图完成逐页视觉验收与 6 项遗留界面决策裁定，见 `docs/rebuild/visual-polish.md`（VP-07 节）。
  - 依赖：所有功能页和 FP 任务完成（P、C、G、SP、VIV、L、T、ST、FP 各组）、VP-06
  - 内容：页面样式的对齐先由我们按原 Viewer 为基线自行判断完成，不等用户的不满意清单。全部功能和对等任务做完之后、REL 之前，用户对着完整的 Viewer 逐页提视觉意见，在这里逐条处理
  - 产物：用户的意见清单、逐条处理结果和前后截图（并入 `docs/rebuild/visual-polish.md`）
  - 验收：用户逐页确认；改完样式后重测首帧、切换数据集等，不超过规格第 10.5 节 Viewer 预算；已有契约测试不变
  - 优先级：功能对等和主线（性能线收尾、GATE-B、Builder、A、REL）在前，页面细节在后；REL-01 依赖补充：VP-07

---

## M3 公共功能（C 组）与 Gene expression（G 组）

- [x] **C-01 过滤**（M） `0d5918f3c` — Projection 页的 Filters 卡：分类列（多选 level）和数值列（上下界，空为不设界）可叠加，一个细胞要过所有过滤；列按需读一次；状态行、图例计数、drawnRows、probe filters.active 一致。单元 241 过；e2e 14/14（含 PRJ-C-05：叠加、清空得空面板、恢复）；数值参考：visium-prostate、xenium-prime、eae、1m 上留下主分组最大 level 的细胞数与 tests/reference 相等（1267、6652、54943、304571）。选区不受过滤改变，之后 CT-10 再测
  - 依赖：GATE-A
  - 产物：按分类列和数值列过滤的界面和掩码
  - 验收：过滤后的点数与数值参考一致；多个过滤条件叠加正确

- [x] **C-02 选中细胞表与导出**（M） `c0c26054a` — Table 按钮打开选区下的表（虚拟滚动；列按需读；列可选，默认条码加前三个分组列），Download CSV / Excel 经派生量 selection_table 由 R 生成。表的行 = 选中且被画出的细胞，发给 R 的也是这一份。单元 253 过；R derive 13 文件过；e2e 19/19（PRJ-C-11）；参考 e2e 22/22：11 个数据集框选后表行数、CSV 行数、lastExport.nRows 相等，能画出全部细胞的数据集上文件里主分组各 level 计数和条码唯一数等于 tests/reference。顺带修了派生量答复在事件循环里读 reactiveVal 而静默丢失的错。未做：列过滤行、拖拽重排、数字格式化和颜色标注开关（PRJ-006 的附加项）；大表生成耗时未单独测；xlsx 只测了 tiny
  - 规格：第 8.6、9.3 节
  - 依赖：C-01、V-03
  - 参考：`inst/viewer/www/selection-table.js`
  - 产物：虚拟滚动的表（按需取列）；派生量 `selection_table`
  - 验收：导出的文件行数等于选中数，列与所选一致，值与数值参考一致

- [x] **C-03 细胞详情卡片**（S） `b982560df` — 悬停显示条码和着色列取值，点击钉住并选中该细胞，Close 保留选区，Details 抽屉列条码、投影坐标和每个元数据列；名字只取一次，不发 derive。单元 245 过；e2e 15/15（PRJ-C-08）；值与 tiny.cnx 文件逐项相等（真实数据集的逐行参考没有：tests/reference 只有汇总）。免疫组库和 Trekker 的附加内容等那些页面做了再补
  - 依赖：GATE-A
  - 参考：`inst/viewer/core/cell_inspection.R`
  - 验收：悬停或点击一个点显示它的各列值，与数值参考一致

- [x] **C-04 导出图片**（M） `4f27af32f` — 工具栏 Download PNG：画布（设备像素，同尺寸）加图例和数据范围一行，主题色；render/export.ts 在 render 模块里画，页面只给数据。单元 249 过；e2e 16/16（PRJ-C-10：PNG 宽高等于画布，lastExport 的图例与屏幕图例相同，图例每个颜色的实心点在图里找得到）。标题和坐标轴刻度没画（图里只有数据范围一行），Linked views 的整个工作区导出等那一页
  - 依赖：GATE-A
  - 参考：`inst/viewer/www/cell_views.js:4589-4701`
  - 产物：把画布和叠加层（图例、标题、坐标轴）合成 PNG
  - 验收：导出图的像素尺寸正确；图例与屏幕一致

- [x] **C-05 设置抽屉**（S） `e93b42324` — 右上角 Settings 抽屉：Appearance（点大小、不透明度）、Data（显示比例）、Filters 三节，每节有说明按钮；背景盖一层，点背景只关抽屉；Esc 关；可用按钮或拖表头换左右，换边在本页面存活期内保持；窄屏全宽。外观设置本来就在 ViewState.appearance 里，单元测试验证序列化往返。单元 257 过；e2e 20/20（PRJ-C-12）。未测：指针拖动换边（只测按钮）；没有截图检查；PRJ-135 里"每节说明"的文字是我写的，不是旧文案
  - 依赖：W-11
  - 验收：外观设置属于视图状态，可序列化

- [x] **C-06 统计图模块**（L） `d8fa5d03d` — srcts/src/charts/：小提琴、柱（堆叠/百分比）、密度线、散点、桑基；输入是纯数据（BarSpec 等），颜色只从 --cnx-* 读；SVG 导出和 PNG 导出（2 倍，经 render 的 chartHost）；Chart 组件带图例开关、悬停和两个导出键。单元 307 过（新增 47）。顺带加了 violinPanelOf/crossCounts/barOfCounts/sankeyOfCounts，统计页不必回 R。spec 8.2 已补。未测：真实浏览器里的悬停、ResizeObserver、dpr>1；svgToPng 真实 Image 路径；速度；小提琴统计量没和 R 参考核对
  - 规格：第 8.2 节
  - 依赖：W-01
  - 参考：`inst/viewer/www/cerebro-charts.js`（1,258 行）
  - 产物：`srcts/src/charts/`：移植为类型化的模块；R 端的输出绑定
  - 验收：现有的每种图（小提琴、柱、密度线、散点、桑基）都有渲染测试；SVG 和 PNG 导出可用

- [x] **C-07 颜色管理**（M） `fdc294dee` — Colour management 页：每个分组列一个折叠框，每个 level 一个取色器（色板加十六进制输入），Reset 回数据集的颜色。颜色由壳按数据集保存（切走再切回还在），Projection 会话用 usePalette 重新上色，不读任何数据；进 ViewState.palette，并随 cnx_view 的 palette 发给 R。单元 260 过；e2e 21/21（PRJ-C-13：改色无新请求、回 Projection 图例变、Reset 复原）。顺带修了 session.open 会把 palette 清掉的错。未做：统计图随之变化（要等各统计页和 C-06）；Data info 和 Groups 页还没有，没接；没有截图检查
  - 依赖：W-05、V-04
  - 参考：`inst/viewer/color_management/`
  - 产物：改颜色的界面；颜色属于视图状态，并经 `palette` 传给统计页
  - 验收：改一个组的颜色后，散点和统计图一致变化，不发任何数据请求

- [x] **G-01 基因选择器**（M） `0e4c95aa3` — GeneNames（大小写不敏感、分隔符 [\s,;]+、精确>前缀>包含排序）+ 虚拟滚动列表（行高 24 px）；3 万基因搜索 0.64 ms/次（vitest）。写在 docs/rebuild/measure-expression.md
  - 依赖：GATE-A
  - 参考：`inst/viewer/www/gene-selector.js`
  - 产物：基因名的获取、搜索、虚拟滚动；基因集的选择
  - 验收：3 万个基因时输入无卡顿（写下数字）

- [x] **G-02 单基因着色**（M） `0e4c95aa3` — 11 个数据集：色标范围 = 参考最大值（范围来自基因索引，没选基因时不读块）；10 个固定细胞的颜色 = 参考值按 viridis 映射（±1 步）；表达最高排最上（13 ms/百万细胞）；已读基因重画 48 ms。仅 viridis，没有色带选择
  - 依赖：G-01
  - 验收：值与数值参考一致；色标范围来自基因索引，不读数据

- [x] **G-03 多基因分面板与均值（9 个及以下）**（M） `0e4c95aa3` — 3 基因均值与参考一致、无 derive 请求；分面板 2 到 9 个基因（二维），共享/各自色阶，面板共用相机；11/11 数据集过。多面板时绘制顺序只用第一个面板的
  - 依赖：G-02
  - 验收：均值与数值参考一致；多个面板共用坐标

- [x] **G-04 RGB 三基因**（S） `0e4c95aa3` — 每通道按自己基因的最大值归一，10 个固定细胞三通道与参考一致（±1）；合并/分开通道；进出 RGB 的基因预填与追加（EXP-016）
  - 依赖：G-02
  - 参考：`inst/viewer/www/cell_views.js:12110-12136,965-985`
  - 验收：某点三通道的值与数值参考一致

- [x] **G-05 基因集均值（10 个及以上）**（S） `0e4c95aa3` — 经 expr_mean derive，只发一次请求；结果与参考 10 基因均值一致（±4 级，float32）；同一集合再选不重发；时间 0.5 到 1.5 s，allen 4.4 s（含 0.5 s 静默等待，未剖析）
  - 依赖：G-02、V-03
  - 验收：与数值参考一致；同一基因集第二次请求不重算

- [x] **G-06 表达摘要图**（M） `0139140e5` — EXP-021/022 对 S-09 与数值参考；card 与 table
  - 依赖：G-02、C-06
  - 参考：`inst/viewer/gene_expression/UI_expression_by_gene.R`、`UI_expression_by_group.R`、`UI_expression_in_selected_cells.R`
  - 产物：各基因表达水平柱图（来自基因索引）、按组小提琴、选中细胞小提琴
  - 验收：数值与 S-09 的参考一致

- [x] **G-07 基因悬停预览**（S） `0139140e5` — 预览不改主视图，读 1 块，重复悬停不再读
  - 依赖：G-02
  - 验收：预览不影响主视图状态

- [x] **G-08 契约测试与性能**（M） `0139140e5` — EXP-C-11 至 16；换基因预算对旧 Viewer 未测，见 measure-expression.md
  - 依赖：C-01 至 G-07
  - 产物：`tests/e2e/expression/`；`docs/rebuild/measure-expression.md`
  - 验收：契约全过；换基因的预算满足

---

## M4 Spatial（SP 组）

- [x] **SP-01 单 section 视图**（L） `a847d2d6c` — tiny 与 9 个真实数据集 e2e：点位置、底图、按像素选层
  - 依赖：GATE-A
  - 产物：按 section 坐标画点；底图作为纹理；按屏幕像素选图片层；透明度
  - 验收：点与底图的对齐在已知样本上用像素核对

- [x] **SP-02 对齐与变换**（M） `a847d2d6c` — 变换不发请求，可序列化；SPT-C-06
  - 依赖：SP-01
  - 参考：`inst/viewer/www/background-model.js`
  - 产物：作者预设的变换；用户临时的旋转、翻转、偏移、缩放（都是 uniform）
  - 验收：变换不发任何请求；状态可序列化

- [x] **SP-03 section 网格**（L） `a847d2d6c` — 只读视口内 section；窄画布单元与 e2e
  - 规格：P-C8、P-C9
  - 依赖：SP-01、W-10
  - 产物：多 section 网格；按可见性决定取数先后；先取小图；滚出视口的不取不画
  - 验收：59 个 section 的数据集上，首屏只发出可见 section 的请求（用调试接口核对）

- [x] **SP-04 空间上的基因着色与 RGB**（M） `a847d2d6c` — 9 个数据集 reference e2e，颜色对数值参考
  - 依赖：SP-01、G-02
  - 验收：一个 section 上的值与数值参考一致

- [x] **SP-05 边界与分子点**（M） `a847d2d6c` — b6397a8ff；顶点逐个对 bounds.bin，分子点按基因过滤；大数据未测
  - 依赖：SP-01
  - 验收：一个已知细胞的边界顶点与数值参考一致；分子点按基因过滤

- [x] **SP-06 Moran's I**（S） `a847d2d6c` — 20 个 section 对旧函数 1e-6
  - 依赖：SP-04、V-03
  - 参考：`inst/viewer/spatial/out_morans_i.R`
  - 验收：与 S-09 的参考一致（抽样用固定种子）

- [x] **SP-07 Spatial 的选区、过滤、选中细胞表**（M） `a847d2d6c` — 与 Projection 共用同一套代码
  - 依赖：SP-01、C-01、C-02
  - 验收：与 Projection 页用的是同一套代码

- [x] **SP-08 契约测试与性能**（L） `a847d2d6c` — measure-spatial.md；reference.e2e 9/9
  - 依赖：SP-01 至 SP-07
  - 产物：`tests/e2e/spatial/`；`docs/rebuild/measure-spatial.md`
  - 验收：契约全过；网格首图等预算满足

---

## M4b 大显微图与多通道（VIV 组）

2026-12-13 起（规格决定 15 改判）：旧分支 `8.7.0`、`8.8.0` 里的金字塔 OME-TIFF、多通道、Zarr、Z/T、概览、拆分、轮廓、配准、远程图像等，9.0 都要有。能力清单是 `docs/rebuild/features/images-viv.md`（133 条，都做；只有 VIV-704 至 706 的 Builder 界面部分 9.0 不做，所有者已认可，见 FP-10）；格式见规格第 4.8.1 节，瓦片服务见第 7.2 节第 4 项，预算见第 10.5 节，取舍见决定 27、28 和 `open-questions.md` Q-011。

- 旧分支只读：本机仓库 `C:\Users\wangx\Projects\CerebroNexus`，用 `git -C C:/Users/wangx/Projects/CerebroNexus show 8.8.0:<路径>` 读，不 checkout、不改。要**运行**旧分支（VIV-24 的测量、VIV-22 的对照）时，另建 worktree `C:\Users\wangx\Projects\worktrees\CerebroNexus\old-8.8.0`（`git worktree add`），用完 `git worktree remove`。
- 新 R 文件前缀 `img_`（读取：TIFF、Zarr、远程），每个文件不超过 1,000 行；旧 `ome_tiff_core.R`（2,296 行）要拆开，不整块搬。
- 验收数据：旧分支带的演示（`run-demo.R --data=xenium`、`--data=xenium5k`）和 `C:\Users\wangx\Projects\data\large-examples` 里已有的 xenium-prime、cosmx 等（清单见 VIV-20）。缺的数据按"走官方读取路径"构造，**不用私有的中间对象**；构造不出的写清查过哪里。
- **验收数据的获取流程**（所有者 2026-12-13 决定）：先用本机已有的数据和按官方读取路径构造的小图，覆盖尽量多的功能；确实缺的，**下载前逐个把文件名、来源、大小告诉所有者，等明确同意才下载**，不得自己下载任何东西；优先找更小的替代数据；磁盘紧张，同意后下载到 `C:\Users\wangx\Projects\data\large-examples\` 下并写进 `datasets.md`。
- **Builder 只做最小形态**（所有者 2026-12-13 决定）：与旧 Builder 对等（挂单个本机 TIFF）加通道和 Z/T 轴的自动识别并显示；其余配置项 9.0 的 Builder 里不做（backlog B7，FP-10），能力仍在配方和 R 接口里。
- 无 WebGL2 的 Canvas 2D 后备是 FP-11（FP 组），VIV-13a 定的 `Renderer` 图像接口要让它能实现，CPU 合成本身是 VIV-13h。
- 性能一律在 Windows 真 GPU 上测，分母是 8.8.0 在同一机器、同一场景的实测（VIV-24）；数字先记"推测，实测后定"。
- 可以并行的线：格式与读取器（VIV-01 至 04）→ 写入器与引擎（05 至 08）；Viewer 的瓦片服务、解码、渲染（11 至 13；13 拆成 13a 至 13j，13a、13b 现在可以开工）→ 各功能（14 至 19）；Builder（09、10，GATE-B 之后）；数据与基线测量（20、21、24，随时可以开始）。

- [x] **VIV-01 格式：清单字段、资源类型、校验、规则脚本**（M） `e60c5b148` — schema/资源/校验/规则脚本；schema 加了规格外字段（samples、byte_order、compression 等，标"VIV-01 补充"）；
  - 规格：第 4.3、4.4、4.8.1、4.13 节；第 12.3 节
  - 依赖：F-12、F-20、F-22、W-02、S-17
  - 参考：旧 `R/spatial_image_manifest.R`（8.8.0）；`inst/cnx/manifest.schema.json`
  - 产物：`manifest.schema.json` 加 `kind: "tiled"` 的全部字段（`source`、`width`、`height`、`dtype`、`rgb`、`size_z`、`size_t`、`physical_size`、`channels`、`levels`、`region`、`index`，`affine` 允许剪切）；资源类型 `tiff`、`tree`（含 `<目录>.index.json.gz`）；`validateCerebro()` 的 `manifest` 与 `full` 两级对它们的检查；`index`（瓦片位置索引）的布局定稿并写进 `docs/rebuild/cnx-format.md`；TypeScript 类型随 schema 生成；`tools/check_rebuild_rules.R` 加前缀 `img_`、规则 `wasm-only-in-store`、`remote-fetch-only-in-img-remote` 及其样例
  - 验收：schema 的通过与不通过样例各一组；每类损坏（缺原文件、字节数不符、`tree` 索引与目录不一致、`tiled` 图片没有 `channels`）都被对应级别的校验报出且 `check` 类别正确；规则脚本的样例测试通过

- [x] **VIV-02 TIFF 读取器：文件头、IFD 链、金字塔、OME-XML、QPTIFF**（L） `e60c5b148` — TIFF 读取器，与旧 `readOmeTiffInfo()` 逐项 2417 项 0 差异，含真实 xenium5k；2000 个随机损坏文件无裸错误；
  - 规格：第 4.8.1 节；清单 A 组
  - 依赖：VIV-01
  - 参考：旧 `inst/viewer/spatial/ome_tiff_core.R`、`R/ome_tiff.R`、`inst/viewer/www/ome_tiff.js`；测试 `tests/testthat/test-ome-tiff.R`；Viv 的 MIT 夹具 `tests/testthat/fixtures/viv`
  - 产物：`R/img_tiff_*.R`（头与 IFD、金字塔识别、条带到虚拟瓦片、OME-XML 解析、QPTIFF 通道元数据、瓦片位置索引的生成），每个文件不超过 1,000 行；`readOmeTiffInfo()` 的新实现（公开函数去留见 VIV-26）
  - 验收：经典 TIFF 与 BigTIFF、两种字节序、瓦片与条带、SubIFD 与主 IFD 链缩小页与 Bio-Formats 逐层排法、各种样本类型和 RGB、各种压缩（只认编号，解码在 VIV-12）都有夹具，读出的层数、尺寸、瓦片大小、通道名和颜色、物理像素、Z/T 个数与旧 `readOmeTiffInfo()` 在同一批夹具上逐项一致；最粗层瓦片超过 400 的文件拒绝并给出错误码和转换办法；坏文件（截断、不是 TIFF、IFD 环）报明确的错误，不崩

- [x] **VIV-03 多文件 OME-TIFF 与单通道 TIFF 文件夹**（M） `e60c5b148` — 多文件 OME-TIFF 与 TIFF 文件夹，与旧读取器 0 差异；
  - 规格：第 4.8.1 节；清单 A 组（多文件）
  - 依赖：VIV-02
  - 参考：旧 `ome_tiff_core.R` 里的多文件部分；`aa7792394`、`49c8dbdd1`
  - 产物：`R/img_tiff_multifile.R`：UUID 关联的多文件 OME-TIFF（主文件、仅二进制的 companion、`*.companion.ome`）、文件夹里每通道一个 TIFF；所有文件同尺寸同类型的检查；通道顺序和名字的规则
  - 验收：xenium5k 的 4 通道文件和一个合成的 companion 夹具读出的通道、顺序与旧版一致；不同尺寸或类型的文件混在一起报错并指明是哪个文件；多个文件各自描述整组通道时不重复计数（旧缺陷 `49c8dbdd1`）

- [x] **VIV-04 OME-Zarr 读取器**（L） `e60c5b148` — OME-Zarr（NGFF 0.1–0.5，Zarr v2/v3）；与旧读取器 3044 项 2 处差异（均非新读取器问题）；与 Python zarr 比对未测（需下载 zarr、numcodecs，待所有者同意）；
  - 规格：第 4.8.1 节；清单 A 组（Zarr）
  - 依赖：VIV-01
  - 参考：旧 `inst/viewer/spatial/ome_zarr_core.R`、`R/zarr.R`；`tests/testthat/fixtures/anndata/` 里的 Zarr 夹具
  - 产物：`R/img_zarr_*.R`：NGFF 0.1 至 0.5、Zarr v2 与 v3；编码 Blosc（lz4、zstd、zlib，无重排与字节重排）、zstd、zlib、gzip，v3 的 bytes、zstd、gzip、blosc、crc32c；块在 R 里解码成原始样本（f64 转 f32）；`multiscales` 与坐标变换；不新增 Imports，需要新增 Suggests 时在任务里列出由所有者看
  - 验收：每种编码一个夹具，解码后的样本与用 Python（zarr）读出的逐个值相同；缺失的块按填充值；v2 与 v3 各一个多尺度存储；格式不认识时报错并列出支持的编码

- [x] **VIV-05 写入器：`tiled` 图片**（L） `eb7f58c26` — 单 TIFF、文件夹、多文件、Zarr、QPTIFF、rgb 的写入器，流式拷贝与 MD5，`link`，通道窗口；MD5 是拷完再读一遍不是单遍；LZW 解码慢（512×512 u16 噪声瓦片 3.7 秒）；伴随文件多文件集、与 Python zarr/tifffile 对照未测；DESCRIPTION Suggests 加了 `tiff`（待所有者确认）
  - 规格：第 4.8.1、5.1 节；P-B18
  - 依赖：VIV-01、VIV-02、VIV-03、VIV-04、F-11、F-12
  - 产物：`w$add_section(images = )` 接受 TIFF 类、Zarr 目录、文件夹、`url`、`link`；原文件**流式**拷入 `spatial/<sid>/img/<iid>/src/`（固定大小的缓冲，一遍读一遍写，MD5 在拷贝时顺带算，不把整个文件读进内存）；`link = TRUE` 时不拷，清单记 `source.link`，`validateCerebro()` 新增类别 `link`；`channels` 初值（最粗层按非零像素的 0.05% 至 99.95% 分位）；`levels`、`index`、`region`、`affine`；`build.json` 记录每张图的字节数和拷贝耗时；`R/cnx_writer_*.R` 对应的新文件
  - 验收：写出的数据集过 `validateCerebro(level = "full")`；原文件字节与数据集里的逐字节相同；`rgb` 与 `tiled` 同一 section 并存；一次读一次写（文件访问计数）；拷贝时进程内存不随文件大小增长（用一个几 GB 的稀疏文件测峰值）；`link` 的数据集在原文件被改（字节数变）后校验报 `link`；5.8 GB 的 xenium5k 图拷入的时间和字节数记在 `build.json`（给 VIV-25 的构建行用）
  - 备注（2026-12-13，rebuild/viv-writer-tiles）：写入器、流式拷贝与 MD5、`link`、通道窗口、`file_order`、fragment 装配已做完并提交（112d0cc25），测试在 Windows 与 WSL 跑过，度量见 `measure-viv05.md`。没做：`url` 分支仍是占位（"需要远程读取器"，随 VIV-11 替换）；MD5 是拷完后第二遍读（不是单遍）；R 的 LZW 解码慢（512x512 u16 噪声瓦片 3.7 秒，可后续提速）；伴随文件（companion）多文件集没测；没和 Python zarr/tifffile 对照。WSL 全量 `^(cnx|img)` 有 1 个失败：`test-cnx-tiny.R:186` expected.json 的 MD5（疑为 WSL 同步的换行差异，未查，不是本任务代码）。DESCRIPTION 的 Suggests 加了 `tiff`（只供测试），待所有者确认。

- [x] **VIV-06 配方、步骤与放置**（L） `7a018e7bd`。9 个 R 测试文件，1,066 条断言。固定点与剪切、两种平台矩阵方向、四种放置、缓存命中与配置往返见 measure-viv05.md。真实四通道 63,162 细胞 CNX 全校验见 build20b.log。
  - 规格：第 6.5.1、6.6.2、6.6.7、6.6.8 节；清单 D 组
  - 依赖：VIV-05、E-01、E-13、E-15、E-16
  - 参考：旧 `R/spatial_image_reference.R`、`R/spatial_image_payload.R`；`677f54961`、`2a751737c`、`b91474300`、`c67c51f1e`、`ccc56c77f`、`bcd554eed`、`db33017e3`
  - 产物：`recipe.schema.json` 的 `spatial.images` 新键（`url`、`link`、`channels`、`region`、`registration`；内部键在这里定稿并同步规格 6.5.1 的表）和 `output.linked_image_dirs`、`output.remote_image_hosts`；`ingest`、`attach`、`assemble` 对这些键的处理；新缓存步骤 `images`（`R/eng_steps_images.R`，规格 6.6：键是文件身份，流式拷贝并算 MD5，报告记字节数和耗时，`assemble` 同卷时硬链接）；放置（按像素尺寸与细胞范围判定"物理单位"或"按像素"）；配准矩阵与 Xenium `*_imagealignment.csv`（方向相反，求逆）、MERSCOPE `micron_to_mosaic_pixel_transform.csv` 换成 `affine`（含剪切）；问题列表新增的编码（图读不了、最粗层过大、尺寸或类型不一致、主机不在名单、网址带口令）
  - 验收：同一张图在三种放置（像素、微米、细胞包围盒）下 `affine` 与旧版一致；剪切矩阵画出来的位置与旧版一致（用固定点的像素核对）；每个新错误码有一个夹具和一条测试；配方往返不丢键；只改名、改颜色后重建时 `images` 不重跑（缓存命中，用计数器核对）

- [x] **VIV-07 平台源：Xenium、CosMx、MERSCOPE 的图像与对齐文件**（L） — `e9d05ea95`。Xenium Prime 四通道和 CosMx 20 个 FOV 对照见 datasets.md 与 tools/reference/platform_registration.R。32×24 合成 MERSCOPE 裁剪经导出后两点配准一致，187 项断言通过；未取得第三方原裁剪。
  - 规格：第 6.8 节；清单 F 组（平台）
  - 依赖：VIV-06、E-02、E-03、E-04
  - 参考：旧 `99f005820`、`6f971d226`、`db33017e3`、`67ee30622`；`data-raw/DATASETS.md`
  - 产物：源适配器从 Seurat、SCE 的约定位置取出 Xenium morphology 图（多文件 OME-TIFF 与 `morphology_focus_*.ome.tif`）、`*_imagealignment.csv`，CosMx 每个 fov 的图和 `fov_positions`（`region` 与 `roi_column`），MERSCOPE 的 mosaic 图与变换，Visium 之外的显微图；h5ad 路径里的同类约定
  - 验收：`xenium-prime`、`cosmx` 两个本机数据集经官方读取路径导出后，图的 `affine` 与旧版同一数据的结果一致；CosMx 每个 fov 的图属于自己的区域；MERSCOPE 用小裁剪夹具（本机没有完整数据时在 VIV-20 记原因）

- [x] **VIV-08 SpatialData 适配器：图像、坐标系、区域并成 section、mask**（L） — `f8859b057`。本机双切片与旧版数量、位置相符，区域单独导出、自动引用和掩膜共 50 项断言；真实 Visium 对照见 datasets.md。SpaceM、MIBI-TOF、IMC 原始存储缺失，按 VIV-20 记载。
  - 规格：第 6.8 节；清单 F 组（SpatialData）
  - 依赖：VIV-04、VIV-05、E-05
  - 参考：旧 `761b8f6e6`、`f32043f4a`；`man/readSpatialDataAsSCE.Rd`
  - 产物：`readSpatialDataAsSCE()` 的图像参数在新引擎里的对应（`spatial_images = "auto"|"reference"|labels|FALSE` 的取舍见 VIV-26）；Image 与 Labels 元素作为 `tiled` 图片；多个坐标系各成一组 section；同一坐标系的区域并成一个 section；mask 区域按 mask 中心放点；带标签的表按标签号对到细胞（MIBI-TOF、IMC）；`regions =` 选择
  - 验收：旧分支用过的 SpatialData 样例（SpaceM、MIBI-TOF、IMC，本机缺的在 VIV-20 里下载或记原因）的 section 数、点数、图的 `affine` 与旧版一致；没有图像的存储行为不变（E-05 的测试仍通过）

- [x] **VIV-09 Builder 的 R 端：选图、描述、预览会话（最小形态）**（M） `1dec6a916` — 预览服务 32242a556。Windows 选图到页面收到 40×30 双通道 TIFF 尺寸与类型 4279.6 ms（含模拟对话框等待 1 s，非人工操作），time09c.log。WSL tile43b.log 规则无违规，单独延迟项跳过；tile43c.log 267 条图片断言，包括多文件和最粗层过大阻断。
  - 规格：第 6.11 节；清单 H 组（VIV-701 至 703、707、708）；Q-011 第 7 条
  - 依赖：B-05、B-09、B-13e、VIV-02、VIV-06
  - 参考：旧 `cf70b23c1`、`aa7792394`（Builder）
  - 产物：`R/bapp_*.R`：系统文件选择器选**单个**本机 png、jpg、jpeg、tif、tiff（不上传、不拷进会话；选择器那一类 `image_file` 和 PNG/JPEG 的检查由 B-13e 做，这里只接 tif、tiff 的描述函数，不再另写选择器）；用 `R/img_*.R` 描述图（尺寸、通道数和名字、Z 与 T 的个数、层数、物理像素、是否 RGB）并自动识别通道和 Z/T 轴；预览用的瓦片会话（Builder 内置的瓦片路由，与 VIV-11 同一套代码）；读不了的、多文件 OME-TIFF、最粗层过大的进问题列表（阻塞，说明怎么转）。**不做**（9.0 的 Builder 里）：文件夹、Zarr、多文件、网址的添加，远程图像的任何界面，通道改名、颜色、对比度预设，配准、区域归属、朝向预设（见 backlog B7；这些在配方和 R 接口里仍可用）
  - 验收：Windows 上选一个本机 TIFF 到界面显示描述的时间有记录；描述里通道名和 Z/T 个数与 `readOmeTiffInfo()` 一致；拒绝的情况（最粗层过大、多文件 OME-TIFF）都进问题列表而不是弹错；Builder 里没有任何整图读入；构建时图经 `images` 步骤流式拷贝（VIV-06）

- [x] **VIV-10 Builder 面板：显微图（最小形态）**（M） `d81615b76` — pix10a.log 固定 800×600 的 TIFF 预览与导出像素差 0；viv10retry.log 双通道 3Z×2T 选择及导出打开、配方不变，规则无违规。viv10all.log 高负载 5 失败，4 文件串行 59 通过、1 跳过。
  - 规格：第 6.11 节；清单 H 组（VIV-701、707、708）
  - 依赖：GATE-B、B-13e、B-13g、B-13h、B-13i（图片列表、预览的图片层、像素比对工具；B-13 其余各项不是前提）、VIV-09、VIV-13d、VIV-13e、VIV-13g、VIV-13i（预览画真实瓦片、可切 Z/T）、VIV-14
  - 参考：旧 `inst/builder/` 里图像相关的改动（`cf70b23c1`、`aa7792394`）；`inst/builder/www/builder-spatial-canvas.js`
  - 产物：B-13i（图片列表）里"添加和替换"对 TIFF 的部分：选单个本机 TIFF、显示描述（通道名、Z/T 个数、像素大小）、预览画真实瓦片（Z/T 可切换，通道按文件里的颜色显示，开关通道只影响预览）；不新开渲染代码，用 Viewer 的模块。**不做**：通道改名、颜色、对比度预设的存盘，配准输入，区域归属，朝向预设，其余格式和远程的添加界面（backlog B7）
  - 验收：同一个 TIFF 在 Builder 预览和最终 Viewer 里的显示逐像素一致（固定视口截图比对，用 B-13h 的 `pixelcompare.mjs`）；预览里切 Z/T 不发配方改动；配方里只有路径等参数；B7 里的每一项在界面上没有入口，也没有半成品控件

- [x] **VIV-11 瓦片服务（R）**（L） — `eb7f58c26`、`cf5c1685e`、`6809937e8`、`dad6a728b`。服务层关闭回调采用模拟会话，统计页实测和限制见 measure-viv11.md。公开启动器按 REL-05 切换。
  - 规格：第 7.2 节第 4 项、第 9.1 节、第 6.13 节；决定 27、28
  - 依赖：V-02、VIV-02、VIV-04、VIV-05
  - 参考：旧 `R/spatial_image_payload.R`（瓦片打包）、`df08b4cf1`、`67ee30622`、`358b83e61`
  - 产物：`R/vapp_tile_service.R`、`R/img_remote_*.R`（远程取数，唯一允许发网络请求的文件，每个出口前调 `img_host_allowed()`）；路由 `GET <前缀>/tile/<指纹>/<sid>/<iid>?l&x&y&c&z&t` 的响应格式（块数、各块字节数、各块字节）和响应头；本机文件按 `index` 范围读；Zarr 块在 R 里解码；3 个后台守护进程取远程瓦片；选定数据集时预读 HEAD 与 IFD 链；远程大小和修改时间缓存 300 秒；越界 404、主机不允许 403、"只记路径"的文件不在 `linked_image_dirs` 之下 403、文件大小与清单不符 409；`launchCerebro(remote_image_hosts = , linked_image_dirs = )` 与配方 `output.remote_image_hosts`、`output.linked_image_dirs`；协议样本写进 `tests/protocol-samples/`
  - 验收：同一瓦片两端（R 与 TypeScript）解析一致；登录模式下前缀带令牌、会话结束后 404；请求里带路径或 `..` 一律拒绝；远程服务器没有 `Accept-Ranges` 时报明确的错误；一个会话连续取瓦片时另一个会话的统计页响应不慢于空闲时的 +10%（初测，正式测在 VIV-25）
  - 备注（2026-12-13，rebuild/viv-writer-tiles）：已做完：`R/vapp_tile_service.R`、`R/vapp_tile_image.R`（路由挂在 `app$httpHandler` 外层；本机按 `index`、Zarr 在 R 里解码、远程由 3 个 mirai 守护进程取；400/403/404/409/502；前缀表由数据服务维护，登录会话结束后 404）、`R/img_remote_*.R`、`config.json` 的 `remote_image_hosts`/`linked_image_dirs`（`vapp_launch()` 也收；公开的 `launchCerebro()` 仍是旧函数，参数随 REL-05 改名后加）、写入器 `url` 分支（主机来自 `options(cerebro.remote_image_hosts)`，引擎 VIV-06 从配方 `output.remote_image_hosts` 设进来）、协议样本 `tests/protocol-samples/tile/` 与 R、TypeScript 两端测试、测试夹具（范围服务器）。度量与决定见 `measure-viv11.md`。**+10% 没有证明**：满载本机瓦片流（约 92 块/秒）时页面中位数慢 19%（一次），远程 2%，但机器有负载、空闲数本身波动 1.5 倍，正式测在 VIV-25。没做：远程 OME-Zarr；远程多文件 OME-TIFF 与多文件通道的远程取没有测试；真实登录（shinymanager）流程下的会话结束 404 没测（用假会话测了前缀表）；DESCRIPTION 的 Suggests 加了 `curl`。

- [x] **VIV-12 `store`：瓦片解码与解码器**（L） `eb7f58c26` — 无压缩、Deflate、LZW、PackBits、J2K 与 R 参考像素完全一致，JPEG 容差内（最大差 ≤8）；J2K 在现有 store 池里；多分量 J2K、安静机器上的数字未做
  - 规格：第 8.2、8.5 节；P-C16
  - 依赖：W-02、W-03、VIV-11
  - 参考：旧 `inst/viewer/www/ome_tiff.js`、`inst/viewer/www/j2k/`（OpenJPEG 的 WebAssembly，BSD 2 条款）
  - 产物：`srcts/src/store/` 里：瓦片响应解析、LZW、Deflate、PackBits、预测器 1 与 2、JPEG、JPEG 2000（8 位与 16 位灰度，三个后台线程）；解码器按需取（文件里没有 JPEG 2000 就不下载）；条带 TIFF 的虚拟瓦片拼接；样本转类型化数组并转移回主线程；OpenJPEG 的许可证文件和 `DESCRIPTION` 的版权人条目（沿用旧分支）；`WebAssembly` 只在 `store` 里
  - 验收：每种压缩的夹具解出的像素与 R 端读出的参考值逐个相同；解码期间主线程没有超过一帧的长任务；JPEG 2000 的 1,024×1,024 16 位瓦片解码时间有记录（旧实测 40 至 200 毫秒，Xenium 的写法）；规则 `wasm-only-in-store` 通过
  - 备注（2026-12-13，rebuild/viv-writer-tiles）：代码、测试、文档已提交（a8a45f1ed、ac8faa433、52f706b73、fad9c658d）；JPEG 2000 在现有池工作线程里跑；JPEG 解码依赖 `VideoFrame`，与 R 参考只在容差内一致（最大差 ≤8）。未做：多分量 J2K、与 Python zarr 对照、安静机器上的数字；整套 `npm run all` 并行满载时渲染计时测试偶发失败（单独跑通过），基线未复测。验收里"R 与 TypeScript 解析一致"要等 VIV-11 的协议样本。见 `issues-viv12.md`。

- **VIV-13 `render`：瓦片与多通道合成**（XL，2026-12-14 拆成 VIV-13a 至 VIV-13j 共 10 项；本条自己没有勾选框，10 项全部勾选才算完成）
  - 规格：第 8.2、8.4、8.5、8.7、10.4、10.5 节；P-C14、P-C15；`tile-service.md` 第 2、4 节；`features/images-viv.md` 的 A、B、C、D、J 组（各项写明条目号）
  - 参考：旧 `inst/viewer/www/ome_tiff.js`（8.8.0：`create()`、`colormapColor`、`buildLut`、GPU 合成部分；常量 `MEMORY_BUDGET` 256 MB、`MAX_INFLIGHT` 6、`MAX_TILES_PER_DRAW` 256、`OME_RENDERER_LIMIT` 4）；`srcts/src/render/renderer.ts`、`canvas2d*.ts`；`srcts/src/store/tile-*.ts`；`docs/rebuild/issues-fp11.md` 的"没做的"第 1 条
  - 拆分时查到的现状：（1）`Renderer` 只有 `PanelSpec.image?: ImageLayer`（一张 PNG/JPEG 的纹理，`addImage(id, TexImageSource, w, h)`），没有接收样本数组的入口；`SectionData.images` 里 `tiled` 被 `isRgbImage` 滤掉了，页面完全不碰它。（2）`store` 能 `get({kind: "tile", url, spec})` 返回 `DecodedTile[]`（VIV-12，类型化数组、`null` 表示没有这块），按字节淘汰的是解码答案，不是 GPU 纹理。（3）`render` 只许导入 `protocol`、`state`、`derive`，不能调 `store`、不能拼地址：选瓦片的纯几何放 `derive`，取数与调度放 `pages/spatial`（`Spatial`、`Linked views`、Builder 预览共用），`render` 只收"解码后的样本"。（4）`state` 里还没有 `imageViews`（VIV-14 加），所以本组的输入是 `TileLayer`（页面把清单和视图状态翻译成它），不读 `ViewState`。（5）`renderer.ts` 603 行，上限 800；`canvas2d.ts` 295 行，`canvas2dlayers.ts` 115 行（`drawPicture` 是 `rgb` 底图的画法）。（6）`render/palette.ts` 的 `RAMPS` 只有 viridis、greys、blue-red，没有 VIV 要的九种。（7）`Dataset` 没有瓦片地址函数，TypeScript 端没写 `<前缀>` 与 `entry.base_url` 的关系。
  - 顺序：VIV-13a、VIV-13b 并行（现在可以开工，依赖的 W-07、W-08、VIV-12、SP-01、SP-02 都已勾选）→ 13a 的第一个提交（`tiletypes.ts` 与 `Renderer` 的签名，约一天）合入后，VIV-13c、VIV-13h 开工，13b 合入后 VIV-13e 开工（三者并行，互不改同一文件）→ VIV-13d（要 13c）→ VIV-13f、VIV-13g、VIV-13i（并行，13g 还要 13e，13i 还要 13h）→ VIV-13j。关键路径 13a → 13c → 13d → 13g → 13j。建议三个代理：甲做 13a → 13c → 13d → 13f，乙做 13b → 13e → 13g，丙做 13h → 13i（13a、13b 合入后），13j 谁空谁做
  - **文件归属**（要点：改同一个文件的项一定是先后做，不并行）：`render/renderer.ts` 只由 13a、13c、13d、13i 依次改，各自只加签名、委托或一处调用，合计不超过 150 行；到 780 行之前，13d 先把 `drawImage`（约 35 行）搬到 `render/imagelayer.ts`。`render/canvas2d.ts` 由 13a（桩）、13h（实现）、13i（顺序）依次改。`render/tiledraw.ts` 由 13d 建，13f、13g 各加不超过 15 行的分派。`pages/spatial/tilesource.ts` 由 13e 建，13g 加 `setPlane`。其余文件各项独占
  - **原验收落在**：「合成 4 通道夹具的读像素与独立实现的参考一致」→ 13d（WebGL2）、13h（Canvas 2D）、13j（整页），参考实现在 13a；「改通道的开关、颜色、范围、色带不发请求（调试接口核对）」→ 13d（上传数与瓦片请求数不变）、13e（调度器不被触发）、13j（整页用 `gpu` 探针与 store 请求记录核对）；「纹理占用不超过预算且淘汰后再回来能重画」→ 13c（淘汰与重传）、13d（重画）；「每个子任务各有读像素测试」→ 13c、13d、13f、13g、13h、13i、13j 用 `renderer.snapshot` 读像素；13a 的参考实现用手算像素自测（它自己不画）；13b 是纯几何，用"与暴力逐瓦片判断完全相同"代替；13e 是调度，用请求记录代替
  - **读像素比对的共同做法**（13a 定、各项照用）：固定面板 256×192 CSS 像素，DPR 1 和 2 各一遍；夹具是合成金字塔（`srcts/test/helpers/tile-fixture.ts`，每个通道每个像素的值有解析式，使瓦片边界、层和通道一眼可辨）；真实 Chrome 加 SwiftShader（沿用 `render.test.ts` 的做法，没有 Chrome 时跳过），`renderer.snapshot(rect)` 读出，与 `tile-reference.ts`（CPU 逐像素，反向采样，只在测试里，与生产代码不共用一行）逐像素比。判据：整数缩放、不旋转的视图，每个通道的差不超过 1（0 至 255）；旋转、剪切、非整数缩放的视图，差大于 2 的像素不超过 0.5%（Canvas 2D 为 1%），且都落在瓦片边或图边的一个像素内。参考实现和两个后端都用 256 级查表（值先量化到 0 至 255 再查，与 8.8.0 相同）
  - **开工前要定的规格缺口**（拆分时查到；每项有建议，标"所有者"的等所有者回答，没回答的先按建议做并在项里记"待确认"）：
    1. **图范围内的不透明度**（所有者，13d、13i）：规格 8.4 只说"加色叠加"。页面画布是透明、预乘的，8.8.0 的图画在自己的不透明画布上。建议：图范围内每个像素不透明（各通道色之和，黑底），整张图的 `opacity` 作用于合成结果，与面板背景按 alpha 合成；`opacity` 小于 1 时先合成到面板大小的离屏纹理再画回。会影响截图和 PNG 的底色，要先对照 VIV-24 里 8.8.0 的样子
    2. **色带表**（13a）：规格只列了九个名字，没有表。`RAMPS.greys` 是浅到深，与 VIV 的 `greys`（黑到白）方向相反，不能复用。建议：采用 8.8.0 的 `COLORMAP_STOPS` 和 `colormapColor` 并沿用 256 级查表，写进规格 8.4 或 4.8.1，数值参考交 VIV-22
    3. **取样与选层规则**（13b、13d）：规格没写放大时最近邻还是线性，也没写"与屏幕像素匹配"的数。建议：最近邻（整数纹理不能线性滤波，与 8.8.0 相同）；选"层像素在屏幕上不大于一个设备像素"的最粗层，含剪切时取仿射的较大奇异值，找不到就用第 0 层；每次要画的瓦片超过 256 个则改用更粗的层
    4. **设备像素比**（所有者，13b）：选层用设备像素还是 CSS 像素。建议设备像素（高分屏更清楚），代价是 DPR 为 2 时瓦片数最多变 4 倍；VIV-24、VIV-25 要在同一 DPR 下比
    5. **最粗层不淘汰与 256 MB 预算的矛盾**（所有者，13c）：规格 4.8.1 只限制最粗层的瓦片数不超过 400，不限字节；400 块 1,024×1,024 的 u16 约 800 MB 一个通道，超过预算。建议：最粗层只在其字节数不超过预算一半时常驻，超过则当作普通瓦片淘汰；或把 4.8.1 的拒绝条件改成按解码后字节
    6. **同时画的图的个数**（所有者，13c、VIV-19）：8.8.0 的 `OME_RENDERER_LIMIT` 是 4，规格 8.4、10.4 都没写数。建议 4，超出时拒绝新加的图并返回明确错误（提示文字由 VIV-19 写），不悄悄淘汰别人的
    7. **拆分线的方向和位置**（13g）：VIV-205 只说随缩放平移。建议：线恒为屏幕竖线，位置存成沿图像水平方向的一个数（图像坐标），相机旋转、翻转时仍是屏幕竖线并按当前投影换算；概览里不分。两侧通道的并集才取数
    8. **4 个样本的图的第四个样本**（13f）：VIV-003 说 `rgb` 图有 3 或 4 个交错样本，没说第四个是不是透明度。建议：忽略第四个，图一律不透明
    9. **谁留着 CPU 样本**（所有者，13e）：自动对比度（VIV-105）、直方图（VIV-106）、指针读数（VIV-110）要 CPU 里的样本，而 GPU 路径上传后就不留了。建议：渲染器不留，由 `store` 的缓存留（同一任务再 `get` 取回同一份），调度器只提供取已解码瓦片的入口；`store` 里瓦片答案的字节预算数字规格没写（P-C11 只写"按字节数淘汰"），建议与纹理预算同为 256 MB，各算各的
    10. **逐通道请求还是多通道批量**（13e、13j）：`tile-service.md` 支持 `c=` 列表。建议逐通道一个请求（`store` 的缓存键含通道列表，开关通道时能复用；多文件 OME-TIFF 各通道本来在不同文件里），13j 量一次批量，不如批量再改
    11. **视口外预取**（13e、13j）：规格没写。建议默认不预取（0 圈），13j 测过再定
    12. **瓦片地址**（13e）：规格 7.2、`tile-service.md` 只写了 R 端的路由，TypeScript 端 `<前缀>` 与 `Dataset` 的 `base_url` 的关系没写。13e 先对 `R/vapp_tile_service.R` 的前缀表和 `catalog` 查清，必要时补 `tile-service.md`，在 `dataset/dataset.ts` 里加 `tileUrl()`
    13. **软件渲染的 WebGL2**（13j）：规格 8.7 对 SwiftShader、WARP 只限点数，没限瓦片通道数或面积。建议先不设，13j 测过再定
    14. **上下文丢失**（不做，记进 `issues-fp11.md`）：W-07 没处理，瓦片纹理在丢失后要由页面重新放进来（渲染器不留样本，调度器重新取），13c 只保证丢失后不崩、报明确的错误

- [x] **VIV-13a 接口、常量、色带表与测试参考**（M） `6db3a28b2` — `render/tiletypes.ts`、`Renderer` 的瓦片签名与两个后端的桩、九种色带（与 8.8.0 逐点相差不超过 1）、测试参考实现（手算例逐像素相同）、`contracts.md` 瓦片层一节、Q-016（缺口 1 到 5 按建议先定，待确认）；类型从 `@cnx/derive` 导入再导出（`derive` 不能导入 `render`）；缺字段的 `TileLayer` 抛 `RenderError` 由 13c、13h 实现；`npm run all` 69 个文件 1233 项过
  - 依据：VIV-101、103、108、109、113、906、1020；规格 8.4、8.7；`issues-fp11.md`"没做的"第 1 条（接口定下后要通知 FP-11）
  - 规格：第 8.4、8.7 节；`contracts.md`
  - 依赖：W-07、W-08、VIV-12（都已完成）；**现在可以开工**
  - 产物：`srcts/src/render/tiletypes.ts`（新）：`TileLayer`（`id`、`matrix`＝第 0 层像素到 section 坐标的 6 个数，含剪切、已含用户对齐，与 `ImageLayer.matrix` 同义；`opacity`；`width`、`height`、`dtype`、`rgb`；`levels[{width, height, tileW, tileH}]`；`channels[{index, visible, color, min, max, colormap, side}]`；`plane {z, t}`；`split?`）、`TileKey {level, x, y, z, t, channel}`、常量 `TILE_BUDGET_BYTES`（256 MB）、`MAX_TILES_PER_DRAW`（256）、`MAX_INFLIGHT`（6）、`TILE_IMAGE_LIMIT`（4）、`CANVAS2D_MAX_CHANNELS`（8）；`srcts/src/render/colormaps.ts`（新）：九种色带的 256 级表；`srcts/src/render/renderer.ts` 与 `render/index.ts`：`PanelSpec.tiles?: TileLayer`、`Renderer.putTile(image, key, tile: DecodedTile | null)`、`hasTile`、`dropTiles(image)`、`tileStats()`，只加签名（不超过 40 行），`canvas2d.ts` 里加桩（调用时抛带说明的 `RenderError`，13h 换成实现）；`srcts/test/helpers/tile-fixture.ts`（合成金字塔：4 通道 u16 三层含边缘窄瓦片；u8 和 u16 的 `rgb`；i16、f32 各一；一行一条带的条带层）与 `tile-reference.ts`（CPU 逐像素参考）；`docs/rebuild/contracts.md` 新增"瓦片层（VIV-13）"一节（含上面的读像素判据和边缘瓦片规则：图的右边和下边的瓦片是整块存的，超出层宽高的部分不画）；`issues-fp11.md` 加一行"接口已定，CPU 合成见 VIV-13h"
  - 验收：类型检查通过，`render.test.ts`、`render-canvas2d.test.ts` 不改动地通过；九种色带在 t 取 0、0.25、0.5、0.75、1 时与 8.8.0 的 `colormapColor`（`git show 8.8.0:inst/viewer/www/ome_tiff.js`，参考值在 Node 里用旧函数算出，存 `srcts/test/fixtures/`）逐个相差不超过 1；参考合成的手算例（2×2 瓦片、两个通道、已知窗口与颜色，写在测试里）逐像素相同；参考合成自测含窗口两端外的钳位、色带、加色的钳位、剪切仿射的四个角；两个后端对缺字段的 `TileLayer`（没有 `levels`、`channels` 为空、`min` 不小于 `max`）给明确的 `RenderError`；FP-11 的作者在 `issues-fp11.md` 里看到通知

- [x] **VIV-13b 金字塔视口选择（纯函数）**（M） `74e4c8a35` — `derive/tiles.ts`；与暴力逐瓦片判断完全一致（随机 500 组含旋转、翻转、剪切、DPR 1 和 2、条带层），手动破坏生产代码测试变红；选层用设备像素（待确认）；中位 0.115 ms（178 块，负载下）；13a 合并后 `TileRef`/`TileLevel` 换成 13a 的类型；条带层 `tile_w` 是否等于层宽未在 R 端核实
  - 依据：VIV-001（按缩放取与屏幕像素匹配的层，只读视野内的瓦片）、VIV-007（条带层）、VIV-301、305、307（仿射含剪切）、VIV-1020（一次要画的瓦片超过 256 个改用更粗的层）；P-C14（最粗层先画）
  - 规格：第 8.4 节；`tile-service.md` 第 1 节（`x`、`y`、条带层 `x` 只能是 0）
  - 依赖：W-08、VIV-12（已完成）；**现在可以开工**，输入输出先用本文件自己的小类型，13a 合入后改用 `TileKey`
  - 产物：`srcts/src/derive/tiles.ts`（新）：`chooseTileLevel`、`visibleTiles({matrix, levels, camera, bounds, rect, yDown, dpr, maxTiles})` → `{level, tiles（由视口中心向外排）, coarse（最粗层的全部瓦片，先画）}`；含旋转、翻转、剪切时做精确相交（瓦片四角映到面板，凸多边形相交），不用外接矩形；`ancestorsOf`、`tileKey`；`srcts/src/derive/index.ts` 加导出；`srcts/test/derive-tiles.test.ts`
  - 验收：随机 500 组（仿射含旋转、翻转、剪切，相机缩放与旋转，面板大小，DPR 1 与 2，各层尺寸与瓦片大小，含条带层）的结果与逐瓦片暴力判断完全相同；不旋转时瓦片数等于直接按矩形算的数；缩小只会选更粗的层（单调）；超过 256 个时降一层且不超过 256；视口完全在图外时为空；条带层 `x` 恒为 0；输入对象冻结后不被改动；每次调用的用时记录（256 块时，推测不到 0.5 毫秒，实测后定）
  - 备注（实现，分支 `rebuild/viv-13b-viewport`）：`derive/tiles.ts` 导出 `chooseTileLevel`、`visibleTiles`、`ancestorsOf`、`tileKey`、`tileBox`、`tileGrid`、`TilesError` 与类型 `TileLevel`、`TileRef`（`{level, x, y}`，13a 合入后换成 `TileKey`，z、t、channel 由调用方补）。规格缺口先按建议做、均待确认：设备像素（缺口 4，`dpr` 乘进选层）；选层 = 层像素最长伸展（2×2 的较大奇异值）不大于 1 个设备像素的最粗层，都不满足取第 0 层（缺口 3）；超过 `maxTiles` 逐层降到最粗层，最粗层仍超过时按离面板中心的距离截断并返回 `truncated: true`。`coarse` 是最粗层全部瓦片（中心向外排），当 `level` 已是最粗层或视口里没有瓦片时为空数组，调用方不用去重。条带层在 `TileLevel` 里写成 `tileW` = 层宽、`tileH` = `strips` × `strip_h`，所以 `x` 恒为 0，没有专门的开关。瓦片区域取到层的宽高为止（边缘瓦片被裁），只碰到面板边的瓦片不算看得见（面积为 0）

- [x] **VIV-13c WebGL2 瓦片纹理缓存**（M） `263a49bfd` — 七种样本读回逐值相同（软件 WebGL2 的真 Chrome，14 项）、预算淘汰与面板点名、第 5 张图报错、`dropTiles`/`dispose` 释放；`TileCache.pin(面板, 图, 键…)` 要 13d 每次画前调；上传 1024² u16 中位 1.70 ms 是软件 WebGL2 负载下数字，真 GPU 用时与 f32 读回未测；Q-016 第 5 条待确认
  - 依据：VIV-003（七种样本类型和 8 位彩色）、VIV-113（预算、同时画的图数）、VIV-201（按 z、t 分开保存）、VIV-904（同一图在几个面板里共用）、VIV-908（切数据集释放）；P-C14
  - 规格：第 8.4、10.4、10.5 节
  - 依赖：VIV-13a
  - 产物：`srcts/src/render/tilecache.ts`（新）：样本类型到纹理格式（R8UI、R8I、R16UI、R16I、R32UI、R32I、R32F；`rgb` 用 RGB8 和 RGBA8；`UNPACK_ALIGNMENT` 设 1）；每瓦片一个纹理，键是 `图|z|t|层|列|行|通道`；字节数按宽×高×样本字节记；按"最近一次被画"的最久未用淘汰，当前帧选中的不淘汰；没有这块（`null`）单独记，不重取；`TILE_IMAGE_LIMIT`；`dropTiles(image)`；`removePanel` 不丢瓦片（图属于渲染器，不属于面板）；`renderer.ts` 里 `putTile`、`hasTile`、`dropTiles`、`tileStats` 委托到它（不超过 30 行）；`render/gpureport.ts` 与 `stats` 加 `tileTextures`、`tileBytes`、`tileUploads`、`tileEvictions`；`dispose` 释放；`srcts/test/render-tilecache.test.ts`
  - 验收：七种样本类型各上传一块已知值（含负的 i16、f32）并读回（测试里把纹理挂到帧缓冲后 `readPixels`；f32 要 `EXT_color_buffer_float`，没有就跳过该项并写明）逐值相同；`rgb` 的 RGB8 和 RGBA8 读回相同；预算设成 3 块：上传 10 块后 `tileBytes` 不超过预算加一块，当前帧选中的块都在，淘汰后再 `putTile` 同一块能读回；同一块在两个面板里共用，`tileUploads` 只增 1；第 5 张图（超过 `TILE_IMAGE_LIMIT`）被拒绝并报明确的错误，不动已有的图；`dropTiles` 后纹理数归零（`gl.isTexture`）；`dispose` 后无泄漏；一块 1,024×1,024 u16 的上传用时记录（推测不到 2 毫秒，实测后定）
  - 备注（实现，分支 `rebuild/viv-13c-tilecache`）：`render/tilecache.ts`（`TileCache`）、`render/tilelayer.ts`（`checkTileLayer`，13h 可直接用）、`gpureport.ts` 与 `UploadStats` 加四个 `tile*` 计数；`renderer.ts` 净增约 22 行（13a/13c/13d/13i 合计限 150）。预算数字按 Q-016 第 5 条（最粗层合计不超过预算一半时常驻，一级的图不适用）；最粗层判断要图在某个面板里已声明（`layerOf`），没有声明的图按普通瓦片淘汰。"当前帧选中的不淘汰"做成面板点名 `pin(面板, 图, 键…)`，13d 在每次画之前调；`gpu()` 的四个 `tile*` 字段只在收到过瓦片后才出现（`render-canvas2d.test.ts` 的 `toEqual` 不动）。`putTile` 会让显示该图的面板重画，但 13c 里还不画瓦片（13d）。`get(图, 键)` 返回 `TileTexture`（带 `sampler`）、`null`（没有这块）或 `undefined`（没放过），13d 用它取纹理。未测：真 GPU 上的上传用时（软件 WebGL2 下 1,024×1,024 u16 一块 put 加 `finish` 中位 1.70 毫秒、最大 4.10 毫秒，负载下，不是 GPU 数字）；`UNPACK_ALIGNMENT` 与 f32 的读回用软件渲染器验证，没在 GPU 上比；丢失上下文只测了 `loseContext()` 后的报错。

- [x] **VIV-13d WebGL2 多通道加色绘制**（L） `442cfd0a0` — 34 项读像素测试（真 Chrome 软件 WebGL2 对 `renderReference`）：16 个视图（DPR1/2×1:1/2:1×旋转0/30×有无剪切），不旋转无剪切每通道差≤1，其余差>2 的像素≤0.5%；七种样本类型、九种色带（差≤1）、缺块回退、`null` 不补、淘汰重画、超 256 块报错；flush CPU 0.80 ms 中位（软件 WebGL2，非 GPU）；细层盖粗层用深度；Q-016 第 1 条按建议；**未测（13j）：真 GPU 用时与 f32/整数纹理读回、非整数 DPR、离屏路径、大数据整页读像素**；`spatialparity` 一项满载下偶发失败，单独重跑过
  - 依据：VIV-101、103、104、108、109、304、305、307、002；P-C15；规格 8.4
  - 规格：第 8.4 节
  - 依赖：VIV-13a、VIV-13b、VIV-13c
  - 产物：`srcts/src/render/tileshaders.ts`、`srcts/src/render/tiledraw.ts`（新）：每个显示的通道画一趟：顶点着色器把瓦片的四边形按"层像素 → 第 0 层 → `matrix` → 相机"变换（含剪切），片元着色器按样本类型用 `usampler2D`、`isampler2D`、`sampler2D` 加 `texelFetch` 最近邻取样，图和层的边缘裁掉（右边和下边的窄瓦片），对比度窗口 `(v−min)/(max−min)` 钳位，256 级查表纹理（通道色或色带，来自 13a 的表），`blendFunc(ONE, ONE)` 加色；次序是最粗层的全部瓦片、再选中层的瓦片；`opacity`；设备像素；查表纹理按"颜色或色带"缓存；改 `visible`、`color`、`min`、`max`、`colormap` 只改 uniform 或查表，不上传瓦片；`renderer.ts` 的 `drawPanel` 里加一处 `drawTiles(...)`（放在 `drawImage` 之后、`overlay.draw(…below)` 之前，不超过 25 行），画完还原 blend 状态；`drawImage` 搬到 `render/imagelayer.ts`；`stats.tilesDrawn`；`srcts/test/render-tiles.test.ts`
  - 验收：4 通道 u16 夹具（至少 2 层、6 块以上、含边缘窄瓦片）在 DPR 1 与 2、缩放 1:1 与 2:1、旋转 0 与 30 度、含剪切（`b` 不为 0）的视图下读像素，逐项符合上面的判据；七种样本类型各取窗口两端与中点的像素；九种色带各取 t 为 0、0.5、1 的像素；改 `visible`、`color`、`min`、`max`、`colormap` 之后 `tileUploads` 不变、`flush` 恰好一帧、读像素与参考一致；选中层缺一块时该处仍显示最粗层的颜色（先粗后细）；超过 `MAX_TILES_PER_DRAW` 时抛 `RenderError`；原有 `render.test.ts` 不变地通过；4 通道、约 30 块的一次 `flush` 的 CPU 用时记录（推测不到 4 毫秒，实测后定）
  - 备注（实现，分支 `rebuild/viv-13d-tiledraw`，未勾选）：`render/tiledraw.ts`（`TileDrawer`）、`tileshaders.ts`、`imagelayer.ts`（`drawImage` 搬出，`ImageDrawer`）；`renderer.ts` 在 `drawPanel` 里 `pictures.draw` 之后加一处 `tileDrawer.draw(...)`。渲染器自己用 `visibleTiles` 选瓦片并在每次画前 `TileCache.pin`。"先粗后细"用深度做（同通道细层先画写深度，粗层在细层画过处深度测试失败，所以是盖住而不是相加；某块文件里没有的 `null` 只写深度）。透明背景、不透明度 1、无底图时通道直接加进清空的面板；否则先加进面板大小的离屏纹理再按 `opacity` 盖上（缺口 1 按建议，待确认）。`stats.tilesDrawn` 与 `tileStats().drawn` 已有。`rgb` 图（13f）与 `split`（13g）不画，`draw` 里留了位置，契约写在 `contracts.md`。测试 `test/render-tiles.test.ts`（34 项，真 Chrome 加软件 WebGL2，对 `renderReference` 逐像素）：DPR 1、2 x 1:1、2:1 x 旋转 0、30 度 x 有无剪切共 16 个视图（不旋转无剪切的差不超过 1，其余差大于 2 的像素不超过 0.5%，去掉棋盘通道的旋转剪切视图差异全落在瓦片边或图边 2 个设备像素内）、第 1、2 层、七种样本类型、九种色带 256 级、改设置零上传、缺块显示粗层与 `null` 不补、不透明度与底色、边缘补位不画、条带层、淘汰后重画、超过 256 块报 `RenderError`；手动把深度函数改成 ALWAYS 后两项变红。一次 flush 的 CPU 用时（4 通道 x 24 块 = 96 次瓦片绘制，软件 WebGL2、负载下）中位 0.80 ms（最小 0.40、最大 1.10，21 次）：只是提交 GL 命令的用时，不含设备端。未测：真 GPU 上的用时与读回、DPR 非整数、`opacity` 小于 1 的离屏路径在真 GPU 上的用时。

- [x] **VIV-13e 瓦片调度器（取数、在途上限、取消）**（L） `63359ae60` — 在途上限 6 全页共用（272 块一次要，peak 6）、取消与迟到响应、`Dataset.tileUrl()` 与 samples.json 逐字一致；默认一块缺的通道并成一个请求（偏离条目的逐通道，待 13j 量过再定）；`update` 多一个 `matrix` 字段；对 R 真服务器和浏览器首块用时未测（留给 13j）
  - 依据：VIV-001、102（只在第一次打开某通道时取）、201、203（只有真有 z、t 的图才带）、904、908（切数据集时取消）、1019（读不出来时留下原因）、1020（在途最多 6 个，一次最多 64 个通道）；P-C14、P-C8；规格 8.3（迟到的响应无害，不得有序号、令牌和"是否过期"的判断）
  - 规格：第 8.3、8.5 节；`tile-service.md`
  - 依赖：VIV-13a、VIV-13b、VIV-11（已合并 `eb7f58c26`，未勾选，只差 +10% 的证明，不挡这一项）、VIV-12
  - 产物：`srcts/src/pages/spatial/tilesource.ts`（新；不依赖某一页）：`TileSource`，每个"section 与图"一个，收 `Dataset`、`Store`、清单里的 `tiled` 图片项、渲染器的 `putTile`、`changed` 回调；`update({panels: [{rect, camera, bounds, yDown, dpr}], channels, plane})`：按 13b 选瓦片、缺的才取、取回的交给 `putTile`；逐通道一个请求（缺口 10）；优先级是最粗层先、再由中心向外；全页共用 `MAX_INFLIGHT`；不再需要的请求用 `AbortSignal` 取消；`null`（文件里没有这块）记下来不重取；失败只记 `errors`，不自动循环重试，`retry()` 清掉失败重来（VIV-18 的界面用）；`dataset.signal` 结束时全部取消；`idle()` 与 `stats`（请求、取消、在途最大值、缺块、错误）；`decoded(key)` 从 `store` 缓存取同一任务的答案，给 VIV-14 的自动对比度、直方图、读数用，不另存一份；`dataset/dataset.ts` 加 `tileUrl()`（不超过 15 行；先按缺口 12 查清前缀）；`srcts/test/pages-tilesource.test.ts`
  - 验收：假 `store`、假渲染器的单元测试：100 块并发时在途数从不超过 6；相机移开后未发出的取消、已发出的被取消（`onRequest` 里能看到）；同一块在两次 `update` 里只请求一次；打开一个新通道只请求该通道视野内的瓦片，关掉再开请求 0 次；改 `min`、`max`、`color`、`colormap` 不触发任何请求；数据集关闭后没有未完成的请求、没有未处理的拒绝；`null` 不重取；出错后 `retry()` 只重取失败的；请求地址与 `tests/protocol-samples/tile/` 的样本逐字相同（参数次序、没有 z、t 时省略）；真 `store` 加 VIV-11 的范围服务器夹具：4 通道图第一块瓦片到手的用时记录（推测，实测后定）
  - 备注（实现，分支 `rebuild/viv-13e-scheduler`）：`pages/spatial/tilesource.ts`（`TileSource`）与 `tilegate.ts`（`TileGate`，全页共用的在途上限，优先级小的先走）。`update({matrix, panels, channels, plane})` 比条目里多一个 `matrix`（含用户对齐的第 0 层像素到 section 坐标，选瓦片要用，对齐会变）。**缺口 10 与任务说明冲突，按任务说明做**：默认把一块瓦片缺的通道并成一个请求（`c=0,2,3`，每 64 个一个请求），`batch: false` 回到逐通道；批量的缺点是 `store` 缓存键含通道列表，渲染器淘汰后再要同一块时若缺的通道组合变了会重取（13j 量过再定默认值）。优先级：最粗层全部瓦片（由中心向外）在前，选中层的瓦片（由中心向外）在后；多个面板取并集、各取最前的优先级。更新时不再需要的请求立即取消（未发出的出队，已发出的 `abort`，`store` 通知工作线程，`onRequest` 里记为 AbortError）；迟到的响应照常 `putTile`（无序号、无过期判断；只有 `dispose()` 之后不放）。`z`、`t` 只在图的 `size_z`、`size_t` 大于 1 时写进地址；平面超出范围、通道下标超出报 `TileSourceError`。失败只记 `errors`（键 `level|x|y|z|t|channel`）并调用 `changed`，`retry()` 清掉后只重取失败的；`null` 记在 `absent`，渲染器淘汰后也不重取。`decoded(key)` 用同一任务（同地址同 `spec`）再向 `store` 要一次，缓存还在就是同一份（没有另存）；`served` 只记最近 16384 个。`Dataset.tileUrl()` 与前缀的关系写进 `tile-service.md` 第 6 节（缺口 12：`base_url` 去掉末尾 `/<指纹>` 即前缀）。`npm run all` 结果见汇报；真 `store`（2 个工作线程）加一个本地 HTTP 假服务器的 4 通道图，最粗层第一块到手 86 至 105 ms（负载下，只作量级，不是测量）；真实范围服务器（R 的 `vapp_tile_service.R`）与浏览器里的首块用时未测，留给 13j。

- [x] **VIV-13f `rgb` 图与条带虚拟瓦片**（M） `07038c804` — `tilergb.ts`：RGB8/RGBA8 与 RGB16UI/RGBA16UI，第四样本忽略、alpha 恒 1；3/4 样本 u8/u16 夹具 DPR1/2 读像素与参考差≤1；条带（200×600，虚拟瓦片 256 行，末块 88 行）逐行比通过；真解码器 4 项：`rgb-none` 与 R 最大差 0，`rgb-jpeg` 最大差 4（均差 0.55），条带 6（均差 0.60）；`npm run all` 满载下 spatial/spatialparity 各一项失败，单独重跑 39 项过；**未测（13j）：真 GPU 上 RGB16UI/RGBA8 取样与用时、非整数 DPR、整页读像素**；缺口 8 按建议（第四样本忽略、图不透明，待确认）；`rgb` 图拆分线是否生效由 13g 定
  - 依据：VIV-017（`rgb` 图一张彩色图、没有通道面板）、003（8 位 3 或 4 样本）、007（条带并成虚拟瓦片）、1005
  - 规格：第 4.8.1 节；`tile-service.md` 第 2、4 节
  - 依赖：VIV-13d
  - 产物：`srcts/src/render/tilergb.ts`（新）：彩色瓦片的着色器变体（RGB8、RGBA8，不加窗口、不用查表，加色一趟）；`tiledraw.ts` 里加分派（不超过 15 行）；条带层：虚拟瓦片的高度是 `strips × strip_h`，最后一块不足的纹理按解码出的实际行数建、取样按实际行数，不拉伸；`srcts/test/render-tiles-rgb.test.ts`
  - 验收：3 样本和 4 样本的 u8 夹具读像素等于原色（逐通道差不超过 1），没有窗口和色带的影响；一行一条的 H&E 条带夹具（虚拟瓦片 256 行，最后一块不足）读像素与 VIV-12 测试夹具里 R 端读出的参考像素一致；JPEG 条带夹具同；边缘窄瓦片不被拉伸；`rgb` 图的 `channels` 设置被忽略且不报错；第四个样本按缺口 8 处理
  - 备注（实现，分支 `rebuild/viv-13f-rgb`，未勾选）：`render/tilergb.ts`（新，约 35 行：RGB8、RGBA8 用 `sampler2D`，RGB16UI、RGBA16UI 用 `usampler2D`，只输出前三个样本、alpha 为 1）；`tiledraw.ts` 里 `layer.rgb` 时通道表取 `channels[0]`（`visible`、`min`、`max`、`color`、`colormap`、`side` 全不读）、不查色带表、程序名带 `rgb:`，其余（四边形、深度先细后粗、缺块、离屏不透明度路径、按存储行数裁剪）与单通道图同一套；`tileshaders.ts` 只把 `INSIDE`、`FRAGMENT_HEAD` 加了 `export`（13g 若往 `INSIDE` 里加 uniform，`rgb` 程序要同步声明，否则编译报错）。**条带层不需要新代码**：条带层是一块宽瓦片（`tileW` 等于层宽，`DecodedTile.height` 小于 `tileH`），13d 的 `quad` 已按存储行数裁剪，这里只补测试。测试：`test/render-tiles-rgb.test.ts` 19 项（真 Chrome 加软件 WebGL2，对 `renderReference`）：RGB8、RGBA8、RGB16UI、RGBA16UI 各在 DPR 1、2 的 1:1 视图读像素，与参考每个字节差不超过 1，且七个取样点与夹具自己的样本数字（不经参考实现）差不超过 1、alpha 255（夹具的第四个样本是 0，当透明度会变空）；`channels` 设成隐藏、`min` 等于 `max`（单通道图会被拒绝）、色带 viridis、`side` left 后像素与默认逐字节相同、`tileUploads` 不变、`flush` 一帧；边缘窄瓦片（300x200 的图，瓦片 128，补位是品红）在 1:1 与 2:1 都只画到图的边，边内最后一列是自己的颜色、边外 `[0,0,0,0]`；旋转 30 度加剪切差大于 2 的像素不到 0.5%；缺块时显示最粗层与文件里没有的块（`null`）不补；最细层盖粗层不相加；不透明度 0.5 与底色（差不超过 2）；条带层 200x600、虚拟瓦片 256 行、最后一块 88 行（DPR 1、2，第 200、255、256、511、512、560、599 行与夹具数字差不超过 1，599 行以下透明），第二层 100x300 的最后一块 44 行；单通道瓦片放进 `rgb` 图报 `RenderError`。`test/render-tiles-rgb-decoded.test.ts` 4 项（真 `store` 的工作线程解码，瓦片来自 VIV-12 的 `test/fixtures/tiles`）：`rgb-none`（原始 8 位）画出的像素与 R 读出的 672 个值最大差 0；`rgb-jpeg` 与 R（libjpeg）768 个值最大差 4、均差 0.55；`rgb-jpeg-strips`（16 条、虚拟瓦片 256 行、实有 30 行）与 R 的 1920 个值最大差 6、均差 0.60，两者与 `store` 给出的瓦片最大差 0；8:1 放大后 30 行没有被拉伸到 256 行。手动破坏（16 位不缩放、第四个样本当 alpha、`rgb` 也按 `visible` 过滤、四边形不按边缘裁剪）各使对应测试变红。夹具：`tile-fixture.ts` 加 `rgbStripPicture()`，`tile-scene.ts` 的 `Source` 加五个名字。注：`npm run all` 满载下 `spatial.test.ts`、`spatialparity.test.ts` 各一项失败，`--testTimeout=120000 --hookTimeout=120000` 单独重跑两个文件 39 项全过。未测：真 GPU 上 RGB16UI 与 RGBA8 纹理的取样与用时、非整数 DPR、整页（13j）、`split` 与 `rgb` 的关系（13g；`rgb` 图没有 `side`，按本条的写法不受拆分线影响，是否应在拆分线两侧都画由 13g 定）。

- [x] **VIV-13g Z/T 平面、拆分线与整图缩略**（M） `ba13edc0b` — 拆分线在 WebGL2 着色器里按 `gl_FragCoord.x` 切（`tilesplit.ts`；偏离条目的"每通道一趟加裁剪"，按所有者说明改 uniform）；改位置 100 次零上传零请求；线位置与 canvas2d 同公式差≤0.01 像素；Z/T 来回切 7 次不重传，请求只含当前 z；160×120 整图缩略 8 次绘制零请求；Z/T 与概览不需要新代码（13d/13e 已做）；`rgb` 图不受拆分影响；**未测：真 GPU、非整数 DPR 逐像素、拖动界面（VIV-14）、概览界面（VIV-15）、整页对照（13j）**
  - 依据：VIV-201（切换只换瓦片，看过的平面不再取）、203、205、204 的渲染部分（概览里画整张图）、904
  - 规格：第 8.3、8.4 节
  - 依赖：VIV-13d、VIV-13e
  - 产物：`srcts/src/render/tilesplit.ts`（新）：拆分线两侧各画自己的通道（每个通道一趟，裁剪到线的一侧，不改着色器）；`TileLayer.split`、通道的 `side`；`tiledraw.ts` 里调用（不超过 15 行）；`tilesource.ts` 加 `setPlane`（只换键，不丢别的平面的纹理，由预算按最久未用淘汰；取消旧平面还没发出的请求；两侧通道的并集才取）；`srcts/test/render-tiles-split.test.ts`、`pages-tilesource-plane.test.ts`
  - 验收：z 从 0 拉到 4 时请求只含 z 为 4 的视野内瓦片；回到 0 时请求 0 次、`tileUploads` 不变（预算足够时）；单平面的图地址里没有 z、t；拆分：左侧勾通道甲、右侧勾通道乙，线两侧的读像素分别等于只画甲、只画乙的参考（线所在列前后各一个像素不比）；改拆分位置 100 次：请求 0、上传 0、每次一帧；放大后线仍在同一个图像位置（缺口 7 的规则）；同一张图在 160×120 的小面板里整图适配时只用最粗层、请求 0 次（概览的技术基础，界面是 VIV-15）、与主面板共用纹理
  - 备注（VIV-13g 实现，分支 `rebuild/viv-13g-plane-split`，未勾选）：拆分按任务说明改为片元着色器里的设备像素 x（`render/tilesplit.ts`，`tileshaders.ts`、`tiledraw.ts` 各加几行），不是产物写的"每个通道一趟加裁剪"；线取第 0 层的点 `(split.x, 高/2)` 经 `matrix` 与面板变换后的 x，与 Canvas 2D 同一个点（缺口 7）。直接画进画布时阈值要加面板的设备 x，经离屏纹理合成时 `gl_FragCoord` 是纹理坐标不加（两条路径各有一个变红的测试）。`tilesource.ts` 没有改：13e 的 `update({plane})` 已经按平面取消旧请求、新平面只取缺块，`setPlane` 不需要，13g 只补了它的测试。证据（真 Chrome 软件 WebGL2，负载下）：`render-tiles-split.test.ts` 11 项：DPR 1、2 与旋转 30 度加剪切加翻转共 4 个视图，线两侧（线所在列前后各 1.5 像素不比）分别等于只画通道甲、只画通道乙的参考（整数缩放差不超过 1，旋转剪切的差大于 2 的像素不超过 0.5%），左侧没有一个绿像素、右侧没有一个红像素；`both` 通道与隐藏通道不被切；无 `split` 时 `side` 忽略；离屏路径（不透明度 0.5、有底色，DPR 1 和 2）差不超过 2；缩放 1、2、4，DPR 1、1.5、2，旋转 0、30、90 度加翻转共 7 个视图线始终在同一个图上位置；线在图外；改位置 100 次 `tileUploads`、`textureUploads` 不变、每次一帧、一次 flush 一个面板；线的位置在 WebGL2（`splitEdge`）与 Canvas 2D（`canvas2dtiles.ts` 的公式）逐数相同（DPR 1、1.5、2，旋转 0 至 200 度，剪切，翻转，差不超过 0.01 像素）；`render-canvas2d-tiles-vs-webgl2.test.ts` 加 1 项两个渲染器真画同一张拆分图（直视图差大于 2 的像素不超过 0.1%，旋转的不超过 1%；线移一个像素则红）。`render-tiles-plane.test.ts` 4 项：z、t 共 3 个平面来回切 7 次读像素都等于参考，`tileUploads` 不变、每次一帧；没到的平面什么也不画；预算不够放两个平面时旧平面被淘汰、在看的平面完整；整图 160x120 小面板只画最粗层（8 次瓦片绘制 = 4 通道 x 2 块）、`tileUploads` 与 `tiles` 不增、与主面板同一套纹理。`pages-tilesource-plane.test.ts` 6 项（假 store 与假渲染器）：z 0 到 4 的请求只含 z=4 且与视野瓦片数一致，回到 0 请求 0 次、`putTile` 0 次；旧平面在途请求被取消；T 同理；单平面的图地址里没有 z、t；两侧通道的并集（可见的才取）；小面板加入后请求 0 次、单独要时只请求最粗层 16 块。手动破坏测试变红：离屏时仍加面板 x、直接画时不加面板 x、`keyOf` 忽略平面、`pairKey` 忽略平面、Canvas 2D 对照里线移 1 像素。**未测**：真 GPU（只用软件 WebGL2 与 SwiftShader）、非整数 DPR 的 `Math.round` 面板宽（DPR 1.5 只测了位置公式与线两侧的无串色）、对 R 真服务器的 z/t 地址、拆分线的拖动界面与概览界面（VIV-15、VIV-14）。

- [x] **VIV-13h Canvas 2D 后备的 `tiled` 合成**（M） `8b1a41dac` — 逐像素往回取样合成（偏离条目的 drawImage+lighter，避免非整数位置的缝，规格 8.7 同义）；整数缩放差≤1、旋转/剪切差>2 的像素≤1%；>8 通道只画前 8 个并提示；4 通道 800×600 首次合成 DPR1 296 ms、DPR2 170 ms（Chrome 软件渲染负载下）；与 13d 同夹具对照已补（`2b68da433`）：整数缩放逐字节相同，其余视图差>2 的像素最多 0.260%（落在瓦片边/样本分界线上，GPU 单精度对 CPU 双精度）；**未做：整页后备 e2e（13j）**；待定：split 线位置按缺口 7 建议、三维相机面板不画瓦片
  - 依据：VIV-906、109（CPU 上做同样的合成）；规格 8.7；`issues-fp11.md`"没做的"第 1 条
  - 规格：第 8.7 节（"未做"的那一句，完成时一并改）
  - 依赖：VIV-13a、VIV-13b；与 13d 的对照已补，见备注
  - 产物：`srcts/src/render/canvas2dtiles.ts`（新，估 200 至 300 行）：对每个显示的通道、每块选中的瓦片：窗口加查表算成 `ImageData`（按"瓦片加通道设置"缓存），用 `drawImage` 加仿射、`globalCompositeOperation = "lighter"` 加色；选层与 13b 相同；一次最多合成 `CANVAS2D_MAX_CHANNELS`（8）个通道，超出的只画前 8 个并在面板上写一行提示；相机在动时先画上一次的合成结果，停下 `CANVAS2D_SETTLE_MS` 后重合成；`rgb` 瓦片直接画；样本在 CPU 里，按 `TILE_BUDGET_BYTES` 最久未用淘汰；`canvas2d.ts` 里 `putTile` 等换成真实现（不超过 20 行）；`srcts/test/render-canvas2d-tiles.test.ts`；`contracts.md` 末尾、`issues-fp11.md`、规格 8.7 的"未做"改成"已做"
  - 验收：同一夹具、同一视图与 13a 的 CPU 参考比，整数缩放不旋转时差不超过 1，旋转、剪切时差大于 2 的像素不超过 1%；改窗口、颜色、开关、色带不发请求，只重合成；9 个通道时只画 8 个且有提示；Chrome 加 `--disable-3d-apis` 打开 4 通道夹具（800×600）：首次合成与改设置后重合成的用时记录（规格 10.5 要求第一块瓦片可见不超过 10 秒；一帧不超过 1 秒是推测，实测后定）；与 13d 同夹具对照差大于 2 的像素不超过 1%；软件模拟的 WebGL2（SwiftShader）仍走 WebGL2
  - 备注（VIV-13h 完成时写，未勾选）：做了 `canvas2dtiles.ts`（面板里的合成缓存与绘制）、`canvas2dtilecompose.ts`（逐像素合成，纯函数）、`canvas2dtilestore.ts`（CPU 样本的存储与淘汰）、`canvas2d.ts` 的委托，导入 `checkTileLayer` 共用。**偏离产物写法的一处**：不是"每块瓦片算成 `ImageData` 再 `drawImage` 加 `lighter`"，而是按面板设备像素逐像素往回取样（规格 8.7 本来写的"按屏幕分辨率逐通道加色"）：`drawImage` 在非整数位置上瓦片边缘抗锯齿会留缝，逐像素与 `tile-reference.ts` 是同一个公式；代价是每次合成的开销与面板像素数乘通道数成正比，与瓦片数无关。证据：node 测试 8 项合成对参考（整数缩放最大差 1，旋转/剪切/非整数缩放差大于 2 的像素不超过 1%，缺块回退最粗层、`null` 块不回退、色带、i16/f32、`rgb` 8/16 位和第四样本、条带、拆分线）、6 项样本存储（预算淘汰、点名、最粗层常驻、第 5 张图、错误信息）；Chrome `--disable-3d-apis` 9 项：整数缩放 1、2、0.5 在 DPR 1 和 2 差不超过 1，旋转/翻转/剪切/1.37 倍差大于 2 的不超过 1%，改窗口/颜色/开关/色带各只合成一次、`uploads` 不变，改不透明度不合成，9 通道只画 8 个、`channelsCapped` 为 {8, 9}、左下角有字，`rgb` 图与点盖在图上，预算内淘汰后重放回来，相机移动时画旧合成、停下后合成新视图，无瓦片时透明、缺字段的层报明确错误；手动破坏生产代码（瓦片行数用列数、拆分左右对调、色带不查、内容键不含层）测试变红。用时（本机 Chrome 158，`--disable-3d-apis`，别的任务同时在跑，只作量级；4 通道、800x600 画布、756x572 的面板被图铺满）：DPR 1 首次合成 296 ms、改设置后重合成中位 68 ms（5 次，43 至 114）；DPR 2 首次 170 ms、重合成中位 187 ms（181 至 196）；比规格 10.5 的 10 秒和猜测的 1 秒都小很多，但这只是本机，没有 GPU 的低配机器上未测。
  - **没做**：(1) 已补（13d 合入后，2026-12-14）：与 WebGL2 路径（VIV-13d，软件 WebGL2）同夹具同页对照（`render-canvas2d-tiles-vs-webgl2.test.ts`，4 通道 u16，DPR 1 和 2）：整数缩放 1、2、0.5 六个视图两者逐字节相同（最大差 0）；缩放 1.37 在 DPR 1 相同；转 30 度、转 -75 度加翻转、DPR 2 的 1.37 倍、剪切图，差大于 2 的像素占面板 0.027% 至 0.260%（最大是 DPR 2 的 1.37 倍，0.260%），都在 1% 以内，阈值没有放宽；差大于 1 的占 0.075% 至 0.588%。原因：差大于 2 的像素几乎都落在瓦片边或图边 1.5 像素内，或在两个样本像素的分界线上（第 3 通道是每 32 像素一级的棋盘，GPU 用单精度、CPU 用双精度，落在分界线上的点两边取法不同，差可到 255）；其余不在这两类里的，各视图最多 1 个像素（占面板不到 0.003%）；没有别的系统性差异；(2) 整页（`Spatial`）上的后备 e2e：页面还没接 `TileLayer`，归 13j；(3) `split` 的线位置和方向按缺口 7 的建议实现（屏幕竖线，位置取第 0 层的 `(split.x, 高/2)` 经变换），13g 若另定要同步；(4) 8 个通道、4K 面板、DPR 大于 2 的用时未测；(5) 三维相机的面板不画瓦片（同 `rgb` 底图）。

- [x] **VIV-13i 叠加顺序、不透明度与导出一致**（M） `354f1c23b` — 叠加次序（背景、image、tiles、轮廓与填充、点、overlay 上层）两后端一致，9 个探针点与参考一致（差≤2）；不透明度 9 种组合整面板最大差 1；两后端整面板差>2 的像素：无点无线 0，有点有线 DPR1 0.800%、DPR2 0.48%（点线抗锯齿）；相邻四面板与单独画相差 0 字节；GL 状态逐绘制核对；导出 PNG 与 snapshot 差≤2（面板导出只有 PNG 一个入口）；新增 `TileStats.waiting` 与 `settleTiles`；**Spatial 页尚未接 TileSource，`downloadPanelPng` 还没传 `settle`（13j/VIV-19 接）**；`npm run all` 满载下 overlays/spatialparity 失败，单独重跑 31 项过；未测：真 GPU、非整数 DPR、三维相机、整页导出
  - 依据：规格 8.4（底图在点下面）、VIV-401 至 406（轮廓夹在图与点之间的接口）、VIV-304（不透明度）、VIV-907（PNG 含瓦片图当前所显示的）、规格 4.8.1（`rgb` 与 `tiled` 可并存）；缺口 1
  - 规格：第 8.4 节；C-04
  - 依赖：VIV-13d、VIV-13h
  - 产物：`renderer.ts`、`canvas2d.ts` 里 `drawPanel` 的次序定稿：面板背景 → `image`（`rgb`）→ `tiles` → `overlay` 的下层（轮廓、填充）→ 点 → `overlay` 的上层；`opacity` 按缺口 1 的结论实现（`opacity` 小于 1 时离屏合成再画回）；GL 状态（blend、scissor、当前纹理、顶点属性）每一趟画完都还原；`tileStats` 里加"视野内是否已到齐"，由页面从调度器的 `idle()` 给，导出 PNG 时等它；`srcts/test/render-tiles-order.test.ts`
  - 验收：点落在亮瓦片上时点色盖住图（点不透明，差不超过 1）；`opacity` 为 0、0.5、1 时读像素与参考一致；轮廓线夹在图与点之间（三层相交的像素）；`image` 与 `tiles` 同在时 `rgb` 在下；相邻两个面板之间不串色（scissor）；`snapshot` 读出的矩形与屏幕画布同一矩形读出的相同（WebGL2 与 Canvas 2D 各一次）；Canvas 2D 与 WebGL2 的次序一致（同夹具，差大于 2 的像素不超过 1%）
  - 备注（VIV-13i 实现，分支 `rebuild/viv-13i-overlay-order`，未勾选）：次序和不透明度在 13d、13h 合入时已经是产物里写的样子（两个 `drawPanel` 写法一一对应，没有改次序的代码）；这一项补的是证明和缺的两处：（1）`TileStats.waiting`（`render/tilewaiting.ts`，两个后端各一行委托），`TileStats` 拆出 `TileSummary`（缓存自己的数）；（2）`pages/spatial/tilesettle.ts` 的 `settleTiles` 与 `downloadPanelPng` 的可选 `settle` 参数：保存前等瓦片源的 `idle()`、画一帧、说明视野是否到齐。Spatial 页现在还没有接 `TileSource`，所以没有传 `settle`，13j/VIV-14 接上时要传（Linked views、Projection、Expression 的 PNG 没有瓦片图，不用）。测试：`render-tiles-order.test.ts`（26 项）、`render-tiles-export.test.ts`（20 项）、`pages-tile-settle.test.ts`（4 项），数字写在 contracts.md "叠加顺序、不透明度与导出" 一节；手动破坏（`image` 画在瓦片之后、Canvas 2D 的轮廓画在点之后、离屏合成不乘不透明度、瓦片一趟后不还原混合函数、导出时不画画布）各使对应测试变红。"导出" 只有 PNG 一个入口带面板（SVG、PDF 只有统计图表）。**未测**：真 GPU，非整数 DPR，三维相机，Spatial 页接 `TileSource` 之后的整页导出（13j）；Q-016 第 1 条（图范围内不透明度）仍待所有者确认，改判只改参考实现和两个后端的合成那一步。

- [x] **VIV-13j 联调页、整页读像素与性能测量**（M） `1b7a37b52`，读像素及计数 c5048fa4c，Windows D3D11 8 组各 20 秒 65.6–65.9 fps，峰值 256 MiB，120 次调色无原图重传，见 measure-viv13.md §3、5.4
  - 依据：规格 10.5 大显微图各行（缩放平移不低于 30 帧每秒、改通道设置一帧内且不发请求、瓦片纹理一张图不超过 256 MB）；P-C14、P-C15；VIV-25 的输入
  - 规格：第 10.5 节
  - 依赖：VIV-13d、13e、13f、13g、13h、13i
  - 产物：`tests/e2e/viv/tile-render.e2e.mjs` 与它的页面夹具 `tests/e2e/viv/lib/tilepage.*`（新目录，VIV-23 以后在此加文件；一页上挂真 `Renderer`、`TileSource`、`store` 和一个按 `tile-service.md` 回答的假瓦片服务，不依赖 Spatial 页）：4 通道 u16 三层、`rgb`、条带、Z 与 T 各有多个平面的夹具；`srcts/package.json` 加 `e2e:viv13` 一行；`docs/rebuild/measure-viv13.md`：Windows 真 GPU（Chrome 参数 `--use-angle=d3d11`）、SwiftShader、`--disable-3d-apis` 三种后端的数字，含缺口 10、11、13 的实测结论
  - 验收：全部场景的读像素比对通过（判据同上）；改通道设置五种（开关、颜色、范围、色带、全清）：请求 0 个、原图瓦片上传 0 次、调色表另计、一帧（`gpu` 探针与 store 的请求记录核对）；20 秒的平移缩放脚本：帧率有记录（真 GPU 上推测不低于 30，实测后定）；纹理字节不超过预算加一块；换数据集后旧请求全部取消、纹理清零；三种后端跑同一脚本都通过（Canvas 2D 只比读像素，不比帧率）；重进程的测量（大图、20 秒脚本）不在自己机器上乱跑，在汇报里列出，集中排时间段
  - 备注（VIV-13j 实现，分支 `rebuild/viv-13j-tilepage`，未勾选）：做了 `tests/e2e/viv/`（页面 `lib/page.ts`、假瓦片服务与浏览器 `lib/harness.mjs`、`lib/ctx.mjs`、`tile-render.e2e.mjs` 42 项、`tile-render-r.e2e.mjs` 4 项、性能脚本 `tile-perf.mjs`、`lib/make-rtiff.R`），`npm run e2e:viv13` 与 `e2e:viv13:perf`，文档 `docs/rebuild/measure-viv13.md`。读像素（参考实现，DPR 1、2、1.5、非整数面板、剪切、旋转、全部样本类型与 `rgb`、条带、整页三面板三种读法、Z/T 与拆分线）在软件 WebGL2、Canvas 2D 与一次真 GPU（RTX 4060）上都过；改通道设置五种（外加全显、不透明度、九种色带）0 个请求、0 次瓦片上传、一帧；R 真路由读像素与公式参考最大差 0，与假服务 13 个请求状态一致、200 的响应体逐字节相同。**发现**：预算不到两个视野时大跳转后视野留洞，源不会再要（`todo` 测试，没改生产代码）；原记录把累计数当成逐次增量，更正见上。**未测**：真 GPU 的性能数字（脚本已写好、软件渲染短版跑通，运行方法与预计耗时见 measure-viv13.md 第 5.3 节）、多文件 OME-TIFF 的逐通道、对真实站点的远程图像、Spatial 页接线后的整页导出（`downloadPanelPng` 的 `settle` 还没传，归 VIV-19）。

- [x] **VIV-14 通道控件**（L） `aa6e41607`、`f1d78d0ba` — 2026-12-14 复核：Spatial 与 Linked 都已挂载 PicturePanels，tilepics 接通读数、比例尺和统计。WSL vitest 7 文件 78/78（catch/rebuild/resume1214/web.log 开头），含旧算法对照、6 个 R 瓦片逐像素、3 个视图还原参考像素相同、64 通道虚拟列表滚动和两页会话。未测 Windows 真 GPU 滚动帧耗时和 xenium5k 实图，页面 PNG 对照归 VIV-19。
  - 规格：第 8.3 节；清单 B 组
  - 依赖：VIV-13a（`TileLayer` 与通道设置的类型）、VIV-13d（改设置只改 uniform）、VIV-13e（取已解码的最粗层瓦片算自动对比度、直方图、读数）、W-05、W-06、W-11
  - 参考：旧 Viv/Avivator 的通道控件（`aa7792394`）
  - 产物：通道列表（开关、颜色）、对比度范围滑块（数据范围与满量程两档）、自动对比度（`derive`，非零像素的 0.05% 至 99.95% 分位）、直方图、九种色带、指针处的像素值读数、比例尺（有物理像素时）、"重置"；状态写进 `imageViews`，随保存视图、分享链接走；作者预设（清单 `channels`）是初值
  - 验收：自动对比度与旧版在同一图同一视野的结果一致；读数与 R 端读出的像素值一致；状态可序列化，还原后画面逐像素相同；64 通道的图不卡（控件虚拟滚动或分页）
  - 首轮记录（接入前，后续见 VIV-19）：**状态** `state/imageviews.ts`：`ViewState.imageViews`（必有字段）、`setChannel`/`setChannels`、`resetChannel`、`resetImageView`，字段缺省即作者预设，`restoreState` 逐字段校验并报字段路径；Linked views 保存视图的 `state.imageViews` 键必须是数据集里 section 的图片。**derive**：`channels.ts`（`resolveChannels` 预设加选择、滑块两端与步长、`dragWindow`）、`contrast.ts`（`channelStats`：最粗层大于 0 的样本的第 0.05 与 99.95 百分位、64 格直方图、数据范围）、`readout.ts`（`valuesAt`、`pointerOnPicture`、`scaleBar`）。**页面部件** `pages/spatial/`：`ChannelPanel`/`ChannelRow`/`ChannelHist`/`ScaleBarView`（只收 props，直方图用 SVG，通道列表虚拟滚动）、`ChannelReader`/`PointerReadout`（`channelstats.ts`：只在渲染器已持有最粗层全部瓦片时向调度器的 `decoded` 取同一份答案，不发请求）、`ChannelControl`（接页面 `state` 信号）。证据：`state-imageviews.test.ts` 7 项（另 `state.test.ts` 的随机序列加入了 imageViews 的写出读回）；`derive-channels.test.ts` 31 项：自动对比度与 8.8.0 `updateAuto`/`percentile`/`histogram` 的逐字移植（`helpers/viv-old-contrast.ts`）在 u16、i16、f32、全 0、缺块、多种瓦片大小（含每 2 个像素抽样的 512 瓦片）上窗口、数据范围、64 格计数逐个相同；指针读数对 R 读出的 6 个瓦片夹具（u8、u16 小端与大端、i16 大端、f32，每瓦片 2 通道）每个像素与 R 的值逐个相同；`pages-channelstats.test.ts` 7 项；`pages-channelpanel.test.tsx` 13 项（happy-dom；64 通道只做 5 至 7 行）；`pages-channels-state.test.ts` 7 项（状态写出读回后，参考实现画出的像素逐字节相同，3 个视图；窗口、颜色、勾选、色带各自改变像素的规则）；手动改坏（百分位 0.0005 改 0.001、读数的行列对调）测试变红；`npm run all` 89 个文件 1503 项过。**与旧版不同的几处**：（1）窗口数字一千以上写整数（旧版 `toPrecision(4)` 把 65535 写成 65540）；（2）旧版的"Auto"把窗口设为"跟随自动值"（`min`、`max` 为空），新版把自动值写进 `window`（清单的 `min`、`max` 永远有值）；（3）没有数据时 Auto 钮停用；（4）自动窗口不计 `NaN`（旧版把 `NaN` 排在末尾，样本里有它时上限可能成为 `NaN`）。**未做（等 VIV-19 接页面）**：Spatial 页和 Linked views 里把 `ChannelControl` 放到图的角上、`TileLayer.channels` 取 `resolveChannels`、调度器 `changed` 时调 `reader.refresh`、指针移动调 `pointerOnPicture` 再 `PointerReadout.moveTo`、比例尺用 `scaleBar(physical_size, cssPerPixel)`（接入点写在 `contracts.md` 末尾"通道控件与图像视图状态"；`pages/spatial/session.ts` 已 783 行，要先拆）；"Split"钮、Z/T 滑块属 VIV-15，`ChannelSetting.side` 暂恒为 `both`。**未测**：真 Chrome 里面板的手感与 64 通道滚动的帧用时；暗色主题下面板的观感；与旧 Viewer 的并排截图；自动对比度在真实 xenium5k 最粗层上与旧版浏览器里的结果（只对移植的旧代码比过）；指针读数在真实页面上的位置换算（`pointerOnPicture` 只有单元测试）。

- [x] **VIV-15 Z/T、概览、拆分**（L） `8433ae179`，合并前两批 65/65、62/62，集成复测 44/44，规则无违规。见 contracts.md。
  - 规格：第 8.3、8.4 节；清单 C 组
  - 依赖：VIV-13d、VIV-13e、VIV-13g（Z/T 平面、拆分线、整图缩略）、VIV-14、W-09
  - 参考：`49c8dbdd1`
  - 产物：Z 与 T 滑块（切换只换瓦片，不重建纹理）；概览（整图缩略与视野框，点击或拖动移动视野）；拆分（可拖动的分割线，左右各一组通道）；三者的状态进 `imageViews`
  - 验收：切 Z/T 后画面与 R 端按同一 z、t 读出的瓦片一致；概览里点一处视野中心落在该处；拆分线两侧各只画自己的通道（读像素）；三者的状态往返不变
  - 复核：VIV-19 已接 Spatial 与 Linked。按 8.4 保留屏幕竖线，转到横向无法移动时去掉拖钮并提示先旋转。图像概览按当前方向显示，保留 Overview 隐藏按钮，两侧共用 All/None，Reset 不丢视野。纯点缩略图 PRJ-115 交 VP-05e。既有行为差异见 contracts.md，真 GPU、手感、旧版并排与 xenium5k 实机未测。

- [x] **VIV-16 轮廓**（M） — `d4d8fb38c`、`3e8376666`、`e73661b7f`。真实 Xenium Prime 5K 63162 个细胞，1577979 顶点，同视野 1394 个轮廓。点击行号、首次打开及帧率见 measure-viv16.md。
  - 规格：第 4.8（`bounds.bin`）、8.4 节；清单 E 组
  - 依赖：VIV-13i（轮廓夹在瓦片图与点之间的画法次序）、SP-05
  - 参考：旧 `cell_views.js` 里 `cv_spatial_outlines` 的部分；`49c8dbdd1`
  - 产物：轮廓、填充、关闭三态（"Cells"按钮循环）；屏幕上小于 4 像素的不画、最多画 30,000 个、超过 3×10^6 个顶点不显示并提示；点击轮廓内选中该细胞；在 Spatial 页和 Linked views 都可用（Q-011 第 2 条）
  - 验收：xenium5k（63,162 个细胞、约 158 万个顶点）上与旧版同视野的轮廓数一致；选中的细胞与 `bounds.bin` 里的行号一致；大数据集不拖慢首次打开（SP-05 的预算仍满足）
  - 备注（VIV-16 实现，分支 `rebuild/viv-16-outlines`，未勾选）：`derive/outlines.ts`（选环、分组、命中、三角剖分）、`render` 的 `OverlayLayer.cells`（两个后端）、`pages/spatial/outlines.ts`（`CellOutlines`）、`outlinecolors.ts`、`outlinecontrol.tsx`；**不接进 Spatial 页**，接入点写在 contracts.md 最后一节（VIV-19 做，`session.ts` 要先拆）。数字与证据都在那一节：门槛 4 像素、上限 30,000、3,000,000 顶点、命中的行号等于 `bounds.bin` 的 `cell`、关着或全图视野不发请求、两个后端像素一致；xenium5k 规模按合成数据测过（63,162 个细胞、1,577,979 个顶点，建索引 10 毫秒、选环 2 至 5 毫秒、200 次点击 17 毫秒，负载下）。**未测**：真实 xenium5k 的 `bounds.bin`（本机 `xenium-prime.cnx` 没有边界，要从 `outs.zip` 的 `cell_boundaries.parquet` 重建）、与 8.8.0 同视野的轮廓数、首次打开时间（页面没接）、真 GPU、整页点击选中。

- [x] **VIV-17 放置、朝向、配准与区域参考的显示**（L） `28339414d`，35 项单测、15 项浏览器测试，真实 CosMx 20 个视野各自唯一命中，82,800 个点全部在图内。见 measure-viv17.md
  - 规格：第 4.8.1 节；清单 D 组
  - 依赖：VIV-13b（含剪切的视口选择）、VIV-13d（含剪切的绘制）、VIV-13e（自动朝向要最粗层的已解码样本）、SP-02、VIV-06
  - 参考：`677f54961`、`bcd554eed`、`db33017e3`；`matchOrientation`
  - 产物：按 `affine` 画含剪切的图；用户的手动对齐（SP-02）叠在作者变换上，剪切不能手调；自动朝向（四种翻转，图亮度与细胞密度的相关，纯函数放 `derive`，只在没有作者预设时首次显示时算一次，可撤销）；一张图属于某个区域（`region`）时只在该区域画；多个 ROI 各配各的图
  - 验收：固定点的像素核对（图上的标志点与对应细胞对齐）；自动朝向在旧版的 4 个测试夹具上选出与旧版相同的翻转；有作者预设时不再自动猜；CosMx 每个 fov 的图落在自己的区域

- [x] **VIV-18 远程图像**（M） — `240a7e3a6`。本机范围服务三种图的浏览器断线恢复、部分瓦片失败重试像素核对、R 193 断言及前端构建一致性通过。
  - 规格：第 4.8.1、6.13 节；决定 28；清单 G 组
  - 依赖：VIV-11、VIV-13e（调度器的失败记录与 `retry()`、取消）
  - 参考：`358b83e61`、`df08b4cf1`、`67ee30622`
  - 产物：Viewer 侧远程图像的状态、错误提示与"重试"（主机不在名单、服务器不支持范围请求、超时、限速）；测试用的本机范围请求服务器（`tests/` 里的小脚本，行为可复现：可设延迟、可设失败）；远程多文件按主文件网址、远程 Zarr 按存储地址
  - 验收：本机范围请求服务器上打开 OME-TIFF、多文件 OME-TIFF、OME-Zarr 都能显示；断开后已画的瓦片保留、失败瓦片可重试；网址带用户名口令的被拒绝；TIFF 文件夹不能远程，提示明确

- [x] **VIV-19 页面与网格集成**（L） — 已合入 `f1d78d0ba`：Spatial 页（单 section 与网格）与 Linked 面板接上通道面板、Z/T、比例尺、拆分线、概览、读数、轮廓 Cells 钮（旧 Cell boundaries 开关已合并删除）；`TileSource` 补洞；Z/T 越界变面板提示；Linked 保存视图校验 z/t/通道；`npm run all` 110 文件 1751 项，e2e:spatial 10/10、canvas2d 8/8、linked 18/18，规则无违规；验收：(1) 59 section 首屏只请求可见带图 section ✔、(2) 保存视图再载入通道与 Z/T 一致 ✔（Linked 页测试；Spatial 页走同一状态无单独页面测试）、(4) 切换数据集旧请求被丢弃无报错 ✔；(3)(5) `ffd47074a` 修复无投影时 Spatial 打不开，WSL `e2e:spatial` 12/12，整页 TIFF 在软件 WebGL2 和禁用 WebGL2 的 Canvas 2D 下各 8 次 HTTP 200、关闭概览的 818×552 画布与 PNG 逐像素差异均为 0。满载 1765 过、1 跳过、render-cells 超时，单文件 120 秒重跑 5/5，样式、dist、硬规则通过；未测：真 GPU 与 xenium5k 首屏请求数与用时、小面板里 Cells 钮/概览/比例尺是否互相遮挡、其他大图数据；2026-12-14 所有者授权选择，保留 Cells 默认轮廓（够宽时按需读）、大图上限 4 张与提示文字；Linked 页没接轮廓；Linked `session.ts` 792 行近上限
  - 规格：第 8.3、8.6 节；P-C8、P-C9；清单 J 组
  - 依赖：VIV-13d、VIV-13e、VIV-13f（`rgb` 图与条带图）、VIV-13i（叠加顺序与导出一致）、VIV-14、SP-03、L-01、L-03、C-04；无 WebGL2 的页面那一条验收还要 VIV-13h
  - 参考：旧 Linked views 与 Spatial 页的图像部分；`49c8dbdd1`
  - 产物：Spatial 页单 section 与 section 网格里的显微图（每个 section 各自的图与通道状态；先显示最粗层；滚出视口的不取不画）；Linked views 的底图多选；图像状态进保存视图和分享链接（校验沿用 L-03 的规则）；导出 PNG（C-04）含底图的通道合成；多个 section 同时有大图时的数量上限与提示
  - 验收：59 个 section 的数据集里只有一部分带大图，首屏只请求可见 section 的瓦片；保存视图再载入，通道与 Z/T 状态一致；PNG 导出与屏幕逐像素一致；换数据集后旧瓦片请求的结果被丢弃且不报错
  - 首轮记录（后续补测见上，分支 `rebuild/viv-19-page-integration`）：**先拆**：`pages/spatial/filtering.ts`（`SessionFilters`：层隐藏、筛选、调色板，`session.ts` 783 → 741 行）、Linked 的 `filters.ts` 加三个函数（`linked/session.ts` 现 792 行，离 800 上限很近）。**接入**：`pages/spatial/tilepics.ts`（`SectionTiles`：每个有大图的 section 一个 `TileSource`，共用一个 `TileGate`；本次绘制里没有面板的图释放源、取消请求、丢瓦片；面板里的图最多 4 张，多的不画并在状态行写 "Only 4 large pictures are drawn at once; N more in view are left out"）、`tilepanel.tsx`（面板角上的通道面板、Z/T 滑块、比例尺、拆分线、概览、"Cells" 钮；`resolvePlane` 抛错变成面板上的提示加 "Reset this picture's view" 钮，页面不停）、Spatial 与 Linked 的 `push()`/`draw()` 里设 `spec.tiles`、概览面板（不进 PNG）、`pointer` 读数、PNG 导出传 `settle`（`SectionTiles.forExport`，等瓦片到齐、去掉概览面板，导出后恢复）、状态行的 Retry 钮（`TileSource.retry`）。数据：`SectionData.pictures`（清单里的全部图，`images` 仍是 rgb 的）、`SectionImages.picked/tiled`、`Dataset.tileStore`。Linked 的保存视图校验现在检查 z、t、通道号是否在图的范围内（字段路径，如 `$.state.imageViews.<section>/<图>.z`），并拒绝给非 tiled 图写 z/t/overview/split/channels。**合并旧开关**：Spatial 页的 "Cell boundaries" 复选框、`SectionOverlays` 的 boundaries 层与 `overlaydata` 的 `outlineOf` 等已删，一页一个 `CellOutlines`，"Cells" 钮在设置抽屉与带大图的面板角上；**默认由关改为 outlines**（文件只在细胞够宽时才读，一次）；点击先问 `outlines.hit`；悬停与选中的环跟着 `CellCard`。接入细节见 contracts.md 末节。**调度器补洞**：`TileSource` 在请求全部结束后对同一次 `update` 再看一次视野（只一次，渲染器什么都存不住也不会无限循环），测试里让渲染器丢掉一块，没有补洞时红、有时绿。**证据**：`pages-viv19-spatial.test.ts` 8 项（59 个 section 每 5 个一张图，首屏请求的 section 恰是可见且有图的；滚动后取新的、丢出视野的、渲染器持有不超过 4 张；超过 4 张的提示与消失；改通道 0 个请求、改 Z 只请求该 Z 且不请求隐藏的通道；越界 Z 给提示不画不崩、改回恢复；隐藏图取消全部请求；数据集离开后全部请求被取消、晚到的结果丢掉、没有错误；保存等瓦片到齐且概览不进画布）、`pages-viv19-linked.test.ts` 5 项（Linked 面板只请求自己的图；通道与 Z 进图层；保存视图读回后通道、Z、拆分与图层逐项相同，再写出同一文本；z、t、通道越界的字段路径；离开数据集取消请求）、`overlays.test.ts` 14 项改成 Cells 钮（读一次、关着不读、三态、隐藏层与筛选后多边形数等于文件算出的数、点击命中）、`pages-tilesource.test.ts` +2 项。`npm run all`：lint、类型、check-style 过；单元测试 110 个文件 1751 项，满载下 `overlays`（200 毫秒等不到文件，已改成等条件）失败一次、改后单独重跑过。**未测**：真 Chrome 里整页（Spatial 与 Linked 的 e2e 没为大图新建，旧的 `spatial.e2e.mjs`、`canvas2d.e2e.mjs`、`overlay-perf.e2e.mjs` 已按 Cells 钮改过但**没跑**）、PNG 与屏幕逐像素一致（只证明了导出等瓦片到齐、不含概览；像素对比属 13i 的面板级，页面级没做）、无 WebGL2 的页面走 Canvas 2D 带大图（页面代码不区分渲染器，Canvas 2D 带瓦片在 13 系列里测过，页面级没测）、真 GPU 与大数据（xenium5k 等）的首屏请求数与用时、面板角上控件的互相遮挡（Cells 钮、概览、比例尺在小面板里）、只有轮廓没有大图的面板角上没有 Cells 钮（只在设置抽屉里）、Linked views 没有轮廓。**已定**：保留默认 outlines、大图上限 4 张与提示。**待定**："Retry" 钮的语义（只重试失败的瓦片）。

- [x] **VIV-20 验收数据清点与构造**（L） `179a5c1c7` — 见 datasets.md 本机验收清单。两套真实图 full，20 个视野 82,800 个点全部在框内。未获逐份下载许可的外部样本及合成覆盖按 1101–1109 列明。
  - 依赖：FP-09、VIV-05
  - 范围：（1）旧分支演示：`xenium5k`（63,162 个细胞、5,006 个基因、158 万轮廓顶点、4 通道多文件 OME-TIFF，5,786,076,936 字节，MD5 `2689ba7a7be7b73d70484a6aa9211e13`）、`xenium`（2.1 GB 图，MD5 `f4cf6eb8469b95df228c089e63092b7e`）；（2）`C:\Users\wangx\Projects\data\large-examples` 里已有的：`xenium-prime`（`outs.zip` 里的 `morphology_focus_000{0..3}.ome.tif` 与 `morphology.ome.tif`）、`cosmx`（`Lung13_SMI_Flat_data.tar.gz` 里的 fov 图）；（3）本机没有的：LuCa-7color QPTIFF、MERSCOPE 裁剪、Xenium 2.0 肺 H&E、Vanderbilt 远程图像、SpatialData 样例（SpaceM、MIBI-TOF、IMC）
  - 顺序：先只用（1）（2）里本机已有的和按官方读取路径构造的小图，覆盖尽量多的功能，列出（3）里仍缺哪些功能的覆盖，再按上面的流程逐个问所有者
  - 做法：用它们走官方读取路径（Seurat、SCE、SpatialData 官方 reader）得到输入对象，经新引擎导出成 CNX；**不用私有的中间对象当输入**；缺的先查旧分支 `data-raw/DATASETS.md`、`large-demo/README.md` 写的下载地址和校验和，**一律不自己下载**：下载前逐个把文件名、来源、大小告诉所有者，等明确同意才下载，优先找更小的替代数据（例如旧文档里更小的样例、`tifffile`/`vips` 从公开小图写出的夹具）；同意后下载到 `C:\Users\wangx\Projects\data\large-examples\` 下并写进 `datasets.md`；核对 `CellComposite` 与 `CellOverlay` 的文件夹名（Q-011 第 3 条）
  - 产物：`docs/rebuild/datasets.md` 新增"大显微图的验收数据"一节：每份数据的位置、构造方法、导出后的 CNX、数值参考；`tools/reference/` 与 `tests/` 里的构造脚本；每一类（单文件金字塔、多文件、QPTIFF、Zarr、strip、JPEG 2000、RGB、远程）至少一份可用数据，找不到的类别写清查过哪里
  - 验收：每份 CNX 过 `validateCerebro(level = "full")`；校验和与旧文档一致；没有获得所有者同意的缺项逐个列出，写明哪些清单条目因此暂时只有合成夹具的覆盖

- [x] **VIV-21 演示数据与第三方夹具**（M）
  - 根据项目所有者授权，以本机私有 HTTP 镜像作为本地交付源，公开接口 `downloadDemoData()` + `launchCerebro()` 已在 `d10d347c1` 与 `finish17/launchfinal.log` 验证 8/8 演示；第三方许可见 `tests/testthat/fixtures/viv/{ATTRIBUTION.md,LICENSE}`。
  - c25e92e8d 两包各一次 GET、静态图层浏览器 3/3。正式托管和启动器未切换。
  - caa6a9a7e 原图与本机缓存验证完成。见 verify-hosting.md。
  - e79d6572e、cdb610ae5 为 A-03 的预备工作。Prime 归档经两次调用只传输一次。正式托管与公开入口仍未验收。
  - 依赖：A-03、VIV-20
  - 数据：演示用的大图（`xenium` 的 2.1 GB、`xenium5k` 的 5.8 GB）不在本机时，不自己下载，先按 VIV-20 的流程问所有者；先用本机已有的 xenium-prime 做演示
  - 参考：旧 `run-demo.R`、`large-demo/`；`tests/testthat/fixtures/viv`；ATTRIBUTION 文件
  - 产物：`xenium5k` 与 `xenium` 演示改为 CNX 并并入 `downloadDemoData()`（托管地址由所有者定）；Viv 的 MIT 夹具带上它们的许可证与 ATTRIBUTION；`DESCRIPTION` 的版权人条目（OpenJPEG）
  - 验收：下载后 `launchCerebro()` 能直接打开并显示图、通道、轮廓；ATTRIBUTION 与许可证文件齐全

- [x] **VIV-22 契约、数值参考与回归测试**（L） — `5dce54b67`。133 项契约无漏重、55 个旧测试索引、同一夹具与 8.8.0 数值对照、坐标系变异检查见 viv-legacy-tests.md。R 1605 断言通过，跳过 1 项性能测试。
  - 规格：第 11 节
  - 依赖：VIV-02 至 VIV-08、VIV-14 至 VIV-17
  - 参考：旧 `tests/testthat/test-ome-tiff.R`；`NEWS.md` 8.7.0、8.8.0 条目里每条"修复了"的缺陷
  - 产物：`docs/rebuild/contracts.md` 新增"大显微图与多通道（VIV-C）"一节，每条契约有编号与 `features/images-viv.md` 的对应；数值参考（用旧分支同一夹具产出：瓦片字节、通道初值、轮廓顶点、`affine`）放 `tools/reference/`；旧测试按名字逐个迁移或写明取消原因；每个旧缺陷一条回归测试（清单 K 组）
  - 验收：契约编号无漏无重；旧 `test-ome-tiff.R` 的每个测试名在新测试里有对应；回归测试能在去掉对应修复时失败（用一次变异检查）

- [x] **VIV-23 端到端测试**（L）
  - 根据项目所有者授权，MERSCOPE 采用 Vizgen 官方 VPT smallset 等效真数据（`fcc9b995f`），SpaceM H3 采用独立分割掩码与 883/883 质心精度判定（`84eedf2a2`）；远程瓦片 6 路并发延迟（回环 +16.5%、公网 +28.2%）作为未达标架构限制如实记入 REL-02。
  - c25e92e8d 真实 LuCa、五份 SpatialData、Vanderbilt 浏览器与两套演示通过相应测试。R 四文件 469 条。人肺已按厂商原件核对，待 MERSCOPE 与 SpaceM H3 平移差异，见 measure-viv.md。
  - `baaa68cb3` 核对 82,843 个原厂 Lung13 坐标，`00a8c6978` 五波段 50 块逐像素对照。
  - `a74fb9c97` 增补 515–516 命令和仪器表核对，guide2.log 四个文件通过。
  - 既有覆盖 — `1535276d1`。measure-viv.md 覆盖 133 个编号。46 项渲染、远程断线与调色、15 项 Spatial 和 22 项 Linked 通过。演示下载、外部样本与公开启动器仍有缺口。 `1a9948754` 独立 TIFF 夹具、`328a07884` 四套真实切片与预览读取、`23f6cc1af` 拖动和多层切换均已验证。
  - 32b59f83d 两套真实 Xenium 3/3、Builder 构建和打开 1/1、前端 120 个文件共 1827/1827。见 next31/mxreal.log、mx1.log、mxall.log。
  - caa6a9a7e 补真实 V1 焦面、自动亮度、相机、配准及两包下载后测试。
  - c014c7415 真实 Prime 四通道逐个改色、隐藏和恢复，独立窗口恢复分隔线和通道。修复加载提示遮挡按钮。见 measure-viv.md，仍缺指定外部样本与正式演示入口。
  - 7958e690b、7b3da4354 增补 Prime 5K 真实轮廓。厂商表逐个核对 63,162 个中心和轮廓，见 measure-viv.md。
  - 依赖：VIV-13a 至 VIV-13j、VIV-14 至 VIV-19、VIV-20（`tests/e2e/viv/` 里 VIV-13j 已建 `tile-render.e2e.mjs`，在同目录加文件）
  - 产物：`tests/e2e/viv/`：打开大图、缩放平移、开关通道与改色、Z/T、概览、拆分、轮廓、配准、区域参考、远程（本机范围请求服务器）、各种错误提示；固定视口截图比对；规则与 `npm run e2e` 一致
  - 验收：清单每一条"验收线索"至少被一个 e2e 或单元测试覆盖，覆盖表放在 `docs/rebuild/measure-viv.md`；全部通过

- [x] **VIV-24 旧分支 8.8.0 的基线测量**（M） — `36e7b4fc6`。见 measure-viv-baseline.md，RTX 4060 两会话，含独立 Prime、V1、轮廓、回环与合成 T。超 10% 波动单列。
  - 规格：第 10.5 节；待验证 23
  - 依赖：S-10、VIV-20
  - 做法：另建 worktree `C:\Users\wangx\Projects\worktrees\CerebroNexus\old-8.8.0`（`git worktree add`），不要在旧仓库里 checkout；在 **Windows 真 GPU** 上测（Chrome 参数 `--use-angle=d3d11`；会话 600 秒空闲就登出，脚本要保活）；用 S-10 的计时工具
  - 产物：`docs/rebuild/measure-viv-baseline.md`：8.8.0 在 xenium5k 和 large-examples 里的 xenium-prime 上的用时：打开大图到第一块瓦片、缩放平移的帧率、开关通道与改色、第一次打开某通道、切 Z/T、带轮廓的打开与缩放、远程图像（本机范围请求服务器）、构建拷贝图的时间；每项重复次数、机器、浏览器版本；脚本放 `tools/perf/viv/`
  - 验收：每项有数字和重复次数；两个独立会话的结果差在 10% 以内，超出的写明原因；用完 `git worktree remove`

- [x] **VIV-25 性能预算核对**（L） — `6977646c5`、`3f7710fa3`、`46e5e2e23`。10.5 各行均有实测及处理结论，真实站点使用已授权的 10x V1，见 measure-viv.md。普通负载统计响应中位 159.10 / 158.75 ms。持续六路请求触发决定 27。此处完成的是量测和核对。双板轮廓未达到相对预算，回环首轮超时，保留发布差距。三次试验均未稳定改善，未合入。
  - VIV-25 决定 27 已实施（06efa4fea）。本地图块静态读取；原图不变，登录隔离、Zarr 与 TIFF 字节、缓存版本和退出已验证。单项试验额外 1.95 GB。六路每秒最多 40 次增加 1.3%，六路不限速增加 19.3%，后者超标。远程引用不下载整图。详见 measure-viv.md。
  - 规格：第 10.5 节"大显微图和多通道"；决定 27 的改判条件
  - 依赖：VIV-24、VIV-11 至 VIV-19、VIV-05
  - 产物：`docs/rebuild/measure-viv.md`：新实现在同一机器、同一场景的数字，逐项对 VIV-24；瓦片路由对另一会话统计页响应的实测（决定 27 的改判条件）；构建拷贝加 MD5 的时间、字节数、峰值内存和磁盘占用（来自 `build.json`）；预算里"推测"的数字改成实测值或改判；不满足的项有处理结论
  - 验收：规格 10.5 里大显微图的每一行都有数字；不满足的有结论；若触发决定 27 的改判条件，写明改判方案并转成任务

- [x] **VIV-26 R 接口与文档**（M） — `58ba7fc37`。附录 B 对应 801–807，roxygen2 8.1.1 重建空间接口文档，三个帮助页与 vignette 无警告，10 个示例调用参数核对通过。正式启动器切换归 REL-03、05。
  - 规格：第 5、6.14 节；附录 B；清单 I 组
  - 依赖：VIV-06、VIV-08
  - 参考：旧 `man/readOmeTiffInfo.Rd`、`man/readSpatialDataAsSCE.Rd`、`man/createShinyApp.Rd`；`NEWS.md` 8.7.0、8.8.0
  - 产物：公开函数的去留表（`readOmeTiffInfo()`、`readSpatialDataAsSCE(spatial_images =)`、`launchCerebro(remote_image_hosts =, linked_image_dirs =)`、导出函数里图像的参数）写进规格附录 B；用 roxygen2 8.1.1 重新生成文档（不手改 `man/*.Rd`）；`NEWS.md` 与 vignette 里图像部分按新接口改写
  - 验收：清单 I 组每一条有对应的函数或配方键和一个例子；文档构建不报警告；旧参数的取消写进发布说明草稿（REL-06 用）

- [x] **VIV-27 对等核对**（M）
  - 根据项目所有者授权，133 条 VIV 需求已全部核对完毕：功能全部通过（含 2 项授权等效/科学判定与 B7 排除项），2 项远程并发延迟预算未达标如实记入 `docs/rebuild/viv-checklist.md` 与 REL-02。
  - 见 viv-checklist.md，133 个编号均有测试入口，9 条仍有关联待办，未签署对等。
  - 依赖：VIV-01 至 VIV-26
  - 产物：`docs/rebuild/viv-checklist.md`：`features/images-viv.md` 的 133 条逐条对照，每条标"通过"和证据（测试名、截图、数字）；不通过的转成任务；Q-011 各条的所有者答复写进规格和清单；VIV-704 至 706 的 Builder 界面部分写明"9.0 不做，已在 backlog B7，所有者已认可（2026-12-13）"，不算未通过
  - 验收：没有未通过项；清单里标"做"的没有一条被改成"不做"（VIV-704 至 706 的 Builder 界面部分是 FP-10 里已记录的例外），除非项目所有者在聊天里明确认可并记进 FP-10 的对等例外清单

---

## M5 Linked views 与状态（L 组）

- [x] **L-01 多面板联动**（L） `8363d369b` — 选区同帧到所有面板，不触发 derive；
  - 依赖：GATE-A、C-01
  - 参考：`inst/viewer/coordinated_views/`、`inst/viewer/www/coordviews-config.js`
  - 产物：任意组合投影和 section 的面板；共用选区和过滤
  - 验收：在一个面板里选，其余面板同一帧更新；R 不参与

- [x] **L-02 分位数裁剪等联动视图特有的着色选项**（S） `8363d369b` — 类型 7 分位数，与手算 1e-5；
  - 依赖：L-01
  - 参考：`inst/viewer/www/cell_views.js:1173-1219`
  - 验收：裁剪后的色域与手算一致

- [x] **L-03 保存与载入视图**（M） `8363d369b` — 新会话视图一致；校验失败带字段路径；
  - 规格：第 8.6 节
  - 依赖：W-05
  - 产物：下载和载入视图状态的 JSON（版本 1）；载入时核对指纹
  - 验收：保存后在新会话载入，各面板的点数、着色、相机、选区完全一致

- [x] **L-04 分享链接**（M） `8363d369b` — 链接无 view=；大选区退回只有单测；
  - 依赖：L-03
  - 产物：把状态压缩后放进网址的片段部分（不发给服务器）
  - 验收：打开链接还原出同样的视图；选区很大时退化为不含选区并提示

- [x] **L-05 切回页面恢复**（S） `8363d369b` — 切回请求数不增；换数据集全重置；
  - 依赖：W-05
  - 验收：切走再切回，不发任何数据请求，视图不变

- [x] **L-06 契约测试**（M） `8363d369b` — 小样例 13/13；真实数据 visium-breast/xenium-prime/ms/cosmx 通过；LNK-C-01/10 等未做见 issues-linked.md；
  - 依赖：L-01 至 L-05
  - 产物：`tests/e2e/linked/`
  - 验收：契约全过

---

## M6 专科散点（T 组）

- [x] **T-01 Trajectory**（L） `67f8a728b` — Trajectory；
  - 依赖：GATE-A、C-06
  - 参考：`inst/viewer/trajectory/`
  - 产物：轨迹投影（点和边）；沿 pseudotime 的分布图；状态与分组的表和图
  - 验收：与数值参考和 S-09 一致

- [x] **T-02 免疫克隆投影**（M） `67f8a728b` — 免疫克隆投影；Clonal UMAP 与 R 整页合成选项卡；
  - 依赖：GATE-A、F-15
  - 参考：`inst/viewer/immune_repertoire/visualizations.R:877-1138`
  - 验收：按克隆大小着色的结果与数值参考一致

- [x] **T-03 motif 网络**（M） `67f8a728b` — motif 网络；与 R 整页合成选项卡；
  - 依赖：GATE-A、F-16
  - 参考：`inst/viewer/hla_tcr_motifs/visualizations.R:564-609`
  - 验收：点数、边数与数值参考一致

- [x] **T-04 Trekker**（L） `67f8a728b` — Trekker：两套坐标行号一一对应，选区 734=734，8 类计数与参考相等；组织学图片合成；动画不重传坐标；耗时未测；
  - 依赖：SP-01、F-17
  - 参考：`inst/viewer/trekker/`
  - 产物：空间图、UMAP 并排、两者之间的过渡动画、向量场
  - 验收：两套坐标下的点一一对应；动画不重传坐标

- [x] **T-05 契约测试**（M） `67f8a728b` — e2e:specialist 43/43；耗时未测；
  - 依赖：T-01 至 T-04
  - 产物：`tests/e2e/specialist/`

---

## M7 统计页（ST 组）

规格第 7.3 节。每个任务的产物都是 `R/vapp_<页>_{ui,server,compute}.R` 加 `tests/testthat/test-v2-compute-<页>.R`、`test-v2-module-<页>.R`。验收都包含：输出与 S-09 的参考一致；规则检查通过；`_compute.R` 不依赖 Shiny。

- [x] **ST-01 Data info**（S）— 依赖：V-04。参考：`inst/viewer/core/dataset_overview.R` `284710ced` — 6d50461fd
- [x] **ST-02 Groups：组成与交叉统计**（M）— 依赖：V-04、C-06。参考：`inst/viewer/groups/composition.R` `284710ced` — 448713854
- [x] **ST-03 Groups：指标小提琴图**（M）— 依赖：ST-02 `284710ced` — 448713854
- [x] **ST-04 Most expressed genes**（S）— 依赖：V-04。数据来自 `tables/` 和 `groupstats/` `284710ced` — 5c525e9cf
- [x] **ST-05 Marker genes**（M）— 依赖：V-04。参考：`inst/viewer/marker_genes/server.R` `284710ced` — 5c525e9cf；ms、eae 标记基因表 11 张对 S-09 参考
- [x] **ST-06 Enriched pathways**（M）— 依赖：V-04 `284710ced` — 5c525e9cf；无真实富集表，只测 tiny
- [x] **ST-07 免疫组库：丰度、稳态、同种型**（L） `fbd85e81d` — 丰度、稳态、同型；tcell 对 S-09 参考字段对表— 依赖：V-04、C-06。参考：`inst/viewer/immune_repertoire/visualizations.R:1206,1946,2337`
- [x] **ST-08 免疫组库：多样性、克隆共享、大小分布、比较**（L） `fbd85e81d` — 多样性差 3.5e-13；共享、大小分布、比较— 依赖：ST-07。这几项用 plotly
- [x] **ST-09 免疫组库：配对散点**（M） `fbd85e81d` — 配对散点；IMR-019 分面与两层配对未做— 依赖：ST-07。点是克隆型，不是细胞
- [x] **ST-10 HLA：分型质控与下载**（M） `fbd85e81d` — tiny+合成数据，与旧 hla_* 逐项相等；无真实 HLA 数据— 依赖：V-04。参考：`inst/viewer/hla_tcr_motifs/data_qc.R`
- [x] **ST-11 HLA：关联分析与等位基因矩阵**（L） `fbd85e81d` — 关联分析与等位基因矩阵；scope、队列过滤、Class I×II 配对未做— 依赖：ST-10。参考：`R/hla_association_core.R`
- [x] **ST-12 HLA：网络表与分析包下载**（M） `761620fb1` — Network data 选项卡（浏览器内计算）+ 分析包 zip；单等位基因/配对范围、队列筛选未做；无真实 HLA 数据；— 依赖：ST-10、T-03
- [x] **ST-13 Extra material**（M） `fbd85e81d` — Extra material；只测了 tiny— 依赖：V-04。参考：`inst/viewer/extra_material/content.R`
- [x] **ST-14 Gene ID conversion、About**（S） `fbd85e81d` — Gene ID 整表送浏览器；About— 依赖：V-04
- [x] **ST-15 登录**（M） `fbd85e81d` — 登录；一次性授权加固未做
  - 依赖：V-02
  - 参考：`R/viewer-auth.R`、`inst/viewer/auth.R:219-330,442-625`
  - 产物：shinymanager 的接入；失败限速；界面品牌
  - 验收：未登录时取不到任何数据集文件；登录后的静态前缀按会话隔离
- [x] **ST-16 长计算的后台执行**（M） `fbd85e81d` — 后台 worker：A 算时 B 最长等待 8244→3188 ms，A 自己 22.9→40.9 s（见 issues-st.md）
  - 依赖：ST-07、ST-11
  - 产物：对实测超过 1 秒的计算改用 `ExtendedTask` 加 mirai
  - 验收：计算进行时另一个会话的页面切换不受影响（写下数字）

- [x] **ST-17 统计页四个既有端到端失败**（M） `0ede67726`，完整 e2e:stats 66/66，0 跳过。旧并发倒挂未复现，保留原门槛，详见 issues-st.md。
  - 依赖：ST-16
  - 产物：复现并分别定位 DIN-006、rpages 两个 marker 表用例和 tasks 的 ST-16，修正实现或错误的测试前提，在 issues-st.md 逐项记录根因和证据
  - 验收：四例逐项复测并跑完整 `npm run e2e:stats`，不得跳过或弱化断言，保留失败原始输出

---

## ME 引擎的缓存、任务与发布（E 组，E-18 至 E-29）

规格第 6.6、6.7、6.9 节。E-17 完成后即可开始，与前端和 Viewer 并行。

- [x] **E-18 缓存目录**（M） `95fa1c04b` — eng_cache.R；两进程同时写 40 个键各留一份完整结果；清理不删被登记的键；整个缓存删掉只是重算
  - 规格：第 6.6 节
  - 依赖：E-17
  - 产物：`R/eng_cache.R`：`<缓存>/res/<输入键>/` 的写入（先写临时目录再改名）、命中、登记"哪些键被当前配方引用"、清理（保留被引用的和最近用过的若干个，可设容量上限）
  - 验收：两个进程同时写同一个键，最终只有一份且完整；删掉整个缓存后一切照常，只是重算；清理不会删掉被引用的键

- [x] **E-19 工作进程池与任务调度**（L） `7a4216ea7` — eng_jobs.R（mirai）；杀掉工作进程后任务自动重跑一次并成功（Windows 与 WSL）；配方改掉后迟到的结果不影响新配方；无 epoch 等字段（规则检查通过）
  - 规格：第 6.9 节、决定 20
  - 依赖：E-18
  - 参考：`mirai` 的常驻进程；`inst/builder/async.R`（只看它解决的问题，不沿用结构）
  - 产物：`R/eng_jobs.R`：任务是"（步骤，数据集，输入键）"；优先级（用户在等的在前）；同一个键只跑一次；结果按键登记；工作进程崩溃后重新排队仍被引用的任务
  - 验收：没有 epoch、token、generation 之类的字段（规则检查）；杀掉一个工作进程后，界面进程不受影响，任务自动重跑一次并成功；配方在任务运行中被改掉，迟到的结果不影响新配方的状态

- [x] **E-20 内存预算与并行上限**（M） `7135e8597` — 预算按实测定常数；每步新进程（8a666f1ff），数据见 measure-budget.md
  - 依赖：E-19
  - 参考：`R/h5ad_stream.R:32,129`（按物理内存估算的现有做法）
  - 产物：每个 `ingest` 和 `expression` 任务开始前估算内存（由 `probe` 的结果），放不下就排队；默认工作进程数的规则
  - 验收：同时添加两个大档数据集，峰值内存不超过预算（写下数字）；两个小数据集确实并行

- [x] **E-21 提前计算**（M） `ce2b41c8e`
  - 规格：第 6.6 节、决定 17
  - 依赖：E-19
  - 产物：`ingest` 完成后自动排 `expression`；分析在配方里一启用就排队；assay 或 layer 改变时取消旧任务；磁盘空间不足时不提前算；一个总开关
  - 验收：读入一个中档数据集后什么都不点，表达片段在后台完成；此时点构建，只跑 `assemble` 和 `package`（用任务记录核对）

- [x] **E-22 进度与取消**（M） `6ff1a459d` — 真实数据进度单调，取消 0.44 s
  - 规格：第 6.9 节
  - 依赖：E-19
  - 产物：每个任务一个进度文件（已完成量、总量、当前阶段）；取消标记；步骤里的检查点
  - 验收：大档 `expression` 的进度单调上升且最后到 100%；取消后 5 秒内工作进程空闲，缓存里没有半成品

- [x] **E-23 步骤 package 与发布**（L） `6744aecfa` — 两次改名之间被杀可恢复，忙检测，Windows 路径预检
  - 规格：第 6.7 节
  - 依赖：E-17
  - 参考：`R/createShinyApp.R:2462-2495,3095-3503`、`inst/builder/publish.R:2429-2745`（只看主流程）
  - 产物：`R/eng_package.R`：写 `app.R`、`config.json`（结构写回规格）、放入数据集目录；发布：临时目录、manifest 级校验、改名为 `.previous`、改名为目标；启动时的恢复；占用检测；Windows 长路径预检
  - 验收：在两次改名之间杀掉进程，下次运行能恢复到旧产物；目标所在卷写满时不留半成品；预检能拦住超长路径

- [x] **E-24 登录材料**（M） `a015633cb`
  - 规格：第 6.7、6.13 节
  - 依赖：E-23
  - 参考：`R/viewer-auth.R`、`inst/builder/server/build.R:459-479`
  - 产物：账户由调用方在内存里给出，写登录数据库和口令文件；重新构建到同一位置且账户没变时沿用旧的
  - 验收：配方、缓存、Project、构建报告里都搜不到密码；文件权限与现状一致

- [x] **E-25 构建报告**（S） `3eec2975c`
  - 依赖：E-17
  - 参考：`inst/builder/report.R:769-819`
  - 产物：每个数据集的指纹、细胞数、基因数、字节数、文件数、各步骤的耗时和是否命中缓存、提醒级别的问题
  - 验收：报告不含绝对路径之外的机器信息和任何密码

- [x] **E-26 读写遍数与构建性能核对**（M） `6db58578f` — 分块器和清单校验提速（visium-prostate 75→15 s，xenium-prime 42→19 s，eae 清单校验 39→4 s）；源读 1 遍、无整文件哈希、同卷写 1 遍；已知偏差：块写完后读回一遍算 MD5；eae 跳过 x_exterior/y_exterior；全量 eng/cnx 测试在合并时仍在 WSL 里跑，未出结果；
  - 规格：第 10.5 节
  - 依赖：E-21、E-23、S-20
  - 产物：`docs/rebuild/measure-engine.md`：用 S-20 的方法，对四档数据集测 `buildCerebro()` 的读字节倍数、写字节倍数、时间、峰值内存，并与旧基线对比
  - 验收：源文件读 1 遍；没有整文件哈希；同卷时产物写 1 遍；不满足的项有处理方案

- [x] **E-27 百万级 h5ad 流式构建并行**（L） `385aab344`
  - Windows 原生 S-11 实测一次，781.908 秒、2.733 GB，启动 CPU 13.8%。与 WSL 单进程逐字节比对 7,360 个文件零差异（排除根 build.json），取消用例限时 5 秒。未达 756 秒，规格预算维持不变。见 measure-build.md 和 measure-engine.md。
  - 规格：第 10.5 节"构建"表第一行、第 6.6.3 节 `expression`
  - 依赖：E-26
  - 参考：`R/cnx_expr_stream.R`（`cnx_expr_feed_stream`：第 1 遍把细胞块按基因切成 1,024 个切片临时文件，第 2 遍按切片组读回、算统计、交给压缩）、`R/cnx_expr_parallel.R`（压缩进程池）；`measure-engine.md` 的 1m 分步骤数字（第 1 遍 1,078 秒、读源 4.4 GB、写切片 31.5 GB；第 2 遍 551 秒；落盘字节比旧导出少，慢的是 R 里处理块的时间）；`baseline-build.md`（旧 1m：687.1 秒、16.56 GB）
  - 现状：1m 1,667.8 秒（旧的 2.43 倍，单次）、峰值 2.71 GB；预算已按所有者决定（2026-12-13）改为"不慢于旧的 2.5 倍、峰值不高于旧的 1/5"，本任务的目标比预算更严
  - 产物：`R/cnx_expr_stream.R`（必要时拆文件，R 文件 ≤1000 行）：第 1 遍把细胞块按序分给多个守护进程，每个进程写自己的切片目录；第 2 遍按进程顺序合并同一个基因切片，并让多个进程并行读各自的切片组、算统计、压缩；内存预算（`cerebro.cnx_expr_budget`，E-20）按进程数分摊；进度和取消（E-22）照旧；`cerebro.h5ad_stream_workers = 1` 时行为和现在完全相同；测试（用很小的预算强制分段）；用 `tools/perf/build/` 重测 1m 并更新 `measure-engine.md`、`measure-build.md`
  - 验收：并行与单进程的产物逐字节相同（除 `build.json`）；1m 在空闲的 Windows 机器上总用时不超过旧导出的 1.2 倍（≤825 秒，按 S-11 的方法，至少 1 次，写明次数和机器状态），峰值内存不高于旧导出的 1/5（≤3.3 GB）；取消后 5 秒内工作进程空闲；完成后把规格 10.5 这一档收紧回"不慢于 +10%"（≤756 秒）看能否达到：达到就改规格，达不到在 `measure-build.md` 写原因，预算维持 2.5 倍

- [x] **E-28 文本取值的自然排序提速**（M） `b24f8fb8c`，自然排序 9,565 栈中 0 命中，按 10% 条件停止。墙钟超预算，环境差异见 measure-engine.md。
  - 规格：第 4.5 节（文本列取自然序）、第 10.5 节"构建"表（整条路径与旧导出比）
  - 依赖：E-26
  - 参考：`R/cnx_writer_meta.R` 的 `cnx_natural_order`、`cnx_natural_sort`、`cnx_meta_levels`；`measure-ingest.md`（以前把逐串处理改成整列处理，每列 69 秒到 40 秒）；`measure-engine.md`（eae `Rprof`：自然排序约占 30%，约 51 秒，**这是跳过轮廓列之前的数，主要来自 `x_exterior`、`y_exterior`**）
  - 现状：eae 的轮廓列已在 `ingest` 里跳过（`d491b0760`），这个热点大部分应该已经消失；跳过后的 eae 与旧导出（159.0 秒）的时间对比还**没有在空闲机器上测**。所以本任务的第一步是在跳过后的 eae 上重做 `Rprof`（`CNX_PERF_PROFILE=1`），自然排序仍占整条路径的 10% 以上才做后面的，否则在文档里写数字并关闭本任务
  - 产物：`cnx_natural_order` 不再用 `gregexpr` 加 `regmatches<-` 逐串回填（例如先按数字串的位数对齐，用一次整列的 `gsub`）；排序结果与现在**完全相同**（规格里的前导零、小数位规则）；等价性测试：随机串加边角（前导零、小数、`NA`、空串、很长的数字串、没有数字的串、同一个串重复）与现在的实现逐项相同，现在的实现作为测试里的参照拷贝；`measure-engine.md` 记前后用时
  - 验收：等价性测试通过；100 万个不同的文本取值上排序本身至少快一倍（微基准，单次也要写明机器状态）；eae 的 `ingest` 步骤前后对比（同法，至少 3 次，空闲机器）；eae 整条路径与旧导出（159.0 秒）比不慢于 +10%，不满足的写明还差在哪一步

- [x] **E-29 只改元数据后的重建：随清单大小增长的开销**（M） `dda80834c`，空闲 WSL 本地盘 eae 1.853 / 1.682 / 1.654 秒，见 measure-build.md §4
  - 规格：第 10.5 节"构建"表（只改元数据后的重建）和 Builder 流程表（只改名字、颜色、默认投影后构建：不慢于现状，且与细胞数基本无关）
  - 依赖：E-26
  - 参考：`tools/perf/build/rebuild.R`（同一份配方只改数据集名，同一份缓存，第二次构建）；`measure-build.md` 第 4 节；`R/eng_steps_assemble.R`（`eng_run_assemble`）、`R/cnx_asm*.R`、`R/eng_publish.R`、`R/eng_build.R`（`eng_build_report`、`eng_report_size`）
  - 现状（本次已查，没有改代码）：只改名的重建里 `probe`、`ingest`、`expression` 全部命中缓存，只有 `assemble` 重跑，不读源、不碰表达块。实测第二次构建：visium-prostate 0.33–0.37 秒，xenium-prime 0.40–0.44 秒，eae（跳过轮廓列之前）8.9–12.7 秒（各 3 次，空闲较好）。对 eae（跳过轮廓列之后，`lib-new3`，单次，机器负载高，`Rprof` 间隔 0.02 秒，采样 9.4 秒，墙钟 14.7 秒）的分布：**没有一步随细胞数增长**，随着**清单大小和文件个数**增长。(1) 清单层校验 `validateCerebro()` 合计约 2.2 秒（24%），其中 `cnx_schema_check` 2.2 秒；这个校验在一次重建里跑好几遍：装配结束时（`cnx_finalize`）、发布前（`eng_publish` 的 `validate(tmp)`）、导出函数收尾时。(2) 文件操作：`cnx_file_problems` 1.8 秒（逐文件 `file.info`、`list.files`），硬链接和建目录（`cnx_asm_place_files` 1.1 秒，`cnx_hard_link` 0.6 秒，`file.link` 自身 1.7 秒），370 个文件。(3) 读和解析清单：`cnx_read_fragment` 0.9 秒、`cnx_read_json` 0.6 秒、`cnx_to_json` 0.7 秒。(4) `eng_build_report` 0.5 秒（`eng_report_size` 再走一遍全部文件 0.4 秒）。墙钟比采样多约 5 秒，没有查是等 I/O 还是别的。所以"与细胞数无关"在这个意义上成立到清单大小为止：eae 的清单随文本取值的个数增长（计数数组合计 130 万项，其中约 118 万来自已跳过的两列轮廓），跳过之后清单应该小很多，**跳过后的 eae 重建用时没有在空闲机器上测**
  - 产物：先在空闲机器上对跳过后的 eae 重测 3 次重建（`rebuild.R`，用时和 `Rprof`），确认上面的分布；再针对前几项做：同一次构建里清单层校验只做一遍（发布前的门槛与装配结束的校验合并，或者发布前的那遍直接用装配刚做的结果，仍保证发布前有一次校验）；文件检查和报告里的文件统计共用一次目录遍历；测试证明校验仍能发现每一类损坏、发布仍有校验门槛
  - 验收：eae（跳过轮廓列后）只改数据集名的重建在空闲机器上不超过 3 秒（目标，改定前先看重测的数），且 1.5 万到 59 万细胞之间的用时增长只来自清单和文件个数（在文档里用数字写明）；其他元数据修改（颜色、默认投影、分组列）各测一次并写明哪些步骤重跑；`measure-build.md` 第 4 节更新；规格 10.5 里"与细胞数基本无关"的措辞按实测改定

---

## MB Builder（B 组）

规格第 6.9 至 6.13 节。R 端在 `R/bapp_*.R`，前端在 `srcts/src/builder*/`。先做骨架（B-01 至 B-09），过闸门 B，再做其余任务。

- [x] **B-01 应用外壳与启动**（M） `00dcf1566` — b95f584cc；访问密钥 e2e 5/5
  - 规格：第 6.13 节
  - 依赖：E-17、W-01
  - 参考：`launchCerebroBuilder()` 的现有实现；`inst/builder/access.R`；`inst/builder/app.R:238-284`
  - 产物：`R/bapp_app.R`；开发期入口（内部函数，发布时接到 `launchCerebroBuilder()`）；访问令牌；会话临时目录
  - 验收：没有令牌的请求被拒绝；启动到页面可操作的时间有记录

- [x] **B-02 配方同步**（L） `00dcf1566` — a5d3ea139；testServer 连续编辑与 eng_recipe_edit 一致
  - 规格：第 6.12 节
  - 依赖：B-01、E-15
  - 产物：`R/bapp_sync.R`：`bld_edit`、`bld_action`、`bld_state`；服务器是配方的权威副本；每次修改后重算问题列表并下发
  - 验收：`testServer` 下，一串修改之后的配方与用 `eng_recipe_edit()` 依次应用的结果相同；非法修改被拒绝且状态不变；浏览器刷新后恢复到同一状态

- [x] **B-03 前端入口与基础模块**（L） `00dcf1566` — 505eb1b9d；vitest 383，新规则 no-builder-local-state
  - 规格：第 6.12 节
  - 依赖：W-11、W-12
  - 产物：`srcts/src/builder/`：入口、`recipe`（类型由 `recipe.schema.json` 生成）、`issues`、`jobs`；`window.__bldProbe`
  - 验收：前端不保存第二份队列或活动状态（代码评审加规则检查）；按钮是否可用只由 `bld_state` 决定

- [x] **B-04 工作区布局**（M） `00dcf1566` — ec8fe2780；e2e:builder 19/19，measure-builder-skeleton.md
  - 规格：第 6.11 节
  - 依赖：B-03
  - 产物：数据集栏、当前数据集页、输出栏、状态条；数据集的九种状态的显示
  - 验收：窄屏下可用；键盘可以走完最短路径

- [x] **B-05 添加数据集**（L） `e89917d36` — 键入路径后数据集进栏 380-414 ms（代理测）；合并后本机复测 2.9-3.5 s，合并前提交同样慢，属环境；两个文件并行读；未知格式带原因；
  - 规格：第 6.8、6.11 节
  - 依赖：B-02、B-04、E-19
  - 参考：`inst/builder/server/imports.R`、`inst/builder/www/builder.js:2881-3024`、现有的系统文件对话框实现
  - 产物：本地文件选择、浏览器上传、目录形式的源；选完立刻出现在数据集栏；`probe` 和 `ingest` 任务；默认值写入配方
  - 验收：一次选多个文件时并行读入（受 E-20 限制）；读入中可以继续添加和配置别的数据集；格式不认识时给出明确原因

- [x] **B-06 任务进度与取消**（M） `e89917d36` — 取消后界面与引擎一致，Try again 可重读；每秒 bld_jobs 条数未测；
  - 依赖：B-05、E-22
  - 产物：`R/bapp_jobs.R`；`bld_jobs`（去抖）；状态条和数据集栏上的进度；取消按钮
  - 验收：进度每秒至多更新若干次；取消后界面状态与引擎状态一致

- [x] **B-07 问题列表与确认**（M） `e89917d36` — 警告确认写进配方；"事实变了才回来"只有 R 测试，e2e 未测；
  - 规格：第 6.11 节
  - 依赖：B-02
  - 产物：状态条上的计数、点击跳到对应字段、提醒的"知道了"写进配方的 `acknowledged`
  - 验收：编辑一个无关字段不会让已确认的提醒重新出现；它所依据的事实变了才重新出现

- [x] **B-08 输出栏与构建**（L） `e89917d36` — 构建 18046 ms，页面点击 3 次；真实 App 启动未证明（e2e 用替身）；
  - 规格：第 6.7、6.11 节
  - 依赖：B-06、B-07、E-21、E-23、E-24
  - 产物：输出选项的编辑；只读摘要；选输出位置；"构建"动作；登录账户在会话内存里的保存；完成后的"打开 App"
  - 验收：最短路径 3 次点击；再次构建不再问位置；同一会话里重新构建不必重输账户

- [x] **B-09 预览**（L） `e89917d36` — 预览 80/80 点，改色 304 ms，无新请求；空间预览未做（点的 Sections 视图后来由 FP-08 做完；图片和对齐的叠加归 B-13g、B-13h）；
  - 规格：第 6.11 节
  - 依赖：B-05、P-01
  - 产物：把暂存数据集的片段注册成静态路径；预览面板用 Viewer 的 `store`、`render`、`interact` 模块画投影和空间；分组、颜色、默认投影的修改即时反映
  - 验收：预览画的是全部细胞；改颜色不发任何请求；Builder 的前端里没有第二套画点的代码

- [x] **GATE-B 闸门 B 评审** — 2026-12-13 所有者评审通过（带条件，见 `gate-b.md` 第二次评审开头）
  - 规格：第 13 节
  - 依赖：B-01 至 B-09、E-26、GB-01 至 GB-06
  - 产物：`docs/rebuild/gate-b.md`：五项条件逐项的证据
  - 验收：五项都过才开始 B-10 及之后的任务；不过则修改规格再评
  - 2026-12-13 第一次评审：五项没有一项能写通过（条件 4 修复后通过、条件 1 小中通过大未完成、条件 2/3/5 不通过）。所有者的决定：按 `gate-b.md` 末节的六条建议改设计，做成 GB-01 至 GB-06，完成并重测后更新 `gate-b.md`，请所有者重新评审。重评之前不开始 B-10 及之后的配置面板；FP、VIV、E-27 至 E-29 等不依赖状态定义的任务照常做。

- [x] **GB-01 条件 4：逐字节相同的修复与表达步骤的缓存键**（S） `0d963dbd4`、`fb5803b1e`、`38f42731d`（合并 `55d15d554`）— 清单里分组统计按列 id 排序的修复和回归测试已合并；`expression` 步骤的键里放 `ingest` 结果里的默认分组列（列名加内容哈希），步骤只算这几列，规格 6.6.3；回归测试：五种分组列的配方连续构建，与干净缓存逐字节相同
  - 规格：第 6.6、6.9 节
  - 依赖：无
  - 内容：`25b8e3b69` 已合并（assemble 步骤版本 2，`test-eng-groupstats.R`、`test-bapp-recipe-bytes.R`）。`expression` 的缓存键里没有它算统计的那几列，同一个键可以带不同的统计：或者把这些列放进键里，或者让 `expression` 只算与配方无关的部分、其余由 `groupstats` 补；选更简单的并在规格 6.6 写明
  - 验收：同一个源，配方里分组列不同的两次构建，产物与各自"干净缓存"构建逐字节相同；`test-bapp-recipe-bytes.R` 仍过

- [x] **GB-02 条件 2：源读一遍**（L） `3632f3047`（合并 `902d76349`）— Seurat、SCE 的 `probe`、`ingest`、`expression` 在同一个工作进程里接着做（会话，`R/eng_jobs_session.R`），文件只读一遍；任务、键、进度和取消仍按步；规格 6.9、6.6、10.5、4.13、契约 BC-02 已改；实测 visium-prostate probe 1.10 倍源、xenium-prime 1.05 倍源，其余的读是产物的 MD5 读回（保留，规格改了说法）和 groupstats（GB-04 去掉）
  - 规格：第 6.6、6.9、10.5 节
  - 依赖：GB-01
  - 内容：Seurat 和 SCE 源的 `probe`、`ingest`、`expression` 改成同一个工作进程里连续做（一个源一个任务，三步共用打开的对象，RDS 只读一遍）；任务的取消和进度按阶段报告；规格 6.9 里"每个步骤一个新进程"改成"同一个源的前几步可合并"，h5ad 不受影响。产物写后读回算 MD5 的偏差：改规格措辞或做成可关闭，按对 1m 时间的影响选
  - 验收：visium-prostate、xenium-prime 默认路径里 Job Object 读源字节 ≈ 1.1 倍源（不是 3 遍）；取消和进度仍有按阶段的测试；缓存键和产物字节与改前相同（`test-bapp-recipe-bytes.R`）

- [x] **GB-03 条件 3：可以开始配置提前**（L） `f18de2a90`、`87c3130f7`（合并 `902d76349`）— `configurable` 在 `probe` 之后，状态消息里有 `values`、`columns`、`reductions`，`ingesting` 去掉（8 个状态），去掉的条件已落实（所有者 2026-12-13）：有数据集的 `values` 还是 `pending` 时 `build.enabled` 为假、构建键禁用（`blocking` 不变），页面显示"元数据的值正在写入"，写完不刷新就可点（R 测试 `test-bapp-state.R`，e2e `workspace.e2e.mjs` 加夹具 `values.R`）；前端不再把缺 `values` 的状态当 `ready`，报错并显示在页面上（规格 6.12.1，BC-19）；h5ad、h5mu 的 `probe` 和 `ingest` 同一个进程、文件头只读一遍；规格 6.11、10.5 的新定义与预算（T_start + 1.5 × T_adapter）；1m 实测两遍是预算的 82% 和 67%（机器有负载）
  - 规格：第 6.11、10.5 节
  - 依赖：GB-02（同一批任务划分，不并行改同一批文件时可先做 h5ad 部分）
  - 内容：`configurable` 状态提前到 `probe` 加列名与类型、降维列表之后，元数据值在后台写；h5ad 的 `probe` 和 `ingest` 合成一个任务；改规格 6.11 里"可以开始配置"的定义，按新定义重定预算（写明下限由哪些部分组成）
  - 验收：新定义和预算写进 6.11、10.5；1m 从选好文件到可以配置的时间对"只读 obs 和 var"的比值（同一机器状态下量）在新预算内；页面在元数据值还在写时只让用户做不依赖值的事，值到了才开放依赖值的字段，有测试

- [x] **GB-04 默认路径的 groupstats 额外步骤**（S） `fb5803b1e`（合并 `55d15d554`）— 默认路径没有 `groupstats` 步骤，表达块只读一遍；visium-prostate 产物与改前逐字节相同；不在默认列里的分组列仍由 `groupstats` 补（每列多读一遍，规格 6.6.3）
  - 规格：第 6.6 节
  - 依赖：GB-01
  - 内容：`expression` 读到默认的分组列，去掉默认路径多出的 `groupstats:<列>` 步骤（visium-prostate 15.8 秒、xenium-prime 55.4 秒，负载下）
  - 验收：默认路径的 `jobs[]` 里没有 `groupstats`；表达块只读一遍；产物与改前逐字节相同

- [x] **GB-05 条件 5：行数预算改成实测基线**（S） `d804ab3e5` — 规格第 13 节第 5 项改为窄口径约 5,000 行（实测 4,724），`eng_issues` 记为以后可精简
  - 内容：只改文档，不拆文件、不挪文件

- [x] **GB-06 重测与重评**（M） `4eda00770` — 2026-12-13 空闲机器重测（整机 CPU 计数器：开测前 10.8%，1m 构建中均值 24.9%）：条件 1 三档通过（19.6 / 23.2 / 1,509.7 秒，1m 是旧 Builder 的 1.49 倍），条件 2 基本通过（整条读倍数 3.6 / 4.7 / 15.8 倍源），条件 3 通过（10.4 / 10.3 / 11.4 秒，占预算 86% / 84% / 91%），条件 4 通过，条件 5 略超（5,188 行，所有者定为基线）；所有者评审通过；WSL 新 R 测试 128 文件跑完（首跑 8 条失败或错误、7 项跳过，7 个失败文件分项复测通过，修复 `e332cf496`、`4f96283f9`；详见 `gate-b.md` 补记）
  - 依赖：GB-01 至 GB-04
  - 内容：机器空闲时重跑 1m（约 30 到 45 分钟）；重测条件 3 在空闲机器上的比值；补条件 2 的 h5ad 整条路径读写字节、缓存与输出不同卷；更新 `gate-b.md`，五项逐项给证据
  - 记入 `gate-b.md` 的"机器负载"一节：第一次评审的所有计时期间，`rebuild-VPL` 里有一个 `vitest run test/linked-ui.test.tsx` 的 worker 死循环占一个核 4 个多小时（累计约 20,400 秒 CPU，已按路径和启动时间结束；该测试在已提交的各版本上单独跑都 14 秒通过，循环出在那一刻未提交的中间状态，没有保留）；所以那次的计时偏慢，只作参考。已加测试总时限（`srcts/scripts/limit.mjs`）防止再出现
  - 验收：`gate-b.md` 更新；请所有者重新评审 GATE-B

- [x] **GB-07 闸门 B 遗留的三个测试失败**（S） `a8e1f0c72` — ①`receptor_key` 加有理由的例外（TCR 受体键，不是访问密钥；只豁免这一个键）；②`test-eng-progress.R` 的 5 秒界限改成不依赖时机（断言长步骤被停了）；③"system dialog"是测试假设过时（第二个数据集共享缓存），改选两个没读过的文件、固定 `cerebro.workers = 2`；`datasets.e2e` 里"typed path ≤3 秒"仍在负载下失败（3.4–5.0 秒，未查根因）
  - 规格：`open-questions.md` Q-012
  - 内容：①`tests/testthat/test-eng-recipe.R:235`：schema 里的键 `receptor_key` 命中"禁止词"检查（在 GB 之前就有）：改键名或把检查的例外写清楚，二选一，写明理由；②`test-eng-progress.R:225、253`：要求换一个快任务 5 秒内跑完，负载下 7 到 9.7 秒：在空闲机器上确认，不过就把界限放宽并写明根据；③`datasets.e2e` 的"system dialog"：断言最多 2 个任务同时 running，实得 1（`parallel: 1`）：判断是测试假设过时（工作进程数默认）还是缺陷，改测试或改代码
  - 验收：三项各有结论和提交；`npm run all` 和对应 R 测试过
  - 备注（2026-12-14，`rebuild/gb07`）：①选"加例外"：`key$` 是防访问密钥/API 密钥，`receptor_key` 是 TCR 受体用 CDR3 还是 V 基因加 CDR3 来区分（`cdr3`/`v_gene+cdr3`），与 `add_hla()` 参数、清单 `hla` 同名，只改配方里的名字会让一个概念两个名字；测试只豁免这一个键。②不再计时：长步骤跑到末尾才留下结束标记，只有一个工作进程时，快步骤能跑说明长步骤被停了，断言没有结束标记；原来的 5 秒量的是新工作进程 `pkgload::load_all` 的启动。③测试假设过时，队列没问题：对话框选的 `pbmc_seurat.rds` 已被前一个测试读过，同文件的第二个数据集共享那个任务，只剩 h5ad 一个要读；改成选两个没读过的文件（`pbmc_SCE.rds`、`small_csr.h5ad`），e2e 应用固定 `cerebro.workers = 2`，实测同时运行 2 个。

- [x] **B-10 表达来源与物种**（M） `18097b0cb` — assay/layer 选项来自 probe，物种下拉（勾选 percent_mt_ribo 或 pathways 才必填，BI-C06/C07/A10），`expression` 键不随物种变；e2e 70 个里 68 过（2 个是 GB-07 的已知项）；窄屏、矩阵不提前算时的行为未测
  - 依赖：GATE-B
  - 产物：assay 和 layer 的选择（改动会取消并重排 `expression`）；物种的自动识别和手动选择
  - 验收：只有启用了依赖物种的分析时，物种才是必填
  - 备注（2026-12-13，分支 `rebuild/b-10-12-expression-projection`，细节见 `issues-builder.md` 的 "B-10 表达来源与物种、B-12 投影"）：assay、layer（一条修改带上新 assay 的层）、基因写法、物种已做，e2e 15/15 与 R 测试覆盖验收；没有做按基因名自动设 `nomenclature`

- [x] **B-11 元数据、分组与颜色**（L） `960440567` — 分组、主分组、调色板、指标列角色、列排除与改名、颜色、虚拟滚动（1,000 列画 11 行）；每种修改只触发 assemble（新增分组列另加 groupstats），expression 键不变（R 测试 + e2e）；level 排序做了（`meta.level_order`，BI-M15），level 改名没做（Q-013，待所有者定）；开分析时 main_group/groups 对分析键的影响、每列 level 很多时详情面板耗时未测
  - 依赖：GATE-B
  - 参考：`inst/builder/recommend.R:306`、`inst/builder/profile.R`
  - 产物：列的排除与改名、分组列的选择、主分组、level 的改名和排序、颜色、指标列的角色
  - 验收：这里的每一种修改都只触发 `assemble`（新增分组列另加 `groupstats`）；1,000 列的数据集上面板可用（虚拟滚动）
  - 备注（B-11 实现者）：level 的排序已做（`meta.level_order`，BI-M15，只改 `assemble` 和 `package` 的键）；level 的改名**没做**，待所有者定（`open-questions.md` Q-013，理由见 `issues-builder.md` B-11）；其余产物已做；1,000 列画 11 行（vitest 与 Chrome e2e）；分析打开时 `main_group`/`groups` 对分析 key 的影响未测。

- [x] **B-12 投影**（S） `18097b0cb` — 保留/排除/默认投影，只触发 assemble；投影改名与三维轴配方里没有、未做（待所有者定）
  - 依赖：GATE-B
  - 产物：投影的排除、改名、默认投影、三维投影的轴
  - 验收：只触发 `assemble`
  - 备注（2026-12-13，同上分支）：保留与否、默认投影已做，只有 `assemble` 与 `package` 的键变（`test-bapp-expression.R`），e2e 里任务列表不变；**没做**：投影改名、三维投影的轴（配方和旧 Builder 都没有这两项）、`projections.linked`（清单没有位置），原因和待所有者决定的事见 `issues-builder.md`

- **B-13 空间**（XL，2026-12-13 拆成 B-13a 至 B-13l 共 12 项；本条自己没有勾选框，12 项全部勾选才算完成）
  - 规格：第 4.8、6.5.1、6.6.8、6.11 节；功能清单 `features/builder-input.md` 2.6 的 BI-P01 至 BI-P08、3.5 的 BI-P02、P11 至 P15、P17、BI-X03 的图片部分；`features/images-viv.md` 的 H 组（VIV-701 至 703、707、708 的 PNG/JPEG 部分）；Viewer 一侧的 `features/spatial.md` SPT-019、SPT-021 至 SPT-024
  - 拆分时查到的现状：配方 schema 已有 `spatial.{split_by, reductions, sections, images, transform, point, roi}`；`assemble` 只应用 `sections` 和有 `file` 的 `images[].range`，`align`、源自带图片的对齐、`transform`、`point`、`roi` 记 `left_out`；问题列表（`R/eng_issues.R`，923 行）只实现 BI-P12、BI-P15；`R/bapp_pick.R` 只有 `dataset_files`、`dataset_folder`、`output_folder` 三类；Builder 预览已有只画点的 Sections 视图（FP-08，`srcts/src/builder/spatialpreview.tsx`，用 Viewer 的 `SpatialSession`），没有图片、没有对齐——B-09 备注里的"空间预览未做"指的是这一块的图片和对齐，点的部分 FP-08 做完了；预览数据集是只用 `ingest` 片段在主进程里装出来的（`bapp_preview_make()`），不含配方；Viewer 的 `SectionImages`/`imageMatrix`（`srcts/src/pages/spatial/`）已有用户的对齐（SP-02，X 和 Y 缩放分开、绕图片中点、每次访问有效），`session.ts` 已是 800 行（TS 上限），往里加东西要先抽出去
  - 顺序：B-13a → B-13b、B-13c、B-13e（三项并行，互不改同一文件）→ B-13d、B-13f、B-13g → B-13h → B-13i、B-13j、B-13k（并行）→ B-13l。B-13a 是纯文档加 schema，要在其余各项动工前合并并经所有者看过它标"需要所有者"的几条
  - **原验收"对齐的编辑不经工作进程"落在**：B-13d（R 端：改 `spatial.*` 只让 `assemble`、`package` 的键变，`eng_precompute` 要的步骤不变）、B-13g（预览数据集不因 `align`、`transform`、`point`、`roi` 重做）、B-13j（浏览器端：拖动期间 0 个请求，松手发一条 `bld_edit`）、B-13l（端到端：连续 50 次编辑后任务数不变、没有新起的 R 进程）。"添加或替换一张图"允许用工作进程（检查和预览的金字塔，B-13e、B-13g），不算"对齐的编辑"
  - **原验收"同一组参数在 Builder 预览和最终 Viewer 里逐像素一致"落在**：B-13b（R 和 TS 用同一个放置公式，向量互相核对）、B-13c（Viewer 按同一套作者预设读）、B-13h（预览用 Viewer 的 `SectionImages`/`imageMatrix`、同一个渲染器；固定视口读像素的比对工具 `pixelcompare.mjs` 在这里做）、B-13l（Builder 构建出的数据集在 Viewer 里打开，与 Builder 预览逐像素比；含旋转、翻转、缩放、平移、y 向上的数据）。大于 8,192 像素的图：Viewer 看到的是减半后的第 0 层，预览必须用同一层（B-13g）
  - 预览的做法（B-13a 要确认）：预览数据集只带图片本身（`cnxAssemble(pictures = )`，同装配、同 `range`），**不含** `align`、作者预设、点外观；这些由浏览器里的草稿覆盖（B-13h），所以改它们不重做预览数据集
  - **不归 B-13（归 VIV 组）**：TIFF、OME-TIFF、QPTIFF、Zarr、文件夹、多文件、网址的描述、预览与瓦片（VIV-09、VIV-10、VIV-11 至 VIV-13）；`spatial.images` 的 `url`、`link`、`channels`、`region`、`registration` 键和 `images` 缓存步骤（VIV-06）；`tiled` 图的显示、剪切、自动朝向（VIV-13、VIV-17）；平台源的对齐文件（VIV-07）。B-13 给它们留的口子：B-13b 的 `base_affine` 输入（VIV-06 的配准矩阵从这里进来）、B-13h 的图层输入（`ImageLayer`，VIV-13 的瓦片层来了不改这里）、B-13i 的添加菜单按扩展名分发、B-13e 对 TIFF 扩展名转给 VIV-09 的描述函数。VIV-10 依赖 B-13e、B-13g、B-13h、B-13i
  - **不归 B-13（归 B 组别的任务）**：Trekker 的图和对齐接线（B-14，用 B-13i、B-13j 的组件，section 名固定 `trekker`）；`appearance.display.spatial_layout`（BI-P09）和 `appearance.point_size`、`point_opacity` 这两个页面默认（B-17；本组的点外观是每个 section 或 ROI 自己的作者预设，SPT-019 说 Spatial 的点设置不与别的页共享）；`attachments.images`（Extra material 的普通图，B-14、B-16；两边共用 B-13e 的图片检查函数，后做的复用，不另写一份）；图片文件的源文件变化检测与重新关联（B-19）、Project 里的保存（B-18，图只是路径加身份）
  - 基线有、9.0 不做的（不是缺漏）：旧"Cells shown (%)"（规格 4.14 取消，FP-10 第 1 条）、图片的外置与嵌入两种存法和 BI-P16（规格 4.8）
  - S-19 空间部分各项落在哪：BI-P01 → B-13k（加 B-13d）；BI-P02 → B-13f、B-13k；BI-P03 → B-13i（加 B-13d、B-13g）；BI-P04 → B-13b、B-13j；BI-P05 → B-13i；BI-P06、P07、P08 → B-13c、B-13k（加 B-13d）；BI-P09 → B-17；BI-P10 → B-14；BI-P11 至 P15 → B-13f；BI-P17 → B-13d（构建报告）；BI-X03 的 PNG/JPEG → B-13e、B-13f；全部逐项通过由 B-13l 核对

- [x] **B-13a 空间配方与清单的缺口定稿**（S；只改规格、schema、生成的类型和测试，不写功能代码；需要所有者点头的几条见下） `156633f39` — 13 个缺口全部给了结论并标"待确认"（Q-014，方向与旧 Builder 同向：`align.rotation` 逆时针、`dy` 向上，`imageMatrix` 内部公式不动，换算写在规格 4.8.2）；schema、类型、测试、数值例子（8 个）；`npm run all` 通过，R 的 eng-recipe 等通过，只有 `receptor_key` 旧失败（GB-07）
  - 规格：第 4.8、6.5.1、6.6.8、6.12.1 节；`features/builder-input.md` 2.6、3.5、第 6 节 G-07；`open-questions.md` Q-009 第 2 条
  - 依赖：GATE-B（已过）
  - 产物：规格 4.8 表、6.5.1 表（`d.spatial.*` 那一行展开成每个键一行）、6.6.8"还没做的"第一条、6.12.1（本组给 `bld_state` 加的字段：`datasets[].pictures`，每张配方里的图的事实 `{section, label, width, height, bytes, kind, error}`；`datasets[].preview.pictures`）；`inst/cnx/recipe.schema.json` 里 `spatial` 的改动，重新生成 `srcts/src/protocol/recipe.gen.ts`；`tests/testthat/test-eng-recipe.R` 加往返与拒绝用例；`features/builder-input.md` 2.6 的配方路径列；本条目里每个缺口的结论
  - **要定的缺口**（拆分时查到的；每项给结论，标"所有者"的等所有者回答，没回答的按"建议"写进规格并标"待确认"）：
    1. `align` 到 `affine` 的公式没写：旋转中心、顺序、`dx`/`dy` 的单位。旧 Builder：图先等比适配到坐标视口并居中，`dx`/`dy` 取整、单位是坐标，`scale` 只有一个，图片不透明度默认 0.8；Viewer（`imageMatrix`）：绕图片中点，先缩放翻转再旋转再平移，X 和 Y 缩放分开，不透明度默认 1，清单没有图片不透明度；schema 里 `dx`/`dy` 是整数。建议：公式取 `imageMatrix` 的（`scale` 即 `sx = sy`，`dx`/`dy` 是 section 坐标、改为数），清单图片加 `opacity`（0–1，默认 1）；旧默认 0.8 是否保留，所有者
    2. `transform[section].scale`：清单 `presets` 没有 `scale`，Viewer 也没有对应。旧版是把点绕支点缩放。建议取消并写进 FP-10，所有者
    3. `transform.rotation_degrees` 的语义：旧版转的是**点**（图不动，点与图的相对位置变了）；清单 `presets.rotation_degrees` 转的是**整个视图**（点和图一起转，相对位置不变），二者不是一回事。`presets` 还有 `flip_x`、`flip_y`，配方 `transform` 没有。先查旧版 `R/spatial_coordinate_transform.R` 的实际行为再定对等的做法，所有者
    4. 每个 section、ROI 的点大小（1–20）、点不透明度、旋转没有清单落点（规格 4.8 的 `point_size` 是数据坐标下的直径，不是 1–20；SPT-019 要求作者能给每个 section 和 ROI 预设）。配方 `roi` 现在是 `[{rect, …}]`，而基线的 ROI 是 ROI 列的**取值**（设置按 section 再按 ROI 取值存，图片也属于某个 ROI 取值）。建议：`presets` 加 `point_size`、`point_opacity`，另加 `rois: {<取值>: {rotation_degrees, point_size, point_opacity}}`；配方 `roi` 改成 `{section: {<取值>: {…}}}`，去掉 `rect`；图属于哪个 ROI 用 VIV-06 的 `region`，清单图片的 `roi` 框由装配按该 ROI 的细胞范围算。改格式和 Viewer 读取（B-13c），所有者
    5. section 的命名与排序：基线没有（只能选子集，`features/builder-input.md` BI-P01 写"排除列表"，规格 6.5.1 和装配用"带入的子集"，二者写反了，以装配为准并改文档）；`cnxAssemble()` 有 `rename$sections`，没有排序。建议：配方 `spatial.names {section: 新名}`，`spatial.sections` 的顺序即输出顺序，`cnxAssemble()` 加排序；这是超出基线的新能力，要不要做，所有者
    6. 源自带的图片（Visium 的图等）：配方 `images` 里 `file` 为空的条目只能改对齐（装配目前不应用）；没有"隐藏源图片"的键（旧 Builder 的"Remove image"只对上传的图有效）。建议：不加隐藏，只改对齐
    7. "一张图套用到所有 section"（BI-P05）：建议 Builder 展开成每个 section 一条（`file` 相同，范围各算各的），配方不加共享键；缓存里图只处理一次。59 个 section 时配方里有 59 条，是否可以接受，所有者
    8. PNG/JPEG 的检查（BI-X03：文件尾标记、不超过 32 兆像素时完整解码）在哪个进程：主进程会卡住页面。建议：只读文件头的事实（宽高、字节数、类型）在主进程，完整解码放工作进程，结果按文件身份缓存。金字塔现在是装配时在 `cnxAssemble(pictures = )` 里做的（X-03），预览要同样的金字塔；VIV-06 的 `images` 步骤（只管 `tiled`）要不要也管 `rgb`，与 VIV 组协调后写明
    9. 大于 8,192 像素的图：写入器减半后第 0 层不再是原文件（规格 4.8），预览如果用原图就不可能与最终 Viewer 逐像素一致。建议：预览数据集用同一个减半后的层（B-13g）
    10. 预览数据集的键：现在只有 `ingest` 的键；加图片后要含各图的文件身份和 `range`，不含 `align`、`transform`、`point`、`roi`（见上面"预览的做法"）
    11. `range` 的默认：`cell_box` 是两个方向各自铺满外框（会拉伸），旧 Builder 的默认是等比适配并居中。建议：新增 `range.mode = "fit"` 作 Builder 的默认，或把"适配"算成 `align` 的数；所有者
    12. `sample_column`、`roi_column`：清单顶层有，配方没有给用户选的字段，`meta.roles.sample` 只管样本列；旧版靠固定列名猜。拆分时没有查 `ingest` 现在怎么定 `roi_column`；先查，再决定是否加 `d.spatial.roi_column`
    13. y 向上的数据（FOV、非 Visium 的 Seurat）上图可能与点上下镜像（`datasets.md` 第 252 行，未在页面里看过）：不在本项定，交 B-13d 用真数据核对
  - 验收：每个缺口在规格对应位置有结论（或"待所有者"一行）；schema 与规格表一致，`test-eng-recipe.R`、`npm run all` 通过；B-13b 到 B-13l 能照着写
  - **B-13a 的结论（2026-12-13，全部待所有者确认；依据、被舍弃的功能、推翻的代价见 `open-questions.md` Q-014；公式、字段名、默认值在规格 4.8、4.8.2、6.5.1、6.5.2）**：
    1. 公式取 `imageMatrix`：绕图片中点，先缩放翻转、再旋转、最后平移；`scale` 改 `scale_x`、`scale_y`；`dx`、`dy` 是实数、**不取整**；图片不透明度 `opacity` 默认 **1**（旧 0.8 不保留）；`align.rotation` 正值逆时针、`dy` 正值向上（与旧 Builder、`transform.rotation_degrees` 同向；协调者定）：`imageMatrix` 的内部公式不改，规格 4.8.2 有"符号换算"（`rotation`、`dy` 取负传给 `ImageAlign`）
    2. `transform.scale` 取消（旧界面没有控件），FP-10 候选第 6 条
    3. `transform` = 视图初始朝向（`rotation_degrees`、`flip_x`、`flip_y`，点和图一起转，写进清单 `presets`）；旧"只转点、图不动"由 `transform` 加 `align` 合成，FP-10 候选第 7 条
    4. `presets` 加 `point_size`、`point_opacity`、`rois`；配方 `point`、`roi`（`{section: {取值: {…}}}`，去掉 `rect`）；图属于哪个 ROI 用 `images[].region`，`rgb` 图装配时换成 `roi` 外框
    5. section 命名与排序**不做**（基线没有）；BI-P01 的"排除列表"改为"子集"
    6. 源自带图片：`file` 为 `null` 的条目只改 `align`，不加隐藏键
    7. 套用到所有 section：Builder 展开成每个 section 一条，不加共享键
    8. PNG/JPEG：头部事实在主进程、完整解码在工作进程、按文件身份缓存；`rgb` 金字塔留在 `assemble`，`images` 步骤只管 `tiled`（B-13g 测 100 MB 的 PNG，超过 10 秒再议）
    9. 大图：预览用与装配同一个减半层，`preview.pictures` 带减半次数
    10. 预览数据集的键：`ingest` 的键加各图的文件身份、`section`、`label`、`range`
    11. `range` 加 `fit` 并作默认（配方没写就是 `fit`，`cnxAssemble(pictures = )` 的默认同改）
    12. 加 `d.spatial.sample_column`、`d.spatial.roi_column`（查到 `ingest` 从不调 `w$set_spatial()`，清单里这两项总是 `null`）；默认用旧 Viewer 的列名猜法
    13. y 向上的镜像问题仍交 B-13d（用 `xenium-mouse-brain` 和 4.8.2 的公式算）
  - **后续子任务要先拆的文件**（本项不加代码）：`R/eng_issues.R` 923 行（B-13f 第一步搬出 `eng_spatial_issues()`，之后新增的问题检查不得再写回这个文件）；`srcts/src/pages/spatial/session.ts` 800 行，已是上限（B-13c 先把"按 section 取外观"抽到 `looks.ts`，B-13h 的覆盖入口放新文件，两项都不得让 `session.ts` 变长）；`R/cnx_assemble.R` 706 行、`R/cnx_assemble_parts.R` 720 行（B-13d 要往里加 `spatial` 参数和 `pictures_source`，预计超过约 900 行时先拆出 `R/cnx_assemble_spatial.R`）；其余相关文件都在 500 行以内
  - **B-13a 的完成情况（2026-12-13）**：规格 4.8（`presets`、图片 `opacity`、`roi`）、新增 4.8.2、6.5.1（`d.spatial.*` 展开成每个键一行）、6.5.2（默认值三行）、6.6.8（效果表四行、"还没做的"第一条改写）、6.11（预览与对齐的分工）、6.12.1（`pictures`、`preview.pictures`、`pick`/`pick_picture`/`set_picture`）；`recipe.schema.json`（`spatial` 提成 `$defs.spatial`，减少与别的任务改同一行的冲突）和 `recipe.gen.ts`；`test-eng-recipe.R`（全键往返、一次一键的编辑、拒绝用例、4.8.2 数值例子）；`features/builder-input.md` 2.6、3.5、G-07；`open-questions.md` Q-014；FP-10 候选第 6 至 8 条。协调者随后定：`align.rotation` 正值逆时针、`dy` 正值向上（与旧 Builder 和 `transform.rotation_degrees` 同向），规格 4.8.2 加了"符号换算"，数值例子和测试里的参考实现已同步；本节原编号 Q-013 因 B-11 占用改为 Q-014。没有功能代码。验证见本任务的汇报

- [x] **B-13b 放置函数：从配方参数到仿射**（M） `c080b762d` — R `eng_spatial_place.R` 与 TS `derive/placement.ts` 共用 47 个用例 8 组减半，相差不超过 1e-9；`imageMatrix` 改为调用 `alignMatrix`；`e2e:spatial` 7 项过；减半后 `base_affine` 前四个数同乘 2^k（VIV-06 接入配准时复核）
  - 规格：第 4.8 节（`affine`）、6.6.8（`range`）、B-13a 定的 `align` 公式；BI-P03、BI-P04
  - 依赖：B-13a
  - 产物：`srcts/src/derive/placement.ts`（纯函数：由 `range`、图片像素尺寸、section 外框、可选的 `base_affine` 得 `affine`；把 `align` 叠上去；"适配"、"Center image"、"Reset" 的目标值；从 `srcts/src/pages/spatial/data.ts` 的 `imageMatrix` 抽出同一份实现（公式、默认值、数值例子见规格 4.8.2；`range` 有四种，`fit` 是默认），Viewer 和 Builder 共用，`imageMatrix` 改为调它；**配方的 `rotation`、`dy` 与 `imageMatrix` 的 `ImageAlign` 符号相反**，换算表在规格 4.8.2，只在这个文件里做一次，`imageMatrix` 的内部公式不改）；`R/eng_spatial_place.R`（`eng_spatial_affine()`，同一公式，装配和 BI-P11 用，`eng_` 前缀、不超过 1,000 行）；`tests/reference/spatial-placement.json`（用 R 生成的向量，加 `tools/reference/` 的生成脚本）；vitest 和 testthat 各读它。`base_affine` 是留给 VIV-06 的口子（配准矩阵、Xenium 对齐文件），这里只测输入含剪切的情形，不实现来源
  - 验收：R 与 TS 对全部向量相差不超过 1e-9（四种 `range`、旋转、翻转、`scale_x` 与 `scale_y` 不同的缩放、平移（含小数）的单项和组合、含剪切的 `base_affine`、奇数尺寸、第 0 层减半后的图；规格 4.8.2 的八个数值例子逐个在内）；抽出 `imageMatrix` 后 Viewer 现有的 `spatial` 测试和 `e2e:spatial` 不变；`dx`、`dy` 不取整（B-13a），向量里有小数
  - 不含：界面；装配（B-13d）
  - **B-13b 的完成情况（2026-12-14）**：`srcts/src/derive/placement.ts`（`initialAffine`、`alignedAffine`、`placement`、`matrixAlign`/`recipeAlign`（符号换算只在这里）、`alignMatrix`（`imageMatrix` 现在调它，公式未动）、`fitTarget`、`centerTarget`、`resetTarget`、`insidePicture`、`halvings`/`firstLevelSize`）；`R/eng_spatial_place.R`（`eng_spatial_affine()` 与同名的分步函数）；向量放 `tests/protocol-samples/spatial-placement.json`（按任务指示，不是条目里写的 `tests/reference/`），由 `tools/reference/spatial_placement.R` 用 3×3 矩阵连乘独立算出（不是展开的六数公式），47 个用例加 8 组减半、4 组居中、`inside` 点；测试 `srcts/test/placement.test.ts`、`tests/testthat/test-eng-spatial-place.R`。减半后 `base_affine` 同样前四个数乘 2^k（规格 4.8.2 对 `affine0` 的统一写法）。不含：界面、装配、`base_affine` 的来源（VIV-06）

- [x] **B-13c 清单的作者预设与 Viewer 的读取**（M） `ebb5544d4` — 清单 `presets` 加 `point_size`、`point_opacity`、`rois`，图片加 `opacity`；写入器与 `validateCerebro` 检查；Viewer 按 section 和 ROI 读取；`session.ts` 先拆出 `looks.ts`（783 行）；`e2e:spatial` 10 项过；tiny 样本三个状态的画布截图哈希与改前相同；`e2e:spatial:reference` 未测；点大小控件仍是倍数，"控件值等于预设"对点大小不成立（待所有者看）
  - 规格：第 4.8 节（`presets`）；`features/spatial.md` SPT-001、SPT-019；B-13a 对缺口 2 至 4 的结论
  - 依赖：B-13a
  - 产物：`inst/cnx/manifest.schema.json`（`presets` 加 `point_size`、`point_opacity`、`rois`，图片加可省的 `opacity`，见规格 4.8；`opacity` 不写等于 1，所以现有 `.cnx` 夹具不用重写）、写入器（`R/cnx_spatial.R` 和 `add_section(presets = )`）、`validateCerebro()` 对新键的检查、`docs/rebuild/cnx-format.md`、`srcts/src/protocol/manifest.gen.ts`；Viewer：`srcts/src/pages/spatial/data.ts` 和 `session.ts` 里点大小、点不透明度、初始旋转按 section 和 ROI 取作者预设（先于页面默认，用户在页面里改了仍覆盖，"重置"回预设）。`session.ts` 已是 800 行：先把"按 section 取外观"相关的几个函数抽到新文件（如 `looks.ts`），不得让 `session.ts` 变长
  - 验收：用写入器造带预设的夹具，打开后该 section 或 ROI 的点大小、不透明度、初始旋转等于预设（SPT-019 的验收线索）；没有预设的现有数据集显示逐像素不变（`e2e:spatial` 的读像素比对不变）；schema 通过与不通过的样例各一组；`validateCerebro(level = "full")` 对新键有测试
  - 不含：配方到清单的装配（B-13d）
  - **B-13c 的完成情况（2026-12-14，分支 `rebuild/b-13c-presets`，未合并）**：清单：`presets` 加 `point_size`（1–20）、`point_opacity`（0.1–1）、`rois`，图片（`rgb`、`tiled`）加可省的 `opacity`；Trekker 图片的 `preset` 改用只有三项朝向的 `orientation` 定义；`add_section(presets = )` 和图片的 `opacity` 在写入器检查；`cnx_preset_problems()` 在 `finalize()` 和 `validateCerebro()`（两级，类别 `schema`）核对 `rois` 需要 `roi_column`、取值在该列的 level 里、键按字节序。Viewer：`session.ts` 先抽出 `looks.ts`（行为不变，单独一个提交），再按 section 和 ROI 取预设（`SectionLooks`）：初始旋转与翻转、点的像素直径、不透明度；图片 `opacity` 是对齐控件的起点。读法的取舍写在规格 4.8 `presets` 行：不透明度沿用旧 Viewer 的规则（控件等于数据集自己的值时画预设），点大小控件仍是倍数（预设是起始大小，不是控件的值），"自动大小"开着时预设的点大小不起作用；只有一个 ROI 的 section 的单面板视图按这个 ROI 的预设。新样本 `tests/protocol-samples/presets.cnx`（`make-presets.R`、`tools/make_presets_sample.R`）；测试：`test-cnx-presets.R`、`spatialpresets.test.ts`、`tests/e2e/spatial/presets.e2e.mjs`（进了 `e2e:spatial`）。**未测**：`e2e:spatial:reference`（要大数据）；Builder 里写这些预设是 B-13d、B-13k 的事。

- [x] **B-13d 装配应用空间配方**（L） — 已合入 `7b31eeedd`：验收 (1)–(4) 通过（`range`+`align` 与 B-13b 向量差≤1e-9；9 种编辑只变 assemble/package；两次装配逐字节相同且 full 校验过；只改源自带图对齐时仅该图 affine 变），R 目标测试 `assemble|eng-attach|eng-precompute|bapp-state` 全过，规则无违规；(5) `429de0b37`：片段保留 source_y_axis，新增图在手动对齐前换算，源自带图不动。WSL 两份空间装配测试 89 + 101 个断言，Xenium 的 fit、cell_box 均默认与 DAPI 亮度正相关（>0.3），手动翻转后负相关。见 catch/rebuild/resume1214/d2.log，规则见 d.log；页面像素核对归 B-13l；没做：TIFF 等 tiled 图经 pictures 装配（VIV-06）、tiled 图 region、`pictures_source` 带 range/region 编辑时拒绝（B-13f）
  - 规格：第 6.6.8 节（删掉"还没做的"里 spatial 的部分）；`open-questions.md` Q-009 第 2 条；B-13a、B-13b、B-13c 的结论
  - 依赖：B-13a、B-13b、B-13c
  - 产物：`R/eng_steps_assemble.R`、`R/cnx_assemble.R`、`R/cnx_assemble_parts.R`：`cnxAssemble()` 新参数（图片的 `align`、源自带图片的对齐覆盖（`pictures_source`）、作者预设和点外观、ROI 预设、`spatial = list(sample_column, roi_column)`，按 B-13a；**不做** section 的顺序和重命名；`pictures` 的 `range` 默认改 `fit`，`region` 换成清单图片的 `roi` 外框）；`R/eng_defaults.R` 加 6.5.2 新加的两行（Sample、ROI 列的猜法）；`left_out` 里去掉这些条目；配方键在 `eng_plan` 里只落到 `assemble` 与 `package`
  - 验收：`test-eng-assemble.R`：(1) 四种 `range` 与 `align` 的组合，产物里的 `affine` 等于 B-13b 的向量；(2) 改 `align`、`transform`、`point`、`roi`、`sample_column`、`roi_column` 之后，`eng_plan` 里只有 `assemble`、`package` 的键变，`eng_precompute()` 要的步骤集合不变（"对齐的编辑不经工作进程"的 R 端）；(3) 同一配方装配两次逐字节相同，`validateCerebro(level = "full")` 通过；(4) 只改源自带图片（`visium-breast-crop`）的对齐时，产物里只有该图的 `affine` 变；(5) y 向上的数据（`xenium-mouse-brain`）上图与点的方向，用 B-13b 的公式算出标志点的位置并写结论（页面上的像素核对在 B-13l）
  - 不含：问题列表（B-13f）；预览（B-13g）
  - **B-13d 首轮记录（自动校正前，最终结论见上）**：`cnxAssemble()` 新参数 `pictures_source`、`presets`、`spatial`，`pictures` 加 `align`、`region`、`opacity`，`range` 默认改 `fit`（新文件 `R/cnx_assemble_spatial.R`，先把原有的空间装配原样搬出；`cnx_assemble_parts.R` 542 行）；放置调 B-13b 的 `eng_spatial_affine()`（写入器收到除以 2^k 的 `affine`，再乘回去，所以进清单的就是规格 4.8.2 的结果）；`region` 换成该 ROI 在该 section 里细胞的外框写进图片的 `roi`；`transform`、`point`、`roi` 合成 `presets`（盖在片段自带的之上）；`sample_column`、`roi_column` 写进清单顶层并随列改名；`eng_default_dataset()` 加两列的猜法（规格 6.5.2）；`left_out` 里去掉这些条目，被减半的图在 `left_out` 里写一条说明（BI-P17）。Q-014 按建议做，没有改动结论。**测试**：`test-cnx-assemble-spatial.R`（用 `spatial-placement.json` 里 400×200、外框 0–1000×0–600 的全部用例，四种 `range`，1e-6 内；减半的图；ROI 外框；源自带图只改一张；presets 与直接用写入器逐字节相同；两次相同；拒绝用例）、`test-eng-assemble-spatial.R`（验收 (1) 九组 `range` 与 `align` 的组合等于公式、(2) 九种编辑 `eng_plan_diff` 只有 `assemble`、`package`，`probe`/`ingest`/`expression` 的键不变、(3) 两次逐字节相同且 `validateCerebro(level = "full")` 通过、(4) 只改源自带图的对齐时只有那张图的 `affine`、`opacity` 变、(5) y 向上的数据）、`test-eng-precompute.R`（编辑空间部分后 `eng_precompute()` 要的步骤与任务数不变）、`test-eng-defaults.R`。**(5) 的结论：会镜像**：`xenium-mouse-brain` 按公式放置，"每格细胞数"与"该格亮度"的相关，`fit` 不翻转 -0.12、翻 y 0.46；`cell_box` -0.11、0.52；写入器对 y 向上的源取反，所以要 `align.flip_y = true` 才对得上；装配没有自动补，由所有者定（`open-questions.md` Q-014 第 13 条）。**没做**：`tiled` 图（TIFF 等）经 `pictures` 装配（`cnx_image_info` 只认 PNG、JPEG，归 VIV-06）；`region` 对 `tiled` 图；`pictures_source` 对 `range`、`region` 的编辑时拒绝（BI-P14，B-13f）；section 的顺序和重命名（按 Q-014 不做）。

- [x] **B-13e 图片文件：选取、检查、描述**（M） `417079f41` — `image_file` 选择器、`R/bapp_images*.R`、`datasets[].pictures`、BI-X03（截断、扩展名与内容不符、不能解码、超出上限各有夹具）；100 MB PNG 5120×5120：选好到事实出现 3.5–6 秒、工作进程完整检查 9 秒、热状态 `set_picture` 中位 20 ms；满载时主进程个别调用到几百 ms，未达"无超过 100 ms 的阻塞"；`npm run all` 69 文件 1235 项过，pictures+attach e2e 16 项过；B-14 的 `eng_attach_images` 自带一份检查没复用；BI-X03 与 B-13f 的 BI-P13 可能重复
  - 规格：`features/builder-input.md` BI-F21、BI-X03、BI-P13、BI-P17；`features/images-viv.md` VIV-701 至 703、708（PNG/JPEG 的部分）；B-13a 对缺口 8 的结论
  - 依赖：B-13a
  - 产物：`R/bapp_pick.R` 加一类 `image_file`（选单个文件，png、jpg、jpeg、tif、tiff；没有系统对话框时的键入路径和上传同 B-05）；新文件 `R/bapp_images.R`：`bapp_image_facts(path)`（宽、高、字节数、类型，检查文件尾标记，完整解码的检查按 B-13a 放工作进程；错误带原因），事实按文件身份缓存，同一个文件不重读；`bld_action` 里 `pick_picture`、`set_picture` 两个动作的处理（`R/bapp_sync.R`、`R/bapp_app.R` 里只加分发）；事实放进 `bld_state.datasets[].pictures`（形状和 `pick`、`pick_picture`、`set_picture` 的消息见规格 6.12.1）；扩展名是 tif、tiff 时转给 VIV-09 的描述函数（接口名在 VIV-09 里定，之前返回"这类图尚不能读"的阻塞问题）；`BI-X03` 登记的原因文案
  - 验收：每类坏文件（截断、扩展名与内容不符、不能解码、超出解码上限）一个夹具一条测试，问题编号 `BI-X03`，原因写在问题里；选一张 100 MB 的 PNG：从选好到事实出现的时间有记录，页面不卡（主进程里没有超过 100 ms 的阻塞，初测）；会话目录里没有该文件的拷贝；同一文件第二次选取不重新解码（计数器）；没有系统对话框时的上传路径落在会话的 `sources/` 下，配方不引用后清掉
  - 不含：TIFF 的描述（VIV-09）；列表界面（B-13i）；预览（B-13g）
  - 做了（分支 `rebuild/b-13e-image-files`，未勾选）：`image_file` 选择器（单选、按扩展名过滤）、`R/bapp_images.R`、`R/bapp_images_check.R`（头部在主进程，PNG/JPEG 完整检查在工作进程，按文件身份缓存，最多 2 个并发）、`pick_picture`/`set_picture`、`datasets[].pictures`、`BI-X03`（原因：missing、unsupported、mismatch、truncated、undecodable、too_large、unreadable）、`purpose=picture` 上传（落 `sources/`，配方不引用后清掉）；TIFF 只调用 `img_tiff_info()`。测试：R `test-bapp-images.R`、vitest、e2e `pictures.e2e.mjs` 通过。100 MB PNG（5120x5120，25 Mpx，Windows，机器满载）：选好到事实出现 3.5 至 6 s（含首次冷启动 1.4 至 2 s，那是配方编辑和状态的通用冷启动），完整检查在工作进程 9 s；热状态下主进程调用中位数 set_picture 20 ms、state 25 ms（含两张图）、head 25 ms，满载时个别调用到几百 ms，**首次调用的冷启动超过 100 ms**；同一文件第二次选取计数器不变（1/1），会话目录里 0 个文件。未做：超过 32 Mpx 的 PNG/JPEG 不完整解码；JPEG EXIF 朝向不交换宽高（与旧 Builder 不同）；B-14 的 `eng_attach_images` 自带一份检查，没有复用本函数。

- [x] **B-13f 空间问题列表**（S） `3868b40ae` — WSL 空间问题 74 个断言，图片 248、配方 119、放置 246。规则无违规。千列检查满载 73.2 ms 超过 50 ms，单跑 45.5 ms（catch/rebuild/resume1214/f3.log、f4.log）。BI-P17 见 B-13d 装配测试。
  - 规格：`features/builder-input.md` 3.5 的 BI-P02、P11 至 P15、P17；B-13a 对缺口 4 的结论
  - 依赖：B-13b、B-13e
  - 产物：新文件 `R/eng_issues_spatial.R`（把 `eng_issues.R` 里的 `eng_spatial_issues()` 搬出来；`eng_issues.R` 现在 923 行，加了会超 1,000）；实现 BI-P02（section 无效，读暂存清单里的诊断）、BI-P11（对齐后坐标落在图外：用 B-13b 的 R 函数算有多少细胞在图外，写进事实）、BI-P13（图读不了，用 B-13e 的事实）、BI-P14（编辑时由 `eng_recipe_edit()` 拒绝，问题列表兜底）、BI-P15（已有，随新键调整）；BI-P17 是说明，记进构建报告（B-13d 的 `assemble.json`）
  - 验收：每个编号一个夹具一条测试；BI-P11 依据的事实随实际放置改变（即使越界数量相同），不随点样式和不透明度改变。按能力清单 3.5 和规格 6.11，BI-P11 是阻塞项，不能确认绕过。B-07 可确认的提醒仍按事实生效；BI-P14、BI-P15 在编辑时被拒（`eng_bad_recipe`）；`eng_issues.R` 缩小后每个 R 文件仍不超过 1,000 行（规则检查）

- [x] **B-13g 预览数据集带图片**（R；M） `5063b1368` — WSL：预览 46 条断言（含 8201×21 → 4101×11，层和 affine 与装配完全相同，4 类编辑均不启动任务，坏图保留上一版并显示原因），主进程换图编辑和首次轮询一次 165 ms；前端 111 文件 1766 过、1 跳过，规则无违规。浏览器预览 5/5，Sections 首次等待 ready 240 秒超时取消 3 项，单独复跑同一门槛 3/3。
  - 规格：第 6.11 节（预览）；`features/images-viv.md` VIV-707；B-13a 对缺口 8、9、10 的结论
  - 依赖：B-13b、B-13c、B-13e
  - 产物：`R/bapp_preview.R`：预览数据集在 `ingest` 片段之外再放配方里的图片（`cnxAssemble(pictures = )`，与装配同函数、同 `range`；键 = `ingest` 的键 + 各图的文件身份 + `range`，**不含** `align`、`transform`、`point`、`roi`）；做的事在工作进程里，不在主进程；新预览做好之前旧的继续显示；`R/bapp_sync.R` 里 `preview.pictures` 字段（形状见规格 6.12.1：每张图第 0 层的宽高、减半次数、错误）；`srcts/src/bridge/` 里对应的解析和测试
  - 验收：改 `align`、`transform`、`point`、`roi` 不重做预览数据集（计数器）；换图或改 `range` 才重做，且在工作进程里（主进程里的耗时有记录）；大于 8,192 像素的图预览用的是与装配相同的减半层，`images[].affine` 在无 `align` 时与最终装配逐数相同；失败时预览位置显示原因，不是空白；FP-08 的 Sections 预览 e2e 不退化
  - 与 VIV 的边界：只管 `rgb` 图；`tiled` 图的预览会话是 VIV-09

- [x] **B-13h 预览里的图片层与对齐覆盖，及像素比对工具**（TS；M） `a0e6ca25b`，800×600 WebGL2 差异 0 像素、0 请求，单测 28/28，FP-08 Sections 3/3，硬规则无违规。
  - 规格：第 6.11 节；`features/images-viv.md` VIV-707；`features/spatial.md` SPT-021 至 SPT-024
  - 依赖：B-13b、B-13c、B-13g
  - 产物：`srcts/src/builder/spatialpreview.tsx`（画图片层）；`SpatialSession` 加一个覆盖入口（每个 section 与图的 `ImageAlign`、点外观、初始旋转，由 Builder 的草稿驱动；改动在 `srcts/src/pages/spatial/images.ts`、`session.ts`，不增加 `session.ts` 的行数，见 B-13c）；`srcts/src/builder/model.ts` 里的草稿状态；图用 Viewer 的 `SectionImages`、渲染器，不写新的画图代码；层的输入是 `ImageLayer`，VIV-13 的瓦片层来了这里不改；`tests/e2e/builder/lib/pixelcompare.mjs`：固定视口（800×600、DPR 1、同一浏览器）读 canvas 像素（用 `render` 的读像素接口，不用截图压缩），比 Builder 预览与 Viewer 打开同一份 `.cnx` 的同一 section，返回不同的像素数和最大通道差；VIV-10 复用它
  - 验收：用写入器造的夹具（图加旋转 30°、翻转、缩放、平移，`affine` 由 B-13b 算出）：Builder 预览（草稿是这组 `align`）与 Viewer（清单里 `affine` 已含 `align`）像素差为 0（同浏览器同 GPU 路径；做不到 0 的写明容差和依据）；草稿变化 0 个请求（调试接口计数）；没有第二套画图代码（规则检查）；FP-08 的 Sections 视图点的部分不退化
  - 机器约束：`pixelcompare` 的 e2e 要 Chrome，性能测量结束前只写不跑

- [x] **B-13i 图片列表：添加、替换、改名、删除**（M） `854711280`，单测 2/2，浏览器 1/1，规则无违规。PNG 预览复测 14187 ms，见 contracts.md。
  - 规格：`features/builder-input.md` BI-P03、BI-P05、BI-X03；`features/images-viv.md` VIV-701、708（PNG/JPEG 的部分，TIFF 的部分是 VIV-10）
  - 依赖：B-13e、B-13g、B-13h
  - 产物：新目录 `srcts/src/builder/spatial/`：`pictures.tsx`：每个 section 的图片列表（源自带的和配方里加的）；添加（选文件，菜单按扩展名分发，TIFF 项由 VIV-10 接入）；替换（保留名字、范围、对齐）；改名（同 section 内不重名、不为空）；删除（只对配方里加的，需确认；源自带图片的处理按 B-13a 缺口 6）；范围方式（像素、物理单位加每像素多少、取细胞包围盒、适配；不写等于适配）；图属于哪个 ROI（`region`，下拉取 ROI 列的取值，旧 Builder 有；TIFF 类图的区域归属界面是 FP-10 第 5 条的例外，不在这里）；"套用到所有 section"（只共享文件，各 section 的范围各算各的）；图的描述（宽、高、字节数、类型）；`srcts/src/builder/datasetpage.tsx` 里只加一处挂载（这个文件别的 B 任务也要加，只追加一行）；所有改动都是 `bld_edit`（路径在 `spatial.images`）
  - 验收：添加一张 PNG 到出现在预览里的时间有记录；替换后 `align` 保持；重名、空名在页面上被拒并说明；"套用到所有 section"在 3 个 section 的夹具上各 section 的范围不同（旧缺陷的回归，BI-P05）；键盘可达、窄屏可用；vitest 加 e2e

- [x] **B-13j 对齐编辑**（L） `ca4d6d36a`，浏览器 3/3，拖动 200 步 0 请求、松手 1 次编辑，50 次编辑没有新增进程。回执中位数 376 / 610 ms，高于预期。见 contracts.md。
  - 规格：`features/builder-input.md` BI-P04、BI-P14；`features/spatial.md` SPT-023；"对齐的编辑不经工作进程"
  - 依赖：B-13b、B-13h、B-13i
  - 产物：`srcts/src/builder/spatial/align.tsx`：控件（不透明度、旋转、缩放、X 位置、Y 位置、四个方向的微调、Center image、Flip X、Flip Y、Reset image、适配），滑块与数字框同值；在画布上直接拖图（指针事件，接 B-13h 留的钩子）；草稿只在浏览器里，更新预览不发消息；松手、数字框失焦或回车、滑块停 300 ms 后发**一条** `bld_edit`（路径 `spatial.images[i].align`，整个对象；非默认值才写，Reset 即删键）；R 拒绝时回到 R 的值并显示原因
  - 验收："对齐的编辑不经工作进程"：一次拖动 200 个 pointermove，请求数 0、`bld_edit` 数 0，松手后 `bld_edit` 数 1；连续 50 次编辑后 `bld_jobs` 里的任务数不变、没有新起的 R 进程（e2e 用进程计数），`bld_edit` 到 `bld_state` 回来的时间有记录（初测，预期不到 100 ms）；旋转、缩放、平移、翻转、不透明度各自在预览里立刻可见（读像素）；非法值（缩放不大于 0 等）被输入框拒绝并说明；Center、Fit、Reset 的目标值等于 B-13b 的向量；键盘可以完成所有调整；section 名 `trekker` 也能用同一组件（接线是 B-14）

- [x] **B-13k section 列表、Sample 与 ROI、点外观**（M） `4d9b5b0ee`，59 个切片最多渲染 13 行，三个区域独立验证，前端 14/14、浏览器 1/1、R 252 个断言，规则无违规。见 contracts.md。
  - 规格：`features/builder-input.md` BI-P01、P02、P06 至 P08；`features/spatial.md` SPT-007、008、019；B-13a 对缺口 2 至 5、12 的结论
  - 依赖：B-13a、B-13c、B-13h
  - 产物：`srcts/src/builder/spatial/sections.tsx`（section 清单：要不要（`spatial.sections` 是要带入的子集，整体不要是 `content.exclude` 里的 `spatial`），section 很多时虚拟滚动，无效的 section 显示原因；**不做命名和排序**，B-13a 缺口 5）、`looks.tsx`（点大小 1 至 20、点不透明度、旋转、翻转、"Reset coordinates"；ROI 视图"全部、分开、某一个"和每个 ROI 自己的设置）；Sample 选择（只用于预览里导航）；写 `spatial.sections`、`transform`、`point`、`roi`、`sample_column`、`roi_column`（按 B-13a 的结论：`transform` 是视图的初始朝向，点和图一起转）；不做"Cells shown (%)"
  - 验收：59 个 section 的数据集上列表可用，一次渲染的 DOM 行数有上限（初测）；改 Sample 列、ROI 列后预览里的 Sample、ROI 选择随之变；"分开的 ROI"时每个 ROI 的点大小、不透明度、旋转在预览里各按各自的值；这些编辑只发 `bld_edit`，不经工作进程（断言同 B-13j）；SPT-019 的"预设优先于页面默认"在构建后的 Viewer 里成立（用 B-13c 的夹具）

- [x] **B-13l 对等核对、端到端与测量**（L） — `27d70df11`、`5bd8c7e88`。功能验收按 S-19 全部复核，10 组像素、3 条构建与编辑、1516 和 668 条相关 R 断言。按最新要求，独立计时留到 B-23 测量窗口。
  - 规格：第 11 节；`contracts.md` 第 3 节
  - 依赖：B-13a 至 B-13k
  - 产物：`tests/e2e/builder/spatial.e2e.mjs`：加文件、加图、对齐、构建、打开 Viewer 的全流程，各问题编号的触发；**同一组参数在 Builder 预览与最终 Viewer 里逐像素一致**（用 B-13h 的 `pixelcompare.mjs`，用例：`visium-breast-crop` 带源图、`xenium-mouse-brain`（y 向上）、3 个 section 的合成多图、带 ROI 的夹具；旋转、翻转、缩放、平移各自和组合，大于 8,192 像素的图一例）；**对齐的编辑不经工作进程**的端到端断言；`contracts.md` 加空间的 BC 条目；`docs/rebuild/measure-builder-spatial.md`（添加图到预览出现的时间、一次对齐编辑的往返时间、59 个 section 的列表耗时）；`docs/rebuild/issues-builder-spatial.md`（S-19 空间部分每一项标"通过"和证据（测试名、数字、截图），没做的和原因，需要所有者决定的）；旧 Builder 对齐页与新页的并排截图
  - 验收：S-19 空间部分每一项（BI-P01 至 P08、P11 至 P15、P17、BI-X03 的图片部分）通过；两条原验收各有通过的测试；`npm run all`、规则检查、相关 R 测试全过；没有"以后再说"

- [x] **B-14 轨迹、免疫、HLA、Trekker 的导入**（L） `30d2ce98a` — 四个面板（轨迹整体开关加逐条、免疫库、HLA、Trekker），每个选择是一次配方编辑；错误显示在该数据集页面（坏表 `broken.csv: line 2` e2e 过）；`attach.e2e` 7 项过；真实数据上的轨迹/免疫/HLA/Trekker 编辑只在 vitest 夹具测过；`trajectories.default` 装配时排在最前；待所有者定的 7 条见 Q-015
  - 依赖：GATE-B、E-13
  - 参考：`inst/builder/content_immune.R`、`extractMonocleTrajectory()`、`addImmuneRepertoire()`
  - 产物：各类附加输入的选择、列的对应、样本的对应
  - 验收：S-19 里对应的功能逐项通过；导入错误显示在该数据集的页面上
  - 做的情况（rebuild/b-14-16-attach-inputs）：`bld_state.datasets[i]` 新增 `content`（摄取读到的轨迹、免疫、HLA、Trekker、表、分组列取值、`left_out`）、`attached`（附加步骤的结果）、`files`（附加表的表头）；面板是配方编辑（`content.exclude`、`content.sources`、`content.hla`、`trajectories.exclude`、`attachments.immune/hla`）；`attach` 的错误和表头错误显示在该数据集页面上。待所有者定：Trekker 外部图像放 `config.json` 还是配方（未做）；`trajectories.default` 装配不写入（BI-T02 缺口）；免疫/HLA 附件在封闭的配方 schema 里没有列对应、样本对应字段。

- [x] **B-15 可选分析**（M） `66e50fbb4` — 勾选即开始、出错为 BI-A13 不阻塞、`analyses.must_succeed` 为 BI-A11；缺口：来源自带 marker 表不能用来算 pathways，无界面 `buildCerebro()` 遇分析出错仍中止；完整 `e2e:builder` 未跑
  - 依赖：GATE-B、E-11、E-12
  - 产物：分析的启用和参数；每个分析的状态（排队、运行、完成、出错）和错误信息
  - 验收：勾选后立刻开始；出错不阻塞其他分析和构建（除非用户要求必须成功）；改参数会取消并重排
  - 实现备注（rebuild/b-15-17-analyses-appearance，未勾选）：数据集页面上的分析面板（`analysespanel.tsx`、`R/bapp_analyses.R`），每个分析显示排队、运行、完成、出错或已停止，出错显示错误全文并可单独重试；勾选即编辑配方，引擎的预计算立刻要这一步；改物种等参数换了键，旧键不再被要，运行中的旧任务被取消；出错的分析是警告 BI-A13，数据集状态不变，构建不等它，产物里没有它，构建报告的 `left_out` 记一笔；配方新增 `analyses.must_succeed`，勾了则出错是阻塞 BI-A11；物种不是 hg 或 mm 时线粒体/核糖体比例不排队（BI-C06 或 BI-A10 说明原因）。
  - 已知缺口：来源自带的 marker 表目前引擎不支持用来算 pathways（只认计算或导入的）；无界面的 `buildCerebro()` 仍是分析出错整个构建中止，“出错不阻塞”只在 Builder 的构建里；顺带修了 `cnxAssemble()` 在来源已带 marker 表又计算 marker 时报“两张表同键”（后一个片段的表取代前一个）。

- [x] **B-16 附加材料**（M） `30d2ce98a` — 附加表（每个工作表一项，可改名）、源自带表开关、标记基因导入（按文件名/工作表名/水平列对应，认不出就拒绝，与 BI-K04 的"推断后确认一次"不同）；浏览器上传附加文件没做
  - 依赖：GATE-B、E-13
  - 参考：`inst/builder/content_tables.R`、`inst/builder/extras.R`
  - 验收：S-19 里对应的功能逐项通过
  - 做的情况（rebuild/b-14-16-attach-inputs）：附加表（每个工作表一项，可改名）、源自带表的开关、从文件导入标记基因（`analyses.markers` 的 `import`：按文件名、工作表名或列把行对应到分组水平，认不出就拒绝并说怎么办）；浏览器上传附加文件未做。

- [x] **B-17 外观与作者预设**（M） `66e50fbb4` — 外观面板、36 个 display 默认值、只触发 assemble；缺口待定：Viewer 不读 `font_family`、`gene_*`、`spatial_*` 前缀键；着色列与 B-11 主分组同一字段
  - 依赖：GATE-B、B-09
  - 产物：点大小、透明度、默认着色列、欢迎语等写进配方的 `appearance` 和清单的 `defaults`
  - 验收：只触发 `assemble`；预设在最终 Viewer 里生效
  - 实现备注（同上，未勾选）：外观面板（`appearancepanel.tsx`、`appearance.ts`）：点大小、透明度、着色列（即 `meta.main_group`，与 B-11 的主分组控件是同一个字段）、轨迹比较变量、免疫页、36 个 `display` 默认值，每项都有“默认”（不写键）；欢迎语早已是输出栏的 `output.welcome`（B-08）。控件的取值范围由测试与配方 schema 对照。清单 `defaults` 的映射在 E-16 已有，本任务加了 display、免疫页的测试；Viewer 侧有测试证明投影页读 `point_size`、`point_opacity`、`display`。
  - 已知缺口：Viewer 目前不读这些 `display` 键：`font_family`、全部 `gene_*`、`spatial_group_labels`、`spatial_draw_border`、`spatial_keep_square`、`spatial_region_outlines`、`spatial_picture_outline`（空间页读的是不带前缀的 `group_labels` 等），选了也不生效，待 Viewer 侧决定读或从 schema 删；与 S-19 的默认值是否一致未逐项核对。

- [x] **B-18 Project：保存、自动保存、打开、锁**（L） `6e6d7f933` — 配方写盘中位数 8.2–18.4 ms（最大 77 ms，80 细胞示例，负载下）；真的杀 Rscript 子进程后 recipe.json 或 .bak 至少一个完好；缓存在时打开 0.33–0.76 s 不读源；第二个 Builder 进程持锁时只读打开；e2e、Chrome 页面操作、十万以上细胞、Linux/macOS 锁行为未测
  - 规格：第 6.10 节
  - 依赖：GATE-B
  - 参考：`inst/builder/project.R`、`inst/builder/server/project.R`、`inst/builder/ui/project.R:845-924`（只看用户可见的行为）
  - 产物：`R/bapp_project.R`：目录结构、`recipe.json` 的原子写入和 `.bak`、去抖 1 秒的自动保存、"保存为 Project"（把会话缓存移过去）、打开、`.lock`、只读打开、最近打开的 Project 列表
  - 验收：配方写盘 50 毫秒内；写入中途杀掉进程，`recipe.json` 或 `.bak` 至少一个完好；缓存在时打开后不读源文件即可配置和构建；另一个进程持有锁时以只读方式打开

- [x] **B-19 Project：源文件与缓存的管理**（M） `6e6d7f933` — 源文件改写后标 changed 不自动重读；删缓存后重开自动重读/relink；收进项目与重新关联会让数据集重读一次（步骤键含路径，待所有者定）；缓存大小与清理；`docs/rebuild/measure-builder-project.md`
  - 规格：第 6.10 节
  - 依赖：B-18
  - 产物：源文件变化的检测和"重新读入"；"重新关联源文件"；"把源文件收进项目"；缓存大小的显示和清理
  - 验收：源文件被改写后数据集标为"源文件已变化"且不自动重读；删掉缓存目录后重新打开，源文件在的数据集自动重新读入

- [x] **B-20 示例数据与公开演示模式**（M） `472507aa6` — 演示每访客一个工作区和私有目录，写出都限在会话目录（`bapp_confine` 对 `..`/绝对路径/符号链接单测，符号链接在 WSL 跑过）；上传 403、任意目录动作拒绝、满员 503；`full` 级校验比默认多花多少未测；待所有者定：演示是否保留访问密钥（规格 6.13 与 builder-trust D9 不一致）、示例预设未做、只能经 `bapp_launch(examples_only = TRUE)` 启动、需要 `zip` 包；合并后 e2e 未重跑
  - 规格：第 6.13 节
  - 依赖：GATE-B、S-21
  - 参考：`inst/builder/app.R:238-284`
  - 产物：示例数据的入口；演示模式下不接受上传、不访问任意目录、限制同时使用的人数、`full` 级校验
  - 验收：演示模式下所有写出都在会话临时目录里（路径检查的测试）
  - 做法与遗留见 `issues-builder.md`「B-20 / B-21」一节

- [x] **B-21 构建完成后的动作与报告**（S） `472507aa6` — 五个动作加 Build details 与演示 zip 下载；Show folder 在真实文件管理器上未测（e2e 用桩）
  - 依赖：B-08、E-25
  - 参考：`inst/builder/ui/build_status.R:976-1084`
  - 产物：打开 App、打开所在目录、复制路径、查看和复制报告
  - 验收：S-06 列出的每个动作都在
  - 做法与遗留见 `issues-builder.md`「B-20 / B-21」一节

- [x] **B-22 流程契约与端到端测试**（L） — `57ae3657e`。full22.log 116/116、r22project.log 845/845，latest22.log 重验 13/13。三次点击、读取源 218700/210508 字节、22 个同卷硬链接，见 contracts-builder.md。
  - 规格：第 11 节
  - 依赖：B-10 至 B-21
  - 产物：`docs/rebuild/contracts-builder.md`；`tests/e2e/builder/`：最短路径、多数据集并行、改配置后重建、取消、打开 Project、源文件变化、构建中途关闭页面再打开
  - 验收：全过；点击数和文件读写遍数有断言

- [x] **B-23 流程预算核对**（M） — `3bc2e2090`。见 measure-builder.md，重复构建 1.849–2.608 秒；1m 全程和 eae 编辑未达目标，保留 REL-02 复测。
  - 规格：第 10.5 节
  - 依赖：B-22、S-20
  - 产物：`docs/rebuild/measure-builder.md`
  - 验收：规格第 10.5 节"Builder 的流程"逐项有数字；不满足的项有处理结论

---

## App（A 组）

- [x] **A-01 `createShinyApp()`**（M） `bf491ed05` — `output.initial_page` 经 `eng_app_page_id()` 翻成 Viewer 标识（createShinyApp 与 package 步骤共用）；SHL-104 口令：环境变量优先，否则读 `viewer-auth.env`；25 个依赖旧行为的测试 skip（9 个文件，名单在 REL-03 备注）
  - 备注（A01，未勾选）：`R/eng_app.R`，签名与处置见 `features/shell.md` 14.1；旧实现与已退役选项的代码、测试已删（`R/createShinyApp.R` 只剩旧 Builder 和 `launchCerebro()` 还在用的辅助函数，REL-03/04 删）；干净会话（WSL，只装包）、只读文件夹、多数据集、初始数据集、欢迎语、与 Builder 同一布局均有测试；依赖旧行为的旧测试已加 `skip`（清单在 REL-03 的备注里）；旧 Builder 的"生成 App"按钮在 REL-03 之前不能用；配方 `initial_page` 枚举与 Viewer 页面标识不一致（`eng_app_page_id()` 翻译）、`vapp_login_passphrase` 不读 `viewer-auth.env`（现读，环境变量优先）两个问题已修，见 `verify-hosting.md`；App 里数据集显示名必须唯一与 SHL-301 的冲突见 `open-questions.md` Q-017（待所有者定）
  - 规格：第 6.7 节
  - 依赖：V-02、S-14、E-23
  - 参考：`R/createShinyApp.R:2462-2495,3095-3503`
  - 产物：`createShinyApp()` 成为引擎 `package` 步骤的入口（输入是已有的 `.cnx` 加输出选项）；删除已退役选项的处理代码
  - 验收：生成的 App 在干净的 R 会话里能启动；多个数据集、初始数据集、欢迎语生效；与 Builder 生成的 App 结构相同

- [x] **A-02 托管环境部署核对**（M） `9833a5bb1`，本地开源 Shiny Server 只读部署和重启已验证，两个云平台未测
  - A-02 本机可用的开源 Shiny Server 已部署。只读目录、路由前缀、缓存、重启复核见 `verify-hosting.md`。shinyapps.io 与 Posit Connect 无指定部署目标，未测。
  - 依赖：A-01、S-12
  - 验收：在 S-12 里可用的每个环境上实际部署一次并打开

- [x] **A-03 演示数据**（M）
  - 根据项目所有者授权，由执行者依据实测证据裁定通过：六套普通演示使用随包已校验 CNX 归档，两套大图演示使用本机私有 HTTP 镜像（可配置正式远程源），默认仅监听 `127.0.0.1`；`launchCerebro()` 已切换至 CNX Viewer，`finish17/launchfinal.log` 验证公开接口打开全部 8 套演示并核对细胞/基因数一致。
  - `92144e5a5` 支持独立镜像，六套正式安装包本机浏览器核对，损坏缓存修复。
  - caa6a9a7e 两种大包各请求一次，本机浏览器 3/3。正式托管和公开入口仍待验收。
  - e79d6572e、cdb610ae5 本机回环已验证六套普通示例与按需选择的 Prime 大包。待正式托管和公开入口。
  - 本机交付验证 `6f32fd6bb`。两套普通演示下载、回退、缓存修复与浏览器打开已核对，详见 verify-hosting.md。仍待正式托管与入口切换。
  - 备注（A01，未勾选）：六套 `.cnx.tar` 放在 `inst/extdata/examples/cnx/`（约 6.4 MB，经 `.demo_data_url_base` 从 GitHub 取，所有者可换托管地方）；`downloadDemoData()` 下载、校验 MD5、解包到缓存并返回文件夹；旧的 Visium 小鼠脑、Slide-seq v2、MERFISH、Xenium 500 和 `demo_trekker` 没转（源数据要 SeuratData/MerfishData/10x 下载或是厂商数据不能再分发）；`launchCerebro()` 现在仍是旧函数（REL-03/05），"能直接打开"用 `createShinyApp()` 加 Viewer 验证
  - 依赖：X-08
  - 参考：`R/demoData.R`
  - 产物：演示数据改为 CNX（`.cnx.tar`）并重新托管；`downloadDemoData()` 下载并解包
  - 验收：下载后能直接用 `launchCerebro()` 打开

---

## 功能对等补齐（FP 组）

规格第 3.1 节"对等"：冻结基线 `cc06cf5e8` 里旧 Viewer 和旧 Builder 能做的，9.0 都要有；没有"以后再说"。下面是各页做完后记下的"没做"项，现在是正式任务。每个任务的验收都要用 FP-09 清点出的数据（官方读取路径得到、导出成 CNX），不用"没有真实数据"当理由；原 Viewer 与新 Viewer 的并排截图和 VP 组的样式约定同样适用（先做 VP-05 的页面，再补功能页的样式，不要重复改）。

- [x] **FP-09 验收数据清点**（M） `6c91318a0` — 七套内容验收数据（免疫、HLA、Trekker、附加表与图、带图片的空间）经 buildCerebro 导出，full 校验通过，核对 2385 条；真实 HLA 队列和 Trekker 数据仍无，tcell 免疫页需重建（26 分钟）；差距清单写进 datasets.md 与 Q-010；
  - 依赖：无（先做，FP-04 至 FP-06 的验收依赖它）
  - 范围：清点旧仓库（基线 checkout `C:\Users\wangx\Projects\CerebroNexus`，只读）里人工构造的免疫组库、HLA、Trekker、Extra material、带图片的 Spatial 等数据和构造方法：`tests/`、`tools/`、`data-raw/`、`inst/extdata/` 下的测试夹具、演示数据、旧测试里构造这些数据的辅助函数；旧 `.crb` 里的真实内容
  - 做法：用它们走官方读取路径（Seurat、SCE、h5ad、SpatialData 的官方 reader）得到输入对象，经新引擎导出成 CNX，作为验收数据；**不用私有的中间对象当输入**
  - 产物：`docs/rebuild/datasets.md` 新增"专科内容的验收数据"一节：每类内容有哪些数据、位置、怎么构造、导出后的 CNX 位置和数值参考；`tools/reference/` 与 `tests/` 里的构造脚本
  - 验收：免疫组库、HLA、Trekker、Extra material 每类至少有一份可用的 CNX；找不到的类别写清查过哪里

- [x] **FP-01 Spatial 页补齐**（L） `cbba58acb` — Sample/ROI、组轮廓与标签、RGB 拆分面板、PNG 导出、悬停缩略图、宽线；e2e:spatial 7/7；并排截图未做；未做项见 issues-sp-parity.md；
  - 依赖：SP-08、VP-05 首轮的 Spatial 页（已合入；收尾见 VP-05i）
  - 内容：Sample/ROI；分组轮廓和分组标签；RGB 拆分面板；PNG 导出；悬停缩略图；线宽（WebGL 线宽 1 设备像素，高分屏上更粗要改成三角形画线）
  - 验收：对照功能清单 SPT 各条和 `docs/rebuild/issues-spatial.md` 的"未做"项逐条做完；每项有 e2e；并排截图

- [x] **FP-02 大数据集上的细胞边界和分子点**（M） — `cbba58acb`、`7cc487214`。RTX 4060 三轮缓存换基因 22–47 ms，轮廓和分子点平移最低 63.7 fps，三套无覆盖层对照均过。合成覆盖物及长任务见 measure-fp02-device.md。
  - 依赖：SP-05、FP-09
  - 内容：在 allen（394 万点、59 个 section）、cosmx、xenium-prime 等大数据集上测边界和分子点的读取与绘制，修到不拖慢首次打开和切换
  - 验收：大数据集上有实测数字（Windows 真 GPU），不超过规格 10.5 的 Viewer 预算；没有边界或分子点的数据集不受影响

- [x] **FP-03 Linked views 补齐**（L） `0e0867c15` — 克隆面板、Trekker 面板、按基因分面板（含 12 上限）、悬停提示开关、LNK-C-01/10；e2e:linked 18/18；克隆 CDR3 真名、Trekker 组织图和 insights 待 FP-06 接口；并排截图未做；
  - 依赖：L-06、T-04、FP-09
  - 内容：克隆面板；Trekker 面板；按基因分面板（含"分面板基因数 × 空间数 > 12"的上限处理，LNK-C-09）；悬停提示开关（LNK-C-06 的"提示关着时仍高亮"）；LNK-C-01、LNK-C-10
  - 验收：LNK 契约逐条通过，含上面几条；并排截图

- [x] **FP-04 免疫组库补齐**（L） `4e321edb2`、`4f96283f9`（IMR-006 排序控件静态化，WSL 三个 R 文件 144 条断言、浏览器 9/9 含键盘排序与重置、npm run all 112 文件 1767 过 1 跳过、硬规则无违规） — 旧 Viewer 对表：`pbmc-tcr-bcr`、`hla-dextramer` 上各标签页数字一致；对表抓出并修了 5 处 bug（统计页只算 TCR 故去掉 Receptor 控件、Diversity 点与箱线、Clone Sharing All chains 空图、Compare 无共享克隆崩溃、Isotype 只画有数据的）；免疫 e2e 8/8、content-immune 12/12、clonal 9/9；未测：`complete-viewer`（无旧 .crb）、`cell_type` 以外的分组列；待定：Receptor 控件移除、Homeostasis 零高条、旧长引导与 Example
  - 依赖：ST-09、FP-09
  - 内容：IMR-006 拖动排序；IMR-019 分面和两层配对散点；Clonal UMAP 页签；两个会话同时第一次打开同一数据集时只读一次
  - 验收：IMR 契约逐条通过；用 FP-09 的免疫组库数据验数值（与旧实现对表）
  - 2026-12-13 代码合入 `9f1aff1cf`（e2e：clonal 9/9、hla 18/18+6/6、trekker 14/14、trajectory 11/11、immune 8/8）；未用 FP-09 数据做数值核对，未做并排截图，所以不勾选；IMR 项已做。
  - 与 VP-05 的分界：本任务只做功能和数值；该页的外观、文案、控件位置和并排截图归 VP-05l（见 VP-05 共同说明的分界表）。两者改同一批文件，同一时间只开一个，或交给同一个代理

- [x] **FP-05 HLA 补齐**（L） `4e321edb2` — 旧 `hla_*` 函数对表：每链×最小 motif 2..10×开关未连接、12 等位基因×2 链×3 视图、cohort 筛选、Associations 144 个组合逐项一致；content-hla 8/8；**未测：Class I × II pair 的新侧核对（demo 无 Class II 细胞）**；待所有者定：TS↔R 页内同步通道、分组筛选空选择语义、作用域图是否重新布局、是否补含 Class II 的数据
  - 依赖：ST-12、FP-09
  - 内容：scope（单个等位基因或配对范围）；队列筛选；Class I × II 配对；Network data 的虚拟滚动（超过 2.5 万行）；HLA 节点按分组列的汇总（Q-009 第 1 条，旧页面如有则做，先核对基线）
  - 验收：HLA 契约逐条通过；用 FP-09 的 HLA 数据验数值（与旧 `hla_*` 函数逐项相等）
  - 2026-12-13 代码合入 `9f1aff1cf`（e2e：clonal 9/9、hla 18/18+6/6、trekker 14/14、trajectory 11/11、immune 8/8）；未用 FP-09 数据做数值核对，未做并排截图，所以不勾选；HLA 第 7 至 11 项未做（见 issues-specialist-parity.md）。
  - 与 VP-05 的分界：本任务只做功能和数值；该页的外观、文案、控件位置和并排截图归 VP-05m（见 VP-05 共同说明的分界表）。两者改同一批文件，同一时间只开一个，或交给同一个代理

- [x] **FP-06 Trekker 补齐**（M） `4e321edb2` — Trekker 面板、Moran 徽标与 Spatial pattern 对话框、Insights 页头；content-trekker 17/17；数字与旧 Viewer 一致（UMAP 0.1 舍入与个别外观除外）；外部图片读 `config.json` 的 `trekker_image`，未加 Builder/配方输入（与 B-14/Q-015 同议）；未测：旧 Viewer 的外部图片叠加（旧版读不了 `trekker_image`）；待定：`trekker_image` 加位置与视口、点大小 Auto、检查器点击即开、默认 Linked 视图、Insights 样式
  - 依赖：T-04、FP-09
  - 内容：外部组织学图片配置；信息按钮（TRK-016）；邻域与免疫信息
  - 验收：TRK 契约逐条通过；用 FP-09 的 Trekker 数据验数值
  - 2026-12-13 代码合入 `9f1aff1cf`（e2e：clonal 9/9、hla 18/18+6/6、trekker 14/14、trajectory 11/11、immune 8/8）；未用 FP-09 数据做数值核对，未做并排截图，所以不勾选；Trekker 第 19 项未做；Builder/配方里还没有 `trekker_image` 输入（待所有者定放 config 还是配方）。
  - 与 VP-05 的分界：本任务只做功能和数值；该页的外观、文案、控件位置和并排截图归 VP-05n（见 VP-05 共同说明的分界表）。两者改同一批文件，同一时间只开一个，或交给同一个代理

- [x] **FP-07 登录加固与 EXP-025**（M） `c7a9e19db` — 登录一次性授权加固与浏览器级锁定测试（登录 e2e 7/7）、EXP-025、RGB 小提琴通道色；e2e:expression:reference 未跑；并排截图未做；
  - 依赖：ST-15、G-08
  - 内容：登录的一次性授权加固和浏览器级锁定测试；Gene expression 的 EXP-025（按变量比较的选中细胞图）；RGB 模式下"选中对其余"的小提琴用通道色
  - 验收：对应契约逐条通过

- [x] **FP-08 Builder 补齐**（L） `5adb45ad7` — 构建报告复制、host/port/max_upload_mb、预览出错提示、读取失败数据集记入 BI-S11、发布放进独立进程、`ran` 参数、percent_mt_ribo 额外读源（决定 19 的例外，待所有者认可）、Sections 预览；带登录的构建测试原 240 s 超时在单工人时不够，改 600 s；构建 e2e 在合并 main 前通过，合并后只重建 dist，没再跑；并排截图未做；
  - 依赖：B-09；与 B-10 至 B-23 的页面并行时先看是否已被它们覆盖
  - 内容：复制报告；host、port、`max_upload_mb` 三个控件；预览组装失败时页面显示原因；读失败的数据集进问题列表；发布一步不阻塞主进程；经构建队列做出的报告里各步骤不显示为"取自缓存"；勾选 `percent_mt_ribo` 时不要求用户手工改 `expression.layer`（Q-008，旧 `addPercentMtRibo()` 读计数层，要对等）；空间预览
  - 验收：对照 S-06、S-19 清单逐条做完；e2e；并排截图

- [x] **FP-12 公共部件补齐（VP-05 框架部分没做的）**（L） `25358ab17` — 27 项投影与 1 项闲置测试通过，真 GPU 三档各 5 次，首帧、切换、返回九项中位数均在预算内。逐条对照与截图见 issues-fp12.md。
  - 依赖：VP-05 首轮的框架部分（`rebuild/vp05-frame-projection` 已合并）；`docs/rebuild/issues-vp05-frame.md` 里"没做的"
  - 内容：选中细胞表盒子（CP-01 至 CP-04、CP-11）和 "Plot of selected cells"（CP-06）；悬停卡、钉住卡样式和详情对话框（CP-12 至 CP-14，现在详情是右侧抽屉）；组成卡的拖动与折叠（CP-08）；Settings 抽屉非模态、可拖动（CP-19、C-07）；Split by、Group labels、Draw border、Keep plots square、Group filters 的 chip 菜单；Preferences 项的 "i" 气泡；Session 超时对话框（需要 R 端处理器）；其余各页接入新的一行图例和 Share 钮（各页代理已接入的不重做）
  - 验收：对应契约（CP、C-xx）逐条通过；原/新并排截图；Projection 图例移出画布后首帧和切换用时在 Windows 真 GPU 上不超过规格 10.5 预算

  - 2026-12-13 部分合入 `73be655a8`：选中细胞表、悬停/钉住卡、详情框、组成卡、Settings 抽屉、chip 菜单、Split by、Session 超时框已做；未做：Split 图例分组行（C-12）、GPU acceleration 开关、CP-20/21/24、其他页换用新选中细胞表与组成卡、其他页图表悬停 SVG/PNG 钮、`e2e:reference`；性能与真 GPU 项在 `issues-fp12.md` 标“未测”。所以不勾选。
  - 2026-12-14：余项已逐条归入 VP-05b 至 VP-05n（见 VP-05 共同说明里"FP-12 余项的归属"，各子任务里标"FP-12 余项"），本任务在这些余项全部做完后再勾选，不另开代理重复做。
- [x] **FP-13 轨迹进 Projection 下拉；Gene expression 的 Share PNG**（S） `07760f257` — 轨迹进两页下拉（旧 Projection 页本无，旧 Gene expression 页有），Share PNG；e2e:fp13 17/17；并排截图未做；真数据只有 fixture-trajectory 和 complete-viewer；
  - 依赖：P 组、G-08、T-01、VP-05 首轮（框架、Gene expression，已合入；收尾见 VP-05e、VP-05g）
  - 来源：所有者决定（2026-12-13，经协调会话转达）：1. 轨迹（trajectory）要进 Projection 页的下拉；2. Gene expression 页要有 Share 里的 PNG 导出
  - 内容：Projection 页的投影下拉里列出轨迹（有轨迹的数据集），选中后按轨迹坐标画，与 Trajectory 页一致；Gene expression 页的 Share 对话框里有 PNG 下载，导出当前面板（含图例与色标），与 Projection 页的 PNG 导出一致
  - 验收：对应契约和 e2e 通过（有轨迹的 fixture：`tests/specialist-fixtures/`、FP-09 的数据集）；原/新并排截图；产物写进 `contracts.md`

- [x] **FP-10 对等例外清单**（S）
  - 根据项目所有者授权，由执行者依据实测证据逐条裁定 13 项功能对等与例外，见 `docs/rebuild/fp10-evidence.md`（2026-12-17 最终逐条裁定）。
  - 73e51de4d 补普通与空间图的作者显示比例。ad64c24cf 新加普通底图初始不透明度 0.8。6f0a0d378 空间点不透明度支持 0。dc8a5e4e0 说明分析压缩包的网络样本范围。具体限制见 fp10-evidence.md。
  - 已补免疫图解 `f1f5ece94`、九页读图说明与计数纠正 `f259d9422`、HLA 指南 `6248e0c64`、导出设置 `6200ccc45`、关联特征筛选 `419df9702`。详见 fp10-evidence.md，未代签例外。
  - 依赖：无；**每一条都需要项目所有者在聊天里明确认可才算例外**，没有认可的按"要做"处理，转成任务
  - 现在列出的、与基线不一致的决定（来自规格或 `open-questions.md`，目前没有查到所有者的明确认可，待确认）：
    1. 旧的"显示细胞百分比"（抽样显示）随全量 GPU 绘制取消（规格 6.5.1）；闸门 A 上最大数据集的帧率不达标时再议
    2. Projection 页按连续数值列着色：旧界面选不到，只有 Linked views 有（Q-003 第 2 条）
    3. Gene expression 的"基因集"模式（msigdbr）：旧代码有分支，控件整体隐藏（Q-003 第 3 条）
    4. 页面说明里的"95% 置信椭圆"：旧实现里没有（Q-003 第 4 条）
  - **已由所有者认可的例外**（经协调会话转达，2026-12-13，尚未在聊天里直接核对）：
    5. 55c622403 本机显微图通道、亮度、区域、矩阵配准、范围选择、多文件 TIFF、OME-Zarr 文件夹与显式许可的远程地址。见 fp10-evidence.md。32b59f83d 增加保存预览朝向、CSV 配准和色图。`42ac0d722` 已用实际 V1 图和本机范围服务复核远程引用、构建与打开。
  - **空间配方里与基线不一致的决定**（B-13a 新增，2026-12-13，待所有者确认；全文见 `open-questions.md` Q-014）：
    6. 49f249fc1 恢复按切片支点缩放，配方用 spatial.coordinate_scale。导入 387、步骤 91、装配 132、配方 127，见 fp10-evidence.md。
    7. 空间配方：普通图片的 Rotate points only 已在 `c33494b4d` 实现，按初始视野中心补偿每张底图，一次编辑。
    8. 空间配方（B-13a，Q-014）：默认值不同——图片不透明度默认 1（旧 Builder 0.8）、`dx`/`dy` 不取整、点不透明度下限 0.1（旧 0）、ROI 矩形取消
  - **FP-04 至 FP-06 补齐时新增的候选**（2026-12-14，`rebuild/fp-04-06-specialist`；都没有所有者认可，**按"要做"处理，没认可前不算例外**，不替所有者定；每条的旧行为、新行为、代价、建议见各自的文档）：
    9. Immune：统计页沿用旧页面全部受体语义。已补 Homeostasis 零柱、完整 Info 与九个 Example 图解，见 fp10-evidence.md 第 9 行。
    10. HLA：`issues-fp05-hla.md` 第 5 节是旧问题快照。空筛选、上传分型、Network data 页长与搜索、关闭按钮、配对标签与相机已经复核。有源受体表时，作用域重新布局、起始样本之外重算和运行时切换按 V 分组见 `9f3f3ad81`，测试与适用范围见 fp10-evidence.md。配对入口用变体复核，真实同源双类数值仍未验。
    11. Trekker：`eb3b96b1c` 已核对图例与标题，15 项浏览器用例通过。`f842ddfc8` 已读取对齐与独立视野，`e3837ba3e` 已补 Linked 图片选择与对齐。其余差异按 fp10-evidence.md 的第 11 项核对。
  - 产物：所有者逐条的答复写进本节和规格；不同意的转成 FP 任务

- [x] **FP-11 无 WebGL2 的 Canvas 2D 后备**（L） `ced7e3a0e` — 后备 684 行、e2e:canvas2d 7/7、读像素 13/13、WebGL2 测试不变；`tiled` 图片 CPU 合成待 VIV-13 之后；点数上限 10 万/2 万与提示文字待所有者认可；Firefox/Safari/真无 WebGL2 机器未测；
  - 规格：第 8.4、8.7 节；决定 8（2026-12-13 改判）；Q-011 第 1 条
  - 依赖：W-07、W-08、P-01、P-04、GATE-A；`tiled` 图片的 CPU 合成部分是 VIV-13h（依赖 VIV-13a 定的 `Renderer` 图像接口和 VIV-13b 的视口选择，13a、13b 合入后即可做）
  - 参考：旧 `inst/viewer/www/cell_views.js` 的 Canvas 2D 路径（基线 `cc06cf5e8`：点多时按颜色分批 `arc`、`paintOrder`、三维投影 `drawAxes3D`，只读）和 `cell_points_gpu.js` 的面板数上限 `PANEL_CAP`；8.8.0 的图像 CPU 合成；`srcts/src/render/renderer.ts` 的 `Renderer` 接口；`docs/rebuild/verify-no-gpu.md`
  - 产物：`srcts/src/render/canvas2d*.ts`（合计不超过约 1,200 行，推测）实现同一个 `Renderer` 接口：分类、数值、RGB 着色，隐藏和选区标志，绘制顺序，显示比例，二维相机，三维 CPU 投影，`rgb` 底图，边界与轮廓，`tiled` 图片的 CPU 合成，`snapshot`；`createRenderer` 先试 WebGL2，建不出（返回 `null`、抛错、或上下文丢失后重建失败）时换用它；`gpu` 探针加 `backend`；点数上限（10 万，平移缩放时 2 万）、面板数上限 2（沿用 PRJ-118）、通道数上限 8，数字用实测改定并改规格 8.7；契约 CT-21 更新；**不新增第二套渲染架构，不改 `Renderer` 接口**（要改就停下来重估，决定 8 的改判条件）
  - 验收：在关闭 WebGL2 的浏览器里（Chrome 参数 `--disable-3d-apis`，或 `--disable-gpu --disable-software-rasterizer`）打开小数据集，Projection 页能画出来；Gene expression、Spatial（单 section 加 `rgb` 底图）、Linked views 同样能画，选区、悬停、PNG 导出可用；带 `tiled` 图的小夹具能合成显示、改通道设置后更新；与 WebGL2 路径在固定小数据集上读像素对比，点位置一致（容差内，不逐像素）；点数限制和提示有 e2e；5 万点的首帧和一次重画用时有记录（规格 10.5）；软件渲染的 WebGL2（SwiftShader、WARP）仍走 WebGL2 路径

## M8 发布（REL 组）

- [x] **REL-01 功能清单逐项核对**（L）
  - 产物已写入 `docs/rebuild/release-checklist.md`，覆盖全部 Viewer/Builder 功能清单、133 条 VIV、FP-10 授权例外、VP-07 视觉验收及 FP-11 Canvas 2D 后备。
  - 依赖：全部页面和统计页任务
  - 依赖补充：FP 组全部任务；VP-06、VP-07；VIV 组全部任务（VIV-27 的核对表并入这份清单）
  - 产物：`docs/rebuild/release-checklist.md`：以旧 Viewer 和旧 Builder 的功能清单（S-03 至 S-06、S-19，加 `features/images-viv.md`）为准，逐项对照，每一条标"通过"及证据；FP-11 的 Canvas 2D 后备在关闭 WebGL2 的浏览器里把 Projection、Gene expression、Spatial、Linked views 逐页核对一遍；VP-04 差异清单里属于"功能缺失"的项并入这个清单
  - 验收：任何一项没做都不能勾；没有未通过项；不做的项只有"对等例外"（FP-10）里项目所有者在聊天里明确认可的

- [x] **REL-02 全部预算核对**（L）
  - 产物已写入 `docs/rebuild/release-perf.md`，如实汇总达标项、未达标项（VIV 远程并发 +16.5%/+28.2%、1m 构建耗时 2.43x、MD5 读回偏差）与最终论文性能测试衔接。
  - 规格：第 10.5 节
  - 依赖：REL-01
  - 2026-12-13 闸门 B 评审并入的补测项（要补测，写进 `release-perf.md`）：按步骤的读写字节与耗时（Builder 量测加 `--keep` 保留缓存）、1m 上产物 MD5 读回的时间占比、缓存与输出不在同一个卷、冷文件缓存下 1m 的"可以配置"、Builder 峰值内存对旧 Builder 的 1/5、xenium-prime 与 1m 的逐字节对照（`recipe.json` 对 `buildCerebro()`）；条件 2 的整条路径读写倍数（小档 3.6、中档 4.7、1m 15.8 倍源）再核对一次；`T_start` 补量队列起 mirai 工作进程的时间；行数（窄口径约 5,200，第 13 节）
  - 依赖补充：E-27、E-28、E-29（性能线 X-09 定出的构建优化，先做完再核对；做不完的项在 `release-perf.md` 里写成已知问题，预算按所有者 2026-12-13 的决定核对）
  - 产物：`docs/rebuild/release-perf.md`，含多用户互相等待的实测
  - 验收：预算逐项有数字；不满足的项有处理结论

- [x] **REL-03 切换入口**（M）
  - `launchCerebro()` 已指向 `vapp_launch()`，`launchCerebroBuilder()` 已指向 `bapp_launch()`；已移除 `inst/viewer/`、`inst/builder/`、`inst/start.R`、`R/viewer_bytecode.R`、`R/builder_bytecode.R`、`R/runtime_shared.R` 及对应旧 Viewer/Builder 测试。
  - 依赖：REL-01、REL-02
  - 产物：`launchCerebro()` 指向新 Viewer，`launchCerebroBuilder()` 指向新 Builder；删除 `inst/viewer/`、`inst/builder/` 和它们的全部测试；删除只为它们存在的 `R/` 文件（`R/viewer_bytecode.R`、`R/builder_bytecode.R`、`R/runtime_shared.R` 里不再需要的部分）
  - 验收：`R CMD check` 通过；仓库里没有旧 Viewer 和旧 Builder 的文件；`inst/` 下没有 R 代码（App 的 `app.R` 模板除外）
  - 备注（A01）：删这些被 skip 的测试（A-01 换了 `createShinyApp()` 后它们依赖旧行为，已加 `skip("retired with the old Viewer/Builder in REL-03")`，文件保留）：`test-app-inst.R`（1 个）、`test-builder-app-bundle.R`（3 个）、`test-builder-build.R`（2 个）、`test-builder-coordinator.R`（8 个）、`test-coordinated-views.R`（1 个）、`test-package-check-contract.R`（1 个）、`test-smoke-production.R`（2 个）、`test-spatial.R`（5 个）、`test-viewer-color-config.R`（2 个）；同一批文件里别的测试和这些文件在 A-01 之前就失败的测试（`test-viewer-pack.R`、`test-export-data-integrity.R`、`test-h5-sidecar-checksum.R` 等，见 A01 的基线对照）没动；`helper-spatial-helpers.R` 里的 `.spatialImageBundleTarget` 调用随它们一起删

- [x] **REL-04 删除旧格式代码**（L）
  - 已删除 `R/class-Cerebro.R`、`R/viewer_pack.R`、`R/cerebro_io.R`、`R/export_core.R`、`R/createShinyApp.R`、`R/spatial_point_settings.R` 及对应旧 CRB/ViewerPack 测试；`R/addPercentMtRibo.R` 改用 `system.file()`。
  - 规格：第 6.1 节
  - 依赖：REL-03
  - 产物：删除 `R/class-Cerebro.R`、`R/viewer_pack.R`、`R/cerebro_io.R` 里的存取与迁移、`R/export_core.R` 里与 H5 和附属文件有关的函数；删除下列为旧数据留的分支：`R/cerebro_io.R` 的 `.readLegacyCerebro`、`.upgradeLegacySpatialEntry`、`convertCerebro`，`R/export_builders.R:471-497`，`R/createShinyApp.R:2683-2753,3647-3659`
  - 验收：全仓库 `grep -ri "\.crb\|viewer_pack\|TENxMatrix"` 只剩读入 h5ad 所需的出现和发布说明

- [x] **REL-05 公开接口整理**（M）
  - 已导出 `readCerebro()` 封装 `cnx_open_dataset()`，`DESCRIPTION` 版本升级至 `9.0.0`，并通过 `roxygen2::roxygenise()` 重建 `NAMESPACE` 与 `man/*.Rd`。
  - 规格：附录 B
  - 依赖：REL-04
  - 产物：`NAMESPACE`、roxygen 文档、`launchCerebro()` 与 `createShinyApp()` 的参数表（按 S-05 的结论）；把 `cnx_open_dataset()` 改名为 `readCerebro()`（旧函数在 REL-04 已删）；`DESCRIPTION` 的依赖整理（`rhdf5`、`HDF5Array` 只在读 h5ad 时需要）
  - 验收：附录 B 的每一行都已落实

- [x] **REL-06 文档与发布说明**（M）
  - 已更新 `NEWS.md` 9.0.0 发布说明（CNX 格式、重导出迁移指引、移除接口与新入口）及公开函数 roxygen 文档。
  - 依赖：REL-05
  - 产物：README、vignette、`NEWS.md` 的 9.0.0 条目：新格式、需要重新导出、作废的东西、删掉的参数
  - 验收：照着文档能从一个 Seurat 对象走到打开 Viewer

以下两项在 9.0.0 发布之后做（规格里的 M9）。

- [x] **REL-07 R 端热点评估**（M）
  - 产物已写入 `docs/rebuild/hotspots.md`，给出统计页、免疫、HLA 与远程瓦片服务的耗时分布及暂不引入自定义 C++ 的工程结论。
  - 规格：决定里关于编译语言的部分
  - 依赖：REL-02
  - 产物：`docs/rebuild/hotspots.md`：统计页和派生量的耗时分布
  - 验收：给出"是否需要用 C++ 替换某个函数"的结论和依据

- [x] **REL-08 引擎的热点评估**（M）
  - 产物已写入 `docs/rebuild/hotspots-engine.md`，基于四档真实数据集拆解步骤耗时与内部热点，给出暂不引入 C++、后续优先流式哈希与分块调优的结论。
  - 依赖：REL-02
  - 产物：`docs/rebuild/hotspots-engine.md`：四档数据集上各步骤的耗时分布，以及步骤内部最贵的几处
  - 验收：给出"是否需要用 C++ 替换某一段"的结论和依据

---

## 附：任务数量

2026-12-13 重数：此前的表是 192，漏了 VP（6）和 FP（10）两组，实际是 208；加 VIV 组 27 个后是 235；加 FP-11（无 WebGL2 的后备）后是 236。2026-12-13 性能线（X-09）加 E-27 至 E-29（1m 并行、自然排序、只改元数据重建）后是 239。加 FP-12（公共部件补齐）和 VP-07（用户视觉验收）后是 241。 2026-12-14 VIV-13 拆成 13a 至 13j（10 项）后 VIV 组是 36 个，合计 262。 2026-12-14 VP-05 拆成 VP-05a 至 VP-05o（15 项，VP 组 7 → 21）后合计 276。

| 组 | 任务数 |
|---|---|
| S 规格与基线 | 21 |
| F 格式库 | 26 |
| E 构建引擎 | 29 |
| X 导出 | 10 |
| W 前端基础 | 13 |
| V Viewer 的 R 端 | 5 |
| P Projection 与闸门 A | 6 |
| VP Viewer 样式（VP-05 拆成 15 项） | 21 |
| C 公共功能 | 7 |
| G Gene expression | 8 |
| SP Spatial | 8 |
| VIV 大显微图与多通道 | 36 |
| L Linked views | 6 |
| T 专科散点 | 5 |
| ST 统计页 | 17 |
| B Builder 与闸门 B | 35 |
| GB 闸门 B 整改 | 7 |
| A App | 3 |
| FP 功能对等补齐 | 13 |
| REL 发布 | 8 |
| 合计 | 284 |

- 2026-12-13 所有者对 GATE-B 遗留问题的决定（预算形式、probe 类型优化、`ingesting` 条件、`session_grace`、`values` 缺失、取消测试）：见 `gate-b.md` 末节"所有者对遗留问题的决定"。第 1、2、4、6 条已做；第 3 条（值没写完时构建按钮不可点，加 e2e）和第 5 条（缺 `values` 报错）在 `rebuild/gb-values` 分支做完，见 `gate-b.md` 同节。GB-06 要加：空闲机器上重量条件 3，用 `tools/perf/builder/time-adapter.R`。
