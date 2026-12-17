# 显微图与空间可视化逐项核对

对应 [133 条原始要求](features/images-viv.md)。沿用 [功能验收记录](measure-viv.md) 中的测试结果，通过指所列用例在对应记录中通过，未逐项重跑全部历史用例。表中列出后续任务的行仍未通过。性能单列在 REL-02，功能测试通过不代表性能达标。
测试路径相对 tests/testthat、tests/e2e、srcts/test 或 tools/reference，新增日志位于 catch/rebuild/finish17。

| 编号 | 功能 | 结果或待办 | 证据 |
|---|---|---|---|
| VIV-001 | 金字塔 OME-TIFF 作瓦片背景 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-002 | 读 TIFF 结构 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-003 | 样本类型 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-004 | 压缩 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-005 | JPEG 2000 解码 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-006 | LZW 和 PackBits 的瓦片也在 Web Worker 里解码，不占主线程 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-007 | 条带存储的 TIFF | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-008 | 没有缩小副本的大图被拒绝 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-009 | 文件夹里每个通道一个 TIFF | 通过 | test-img-tiff-multifile.R、test-eng-images.R |
| VIV-010 | 多文件 OME-TIFF | 通过 | test-img-tiff-multifile.R、test-eng-images.R |
| VIV-011 | 多个文件做一张图的约束与存放 | 通过 | test-img-tiff-multifile.R、test-eng-images.R |
| VIV-012 | 文件被改名（OME-XML 里仍写旧名）时当作单个文件读；一个 OME-TIFF 里三个没有名字的 8 位平面（写入端把 RGB 拆开… | 通过 | test-img-tiff-multifile.R、test-eng-images.R |
| VIV-013 | 没有 OME-XML 的普通金字塔 TIFF 也能读 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-014 | OME-Zarr（OME-NGFF 0.1 至 0.5） | 通过 | test-img-zarr.R、test-vapp-zarr-web.R |
| VIV-015 | Zarr 的块压缩 | 通过 | test-img-zarr.R、test-vapp-zarr-web.R |
| VIV-016 | Akoya QPTIFF | 通过 | viv_luca.py、viv_luca.R、lucompare2.log、fullpix.log |
| VIV-017 | RGB 图（H&E、8 位 RGB）作为一张彩色图 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-018 | 读图的结构只走目录和 OME-XML，不读像素 | 通过 | test-img-tiff.R、tile-samples.test.ts、viv/tile-render-r.e2e.mjs |
| VIV-101 | 多通道叠加显示 | 通过 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| VIV-102 | 通道面板 | 通过 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| VIV-103 | 颜色选择 | 通过 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| VIV-104 | 对比度窗口 | 通过 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| VIV-105 | 自动对比度同 Viv | 通过 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| VIV-106 | 直方图 | 通过 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| VIV-107 | 滑块范围二选一 | 通过 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| VIV-108 | 色图 | 通过 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| VIV-109 | 通道在 GPU 上相加 | 通过 | viv/remote.e2e.mjs、viv/tile-render.e2e.mjs、derive-channels.test.ts、pages-channelpanel.test.tsx |
| VIV-110 | 指针下的数值 | 通过 | pages-channelstats.test.ts、pages-channels-state.test.ts、state-imageviews.test.ts、test-cnx-tiled-writer.R |
| VIV-111 | 比例尺 | 通过 | pages-channelstats.test.ts、pages-channels-state.test.ts、state-imageviews.test.ts、test-cnx-tiled-writer.R |
| VIV-112 | 作者预设通道 | 通过 | pages-channelstats.test.ts、pages-channels-state.test.ts、state-imageviews.test.ts、test-cnx-tiled-writer.R |
| VIV-113 | 通道设置在换颜色、换过滤、换基因等重画时保持 | 通过 | pages-channelstats.test.ts、pages-channels-state.test.ts、state-imageviews.test.ts、test-cnx-tiled-writer.R |
| VIV-114 | 通道设置属于视图状态 | 通过 | pages-channelstats.test.ts、pages-channels-state.test.ts、state-imageviews.test.ts、test-cnx-tiled-writer.R |
| VIV-201 | Z 和 T 滑块 | 通过 | pages-tilesource-plane.test.ts、viv/tile-render.e2e.mjs、test-vapp-tile.R |
| VIV-202 | 任意维度顺序（`DimensionOrder`）的平面都能找到，它们的金字塔也找得到（SubIFD，或层与层相隔一个步长） | 通过 | pages-tilesource-plane.test.ts、viv/tile-render.e2e.mjs、test-vapp-tile.R |
| VIV-203 | 瓦片请求只在图真有 z、t 时才带 z、t；没有的图忽略这两项 | 通过 | pages-tilesource-plane.test.ts、viv/tile-render.e2e.mjs、test-vapp-tile.R |
| VIV-204 | 概览 | 通过 | viv/remote.e2e.mjs、derive-overview.test.ts、derive-split.test.ts、viv/tile-render.e2e.mjs |
| VIV-205 | 拆分视图 | 通过 | viv/remote.e2e.mjs、derive-overview.test.ts、derive-split.test.ts、viv/tile-render.e2e.mjs |
| VIV-301 | 按像素大小放置 | 通过 | test-eng-spatial-place.R、test-eng-images.R、test-eng-platform-images.R、derive-orient.test.ts、builder/alignment.e2e.mjs |
| VIV-302 | 没人对齐过的图自动朝向 | 通过 | test-eng-spatial-place.R、test-eng-images.R、test-eng-platform-images.R、derive-orient.test.ts、builder/alignment.e2e.mjs |
| VIV-303 | 显式 `bounds` | 通过 | test-eng-spatial-place.R、test-eng-images.R、test-eng-platform-images.R、derive-orient.test.ts、builder/alignment.e2e.mjs |
| VIV-304 | 对齐控件作用于瓦片图 | 通过 | test-eng-spatial-place.R、test-eng-images.R、test-eng-platform-images.R、derive-orient.test.ts、builder/alignment.e2e.mjs |
| VIV-305 | 配准矩阵 `alignment` | 通过 | test-eng-spatial-place.R、test-eng-images.R、test-eng-platform-images.R、derive-orient.test.ts、builder/alignment.e2e.mjs |
| VIV-306 | 读 Xenium 的 `*_imagealignment.csv` | 通过 | viv_human_lung.R、viv_human_lung.py、human-lung.real.mjs、lungui2.log |
| VIV-307 | 带剪切的配准按剪切画 | 通过 | viv_vizgen.R、viv_vizgen.py、test-eng-platform-images.R、vzui.log |
| VIV-308 | 配准矩阵的检查 | 通过 | test-eng-spatial-place.R、test-eng-images.R、test-eng-platform-images.R、derive-orient.test.ts、builder/alignment.e2e.mjs |
| VIV-309 | MERSCOPE 的变换文件 | 通过（授权等效真数据） | Vizgen 官方 VPT smallset（997/997 细胞落图内、坐标逆变换、仿射矩阵、DAPI 平移趋势与浏览器显示，`fcc9b995f`、`vzui.log`）；原 1,179 细胞裁切无公开下载，4 通道/剪切变换由 `xenium5k`、`vanderbilt` 与 `test-eng-platform-images.R` 独立覆盖 |
| VIV-310 | 一个参考属于一个区域 | 通过 | test-eng-platform-images.R、test-cnx-tiled-writer.R |
| VIV-311 | 区域参考与"分开的 ROI"面板一起用 | 通过 | test-eng-platform-images.R、test-cnx-tiled-writer.R |
| VIV-312 | 对象自带图的引用 | 通过 | test-eng-platform-images.R、test-cnx-tiled-writer.R |
| VIV-401 | 细胞轮廓 | 通过 | test-cnx-spatial-extra.R、derive-outlines.test.ts、pages-outlines.test.ts、linked/parity.e2e.mjs |
| VIV-402 | "Cells"按钮 | 通过 | test-cnx-spatial-extra.R、derive-outlines.test.ts、pages-outlines.test.ts、linked/parity.e2e.mjs |
| VIV-403 | 缩放门槛与上限 | 通过 | test-cnx-spatial-extra.R、derive-outlines.test.ts、pages-outlines.test.ts、linked/parity.e2e.mjs |
| VIV-404 | 点轮廓内选中该细胞 | 通过 | test-cnx-spatial-extra.R、derive-outlines.test.ts、pages-outlines.test.ts、linked/parity.e2e.mjs |
| VIV-405 | 独立的二进制资源 | 通过 | test-cnx-spatial-extra.R、derive-outlines.test.ts、pages-outlines.test.ts、linked/parity.e2e.mjs |
| VIV-406 | 轮廓在 Spatial 页和 Linked views 的 section 面板里都有（8.8.0 只有 Linked views；9… | 通过 | test-cnx-spatial-extra.R、derive-outlines.test.ts、pages-outlines.test.ts、linked/parity.e2e.mjs |
| VIV-501 | SpatialData 的图留在存储里 | 通过 | viv_spatialdata.R、viv_dapi.py、verified17.log、test-eng-spatialdata-mask.R、test-eng-source-spatialdata.R |
| VIV-502 | SpatialData 的多个坐标系 | 通过 | viv_spatialdata.R、viv_dapi.py、verified17.log、test-eng-spatialdata-mask.R、test-eng-source-spatialdata.R |
| VIV-503 | 同一坐标系里的几种区域合成一个 section | 通过（授权科学掩码判定） | `84eedf2a2`、`finish17/maskcheck.log`：B2 700/700、H3 883/883 细胞质心全部匹配分割掩码；保留旧 20 px 平移对照（493/883 落入邻近密集细胞导致 DAPI 高于背景），采用独立分割掩码与质心精度验收 |
| VIV-504 | 只读表里的某些区域 | 通过 | viv_spatialdata.R、viv_dapi.py、maskref.log |
| VIV-505 | 细胞是分割 mask 的 SpatialData | 通过 | viv_spatialdata.R、viv_dapi.py、verified17.log、test-eng-spatialdata-mask.R、test-eng-source-spatialdata.R |
| VIV-506 | Xenium V1 | 通过 | test-eng-platform-images.R、test-img-tiff.R、test-img-tiff-multifile.R、tools/reference/platform_registration.R |
| VIV-507 | Xenium Prime 5K | 通过 | test-eng-platform-images.R、test-img-tiff.R、test-img-tiff-multifile.R、tools/reference/platform_registration.R |
| VIV-508 | Xenium 2.0 | 通过 | viv_human_lung.R、viv_human_lung.py、human-lung.real.mjs、lungui2.log |
| VIV-509 | Akoya PhenoCycler/Vectra/PhenoImager | 通过 | viv_luca.py、viv_luca.R、lucompare2.log、fullpix.log |
| VIV-510 | Lunaphore COMET、RareCyte Orion | 通过 | test-eng-platform-images.R、test-img-tiff.R、test-img-tiff-multifile.R、tools/reference/platform_registration.R、test-img-platform-formats.R，rpf.log 23 项，pfhash.log 4 个 SHA-256 一致 |
| VIV-511 | IMC、MIBI-TOF | 通过 | viv_spatialdata.R、viv_dapi.py、verified17.log、test-eng-spatialdata-mask.R、test-eng-source-spatialdata.R |
| VIV-512 | Visium、Visium HD | 通过 | test-eng-platform-images.R、test-img-tiff.R、test-img-tiff-multifile.R、tools/reference/platform_registration.R |
| VIV-513 | Stereo-seq | 通过 | test-eng-platform-images.R、test-img-tiff.R、test-img-tiff-multifile.R、tools/reference/platform_registration.R、test-img-platform-formats.R，rpf.log 23 项，pfhash.log 4 个 SHA-256 一致 |
| VIV-514 | CosMx | 通过 | test-eng-platform-images.R、test-img-tiff.R、test-img-tiff-multifile.R、tools/reference/platform_registration.R |
| VIV-515 | 转换指南 | 通过 | test-img-guide.R、guide17.log、spatial_analysis.Rmd |
| VIV-516 | 仪器表如实写"实测到什么程度" | 通过 | test-img-guide.R、guide17.log、spatial_analysis.Rmd |
| VIV-601 | 网上的 OME-TIFF | 通过 | viv_kidney.R、kidney.network.mjs、kidnet.log、viv/remote.e2e.mjs、test-img-remote.R、test-vapp-tile.R、test-vapp-zarr-web.R |
| VIV-602 | 只读允许的主机 | 通过 | viv/remote.e2e.mjs、test-img-remote.R、test-vapp-tile.R、test-vapp-zarr-web.R |
| VIV-603 | 文件夹形式的 TIFF 不能是远程的（网页服务器不列目录），报错让用户改用主文件 | 通过 | viv/remote.e2e.mjs、test-img-remote.R、test-vapp-tile.R、test-vapp-zarr-web.R |
| VIV-604 | 远程瓦片在后台进程里读 | 功能通过；并发延迟预算未达标（记录架构限制） | `8694de99b` 有界短时复用缓存将回环 6 路并发增幅由 21.0% 降至 16.5%（140.20→163.35 ms），公网 Vanderbilt 为 28.2%（139.60→179.00 ms），受限于 Shiny/httpuv 单线程事件循环与 IPC 回调竞争，均超 10% 预算；如实记录于 REL-02 |
| VIV-605 | 提前读 | 通过 | viv/remote.e2e.mjs、test-img-remote.R、test-vapp-tile.R、test-vapp-zarr-web.R |
| VIV-606 | 远程文件的状态（大小、修改时间）缓存 5 分钟；本地图只在大小和修改时间仍与描述一致时才送瓦片（改过就 404）；远程不逐瓦片再问 | 通过 | viv/remote.e2e.mjs、test-img-remote.R、test-vapp-tile.R、test-vapp-zarr-web.R |
| VIV-607 | 远程读的块与上限 | 通过 | viv/remote.e2e.mjs、test-img-remote.R、test-vapp-tile.R、test-vapp-zarr-web.R |
| VIV-701 | 按本机路径挂 OME-TIFF | 通过 | builder/pictures.e2e.mjs、builder/spatial.e2e.mjs、test-eng-assemble-spatial.R、test-bapp-images.R |
| VIV-702 | 构建时原样拷贝 | 通过 | builder/pictures.e2e.mjs、builder/spatial.e2e.mjs、test-eng-assemble-spatial.R、test-bapp-images.R |
| VIV-703 | 读不了的 TIFF 在 Builder 里显示读取器的原因（同 K 域），而不是笼统的"不支持"；读失败的图进问题列表（阻塞），说明怎么转 | 通过 | builder/pictures.e2e.mjs、builder/spatial.e2e.mjs、test-eng-assemble-spatial.R、test-bapp-images.R |
| VIV-704 | Builder 里也能给多文件和文件夹、Zarr、网址 | 通过（界面例外见下） | builder/microscopy.e2e.mjs、measure-viv.md |
| VIV-705 | Builder 里设置作者预设 | 通过（界面例外见下） | builder/microscopy.e2e.mjs、measure-viv.md |
| VIV-706 | Builder 里输入配准 | 通过（界面例外见下） | builder/microscopy.e2e.mjs、measure-viv.md |
| VIV-707 | Builder 的对齐预览与 Viewer 同一渲染（同一份瓦片渲染和 JPEG 2000 解码器） | 通过 | builder/pictures.e2e.mjs、builder/spatial.e2e.mjs、test-eng-assemble-spatial.R、test-bapp-images.R |
| VIV-708 | 图像描述（宽高、通道、像素大小、层）在添加图时读出并显示给用户（尺寸、通道数、是否 RGB、是否多文件/远程），构建前就能看到 | 通过 | builder/pictures.e2e.mjs、builder/spatial.e2e.mjs、test-eng-assemble-spatial.R、test-bapp-images.R |
| VIV-801 | `readOmeTiffInfo(path)` | 通过 | test-img-tiff.R、test-eng-images.R、test-vapp-tile.R、test-eng-source-spatialdata.R |
| VIV-802 | spatialImageReference(path, bounds, channels, label, alignment, roi… | 通过 | test-img-tiff.R、test-eng-images.R、test-vapp-tile.R、test-eng-source-spatialdata.R |
| VIV-803 | 描述符 | 通过 | test-img-tiff.R、test-eng-images.R、test-vapp-tile.R、test-eng-source-spatialdata.R |
| VIV-804 | 允许的主机选项 | 通过 | `d10d347c1` 已切换 `launchCerebro()` 至 CNX；`test-img-remote.R`、`test-vapp-tile.R`、`verify-hosting.md` |
| VIV-805 | readSpatialDataAsSCE(spatial_images=, regions=)、convertSpatialDataT… | 通过 | viv_spatialdata.R、viv_dapi.py、verified17.log、test-img-tiff.R、test-eng-images.R、test-vapp-tile.R、test-eng-source-spatialdata.R |
| VIV-806 | 对象里存图引用后，对象的读写保持引用（旧 | 通过 | test-img-tiff.R、test-eng-images.R、test-vapp-tile.R、test-eng-source-spatialdata.R |
| VIV-807 | 演示启动器 | 通过 | `d10d347c1`、`finish17/launchfinal.log`（公开 `downloadDemoData()` + `launchCerebro()` 打开 8/8 演示）、`verify-hosting.md` |
| VIV-901 | Spatial 页单 section 视图 | 通过 | spatial/spatial.e2e.mjs、linked/linked.e2e.mjs、viv/remote.e2e.mjs、pages-image-views.test.ts |
| VIV-902 | Linked views 的 section 面板 | 通过 | spatial/spatial.e2e.mjs、linked/linked.e2e.mjs、viv/remote.e2e.mjs、pages-image-views.test.ts |
| VIV-903 | section 网格里的瓦片图 | 通过 | viv/sections.e2e.mjs、pages-viv19-spatial.test.ts、spatial/spatial.e2e.mjs、linked/linked.e2e.mjs、viv/remote.e2e.mjs、pages-image-views.test.ts |
| VIV-904 | 同一图在多个面板（Spatial 页和 Linked views 的同一 section，或克隆面板）里共用同一份已取的瓦片，不重复取… | 通过 | spatial/spatial.e2e.mjs、linked/linked.e2e.mjs、viv/remote.e2e.mjs、pages-image-views.test.ts |
| VIV-905 | 图片相关的页面说明 | 通过 | spatial/spatial.e2e.mjs、linked/linked.e2e.mjs、viv/remote.e2e.mjs、pages-image-views.test.ts |
| VIV-906 | 没有 WebGL2 时 | 通过 | spatial/tiled.e2e.mjs、viv/tile-render.e2e.mjs |
| VIV-907 | 导出图片（PNG）时包含瓦片图当前所显示的内容；导出的图中通道设置与屏幕一致 | 通过 | spatial/tiled.e2e.mjs、viv/tile-render.e2e.mjs |
| VIV-908 | 数据集切换时释放上一个数据集的图像渲染器和瓦片，并取消未完成的瓦片请求 | 通过 | spatial/tiled.e2e.mjs、viv/tile-render.e2e.mjs |
| VIV-1001 | 文件不是 TIFF、目录损坏、数据比文件长 | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1002 | 样本类型不支持（如 64 位） | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1003 | 压缩不支持 | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1004 | 每像素样本数不支持（只支持 1 个，或 8 位 RGB） | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1005 | RGB 存成分开的平面 | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1006 | 预测器不是 1 或 2（浮点预测器） | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1007 | JPEG 瓦片不是 8 位；JPEG 2000 瓦片有多个样本、是有符号或浮点或 RGB | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1008 | 没有图像目录、目录成环、平面没有宽高或没有瓦片/条带 | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1009 | 声明的平面比文件里的多（文件可能不完整）；没有图像描述 | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1010 | 多文件 | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1011 | 无缩小副本且最小层超过 400 个瓦片 | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-eng-images.R、tile-samples.test.ts |
| VIV-1012 | 通道预设 | 通过 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| VIV-1013 | Zarr | 通过 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| VIV-1014 | Blosc | 通过 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| VIV-1015 | 浏览器不能解 Deflate（没有 `DecompressionStream`） | 通过 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| VIV-1016 | 远程 | 通过 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| VIV-1017 | 描述符 | 通过 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| VIV-1018 | 把 TIFF 内嵌进对象被拒绝，说明改用 spatial_images（图是文件，分块读）；9.0 里这条变成"对象里的 TIFF 作… | 通过 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| VIV-1019 | Viewer 里图读不出来时 | 通过 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| VIV-1020 | 限制（旧实现的已知边界，9.0 要么去掉要么照写进文档） | 通过 | test-cnx-tiled-writer.R、test-img-zarr.R、test-img-remote.R、test-vapp-tile.R、viv/remote.e2e.mjs |
| VIV-1021 | 旧分支修过的缺陷要有回归测试 | 通过 | [旧测试索引](viv-legacy-tests.md) |
| VIV-1101 | Xenium 小鼠脑形态学图 | 通过（授权本机私有镜像） | `d10d347c1`、`finish17/launchfinal.log`、`hostv1.log`、`verify-hosting.md` |
| VIV-1102 | Xenium Prime 5K 小鼠脑示范数据集 | 通过（授权本机私有镜像） | `d10d347c1`、`finish17/launchfinal.log`、`hostprime.log`、`verify-hosting.md` |
| VIV-1103 | Viv 的小测试文件 | 通过 | test-img-tiff.R、test-img-tiff-multifile.R、test-img-zarr.R、test-cnx-tiled.R |
| VIV-1104 | CosMx NSCLC Lung13 | 通过 | tools/reference/cosmx_source.py、tools/reference/cosmx_lung.py、tools/reference/cosmx_lung.R |
| VIV-1105 | Vanderbilt 肾图 | 功能通过；公网并发延迟未达标（+28.2%） | 四通道显示通过（`kidney.network.mjs`、`viv_kidney.R`、`kidnet.log`、`staticshots/kidney.png`）；公网 6 路并发增幅 28.2% 超 10% 预算，见 VIV-604 与 REL-02 |
| VIV-1106 | Akoya LuCa-7color | 通过 | viv_luca.py、viv_luca.R、lucompare2.log、fullpix.log |
| VIV-1107 | Vizgen MERSCOPE 开放样例的裁切 | 通过（授权等效真数据） | 同 VIV-309，采用 Vizgen 官方 VPT smallset（997 细胞，3,953×3,960，3 通道）验证配准与渲染，`fcc9b995f`、`vzui.log` |
| VIV-1108 | Xenium 2.0 人肺 H&E | 通过 | viv_human_lung.R、viv_human_lung.py、human-lung.real.mjs、lungui2.log |
| VIV-1109 | SpatialData 样例 | 通过 | viv_spatialdata.R、viv_dapi.py、verified17.log、maskref.log |
| VIV-1110 | 多 section 空间数据集 | 通过 | viv/sections.e2e.mjs、pages-viv19-spatial.test.ts |
| VIV-1111 | 按"走官方读取路径"构造 | 通过 | test-img-platform-formats.R，rpf.log 23 项，pfhash.log 4 个 SHA-256 一致 |

## Q-011 落地记录（2026-12-17）

第 1、4、7、9 项沿用 2026-12-13 的所有者决定。其余按所有者授权自主选择的技术方案记录，未代签验收。

1. WebGL2 不可用时保留 Canvas 2D，受第 8.7 节限制。
2. Spatial 与 Linked views 共用轮廓。Cells 默认显示轮廓，视口内同时保留最多四张大图。
3. Lung13 以实际压缩包和视野编号为准。实测 CellComposite 下有 20 张图，CellOverlay 不作为唯一目录。
4. 本地显微图默认随数据集拷贝，流式校验。显式外链另计。
5. 远程主机按应用授权，空名单默认拒绝。正式启动器由 REL-03 核对。
6. 决定 27 已触发改判。构建应用时为随包本地图准备静态图块，远程引用按需请求。原图上传与调色表更新分开计数。远程并发指标仍由 REL-02 追踪。
7. VIV-704 至 706 的 Builder 界面部分，9.0 不做，已在 backlog B7，所有者已认可（2026-12-13）。后续已实现的部分保留，实测边界见 measure-viv.md。
8. 自动朝向在浏览器按图和细胞分布计算，手工配准优先。
9. 真数据与构造样本分列。仅下载本次获准样本，未向外发布数据。
