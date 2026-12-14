# VP-05h 四张结果表

对照 complete-viewer 的 Marker genes、Most expressed genes、Enriched pathways、Extra material。旧图在 vp/old 下各页的 empty、collapsed、info、download，新图在 resume1214/hshots 的 initial、table、collapsed、info、download、dark。旧采集脚本的 empty 是进入页时的状态，有默认表时会自动填充。无数据提示另由 R 测试核对。

- RT-05 保留并排等宽的原生选择框，支持键盘前缀定位，未复刻旧版可搜索下拉框。折叠、说明与下载仍从同一张卡片操作。
- RT-11 四页实测行高 41.5 px，单元格垂直居中。浅色高值为橙色，深色切换为暗橙，分组标题按背景亮度选字色。样式检查覆盖 R 生成的颜色变量。
- ME-06 三种空状态沿用原提示。EX-09 同名时保留工作簿文件名，内嵌表标为 (embedded)，再遇重名则追加序号。CNX 内嵌表不标作来自 CRB。
- WSL 中 rpages 和 tasks 分别有 11 和 1 个成功断言场景（见 hstats2、htasks），R 结果框、计算和页面模块见 hr2，免疫数据补测见 himmune，重名补测见 hextra。这里只核对功能与外观。

## 对照索引

下表中的文件名均以页面名开头，如 marker_genes-table.png。空数据和加载提示按代码与测试检查，未将初始图当成无数据截图。

| 项目 | 处理与证据 |
| --- | --- |
| RT-01 至 04、06、07 | 保留公共标题、说明入口、标签、开关和子组选择，见 initial、collapsed、info。RT-05 的输入差异见上文。 |
| RT-08 至 11 | 保留 DT 工具条和下载菜单，调整行距和深色高亮，见 table、download、dark。 |
| RT-12 至 14 | 保留空表提示、说明和小标题，见 info 和结果框测试。 |
| MG-01 至 04 | marker_genes 的 initial、info、table 对应骨架、说明和表头。无结果提示沿用现有模块。 |
| ME-01 至 07 | most_expressed_genes 的 initial、table、info 对应指标、开关与列显示。三条空状态见 ME-06。 |
| EP-01 至 05 | enriched_pathways 的 initial、info、table 对应公共骨架、说明、默认列。加载与缺数据提示保持原流程。 |
| EX-01 至 09 | extra_material 的 initial、table、info 对应类型选择、开关、表和说明。保留图与无数据提示，文件重名由 EX-09 单测覆盖。 |
