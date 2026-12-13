# Build a data set, change only what the Viewer shows about it (its name), and build again from the
# same cache: what a rebuild after a metadata-only edit costs (X-09; spec 10.5 "only metadata
# changed"). The second build must reuse the expression and the content and run the assembly only.
#
#   Rscript rebuild.R <library> <data set> <data folder> <work folder> <result.json>
#
# The same export function and arguments as `child.R` (entries.R, new side), so the first build is
# the build `measure.R` times. Times are measured in this process; bytes and memory are not.

args <- commandArgs(TRUE)
lib <- args[[1L]]
name <- args[[2L]]
data_dir <- args[[3L]]
work <- args[[4L]]
result <- args[[5L]]

here <- dirname(sub(
  "^--file=",
  "",
  grep("^--file=", commandArgs(FALSE), value = TRUE)[[1L]]
))
source(file.path(here, "entries.R"))
.libPaths(c(lib, .libPaths()))
suppressMessages(loadNamespace("CerebroNexus"))
ns <- asNamespace("CerebroNexus")
spec <- perf_datasets[[name]]
now <- function() proc.time()[["elapsed"]]

cache <- file.path(work, "cache")
dir.create(cache, recursive = TRUE, showWarnings = FALSE)
caught <- new.env()
original <- get("buildCerebro", ns)
unlockBinding("buildCerebro", ns)
assign(
  "buildCerebro",
  function(recipe, cache_arg = NULL, ...) {
    caught$recipe <- recipe
    out <- original(recipe, cache = cache, ...)
    caught$built <- out
    out
  },
  ns
)

names_arg <- perf_arg_names(spec$fun, "new")
call_args <- c(
  stats::setNames(
    list(file.path(data_dir, spec$file)),
    names_arg$source
  ),
  stats::setNames(
    list(file.path(work, "out-1", paste0(name, ".cnx"))),
    names_arg$target
  ),
  spec$new,
  list(verbose = FALSE)
)
dir.create(file.path(work, "out-1"), showWarnings = FALSE)
t <- now()
do.call(get(spec$fun, ns), call_args)
first <- now() - t
first_steps <- caught$built$datasets[[1L]]$steps

# the same recipe with another name, published to another place
recipe <- caught$recipe
recipe <- ns$eng_recipe_edit(
  recipe,
  c("datasets", "d01", "name"),
  paste(recipe$datasets[[1L]]$name, "(renamed)")
)
recipe$output$dir <- file.path(work, "out-2")
dir.create(recipe$output$dir, showWarnings = FALSE)
t <- now()
second_built <- original(recipe, cache = cache, progress = FALSE)
second <- now() - t
t <- now()
checked <- ns$validateCerebro(list.files(recipe$output$dir, full.names = TRUE)[[
  1L
]])
validate_s <- now() - t
steps <- second_built$datasets[[1L]]$steps

out <- list(
  dataset = name,
  first_build_s = first,
  second_build_s = second,
  second_validate_s = validate_s,
  second_steps = lapply(seq_len(nrow(steps)), function(i) {
    as.list(steps[i, c("step", "reused", "seconds"), drop = FALSE])
  }),
  first_steps = lapply(seq_len(nrow(first_steps)), function(i) {
    as.list(first_steps[i, c("step", "reused", "seconds"), drop = FALSE])
  })
)
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = 4), result)
cat(jsonlite::toJSON(out, auto_unbox = TRUE, digits = 4, pretty = TRUE), "\n")
