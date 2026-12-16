# Builder 空间输入覆盖记录

本表区分本轮执行与已有测试入口。未有完整证据的行仍需复核。端到端记录见 measure-builder-spatial.md。

| 编号 | 证据和范围 |
| --- | --- |
| BI-P01、P02 | sections.e2e.mjs 用真实列表组件显示无效切片的原因。59 个有效切片滚到最后，最多挂载 13 行，去掉末项后只剩 1 至 58。test-eng-issues-spatial.R 检查无效坐标在选用时阻塞。 |
| BI-P03、P05 | picturelist.e2e.mjs 从键盘添加、改名、换图保留平移、删除。另用 small_visium.h5ad 两个切片，将第一片的图片应用到全部，第二片得到相同文件，未继承第一片的像素范围和对齐。 |
| BI-P04 | alignment.e2e.mjs 十个像素对照均通过，见 measure-builder-spatial.md。 |
| BI-P06、P07、P08 | 组合图含旋转、翻转和点大小、透明度。sectionlooks.e2e.mjs 对三个区域连续九次修改，检查每个区域的大小、透明度和角度，没有新作业或进程。 |
| BI-P11 | spatial.e2e.mjs 真实触发、缩放修正、构建并打开。 |
| BI-P12 | picturelist.e2e.mjs 从键盘提交空名称与已用名称，分别显示错误。test-eng-issues-spatial.R 检查从配方进入的同类问题。 |
| BI-P13、BI-X03 图片部分 | 两者是同一问题，使用 BI-X03。pictures.e2e.mjs 验证损坏、格式与后缀不符、选择后文件消失和恢复。 |
| BI-P14 | aligncontrols.e2e.mjs 拒绝非正缩放。picturelist.e2e.mjs 对每像素单位输入零，显示错误且保留 1，改为 2 后配方更新。 |
| BI-P15 | sectionlooks.e2e.mjs 通过页面的编辑接口送入失效的样本列名，确认阻止构建。用下拉菜单选择 cell_type 后解除。 |
| BI-P17 | test-eng-assemble-spatial.R 验证构建报告提示，alignment.e2e.mjs 核对超过 8192 像素的图像。 |

同一 Visium breast 样本的对齐编辑页见本机 resume31/visium-alignment.html。左侧是旧版载入三套示例后选择乳腺切片，右侧是新版读取相同的 RDS 并添加 H&E。两边保留各自的默认参数。此图用于核对操作入口，精确配准另见十组像素检查。
