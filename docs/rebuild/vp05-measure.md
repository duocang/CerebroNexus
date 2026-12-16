# VP-05o · 2026-12-16

## 界面核对

本机 Chrome，WSL，tiny.cnx，深色系统偏好。用页面导航列出的 17 个地址分别从 1440×900 调整到 390×844。逐页核对当前菜单、正文及文档宽度，34 张截图在 catch/rebuild/vp/measure/screen31，日志 resume31/screen31.log。17 页都有正文，没有整页横向溢出或 pageerror。About 标志左半部分深色对比不足（VP-05f），HLA 图沿用宽屏的相机比例导致窄屏截点（VP-05m）。按页面内图表另查，整页宽度不能代替图表可读性。

## 等待统一测量窗口

按所有者要求，功能结束前不跑性能。首帧、数据切换、选基因、换着色、Linked views 及 Spatial reference、FP-02 空闲设备复测均未测。旧记录不算本版结果。

更新：screen31/fixed 的四张图覆盖两处修正。About 沿用侧栏根据主题着色的字标。HLA 根据新面板大小和节点直径重新取景，仅在当前视野仍为初始视野时生效。缩放后改变窗口保持手动相机，重置回到新尺寸。resume31/zooE.log 的 30 项通过，缺少符合旧设置的数据部分由 hla31realb.log 补测 10/10，hla31pair.log 的 Class I × II 变体 1/1。全量并发时一例配准在 30 秒超时，原限时复测 zoomfix.log 46/46。

## 大数据功能复测（2026-12-16）

按原参考值执行四个 reference 套件，不设置样本筛选。计数和坐标、读出文件、颜色、均值、表达比例、Moran 统计与保存的选区仍按原数值断言。使用 Projects/data/large-examples/cnx 中现有的 11 套 CNX。日志在 Projects/catch/rebuild/next31。测试过程中记录的等待时间不作为性能样本。

| 命令 | 通过 | 跳过 | 记录 |
| --- | ---: | ---: | --- |
| npm run e2e:reference | 22 | 0 | projectionfinal.log |
| npm run e2e:expression:reference | 22 | 0 | exprall.log |
| npm run e2e:linked:reference | 6 | 0 | linkall.log |
| npm run e2e:spatial:reference | 9 | 0 | spaceall.log |

旧脚本在数值菜单里找分类变量、用已替换的保存按钮、将侧栏全局开关与抽屉局部开关误作同一个。现按实际控件操作。另在 DLPFC 与 CosMx 复现分类下拉框超出窗口，按上下可用高度摆放菜单并检查可达范围。初次失败保留在 refnew.log、refprobe.log、projectionB.log。投影复测采用菜单修正后的版本，其他三项在修正前的独立镜像上完成。

| 验收项 | 结论与责任 |
| --- | --- |
| 小、中、大三档首帧和图例调整后画布高度 | 未测。按所有者顺序，功能完成后由 VP-05o 同时复测 VP-01 与旧基线 |
| 三档换数据、切回、换页返回、关闭再开 | 未测。同一窗口用 measure.mjs 记录 |
| FP-02 缓存下换基因与百万点平移 | 未测。须等功能完成和机器空闲，按 issues-sp-parity.md 复核 |
