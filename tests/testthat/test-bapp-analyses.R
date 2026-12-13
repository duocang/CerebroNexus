# B-15: the optional analyses. An analysis starts when the recipe asks for it, a
# failed one is its own problem (the data set, the other analyses and the build
# go on), and changing what it depends on asks for it anew.

# A workspace that runs nothing, whose tasks are given: what the analyses
# that ended are is what the tests put in `ended`.
analysis_ws <- function(analyses = list(), env = parent.frame()) {
  dir <- withr::local_tempdir(.local_envir = env)
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(dir, "a.rds")))
  for (name in names(analyses)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", "analyses", name),
      analyses[[name]]
    )
  }
  ws <- bapp_workspace(recipe, tasks = bapp_tasks_empty)
  ws$plan_nodes <- data.frame(
    key = c("k-m", "k-p", "k-e", "k-x"),
    id = paste0(
      "d01/analysis:",
      c("markers", "pathways", "most_expressed", "percent_mt_ribo")
    ),
    step = paste0(
      "analysis:",
      c("markers", "pathways", "most_expressed", "percent_mt_ribo")
    ),
    dataset = "d01",
    stringsAsFactors = FALSE
  )
  ws
}

ended <- function(ws, key, name, state = "failed", error = "no network") {
  ws$ended[[key]] <- list(
    id = paste0("d01/analysis:", name),
    step = paste0("analysis:", name),
    dataset = "d01",
    state = state,
    error = error
  )
  invisible(ws)
}

test_that("an analysis that failed is a warning, and the build goes on without it", {
  ws <- analysis_ws(list(markers = list(mode = "compute"), pathways = TRUE))
  ended(
    ws,
    "k-p",
    "pathways",
    error = "step analysis:pathways failed: Enrichr cannot be reached\nCaused by: no route"
  )
  issues <- bapp_ws_issues(ws)
  row <- issues[issues$code %in% c("BI-A11", "BI-A13"), ]
  expect_equal(nrow(row), 1L)
  expect_equal(row$code, "BI-A13")
  expect_equal(row$level, "warning")
  expect_equal(row$dataset, "d01")
  expect_equal(row$field, "analyses.pathways")
  # the words say which analysis, why (the first line only) and that the build goes on
  expect_match(
    row$message,
    "^Enriched pathways failed: Enrichr cannot be reached; the build goes on"
  )
  expect_false(grepl("Caused by", row$message))
  expect_equal(bapp_ws_state(ws)$build$blocking, 0L)
  # the user can say "I know", and it stays so while it ends the same way
  bapp_ws_set(
    ws,
    c("datasets", "d01", "acknowledged"),
    list(list(code = "BI-A13", fact = row$fact))
  )
  expect_true(bapp_ws_issues(ws)$acknowledged[
    bapp_ws_issues(ws)$code == "BI-A13"
  ])
})

test_that("an analysis that was stopped is the same kind of problem, and the data set is not an error", {
  ws <- analysis_ws(list(markers = list(mode = "compute")))
  ended(ws, "k-m", "markers", state = "cancelled", error = NA_character_)
  row <- bapp_ws_issues(ws)
  row <- row[row$code == "BI-A13", ]
  expect_equal(
    row$message,
    "Marker genes was stopped; the build goes on without it"
  )
})

test_that("with 'must succeed' the same failure blocks the build", {
  ws <- analysis_ws(list(markers = list(mode = "compute"), must_succeed = TRUE))
  ended(ws, "k-m", "markers")
  issues <- bapp_ws_issues(ws)
  row <- issues[issues$code %in% c("BI-A11", "BI-A13"), ]
  expect_equal(row$code, "BI-A11")
  expect_equal(row$level, "blocking")
  expect_equal(bapp_ws_state(ws)$build$blocking, 1L)
  # and nothing is left out of a build that cannot start
  expect_length(bapp_analyses_left_out(ws), 0L)
})

test_that("the analyses a recipe no longer asks for are forgotten, so asking again is a fresh try", {
  ws <- analysis_ws(list(markers = list(mode = "compute")))
  ended(ws, "k-m", "markers")
  ended(ws, "gone", "pathways")
  ended(ws, "k-e", "most_expressed")
  # the plan has `k-m` and `k-e`; `gone` is a step it has not
  gone <- bapp_ws_forget_left_analyses(ws)
  expect_equal(gone, "gone")
  expect_setequal(names(ws$ended), c("k-m", "k-e"))
})

test_that("what is left out of the build is what ended, and what cannot be had without it", {
  ws <- analysis_ws(list(
    markers = list(mode = "compute"),
    pathways = TRUE,
    most_expressed = TRUE
  ))
  ended(ws, "k-m", "markers")
  left <- bapp_analyses_left_out(ws)
  expect_equal(names(left), "d01")
  # the pathways need the marker genes: they go too, with their own words
  expect_setequal(names(left$d01), c("markers", "pathways"))
  expect_match(left$d01$pathways, "needs marker genes, which was left out")
  # the recipe of the build has neither, and keeps the one that is fine
  recipe <- bapp_analyses_strip(ws$recipe, left)
  expect_null(recipe$datasets[[1L]]$analyses$markers)
  expect_null(recipe$datasets[[1L]]$analyses$pathways)
  expect_true(recipe$datasets[[1L]]$analyses$most_expressed)
  expect_equal(
    eng_issues(recipe)$code[eng_issues(recipe)$code == "BI-A10"],
    character()
  )
  # the pathways are not mentioned when the recipe did not ask for them
  ws2 <- analysis_ws(list(markers = list(mode = "compute")))
  ended(ws2, "k-m", "markers")
  expect_equal(names(bapp_analyses_left_out(ws2)$d01), "markers")
  # nothing ended: nothing is left out
  expect_length(
    bapp_analyses_left_out(analysis_ws(list(markers = list(mode = "compute")))),
    0L
  )
})

test_that("the report's notes carry no path", {
  notes <- bapp_analyses_report_notes(list(
    d01 = list(
      markers = "Marker genes failed: cannot read C:/Users/someone/data.rds; the build goes on without it"
    )
  ))
  expect_false(grepl("someone", notes$d01))
  expect_match(notes$d01, "<path>")
})

test_that("a step is asked for again alone, with what cannot be had without it", {
  expect_equal(
    bapp_step_with_dependents("analysis:markers"),
    c("analysis:markers", "analysis:pathways")
  )
  expect_equal(
    bapp_step_with_dependents("analysis:pathways"),
    "analysis:pathways"
  )
  expect_equal(bapp_step_with_dependents("ingest"), "ingest")
})

test_that("the headline of an error is its first line without the engine's words", {
  expect_equal(
    bapp_error_headline(
      "step analysis:markers failed: no network\nCaused by: x"
    ),
    "no network"
  )
  expect_equal(bapp_error_headline(NA_character_), "")
  expect_equal(bapp_error_headline("plain"), "plain")
})

# -- with the queue --------------------------------------------------------------------

# Workers that cannot reach Enrichr (nothing listens on that port), so that the
# pathways fail at once and the same way every time.
analysis_queue_ws <- function(env = parent.frame()) {
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  init <- function() NULL
  body(init) <- bquote({
    suppressMessages(pkgload::load_all(.(root), quiet = TRUE))
    options(cerebro.enrichr_url = "http://127.0.0.1:9")
  })
  environment(init) <- baseenv()
  scratch <- bapp_scratch_create(withr::local_tempdir(.local_envir = env))
  ws <- bapp_workspace(
    NULL,
    scratch = scratch,
    queue = list(workers = 2L, init = init, estimate = function(task, cache) 0)
  )
  withr::defer(bapp_ws_close(ws), envir = env)
  ws
}

analysis_edit <- function(ws, path, value) {
  reply <- bapp_ws_edit(ws, bapp_test_edit(c("datasets", "d01", path), value))
  expect_true(reply$ok, info = reply$error)
}

analysis_step_states <- function(ws) {
  tasks <- ws$tasks()
  stats::setNames(tasks$state, tasks$step)
}

build_skip <- function() {
  skip_if_not_installed("mirai")
  skip_if_not_installed("processx")
  skip_if_not_installed("Seurat")
  skip_if_not_installed("httr")
}

test_that("ticking starts at once, a failure stays with its analysis, and the build goes on without it", {
  build_skip()
  out <- withr::local_tempdir()
  ws <- analysis_queue_ws()
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  bapp_test_settle(ws, function(state) {
    bapp_test_statuses(state)[["d01"]] %in% c("ready", "failed")
  })
  expect_equal(bapp_test_statuses(bapp_ws_state(ws))[["d01"]], "ready")
  # nothing is asked of the queue until the box is ticked
  expect_false(any(startsWith(ws$tasks()$step, "analysis:")))

  # three analyses are ticked: no other call than the edits
  analysis_edit(
    ws,
    "analyses",
    list(
      markers = list(mode = "compute"),
      pathways = TRUE,
      most_expressed = TRUE
    )
  )
  seen <- new.env()
  seen$log <- list()
  state <- bapp_test_settle(
    ws,
    function(state) {
      s <- analysis_step_states(ws)
      all(
        c(
          "analysis:markers",
          "analysis:most_expressed",
          "analysis:pathways"
        ) %in%
          names(s)
      ) &&
        all(
          s[c(
            "analysis:markers",
            "analysis:most_expressed",
            "analysis:pathways"
          )] %in%
            c("done", "failed")
        )
    },
    seen = seen
  )
  s <- analysis_step_states(ws)
  expect_equal(s[["analysis:markers"]], "done")
  expect_equal(s[["analysis:most_expressed"]], "done")
  expect_equal(s[["analysis:pathways"]], "failed")
  # each analysis went through running on the page's list of tasks
  ran <- unique(unlist(lapply(seen$log, function(x) {
    x$tasks$step[x$tasks$state == "running"]
  })))
  expect_true(all(c("analysis:markers", "analysis:pathways") %in% ran))
  # the data set is as it was, the failure is a warning, the build is open
  expect_equal(bapp_test_statuses(state)[["d01"]], "ready")
  codes <- vapply(state$issues, function(i) i$code, "")
  expect_equal(codes[codes %in% c("BI-A11", "BI-A13")], "BI-A13")
  expect_true(state$build$enabled)
  tasks <- bapp_jobs_message(ws$tasks())$jobs
  failed <- Filter(function(j) j$state == "failed", tasks)
  expect_length(failed, 1L)
  expect_equal(failed[[1L]]$step, "analysis:pathways")
  expect_match(failed[[1L]]$error, "cannot be reached")

  # 'must succeed': the same failure blocks the build, and takes it back when it is off
  analysis_edit(ws, c("analyses", "must_succeed"), TRUE)
  state <- bapp_ws_state(ws)
  expect_false(state$build$enabled)
  expect_equal(
    vapply(
      Filter(function(i) i$code == "BI-A11", state$issues),
      function(i) i$level,
      ""
    ),
    "blocking"
  )
  expect_false(bapp_action_build(ws, list(), "page1")$ok)
  analysis_edit(ws, c("analyses", "must_succeed"), NULL)
  expect_true(bapp_ws_state(ws)$build$enabled)

  # the build: datasets only, into a folder
  expect_true(bapp_ws_set(ws, c("output", "kind"), "datasets")$ok)
  expect_true(bapp_ws_set(ws, c("output", "dir"), out)$ok)
  expect_true(bapp_action_build(ws, list(), "page1")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 240
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  # the marker genes are in it, the pathways are not, and the report says why
  dataset <- list.files(out, pattern = "\\.cnx$", full.names = TRUE)
  expect_length(dataset, 1L)
  manifest <- cnx_read_json(file.path(dataset, "manifest.json"))
  kinds <- vapply(manifest$tables, function(t) t$kind, "")
  expect_true("marker_genes" %in% kinds)
  expect_false("enriched_pathways" %in% kinds)
  report <- jsonlite::fromJSON(
    bapp_action_report(ws, list(), "page1")$text,
    simplifyVector = FALSE
  )
  notes <- unlist(report$datasets[[1L]]$left_out)
  expect_true(any(grepl(
    "^Enriched pathways failed: .*the build goes on without it$",
    notes
  )))
  expect_length(eng_report_leaks(report), 0L)

  # asking for the pathways again is a new try: the old failure goes, and the same one comes back
  expect_true(
    bapp_action_retry(ws, list(step = "analysis:pathways"), "page1")$ok
  )
  expect_false(any(names(ws$ended) %in% names(bapp_analyses_ended(ws))))
  bapp_test_settle(ws, function(state) {
    analysis_step_states(ws)[["analysis:pathways"]] %in% c("failed")
  })
  expect_equal(analysis_step_states(ws)[["analysis:pathways"]], "failed")

  # taking the box away takes the failure away, and ticking it again tries again
  analysis_edit(ws, c("analyses", "pathways"), NULL)
  state <- bapp_ws_state(ws)
  expect_length(Filter(function(i) i$code == "BI-A13", state$issues), 0L)
  expect_false("analysis:pathways" %in% names(analysis_step_states(ws)))
  analysis_edit(ws, c("analyses", "pathways"), TRUE)
  bapp_test_settle(ws, function(state) {
    identical(analysis_step_states(ws)[["analysis:pathways"]], "failed")
  })
  expect_equal(analysis_step_states(ws)[["analysis:pathways"]], "failed")
})

test_that("a build started while an analysis is being tried again goes on without it when it fails", {
  build_skip()
  out <- withr::local_tempdir()
  ws <- analysis_queue_ws()
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  bapp_test_settle(ws, function(state) {
    bapp_test_statuses(state)[["d01"]] %in% c("ready", "failed")
  })
  analysis_edit(
    ws,
    "analyses",
    list(markers = list(mode = "compute"), pathways = TRUE)
  )
  bapp_test_settle(ws, function(state) {
    identical(analysis_step_states(ws)[["analysis:pathways"]], "failed")
  })
  # asked again, and the build is asked for at once: the try has not ended
  expect_true(
    bapp_action_retry(ws, list(step = "analysis:pathways"), "page1")$ok
  )
  expect_true(bapp_ws_set(ws, c("output", "kind"), "datasets")$ok)
  expect_true(bapp_ws_set(ws, c("output", "dir"), out)$ok)
  expect_true(bapp_action_build(ws, list(), "page1")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 240
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  dataset <- list.files(out, pattern = "\\.cnx$", full.names = TRUE)
  manifest <- cnx_read_json(file.path(dataset, "manifest.json"))
  kinds <- vapply(manifest$tables, function(t) t$kind, "")
  expect_true("marker_genes" %in% kinds)
  expect_false("enriched_pathways" %in% kinds)
})

test_that("changing what an analysis depends on asks for it anew, and the old one is no longer wanted", {
  build_skip()
  ws <- analysis_queue_ws()
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  bapp_test_settle(ws, function(state) {
    bapp_test_statuses(state)[["d01"]] %in% c("ready", "failed")
  })
  analysis_edit(ws, c("analyses", "markers"), list(mode = "compute"))
  key_of <- function() {
    ws$plan_nodes$key[ws$plan_nodes$step == "analysis:markers"]
  }
  old <- key_of()
  expect_length(old, 1L)
  # while it is on its way: another species
  analysis_edit(ws, "organism", "mm")
  new <- key_of()
  expect_length(new, 1L)
  expect_false(identical(old, new))
  expect_false(eng_jobs_is_wanted(ws$jobs, old))
  expect_true(eng_jobs_is_wanted(ws$jobs, new))
  bapp_test_settle(
    ws,
    function(state) {
      identical(analysis_step_states(ws)[["analysis:markers"]], "done")
    },
    timeout = 240
  )
  expect_true(eng_result_exists(ws$jobs$cache, new))
  expect_equal(unname(analysis_step_states(ws)[["analysis:markers"]]), "done")
  # taking the analysis out stops asking for it
  analysis_edit(ws, c("analyses", "markers"), NULL)
  expect_length(key_of(), 0L)
  expect_false(eng_jobs_is_wanted(ws$jobs, new))
})

test_that("the share of mitochondrial and ribosomal genes waits for the species instead of failing", {
  build_skip()
  ws <- analysis_queue_ws()
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  bapp_test_settle(ws, function(state) {
    bapp_test_statuses(state)[["d01"]] %in% c("ready", "failed")
  })
  analysis_edit(ws, "organism", "other")
  analysis_edit(ws, c("analyses", "percent_mt_ribo"), TRUE)
  bapp_test_settle(ws, function(state) FALSE, timeout = 3)
  # no step, no failure; the problem list says why
  expect_false("analysis:percent_mt_ribo" %in% ws$tasks()$step)
  issues <- bapp_ws_issues(ws)
  expect_equal(issues$field[issues$code == "BI-A10"], "organism")
  expect_false(bapp_ws_state(ws)$build$enabled)
  # the species is given: it starts
  analysis_edit(ws, "organism", "hg")
  bapp_test_settle(ws, function(state) {
    identical(analysis_step_states(ws)[["analysis:percent_mt_ribo"]], "done")
  })
  expect_equal(
    unname(analysis_step_states(ws)[["analysis:percent_mt_ribo"]]),
    "done"
  )
  expect_false("BI-A10" %in% bapp_ws_issues(ws)$code)
})
