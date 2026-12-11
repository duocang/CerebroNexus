# 功能清单：Builder 的输出与构建侧（S-06）

- 范围：Builder 的输出选项（生成 App 还是只要数据集、初始数据集和初始页、欢迎语、主机和端口、上传界面、登录）、登录材料、构建报告、构建与发布的流程、构建完成后的每个动作、`launchCerebroBuilder()` 的参数、公开演示（只用示例数据）模式的输出，以及旧 `builder_build_plan` 里每个与产物有关的字段的去向。数据集自己的配置（分组、颜色、投影、空间、分析、附加材料）在 S-19，不在这里；这里只在"计划字段"一节里标出它们在配方中的位置。
- 写法：按能力写（规格第 3.3 节），不记控件和点击顺序。旧实现的位置基于提交 `801bd38f8`，以函数名为准。
- 列：**编号**稳定，不复用（`BOU-`）；**配方字段**是规格第 6.5 节的 JSON 路径，`output.*` 是输出，`datasets[].*` 是数据集；"—"表示不进配方。**[改]** 标与旧实现不同之处。
- 处置三种：**进配方**（用户的选择，写在配方里）；**由引擎推出**（从源、暂存清单或配方算出，配方里不存）；**删除**（新设计里没有这个概念）。
- 旧字段名里的"Viewer app"在新设计里叫 App，"CRB files only"叫"只要数据集"（`output.kind = "datasets"`）。

## 1. 输出选项

| 编号 | 能力 | 旧实现 | 默认与校验 | 配方字段 | 验收点 |
|---|---|---|---|---|---|
| BOU-001 | 输出种类：生成可运行的 App，或只要数据集目录 | 单选"Viewer app"/"CRB files only"；`make_app` | 默认 App；两个取值 | `output.kind`（`"app"` \| `"datasets"`）**[改]** 取值在规格里没有枚举，见第 8 节缺口 G-01 | 选"只要数据集"时输出目录里只有 `<名字>.cnx/`（多数据集多个），没有 `app.R`、`config.json`、`auth/`；选"App"时有第 6.7 节的布局 |
| BOU-002 | 输出位置：父目录与名字。旧实现每次构建都问父目录，并随机生成 `CerebroNexus_viewer_<6 位十六进制>` / `CerebroNexus_crb_<6 位十六进制>` 作新目录名 | `out_dir`；构建时询问 | 目录必须存在且可写；名字非空且是合法目录名 | `output.dir`、`output.name` **[改]** 选一次，记在配方里，再次构建写到同一位置；不再生成随机后缀的新目录 | 第二次构建不再询问位置，写到同一路径，旧产物成为 `<名字>.previous` |
| BOU-003 | 初始数据集：打开 App 时先显示哪个数据集 | `initial_dataset`；必须是本次构建中的数据集 | 默认第一个数据集；必须是配方里某个 `datasets[].id` | `output.initial_dataset` | 配置了第二个数据集为初始，打开 App 先显示它；指向不存在的数据集给阻塞问题 |
| BOU-004 | 初始页：打开 App 时先显示哪一页 | `initial_page`；必须是已知页面标识，且对初始数据集可用 | 默认 `projection`；不可用时为阻塞问题 | `output.initial_page` | 选了初始数据集没有的页面（例如没有空间数据却选 `spatial`），出现阻塞问题并指出原因；页面标识集合见 shell.md 第 3 节 |
| BOU-005 | 欢迎语：显示在 Data info 页顶部，可含 HTML | `welcome_message`；Builder 里默认文字 "Welcome to CerebroNexus!" | `null` 表示用 Viewer 的默认句子（SHL-007） | `output.welcome` **[改]** 默认从 "Welcome to CerebroNexus!" 改为 `null`（用 Viewer 的默认句子），Builder 不再替用户填一句固定文字 | 不填时 App 显示 Viewer 的默认句子；填了原样显示 |
| BOU-006 | 主机：App 监听的地址，用于"打开 App"动作 | `host`；`localhost` 规范成 `127.0.0.1` | 默认 `127.0.0.1` | `output.host` | 填 `localhost` 记成 `127.0.0.1` |
| BOU-007 | 端口：App 监听的端口，用于"打开 App"动作 | `port`；1 至 65535 | 默认 8080；被占用时"打开 App"换空闲端口并显示实际网址 | `output.port` | 端口被占用时打开 App 仍成功，显示的网址是实际端口；超范围给阻塞问题 |
| BOU-008 | 是否显示访问者上传界面 | `show_upload_ui`；"Allow visitor uploads" | 默认关；开启后 App 为开放模式（SHL-003），关闭则为封闭模式，请求上限不超过 6 MB | `output.upload_ui` | 关闭时 App 的上传控件隐藏、处理函数拒绝上传（SHL-003）；开启时可上传 `.cnx.tar` |
| BOU-009 | 是否要求登录 | `app_auth`；"Require login"；只在 App 输出下有效（"Generated-App login requires App output."） | 默认关 | `output.login`（布尔）；账户不进配方，见 BOU-301 | 选"只要数据集"同时开登录给阻塞问题；关闭登录时输出没有 `auth/` 和 `viewer-auth.env` |
| BOU-010 | 最大请求体（MB）：App 能接受的上传大小 | `max_request_size`，选项里有、界面没有；默认 8000；封闭 App 上限不超过 6 MB | 默认 8000 MB（开放），封闭 6 MB | **缺口 G-02**：配方里没有。建议 `output.max_upload_mb`，只在 `upload_ui` 为真时有意义 | 开放 App 的上限等于配置；封闭 App 不超过 6 MB |
| BOU-011 | 显示模式 `display_mode`（`auto`/`normal`/`showcase`） | 选项里有、界面没有；默认 `normal` | — | **删除**（建议）。若 S-05 的 `Cerebro.options` 清单里该模式仍有用，则加 `output.display_mode`；见缺口 G-03 | 配方里没有该字段，`config.json` 里没有该键 |
| BOU-012 | 生成后自动开浏览器 `launch_browser` | 选项里有、界面没有；默认关 | — | **删除**。"打开 App"是构建完成后的动作（BOU-601），不是 App 的属性 | 配方和 `config.json` 里没有该字段 |
| BOU-013 | 总览点大小 `point_size` | 选项里有，值取自数据集的 `overview_point_size`（1 至 20） | — | 进 `datasets[].appearance`（按数据集）；输出层面的 `point_size` **删除**。S-05 已把 `launchCerebro()` 的 `point_size`、`point_opacity`、`percentage_cells_to_show` 删除 | `output.*` 里没有该字段；点大小在数据集的外观里 |
| BOU-014 | 比较变量 `variable_to_compare` | 选项里有、界面没有；默认 FALSE | — | **缺口 G-04**：既不在 `output.*` 也不在 `appearance` 的已知键里。建议并入 `datasets[].appearance`，由 S-19 定 | 见 S-19 |
| BOU-015 | 登录会话超时（分钟） | 固定 15 分钟（`timeout_minutes`）；Viewer 侧支持 1 至 1440（SHL-104） | 默认 15 | **缺口 G-05**：配方里没有。建议 `output.login_timeout_minutes`，默认 15 | 配置 30 后 `config.json` 里是 30，登录页超时按 30 分钟 |
| BOU-016 | 数据集的显示名与顺序 | `dataset_labels`、`dataset_order` | 默认来源文件名；名字唯一非空（SHL-001） | `datasets[].name`；顺序就是 `datasets[]` 数组的顺序 **[改]** `dataset_order` 作为单独字段删除 | 调整数组顺序后 App 里数据集顺序随之改变 |

## 2. 构建与发布

| 编号 | 能力 | 旧实现 | 验收点 |
|---|---|---|---|
| BOU-101 | 构建把配方变成输出：每个数据集 `assemble` 成 `.cnx`，再 `package` 写 `config.json`、放入数据集目录、发布 | `builder_build_plan` 先冻结计划，`.builder_build_export` 调 `exportFromSeurat()`，`builder_build_app` 调 `createShinyApp()` | 一个 Seurat 文件、全默认值，一次构建得到第 6.7 节的 App；配方未改再点构建时，数据集目录原样复用（指纹相同） |
| BOU-102 | 构建被阻塞问题挡住：有阻塞问题时不可构建。旧实现要求"已确认的 Review 快照与当前计划一致"才可构建 | `builder_build_plan` 的 `readiness`、`review_identity`、`revision` | **[改]** 没有 Review 阶段，也没有"确认快照"；阻塞问题数为 0 即可构建（规格第 6.11 节） |
| BOU-103 | 构建预检：输出位置存在且可写、Windows 长路径一次预检、磁盘空间估算 | `output_release$estimated_disk_bytes`、`estimated_runtime`；错误码 `missing_output_directory`、`invalid_output_directory` | 在选定输出位置时给出路径长度检查结果；预估磁盘不足时给提醒而不是静默失败 |
| BOU-104 | 发布：组装在目标旁边的临时目录 → manifest 级校验 → 现有目标改名 `<名字>.previous` → 临时目录改名为目标 | `inst/builder/publish.R`（约 2,969 行：锁、日志、备份、恢复） | **[改]** 换成规格第 6.7 节的两步改名，没有锁文件、日志、控制目录。验收：构建中途杀进程，再启动后目标或旧版本之一完整存在 |
| BOU-105 | 上次发布中断的恢复：目标不存在而 `.previous` 存在，则把 `.previous` 改回来。旧实现界面有"Restore previous release"和"Clear interrupted release"两个恢复动作 | `publish.R` 的恢复状态机 | **[改]** 启动时自动恢复，不再有界面上的两个恢复动作；"Clear interrupted release"整个删除 |
| BOU-106 | 输出位置被另一个构建占用时拒绝并说明（目标旁边有带进程号的临时目录且进程存活） | 锁文件 | 两个 Builder 同时往同一位置构建，后者被拒绝；前者被杀后，后者可重试 |
| BOU-107 | 取消构建：取消后不留半成品、不改变现有目标 | 取消动作 | 取消后目标目录和 `.previous` 与取消前一致；临时目录被清理 |
| BOU-108 | 构建前后源文件一致性：旧实现以 `source_snapshot_identities` 比对，变了就要求回到前一阶段 | `source_snapshot_identity(ies)` | **[改]** 数据集的状态"源文件已变化"在数据集栏上显示（规格第 6.5、6.11 节），由用户决定重新读入；构建不再靠一份快照身份挡路 |
| BOU-109 | 构建后校验：旧实现 `builder_verify_crb` 把暂存的 CRB 的细胞、投影、元数据列与计划比对 | `builder_verify_crb` | **[改]** 以 manifest 级校验为发布门槛（规格第 6.7 节）；"数据与配方一致"由 `assemble` 的单元测试和 S-20 的参考比对保证，不在每次构建里重复 |

## 3. 登录材料

旧实现（`inst/builder/app_bundle/auth.R`）的内容和新设计的取舍：

| 编号 | 内容 | 旧实现 | 新设计 |
|---|---|---|---|
| BOU-301 | 账户：用户名唯一，密码至少 8 位，最多 50 个，输入框编号 `auth-account-N`；构建时若缺则当场询问 | 界面里的账户管理器 | 账户只在 Builder 会话内存里，到关闭为止；同一会话里重新构建不必重输；**不写进配方和 Project**（规格第 6.7 节）。重新构建到同一位置且账户没有变化时沿用上次的登录库 |
| BOU-302 | 账户库：`shinymanager::create_db` 创建的加密 SQLite，旧位置 `private-data/auth/credentials.sqlite` | 文件权限 0600，目录 0700 | **[改]** 位置变为 `auth/credentials.sqlite`；权限不变（Linux 上 0600/0700；Windows 上依赖 ACL，不额外处理） |
| BOU-303 | 库的口令：随机 32 字节（64 位十六进制），**不是**登录密码 | 每次构建新生成 | 沿用：库不变时口令也不变；账户变了才重新生成库和口令 |
| BOU-304 | 口令文件 `viewer-auth.env`，一行 `CEREBRO_AUTH_PASSPHRASE=<64 位十六进制>`，权限 0600，放在 App 目录里；进程环境变量优先于文件（SHL-104） | 生成并复制进 App 目录 | 沿用，位置在 `<名字>/viewer-auth.env`。环境变量名 `CEREBRO_AUTH_PASSPHRASE` 不变 |
| BOU-305 | 登录描述符 `list(credentials_path, passphrase_env, timeout_minutes)` | 写进 `cerebro_config.rds` | 写进 `config.json` 的登录一节：相对路径 `auth/credentials.sqlite`、环境变量名、超时分钟；**不写绝对路径、不写口令、不写用户名** |
| BOU-306 | Linux 上的权限准备脚本 `start-linux.sh` | 随 App 生成 | 保留（SHL-008） |
| BOU-307 | 密码从不保留：构建报告、配方、Project、日志都不含密码或口令 | `.builder_report_sensitive_key_paths` 检查报告的敏感键 | 沿用并扩到配方：配方 Schema 里没有密码字段（E-01 验收）；报告和日志里有一个断言检查没有口令字符串 |

验收：开登录构建后，目录里有 `auth/credentials.sqlite`、`viewer-auth.env`，不开则都没有；两个文件在 Linux 上权限分别为 0600、0600，`auth/` 为 0700；在配方、`config.json`、报告里 `grep` 不到口令和任何密码。

## 4. 构建报告

旧 `build-report.json`（`inst/builder/report.R`，写入时原子写并回读校验身份）。新设计保留一份可复制的报告，但**规格没有写它的内容和位置**（缺口 G-06）。建议：报告由构建返回，写在缓存里（`<缓存>/reports/`），"复制报告"取这份；**不放进 App 目录**（第 6.7 节的布局里没有它）。

| 编号 | 旧字段 | 处置 | 说明 |
|---|---|---|---|
| BOU-401 | `schema_version` | 保留 | 报告自己的版本，初值 1；读到其他版本报错 |
| BOU-402 | `identity`（规范化 JSON 的 MD5） | 保留，来源改 | 改为配方指纹与各数据集指纹的哈希，同一输入得到同一值 |
| BOU-403 | `plan_revision` | **删除** | 没有计划修订号；配方有自己的版本号字段 `recipe` |
| BOU-404 | `artifact_mode`（`crbs_only`/`private_app`/`authenticated_private_app`/…） | 保留，改名 | 由 `output.kind` 与 `output.login` 推出：`datasets`、`app`、`app+login`。`crbs_and_private_app` 取值删除 |
| BOU-405 | `dataset_order` | **删除** | 与 `datasets[]` 顺序重复 |
| BOU-406 | `datasets[].id`、`name` | 保留 | |
| BOU-407 | `datasets[].artifact_members` | 保留，改名 | 数据集目录里的文件清单（取自 manifest 的资源表） |
| BOU-408 | `datasets[].organism`、`methods`、`groups`、`projections`、`metadata_columns` | 保留 | 取自 manifest，不再从计划抄 |
| BOU-409 | `datasets[].metadata{retained, excluded, forced}` | 保留 `retained`、`excluded`；`forced` 视缺口 G-07 | |
| BOU-410 | `datasets[].cell_count`、`feature_count` | 保留 | 取自 manifest |
| BOU-411 | `datasets[].expression_backend` | **删除** | 只有一种表达存储（逐基因稀疏块） |
| BOU-412 | `datasets[].expression_storage{mode}` | **删除** | 同上，不再有 embedded/h5 两种模式 |
| BOU-413 | `datasets[].spatial_image_storage{mode, image_count, section_count}` | 保留 `image_count`、`section_count`，`mode` 视缺口 G-08 | |
| BOU-414 | `datasets[].pages` | 保留 | 取自 manifest 的 `pages`，是"这个数据集能显示哪些页" |
| BOU-415 | `content[]`{`status`, `disposition`, `pages`} | **删除** | 这是 Review 页逐项内容的状态；新设计的"将要构建的内容"是输出栏里的只读摘要，由当前配方算出，不存进报告 |
| BOU-416 | `viewer_bundle_assets` | **删除** | 不再拷贝 Viewer 源码和资源进 App |
| BOU-417 | `private_assets` | **删除** | 没有 `private-data/` |
| BOU-418 | `output_members` | 保留 | 输出目录里的文件清单，相对路径，不含绝对路径 |
| BOU-419 | `warnings`（确认过的提醒文字） | 保留，改名 `acknowledged` | 取配方 `datasets[].acknowledged` 里的编号及其文字 |
| BOU-420 | 报告里不得含绝对路径、主机名、进程号、源路径、原始值、诊断（`.builder_report_absolute_path`、`.builder_report_sensitive_key_paths`） | 保留 | 保留这两项检查：报告写出前扫一遍 |

## 5. 构建完成后的动作

| 编号 | 动作 | 旧实现 | 验收点 |
|---|---|---|---|
| BOU-601 | 打开 App：用 `processx` 在配置的主机和端口启动，端口占用时改用空闲端口，显示实际网址 | `Open App` | 点一次，浏览器里出现 App；端口被占用时仍成功；只要数据集时不显示该按钮 |
| BOU-602 | 打开所在目录 | `Reveal Folder` | 在系统文件管理器里选中输出目录 |
| BOU-603 | 复制路径 | `Copy Path` | 剪贴板里是输出目录的绝对路径 |
| BOU-604 | 复制报告 | `Copy Report` | 剪贴板里是报告 JSON（第 4 节），不含口令和绝对源路径 |
| BOU-605 | 构建详情：警告列表与构建出的文件列表 | `Build details` | 显示 `acknowledged` 与 `output_members` |
| BOU-606 | 恢复上一个发布 | `Restore previous release` | **删除**：由启动时的自动恢复代替（BOU-105） |
| BOU-607 | 清除被中断的发布 | `Clear interrupted release` | **删除**：同上 |
| BOU-608 | 取消正在进行的构建 | 取消按钮 | 见 BOU-107 |
| BOU-609 | 公开演示模式下载 zip：`Download Viewer app (.zip)` / `Download CRB files (.zip)` | 示例构建写入私有临时目录再提供下载 | 保留，按钮文字改为 "Download App (.zip)" / "Download datasets (.zip)"，zip 里是第 6.7 节的布局 |

## 6. 旧计划字段的去向

旧的 `builder_build_plan`（`inst/builder/plan/freeze.R`）是冻结的"计划"，Review 阶段确认后才可构建。新设计没有冻结计划：配方就是输入，问题列表持续计算，产物所需的一切由引擎从配方加暂存清单推出。

### 6.1 计划顶层（22 个）

| 编号 | 旧字段 | 处置 | 去向 |
|---|---|---|---|
| BOU-701 | `error` | 删除 | 问题列表（阻塞级） |
| BOU-702 | `error_code` | 删除 | 问题的稳定编号。旧错误码（`invalid_app_options`、`invalid_app_auth`、`missing_output_directory`、`invalid_output_directory`、`missing_dataset`、`blocking_capability`、`dataset_loading`、`dataset_reload_required`、`backend_sidecar_conflict`、`asset_target_conflict`、`asset_scope_conflict`、`duplicate_dataset_filename`、`h5ad_too_large_for_selection`、`invalid_initial_projections`、`invalid_cell_cycle_selection`、`invalid_nomenclature` 等）逐个映射到新问题编号，由 B-02（校验函数）的任务完成；其中 `backend_sidecar_conflict`、`asset_target_conflict`、`asset_scope_conflict` 随旁路与私有资源一起删除 |
| BOU-703 | `details` | 删除 | 问题里的 `field`、`message` |
| BOU-704 | `revision` | 删除 | 没有 Review 与计划修订；配方有自己的版本号和编辑序号（服务器权威，规格第 6.12 节） |
| BOU-705 | `review_identity` | 删除 | 同上 |
| BOU-706 | `readiness` | 由引擎推出 | 阻塞问题数 + 各数据集状态 |
| BOU-707 | `dataset_order` | 进配方 | `datasets[]` 的数组顺序 |
| BOU-708 | `out_dir` | 进配方 | `output.dir` + `output.name` |
| BOU-709 | `make_app` | 进配方 | `output.kind` |
| BOU-710 | `app_contract_version` | 删除 | 没有旧版 App 要兼容；`config.json` 自带格式版本号（见 S-14/S-19 的 `config.json` 结构） |
| BOU-711 | `overwrite` | 删除 | 固定行为：已有目标改名 `.previous`（BOU-104） |
| BOU-712 | `items` | 进配方 | `datasets[]`，逐项见 6.2 |
| BOU-713 | `existing_targets` | 由引擎推出 | 发布时看目标是否存在 |
| BOU-714 | `manifest` | 由引擎推出 | 每个数据集的 CNX 清单本身 |
| BOU-715 | `source_snapshot_identities` | 进配方 | `datasets[].source.identity`（字节数、修改时间、文件编号；不做整文件哈希） |
| BOU-716 | `viewer_bundle_assets` | 删除 | 不拷贝 Viewer 源码（规格第 6.7 节） |
| BOU-717 | `private_assets` | 删除 | 没有 `private-data/` |
| BOU-718 | `acknowledgements` | 进配方 | `datasets[].acknowledged`（编号数组） |
| BOU-719 | `app_options` | 进配方 | `output.*`，逐项见第 1 节 |
| BOU-720 | `app_auth` | 进配方（布尔） | `output.login`；账户在内存里（BOU-301） |
| BOU-721 | `output_release{directory, overwrite, replacement_policy, estimated_runtime, estimated_disk_bytes, targets}` | 由引擎推出 | 目录取 `output.dir/name`；`overwrite`、`replacement_policy` 删除；估算由引擎在输出栏摘要里给出；`targets` 推出 |
| BOU-722 | `expected_prior_identity` | 删除 | 用来在"确认后、构建前"检测计划被改，新设计没有这一间隔 |

### 6.2 计划里每个数据集（`items[]`，60 个字段）

| 编号 | 旧字段 | 处置 | 配方字段或去向 |
|---|---|---|---|
| BOU-801 | `id` | 进配方 | `datasets[].id` |
| BOU-802 | `name` | 进配方 | `datasets[].name` |
| BOU-803 | `filename` | 由引擎推出 | 数据集目录名 `<名字>.cnx` 由 `name` 推出；重名给阻塞问题（`duplicate_dataset_filename` 的后继） |
| BOU-804 | `organism` | 进配方 | `datasets[].organism`；默认自动识别 |
| BOU-805 | `assay` | 进配方 | `datasets[].expression.assay` |
| BOU-806 | `layer` | 进配方 | `datasets[].expression.layer` |
| BOU-807 | `groups` | 进配方 | `datasets[].meta.groups` |
| BOU-808 | `included_groups` | 由引擎推出 | `meta.groups` 去掉被 `meta.exclude` 排除的列 |
| BOU-809 | `cell_cycle` | 进配方 | **缺口 G-09**：规格 6.5 里没有字段，建议 `datasets[].meta.roles.cell_cycle`（列名数组）；旧来源是 `settings$cell_cycle_columns` |
| BOU-810 | `reductions` | 进配方 | `datasets[].projections.exclude`（用户排除的）；全部降维由 `ingest` 写出，取舍在 `assemble` |
| BOU-811 | `included_projections` | 由引擎推出 | 全部降维去掉 `projections.exclude` |
| BOU-812 | `initial_projections` | 进配方 | **缺口 G-10**：Linked views 首次打开用哪些投影。建议 `datasets[].projections.linked`（数组） |
| BOU-813 | `included_trajectories` | 进配方 | **缺口 G-11**：规格没有轨迹的取舍字段。建议 `datasets[].projections.exclude_trajectories` 或把轨迹并入 `projections.exclude`，由 S-19 定 |
| BOU-814 | `default_trajectory` | 进配方 | 同 G-11：`datasets[].projections.default_trajectory` |
| BOU-815 | `analyses` | 进配方 | `datasets[].analyses`（`percent_mt_ribo`、`most_expressed`、`markers{mode}`、`pathways`） |
| BOU-816 | `analysis_dependency_graph` | 由引擎推出 | 步骤依赖（规格第 6.6 节） |
| BOU-817 | `artifact_identity` | 由引擎推出 | CNX 指纹（清单字节的哈希） |
| BOU-818 | `spatial_coordinate_transforms` | 进配方 | `datasets[].spatial`（变换参数，规格第 6.11 节） |
| BOU-819 | `spatial_point_appearance` | 进配方 | `datasets[].spatial` 或 `appearance`，由 S-19 定 |
| BOU-820 | `spatial_roi_settings` | 进配方 | `datasets[].spatial` |
| BOU-821 | `cell_count` | 由引擎推出 | 暂存清单 |
| BOU-822 | `gene_count` | 由引擎推出 | 暂存清单 |
| BOU-823 | `histology_coverage` | 由引擎推出 | 由图片与坐标算出 |
| BOU-824 | `spatial_alignment` | 由引擎推出 | 对齐检查结果，来自配方里的变换参数与暂存清单 |
| BOU-825 | `estimated_runtime` | 由引擎推出 | 输出栏摘要 |
| BOU-826 | `estimated_disk_bytes` | 由引擎推出 | 输出栏摘要 |
| BOU-827 | `tables` | 进配方 | `datasets[].attachments.tables` |
| BOU-828 | `marker_imports` | 进配方 | **缺口 G-12**：导入的 marker 文件。规格第 6.6 节 `attach` 步骤提到"marker 文件"，6.5 的 `attachments` 只列了 `tables`、`images`。建议 `attachments.markers` |
| BOU-829 | `images` | 进配方 | `datasets[].attachments.images` |
| BOU-830 | `spatial_image_storage`（`embedded`\|`external`） | 删除（建议） | 图片是 CNX 资源，不再有内嵌与外置两种；见 G-08 |
| BOU-831 | `trekker_alignment` | 进配方 | `datasets[].spatial`（同变换参数） |
| BOU-832 | `has_trekker` | 由引擎推出 | 暂存清单里是否有 Trekker 资源 |
| BOU-833 | `colors` | 进配方 | `datasets[].meta.colors`（只记用户改过的） |
| BOU-834 | `group_color_overrides` | 删除 | 与 `colors` 重复：配方里只记用户改过的 |
| BOU-835 | `color_custom_count` | 删除 | 是从 `colors` 数出的计数 |
| BOU-836 | `nUMI` | 进配方 | `datasets[].meta.roles.nUMI` |
| BOU-837 | `nGene` | 进配方 | `datasets[].meta.roles.nGene` |
| BOU-838 | `default_group` | 进配方 | `datasets[].meta.main_group` |
| BOU-839 | `default_projection` | 进配方 | `datasets[].projections.default` |
| BOU-840 | `viewer_display` | 进配方 | `datasets[].appearance`（外观与作者预设，由 S-19 定具体键） |
| BOU-841 | `immune_repertoire_tabs` | 进配方 | **缺口 G-13**：免疫组库要显示哪些标签页。建议 `datasets[].appearance.immune_tabs`，或由暂存清单有什么就显示什么（推出）；由 S-19 定 |
| BOU-842 | `spatial_percentage_cells_to_show` | 进配方 | `datasets[].appearance`；规格第 4.5 节 `defaults` 没有"显示细胞百分比"，见 shell.md 的缺口 |
| BOU-843 | `overview_point_size` | 进配方 | `datasets[].appearance` |
| BOU-844 | `overview_point_opacity` | 进配方 | `datasets[].appearance` |
| BOU-845 | `overview_percentage_cells_to_show` | 进配方 | `datasets[].appearance`；同 BOU-842 |
| BOU-846 | `metadata_policy{included, excluded, forced}` | 进配方 | `included` 由引擎推出（全部列去掉排除的）；`excluded` → `meta.exclude`；`forced` 见 G-07 |
| BOU-847 | `nomenclature`（基因用名字还是编号） | 进配方 | **缺口 G-14**：规格没有。建议 `datasets[].expression.nomenclature` |
| BOU-848 | `expression_backend` | 删除 | 只有一种表达存储 |
| BOU-849 | `sidecars` | 删除 | 没有旁路文件 |
| BOU-850 | `source_snapshot_identity` | 进配方 | `datasets[].source.identity` |
| BOU-851 | `readiness` | 由引擎推出 | 数据集栏状态 |
| BOU-852 | `manifest` | 由引擎推出 | CNX 清单 |
| BOU-853 | `viewer_page_expectations` | 由引擎推出 | CNX 清单的 `pages` |
| BOU-854 | `acknowledgements` | 进配方 | `datasets[].acknowledged` |
| BOU-855 | `viewer_bundle_assets` | 删除 | 同 BOU-716 |
| BOU-856 | `private_assets` | 删除 | 同 BOU-717 |
| BOU-857 | `viewer_bundle_asset_claims` | 删除 | 同上 |
| BOU-858 | `private_asset_claims` | 删除 | 同上 |
| BOU-859 | `recommendations` | 由引擎推出 | 默认值规则的输出，配方里不存 |
| BOU-860 | `reused_artifact` | 由引擎推出 | 指纹相同则复用（规格第 6.6 节） |

## 7. `launchCerebroBuilder()` 与公开演示模式

| 编号 | 参数 | 默认 | 处置 | 说明 |
|---|---|---|---|---|
| BOU-901 | `host` | `127.0.0.1` | 保留 | |
| BOU-902 | `port` | `NULL` | 保留 | `NULL` 取空闲端口 |
| BOU-903 | `launch_browser` | `TRUE` | 保留 | |
| BOU-904 | `max_file_size` | `Inf` | 保留 | 每次上传的上限（MB） |
| BOU-905 | `examples_only` | `FALSE` | 保留 | 公开演示模式（规格第 6.13 节） |

演示模式（`examples_only = TRUE`）的输出：

| 编号 | 能力 | 验收点 |
|---|---|---|
| BOU-911 | 只能用随包的示例数据：不接受上传，不访问服务器上任意目录，不使用 Project | 上传控件不存在、脚本直发上传被拒绝；文件选择只列示例 |
| BOU-912 | 每个会话一个私有临时目录，构建写在那里，用户通过下载按钮取走 zip | 两个会话互相看不到对方输出；会话结束后临时目录被清理 |
| BOU-913 | 同时使用的会话数上限，选项 `CerebroNexus.builder.examples_only_max_sessions`，默认 4 | 第 5 个会话被拒绝并提示稍后重试 |
| BOU-914 | 空闲超时，选项 `CerebroNexus.builder.examples_only_idle_minutes`，默认 15 | 空闲 15 分钟后会话被关闭 |
| BOU-915 | 输出种类两种都可选，zip 的内容与本地构建的布局相同（BOU-609） | 解压后 App 能直接运行 |

## 8. 配方里缺的东西（规格需要补，S-06 不改规格）

S-06 只列缺口，不改规格正文。以下由 E-01（配方 Schema）、S-19（数据集配置清单）、S-14（`config.json`）收口。

| 编号 | 缺口 | 建议 |
|---|---|---|
| G-01 | `output.kind` 的取值没有枚举 | `"app"`、`"datasets"` |
| G-02 | `max_request_size`（上传上限）无处放 | `output.max_upload_mb`，仅 `upload_ui` 为真时有意义；封闭 App 固定 6 MB |
| G-03 | `display_mode`（auto/normal/showcase） | 建议删除；若 S-05 清单里 `Cerebro.options` 的展示模式仍需保留，则加 `output.display_mode` |
| G-04 | `variable_to_compare` | 并入 `datasets[].appearance` |
| G-05 | 登录超时分钟 | `output.login_timeout_minutes`，默认 15，范围 1 至 1440 |
| G-06 | 构建报告的内容和位置规格没写 | 内容按第 4 节；放缓存，不放进 App 目录 |
| G-07 | `metadata_policy.forced`（强制保留的列）在配方里没有 | 若保留，`meta.keep`（数组）；否则删除，由 S-19 判断旧行为是否仍有意义 |
| G-08 | `spatial_image_storage`（embedded/external） | 建议删除：图片是 CNX 资源，不再有两种存储 |
| G-09 | `cell_cycle` 列的选择 | `datasets[].meta.roles.cell_cycle` |
| G-10 | Linked views 首次打开的投影（`initial_projections`） | `datasets[].projections.linked` |
| G-11 | 轨迹的取舍与默认轨迹 | 并入 `projections`：`exclude` 同时管降维和轨迹，加 `default_trajectory` |
| G-12 | 导入 marker 文件 | `attachments.markers` |
| G-13 | 免疫组库标签页 | 由暂存清单有什么就显示什么（推出），不进配方；S-19 确认 |
| G-14 | 基因命名（名字还是编号，`nomenclature`） | `datasets[].expression.nomenclature` |
| G-15 | 总览/空间"显示细胞百分比"、点大小、点透明度没有明确的存放位置；规格第 4.5 节 `defaults` 里也没有（与 shell.md 一致） | 统一放 `datasets[].appearance`，并在 `defaults` 里加对应项 |
| G-16 | 旧"Review 阶段里每项内容的状态"（`content[]`）整体消失，输出栏的只读摘要需要的字段没列 | 摘要由配方加暂存清单算出，B 组任务（输出栏）列字段 |

## 9. 统计

- 输出选项：16 条（BOU-001 至 016）；有配方字段 11 条，缺口 3 条（BOU-010、014、015，对应 G-02、G-04、G-05），删除 2 条（`launch_browser`；`display_mode` 为建议删除，G-03 待定）。
- 构建与发布：9 条；登录材料：7 条；构建报告字段：20 条（保留 13、删除 7）；构建完成后动作：9 条（保留 7、删除 2）。
- 计划顶层字段：22 个（进配方 8、由引擎推出 4、删除 10）。
- 计划单数据集字段：60 个（BOU-801 至 860；进配方 34、由引擎推出 17、删除 9）。其中 7 个（BOU-809、812、813、828、841、842、847）在规格第 6.5 节没有位置，列为缺口（见第 8 节）；BOU-814、819、820、840、845 的具体键留给 S-19。
- `launchCerebroBuilder()`：5 个参数全部保留（BOU-901 至 905）；演示模式 5 条（BOU-911 至 915）。
- 配方缺口：16 条（G-01 至 G-16）。
