# VP-05j · 普通联动视图控件（部分）

独立分支。未衔接 LV-09 图像编辑，未进行大型显微图功能开发。以下只记录实际核对的普通视图行为。

- LV-03、04、07 沿用多选、分组菜单与 RGB 字段。LV-08 支持按分类列拆面板。空间、基因与分类相乘后共用 12 面板上限，软件渲染继续尊重 Show all panels。sample.png 与 split-genes.png。
- 每个可见空间和分组共享一份拾取索引，绘制、悬停及选区均排除其他组。框选测试核对实际返回的每个样本编号。LV-22 用可见行和有效选区生成变量图，selection-plot.png。
- LV-18 增加 Group labels、Draw border around cells、Keep plots square 和点大小 Auto。LV-20 使用 PaneHead、角色标记及当前面板工具条高亮。Moran、Trekker 信息入口沿用既有接口。appearance.png、lnk-c-01-clone-trekker.png。
- 色标使用 ColourBar。单面板 PNG 按该面板计算图例，整页保留汇总图例。各自附范围。回归断言单样本投影为 100，全部为 300。panel.png 中每组 25。
- 保存与恢复沿用现有 showAll 字段。新增分组和外观选项目前只作用于本次页面，不扩展现有保存文件格式。图像编辑、深色图片描边、完整分享对话框和最终视觉验收仍需跟进。

WSL 1456_VP05B，jcheck5 只点名三个普通 linked 测试文件，76 项；jexp5 两文件 20 项，均成功。jcheck4 记录了导出代码直接访问画布的规则失败，改为使用渲染层提供的标签，复测通过。较早的 jcheck、jcheck2 以 linked 作子串筛选，连带运行 5 条已有 VIV19 用例，不计入普通页结果。截图在 resume1214/jshots5。
