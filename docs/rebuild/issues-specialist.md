# 专科散点页的遗留问题与取舍（T 组）

## 0. 哪些功能没有真实数据，用 R 写入器的夹具

`large-examples/cnx` 里的十几套真实数据没有一套带 Trajectory、免疫组库、HLA 或 Trekker 内容（tcell 的 `trajectories` 为空、`immune` 为 `null`）。所以这四个页面的"与数值参考一致"只能用夹具：

| 功能 | 数据 | 说明 |
|---|---|---|
| Trajectory | `tests/specialist-fixtures/fixture-trajectory.cnx`（新引擎从 `small_trajectory.h5ad` 建出，120 细胞，6 条轨迹）；`tests/protocol-samples/tiny.cnx`（R 写入器造的，两种受支持方法加一种不受支持的） | 数值参考是旧 Viewer 对同一 `.h5ad` 抓的 |
| Clonal UMAP | （T-02 补） | |
| Motif network | （T-03 补） | |
| Trekker | （T-04 补） | |

没有大规模轨迹数据，所以大数据下的页面耗时、内存没有量。

## 1. Trajectory

1. **参考里的"状态与分组""表达指标"对 `velocity_pseudotime` 两条轨迹算了 40 个细胞一档，页面算 36。** 旧实现的这两个表数的是"有状态的细胞"（含没有 pseudotime、不在轨迹里的 12 个），`pseudotime_by_state` 数的才是轨迹里的细胞（36）。TRJ-013 和规格 4.9 都写"细胞限于有 pseudotime 的细胞"，新页面按这个，所以这两条轨迹的计数比参考小。这不是错，是旧实现自己两个口径不一致；测试对这两条断言"每格 ≤ 参考、合计 = 轨迹点数"。
2. **`variable_to_compare` 的含义。** 规格 4.5 把它定成"元数据列名"，功能清单 TRJ-020 与 `features/shell.md` 写的是"真时只列分组列"。新页面的读法：清单里这一项**有值**时，分布框的变量候选是 `state` 加全部分组列（TRJ-020 的限制），并且框一开始就落在这一列上；**为 `null`** 时候选是 `state` 加全部元数据列（不含 `cell_barcode`），起始是 `state`。契约 TRJ-C-07 的"设为 TRUE"相应读成"有值"。需要所有者确认这个读法。
3. **ksmooth 在 2 万个细胞以上汇箱。** 逐细胞的 R 做法在 10 万个细胞时 465 ms，页面里改带宽滑块每动一下就算一次，所以 2 万以上先按 x 汇成 8,192 个箱，用箱的中心代替箱里的细胞。曲线看不出区别（带宽 1 到 50 个 pseudotime 单位，远大于箱宽），但和 R 不是逐位相同。2 万个细胞以内是逐细胞的，与 R 一致（到 1e-8）。
4. **密度和 R 的 `density` 到几位相同，不是逐位。** 两边都先分箱再插值，但分箱的格子数不同，所以曲线差 < 2e-4（相对峰值 < 0.1%）。
5. **没有的外观项。** 组标签（"Group labels"）、点边框、保持方形、"拆分显示"（Split by）在新 Viewer 的 Projection、Spatial 页上都还没有，所以 Trajectory 页也没有。探针的 `controls.groupLabels`、`pointBorder`、`keepSquare` 只反映作者预设（TRJ-019）或内置默认，没有对应的开关，也没有画出效果。等 Projection 页做了再接上。
6. **没有"分享"按钮（TRJ-010）和页面头部的 Info 按钮（TRJ-018 的一部分）。** 分享要等 Linked views 的视图保存；Info 只在各节标题上有（"Distribution"、"States by group"、"Expression metrics"、设置里的 Appearance 和 Data）。
7. **"选中细胞表"的 DR_1、DR_2 等列是页面自己加的。** R 的表导出不认识这些列，所以带这几列的下载是浏览器本地生成的 CSV，不支持 Excel（Excel 会报错并提示改下 CSV）。
8. **三条下方区块都是在浏览器里算的**（密度、ksmooth、组成、小提琴）；R 没有被问到。
9. **指标列只按 `defaults.metrics` 认。** nUMI、nGene 两个标签总在（缺列时标签里写 "This data set has no such column."）；线粒体、核糖体、红细胞三个只在清单给了数值列时才有。Groups 页没有红细胞指标，这里补了；是否也给 Groups 页由 ST-03 定。
10. **三个区块的"滚动到可见才请求"用 `IntersectionObserver`，边距 200 px。** 一次跳过某个区块（例如拖滚动条）的话，被跳过的区块要滚回来才会读；测试里按顺序滚过每一块。
