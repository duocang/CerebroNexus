# Work done ahead (spec 6.6, decision 17).
#
# While the user configures a data set, the engine already does what the build
# will need: `ingest` as soon as the source is added, `expression` as soon as
# `ingest` is done, and the analyses and the statistics of the grouping columns
# as soon as the recipe asks for them. The build then only has `assemble` and
# `package` left.
#
# `eng_precompute()` is called whenever the recipe changed or a task ended. It
# decides from what the cache has which steps to want next and tells the queue
# (`eng_jobs_want()`); it computes nothing itself. A step the recipe no longer
# needs (the assay or the layer changed) is no longer wanted, and the queue
# stops it.

#' Want the work that can be done ahead
#'
#' @param jobs The workers (`eng_jobs_start()`).
#' @param owner Who asks; two owners are made from it, `<owner>/now` for what
#'   the user waits for and `<owner>/ahead` for the rest.
#' @param recipe The recipe as it is now.
#' @param current The id of the data set the user is looking at: its `ingest`
#'   is what the user waits for. The others' `ingest` is done ahead.
#' @param enabled `FALSE` switches working ahead off (the option
#'   `cerebro.precompute`, default `TRUE`): only `probe` and the current data
#'   set's `ingest`, which configuring needs, are done.
#' @param free The free bytes on the cache's volume (`eng_disk_free()`); the
#'   work ahead is not started when there is not room for it.
#' @return A list: `recipe` (with the defaults the cache makes possible),
#'   `now` and `ahead` (the ids of the steps wanted), `skipped` (a data
#'   frame of `id` and `reason`: `"disabled"`, `"disk"`, `"failed"`,
#'   `"stopped"`) and `plan` (the plan of that recipe).
#' @noRd
eng_precompute <- function(
  jobs,
  owner,
  recipe,
  current = NULL,
  enabled = getOption("cerebro.precompute", TRUE),
  free = eng_disk_free(jobs$cache)
) {
  cache <- jobs$cache
  ids <- vapply(recipe$datasets, function(d) d$id, "")
  current <- current %||% ids[[1L]]
  have <- function(plan, id) {
    node <- plan$nodes[[id]]
    if (!is.null(node) && eng_result_exists(cache, node$key)) {
      list(id = id, key = node$key, dir = eng_result_dir(cache, node$key))
    }
  }
  # what the recipe can say so far, one step at a time
  plan <- eng_plan(recipe)
  head <- eng_precompute_results(plan, paste0(ids, "/probe"), have)
  recipe <- eng_stage_expression(recipe, head)
  # `expression` counts the statistics of the default grouping columns, which
  # the `ingest` result shows: its key is known once `ingest` is done
  plan <- eng_plan(recipe)
  inputs <- eng_expression_inputs(plan, cache)
  plan <- eng_plan(recipe, inputs = inputs)
  now <- paste0(ids, "/probe")
  ahead <- character()
  skipped <- data.frame(id = character(), reason = character())
  skip <- function(id, reason) {
    skipped <<- rbind(skipped, data.frame(id = id, reason = reason))
  }
  staged <- list()
  ready <- character()
  for (id in ids) {
    probed <- !is.null(head[[paste0(id, "/probe")]])
    # an h5ad or h5mu file is asked for `ingest` with `probe`: the process
    # goes on to it when `probe` ends (spec 6.9). An `.rds` is not: its format
    # (Seurat or SingleCellExperiment) is what `probe` finds, and the key of
    # `ingest` has it
    if (
      !probed && !eng_early_ingest(recipe$datasets[[match(id, ids)]]$source)
    ) {
      next
    }
    ingest <- paste0(id, "/ingest")
    if (identical(id, current)) {
      now <- c(now, ingest)
    } else {
      ahead <- c(ahead, ingest)
    }
    if (!probed) {
      next
    }
    done <- eng_precompute_results(
      plan,
      c(ingest, paste0(id, "/expression")),
      have
    )
    staged <- c(staged, done)
    if (is.null(done[[ingest]])) {
      next
    }
    expression <- paste0(id, "/expression")
    if (!isTRUE(enabled)) {
      skip(expression, "disabled")
      next
    }
    # what the user attached needs the cells and not the expression: it is
    # read as soon as `ingest` is done, so a file that cannot be read is said
    # so while the matrix is still being written
    attach <- paste0(id, "/attach")
    if (attach %in% names(plan$nodes)) {
      ahead <- c(ahead, attach)
    }
    need <- eng_precompute_space(
      recipe$datasets[[match(id, ids)]],
      head[[paste0(id, "/probe")]]$dir
    )
    if (is.null(done[[expression]]) && !is.na(free) && free < need) {
      skip(expression, "disk")
      next
    }
    ahead <- c(ahead, expression)
    if (!is.null(done[[expression]])) {
      ready <- c(ready, id)
    }
  }
  # the data sets whose expression is there: their defaults, their statistics,
  # their analyses
  if (length(ready)) {
    part <- recipe
    part$datasets <- recipe$datasets[match(ready, ids)]
    facts <- eng_stage_facts(part, head, staged)
    part <- eng_stage_resolve(part, facts)
    recipe$datasets[match(ready, ids)] <- part$datasets
    more <- eng_build_inputs(part, staged)
    for (id in names(more)) {
      inputs[[id]] <- more[[id]]
    }
    plan <- eng_plan(eng_precompute_runnable(recipe), inputs = inputs)
    for (id in ready) {
      mine <- names(plan$nodes)[vapply(
        plan$nodes,
        function(n) identical(n$dataset, id),
        NA
      )]
      ahead <- c(ahead, setdiff(mine, c(paste0(id, "/assemble"))))
    }
  }
  ahead <- setdiff(unique(ahead), now)
  # what failed, or was stopped by the user, is not asked for again until the
  # recipe gives it another key
  keep <- eng_precompute_filter(jobs, plan, ahead)
  skipped <- rbind(skipped, keep$skipped)
  ahead <- keep$ids
  plan_ids <- names(plan$nodes)
  # what the user waits for is not asked for again either once it failed or was
  # stopped: that would be a loop that fails every time the queue is looked at
  held <- eng_precompute_filter(jobs, plan, intersect(now, plan_ids))
  skipped <- rbind(skipped, held$skipped)
  now <- c(setdiff(now, plan_ids), held$ids)
  eng_jobs_want(jobs, paste0(owner, "/now"), plan, intersect(now, plan_ids))
  eng_jobs_want(
    jobs,
    paste0(owner, "/ahead"),
    plan,
    intersect(ahead, plan_ids),
    priority = "background"
  )
  list(
    recipe = recipe,
    now = now,
    ahead = ahead,
    skipped = skipped,
    plan = plan
  )
}

# The recipe as far as it can be run now. The share of mitochondrial and
# ribosomal genes needs the species (hg or mm); until the user gives it the
# step would only fail, so it is not asked for. The problem list says why
# (BI-C06 or BI-A10), and the step starts when the species is there.
eng_precompute_runnable <- function(recipe) {
  for (i in seq_along(recipe$datasets)) {
    d <- recipe$datasets[[i]]
    if (
      isTRUE(d$analyses$percent_mt_ribo) &&
        !(d$organism %||% "") %in% c("hg", "mm")
    ) {
      recipe$datasets[[i]]$analyses$percent_mt_ribo <- NULL
    }
  }
  recipe
}

eng_precompute_results <- function(plan, ids, have) {
  out <- lapply(ids, function(id) have(plan, id))
  names(out) <- ids
  Filter(Negate(is.null), out)
}

# The steps of `ids` left out because their last try failed or was stopped.
eng_precompute_filter <- function(jobs, plan, ids) {
  skipped <- data.frame(id = character(), reason = character())
  keep <- character()
  for (id in ids) {
    node <- plan$nodes[[id]]
    state <- jobs$tasks[[node$key %||% ""]]$state %||% ""
    if (identical(state, "failed")) {
      skipped <- rbind(skipped, data.frame(id = id, reason = "failed"))
    } else if (node$key %in% jobs$stopped_keys) {
      skipped <- rbind(skipped, data.frame(id = id, reason = "stopped"))
    } else {
      keep <- c(keep, id)
    }
  }
  list(ids = keep, skipped = skipped)
}

# Room the work ahead of one data set needs on the cache's volume, in bytes:
# the expression blocks and, for a matrix read in blocks, the files the blocks
# are sorted through, which are of the order of twelve bytes a stored value.
# The source's size is the measure when the probe does not say.
eng_precompute_space <- function(dataset, probe) {
  bytes <- dataset$source$identity$bytes %||% 0
  info <- tryCatch(
    cnx_read_json(file.path(probe, "probe.json")),
    error = function(e) list()
  )
  stored <- eng_memory_stored(dataset, info)
  max(2^30, if (stored > 0) 12 * stored else 2 * bytes)
}

#' Free bytes on the volume of a directory
#'
#' `NA` when it cannot be read, which is taken as "enough".
#' @noRd
eng_disk_free <- function(dir) {
  dir <- normalizePath(dir, winslash = "/", mustWork = FALSE)
  if (identical(.Platform$OS.type, "windows")) {
    drive <- substr(dir, 1L, 1L)
    out <- tryCatch(
      suppressWarnings(system2(
        "powershell",
        c(
          "-NoProfile",
          "-Command",
          shQuote(sprintf("(Get-PSDrive -Name %s).Free", drive))
        ),
        stdout = TRUE,
        stderr = FALSE
      )),
      error = function(e) character()
    )
    return(suppressWarnings(as.numeric(trimws(out[[1L]] %||% NA))))
  }
  out <- tryCatch(
    suppressWarnings(system2(
      "df",
      c("-Pk", shQuote(dir)),
      stdout = TRUE,
      stderr = FALSE
    )),
    error = function(e) character()
  )
  if (length(out) < 2L) {
    return(NA_real_)
  }
  suppressWarnings(as.numeric(strsplit(trimws(out[[2L]]), "\\s+")[[1L]][[
    4L
  ]])) *
    1024
}

# Whether `ingest` of this source is asked for before `probe` has ended: the
# steps share one worker process and the format is known from the file.
eng_early_ingest <- function(source) {
  eng_source_shares_process(source) &&
    !is.null(source$format) &&
    source$format %in% c("h5ad", "h5mu")
}
