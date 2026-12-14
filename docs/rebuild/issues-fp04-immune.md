# FP-04 免疫组库补齐：数值核对、改了什么、没对齐的

分支 `rebuild/fp-04-06-specialist`。范围按 `todo.md` 的分界表：功能和数值归 FP-04，外观、文案、控件位置归 VP-05l。旧 Viewer 是基线 `cc06cf5e8`（`inst/viewer` 的 App，Windows Chrome 里跑），新 Viewer 是本分支。

## 1. 数值核对（FP-09 数据）

对表数据：旧 `example.crb` 对 `pbmc-tcr-bcr`（同样 1000 个细胞、928 行克隆表）；旧 `demo_hla_tcr_dextramer.crb` 对 `hla-dextramer`。`complete-viewer` 没有旧 `.crb`，**未测**。

取数方法：旧页面读 Shiny 输出（`ir_plot_*` 的 cerebro-charts JSON）和 plotly 图的 `.data`；新页面读同一类 plotly 图的 `.data`。脚本在 `tools/reference/pages/`（`capture_immune_old.mjs` 读旧 Viewer，`condense_immune.mjs` 只留旧数字），参考值在 `tests/reference/content/pages/<数据集>.immune.json`，对表的 e2e 是 `tests/e2e/specialist/content-immune.e2e.mjs`（`npm run e2e:content:immune`，数据集不在机器上时跳过）。

| 项 | pbmc-tcr-bcr | hla-dextramer |
|---|---|---|
| Abundance，克隆定义 gene / nt / aa / strict（所有链） | 相同（每个样本每个点） | 相同 |
| Abundance，按链（aa）：TRA、TRB、IGH、IGK、IGL | 相同 | TRA、TRB 相同 |
| Abundance，Scale 曲线 | 相同（点数、范围、最大值） | 相同 |
| Homeostasis，aa 和 gene | 相同 | 相同 |
| Isotype | 相同（9 个同种型、三个样本） | 旧版写 "No BCR isotype data available"，新版没有点：一致 |
| Diversity（shannon，gene，每组 20 个 bootstrap 点） | 点数相同，均值差 ≤ 0.03 | 点数相同，均值差 ≤ 0.02；箱子位置 x 相同 |
| Clone Sharing | Private 346 / Shared 0 | Private 751 / Shared 13 |
| Paired Scatter | 每类点数相同 | 相同 |
| Compare（图例上的克隆名和权重） | 20 条，相同 | 19 条，相同 |
| SizeDist | 两条线，点数相同（23、3） | 相同（35、4） |
| Clonal UMAP 图例计数 | TCR：Single 348、Small 2、Other 650；BCR：Single 553、Small 25、Other 422，相同 | TCR：683 / 260 / 273 / 435 / 349，相同 |
| 按元数据列分组（`cell_type`） | Abundance 和 Diversity 相同 | 未测 |

Diversity 的 bootstrap 抽样两边随机种子不同，所以比的是点数和均值，不是逐点相等。Clone Sharing 在旧版是两个柱 trace 加散点标签，新版是一个类别柱 trace：数字相同，trace 结构不同。

按 `seurat_clusters` 分组**不能**对表：旧 `.crb` 与新内容数据集的聚类结果不是同一份（旧 0 至 8 缺 6，新 0 至 4 和 6），是元数据的差别，不是页面的差别；`cell_type` 在两边一致才用它对表。

**首轮没对齐的一处，后续已补**：Homeostasis 按元数据列分组时，旧版给"没有任何克隆的组"（如 `Monocytes`，细胞在表里但克隆是 NA）画一根全零的柱；新版只从克隆表的行取组，没有那一根柱。有克隆的组数值相同。后续在 vapp_immune_view 里补入实际观测到但没有克隆记录的组，零柱不参与其他组的归一化。测试 test-v2-module-immune.R 同时核对空组、未使用水平、缺失值和样本模式。**未测**：其余分组列、Order groups 手工顺序、`complete-viewer`。

两个会话同时第一次打开同一数据集只读一次：testthat（`test-v2-immune-read-once.R`，三个用例）和一次真实运行：把 `vapp_task_run` 的每次调用写进服务日志（`catch/rebuild/fps/serve-trace.R`），两个 Chrome 会话同时打开 `hla-dextramer` 的 Immune 页，再开第三个：日志里 `vapp_immune_job_rows` 只有 1 行，三个会话都画出了图。

## 2. 对表时发现并修掉的新页面缺陷

结构性 e2e（8/8）没抓到这些，数值对表才抓到：

1. **统计页签按受体过滤**（默认 TCR）：Abundance、Diversity、Homeostasis、Clone Sharing、Compare 只数了约三分之一的克隆（pbmc 上约 120 个，旧版约 305 个）。旧页面这些页签没有受体控件，"All chains" 是所有行，链下拉里是数据集里所有的链；契约 IMR-005 也是这样写的（克隆定义、链、分组列三个全局控件）。去掉了 Receptor 控件，链的选项是各受体的链的并集。
2. Diversity 没选 X 轴列时所有点落在 x=1：现在组放在 x 轴上（与旧版一致）。
3. Diversity 的箱子横躺在图里看不见：plotly R 对只有 x 的预计算箱子强制 `orientation = "h"`，在已建好的图上改回 `"v"`。
4. Clone Sharing 在 "All chains" 时是空图："Choose a chain…"。旧版取 TRB，没有 TRB 取第一条链。
5. Compare 在没有共享克隆时崩溃（`if (nrow(NULL))`）。
6. Isotype 只画有数据的同种型：旧版 9 个同种型都有图例项。
7. 色板：旧版组用 Harmonic hcl、Abundance 的线用 Set2、同种型用 Cerebro 色板；新版用的是别的色板。
8. 文案小差别：Clone Sharing 的 "≥"、图例截断的 "…"。

测试：`test-v2-module-immune.R` 按新语义改了（三个样本都在，链选项是五个）；`tests/e2e/stats/immune.e2e.mjs` 同步改了。

## 3. 屏幕对比（并排）

`C:\Users\wangx\Projects\catch\rebuild\fps\immune\pbmc\` 和 `...\immune\hla\`：每个页签一张 `old-NN-*.png`、`new-NN-*.png`，以及左旧右新的 `side-NN-*.png`（1440×900）。页面级的 e2e 截图在 `...\fps\shots\`。

看得出来的差别，**都归 VP-05l**（外观、文案、控件位置），这里不改：
- 新页面的工具栏是一张多行的大卡，旧版是一行紧凑条；新版在 900 px 高时图被推到折叠线以下，旧版一屏放得下。
- 旧版有 "Example" 钮、选区工作区状态条、Share、Settings 钮。新版没有（见下面 FP-10 候选）。
- Compare 的组选择：旧版是带 chips 的下拉，新版是原生多选框（IR-15）。
- Clone Sharing 柱的颜色（旧版琥珀色，新版驼色）、SizeDist 树状图的方向（旧版 x 轴反向）。
- Clonal UMAP 的面板形状：旧版有 Wide / Square。

## 4. FP-10 候选与所有者决定

1. **去掉统计页签的 Receptor 控件**：按旧页面和契约 IMR-005 做的，上一轮合入（`9f1aff1cf`）里有这个控件。需所有者认可。
2. **旧 Info 里的长指南和 "Example" 示例图**（IR-02，旧版 515 行指南）：没搬；VP-05l 已写"所有者定，未裁定保持简短 Info"。
3. **Homeostasis 分组时没有克隆的组的零柱**（见第 1 节）：已恢复零柱，移出例外候选。
4. 旧页面的选区工作区（Selection workspace）、Share：是 FP-12 的框架，由 VP-05l 接入。

## 5. 怎么复现

```
# 旧 Viewer：catch/rebuild/fps/old-viewer.R（pkgload::load_all 基线 worktree，launchCerebro(mode="closed", crb_file_to_load=c(pbmc=..., hla=..., trekker=...))）
node tools/reference/pages/capture_immune_old.mjs <旧数据集名> <out.json>
node tools/reference/pages/condense_immune.mjs <out.json> tests/reference/content/pages/<数据集>.immune.json [<clonal.json>]
cd srcts && npm run e2e:content:immune
```
