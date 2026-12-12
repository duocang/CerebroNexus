# Builder 骨架（B-01 至 B-04）的取舍和未做的事

按规格第 12.6 节，设计取舍、缺失的依赖、没做的东西记在这里。每条写明所属任务。

## B-01

- **访问令牌的名字**：代码和页面里一律叫"访问密钥"（`access_key`），地址参数是 `?access_key=…`。旧 Builder 的 `?token=…` 不再被接受（测试里有一条）。依据：规则检查不允许 `token` 一词出现在 `R/bapp_*.R`。
- **没有密钥就谁也进不来**：`bapp_app_object()` 在没有密钥时直接报错，不像旧 Builder 那样"没设就不检查"。测试需要免检查时给它一个固定的密钥即可。
- **会话的检查在服务器函数里**：页面请求由 `ui(req)` 检查，WebSocket 会话由服务器函数读 `session$clientData$url_search` 检查，失败就 `session$close()`。静态资源（`cnx-web/builder.js` 等）不检查：它们是公开的代码，不含数据。以后暂存数据集的静态路径带每个会话自己的前缀（与 Viewer 的登录模式同一做法），那时前缀本身起密钥的作用。
- **会话临时目录**：放在系统临时目录的同级 `cerebro-builder-<进程号>-<8 位十六进制>/`（可用选项 `cerebro.builder.scratch_root` 改根目录），里面有 `owner.json`（进程号和进程的创建时间）。启动时清掉"进程已不在"的同类目录；判断不了的（没有 `owner.json`、没装 `ps`）当作还活着，不删。进程号被别的进程复用时，创建时间对不上，也算已死。链接不跟随、不删除。选这个位置而不是 `tempdir()` 之下，是因为 `tempdir()` 在进程被杀死后留下来，没有人来清；放在同级才能由下一次启动清理。
- **开发入口**：`bapp_launch()`（内部函数）；`launchCerebroBuilder()` 没有改，发布时再接（任务要求）。
- **没做**：公开演示模式（B-20）、读取侧的路径白名单（规格 6.13、`builder-trust.md` 第 6 节第 1 条，属于 B-05 的文件选择）。

## B-02

- **工作区按进程，不按会话**：配方、版本号、源文件状态放在 `bapp_workspace()` 里，所有页面共用。这样刷新和另开一页都得到同一状态，不需要浏览器保存任何东西。代价：一个 Builder 进程只服务"一个人的一份配方"。公开演示模式（B-20，每个访客一份）要按会话建工作区，到时把 `bapp_server()` 里的 `ws` 改成每个会话新建即可，同步代码不变。
- **消息是 JSON 文本**：`bld_edit` 和 `bld_action` 的值是一个字符串，R 端用 `jsonlite::fromJSON(simplifyVector = FALSE)` 读。不让 Shiny 把数组和 `null` 变成 R 向量，因为配方里"数组整体替换"和"`null` 删除键"都靠这个区分。`bld_state.recipe` 也是 JSON 文本（与 `recipe.json` 同一份字节）。已写进规格 6.12.1。
- **`version` 数的是真正改了配方的修改**：把名字改成它本来的值，答复 `ok` 但版本不变，也不广播给别的页。
- **`build.enabled` 要求没有构建在跑**：BC-06 写"当且仅当 `blocking` = 0"，这里再加一个条件 `!running`（构建中不能再点）。`running` 为假时两者一致。`running` 现在永远为假，B-08 接上。
- **源文件的状态只在三个时刻看**：工作区建立时、某个数据集的 `source` 被修改时、`recheck_sources` 动作。文件系统在别处变了，页面要等到下一次这三者之一才知道。没有定时扫描：定时扫描要加状态（扫描周期、上次结果），而用户的下一次操作（或 B-05 的任务）本来就会触发。
- **数据集状态**：见规格 6.12.1。被取消的 `probe`/`ingest`/`expression` 暂时显示为 `failed`（说明里写"cancelled"）；B-06 实现取消后按"取消后界面状态与引擎状态一致"再定。没有任务的数据集是 `queued`。
- **任务来源是注入的函数**：`bapp_workspace(tasks = function())` 返回与 `eng_jobs_status()` 同形的表；没接队列时恒为空。队列（`eng_jobs_*`）由 B-05 接入。`bld_jobs` 现在只在 `sync` 时发，没有去抖（B-06）。
- **问题列表里没有输出位置的问题**：规格 6.5.1 说缺 `output.dir`、`output.name` 是 E-15 的阻塞问题，但 `eng_issues()` 里没有对应编号，`buildCerebro()` 缺目录时在构建时报错（6.11"第一次构建前若没选过输出位置，这时选一次"）。所以现在缺输出位置不阻塞"构建"按钮，由 B-08 的构建动作去问。
- **同一个事件循环里连发两条修改**：页面发送用 `priority: "event"`，Shiny 的 JS 对这种输入立刻单独发一条 WebSocket 消息，不合并。B-04 的 e2e（`two changes made in one turn of the page both arrive`）在真实浏览器里同一个 tick 连发三次修改，版本号涨了三，说明三条都到了。

## B-03

- **配方类型生成到 `protocol/`，不在 `builder/`**：`bridge` 的消息解析要用 `Recipe` 类型，而 `bridge` 不得依赖 `builder*`（规格 8.2）。所以 `gen-types.mjs` 把 `recipe.schema.json` 生成到 `src/protocol/recipe.gen.ts`（与 `manifest.gen.ts` 并列），`builder/` 从 `@cnx/protocol` 引用。`npm run check-types` 同时核对两个文件。生成物里 schema 的取值 `legacy_bcr`/`legacy_tcr` 触发 `no-legacy-branch`，生成脚本在这些行前加了带理由的免检注释。
- **`bridge` 里有 Builder 的消息层**（`bldbridge.ts`、`bldprobe.ts`）：`Shiny.` 只能出现在 `bridge`，所以四种消息的收发、`bld_*` 的解析、`window.__bldProbe` 的安装都在这里；`builder/` 只拿到类型化的状态。文件名不叫 `builder*`，因为检查把 `./builder` 当成 `builder` 模块。
- **消息体是 JSON 文本，带 `rid`**：`bld_edit`、`bld_action` 的值是 `{rid, ...}` 的 JSON 文本；`rid` 是页面自己的递增号，只用来把答复对到请求（`reply.rid`），不是防过期字段。页面不比较它的大小来丢弃状态：收到的 `bld_state` 一律采用。
- **页面不另存状态**：`BuilderModel` 里只有 R 发来的 `state`、`jobs`，加上纯界面的 `chosen`（当前打开哪个数据集）、`notice`、`refusals`（计数，用来让输入框放弃草稿）、`connected`。新增规则 `no-builder-local-state`：`srcts/src/builder*` 里不得声明名为 `queue`、`pending*`、`inFlight*`、`activeJob*`、`runningJobs`、`busy*`、`isBusy*` 的变量或字段。这是文本匹配，挡不住换个名字；评审时仍要看。
- **"构建"按钮只看 `state.build.enabled` 和连接状态**：不自己数问题、不看数据集状态。测试里专门构造"R 说可以但列表里有阻塞问题"和"R 说不可以但列表是空的"两种情形。
- **`build` 动作 R 端还没有**：按钮发 `{action:"build"}`，现在服务器答"没有这个动作"，由 B-08 接。`sync`、`recheck_sources` 已有。
- **"添加数据集"按钮没做**：它要文件选择（B-05）。
- **`bld_jobs` 的发送方是 B-06**：页面已能显示，现在只在 `sync` 时收到一个空表。
- **探针用读取器**：`__bldProbe` 的各属性是 getter，每次读到最新的深拷贝（`structuredClone`），整个对象冻结、不可写。契约 `contracts.md` 3.1 里 `problems[].level` 是 `block`/`warn`，与 R 端的 `blocking`/`warning` 在探针里转换。

## B-04

- **布局**：四个区域（数据集栏、当前数据集页、输出栏、状态条）加一行标题；窗口宽度不超过 720 px 时叠放，数据集栏横向滚动，状态条固定在窗口底部（规格 6.11 已加一条）。数据集页现在只有名字、状态、来源、问题、任务；各组设置（分组与颜色、投影、可选分析等）由拥有它们的任务往这一页里加。输出栏有名字、种类、位置（只读，没选过时写"Chosen when you build"）和"将构建 N 个数据集"；初始页、登录等选项由后面的任务加。
- **"添加数据集"没有**：要文件选择（B-05）。空配方时数据集栏写"No data sets yet."。
- **输出位置只读**：位置要用系统对话框选（B-08），所以这里不给输入框。
- **字段的草稿**：文本框里输入的是草稿，按 Enter 或离开输入框时才提交，Esc 放弃；R 发来不同的值或拒绝时草稿让位给 R 的值（`refusals` 计数触发）。这是页面上唯一不是 R 说的东西，它不进队列，也不影响按钮。
- **"知道了"**：警告旁的按钮把 `{code, fact}` 追加到该数据集的 `acknowledged`（一次整体替换）。输出层面的警告没有按钮：`acknowledged` 在数据集里，规格没有输出层面的确认位置。
- **"N 项需要处理"**：打开第一个阻塞问题所在的数据集，把焦点放到它的 `data-field` 元素；该字段没有控件时放到问题列表。输出层面的问题（没有数据集）焦点放到输出栏的问题列表。
- **数据集栏选择随焦点**：方向键、Home、End 移动并同时打开那一项；按键以按下时焦点所在的项为起点，而不是当前打开的项（e2e 里发现的错：用代码把焦点放到某项后按键会从另一项出发）。
- **键盘最短路径**：从数据集栏第一项起，Tab 经名字框、输出名字、输出种类，到"构建"，共 4 站（e2e 里数过）。"构建"当前对 R 发 `build`，R 答"没有这个动作"（B-08 接上）。
- **配色**：九种状态不靠颜色区分：每种有自己的符号和文字。新增一个颜色变量（`--cnx-color-ok`，Okabe-Ito 的蓝绿，深色主题另给）和三个尺寸变量（两栏宽、点击目标最小高度）。
- **`shiny:connected` 上发的 `sync` 有效**：真实 Chrome 里页面从未连上到出现状态，全部靠这一次自动发出的 `sync`（`data-ready` 要求有状态，e2e 都通过）。不需要改成 `shiny:sessioninitialized`。
- **没量/没做**：触摸操作、屏幕阅读器（只检查了角色和标签，没用读屏软件听过）、深色主题下的截图核对、几百个数据集时数据集栏的表现。
