# 大显微图功能验收

编号对应 [VIV-C 契约](contracts.md) 和 [功能清单](features/images-viv.md)。
表中列出测试入口及边界。R 文件在 `tests/testthat`，浏览器用例在
`tests/e2e`，前端单元测试在 `srcts/test`。样本来源见 [datasets.md](datasets.md)。
本表不含性能结论。

| VIV 编号 | 操作与观察 | 证据入口 |
|---|---|---|
| 001–008、013、016–018 | 逐层解码、通道顺序、条带及压缩、RGB、金字塔和拒绝原因 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| 009–012 | 目录中同一组文件只计一次，主文件指向伴随文件，缺失时定位文件 | test-img-tiff-multifile.R、test-eng-images.R |
| 014–015 | 本地与网络 Zarr，块顺序、版本和压缩 | test-img-zarr.R、test-vapp-zarr-web.R |
| 101–109 | 调色、开关、窗口和色图，核对画面及请求数 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| 110–114 | 读数、比例尺、预设、保存并还原 | pages-channelstats.test.ts、pages-channels-state.test.ts、state-imageviews.test.ts、test-cnx-tiled-writer.R |
| 201–203 | 选择 Z/T 后返回，检查请求和缓存 | pages-tilesource-plane.test.ts、viv/tile-render.e2e.mjs、test-vapp-tile.R |
| 204–205 | 概览、拖动分隔线、左右独立通道 | viv/remote.e2e.mjs、derive-overview.test.ts、derive-split.test.ts、viv/tile-render.e2e.mjs |
| 301–309 | 物理尺度、矩阵方向、剪切和朝向 | test-eng-spatial-place.R、test-eng-images.R、test-eng-platform-images.R、derive-orient.test.ts、builder/alignment.e2e.mjs |
| 310–312 | 按区域和来源定位图片 | test-eng-platform-images.R、test-cnx-tiled-writer.R |
| 401–406 | 多片轮廓、顶点、缩放和切换 | test-cnx-spatial-extra.R、derive-outlines.test.ts、pages-outlines.test.ts、linked/parity.e2e.mjs |
| 501–505、511 | 区域筛选、标签质心、共享坐标和不读入大图像素 | test-eng-spatialdata-mask.R、test-eng-source-spatialdata.R |
| 506–510、512–514 | 厂商文件、各视野位置和金字塔排列 | test-eng-platform-images.R、test-img-tiff.R、test-img-tiff-multifile.R、tools/reference/platform_registration.R。厂商实测与构造样本的区别见数据清单 |
| 515–516 | 平台说明和转换指引 | test-img-guide.R 核对空间指南里的命令与错误提示一致，真实文件和仅格式逐项区分。test-img-tiff.R 对单层图触发提示。见 finish17/guide2.log |
| 601–607 | 本机范围服务、失败恢复、拒绝无范围服务、预读复用 | viv/remote.e2e.mjs、test-img-remote.R、test-vapp-tile.R、test-vapp-zarr-web.R |
| 701–708 | 上传、路径、预览、对齐、通道设置及导出 | builder/pictures.e2e.mjs、builder/spatial.e2e.mjs、test-eng-assemble-spatial.R、test-bapp-images.R。逐项状态见 issues-builder-spatial.md |
| 801–806 | 读元数据、配方、主机列表、区域和引用 | test-img-tiff.R、test-eng-images.R、test-vapp-tile.R、test-eng-source-spatialdata.R。公开启动器仍待切换 |
| 1103 | Viv 的 OME-TIFF、多文件和三个 Zarr 格式，许可证与来源见 tests/testthat/fixtures/viv/ATTRIBUTION.md | test-img-tiff.R、test-img-tiff-multifile.R、test-img-zarr.R、test-cnx-tiled.R。resume31/fixtures31b.log 联合 1218 条通过，无跳过 |
| 510、513、1111 | OME 多通道、平面 ssDNA 的转换提示、金字塔图打开 | test-img-platform-formats.R，rpf.log 23 项，pfhash.log 4 个 SHA-256 一致。仅格式 |
| 1110、903 | 四套多切片数据只读所选切片，滚动释放合成大图 | viv/sections.e2e.mjs、pages-viv19-spatial.test.ts |
| 807、1101–1102 | 大包、缓存与真实图 | tools/verify/hosting/prime_local.sh、tests/e2e/viv/{xenium-v1,prime}.e2e.mjs，正式入口另见 A-03 |
| 1104 | Lung13 原始表、20 个视野和现有导出 | tools/reference/cosmx_source.py、tools/reference/cosmx_lung.py、tools/reference/cosmx_lung.R |
| 016、1106 | 构造样本全部图块和真实 LuCa 抽样比对 | test-img-platform-formats.R、viv_luca.R、viv_luca.py，见下方原件复核 |
| 1105、1107–1109 | 真实样本和外部夹具 | datasets.md、test-img-tiff-multifile.R、test-eng-source-spatialdata.R。肾图和 SpatialData 见原件复核，1107、1108 待原件 |
| 901–905 | 网格、联动切片、背景选择和编辑 | spatial/spatial.e2e.mjs、linked/linked.e2e.mjs、viv/remote.e2e.mjs、pages-image-views.test.ts |
| 906–908 | Canvas 2D 后备、PNG、切换时取消请求 | spatial/tiled.e2e.mjs、viv/tile-render.e2e.mjs |
| 1001–1011 | 文件和编码错误、伴随文件、尺寸 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| 1012–1020 | 预设、Zarr、网络、描述符和加载错误 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| 1021 | 六个旧缺陷及一次变异检查 | [旧测试索引](viv-legacy-tests.md) |

## 复核记录

- 在 srcts 下执行 `npm run e2e:viv13`。46 项通过，0 跳过，0 待办。
  跨区域跳转的缓存回归已改为强制断言。
- `npm run e2e:viv18` 在 1200×800、设备倍率 1 的浏览器中模拟故障，
  分别恢复三个 Spatial 数据集和 Linked views 的远程 Zarr。
  对同一画布截图，确认改色和隐藏通道各自造成变化，两次操作合计没有新瓦片请求。
  逐像素正确性单独由渲染套件和屏幕对 PNG 的测试验证。
- `npm run e2e:spatial` 15 项、`npm run e2e:linked` 22 项通过。
- R 组合测试 1605 项断言通过，0 错误。另有一项 CNX_TILE_LATENCY 属于性能验收，未启用。

- VIV-1110 与 903，sec1110b.log 记录点击切片后 MS 多请求 003、CosMx 多请求 005。列表换行触发鼠标经过事件，悬停预览随即读取切片。改为鼠标移动或键盘聚焦触发。sec1110e.log 四套数据全部通过，单独悬停时缩略图正常。gridflow.log 空间、远程服务、WebGL2 与 Canvas 2D 画面、PNG 等 24 项全过，gridall.log 前端 1824 项、类型、样式、产物核对全过。

- VIV-201 至 205，resume31/drag31b.log。单文件远程输入改为两个深度、两个时间点、两个通道的 40 × 30 图像。首次切换 Z 或 T 收到图块并改变画面，切回后绘图区截图逐字节相同，没有再次请求。实际按住分隔线并向右移动 24 个 CSS 像素，检查线跟随且请求数不变。另有 Overview 开关及三种远程输入断开后重试。

### 2026-12-16 集成复核

在 20261216_1919_FP10 镜像中复测 9f3f3ad81 对应代码。记录在本机 Projects/catch/rebuild/next31。

| 命令 | 通过 | 记录 |
| --- | --- | --- |
| npm run e2e:viv18 | 1/1 | viv.log，三种远程来源中断后恢复 |
| npm run e2e:viv13 | 46/46 | viv.log，含两种绘图后端的三面板对照 |
| npm run e2e:spatial | 15/15 | spatial.log，截图在 spatial-shots |
| npm run e2e:canvas2d | 8/8 | canvas.log，七组对照见 compare.html |

viv.log 还保留首轮 Spatial 的下载跨盘复制 EPERM。改用 Linux 临时盘保存并在测试结束后复制回 Windows，原断言不变。VIV-19 的 818 × 552 TIFF 在两种后端各自与导出 PNG 比较，均为零差异像素。不同后端相互比较时，空间底图与轮廓两种画面均有 0.12% 的像素不同。此次检查未补充缺失的外部样本，也未测量发布预算。

### VIV-1102 · 本机 Prime 5K 的坐标复核

用 7958e690b 的 tools/reference/xenium_focus.R 读取四个焦平面及厂商 outs.zip 的分割表。仅在临时对象补入轮廓，不改源文件。独立运行 `python3 tools/reference/prime_geometry.py prime.cnx outs.zip`。以细胞 ID 关联厂商 CSV 和 CNX，按格式转换到单精度并翻转纵坐标，逐点比较。允许闭环换起点、反向或省去重复的最后一点，仍要求相邻顶点顺序一致。检查图像像素到数据坐标的比例和方向。

- 63,162 个中心和 63,162 个轮廓全数相符，共 1,577,979 个导出顶点。34154 × 23912，四通道，八层，完整校验通过。
- prime.e2e.mjs 放大后出现 1,441 个轮廓和 36,001 个顶点，关掉再打开恢复原数。记录在 Projects/catch/rebuild/next31 的 xsource.log、prime_coords2.log、primefinal.log 和 prime-real.png。
- VIV-1104，运行 `python3 tools/reference/cosmx_source.py Lung13_SMI_Flat_data.tar.gz cosmx.cnx`。厂商表的 82,843 个细胞逐一核对局部坐标、视野原点和全局坐标。CellComposite 的 20 张 JPEG 均为 5472×3648。现成 Seurat 对象与已有 CNX 的 Lung13 编号排序后完全一致，均为 82,800 个。两者比厂商表少相同的 43 个，原因未查明。导出后位置与厂商坐标最大相差 0.001303 像素以内。原始编号差集和图片尺寸检查见 finish17/lungraw2.log 和 lungids.log。

### VIV-23 · Prime 5K 通道与联动布局

- VIV-101 至 114、204 至 205、1102 的补充复核。prime.e2e.mjs 使用厂商 Prime 5K 焦面实物。Spatial 放大六次，在四个通道打开后逐个改色、隐藏和恢复。每次改色、隐藏均改变画面，恢复后画布中心 200 × 200 的组织区域与起始 PNG 逐字节相同，四组操作合计没有新增图块请求。只比较固定区域，避免把浮动控件状态算进图像。未测真显卡预算。
- Linked views 改变首通道颜色，打开分隔线并交替设置右侧四通道。通过页面下载 JSON，在独立浏览器上下文读回。验证颜色、右侧四个开关、分隔线、提示可关闭及无页面报错。初次读回后成功提示拦住通道开关，见 primecycleB.log。现将提示移入状态栏，显式提供可用键盘操作的关闭按钮。primeD.log 两项通过。
- link31C.log 的一项失败是 Playwright 将下载从 Linux 复制到 Windows 时出现 EPERM。link31D.log 使用 Linux 临时盘，联动 22 项全部通过。随后将 PNG 验证改成直接读取浏览器下载的字节，校验文件头、尺寸和结束标记，再写目标目录。exportShots.log 的联动与空间子集共 17 项通过，跨盘生成联动图 249 × 249 和空间图 918 × 510。两轮有重复项。记录目录为 Projects/catch/rebuild/next31。

c014c7415 复核。linkallD.log 为 npm run all，118 份文件、1825 项通过，类型、样式和安装产物一致。primeD.log 同时记录重构规则无违规。statsLatest.log 的 33 组统计页浏览器回归共 69 项通过，无跳过。测试环境为 WSL，结果只用于功能回归。


### VIV-105、301、302、807、1101 · Xenium 小鼠脑

脚本 tools/reference/xenium_v1.R 核对原件 MD5、像素大小、四角和中心，完整校验通过。PNG 和 TIFF 一致向下读行，原先 PNG 在坐标转换后又翻转一次，已修正。独立图像比对见 datasets.md。

在 tests/e2e/viv/xenium-v1.e2e.mjs 核对初始 PNG 无瓦片传输，换全图、放大、调色、切换焦面、切回 PNG 时保留视野。改色后固定区域像素变化，瓦片响应数不变。最粗层 11 个焦面的非零样本用 tifffile 和 NumPy quantile（nearest，0.0005 和 0.9995）独立计算，浏览器默认及两端的 Auto 数值均匹配。日志 next31/vreg.log、vsmall2.log、vquant.log、vplane.log。


### VIV-704 至 706 · Builder 补测

| 编号 | 操作与断言 | 证据及范围 |
| --- | --- | --- |
| 704 | 通过系统目录选择器分别添加 Viv 多文件 TIFF 和 OME-Zarr；导出清单核对波段数与来源格式。单独添加再删除远程地址与授权域名。 | tests/e2e/builder/microscopy.e2e.mjs、test-bapp-images.R。域名仅用 example.invalid，远程读取另见范围请求测试。 |
| 705 | 预览切换通道和焦面不会自动写入配方。设置通道名、颜色、亮度窗口与 magma 色图，检查实际构建的清单。保存翻转后检查矩阵。 | microscopy.e2e.mjs、builder-orientation.test.ts。手动翻转和自动判断共用预览状态。 |
| 706 | 选择区域，导入三行 CSV，检查范围、区域名与坐标矩阵。输入奇异矩阵时禁用提交。 | microscopy.e2e.mjs、builder-registration.test.ts。Xenium 和 MERSCOPE 用已知结果的换算测试；没有下载人肺切片。 |

mx1.log 使用安装后的包完成上述本机构建和打开。Builder 的图片地址不能携带查询参数，写入配方前要在应用里明确许可站点。没有将软件的站点设置当作本项目下载外部样本的许可。

## VIV-25 · 2026-12-17 性能核对

Windows Chrome 159.0.8154.59、RTX 4060、D3D11，1540 × 960，WSL 的 R 4.6.1 服务。同期全量测试，有负载。旧值和重复次数见 [VIV-24](measure-viv-baseline.md)。所有本轮原始文件在 catch/rebuild/finish17，未运行论文基准。

| 操作 | 新版两次，时间为 ms | 判定和处理 |
|---|---|---|
| Prime 首次检测到图像绘制 | 1651.1 / 1893.6 | 旧版从点击 Spatial 起 12769.2 / 13157，新版从导航起算。计时起点不同，不计算提速倍数 |
| 选择 V1 Morphology 到首次纹理上传 | 272.7 / 463.2 | 旧页面打开 1577.9 / 1665，切换与启动分别列出 |
| 五次缩放与 90 步平移 | 60.38 / 61.72 帧每秒 | 超过 30。与旧版单面板 59.94 / 57.51 相当 |
| 停止后至最后一次画面变化 | 0 / 0 | 最后一次绘制发生在输入结束之前；另等至少 2 s 并检查安静窗口 |
| 改色、范围、色带 | 7.9、10.8、10.2 / 9.4、9.6、9.9 | 6/6 均一帧，0 新请求，0 原图上传。调色表单独处理，不属于图块 |
| 关、开已加载通道 | 6.2、6.6 / 9.1、7.4 | 4/4 均一帧，0 新请求，0 原图上传 |
| 首次启用第二通道 | 211.6 / 226.7 | 15 到 20 张纹理。比旧版 189.6 / 188.2 多 22.0 / 38.5，低于 50。此处用原图、20 个定位点隔离通道成本，旧版为 3 次请求 |
| 真实 V1 前三次切 Z | 102.2、134.1、194.6 / 121.7、176.3、152.4 | 两轮中位 134.1 / 152.4，旧版 143 / 155。个别时刻的波动保留 |
| 合成图切 T | 28.6、90.0、15.0 / 14.3、13.6、13.9 | 旧版中位 64 / 42.9，小图仅作切换验证 |
| Prime 带轮廓 | 同上首绘和缩放，放大后可见 3106 个多边形 | 旧 Linked 双面板 78 / 94 fps，高于新版单面板；场景不同，不能签署 5% 相对预算，保留同布局复测 |
| HTTP 范围请求 V1 首次上传 | 2954.2 / 2730.6 | 旧 2726.5 / 11719.8。首轮超标，第二轮未超。心跳最大间隔 2.65 s，含启动。回环不能代表真实公网 Vanderbilt，按 VIV-20 未下载。公网 V1 复测见下，保留空闲复测 |
| 另一会话统计表响应 | 空闲中位 159.10，读图中位 158.75 | 两组各 24 次；平均 162.46 / 167.27，增幅 2.96%，未触发决定 27 的 10% 条件 |
| 单图纹理 | 两次采样峰值均 58720256 字节 | 56 MiB，小于 256 MiB，仅代表本次视野 |

### 真实文件写入

copy-new.R 在全新临时目录用 cnxWriter 放入一张真实图，输出完整 build.json。时间来自 images 项，峰值取 /proc/self/status 的 VmHWM，磁盘为 du -sB1，含清单和 20 个测试点。同卷缓存重用时复制及哈希均可能是 0，故重新写入。未重导出交付 App。

| 输入 | 文件字节 | 拷贝 s | MD5 s | 进程峰值 KiB | 目录磁盘字节 |
|---|---:|---|---|---|---|
| Prime 四文件 | 1940621964 | 1.900 / 3.991 | 2.581 / 2.686 | 162992 / 162996 | 1940742144 / 1940742144 |
| V1 | 2136455319 | 4.491 / 4.538 | 2.906 / 2.937 | 156912 / 156560 | 2136596480 / 2136600576 |

### 复测

tools/perf/viv/serve-current.R 从仓库根运行，参数为端口后跟数据集文件夹。浏览器脚本用 node 运行，参数为含 playwright-core 的 package.json 和以 / 结尾的回环服务地址。各脚本名对应同名 log。current-stack.mjs 修改为 DOM 就绪即观察首传，采用 stack2.log，原 current-stack.log 额外等待了网络空闲，不用作首传值。

- current.mjs、current-z.mjs、contention.mjs 分别使用同一配置中的 a (prime.cnx)、b (xenium-mouse-brain.cnx)、c (tests/protocol-samples/tiny.cnx)。统计页切换 Marker genes 的 Show all，等 2 行和 12 行互换，预热 4 次，然后空闲、读图、读图、空闲各 12 次。独立页面依次请求自己视野内的原瓦片，间隔 30 ms，合计完成 46 次。
- hidden.mjs 的 a 用四文件主图，channels 选择 DAPI、18S、alphaSMA/Vimentin。current-stack.mjs 的 a 用 ranges.py 的 V1 地址，设置 CNX_TEST_LOOPBACK=1，b 用 serve-stack.R 的合成时间图。两种测试夹具均用 20 点，范围 0–10000。第二个数据集的输出字段 z 表示时间点。切换完成取最后上传时刻并等待至少 600 ms 验证无新增。

### VIV-25 · 同布局轮廓复测

current-linked.mjs 使用相同 Prime 数据及 1540 × 960 窗口，左 UMAP、右 fov。放大 5 次，Shift 拖动 90 步。current-linked.log 两个独立会话首绘 1701.6 / 1813.5 ms，画面变化 56.86 / 58.93 帧每秒，均可见 3202 个多边形，采样纹理峰值均为 56 MiB。旧版双面板 2752.8 / 4111.3 ms，77.96 / 94.05 帧每秒。新版两次均超过 30 帧，但未满足相对旧版 95% 的目标。保留回归，不关闭轮廓。profile.log 另一次 CPU 采样中，轮廓边索引构造 37 个样本，bufferData 32 个，视野筛选 23 个。REL-02 须核对两版相同屏幕刷新条件下的相机移动与轮廓缓冲区成本。窗口首次绘制的起点差异同上。

### 轮廓边线复用试验（独立试验提交 292b3e7bd）

独立分支 rebuild/VIV-25-outline-work，合并亮色边线供白色底边使用。47 个轮廓测试通过。用 current-linked.mjs 在同一台 RTX 4060 上按新、原、原、新顺序，各起两次独立 Chrome。compare0、3.log 的试验版 57.53、51.28、54.73、48.83 fps，compare1、2.log 的原版 59.91、52.81、51.25、55.17 fps。每轮同为 3202 个多边形。中位数分别为 53.00、53.99 fps，未改善端到端帧率，不合入。

### VIV-25 · 同一张 V1 在真实站点

仅使用已授权的 10x V1 小鼠脑原图（地址见 datasets.md）。服务器返回 HTTP 206，0–15 共 16 字节，总长 2,136,455,319。使用与回环测试相同的服务和数据，主机名单仅含 cf.10xgenomics.com。旧版用 planes.mjs，新版用 current-stack.mjs --z-only。按旧、新、新、旧顺序，每次新开 Chrome。原始输出为 finish17/web0.log 至 web3.log，服务为 publicold.log、publicnew.log。

| 毫秒 | 第一次 | 第二次 |
|---|---:|---:|
| 旧版从导航到绘制 | 7290.6 | 14516.2 |
| 旧版从点击 Spatial 到绘制 | 5629.0 | 13408.3 |
| 新版从导航到第一次上传 | 6638.4 | 3357.8 |
| 旧版连续三次 Z | 878.9 / 1828.7 / 1557.5 | 1264.8 / 1133.9 / 3405.1 |
| 新版连续三次 Z | 298.5 / 264.2 / 270.0 | 282.3 / 764.8 / 541.5 |

新版两轮均为硬件 WebGL2、20 次纹理上传，心跳日志最大间隔 1.65 秒（含启动和一次额外诊断页面）。从导航算两轮均未超过旧版的 105%。首次上传和实际绘制存在时间差，网络和缓存有波动，不能推出稳定提速。Vanderbilt 肾图是 VIV-1105 的独立样本，此次未读取。

### VIV-25 · 拖动调度试验

独立提交 37abd7817 将 Linked 拖动合并到动画帧。类型检查和 63 个单元测试通过。按试验、原版、原版、试验顺序，缩放加拖动分别为 60.23、54.22、55.85、50.34 fps。停稳后重复拖动 180 步，四次均画出 180 帧，分别为 67.31、62.55、49.23、68.17 fps。首次操作没有稳定改善，不合入。详见 finish17/drag0.log 至 drag3.log，额外拖动会改变最后绘制时间，该组 tail 不用于计算停下后补图时间。

独立提交 26e9a07ac 仅刷新移动中的切片，跳过旁边未变的投影。类型检查和 64 个单元测试通过。同样的顺序，缩放加拖动分别为 53.96、61.61、56.72、58.26 fps，停稳后拖动为 61.47、71.47、71.78、64.52 fps（cam0.log 至 cam3.log）。两次试验都慢于对应的原版，不合入。保留完整重绘和原有轮廓，不降低显示精度。相对预算仍未达到，发布核对仍需解决这项差距。

### 决定 27 · 持续六路请求触发改判

finish17/latency.txt 的应用首页请求在本地图块下由 285 到 304 ms，回环远程图块下由 249.5 到 331.5 ms。为避免将首页结果当成统计页，用 contention.mjs 增加 --six 复核。每个条件重复三个 Chrome 会话，每轮空闲、读图、读图、空闲各 12 次切换 Marker genes，六路同时取视野内的图块，禁用浏览器缓存、不加等待。每组 72 个响应合并计算中位数。与普通操作单路的结果分开。

| 条件 | 空闲 ms | 忙碌 ms | 完成图块 | 原始日志 |
|---|---:|---:|---:|---|
| 本机 Prime | 183.35 | 297.85 | 834 | direct0 至 direct2 |
| 本机范围服务 V1 | 175.55 | 233.75 | 230 | stress0 至 stress2 |
| V1 仅共享同时等待的同一请求（试验 05e5de219） | 194.30 | 251.50 | 241 | joined0 至 joined2 |

本机和远程分别增加 62.4% 和 33.2%，均超过 10%。试验仍增加 29.4%，未合入。采用决定 27 的改判方案，应用构建时将已复制进数据集的图像切成静态文件。远程和外部链接缺少整图复制授权，仍需按需获取，单独记录差距。压力测试与全仓 R 测试并行。

### 静态文件复核

在既有 Prime 副本上使用与正式发布相同的 eng_app_dataset，未做交付导出。staapp1.log 记录 11.998 秒，生成 4,396 个独立图块和一份索引，额外占用 1,950,412,800 字节（索引增加指纹前）。浏览器请求路径实测为 cnx-data/cnx-tiles-v1/指纹/000/000/7-0-0/0-0-3.bin。三会话各 24 次空闲、24 次忙碌。每项汇总 72 个响应，中位毫秒。

| 参数 | 原路由空闲 / 忙碌 | 静态空闲 / 忙碌 | 静态增幅 | 静态请求完成数 |
|---|---:|---:|---:|---:|
| --six，六路无间隔 | 183.35 / 297.85 | 177.75 / 212.10 | 19.3% | 2743 |
| --paced，六路每路至多每 150 ms 一次 | 246.20 / 385.25 | 227.55 / 230.40 | 1.3% | 720 |

原始文件 direct、steady、control、paced 各 0 至 2。不限速仍超出 10%，不能按限速结果签署。实际用户不施加此速率限制。并发回归同时运行，单次绝对时长有波动。static-current.log 的单面板 53.20 / 51.66 fps，static-current-linked.log 双面板 42.52 / 43.34 fps；五次通道改变均无新请求或原图上传。两种面板均过 30 fps，相对轮廓目标仍有差距。静态文件和动态服务只改变传输，未降低绘制精度。

staticr.log 覆盖打包、托管、数据服务和应用 320 条，authcache.log 单独核对指纹变化、两个登录前缀和会话退出 84 条；stat4.log 覆盖本地 TIFF、链接不复制、Zarr 解码 25 条。首版把图片分块放在 CNX 内导致完整校验失败，现放在同级目录，原 CNX 保持不变。

## 2026-12-17 原件与浏览器复核

原件位置见 datasets.md。日志路径相对 catch/rebuild/finish17。复测时设置 CNX_SD_ROOT 为解压根目录，从仓库根执行 tools/reference 下的 R 脚本。Python 脚本以该解压根目录为当前目录，需 numpy、zarr、tifffile 和 imagecodecs。

- VIV-016、509、1106。先运行 viv_luca.py，再运行 viv_luca.R。LuCa 原图的 5 个波段各 24,960 × 34,560，独立转换全分辨率逐像素一致（fullpix.log）。项目读取代码在每个波段取 5 个位置，左上、右下与内部共 25 块，有效区域逐像素一致（lucompare2.log）。首次测试误把条带末级算入 QPTIFF，核对 33 页目录后按 VIV-016 排除，仅用 5 个分块层。OME 对照图有 6 层，只比较全分辨率。
- VIV-501、502、504、505、511、805、1109。viv_spatialdata.R 从真实存储读出首块。Visium HD cell_segmentations 为 84,031 个细胞，hires 与 lowres 范围从零起到 21318 × 19513.08 和 21318 × 19505.97，高度差不到一个低分辨率像素。MERFISH 2,389、MIBI-TOF 3,309（三个视野）、鼠肝 3,375（6432 × 6432）、SpaceM 14,425 行。见 verified17.log。
- VIV-503。viv_dapi.py 用图像元数据独立映射 R 读出的质心。B2 和 H3 分别筛出 700、883 个细胞。以质心外接矩形内全部像素均值为均匀随机期望，原位 DAPI 为背景 8.95、9.81 倍。向右移 20 像素后为 20.29、50.89，背景 22.20、20.86。H3 其余三个方向也高于背景（shifts.log），只确认明显下降，不签署两区都回到背景。
- VIV-601、1105。srcts 下执行 node --test ../tests/e2e/viv/kidney.network.mjs，显式联网，不加入离线套件。viv_kidney.R 读取四个中心图块，分别 347258、327652、299520、278355 字节。浏览器成功加载，首个图块响应 68965 字节。见 kidnet.log 和 staticshots/kidney.png。使用合成坐标，仅验证远程底图。未以首次响应推算并发预算。
- VIV-807、1101、1102。见 verify-hosting.md 的两套本机归档验证。

补充独立核对见 maskref.log。viv_dapi.py 使用 SciPy 最近邻核对原始分割掩码质心，每个细胞对应一个不同的掩码，B2 的 700 个和 H3 的 883 个全部匹配，最大坐标偏差分别为 7.72e-12 和 7.08e-11。因此没有为降低 H3 平移后的亮度而调整坐标。

### VIV-604 六路并发复测（2026-12-17）

固定 WSL 回环服务和 V1 原图，Windows Chrome D3D11 运行 tools/perf/viv/contention.mjs --six。每版三个新浏览器，空闲、读图、读图、空闲各 12 次切换 Marker genes，取 72 个空闲值和 72 个并发值的中位数。没有客户端限速。

| 版本 | 空闲 ms | 并发 ms | 增幅 | 成功读块总数 |
|---|---:|---:|---:|---:|
| 原版 abold | 154.85 | 187.35 | 21.0% | 268 |
| 解析后复用 abnew | 140.65 | 163.35 | 16.1% | 1014 |
| 完整请求复用 abfast | 140.20 | 163.35 | 16.5% | 1008 |

两种复用结果相近，保留独立缓存实现以隔离本地文件校验。仍超 10%，没有按吞吐增加判为达标。finish17 下每组 0–2.log。webtest.log 记录规则检查、远程中断恢复与 Vanderbilt 浏览器 2/2，R 测试跳过另行启用的首页压力计时。

### VIV-306、508、1108 人肺实测（2026-12-17）

发现按文件名自动配准时多拼了一次 image，导致找不到实际的 _he_imagealignment.csv。修复后，test-eng-platform-images.R 验证矩阵方向和不同样本不串用。在仓库根执行 Rscript tools/reference/viv_human_lung.R 原件目录 新建的测试.cnx。11,580 × 45,087 的六层 H&E，配准用 0.2125 µm 换算。162,254 个中心回算最大误差 5.92e-12 µm 以内。161,331 个落在图内，923 个在原图外，保留原始位置。full 校验通过。

在原件目录执行 viv_human_lung.py，用独立 tifffile 读取倒数第二层，在左右各平移 64 像素后仍在图内的 159,620 个中心上测量 255 减绿色分量的均值。原位 182.18，左移 131.23，右移 130.83。CNX_LUNG 指向测试目录，node --test tests/e2e/viv/human-lung.real.mjs 打开 Spatial，读到两块并显示。见 finish17/lung2.log、lungref.log、lungui2.log、staticshots/human-lung.png。

### VIV-307、309、1107 原厂 VPT 数据（2026-12-17）

Rscript tools/reference/viv_vizgen.R 原件目录 新建的测试.cnx。整目录或单张 mosaic 图片均能发现上一层目录的变换文件，同目录优先。测试覆盖剪切矩阵的四个角。原厂 997 个中心全在图内，逆变换最大误差 5.69e-14 µm 以内，三通道 full 校验通过。原件目录下运行 viv_vizgen.py，保留左右 100 像素有余量的 967 个中心，向右移动 0、5、10、20、40、60、100 像素后，DAPI 均值为 21755.72、21748.95、21585.99、20821.04、17885.71、14956.14、13826.99。设置 CNX_MERSCOPE 后运行 tests/e2e/viv/human-lung.real.mjs，真实图与细胞同屏。见 finish17/vztest.log、vzui.log、staticshots/vizgen.png。

### VIV-1105 Vanderbilt 公网压力测试（2026-12-17）

从 WSL 镜像运行 bash tools/perf/viv/serve-kidney.sh 39919，再从 Windows 运行三次 node tools/perf/viv/contention.mjs 指向playwright-core的package.json http://127.0.0.1:39919/ --six。在与回环测试相同的 Chrome D3D11 和 Marker genes 操作下，72 次空闲切换中位 139.60 ms，72 次并发切换 179.00 ms，增幅 28.2%，超出 10%。浏览器共收完 625 个响应，含服务端重复命中，不能当作公网取数次数。日志 finish17/kidserve08.log 和 kidload0 至 2.log。部分时段同时运行规则检查。数据集仅使用真实远程图及合成坐标，未把图像复制到应用目录。

### VIV-503 平移后落点复核（2026-12-17）

从包含 spacem_helanih3t3 和导出坐标表的目录运行 python tools/reference/viv_dapi.py（脚本用绝对路径）。将亮度采样位置经图像和分割各自的坐标变换映射回分割编号，不过滤任何平移点。原位 B2 的 700 个和 H3 的 883 个中心均命中自己的细胞。向右移动 20 个原图像素后，B2 的 196、137、367 个点分别落在原细胞、其他细胞和空白处。H3 对应为 24、493、366 个，平均亮度分别是 19.00、81.77、11.39。H3 总均值 50.89 主要来自落进相邻细胞的采样点。该数值仍高于随机位置期望 20.86，保留原始差异。复验日志 finish17/maskcheck.log。
