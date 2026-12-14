# Gene expression · VP-05g

与冻结的 visual-diff.md 对应。旧图在 catch/rebuild/vp/old/gene_expression，WSL 小样本新图在 catch/rebuild/resume1214/gshots4。未覆盖的旧图状态只核对操作及显示，不能作同像素结论。

| 条目 | 处理与证据 |
| --- | --- |
| GE-01 | 保留标题、副标题、Share 和 Settings。empty.png |
| GE-02 | Info 保留降维、显示和 RGB 说明，page.e2e.mjs 验证。 |
| GE-03 | Projection 复用分组下拉，有轨迹才列出轨迹组。另加 Split by，可按样本等分类列拆图。split.png |
| GE-04 | Mean expression、Separate panels 和 RGB co-expression 与选项测试一致。one.png、separate.png、rgb.png |
| GE-05 | RGB 可叠加或分三通道。channels.png |
| GE-06 | 共用基因字段，已选基因以标签展示，输入与粘贴走统一匹配。gene-preview.png、distinct.png |
| GE-07 | 每个基因一个面板时可选共享或各自色标。separate.png、distinct.png |
| GE-08 | 找不到的基因单独列出，超过九个基因回到均值并说明原因。fallback.png |
| GE-09 | 共用 RGB 字段，提示通道独立缩放，不能跨基因比较亮度。rgb.png |
| GE-10 | 设置保留三个区域并接上描边。settings.png |
| GE-11 | 选区内的操作和 PNG 在浏览器核对。没有视图 JSON 读写处理器，故隐藏对应操作与说明，共享控件随 FP-12 分支修订。share.png、selection-filtered.png |
| GE-12 | 色标移至画布上方，独立色标随 PaneHead 标题展示。分组时使用相同颜色含义，图例注明组名。split.png、distinct.png |
| GE-13 | 使用 SelectedCellsTable，保留页面自己的变量图。table-expression.png、charts-three.png |
| GE-14 | 表格标题由页面传入，默认标题留给其他页。page.e2e.mjs 按顺序核对各盒标题。 |
| GE-15 | 保留按组、按基因、选中与未选中细胞的说明。charts-three.png |
| GE-16 | 基因悬停卡继续展示分布与统计，随筛选更新。gene-preview.png |

分组先按源列顺序取实际存在的等级，分组与基因的乘积统一应用面板数限制。未使用图形加速时可通过 Show all panels 展开。绘制和点选同时排除别组细胞，分组选框测试直接核对样本编码。浏览器测试仍核对下载的 CSV 和画面中的逐行表达值。reference 比对留在 VP-05o。

WSL 1438_VP05C · gfinal unit tests 62/62, gexp4 23/23, gfp4 17/17. Original CSV selector timeout and earlier Share build error retained in gexp.log and gcheck4.log. CSV via Download menu and PNG-only Share both verified.
