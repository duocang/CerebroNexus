# 专科散点页的遗留问题与取舍（T 组）

## 0. 哪些功能没有真实数据，用 R 写入器的夹具

`large-examples/cnx` 里的十几套真实数据没有一套带 Trajectory、免疫组库、HLA 或 Trekker 内容（tcell 的 `trajectories` 为空、`immune` 为 `null`）。所以这四个页面的"与数值参考一致"只能用夹具：

| 功能 | 数据 | 说明 |
|---|---|---|
| Trajectory | `tests/specialist-fixtures/fixture-trajectory.cnx`（新引擎从 `small_trajectory.h5ad` 建出，120 细胞，6 条轨迹）；`tests/protocol-samples/tiny.cnx`（R 写入器造的，两种受支持方法加一种不受支持的） | 数值参考是旧 Viewer 对同一 `.h5ad` 抓的 |
| Clonal UMAP | `tests/protocol-samples/tiny.cnx`（R 写入器造的，TCR 120 个细胞、BCR 60 个，四种定义的克隆号不全相同）；大数据只有**合成**的：tcell.cnx 加 17 万个细胞的合成克隆（`catch\rebuild\t\make-tcell-immune.R`） | 现有真实数据里没有能用的 TCR：`large-examples/tcell/builder/tcr.rds` 的 `Cell_Name` 与 h5ad 的细胞名对不上（0 / 168,901），`data-raw` 里的脚本读的 `clone.id` 列这个文件里没有；`ren` 的 TCR/BCR 没试 |
| Motif network | `tests/specialist-fixtures/fixture-motif.cnx`（**合成**的 TCR 序列，4,000 个细胞，R 写入器 `add_hla()` 建网络）加 `motif-reference.json`；`tiny.cnx`（TRA 1 个节点、TRB 6 个节点） | 现有真实数据里没有 HLA/TCR 网络；参考由 `make-motif.R` 不用 igraph/stringdist 另算（见 measure-specialist.md）。没有 HLA 分型数据，HLA 携带者着色只靠清单的 `typing` 字段，没有夹具覆盖 |
| Trekker | `tests/specialist-fixtures/fixture-trekker.cnx`：由真实的 `demo_trekker.crb`（1,000 个核）经 R 写入器 `add_trekker()` 写出（`make-trekker.R`），参考 `trekker-reference.json` 从旧对象直接数出；`tiny.cnx`（60 个核） | 核、坐标、类型、字段、QC、Moran、证据图、示例图都是真数据；**组织学图片是合成的**（demo 里没有图片），所以图片图层只测"画出来、不透明度、对齐不发请求"，没有对真实配准的核对。旧对象里的字段是 0 至 255 量化的，夹具按声明的范围解回真实值 |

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

## 2. Clonal UMAP（免疫组库页的第一个选项卡）

1. **隐藏一个扩增等级**（契约 CLN-C-04 要求在此条定下，也解决 CT-14 的"参考面板"待确认）：图例跟着**扩增等级着色的面板**走（有拆分时是第二个"全部细胞"面板，没有拆分时是唯一的面板）；隐藏一个等级，所有按扩增等级着色的面板（第二个全局面板和 k 个分组面板）一起少掉该等级的细胞（`nVisible` 的合计各减去该等级的细胞数），**按分组列着色的第一个全局面板保持全部细胞**。这个读法没有旧 Viewer 的实测，需要所有者确认。
2. **没有克隆型名字。** 规格 4.9 的免疫块只存克隆号（按首次出现的顺序从 0 起），不存 CDR3 或基因名，所以选区读数里的克隆型写成 "Clone N"（N = 克隆号 + 1），不是旧页面的序列。要显示序列得让 R 回答（读 `tables/` 里的表），还没做。
3. **没有组标签、点描边、保持方形的开关**（IMR-012，CLN-C-06）：Projection 和 Spatial 页都还没有，这里同样没有。探针 `controls.groupLabels/pointBorder/keepSquare` 只反映作者预设，不画出效果；CLN-C-06 因此**未覆盖**。
4. **CLN-C-08（Linked views 里点读数表的一行）未覆盖**：Linked views 还没有克隆面板，"Clonotype table" 这个选区来源没有；选区读数目前只在 Clonal UMAP 页里。
5. **只列二维投影。** 三维投影不能当 Clonal UMAP 的底图（旧页面也只有 UMAP 一类二维图）；清单里没有二维投影时，页面显示空页。
6. **页面没有只在有 GPU 时才画的"所有面板"。** 没有图形硬件时分屏只画前 2 个面板，并写明"No graphics hardware: showing 2 of N panels"；设置里的 "Show all panels, even without graphics hardware" 打开后全画（PRJ-118 的规则）。测试用的 Chrome 是 SwiftShader（软件渲染），所以 e2e 里要勾选这一项才看得到 k + 2 个面板。
7. **选项卡：Clonal UMAP 和 "Repertoire statistics"。** `Abundance`、`Diversity` 等统计图是 ST-07 至 ST-09 的整页（R 出），合并 rebuild/main 时放进第二个选项卡 "Repertoire statistics"（见第 5 节）；页面按 `defaults.immune_tabs` 过滤 Clonal UMAP，R 那个选项卡不受过滤（它自己的控件决定显示什么）。登记表在 `srcts/src/pages/clonal/immunepage.tsx` 的 `TABS`。
8. **共享层的两处修正（与 Trajectory 共用）：** (a) 图例没有"没有细胞的等级"那一行，点图例行的下标因此和着色的等级下标错位（Clonal UMAP 的 tiny 样例里首次出现：点 "Medium" 隐藏的是 "Single"）；改成图例行记着它对应的等级下标。(b) 画布没有给被撤掉的面板清空它占过的位置，从一个面板换成拆分的多个面板后，旧画面留在没有新面板的格子里；`removePanel` 与面板换了位置的 `setPanel` 现在先清空旧矩形（`srcts/src/render/renderer.ts`）。这条改动在渲染器里，所有页都受影响；改后重跑了 Projection 的 e2e（21 个用例）和 Spatial 的 e2e（7 个用例），全部通过，`npm run all`（501 个单元测试）也通过。

## 3. Motif network（HLA & TCR motifs 页的第一个选项卡）

1. **选项卡：Motif Network、Network data 和 "Association and QC"。** 页面有 `[data-subtitle=hla]` 的固定副标题和选项卡注册表（`hla/hlapage.tsx` 的 `TABS`）；ST-10、ST-11 的 HLA Associations 和 Data & QC 是 R 出的整页，合并 rebuild/main 时放进第二个选项卡（见第 5 节）。Network data 是 ST-12 加进注册表的（见 `issues-st.md` 第 13 节）。
2. **没有的功能：** 按 V 基因拆分、范围 allele/pair、队列筛选、HLA 携带者着色（需要清单里的分型，当前页面只列基序、来源样本、MHC 类别和清单里声明的分组列）、信息/分享/下载按钮。
3. **颜色的取舍。** "Motif cluster"按节点表的 `motif_group` 着色，基序编号是任意的，所以基序多于 12 个时图例 Auto 模式隐藏并写明原因（Always show / Hide 可改）；一个节点的分组列取值不止一个时显示 "Mixed"（颜色 `#8a8f98`）；孤立点 `#b8bcc4`；来源样本里多个样本共有的是黑色 "Shared"。
4. **默认视图的最小基序大小按链取清单里的 `default_min_nodes`**（TRA 2、TRB 4、其它 6，沿用旧 R 的规则），不是全局 2。
5. **节点太密时边几乎看不见。** 节点直径按规格 `2 x min(8 x sqrt(n), 40)` 像素，夹具（514 个节点，最大的代表 40 个细胞）在 560 px 高的画布上互相盖住，边被盖在点下面。可以在设置里把 "Node size" 调到 0.3，或缩放；没有为密集网络自动缩小节点，因为规格没写，改了会和旧 Viewer 不同。
6. **节点上限 5,000。** 超过就不画并写明规定的提示；这条只有 vitest 用合成数字覆盖，没有 5,000 个节点以上的真实网络。
7. **"1 nodes selected" 语法：** 选了一个节点时选区条写 "1 nodes selected"（沿用共享层的名词，没做单复数）。选区的细胞是各节点代表的全部细胞（`take()` 展开），所以 `selection.n` 是细胞数，`stats().network.selectedNodes` 才是节点数。
8. **共享层与渲染器的新增：** `SpaceInput.sizes`（每点直径乘数，着色器变体 `SIZED`）和 `OverlayLayer.lines.below`（线画在点下面）；这两项有像素测试（render.test.ts），Trajectory 与 Clonal UMAP 不用，不受影响。

## 4. Trekker

1. **没有做的功能：** 外部组织学图片的配置（TRK-010 的"用户给一张图"，只用数据里带的图）、信息按钮与说明（TRK-016）、邻域半径与邻居构成（旧页面有，规格 F-17 没列）、检查器里的免疫克隆型信息（旧页面有，这个页面不读免疫块）、Linked views 里的 Trekker 空间面板。没有 QC 记录、Moran 表或证据图的数据集没有测：夹具里这些都有，页面对它们缺失时写的提示（"The data set has no QC record." 等）没有用例覆盖。
2. **过渡的定义改了规格：** UMAP 与物理坐标单位不同，直接插值会让点飞出画面。现在把 UMAP 用一个固定的线性变换放进组织框（两个方向用较小的缩放比、中心对齐），再在放好的位置和物理位置之间逐点插值。契约 TRK-C-03 和 TRK-004 的"滑块 0 时点在 UMAP 位置"因此改为"放进组织框后的 UMAP 位置"。单独的 UMAP 视图仍画原始 UMAP 坐标。
3. **滑块每次移动仍上传 N 字节的标志位。** 移动改变 `mix` 后共享层的 `push()` 照常重算每点的画不画、选没选标志并上传（1,000 个核每次 1,000 字节），虽然它们没有变。坐标没有重新上传，规格要求的就是这个，所以没有再改共享层去跳过不变的标志。
4. **切视图会重新上传。** 并排、空间、UMAP、过渡四个视图各有自己的点集，来回切换时点集会重建并上传；只有过渡滑块是零坐标上传。
5. **点选取在过渡中间位置：** 拾取器的空间在 `mix` 变了之后的第一次拾取时按插值位置重设一次（`scatter/moves.ts` 的 `PickerPlaces`），不是每帧。e2e 在 0.5 处点一个核（TRK-C-03 的第二个用例），验证点到的核画在点击处 6 px 以内（同一处可能叠着别的核，所以不要求是指定的那个）；vitest 没有单独覆盖这条路径。
6. **淡化与证据标记的做法：** 淡化最不可信的 p%（取 `prop_top` 最低的 round(n x p/100) 个核，同值按核的顺序）是把这些核的颜色换成透明度只有 `26`/255 的同色（分类着色多加一份淡化的色板，连续着色给 NaN），不是改点的大小；证据标记是在有证据的核上叠一个深色的点（`#111111`），**不是**圆环。
7. **图片的摆位用清单里的 preset：** `preset`（旋转、翻转）作用在相机上而不是图片偏移上（UMAP 面板不用）；"Picture"区的对齐（移动、缩放、旋转、翻转）沿用 Spatial 页的 `AdjustPicture`，把原来写在 `alignment.tsx` 里的一段拆成了共用部件。
8. **元数据着色：** "Meta / analysis field"只在数据有至少一个数值且非常数的元数据列时出现（`metaChoices`）；基因着色只用第一个表达空间。
9. **检查器的"位置"行用字段标签：** 标签来自清单里的 `fields[].label`，所以数据决定有几行；Vendor 参考线（>95、>95、>60、>40、<20）是 Viewer 里的常数，不在数据里。
10. **共享层与渲染器的新增：** `SpaceInput.xy2` 与 `PanelSpec.mix`（着色器变体 `MORPH`，`mix(aXY, aXY2, uMix)`）、`PointSet.xy2`、`scatter/moves.ts`（`framing`、`PickerPlaces`、`positionsOf`；`session.ts` 因此保持在 800 行以内，现 790 行）；有像素测试（render.test.ts）。Trajectory、Clonal UMAP、Motif network 不用，不受影响。

## 5. 合并 rebuild/main 后：免疫组库页和 HLA 页的两部分

rebuild/main 里的 ST-07 至 ST-11 把 `immune_repertoire` 与 `hla_tcr_motifs` 注册成 R 出的整页（`rPage`），而 T-02、T-03 把它们做成 TypeScript 的散点页（Clonal UMAP、Motif Network），两边在 `viewer.ts` 的页表里是同一个键。没有取舍其一，而是合成一页：页表里是散点页（`ImmunePage`、`HlaPage`），R 出的内容作为它们的第二个选项卡，用 `RPage`（`stats/rpage`）装进去，选项卡名 "Repertoire statistics" 与 "Association and QC"。切换选项卡时两边各自注册、注销自己的探针报告。

- **改了别人的测试：** `tests/e2e/stats/helpers.mjs` 的 `openStats` 在这两页上先点 R 的选项卡（`R_TAB`），`tasks.e2e.mjs` 点页面链接后同样点一次；不改的话它们等的 `stats().ready` 来自散点页的报告，永远等不到。
- **跑过：** `immune.e2e.mjs` 与 `hla.e2e.mjs`（stats 目录）共 13 个用例通过。**未跑：** `tasks.e2e.mjs`、`datainfo.e2e.mjs`（只改了前者的一行点击），以及 Linked views、Spatial 的 e2e。
- **取舍：** 规格要求 Clonal UMAP 与 Motif Network 是第一个选项卡，所以 R 的统计页不再是这两页打开时的默认内容。
