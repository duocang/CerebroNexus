# VP-05j · 联动视图控件

2026-12-15 衔接 LV-09。与 Spatial 共用工具栏选图、精确调整、比例锁和对齐预设。

- LV-03、04、07 沿用多选、分组菜单与 RGB 字段。LV-08 支持按分类列拆面板。空间、基因与分类相乘后共用 12 面板上限，软件渲染继续尊重 Show all panels。sample.png 与 split-genes.png。
- 每个可见空间和分组共享一份拾取索引，绘制、悬停及选区均排除其他组。框选测试核对实际返回的每个样本编号。LV-22 用可见行和有效选区生成变量图，selection-plot.png。
- LV-18 增加 Group labels、Draw border around cells、Keep plots square 和点大小 Auto。LV-20 使用 PaneHead、角色标记及当前面板工具条高亮。Moran、Trekker 信息入口沿用既有接口。appearance.png、lnk-c-01-clone-trekker.png。
- 色标使用 ColourBar。单面板 PNG 按该面板计算图例，整页保留汇总图例。各自附范围。回归断言单样本投影为 100，全部为 300。panel.png 中每组 25。
- 保存与恢复沿用现有 showAll 字段。新增分组和外观选项目前只作用于本次页面，不扩展现有保存文件格式。深色图片描边和分享对话框见下方复核，最终视觉验收归 VP-07。

WSL 1456_VP05B，jcheck5 只点名三个普通 linked 测试文件，76 项；jexp5 两文件 20 项，均成功。jcheck4 记录了导出代码直接访问画布的规则失败，改为使用渲染层提供的标签，复测通过。较早的 jcheck、jcheck2 以 linked 作子串筛选，连带运行 5 条已有 VIV19 用例，不计入普通页结果。截图在 resume1214/jshots5。

lj43.log 中 21 项浏览器测试全部通过。LV-09 从工具栏关闭和更换图片，投影相机不变。设置页启用宽高比锁，截图 linked43/linked-alignment.png。

### VIV-16 · 联动页轮廓

Linked views 复用 Spatial 的 CellOutlines、颜色与点击命中。Cells 按轮廓、填充、关闭循环。只有含轮廓的切片才显示按钮。单独处理分组掩码，保留跨面板高亮。面板移走后释放其颜色及焦点记录。

WSL linkall.log 为 npm run all 117 个文件、1818 项和 e2e:linked 22 项，规则通过。测试直接从 tiny 的 bounds.bin 读三角形和细胞编号，按该切片的 90 度旋转和水平翻转换算屏幕位置。点击后只选中该行，循环状态只读取文件一次。link16.log 另有 e2e:spatial 15 项。此处未证明 8.8.0 在真实大图同一视野下的轮廓数。

## 2026-12-16 复核

在 Appearance 恢复 Outline points on dark pictures。默认开启，沿用 Spatial 的亮度判定和按点直径变化的浅色边缘。小于等于 2 像素不画浅色边缘，达到 8 像素后停止加宽。独立于普通的细胞边框，关闭时不重取底图。rim31.log 的 e2e:linked 22 项通过，覆盖开关、Split by 与共享面板上限、实际选区的 nUMI 图、底图选择、保存与加载以及 PNG。

并排截图在本机 catch/rebuild/resume31 下，子目录均为 linked_views。

| 核对项 | 目录 |
| --- | --- |
| Projection、Colour by、Enlarge | 之前的 CerebroNexus-43-pairs.zip |
| Sections、Restore | vplink |
| Trekker 面板 | vplink5 |
| 克隆面板、Separate panels | vpdraw15。软件渲染先展开全部面板，关闭基因菜单。新版断言六个基因在两个空间生成十二个面板 |
| Data、背景编辑、Group filters、Spatial mapping、Share | vpdraw12 |
| 选区、Copy link | vpdraw13。旧版显示原有分享选项，新版验证视图字段后遮住本机地址 |
| Appearance | vpdraw14 |

原版页面的资源告警见各目录 index.tsv。最终视觉签收和性能另列。
