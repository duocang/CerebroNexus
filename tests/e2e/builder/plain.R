# A Builder with two data sets that are read and ready: the build can start.
source(file.path(root, "tests", "testthat", "helper-bapp.R"), local = TRUE)

files <- list(
  PBMC = bapp_test_file(scratch, "pbmc.rds"),
  Brain = bapp_test_file(scratch, "brain.rds")
)
recipe <- bapp_test_recipe(files)
row <- function(dataset, step) {
  data.frame(
    key = paste(dataset, step),
    id = paste(dataset, step),
    step = step,
    dataset = dataset,
    state = "done",
    done = NA_real_,
    total = NA_real_,
    phase = NA_character_,
    reused = FALSE,
    error = NA_character_,
    stringsAsFactors = FALSE
  )
}
tasks <- function() {
  rbind(
    row("d01", "ingest"),
    row("d01", "expression"),
    row("d02", "ingest"),
    row("d02", "expression")
  )
}
ws <- bapp_workspace(recipe, scratch = scratch, tasks = tasks)
bapp_app_object(access_key, scratch, host = "127.0.0.1", port = port, ws = ws)
