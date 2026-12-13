# T_adapter of the budget in spec 10.5 ("a big h5ad, from the file chosen to the data set being configurable"):
# the time to read the file's head with the source adapter, in a fresh process with the installed package.
#
#   Rscript tools/perf/builder/time-adapter.R <library with the installed package> <file> [<repeats, default 1>]
#
# Prints one line per repeat: `cells N obs_var_s X adapter_s Y`.
#   adapter_s  T_adapter: `eng_source()`, `probe()`, `cell_names()`, `meta()`, `embeddings()` and `layers()` of the
#              source, the calls the `probe` step makes; no matrix is read and no value is written.
#   obs_var_s  only the reading of obs and var (the denominator the gate B review also reported); a record, not the budget.
# Each repeat is its own R process (package load and file cache as for a first use). Run the set before and after
# the measurement of the Builder, on an idle machine, and take the larger T_adapter (spec 10.5).
args <- commandArgs(TRUE)
if (length(args) < 2L) {
  stop("usage: Rscript time-adapter.R <library> <file> [<repeats>]")
}
repeats <- if (length(args) >= 3L) as.integer(args[[3L]]) else 1L
if (repeats > 1L) {
  script <- sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE))
  for (i in seq_len(repeats)) {
    system2(
      file.path(R.home("bin"), "Rscript"),
      c(shQuote(script), shQuote(args[[1L]]), shQuote(args[[2L]]))
    )
  }
  quit(status = 0L)
}
.libPaths(c(args[[1L]], .libPaths()))
invisible(suppressMessages(loadNamespace("CerebroNexus")))
ns <- asNamespace("CerebroNexus")
file <- args[[2L]]
tm <- function(expr) {
  t0 <- proc.time()[["elapsed"]]
  force(expr)
  proc.time()[["elapsed"]] - t0
}
invisible(gc(FALSE))
t_obs <- tm({
  ctx <- ns$.h5adContext(file)
  o <- ns$.h5adReadDataFrame(ctx, "obs")
  v <- ns$.h5adReadDataFrame(ctx, "var")
})
cells <- length(o$index)
invisible(gc(FALSE))
t_all <- tm({
  src <- ns$eng_source(file)
  p <- src$probe()
  cn <- src$cell_names()
  m <- src$meta()
  e <- src$embeddings()
  l <- src$layers()
})
cat(sprintf("cells %d obs_var_s %.2f adapter_s %.2f\n", cells, t_obs, t_all))
