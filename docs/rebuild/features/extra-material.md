# Extra material 页

旧实现：`inst/viewer/extra_material/`（`UI.R`、`select_content.R`、`content.R`）；表的分组与读取在 `utility_functions.R`（`extra_material_table_groups()`、`extra_material_table_selection()`、`extra_material_external_table()`、`neutralizeSpreadsheetFormulas()`）。共用的表能力见 `_common-stats.md` 的 TBL。

页面里有 1 张 DT 表（`extra_material_table`）和 1 处 plotly 图（`extra_material_plot_interactive`，由 ggplot 对象转成）。**不用细胞选区**。

内容是作者带进数据集的附加材料，有两类：**表**（`tables`）和 **ggplot2 图**（`plots`）。表有两个来源：嵌入数据集的表，和外部表（Builder 导入的工作簿文件，每个工作表一张表）。

| ID | 能力 | 可观察的验收点 | 数据来自 | 需要 R |
|---|---|---|---|---|
| EXM-001 | 页面仅当数据集有至少一类附加材料时可见 | 没有表也没有图的数据集没有该页 | `manifest.pages` 含 `extra`；`tables[kind=extra_table\|extra_plot]` | 否 |
| EXM-002 | 选"材料类型"：`tables` 或 `plots`，只列数据集里有的类型，默认第一个；只有一个类型时不显示选择器 | 只有表的数据集没有类型选择器 | 同上 | 否 |
| EXM-003 | 类型为表：先选"文件"（嵌入表归为一组；每个导入的工作簿一组，用工作簿显示名），再选"表"（工作簿里的工作表，用显示名）。嵌入表在有同名外部组时，嵌入组标签加后缀"(from CRB)"（新格式里后缀的字样要改，"CRB"已不存在），重名标签加序号区分 | 文件下拉与表下拉的候选与作者设置的显示名一致；切文件后表下拉随之更新，默认选第一个 | `tables[kind=extra_table]` 的 `key`（工作簿名、工作表名、显示名） | 是 |
| EXM-004 | 显示所选表，带 TBL 的全部能力（分页、列筛选、列显示、重排、下载 CSV/Excel）；下载文件名 `extra_material_tables_<文件>_<表>`（非字母数字替换为下划线）；数字格式化与颜色高亮两个开关（默认开） | 表的行数、列与原表一致；开关存在 | 同上 | 是 |
| EXM-005 | 大表关闭列筛选（行数 × 列数 ≥ 2,000,000） | 200 万格以上的表没有筛选行，其余有 | 同上 | 是 |
| EXM-006 | 外部表按需读取：只有用户选中某张表时才读它；读过的表在进程内缓存，换数据集后仍可复用；读不了时报"无法读取表 X（来自 Y）" | 打开页面时不读全部表；坏文件有明确错误而不是崩溃 | 同上 | 是 |
| EXM-007 | 外部表里以 `=`、`+`、`-`、`@` 开头（可有前导空白）的文本单元格和列名，在显示和下载前前面加一个单引号，防止下载的 CSV/Excel 在电子表格里被当作公式执行 | 含 `=cmd()` 的单元格下载后以 `'=cmd()` 开头 | 同上 | 是 |
| EXM-008 | 类型为图：选图（按作者给的图名），默认第一个 | 图下拉候选 = 数据集里的图名 | `tables[kind=extra_plot]`（ggplot 对象，规格 4.11 的例外） | 是 |
| EXM-009 | "交互图"开关（默认开）：开时把 ggplot 转成 plotly 交互图（缩放、平移、悬停、选择工具条，导出图片；偏好里"GPU 加速"开时用 WebGL 绘制），关时显示静态 ggplot 图片；图区高度 70% 视口 | 开关两个状态都能显示同一张图；交互图有工具条 | 同上 | 是 |
| EXM-010 | 图对象不是 ggplot 时页面不出图，不报错 | 坏对象不产生错误弹窗 | 同上 | 是 |
| EXM-011 | Info 按钮，说明"浏览数据集带的表和 ggplot2 图，细节请问数据集作者" | 弹窗非空 | 静态文案 | 否 |
| EXM-012 | 无任何附加材料时显示"该数据集不含附加材料"；有类型但无非空表时显示"没有非空表" | 对应情形显示对应句 | 同上 | 否 |

## 给规格的反馈

- EXM-007 的公式中和，旧实现**只**对外部表做（`extra_material_external_table()`），嵌入表、marker 表等其他表都没有。下载 Excel/CSV 的所有表都有同样风险。新实现应对"所有可下载的表"统一做，或明确说明只做附加材料表；这是个安全能力，请在 ST-13 前定。
- 规格第 2.4 节写 plotly 只在免疫组库和附加材料里用（9 处 `renderPlotly`）。实际数下来是 6 个真正的 `renderPlotly` 调用（附加材料 1，免疫组库 5），另外 3 处是注释里的提及，见 `index.md`。
- 外部表现状是 `Cerebro.options$extra_tables`（Builder 生成的 RDS 文件）；新格式统一成 `tables/`，规格 4.11 的 `extra_table` 条目要带"工作簿名、显示名"（现状的 `extra_material_table_index`），F-18 要写进去。
