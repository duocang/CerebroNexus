# 待决问题

需要的功能不在功能清单里、或规格没写到的细节，记在这里（规格第 12.6 节）。每条写明日期、问题、现状、谁来决定。

## Q-001 pkgdown 会把 `docs/rebuild/` 一起发布（2026-12-11，S-02）

- 现状：`.github/workflows/pkgdown.yaml` 把整个 `docs/` 部署到 gh-pages，而 pkgdown 的输出目录也是 `docs/`。`docs/rebuild/` 里的规格、任务清单会出现在站点上。
- 影响：发布前（只在本地提交）无影响；若将来推送，规格文件会被公开。
- 候选做法：在 `_pkgdown.yml` 里把 `destination` 改到 `docs/site` 并同步改 workflow 的 `folder`；或发布前把 `docs/rebuild/` 移出 `docs/`。
- 状态：未决，推送之前处理。
