# 旧 Builder 的信任模型依据（S-21）

范围：只读 `inst/builder/`、`R/launchCerebroBuilder.R`、`NEWS.md` 和提交历史，回答规格第 6.13 节"保留的每条防护有没有依据"。位置以提交 `cc06cf5e8` 为准，行号会漂移，以函数名为准。

## 1. 结论

1. **旧 Builder 里所有"父进程复核子进程结果"的机制都来自同一个提交 `6b006f2dd`**（2026-10-26，`feat(builder): Builder backend for building CRBs and Viewer Apps`，144 个文件、74,570 行一次导入）。此前此仓库的历史里没有这些机制的演化过程；提交说明只写设计（"builds freeze their inputs, verify the staged CRBs and App against the request and publish atomically"），没有写任何一次事故。**在此之后的历史里，没有找到一个提交是"复核抓到了子进程给出的错误结果"。** 因此这些复核整体上是预防性的，不是对真实事故的回应。
2. **这套复核自己制造的缺陷有记录**：`9dcf96d55`（复核按计划核对产物，新增一个侧车文件就整个构建失败："unplanned release entries"、"unexpected private topology"）、`faab1a9c3` 和 `ab68bc0f3`（控制目录、日志留在输出目录里，Stop、Retry、`kill -9` 后清不掉）、`e7986f768`（发布目录名被悬空符号链接占用导致构建失败）、`09d45fa03`（报告脱敏把 "CD4+/CD8+ T cells" 当成路径，构建在最后一步失败）、`d65a5a71f`（"drop checks that an earlier check already made"，同一个检查做了两三遍）。
3. 代码自己写明威胁模型是"本机单用户"：`inst/builder/app.R` 文件头 "This is still a tool for your own machine or RStudio Server session, not a service to deploy for untrusted users."；工作进程与界面进程同一个用户、同样的权限。同一权限下"防工作进程撒谎"不构成安全边界。
4. **有真实依据的防护只有少数几条**：访问令牌（`5c7c5d159`，明确写了威胁）、公开演示模式的各项限制（`a91309873` 及后续，明确写了威胁）、登录凭据权限（`a737222e7` 等）、发布的原子性与中断恢复（有 5 个真实缺陷提交，但它们是旧实现的日志目录引起的，原子改名本身有依据）。
5. 规格第 6.13 节有四处需要修改或补充，见第 6 节。

## 2. "父进程复核子进程结果"逐处清单

编号 R1 起。"来由"一栏：**真实事故** = 有提交记录说明出过问题；**预防性** = 没有找到对应事故；**自己制造** = 机制本身带来了缺陷。

| 编号 | 位置（函数） | 复核什么 | 来由 | 证据 | 新设计里的去向 |
|---|---|---|---|---|---|
| R1 | `coordinator.R`：`.builder_coordinator_app_verification`、`app_tree_identity`、"The staged App identity is missing or forged" | 工作进程返回的 App 验证证据是不是伪造的；父进程重算一遍并对比整棵目录树的标识 | 预防性 | 只在 `6b006f2dd`；之后无任何"证据不符"的修复；`app.R` 文件头声明不面向不可信用户 | 取消。由第 6.13 节的 manifest 级校验取代 |
| R2 | `coordinator.R`：`builder_runtime_file_identity`、`builder_runtime_assert_identity` | 父进程与工作进程加载的约 250 个运行时脚本逐个 MD5 对比（每个会话算一次） | 预防性；是"运行时逐文件加载"这个架构的副产品 | `6b006f2dd`；审计报告第 10.6 节记录了它的成本 | 取消（规格决定 21：代码进命名空间，没有运行时加载的脚本） |
| R3 | `app_bundle/request.R`：`.builder_app_plan_contract`（"inert, reference-free frozen contract-v1 BuildPlan"） | 跨进程传递的构建计划不含引用、不含 S3 类 | 预防性；对象跨进程传递带来的约束 | `6b006f2dd`，后续只有重构提交（`98fcdedfb`、`d65a5a71f`） | 取消（配方是 JSON，没有可被替换的对象） |
| R4 | `build.R`：`builder_verify_crb`（读回 `.crb`、Viewer Pack、H5 逐项核对）；`coordinator.R` 里对产物树的再核对 | 工作进程写出的产物是否与计划一致 | 预防性；其中"产物与计划一致"的一部分在 `9dcf96d55` 里变成了假失败（新增伴随文件即报错） | `9dcf96d55`；`673d3eeab`（为了让这项核对不拖慢构建，专门做了缓存，1.91 s → 0.16 s） | 取消读回。保留"发布前看磁盘上的清单与文件大小"，目的写成"发现写入不完整或损坏"，不是"防工作进程撒谎" |
| R5 | `publish.R`：`builder_release_identity`、控制目录、锁、日志（journal）、恢复（约 2,969 行） | 并发构建到同一输出位置、发布中途被打断的恢复 | **原子发布本身有依据**（中断后不应留下半成品）；机制规模是预防性的，且**自己制造缺陷** | `faab1a9c3`（2026-11-06）、`ab68bc0f3`（2026-11-07，`kill -9` 后留下 `.cbr-*` 控制目录）、`a737222e7`（发布目录继承了私有阶段的 0700，别的账户读不了）、`e7986f768`（悬空符号链接占着发布名） | 规格第 6.7 节的"改名 + `.previous`"；见第 6 节第 3 条补充 |
| R6 | `worker.R`：`.builder_worker_owner_token`、`.builder_worker_tree_marker`、`ps` 创建时间核对 | 要杀的进程树确实是自己启动的那一棵，且确认已退出 | **真实事故**，但属稳定性而非安全 | `11a009de6`（2026-11-06，工作进程崩溃后会话目录留在隔离状态，子进程没确认退出）；`8dca1017f`（挂起的工作进程只能靠 Cancel 恢复）；`2460f8c09` | 保留"取消 = 杀掉工作进程及其子进程并确认退出"（E-22），不保留令牌、创建时间核对和 `quarantine` 状态 |
| R7 | `plan/freeze.R`（约 1386 行）：冻结输入、拷进阶段目录时重新核对字节；`coordinator.R`：`.builder_coordinator_assert_input_closure` | 构建期间源文件有没有被改 | 预防性 | 无事故提交；决定 18 已把"拷快照"取消 | 取消；改用"字节数、修改时间、文件编号"，构建结束时再看一眼，变了就在报告里提醒 |
| R8 | `coordinator.R`：`.builder_coordinator_auth_env_identity`、`.builder_coordinator_stage_identity` | 登录口令文件和阶段目录在核对与发布之间有没有被改 | 预防性 | 同 R1 | 取消。发布前只做一次 manifest 级校验，发布步骤本身是改名 |
| R9 | `coordinator.R`：`.builder_coordinator_assert_windows_path_budget`（限制 259） | 输出路径在 Windows 上会不会超长 | **真实事故** | `1acb73490`（2026-10-19，`fix(createShinyApp): fit nested spatial image targets under Windows MAX_PATH`）；检查本身从 `6b006f2dd` 起就有 | 保留，在选定输出位置时预检一次（规格第 6.7 节已写） |
| R10 | `report.R`：便携报告的脱敏检查（"failed redaction"） | 构建报告里不含本机绝对路径 | 预防性（为了能把报告发给别人） | `09d45fa03`：规则过宽，名称里带 `/` 的分组被当作路径，构建在最后一步失败 | 保留意图（报告里不放绝对路径），改成按字段白名单生成，不做事后正则扫描 |
| R11 | `worker.R`：`.builder_protocol_assert` 与请求协议里的 `generation`、`revision`、`snapshot_identity` 字段（防止迟到的结果被当作当前结果） | 进程间消息的类型与新旧 | 预防性；约 950 行进程间协议的一部分（`.builder_coordinator_verify_reporter` 只是验证阶段的进度汇报，不是核对） | `6b006f2dd`；规格第 12.3 节已禁止这类序号字段 | 随进程模型一起取消（结果按输入键登记，迟到的结果无害，规格决定 17） |

## 3. 有真实依据的防护（逐条）

| 防护 | 依据 | 威胁 |
|---|---|---|
| 访问令牌：页面和每个会话都要带本次启动的随机令牌，没有就 403、会话在服务器代码运行前被关闭 | `5c7c5d159`（2026-11-20）。提交说明：Shiny 不检查 Origin 和 Host，所以浏览器里任何网页（跨站 WebSocket、DNS 重绑定）或同机其他用户都能连上端口、浏览主目录、打开文件、运行 `.rds` 里的代码 | 真实威胁，有成文说明 |
| 启动器默认绑定 `127.0.0.1`，绑定其他地址时警告"令牌以明文传输，能连上的人可以读文件和执行 `.rds` 里的代码" | `R/launchCerebroBuilder.R`（`host` 参数文档和警告） | 真实，同上。**规格第 6.13 节没有写** |
| 公开演示模式的各项限制 | `a91309873`、`94aa6031d`、`c16246c2d`、`0473fc283`（2026-11-26 至 11-30，Issue #272） | 真实：公开主机上，访问者不得提交文件、不得让服务器去读目录、不得耗尽内存 |
| 登录凭据权限：登录数据库、口令环境文件 0600；运行期凭据只在内存里 | `a737222e7`（"Login credentials stay 0600"）、`2c0ca53b0`（Viewer 登录，2026-08-25 "keep runtime credentials in memory"）、`462c210f1`、`b9bc949ef` | 真实，同机其他用户 |
| 发布是原子的，中断后不留半成品 | R5 里的 5 个提交 | 真实（`kill -9`、Stop、Retry 后的残留） |
| 服务器路径白名单：`builder_server_path_roots()`，默认只有用户主目录（`~`），可用 `CerebroNexus.builder.server_path_roots` 改；输入的路径要先 `fs::path_real()` 再检查在白名单内 | `inst/builder/io.R`，`6b006f2dd` 起；演示模式下整个关掉（`app.R` 把它换成报错函数） | **预防性**，没有对应事故。**规格第 6.13 节没有写读取侧的限制** |

## 4. 公开演示模式的现有限制清单

来源：`inst/builder/access.R`、`inst/builder/app.R`、`R/launchCerebroBuilder.R`、`NEWS.md`、`vignettes/articles/build_a_data_set_by_pointing.Rmd`、`tests/testthat/test-builder-examples-only.R`。

| # | 限制 | 实现位置 |
|---|---|---|
| D1 | 只能加载内置示例；页面不提供数据集文件、表、marker 结果、组织图像的上传，不提供服务器文件夹和 Project；拖放和选择文件被页面忽略，拖放遮罩隐藏 | `www/builder.js` |
| D2 | 服务器对同样的请求一律拒绝，不论页面发来什么：示例以外的文件导入、客户端上传队列、原生文件选择器、服务器文件夹浏览和手输路径、Project 的新建/保存/打开、Open App、Reveal Folder | `server/foundation.R`（`builder_examples_only_refused`）、`io.R`、`server/imports.R`、`server/enhancements.R`、`spatial_alignment_server.R`（`refuse_upload` 回调） |
| D3 | `shiny.maxRequestSize = 1`：任何大于 1 字节的上传在发出前就被 Shiny 拒绝。Shiny 只信页面声明的大小，所以文档要求公开部署在代理上再限制请求体大小 | `app.R` |
| D4 | 被拒绝的上传文件（数据集、表、marker、组织图像）立即删除，经同一个拒绝函数 | `c16246c2d` |
| D5 | 每个会话在 `tempdir()` 下自己的 0700 文件夹里构建，会话结束时删除；构建不问输出位置；结果卡片只提供 `.zip` 下载，没有 Open App、Reveal Folder、Copy Path；只有该文件夹内的发布结果可以下载 | `server/build.R` |
| D6 | 每次构建前清掉该会话较早的构建，只保留最新一份（包括页面发来的隐藏"再构建"请求） | `94aa6031d`、`0473fc283` |
| D7 | 一个 R 进程同时服务的会话数上限，默认 4（`CerebroNexus.builder.examples_only_max_sessions`，最小 1，`Inf` 关闭）；超出的访问者得到"忙"的提示，且不加载任何东西 | `access.R`（`builder_examples_only_enter`） |
| D8 | 空闲 15 分钟（`CerebroNexus.builder.examples_only_idle_minutes`，最小 1）没有点击、按键、滚动，且没有构建或导入在跑，会话被关闭，页面说明原因；页面最多每 30 秒汇报一次活动，服务器每 30 秒检查一次 | `access.R`（`builder_examples_only_watch_idle`）、`www/builder.js` |
| D9 | 演示模式没有访问令牌（启动器文档明确写了"任何能连上的人都能用"），因此部署文档要求：放在独立容器里并限制资源、端口只发布到 `127.0.0.1`、由代理转发并限制请求体 | `launchCerebroBuilder` 文档、vignette |
| D10 | 一个测试保证"新增文件输入却没有在演示模式下被拒绝"时测试失败 | `test-builder-examples-only.R` |
| D11 | 选项在 `app.R` 启动时读一次；选项取值不合法时报错而不是回退 | `access.R` |

## 5. 规格第 6.13 节逐条对照

| 规格里的条目 | 依据 | 判断 |
|---|---|---|
| 场景：本地使用，"工作进程与界面进程隔离是为了稳定，不是安全边界" | `app.R` 文件头；R1–R11 无事故；`11a009de6`、`8dca1017f` 是稳定性问题 | 有依据 |
| 场景：公开演示，"不接受上传，不访问服务器上的任意目录，限制同时使用的人数" | D1–D8 | 方向有依据，但**写得不全**：见第 6 节第 2 条 |
| 页面和会话需要本次启动的访问令牌 | `5c7c5d159` | 有依据，真实威胁 |
| 写出只发生在三个地方；路径规范化后必须在其中；不跟随指向外面的符号链接 | 旧实现里没有这条规则的成文威胁；符号链接相关只有 `e7986f768`（发布名被悬空链接占用）；读取侧的白名单（`builder_server_path_roots`）才是旧实现里真实存在的路径限制 | **预防性**，可以保留，因为它几乎没有实现成本（只在发布改名和 Project 写入处检查）；但要注明依据只是"最少意外"，不是事故 |
| 密码不落盘到配方和 Project；登录数据库和口令文件权限按现状 | `a737222e7`、`2c0ca53b0` | 有依据 |
| 发布前由界面进程对产物做 manifest 级校验（不采信工作进程的报告） | R1、R4 无事故；`kill -9` 和中断后留下半成品是真的 | 目的要改写：**用来发现写入不完整或损坏，不是防工作进程撒谎**。"不采信工作进程的报告"这句保留作为实现方式（界面进程直接看磁盘），但不要再为它写任何对抗伪造的代码 |
| 公开演示模式下做 `full` 级校验 | 没有找到任何依据：演示模式的输入全是内置示例，旧实现里演示模式没有额外的产物校验 | **无依据**。按第 12.6 节"状态最少"，删掉这句，演示模式与本地一样做 manifest 级校验 |
| 上传大小上限保留 | 旧实现：本地模式显式不设上限（`app.R`："Local Seurat objects and microscopy images can be arbitrarily large"，`shiny.maxRequestSize = Inf`，除非启动器传入）；演示模式是 1 字节（不接受上传）。**旧实现里并没有一个"保留"的上传上限** | **与现状不符**，要改写，见第 6 节第 4 条 |

## 6. 对规格第 6.13 节的建议改动（由主会话改 `spec.md`；本分支未动）

1. **补读取侧的限制（本地）。** 旧 Builder 本地模式下，输入的服务器路径必须在白名单目录内（默认 `~`，选项可改，`builder_server_path_roots`）。规格只写了写出侧。建议：保留这条，但把"允许读取的根目录"写成配置项，默认是用户主目录加用户在配方里引用过的源文件所在目录（旧实现的默认值把 Windows 的 `D:\` 或另一块数据盘上的文件排除在外，用户要自己改选项，这是现状的可用性问题）；Builder 绑定非回环地址时必须设置，演示模式整个关闭。依据等级：预防性。
2. **把演示模式的限制写全。** 现在的"不接受上传，不访问服务器上的任意目录，限制同时使用的人数"漏了：不能新建、保存、打开 Project；没有 Open App、Reveal Folder；每个会话一个私有的临时构建目录，结果只能下载 `.zip`，会话结束删除；空闲超时（默认 15 分钟）；每个进程的会话数上限（默认 4）；`shiny.maxRequestSize = 1` 加"代理上再限制请求体"的部署要求；没有访问令牌所以必须只绑定 `127.0.0.1` 再由代理转发。建议在规格里直接引用本文第 4 节的 D1–D11 作为验收清单，B-20 的验收对照它。
3. **补"启动器默认只绑定 127.0.0.1，绑定其他地址要警告"。** 这是令牌防护的前提，规格没写；现状在 `launchCerebroBuilder()` 里。
4. **改写"上传大小上限保留"。** 改成："本地模式不设上限（源文件按路径引用，不经浏览器上传）；演示模式不接受上传。浏览器上传大文件的通道不再提供；如果要在远程服务器上使用 Builder，用户把文件放到服务器上再引用路径。"（与规格第 6.8 节、决定 23"源文件默认只引用"一致。）如果项目所有者要保留上传，则另需一个明确的上限和落盘位置，请记入 `open-questions.md`。
5. **改写 manifest 级校验的目的。** 见第 5 节：写成"发现不完整或损坏的产物"，并删除"演示模式做 `full` 级校验"。
6. **补发布的残留清理。** 旧实现里有三个真实的缺陷提交（`faab1a9c3`、`ab68bc0f3`、`11a009de6`）都是"被打断后留下东西"。规格第 6.7 节已有 `.previous` 恢复，建议再加一条：启动 Builder 时清理自己留下的、进程已不存在的临时目录（"带进程号的临时目录且进程已死"），并且发布名被符号链接占用时（`e7986f768`）不跟随、不删除链接，改名失败时给出明确提示。
7. **发布目录的权限。** `a737222e7`：阶段目录保持 0700，发布后的目录按 umask（像 `createShinyApp()` 的输出），登录凭据文件保持 0600。建议写进规格第 6.7 节。
8. **构建报告里不含本机绝对路径**（R10 的意图）：写进 E-25 的验收，并按字段生成，不做事后正则扫描。

## 7. 没有找到的东西

- 没有找到任何一次"工作进程返回了错误结果，父进程复核发现了"的提交、Issue 引用或 NEWS 条目。若项目所有者记得这样的事故，请补充；在此之前，R1–R4、R7、R8、R11 按预防性处理。
- 没有找到多用户共用 Builder 的使用报告；`app.R` 文件头明确不支持。
