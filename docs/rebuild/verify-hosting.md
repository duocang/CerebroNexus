# 托管环境部署核对（A-02）

问题：`createShinyApp()` 生成的文件夹放到托管平台上能不能跑？平台的约束有：文件夹只读、端口由平台给、`Shiny.` 开头的路径与 Shiny 自己的路径、路径前缀路由。

**结论（实测范围内）**：本机能验证的部分全部通过，并查出一个必须修的问题（平台设了 `shiny.port` 时，App 自己 `config.json` 里的端口会盖过平台的，已修，见下）。shinyapps.io、Posit Connect、Shiny Server **一次都没有真正部署过**，"未测"清单在最后。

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
2. **未修，属 Builder/配方**：配方 `output.initial_page` 的枚举（`inst/cnx/recipe.schema.json`）用清单 `pages` 里的名字（`markers`、`most_expressed`、`pathways`、`extra`、`immune`、`hla`、`expression`），Viewer 认的是页面标识（`marker_genes`、`gene_expression` 等）。Builder 选了这七个页面做初始页时，Viewer 会回到 Data info。`createShinyApp()` 按 Viewer 的 17 个页面标识检查，所以直接调用没有这个问题。
3. **未修，属 V-02/E-24**：`vapp_login_passphrase()` 只读环境变量，不读 `viewer-auth.env`（SHL-104 写的是环境变量优先、文件兜底）。`createShinyApp()` 的 App 不带这个文件（口令不由本函数生成），Builder 的 App 带。

## 未测清单（需要真实平台账号）

| 平台 | 要测的 |
|---|---|
| 三者共同 | 平台上能不能装到 CerebroNexus（它不在 CRAN；`rsconnect` 靠扫描 `app.R` 里的 `library()`/`requireNamespace()` 判断依赖，我们的 `app.R` 用的是 `requireNamespace("CerebroNexus")` 加 `CerebroNexus:::vapp_app()`，是否被识别、从哪里装，未测）；`app.R` 的版本检查在平台上的报错是否看得懂 |
| shinyapps.io | 打包大小上限（数据集放进 `datasets/` 后的总大小）；实例内存；`cnx-data` 静态路径的响应头和缓存是否被平台代理改写（S-12 已写明未测）；websocket 空闲超时；文件夹是否只读（本机已验证只读可跑，平台的实际权限未测） |
| Posit Connect | 路径前缀由平台代理剥掉的方式是否与本机代理一致（本机只验证了"剥掉前缀再转发"这一种）；`/content/<id>/` 之外的 `/_w_<id>/` 工作进程前缀；多进程时同一会话的登录令牌前缀（V-02）是否落在同一进程；`Content-Encoding` 和代理压缩对 10 MB 静态文件的影响；请求体大小上限（`upload_ui = TRUE` 时） |
| Shiny Server | 本机用 Node 代理替代了它的前缀路由，真实的 Shiny Server（开源版）未测：`/<目录>/` 与不带斜杠时的跳转、静态路径、`site_dir` 的权限、`app_idle_timeout` |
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
