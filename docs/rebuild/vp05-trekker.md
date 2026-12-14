
## VP-05n 对照记录

旧图见 vp/old/trekker。新图为 resume1214/nshots，专科浏览器回归见 nte2，单测见 ncheck2，三个展开区的补拍见 nshots.log。

| 项目 | 处理与截图 |
| --- | --- |
| TK-01 至 03 | 保留标题、说明、并排和单图切换，见 trk-c02-pair、spatial-only。 |
| TK-04 | 沿用 Colour by 选项，见 trk-c04-field。 |
| TK-05 | 沿用公共基因选择器与 Meta / analysis field，见 trk-c04-gene。 |
| TK-06、07 | 保留过渡滑块和 Spatial mapping，见 trk-c03-half、mapping。 |
| TK-08 | 使用已有 Spatial、UMAP 和 UMAP → Spatial 标签。核对截图后去掉重复标题。 |
| TK-09、10 | FP-06 负责，不重复改动徽标和折叠头。 |
| TK-11 | 保留三个标签和空态，见 trk-c05-inspector、trk-c06-qc、moran。 |
| TK-12 | 保留 Positioning class distribution、Provenance 两列和已有示例，见 trk-c06-qc。 |
| TK-13 | 保留可点击的 Moran 表基因入口和排名，见 moran。 |
| TK-14 | 定位标记随图例出现在图上方，见 evidence。 |
| TK-15 | 保留核数量，切换视图时可直接核对。 |
| TK-16 | 保留选区 Focus、Clear 和表入口，撤下原页没有的 Share。见 trk-c02-selected。 |
| TK-17 | 无内容时不列入口，保留直接打开后的文字提示。 |

Insights 直接使用 InsightsHost，删除不必要的 TrekkerSession 别名。主机只交付信息、检查器与获取示例和跳转基因的操作，不需要持有绘图器。单测使用独立主机渲染空选区。
