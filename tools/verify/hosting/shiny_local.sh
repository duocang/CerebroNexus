#!/usr/bin/env bash
# From the repository root, supply a new work directory outside the checkout.
# Requires a non-root account, installed Shiny Server, Chrome and srcts dependencies.
set -euo pipefail
base=$(realpath "$1")
test "$(id -u)" != 0
mkdir "$base/site" "$base/logs" "$base/bookmarks" "$base/lib"
export R_LIBS="$base/lib"
R CMD INSTALL --no-docs --no-help --no-html --no-demo --library="$R_LIBS" .
Rscript --vanilla -e '
  library(CerebroNexus)
  createShinyApp(c(Clean=normalizePath("tests/protocol-samples/tiny.cnx")),
                 result_dir=commandArgs(TRUE)[1], welcome_message="Clean start")
' "$base/site/demo"
# The server starts a fresh R process with its own environment.
printf 'R_LIBS=%s/lib\n' "$base" > "$base/site/demo/.Renviron"
chmod -R a-w "$base/site/demo"
port=$(Rscript --vanilla -e 'cat(httpuv::randomPort())')
cat > "$base/server.conf" <<EOF
run_as $(id -un);
bookmark_state_dir $base/bookmarks;
preserve_logs true;
server {
  listen $port 127.0.0.1;
  location / {
    site_dir $base/site;
    log_dir $base/logs;
    app_idle_timeout 5;
    app_init_timeout 100;
  }
}
EOF
shiny-server "$base/server.conf" > "$base/server.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
url="http://127.0.0.1:$port/demo"
for i in $(seq 1 30); do
  if ! kill -0 "$pid" 2>/dev/null; then tail -20 "$base/server.log"; exit 1; fi
  if curl -s -o /dev/null "$url"; then break; fi
  sleep 1
done
node tools/verify/hosting/shiny_local.mjs "$url"
count=$(find "$base/logs" -name 'demo-*.log' | wc -l)
echo "Worker logs: $count"
test "$count" -ge 2
