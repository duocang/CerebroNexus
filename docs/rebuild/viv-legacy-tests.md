# 8.8.0 的 OME 测试迁移索引

来源为旧版 tests/testthat/test-ome-tiff.R。按原顺序列出新入口。旧的对象存储、会话 URL 及打包方式已取消，分别检查配方和清单、瓦片服务和 CNX 资源。此表是迁移索引，不表示每个旧接口仍存在。

| 旧测试 | 对应测试文件 |
|---|---|
| an OME-TIFF SubIFD pyramid is described without reading pixels | `tests/testthat/test-img-tiff.R` |
| tiles come back as their stored bytes at every level and channel | `tests/testthat/test-vapp-tile.R` |
| BigTIFF, big-endian, float and signed planes are read | `tests/testthat/test-img-tiff.R` |
| a pyramid of reduced IFDs in the main chain and strips are read | `tests/testthat/test-img-tiff.R` |
| one-row strips are grouped, and each stays one strip | `tests/testthat/test-img-tiff.R` |
| JPEG strips are grouped too, each one a complete picture | `tests/testthat/test-img-tiff.R` |
| three unnamed 8-bit channels are red, green and blue | `tests/testthat/test-img-tiff.R` |
| a plain pyramidal TIFF without OME-XML names its channels | `tests/testthat/test-img-tiff.R` |
| an RGB JPEG pyramid is one channel served as complete JPEGs | `tests/testthat/test-img-tiff.R` |
| JPEG 2000 grey planes are served as stored, other samples say what to change | `tests/testthat/test-img-tiff.R` |
| the tile address serves the JPEG 2000 decoder to the browser | `srcts/test/tile-samples.test.ts` |
| unsupported files say what to change | `tests/testthat/test-img-tiff.R` |
| channel settings choose, recolour and window channels | `tests/testthat/test-cnx-tiled-writer.R` |
| tile requests are parsed strictly and packed with their lengths | `tests/testthat/test-vapp-tile.R` |
| createShinyApp copies an OME-TIFF verbatim with its channel choices | `tests/testthat/test-cnx-tiled-writer.R` |
| spatial image manifests check TIFFs when they are declared | `tests/testthat/test-cnx-tiled.R` |
| the Viewer shows a folder of per-channel TIFF files as one image | `tests/testthat/test-img-tiff-multifile.R` |
| the Viewer describes an OME-TIFF and serves its tiles per session | `tests/testthat/test-vapp-tile.R` |
| Linked views defer an OME-TIFF to a session tile URL, never Base64 | `tests/e2e/viv/remote.e2e.mjs` |
| a folder of single-channel files is one image, a channel per file | `tests/testthat/test-img-tiff-multifile.R` |
| a folder of files that do not match, or hold nothing, says so | `tests/testthat/test-img-tiff-multifile.R` |
| a UUID-linked multi-file OME-TIFF is read from its master file | `tests/testthat/test-img-tiff-multifile.R` |
| a missing companion file of a multi-file OME-TIFF is named | `tests/testthat/test-img-tiff-multifile.R` |
| a binary-only companion is described by its master file | `tests/testthat/test-img-tiff-multifile.R` |
| Viv's test OME-TIFF and folder of channel files are read | `tests/testthat/test-img-tiff-multifile.R` |
| planes stored level by level are found with their levels | `tests/testthat/test-img-tiff.R` |
| an OME companion file names the files that hold the channels | `tests/testthat/test-img-tiff-multifile.R` |
| channels can be shown along a colour map | `tests/testthat/test-cnx-tiled-writer.R` |
| OME-Zarr 0.4 (Zarr v2, Blosc) and 0.5 (Zarr v3, Zstd) images are read | `tests/testthat/test-img-zarr.R` |
| a bioformats2raw store (OME-NGFF 0.1, no axes) is read from its first image | `tests/testthat/test-img-zarr.R` |
| the Blosc and LZ4 decoders of the OME-Zarr reader are those of R/zarr.R | `tests/testthat/test-img-zarr.R` |
| an OME-Zarr store that cannot be read says why | `tests/testthat/test-img-zarr.R` |
| the Viewer shows an OME-Zarr store like any other tiled image | `tests/testthat/test-vapp-tile.R` |
| the z and t planes of a stack are read, whatever the order of its planes | `tests/testthat/test-img-tiff.R` |
| a tile address names its z and t plane only for an image that has them | `tests/testthat/test-vapp-tile.R` |
| a folder of files that each describe the whole multi-file set is one image | `tests/testthat/test-img-tiff-multifile.R` |
| a spatial entry can reference its image instead of embedding it | `tests/testthat/test-eng-platform-images.R` |
| a referenced image is found next to its data and placed by its pixel size | `tests/testthat/test-eng-images.R` |
| bounds of an image come from its pixel size when the cells fit | `tests/testthat/test-eng-images.R` |
| createShinyApp bundles the image an object references | `tests/testthat/test-cnx-tiled-writer.R` |
| an OME-TIFF on a web server is read by range requests, as a file is | `tests/testthat/test-img-remote.R` |
| a server that cannot answer range requests is refused | `tests/testthat/test-img-remote.R` |
| images on the web are declared with their hosts, and never copied | `tests/testthat/test-vapp-tile.R` |
| Linked views describe an allowed remote image and defer its tiles | `tests/e2e/viv/remote.e2e.mjs` |
| a QPTIFF is read from its own pages: bands, levels, names, colours, pixel size | `tests/testthat/test-img-tiff.R` |
| an OME-Zarr store on the web is read like the folder it is | `tests/testthat/test-vapp-zarr-web.R` |
| a multi-file OME-TIFF on the web is read from its master file | `tests/e2e/viv/remote.e2e.mjs` |
| an image with no small copy of itself is refused, with what to do | `tests/testthat/test-eng-images.R` |
| an alignment matrix places the image: its corners are where it maps them | `tests/testthat/test-eng-images.R` |
| an alignment is checked and read from a csv file | `tests/testthat/test-eng-platform-images.R` |
| an alignment travels from the app declaration to the image's placement | `tests/testthat/test-eng-images.R` |
| a saved object keeps the alignment of a referenced image | `tests/testthat/test-eng-images.R` |
| a deferred image that is a folder gets its tile URL | `tests/e2e/viv/remote.e2e.mjs` |
| an image on the web is read ahead in the background, then opens without a request | `tests/testthat/test-vapp-tile.R` |
| a reference can belong to one region of a section | `tests/testthat/test-eng-platform-images.R` |

## 修复回归（VIV-1021）

| 旧问题 | 新测试 |
|---|---|
| Xenium 方向颠倒 | test-eng-images.R 的 platform matrices，tools/reference/platform_registration.R 对比旧版矩阵 |
| SpatialData 仅用首个坐标系 | test-eng-spatialdata-mask.R 的 two masks，各自第一个坐标系不同，第二个才重合 |
| CosMx 上下翻转 | test-eng-platform-images.R 的 top row，逐个核对 20 个 FOV 见 datasets.md |
| 联动页把 Zarr 目录当成文件 | remote.e2e.mjs 在 linked_views 下打开 store，模拟中断再恢复 |
| 远程预读队列更新失败 | test-vapp-tile.R 的 VIV-C-605，两次预读后打开只再请求图块 |
| 多文件通道重复 | test-img-tiff-multifile.R 的 whole multi-file set 及真实 Xenium Prime 5K 四通道 |

从新包根目录运行 `Rscript tools/reference/viv_compare.R <8.8.0 源码目录>`。
同一份压缩金字塔的 27 个块、三通道初始名称和颜色、两组三角形的六个顶点及配准矩阵相同。
变异检查在独立副本中将 eng_sd_labels 的匹配逻辑改回仅使用第一个坐标系，
首点由 (11,-3) 变为 (201,-101)，触发 two masks 的两个断言失败。恢复后该文件 12 项断言通过。
