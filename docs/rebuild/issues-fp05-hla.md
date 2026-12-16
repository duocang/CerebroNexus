# FP-05 HLA & TCR motifs 页补齐：结果与遗留

分支 `rebuild/fp-05-hla`（worktree `rebuild-FPSHLA`），基线 `cc06cf5e8`（旧 Viewer，只读）。
不推送、不开 PR、未改 `todo.md`。数字只作负载相关的参考，未写"更快"。

## 1. 已做（对应 issues-specialist-parity.md §3 第 7–11 项及 B 项）

| 项 | 做了什么 | 提交 |
|---|---|---|
| 7 设置抽屉 Analysis 分区 | 抽屉按旧页分节：Analysis（最小 motif 大小、显示未连接 CDR3、Split motifs by V）、Display、Group filters、Share；Network 滑块移入抽屉 | `ee04e6b4c` `5f0aee8df` |
| 8 旧引导文字 | 旧 Info 文字搬进页资源（`guide/*`、`guide.tsx`），`.crb` 字样用 `allow no-old-format` 豁免 | `bf6cd43df` |
| 9 Colour by | 选项两行显示（`Select stacked`）；加 `sample` 选项；Motif 图例用旧的 "Motif k" 编号与旧调色板（10 色 plotly + `hcl.colors(n,"Dynamic")`，已与 R 值对照） | `33698a1e8` `20f21d332` |
| 10 Network data > 25000 行 | 滚动表 + 可排序表头 + 每列筛选行（占位 "All"） | `e214f7f8e` |
| 11 推荐初始 cohort | 警告色提示；初始 cohort 取 writer 声明的 `initial_samples` | `ee04e6b4c` |
| B 作用域 | One HLA allele / Class I × II pair 图例按等位基因名、"Both classes"；模式值着色；状态文字；证据面板 | `ee04e6b4c` |
| B 引擎 | attach 步骤把配方声明的分组列交给 HLA 写入，筛选器/颜色才有 sample、dextramer_* 等（仅在有细胞表时传，避免空表） | `0d043463f` `c55d7760c` `edd783722` |
| B 提示卡 | 旧提示卡行（Motif 编号、Consensus、Max mismatch、Variable residue、Clone size、Fraction、Neighbours、Carrier counts、Chain、V/J） | `20f21d332` |
| B 相机 | 初始视图与 Reset view 按画出的节点取景（原先按全部节点，显示的节点缩在中央） | `eebd29e62` |
| B Associations 页 | 标签加冒号与 ⓘ 提示、特征类型竖排、说明文字用旧页措辞、警告/信息条改实色、小节标题橙色 | 见 git log |
| 选择说明 | 旧 demo 的 `tcr_selection_detail` 全文进配方（`content_specs.R`） | `20f21d332` |
| 测试 | `content-hla.e2e.mjs`（新页数字对旧实现）、`hla.e2e.mjs` 抽屉与卡片改写、`test-eng-attach`、`test-vapp-derive-hla`、`hla.test.ts` | `35716fcc8` `5f2a7bbf0` 等 |

dist 重建单独提交（`build(dist):`）。

## 2. FP-09 数字核对表（新 / 旧 / 是否一致）

旧数字来自旧函数（`hla_annotate_ir_metadata` → `hla_build_motif_graph_raw` → `hla_finalize_motif_graph`，抓取脚本 `tools/reference/capture_hla_page.R`，
结果 `tests/reference/content/pages/hla-dextramer.json`，从未由新代码产生）。新数字由 `tests/e2e/specialist/content-hla.e2e.mjs` 在真实浏览器里经页探针读出，8/8 通过
（日志 `catch/rebuild/fps/hla/e2e-content6.log`）。数据：`hla-dextramer`（4 个 IR 样本，12 个等位基因，TRA/TRB）。

| 检查 | 范围 | 新 | 旧 | 一致 |
|---|---|---|---|---|
| 每链 × 最小 motif 大小 × 显示未连接：节点/边/motif 数 | TRA、TRB × 2..10 × 开/关 = 36 组 | 同旧 | 例：TRB 原始 764/50/8，默认 min 4 为 23/39/2；TRA 原始 736/76/25，默认 min 4 为 22/47/4 | 是 |
| 默认最小 motif 大小 | 两链 | 4 | 4 | 是 |
| Network data 行 | 节点粒度的键（V\|CDR3\|克隆数） | 同旧 | 旧图的节点 | 是 |
| 等位基因顺序与提示 | 12 个等位基因 | 顺序、"n carrier / m non-carrier" 同旧（例：HLA-A*02:01 2/2） | 同 | 是 |
| One HLA allele 作用域 | 12 等位基因 × 2 链 × 3 视图（min 2 含/不含未连接、默认 min）：细胞数与节点/边/motif | 同旧（例：A*02:01 共 1002 个细胞） | 同 | 是 |
| cohort 筛选 | 单个 donor（如 donor1 = 492 细胞）、4 组组合、抗原筛选：细胞数、节点、边、"N unique CDR3s" 行 | 同旧 | 同 | 是 |
| HLA Associations 三张表 | TRA 7 个特征 / TRB 5 个特征 × 12 等位基因 = 144 组合：summary、breadth、matrix，逐单元格 | 同旧 | 同 | 是 |
| Data & QC | 覆盖率行、normalized 预览行（14 行）、4 个 IR 样本、分析单元映射 | 同旧 | 同 | 是 |
| Class I × II pair 作用域 | 单元格与节点 | **未测** | 旧函数在加 DRB1 的变体上给出"只有 Class I 一侧"（该 demo 全是 CD8 / Class I，没有 Class II 细胞） | 未测：demo 无 Class II，新旧页面在真实数据上都不提供 pair；变体参考 `hla-dextramer-pair.json` 已备，新侧没有变体导出 |

未发现数字不一致。

## 3. 截图清单（`catch/rebuild/fps/hla/`，1440x900，旧 = 8801，新 = 8812）

| 序号 | 状态 | 旧 | 新 | 看到的差别 |
|---|---|---|---|---|
| 01 | Motif Network 默认 | `old-01-network-default.png` | `new-01-network-default.png` | 相机已按画出的节点取景；版面差别见 FP-10 候选 1；边线不透明度由 0.35 调到 0.7，仍比旧页略淡；顶部图例条盖住最上面的节点边缘 |
| 02 | One HLA allele | `old-02-allele-scope.png` | `new-02-allele-scope.png` | 新页沿用全细胞版面，旧页按作用域重新布局（候选 3），数量一致 |
| 03 | Class I × II pair | 未测 | 未测 | demo 无 Class II，新旧页面都不提供 |
| 04 | 携带者着色 | `old-04-carrier-colouring.png` | `new-04-carrier-colouring.png` | 同 01 的版面差别 |
| 05 | 抽屉（上 / 下） | `old-05-drawer-top.png` | `new-05-drawer-top.png`、`new-05b-drawer-bottom.png` | 分区与旧页对应；Group filters 旧为小标签弹层，新为复选列表（候选 6） |
| 06 | Info 对话框 | `old-06-info-dialog.png` | `new-06-info-dialog.png` | 文字同；新对话框底部无 Close 按钮（候选 9） |
| 07 | Network data（节点） | `old-07-network-data-node.png` | `new-07-network-data-node.png` | 旧有 "Show 25 entries" 与 Search 框，新是滚动表、无全局搜索；筛选占位 "All" 已加 |
| 08 | Network data（细胞） | `old-08-network-data-cell.png` | `new-08-network-data-cell.png` | 同 07 |
| 09 | HLA Associations（A*02:01 + TRBV19::M13_4） | `old-09-associations.png` | `new-09-associations.png` | 数字一致；冒号、ⓘ、竖排单选、实色提示条已对齐；仍多一个 Chain 选择与 "Search the features" 框，旧页的表是无翻页的卡片（候选 4） |
| 10 | Data & QC | `old-10-data-qc.png` | `new-10-data-qc.png` | 数字一致 |

## 4. 没做与原因（已在 FP-10 候选里给出建议）

- 控制栏位置（旧：Chain/Network scope/Colour by/Share/Settings 在四个标签页之上并常驻；新：在 Motif Network 标签页内，R 标签页另有自己的 Chain）。
- Download analysis 仍在 R 标签页，旧页在 Motif Network 标签页。
- 页间同步（链 / 等位基因 / 最小 motif 大小在 Motif Network 与 Associations 之间）。
- 上传的分型现已进入 Motif Network，见末尾复核。
- "Split motifs by V" 仅显示，不能改。

## 5. FP-10 候选

每条：旧行为 / 新行为 / 原因与代价 / 建议。

1. **控制栏与标签页的位置**。旧：控制卡（Chain、Network scope、Colour by、Share、Settings 与 "SELECTION WORKSPACE" 行）在标签页之上，四页共用；卡标题 "Motif network"。新：标签页在上，工具栏在 Motif Network 页内；R 渲染的 Associations / Data & QC 页另有 Chain 选择，且与 Motif Network 的链、等位基因不同步（HLA-012）。原因：新框架中每个标签页是独立单元，Associations 和 Data & QC 由 R 服务；共享需要 TS 到 R 的输入同步通道。代价：中等（约 2–3 个任务：同步通道 + 版面移动）。建议：做，由 FP-10 统一决定标签页壳。
2. **Associations 的特征目录跟随 Motif Network 的最小 motif 大小**。旧：目录随滑块变。新：R 端用 writer 的默认最小值（4）。原因：滑块在浏览器，R 端看不到。代价：同候选 1 的同步通道。建议：与 1 一起做。
3. **作用域图重新布局**。旧：每个等位基因 / pair 作用域重建图并重新布局。新：诱导子图，沿用全细胞版面（节点、边、motif 数已逐项核对一致）。原因：写入时只预计算一张图与版面，浏览器内没有力导向布局。代价：高（浏览器端布局或写入多份版面，体积与时间）。建议：保持；若要求逐像素一致再议。
4. **Associations 页其余版面**。旧：表在无翻页的卡片里，没有 "Search the features" 框（选择框自带输入搜索），顶部没有 Chain 选择。新：DT 表带翻页，选择框为原生 select，因此需要搜索框和 Chain 选择；信息条用主题蓝而非旧的青色。建议：换成可输入搜索的选择控件后删除搜索框（低代价）；其余保持。
5. **Download analysis 位置**（HL-08）。旧在 Motif Network 页；新在 R 标签页，用 R 端的 `pkg_min`、`pkg_isolated` 输入而非页上的滑块。依赖候选 1 的同步通道。
6. **Group filters**。旧：小标签弹层（"sample 4/4"），"None" = 没有细胞；复选列表已恢复相同的 None 行为，All 恢复全部。单值列（如 `cell_type`）引擎不接受为分组列（BI-M05），因此不作筛选 / 着色；未连接节点在新页为一个灰色等级，旧页每个未连接节点各占一个聚类与色相；作者色未使用（旧页用 `hla_distinct_colors`）。空选择不再列作例外。其余差异保留待核对。
7. **cohort 只能在 `initial_samples` 范围内选**，不能超出 writer 预计算的集合；旧页可对任意样本重算。新页的每条数字已核对一致。原因：图只算一份。建议：保持。
8. **上传的分型**已接入网络。下方复核记录覆盖旧结论。
9. **Info 对话框**无底部 Close 按钮；`.crb` 字样在引导文字里豁免。建议：加按钮（低代价）；字样保留。
10. **Network data**：旧有 "Show N entries" 页长菜单与全局 Search 框，新为滚动表加逐列筛选。建议：保持；需要全局搜索再加。
11. **Split motifs by V** 在新页是禁用的复选框（构建时决定）。旧页可切换并重建。建议：保持。
12. **Pair 作用域的行标签**（"Compartment" 对旧页的 "pair_allele"）与未选标记；旧的 Focus / Clear selection 状态行未复现。建议：保持。
13. **初始相机**：旧页贴边（节点触及画布边缘），新页有 5% 边距，且顶部图例条盖住最上面的节点边缘。建议：图例条下移或为相机留上边距（低代价，未做）。

## 6. 需要 owner 决定

1. 候选 1/2/5/8 共用的"TS 与 R 之间的页内同步通道"是否立项（决定标签页壳的形态）。
2. 候选 6 的空选择已恢复为无细胞，见 HLA Group filters 端到端用例。
3. 候选 3 是否要求作用域图重新布局（数字已一致）。
4. Class I × II pair 的新侧核对需要一份含 Class II 细胞的数据；demo 里没有，是否用变体导出补测。


## 2026-12-15 复核第 8 项

Data & QC 和 Motif Network 使用同一份会话分型。上传时沿用既有统计模块的 Shiny 文本输出，向本页提供数据集指纹和与文件内分型同结构的摘要。用户文件不写入项目，也不写入跨会话共享的派生缓存。与当前数据集不匹配的摘要不能覆盖图。清除上传、切换数据集后重新读取原分型。

切换分型后，旧分型下的筛选范围及其节点选区可能已经失效，因此重置到全部，保留用户选的链和样本组。已发出的旧请求即使稍后才返回，也不覆盖新值。网络和 Network data 使用同一个 HlaLink。Evidence status 标出 session override 或 stored。无需改 CNX 格式或增加自定义消息。

WSL 测试记录在 catch/rebuild/resume35。rhla.log 四文件 517 条断言，含上传禁用、清除、换数据集和原有数据保持不变。hall.log 五个前端文件、84 项单元测试，含旧请求迟到时保留新值。HLA-031 使用合成样本，通过网络控件和可见来源文字验证上传和清除。首次整组 hlafull.log 中 HLA-C-04 在图例改变后立即检查绘图次数，有一次未看到新帧。复测前改成先等画布完成重绘，原有节点、边和请求数断言均保留。 复测 hall.log 中 26 个网络及统计页浏览器用例全部通过，无跳过。

## FP-10 / 13 · 2026-12-16

The initial fit reserves space for node diameters and is recalculated on resize unless the reader has moved the view. The legend is outside the plot. See vp05-measure.md. The paired scope opens on the local tmp-hla-pair variant (hla31pair.log). The 10 cases on the original declared sample cover the negative availability check and the original numeric references, not independent pair counts.
