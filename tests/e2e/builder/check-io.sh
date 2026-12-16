#!/usr/bin/env bash
# Run from srcts/ on Linux with strace, Python 3 and the Builder E2E dependencies.
set -eu
CNX_E2E_TMP=$(mktemp -d "${TMPDIR:-/tmp}/cnx-io-XXXXXX")
export CNX_E2E_TMP
export CNX_RSCRIPT=$(command -v Rscript)
export CNX_TRACE="$CNX_E2E_TMP/io"
echo "$CNX_E2E_TMP"
cat > "$CNX_E2E_TMP/Rscript" <<'SH'
#!/bin/bash
exec strace -D -ff -y -s 0 -e trace=read,write,pread64,pwrite64,copy_file_range,sendfile,link,linkat -o "$CNX_TRACE" "$CNX_RSCRIPT" "$@"
SH
chmod +x "$CNX_E2E_TMP/Rscript"
PATH="$CNX_E2E_TMP:$PATH" node --test --test-name-pattern='click [12]:' --test-timeout=420000 ../tests/e2e/builder/build.e2e.mjs
python3 ../tests/e2e/builder/check-io.py "$CNX_E2E_TMP" ../inst/extdata/examples/pbmc_seurat.rds
