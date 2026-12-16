# Builder 空间输入覆盖记录

本表区分本轮执行与已有测试入口。未有完整证据的行仍需复核。端到端记录见 measure-builder-spatial.md。

| 编号 | 证据和范围 |
| --- | --- |
| BI-P01、P02 | buildersections.test.tsx 和 test-eng-issues-spatial.R 检查切片选择与不可用切片。缺 59 个切片的计时。 |
| BI-P03、P05 | spatial.e2e.mjs 跑通单图，picturelist.e2e.mjs、builderpictures.test.ts 覆盖命名和复用，待复核多切片流程。 |
| BI-P04 | alignment.e2e.mjs 十个像素对照均通过，见 measure-builder-spatial.md。 |
| BI-P06、P07、P08 | 组合图含旋转、翻转和点大小、透明度。分区及列选择入口 sectionlooks.e2e.mjs。 |
| BI-P11 | spatial.e2e.mjs 真实触发、缩放修正、构建并打开。 |
| BI-P12、P13、P14、P15、BI-X03 图片部分 | test-eng-issues-spatial.R、test-bapp-images.R、pictures.e2e.mjs。BI-P13 为保留编号，不可读图片统一触发 BI-X03。仍缺其余问题的逐项页面触发证据。 |
| BI-P17 | test-eng-assemble-spatial.R 验证构建报告提示，alignment.e2e.mjs 核对超过 8192 像素的图像。 |

同一 Visium breast 样本的对齐编辑页见本机 resume31/visium-alignment.html。左侧是旧版载入三套示例后选择乳腺切片，右侧是新版读取相同的 RDS 并添加 H&E。两边保留各自的默认参数。此图用于核对操作入口，精确配准另见十组像素检查。
