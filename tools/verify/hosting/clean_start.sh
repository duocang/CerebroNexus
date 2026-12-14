#!/usr/bin/env bash
# A-01 / A-02: an app made by createShinyApp() starts in a clean R session that has
# only the installed package: no source tree, no working directory of the
# project, no R profile. Run inside the R environment (the nix shell of
# ~/ci/CerebroNexus):
#
#   clean_start.sh <package source> <work dir> [read-only]
#
# 1. installs the package from <package source> into <work dir>/lib;
# 2. in one R session (R_LIBS = that library, --vanilla) makes the app with
#    createShinyApp() from tests/protocol-samples/tiny.cnx;
# 3. in another R session, started in an unrelated folder, runs
#    shiny::runApp("<app>") the way a hosting platform does (explicit host and
#    port) and fetches the page, the script, the manifest and a data array with
#    curl, then looks at the response headers;
# 4. with `read-only`, the app folder and the user's cache are made unwritable
#    first (it has to run as a user who is not root).
set -euo pipefail
SRC=$1
WORK=$2
RO=${3:-}
LIB=$WORK/lib
APP=$WORK/app/clean-app
mkdir -p "$LIB" "$WORK/elsewhere" "$WORK/app"
R CMD INSTALL --no-docs --library="$LIB" "$SRC" >"$WORK/install.log" 2>&1 || { tail -20 "$WORK/install.log"; exit 1; }
export R_LIBS="$LIB"
export R_PROFILE_USER=/dev/null R_ENVIRON_USER=/dev/null

echo "== the installed package"
Rscript --vanilla -e 'cat(find.package("CerebroNexus"), as.character(packageVersion("CerebroNexus")), "\n")'

echo "== createShinyApp() in a clean session"
rm -rf "$APP" "$APP.previous"
Rscript --vanilla -e '
  library(CerebroNexus)
  sample <- commandArgs(TRUE)[[1]]
  app <- createShinyApp(c(Clean = sample), result_dir = commandArgs(TRUE)[[2]], welcome_message = "Clean start")
  cat(app, "\n")
  stopifnot(!any(grepl("\\.R$", setdiff(list.files(app, recursive = TRUE), "app.R"))))
  print(list.files(app, recursive = TRUE, include.dirs = FALSE)[1:6])
' "$SRC/tests/protocol-samples/tiny.cnx" "$APP"

if [ "$RO" = "read-only" ]; then
  chmod -R a-w "$APP"
  mkdir -p "$WORK/ro-home"
  chmod a-w "$WORK/ro-home"
  export HOME="$WORK/ro-home" R_USER_CACHE_DIR="$WORK/ro-home"
  if touch "$APP/probe" 2>/dev/null; then echo "the folder can still be written; run as a user that is not root"; rm -f "$APP/probe"; exit 3; fi
  echo "== the app folder is read-only"
fi

PORT=$(Rscript --vanilla -e 'cat(httpuv::randomPort())')
cd "$WORK/elsewhere"
echo "== runApp(<app>) from $(pwd), port $PORT"
Rscript --vanilla -e '
  cat("package:", find.package("CerebroNexus"), "\n")
  shiny::runApp(commandArgs(TRUE)[[1]], host = "127.0.0.1", port = as.integer(commandArgs(TRUE)[[2]]), launch.browser = FALSE)
' "$APP" "$PORT" >"$WORK/server.log" 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
for i in $(seq 1 60); do
  if curl -fs -o /dev/null "http://127.0.0.1:$PORT/"; then break; fi
  kill -0 $PID 2>/dev/null || { echo "the app stopped:"; cat "$WORK/server.log"; exit 1; }
  sleep 1
done
BASE="http://127.0.0.1:$PORT"
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
echo "page:        $(code "$BASE/")"
curl -s "$BASE/" | grep -o 'id="cnx-boot"' | head -1
curl -s "$BASE/" | grep -o 'Clean start' | head -1
echo "viewer.js:   $(code "$BASE/cnx-web/viewer.js")"
FP=$(curl -s "$BASE/" | grep -o 'cnx1-[0-9a-f]\{32\}' | head -1)
echo "fingerprint: $FP"
echo "manifest:    $(code "$BASE/cnx-data/$FP/manifest.json")"
echo "outside:     $(code --path-as-is "$BASE/cnx-data/$FP/../../app.R")  (400 expected)"
echo "== response headers of the manifest"
curl -sI "$BASE/cnx-data/$FP/manifest.json" | grep -i "cache-control\|content-encoding\|HTTP/"
echo "== the server's own output"
cat "$WORK/server.log"
