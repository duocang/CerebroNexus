# 功能清单：外壳（S-05）

- 范围：Viewer 的外壳，即侧栏、数据集切换与上传、登录与访问令牌、设置、颜色管理、欢迎语、Data info、Gene ID conversion、About、分享/保存视图的入口、`launchCerebro()` 与 `createShinyApp()` 的每个参数。各散点页、统计页的内容在 S-03、S-04。
- 写法：按能力写（规格第 3.3 节）。每条是"用户能做到什么，结果在哪里看得到"，不记控件、布局和点击顺序。旧实现里为容错而存在的第二套实现不列入（见第 12 节）。
- 位置：旧实现的位置基于提交 `801bd38f8`，以函数名为准，仅供查证。
- 列：**编号**稳定，不复用；**验收点**是可观察的结果；**数据来源**用规格第 4 节的资源名；**R**表示是否需要 R 端参与（"否"表示浏览器读文件即可）。
- 改动：与旧实现不同之处在条目末尾标 **[改]**，默认值变了也标。

## 1. 启动与入口

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-001 | 用一个或多个数据集启动 Viewer。多个数据集时每个必须有唯一、非空的名字，名字是链接和保存状态里的数据集身份 | 给两个同名数据集，启动即报错并说明；单个数据集可不命名 | 清单 | 是 |
| SHL-002 | 启动时校验每个数据集（清单级）；任何一个不可读或不合格，应用启动失败并给出该数据集的名字和原因 | 故意损坏一个资源的字节数，启动报错指向该数据集；不是进了会话才报错 | 清单 | 是 |
| SHL-003 | 两种模式：开放（用户可上传自己的数据集和本次会话的 HLA 分型）与封闭（只显示预置数据集及其存储的 HLA 分型，上传控件隐藏，处理函数也拒绝上传） | 封闭模式下用脚本直接发上传请求被拒绝；视图配置 JSON 的导入两种模式都可用 | — | 是 |
| SHL-004 | 启动函数返回一个 Shiny 应用对象，由调用者运行；额外参数原样交给 Shiny（如 `host`、`port`、`options`） | `runApp(launchCerebro(...), port = …)` 在指定端口起来 | — | 是 |
| SHL-005 | 命令行启动：`Rscript <包目录>/start.R --port= --host= --mode= --browser --require-token=auto\|true\|false name=路径 …`，也可 `source()` 后调用 `cerebroStart()` | 命令行起一个有名字的两个数据集，网址能打开；`--require-token` 三个取值各自生效 | — | 是 |
| SHL-006 | 上传大小上限（MB，默认 800），应用停止后恢复 Shiny 原来的上限；封闭的 App 上限不超过 6 MB | 上传一个超过上限的文件被拒；停止后 `getOption("shiny.maxRequestSize")` 恢复 | — | 是 |
| SHL-007 | 欢迎语：可含 HTML 的一段文字，显示在 Data info 页顶部。开放模式没设置时提示"加载你的数据或浏览预置数据"，封闭模式没设置时提示"用侧栏的页面浏览当前数据集" | 设置欢迎语后 Data info 顶部原样显示；两种模式的默认句子不同 | 配置 | 否 |
| SHL-008 | Linux 上准备生成的 App 的登录文件权限（`start-linux.sh`：数据库 0600、目录 0700、口令文件 0600；可只准备不启动、可指定服务账户；已正确的不动；不读不印口令） | 对 Windows 拷来的 App 运行后权限正确；重复运行无副作用；只读存储上权限已对则不报错 | — | 否（脚本） |

## 2. 访问与登录

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-101 | 每次运行一个新的访问令牌：开放模式且绑定回环地址时默认要求；可强制要求或明确关闭；令牌在网址里，启动时在 R 控制台打印授权网址，应用自己开浏览器时用带令牌的网址 | 不带令牌打开页面，会话被关闭并提示"需要访问令牌"；带令牌正常；应用重新运行得到新令牌 | — | 是 |
| SHL-102 | 开放模式绑定到非回环地址且没有令牌时给出警告 | `host = "0.0.0.0"` 且 `require_token = FALSE` 时控制台有警告 | — | 是 |
| SHL-103 | 页面响应不带来源信息（`Referrer-Policy: no-referrer`），带令牌的网址不外泄 | 响应头存在 | — | 是 |
| SHL-104 | 生成的 App 可要求登录：账户库是加密的 SQLite，口令来自环境变量或 App 目录里的口令文件（进程环境变量优先）；登录页、登出、登录超时（1 至 1440 分钟，默认 15） | 无账户不能进；登出后页面重载、会话关闭；超时后要求重新登录 | 登录库 | 是 |
| SHL-105 | 登录尝试限速：每个来源前 4 次失败不等待，之后等待 30 秒起每次翻倍，上限 900 秒；成功即清零；等待中提示剩余秒数；来源按 `REMOTE_ADDR` 识别，反向代理后按环境变量 `CEREBRO_AUTH_CLIENT_HEADER` 指定的请求头的最后一项 | 连续失败第 5 次起被拒绝检查并提示等待；过了等待时间可重试 | — | 是 |
| SHL-106 | 登录与网址令牌的衔接：通过登录的会话领一张一次性票据（120 秒内有效、绑定当次令牌），票据被兑换后才启动数据会话 | 重放同一张票据无效；超过 120 秒无效 | — | 是 |
| SHL-107 | 登录库的运行前检查：库文件和上级目录对运行用户可访问，口令存在且能解开库，否则启动失败并说明（含 Linux 权限提示） | 删掉口令环境变量后启动失败，消息指出变量名 | 登录库 | 是 |
| SHL-108 | 空闲会话超时：10 分钟无操作，弹出 60 秒倒计时的对话框，可继续；到时关闭会话并提示超时 | 静置后出现倒计时；点继续则重新计时；到时会话关闭 | — | 否（浏览器），关闭会话需 R |
| SHL-109 | 登录用的页面样式和反馈：登录中按钮禁用并播报"正在登录"，失败信息可读 | 登录中重复点击不产生第二次提交 | — | 否 |

## 3. 页面与导航

页面共 17 个：Data info、Projection、Linked views、Groups、Marker genes、Most expressed genes、Enriched pathways、Extra material、Immune repertoire、Trajectory、Spatial、Trekker、HLA & TCR motifs、Gene expression、Gene ID conversion、Colour management、About。每个有稳定的页面标识：`data_info`、`projection`、`linked_views`、`groups`、`marker_genes`、`most_expressed_genes`、`enriched_pathways`、`extra_material`、`immune_repertoire`、`trajectory`、`spatial`、`trekker`、`hla_tcr_motifs`、`gene_expression`、`gene_id_conversion`、`color_management`、`about`。

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-201 | 侧栏列出当前数据集能显示的页面；数据集没有对应内容的页面不出现。哪些页面可见只由清单的 `pages` 决定 | 切换到一个没有 Spatial 的数据集，Spatial 从侧栏消失；两个应用对同一数据集给出同一组页面 | 清单 `pages` | 否 [改] |
| SHL-202 | 每个数据集都有的页面：Data info、Groups、Gene expression、Gene ID conversion、Colour management、About；Projection 在数据集有至少一个投影时出现，Linked views 在数据集支持时出现 | 一个没有任何投影的数据集没有 Projection 页 | 清单 `projections`、`pages` | 否 |
| SHL-203 | 起始页：作者可指定（默认 Data info）；只在数据集载入后尝试一次，之后切换数据集不再触发跳转；分享链接里的页面优先；起始页对第一个数据集不可用时留在 Data info | 指定 `spatial` 为起始页，打开第一个数据集时直接进入 Spatial；切换数据集后不再自动跳 | 配置 | 否 |
| SHL-204 | 地址栏跟随当前页（`?page=<标识>`），复制网址能在新会话打开同一页；未知或重复的页面参数被忽略 | 在 Groups 页复制网址，新标签打开即 Groups；`?page=xxx` 回到默认起始页 | — | 否 |
| SHL-205 | 数据集的深链接：`?dataset=<名字>` 或网址路径的最后一段（URL 解码后）选中数据集；不匹配时显示警告"链接里的数据集不存在，已显示另一个"，不静默换 | 路径 `/app/TCR` 选中名为 `TCR` 的数据集；写错名字有警告 | — | 否 |
| SHL-206 | 当前页对新数据集不可用时，回到 Data info 并提示"这个页面对所选数据集不可用"；Linked views 不可用时回到 Projection 并提示"这个数据集只有一个视图" | 在 Spatial 页切到无空间数据的数据集，落到 Data info 且有提示 | 清单 `pages` | 否 |
| SHL-207 | 侧栏头部显示品牌图和包版本号；窄屏时侧栏是可开关的抽屉（有遮罩和关闭按钮） | 窄屏下抽屉打开时背景不可操作，Esc 或点遮罩关闭 | — | 否 |
| SHL-208 | 键盘与读屏可用：跳到主内容的链接、状态播报区（页面加载、PNG 导出结果、会话状态）、对话框有标签和焦点管理；尊重"减少动效" | 键盘 Tab 的第一个目标是"跳到主内容"；减少动效时启动遮罩无淡出动画 | — | 否 |
| SHL-209 | 启动遮罩：首个页面稳定（或首图预览已出）前盖住页面，显示"正在打开工作区"；超时或失败显示"重新载入"按钮；访问令牌被拒时直接撤掉遮罩 | 慢速网络下遮罩直到首图出现才消失；失败时按钮可用 | — | 否 |
| SHL-210 | 页面切换时的加载提示（"正在准备数据和可视化"），与读屏播报同步 | 切到一个需要读表的页面时有提示，页面稳定后消失 | — | 否 |
| SHL-211 | 通知：页面右侧的通知面板，显示警告和错误；通知打开不改变侧栏过渡 | 触发一次警告能看到并可关闭 | — | 否 |

## 4. 数据集：选择、切换、上传

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-301 | 数据集菜单（至少两个数据集时出现在侧栏顶部）：显示标签，标识是稳定的名字；标签可以重复，名字不能 | 两个数据集标签相同、名字不同，菜单分别列出且各自可选 | 配置 | 否 |
| SHL-302 | 初始数据集的选择顺序：网址指定 > 本会话当前选择 > 作者指定的初始数据集 > 第一个数据集 | 无任何指定时打开列表里第一个；作者指定则打开它；网址优先于作者 | 配置 | 否 [改：旧实现默认选文件最小的数据集，且有开关；新设计固定为第一个，见第 11 节] |
| SHL-303 | 切换数据集：选定后直接取新数据集的数据出图，不等 R；保持当前页（可用时） | 切换后首图的出现不依赖 R 的回应；当前页对新数据集可用时仍停在该页 | 清单 | 否 |
| SHL-304 | 开放模式上传自己的数据集：一个单文件（`.cnx.tar`），上传后替换预置数据集的菜单，显示上传的那一个；上传内容过清单级校验 | 上传一个合格的 `.cnx.tar` 后菜单只剩它；坏文件报错且保留原菜单 | `.cnx.tar` | 是 [改：旧实现上传 `.crb` 或 `.rds`] |
| SHL-305 | 没有任何配置的数据集时，用包里自带的示例数据集打开 | 无参数启动能看到示例数据 | 包内示例 | 是 |
| SHL-306 | 数据集目录对外可取：浏览器按清单里的资源描述直接读文件，不经 R 的 websocket | 网络面板里数组请求是普通 GET，不是 websocket 帧 | 全部资源 | 是（注册静态路径） |

## 5. Data info 页

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-401 | 数据集概览：名称、物种（hg 显示为 Human，mm 为 Mouse，其他原样）、导出日期、描述（有则显示） | 示例数据集显示 Human/Mouse、日期；没有描述时不留空框 | `dataset` | 否 |
| SHL-402 | 数量卡片：细胞数、基因数、样本数、空间视图数（有才显示） | 数字与数值参考一致，千分位分隔 | `n_cells`、`expression`、样本列 `counts`、`spatial` | 否 |
| SHL-403 | 样本组成：每个样本的细胞数和占比，条形颜色与其他页的该样本颜色一致；有缺失注释的细胞单独注明被排除的数量 | 条形颜色与 Groups 页相同；缺失数量与 `na_level` 的计数一致 | 样本列 `counts`、`colors` | 否 |
| SHL-404 | 细胞注释组成：选一个分组列，看每个取值的细胞数和占比与颜色 | 换列后条形更新，颜色与颜色管理里一致；不出现在没有分组列的数据集 | 分组列 `counts`、`colors` | 否 |
| SHL-405 | "探索这个数据集"入口：按数据集内容列出可去的页面（Projection、Gene expression、Groups、Spatial、Trajectory、Immune repertoire、Marker genes、Enriched pathways、Extra material），点即跳转 | 无空间数据的数据集没有 Spatial 入口；点击入口后侧栏同步 | 清单 `pages` | 否 |
| SHL-406 | 数据来源说明：作者填写的来源文字（有则显示，不含路径） | 有 `source` 时显示在页尾 | `dataset.source` | 否 |
| SHL-407 | 概览只读清单，不触发读大表：打开 Data info 不读取表达矩阵 | 打开页面的文件读取记录里没有 `expr/` | 清单 | 否 |

## 6. 设置与偏好

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-501 | 侧栏底部的偏好开关：GPU 加速（默认开；关则用 CPU 绘制）、细胞悬停提示（默认开）、"最高表达在上"（默认开，与 Gene expression 页的同名选项互相同步）、"显示全部面板"（只在没有 GPU 的浏览器出现，默认关；开启后不限制 2 个面板） | 关闭 GPU 加速后各散点页改用 CPU 路径且结果一致；悬停提示开关即时生效；两处"最高表达在上"始终同值 | — | 否 [改：旧实现经 R 发消息；新设计只在浏览器] |
| SHL-502 | 每个偏好有一句帮助，悬停、聚焦或点击小标记弹出气泡，Esc 关闭 | 键盘聚焦能读出帮助 | — | 否 |
| SHL-503 | 页面设置抽屉：各散点页和统计页把次要控件放进右侧的设置抽屉；抽屉可拖到左边、窄屏变全屏对话框，打开时背景不可操作，Esc 或关闭按钮收起 | 在窄屏下打开抽屉，背景不可点；拖动位置在本会话内保持 | — | 否 |
| SHL-504 | 信息按钮：每页的 info 按钮弹出该页的说明（标题加文字），可关闭 | 每页都有 info 且内容不为空 | — | 否 |
| SHL-505 | 作者预设（每个数据集）：默认投影、点大小（1–20，默认 4）、点透明度（0.1–1，默认 1）、展示的细胞百分比（10–100，默认 100）、空间部分的点外观与展示百分比、各页的显示默认值（标签、边框、方形、字号、字体、颜色分位裁剪、基因调色板、分面板模式、排序、趋势线、Spatial 布局为单图或网格、轨迹密度透明度、免疫组库散点大小与透明度、HLA 图例与节点缩放等）、Linked views 初次打开的投影、默认轨迹、免疫组库显示哪些子页、Extra material 的表名 | 示例数据集各项预设生效；预设越界值在写入时被拒绝；用户在界面里改动不写回预设 | 清单 `defaults` | 否 [改：写进清单，不再是运行时选项] |
| SHL-506 | 偏好不持久化：刷新页面后恢复默认 | 刷新后四个开关回到默认 | — | 否 |

## 7. 颜色管理页

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-601 | 为每个分组列的每个取值设置颜色，所有页面立即使用；每个分组列一个折叠框，细胞周期列也在其中 | 在颜色管理里改一个颜色，Projection、Groups、Data info 的条形同时变色 | 各列 `colors` | 否 |
| SHL-602 | 默认颜色：作者给了就用作者的；没给就用内置的 40 色定性色板，超过 40 个取值时后面的颜色用生成法补，任意两色间保持最大距离；加一个取值不改变已有取值的颜色；细胞周期用固定四色（G1、S、G2M、`-`） | 同一数据集两次打开颜色相同；取值数从 41 增至 42 时前 41 个颜色不变 | 各列 `levels`、`colors` | 否 |
| SHL-603 | 颜色选择器依赖的包不可用时提示如何安装，页面其余功能不受影响 | 去掉依赖包时给出可读提示 | — | 否 |
| SHL-604 | 颜色在当前会话内按数据集分别记住，切换数据集再切回不丢 | 改色，切到别的数据集再回来，颜色仍在；刷新页面后恢复作者默认 | — | 否 |

## 8. Gene ID conversion 页

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-701 | 小鼠或人的基因 ID 与基因符号互查：表含 Gencode、Ensembl、Havana 的 ID、符号和类型；参考版本为小鼠 M16、人 27 | 查一个已知的人类基因符号得到对应 ID；两个物种的表行数与数值参考一致 | 包内参考表 | 是（表在包里；规格未规定放入 CNX） |
| SHL-702 | 表可搜索、分页（15/30/50/100，默认 50）、多选，并能复制、下载 Excel 和 CSV、打印 | 导出的 CSV 与屏幕上的筛选结果一致 | 同上 | 是 |

## 9. About 页

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-801 | 显示包版本、当前维护者、项目简介、来源声明（原 cerebroApp 作者）、链接（GitHub、文档、在线演示）、引用格式（含当前版本号）、许可证、致谢 | 版本号与 `packageVersion("CerebroNexus")` 相同；版本未知时显示 unknown | 包元数据 | 否 |
| SHL-802 | 页面有标志图 | 图片可见且有替代文字 | 静态文件 | 否 |

## 10. 分享与保存视图（外壳入口，状态内容在 S-03 的 Linked views）

| 编号 | 能力 | 验收点 | 数据来源 | R |
|---|---|---|---|---|
| SHL-901 | 每个支持的视图有"分享"入口，弹出对话框：下载当前视图为 PNG；下载视图配置 JSON（显示状态和选中细胞的条形码，不含表达值、像素、文件路径、Builder 项目标识）；上传一个视图配置 JSON 在另一个兼容会话里恢复 | 下载再上传同一份 JSON，视图（页面、着色、选区、相机）完全一致；JSON 里没有路径 | 视图状态 | 否 |
| SHL-902 | 上传的视图配置经过校验：版本、字段类型、取值范围、引用的数据集和列必须存在；校验失败时说明哪一项不合格并保持当前视图不变 | 改坏一个字段的 JSON，上传后有明确报错，视图未变 | — | 否 |
| SHL-903 | PNG 下载有结果播报："已开始下载"或"这个图还没准备好" | 未就绪时点击得到提示，不出空文件 | — | 否 |
| SHL-904 | 视图配置导入在两种模式（开放、封闭）下都可用 | 封闭模式能导入 JSON | — | 否 |

## 11. 与旧实现的刻意差异（记入功能清单的默认值变化）

1. 初始数据集默认选第一个，不再是"文件最小的"（旧 `crb_pick_smallest_file`，生成的 App 默认真、Builder 里设假）。
2. 上传单位是 `.cnx.tar`，不再接受 `.crb`、`.rds`、`.cerebro`。
3. 偏好（GPU、悬停、排序）只存在于浏览器，不经 R。
4. 作者预设写进清单，不再有"运行时选项文件"（旧 `cerebro_config.rds`）。
5. 页面可见性只由清单 `pages` 决定。旧实现里 Viewer 和 Builder 各算一遍，且 Projection 页的显隐与"每个数据集都有的页面"清单不一致。
6. 数据集菜单只在至少两个数据集时出现，沿用旧行为。

## 12. 不列入的内容（旧实现里为容错或为旧机器存在）

- 第二套取数路径：Viewer Pack 与 `.crb` 并存时的各种回退、`.launch_reads_datasets`、原型对象的交接和驱逐、`crb_cache.R`、`source_cache.R`。
- 页面和首图的"保留页面文件"缓存、早期服务器的页面续接（`core/kept_document.R`、`core/early_server.R`、`ui_cache.R`）。它们实现的是"页面更快出来"，转为预算（规格第 10.5 节），不是能力。
- 静态资源前缀不可用时把 CSS、JS 内联的回退（`cerebro_css`、`cerebro_js`）。
- Shiny Server 上二进制 websocket 帧的包装（`transport_compat.R`）：新协议 websocket 上只有 JSON（规格第 9.1 节），这套包装不再需要。
- 服务器端的 JIT 编译开关和垃圾回收时机（`.viewerJitSuspend`、`.collectBeforeSessions`）。
- 隐藏的 `browser` 按钮（About 页里被脚本隐藏的调试按钮）。
- 懒加载包的清单（`.idle_packages`、`.lazy_imports_*`）。

## 13. 参数处置：`launchCerebro()`（10 个）

| # | 参数 | 处置 | 理由 |
|---|---|---|---|
| 1 | `mode` | 保留 | SHL-003；取值仍为 `"open"`、`"closed"` |
| 2 | `maxFileSize` | 改名为 `max_file_size`，单位仍是 MB，默认 800 | 与 `launchCerebroBuilder()` 的同名参数一致；只管上传（SHL-006） |
| 3 | `crb_file_to_load` | 改名为 `datasets`；接受 CNX 目录或 `.cnx.tar` 的路径，多个时必须是命名向量或列表 | 没有 `.crb`；名字规则不变（SHL-001） |
| 4 | `welcome_message` | 保留 | SHL-007；也写进生成的 App 的 `config.json` |
| 5 | `point_size` | 删除 | 属于每个数据集的作者预设（SHL-505），写进清单 `defaults`；启动时再给一个全局值是第二个来源，数据集多时含义不清 |
| 6 | `point_opacity` | 删除 | 同上 |
| 7 | `percentage_cells_to_show` | 删除 | 同上。**规格缺口**：规格第 4.5 节 `defaults` 没有"展示的细胞百分比"，需要补 |
| 8 | `projections_show_hover_info` | 删除 | 它是浏览器里的偏好开关（SHL-501），默认开；不需要启动参数 |
| 9 | `require_token` | 保留 | SHL-101；`NULL`（自动）、`TRUE`、`FALSE` 三值不变 |
| 10 | `...` | 保留 | 交给 `shiny::shinyApp()`（SHL-004）；`host`、`port` 通过 `options` 传 |

`cerebroStart()`（`start.R` 的入口，13 个参数）：`crb_file_to_load`→`datasets`、`port`、`host`、`mode`、`maxFileSize`→`max_file_size`、`welcome_message`、`require_token` 保留；`point_size`、`point_opacity`、`percentage_cells_to_show`、`projections_show_hover_info` 删除（同上）；`launch.browser` 保留；`root` 保留（包目录，供没加载包时定位）。命令行开关 `--port`、`--host`、`--mode`、`--browser`、`--require-token` 保留；位置参数 `name=路径` 保留。`cerebroStart()` 的 `mode` 默认是 `"closed"`，`launchCerebro()` 的是 `"open"`，这个不一致沿用，记为已知（命令行启动多用于托管）。

## 14. 参数处置：`createShinyApp()`（32 个）

规格第 6.7 节：`createShinyApp()` 与 Builder"生成 App"的产物相同，内部是引擎的 `package` 步骤。下面的目的地是 `docs/rebuild/features/builder-output.md` 里的配方字段路径。

| # | 参数 | 处置 | 理由与目的地 |
|---|---|---|---|
| 1 | `cerebro_data` | 改名为 `datasets` | 命名向量或列表，值是 CNX 目录；名字是数据集身份（SHL-001） |
| 2 | `result_dir` | 保留（配方 `output.dir` 加 `output.name`） | 产物位置 |
| 3 | `max_request_size` | 保留（配方 `output` 里补字段，见 builder-output.md） | 上传上限，MB，默认 8000；封闭 App 上限仍为 6 MB（SHL-006） |
| 4 | `port` | 保留（`output.port`） | 默认 8080 |
| 5 | `host` | 保留（`output.host`） | 默认 `127.0.0.1`；`localhost` 转为 `127.0.0.1` |
| 6 | `launch_browser` | 删除 | 是否开浏览器是运行者的选择，不是产物的属性；生成的 App 里 `app.R` 不强制 |
| 7 | `quiet` | 删除 | 同上，运行方式 |
| 8 | `display_mode` | 删除 | Shiny 的 `display.mode`，Builder 从未提供控件，默认 `"normal"`；没有使用场景 |
| 9 | `colors` | 删除 | 并入每个数据集的列颜色（配方 `datasets[].meta.colors`，落在清单 `meta[].colors`） |
| 10 | `cerebro_options` | 删除 | 旧实现的任意键逃生口。其中的 `exclude_trivial_metadata`（默认真；散点页只列分组列，不列其他元数据列）固定为真；`viewer_content` 由类型化的字段取代（SHL-505） |
| 11 | `overwrite` | 删除 | 发布固定为"原位改名、保留 `.previous`"（规格第 6.7 节）；不再有"拒绝覆盖"分支 |
| 12 | `verbose` | 删除 | 进度走引擎的 `progress` 回调（规格第 6.14 节） |
| 13 | `crb_pick_smallest_file` | 删除 | SHL-302：固定为第一个数据集；指定了初始数据集就用指定的 |
| 14 | `show_upload_ui` | 改名为配方的 `output.upload_ui` | SHL-003、SHL-304；`FALSE` 时 App 为封闭模式 |
| 15 | `welcome_message` | 保留（`output.welcome`） | SHL-007；默认 `"Welcome to CerebroNexus!"` |
| 16 | `point_size` | 删除 | SHL-505：并入数据集的作者预设（配方 `datasets[].appearance`），清单 `defaults` |
| 17 | `point_opacity` | 删除 | 同上 |
| 18 | `percentage_cells_to_show` | 删除 | 同上（规格缺口见第 13 节第 7 项） |
| 19 | `variable_to_compare` | 保留，并入数据集的作者预设 | 它让 Trajectory 页的"比较变量"选择只列分组列（真）或列全部元数据列（假）；旧实现是全局值或按数据集命名的值。新设计按数据集存（配方 `datasets[].appearance`，默认假）。该页是否保留此能力由 S-04 的 Trajectory 条目最终裁定 |
| 20 | `spatial_images` | 删除 | 图片是数据集的资源（清单 `spatial` 里的图片），在配方 `datasets[].spatial` 里配置；大显微图（`tiled`）同样，见 `images-viv.md` 的 I 组 |
| 21 | `spatial_image_settings` | 删除 | 对齐变换是 section 的预设（配方 `datasets[].spatial`） |
| 22 | `spatial_plot_rotation` | 删除 | 同上，section 的旋转预设 |
| 23 | `auth` | 保留（`createShinyApp(auth =)` 的形状不变：登录库路径、口令环境变量名、超时分钟） | 规格第 7.4 节继续用 shinymanager；配方只记"是否启用登录"，不记账户和口令 |
| 24 | `extra_tables` | 删除 | 附加表属于数据集（配方 `datasets[].attachments.tables`，清单 `tables/` 的 `extra_table`）；不再有 App 级的附加表 |
| 25 | `extra_tables_sheets` | 删除 | 工作簿里的 sheet 改名并入 `attachments.tables` 的条目 |
| 26 | `dataset_labels` | 保留（配方 `datasets[].name`） | 显示标签与身份分开（SHL-301） |
| 27 | `initial_dataset` | 保留（`output.initial_dataset`） | SHL-302；必须是某个数据集的名字 |
| 28 | `initial_page` | 保留（`output.initial_page`） | SHL-203；必须是 17 个页面标识之一，且对初始数据集可用 |
| 29 | `initial_projections` | 删除 | Linked views 首次打开的投影，并入数据集的作者预设。**配方缺口**：规格第 6.5 节 `projections` 只有 `exclude` 和 `default`，没有"初次显示哪几个"，见 builder-output.md |
| 30 | `spatial_point_appearance` | 删除 | 并入数据集的 spatial 预设（`datasets[].spatial`），清单 `spatial` 的 section 预设 |
| 31 | `spatial_roi_settings` | 删除 | 同上 |
| 32 | `spatial_percentage_cells_to_show` | 删除 | 并入数据集的作者预设（规格缺口同第 13 节第 7 项） |

统计：保留 10（`result_dir`、`max_request_size`、`port`、`host`、`welcome_message`、`variable_to_compare`、`auth`、`dataset_labels`、`initial_dataset`、`initial_page`），改名 2（`cerebro_data`→`datasets`、`show_upload_ui`→`output.upload_ui`），删除 20。共 32。

2026-12-13（决定 28）：新增一个参数 `remote_image_hosts`（配方 `output.remote_image_hosts`；`launchCerebro()` 也接受），允许远程图像的主机名，默认空；另有 `linked_image_dirs`（配方 `output.linked_image_dirs`；`launchCerebro()` 也接受），允许读取"只记路径"的图像的目录名单，默认空。两者都不在上面 32 个旧参数里，见 `images-viv.md` 的 G、I 组（VIV-601 至 607、VIV-803、VIV-804）。

### 14.1 `createShinyApp()` 的实际签名（A-01，`R/eng_app.R`）

```r
createShinyApp(
  datasets, result_dir,
  max_request_size = 8000, port = 8080, host = "127.0.0.1",
  welcome_message = NULL, upload_ui = FALSE, auth = NULL,
  dataset_labels = NULL, initial_dataset = NULL, initial_page = NULL,
  remote_image_hosts = NULL, linked_image_dirs = NULL
)
```

与上表的差别，各有原因：

- `datasets`：命名向量或列表，值是 `.cnx` 目录或 `.cnx.tar` 文件（后者先解包进缓存）；只有一个数据集时可不命名，名字取文件名。名字是数据集身份，也是 `initial_dataset` 的取值；`config.json` 里数据集的 `id` 按顺序是 `d01`、`d02`……，`name` 是显示名（`dataset_labels` 改的就是它）。**显示名要唯一**：它成为 App 里 `datasets/<名字>.cnx` 的目录名（规格 6.7.1），所以 SHL-301 的"标签可以重复"在 App 里取消，重名报 `eng_bad_recipe`。
- `result_dir`：必填，是 App 目录本身（`<输出目录>/<名字>` 合在一起），它最后一段就是 App 的名字，必须是各系统都接受的目录名；目标已存在且不是本包做的 App（没有 `app.R` 和有 `config` 键的 `config.json`）时拒绝覆盖，免得 `result_dir = "~/Documents"` 把别人的目录改名成 `.previous` 再删掉。
- `welcome_message`：默认 `NULL`（Viewer 自己的句子），不再是 `"Welcome to CerebroNexus!"`，与 BOU-005 一致。
- `max_request_size`：只在 `upload_ui = TRUE` 时写进 `config.json`（`max_upload_mb`）；封闭 App 的 6 MB 上限由 Viewer 执行。
- `initial_page`：取 17 个页面标识（`data_info`、`marker_genes` ……，即 SHL 第 3 节的列表），并且必须是初始数据集有的页面；默认 `projection`，初始数据集没有投影时用 `data_info`。清单 `pages` 里的名字（`markers`、`most_expressed`、`pathways`、`extra`、`immune`、`hla`、`expression`，配方 `output.initial_page` 的枚举用的就是它们）也收，`eng_app_page_id()` 把它们翻成 Viewer 的页面标识（`marker_genes`、`most_expressed_genes`、`enriched_pathways`、`extra_material`、`immune_repertoire`、`hla_tcr_motifs`、`gene_expression`）；`package` 步骤写 `config.json` 时也经过它，所以 Builder 选这些页面做初始页时 Viewer 不会回到 Data info。配方的 schema 没动。
- `auth`：形状不变（`credentials`、`passphrase_env`、`timeout_minutes`）。数据库被拷成 `auth/credentials.sqlite`，口令**不**写进任何文件，所以没有 `viewer-auth.env`（Builder 的 App 有，因为口令是 Builder 生成的）；运行 App 的机器要设同名环境变量。
- `variable_to_compare`：不是参数。它是数据集的作者预设（清单 `defaults.variable_to_compare`），在导出或配方的 `appearance` 里设，已经建好的 `.cnx` 不能在这里改。
- `remote_image_hosts`、`linked_image_dirs`：决定 28 的两个新参数，写进 `config.json` 同名键；没有时不写。
- 已删除的 20 个选项没有任何处理代码，也没有"收到旧参数就报弃用"的分支：传了就是 R 的 `unused argument`。
- 返回值：App 目录的路径（不可见）。

## 15. `Cerebro.options` 的键（旧实现的运行时配置，写在 `cerebro_config.rds`）

新设计没有这个对象；生成的 App 用 `config.json`（数据集列表、初始数据集、初始页、欢迎语、界面选项），数据集相关的预设在各自的清单里。

| 键 | 谁写 | 处置 |
|---|---|---|
| `mode` | launch、createShinyApp | 保留，进 `config.json` |
| `cerebro_version` | 同上 | 保留，About 页和版本号用，来自包元数据 |
| `crb_file_to_load` | 同上 | 保留为数据集列表，进 `config.json` |
| `cerebro_root` | 同上 | 删除；位置由 `app.R` 所在目录决定 |
| `welcome_message` | 同上 | 保留，进 `config.json` |
| `initial_dataset`、`initial_page` | createShinyApp | 保留，进 `config.json` |
| `dataset_labels` | createShinyApp | 保留，进 `config.json` |
| `show_upload_ui` | createShinyApp | 保留，进 `config.json`（决定 `mode`） |
| `crb_pick_smallest_file` | createShinyApp | 删除 |
| `point_size`、`point_opacity`、`percentage_cells_to_show`、`spatial_percentage_cells_to_show` | 同上 | 删除；进清单 `defaults` |
| `projections_show_hover_info` | launch | 删除；浏览器偏好 |
| `colors` | createShinyApp | 删除；进清单 `meta[].colors` |
| `variable_to_compare` | createShinyApp | 删除；进数据集的作者预设 |
| `spatial_images`、`spatial_image_settings`、`spatial_plot_rotation` | createShinyApp | 删除；进清单 `spatial` |
| `extra_tables` | createShinyApp | 删除；进清单 `tables` |
| `exclude_trivial_metadata` | 默认值 | 删除；固定为真 |
| `viewer_content`（含 `default_projection`、`initial_projections`、`default_trajectory`、`overview_point_size`、`overview_point_opacity`、`overview_percentage_cells_to_show`、`spatial_percentage_cells_to_show`、`spatial_point_appearance`、`spatial_roi_settings`、`display`、`gene_expression`、`extra_material_table_index`、`immune_repertoire_tabs`） | Builder 冻结 | 删除；全部进清单 `defaults` 和各资源。`display` 的约 40 个字段属于 SHL-505 |
| `.hla_core`、`.idle_packages`、`.launch_reads_datasets` | launch | 删除（内部实现） |
| `.dataset_catalog`、`.bundle_backend_plan` | createShinyApp | 删除；由清单取代 |
| `.bundle_run_options`（最大请求、host、port、launch.browser、quiet、display.mode） | createShinyApp | 保留 `max_request_size`、`host`、`port`，进 `config.json`；其余删除 |
| `.viewer_auth` | createShinyApp | 保留，进 `config.json` 的登录一节 |

## 16. 清点

- 能力条目：SHL-001 至 SHL-008（8）、SHL-101 至 SHL-109（9）、SHL-201 至 SHL-211（11）、SHL-301 至 SHL-306（6）、SHL-401 至 SHL-407（7）、SHL-501 至 SHL-506（6）、SHL-601 至 SHL-604（4）、SHL-701 至 SHL-702（2）、SHL-801 至 SHL-802（2）、SHL-901 至 SHL-904（4），共 59 条。
- 参数：`launchCerebro` 10、`cerebroStart` 13、`createShinyApp` 32，全部标了处置。
- 旧 `Cerebro.options` 键：30 个独立键（`viewer_content` 另含 13 个子字段），全部标了处置。
- 待规格确认的缺口：(1) `defaults` 缺展示的细胞百分比和各页显示预设的位置；(2) Gene ID conversion 的参考表是否进 CNX（现状在包里，建议不进）。这两条也记入 PR 说明，不在本任务里改规格。
