# B-22 · Builder 的实际操作路径

在 WSL 的仓库镜像中进入 srcts，运行 npm run e2e:builder。先设置 CNX_E2E_TMP、CNX_E2E_SHOTS 为可写的本机临时目录。不同文件串行，每个用例内仍允许多任务并发。浏览器测试在 tests/e2e/builder 下。所有构建均使用测试样本与临时输出，不覆盖真实项目。

| 操作 | 可以观察到的结果 | 断言 |
| --- | --- | --- |
| 添加默认 Seurat 文件，构建并打开 | 三次点击。首次构建询问一个目录。app.R、config.json 和 datasets 存在，测试启动器回应 | build.e2e.mjs，click 1 到 click 3。系统文件对话框和启动器使用替身 |
| 构建途中关页 | 观察到 running 后关闭唯一页面。同一 R 服务上另开页面收到 done，无第二次构建 | build.e2e.mjs，click 2 |
| 修改名称后重建 | 配方和生成的 config.json 都含新名称，不再询问输出目录 | build.e2e.mjs，changing the data set name |
| 一次选择三个输入 | 同时 running 的数量至少为二，操作界面可继续使用 | datasets.e2e.mjs，system dialog |
| 取消及重试 | 任务终止后可重试。构建取消也能重新申请 | datasets.e2e.mjs，test-bapp-build.R |
| 保存项目，另起进程打开 | 源文件的访问时间不动，缓存可用。模拟文件时间变更，聚焦收到 BI-S06，作者要求重新读入后才出现文件访问 | project.e2e.mjs。在 WSL Linux 的 relatime 文件系统运行。test-bapp-project-sources.R 另断言 session_count 为零并用不可读内容验证 |
| 同卷发布 | 源文件完整读入一次，另限两个 4 KiB 文件头。表达块只写入一份，允许一个字节修正。每个发布文件通过硬链接转交，发布目录只读配置、清单及块目录 | bash ../tests/e2e/builder/check-io.sh |

文件核对需要 Linux strace、Python 3 和支持硬链接的临时目录。用独立进程跟踪 R 及工作进程的文件操作，不记录文件正文。仅跑前两次点击，避免把打开结果后的正常读取、再次构建算到首次发布。检查 read/write 系列调用、链接及拷贝调用，核对源大小、每块大小、实际发布文件的相对路径。资源生成时的 MD5 校验按规格 10.5 单列。这里不测物理磁盘扇区、跨卷复制或速度，耗时预算另见 B-23。
