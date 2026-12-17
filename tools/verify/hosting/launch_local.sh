#!/usr/bin/env bash
# Run in a WSL source mirror. No export, static packaging or external hosting.
set -euo pipefail
export DEMO_DIR=$(realpath "${1:?directory with both verified CNX archives and checksums.md5}")
base=${CNX_LAUNCH_WORK:-$(mktemp -d)}
echo "Test cache $base"
export R_USER_CACHE_DIR=$base/cache
export MIRROR_PORT=$(Rscript -e 'cat(httpuv::randomPort())')
export APP_PORT=$(Rscript -e 'cat(httpuv::randomPort())')
python3 -m http.server "$MIRROR_PORT" --bind 127.0.0.1 --directory "$DEMO_DIR" >>"$base/http.log" 2>&1 &
mirror=$!
trap 'kill "$mirror" "${app:-}" 2>/dev/null || true' EXIT
Rscript - <<'RS' &
pkgload::load_all(".", quiet = TRUE)
root <- Sys.getenv("DEMO_DIR")
sums <- read.table(file.path(root, "checksums.md5"), colClasses = "character")
ids <- c("xenium", "xenium5k")
catalog <- lapply(ids, function(id) {
  file <- paste0(id, ".cnx.tar")
  list(url = paste0("http://127.0.0.1:", Sys.getenv("MIRROR_PORT"), "/", file),
       size = file.size(file.path(root, file)), md5 = sums$V1[match(file, sums$V2)])
})
options(CerebroNexus.large_demos = setNames(catalog, ids), cerebro.viewer_task_workers = 0L)
print(system.time(paths <- downloadDemoData(c(names(.demo_datasets), ids))))
print(system.time(again <- downloadDemoData(names(paths))))
stopifnot(length(paths) == 8L, identical(paths, again))
print(names(paths))
launchCerebro(paths, initial_page = "data_info", port = as.integer(Sys.getenv("APP_PORT")), launch.browser = FALSE)
RS
app=$!
ready=false
for i in {1..1200}; do
  kill -0 "$app"
  if curl -fsS "http://127.0.0.1:$APP_PORT/" >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
"$ready" || { echo "Viewer did not start" >&2; exit 1; }
test "$(grep -c 'GET .*cnx.tar HTTP' "$base/http.log")" = 2
node --input-type=module - <<'JS'
import assert from "node:assert/strict";
import { startBrowser } from "./tests/e2e/projection/harness.mjs";
const browser = await startBrowser();
try {
  const expected = [[2000,100],[2000,248],[405,300],[5020,200],[1000,2000],[180,164],[2000,248],[63162,5006]];
  for (const [i, [cells, genes]] of expected.entries()) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto("http://127.0.0.1:" + process.env.APP_PORT + "/?page=data_info&dataset=d0" + (i+1));
    await page.waitForFunction(() => window.__cnxProbe?.stats()?.cards?.length > 0);
    const cards = await page.evaluate(() => window.__cnxProbe.stats().cards);
    assert.equal(cards.find(c => c.label === "Cells")?.value, cells);
    assert.equal(cards.find(c => c.label === "Genes")?.value, genes);
    assert.deepEqual(errors, []);
    console.log(i+1, cells, genes);
    await page.close();
  }
} finally { await browser.close(); }
JS
