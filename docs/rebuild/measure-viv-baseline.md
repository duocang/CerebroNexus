# VIV-24 旧版显微图基线

## 2026-12-16 旧版输入核对

本机已有 xenium-prime/source/outs.zip（13315451681 字节），与旧演示归档整体不同。对照 99f005820 的 .viewerXenium5kMembers，八个必要成员的文件名与解压后大小逐个相同。只解压这八个文件，生成 members.csv 保存各文件的 MD5。未取得官方小归档逐成员摘要，不能声称两个归档完全相同。

WSL，工具 `Rscript tools/perf/viv/prepare-local.R <8.8.0源码目录> <outs.zip> <新目录>`，脚本禁止触发下载。输出在 ~/tmp_cerebro/20261216_0659_inputs_Nqb1Rs/x5k。旧版读取后去掉 11 个缺分群或轮廓的细胞，剩 63162 个细胞、5006 个基因、1577979 个轮廓顶点。与本机新版测试数据的数量吻合。四个通道位于 images，供旧版测试副本的 inst/extdata/examples/spatial/xenium5k/morphology_focus 使用。未修改旧工作树。详见 resume31/prepare5k.log。

旧版 xenium-prime 默认带 PNG 预览，不能据此推算大图性能。待最终测量时用本地原图核对实际请求。所有性能项未测。本次没有下载、发布、导出交付应用或运行基准。
