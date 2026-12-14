# 静态路径验证（S-12）

问题：规格第 7.2 节要把数据集目录注册成 httpuv 静态路径，浏览器直接取数组，websocket 上只有 JSON。这在各种部署环境下是否可用？

**结论（实测范围内）**：本地（Windows R 4.6.1，Shiny 1.15.0，httpuv 1.6.17）全部可用，并查出四个必须写进实现的陷阱（见"对规格的影响"）。S-12 当时未测托管平台。A-02 已在开源 Shiny Server 上验证实际 CNX 资源路由，见 verify-hosting.md。Posit Connect、shinyapps.io 未测。

## 测了什么

最小应用 `tools/verify/static-paths/app.R`（页面脚本 `check.js`，用 headless Chrome 驱动的 `run_browser.R`）：

```
Rscript tools/verify/static-paths/run_browser.R [port]
```

每一项都在页面里用 `fetch` 取，记录状态码、字节数、耗时和响应头；再用 `curl` 对同一个服务器核对原始响应头。机器：Windows 11，i9-12900K，Chrome 158.0.0.0（headless），Rscript 4.6.1。系统当时有其他任务在跑（CPU 约 60%），耗时只作相对比较。

## 本地结果（可用）

| 项 | 结果 | 证据 |
|---|---|---|
| 启动时 `shiny::addResourcePath()` 注册的路径 | 可用，但**没有自定义响应头**（只有 `Last-Modified`、`Content-Type`、`X-Content-Type-Options`） | `curl -D -` 第一次请求 |
| 启动后用 `server$setStaticPath(.list=)` 给路径加头 | 可用。`Cache-Control: public, max-age=31536000, immutable` 和自定义头都生效 | 浏览器取得的头；`curl` 在没有任何会话时也看到（见下） |
| 在没有会话时就给路径加头 | 可用：在 `onStart` 里 `later::later(f, 0)`，下一轮事件循环里 `getShinyOption("server")` 已经有值。`onStart` 里直接取是没有的 | 日志 `early headers: server is present`；`curl` 第一个请求就带 `Cache-Control` |
| 取 10 MB 文件 | 可用，字节数 10,485,760 | `fetch` 结果 |
| 同一网址第二次取 | 来自浏览器缓存：`transferSize` 为 `[10489278, 0]` | `performance.getEntriesByType("resource")` |
| 请求头 `Range: bytes=100-199` | **不支持**：返回 `200`，整个 10,485,760 字节，没有 `Content-Range`、`Accept-Ranges` | 浏览器和 `curl` 一致；与规格第 4.7 节的结论相同 |
| 条件请求 `If-Modified-Since` | 返回 `304`，0 字节；`Cache-Control` 保留，自定义头不带 | 浏览器 `fetch` |
| 条件请求 `If-None-Match` | 没有 `ETag`，无从测；`curl` 带任意值得 `200` | 响应头里没有 `ETag` |
| `HEAD` 请求 | 可用，有 `Content-Length` | `curl -I` |
| 不存在的文件 | `404` | |
| 路径穿越（`/plain/../../app.R`，`%2e%2e`） | 都是 `400` | `curl --path-as-is` |
| 预先 gzip 的文件，路径头 `Content-Encoding: gzip` | 可用：浏览器自动解压，`fetch` 得到解压后的 1,000,000 字节（压缩体 1,007 字节） | `gz decoded length` 为 TRUE |
| 带会话令牌前缀的路径：会话开始时 `setStaticPath` | 可用，`200` | |
| 同一路径用 `removeStaticPath` 注销 | **键必须带前导斜杠**：`removeStaticPath("/s-xxxx")` 有效；`removeStaticPath("s-xxxx")` **静默无效**（路径仍然可取）。用对键后下一次请求（`cache: "no-store"`）为 `404` | `getStaticPaths()` 的名字是 `"/s-xxxx"`；先用不带斜杠的键，路径仍返回 `200` |
| 会话结束时（`session$onSessionEnded`）注销 | 可用：页面关闭 5 秒后该前缀 `404`，日志有 `session ended; removed …` | `run_browser.R` 的第二页 |

### httpuv 默认会 gzip 静态文件

| 路径 | 响应头 | 10 MB 不可压缩数据，5 次不走缓存的中位数 |
|---|---|---:|
| 默认（浏览器带 `Accept-Encoding: gzip`） | `Content-Encoding: gzip`，`Transfer-Encoding: chunked`，没有 `Content-Length` | **327 ms** |
| 路径头 `Content-Encoding: identity` | `Content-Encoding: identity` | **51 ms** |

（另一轮分别是 311 ms 和 47 ms。）浏览器缓存命中时两者都不花时间；差别在每一次冷请求。旧 Viewer 的 `viewerSharedResourceStaticPath()` 已经这样做（"httpuv would gzip for every request"）。

## 托管环境

只写能从文档核实的。三个环境我没有账号和部署，**全部未测**。

| 环境 | 结论 | 依据与说明 |
|---|---|---|
| Shiny Server（开源版） | **A-02 实测可用**，真实应用清单和数组通过，未重做本页独立 10 MiB 夹具 | 文档（https://docs.posit.co/shiny-server/ ）写到：文件在应用里找不到时"the request would be sent to Shiny which would then look for this file"，并且 Shiny Server 把 Shiny 的响应"pass this response back directly to the client"——即对应用路径下的 HTTP 请求会转给应用的 R 进程，静态路径在 R 进程内的 httpuv 里，与本地同一套代码。文档没有写压缩、缓存头、请求大小、`addResourcePath` 的任何限制，所以"自定义响应头是否到达浏览器"无法从文档确认。文档提到 `http_allow_compression` 设置，但抓取的文本里没有它的说明 |
| Posit Connect | **未测** | 配置参考（https://docs.posit.co/connect/admin/appendix/configuration/ ）抓到的部分没有写静态文件、压缩、请求大小的设置（抓取只覆盖前 100,000 个字符，`Applications`、`Scheduler` 两节的描述没读到）。无法确认 |
| shinyapps.io | **未测** | 应用文档页（https://docs.posit.co/shinyapps.io/guide/applications/ ）没有写静态文件、压缩、WebSocket；只写了部署包上限（免费版和 Starter 版 1 GB）。无法确认 |

以上三个环境的网页文档都没有说静态路径不可用，也没有说可用；**需要在真实环境里部署本验证应用确认**（A-02 的工作）。部署时要看的：(1) 自定义头（尤其 `Cache-Control`、`Content-Encoding: identity`）是否原样到达浏览器；(2) 反向代理是否对 10 MB 响应再压缩或缓冲；(3) 动态注册的带令牌前缀是否可取（同一个 R 进程内，应与本地一致，但多进程部署时一个会话的前缀只在它自己的 R 进程里存在，需确认会话和请求落在同一进程）；(4) 请求超时。

### 不可用时的后备方案

规格第 7.4 节已写：经 R 的处理函数发文件。估计工作量：M（一到两天）——在 `vapp_data_service.R` 里注册一个 HTTP 处理函数，按 `<令牌>/<数据集>/<资源路径>` 取文件并带同样的响应头；保留 manifest 校验后的路径检查；浏览器端的资源网址拼接不变（`dataset` 模块只改前缀）。代价：每个请求占 R 主线程（读 10 MB 约几十毫秒量级，**未测**），多用户并发时互相排队；这正是静态路径设计要避免的（规格 P-S1）。后备实现只在 A-02 确认某个环境不可用时才写。

## 对规格的影响（建议；本任务不改规格）

1. 第 7.2 节第 1 点补：静态路径的响应头要带 `Content-Encoding: identity`（httpuv 默认对静态文件 gzip，10 MB 冷请求 327 ms 对 51 ms）。`.bin.gz` 等已压缩的资源：要么也声明 `identity` 并在浏览器里解压，要么声明 `Content-Encoding: gzip` 由浏览器自动解压（已验证可用）；两种都可，F-22 / W-03 选一种并写进格式文档。
2. 第 7.2 节补两处陷阱，实现必须照做：
   - 注销带令牌前缀时，键是 `"/<前缀>"`（带前导斜杠）；不带斜杠会静默失败，路径仍可取。W-03/V-02 要有测试：注销后请求返回 404。
   - 启动时就给路径加响应头的做法：`onStart` 里 `later::later(f, 0)`，在 `f` 里用 `getShinyOption("server")$setStaticPath(.list = …)`；`onStart` 里直接取是空的。
3. 第 4.7 节的结论再得一次独立证据（Windows、Chrome 158，浏览器侧 `fetch`）：Range 返回完整 200。
4. 没有 `ETag`，只有 `Last-Modified`；规格第 7.2 节写的是 `immutable` 长缓存，不依赖 `ETag`，不受影响。
5. 第 7.4 节"静态路径在这些环境下是否可用，由 S-12 验证"：本地可用；A-02 已补测开源 Shiny Server，两个云平台未测。
