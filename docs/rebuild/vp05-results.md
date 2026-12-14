# VP-05h 四张结果表

对照 complete-viewer 的 Marker genes、Most expressed genes、Enriched pathways、Extra material。旧图在 vp/old 下各页的 empty、collapsed、info、download，新图在 resume1214/hshots 的 initial、table、collapsed、info、download、dark。旧采集脚本的 empty 是进入页时的状态，有默认表时会自动填充。无数据提示另由 R 测试核对。

- RT-05 保留并排等宽的原生选择框，支持键盘前缀定位，未复刻旧版可搜索下拉框。折叠、说明与下载仍从同一张卡片操作。
- RT-11 四页实测行高 41.5 px，单元格垂直居中。浅色高值为橙色，深色切换为暗橙，分组标题按背景亮度选字色。样式检查覆盖 R 生成的颜色变量。
- ME-06 三种空状态沿用原提示。EX-09 同名时保留工作簿文件名，内嵌表标为 (embedded)，再遇重名则追加序号。CNX 内嵌表不标作来自 CRB。
- WSL 中 rpages 和 tasks 分别有 11 和 1 个成功断言场景（见 hstats2、htasks），R 结果框、计算和页面模块见 hr2，免疫数据补测见 himmune，重名补测见 hextra。这里只核对功能与外观。
