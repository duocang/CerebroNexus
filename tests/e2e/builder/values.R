# A Builder with one data set that can be configured (its file's head is read)
# whose values of the metadata are still being written: `ingest` stays running
# until the file `values.written` appears in the run's temp folder, then it is
# done and the page is told (spec 6.11). Nothing depends on timing: the test
# writes the file when it wants the values to be written.
source(file.path(root, "tests", "testthat", "helper-bapp.R"), local = TRUE)

flag <- file.path(Sys.getenv("TMPDIR"), "values.written")
recipe <- bapp_test_recipe(list(PBMC = bapp_test_file(scratch, "pbmc.rds")))

row <- function(step, state, done = NA_real_, total = NA_real_) {
  data.frame(
    key = paste("d01", step),
    id = paste("d01", step),
    step = step,
    dataset = "d01",
    state = state,
    done = done,
    total = total,
    phase = NA_character_,
    reused = FALSE,
    error = NA_character_,
    stringsAsFactors = FALSE
  )
}
tasks <- function() {
  if (file.exists(flag)) {
    rbind(row("probe", "done"), row("ingest", "done"))
  } else {
    rbind(row("probe", "done"), row("ingest", "running", done = 3, total = 10))
  }
}
heads <- list(
  d01 = list(
    columns = list(
      list(name = "cell_type", type = "character"),
      list(name = "nCount", type = "numeric")
    ),
    reductions = list(list(name = "umap", dims = 2L))
  )
)
ws <- bapp_workspace(recipe, scratch = scratch, tasks = tasks, heads = heads)

# A workspace that is given its tasks runs no queue, so nothing looks at them:
# this timer tells the pages when the file appears.
seen <- new.env()
seen$written <- FALSE
watch <- function() {
  now <- file.exists(flag)
  if (!identical(now, seen$written)) {
    seen$written <- now
    bapp_ws_publish(ws)
  }
  # cnx-rules: allow no-later-order (a fixed timer: it orders nothing)
  later::later(watch, 0.1)
}
# cnx-rules: allow no-later-order (a fixed timer: it orders nothing)
later::later(watch, 0.1)

bapp_app_object(access_key, scratch, host = "127.0.0.1", port = port, ws = ws)
