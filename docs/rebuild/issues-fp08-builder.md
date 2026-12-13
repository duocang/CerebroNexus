# FP-08 Builder 对齐旧版：取舍、没做的事、待运行验证

范围：`R/bapp_*.R`、`srcts/src/builder*/`、`tests/e2e/builder/`，加上为第 6 条动到的 `R/eng_build.R`，为第 7 条动到的 `R/eng_steps_analysis.R`。B-10 至 B-23 不在这里（见 `issues-builder.md` 和 B-05 分支）。

## 八项各自怎么做的

### 1 复制报告

- 按钮 `Copy report`（`data-action="copy-report"`）发动作 `report`；R 答复 `reply.text` 是报告 JSON（`eng_report_json()`，与写进输出目录的是同一份），只回给发出请求的那一页（`scope = "origin"`），不广播。
- 页面在 `BuilderModel` 里用 `navigator.clipboard.writeText`，不允许时退回隐藏文本框加 `execCommand("copy")`；结果写进 `copied` 信号，状态行说 "Report copied." 或说明浏览器没允许。
- **与旧版不同**：旧版的 "Copy Report" 复制的是报告**路径**；规格 BOU-604 写的是报告 JSON，按规格做。路径的复制保留为 `Copy path`（BOU-603，原来就有）。
- 没有构建过时 R 答 "nothing has been built"，页面显示在提示里，不复制。

### 2 主机、端口、最大上传

- 配方 schema 里早有 `output.host`、`output.port`、`output.max_upload_mb`，页面没有控件。现在：`Connection settings` 折叠块里放 Host 和 Port（只有输出种类是 App 时），`Largest upload (MB)` 只在 `Visitors can upload data` 勾上时出现。
- 范围由 R 校验（schema：端口 1 至 65535 的整数，`max_upload_mb` 至少 1）；页面不重复校验，R 的拒绝原文显示在提示里（页面测试里有）。
- **`localhost` 规范成 `127.0.0.1`**（BOU-006）：在 `bapp_edit_value()` 里做，因为 httpuv 只绑地址；同时去掉两端空白。大小写不敏感。
- **清空输入框删除该键**（默认值生效）：页面把空文本发成 `null`。
- **键盘最短路径多一站**：`Connection settings` 折叠块关闭时是 Tab 序里的一站，从数据集栏到 "构建" 由 10 站变 11 站；`workspace.e2e.mjs` 的上限从 10 改为 11（10 本来是 B-08 自己定的，不是规格数）。折叠块打开后多 2 站（Host、Port）。
- **已知的旧缺陷，没改**：`eng_edit_in()` 删到 `output` 里最后一个键时整个 `output` 会被去掉，随后配方校验报 "is missing `output`"，这次编辑被拒。实际中 `output.name` 和 `output.dir` 是构建前必须有的，所以很少碰到；R 测试里先放一个 `name` 绕开。要改的话在 `eng_recipe.R`（不在 FP-08 的范围）。

### 3 预览装配失败时页面说原因

- `datasets[]` 新增 `preview_error`（文本或 `null`）：`bapp_preview_error()` 取 `ws$previews[[id]]$error`；数据集页在预览位置显示 "The preview could not be made: …"（`data-field="preview.error"`，`role="alert"`）。
- `bridge` 的解析里 `preview_error` 缺省当作 `null`，所以旧状态消息仍可读；`preview.sections` 是**必需**字段（见第 8 条），缺了解析报错。

### 4 读失败的数据集进问题列表

- 新问题码 **BI-S11**（阻塞，字段 `source`）：数据集的某一步失败或被取消。它由 Builder 从队列状态加进问题列表（`bapp_issues_with_failed()`），**不是** `eng_issues()` 产生的，所以 `features/builder-input.md` 的表里写明了来源。问题码的编号是我取的，**待负责人确认**（见问题 1）。
- 因为它进了 R 的问题列表，`build.blocking` 就把它数进去，状态条自然说 "N items need attention"，页面不用改；这样 "Nothing needs attention" 不会和失败的数据集同时出现。
- `bapp_action_build` 里 "X could not be read; try again or take it out" 的检查提到数 `blocking` 之前，所以点 Build 时更具体的这句优先。
- 没有在页面里另算一遍：页面仍然只显示 R 数出来的数（B-03 的约定）。

### 5 发布不堵 Shiny 主进程

- 以前 `bapp_build_publish()` 在主进程里同步调 `buildCerebro()`（装配与打包），数十个数据集时页面和所有会话冻结。现在起一个 mirai 进程（`.compute = "<profile>-publish"`）跑 `bapp_publish_run()`，主进程的定时器（`bapp_ws_build_tick()`）轮询；完成后再回主进程里启动 App、清理。`bapp_ws_close()` 会 `stop_mirai`。
- 口令（账号）通过 mirai 的参数传给子进程（本机 IPC），**只在登录打开时才传**，不落盘、不进日志。
- 子进程跑的是 `buildCerebro(..., progress = FALSE)`，与以前的同一函数；缓存里已有的步骤照旧复用。
- **没测**：数十个数据集下页面不冻结，是靠结构保证的（主进程只轮询），**没有运行验证**，见下面"待运行验证"。
- 取舍：发布期间 `ws$build_job$publish` 是一个 mirai，不是页面状态，所以不违反 `no-builder-local-state`（那条只管 `srcts/src/builder*`）。

### 6 构建队列做出来的步骤不再显示为 "taken from cache"

- 原因：队列把每一步都算好放进缓存，最后 `buildCerebro()` 在缓存里找到它们，报告里全记成 `reused = TRUE`。
- 做法：`buildCerebro()` 新参数 `ran`（步骤键的字符向量）：键在 `ran` 里的步骤在报告里记为 `reused = FALSE`。`bapp_ws_note_ran()` 在队列每次 tick 时把 `state == "done"` 且不是复用的任务的键记进 `ws$ran`；发布时把它们传给子进程；这一次发布结束后清空，所以第二次相同的构建会正确地显示复用。
- `man/buildCerebro.Rd` 已用 roxygen2 8.1.1（WSL nix）重新生成，没有手改。

### 7 勾选 percent_mt_ribo 不必手改 `expression.layer`（Q-008）

- **选择**：暂存层是计数就直接用；不是计数时，`analysis:percent_mt_ribo` 这一步**自己再打开源**读 `counts` 层，只累加总计数和线粒体、核糖体基因的计数和，不写这一层，不改 `expression.layer`。旧实现的行为（marker 在归一化层、占比取自计数）因此不变。
- 记录：规格 6.6.5 的该步骤段落、A10 的说明、`open-questions.md` Q-008 的末尾。
- **代价（对 10.5 的影响）**：只有"勾选了 percent_mt_ribo 且暂存层不是计数"的数据集多读一遍源，是决定 19（分析不读源）的一处例外。默认配置（不勾选）仍然一遍。**没测**这个额外读取的耗时和 S-20 的文件访问次数，下面列在待运行验证里。
- 被否决的做法：(a) 自动把 `expression.layer` 改成计数层并提醒 —— 会让 `analysis:markers` 在计数上算，与旧结果不同，还要在页面里解释；(b) 把占比挪进 `ingest` —— `ingest` 的缓存键要带上这个分析，改勾选就要重读源。
- 源里没有 `counts` 层、或 `counts` 不是整数：步骤失败，说明 "关掉 percent_mt_ribo，或换一个有计数的来源"。
- `eng_issues()` 的 A10 本来要在暂存时发现 "没有计数层"，但 `st$counts` 现在没有任何地方设置，这条一直没触发；这次没有补（见"没做的事"）。

### 8 空间预览

- 预览新增 `Sections` 视图：只有数据集有空间切片（`preview.sections > 0`，由 R 读装配出的 `manifest.json` 数出来）时，预览上方多出 `Projection` / `Sections` 两个按钮。
- 画法：`srcts/src/builder/spatialpreview.tsx` 只有画布和指针处理，所有点由 Viewer 的 `SpatialSession` 和 `render` 画；没有第二套画点代码。选择切片用一个 `select`（All sections 或某一张），平移、缩放、网格滚动都调用 `SpatialSession` 的方法。
- 配方里的 `meta.main_group` 和颜色同样用在这里：`applyChoice` 拆出 `applyColumn()`，投影和空间两个预览共用一份。
- 探针 `window.__bldProbe.preview` 增加 `kind`（`projection` 或 `spatial`）和 `sections`（画出的切片名）。契约 `contracts.md` 没改（共享文件，最小改动）；**需要在合并时补一行**，见问题 3。
- 没做：空间预览里的图像叠加（组织学图）、基因着色、套索和框选（预览只是看一眼，不接 picker）。这些在 Viewer 的 Spatial 页里有；预览按"看看装配对不对"够用。

## 没做的事

- **e2e 的覆盖**：`preview.e2e.mjs` 增加 "the preview of the sections"（用 `small_spatialdata.zip`，swiftshader 下的真 Chrome）；`build.e2e.mjs` 增加复制报告（读真剪贴板）和连接设置两条。读失败的数据集、预览出错、后台发布时页面不冻结、percent_mt_ribo 没有 e2e（见清单）。
- **`eng_issues()` 的 A10（计数层）一直不触发**：暂存代码没设置 `st$counts`。现在步骤自己补读了，A10 的 "没有计数层" 也应在暂存时给出，但那要改 `eng_issues` 的输入，留给负责人决定。
- **`output` 删到最后一个键的缺陷**（见第 2 条）。
- **8 条里没有碰 B-10 至 B-23**，也没有与 `rebuild/b05-builder-datasets` 分支合并；那条分支会在 `bapp_build.R`、`outputbar.tsx`、`preview.tsx`、`bapp_state.R`、`bapp_sync.R` 上有文本冲突，合并时需要手工处理。

## 测试

- TS（vitest）：`test/builder-parity.test.tsx` 新增 14 条（连接设置、复制报告的三种结果、读失败的数据集、预览错误、空间视图的出现和切换、`sections` 的解析）；`builder-bridge`、`builder-preview`、`builder-view` 的夹具补了新字段。
- R：`test-bapp-state.R`（BI-S11、`preview_error`、`bapp_ws_note_ran`）、`test-bapp-sync.R`（host/port/上传上限、`report` 动作）、`test-bapp-build.R`（报告里没有复用的步骤、发布在独立进程里）、`test-eng-build.R`（`ran`）、`test-eng-analysis.R`（归一化层上的占比与 `addPercentMtRibo()` 一致，暂存层不变；没有计数的来源会失败）。
- 空间预览的**组件本身**没有 vitest 覆盖（happy-dom 里没有 WebGL）；只测了视图切换。

## 已经运行过的（2026-12-13，机器上同时有其他 e2e，计时类断言偶发超时，单独重跑通过）

- `preview.e2e.mjs`：5 条通过；新增的 Sections 视图 3 条通过（点出画布有像素，探针 `kind` 切换）。
- `build.e2e.mjs`：10 条通过（含复制报告、连接设置）。第一次因 "Add files" 后 20 s 内数据集没进栏失败，是负载造成，单独重跑通过。
- R 测试（WSL；除 `test-bapp-build.R` 外都是并入 `rebuild/main` 之前跑的）：`test-bapp-state.R`、`test-bapp-sync.R`、`test-bapp-build.R`、`test-bapp-preview.R`、`test-bapp-jobs.R`、`test-bapp-app.R`、`test-eng-analysis.R`、`test-eng-build.R` 通过。`test-bapp-add.R` 的 "several files are read at the same time" 在负载下超时（状态还在 ingesting），未在干净机器上重跑，不确定与本次改动无关，见清单第 11 条。
- `access.e2e.mjs`（全过）、`workspace.e2e.mjs`（14 条通过；因本次改动改了三处断言：BI-S11 让九态里 `blocking` 由 2 变 3，Tab 序上限由 10 变 11）。`datasets.e2e.mjs`：6 条通过，"a typed path is a data set in the bar at once"（要求 3 s 内进栏）及其后依赖它的几条没过——在 `rebuild/main` 的原样检出上单独跑同一条，也是 8.7 s 才进栏（本分支 7.7 s），所以是机器负载，不是本次改动造成；在空闲机器上要重跑整个文件。
- vitest：全部通过；`build.test.ts`、`rules.test.ts`、`overlays.test.ts`、`spatial.test.ts` 在机器忙时超过 5 s 默认超时，用 `--testTimeout=90000` 重跑通过。

## 待运行验证的清单（需要真机或浏览器）

1. 真 Chrome 里 Sections 视图：对 `allen`、`xenium` 这类有切片的数据，画出点、切换切片、滚轮缩放和网格滚动、图例切换，控制台没有错误；确认 `__bldProbe.preview.kind === "spatial"`。
2. 复制报告：真 Chrome 里点 `Copy report`，剪贴板里是 JSON，不含口令和绝对源路径（BOU-604）；在非安全上下文（http 且非 localhost）下退回 `execCommand("copy")` 是否能复制。
3. 后台发布：用数十个数据集构建，发布期间页面能响应（点击、切换数据集、取消），主进程没有长任务（可用 `docs` 里 Builder UI 计时的主线程探针，`catch/builder-perf/ui`）。**没有测量，不能写快或慢**。
4. 发布子进程里的账号传递：登录打开时构建出的 App 能用该账号登录；关掉登录时子进程参数里没有账号。
5. 报告里 `reused`：通过队列构建后看 `build-report.json`（或复制的 JSON）没有 "taken from cache"；再点一次 Build，所有步骤是 "taken from cache"。
6. percent_mt_ribo：Seurat 和 h5ad 两种来源上勾选，不改层，`percent_mt`、`percent_ribo` 与旧 `addPercentMtRibo()` 在 1e-5 内一致；对一份**大**数据量出额外读取的耗时、峰值内存（S-20 的文件访问次数单列），再确认是否接受（问题 2）。
7. 连接设置：App 构建完成后 "Open App" 用配置的 host 和 port；端口被占用时仍成功（BOU-007）；填 `localhost` 后配方里是 `127.0.0.1`。
8. 读失败的数据集：把一个源文件改坏或删掉，状态条不再说 "Nothing needs attention"，问题列表里有 BI-S11，Build 按钮禁用。
9. 预览出错：让装配失败（例如输出盘满或权限），数据集页显示原因。
10. 还缺的 e2e：读失败的数据集（状态条文字、BI-S11）、预览装配失败时的原因、percent_mt_ribo 勾选后的构建。
11. `test-bapp-add.R` 和 `datasets.e2e.mjs`（整个文件）在空闲机器上重跑一次。
12. 1 至 9 里已有 e2e 覆盖的（Sections 视图画出像素、复制报告、host/port 编辑）只覆盖了小数据；大数据切片（allen、xenium）和数十个数据集的发布仍要按 1 和 3 跑。

## 构建检查

- 已把 `rebuild/main`（a1d1aebbf）合进本分支（只有 `inst/web/dist` 冲突，重新构建解决）。perf 分支的 `rebuild/perf-build-baseline` 当时还没进 main，没有合；它改 ingest 和报告的 `left_out`，与本分支的 `ran`（只改 `reused` 标记）、BI-S11（只读队列状态）没有重叠的代码，合入后需要重跑 `test-bapp-build.R`。
- `npm run build`、`npm run all`：除 `test/build.test.ts` 的 "gives the same bytes twice" 和 `test/rules.test.ts` 的 "a module may import what spec 8.2 lists" 两条在机器忙时超过默认的 5 秒（并行跑的 WSL 测试占着机器）外，其余通过；这两条单独用 `--testTimeout=60000` 跑通过。lint、check-style、check-dist 通过。`inst/web/dist` 已随源码重新生成。
- 规则检查（`tools/check_rebuild_rules.R ../rebuild-FPB`）的结果见最终报告。

## 要负责人决定的

1. BI-S11 这个问题码（读失败的数据集）是否用这个编号和这条 "阻塞" 的级别。
2. percent_mt_ribo 多读一遍源是否可以接受（决定 19 的例外）；不接受则退回 "自动选计数层并提醒"。
3. `contracts.md` 3.1 里 `preview` 探针的 `kind`、`sections` 两个字段，合并时在该文件补一行。
4. 复制报告复制的是 JSON 而不是旧版的路径，是否保留 `Copy path` 作为单独按钮（现在两个都有）。
