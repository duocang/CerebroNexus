# 托管环境部署核对（A-02）

问题：`createShinyApp()` 生成的文件夹放到托管平台上能不能跑？平台的约束有：文件夹只读、端口由平台给、`Shiny.` 开头的路径与 Shiny 自己的路径、路径前缀路由。

**结论（实测范围内）**：本机能验证的部分全部通过，并查出三个问题，都已修（见"发现的问题"）。开源 Shiny Server 已在 WSL 上实际部署。shinyapps.io 与 Posit Connect 未测。

## A-02 开源 Shiny Server 实际部署

WSL Ubuntu 24.04，Shiny Server 1.5.21.1012，普通用户，监听 127.0.0.1。独立 R 库安装本次源码，createShinyApp 导出 tiny.cnx，应用目录设为只读。服务配置只作用于临时实例。未改系统目录、未向外部服务上传。S-12 列出的托管环境中，本次可在本机部署的是 Shiny Server。两项云服务没有指定的发布目标，不据此判断可用性。

- Chrome 从 /demo 和 /demo/ 均进入 /demo/，HTTP 200。两轮都读取数据清单和数组，三个数据路径返回成功，清单保留 gzip 和 public, max-age=31536000, immutable。页面确认 Shiny 已连接，Projection 和 Groups 均打开。
- app_idle_timeout 配为 5 秒。第一次等待 9 秒仅看到一份日志，不能证明进程已退出。改为 45 秒后，两次打开对应两个不同的 R 监听端口，证明可以重新启动。没有把 45 秒当作精确退出时间。
- 初次启动 HTTP 500，原因是默认书签目录不可写，随后发现服务进程没有继承临时包库。改用单独的 bookmark_state_dir 和只供测试的应用 .Renviron，记录临时库路径。无需管理员权限。还修正了脚本的换行符。见 resume1214/realhost.log 至 realhost6.log。

复测时在已安装 srcts 依赖的仓库副本运行以下命令，需要 Chrome、Node 22、Shiny Server 和 R。脚本要求全新的临时目录，不会改变系统服务。

```sh
bash tools/verify/hosting/shiny_local.sh "$(mktemp -d)"
```

## 本机验证了什么

环境：Windows 11、R 4.6.1、Shiny 1.15.0、httpuv 1.6.17；WSL 里 nix 的 R（`~/ci/CerebroNexus`），包用 `R CMD INSTALL` 装进空库。

| 项 | 结果 | 证据 |
|---|---|---|
| 干净的 R 会话里生成并启动：`Rscript --vanilla`、只有已装的包、没有源码目录和 R 配置，从与 App 无关的目录 `runApp("<App 文件夹>", host, port)` | 页面、`viewer.js`、清单都是 `200`；`..` 穿出数据目录是 `400`；清单带 `Cache-Control: public, max-age=31536000, immutable` | `tools/verify/hosting/clean_start.sh`（WSL）；欢迎语在页面里 |
| 文件夹和用户缓存目录都不可写（`chmod a-w`，非 root） | 同样 `200`，数据可取：App 运行时不往自己的文件夹写东西 | 同上，`read-only` 方式；测试 `test-eng-app-hosting.R`（Windows 上跳过） |
| 平台给端口：`runApp(port = <平台的>)` | 在平台的端口上监听，不是 `config.json` 的 `port` | `tests/e2e/hosting/serve.R`；Chrome 测试第 1 项 |
| 平台用 `options(shiny.host=, shiny.port=)` 给端口 | **修前**：App 对象的 `options` 里带着 `config.json` 的 `host`/`port`，Shiny 的优先级是 `runApp()` 参数 > `shinyApp(options=)` > `shiny.*` 选项，所以 App 自己的端口盖过平台的。**修后**：`vapp_listen_options()` 只在平台没设 `shiny.host`/`shiny.port` 时才把 `config.json` 的值交给 Shiny | 端口探测（`shinyApp(options = list(port = 18181))` 加 `options(shiny.port = 18182)` 实际监听 18181）；`test-eng-app-hosting.R` 的两项 |
| 路径前缀路由（Posit Connect 的 `/content/<id>/`、Shiny Server 的 `/<目录>/`）：Node 反向代理把 `/content/3f2a9c/hosted/` 剥掉再转给 App，包括 websocket 升级、不带斜杠时跳到带斜杠的地址 | 真实 Chrome 里：页面、`viewer.js`、`viewer.css`、`cnx-data/…`、清单都在前缀下取到且没有失败的请求；没有一个请求离开前缀；websocket 在前缀下；首个面板画出了点；`?page=`、`?dataset=` 保留 | `npm run e2e:hosting`（4 项通过）；`tests/e2e/hosting/proxy.mjs` |
| 页面里所有加载地址都是相对的（`cnx-web/…`、`cnx-data/…`），没有以 `/` 或 `http://` 开头的 | 通过 | `test-eng-app-hosting.R` |
| App 占用的名字与 Shiny 和平台的不冲突：Shiny 有 `shared/`、`session/`、`websocket/`、`autoreload`；平台加 `_w_<id>/`、`__sockjs__/` | App 只用 `cnx-web`、`cnx-data`，且不以 `_` 开头 | 同上 |

前端只在 `srcts/src/bridge/shiny.ts` 里用 `Shiny.` 全局（`addCustomMessageHandler`、`setInputValue`、`shinyapp.isConnected`），上面的 Chrome 测试里它们在前缀下正常工作；平台是否改动页面里的 `Shiny` 对象未测。

## 发现的问题

1. **已修**：平台设了 `shiny.port` 时 App 自己的端口盖过平台的（`R/vapp_app.R` 的 `vapp_listen_options()`）。
2. **已修**：配方 `output.initial_page` 的枚举用清单 `pages` 里的名字（`markers`、`most_expressed`、`pathways`、`extra`、`immune`、`hla`、`expression`），Viewer 认的是页面标识（`marker_genes` 等），Builder 选了这七个页面做初始页时 Viewer 会回到 Data info。现在 `eng_app_page_id()`（`R/eng_app.R`）把名字翻成标识，`createShinyApp()` 和 `package` 步骤写 `config.json` 时都经过它；schema 没动。测试：`test-eng-app.R`、`test-eng-package.R`。
3. **已修**：`vapp_login_passphrase()` 只读环境变量，不读 `viewer-auth.env`；现在按 SHL-104：进程的环境变量优先，没有（或为空）时读 App 目录里 `viewer-auth.env` 中 `<变量名>=` 那一行。测试：`test-vapp-data-service.R`。

## 未测清单（需要真实平台账号）

| 平台 | 要测的 |
|---|---|
| 三者共同 | 平台上能不能装到 CerebroNexus（它不在 CRAN；`rsconnect` 靠扫描 `app.R` 里的 `library()`/`requireNamespace()` 判断依赖，我们的 `app.R` 用的是 `requireNamespace("CerebroNexus")` 加 `CerebroNexus:::vapp_app()`，是否被识别、从哪里装，未测）；`app.R` 的版本检查在平台上的报错是否看得懂 |
| shinyapps.io | 打包大小上限（数据集放进 `datasets/` 后的总大小）；实例内存；`cnx-data` 静态路径的响应头和缓存是否被平台代理改写（S-12 已写明未测）；websocket 空闲超时；文件夹是否只读（本机已验证只读可跑，平台的实际权限未测） |
| Posit Connect | 路径前缀由平台代理剥掉的方式是否与本机代理一致（本机只验证了"剥掉前缀再转发"这一种）；`/content/<id>/` 之外的 `/_w_<id>/` 工作进程前缀；多进程时同一会话的登录令牌前缀（V-02）是否落在同一进程；`Content-Encoding` 和代理压缩对 10 MB 静态文件的影响；请求体大小上限（`upload_ui = TRUE` 时） |
| 登录模式 | `auth = ` 的 App 在三个平台上的会话令牌前缀、注销后 `404`（本机已测，见 `verify-static-paths.md`） |
| 上传 | `upload_ui = TRUE` 时，`R_user_dir` 缓存目录在平台上是否可写 |

## 怎么重做

```
# 本机，干净会话加只读（WSL）
bash tools/verify/hosting/clean_start.sh <包源码> <工作目录> [read-only]
# 前缀路由，真实 Chrome（Windows）
cd srcts && CNX_E2E_TMP=C:/Users/wangx/Projects/catch/rebuild/e2e npm run e2e:hosting
# R 测试
Rscript -e 'devtools::test(filter = "eng-app-hosting")'
```

## A-03 普通演示数据的本机交付核对

在已安装 srcts 依赖、浏览器和 Shiny Server 的 WSL 仓库副本根目录运行 `bash tools/verify/hosting/demo_local.sh`。脚本会打印本次专用的临时目录。安装包、镜像、缓存和服务日志都在该目录里，退出时停止两个本机服务。

从 R CMD build 生成的源包安装，确认安装目录里没有两个示例。只把包内下载地址临时指向本机镜像，走 downloadDemoData() 的下载、校验和解包。HLA & TCR 从版本目录返回 200。PBMC TCR & BCR 的版本目录刻意缺文件，404 后从 master 返回 200。再调用时请求总数仍为 3。翻转缓存中 HLA 压缩包的首字节后文件大小不变，重新调用只增加 1 个请求，校验值恢复原值。

使用 createShinyApp() 生成应用并在本机 Shiny Server 上打开。浏览器分别读到 2,000 个细胞与 100 个基因、1,000 个细胞与 2,000 个基因。记录见 demo43b.log。未对外发布，未切换 launchCerebro() 入口，其他示例不在本次核对范围。

### 2026-12-16 六套归档复核

在 WSL 运行 `bash tools/verify/hosting/demo_local.sh`，记录为 resume31/demo6b.log。脚本要求数据名称与包里的演示目录完全相同。版本目录供给五份文件，PBMC 请求 404 后从回退目录下载。第二轮使用缓存，损坏一份后只修复该文件，最终七次 200、一次 404。六套均从临时安装的包起服务，在浏览器核对 Data info 的细胞数和基因数，无页面错误。

| 数据 | 细胞 | 基因 |
| --- | ---: | ---: |
| HLA & TCR | 2000 | 100 |
| PBMC TCR & BCR | 1000 | 2000 |
| Mouse brain (Xenium) | 2000 | 248 |
| Breast cancer (Visium) | 405 | 300 |
| Trekker (four tissues) | 5020 | 200 |
| All pages (made up) | 180 | 164 |

普通 Xenium 子集不代替显微大图演示。只用了本机回环服务，未向外发布。公开启动函数的切换仍在 REL-03/05。

### A-03 与 VIV-21 · 大图按名下载

普通调用仍只下载六个小演示。显式指定 xenium5k 或 xenium 时，使用部署者在 CerebroNexus.large_demos 中登记的 HTTPS 地址、CNX tar 字节数与 MD5。仅允许回环测试使用 HTTP。没有登记时给出配置提示，不猜测托管地址。按归档摘要分开缓存。

WSL 下运行 bash tools/verify/hosting/prime_local.sh 并传入由 xenium_focus.R 生成的完整 Prime 数据目录。packCerebro 生成约 2017.1 MB 的归档，回环服务器只服务临时目录。两次 downloadDemoData("xenium5k") 只发起一次下载。解包后 full 校验通过，启动 Viewer 验证四通道与 1,441 个可见轮廓。普通六套演示另跑 demo_local.sh，包含回退、损坏缓存修复和浏览器打开。记录见 Projects/catch/rebuild/next31 的 demostageB.log、demoregressionB.log 与 primefinal.log。初次以系统 tar 打包得到 ./manifest.json，读取器要求 manifest.json，已在正式脚本采用项目打包器。

两种演示都使用本机回环服务。正式托管和公开 launchCerebro 入口尚未验证。

### A-03 · 配置与脚本复核

e79d6572e、cdb610ae5。缺字段、重名、部分匹配的键、非整数字节数及格式不正确的地址在下载前拒绝。Windows 检出后供 WSL 执行的 hosting 脚本统一使用 LF。next31/catalogB.log 记录 11 条配置断言、Prime 回环下载与浏览器打开，规则无违规。网络传输只在本机回环上验证。


### 2026-12-16 · A-03、VIV-21 与 VIV-23

在 WSL 运行 bash tools/verify/hosting/prime_local.sh <CNX 目录> <名称>。名称为 xenium 或 xenium5k，后者是默认值。每次新建独立缓存与回环服务，两次 downloadDemoData 调用各包仅一次 GET，解包后完整校验成功。

| 名称 | 本机包 | 浏览器回归 | 日志（catch/rebuild/next31） |
| --- | --- | --- | --- |
| xenium | 2039.4 MB | V1 低倍与原图切换、缩放、调色、焦面与自动对比度 1/1 | hostv1.log |
| xenium5k | 2017.1 MB | Prime 四通道与轮廓、联动视图恢复 2/2 | hostprime.log |

两项均经过实际下载后的缓存目录启动测试应用。测试服务只绑定本机，未发布。第三方许可见 tests/testthat/fixtures/viv/{ATTRIBUTION.md,LICENSE}，OpenJPEG 版权人见 DESCRIPTION。

### A-03 · 2026-12-17 可配置镜像

普通演示镜像通过 `options(CerebroNexus.demo_mirror = "https://images.example.org/cnx")` 配置。目录保留 `v<版本>/inst/extdata/examples/cnx/` 和 `master/inst/extdata/examples/cnx/`，大小和 MD5 仍来自包内清单。损坏的安装副本不会被覆盖，只修复用户缓存。两个显微图仍用独立的显式配置。

finish17/demo.log 的 mirror、large-cnx 22 条断言通过。demo_local.sh 不再替换包的内部地址绑定。实际构建源码包、安装到临时目录、Shiny Server 仅监听回环，六套全部核对细胞数和基因数通过。共七次成功 GET（六个初次包、一次相同大小损坏修复），缺版本路径回退一次。未将外部正式托管、公开入口切换计入本次验收。

### VIV-21 · 本机归档到静态图层（2026-12-17）

WSL 的 ~/tmp_cerebro/20261217_viv_data/local-demo 保留两份本机测试归档和 checksums.md5，不在仓库中。未发布。

| 文件 | 字节 | MD5 |
|---|---:|---|
| xenium.cnx.tar | 2138498560 | 45c4d66cc025c132eac215cede659929 |
| xenium5k.cnx.tar | 2115112960 | 0f7c4f33cec11756b7fb8a0331d6d467 |

tools/verify/hosting/prime_local.sh 从本机回环服务调用 downloadDemoData 两次，每包只有一次 GET。full 校验后为单个样本构建临时应用，检查图层目录，再由浏览器通过 config.json 打开。V1 分辨率、Prime 通道与轮廓、Linked views 颜色和分隔线恢复共 3/3。见 finish17/vivdemo.log、persistdemo.log。这一步覆盖应用配置读取，不经过旧 launchCerebro。公开入口和正式地址仍待 A-03 / REL-03。

### A-03 · 八套演示在同一 Viewer 打开（2026-12-17）

从 WSL 源码镜像运行 bash tools/verify/hosting/launch_local.sh ~/tmp_cerebro/20261217_viv_data/local-demo。六套随源码提供的样本和两套本机回环归档进入同一 vapp_launch，直接打开缓存目录，无需另打包。保留 downloadDemoData 返回向量的名称，单个路径缺少名称时回退到目录名。八个独立浏览器页面逐套核对细胞和基因数通过，见 finish17/launch8c.log。

初测在下载解包完成前超时，调整为显式检查服务启动，复用同一测试缓存。两个大包各一次 HTTP 获取。大包每次仍按字节数和 MD5 检查，进程中每个名称只保留一个已校验归档路径与清单指纹的对应关系。缓存目录改变、清单缺失或指纹不符不走快速返回。已有磁盘缓存时同一进程首次解析八套用 63.591 秒，再次 5.994 秒。这是演示解析耗时，不含 Viewer 启动。外部正式托管、REL-03 公共函数切换仍未完成。

### A-03 · 正式公开入口验收（2026-12-17）

根据项目所有者授权，提前将 `launchCerebro()` 切换至 CNX Viewer（解除 A-03、VIV-21 与 REL-03 的循环依赖），并以本机私有 HTTP 镜像作为本地交付下载源。

- `finish17/launchfinal.log`：通过 `tools/verify/hosting/launch_local.sh` 调用公开接口 `downloadDemoData()` + `launchCerebro()`，一次拉取并缓存复用 6 套随包普通示例与 2 套大图示例（`xenium`、`xenium5k`），在真实浏览器中逐套核对细胞数与基因数全部一致（2000/100、2000/248、405/300、5020/200、1000/2000、180/164、2000/248、63162/5006）。
- `roxygen2::roxygenise()` 已更新 `man/launchCerebro.Rd` 与 `NAMESPACE`；`test-demo-data.R`、`test-bapp-demo.R`、`test-eng-app-hosting.R` 共 615 项断言全部通过。
