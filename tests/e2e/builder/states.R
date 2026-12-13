# A Builder with nine data sets, one in each of the eight states and one more
# that is configurable while its values are still written (spec 6.11). The task
# table is what R's queue would say; the files are in the run folder.
source(file.path(root, "tests", "testthat", "helper-bapp.R"), local = TRUE)

file_for <- function(name) bapp_test_file(scratch, paste0(name, ".rds"))
names_of <- c(
  "queued",
  "probing",
  "values_pending",
  "configurable",
  "ready",
  "blocked",
  "failed",
  "changed",
  "relink"
)
files <- vapply(names_of, file_for, "")
names(files) <- names_of
recipe <- bapp_test_recipe(as.list(files))
# a source that is gone, and one that was read and is gone
file.remove(files[["blocked"]], files[["relink"]])
# a source that changed after the recipe was made
writeBin(as.raw(1:40), files[["changed"]])

row <- function(
  dataset,
  step,
  state,
  done = NA_real_,
  total = NA_real_,
  error = NA_character_,
  phase = NA_character_
) {
  data.frame(
    key = paste(dataset, step),
    id = paste(dataset, step),
    step = step,
    dataset = dataset,
    state = state,
    done = done,
    total = total,
    phase = phase,
    reused = FALSE,
    error = error,
    stringsAsFactors = FALSE
  )
}
tasks <- function() {
  rbind(
    row("d02", "probe", "running"),
    row("d03", "probe", "done"),
    row("d03", "ingest", "running", done = 3, total = 10, phase = "cells"),
    row("d04", "ingest", "done"),
    row("d04", "expression", "running", done = 1, total = 4),
    row("d05", "ingest", "done"),
    row("d05", "expression", "done"),
    row("d07", "ingest", "failed", error = "the object has no counts"),
    row("d08", "ingest", "done"),
    row("d08", "expression", "done")
  )
}
ws <- bapp_workspace(
  recipe,
  scratch = scratch,
  tasks = tasks,
  read_before = "d09"
)
bapp_app_object(access_key, scratch, host = "127.0.0.1", port = port, ws = ws)
