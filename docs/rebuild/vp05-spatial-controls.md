# VP-05i · 普通空间页控件（部分）

第一轮使用 tiny.cnx 验证普通空间视图。2026-12-15 补跑完整空间测试，含 TIFF 画面与 PNG 对照。

- SP-01 至 SP-07。保留页头、Info、Sections 多选和显示模式。样本与区域数量从清单声明的列独立计算。tiny 原来的样本和区域一一对应，所以在临时副本上用 phase 作为模拟区域列。选中第二个样本并显示全部区域为 50 个，分开后为 16、17、17 个。软件渲染先开启 Show all panels，才会同时显示第三个区域。Split 增加分组色点。见 ishots7 下 grid、sample、roi、split。
- SP-08、SP-09。沿用共用基因和 RGB 字段，最高表达置顶移至 Data，Composite RGB 与 Separate channels 并列。色标由 ColourBar 显示，PNG 也带色标。ishots8 下 gene、data、rgb、export。
- SP-11 至 SP-14。保留点大小 Auto、Appearance 和 Moran 读数，恢复 Group filters 说明。SPT-C-08 单独按非共线坐标计算预期轮廓数。ishots7 下 groups、hulls。
- SP-16、SP-17。保留选区状态，接入公共 SelectedCellsPlot，基于当前显示范围比较。
- SP-10 选图移到工具栏。多切片时归入 Background images，在 Settings 里按切片切换。精确数值可直接输入，锁定保持当前宽高比，预设预览与复制使用 recipeAlign 的坐标约定。SP-15 轮廓、分子与开关的浏览器行为见 boundaries-molecules.png。逐项视觉对照仍待核实。

WSL 1440_B14，icheck4 单测 40 项，icases7 的普通样本、区域和组轮廓等 6 项成功，单视图下载定位失败。iex8 通过 Share 对话框单独验证该项并保存导出的 PNG。早期运行保留在 icases2 至 icases7。

WSL 1440_B14 · icases9.log 完整重跑上述普通页面 7 项，全部成功。截图统一使用 ishots9。单图 PNG 从 Share 里的 Download PNG 下载，图上显示基因名与最大值。该组刻意不含 tiled.e2e.mjs、大图对齐、分子与边界回归。

isp43.log 首次完整 15 项。isp43b.log 加入选图后，Sections 菜单保持打开遮住 Columns，14 项通过、1 项超时。网格下改用一个分组菜单，选完切片后测试按 Escape 收起多选。isp43c.log 重跑 15/15，无跳过。截图目录 ishots43c，alignment.png 含预设预览。

## 2026-12-16 并排核对

旧版与新版均在 1440 × 900 打开本机数据。CerebroNexus-43-pairs.zip 的 paired43/spatial 包含单切片、网格、Appearance。resume31 下 vpout/spatial 有 Split 和 RGB 分通道，vpfixed/spatial 为修正图例后的 KLK3 与 Moran。vpdraw9/spatial 覆盖 Data、Background image 和 Group filters。vpdraw10/spatial 的 png 来自双方实际下载的文件，检查了 PNG 签名。旧版无可用的未选项时悬停超时，改为展开全部切片并悬停已选标签。vpdraw11/spatial 为重跑的悬停效果，分别检测旧卡片或高亮以及新版缩略图。旧页资源告警保留在各目录的 index.tsv。spatial31.log 浏览器 15/15，包含 Sample/ROI 和组轮廓。此处未计入 VP-05o 的性能复测。
