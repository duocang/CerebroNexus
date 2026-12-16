# VIV-16 · 真实 Xenium Prime 5K 轮廓验收

2026-12-16，使用本机 outs.zip 中的 cell_boundaries.csv.gz，采用与原图相同的显示坐标。tools/reference/xenium_boundaries.py 依细胞名匹配，生成单独的测量副本，原 App 不变。63,162 个细胞全部命中，共 1,577,979 个顶点。WSL validateCerebro(full) 和规则检查通过。

Windows Chrome RTX 4060 D3D11 WebGL2，1400 × 900，两轮分别启动独立进程。tests/e2e/spatial/overlay-perf.e2e.mjs 的 open_ms 包含网络空闲和等待稳定。轮廓打开 2753 / 2850 ms，无轮廓 2816 / 2880 ms。两轮首屏均不画微小轮廓，缩放六次后可见 1394 个轮廓，34826 个顶点，平移 54.1 / 53.6 fps。CNX_VERIFY_XENIUM=1 另跑一轮核对原文件，点击后选区等于 bounds.bin 对应行。

用 99f005820 的 drawCellOutlines 原函数核对同一可见矩形，输入为按视窗归一化的原始包围盒，关闭屏外预取边距，ringPath 只计数。结果 1394 / 34826。该检查仅比较可见轮廓，未测旧版整个应用的性能。原始记录位于 catch/rebuild/resume33 的 old-count.cjs、old-count.log、xen-real1/2.json、xen-base1/2.json、xen-ref.json、real16validate.log。旧版整页耗时归 VIV-24。
