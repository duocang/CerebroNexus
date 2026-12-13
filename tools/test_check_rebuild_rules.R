#!/usr/bin/env Rscript
# Tests for tools/check_rebuild_rules.R: every rule fires on the bad fixture tree,
# nothing fires on the allowed cases, an empty tree and the repository pass.
# Usage: Rscript tools/test_check_rebuild_rules.R   (from the repository root)

Sys.setenv(CNX_RULES_NO_MAIN = "1")
source("tools/check_rebuild_rules.R")

fail <- 0L
check <- function(ok, what) {
  cat(if (ok) "ok   " else "FAIL ", what, "\n", sep = "")
  if (!ok) fail <<- fail + 1L
}

bad <- run_checks(normalizePath("tools/rules-fixtures/bad"))
key <- vapply(bad, function(x) paste(x$rule, x$file, sep = " @ "), "")
has <- function(rule, file) any(key == paste(rule, file, sep = " @ "))

expected <- list(
  c("no-superassign", "R/vapp_bad.R"),
  c("no-superassign", "R/bapp_bad.R"),
  c("no-later-order", "R/vapp_bad.R"),
  c("no-custom-message", "R/vapp_bad.R"),
  c("no-renderui-input", "R/vapp_bad.R"),
  c("no-renderui-input", "R/bapp_bad.R"),
  c("no-old-format", "R/vapp_bad.R"),
  c("hdf5-only-in-h5ad-adapter", "R/vapp_bad.R"),
  c("hdf5-only-in-h5ad-adapter", "R/eng_bad.R"),
  c("no-path-literal", "R/vapp_bad.R"),
  c("no-runtime-source", "R/vapp_bad.R"),
  c("no-legacy-branch", "R/vapp_bad.R"),
  c("no-shiny-in-engine", "R/eng_bad.R"),
  c("no-staleness-field", "R/eng_bad.R"),
  c("no-file-hash", "R/eng_bad.R"),
  c("max-lines-r", "R/cnx_long.R"),
  c("max-lines-ts", "srcts/src/protocol/long.ts"),
  c("no-recipe-password", "inst/cnx/recipe.schema.json"),
  c("bridge-only-shiny", "srcts/src/ui/panel.ts"),
  c("store-only-fetch", "srcts/src/ui/panel.ts"),
  c("render-only-getcontext", "srcts/src/ui/panel.ts"),
  c("module-direction", "srcts/src/ui/panel.ts"),
  c("module-direction", "srcts/src/store/get.ts"),
  c("no-module-cycle", "srcts/src/state/model.ts"),
  c("no-staleness-field", "srcts/src/builder_x/b.ts"),
  c("no-builder-local-state", "srcts/src/builder_x/b.ts"),
  c("remote-fetch-only-in-img-remote", "R/img_bad.R"),
  c("no-shiny-in-engine", "R/img_bad.R"),
  c("remote-fetch-only-in-img-remote", "R/img_remote_bad.R"),
  c("wasm-only-in-store", "srcts/src/ui/panel.ts"),
  c("no-source-regex-in-tests", "tests/testthat/test-eng-src.R"),
  c("no-source-regex-in-tests", "srcts/test/read.test.ts")
)
for (e in expected) {
  check(has(e[1], e[2]), paste("reports", e[1], "in", e[2]))
}
# no-module-cycle is reported once per cycle, in either file of the cycle
check(any(grepl("^no-module-cycle", key)), "reports an import cycle")

# things that must stay quiet
quiet <- function(file, rule = NULL) {
  hits <- bad[vapply(
    bad,
    function(x) x$file == file && (is.null(rule) || x$rule == rule),
    NA
  )]
  length(hits) == 0L
}
check(
  quiet("R/vapp_data_service.R"),
  "vapp_data_service.R may send custom messages"
)
check(quiet("R/vapp_ok.R"), "an explicit waiver silences a line")
check(
  quiet("R/img_remote_ok.R"),
  "an exit to the web after a host check, or with a waiver, is allowed in img_remote*.R"
)
check(
  sum(vapply(
    bad,
    function(x) {
      x$file == "R/img_bad.R" && x$rule == "remote-fetch-only-in-img-remote"
    },
    NA
  )) ==
    2L,
  "download.file() and url() are both exits to the web outside img_remote*.R"
)
check(
  quiet("srcts/src/store/get.ts", "wasm-only-in-store"),
  "store may use WebAssembly"
)
check(quiet("R/eng_source_h5ad.R"), "the h5ad adapter may use rhdf5")
check(quiet("R/cnx_ok.R"), "cnx_*.R may name dataset paths")
check(
  quiet("srcts/src/store/get.ts", "store-only-fetch"),
  "store may call fetch"
)
check(quiet("srcts/src/bridge/b.ts"), "bridge may use Shiny")
check(
  quiet("srcts/src/builder_x/b.ts", "module-direction"),
  "builder modules may use the shared modules"
)
local_state_lines <- vapply(
  bad[vapply(
    bad,
    function(x) x$rule == "no-builder-local-state",
    NA
  )],
  function(x) x$line,
  1L
)
check(
  identical(as.integer(local_state_lines), 3L),
  "a queue variable is reported; a status label 'queued' and an unrelated name are not"
)
check(
  any(vapply(
    bad,
    function(x) {
      x$file == "srcts/src/ui/panel.ts" &&
        x$rule == "module-direction" &&
        x$line == 7L
    },
    NA
  )),
  "a shared module must not import a builder module"
)
check(
  quiet("srcts/src/render/draw.ts", "render-only-getcontext"),
  "render may call getContext"
)
check(
  sum(vapply(
    bad,
    function(x) x$file == "R/bapp_bad.R" && x$rule == "no-renderui-input",
    NA
  )) ==
    1L,
  "renderUI without an input is not reported"
)
check(
  !any(vapply(
    bad,
    function(x) {
      x$file == "R/vapp_bad.R" && x$rule == "no-superassign" && x$line == 17L
    },
    NA
  )),
  "comments are ignored"
)

check(
  length(run_checks(normalizePath("tools/rules-fixtures/empty"))) == 0L,
  "an empty tree passes"
)
check(length(run_checks(normalizePath("."))) == 0L, "the repository passes")

if (fail) {
  cat(fail, "failure(s)\n")
  quit(status = 1L)
}
cat("all rule-check tests passed\n")
