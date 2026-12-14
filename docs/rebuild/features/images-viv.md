# 功能清单：金字塔图像与多通道图像（VIV）

- 任务：TODO 的 VIV 组（`todo.md` 的"M4b 大显微图与多通道"）。规格：第 3.1 节"对等"、第 14 节决定 15（2026-12-13 作废原决定，改为"要做"）。
- 来源：旧分支 `8.7.0`（在冻结基线 `cc06cf5e8` 之上 3 个提交）和 `8.8.0`（含 8.7.0，共 24 个提交），读自本机仓库 `C:\Users\wangx\Projects\CerebroNexus`（只读）。读的是：两个版本的 `NEWS.md` 条目、`vignettes/articles/spatial_analysis.Rmd`、`data-raw/` 的演示数据脚本和说明、`man/` 里的函数说明、`tests/testthat/test-ome-tiff.R` 等测试的用例名，以及 `inst/viewer/spatial/ome_tiff_core.R`、`ome_zarr_core.R`、`inst/viewer/www/ome_tiff.js`、`cell_views.js`、`R/ome_tiff.R`、`R/spatial_image_manifest.R`、`R/spatial_image_reference.R`、`R/spatialdata.R`、`inst/builder/` 里的图像改动。引用提交时只写前 9 位。
- **基线里没有这些功能**：基线的 Viewer 只有 PNG、JPEG、SVG 底图（整张经 R 下发），Builder 对 TIFF 明说"不读，先转格式"（`BI-F21`、`BI-X03`）。所以本清单里大部分条目是"新增"；与基线已有的 Spatial 底图和对齐功能（`SPT-021` 至 `SPT-025`、`LNK-071`、`BI-P03`、`BI-P04`）重合的地方写成"扩展"并指明是哪一条。
- **每条都标"做"**：项目所有者要求 9.0 包含这两个分支里的这部分功能（对等原则，规格 3.1）。没有一条被标成"不做"。唯一的收缩是 2026-12-13 所有者认可的 Builder 最小形态：VIV-704 至 706 的 **Builder 界面**部分 9.0 不做（对应能力在配方和 R 接口里照做），已记在 `docs/backlog.md` B7，也在 `todo.md` 的 FP-10 例外清单里。个别在新架构下实现路径要变的，在条目里写清"能力不变，做法变在哪里"；实在做不到或需要所有者定的，写在末尾"留给所有者"。
- 写法：每条能力一个编号 `VIV-<域><nn>`，稳定、不复用；被删的条目留编号并写"已取消"。验收线索是"可观察的"，不看旧代码也能判定。能力按"用户能做到什么"写，不记控件位置（规格 3.3）。
- 列含义：**端**＝主要落在哪里（格式＝CNX 清单与资源；引擎＝构建侧 `eng_`；Viewer＝浏览器和 `vapp_`；Builder＝`bapp_` 和 Builder 前端；R＝公开函数）。**与基线**＝新增，或扩展基线的哪一条。**9.0**＝一律"做"。

## 编号与域

| 域 | 编号 | 内容 |
|---|---|---|
| A | VIV-001 至 | 读取：格式、压缩、存储、多文件、Zarr、QPTIFF |
| B | VIV-101 至 | 通道与对比度（Viv 的通道控件） |
| C | VIV-201 至 | Z/T 平面、概览、拆分 |
| D | VIV-301 至 | 放置、朝向、配准、区域参考 |
| E | VIV-401 至 | 细胞轮廓 |
| F | VIV-501 至 | 平台与 SpatialData |
| G | VIV-601 至 | 网上的图像与后台读取 |
| H | VIV-701 至 | Builder |
| I | VIV-801 至 | R 公开函数与作者接口 |
| J | VIV-901 至 | 页面范围、网格、状态、分享 |
| K | VIV-1001 至 | 错误提示与限制 |
| L | VIV-1101 至 | 演示与验收数据 |

---

## A. 读取：格式、压缩、存储

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-001 | **金字塔 OME-TIFF 作瓦片背景**：多重染色（CODEX/PhenoCycler、IMC、CyCIF）和全玻片导出（QuPath、bfconvert、vips）原样作为 section 的背景；文件不转码、不内嵌；Viewer 只读视野需要的瓦片，按缩放取与屏幕像素匹配的金字塔层，所以几 GB 的图和小图一样一次打开 | `d8786b945`；`ome_tiff_core.R`、`ome_tiff.js`；NEWS 8.7.0 | Viewer | 扩展 SPT-021（底图只有 PNG/JPEG/SVG） | 一张多 GB 的金字塔图选中后首块瓦片可见，网络面板里只有视野内瓦片的请求；放大后换到更细的层；不下载整图 | 做 |
| VIV-002 | 读 TIFF 结构：经典 TIFF 和 BigTIFF、两种字节序、瓦片或条带存储；金字塔是 SubIFD（OME-TIFF 6）、主 IFD 链里缩小的页（vips 等通用金字塔 TIFF），或"先写完所有通道的全分辨率、再写下一级"的旧 Bio-Formats 排法 | `d8786b945`、`aa7792394`；`.omeTiffInfo`；测试"a pyramid of reduced IFDs…"、"planes stored level by level…" | 引擎、Viewer | 新增 | 三种金字塔排法各一个夹具，层数、各层尺寸与 `tiffinfo` 一致；最大层在前、逐层变小 | 做 |
| VIV-003 | 样本类型：8/16/32 位无符号整数、8/16/32 位有符号整数、32 位浮点；一个通道一个平面（每像素一个样本）；8 位 RGB（每像素 3 或 4 个样本，交错存放）作为一张彩色图 | `d8786b945`；`.tiffDtype`；测试"BigTIFF, big-endian, float and signed planes are read" | 引擎、Viewer | 新增 | 每种类型一个夹具；取一个已知像素，画出的值与文件一致 | 做 |
| VIV-004 | 压缩：无、LZW、Deflate/ZLIB（含旧码 32946）、PackBits、JPEG（8 位 RGB）、JPEG 2000（8 位和 16 位灰度，Xenium 的写法）；预测器 1 和 2 | `d8786b945`、`aa7792394`；`.omeTiffCompressions` | Viewer | 新增 | 每种压缩一个夹具，解码后的像素与参考解码器逐个相同（无损文件要精确相等） | 做 |
| VIV-005 | **JPEG 2000 解码**：浏览器不能自己解 16 位 JPEG 2000，用 OpenJPEG（WebAssembly，BSD 2 条款）在三个 Web Worker 里解；只在图里有 JPEG 2000 瓦片时才取解码器；只解视野内的瓦片；1,024×1,024 的 16 位瓦片 40 至 200 毫秒（旧实测，Xenium 小鼠脑 25,640×16,652）。Viewer 和 Builder 的对齐预览用同一份解码器 | `aa7792394`；`inst/viewer/www/j2k/`（含 `LICENSE_OPENJPEG`、校验和）；测试"the tile address serves the JPEG 2000 decoder to the browser" | Viewer | 新增 | 非 JPEG 2000 的图不请求解码器文件；解出的样本与参考解码器（imagecodecs）相同；Builder 预览能显示同一张图 | 做 |
| VIV-006 | LZW 和 PackBits 的瓦片也在 Web Worker 里解码，不占主线程 | `aa7792394` | Viewer | 新增 | 解码期间主线程没有超过一帧的长任务（与 8.8.0 同场景比） | 做 |
| VIV-007 | **条带存储的 TIFF**：一个平面存成几行一条的条带（Bio-Formats 把 H&E 存成逐行条带）时，每个条带一个请求会拖垮读取；改为每约 256 行一组、一个虚拟瓦片，在浏览器里拼回；JPEG 条带每条是一幅完整图片，一条接一条画 | `2a751737c`、`2d3564f28`、`74f326752`；测试"one-row strips are grouped…"、"JPEG strips are grouped too…" | 引擎、Viewer | 新增 | 一行一条的 H&E 夹具能打开，请求数约为行数 / 256；拼出的像素与逐条读相同 | 做 |
| VIV-008 | **没有缩小副本的大图被拒绝**：只有一个分辨率层、最小层仍超过 400 个瓦片的 TIFF 不打开（否则要读全部瓦片才能显示），报错写明怎么办（用 `bioformats2raw` 加 `raw2ometiff`，或 `vips tiffsave --tile --pyramid` 转一次） | `2a751737c`；测试"an image with no small copy of itself is refused…" | 引擎 | 新增 | 一个大的单层 TIFF 在读入（Builder）和构建（引擎）时都报这条错，信息里有两条转换命令 | 做 |
| VIV-009 | **文件夹里每个通道一个 TIFF**（Xenium 的 `morphology_focus` 文件夹）：文件夹路径即一张图，每个文件一个通道，按文件名顺序，通道名取自各文件自己的 OME-XML；每个文件都描述整组时（Xenium 3 的写法）按一张图读，不重复计算通道 | `aa7792394`、`49c8dbdd1`；测试"a folder of single-channel files is one image…"、"a folder of files that each describe the whole multi-file set is one image" | 引擎、Viewer | 新增 | Viv 的 `multi-tiff` 夹具得到 3 个通道；Xenium Prime 的 4 个文件得到 4 个通道而不是 16 个 | 做 |
| VIV-010 | **多文件 OME-TIFF**：给主文件，OME-XML 里 `<UUID FileName=…>` 指名的文件在它旁边找；"只含像素"的伴随文件通过它的主文件读；只含 OME-XML 的 `*.companion.ome` 同样读 | `aa7792394`；测试"a UUID-linked multi-file OME-TIFF is read from its master file"、"a binary-only companion is described by its master file"、"an OME companion file names the files that hold the channels" | 引擎、Viewer | 新增 | 三种入口（主文件、伴随文件、`.companion.ome`）读出同一组通道；缺文件时报错点名 | 做 |
| VIV-011 | 多个文件做一张图的约束与存放：所有文件的宽高和像素类型必须一致（否则报错）；文件按原名放进数据集，Viewer 从各自的文件读各通道的瓦片；RGB 图不能与别的文件合成通道 | `aa7792394` | 格式、引擎 | 新增 | 尺寸不同的两个文件报"不同尺寸或像素类型"；数据集里文件名等于原名；构建后的校验核对每个文件的字节数 | 做 |
| VIV-012 | 文件被改名（OME-XML 里仍写旧名）时当作单个文件读；一个 OME-TIFF 里三个没有名字的 8 位平面（写入端把 RGB 拆开了）显示为红、绿、蓝 | `2a751737c`；测试"three unnamed 8-bit channels are red, green and blue" | 引擎 | 新增 | 改名后的夹具能打开；三平面夹具的通道色是红绿蓝 | 做 |
| VIV-013 | 没有 OME-XML 的普通金字塔 TIFF 也能读：通道自己起名（单通道 `Channel 1` 之类），颜色按默认色序 | `d8786b945`；测试"a plain pyramidal TIFF without OME-XML names its channels" | 引擎 | 新增 | vips 写的金字塔 TIFF 能打开，通道面板里有名字和颜色 | 做 |
| VIV-014 | **OME-Zarr（OME-NGFF 0.1 至 0.5）**：一个文件夹，Zarr v2（bioformats2raw、早期 ome-zarr-py）和 v3（0.5）；读金字塔、通道、颜色、显示窗口（`omero` 块）、像素大小；`bioformats2raw` 那种没有 axes 的 0.1 存储从它的第一幅图读；整个存储作为文件夹带进数据集 | `aa7792394`；`ome_zarr_core.R`；测试"OME-Zarr 0.4 (Zarr v2, Blosc) and 0.5 (Zarr v3, Zstd) images are read"、"a bioformats2raw store (OME-NGFF 0.1, no axes) is read from its first image" | 引擎、Viewer | 新增 | Viv 的三个 OME-Zarr 夹具（0.1、0.4、0.5）的层数、通道名、颜色、窗口与其元数据一致 | 做 |
| VIV-015 | Zarr 的块压缩：无、zlib/gzip、Zstd、Blosc（lz4、zstd、zlib；不洗牌或字节洗牌），Zarr v3 的编解码器 bytes、zstd、gzip、blosc、crc32c；在 R 端解开后以原始样本送给浏览器（压缩码 `none`）；64 位浮点降成 32 位送出；Blosc 和 LZ4 的解码与 `R/zarr.R` 一份（测试保证相同） | `aa7792394`；测试"the Blosc and LZ4 decoders of the OME-Zarr reader are those of R/zarr.R" | 引擎、Viewer | 新增 | 每种压缩的夹具取一个块与参考一致；浮点 64 位的存储显示不变 | 做 |
| VIV-016 | **Akoya QPTIFF**（Vectra、PhenoImager，PerkinElmer-QPI）：直接读 `.qptiff`，每个波段一页（全分辨率和每个下级），按固定顺序找页；波段名和颜色取自每页自己的 XML（7 色扫描里重名的波段改成不同名）；像素大小取自分辨率标签；缩略图、概览、标签页不用；最后一级是几行一条的条带，不用 | `f32043f4a`；测试"a QPTIFF is read from its own pages…" | 引擎、Viewer | 新增 | Akoya 的 LuCa-7color（2.1 GB，5 个波段）：全分辨率瓦片与它的 OME-TIFF 转换版同像素 | 做 |
| VIV-017 | **RGB 图（H&E、8 位 RGB）作为一张彩色图**：不拆通道，没有通道面板；RGB JPEG 金字塔每个瓦片是完整 JPEG | `d8786b945`；测试"an RGB JPEG pyramid is one channel served as complete JPEGs" | 引擎、Viewer | 新增 | RGB 夹具画出原色；通道按钮不出现 | 做 |
| VIV-018 | 读图的结构只走目录和 OME-XML，不读像素：打开一个几 GB 的图的描述是秒级的；描述的结果（宽高、类型、通道、像素大小、层）能写进清单，Viewer 不必再读文件头 | `d8786b945`；`.omeTiffInfo` | 引擎、格式 | 新增（旧：每次打开 App 现读，旧缓存按路径、大小、修改时间） | 构建时算出描述写入清单；打开数据集时 Viewer 不访问图像文件的目录 | 做 |

## B. 通道与对比度（Viv 的通道控件）

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-101 | **多通道叠加显示**：每个显示的通道有自己的颜色和对比度窗口，各通道相加；没有设置时先显示前 4 个通道，每个按自己数据拉伸 | `d8786b945`；NEWS 8.7.0 | Viewer | 新增 | 4 通道夹具打开后四个通道可见，颜色各不同；画出的像素等于 Σ（通道值在窗口内归一化 × 颜色） | 做 |
| VIV-102 | **通道面板**：图上有"Channels"按钮，打开后每个通道一行：显示/隐藏勾选、名字、颜色；"All"、"None"一键全开全关 | `d8786b945`、`aa7792394`；`ome_tiff.js` 的 `renderPanel` | Viewer | 新增 | 勾选一个通道后画面立刻变化，不发取数请求（该通道瓦片已在内存时） | 做 |
| VIV-103 | 每通道的**颜色选择**：任意颜色；通道的默认名和颜色取自 OME-XML；文件没给颜色时一个通道为白色，多个通道按固定色序（蓝、绿、红、品红、青、黄、橙、紫、白） | `d8786b945`；`.omeDefaultColors` | Viewer | 新增 | 改颜色后只有该通道的色调变化；无色文件的默认色序如上 | 做 |
| VIV-104 | 每通道的**对比度窗口**：下限、上限两个滑块，旁边写数值；"Auto"按钮把窗口恢复为数据的自动窗口；拖滑块时下限不能越过上限 | `d8786b945`、`aa7792394` | Viewer | 新增 | 把上限拉到最大值的一半，高于它的像素饱和；Auto 后窗口回到自动值 | 做 |
| VIV-105 | **自动对比度同 Viv**：窗口取"非零像素"的第 0.05 到第 99.95 百分位（Viv 的 `getChannelStats`），所以大面积黑背景的玻片（Xenium 的形态学图）的窗口贴合组织 | `aa7792394`；NEWS 8.8.0 "Contrast, as in Avivator" | Viewer | 新增 | Xenium 形态学图的自动窗口等于该通道最粗层非零像素的 0.05 与 99.95 百分位（用独立脚本算）；全黑通道不出错 | 做 |
| VIV-106 | 每通道的**直方图**：最粗层像素的对数计数，叠上窗口的两条线 | `aa7792394` | Viewer | 新增 | 直方图的总数等于最粗层像素数；窗口线随滑块移动 | 做 |
| VIV-107 | **滑块范围二选一**："数据范围"（该通道的最小到最大）或"像素类型的全范围"（如 0 到 65535），按钮切换 | `aa7792394` | Viewer | 新增 | 切到全范围后滑块两端是类型的上下限 | 做 |
| VIV-108 | **色图**：每通道可选 9 种色图（viridis、magma、inferno、plasma、hot、jet、bone、copper、greys）代替单一颜色；选了色图后颜色选择器停用；也可在作者预设里指定 | `aa7792394`；测试"channels can be shown along a colour map" | Viewer | 新增 | 每种色图在窗口两端和中点的颜色与参考表一致 | 做 |
| VIV-109 | **通道在 GPU 上相加**：每个显示的通道一趟着色，把颜色加到前面画好的像素上，所以改窗口或颜色只在 GPU 上重画瓦片，不遍历像素（建不出 WebGL2 时由 Canvas 2D 后备在 CPU 上做同样的合成，见 VIV-906） | `aa7792394`；NEWS 8.8.0 "Channels are added on the GPU" | Viewer | 新增 | 改窗口一帧内完成、没有 CPU 逐像素循环（用 probe 的计数核对） | 做 |
| VIV-110 | **指针下的数值**：通道面板打开时，面板里列出每个显示通道在指针位置的值；还没取到的瓦片显示省略号 | `aa7792394`；`sampleAt` | Viewer | 新增 | 把指针放在一个已知像素上，读数等于文件里该像素各通道的值 | 做 |
| VIV-111 | **比例尺**：文件知道像素大小时，图的角上画一个取整长度的比例尺，随缩放变化（1000 µm 及以上换成 mm） | `aa7792394`；`updateScale` | Viewer | 新增 | 放大一倍，比例尺的数值减半；像素大小未知的图没有比例尺 | 做 |
| VIV-112 | **作者预设通道**：数据集可以预设显示哪些通道（名字向量），以及每个通道的颜色、显隐、窗口下限和上限、显示名、色图；没有点名的通道一开始隐藏；名字写错、颜色不合法、下限不小于上限、色图不在 9 种之内、出现未知键，都在构建时报错 | `d8786b945`、`aa7792394`；`.omeApplyChannelSettings`；测试"channel settings choose, recolour and window channels" | 格式、引擎、Viewer | 新增 | 各种错误的预设各有一条报错信息；合法预设打开后与预设一致 | 做 |
| VIV-113 | 通道设置在换颜色、换过滤、换基因等重画时保持：同一图的渲染器和已取的瓦片不丢（按 section 与图保留，同时最多保留 4 个图的渲染器，超出的最久没用的释放；已解码样本总量超过 256 MB 时按最久未用释放） | `d8786b945`；`omeRenderers`、`MEMORY_BUDGET` | Viewer | 新增（9.0 由 `store` 按字节数淘汰，规格 10.4 的 P-C11） | 改着色列后通道面板的值不变，瓦片请求数为 0；超出预算后淘汰、再回来重新取 | 做 |
| VIV-114 | **通道设置属于视图状态**：通道的显隐、颜色、窗口、色图、Z/T、拆分位置、概览开关，都在可序列化的视图状态里，分享链接、保存视图、切页回来都能恢复 | 规格 8.3、8.6（9.0 的状态模型）；旧实现里这些只在渲染器里，不在分享的视图里 | Viewer | 新增（9.0 状态模型的要求） | 改了通道后"分享视图"，在另一个会话打开，通道设置相同；切页回来同样 | 做 |

## C. Z/T 平面、概览、拆分

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-201 | **Z 和 T 滑块**：OME-TIFF 或 OME-Zarr 有多个 z 平面或时间点时（Xenium 形态学图有 11 个 z 平面，间隔 3 µm），通道面板里出现 Z、T 滑块，z 写出以 µm 计的深度；每个平面有自己的瓦片，第一次显示时才取，看过的平面不再取 | `49c8dbdd1`；测试"the z and t planes of a stack are read, whatever the order of its planes" | Viewer | 新增 | 把 Z 从 1 拉到 5：请求的是 z=4 的瓦片；回到 1 时请求数为 0；深度读数 = 4×间距 | 做 |
| VIV-202 | 任意维度顺序（`DimensionOrder`）的平面都能找到，它们的金字塔也找得到（SubIFD，或层与层相隔一个步长） | `49c8dbdd1` | 引擎 | 新增 | 三种顺序、两种布局的夹具（旧测试里有）：每个 (z, t, 通道, 层) 找到的页与 OME-XML 的声明一致 | 做 |
| VIV-203 | 瓦片请求只在图真有 z、t 时才带 z、t；没有的图忽略这两项 | `49c8dbdd1`；测试"a tile address names its z and t plane only for an image that has them" | Viewer | 新增 | 单平面图的请求里没有 z、t | 做 |
| VIV-204 | **概览**：面板放大后，角上的小图显示整张背景图（金字塔取最粗层；任何背景图都一样）和视野框，在上面点击或拖动就移动视野；没有背景图时只是点的小地图 | `49c8dbdd1`；`drawMiniImage`、`wireMinimap` | Viewer | 新增（基线只有点的小地图） | 放大后点概览的左下角，视野移到整图的左下角；概览里的图与背景图同一方向 | 做 |
| VIV-205 | **拆分视图**：通道面板里的"Split"在图上放一条可拖的分隔线；分隔线左边显示左侧勾选的通道，右边显示右侧勾选的通道，同一批像素，用来比较染色或色图；分隔线随缩放和平移；概览里不分 | `49c8dbdd1`；`setCompare`、`paintSides` | Viewer | 新增 | 左边勾 DAPI、右边勾 CD3：分隔线两侧各是自己的通道；拖分隔线只重画，不取数；放大后分隔线在同一图像位置 | 做 |

## D. 放置、朝向、配准、区域参考

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-301 | **按像素大小放置**：金字塔图没有 `bounds` 时：文件知道像素大小且单位是长度（µm、nm、mm、cm），并且细胞落在 `0..宽×大小`、`0..高×大小` 之内，就放在这个矩形里（10x Xenium：0.2125 µm 每像素，细胞坐标是 µm）；否则放在它自己的像素上（`0..宽`、`0..高`） | `677f54961`；`.omeTiffMicrometreBounds`、`.omeTiffDefaultBounds`；测试"bounds of an image come from its pixel size when the cells fit" | 引擎 | 扩展 SPT-021（基线图片的范围由 `bounds` 或配方 `range` 给） | Xenium 夹具：细胞落在 µm 矩形内时 `affine` 的缩放等于像素大小；细胞不在矩形内时缩放为 1 | 做 |
| VIV-302 | **没人对齐过的图自动朝向**：四种翻转（无、水平、垂直、两者）里，把图中亮的部分放到细胞下面的那种（图的亮度网格与细胞密度的相关系数）；必须明显优于另外三种才采用；只用一次；用户的对齐控件可以撤销；作者在 `spatial_image_settings` 里设了 `flip_y` 就不猜。Xenium 小鼠脑的图在演示数据的细胞下是倒的，现在自己翻正，演示不再写 bounds | `677f54961`；`matchOrientation`；NEWS 8.8.0 "Images are placed by their pixel size" | 引擎、Viewer | 新增 | Xenium 小鼠脑图：打开即与细胞对齐、不用手翻；用户能把翻转撤掉；设了预设的图不被猜测改动 | 做 |
| VIV-303 | 显式 `bounds`：描述符可以给图覆盖的坐标范围（`xmin`、`xmax`、`ymin`、`ymax`），不再猜 | `d8786b945` | 引擎 | 扩展 SPT-021、BI-P04 | 给了范围的图按范围放；范围的键不全或不是有限数时报错 | 做 |
| VIV-304 | **对齐控件作用于瓦片图**：不透明度、平移、X/Y 缩放（可锁定宽高比）、旋转、水平和垂直翻转、显隐，与 PNG 底图完全同一套（同 SPT-023 至 SPT-025），作者预设（`flip_x`、`flip_y`、`scale_x`、`scale_y`、`offset_x`、`offset_y`、`rotation`、`image_opacity`）同样适用；平移、缩放、翻转在图自己未旋转的坐标系里以图中心为轴，旋转最后做、绕坐标原点，与 `spatial_plot_rotation` 同法，所以未旋转时存好的对齐，在图和细胞加同一个角度后仍然对齐 | `d8786b945`；NEWS 8.7.0；`createShinyApp.Rd` 的 `spatial_image_settings` | Viewer、格式 | 扩展 SPT-023、SPT-024、SPT-025 | 在瓦片图上做 SPT-C-06 同样的操作，变换对应变化、不发请求；加旋转后对齐不变 | 做 |
| VIV-305 | **配准矩阵 `alignment`**：描述符或引用可带一个 3×3 矩阵，把坐标（µm）里的点映到图像的像素；图仍留在自己的像素上，由 Viewer 转、缩放、镜像到细胞上，所以仍能再调；对齐控件从这个配准起步 | `2a751737c`；NEWS 8.8.0 "Images that come with their registration"；测试"an alignment matrix places the image: its corners are where it maps them" | 格式、引擎、Viewer | 新增（基线只有平移、缩放、旋转、翻转） | 图的四个角画在矩阵映射的位置（像素级核对）；控件仍可再调 | 做 |
| VIV-306 | **读 Xenium 的 `*_imagealignment.csv`**（Xenium 2.0 的 H&E 图，图像像素既不是 µm 也不在细胞的坐标系里）：这个文件把图像像素映到 Xenium 像素（0.2125 µm），方向与 `alignment` 相反，所以读进来后求逆；`alignment` 也可直接给文件路径；读文件的结果（矩阵）就是对象保存的东西 | `2a751737c`、`b91474300`；测试"an alignment is checked and read from a csv file" | 引擎 | 新增 | Xenium 人肺 H&E：映射后图与细胞对齐；方向反了的写法（修复前的缺陷）有回归测试 | 做 |
| VIV-307 | **带剪切的配准按剪切画**：配准同时有剪切时，图画成剪切的样子；剪切随放置走，没有控件改它，并随图一起转和缩放；（8.8.0 里先做的"去掉剪切并说明剪切多大"`ccc56c77f` 已被 `bcd554eed` 取代，以后者为准） | `bcd554eed`、`ccc56c77f`；`background-model.js`；NEWS 8.8.0 | 格式、Viewer | 新增 | 给 MERSCOPE 的矩阵加一个剪切：图的四个角与矩阵映射的位置一致；转动控件后剪切不变 | 做 |
| VIV-308 | **配准矩阵的检查**：必须是 3×3 的数值矩阵，且是仿射（末行 0 0 1、左上 2×2 可逆）；csv 读不了时报错说明；`alignment` 与 `bounds` 同时给时以 `alignment` 为准 | `2a751737c`；`spatial_image_manifest.R` 的错误信息 | 引擎 | 新增 | 非 3×3、末行不对、奇异矩阵、读不了的 csv 各有一条错误信息 | 做 |
| VIV-309 | **MERSCOPE 的变换文件**：`micron_to_mosaic_pixel_transform.csv` 以空格分隔、已经是"µm 到像素"的方向，用 `as.matrix(read.table(file))` 作为 `alignment` 给；`images` 文件夹（每个染色一个无金字塔的条带 TIFF、一个 z 平面）整个当一张图，一个文件一个通道 | `6f971d226`；NEWS 8.8.0 | 引擎 | 新增 | Vizgen 开放样例（1,179 个细胞、3,704×3,704 的马赛克、4 种染色）：图填满细胞后面；把细胞位置整体平移，DAPI 的均值逐步下降 | 做 |
| VIV-310 | **一个参考属于一个区域**：图可以只属于 section 的某个区域（旧参数 `roi_field` 与 `roi_value`：细胞数据里哪一列表示区域、这张图是给哪个取值的），两项必须同时给；CosMx 每个视野（fov）有自己的图（5472×3648，不拼接）；图的 `bounds` 用视野的全局像素位置；图与细胞局部坐标上下相反，细胞全局 y 原样，图的顶部在最大 y 处 | `db33017e3`；NEWS 8.8.0 "NanoString CosMx fields of view"；`spatialImageReference(roi_field=, roi_value=)`；测试"a reference can belong to one region of a section" | 格式、引擎 | 扩展 SPT-008（基线的 ROI 底图只能由描述符给 ROI 作用域）、BI-P03 | NSCLC Lung13（82,843 个细胞、20 个视野）：每个视野的图落在自己的细胞下；图亮度与细胞位置的相关在零偏移处明显最高（旧实测 0.415，偏 30 像素 0.32，图上随机位置 0.30） | 做 |
| VIV-311 | 区域参考与"分开的 ROI"面板一起用：每个区域一个面板、各配自己的图（同 SPT-008）；一个 section 有多张区域图时同一面板按区域选图 | `db33017e3`；基线 `obj_projection_cells_to_show.R` | Viewer | 扩展 SPT-008 | 选"分开的 ROI"后每个面板只显示属于该 ROI 的图 | 做 |
| VIV-312 | **对象自带图的引用**：Cerebro 对象（9.0 里是源对象：Seurat 的 `@misc$cerebro_spatial_images`、SCE 的 `metadata`、SpatialData）可以只记图的路径（相对源文件所在目录）而不是像素；构建时找到这些引用，把文件带进数据集，不需再在 `spatial_images` 里重复；同标签的显式声明优先 | `677f54961`；`spatialImageReference()`；测试"a spatial entry can reference its image instead of embedding it"、"createShinyApp bundles the image an object references" | 引擎、R | 新增 | 带引用的源对象构建后，数据集里有图；显式声明同标签时用显式的 | 做 |

## E. 细胞轮廓

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-401 | **细胞轮廓**：section 的数据带有细胞的分割多边形（Seurat 导出的 Xenium、Vizgen、CosMx 的 `boundaries`：`cell_barcode`、`x`、`y`、`part`，一环的顶点连续排）时，画在点的下面，颜色与点一致（按组、按表达或任何别的着色），选区之外的变暗，悬停的细胞和选中的细胞加圈 | `49c8dbdd1`；`cv_spatial_outlines`、`drawCellOutlines` | Viewer、引擎 | 扩展 SPT-901（基线的"细胞边界"：浏览器有绘制代码但页面里没有入口）、SP-05 | Xenium Prime 5K 示范数据（63,162 个细胞、1,577,979 个顶点）：放大到细胞够宽时每个细胞一个多边形，颜色等于点的颜色；换着色列后多边形的颜色跟着变 | 做 |
| VIV-402 | **"Cells"按钮**：每个有轮廓的面板上，按钮在"轮廓线"（Spatial 默认）、"填充"、"关"之间循环；提示说明三种状态 | `49c8dbdd1`；`syncOutlineControls` | Viewer | 新增 | 三次点击回到起点；"关"时不画轮廓也不取轮廓资源 | 做 |
| VIV-403 | **缩放门槛与上限**：轮廓只在细胞在屏幕上至少约 4 像素宽时才画（缩小时不画，不拖慢平移）；一次最多画 30,000 个 | `49c8dbdd1`；`OUTLINE_MIN_PX`、`OUTLINE_MAX_DRAW` | Viewer | 新增 | 缩小到细胞小于门槛时没有轮廓；放大后出现；画出的数目不超过上限 | 做 |
| VIV-404 | **点轮廓内选中该细胞**：点击落在一个轮廓里就选中那个细胞，不论离它的中心多远 | `49c8dbdd1`；`outlineHit` | Viewer | 新增 | 点一个大细胞靠边的地方选中的是该细胞 | 做 |
| VIV-405 | 轮廓是一份**独立的二进制资源**，浏览器自己取，画之前才取；与点同样旋转；不足三个顶点的环丢弃；一个 section 的轮廓超过 3,000,000 个顶点时整份不显示（只显示一部分会被读成"其余细胞没有轮廓"），并在日志里说明 | `49c8dbdd1`；NEWS | 格式、Viewer | 扩展 SP-05 的 `bounds.bin`（规格 4.8）；旧上限在规格里没有 | 打开前没有轮廓资源的请求；超限的 section 不画并有说明；格式与 `bounds.bin` 的 `cell`、`start`、`xy` 三段对应 | 做 |
| VIV-406 | 轮廓在 Spatial 页和 Linked views 的 section 面板里都有（8.8.0 只有 Linked views；9.0 两页共用同一渲染模块） | 规格 8.4（单上下文、同一渲染）；旧：只在 Linked views | Viewer | 扩展 SPT-901 | 两页同一 section 的轮廓一致 | 做 |

## F. 平台与 SpatialData

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-501 | **SpatialData 的图留在存储里**：不是小的三通道图片的图（多重染色、单通道显微图、大图）不再内嵌也不再跳过，而是引用存储里 `images/<名字>` 这一组（OME-Zarr 金字塔）和由它的变换算出的范围，Viewer 分块读；`spatial_images = "reference"` 全部引用，`"auto"`（默认）小的三通道图内嵌、其余引用，也可给标签向量或 `FALSE`；存储是 `.zip` 时先解到临时目录，所以不引用 | `358b83e61`；`readSpatialDataAsSCE()`、`convertSpatialDataToCerebro()`；NEWS 8.8.0 | 引擎、R | 扩展 E-05 的 `spatial_images = "auto"` | 一个 MIBI-TOF 或小鼠肝的 SpatialData 样例：图被引用并显示；`.zip` 存储的图内嵌或提示 | 做 |
| VIV-502 | **SpatialData 的多个坐标系**：一个图和一个区域在它们共有的任何一个坐标系里相遇，不只是各自列出的第一个（Visium HD 4.0.1 把自己的坐标系排在分割所在的前面，旧版找不到它的 hires 和 lowres 图）；两个区域共有的坐标系视为含糊而不用；`affine` 变换按它指名的轴读 | `c67c51f1e`；NEWS 8.8.0 | 引擎 | 新增 | Visium HD 小鼠脑（84,031 个细胞）：两张图都放在 `0..21318 × 0..19513`；Vizgen MERFISH 小鼠脑存储可用 | 做 |
| VIV-503 | **同一坐标系里的几种区域合成一个 section**（SpaceM：细胞和烧蚀点）：名字取自坐标系，坐标取自该系，这块玻片的图就能放在它们下面；区域是 labels 元素时坐标取自各 mask 的中心（读 mask 本身，表自带的质心列在源图的坐标系里，不在 mask 的坐标系里）；没有位置的细胞丢掉并说明 | `761b8f6e6`；NEWS 8.8.0 | 引擎 | 新增 | SpaceM HeLa/NIH3T3：玻片上 DAPI 在细胞位置比随机位置亮 7 倍；把细胞移 20 个像素后降到随机水平 | 做 |
| VIV-504 | **只读表里的某些区域**：`readSpatialDataAsSCE(regions = )` 和 `convertSpatialDataToCerebro(regions = )` 取表里 `region` 列的一部分（例如只要细胞不要烧蚀点） | `761b8f6e6`；`man/readSpatialDataAsSCE.Rd` | 引擎、R | 新增 | 只取细胞区域时，细胞数等于该区域的行数 | 做 |
| VIV-505 | **细胞是分割 mask 的 SpatialData**（MIBI-TOF、IMC：表注释一个 labels 元素，不是 shapes）：它们的图也放好；此前被丢掉 | `f32043f4a`；NEWS 8.8.0 | 引擎 | 新增 | SpatialData 的 MIBI-TOF 和小鼠肝样例（6,432×6,432 单通道图，引用）：图出现在细胞后面 | 做 |
| VIV-506 | **Xenium V1**：`morphology.ome.tif` 和 `morphology_focus/`：16 位、JPEG 2000、金字塔，原样使用 | `aa7792394`；vignette 的仪器表 | 引擎、Viewer | 新增 | 小鼠脑 CTX_HP 的 2.1 GB 图（25,640×16,652，七层）打开并与细胞对齐 | 做 |
| VIV-507 | **Xenium Prime 5K**：四个单通道文件组成一个多文件 OME-TIFF（DAPI、边界染色、18S、αSMA/Vimentin，34,154×23,912，0.2125 µm，uint16，金字塔），给第一个文件（主文件）读其余 | `49c8dbdd1`；`xenium5k.ATTRIBUTION.md` | 引擎、Viewer | 新增 | 四通道可见，名字与来源说明一致 | 做 |
| VIV-508 | **Xenium 2.0**：H&E `*_he_image.ome.tif`（逐行条带）配 `*_imagealignment.csv`，用 `alignment` 放置 | `2a751737c`、`b91474300`；vignette | 引擎、Viewer | 新增 | 人肺样例：H&E 与细胞对齐 | 做 |
| VIV-509 | **Akoya PhenoCycler/Vectra/PhenoImager**：`.qptiff`，或它的 OME-TIFF 导出，原样使用（同 VIV-016） | `f32043f4a` | 引擎 | 新增 | 同 VIV-016 | 做 |
| VIV-510 | **Lunaphore COMET、RareCyte Orion**（OME-TIFF）：原样使用；旧说明里标"仅格式"（没有拿这两种仪器的真文件试过） | vignette 仪器表 | 引擎 | 新增 | 没有真文件时用符合格式的合成夹具，并在文档里照旧写"仅格式" | 做 |
| VIV-511 | **IMC、MIBI-TOF**：steinbock 导出的 OME-TIFF 和 SpatialData 里的图原样使用 | vignette；`358b83e61` | 引擎 | 新增 | 同 VIV-505 | 做 |
| VIV-512 | **Visium、Visium HD**：输出里的小 PNG 照旧；全分辨率 H&E 是用户自己的 TIFF，给 PNG 或它的金字塔副本 | vignette 仪器表 | 引擎 | 同基线（PNG）；TIFF 为新增 | Visium 样例用 PNG 不变；金字塔 TIFF 副本能显示 | 做 |
| VIV-513 | **Stereo-seq** ssDNA TIFF：要先转一次金字塔 TIFF（读入时的报错说明怎么转，同 VIV-008）；**Slide-seq、Curio** 没有图，什么都不用做 | vignette 仪器表 | 引擎 | 新增 | 非金字塔 ssDNA 图得到 VIV-008 的报错 | 做 |
| VIV-514 | **CosMx**：每个视野一张 `CellComposite`（或 `CellOverlay`）JPEG（5472×3648），配 `fov_positions_file.csv`，每视野一个引用（VIV-310）；这些是普通 JPEG，不是金字塔，所以走普通图片的路径，但带区域归属 | `db33017e3`；vignette | 引擎 | 扩展 SPT-008 | Lung13 的 20 个视野各一张图；图的名字与 `fov_positions_file.csv` 的视野号对应 | 做 |
| VIV-515 | **转换指南**：对不是金字塔的图说明怎么转一次：`bioformats2raw input.ext image.zarr`（可直接使用）、`raw2ometiff image.zarr image.ome.tif`、`vips tiffsave input.tif output.tif --tile --pyramid --compression deflate --bigtiff`、Python 的 `tifffile`（`subifds`、`tile`）；指南进用户文档，命令也写进 VIV-008 的报错 | `f32043f4a`、`9ccbc7c30`；vignette | 文档 | 新增 | 用户文档里有这一节；报错信息里有命令 | 做 |
| VIV-516 | **仪器表如实写"实测到什么程度"**：每个平台标"真文件已试"或"仅格式"，不夸大（旧表：Xenium、Xenium 2.0、Akoya、MIBI-TOF 通过 SpatialData、MERSCOPE、CosMx 为真文件；COMET、Orion、Visium 的 TIFF、Stereo-seq 为仅格式） | `9ccbc7c30`；vignette | 文档 | 新增 | 用户文档的仪器表与本清单一致，每格有依据 | 做 |

## G. 网上的图像与后台读取

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-601 | **网上的 OME-TIFF**：图的路径可以是 `http(s)` 地址（多文件 OME-TIFF 给主文件的地址；OME-Zarr 存储给存储的地址）。Viewer 用 HTTP 范围请求读 TIFF 的目录和视野内的瓦片（服务器必须发 `Accept-Ranges: bytes`），Zarr 的元数据和块当文件读；不下载、不拷贝，几 GB 的图直接打开；只用 base R，不加新包 | `358b83e61`；NEWS 8.8.0 "Images on the web" | 引擎、Viewer | 新增 | Vanderbilt 肾图（8.4 GB，52660×36040，4 通道，Viv 示范桶）能打开，磁盘上没有拷贝 | 做 |
| VIV-602 | **只读允许的主机**：App 只从被告知的主机取图（`remote_image_hosts = "images.example.org"`，只写主机名，不带协议、端口或路径）；别的主机，或地址里带用户名口令，一律不读 | `358b83e61`；`viewerAuthorizedRemoteImage` | Viewer | 新增 | 不在名单里的地址不发任何出站请求；带 `user:pass@` 的地址在声明时就被拒绝 | 做 |
| VIV-603 | 文件夹形式的 TIFF 不能是远程的（网页服务器不列目录），报错让用户改用主文件 | `358b83e61` | 引擎 | 新增 | 远程文件夹地址有明确报错 | 做 |
| VIV-604 | **远程瓦片在后台进程里读**：三个后台 R 进程（mirai daemons）各自记住读过的目录，取瓦片时 Viewer 自己的进程不被占住：图的瓦片每块 2 至 9 秒时，别的请求仍在 50 至 80 毫秒内答，本地图 30 至 300 毫秒打开；没有 mirai 时回到在进程内读 | `df08b4cf1`；`.viewerRemoteTiles`、`.omeTiffTileHandler(async=)` | Viewer | 新增 | 打开远程大图期间，另一个会话的统计页响应不慢于空闲时的 +10%；Viewer 进程最长停顿很短（旧：0.05 秒） | 做 |
| VIV-605 | **提前读**：数据集被选中时，其 `spatial_images` 里列的远程地址所需的东西（HEAD 请求和文件的目录链）就在后台进程里读，打开图时等这次读的结果而不是重读；旧：Vanderbilt 8.4 GB 图在 Viewer 进程里要停 3.5 秒，改后最长停顿 0.05 秒、打开 0 秒；只在对象的引用里出现的地址，仍在第一次显示时才读 | `67ee30622`、`99f005820`；NEWS | Viewer | 新增 | 选中数据集后日志里有提前读；再打开图时无目录请求 | 做 |
| VIV-606 | 远程文件的状态（大小、修改时间）缓存 5 分钟；本地图只在大小和修改时间仍与描述一致时才送瓦片（改过就 404）；远程不逐瓦片再问 | `358b83e61`；`viewerRemoteStat`、`.omeTiffTileHandler` | Viewer | 新增 | 改写本地图文件后该图的瓦片请求得到 404 并提示图已变 | 做 |
| VIV-607 | 远程读的块与上限：目录链按 256 KiB 一块读；Zarr 的单个元数据或块文件大于 200 MB 时拒绝（"比一块图应有的大"） | `.omeRemoteOpen`、`.omeRemoteGet` | Viewer | 新增 | 超限的文件有明确报错 | 做 |

## H. Builder

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-701 | **按本机路径挂 OME-TIFF**：Builder 里"Choose file on this computer"开系统文件对话框（png、jpg、jpeg、tif、tiff）；选中的 TIFF 保留它自己的路径（不上传、不拷进会话），由 Viewer 的读取器描述，在对齐画布上用 Viewer 的瓦片渲染器预览（经会话的瓦片地址） | `cf70b23c1`；`builder_read_ome_tiff` | Builder | 扩展 BI-F21（旧：TIFF 不读，提示转格式）、BI-P03 | 选一个几 GB 的 OME-TIFF：预览里出现，会话目录里没有它的拷贝 | 做（与旧 Builder 对等；2026-12-13 起 Builder 的最小形态） |
| VIV-702 | 构建时原样拷贝：产物里是 `.tiff`，做大小和 MD5 核对；文件大小上限默认不限（`BUILDER_IMAGE_MAX_BYTES = Inf`），配置了上限时超过报"超过配置的文件大小上限" | `cf70b23c1`；`builder_verify_crb` | Builder、引擎 | 扩展 BI-F21 | 构建后数据集里图的字节数与 MD5 等于源文件 | 做 |
| VIV-703 | 读不了的 TIFF 在 Builder 里显示读取器的原因（同 K 域），而不是笼统的"不支持"；读失败的图进问题列表（阻塞），说明怎么转 | `cf70b23c1`；BI-X03 | Builder | 改 BI-X03（旧：TIFF 一律拒绝并提示转格式） | 一个不支持压缩的 TIFF 在问题列表里有读取器的原因 | 做 |
| VIV-704 | **Builder 里也能给多文件和文件夹、Zarr、网址**：旧 Builder 只收单个 TIFF 文件，多文件 OME-TIFF 明说"Builder 还不装，请用 `createShinyApp(spatial_images=)`"；9.0 只有一个引擎、三个入口（规格决定 16），Builder 与函数入口能力一致，所以选文件或选文件夹、给 Zarr 存储、粘贴网址都要能做 | `aa7792394`（旧限制）；规格决定 16 | Builder、引擎 | 新增（旧 Builder 没有，旧 R 函数有） | 在 Builder 里选 Xenium 的 `morphology_focus` 文件夹和 OME-Zarr 存储，预览里出现多通道图；粘贴允许主机上的 OME-TIFF 地址能预览 | 引擎、配方、R 接口：做；**Builder 界面：9.0 不做**（所有者已认可，2026-12-13，backlog B7；旧 Builder 本来也不收这些） |
| VIV-705 | **Builder 里设置作者预设**：预览的通道面板（同 VIV-102 至 VIV-108）改的颜色、显隐、窗口、色图，可以存为数据集的作者预设（旧：只能用 R 的 `channels =` 写） | 旧 `channels=` 描述符；规格 6.11（预览与最终显示一致） | Builder | 新增 | 在预览里调好通道，构建后的数据集第一次打开就是这个样子 | 配方 `channels` 和 R 接口：做；**Builder 界面：9.0 不做**（所有者已认可，2026-12-13，backlog B7；旧 Builder 本来也不能设） |
| VIV-706 | **Builder 里输入配准**：配准矩阵（3×3 或 csv 文件，含 Xenium 的 `*_imagealignment.csv`）和区域归属（区域列与取值）可以在 Builder 里给，结果是配方里的字段 | `2a751737c`、`db33017e3`；旧：只能由 R 函数给 | Builder、引擎 | 新增 | 给了 Xenium 2.0 的 csv 后预览里 H&E 与细胞对齐 | 配方 `registration`、`region` 和 R 接口：做；**Builder 界面：9.0 不做**（所有者已认可，2026-12-13，backlog B7；旧 Builder 本来也不能设） |
| VIV-707 | Builder 的对齐预览与 Viewer 同一渲染（同一份瓦片渲染和 JPEG 2000 解码器）：同一组参数两边逐像素一致 | `cf70b23c1`、`aa7792394`；规格决定 22 | Builder | 扩展 B-13 的"预览与最终一致" | 固定视口截图比对 | 做 |
| VIV-708 | 图像描述（宽高、通道、像素大小、层）在添加图时读出并显示给用户（尺寸、通道数、是否 RGB、是否多文件/远程），构建前就能看到 | `cf70b23c1`；`readOmeTiffInfo` | Builder | 扩展 BI-F21 的"记录宽、高、字节数" | 添加后看到通道数和像素大小；通道名和颜色按文件里的显示；有 Z 或 T 轴时预览里能切换 | 做（最小形态里的"自动识别并显示"） |

## I. R 公开函数与作者接口

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-801 | **`readOmeTiffInfo(path)`**（导出）：不读像素，返回 `width`、`height`、`dtype`、`rgb`、`channels`（名字和颜色）、`physical_size`（`x`、`y`、`unit`，有 z 间距时还有 `z`）、`size_z`、`size_t`、`levels`（每层宽高和瓦片尺寸，最大的在前）；路径可以是 `.ome.tif(f)`、`.tif(f)`、`.qptiff`、`http(s)` 地址、文件夹、`*.companion.ome`、OME-Zarr 文件夹 | `d8786b945` 起；`R/ome_tiff.R`、`man/readOmeTiffInfo.Rd` | R | 新增 | 对 Viv 的夹具和 Xenium 图，返回值与文件一致，耗时与文件大小基本无关 | 做 |
| VIV-802 | **`spatialImageReference(path, bounds, channels, label, alignment, roi_field, roi_value)`**（导出）：生成对象里的图引用；路径相对对象所在目录；`roi_field` 与 `roi_value` 必须成对；`label` 非空 | `677f54961`、`db33017e3`；`R/spatial_image_reference.R` | R | 新增 | 示例里的调用返回可写进对象的引用；错误参数各有错误信息 | 做 |
| VIV-803 | **描述符**：`spatial_images` 里叶子可以是路径，或 `list(path, bounds, channels, alignment, roi_field, roi_value)`；`channels` 只对 TIFF 图（旧）有效，9.0 对所有瓦片图有效，对 PNG/JPEG 给了要报错；9.0 里这些字段在配方 `spatial.images` 和导出函数 `exportFromSeurat(spatial_images=)` 里（`createShinyApp()` 不再收，规格 6.7） | `d8786b945` 起；`createShinyApp.Rd` | R、引擎 | 扩展 BI-P03 | 同一描述符经配方和经函数得到字节相同的数据集 | 做 |
| VIV-804 | **允许的主机选项**：旧 `createShinyApp(cerebro_options = list(remote_image_hosts = …))` 和 `options(cerebro.remote_image_hosts = …)`；9.0 里 `cerebro_options` 取消（`shell.md` 第 10 行），所以改成有类型的参数：配方 `output.remote_image_hosts`（主机名数组）和 `launchCerebro(remote_image_hosts = )` | `358b83e61`；规格 6.5.1 | R、引擎 | 新增（并改了旧参数的位置） | 配方里写的主机写进 `config.json`；`launchCerebro()` 的参数与选项两条路径效果一致 | 做 |
| VIV-805 | `readSpatialDataAsSCE(spatial_images=, regions=)`、`convertSpatialDataToCerebro()` 的新参数（VIV-501、VIV-504），保留名字 | `358b83e61`、`761b8f6e6` | R | 扩展 E-05、X-06 | 见 VIV-501、VIV-504 | 做 |
| VIV-806 | 对象里存图引用后，对象的读写保持引用（旧：另存的对象保留配准矩阵）；9.0 没有 `Cerebro` 类，这条落在源适配器：Seurat、SCE、SpatialData 里的引用被 `ingest` 读到并写进数据集 | `2a751737c`；测试"a saved object keeps the alignment of a referenced image" | 引擎 | 新增 | 带 `alignment` 的引用经导出后数据集里的 `affine` 正确 | 做 |
| VIV-807 | 演示启动器：`Rscript run-demo.R --data=xenium`（只下载 2.1 GB 的形态学图并挂到 Xenium 示范数据集，作为 "Mouse brain (Xenium)" 的第二个底图，紧挨 PNG）和 `--data=xenium5k`（见 VIV-1102）；9.0 里对应 `downloadDemoData()` 与 A-03 的演示数据 | `aa7792394`、`49c8dbdd1`；`run-demo.R`、`inst/app.R` | R | 新增 | 命令能下载校验大小和 MD5 后构建；演示数据在 App 里按预期出现 | 做 |

## J. 页面范围、网格、状态、分享

| 编号 | 能力 | 来源 | 端 | 与基线 | 验收线索 | 9.0 |
|---|---|---|---|---|---|---|
| VIV-901 | 瓦片图作为 **Spatial 页单 section 视图**的背景："Background image"下拉里与别的图并列，选中才取，选一张或不选；对齐、不透明度、显隐同 SPT-021 至 SPT-025 | `d8786b945`；`spatial_background_render_payload` | Viewer | 扩展 SPT-021 | 同 VIV-001、VIV-304 | 做 |
| VIV-902 | 瓦片图作为 **Linked views 的 section 面板**背景（受"背景图"开关、按 section 各选一张）；一个 OME-Zarr 或文件夹形式的图在 Linked views 里不再因"找文件"失败而不显示 | `d8786b945`、`761b8f6e6`；LNK-071 | Viewer | 扩展 LNK-071 | Linked views 里选两个 section，各自显示自己的瓦片图 | 做 |
| VIV-903 | **section 网格里的瓦片图**：每个 section 面板各选自己的图，网格里最多同时显示的面板内都有瓦片图；59 个 section 的网格不会同时去取所有 section 的瓦片（只取视口内的），瓦片纹理在一个上下文里按字节数淘汰。8.8.0 分支没有网格（网格在基线的后续提交里），9.0 两者要一起工作 | 规格 10.4 P-C8、P-C9；SPT-002 | Viewer | 新增（组合） | CosMx 8 个 section 的网格里每个 section 显示自己的图；滚出视口的 section 不再请求瓦片 | 做 |
| VIV-904 | 同一图在多个面板（Spatial 页和 Linked views 的同一 section，或克隆面板）里共用同一份已取的瓦片，不重复取、不重复解码 | `omeRenderer` 按 section 与地址共用 | Viewer | 新增 | 同一图在两个面板时请求只有一份 | 做 |
| VIV-905 | 图片相关的页面说明：对齐设置里的作用范围提示（现在调的是哪个 section 的图），通道设置作用于哪个面板的图 | SPT-025 | Viewer | 扩展 SPT-025 | 点另一个 section 面板后通道面板切到该图 | 做 |
| VIV-906 | **没有 WebGL2 时**：保留旧的 CPU 合成后备（"没有 WebGL 2 的浏览器用 CPU 循环，像素相同"）。9.0 里它是 `render` 的 Canvas 2D 后端（规格 8.7、决定 8，2026-12-13 所有者决定保留），实现同一个 `Renderer` 接口：只合成视野内的瓦片，按屏幕分辨率逐通道加色，慢但画得出；通道控件、Z/T、概览、拆分、轮廓照常可用，只是一次最多合成 8 个通道、点数有上限（限制写在规格 8.7）；CPU 模拟 WebGL2（SwiftShader、WARP）仍走 WebGL2 路径 | `aa7792394`；规格 8.7；任务 FP-11 | Viewer | 新增（旧版有 CPU 路径，此处是对等） | 用 Chrome 参数禁用 WebGL2 后，打开带图的小数据集：图和通道设置能显示；改通道设置后画面更新（慢可以） | 做 |
| VIV-907 | 导出图片（PNG）时包含瓦片图当前所显示的内容；导出的图中通道设置与屏幕一致 | 基线 C-04 的导出 + 本组 | Viewer | 扩展 C-04 | 导出的 PNG 在底图区域与屏幕像素一致 | 做 |
| VIV-908 | 数据集切换时释放上一个数据集的图像渲染器和瓦片，并取消未完成的瓦片请求 | `d8786b945`（`omeRenderers.clear()`）；规格 W-04 | Viewer | 新增 | 切换数据集后旧图的请求被取消，内存下降 | 做 |

## K. 错误提示与限制

写明旧实现遇到每种情形怎么说；9.0 的信息可以改文字，但每种情形都要有一条说明原因和怎么办的信息（Builder 里进问题列表，函数入口抛错，Viewer 面板里写"背景不可用"）。

| 编号 | 情形 | 旧提示（要点） | 9.0 | 端 |
|---|---|---|---|---|
| VIV-1001 | 文件不是 TIFF、目录损坏、数据比文件长 | "Not a TIFF file."、"The TIFF file has a corrupt directory."、"The TIFF file ends before its data do." | 做 | 引擎 |
| VIV-1002 | 样本类型不支持（如 64 位） | "stores N-bit samples of format F; supported are 8-, 16- and 32-bit integers and 32-bit floats." | 做 | 引擎 |
| VIV-1003 | 压缩不支持 | "uses TIFF compression N, which the viewer cannot decode. Re-export it with no compression, LZW, Deflate/ZLIB, JPEG 2000 (grey) or (8-bit RGB) JPEG." | 做 | 引擎 |
| VIV-1004 | 每像素样本数不支持（只支持 1 个，或 8 位 RGB） | "stores N samples per pixel; supported are one (a plane per channel) or 8-bit RGB." | 做 | 引擎 |
| VIV-1005 | RGB 存成分开的平面 | "stores RGB as separate planes; re-export it interleaved (chunky)." | 做 | 引擎 |
| VIV-1006 | 预测器不是 1 或 2（浮点预测器） | "re-export it without the floating-point predictor." | 做 | 引擎 |
| VIV-1007 | JPEG 瓦片不是 8 位；JPEG 2000 瓦片有多个样本、是有符号或浮点或 RGB | "stores JPEG tiles that are not 8-bit."、"stores JPEG 2000 tiles … only one grey plane per channel is supported."、"supported are 8- and 16-bit unsigned integers." | 做 | 引擎 |
| VIV-1008 | 没有图像目录、目录成环、平面没有宽高或没有瓦片/条带 | "has no image directories."、"has a directory loop."、"has a plane without a width or height / without tiles or strips." | 做 | 引擎 |
| VIV-1009 | 声明的平面比文件里的多（文件可能不完整）；没有图像描述 | "declares more planes than it holds; it may be incomplete."、"has no image description." | 做 | 引擎 |
| VIV-1010 | 多文件：缺伴随文件；只含像素的文件找不到主文件；文件夹里没有 TIFF；文件大小或类型不同；RGB 与别的合成 | "… `name` must sit next to it."、"holds pixels only; its description is in `master`, which must sit next to it."、"holds no TIFF files."、"has files of different sizes or pixel types."、"is an RGB image, which cannot be combined with other files as channels." | 做 | 引擎 |
| VIV-1011 | 无缩小副本且最小层超过 400 个瓦片 | "has no small copy of itself: …Convert it once to a pyramidal OME-TIFF or OME-Zarr (bioformats2raw and raw2ometiff, or vips tiffsave --tile --pyramid)." | 做 | 引擎 |
| VIV-1012 | 通道预设：点了不存在的通道；颜色不合法；`visible`、`min`、`max`、`label`、`colormap` 的类型或取值不对；`min` 不小于 `max`；出现未知键 | "has no channel `X`; it has A, B."、"channel `X` has an invalid colour."、"… min must be below max."、"… colormap must be one of …"、"… settings must be a list of color, visible, min, max, label, colormap." | 做 | 引擎 |
| VIV-1013 | Zarr：没有 multiscales、没有层、层没有数组、轴不是以 y、x 结尾、层尺寸或类型不同、层顺序乱、有过滤器、Fortran 顺序、64 位整数、不支持的编解码器（含分片）、块比形状短 | "has no multiscales description."、"must have the axes y and x last"、"has Zarr filters, which are not supported."、"is stored in Fortran order."、"has 64-bit integer samples."、"uses the Zarr codec `X`; supported are bytes, zstd, gzip, blosc and crc32c"、"A Zarr chunk is shorter than its shape says." | 做 | 引擎 |
| VIV-1014 | Blosc：不是 c-blosc 1 格式、截断、压缩器不是 lz4/zstd/zlib、位洗牌、delta 过滤 | "This Zarr store uses Blosc with the `X` compressor, which is not supported (lz4, zstd and zlib are)." 等 | 做 | 引擎 |
| VIV-1015 | 浏览器不能解 Deflate（没有 `DecompressionStream`） | "This browser cannot decompress Deflate tiles." | 做 | Viewer |
| VIV-1016 | 远程：连不上、HTTP 状态不是 200、不报大小、不接受范围请求、主机不在允许名单、地址带用户名口令、文件比一块应有的大 | "Cannot reach `url`: …"、"answered HTTP N; a TIFF file was expected."、"does not say how large it is."、"does not accept range requests, which reading a large image in tiles needs."、"is read from `url`, which is not one of the hosts the app may read images from; name it in …"、"must be a file or an http(s) address without user or password."、"is larger than a chunk of an image should be." | 做 | 引擎、Viewer |
| VIV-1017 | 描述符：叶子没有 `path`；标签空或重复；路径不是文件或文件夹；扩展名不是 png、jpg、jpeg、svg、TIFF；对 PNG/JPEG 给了 `channels`；未知数据集或 section；`remote_image_hosts` 不是主机名 | "must contain `path` and optional `bounds`."、"labels must be unique."、"must use a png, jpg, jpeg, svg, or (OME-)TIFF file."、"sets `channels`, which only (OME-)TIFF images have."、"`remote_image_hosts` must be host names such as `images.example.org`, without scheme, port or path." | 做 | 引擎 |
| VIV-1018 | 把 TIFF 内嵌进对象被拒绝，说明改用 `spatial_images`（图是文件，分块读）；9.0 里这条变成"对象里的 TIFF 作为引用处理" | "is a (OME-)TIFF, which is not embedded in a .crb file. Attach it with createShinyApp(spatial_images = ...) instead…" | 做（改写） | 引擎 |
| VIV-1019 | Viewer 里图读不出来时：面板提示"背景不可用：<section>"，日志写原因；未授权的路径或主机的图被拒绝并记一条 | `Background unavailable: …`、`[spatial] remote image not readable: …`、`[spatial] rejected unauthorized background image` | 做 | Viewer |
| VIV-1020 | 限制（旧实现的已知边界，9.0 要么去掉要么照写进文档）：QPTIFF 最后一级是条带不用；文件夹形式的 TIFF 不能远程；`.zip` 的 SpatialData 里的图不能引用；JPEG 2000 只支持 8、16 位无符号灰度；一次瓦片请求最多 64 个通道；一次绘制要的瓦片超过 256 个时改用更粗的层；同时在途的瓦片请求最多 6 个；轮廓超过 3,000,000 个顶点整份不显示 | 各条 `NEWS` 和常量 | 做（逐条写进用户文档，常量进规格或清单） | 文档 |
| VIV-1021 | **旧分支修过的缺陷要有回归测试**：Xenium 对齐文件方向反了（`b91474300`）；SpatialData 只认各自列出的第一个坐标系（`c67c51f1e`）；CosMx 首次放置图上下反了（`db33017e3`）；Linked views 的文件夹背景找文件而不是取瓦片地址（`761b8f6e6`）；远程待读列表用了顶层 `$<-` 赋值（`99f005820`）；多个文件各自描述整组时把通道重复计数（`49c8dbdd1`） | 对应提交 | 做 | 测试 |

## L. 演示与验收数据

数据都要**走官方读取路径**得到输入（用厂商发布的文件、Seurat 的 `LoadXenium()` 之类、`spatialdata-io`），不用私有的中间对象（见 `todo.md` FP-09 的做法）。"本机已有"指 `C:\Users\wangx\Projects\data\large-examples`（只读）。

**获取流程（所有者 2026-12-13 决定）**：先用本机已有的数据和按官方读取路径构造的小图，覆盖尽量多的功能；表里写"没有"的，下载前逐个把文件名、来源、大小告诉所有者，**等明确同意才下载**，一律不自己下载；有更小的替代数据时优先用替代的；磁盘紧张，同意后下载到 `C:\Users\wangx\Projects\data\large-examples\` 下，并写进 `docs/rebuild/datasets.md`。

| 编号 | 数据 | 来源 | 本机 | 用于 |
|---|---|---|---|---|
| VIV-1101 | **Xenium 小鼠脑形态学图**：`Xenium_V1_FF_Mouse_Brain_Coronal_Subset_CTX_HP_morphology.ome.tif`，2,136,455,319 字节，MD5 `f4cf6eb8469b95df228c089e63092b7e`，BigTIFF，25,640×16,652，0.2125 µm，uint16，1,024 的 JPEG 2000 瓦片，七层；由 `run-demo.R --data=xenium` 下载，挂到 "Mouse brain (Xenium)" 的第二个底图 | `aa7792394`；`data-raw/large-demo/prepare_viewer_xenium_image.R`、`xenium-image.ATTRIBUTION.md` | **没有**，要下载 2.1 GB | VIV-005、105、302、301 的验收和性能 |
| VIV-1102 | **Xenium Prime 5K 小鼠脑示范数据集**（`--data=xenium5k`）：63,162 个细胞、5,006 个基因、26 个图聚类、细胞多边形 1,577,979 个顶点、四通道形态学图（多文件 OME-TIFF）；原始包 5,786,076,936 字节，MD5 `2689ba7a7be7b73d70484a6aa9211e13`，不解压 3.7 GB 的转录本；数据集标签 `Mouse brain 5K (Xenium Prime)`，空间条目 `fov`，背景 `Morphology (4 channels)` | `49c8dbdd1`；`prepare_viewer_xenium5k_data.R`、`xenium5k.ATTRIBUTION.md`、`DATASETS.md` | **有**：`xenium-prime/source/outs.zip`（里面有 `morphology_focus_000{0..3}.ome.tif`、`cells.zarr.zip`、`cell_boundaries.parquet`，还有 4.7 GB 的 `morphology.ome.tif`）；`xenium-prime/builder/xenium_prime_seurat.rds` 是 Seurat 对象（63,162 个细胞），图在 `builder/morphology.png` | VIV-009、101、105、401 的验收；与 8.8.0 对照的性能 |
| VIV-1103 | **Viv 的小测试文件**：Bio-Formats 写的 OME-TIFF、每通道一个 TIFF 的文件夹、OME-Zarr 0.1、0.4、0.5，Viv 的 MIT 许可；以及 JPEG 2000 的两个小夹具 | `tests/testthat/fixtures/viv/`、`fixtures/j2k/`（8.8.0 分支） | 在旧分支里（只读） | 读取的单元和契约测试；许可文件随夹具走 |
| VIV-1104 | **CosMx NSCLC Lung13**：82,843 个细胞、20 个视野、每视野 5472×3648 的 JPEG；`Lung13_fov_positions_file.csv` | `db33017e3`；vignette | **有**：`cosmx/source/Lung13_SMI_Flat_data.tar.gz`（压缩包里图文件夹叫 `CellOverlay/CellOverlay_F0xx.jpg`，旧说明写的是 `CellComposite`，**要核对**）；`cosmx/builder/` 的 Seurat 对象有 8 个 section | VIV-310、514 |
| VIV-1105 | **Vanderbilt 肾图**（Viv 示范桶）：8.4 GB，52660×36040，4 通道，远程 | `358b83e61`、`df08b4cf1` | 没有（远程） | VIV-601 至 605；旧分支的远程耗时对比 |
| VIV-1106 | **Akoya LuCa-7color**（`.qptiff`，2.1 GB，5 个波段）及它的 OME-TIFF 转换 | `f32043f4a` | **没有**，要下载 | VIV-016 |
| VIV-1107 | **Vizgen MERSCOPE 开放样例的裁切**：1,179 个细胞、3,704×3,704 的四种染色马赛克、`micron_to_mosaic_pixel_transform.csv` | `6f971d226` | **没有** | VIV-309、307 |
| VIV-1108 | **Xenium 2.0 人肺 H&E**：`Xenium_V1_humanLung_he_image.ome.tif` 与 `_imagealignment.csv` | `2a751737c`、`b91474300` | **没有** | VIV-306、508 |
| VIV-1109 | **SpatialData 样例**：Visium HD 小鼠脑（84,031 个细胞）、Vizgen MERFISH 小鼠脑、SpaceM HeLa/NIH3T3、MIBI-TOF、小鼠肝（6,432×6,432 单通道图） | `c67c51f1e`、`761b8f6e6`、`f32043f4a` | 本机有 `visium-mouse_brain`（4 个 Visium 切片的 SpatialData `.zip`，小图内嵌）；其余**没有** | VIV-501 至 505 |
| VIV-1110 | **多 section 空间数据集**（日常回归）：`eae`（52 个 section，图在 `.pictures/`）、`ms`（Xenium，6 个 section）、`allen`（59 个 section）、`cosmx`（8 个）；用来验网格里瓦片图的取数范围 | `datasets.md` | **有** | VIV-903、性能 |
| VIV-1111 | 缺的数据**按"走官方读取路径"构造**：没有真文件的格式（COMET、Orion、Stereo-seq）用 `tifffile`、`vips`、`bioformats2raw` 之类官方工具从公开图像写出符合格式的夹具，不用我们私有的写法；构造脚本放进 `tools/`，来源与许可写进 `datasets.md` | 本任务 | — | VIV-510、513 |

---

## 与基线功能的关系（汇总）

| 基线条目 | 本清单里的扩展 |
|---|---|
| SPT-021（底图）、SPT-022（两个图片来源） | VIV-001、101 至 114、301、901；底图现在有三种形态：PNG/JPEG（`rgb`）、瓦片图（`tiled`，文件在数据集里）、远程瓦片图（`tiled`，只记地址） |
| SPT-023 至 SPT-025（对齐、重置、作用范围） | VIV-304、305、307、905 |
| SPT-008（ROI、分开的 ROI 各配底图） | VIV-310、311、514 |
| SPT-901（细胞边界，旧页面里没有入口） | VIV-401 至 406 |
| SPT-902（分子点） | 不在本清单（仍待确认，见 `open-questions.md` Q-003 第 1 条） |
| LNK-071（Linked views 的背景图多选） | VIV-902、903 |
| BI-F21（显微图片，TIFF 不读）、BI-X03（TIFF 被拒绝） | VIV-701 至 703、708 |
| BI-P03、BI-P04（给 section 配图与对齐） | VIV-704 至 707、803 |
| SP-05（边界与分子点）、`bounds.bin` | VIV-405 |
| C-04（导出图片） | VIV-907 |

其余全部是新增。

## 9.0 里做法变了、能力不变的几处

1. **图的存放**：旧版是 App 目录里的文件（`createShinyApp()` 拷贝）；9.0 是数据集里的资源（规格 4.8），所以 `createShinyApp(spatial_images=)`、`spatial_image_settings` 等旧参数取消，改由配方 `spatial.images` 和导出函数承担（`shell.md` 第 20、21 行）。
2. **瓦片的送法**：旧版经 Shiny 的 `registerDataObj` 在 R 里按查询串打包送出；9.0 的 `httpuv` 静态路径不支持范围请求（规格 4.7），所以瓦片经 R 的一个处理函数送出（规格 9.1 新增的一行），不走静态文件；是否会挡住别的会话由 VIV 性能任务实测，不过关时按决定 27 的改判条件改成构建时切成逐瓦片的静态文件。
3. **合成通道**：旧版有 GPU 和 CPU 两条路径；9.0 同样是两条，但 CPU 路径是 `render` 的 Canvas 2D 后端（决定 8，2026-12-13 所有者决定保留，任务 FP-11），实现同一个 `Renderer` 接口，不是第二套渲染架构。WebGL2 路径的通道合成写在着色器里，瓦片的解码在 `store` 的后台线程里，两条路径共用。
4. **自动朝向**：旧版在浏览器里首次显示时猜；9.0 同样在浏览器里算（图的亮度网格与细胞密度的相关系数，纯函数，放 `derive`），但结果可以由 Builder 存成作者预设（`flip_x`、`flip_y`），数据集有预设就不猜。规格 4.8 说"Viewer 里不得再有坐标翻转的逻辑"指的是源数据的坐标约定（写入时一次性处理），不指这个可由用户撤销的猜测。
5. **配准**：旧版把矩阵分解成对齐控件的初值加一个剪切量；9.0 清单里的 `affine` 是 6 个数，天然含剪切，控件是叠在它上面的用户变换；可观察的结果不变（图落在矩阵映射的位置，控件仍可再调，剪切不能调）。

## 留给所有者的问题

（详细和另外几条取舍见 `open-questions.md` Q-011；其中第 1、4、7 条和验收数据的获取流程已由所有者决定，2026-12-13。）

1. **VIV-906（无 WebGL2 的 CPU 合成）**：已决定保留，做成 Canvas 2D 后备（FP-11），见 VIV-906。
2. **VIV-406（轮廓在 Spatial 页也有）**：旧版只在 Linked views 里画轮廓；9.0 两页共用渲染，所以我把它放在两页。这同时让 Q-003 第 1 条里"细胞边界页面入口待确认"转为"做"（分子点仍待确认）。需所有者确认。
3. **VIV-1104 的文件夹名**：旧说明写 `CellComposite`，本机 Lung13 包里是 `CellOverlay`，不知是两个版本的包还是笔误；要所有者或试验时核对。
4. **图文件的拷贝**：已决定拷进数据集、保持自包含，流式做；配方里可选"只记路径"（默认关，9.0 不做界面）。
