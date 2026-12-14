# VIV-05：`tiled` 图片的写入器，实测与取舍

机器：Windows 11，i9-12900K，R 4.6.1，硬盘是本机 NVMe；**别的代理同时在这台机器上跑**，所以耗时只当参考，没有独占。内存是 R 进程的峰值工作集（`ps::ps_memory_info()` 的 `peak_wset`）。脚本在 `C:\Users\wangx\Projects\catch\rebuild\vw\`（`bigcopy.R`、`xen.R`），不进仓库。

## 拷贝：一遍读、一遍写，内存不随文件增长

| 文件 | 字节数 | 拷贝（秒） | 副本上的 MD5（秒） | `add_section` 总耗时（秒） | 峰值工作集（调用前 → 后，MiB） |
|---|---|---|---|---|---|
| 合成 OME-TIFF，3 GiB（头加一个远处的字节，其余是空洞） | 3,221,225,472 | 34.1 | 27.3 | 62.1 | 428.3 → 511.0 |
| Xenium Prime 5K `morphology.ome.tif`（单文件，34,154 × 23,912，13 个 z 平面，8 层，JPEG 2000） | 4,675,216,073 | 27.5 | 21.6 | 50.3 | 507.3 → 510.6（同一进程里第二次） |
| Xenium Prime 5K `morphology_focus/`（4 个文件，多文件 OME-TIFF，34,154 × 23,912，4 通道，JPEG 2000） | 1,940,621,964 | 12.9 | 9.1 | 22.5 | 336.2 → 507.3 |

- 缓冲 8 MiB（`CNX_COPY_BUFFER`）；单元测试里用计数器核对：源文件打开一次，读的字节数等于文件大小，写的字节数等于文件大小，内存里同时有的最大一块不超过缓冲（`tests/testthat/test-cnx-tiled-writer.R`，"a picture is read once and written once"）。
- **MD5 不是在拷贝时顺带算的**：R 没有能一块块喂的 MD5（规格 4.13 的说法），拷完后对副本算一遍（`tools::md5sum()`，C 里固定缓冲），耗时单列。源文件只读一遍；副本多读一遍。上表里 MD5 约占拷贝加 MD5 的 44%。要做到真正的一遍，需要新增依赖或 C 代码（`digest` 和 `openssl` 都没有可续算的接口），不在 9.0 范围内，列给所有者定。
- 4.68 GB 那个文件的内存增长（507.3 → 510.6 MiB）说明峰值不随文件大小增长；3 GiB 那一次的 83 MiB 是进程第一次分配拷贝缓冲和 MD5 之前的基数，不是文件大小造成的。
- 本机的 xenium-prime 源是 `outs.zip`（13.3 GB），里面 `morphology.ome.tif` 4.68 GB、`morphology_focus` 四个文件共 1.94 GB，合计 6.6 GB；任务里写的"5.8 GB"在本机对不上任何一个文件，数字以上表为准（VIV-25 的构建行用 4.68 GB 和 1.94 GB 两行）。
- 压缩是 JPEG 2000（34712）：R 不解码，所以两张图的通道窗口都是 `u16` 的范围 0 至 65535，`build.json` 的 `channel_windows` 记了原因。Viewer 打开后按 `derive` 里的自动对比度算真正的窗口（VIV-105）。
- `manifest` 级校验：这两个数据集 0.0 至 0.6 秒。

## 取舍

- **文件名**：单个 TIFF 一律放成 `src/image<扩展名>`；树里的文件保持原名。
- **`file_order`**：`sort(basename(成员), method = "radix")`，与 `tree` 索引的次序一致（`docs/rebuild/cnx-format.md` 8.2）。伴随文件 `*.companion.ome`（`img_open()` 的 `files` 里排在最前）也是成员，所以 `dirs` 里的文件号按它在排序后的列表里的位置数。
- **`link`**：只收单个 TIFF 文件；文件夹、多文件、Zarr 要拷。理由：只记路径的清单只有一个 `{path, bytes}`，没有地方列"目录里哪些文件"，服务端又不能靠列目录猜。
- **窗口**：Viv 的两个次序统计量（第 `ceiling(n × 0.0005)` 个和第 `floor(n × 0.9995)` 个，从 0 数），只在 R 能解码的压缩上算；其余用类型范围，并在 `build.json` 里记下。
- **Zarr 的平移**：`affine = "physical"` 才用，等于 `transform$translation`（已含各层变换），单位换成微米；缺省的 `affine` 仍是单位变换（规格 4.8）。
- **`url`**：只做语法检查，描述远程图需要 VIV-11 的远程读取器。
- **assemble**：带 `tree` 资源的片段现在能被 `cnxAssemble()` 组装（带索引文件和成员一起搬；之前遇到目录会报"cannot copy"），带 `tiled` 图的片段已有测试；引擎里的 `images` 步骤是 VIV-06。
- **新增 Suggests：`tiff`**（只在测试里用：用 libtiff 写 LZW、PackBits 的 TIFF，作为 R 里 LZW 和 PackBits 解码器的独立参照）。没有它这两个测试跳过。

## 没做或没测

- 通道窗口的计算对压缩 7（JPEG）的灰度 TIFF 和 34712（JPEG 2000）不解码。纯 R 的 LZW 解码很慢：一个 512 × 512、16 位、带噪声、LZW 压缩的单瓦片（压缩后 331 KB）约 3.7 秒（Windows，合成数据，参考值）；最粗层只有几个瓦片时可以接受，通道很多时（几十个）会拖长构建，Deflate 和未压缩没有这个问题。
- 没有和 Python 的 `tifffile`、`zarr` 做逐值比对（没有安装，需要下载则先问所有者）。

## VIV-06 配方与装配（2026-12-15）

- 位置计算沿用 eng_spatial_affine。像素、每像素 0.2 微米以及横纵各拉伸 2 和 3 倍的细胞外框分别核对。只有未指定 range 或配准时才比较细胞范围和物理范围，落在图像物理边界内才采用物理尺寸。手动调整始终最后叠加。
- 对照旧版 db33017e3 中 spatial_image_reference.R 和 spatial_image_manifest.R 的定义。固定的带剪切矩阵把 (3, 5) 映到 (18, 28)。Xenium 对图像像素使用正向矩阵后乘 0.2125，落在 (3.825, 5.95) 微米。MERSCOPE 的矩阵方向相反，从 (18, 28) 像素回到 (3, 5) 微米。测试用固定坐标独立验算。六元素配准直接表示最终坐标系中的变换。
- images 的键只看去重的文件引用。链接和远端不拷贝。单 TIFF 和多文件目录用固定缓冲拷进缓存，沿用 VIV-05 的校验取舍，源读一次，MD5 从副本另读一次。images.json 记录字节、拷贝与校验耗时。装配同卷硬链接缓存，跨卷退回普通拷贝。原始用户文件不与输出硬链接。完整构建后改图名与通道颜色，第二次命中相同缓存，源拷贝计数仍为 1，两个结果都过 full 校验。
- 读取问题沿用 BI-X03，区分 image_too_coarse、image_mismatch 与不可解码。地址在配方进入执行前拒绝，分别报告 image_url 和 image_host。远程用例不下载外部样本。
- r06a.log 缺少别的测试文件的局部帮助函数，换成直接调用 validateCerebro。r06b.log 的旧键清单断言按新增四键更新。r06e.log 核对 9 个 R 测试文件、生成类型和 TypeScript。平台源的自动发现及真实样本对照归 VIV-07、VIV-20。
