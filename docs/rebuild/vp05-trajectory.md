
## VP-05k 逐项对照

| 编号 | 处理决定 | 核对位置 |
| --- | --- | --- |
| TJ-01 | 保留标题、副标题与 Info | trj-c02-paga.png |
| TJ-02 | 保留 Method、Trajectory、两组 Colour by 与 Split by，拆分后补 Columns 和 Sync zoom | split.png |
| TJ-03 | 使用共享 Share、Settings、外观、数据和分组过滤 | settings.png |
| TJ-04 | 选区表改用 SelectedCellsTable，保留轨迹位置、拟时序与状态 | trj-c04-table.png |
| TJ-05 | 保留三个可折叠盒子和各自的说明 | trj-c05-boxes.png |
| TJ-06 | 沿用齿轮、密度透明度和趋势线开关、带宽、线宽 | trj-c05-distribution.png |
| TJ-07 | 趋势线从标题色改读主题强调色 | trj-c05-distribution.png |
| TJ-08 | 沿用 Group to compare to 和 Show table 开关 | states.png |
| TJ-09 | 使用公共页长菜单，保留 # of cells 列 | states.png |
| TJ-10 | 沿用公共下划线式指标页签与缺列提示 | metrics.png |
| TJ-11 | 保留 No trajectories available to display. | TRJ-C-01 |
| TJ-12 | 保留进入视野时才读取图表数据 | TRJ-C-05 |

FP-09 所列 tcell 清单无轨迹，不能代替带轨迹的夹具。对照时分别注明来源。

## 数据与验收

原 tcell.cnx 的 trajectories 为空。经原始资料核对，cd8_pseudotime.txt.gz 的 8156 行是 miniCluster。通过 panC.freq.all.meta.tb.rds 的 cellID.uniq 关联 H5AD 的 397810 个唯一细胞名，按 miniCluster 关联到 270702 个细胞，其中 110844 个的分类与侧表不同，未用于轨迹。仅保留两份分类一致的 159858 个位置，其他拟时序留空。只在临时副本追加该列以及分类，调用 buildCerebro 导出。该子集只验证显示，不代表整个队列。没有改动原始文件。

resume1214/kshots 为常规测试。kfshots 使用 fixture-trajectory 的 120 个点，krshots 使用上述 159858 个点。两组 external-initial、settings、selection、table、distribution、states、metrics 截图分别核对页头、设置、选区、展开表和三个区块。旧图在 vp/old/trajectory。kte 11 项、kfixture 和 kreal 各 1 项，kcheck 单测 27 项。
