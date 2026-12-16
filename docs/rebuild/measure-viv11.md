# VIV-11: the tile route, what was measured and what was decided

Windows, R 4.6.1, `rebuild/viv-writer-tiles`. **The machine was loaded** (five Builder agents ran at the same time), so the times are for orientation only; the formal measurement is VIV-25. Nothing was downloaded.

## What the tests show (R and TypeScript)

| Acceptance | Evidence |
|---|---|
| The same tile is read the same way by R and TypeScript | `tests/protocol-samples/tile/` holds two small TIFF files, five response bodies (`*.bin`) and `samples.json` (byte counts, MD5 and samples of every chunk), made by `make-tile-samples.R` from the route. `test-vapp-tile.R` asks the route again and gets the same bytes; `srcts/test/tile-samples.test.ts` parses the same files with `parseTileResponse` and `decodeTile` and gets the same chunks, MD5 and samples (tiles, an edge tile, a coarse level, strips with 11 of 16 strips absent). |
| A prefix with a session token answers while the session lives, 404 after | `test-vapp-tile.R` ("with a login ..."): the session's prefix answers 200, a prefix nobody was given and the shared `cnx-data` answer 404, after the end of the session callbacks the prefix answers 404. This goes through `vapp_data_service()$start_session()` with a fake session; the real sign-in flow (shinymanager) was **not** driven. |
| A path or `..` in a request is refused | 9 forms of path (extra segment, trailing slash, `..`, `%2e%2e`, a backslash, wrong fingerprint shape ...) and 12 forms of query (missing, not a number, a second `l`, an unknown key such as `file=/etc/passwd`, more than 64 channels, a channel twice ...) all answer 400; POST answers 405. |
| 404 / 403 / 409 / 502 | out of range level, column, row, channel, z, t, unknown section, picture, fingerprint, ended prefix: 404. A linked file outside `linked_image_dirs` (not told, another folder, a folder with the same beginning): 403; a remote host not in the list (not told, another): 403 and **no request reaches the server** (the server's log is empty). A local file that grew by a byte: 409; deleted: 404. A remote file that grew: 409; a server that was stopped: 502. |
| A server without `Accept-Ranges` gives a clear error | `img_remote_probe()`: "... does not offer byte ranges (no `Accept-Ranges: bytes` in its answer) ..."; a server that does not answer HEAD and ignores ranges is found out by the first-byte request with `maxfilesize`, nothing is downloaded whole; a redirect is refused ("redirects are not followed"). |
| A TIFF on the web is the TIFF on disk | `test-img-remote.R`: description, tile index (`img_tiff_index_parts`) and the bytes of every tile of every directory equal those of the local file; the directory chain took at most 6 requests, all ranges. |
| The app answers over HTTP | `test-vapp-tile.R`, a real app in another R process: a local tile, a remote tile with 2 worker processes (the answer is a promise), 400, 404, 403 for an app that was not told the host; `config.json` takes `remote_image_hosts` and `linked_image_dirs` (default empty) and refuses a host that is not a bare host name. |

## Preliminary: another client's page while one client streams tiles

`CNX_TILE_LATENCY=<file> ... test-vapp-tile.R` (opt-in test). One app (3 worker processes for the web), a picture of 3 channels of 1,024 x 1,024 u16 (4 levels, 256-pixel deflate tiles). Client A asks for the `/` page of the app 60 times, one after the other (R builds that page, so it needs the main thread); then the same while client B (another R process) asks for tiles of 3 channels, 6 at a time, for 40 s.

| Run | Picture | Page, idle | Page, while B streams | Ratio of medians | Tiles B got in 40 s |
|---|---|---|---|---|---|
| 1 (first version, one job per channel) | local | median 450 ms, p95 1,143 | median 475 ms, p95 852 | 1.06 | 1,686 |
| 1 | remote (range server in R) | 455, p95 1,078 | 555, p95 1,316 | 1.22 | 312 |
| 2 (same) | local | 275, p95 391 | 390, p95 501 | 1.42 | 2,742 |
| 2 | remote | 290, p95 501 | 510, p95 1,712 | 1.76 | 306 |
| 3 (one file read per tile, one job per file) | local | 385, p95 550 | 460, p95 640 | 1.19 | 3,678 |
| 3 | remote | 410, p95 1,017 | 420, p95 643 | 1.02 | 672 |

The idle numbers themselves swing by a factor of 1.5 from run to run (the page needs 275 to 450 ms on this loaded machine), so a ratio below about 1.3 is not distinguishable from noise. Read this as: **the +10 % line is not shown to hold for a client that streams local tiles at full speed** (run 3: 92 tiles a second, which is more than a person panning asks for); for remote tiles, run 3 is inside the line and runs 1 and 2 are not. It is not a pass. What was done about it between the runs: a file is opened and checked once for all channels of a tile, and the web is read in one job per file instead of one per channel.

The cost the route puts on the main process, measured in the process itself (200 tiles of 3 channels one after the other, the waiting not counted):

| | before | after the change above |
|---|---|---|
| local tile | 13.0 ms CPU (wall 7.6 ms) | 6.1 ms CPU (wall 2.6 ms) |
| remote tile (3 worker processes, range server on the same machine) | 19.6 ms CPU (wall 34.8 ms) | 13.2 ms CPU (wall 33.3 ms) |

What is left in the 13 ms of a remote tile (mirai, promises, serialising the job) was not taken apart; if the +10 % line matters for remote pictures, that is where to look first, and one request of the browser for several tiles (a longer `c` list is already one request) is the other lever.

## Decisions

- **The route is a handler of the app** (`app$httpHandler`), in front of the page's own handler (`vapp_tile_attach`), because a static path cannot answer a range request. It answers local tiles on the main thread, remote ones as a promise.
- **Hosts are bare host names**, any port (`remote_image_hosts` in `config.json`, `options(cerebro.remote_image_hosts)` as the old versions had it when `config.json` lists none). Redirects are not followed, so a redirect cannot lead to a host nobody listed. `launchCerebro(remote_image_hosts = , linked_image_dirs = )` is **not** changed: the public `launchCerebro` is still the old function until REL-05 renames the new launcher; `vapp_launch()` and `vapp_config_from_paths()` take both arguments.
- **The writer reads its hosts from `options(cerebro.remote_image_hosts)`**, not from a new argument of `cnxWriter()` (a new argument would change `man/cnxWriter.Rd`, which is regenerated with roxygen, not by hand). The engine (VIV-06) can set the option from the recipe's `output.remote_image_hosts`, or the signature can take it when the documentation is regenerated.
- **Pre-reading at the start of a session** reads the first data set's pictures on the web; the Viewer does not tell R which data set is shown (spec 7.1), so the others are read at their first tile. The workers start when the app starts, if a data set has a picture on the web and the app may read some host.
- **A remote picture that changed** (size differs from when it was described) answers 409 until the app restarts; the 300-second memory of sizes is per worker process.
- **Not done**: remote OME-Zarr (the Zarr reader reads local files); a remote multi-file OME-TIFF through the address of its main file (the code resolves the neighbours by address, but no test covers it); a remote picture whose channels are in several files (the grouping by file is written but only tested with one file); the formal measurement (VIV-25); a session-end test through the real sign-in.

## 2026-12-15 追加测量

WSL 本地公开测试应用。CNX_TILE_LATENCY，3 个工作进程，另一客户端持续发出瓦片请求 40 秒，并发 6。远端以本机 HTTP 模拟。这里测量的是应用入口响应，没有测浏览器页面完成绘制的时间。先测空闲再测忙时，未与其他大型作业同时运行。

| 版本 | 图片 | 空闲中位 ms | 忙时中位 ms | 比值 | 瓦片成功 | 瓦片失败 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 原实现 | 本机 | 214.5 | 192.5 | 0.90 | 2958 | 0 |
| 原实现 | 远程 | 149.5 | 212.0 | 1.42 | 996 | 0 |
| 单文件直接返回 | 本机 | 154.5 | 192.0 | 1.24 | 3060 | 0 |
| 单文件直接返回 | 远程 | 156.0 | 206.5 | 1.32 | 1086 | 0 |

单文件请求已经按顺序返回各通道，省去收集多个工作结果的步骤。多文件仍使用原来的重排。两次测量中未修改的本机路径也有显著波动，不能据此认定性能提升。未达到 1.10 目标，VIV-11 仍未通过。原始输出 lat43.log 和 lat43b.log。

### 2026-12-15 · 直接测统计页

旧 test-vapp-tile.R 的 preliminary 用例请求应用根目录，不能替代统计页。lat33.log 本地 1.45、远程 1.30，两种均未达标。新脚本 tests/e2e/viv/statistics-latency.mjs 用两个独立浏览器上下文连接同一 Shiny 进程。第一位用户连续读取本机 TIFF，6 路并发、禁用浏览器取图缓存。第二位用户从 Data info 打开 Marker genes，从点击到表格有行后的下一帧。按空闲、忙、忙、空闲各 30 次，比较每组 60 次的中位数。Windows Chrome 设 CNX_PERF_ANGLE=d3d11，RTX 4060。

| 版本 | 空闲 ms | 忙 ms | 比值 |
| --- | ---: | ---: | ---: |
| 修改前 | 33.15 | 37.60 | 1.134 |
| 修改后 4 | 36.70 | 36.05 | 0.982 |
| 修改后 5 | 38.00 | 34.25 | 0.901 |
| 修改后 6 | 38.85 | 34.40 | 0.885 |

前三轮使用旧闭包写法，规则检查指出四处不允许的赋值，改为独立环境后重测为表中 4 至 6。服务在范围检查后保留单文件内置 TIFF 的压缩响应，最多 64 条、16 MiB，命中仍检查文件是否存在及大小。链接、多文件、远程和 Zarr 不进缓存。18 个断言验证顺序、淘汰、超限与文件改变。统计页在此场景通过 1.10 初测，运行期间还有其他回归和数据装配，不作加速结论。未证明远程和冷读满足预算。

### 2026-12-16 · Remote OME-Zarr

Store URLs ending in .zarr (optionally with a trailing slash) use the existing host list and range reader. The writer reads metadata only. The tile worker decodes individual chunks, retaining channel order and sparse fill values. This implementation requires HTTP byte ranges and limits each remote store member to 64 MiB. Signed query strings and stores without a .zarr suffix have not been tested.

WSL zweb2.log covers v2 synchronously and v3 with a background worker against a local range server. For two levels and reversed channel order the bytes equal the existing local reader. The five selected suites passed 995 assertions and rebuild checks passed. This does not certify external hosting, end-to-end retry or authenticated session expiry.

### 2026-12-16 · 服务验收复核

本项以服务层为边界。WSL resume31/t11.log 重跑协议样本、范围服务、远程读取、工作进程、Zarr 与近期响应缓存，R 所选用例无失败。tile-samples 与 store-tile 共 167/167。前述服务层模拟会话已覆盖关闭后 404。初测按两位实际用户分别打开切片和统计表的场景，三轮均在 1.10 内。根路径压力数据仍保留。真实登录全流程归 VP-05f，正式预算归 VIV-25。

新入口 vapp_launch 已接入 remote_image_hosts 和 linked_image_dirs。公开入口按 REL-03、REL-05 顺序切换，不提前改旧启动器。远程存储按 6809937e8 实现，初始数据集预读和多文件 TIFF 的 300 秒文件状态缓存见上。Zarr 独立分块按需读取。
