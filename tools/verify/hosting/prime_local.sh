#!/usr/bin/env bash
# Run from a WSL mirror with a Prime or V1 CNX and optional demo name.
# Keep the isolated cache, server log and archive for inspection.
set -euo pipefail
test -f "${1:?Pass the CNX folder}/manifest.json"
test -d srcts/node_modules
export BASE=$(mktemp -d)
echo "$BASE"
export R_USER_CACHE_DIR=$BASE/cache
mkdir "$BASE/host"
export DEMO_SOURCE="$1" DEMO_NAME="${2:-xenium5k}"
case "$DEMO_NAME" in
  xenium5k) suite=prime ;;
  xenium) suite=xenium-v1 ;;
  *) exit 2 ;;
esac
Rscript -e 'pkgload::load_all(); packCerebro(Sys.getenv("DEMO_SOURCE"), file.path(Sys.getenv("BASE"), "host", paste0(Sys.getenv("DEMO_NAME"),".cnx.tar")))'
Rscript -e "testthat::test_local(filter='^demo-large-cnx$',reporter='summary')"
python3 -u -m http.server 0 --bind 127.0.0.1 --directory "$BASE/host" >"$BASE/http.log" 2>&1 &
server=$!
trap 'kill "$server" || true' EXIT
sleep 1
export PORT=$(awk '/Serving/{print $6;exit}' "$BASE/http.log")
Rscript - <<'EOF'
pkgload::load_all()
base<-Sys.getenv("BASE")
name<-Sys.getenv("DEMO_NAME")
a<-file.path(base,"host",paste0(name,".cnx.tar"))
e<-list(url=paste0("http://127.0.0.1:",Sys.getenv("PORT"),"/",basename(a)),size=file.size(a),md5=unname(tools::md5sum(a)))
options(CerebroNexus.large_demos=setNames(list(e),name))
got<-downloadDemoData(name)
print(got)
stopifnot(identical(names(got),name),validateCerebro(unname(got),level="full")$ok)
stopifnot(identical(got,downloadDemoData(name)))
writeLines(unname(got),file.path(base,"dataset"))
app <- createShinyApp(unname(got), file.path(base, "published"), initial_page = "spatial")
cfg <- vapp_read_config(file.path(app, "config.json"))$config
stopifnot(length(cfg$datasets) == 1L, dir.exists(cfg$datasets[[1]]$tile_dir))
print(cfg$datasets[[1]]$tile_dir)
EOF
test "$(grep -c "GET /$DEMO_NAME.cnx.tar" "$BASE/http.log")" = 1
echo 'verified one transfer for two calls'
export CNX_TASK_WORKERS=0 CNX_PRIME=$(cat "$BASE/dataset") CNX_E2E_TMP=$(mktemp -d)
export CNX_DEMO_APP="$BASE/published"
export CNX_XENIUM="$CNX_PRIME"
cd srcts
node --test --test-timeout=240000 ../tests/e2e/viv/"$suite".e2e.mjs
