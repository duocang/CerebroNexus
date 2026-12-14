# VP-05c 表单控件补齐：处理记录

依据 `visual-diff.md` 的 C-20、C-24、C-25、C-26，SP-03、SP-08、SP-09，LV-03、LV-04、LV-07，GE-03、GE-06、GE-09、GE-16，TJ-02，TK-05。旧设计取自 `inst/viewer/www/multiselect.js`、`custom.css`（selectize 的外观与折叠芯片）。并排截图在 `C:\Users\wangx\Projects\catch\rebuild\vp05c\`。

## 部件

| 部件 | 位置 | 形态 |
|---|---|---|
| `MultiSelect`（`chips`） | `ui/multiselect.tsx` | 字段里放已选芯片（带 ×）；多于一个时只显示第一个加 "N+" 徽标；字段得到焦点时弹出：先是 "Chosen (N)" 加全部芯片，再是带复选框的选项列表（可输入过滤）。标签行右侧可有 "N of M" 与 All / One（或 None）。`keepOne`：最后一个芯片没有 ×，字段 title "At least one is needed"。不带 `chips` 仍是原来的常开整列复选框（Projection 筛选、表格列、HLA 抽屉里在用）。 |
| `GeneSelector` | `ui/geneselector.tsx`（`expression/geneselector.tsx` 只剩 re-export） | 多选：芯片 + 输入框 + 弹出的检索列表，回车或粘贴即建项，标签行 "N chosen" 与 "None"；`single`：一个基因，框里是基因名，点选或回车取名，离开框取所输文字，字段内有 ×，占位 "Select a gene..."（Trekker 传 "search or type a gene..."）。列表只画可见行（`GeneList`，上万基因下 DOM 里是十几行），空查询按字母序，悬停回调 `onHover`（预览卡由页面接，Expression 已接）。 |
| `RgbFields` | `ui/rgbfields.tsx` | "Co-expression (R / G / B)"，三个通道各带色点、占位 "gene"、`aria-label` "Red channel gene" 等；每个通道是可检索的单基因字段（`GeneField`），选或离开框时生效，空文字清除该通道。 |
| `PointSize` | `ui/pointsize.tsx` | `Slider` 加标签行右侧的 "Auto" 小开关，title 为旧版原文；开时滑块变灰不可动。 |
| `Select` 分组 | 已有（FP-13） | 本任务把它接到 Linked 的 Colour by 与 Trajectory 的 Colour by。 |

## 处理结果

| 编号 | 处理 |
|---|---|
| C-26、SP-03 | 已改：Spatial 的 Sections 是 chips 字段（占位 "Pick one or more sections"，`keepOne`，All / One，悬停出缩略图沿用 `label.cnx-check` 的接口）。 |
| LV-03 | 已改：Linked 的 Projection、Sections、Clonal and Trekker 三个 chips 字段；Projection、Sections 带 "N of M" 与 All / One。未做 `keepOne`（新版三个字段合起来才保证至少一个面板，单字段不能约束）。 |
| LV-04 | 已改：Colour by 分组 "Grouping variables"、"Other categorical"、"Continuous"、"Gene expression"；不可选项写 "X — N levels, too many to colour"；去掉灰色的 hint。"Mean expression" 没做（多基因均值是 LNK-011，需 R 派生，不属于本任务）；"Gene expression" 仍是单基因。 |
| TJ-02 | 已改：Trajectory 的 Colour by 分 "Trajectory"（State、Pseudotime）与 "Grouping variables"。Split by 不属于表单控件，归页面任务。 |
| GE-03 | 已在 FP-13 完成（"Projections"/"Trajectories" 分组），本任务未动。 |
| TK-05、FP-05 第 9 项 | Trekker 保留单基因搜索。Colour by 分 Grouping variables、Expression and analysis、Positioning metrics 三组，保留原顺序和标识。HLA 用自己的领域选项，详见 FP-05。 |
| C-25、GE-06、SP-08 | 已改：见上，外观按旧 selectize。Spatial 的 Gene 单选，标签 "Gene"。因新架构必须不同的地方：没有 selectize，自己的 combobox + 虚拟列表。 |
| GE-16 | 修复宽屏预览卡被工具栏推到窗口外的问题。宽屏紧跟输入框，窄屏贴近窗口下沿。截图脚本保留指针，并检查卡片四边均在窗口内。 |
| C-24、GE-09、SP-09、LV-07 | RGB 字段部件已做。Expression 页和 Spatial/Linked 共用的 `GenePanel` 已换用（为了有地方出截图，改动都只是把原来内联的三个输入换成部件）；Spatial 的 "RGB layout" 下拉文案（"Composite RGB"）仍是 VP-05i 的事。 |
| C-20 | Spatial 的 Auto 移至滑块标题旁，开启时保留倍率、禁用调节，关闭时恢复。仍按每张切片的预设与倍率计算。Linked 的页面接入归 VP-05j。 |

## 点大小量程

不改回旧版的 1–20：旧版的数是像素，新版的数是"数据集建议大小的倍数"（`scatter/frame.tsx` 0.25–4，1 = 建议值），数据集大小差几个数量级时，倍数才有意义。Projection 页的 Point size 滑块仍是 1–20（`projection.tsx`），不动。

## 对页面任务的需求

- VP-05g：Expression 的工具栏里基因字段宽度（`.cnx-gene-box` 现为 flex 伸展，旧版约 220 px）。
- VP-05i、VP-05j：`GeneSelector` 的 `onHover` 接预览卡（Spatial、Linked 目前没接）；Linked 的 Auto 点大小接 `PointSize`。
- e2e：Sections 与 Panels 的复选框现在只在字段得到焦点时才在页面里；`tests/e2e/spatial/chips.mjs` 的 `chipBox` 先聚焦各 chips 字段再找框；基因字段没有 Add / Clear 按钮了，回车取名，"None" 或芯片的 × 清除（`expression/helpers.mjs` 已改）。

## 截图（新版构建 3f775b495，旧版取自基线 cc06cf5e8）

目录 `C:\Users\wangx\Projects\catch\rebuild\vp05c\final\`，每张有 `.side.png`（左旧右新）与 `.new.png`：

| 验收项 | 图 |
|---|---|
| chips 两项 / 多项 | `spatial/sections-open`（1 of 2）、`spatial/sections-all-open`（两项，只有新版）、`linked_views/panels-open`（Projection 等三个字段） |
| chips 空 | `..\\r1\\gene_expression\\empty`（空基因字段，占位文字，是早先构建的图） |
| 基因字段：有芯片、弹出、悬停 | `gene_expression/genes`、`genes-open`、`gene-hover`、暗色 `genes-open-dark` |
| RGB 字段 | `gene_expression/rgb` |
| 分组下拉 | `linked_views/colour-open` |
| 点大小 + Auto | 见本轮 point-auto.png，旧基线无同一夹具。 |

## 没做 / 未测


- 基因弹出列表一屏 8 行（旧版约 20 行），行高与旧版相当，未加高。

- Sections 的 `sections-all-open` 没有旧版对照图（旧基线没拍这个状态）。
- Linked 的 Mean expression 属于 LNK-011。

## 2026-12-14 复核

截图与日志在 C:/Users/wangx/Projects/catch/rebuild/resume1214。forms/gene_expression 下有 visium-prostate 的 genes-open、gene-hover、rgb 三组 1440×900 并排截图。旧版悬停图没有卡片，仅能对照列表。新版 A2M 卡片显示 6,236 / 6,914 个细胞，已核实四边可见。cshots/point-auto.png 取自 presets.cnx，倍率 2 关掉 Auto 后仍是 2，三块面板分别为 16、8、5 像素。

WSL 的 npm run all 为 112 文件、1767 项成功、1 项跳过，check-dist 一致，硬规则无违规。e2e:spatial 12/12、e2e:expression 22/22、e2e:linked 18/18、e2e:specialist 69/69。补上预览位置校验后复跑 EXP-C-15 为 2/2。未测真 GPU 时间。
