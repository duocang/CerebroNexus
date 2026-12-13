# The Project of the Builder (spec 6.10): a folder that holds the recipe, the
# cache and the files the user put into it.
#
#   <project>/recipe.json       the recipe
#   <project>/recipe.json.bak   the one before it
#   <project>/cache/            the cache of the engine (can be deleted)
#   <project>/sources/          uploaded sources, and the ones collected into it
#   <project>/.lock             who has the Project open
#
# Without a Project the Builder works as before: the recipe is in memory and the
# cache is in the folder of the run. "Save as Project" chooses a folder, writes
# the recipe and moves the cache there. From then on every change of the recipe
# is written a second after the last one; there is no "unsaved" state. A
# Project another running Builder has open is opened read-only.
#
# The files of the sources (what became of them, what to do about it) are in
# `bapp_project_sources.R`.

BAPP_PROJECT_RECIPE <- "recipe.json"
BAPP_PROJECT_DEBOUNCE <- 1
BAPP_PROJECT_RECENT <- 12L

# -- where the files of a workspace are ---------------------------------------------

#' The folder `sources/` and the paths of uploads are relative to
#'
#' The Project's folder, or the folder of the run when there is no Project.
#' @noRd
bapp_ws_home <- function(ws) {
  ws$project$dir %||% ws$scratch
}

bapp_ws_cache_dir <- function(ws) {
  file.path(bapp_ws_home(ws), "cache")
}

# -- the recipe on disk ------------------------------------------------------------------

bapp_project_file <- function(dir) file.path(dir, BAPP_PROJECT_RECIPE)

# The text of `recipe.json` for a recipe the workspace holds. Every recipe of a
# workspace was made canonical and checked when it was put there, so this does
# not do it again (that is most of the time `eng_recipe_json()` takes, and a
# write is to be fast); the text is the same.
bapp_recipe_text <- function(recipe) {
  paste0(cnx_to_json(recipe), "\n")
}

#' Write the recipe into the Project
#'
#' The new text is written whole to a file of its own first. Then the current
#' `recipe.json` becomes `recipe.json.bak` and the new file takes its name. A
#' process that dies at any point leaves a whole recipe in one of the two names:
#' before the second step `recipe.json` is the old one, between the two steps
#' `recipe.json.bak` is, and after them `recipe.json` is the new one.
#'
#' @param json The text of the recipe (`bapp_recipe_text()`).
#' @param hook `NULL`, or a function called with the stage reached
#'   (`"written"`, then `"backed_up"`); the tests stop a process there.
#' @noRd
bapp_project_write <- function(dir, json, hook = NULL) {
  file <- bapp_project_file(dir)
  bak <- paste0(file, ".bak")
  tmp <- paste0(file, ".tmp-", Sys.getpid())
  on.exit(unlink(tmp), add = TRUE)
  writeBin(charToRaw(enc2utf8(json)), tmp)
  if (!is.null(hook)) {
    hook("written")
  }
  if (file.exists(file) && !suppressWarnings(file.rename(file, bak))) {
    eng_abort(
      sprintf("cannot keep the last recipe as %s", bak),
      class = "eng_write_failed"
    )
  }
  if (!is.null(hook)) {
    hook("backed_up")
  }
  if (!suppressWarnings(file.rename(tmp, file))) {
    eng_abort(
      sprintf("cannot write the recipe to %s", file),
      class = "eng_write_failed"
    )
  }
  json
}

#' Read the recipe of a Project
#'
#' `recipe.json` when it is whole; otherwise `recipe.json.bak`, which the caller
#' is told about (the last change may be missing). A recipe of another version
#' is an error, not a reason to take the older file.
#' @return `list(recipe, recovered, why)`; `why` is what was wrong with
#'   `recipe.json` when the backup was used.
#' @noRd
bapp_project_read <- function(dir) {
  file <- bapp_project_file(dir)
  bak <- paste0(file, ".bak")
  if (!file.exists(file) && !file.exists(bak)) {
    bapp_refuse(sprintf(
      "%s holds no Project (there is no %s in it)",
      dir,
      BAPP_PROJECT_RECIPE
    ))
  }
  first <- if (file.exists(file)) {
    tryCatch(
      list(recipe = eng_recipe_read(file)),
      eng_recipe_version = function(e) list(version = conditionMessage(e)),
      error = function(e) list(why = conditionMessage(e))
    )
  } else {
    list(why = sprintf("%s is missing", BAPP_PROJECT_RECIPE))
  }
  if (!is.null(first$version)) {
    bapp_refuse(first$version)
  }
  if (!is.null(first$recipe)) {
    return(list(recipe = first$recipe, recovered = FALSE, why = NULL))
  }
  second <- if (file.exists(bak)) {
    tryCatch(
      list(recipe = eng_recipe_read(bak)),
      error = function(e) list(why = conditionMessage(e))
    )
  } else {
    list(why = "there is no backup")
  }
  if (is.null(second$recipe)) {
    bapp_refuse(sprintf(
      "the recipe of this Project cannot be read (%s), and neither can its backup (%s)",
      first$why,
      second$why
    ))
  }
  list(recipe = second$recipe, recovered = TRUE, why = first$why)
}

# -- who has the Project open --------------------------------------------------------------

bapp_project_lock_file <- function(dir) file.path(dir, ".lock")

bapp_project_host <- function() {
  Sys.info()[["nodename"]]
}

bapp_project_lock_info <- function(dir) {
  file <- bapp_project_lock_file(dir)
  if (!file.exists(file)) {
    return(NULL)
  }
  info <- tryCatch(
    jsonlite::read_json(file, simplifyVector = TRUE),
    error = function(e) NULL
  )
  if (!is.list(info) || !is.numeric(info$pid) || !is.character(info$holder)) {
    return(NULL)
  }
  info
}

# Whether the process that wrote a lock still runs. A lock of another machine
# cannot be told, and what cannot be told is taken as held.
bapp_project_holder_alive <- function(info) {
  if (!identical(info$host, bapp_project_host())) {
    return(TRUE)
  }
  if (!requireNamespace("ps", quietly = TRUE)) {
    return(TRUE)
  }
  handle <- tryCatch(ps::ps_handle(as.integer(info$pid)), error = function(e) {
    NULL
  })
  if (is.null(handle)) {
    return(FALSE)
  }
  if (!isTRUE(tryCatch(ps::ps_is_running(handle), error = function(e) TRUE))) {
    return(FALSE)
  }
  # the same number can be given to another process later
  now <- tryCatch(
    as.numeric(ps::ps_create_time(handle)),
    error = function(e) NA_real_
  )
  !(is.numeric(info$started) &&
    !is.na(info$started) &&
    !is.na(now) &&
    abs(info$started - now) >= 2)
}

#' Take the lock of a Project
#'
#' The lock file is made whole under a name of its own and then linked to
#' `.lock`, which fails when the name is taken, so two processes that start
#' together do not both get it. The lock of a process that is gone is taken over.
#' @param holder The id of the one who asks (a workspace has one for its life).
#' @return `list(held = TRUE)` or `list(held = FALSE, holder = <lock info>)`.
#' @noRd
bapp_project_lock <- function(dir, holder) {
  lock <- bapp_project_lock_file(dir)
  mine <- list(
    pid = Sys.getpid(),
    host = bapp_project_host(),
    started = bapp_process_started(),
    time = format(Sys.time(), "%Y-%m-%dT%H:%M:%S%z"),
    holder = holder
  )
  tmp <- paste0(lock, ".", Sys.getpid(), ".new")
  on.exit(unlink(tmp), add = TRUE)
  writeBin(
    charToRaw(as.character(jsonlite::toJSON(
      mine,
      auto_unbox = TRUE,
      na = "null"
    ))),
    tmp
  )
  for (try in 1:3) {
    info <- bapp_project_lock_info(dir)
    if (identical(info$holder, holder)) {
      return(list(held = TRUE))
    }
    if (
      file.exists(lock) && !is.null(info) && bapp_project_holder_alive(info)
    ) {
      return(list(held = FALSE, holder = info))
    }
    if (file.exists(lock)) {
      unlink(lock)
    }
    linked <- suppressWarnings(file.link(tmp, lock))
    if (isTRUE(linked)) {
      return(list(held = TRUE))
    }
    if (!file.exists(lock) && isTRUE(file.rename(tmp, lock))) {
      return(list(held = TRUE))
    }
  }
  list(held = FALSE, holder = bapp_project_lock_info(dir))
}

# Give the lock back, when it is ours.
bapp_project_unlock <- function(dir, holder) {
  if (identical(bapp_project_lock_info(dir)$holder, holder)) {
    unlink(bapp_project_lock_file(dir))
  }
  invisible(NULL)
}

bapp_project_holder_text <- function(info) {
  if (is.null(info)) {
    return("another Builder")
  }
  sprintf(
    "another Builder (process %s on %s, since %s)",
    info$pid,
    info$host,
    info$time
  )
}

# -- the list of Projects that were opened -----------------------------------------------------

bapp_project_recent_file <- function() {
  getOption(
    "cerebro.builder.recent_file",
    file.path(
      tools::R_user_dir("CerebroNexus", "config"),
      "builder-recent.json"
    )
  )
}

# The folders last opened, newest first. A list that cannot be read is empty:
# it is a convenience, and losing it costs the user a click.
bapp_project_recent_read <- function() {
  file <- bapp_project_recent_file()
  if (!file.exists(file)) {
    return(character())
  }
  paths <- tryCatch(
    unlist(jsonlite::read_json(file, simplifyVector = FALSE)$projects),
    error = function(e) NULL
  )
  if (!is.character(paths)) {
    return(character())
  }
  paths
}

bapp_project_recent_add <- function(dir) {
  keep <- function(paths) {
    paths[
      !duplicated(vapply(paths, eng_identity_key, "", USE.NAMES = FALSE))
    ]
  }
  dir <- eng_identity_path(dir)
  paths <- keep(c(dir, bapp_project_recent_read()))
  paths <- utils::head(paths, BAPP_PROJECT_RECENT)
  tryCatch(
    eng_cache_write_atomic(
      bapp_project_recent_file(),
      paste0(cnx_to_json(list(projects = as.list(paths))), "\n")
    ),
    error = function(e) NULL
  )
  invisible(paths)
}

bapp_project_recent_forget <- function(dir) {
  paths <- bapp_project_recent_read()
  gone <- vapply(
    paths,
    function(p) identical(eng_identity_key(p), eng_identity_key(dir)),
    NA
  )
  if (any(gone)) {
    tryCatch(
      eng_cache_write_atomic(
        bapp_project_recent_file(),
        paste0(cnx_to_json(list(projects = as.list(paths[!gone]))), "\n")
      ),
      error = function(e) NULL
    )
  }
  invisible(paths[!gone])
}

# -- the Project of a workspace --------------------------------------------------------------

# What the workspace keeps of its Project. An environment, so that the timer
# and the actions all see the same thing.
bapp_project_new <- function(dir, holder, readonly, version, json) {
  p <- new.env(parent = emptyenv())
  p$dir <- dir
  p$holder <- holder
  p$readonly <- readonly
  p$other <- NULL
  p$json <- json
  p$seen_version <- version
  p$seen_at <- -Inf
  p$saved_version <- version
  p$note <- NULL
  p$error <- NULL
  p$collect <- NULL
  p
}

bapp_project_init <- function(ws) {
  ws$project <- NULL
  ws$cache_bytes <- NULL
  ws$holder_id <- bapp_random_hex(8L)
  ws$actions <- c(
    ws$actions,
    list(
      save_project = bapp_action_save_project,
      open_project = bapp_action_open_project,
      close_project = bapp_action_close_project,
      forget_project = bapp_action_forget_project,
      take_lock = bapp_action_take_lock,
      cache_info = bapp_action_cache_info,
      clean_cache = bapp_action_clean_cache,
      reread_source = bapp_action_reread_source,
      relink_source = bapp_action_relink_source,
      collect_sources = bapp_action_collect_sources
    )
  )
  ws$pickers$project_save <- bapp_picked_project_save
  ws$pickers$project_open <- bapp_picked_project_open
  ws$pickers$relink_file <- bapp_picked_relink
  ws$pickers$relink_folder <- bapp_picked_relink
  invisible(ws)
}

# The reason a change of the recipe is not accepted, or `NULL`.
bapp_project_guard <- function(ws) {
  p <- ws$project
  if (is.null(p) || !isTRUE(p$readonly)) {
    return(NULL)
  }
  paste0(
    "This Project is open read-only because ",
    bapp_project_holder_text(p$other),
    " has it open. Close it there and choose \"Take over\", or open the Project again."
  )
}

# -- saving ---------------------------------------------------------------------------------

#' Write the recipe into the Project when it has changed and stood still
#'
#' The recipe is written `BAPP_PROJECT_DEBOUNCE` seconds after its last change,
#' in this process (it is a few kilobytes). A write that fails is tried again a
#' second later, and the page is told while it fails.
#' @param force Write now (the Builder is closing).
#' @return `TRUE` when the recipe was written.
#' @noRd
bapp_ws_autosave <- function(ws, force = FALSE) {
  p <- ws$project
  if (is.null(p) || isTRUE(p$readonly)) {
    return(invisible(FALSE))
  }
  now <- ws$clock()
  if (ws$version != p$seen_version) {
    p$seen_version <- ws$version
    p$seen_at <- now
  }
  if (p$saved_version == p$seen_version) {
    return(invisible(FALSE))
  }
  if (!force && now - p$seen_at < BAPP_PROJECT_DEBOUNCE) {
    return(invisible(FALSE))
  }
  failed <- bapp_project_save_now(ws)
  invisible(is.null(failed))
}

# Write the recipe now. Returns `NULL`, or the text of what went wrong.
bapp_project_save_now <- function(ws) {
  p <- ws$project
  version <- ws$version
  written <- tryCatch(
    {
      json <- bapp_recipe_text(ws$recipe)
      # the same text is already there: the backup is not to be made a copy of it
      if (!identical(json, p$json)) {
        bapp_project_write(p$dir, json)
      }
      json
    },
    error = function(e) e
  )
  before <- p$error
  if (inherits(written, "error")) {
    p$error <- paste(
      "The Project could not be saved:",
      conditionMessage(written)
    )
    p$seen_at <- ws$clock()
  } else {
    p$json <- written
    p$saved_version <- version
    p$error <- NULL
  }
  if (!identical(before, p$error) && !isTRUE(ws$closed)) {
    bapp_ws_publish(ws)
  }
  p$error
}

#' What the workspace does with its Project on every look of the timer
#' @noRd
bapp_ws_project_tick <- function(ws) {
  if (isTRUE(ws$closed)) {
    return(invisible(NULL))
  }
  bapp_ws_autosave(ws)
  bapp_collect_tick(ws)
  invisible(NULL)
}

#' Let go of the Project: write what is not written, give the lock back
#' @noRd
bapp_project_release <- function(ws) {
  p <- ws$project
  if (is.null(p)) {
    return(invisible(NULL))
  }
  if (!isTRUE(p$readonly)) {
    bapp_ws_autosave(ws, force = TRUE)
    bapp_project_unlock(p$dir, p$holder)
  }
  invisible(NULL)
}

# -- the workspace starts over ---------------------------------------------------------------

# The previews are links into the cache that is going away.
bapp_ws_clear_previews <- function(ws) {
  if (!is.null(ws$scratch)) {
    for (p in ws$previews) {
      unlink(file.path(bapp_preview_root(ws), p$name), recursive = TRUE)
    }
  }
  ws$previews <- list()
  invisible(NULL)
}

#' Stop the queue (what runs is cancelled) and forget what it told
#'
#' The next look starts a queue on the cache of `bapp_ws_cache_dir()`; what the
#' cache holds is done at once.
#' @noRd
bapp_ws_stop_queue <- function(ws) {
  if (!is.null(ws$jobs)) {
    eng_jobs_stop(ws$jobs)
    ws$jobs <- NULL
  }
  ws$facts <- list()
  ws$heads <- list()
  ws$plan_nodes <- bapp_plan_nodes(NULL)
  ws$plan <- NULL
  ws$signature <- NULL
  ws$jobs_sent <- NULL
  ws$cache_bytes <- NULL
  bapp_ws_clear_previews(ws)
  invisible(NULL)
}

#' Put a recipe into the workspace in place of what it held
#'
#' For opening a Project and for closing one: nothing of the earlier recipe
#' stays (the queue, what it had finished, the build, the app that was built).
#' @noRd
bapp_ws_start_over <- function(ws, recipe, project = NULL, read_before = NULL) {
  bapp_ws_stop_queue(ws)
  bapp_app_stop(ws)
  ws$recipe <- recipe
  ws$version <- ws$version + 1L
  ws$project <- project
  ws$source_state <- list()
  ws$read_before <- read_before %||% character()
  ws$current <- NULL
  ws$ended <- list()
  ws$build <- list(phase = "idle", error = NULL, result = NULL)
  ws$build_job <- NULL
  ws$ran <- list()
  ws$spent <- list()
  bapp_ws_sources(ws, all = TRUE)
  bapp_ws_refresh(ws)
  invisible(ws)
}

# -- opening ----------------------------------------------------------------------------------

# The folder as typed: it must be under a folder the Builder may read from.
bapp_project_typed <- function(ws, path) {
  if (
    !is.character(path) || length(path) != 1L || is.na(path) || !nzchar(path)
  ) {
    bapp_refuse("a folder is needed")
  }
  path <- eng_identity_path(path.expand(path))
  roots <- bapp_read_roots(ws$recipe)
  if (!any(vapply(roots, function(r) bapp_path_under(path, r), NA))) {
    bapp_refuse(sprintf(
      "%s is outside the folders the Builder may use (%s)",
      path,
      paste(roots, collapse = ", ")
    ))
  }
  path
}

bapp_project_busy <- function(ws) {
  if (bapp_build_running(ws)) {
    bapp_refuse("a build is running; wait for it or cancel it first")
  }
  if (!is.null(ws$project$collect)) {
    bapp_refuse(
      "the source files are being copied into the Project; wait for it"
    )
  }
  invisible(NULL)
}

# Whether the workspace holds work that no Project keeps.
bapp_project_unsaved <- function(ws) {
  is.null(ws$project) && length(ws$recipe$datasets) > 0L
}

#' Open the Project in a folder
#'
#' The recipe is read, the lock is taken (a Project another running Builder has
#' is opened read-only) and the queue is started on the Project's cache. What
#' the cache has is done at once and no source file is read; what it lacks is
#' read again from the source when the source is there. A data set whose source
#' is gone says so (`relink`): everything in a Project was read once.
#' @param replace Whether the current data sets, which no Project keeps, may be
#'   replaced.
#' @noRd
bapp_project_open <- function(ws, dir, replace = FALSE) {
  bapp_project_busy(ws)
  if (bapp_project_unsaved(ws) && !isTRUE(replace)) {
    bapp_refuse(paste0(
      "The data sets in the Builder are not saved in a Project. ",
      "Opening a Project replaces them."
    ))
  }
  dir <- eng_identity_path(dir)
  if (!dir.exists(dir)) {
    bapp_refuse(sprintf("%s is not a folder", dir))
  }
  loaded <- bapp_project_read(dir)
  # the one that is open now is let go of before the next is taken
  holder <- ws$holder_id
  bapp_project_release(ws)
  ws$project <- NULL
  lock <- bapp_project_lock(dir, holder)
  readonly <- !isTRUE(lock$held)
  if (!readonly) {
    # what a process that died while writing left
    unlink(list.files(
      dir,
      pattern = paste0("^", BAPP_PROJECT_RECIPE, "\\.tmp-"),
      full.names = TRUE
    ))
  }
  version <- ws$version + 1L
  project <- bapp_project_new(
    dir,
    holder,
    readonly,
    version,
    json = bapp_recipe_text(loaded$recipe)
  )
  project$other <- lock$holder
  project$note <- if (readonly) {
    paste0(
      "Opened read-only: ",
      bapp_project_holder_text(lock$holder),
      " has this Project open."
    )
  } else if (loaded$recovered) {
    paste0(
      "recipe.json could not be read (",
      loaded$why,
      "); the Project was opened from recipe.json.bak, so the last change may be missing."
    )
  }
  ids <- vapply(loaded$recipe$datasets, function(d) d$id, "")
  bapp_ws_start_over(ws, loaded$recipe, project, read_before = ids)
  if (!readonly && loaded$recovered) {
    # the recipe that was read is made the recipe.json again
    project$json <- ""
    bapp_project_save_now(ws)
  }
  bapp_project_recent_add(dir)
  invisible(dir)
}

# -- saving as a Project --------------------------------------------------------------------------

# Move a file or a folder; across volumes by copying.
bapp_move_path <- function(from, to) {
  if (suppressWarnings(file.rename(from, to))) {
    return(invisible(TRUE))
  }
  if (dir.exists(from)) {
    dir.create(to, recursive = TRUE, showWarnings = FALSE)
    inside <- list.files(
      from,
      full.names = TRUE,
      all.files = TRUE,
      no.. = TRUE
    )
    ok <- !length(inside) || all(file.copy(inside, to, recursive = TRUE))
  } else {
    ok <- file.copy(from, to)
  }
  if (!ok) {
    bapp_refuse(sprintf("cannot move %s to %s", from, to))
  }
  unlink(from, recursive = TRUE)
  invisible(TRUE)
}

# The cache of the run becomes the cache of the Project.
bapp_project_move_cache <- function(ws, dir) {
  from <- file.path(ws$scratch, "cache")
  to <- file.path(dir, "cache")
  if (!dir.exists(from)) {
    return(invisible(NULL))
  }
  if (
    !dir.exists(to) || !length(list.files(to, all.files = TRUE, no.. = TRUE))
  ) {
    unlink(to, recursive = TRUE)
    bapp_move_path(from, to)
    return(invisible(NULL))
  }
  # the folder has a cache already: what is not in it is added
  inside <- list.files(from, full.names = TRUE, all.files = TRUE, no.. = TRUE)
  file.copy(inside, to, recursive = TRUE, overwrite = FALSE)
  unlink(from, recursive = TRUE)
  invisible(NULL)
}

# The uploads of the run move to `sources/`; a name already taken there is
# changed, and the recipe with it. Returns the recipe.
bapp_project_move_uploads <- function(ws, dir) {
  recipe <- ws$recipe
  for (d in ws$recipe$datasets) {
    s <- d$source
    from <- file.path(ws$scratch, s$path %||% "")
    if (!identical(s$kind, "upload") || !file.exists(from)) {
      next
    }
    dest <- file.path(dir, "sources")
    dir.create(dest, recursive = TRUE, showWarnings = FALSE)
    name <- bapp_unique_name(dest, basename(s$path))
    bapp_move_path(from, file.path(dest, name))
    if (!identical(name, basename(s$path))) {
      recipe <- eng_recipe_edit(
        recipe,
        c("datasets", d$id, "source", "path"),
        paste0("sources/", name)
      )
    }
  }
  recipe
}

#' Make a Project of the workspace in a folder
#'
#' The recipe is written, the cache and the uploads move there, and the queue
#' goes on from the cache in its new place (a step that was running starts over).
#' @noRd
bapp_project_save_as <- function(ws, dir) {
  bapp_project_busy(ws)
  if (!is.null(ws$project)) {
    bapp_refuse("this is a Project already; open or close it first")
  }
  dir <- eng_identity_path(dir)
  if (
    file.exists(file.path(dir, BAPP_PROJECT_RECIPE)) ||
      file.exists(file.path(dir, paste0(BAPP_PROJECT_RECIPE, ".bak")))
  ) {
    bapp_refuse(sprintf(
      "%s holds a Project already; open it instead of saving over it",
      dir
    ))
  }
  if (
    !dir.exists(dir) && !dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  ) {
    bapp_refuse(sprintf("cannot make the folder %s", dir))
  }
  holder <- ws$holder_id
  lock <- bapp_project_lock(dir, holder)
  if (!isTRUE(lock$held)) {
    bapp_refuse(sprintf(
      "%s is a Project that %s has open",
      dir,
      bapp_project_holder_text(lock$holder)
    ))
  }
  released <- FALSE
  on.exit(if (!released) bapp_project_unlock(dir, holder), add = TRUE)
  bapp_ws_stop_queue(ws)
  recipe <- ws$recipe
  if (!is.null(ws$scratch)) {
    bapp_project_move_cache(ws, dir)
    recipe <- bapp_project_move_uploads(ws, dir)
  }
  ws$recipe <- recipe
  ws$version <- ws$version + 1L
  json <- bapp_recipe_text(recipe)
  bapp_project_write(dir, json)
  ws$project <- bapp_project_new(dir, holder, FALSE, ws$version, json)
  released <- TRUE
  bapp_ws_sources(ws, all = TRUE)
  bapp_ws_refresh(ws)
  bapp_project_recent_add(dir)
  invisible(dir)
}

# -- the actions -------------------------------------------------------------------------------

# A thing to tell the user of what was done: the answer is `ok` and says it.
bapp_note <- function(text) {
  structure(list(text = text), class = "bapp_note")
}

# What an action answers: a refusal is the text, the rest is done.
bapp_project_reply <- function(run) {
  done <- tryCatch(
    {
      out <- run()
      list(
        ok = TRUE,
        error = if (inherits(out, "bapp_note")) out$text,
        scope = "all"
      )
    },
    bapp_refused = function(e) {
      list(ok = FALSE, error = conditionMessage(e), scope = "origin")
    }
  )
  done
}

bapp_project_path_of <- function(ws, message) {
  if (is.null(message$path)) {
    return(NULL)
  }
  bapp_project_typed(ws, message$path)
}

#' `save_project`: make a Project of the workspace (a dialog asks where when the
#' message has no `path`)
#' @noRd
bapp_action_save_project <- function(ws, message, origin) {
  bapp_project_reply(function() {
    bapp_project_busy(ws)
    if (!is.null(ws$project)) {
      bapp_refuse("this is a Project already; open or close it first")
    }
    path <- bapp_project_path_of(ws, message)
    if (is.null(path)) {
      done <- bapp_action_pick(ws, list(kind = "project_save"), origin)
      if (!isTRUE(done$ok)) {
        bapp_refuse(done$error)
      }
      return(invisible(NULL))
    }
    bapp_project_save_as(ws, path)
  })
}

bapp_picked_project_save <- function(ws, paths, error = NULL) {
  if (!length(paths)) {
    return(NULL)
  }
  done <- bapp_project_reply(function() bapp_project_save_as(ws, paths[[1L]]))
  bapp_reply(NULL, done$ok, done$error)
}

#' `open_project`: open a Project (a dialog asks which when the message has no
#' `path`). `replace` says the data sets that are not in a Project may go.
#' @noRd
bapp_action_open_project <- function(ws, message, origin) {
  replace <- isTRUE(message$replace)
  bapp_project_reply(function() {
    bapp_project_busy(ws)
    if (bapp_project_unsaved(ws) && !replace) {
      bapp_refuse(paste0(
        "The data sets in the Builder are not saved in a Project. ",
        "Opening a Project replaces them."
      ))
    }
    path <- bapp_project_path_of(ws, message)
    if (is.null(path)) {
      done <- bapp_action_pick(ws, list(kind = "project_open"), origin)
      if (!isTRUE(done$ok)) {
        bapp_refuse(done$error)
      }
      return(invisible(NULL))
    }
    bapp_project_open(ws, path, replace = replace)
  })
}

bapp_picked_project_open <- function(ws, paths, error = NULL) {
  if (!length(paths)) {
    return(NULL)
  }
  done <- bapp_project_reply(function() {
    bapp_project_open(ws, paths[[1L]], replace = TRUE)
  })
  bapp_reply(NULL, done$ok, done$error)
}

#' `close_project`: the Project is let go of and the workspace is empty
#' @noRd
bapp_action_close_project <- function(ws, message, origin) {
  bapp_project_reply(function() {
    bapp_project_busy(ws)
    bapp_project_release(ws)
    bapp_ws_start_over(ws, eng_recipe_empty(ws$recipe$name))
  })
}

#' `forget_project`: take a folder off the list of the Projects that were opened
#' @noRd
bapp_action_forget_project <- function(ws, message, origin) {
  path <- message$path
  if (!is.character(path) || length(path) != 1L || is.na(path)) {
    return(list(ok = FALSE, error = "`path` is a folder", scope = "origin"))
  }
  bapp_project_recent_forget(path)
  list(ok = TRUE, scope = "all")
}

#' `take_lock`: a Project that was opened read-only is opened again, with the
#' lock when its holder is gone
#' @noRd
bapp_action_take_lock <- function(ws, message, origin) {
  bapp_project_reply(function() {
    if (is.null(ws$project) || !isTRUE(ws$project$readonly)) {
      bapp_refuse("this Project is not open read-only")
    }
    bapp_project_open(ws, ws$project$dir, replace = TRUE)
    if (isTRUE(ws$project$readonly)) {
      bapp_refuse(paste0(
        "The Project is still open in ",
        bapp_project_holder_text(ws$project$other)
      ))
    }
  })
}

# -- what the page is told ----------------------------------------------------------------------

#' The `project` of `bld_state`
#'
#' `path` is `null` without a Project; `recent` lists the Projects that were
#' opened, each with whether its folder still holds one.
#' @noRd
bapp_project_state <- function(ws) {
  p <- ws$project
  recent <- lapply(bapp_project_recent_read(), function(path) {
    list(
      path = path,
      name = basename(path),
      exists = file.exists(file.path(path, BAPP_PROJECT_RECIPE)) ||
        file.exists(file.path(path, paste0(BAPP_PROJECT_RECIPE, ".bak")))
    )
  })
  list(
    path = p$dir,
    name = if (!is.null(p)) basename(p$dir),
    readonly = isTRUE(p$readonly),
    note = p$note,
    error = p$error,
    collecting = if (!is.null(p$collect)) length(p$collect$targets),
    cache_bytes = ws$cache_bytes,
    recent = unname(recent)
  )
}
