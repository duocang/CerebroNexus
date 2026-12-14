# VP-05e Projection 对照

- PJ-01 至 PJ-04 保留页头、Info、Projection、Colour by 与 Split by。有作者默认分组时使用 main_group，只有一个选项时显示锁定值。Wide 与 Square 放在页头，和旧界面一样不在抽屉重复选择。
- PJ-05 至 PJ-07 分面按有数据的层级生成，保留选区、同步缩放与分列。分面与着色相同时省去重复分组。右上角工具条静止时透明度 0.6，悬停或键盘聚焦后为 1，避免用户必须先移动鼠标才能点击。图例与面板分行，选区提示和选中后的操作共用一行。
- PJ-08 至 PJ-10 核对 Appearance、Group filters 的标题和说明。保留 All、None、色点、分组名与复选框，修正原文 that are pass 为 that pass。抽屉保留拖动、关闭与复开位置。
- PJ-11 至 PJ-13 与 CP 选区部件使用 contracts.md 的“选中细胞表与 Plot”。表头和筛选行在表体上方。悬停显示摘要，点击固定，Details 打开全部列。组成卡可折叠。放大时右下角点图保留完整位置参照，点击或拖动可重新定位。
- Q-003 第 2、4 条的连续数值着色、置信椭圆留在 FP-10 候选清单，未视为所有者认可的例外。大数据集 reference 按清单由 VP-05o 复测。

## 截图索引与处理结果

截图位于 resume1214/pshots4，分面复测位于 pshots5。旧版在 vp/old/projection。对照使用不同数据，核对控件与交互，点位和分组数量不逐像素比较。

| 项目 | 处理与证据 |
| --- | --- |
| PJ-01、02、03、04、06 | 保留标题、说明入口、下拉与工具栏位置，见 initial.png。Info 文案沿用公共页头。 |
| PJ-05、12 | 分面加分组行并保留选区，见 split.png。框架的 legendGroups 参数供各页传入分组。 |
| PJ-07、08、09、10、CP-18、19 | 保留抽屉和分组菜单，见 drawer.png、chips.png。拖动与关闭复开由 PRJ-C-12 核对。 |
| PJ-11、CP-22、23 | PNG 核对下载格式和尺寸。保留 Share 按钮和共用对话框，见 initial.png 和 pfp2.log。 |
| PJ-13、CP-01 至 06 | 空选区不显示表，选中后显示统计图和折叠入口，展开渲染表格，见 initial.png、selection.png、table.png。 |
| CP-07、08 | 选中前后共用状态栏，组成卡可折叠，见 selected.png、folded.png。 |
| CP-12、13、14 | 分别见 hover.png、pinned.png、detail.png。关闭提示保留选区。 |
| PRJ-115 | 见 overview.png。初始与复位状态不占画布空间。 |
