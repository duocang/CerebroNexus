# VP-05f 普通页面

登录页沿用 aa367bee9 的界面方案。提交后离开页面时只显示品牌与 Opening workspace…，浏览器恢复页面时清掉过渡层并恢复表单。login-initial.png、login-busy.png、login-handoff.png 对应初始、提交和过渡，login-error.png 沿用此前记录。本轮 3 项界面测试通过，恢复场景模拟浏览器生命周期事件。没有重跑全部登录和 R 授权测试，完整验收待核对。

## 原问题

1. Groups 的 Expression metrics info 标题沿用旧源码的 "Number of transcripts"（GR-08），很可能是旧版笔误，改还是不改。
2. Colour management 的每组 Reset 按钮旧版没有（CM-06），留不留。
3. Data info 多出的 4 个入口（Linked views、Trekker、HLA & TCR Motifs、Most expressed genes，DI-12），留不留。
4. 主题切换（亮暗）旧版没有，现放在 Preferences 里（F-15），留不留。
5. Gene ID conversion 的 info 比旧版多一段使用说明（GI-02），留不留。
6. 图例双击孤立某一级旧版没有（C-10），留不留。
7. 欢迎语作者给的 HTML 原样放入页面（与旧版一样信任作者），是否要过滤。

## 处理选择

1. 说明标题改为 Expression metrics，正文涉及多个指标。首个标签页仍叫 Number of transcripts。
2. 保留每组 Reset，用户可以单独撤销一组配色。
3. 保留四个快捷入口，仍只显示当前数据集有的页面。
4. 保留 Preferences 中的主题选择，默认跟随系统。
5. 保留 Gene ID 的帮助文字，放在按需打开的说明中。
6. 保留图例双击单独显示一组的操作。单击仍用于切换可见性。
7. 保持现有作者欢迎语的格式约定，限受信任的应用作者提供。验证了自定义加粗文本及无欢迎语时的默认说明。未改变数据集上传处理。

## 复核

- Data info 使用 Visium prostate 复核 6,914 个细胞、17,943 个基因和两个空间视图，统计卡、分组条形行与 Explore 沿用原布局。名称和导出时间取各自数据文件。
- Groups 使用 PBMC TCR BCR 检查柱状图、桑基图和表格。测试按列名操作并核对计数的升序、降序及第一页的每个值。
- Colour management 默认展开，分类的细胞周期列进入配色列表。色块弹窗中的十六进制输入会更新组成条的颜色。
- About 在不超过 767 像素宽时居中显示标志，取 200 像素与容器宽度的 60% 中较小者，避免手机横向溢出。

## 2026-12-14 复核范围

WSL 的 simple.log 记录 Data info、Groups、misc 共 40 项，fr.log 记录 Gene ID、入口与上传 134 项。调整后又核对了 Gene ID 输入边界、每页实际 50 行及页长菜单缺席，见 fcheck、fnew。fmerge 对照了与四个结果页合并后的构建。本轮复核记录在 fcontent.log。

## 对照索引

- DI-01 至 14 沿用页标题、上传、分组、统计和入口顺序。见 data_info.png、welcome.png、no-welcome.png。
- GR-01 至 12 沿用分组、切换、统计图和表格排序。GR-08 说明标题改为 Expression metrics，页签仍叫 Number of transcripts。见 groups.png、groups-sankey.png、groups-table.png。
- GI-01 至 05 保留标题、说明、物种和无数据提示。GI-04 每页 50 行，去掉页长菜单，收窄搜索框。见 gene-id-mouse.png。
- CM-01 至 07 保留默认展开、周期列、每组重置、无分组提示，见 color_management.png 和 color-picker.png。
- AB-01 至 06 保留公共标题、标志、正文、章节和出处，窄屏标志居中。见 about.png、about-390.png。

## 2026-12-15 普通页复测

WSL 的 catch/rebuild/resume35/simplefull.log 记录本机 CNX 清单可用时的 40 项浏览器测试全部通过，无跳过。simple.log 在未指定大数据目录时只发现 18 项，不能充当全部用例。两轮 R 检查分别为 Gene ID 47 条、应用配置 42 条、上传 45 条。浏览器测试使用 stats 目录中的 datainfo、groups、misc 三个文件。登录验收仍单列，未由上述结果代替。

复用 catch/rebuild/vp/paired43 下 21 张原版与新版并排图。本轮重跑截图在 resume35/simple-shots，按下表查找。

| 页面 | 原有并排图目录与张数 | 本次主要截图 |
| --- | --- | --- |
| Data info | data_info 4 | data-info、data-info-welcome |
| Groups | groups 7 | groups-bars、groups-sankey、groups-table、groups-focus-390x844 |
| Gene ID | gene_id_conversion 3 | gene-id、gene-id-mouse |
| Colour management | color_management 4 | colour-management、picker |
| About | about 3 | about、about-320、about-390 |

## 2026-12-16 欢迎语与表单对照

- 本机 resume31/vpdraw16/data_info 的 welcome 全页对照用相同的 VP_WELCOME 文案，两个页面均检查文案可见。默认不设置时沿用 full 的无欢迎语画面。
- resume31/login-{initial,busy,error,handoff}.side.png 对照初始、等待、错误和过渡。form31.sh 在回环地址启动仅含页面的 Shiny 外壳，使用各自的品牌、CSS、脚本和表单。空表单点击后核对 aria-busy。错误文案节点以及登录组件消失由测试模拟，未绑定账号服务，不作为认证结果。
- simpleR31.log 的 Gene ID、配置与上传共 134 条断言通过，零跳过。完整登录套件未纳入此结论。

- 2026-12-16：LG-08 使用测试应用新建的本地演示账号正常进入工作区，核对首个数据集指纹，表单离场，页面无错误。和初始表单及浏览器返回时的过渡恢复一起运行，resume31/normB.log 三项全部通过。此记录仅针对上述界面流程。About 深色主题与窄屏复核见 vp05-measure.md。

### 追加核对 · VP-05f

在 WSL 上使用测试应用和临时账号。Projects/catch/rebuild/next31/normal5.log 记录五项界面流程，全部通过。覆盖初始文案、正常进入预期工作区、登录失败提示与重试、忙碌时防重复提交和返回页面后清除过渡。未覆盖完整登录浏览器套件。

vp05fR.log 覆盖本项指定的全部五个 R 文件。Gene ID 47、应用配置 42、上传 45、登录模块 31、会话授权 49，共 214 条断言通过。未跳过。和先前 134 条的范围有重叠，不能相加。

另查旧报告中的包检查问题。checkcontract.log 对应的 WSL 镜像只复制工作树的 Git 索引到临时 Git 目录，用实际跟踪清单检验站点目录。包检查 16 条通过，原有品牌检查跳过一条。延迟导入 246 条通过。仅限这两个文件的复核，不据此判断旧格式相关的其他文件。


### VP-05f 最终回归 · 2026-12-16

在隔离的临时工作区运行仓库原命令 npm run e2e:login，9 项全部通过，0 跳过。见 catch/rebuild/next31/loginisolated.log。统计页 npm run e2e:stats 共 69 项全部通过，见同目录 statsLatest.log。指定五份 R 测试共 214 条断言通过，见 vp05fR.log。上述记录补齐前文分批检查的范围。对照图沿用本页索引，登录四态的外观与实际登录流程分别核对。
