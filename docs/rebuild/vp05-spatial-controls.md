# VP-05i · 普通空间页控件（部分）

仅使用 tiny.cnx 的普通空间视图，未对大型显微图做实现、适配或验收。未运行整套 e2e:spatial，任务保持未勾选。

- SP-01 至 SP-07。保留页头、Info、Sections 多选和显示模式。样本与区域数量从清单声明的列独立计算。tiny 原来的样本和区域一一对应，所以在临时副本上用 phase 作为模拟区域列。选中第二个样本并显示全部区域为 50 个，分开后为 16、17、17 个。软件渲染先开启 Show all panels，才会同时显示第三个区域。Split 增加分组色点。见 ishots7 下 grid、sample、roi、split。
- SP-08、SP-09。沿用共用基因和 RGB 字段，最高表达置顶移至 Data，Composite RGB 与 Separate channels 并列。色标由 ColourBar 显示，PNG 也带色标。ishots8 下 gene、data、rgb、export。
- SP-11 至 SP-14。保留点大小 Auto、Appearance 和 Moran 读数，恢复 Group filters 说明。SPT-C-08 单独按非共线坐标计算预期轮廓数。ishots7 下 groups、hulls。
- SP-16、SP-17。保留选区状态，接入公共 SelectedCellsPlot，基于当前显示范围比较。
- SP-10、SP-15 以及与图像相关的整页核对尚未收尾，完整验收待后续授权。普通控件尚未合入集成分支。

WSL 1440_B14，icheck4 单测 40 项，icases7 的普通样本、区域和组轮廓等 6 项成功，单视图下载定位失败。iex8 通过 Share 对话框单独验证该项并保存导出的 PNG。早期运行保留在 icases2 至 icases7。

WSL 1440_B14 · icases9.log 完整重跑上述普通页面 7 项，全部成功。截图统一使用 ishots9。单图 PNG 从 Share 里的 Download PNG 下载，图上显示基因名与最大值。该组刻意不含 tiled.e2e.mjs、大图对齐、分子与边界回归。
