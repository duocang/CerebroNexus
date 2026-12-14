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

## B-05

- **格式认不出的文件在添加时就拒绝，不进配方**：配方里 `source.format` 必须是七种之一，没有"未知格式"这个值，所以 BI-S01 在这条路径上不会出现（引擎里仍保留这个问题编号，供手写配方用）。拒绝的原因写在答复里，页面状态条显示，例如"notes.txt is not in a format the Builder reads (.txt). The Builder reads .rds and .qs2 ..."。
- **按内容认格式，扩展名只在内容认不出时才用**：qs2 魔数、HDF5 签名（0、512、1024、2048 偏移）、MuData 的用户块、zip、rds 头。与 BI-F01 不同的一点：内容和扩展名对不上时（`.rds` 里装的是 qs2，或反过来）**拒绝并让用户改名**，不按内容读；原因是配方里记的格式和文件名不一致会让之后的人困惑，而改名是一次操作。HDF5 文件顶层结构（loom、h5Seurat、10x）没有区分，统一给"认不出的 HDF5"这条消息；这三种以后若要单独提示，在 `bapp_sniff_format()` 里加。
- **`.rds` 和 `.qs2` 是 Seurat 还是 SingleCellExperiment 要打开才知道**：添加时先记为 `seurat_*`，`probe` 读到真实类别后写回配方。为了让 key 不因此改变，`probe`、`ingest`、`expression` 三个步骤都加了 `except = "source.format"`，`probe` 打开源时不核对格式（`eng_source_open(check_format = FALSE)`）。`eng_stage_expression()` 在同一族（seurat/sce）内把 `probe` 的格式写进配方。这三处是对引擎的改动，已有的 `eng-steps`、`eng-precompute`、`eng-jobs`、`eng-build` 全部重跑通过。
- **`eng_precompute()` 的改动**：失败或被用户停掉的步骤，原来只从"提前做"里剔除，"现在要的"里没剔，会每次查看队列时重新请求并再次失败（死循环）；现在两者一样处理。返回值多了 `plan`（供构建和预览用）。
- **打字输入的路径要在读取范围里**：`~` 下（选项 `cerebro.builder.read_roots` 可改）或配方里已经在读的数据集所在的文件夹。系统对话框给的路径不受限，因为它来自用户在对话框里的选择（`builder-trust.md` 第 6 节）。越界的路径被拒绝，原因写"outside the folders the Builder may read"。
- **系统对话框**：Windows 和 WSL 用 `powershell.exe`（新式文件夹对话框是嵌入的 C#，经 `-EncodedCommand` 传入），macOS 用 `osascript`，Linux 用 `zenity` 或 `kdialog`，都没有时回答"没有系统对话框，请键入路径或上传"。对话框在子进程里，一次只开一个；页面在对话框打开时照常可用（e2e 里用两秒的替身进程验证了在这期间能继续键入）。选项 `cerebro.builder.picker` 可以换成替身（`function(kind)` 返回 `list(command, args)` 或 `list(paths)`），e2e 和测试用它。
- **浏览器上传**：`session$registerDataObj` 给每个会话一个地址（`bld_state.upload`），页面用 XHR 分 8 MiB 一块 POST（`fetch` 只能在 store 模块里）。文件落在草稿目录 `sources/<名字>`，重名加序号；配方里是 `source = {kind: "upload", path: "sources/<名字>"}`。引擎不认相对的上传路径，所以交给引擎的配方由 `bapp_engine_recipe()` 把上传改成 `kind = "file"` 加绝对路径（只在交给引擎时改，配方本身不变）。大小上限选项 `cerebro.builder.max_upload_bytes`，默认不限；超限时页面先拒绝，R 端在首块再核对一次。上传进度是页面自己的状态（浏览器里的文件 R 看不见），这是 `no-builder-local-state` 规则下唯一留在页面的"工作"，放在 `model.sending`，不影响任何按钮。
- **一次添加多个文件只改一次版本号**；被拒绝的和被接受的混在一起时，答复 `ok` 为真，`error` 里写被拒绝的那几个。页面的 `notice` 因此在 `ok` 时也可能有字（`BuilderModel` 改为只要 `reply.error` 不空就显示，`refusals` 只在 `!ok` 时加一）。
- **`focus` 动作**：用户点开哪个数据集，哪个的 `ingest` 先读（`eng_precompute()` 的 `current`）。不改配方、不发状态（`scope = "none"`，规格 6.12.1 已写）。
- **定时器是工作区一个，不是每页一个**：`later` 循环每 0.25 秒调一次 `bapp_ws_tick()`（带 `no-later-order` 免检注释，理由：定时器不排任何顺序）；页面关了构建照旧。测试直接调 `bapp_ws_tick()`。
- **开发模式下每个工作进程要 `pkgload::load_all()`，每个任务多五秒以上**：e2e 里的读取时间因此不能当作"读文件有多慢"。装好的包没有这笔开销（`CNX_E2E_LIB`）。本任务的 e2e 数字都标明是哪种。
- **没做**：只有 HDF5 顶层结构的区分（见上）；`h5mu` 里多个模态的选择（B-10 起）；目录形式的数据源除 SpatialData 之外没有别的（`.zarr` 或带 `.zgroup`/`zarr.json` 的文件夹才算）。
- **队列在第一次查看时就建好，不等第一个数据集**：`eng_jobs_start()` 的默认参数里有查系统内存（Windows 上起子进程），首次约 1.5 到 2 秒；原先放在"添加"的动作里，数据集要等这么久才出现在栏里（e2e 第一次量到 2395 ms）。现在定时器第一次走时就建（`bapp_ws_start_ticker()`），添加动作里不再付这笔钱。工作进程仍然是用到时才起。
- **同一个文件加了两次，两个数据集共用步骤，各自都要看得到**：任务按输入的 key 共享，任务记的"数据集"只有先要它的那一个，所以后加的那个永远显示"排队中"（e2e 里 d02 一直 `queued`，是这次发现的错误）。`bapp_ws_tasks_by_dataset()` 在算 `bld_state` 的状态时，给每个步骤 key 相同的数据集补一行；发给页面的任务列表（`bld_jobs`）不补，免得同一个任务数两遍。取消其中一个会让另一个也停（共享的任务只有一个），这是已写明的行为。
- **读失败的数据集不在问题列表里**：状态条仍显示"Nothing needs attention"，数据集栏显示 Failed，详情是 R 的原话（例如"step probe failed: unknown input format Caused by error in `readRDS()`: ! unknown input format"）。构建会因此被拒绝并指出是哪一个，但问题列表里没有它。要不要把失败变成一条阻塞问题、原话要不要改写得更友好，这里没有改，留给后面。
- **e2e 里"并行"一项的证据偏弱**：同时在跑的任务数取到 2，但当时有一个是 `groupstats`，不一定是两个文件的 `probe` 同时读。单独的观察（两个不同的 Seurat 文件同时添加，两个 `probe` 同时是 running，两个都在约 19 秒内 ready）在 `measure-builder-datasets.md`。

## B-06

- **去抖在服务器，不在页面**：`bld_jobs` 内容与上一条相同不发；距上一条不足 0.25 秒不发（任务开始或结束时立刻发）；被压住的在下一次定时器查看时补发，所以页面总是停在最后的状态。进度四舍五入到千分之一，否则文件每次变一点就算"不同"。
- **"取消"之后队列会立刻忘掉被取消的任务**（`eng_jobs_poll()` 在同一次查看里把没人要的已结束任务丢掉），所以"运行中"到"已取消"之间调用者看不到。工作区在发取消的那一刻就把这些步骤记进 `ws$ended`，并放进 `jobs$stopped_keys`（预计算不再去要）。数据集因此显示 `failed`，详情"Reading the file was cancelled"之类，而不是掉回"等待"。`retry` 把 `ws$ended`、`stopped_keys` 和失败的任务对象一起清掉再请求。
- **`cancelling` 是新的任务状态**：已经请求停止、任务还没停（取消标记文件在，进程还活着）。数据集状态把它算作运行中。规格 6.12.1 已加。
- **取消 `probe` 同时取消还没开始的 `ingest`**：`bapp_ws_cancellable()` 把数据集的 `probe`/`ingest`/`expression` 三步里没做完的都算上，否则取消 `probe` 后 `ingest` 会马上被请求。
- **没做**：取消后已经写了一半的目录由工作进程清理（引擎的行为，没有改）；多页同时操作时一页取消另一页看到的是同一个状态（因为状态是工作区的），没有再做"谁取消的"。
- **取消和重试的动作立刻把任务列表发出去**：不等下一次定时器（至多 0.25 秒），否则页面上数据集栏已经显示"失败（已取消）"，任务列表里还有一个"运行中"（e2e 里测到过这一窗口）。

## B-07

- **前端基本是 B-04 做好的**：本任务加了状态条"N 条备注"按钮，点它跳到第一条没确认的提醒（`firstNote()`，与"N 项需要处理"同一套跳转），以及 R 端和 e2e 对"改别处不让已确认的提醒回来，所依据的事实变了才回来"的验证。
- **输出层面的警告没有"知道了"**：`acknowledged` 在数据集里（规格 6.5.3），输出的警告（BI-S06 之类挂在输出名上的）只显示，没有按钮。与 B-04 一样，这里没有改。
- **能手动造出"提醒"的编辑不多，因为引擎会把默认值补回配方**：删掉 `meta.roles.nGene`，下一次查看时被填回（它能从数据里找到默认列）；排除那一列则变成阻塞问题（BI-M05）。所以端到端用的是"排除唯一的投影"（BI-J05，事实是固定的 `none`）。"所依据的事实变了才回来"在 R 层用"确认记的事实与当前的不同"来测，在 `eng_issues` 的单元测试里有各个事实随数据变化的情形；没有找到一个真实流程里事实会变的警告可以在端到端里改，这一项在端到端里"未测"。

## B-08

- **构建是：等 → 把剩下的步骤放进同一个队列 → 在本进程里 `buildCerebro()` 发布**。"等"是等 `ws$plan` 里每个数据集的 `assemble` 有了输入（说明 `expression` 已经好了）；然后 `eng_jobs_want("build", plan, assemble 和 package)`；全部有结果后调 `buildCerebro(recipe, cache = jobs$cache)`，这时所有步骤都在缓存里，它只做核对和发布。代价：发布这一段在 Shiny 主进程里同步跑，几十个数据集的拷贝要几秒，页面这几秒不更新状态；已有 `publishing` 阶段先发出去再做。另一个代价：这样做出来的报告里，步骤都显示为"取自缓存"（`buildCerebro()` 眼里它们确实是），而不是它们真正运行的时间。要改的话得让 `buildCerebro()` 接受队列已经跑过的结果，这在引擎里，不在本任务范围。
- **输出位置只问一次**：配方里没有 `output.dir` 才弹文件夹对话框，选完写进配方（走与页面修改同一条路径，规则一样），之后再构建不问；输出栏的"Choose folder"随时可以重选。用户在对话框里取消，构建回到 `idle`，不算失败。
- **登录账户只在 `ws$accounts`（本进程内存）**：不进配方、不落盘（除了 `buildCerebro()` 写进 App 的登录数据库）、不发给页面（`bld_state.build.accounts` 只有用户名）。同名账户后一次覆盖前一次；账户上限同引擎（`ENG_LOGIN_MAX_ACCOUNTS`）。页面里的口令框是页面状态，点"Add account"后立刻清空。同一个 Builder 进程里重新构建不用再输入。Builder 进程重启就没了，这是设计的一部分（"同一会话"）。
- **"打开 App"是个 `<a target=_blank>`**：构建完立刻在后台起 App（`Rscript -e shiny::runApp(...)`，端口随机，输出写到草稿目录的 `app.log`），端口通了才把地址放进状态，页面在那之前显示"Starting the app"。不做成"点了才起"，因为那样要先问服务器再 `window.open`，会被浏览器的弹窗拦截。下一次构建开始或 Builder 退出时把它停掉。选项 `cerebro.builder.launcher` 可换成替身。App 能不能真起来取决于装好的包里 `vapp_app` 是不是已经能用，本任务的 e2e 用替身，不证明真 App 能打开。
- **"显示文件夹"用 `utils::browseURL()`**，选项 `cerebro.builder.reveal` 可换。"复制报告"没做（报告文本要从 R 取，页面还没有这个请求）；"复制路径"在页面里。
- **输出选项只编辑了：名字、种类、初始数据集、初始页、欢迎文字、是否上传、登录、登录超时、账户**。`host`、`port`、`max_upload_mb` 没有控件（面向服务器部署的选项，在配方里写）。
- **"最短路径 3 次点击"的数法**：添加文件（1，之后是系统对话框里的选择）→ 构建（2，第一次之后是文件夹对话框里的选择）→ 打开 App（3）。对话框里的选择不算页面上的点击，与规格 6.11 的数法一致。
- **`build.enabled` 仍只看"没有阻塞问题且没在构建"**（BC-06）；数据集还在读时按钮是可点的，点了就进入"等待"，不是拒绝。某个数据集读失败了，点"构建"会被拒绝并说是哪一个，因为等也等不到。
- **键盘从数据集栏到"构建"按钮现在要按 10 次 Tab**（B-04 时是 4 次）：输出栏的各个选项（名字、种类、文件夹、初始数据集、初始页、欢迎文字、上传、登录）都在途中。"最短路径 3 次点击"说的是鼠标；键盘用户可以更短的路径（直接点或用快捷键）这里没做。已改 `workspace.e2e.mjs` 的上限并写明原因。

## B-09

- **预览数据集是对 `ingest` 片段做一次 `cnxAssemble()`**：规格里片段与清单"同构"，所以预览不是另写一份清单的转写，而是引擎自己的组装（硬链接，不读数组），放在草稿目录的 `preview/<id>-<key前十位>.cnx`，作为静态路径（`shiny::addResourcePath`，前缀是每次运行随机生成的 `bld-preview-<24 位十六进制>`）提供。`ingest` 的 key 变了才重做；改配方不重做。
- **页面只用 Viewer 的模块画**：`createRenderer`、`createPicker`、`createStore` 和 `ProjectionSession`（`pages/projection/session`），没有 Builder 自己的画点代码。只拉进了 session，没有拉进整个 `ProjectionPage`（它带整套控件）；预览只有画布、图例、重置视图、滚轮缩放和拖动。
- **配方里的选择在页面上直接用到已经读进来的数据上**：默认投影（`projections.default`，按名字找投影）、着色的列（`meta.main_group`）、颜色（`meta.colors[列]`，按水平名）。颜色走 `session.usePalette()`，只重新上色已经载入的分组，不读任何东西。该列还没载入时由 `session.setColumn()` 从文件读一次，这是请求，但不是改颜色造成的。
- **改颜色的耗时**：e2e 里量的是"页面发出 `bld_edit` 到图例颜色变了"，**包含到 R 再回来的一圈**，因为配方是 R 的（页面没有自己的一份）。数字见 `measure-builder-datasets.md`；没有量的就写没量。
- **预览里的调色板预设（`meta.palette`）不即时更新**：预设对应的颜色是 `assemble` 时在 R 里按预设生成的（`eng_palette_colors()`），页面里没有这套函数；换预设要等 B-11 把它放到页面里或让预览重新组装。目前预览用的是 `ingest` 之后那一刻的预设。
- **没有空间预览**：Viewer 的空间页在 srcts 里还没有（SP 任务），所以预览只有投影。等 SP 和 B-13 到了接上。
- **组装失败时没有预览，也没有提示**：`bapp_preview_make()` 把错误记在 `ws$previews[[id]]$error`，状态里 `preview` 为 `null`。页面上现在不显示原因。要显示的话给 `datasets[]` 加一个字段，这个任务没做。
- **点数很多时**：预览画的是全部细胞（BC 要求）。画 100 万点的时间没有在 Builder 页里量过；Viewer 的数字（`measure-interact.md`）是同一个渲染器的数字，但那是 Viewer 页里的，不能直接拿来当预览的。

## B-11

- **level 的排序做了（BI-M15），level 的改名没做（待所有者定，见 `open-questions.md` Q-013）**。排序：配方 `meta.level_order = {列: [level…]}`，列名是改名前的；列表是该列除缺失值外全部 level 的一个排列，缺失值 level 固定排最后；页面上每个 level 有"Earlier""Later"两个按钮（一次移一位，没有拖放，所以键盘可用），回到文件的顺序时配方里的这一项被删掉，另有"Reset order"。装配时用 `cnxAssemble(levels=)`，每个 level 映射到它自己，所以重写的是这一列的编码和分组统计，别的数组不读。**颜色跟 level 名走，改顺序不换色**（色板仍按文件里的顺序给每个 level 配色，再叠用户选的）。不符的顺序（列不在、不是分类列、超过 256 个 level、缺或多 level）阻塞 `BI-M15`，步骤里再查一次并以 `eng_bad_recipe` 失败；被排除的列不查。**预览不跟顺序**：预览是 `ingest` 片段的装配，不含配方的 `meta`，图例里 level 仍是文件的顺序，构建出的数据集才是用户给的顺序（以 e2e 读构建出的 `manifest.json` 和 R 测试里 `cnx_open_dataset()$meta()` 的 level 为证）。**超过 256 个 level 的列页面不会有 level 列表**（只有可作分组的列有，最多 100 个），所以那条 `too_many` 只能来自手写配方。**改名没做**：理由是规格 6.5 与 `cnx-format.md` 说配方不记 level、旧 Builder 没有这个功能、改 level 名会让按 level 文本为键的标记基因、最常表达基因、通路表对不上；`cnxAssemble(levels=)` 能重编码（也能合并），要做的话需要先定表的处理，见 Q-013。
- **列的细节不放进 `bld_state`，放进静态文件**：每个 `ingest` key 一份 `<预览根>/<id>-<key前十位>.meta.json`（`bapp_meta_write()`），`bld_state.datasets[].meta = {url, fingerprint}` 指向它，页面按 fingerprint 读一次。1,000 列、每列水平和计数很多，放进每条状态会让每次编辑都重发。契约见规格 6.12.1 与 BC-20。
- **预览不再用配方里的 `meta`**：`bapp_preview_make()` 在组装前把 `dataset$meta` 去掉，预览里所有列都在；预览的颜色由页面按"有效调色板加覆盖"算（`previewColors`），走 `session.usePalette()`，不发请求。因此 B-09 记的"预览里调色板预设不即时更新"已解决（e2e 里换到 `okabe_ito` 图例第一个颜色变成 `#e69f00`，请求数不变）。
- **默认值**：`expression` 做完（`ready`）前配方里还没有 `meta.groups`、`meta.main_group` 等；页面显示"有效值 = 配方里的值，没有则取 R 给的默认"（`choiceOf`），所以 `values` 到了但 `expression` 没做完时也能配。用户写了 `groups` 没写 `main_group` 时，默认的主分组是 `groups[0]`。
- **调色板预设**：`cerebro`、`distinct`、`okabe_ito` 的颜色序列是前缀稳定的，R 一次给至少 40 个（水平数更多时给到水平数），页面取前 k 个；`hue` 与水平数有关，R 按每个出现过的水平数各给一份。`dataset` 预设用该列自带的颜色，没有自带颜色的水平退回 `cerebro`（**这是一个选择，请所有者确认**）。缺失值水平（N/A）固定灰 `#898989`，不占调色板位置，不可编辑。
- **指标列的角色**：`nUMI`、`nGene`、`sample`、`cell_cycle[]`。`nUMI` 和 `nGene` 没有"无"这个选项（规格里它们是必有的，默认来自 `eng_default_dataset()`）；`sample` 可以选"无"；`cell_cycle` 是多选。候选来自 `eng_numeric_columns()` 和 `eng_group_candidates()`。
- **被 `ingest` 跳过的列（`left_out`）在面板上列出**，只读，说明原因；这就是 E-26 追加里"Builder 端没做"的那一项。
- **改动只触发什么**：`tests/testthat/test-bapp-meta.R` 对改名、排除、颜色、预设（两次）、主分组、分组、`roles.nGene`、`roles.sample`、`cell_cycle` 逐个断言只有 `<id>/assemble` 和 `package` 的 key 变，`expression` 的 key 不变；加一个分组列只多 `<id>/groupstats:<列>`，去掉后没有。**分析（`analyses`）打开时**，按规格 6.6 的表，`meta.main_group` 还会改 `analysis:most_expressed`，`meta.groups` 会改 `analysis:markers`、`pathways`；这个测试用的配方没开分析，所以这一部分**未测**。
- **虚拟滚动**：行高固定 36 px，列表高 288 px，`visibleRange`（`@cnx/ui`）算出画哪些行，行有 `aria-posinset` 和 `aria-setsize`。测量：vitest（happy-dom，负载下）1,000 列画 11 行；e2e（Windows Chrome，swiftshader，负载下）1,000 列画 11 行、页面共 944 个元素，滚到底并画出末尾列 37 ms（`tests/e2e/builder/meta.e2e.mjs`）。**键盘**：窗口外的行不在 DOM 里，Tab 只经过画出的行；用过滤框按名字找列是到远处列的路径，滚动条也可用。没有做"按方向键在行间移动"。
- **e2e 的数据**：`tests/e2e/builder/wide.R` 现场生成 1,000 列（含 `seurat_clusters`、`sample`、umap）、200 个细胞的 Seurat 对象；不是真实数据，列的水平数只有 3，所以没有量"每列有很多水平"时详情面板的时间。
- **构建后的核对**：e2e 里构建后读 `manifest.json`，改名后的列在、旧名不在，`groups.columns` 等于选中的分组（用改名后的名字），第一个分组列的 `colors[0]` 是 `okabe_ito` 的第一色；构建只多做 `assemble`、`package`，`probe`、`ingest`、`expression` 没有重做。

## E-26 追加：ingest 跳过的文本列

- **引擎已做**：`ingest` 对"与细胞名完全重复"和"每细胞一个互不相同的大字符串"这两类文本列（规则照旧导出的 `.exportShouldSkipExtraMetaColumn`，见规格 6.6.2）不写不排序，列名和原因记在 `ingest.json` 的 `left_out` 和构建报告 `datasets[].left_out` 里（`buildCerebro()` 的返回值里就有）。
- **Builder 端没做**：现在 Builder 没有显示构建报告的页面（`bapp_*` 里没有读 `report` 或 `left_out` 的地方），所以用户在页面上看不到"这几列被跳过"。要显示的话：`bld_state` 的 `datasets[]` 加一个 `left_out`（来自该数据集 `ingest` 步骤的 `ingest.json`，`eng_jobs`/`bapp_state` 里读缓存目录即可，不需要新计算），页面在数据集的详情里列出来。这个任务没动前端。
- **探测里仍列出被跳过的列**：`probe.json` 的列名和类型在 `ingest` 之前就有，包含这些列；`ingest` 之后暂存数据集里没有它们。页面如果用 probe 的列表做分组列选择，选了被跳过的列会得到 BI-M05（"该列不在文件里"）。

## B-10 表达来源与物种、B-12 投影

- **做了什么**：数据集页上两个面板，`expressionpanel.tsx`（assay、layer、基因写法、物种）和 `projectionpanel.tsx`（保留哪些投影、哪个先显示）。修改函数在 `expression.ts`、`projections.ts`，只返回 `Edit`，经 `bldbridge` 发给 R，页面不存任何东西。R 端的新东西只有三处：状态消息里数据集多两个字段 `assays`、`detected`（规格 6.12.1）；`bapp_assays_of()`、`bapp_detected_of()`；`eng_guess_nomenclature()`（物种识别之外的另一个提示：基因名是否多半是 Ensembl 编号）。步骤、键、校验都是引擎已有的（E-07、E-14、E-15），没有改。
- **assay 和 layer**：选项来自 `probe.json` 的 `layers`（只列能覆盖全部细胞的逻辑层，`data`、`counts`、`scale.data` 在前）。换 assay 是**一条**修改：整个 `expression` 对象一起发，layer 取"当前 layer 在新 assay 里有就保留，否则新 assay 的默认层（R 给的 `default_layer`，就是 `expression` 步骤自己的规则）"。不能只发 assay 让引擎补 layer：引擎补默认值时用的是源默认 assay 的默认层，不是用户选的那个 assay 的，补出来可能不在新 assay 里（BI-C04）。配方里写着、文件里没有的值留在选项里，标"(not in the file)"，页面不显示 R 没有的值。
- **改 assay 或 layer 的效果**（e2e 实测，机器有负载，60 细胞的小对象）：`expression` 的键变，排队或运行中的旧 `expression` 被取消，新的接着做；`probe`、`ingest` 的任务号不变（没有重读）；一次 layer 变更到数据集再次 `ready` 约 23 秒（含 R 端等待、取消、重排，只是参考）。
- **物种**：下拉有"从基因名识别"（把键删掉，引擎按基因名补）、人、小鼠、其他。页面在 `values` 为 `ready` 后才出现（规格 6.11：默认值要等值）。基因名认得出时旁边写"Recognised from the gene names."；认不出写"The gene names do not tell the species."，此时配方里没有 `organism`。只有勾选了依赖物种的分析（`percent_mt_ribo`、`pathways`，引擎的 `ENG_ORGANISM_ANALYSES`）时才是必填：没有物种是阻塞问题 BI-C06，物种不是 hg/mm 是阻塞问题 BI-A10，字段标签变成"Species (needed for …)"，点状态条的数字，焦点落在这个下拉上；没勾选这些分析时只是提醒 BI-C07。e2e：认不出物种的小对象，勾选 `percent_mt_ribo` 后 BI-C06 阻塞、`buildState.enabled` 为假；选 mm 后问题消失且 `probe`、`ingest`、`expression` 的任务号不变；选 other 得 BI-A10；关掉分析后无问题。
- **基因写法**（`expression.nomenclature`，名字或 Ensembl 编号）：规格 6.5.1 有这个字段，旧 Builder 没有界面（内部固定为 `name`）。这里加了一个下拉，因为数据的基因是 Ensembl 编号而配方是 `name` 时，线粒体、核糖体的分析会找不到基因；`detected.nomenclature` 与配方不同时下面写一句提示。它只影响 `analysis:percent_mt_ribo` 和装配的键（`test-bapp-expression.R`）。引擎没有按基因名自动设 `nomenclature`，页面也没有替用户设：这是提示，不是默认值；要自动设需要所有者决定（改 `eng_default_dataset()`）。
- **投影**：列表是文件头里的降维（`reductions`，名字加维数）。能保留的是 2 维和 3 维的（`ingest` 只写这两种，规格 6.6.2），其余（例如 50 维的 PCA）灰着，写明"不放进数据集"。保留与否记在 `projections.exclude`，先显示哪个记在 `projections.default`。**一次勾选发整个 `projections` 对象**：排除的是当前默认时，同一条修改里把 `default` 删掉，引擎按它的规则（UMAP、t-SNE、其余；被排除的不参选）补下一个；配方因此在任何时刻都不会是"默认被排除了"。排除到一个都不剩得提醒 BI-J05，不是阻塞。默认投影可以是三维的。预览跟着默认投影走（e2e：选 tsne、选 umap3 后 `preview.projection` 随之变化，任务列表不变）。
- **投影面板何时开放**：要等 `detected` 不为 `null`，即表达矩阵写完。原因：默认投影、被排除的 PCA 都是引擎在那一刻写进配方的；之前开放，页面显示的"没有排除"会在默认值到达时翻转，用户的修改还会让引擎不再补默认的排除。代价：表达矩阵不提前算时（磁盘不够，`eng_precompute` 的 `disk`），在它写完之前这个面板不开放（没有对这种情况的测试）。
- **没做**（规格和配方里没有对应字段，不加没用的选项）：①投影改名：配方没有 `projections.rename`，旧 Builder 也没有；`cnxAssemble(rename = list(projections = ))` 已支持，要做的话要改 schema、`eng_issues`（重名、空名）、`assemble` 三处，请所有者定；②三维投影的轴：写入器的 `axes` 取自降维的列名，配方里没有轴的选项，旧 Builder 也没有；页面现在只写"3 dimensions"；③"Show initially"（`projections.linked`，Linked views 首次打开时同时显示的投影）：规格 6.5.1 有字段，但 6.6.8 写明"清单没有位置"，`assemble` 不写它，加控件就是一个不起作用的选项，所以没加；清单有了位置再加；④旧面板上的点大小、透明度、显示细胞比例属于外观（B-17）；⑤每个投影的小缩略图：预览只画默认投影，没有逐个投影的缩略图。
- **已知的竞态**：一次修改是页面按"自己手里的那份配方"算出来的（整个 `exclude` 数组、整个 `expression` 对象）。两次点击快到 R 的答复回来之前，第二次基于旧配方，会把第一次盖掉。人手点击（一次往返约几十毫秒）碰不到，e2e 里连点会，所以测试等答复再点。数组"整体替换"是规格 6.5 的定法；要根治得有"在数组里加/删一项"的修改，或让页面在答复回来之前禁用控件，后者页面要记"在等"，与 `no-builder-local-state` 冲突，没做。

## B-20 / B-21：示例与公开演示、构建完成后的动作

- **演示模式 = 每个访客一个工作区**：`bapp_launch(examples_only = TRUE)` 走 `bapp_demo_app_object()`；每个 Shiny 会话新建自己的 `bapp_workspace(demo = ...)`、自己的私有目录（`bapp_demo_session_dir()`，0700，在本次运行的目录下），会话结束时目录和座位一起还。线上协议没有新增消息类型：空闲关闭写在 `bld_state.demo.closed`，"满员"是 HTTP 503 页面（座位在页面请求时和会话开始时各查一次，最后一个座位上的竞态会让后到的会话被关掉）。
- **写出都在会话目录里**：`bapp_confine(root, path)` 拒绝 `..`、控制字符、根之外的绝对路径、根以下任何一级符号链接、根本身是链接；配方的输出目录只在 `bapp_build_recipe()` 里给引擎注入（`<会话目录>/out`），页面和配方里没有；构建结果给页面的 `path` 只是文件夹名。测试（`test-bapp-demo.R`）三种输入各自单测：`..` 穿越、绝对路径、符号链接（链接指到根外和指在根内都拒）；输出名写成 `../../escape` 的真实构建，只在会话目录里留东西。**符号链接那一条 Windows 上跳过（创建不了链接），在 WSL 里跑过**。
- **不收上传、不碰任意目录**：演示里上传地址返回 403，`add_files`/`add_folder`/打开 Project 等动作进拒绝名单（`BAPP_DEMO_REFUSED`），有测试保证普通工作区的每个动作不是在允许名单就是在拒绝名单里（以后新增动作会让测试失败而不是悄悄放行）。配方里数据集来源只能是 `{kind:"example", id}`，id 在示例表里；配方里其它地方出现 `path|dir|link|url|file|files|folder` 键一律拒绝。`shiny.maxRequestSize` 设为 1 字节。
- **人数与空闲**：`CerebroNexus.builder.examples_only_max_sessions`（默认 4）、`CerebroNexus.builder.examples_only_idle_minutes`（默认 15），启动时读一次，非法值直接报错；构建或队列有任务在跑算活动。页面每 30 秒最多发一次 `activity`（点击、按键、滚动）。
- **`full` 级校验**：`buildCerebro(validation = c("manifest", "full"))` 一路传到 `validateCerebro(level=)`；演示构建用 `full`。`builder-trust.md` 建议去掉"演示里 full 校验"（旧 Builder 没有依据），todo 和任务要求有，所以做了；耗时**未单独测**。
- **示例**：`R/eng_examples.R` 是一张示例表（`pbmc_seurat`、`pbmc_sce`、`small_spatialdata`、`visium_breast_cancer`、`xenium_mouse_brain`、`pbmc_tcr_bcr`、`trekker_4_tissues`），`eng_example_path()` 由它解析，要现取的走 `.demoDataFetch`。**待所有者定**：示例夹具仍在 `inst/builder/fixtures` 下，切换时要搬；旧 Builder 里"示例带预设（图像、对齐等）"没做（配方的 `file` 对象要路径，与演示模式和 B-13a/B-15 面板冲突）。
- **访问密钥**：规格 6.13 说任何场景都留密钥，所以演示留密钥；`builder-trust.md` D9 说旧演示没有密钥，二者不同，**请所有者确认**。
- **演示数据集上限 6 个**（`BAPP_DEMO_MAX_DATASETS`）是我加的，不在规格里。
- **下载（BOU-609）**：每个会话用 `registerDataObj` 登记一个下载地址，把 `<会话目录>/out/<名>` 压成 zip 返回；只留最新一次构建。依赖 `zip` 包（Suggests），`bapp_access_key` 需要 `openssl`。演示**没有**接到 `launchCerebroBuilder()`，只能经 `bapp_launch(examples_only = )`。
- **B-21 动作**：Open App（用配方里的 `output$host`/`output$port`，默认 127.0.0.1:8080，端口被占就换空闲端口并显示实际地址，通配地址经 127.0.0.1 访问）、Show folder（`bapp_reveal_command()`：Windows `explorer.exe /select,`、macOS `open -R`、WSL 用 `explorer.exe` 加 `wslpath`、Linux `xdg-open`；`cerebro.builder.reveal` 选项仍可覆盖）、Copy path、View report、Copy report、"Build details"（来自报告：已确认的警告和 `output_members`）。BOU-606/607 已删，页面没有对应控件。**`bapp_reveal` 没有在真实的文件管理器上跑过**（命令构造有单测，e2e 用桩）。
- **验证**：见各次提交与最终报告；e2e `demo.e2e.mjs` 与 `build.e2e.mjs` 新增的几项以最终报告里写的为准。
