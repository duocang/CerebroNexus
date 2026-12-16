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
| 515–516 | 平台说明和转换指引 | 文档核对留在 VIV-26 |
| 601–607 | 本机范围服务、失败恢复、拒绝无范围服务、预读复用 | viv/remote.e2e.mjs、test-img-remote.R、test-vapp-tile.R、test-vapp-zarr-web.R |
| 701–708 | 上传、路径、预览、对齐、通道设置及导出 | builder/pictures.e2e.mjs、builder/spatial.e2e.mjs、test-eng-assemble-spatial.R、test-bapp-images.R。逐项状态见 issues-builder-spatial.md |
| 801–806 | 读元数据、配方、主机列表、区域和引用 | test-img-tiff.R、test-eng-images.R、test-vapp-tile.R、test-eng-source-spatialdata.R。公开启动器仍待切换 |
| 1103 | Viv 的 OME-TIFF、多文件和三个 Zarr 格式，许可证与来源见 tests/testthat/fixtures/viv/ATTRIBUTION.md | test-img-tiff.R、test-img-tiff-multifile.R、test-img-zarr.R、test-cnx-tiled.R。resume31/fixtures31b.log 联合 1218 条通过，无跳过 |
| 510、513、1111 | OME 多通道、平面 ssDNA 的转换提示、金字塔图打开 | test-img-platform-formats.R，rpf.log 23 项，pfhash.log 4 个 SHA-256 一致。仅格式 |
| 1110、903 | 四套多切片数据只读所选切片，滚动释放合成大图 | viv/sections.e2e.mjs、pages-viv19-spatial.test.ts |
| 807、1101–1102 | 大包、缓存与真实图 | tools/verify/hosting/prime_local.sh、tests/e2e/viv/{xenium-v1,prime}.e2e.mjs，正式入口另见 A-03 |
| 1104–1109 | 真实样本和外部夹具 | datasets.md、test-img-tiff-multifile.R、test-eng-source-spatialdata.R。缺少原始样本和托管的项目未验收 |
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
- 使用本机对象，未验证旧版发布包的完整组成。VIV-1104 的独立检查见 cosmx_lung.py，Lung13 取本机对象的 82,800 个细胞，不能替代旧清单的 82,843 个。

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
