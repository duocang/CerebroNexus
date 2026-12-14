# Helpers of the tests of the Builder's Projects (B-18, B-19).

project_skip <- function() {
  skip_if_not_installed("processx")
  skip_if_not_installed("ps")
  skip_if_not_installed("mirai")
  skip_if_not_installed("Seurat")
}

# What a test of Projects needs around it: its own list of recent Projects, and
# the folders it makes to be ones a typed path may point into.
project_env <- function(env = parent.frame()) {
  file <- withr::local_tempfile(fileext = ".json", .local_envir = env)
  withr::local_options(
    cerebro.builder.recent_file = file,
    cerebro.builder.read_roots = tempdir(),
    .local_envir = env
  )
  file
}

# A workspace that has a folder and no queue (nothing runs).
project_ws <- function(recipe = NULL, env = parent.frame()) {
  root <- withr::local_tempdir(.local_envir = env)
  scratch <- bapp_scratch_create(root)
  ws <- bapp_workspace(recipe, scratch = scratch, tasks = bapp_tasks_empty)
  withr::defer(bapp_ws_close(ws), envir = env)
  ws
}

project_recipe <- function(n = 2L, name = "test") {
  dir <- withr::local_tempdir(.local_envir = parent.frame())
  files <- stats::setNames(
    lapply(seq_len(n), function(i) bapp_test_file(dir, sprintf("f%d.rds", i))),
    sprintf("Set %d", seq_len(n))
  )
  recipe <- bapp_test_recipe(files)
  eng_recipe_edit(recipe, "name", name)
}

# Write a recipe into a folder as a Project does.
project_write <- function(dir, recipe, hook = NULL) {
  bapp_project_write(dir, bapp_recipe_text(recipe), hook = hook)
}

# Run R code in a process of its own that has the package.
project_child <- function(code, args = character(), log = NULL) {
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  script <- withr::local_tempfile(fileext = ".R", .local_envir = parent.frame())
  writeLines(
    c(
      sprintf("suppressMessages(pkgload::load_all('%s', quiet = TRUE))", root),
      "args <- commandArgs(TRUE)",
      code
    ),
    script
  )
  processx::process$new(
    file.path(R.home("bin"), "Rscript"),
    c(script, args),
    stdout = log %||% "|",
    stderr = if (is.null(log)) "|" else "2>&1",
    cleanup = TRUE,
    windows_hide_window = TRUE
  )
}

wait_for <- function(path, process, timeout = 120) {
  start <- Sys.time()
  while (!file.exists(path)) {
    if (!process$is_alive()) {
      stop(
        "the child ended before ",
        basename(path),
        ": ",
        paste(utils::tail(process$read_error_lines(), 5L), collapse = " ")
      )
    }
    if (as.numeric(difftime(Sys.time(), start, units = "secs")) > timeout) {
      stop("timeout waiting for ", path)
    }
    Sys.sleep(0.05)
  }
  invisible(TRUE)
}
