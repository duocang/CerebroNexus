# 并排截图工具与旧版基线截图集（VP-05a）

给 VP-05b 起各页子任务用：对**同一数据、同一视口、同一状态**，旧 Viewer（冻结基线 `cc06cf5e8`，只读）和新 Viewer（当前 worktree）各开一个，进到同一页同一状态，存旧、新、左右并排三张 PNG。旧版基线截图已经拍好，页面子任务只需要拍新版，再和基线并排。

工具在 `tools/verify/vp-shots/`，截图和中间产物在 `C:\Users\wangx\Projects\catch\rebuild\vp\`（不进仓库）。

## 前提

- Windows 上跑（真实 GPU 的 Chrome，`--use-angle=d3d11`），Windows R `C:\R\R-4.6.1`（在 PATH 里）、`srcts/node_modules`（worktree 里的联接）、系统 Chrome。只拍图，不计时；机器负载大时单张会慢，但不影响可比性。
- 旧 Viewer 用基线 checkout `C:\Users\wangx\Projects\worktrees\CerebroNexus\base-cc06cf5e8`（`--old-checkout` 可改）。只读运行，工具不会写它。
- 数据在 `C:\Users\wangx\Projects\data\large-examples\`（`--data` 可改）：旧版读 `<名>\viewer\h5\*.crb`，新版读 `cnx\<名>.cnx` 或 `cnx-content\<名>.cnx`。
- 新版用 `--checkout`（默认是工具所在的 worktree）里的 `inst/web/dist`：改了 TS 先 `cd srcts && npm run build`。

## 用法

```
# 看矩阵：页、状态、视口、数据集
node tools/verify/vp-shots/shots.mjs --list [--pages projection,groups]

# 页面子任务的常规用法：拍新版，旧版用基线集，输出旧、新、并排三张
node tools/verify/vp-shots/shots.mjs --pages projection --states empty,selection --side new --use-baseline \
     --out C:/Users/wangx/Projects/catch/rebuild/vp/<子任务>

# 旧新都重拍（基线集里没有的状态，或要确认旧版此刻的样子）
node tools/verify/vp-shots/shots.mjs --pages projection --states split --side both --out <文件夹>

# 重拍旧版基线集（写进 vp/old/）
node tools/verify/vp-shots/shots.mjs --side old --baseline [--pages ...]

# 同一张拍两遍，报告两遍之间不同的地方（找不稳定的元素）
node tools/verify/vp-shots/shots.mjs --side old --twice --states empty --out <文件夹>
```

| 参数 | 含义 |
|---|---|
| `--pages` `--states` `--viewports` | 逗号分隔，缺省为全部；视口写 `1440x900`、`390x844` |
| `--side old\|new\|both` | 拍哪一边，缺省 `both` |
| `--baseline` | 旧版图写进基线目录（`<基线目录>/<页>/<状态>-<视口>.png`），不加后缀 |
| `--use-baseline` | 旧版图从基线目录读，不起旧 Viewer |
| `--baseline-dir` | 基线目录，缺省 `catch\rebuild\vp\old` |
| `--out` | 输出目录，缺省 `catch\rebuild\vp\out` |
| `--twice` | 每张拍两遍并比较 |
| `--old-checkout` `--checkout` `--data` `--work` | 旧基线 checkout、新版 checkout、数据目录、工作目录 |

输出：`<out>/<页>/<状态>-<视口>.old.png`、`.new.png`、`.side.png`（左旧右新，顶上一条标注两边的提交号）；`<out>/index.tsv` 每张一行（成功或失败，控制台报错、跳过的步骤）。`dark` 状态只有新版（旧版没有深色主题），文件名是 `dark-1440x900.new.png`。环境变量 `VP_DEBUG=1` 打印每一步的用时和启动命令。

## 工作方式

- 每个（数据集、一边）起一个 R 服务（空闲端口，结束时连同子进程一起结束）；每张图一个全新的浏览器上下文，重新打开页面再做状态，所以状态之间互不影响。
- **等到画面不再变化**才截图：每 450 ms 截一次屏，连续三次相同（旧版还要 Shiny 不忙、当前页没有可见的重算中输出）。加载卡片、转圈、控件迟到都因此被等掉。截图时冻结动画和光标。
- 滚动页：`full` 状态把视口拉高到内容高度再拍（只用于内容不随视口高度变的页：Data info、Groups、About、Colour management）；`scroll` 状态滚到页底再拍（Projection、Gene expression、Trajectory 等，旧版图的高度跟视口走，拉高视口会把图拉得很高）。
- 选区用套索画一个矩形（按画布的比例位置，两边同一比例）；悬停、点击取"离目标最近的一个画出来的点"（从截图里找饱和色的点），所以两边落在各自画面里相近的位置。
- 数据集在两个 Viewer 里叫同一个名字（`lib/datasets.mjs` 的 `label`）。

## 加一个状态

每页一个文件 `tools/verify/vp-shots/states/<页>.mjs`，导出 `{ page, dataset, states }`；`states.<名>` 是 `{ desc, viewports?, dataset?, full?, scroll?, old?(c), new?(c) }`。`old`、`new` 是进入状态的动作（空表示页面刚打开的样子），`c.page` 是 Playwright 的页，`c.side` 是 `"old"` 或 `"new"`。公共动作在 `lib/helpers.mjs`（套索、悬停、选下拉、开 Settings/Info/Share、加基因……）。新文件要加进 `states/index.mjs` 的 `FILES`。每页必须有 `empty`；`dark` 由 `index.mjs` 自动加上。

旧版状态动作里常用的 id 在各页文件里能看到（旧 Viewer 的 Shiny 输入 id，如 `overview_projection_more_button`）。

__STATES__
