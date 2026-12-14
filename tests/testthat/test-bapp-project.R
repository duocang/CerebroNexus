# B-18: the Project: the recipe on disk (written whole, with a backup, saved a
# second after the last change), the lock, opening, and saving as a Project.

# -- the recipe on disk ----------------------------------------------------------------

test_that("the recipe is written whole, the one before it is kept, and the same text is not written twice", {
  dir <- withr::local_tempdir()
  one <- project_recipe(2L, "first")
  two <- eng_recipe_edit(one, c("datasets", "d01", "name"), "Renamed")
  project_write(dir, one)
  # the text is what the engine's own writer makes
  expect_equal(bapp_recipe_text(one), eng_recipe_json(one))
  expect_equal(
    readBin(bapp_project_file(dir), "raw", 1e6),
    charToRaw(eng_recipe_json(one))
  )
  expect_false(file.exists(paste0(bapp_project_file(dir), ".bak")))
  project_write(dir, two)
  expect_equal(
    eng_recipe_read(bapp_project_file(dir))$datasets[[1L]]$name,
    "Renamed"
  )
  expect_equal(
    eng_recipe_read(paste0(bapp_project_file(dir), ".bak"))$datasets[[1L]]$name,
    "Set 1"
  )
  # nothing is left beside them
  expect_setequal(
    list.files(dir, all.files = TRUE, no.. = TRUE),
    c("recipe.json", "recipe.json.bak")
  )
})

test_that("a recipe goes to disk in under 50 milliseconds", {
  dir <- withr::local_tempdir()
  # a recipe with a dozen data sets that have settings, as a real one has
  recipe <- project_recipe(12L)
  for (i in 1:12) {
    id <- sprintf("d%02d", i)
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", id, "meta", "groups"),
      list("seurat_clusters", "sample", "cell_type")
    )
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", id, "meta", "colors", "sample", "A"),
      "#336699"
    )
  }
  project_write(dir, recipe)
  took <- vapply(
    1:30,
    function(i) {
      edited <- eng_recipe_edit(
        recipe,
        c("datasets", "d01", "name"),
        paste("n", i)
      )
      {
        start <- Sys.time()
        project_write(dir, edited)
        as.numeric(difftime(Sys.time(), start, units = "secs"))
      }
    },
    0
  )
  message(sprintf(
    "write of a 12 data set recipe: median %.1f ms, max %.1f ms",
    1000 * stats::median(took),
    1000 * max(took)
  ))
  expect_lt(stats::median(took), 0.05)
  # one slow write in thirty is the disk or a virus scanner, not the writer: the
  # tail is judged at the 90th percentile and the maximum is only printed
  expect_lt(unname(stats::quantile(took, 0.9)), 0.05)
})

test_that("the recipe is read from the backup when recipe.json is gone or is not whole, and a recipe of another version is refused", {
  dir <- withr::local_tempdir()
  project_write(dir, project_recipe(1L, "one"))
  project_write(dir, project_recipe(1L, "two"))
  got <- bapp_project_read(dir)
  expect_false(got$recovered)
  expect_equal(got$recipe$name, "two")
  file <- bapp_project_file(dir)
  # cut off, as a write that stopped leaves it
  writeBin(readBin(file, "raw", 40L), file)
  got <- bapp_project_read(dir)
  expect_true(got$recovered)
  expect_equal(got$recipe$name, "one")
  expect_match(got$why, "cannot read the recipe")
  unlink(file)
  expect_equal(bapp_project_read(dir)$recipe$name, "one")
  expect_true(bapp_project_read(dir)$recovered)
  # another version is not a reason to take the older file
  project_write(dir, project_recipe(1L, "three"))
  text <- sub(
    '"recipe": 1',
    '"recipe": 2',
    paste(readLines(file), collapse = "\n"),
    fixed = TRUE
  )
  expect_match(text, '"recipe": 2', fixed = TRUE)
  writeLines(text, file)
  expect_error(bapp_project_read(dir), "version 2", class = "bapp_refused")
  # nothing at all
  empty <- withr::local_tempdir()
  expect_error(
    bapp_project_read(empty),
    "holds no Project",
    class = "bapp_refused"
  )
})

# -- killing the process that writes -------------------------------------------------------------

test_that("a process killed in the middle of writing leaves recipe.json or recipe.json.bak whole", {
  project_skip()
  # two recipes the writer alternates between; the one before them is `base`
  base <- project_recipe(3L, "base")
  a <- eng_recipe_edit(base, "name", "A")
  b <- eng_recipe_edit(base, "name", "B")
  files <- list(
    base = withr::local_tempfile(fileext = ".json"),
    a = withr::local_tempfile(fileext = ".json"),
    b = withr::local_tempfile(fileext = ".json")
  )
  eng_recipe_write(base, files$base)
  eng_recipe_write(a, files$a)
  eng_recipe_write(b, files$b)
  names_ok <- c("base", "A", "B")

  # (1) stopped at each stage of the write, as long as it takes to kill it
  staged <- function(stage) {
    dir <- withr::local_tempdir(.local_envir = parent.frame())
    project_write(dir, base)
    project_write(dir, a)
    marker <- file.path(dir, paste0("reached-", stage))
    child <- project_child(
      c(
        "dir <- args[1]; stage <- args[2]; next_recipe <- eng_recipe_read(args[3])",
        "hook <- function(s) if (identical(s, stage)) {",
        "  file.create(file.path(dir, paste0('reached-', s))); Sys.sleep(600) }",
        "bapp_project_write(dir, bapp_recipe_text(next_recipe), hook = hook)"
      ),
      c(dir, stage, files$b)
    )
    withr::defer(child$kill(), envir = parent.frame())
    wait_for(marker, child)
    child$kill()
    child$wait(5000)
    list(dir = dir, read = bapp_project_read(dir))
  }
  early <- staged("written")
  # the new text is whole beside it, the current file is untouched
  expect_equal(early$read$recipe$name, "A")
  expect_false(early$read$recovered)
  late <- staged("backed_up")
  # recipe.json is not there at this moment: the backup is the recipe
  expect_false(file.exists(bapp_project_file(late$dir)))
  expect_true(file.exists(paste0(bapp_project_file(late$dir), ".bak")))
  expect_equal(late$read$recipe$name, "A")
  expect_true(late$read$recovered)

  # (2) killed at random moments while it writes without stopping
  dirs <- character()
  children <- list()
  for (i in 1:4) {
    dir <- withr::local_tempdir()
    project_write(dir, base)
    children[[i]] <- project_child(
      c(
        "dir <- args[1]",
        "a <- eng_recipe_read(args[2]); b <- eng_recipe_read(args[3])",
        "for (i in 1:100000) {",
        "  bapp_project_write(dir, bapp_recipe_text(if (i %% 2) a else b))",
        "  if (i == 20L) file.create(file.path(dir, 'started')) }"
      ),
      c(dir, files$a, files$b)
    )
    dirs[[i]] <- dir
  }
  withr::defer(
    for (c in children) {
      c$kill()
    }
  )
  found <- character()
  set.seed(7)
  for (i in 1:4) {
    wait_for(file.path(dirs[[i]], "started"), children[[i]])
    Sys.sleep(stats::runif(1L, 0.05, 1.5))
    children[[i]]$kill()
    children[[i]]$wait(5000)
    got <- bapp_project_read(dirs[[i]])
    expect_true(got$recipe$name %in% names_ok)
    found <- c(found, if (got$recovered) "recovered" else "current")
  }
  message("killed while writing: ", paste(found, collapse = ", "))
})

test_that("a shifted boot-time estimate does not give a live Project to another writer", {
  skip_if_not_installed("ps")
  owner <- list(
    host = bapp_project_host(), pid = Sys.getpid(),
    started = bapp_process_started() + 7, boot = bapp_boot_time() + 7
  )
  expect_true(bapp_project_holder_alive(owner))
  owner$started <- owner$started - 30
  expect_false(bapp_project_holder_alive(owner))
})

# -- the lock ----------------------------------------------------------------------------------

test_that("the lock is taken, kept by its owner, refused to another, and taken over when its process is gone", {
  project_skip()
  dir <- withr::local_tempdir()
  expect_true(bapp_project_lock(dir, "me")$held)
  expect_true(bapp_project_lock(dir, "me")$held)
  # a process that is running holds one
  child <- processx::process$new(
    file.path(R.home("bin"), "Rscript"),
    c("-e", "Sys.sleep(600)"),
    cleanup = TRUE,
    windows_hide_window = TRUE
  )
  withr::defer(child$kill())
  info <- list(
    pid = child$get_pid(),
    host = bapp_project_host(),
    started = as.numeric(ps::ps_create_time(ps::ps_handle(child$get_pid()))),
    time = "2026-01-01T00:00:00+0000",
    holder = "other"
  )
  other <- withr::local_tempdir()
  writeLines(
    as.character(jsonlite::toJSON(info, auto_unbox = TRUE)),
    bapp_project_lock_file(other)
  )
  got <- bapp_project_lock(other, "me")
  expect_false(got$held)
  expect_equal(got$holder$pid, child$get_pid())
  expect_match(bapp_project_holder_text(got$holder), "process")
  # giving the lock back is only for its owner
  bapp_project_unlock(other, "me")
  expect_true(file.exists(bapp_project_lock_file(other)))
  # the process ends: the lock is stale and is taken
  child$kill()
  child$wait(5000)
  expect_true(bapp_project_lock(other, "me")$held)
  expect_equal(bapp_project_lock_info(other)$holder, "me")
  bapp_project_unlock(other, "me")
  expect_false(file.exists(bapp_project_lock_file(other)))
  # a lock that is no lock at all
  writeLines("not json", bapp_project_lock_file(dir))
  expect_true(bapp_project_lock(dir, "you")$held)
})

test_that("a Project another running Builder has open is opened read-only, and it says so", {
  project_skip()
  project_env()
  dir <- withr::local_tempdir()
  project_write(dir, project_recipe(2L, "shared"))
  # a Builder process that holds the lock (its own workspace opened the Project)
  child <- project_child(
    c(
      "ws <- bapp_workspace(NULL)",
      "bapp_project_open(ws, args[1])",
      "file.create(file.path(args[1], 'child-has-it'))",
      "Sys.sleep(600)"
    ),
    dir
  )
  withr::defer(child$kill())
  wait_for(file.path(dir, "child-has-it"), child)
  ws <- project_ws()
  bapp_project_open(ws, dir)
  state <- bapp_ws_state(ws)$project
  expect_true(state$readonly)
  expect_match(state$note, "read-only")
  expect_match(state$note, as.character(child$get_pid()), fixed = TRUE)
  expect_length(bapp_ws_state(ws)$datasets, 2L)
  # nothing in it can be changed, and nothing is written
  edit <- bapp_ws_edit(ws, bapp_test_edit(c("datasets", "d01", "name"), "Mine"))
  expect_false(edit$ok)
  expect_match(edit$error, "read-only")
  expect_equal(ws$recipe$datasets[[1L]]$name, "Set 1")
  expect_false(bapp_ws_set(ws, c("output", "name"), "x")$ok)
  added <- bapp_ws_add_paths(ws, bapp_test_file(withr::local_tempdir()))
  expect_length(added$added, 0L)
  expect_match(added$refused, "read-only")
  ws$version <- ws$version + 1L
  expect_false(bapp_ws_autosave(ws, force = TRUE))
  expect_equal(bapp_project_read(dir)$recipe$datasets[[1L]]$name, "Set 1")
  # the lock stays with the one that has it when this closes
  bapp_ws_close(ws)
  expect_equal(bapp_project_lock_info(dir)$pid, child$get_pid())
  # it is still held: taking over is refused
  ws <- project_ws()
  bapp_project_open(ws, dir)
  taken <- bapp_action_take_lock(ws, list(), "p")
  expect_false(taken$ok)
  expect_match(taken$error, "still open")
  # when the other Builder is gone, the lock is taken and the Project can be changed
  child$kill()
  child$wait(5000)
  taken <- bapp_action_take_lock(ws, list(), "p")
  expect_true(taken$ok, info = taken$error)
  expect_false(bapp_ws_state(ws)$project$readonly)
  expect_true(
    bapp_ws_edit(ws, bapp_test_edit(c("datasets", "d01", "name"), "Mine"))$ok
  )
})

# -- opening and saving ------------------------------------------------------------------------

test_that("opening a Project reads its recipe, takes the lock and puts it in the list of recent Projects", {
  project_skip()
  recent <- project_env()
  dir <- withr::local_tempdir()
  recipe <- project_recipe(2L, "mine")
  project_write(dir, recipe)
  ws <- project_ws()
  expect_null(bapp_ws_state(ws)$project$path)
  opened <- bapp_action_open_project(ws, list(path = dir), "p")
  expect_true(opened$ok, info = opened$error)
  state <- bapp_ws_state(ws)
  expect_equal(state$project$path, eng_identity_path(dir))
  expect_false(state$project$readonly)
  expect_null(state$project$note)
  expect_equal(
    vapply(state$datasets, function(d) d$name, ""),
    c("Set 1", "Set 2")
  )
  expect_equal(bapp_project_lock_info(dir)$pid, Sys.getpid())
  expect_equal(
    vapply(state$project$recent, function(r) r$path, ""),
    eng_identity_path(dir)
  )
  expect_true(state$project$recent[[1L]]$exists)
  expect_true(file.exists(recent))
  # a source that is not there was read once: its data set says "find the file"
  # (in the workspace without a queue the status is that of the problem)
  expect_equal(
    unname(vapply(ws$source_state, function(s) s$state, "")),
    c("ok", "ok")
  )
  # closing lets go of the lock
  bapp_ws_close(ws)
  expect_false(file.exists(bapp_project_lock_file(dir)))
})

test_that("opening replaces the data sets that are not in a Project only when told it may, and a folder without a Project is refused", {
  project_skip()
  project_env()
  dir <- withr::local_tempdir()
  project_write(dir, project_recipe(1L, "other"))
  ws <- project_ws(project_recipe(2L, "unsaved"))
  refused <- bapp_action_open_project(ws, list(path = dir), "p")
  expect_false(refused$ok)
  expect_match(refused$error, "not saved")
  expect_equal(length(ws$recipe$datasets), 2L)
  expect_true(
    bapp_action_open_project(ws, list(path = dir, replace = TRUE), "p")$ok
  )
  expect_equal(ws$recipe$datasets[[1L]]$name, "Set 1")
  expect_equal(length(ws$recipe$datasets), 1L)
  empty <- withr::local_tempdir()
  none <- bapp_action_open_project(ws, list(path = empty), "p")
  expect_false(none$ok)
  expect_match(none$error, "holds no Project")
  # a typed path outside the folders the Builder reads from
  withr::local_options(cerebro.builder.read_roots = withr::local_tempdir())
  outside <- bapp_action_open_project(ws, list(path = dir), "p")
  expect_false(outside$ok)
  expect_match(outside$error, "outside")
})

test_that("saving as a Project writes the recipe, moves the uploads, and says what is wrong with a folder that cannot be used", {
  project_skip()
  project_env()
  ws <- project_ws(project_recipe(2L, "work"))
  dir <- file.path(withr::local_tempdir(), "my project")
  # an upload of the run
  up <- file.path(ws$scratch, "sources")
  dir.create(up)
  file.copy(bapp_test_file(withr::local_tempdir(), "up.rds"), up)
  ws$recipe <- eng_recipe_edit(
    ws$recipe,
    c("datasets", "d03"),
    list(
      id = "d03",
      name = "Up",
      source = list(
        kind = "upload",
        path = "sources/up.rds",
        format = "seurat_rds",
        identity = eng_identity(file.path(up, "up.rds"))
      )
    )
  )
  done <- bapp_action_save_project(ws, list(path = dir), "p")
  expect_true(done$ok, info = done$error)
  state <- bapp_ws_state(ws)
  expect_equal(state$project$name, "my project")
  expect_false(state$project$readonly)
  disk <- bapp_project_read(dir)
  expect_equal(eng_recipe_json(disk$recipe), eng_recipe_json(ws$recipe))
  expect_true(file.exists(file.path(dir, "sources", "up.rds")))
  expect_false(file.exists(file.path(ws$scratch, "sources", "up.rds")))
  expect_equal(bapp_project_lock_info(dir)$pid, Sys.getpid())
  expect_equal(bapp_ws_home(ws), eng_identity_path(dir))
  # the uploads are found where they were put: nothing is "missing"
  expect_equal(
    unname(vapply(ws$source_state, function(s) s$state, "")),
    c("ok", "ok", "ok")
  )
  # a second Project from the same workspace is not made, and a folder that has one is not written over
  again <- bapp_action_save_project(
    ws,
    list(path = withr::local_tempdir()),
    "p"
  )
  expect_false(again$ok)
  expect_match(again$error, "Project already")
  other <- project_ws(project_recipe(1L))
  taken <- bapp_action_save_project(other, list(path = dir), "p")
  expect_false(taken$ok)
  expect_match(taken$error, "holds a Project already")
})

test_that("closing a Project leaves an empty workspace and lets go of the lock", {
  project_skip()
  project_env()
  dir <- withr::local_tempdir()
  project_write(dir, project_recipe(2L, "mine"))
  ws <- project_ws()
  bapp_project_open(ws, dir)
  expect_true(bapp_action_close_project(ws, list(), "p")$ok)
  expect_null(bapp_ws_state(ws)$project$path)
  expect_length(ws$recipe$datasets, 0L)
  expect_false(file.exists(bapp_project_lock_file(dir)))
  # what was in the Project is still on disk
  expect_equal(length(bapp_project_read(dir)$recipe$datasets), 2L)
})

test_that("the list of recent Projects keeps the newest first, once each, and forgets one on request", {
  project_skip()
  recent <- project_env()
  dirs <- character()
  for (i in 1:3) {
    dirs[[i]] <- withr::local_tempdir()
    project_write(dirs[[i]], project_recipe(1L))
  }
  ws <- project_ws()
  for (d in c(dirs, dirs[[1L]])) {
    expect_true(
      bapp_project_reply(function() bapp_project_open(ws, d, replace = TRUE))$ok
    )
  }
  paths <- vapply(bapp_ws_state(ws)$project$recent, function(r) r$path, "")
  expect_equal(paths, eng_identity_path(dirs[c(1L, 3L, 2L)]))
  # a folder that is gone is listed, and said to be
  unlink(dirs[[2L]], recursive = TRUE)
  rows <- bapp_ws_state(ws)$project$recent
  expect_equal(vapply(rows, function(r) r$exists, NA), c(TRUE, TRUE, FALSE))
  expect_true(bapp_action_forget_project(ws, list(path = dirs[[2L]]), "p")$ok)
  expect_length(bapp_ws_state(ws)$project$recent, 2L)
  # a list that cannot be read is an empty list
  writeLines("{", recent)
  expect_length(bapp_ws_state(ws)$project$recent, 0L)
})

# -- saving by itself ---------------------------------------------------------------------------

test_that("a change is written a second after the last one, and not before", {
  project_skip()
  project_env()
  dir <- withr::local_tempdir()
  project_write(dir, project_recipe(2L, "auto"))
  ws <- project_ws()
  now <- 100
  ws$clock <- function() now
  bapp_project_open(ws, dir)
  disk <- function() bapp_project_read(dir)$recipe$datasets[[1L]]$name
  # nothing changed: nothing is written
  bapp_ws_tick(ws)
  expect_false(file.exists(paste0(bapp_project_file(dir), ".bak")))
  expect_true(
    bapp_ws_edit(ws, bapp_test_edit(c("datasets", "d01", "name"), "One"))$ok
  )
  bapp_ws_tick(ws)
  expect_equal(disk(), "Set 1")
  now <- 100.6
  expect_true(
    bapp_ws_edit(ws, bapp_test_edit(c("datasets", "d01", "name"), "Two"))$ok
  )
  bapp_ws_tick(ws)
  # a second after the first change, but not after the last
  now <- 101.2
  bapp_ws_tick(ws)
  expect_equal(disk(), "Set 1")
  now <- 101.7
  bapp_ws_tick(ws)
  expect_equal(disk(), "Two")
  expect_equal(
    bapp_project_read(dir)$recipe$datasets[[1L]]$name,
    ws$recipe$datasets[[1L]]$name
  )
  # the one before is the backup
  expect_equal(
    eng_recipe_read(paste0(bapp_project_file(dir), ".bak"))$datasets[[1L]]$name,
    "Set 1"
  )
  # an edit that changes nothing is nothing to write
  version <- ws$version
  bapp_ws_edit(ws, bapp_test_edit(c("datasets", "d01", "name"), "Two"))
  expect_equal(ws$version, version)
  # and what has not been written when the Builder closes is written then
  expect_true(
    bapp_ws_edit(ws, bapp_test_edit(c("datasets", "d01", "name"), "Three"))$ok
  )
  bapp_ws_close(ws)
  expect_equal(disk(), "Three")
  expect_false(file.exists(bapp_project_lock_file(dir)))
})

test_that("a write that fails is told to the page and tried again a second later, and the Builder goes on", {
  project_skip()
  project_env()
  dir <- withr::local_tempdir()
  project_write(dir, project_recipe(1L, "auto"))
  ws <- project_ws()
  now <- 0
  ws$clock <- function() now
  bapp_project_open(ws, dir)
  log <- list()
  ws$listeners$p <- function(type, message) log[[length(log) + 1L]] <<- message
  # the backup cannot be made: a folder that is not empty has its name
  bak <- paste0(bapp_project_file(dir), ".bak")
  dir.create(bak)
  file.create(file.path(bak, "in the way"))
  expect_true(
    bapp_ws_edit(ws, bapp_test_edit(c("datasets", "d01", "name"), "X"))$ok
  )
  bapp_ws_tick(ws)
  now <- 2
  bapp_ws_tick(ws)
  expect_match(bapp_ws_state(ws)$project$error, "could not be saved")
  expect_true(any(vapply(log, function(m) !is.null(m$project$error), NA)))
  # it is tried again a second later, and works when the folder does
  unlink(bak, recursive = TRUE)
  now <- 2.5
  bapp_ws_tick(ws)
  expect_false(is.null(bapp_ws_state(ws)$project$error))
  now <- 3.5
  bapp_ws_tick(ws)
  expect_null(bapp_ws_state(ws)$project$error)
  expect_equal(bapp_project_read(dir)$recipe$datasets[[1L]]$name, "X")
})
