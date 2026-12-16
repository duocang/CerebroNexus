# `buildCerebro()`: the whole build of a recipe, in this process, without a user
# interface (spec 6.14). The Builder's "Build" button does the same steps; with
# the recipe it saved, this function gives the same data sets.
#
# The order is the one the engine's design asks for (spec 6.6, 6.11):
#
# 1. `probe` reads each source's head; the assay and layer the recipe leaves
#    open are chosen from it, so the `expression` key holds what is read.
# 2. `ingest` and `expression` run. Only then is the rest known that the
#    defaults need (columns, projections, the species from the gene names), so
#    the recipe is completed with the defaults of 6.5.2.
# 3. The problems of the completed recipe are listed; a blocking one stops the
#    build before anything else is computed.
# 4. The other steps run up to `assemble`, and the data sets are published.

#' Build the data sets of a recipe
#'
#' Runs the steps of the build engine for a recipe: reads each source once,
#' writes the expression matrix, the analyses the recipe asks for, and the
#' CNX data set. Steps whose inputs did not change are taken from `cache`.
#'
#' @param recipe A recipe: a list, or the path of a recipe JSON file.
#' @param cache A directory that keeps the results of the steps between builds,
#'   or `NULL` for a temporary one that is deleted at the end (then the recipe
#'   must name an output directory, or nothing is kept).
#' @param workers The number of worker processes. Steps run one after the other
#'   in this process for now; the value is accepted and not used yet.
#'   (`output$kind` of the recipe decides what is published: `"app"` (the
#'   default) is a directory `<dir>/<name>/` with `app.R`, `config.json` and
#'   the data sets; `"datasets"` is `<dir>/<name>.cnx/`.)
#' @param progress Print a line for every step.
#' @param accounts The login accounts, when the recipe asks for a login
#'   (`output$login`): a list of `list(username=, password=)`, or a data frame
#'   with those columns. They are used for this call only and are written
#'   nowhere but into the login database of the app; with no login in the
#'   recipe they are not used.
#' @param ran The keys of steps that were computed for this build by a queue
#'   before the call (the Builder runs the steps in worker processes and calls
#'   this function when they are done). This call finds them in the cache; the
#'   report says they were run, not that the cache had them from an earlier
#'   build. With the default, a step found in the cache is reported as taken
#'   from it.
#' @param validation How far the data sets are checked before they are
#'   published: `"manifest"` (the default; the manifest is whole and every file
#'   it lists is there with its size) or `"full"` (also every file's MD5 sum and
#'   what the numbers must obey, see `validateCerebro()`). A public
#'   demonstration builds with `"full"`.
#' @return A `cerebro_build`: a list with `datasets` (for each data set `id`,
#'   `name`, `fingerprint`, `path`, `n_cells`, `expression`, `files`, `bytes`,
#'   and `steps`, a data frame of the steps with their key, whether the cache
#'   had them and how long they took), `issues` (the problems of the recipe
#'   that do not block the build), `app` (the app's directory, `NULL` when only
#'   data sets were asked for), `report` (what the build made, as a list that
#'   `eng_report_json()` turns into JSON: no absolute paths, no machine names,
#'   no passwords) and `cache`.
#' @md
#' @export
buildCerebro <- function(
  recipe,
  cache = NULL,
  workers = 1L,
  progress = interactive(),
  accounts = NULL,
  ran = character(),
  validation = c("manifest", "full")
) {
  validation <- match.arg(validation)
  if (is.character(recipe) && length(recipe) == 1L) {
    recipe <- eng_recipe_read(recipe)
  } else {
    recipe <- eng_recipe_canon(recipe)
    eng_recipe_stop_on_problems(recipe)
  }
  if (!length(recipe$datasets)) {
    eng_abort("the recipe has no data set", class = "eng_build_blocked")
  }
  output <- recipe$output
  if (is.null(cache) && is.null(output$dir)) {
    eng_abort(
      "nothing would be kept: give a cache directory, or an output directory in the recipe",
      class = "eng_bad_recipe"
    )
  }
  app <- !is.null(output$dir) && !identical(output$kind %||% "app", "datasets")
  if (app && isTRUE(output$login)) {
    if (is.null(accounts)) {
      eng_abort(
        "the recipe asks for a login: give `accounts`",
        class = "eng_login_missing"
      )
    }
    accounts <- eng_login_accounts(accounts)
    eng_login_require()
  } else {
    accounts <- NULL
  }
  keep_cache <- !is.null(cache)
  if (!keep_cache) {
    cache <- tempfile("cerebro-cache-")
    dir.create(cache, recursive = TRUE)
    on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  }
  notify <- if (isTRUE(progress)) eng_build_notify else NULL
  ids <- vapply(recipe$datasets, function(d) d$id, "")

  # the file of a source is read once for the steps that open it
  eng_read_cache_begin()
  on.exit(eng_read_cache_end(), add = TRUE)
  eng_build_check_sources(recipe)

  # 1. the heads of the sources
  head <- eng_run(
    eng_plan(recipe),
    cache,
    targets = paste0(ids, "/probe"),
    progress = notify
  )
  recipe <- eng_stage_expression(recipe, head)

  # 2. the content, and the defaults it makes possible: `expression` counts
  # the statistics of the default grouping columns, which `ingest` shows
  staged <- eng_run(
    eng_plan(recipe),
    cache,
    targets = paste0(ids, "/ingest"),
    progress = notify
  )
  plan <- eng_plan_with_cache(recipe, cache)
  staged <- c(
    staged,
    eng_run(
      plan,
      cache,
      targets = paste0(ids, "/expression"),
      progress = notify
    )
  )
  # nothing after this step opens a source
  eng_read_cache_end()
  facts <- eng_stage_facts(recipe, head, staged)
  recipe <- eng_stage_resolve(recipe, facts)

  # 3. the problems
  issues <- eng_issues(recipe, facts)
  blocking <- issues[issues$level == "blocking", , drop = FALSE]
  if (nrow(blocking)) {
    eng_abort(
      paste(
        c(
          "the recipe cannot be built:",
          sprintf(
            "  - %s (%s) %s: %s",
            blocking$code,
            blocking$dataset,
            blocking$field,
            blocking$message
          )
        ),
        collapse = "\n"
      ),
      class = "eng_build_blocked",
      issues = blocking
    )
  }
  open <- issues[!issues$acknowledged, , drop = FALSE]

  # 4. the rest
  inputs <- eng_build_inputs(recipe, staged)
  plan <- eng_plan(recipe, inputs = inputs)
  done <- eng_run(
    plan,
    cache,
    targets = c(paste0(ids, "/assemble"), if (app) "package"),
    progress = notify
  )
  # a step is reported the way it was met first: run by the first call that
  # needed it, however many later calls found it in the cache
  all_results <- c(head, staged, done)
  all_results <- all_results[!duplicated(names(all_results))]
  all_results <- lapply(all_results, function(r) {
    if (r$key %in% ran) {
      r$reused <- FALSE
    }
    r
  })
  out <- lapply(seq_along(ids), function(i) {
    eng_build_report(
      recipe$datasets[[i]],
      plan,
      all_results,
      facts[[ids[[i]]]],
      defer_size = !app && !is.null(output$dir)
    )
  })
  names(out) <- ids
  if (keep_cache) {
    eng_cache_reference(
      cache,
      eng_build_owner(recipe),
      vapply(plan$nodes, function(n) n$key, "")
    )
  }
  place <- NULL
  if (app) {
    published <- eng_build_publish_app(
      out,
      recipe,
      done[["package"]]$dir,
      accounts,
      validation
    )
    out <- published$datasets
    place <- published$path
  } else if (!is.null(output$dir)) {
    out <- eng_build_publish(out, output, validation)
  }
  report <- eng_report(out, recipe, issues, place)
  if (keep_cache) {
    eng_report_write(cache, eng_build_owner(recipe), report)
  }
  structure(
    list(
      datasets = unname(out),
      app = place,
      report = report,
      issues = open,
      cache = if (keep_cache) normalizePath(cache, winslash = "/")
    ),
    class = "cerebro_build"
  )
}

# What keeps the results of a recipe in the cache: where it writes to.
eng_build_owner <- function(recipe) {
  dir <- recipe$output$dir
  if (is.null(dir)) {
    return(paste(vapply(recipe$datasets, function(d) d$id, ""), collapse = "+"))
  }
  normalizePath(dir, winslash = "/", mustWork = FALSE)
}

# -- what the steps before `expression` make possible ---------------------------
# (`buildCerebro()` and the work done ahead (`eng_precompute()`) use the same)

# The recipe with the assay and layer the source's own `probe` shows, where the
# recipe names none, and the format the probe found (`seurat_rds` or
# `sce_rds`) where the recipe guessed it from the name. `head` holds the `probe` results by id (`"d01/probe"`).
eng_stage_expression <- function(recipe, head) {
  for (i in seq_along(recipe$datasets)) {
    id <- recipe$datasets[[i]]$id
    if (is.null(head[[paste0(id, "/probe")]])) {
      next # not probed yet
    }
    probe <- cnx_read_json(
      file.path(head[[paste0(id, "/probe")]]$dir, "probe.json")
    )
    layers <- probe$layers
    # an .rds or .qs2 is told apart (Seurat, SingleCellExperiment) only by
    # opening it: what the probe found is written into the recipe
    source <- recipe$datasets[[i]]$source
    if (
      is.character(probe$format) &&
        !is.null(source$format) &&
        !identical(source$format, probe$format) &&
        identical(
          sub("^(seurat|sce)_", "", source$format),
          sub("^(seurat|sce)_", "", probe$format)
        )
    ) {
      recipe$datasets[[i]]$source$format <- probe$format
    }
    if (length(layers$assays)) {
      recipe$datasets[[i]] <- eng_fill_defaults(
        recipe$datasets[[i]],
        list(expression = eng_default_expression(layers))
      )
    }
  }
  recipe
}

# What the problems list and the defaults are made from, by data set id.
eng_stage_facts <- function(recipe, head, staged) {
  facts <- list()
  for (d in recipe$datasets) {
    id <- d$id
    facts[[id]] <- eng_staged_from_cache(
      d,
      staged[[paste0(id, "/ingest")]]$dir,
      head[[paste0(id, "/probe")]]$dir,
      staged[[paste0(id, "/expression")]]$dir
    )
    facts[[id]]$source <- eng_source_state(d$source)
  }
  facts
}

# The recipe with the defaults of what it leaves open written into it.
eng_stage_resolve <- function(recipe, facts) {
  defaults <- lapply(recipe$datasets, function(d) {
    eng_default_dataset(
      facts[[d$id]]$manifest,
      facts[[d$id]]$layers,
      facts[[d$id]]$features,
      exclude_meta = unlist(d$meta$exclude),
      exclude_projections = unlist(d$projections$exclude)
    )
  })
  names(defaults) <- vapply(recipe$datasets, function(d) d$id, "")
  eng_recipe_resolve(recipe, defaults)
}

eng_build_notify <- function(event) {
  message(sprintf("[%s] %s", event$status, event$id))
}

# A source that changed since the recipe recorded it, or cannot be read, stops
# the build before a step is run.
eng_build_check_sources <- function(recipe) {
  for (d in recipe$datasets) {
    state <- eng_source_state(d$source)$state
    if (!identical(state, "ok")) {
      eng_abort(
        sprintf(
          "the source of %s is not usable (%s): %s",
          d$id,
          state,
          if (state == "changed") {
            "it changed since the recipe was made; read it again"
          } else {
            "see the problems list of eng_issues()"
          }
        ),
        class = if (state == "changed") {
          "eng_source_changed"
        } else {
          "eng_build_blocked"
        },
        state = state
      )
    }
  }
  invisible(NULL)
}

# What the plan needs from outside: for each grouping column the expression
# fragment holds no statistics of, the hash of the column (so the statistics are
# made again when the column's content changes).
eng_build_inputs <- function(recipe, staged) {
  out <- list()
  for (d in recipe$datasets) {
    groups <- unlist(d$meta$groups)
    expr <- cnx_read_json(
      file.path(
        staged[[paste0(d$id, "/expression")]]$dir,
        "fragment",
        "fragment.json"
      )
    )
    ids <- vapply(expr$expression[[1L]]$groupstats, function(g) g$id, "")
    have <- vapply(
      Filter(function(m) m$id %in% ids, expr$meta),
      function(m) m$name,
      ""
    )
    ingest <- cnx_read_json(
      file.path(
        staged[[paste0(d$id, "/ingest")]]$dir,
        "fragment",
        "fragment.json"
      )
    )
    need <- setdiff(groups, have)
    hashes <- list()
    hashes$expression <- eng_expression_input(
      staged[[paste0(d$id, "/ingest")]]$dir
    )
    for (g in need) {
      entry <- Find(function(m) identical(m$name, g), ingest$meta)
      if (is.null(entry)) {
        next # the step that needs it reports the missing column
      }
      hashes[[paste0("groupstats:", g)]] <- entry$res$hash
    }
    out[[d$id]] <- hashes
  }
  out
}

eng_build_report <- function(dataset, plan, done, facts, defer_size = FALSE) {
  id <- dataset$id
  mine <- Filter(function(r) startsWith(r$id, paste0(id, "/")), done)
  steps <- data.frame(
    step = vapply(mine, function(r) plan$nodes[[r$id]]$name, ""),
    key = vapply(mine, function(r) r$key, ""),
    reused = vapply(mine, function(r) r$reused, NA),
    seconds = vapply(
      mine,
      function(r) {
        cnx_read_json(file.path(r$dir, "step.json"))$seconds %||% NA_real_
      },
      0
    ),
    row.names = NULL,
    stringsAsFactors = FALSE
  )
  dir <- done[[paste0(id, "/assemble")]]$dir
  info <- cnx_read_json(file.path(dir, "assemble.json"))
  manifest <- cnx_read_json(file.path(dir, "dataset.cnx", "manifest.json"))
  size <- if (!defer_size) eng_report_size(file.path(dir, "dataset.cnx"))
  # Keep source omissions and assembly notes (including resized pictures).
  left_out <- cnx_read_json(
    file.path(done[[paste0(id, "/ingest")]]$dir, "ingest.json")
  )$left_out
  list(
    id = id,
    name = dataset$name,
    fingerprint = info$fingerprint,
    path = file.path(dir, "dataset.cnx"),
    n_cells = facts$manifest$n_cells,
    expression = lapply(manifest$expression, function(e) {
      list(name = e$name, n_genes = e$n_genes)
    }),
    files = size$files,
    bytes = size$bytes,
    left_out = unique(as.character(unlist(c(left_out, info$left_out)))),
    steps = steps
  )
}

# -- publishing ----------------------------------------------------------------

# Where a data set goes: `<dir>/<name>.cnx`. One data set takes the output's
# name if the recipe has one.
eng_build_targets <- function(reports, output) {
  names <- vapply(reports, function(r) r$name, "")
  if (length(reports) == 1L && !is.null(output$name)) {
    names <- output$name
  }
  safe <- gsub("[\\\\/:*?\"<>|]", "_", names)
  safe <- sub("[. ]+$", "", safe)
  if (any(!nzchar(safe)) || anyDuplicated(tolower(safe))) {
    eng_abort(
      "the data sets cannot all have their own file name (names are the same ignoring case, or empty)",
      class = "eng_bad_recipe"
    )
  }
  file.path(output$dir, paste0(safe, ".cnx"))
}

# The app: `<dir>/<name>/`, with the data sets inside it.
eng_build_publish_app <- function(
  reports,
  recipe,
  package_dir,
  accounts = NULL,
  validation = "manifest"
) {
  output <- recipe$output
  name <- eng_safe_name(output$name %||% recipe$name)
  files <- eng_package_names(recipe)
  eng_output_precheck(output$dir, name, files, "app")
  target <- file.path(output$dir, name)
  dir.create(output$dir, recursive = TRUE, showWarnings = FALSE)
  eng_publish(
    file.path(package_dir, "app"),
    target,
    validate = function(dir) eng_validate_app(dir, validation),
    link = if (!is.null(accounts)) {
      eng_login_link(accounts, target)
    } else {
      eng_link_tree
    }
  )
  for (i in seq_along(reports)) {
    reports[[i]]$path <- normalizePath(
      file.path(target, "datasets", paste0(files[[i]], ".cnx")),
      winslash = "/"
    )
  }
  list(datasets = reports, path = normalizePath(target, winslash = "/"))
}

eng_build_publish <- function(reports, output, validation = "manifest") {
  targets <- eng_build_targets(unname(reports), output)
  for (target in targets) {
    eng_output_precheck(
      dirname(target),
      sub("\\.cnx$", "", basename(target)),
      kind = "datasets"
    )
  }
  dir.create(output$dir, recursive = TRUE, showWarnings = FALSE)
  for (i in seq_along(reports)) {
    inventory <- new.env(parent = emptyenv())
    steps <- reports[[i]]$steps
    fresh <- if (identical(unname(steps$reused[steps$step == "assemble"]), FALSE)) {
      reports[[i]]$fingerprint
    }
    eng_publish(
      reports[[i]]$path,
      targets[[i]],
      validate = function(dir) eng_validate_cnx(dir, validation, fresh, inventory)
    )
    reports[[i]]$files <- inventory$files
    reports[[i]]$bytes <- inventory$bytes
    reports[[i]]$path <- normalizePath(targets[[i]], winslash = "/")
  }
  reports
}
