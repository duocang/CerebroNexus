#!/usr/bin/env bash
# From the WSL checkout, with Chrome, Shiny Server and srcts dependencies installed.
# Serve all six bundled demo archives over loopback. Use a fresh cache.
set -euo pipefail
base=$(mktemp -d)
echo "Temporary work directory: $base"
mkdir "$base"/{lib,cache,mirror,site,logs,bookmarks}
export R_LIBS="$base/lib" R_USER_CACHE_DIR="$base/cache"
(cd "$base" && R CMD build --no-build-vignettes --no-manual "$OLDPWD") > "$base/build.log" 2>&1 || { tail -20 "$base/build.log"; exit 1; }
version=$(Rscript --vanilla -e 'cat(read.dcf("DESCRIPTION")[1,"Version"])')
archive="$base/CerebroNexus_$version.tar.gz"
R CMD INSTALL --no-docs --no-help --no-html --no-demo --library="$R_LIBS" "$archive"
for ref in "v$version" master; do
  mkdir -p "$base/mirror/$ref/inst/extdata/examples/cnx"
done
cp inst/extdata/examples/cnx/{hla-dextramer,xenium-mouse-brain,visium-breast-crop,trekker-4-tissues,complete-viewer}.cnx.tar "$base/mirror/v$version/inst/extdata/examples/cnx/"
cp inst/extdata/examples/cnx/pbmc-tcr-bcr.cnx.tar "$base/mirror/master/inst/extdata/examples/cnx/"
port=$(Rscript --vanilla -e 'cat(httpuv::randomPort())')
python3 -m http.server "$port" --directory "$base/mirror" --bind 127.0.0.1 > "$base/download.log" 2>&1 &
mirror=$!
trap 'kill "$mirror" 2>/dev/null || true' EXIT
Rscript --vanilla - "$base" "$port" <<'RS'
library(CerebroNexus)
args <- commandArgs(TRUE)
base <- args[1]
url <- paste0("http://127.0.0.1:", args[2], "/")
ids <- c("HLA & TCR", "PBMC TCR & BCR", "Mouse brain (Xenium)",
         "Breast cancer (Visium)", "Trekker (four tissues)", "All pages (made up)")
stopifnot(setequal(ids, names(getFromNamespace(".demo_datasets", "CerebroNexus"))))
testthat::with_mocked_bindings({
  stopifnot(!any(file.exists(vapply(unname(getFromNamespace(".demo_datasets", "CerebroNexus")[ids]), getFromNamespace(".demoDataPath", "CerebroNexus"), ""))))
  dirs <- downloadDemoData(ids)
  stopifnot(identical(names(dirs), ids), all(dir.exists(dirs)))
  for (i in seq_along(dirs)) {
    stopifnot(all(file.exists(file.path(dirs[i], "manifest.json"))))
    app <- createShinyApp(dirs[i], result_dir = file.path(base, "site", paste0("demo", i)), initial_page = "data_info")
    writeLines(paste0("R_LIBS=", file.path(base, "lib")), file.path(app, ".Renviron"))
  }
  stopifnot(identical(dirs, downloadDemoData(ids)))
  stopifnot(length(grep("GET ", readLines(file.path(base, "download.log")))) == length(ids) + 1L)
  path <- getFromNamespace(".demoDataPath", "CerebroNexus")(getFromNamespace(".demo_datasets", "CerebroNexus")[[ids[1]]])
  stopifnot(startsWith(normalizePath(path), paste0(base, "/cache/")))
  checksum <- tools::md5sum(path)
  con <- file(path, "r+b")
  first <- readBin(con, "raw", 1)
  seek(con, 0, rw = "write")
  writeBin(as.raw(bitwXor(as.integer(first), 1L)), con)
  close(con)
  stopifnot(!identical(checksum, tools::md5sum(path)))
  stopifnot(identical(dirs, downloadDemoData(ids)), identical(checksum, tools::md5sum(path)))
  cat("Six demos cached without extra requests. Same-size damaged archive repaired.\n")
}, .demo_data_url_base = url, .package = "CerebroNexus")
RS
cat "$base/download.log"
test "$(grep -c 'GET .* 200 ' "$base/download.log")" -eq 7
test "$(grep -c 'GET .* 404 ' "$base/download.log")" -eq 1
port=$(Rscript --vanilla -e 'cat(httpuv::randomPort())')
cat > "$base/server.conf" <<EOF
run_as $(id -un);
bookmark_state_dir $base/bookmarks;
server {
  listen $port 127.0.0.1;
  location / {
    site_dir $base/site;
    log_dir $base/logs;
    app_init_timeout 100;
  }
}
EOF
shiny-server "$base/server.conf" > "$base/server.log" 2>&1 &
server=$!
trap 'kill "$server" "$mirror" 2>/dev/null || true' EXIT
for i in $(seq 1 30); do
  if curl -s -o /dev/null "http://127.0.0.1:$port/"; then break; fi
  sleep 1
done
node --input-type=module - "$port" <<'JS'
import assert from "node:assert/strict";
import { startBrowser } from "./tests/e2e/projection/harness.mjs";
const browser = await startBrowser();
try {
  for (const [id, name, cells, genes] of [
    [1, "HLA & TCR", 2000, 100], [2, "PBMC TCR & BCR", 1000, 2000],
    [3, "Mouse brain (Xenium)", 2000, 248], [4, "Breast cancer (Visium)", 405, 300],
    [5, "Trekker (four tissues)", 5020, 200], [6, "All pages (made up)", 180, 164],
  ]) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const r = await page.goto("http://127.0.0.1:" + process.argv[2] + "/demo" + id + "/", {timeout: 100000});
    assert.equal(r.status(), 200);
    await page.waitForFunction(() => window.__cnxProbe?.page() === "data_info" && window.__cnxProbe.stats()?.cards?.length > 0);
    const cards = await page.evaluate(() => window.__cnxProbe.stats().cards);
    assert.equal(cards.find(c => c.label === "Cells")?.value, cells);
    assert.equal(cards.find(c => c.label === "Genes")?.value, genes);
    console.log(name, cards.filter(c => ["Cells", "Genes"].includes(c.label)));
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
JS
