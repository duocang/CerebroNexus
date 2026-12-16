# FP-10 逐项核对 · 2026-12-14

编号与 todo.md 一致。技术方案可由执行者选择，保留差异作为发布例外仍需要所有者逐条认可。未签字的条目不计入已认可例外，仍按待办管理。以下只记录核对结论。

| 条目 | 当前状态及后续动作 |
| --- | --- |
| 1 抽样 | Projection、Gene expression、Linked views、Spatial 和 scatter/frame 都已有 Show % of cells。区分当前会话的显示比例与作者配方中的默认比例。不能仅凭会话控件把默认值持久化标成完成。 |
| 2 连续列 | Q-003 记载旧 Projection 控件仅能选择分类列，连续列在 Linked views。Projection 的 Info 现明确按已有分组着色，连续列指向 Linked views。浏览器测试检查这两个入口以及实际抽样控件名。 |
| 3 基因集 | 可粘贴多基因计算均值，未提供 msigdbr 检索。二者能力不同，仍分开记录。 |
| 4 椭圆 | 原说明写有 95% 椭圆，Q-003 未找到可操作实现。现有说明不宣称能够绘制椭圆，浏览器测试防止重新出现该误导文字。见 resume35/shots/projection-guide.png。 |
| 5 | 保留原清单状态，未扩大授权。 |
| 6–8 普通空间配方 | 旧控件覆盖范围、单独转点、默认值见 Q-014。坐标方向已在 429de0b37 处理，不能据此将这些独立决定一起勾选。 |
| 9 免疫 | 统计页签沿用旧页的全部受体语义。Homeostasis 缺组差异已在 2ddbb454d 修复，零柱回归见 test-v2-module-immune.R。IR-02 的九个页签已有独立 Example 图解，明确标记虚构数值。使用静态 SVG 展示，不向 R 请求真实数据。保留 Info 中逐页的完整说明，已核对旧 help_guide.R 九组读图提示。Clonal projection 说明投影和颜色，Abundance 说明排名与尾部，Diversity 说明重抽样点和箱体，Homeostasis、Isotype 说明分组与图例，Paired Scatter 说明对角线和分面，Compare 说明带宽和比例。Clone Sharing 按实际柱高给出数量和占比，SizeDist 按树形图解释合并高度。旧提示中的存在矩阵与拟合曲线不对应实际图形。guide43.log 中 10 个浏览器用例覆盖九个页签及切换后的选中状态，截图为 guide-<页签>.png。 |
| 10 HLA | issues-fp05-hla.md 第 5 节第 6 项中的 None 已在 cf7523fd3 恢复为空集，All 恢复全量，缓存键区分二者。第 5、10 项的页面改动见 63f3178e3。点击下载时通过该统计页自己的 Shiny 输入带入链、最小 motif 大小、孤立点开关。只交接一次，导出页可修改；从网络或网络表进入 Associations 时，链与最小分组大小决定全细胞图中的候选特征。此时不传入孤立点开关，不用当前图的 cohort 或局部范围替代总体。第 8 项已同步。Data & QC 提供当前会话的分型摘要，网络和表格都使用该摘要，切换数据集或清除上传时恢复文件内分型。见 issues-fp05-hla.md 的复核。第 12 项用双类合成数据检查配对入口，仍缺真实双类数据复核。第 9 项已在指南末尾补 Close，支持重新打开和 Escape 关闭。第 13 项的图例已由 HL-06 放在画布上方。其余差异按原清单。 |
| 11 Trekker | bd6ccfe9c 核对了页面控件，未替代 issues-fp06-trekker.md 第 7 节的逐项验收。普通 Linked 面板的标题及角标见 vp-05j-linked 分支。 |

证据目录为 catch/rebuild/resume1214。fpi.log 的 5 个缺数据跳过项在 fpi2.log 里用仓库测试指定的真实 tcell 文件补跑。hfexp.log 有 19 项，hfcheck.log 有 83 项。各任务完整测试与截图见对应 vp05 文档。

### HLA network candidate 12
The old table labels the column Allele side. The current table retains that label and the selection count. Focus now saves the camera until a second press or Clear restores it. HLA-C-09 checks both paths and node counts. WSL passed 84 unit and 19 browser tests. Owner review remains open.

## Trekker image placement and opening view (2026-12-16)

The external preset now separates image bounds, centre-relative alignment and initial viewport bounds. Trekker and Linked views read the preset before registering the view. A change to framing leaves the tissue registration intact. UMAP retains its own camera. See contracts.md for the coordinate convention.

Local resume31 evidence: trkR.log (75), trktest.log (97), trk31b.log (54, including four tissue backgrounds, camera centre 150/350 and opacity 0.3), alltrk.log (1,819 tests, lint, style, types and packaged assets). This covers the preset, without approving other parity differences.

## Q-014 / 7 · 只转点

完整切片的普通图片可在 Point appearance and orientation 中勾选 Rotate points only。修改 View rotation 时按切片初始视野中心反向补偿每张图。写入同一次编辑，保留图片各自的透明度、镜像与缩放。区域专属视图与含大图的切片不显示这一普通图选项。恢复角度时保持勾选并输入原角度。全图旋转仍是默认操作。复核见 turnpoints.test.ts、aligncontrols.e2e.mjs。
