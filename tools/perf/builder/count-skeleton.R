# Gate B, condition 5 (spec 13): how many lines the scheduling part of the engine and the Builder's server
# skeleton have. Run from the package root:
#   Rscript tools/perf/builder/count-skeleton.R
#
# A line counts when it is not blank and not a comment (its first non-blank character is not `#`; roxygen lines
# start with `#'` and so are comments). Nothing else is left out: a line of `}` counts.
#
# Every file of `R/eng_*.R` and `R/bapp_*.R` is in exactly one group. The groups say what the file does:
#   dispatch  what spec 13 names: recipe, step framework, cache, tasks, publish (plus `buildCerebro()`, the entry)
#   package   what is written beside the data sets of an app (app files, report, login) and the objects the
#             export functions pass in
#   rules     what the engine decides from a recipe and the staged data: defaults, problems, palettes
#   bodies    the work of a step that is neither an analysis nor a source adapter
#   adapter   source adapters (excluded by spec 13)
#   analysis  analysis functions (excluded by spec 13)
#   ingest    the `ingest` step and what it writes
#   builder   the Builder's server skeleton (`bapp_*`)
# and three readings of "the scheduling part", from narrow to wide, each with and without the `ingest` files:
#   narrow    dispatch + builder
#   middle    dispatch + package + rules + builder
#   wide      everything but adapter and analysis (the reading of the task: all of `eng_*` except `eng_source*`,
#             `eng_steps_analysis`, `eng_steps_markers`, `eng_steps_groupstats`, and, for "without ingest",
#             `eng_ingest*`), plus builder
files <- list(
  dispatch = c(
    "eng_recipe",
    "eng_steps",
    "eng_steps_defs",
    "eng_steps_run",
    "eng_cache",
    "eng_progress",
    "eng_jobs",
    "eng_jobs_session",
    "eng_budget",
    "eng_precompute",
    "eng_expression_stats",
    "eng_publish",
    "eng_build",
    "eng_util"
  ),
  package = c(
    "eng_package",
    "eng_report",
    "eng_login",
    "eng_object",
    "eng_export"
  ),
  rules = c("eng_defaults", "eng_issues", "eng_palette"),
  bodies = c(
    "eng_steps_probe_ingest",
    "eng_steps_assemble",
    "eng_steps_expression",
    "eng_steps_attach",
    "eng_attach_table"
  ),
  adapter = c(
    "eng_source",
    "eng_source_h5ad",
    "eng_source_identity",
    "eng_source_sce",
    "eng_source_seurat",
    "eng_source_spatialdata"
  ),
  analysis = c("eng_steps_analysis", "eng_steps_markers", "eng_steps_groupstats"),
  ingest = c("eng_ingest", "eng_ingest_content", "eng_ingest_spatial")
)

code_lines <- function(file) {
  lines <- readLines(file, warn = FALSE)
  sum(!grepl("^\\s*(#.*)?$", lines))
}

eng <- sub("\\.R$", "", basename(Sys.glob("R/eng_*.R")))
bapp <- sub("\\.R$", "", basename(Sys.glob("R/bapp_*.R")))
files$builder <- bapp
all_files <- unlist(files, use.names = FALSE)
stopifnot(!anyDuplicated(all_files))
stopifnot(setequal(all_files, c(eng, bapp)))

table <- data.frame(
  file = all_files,
  group = rep(names(files), lengths(files)),
  lines = vapply(all_files, function(f) code_lines(file.path("R", paste0(f, ".R"))), 0L),
  total = vapply(all_files, function(f) length(readLines(file.path("R", paste0(f, ".R")), warn = FALSE)), 0L),
  row.names = NULL
)
print(table, row.names = FALSE)

by <- tapply(table$lines, factor(table$group, names(files)), sum)
cat("\nlines by group (not blank, not comment)\n")
print(by)
cat(sprintf("\nall eng_* and bapp_* files: %d (%d physical)\n", sum(table$lines), sum(table$total)))

g <- function(...) sum(by[c(...)])
readings <- rbind(
  data.frame(reading = "narrow", ingest = "without", lines = g("dispatch", "builder")),
  data.frame(reading = "narrow", ingest = "with", lines = g("dispatch", "builder", "ingest")),
  data.frame(reading = "middle", ingest = "without", lines = g("dispatch", "package", "rules", "builder")),
  data.frame(reading = "middle", ingest = "with", lines = g("dispatch", "package", "rules", "builder", "ingest")),
  data.frame(reading = "wide", ingest = "without", lines = g("dispatch", "package", "rules", "bodies", "builder")),
  data.frame(reading = "wide", ingest = "with", lines = g("dispatch", "package", "rules", "bodies", "builder", "ingest"))
)
readings$over_4000 <- sprintf("%+.0f%%", (readings$lines / 4000 - 1) * 100)
cat("\nreadings\n")
print(readings, row.names = FALSE)
cat(sprintf("\nthe engine side of the narrow reading: %d; the Builder's: %d\n", by[["dispatch"]], by[["builder"]]))
