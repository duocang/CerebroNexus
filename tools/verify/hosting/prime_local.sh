#!/usr/bin/env bash
# Run from a WSL mirror with a Prime CNX made by tools/reference/xenium_focus.R.
# Keep the isolated cache, server log and archive for inspection.
set -euo pipefail
test -f "${1:?Pass the Prime CNX folder}/manifest.json"
test -d srcts/node_modules
export BASE=$(mktemp -d)
echo "$BASE"
export R_USER_CACHE_DIR=$BASE/cache
mkdir "$BASE/host"
export PRIME_SOURCE="$1"
Rscript -e 'pkgload::load_all(); packCerebro(Sys.getenv("PRIME_SOURCE"), file.path(Sys.getenv("BASE"), "host", "xenium5k.cnx.tar"))'
Rscript -e "testthat::test_local(filter='^demo-large-cnx$',reporter='summary')"
python3 -u -m http.server 0 --bind 127.0.0.1 --directory "$BASE/host" >"$BASE/http.log" 2>&1 &
server=$!
trap 'kill "$server" || true' EXIT
sleep 1
export PORT=$(awk '/Serving/{print $6;exit}' "$BASE/http.log")
Rscript - <<'EOF'
pkgload::load_all()
base<-Sys.getenv("BASE")
a<-file.path(base,"host","xenium5k.cnx.tar")
e<-list(url=paste0("http://127.0.0.1:",Sys.getenv("PORT"),"/xenium5k.cnx.tar"),size=file.size(a),md5=unname(tools::md5sum(a)))
options(CerebroNexus.large_demos=list(xenium5k=e))
got<-downloadDemoData("xenium5k")
print(got)
stopifnot(identical(names(got),"xenium5k"),validateCerebro(unname(got),level="full")$ok)
stopifnot(identical(got,downloadDemoData("xenium5k")))
writeLines(unname(got),file.path(base,"dataset"))
EOF
test "$(grep -c 'GET /xenium5k.cnx.tar' "$BASE/http.log")" = 1
echo 'verified one transfer for two calls'
export CNX_TASK_WORKERS=0 CNX_PRIME=$(cat "$BASE/dataset") CNX_E2E_TMP=$(mktemp -d)
cd srcts
node --test --test-timeout=240000 ../tests/e2e/viv/prime.e2e.mjs