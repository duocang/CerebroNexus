# R 端统计页与派生量热点评估（REL-07）

**日期**：2026-12-17  
**范围**：Viewer 运行期 R 端服务（统计页计算、派生量、HLA 网络重算、免疫组库聚合、远程瓦片服务）。

## 1. 热点分布与实测耗时

| 路径 / 模块 | 主要计算内容 | 实测耗时量级 | 瓶颈类型 | 证据 |
| --- | --- | --- | --- | --- |
| 常规统计页（Groups、Marker genes、Most expressed、Enriched pathways、Trajectory） | 读取 CNX 预计算表与元信息分组聚合 | ~10–150 ms（含 Shiny 往返） | I/O 与 JSON 序列化（数据已预计算） | `measure-viv.md`、`vp05-measure.md` |
| Immune repertoire（9 页签） | 按分组/克隆型聚合、多样性重抽样、Clone sharing | ~20–250 ms（常规数据集） | 纯 R 向量化聚合，已复用 CNX 编码 | `test-v2-module-immune.R`、`guide43.log` |
| HLA & TCR Motifs 网络重算 | 按筛选细胞与链/V 基因建图与布局 | ~100–600 ms（2,000 行成员，736 节点） | `igraph`（底层已是 C）+ R 表格过滤 | `fp10-evidence.md`、`next31/real.log` |
| 远程 TIFF 瓦片服务（`vapp_tile_service.R`） | `mirai` 后台 HTTP Range 拉取 + R 主线程 IPC 回调与 `httpuv` 写出 | 空闲 140 ms → 6 路并发 163 ms（回环 +16.5%）/ 179 ms（公网 +28.2%） | **R/httpuv 单线程事件循环与 IPC 竞争** | `measure-viv.md`、`8694de99b` |

## 2. 是否需要引入 C++ 替代的结论

**结论：当前阶段不需要在 R 端统计页引入自定义 C++ 代码。**

依据如下：
1. **散点、表达着色、空间图与轮廓渲染已完全移至浏览器 WebGL2 / TypeScript**，R 端不再承担百万级细胞的逐帧计算或矩阵切片热点。
2. **统计页核心重计算（`Matrix`、`igraph`、`qs2`、`jsonlite`）底层均已是 C/C++ 实现**，纯 R 胶水层占比低，改写为自定义 C++ 收益极小且显著增加跨平台编译与维护成本（Windows Rtools / Linux / macOS）。
3. **唯一超预算的 R 端延迟（远程瓦片 6 路并发 +16.5% / +28.2%）瓶颈在 Shiny/httpuv 单线程事件循环调度**，而非 CPU 算力；通过 C++ 无法绕过 R 主线程事件循环，后续如需进一步压缩，应考虑独立静态/瓦片反向代理（如 Nginx/Go sidecar）完全旁路 R 进程。
