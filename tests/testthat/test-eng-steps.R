# A recipe with every kind of choice that reaches a step.
steps_recipe <- function() {
  id <- list(bytes = 1000, mtime = "2026-01-01T00:00:00.000Z", file_id = "1:2")
  recipe <- eng_recipe_single(
    list(kind = "file", path = "D:/x/a.h5ad", format = "h5ad", identity = id)
  )
  set <- function(recipe, path, value) {
    eng_recipe_edit(recipe, c("datasets", "d01", path), value)
  }
  recipe <- set(recipe, c("expression", "assay"), "RNA")
  recipe <- set(recipe, c("expression", "layer"), "data")
  recipe <- set(recipe, c("expression", "nomenclature"), "name")
  recipe <- set(recipe, "organism", "hg")
  recipe <- set(recipe, c("meta", "groups"), list("celltype"))
  recipe <- set(recipe, c("meta", "main_group"), "celltype")
  recipe <- set(recipe, c("analyses", "percent_mt_ribo"), TRUE)
  recipe <- set(recipe, c("analyses", "most_expressed"), TRUE)
  recipe <- set(recipe, c("analyses", "markers"), list(mode = "compute"))
  recipe <- set(recipe, c("analyses", "pathways"), TRUE)
  recipe <- set(
    recipe,
    c("attachments", "tables"),
    list(list(file = list(path = "D:/x/t.csv", identity = id)))
  )
  recipe
}

steps_inputs <- function(hash = "aaaa") {
  list(d01 = list("groupstats:celltype" = hash))
}

steps_all <- c(
  "d01/probe",
  "d01/ingest",
  "d01/expression",
  "d01/groupstats:celltype",
  "d01/attach",
  "d01/analysis:percent_mt_ribo",
  "d01/analysis:most_expressed",
  "d01/analysis:markers",
  "d01/analysis:pathways",
  "d01/assemble",
  "package"
)

test_that("the plan has the steps of a data set, in an order that can run", {
  plan <- eng_plan(steps_recipe(), inputs = steps_inputs())
  expect_identical(names(plan$nodes), steps_all)
  for (node in plan$nodes) {
    expect_true(all(
      match(node$deps, names(plan$nodes)) < match(node$id, names(plan$nodes))
    ))
  }
  expect_identical(
    plan$nodes[["d01/assemble"]]$deps,
    paste0(
      "d01/",
      c(
        "ingest",
        "expression",
        "groupstats:celltype",
        "attach",
        "analysis:percent_mt_ribo",
        "analysis:most_expressed",
        "analysis:markers",
        "analysis:pathways"
      )
    )
  )
  expect_identical(plan$nodes[["package"]]$deps, "d01/assemble")
})

test_that("a step is only in the plan when the recipe asks for it", {
  recipe <- eng_recipe_single(list(kind = "example", id = "pbmc"))
  expect_identical(
    names(eng_plan(recipe)$nodes),
    c("d01/probe", "d01/ingest", "d01/expression", "d01/assemble", "package")
  )
})

test_that("the same recipe gives the same keys, in any order of its fields", {
  a <- eng_plan(steps_recipe(), inputs = steps_inputs())
  b <- eng_plan(steps_recipe(), inputs = steps_inputs())
  expect_identical(
    vapply(a$nodes, function(n) n$key, ""),
    vapply(b$nodes, function(n) n$key, "")
  )
  d <- a$recipe$datasets[[1]]
  shuffled <- a$recipe
  shuffled$datasets[[1]] <- d[rev(names(d))]
  expect_identical(
    eng_plan_diff(a, eng_plan(shuffled, inputs = steps_inputs())),
    character()
  )
  expect_true(all(nchar(vapply(a$nodes, function(n) n$key, "")) == 24L))
})

test_that("a key does not move between platforms or R versions", {
  # A cache outlives the R session that filled it; if this value ever changes,
  # every cached result is lost. Raise the step's version on purpose instead.
  expect_identical(eng_key_hash("cerebro"), "d05624c8f097b6c27d7a19fa")
})

# What a change of one field does to the keys (spec 6.6, "what a field
# changes"). Each row: the edit, and the steps whose key changes.
expr_users <- c(
  "d01/expression",
  "d01/groupstats:celltype",
  "d01/analysis:percent_mt_ribo",
  "d01/analysis:most_expressed",
  "d01/analysis:markers",
  "d01/analysis:pathways"
)
steps_effects <- list(
  list("name", "renamed", "d01/assemble"),
  list(c("meta", "rename"), list(celltype = "Type"), "d01/assemble"),
  list(
    c("meta", "colors"),
    list(celltype = list(B = "#FF0000")),
    "d01/assemble"
  ),
  list(c("meta", "palette"), "okabe_ito", "d01/assemble"),
  list(c("meta", "exclude"), list("percent.mt"), "d01/assemble"),
  list(c("projections", "default"), "UMAP", "d01/assemble"),
  list(c("trajectories", "exclude"), list("slingshot/x"), "d01/assemble"),
  list(c("content", "exclude"), list("hla"), "d01/assemble"),
  # what the data set declares of its receptors is read by `ingest` (the
  # network) and by `attach` (the typing that is attached), so it is in both
  # keys, and what is made from them moves with them; the expression does not
  list(
    c("content", "hla"),
    list(lineage_column = "cell_type"),
    c(
      "d01/ingest",
      "d01/attach",
      "d01/groupstats:celltype",
      "d01/analysis:most_expressed",
      "d01/analysis:markers",
      "d01/analysis:pathways",
      "d01/assemble"
    )
  ),
  list(c("spatial", "sections"), list("s1"), "d01/assemble"),
  list(c("appearance", "point_size"), 5, "d01/assemble"),
  list(
    c("meta", "main_group"),
    "sample",
    c("d01/analysis:most_expressed", "d01/assemble")
  ),
  list(
    c("meta", "groups"),
    list("celltype", "sample"),
    c("d01/analysis:markers", "d01/analysis:pathways", "d01/assemble")
  ),
  list(
    "organism",
    "mm",
    c(
      "d01/analysis:percent_mt_ribo",
      "d01/analysis:markers",
      "d01/analysis:pathways",
      "d01/assemble"
    )
  ),
  list(
    c("expression", "nomenclature"),
    "id",
    c("d01/analysis:percent_mt_ribo", "d01/assemble")
  ),
  list(c("expression", "assay"), "ADT", c(expr_users, "d01/assemble")),
  list(c("expression", "layer"), "counts", c(expr_users, "d01/assemble")),
  list(
    c("analyses", "percent_mt_ribo"),
    FALSE,
    c("d01/analysis:percent_mt_ribo", "d01/assemble")
  ),
  list(
    c("analyses", "most_expressed"),
    FALSE,
    c("d01/analysis:most_expressed", "d01/assemble")
  ),
  list(
    c("analyses", "markers"),
    list(mode = "none"),
    c(
      "d01/attach",
      "d01/analysis:markers",
      "d01/analysis:pathways",
      "d01/assemble"
    )
  ),
  list(
    c("analyses", "pathways"),
    FALSE,
    c("d01/analysis:pathways", "d01/assemble")
  ),
  list(
    c("attachments", "tables"),
    list(),
    c("d01/attach", "d01/assemble")
  )
)

test_that("each field changes the keys of the steps that read it and of nothing else", {
  base <- eng_plan(steps_recipe(), inputs = steps_inputs())
  for (row in steps_effects) {
    recipe <- eng_recipe_edit(
      steps_recipe(),
      c("datasets", "d01", row[[1]]),
      row[[2]]
    )
    changed <- eng_plan_diff(base, eng_plan(recipe, inputs = steps_inputs()))
    expect_identical(
      changed,
      sort(unique(c(row[[3]], "package")), method = "radix"),
      label = paste(row[[1]], collapse = ".")
    )
  }
})

test_that("a change of the source reaches every step that reads the source", {
  base <- eng_plan(steps_recipe(), inputs = steps_inputs())
  for (field in list(
    c("source", "identity", "bytes"),
    c("source", "identity", "mtime"),
    c("source", "path")
  )) {
    value <- switch(
      field[[length(field)]],
      bytes = 2000,
      mtime = "2026-02-02T00:00:00.000Z",
      path = "D:/y/a.h5ad"
    )
    recipe <- eng_recipe_edit(
      steps_recipe(),
      c("datasets", "d01", field),
      value
    )
    changed <- eng_plan_diff(base, eng_plan(recipe, inputs = steps_inputs()))
    expect_setequal(
      changed,
      c(
        "d01/probe",
        "d01/ingest",
        expr_users,
        "d01/attach",
        "d01/assemble",
        "package"
      )
    )
  }
})

test_that("the content of a column changes only the step made from it", {
  base <- eng_plan(steps_recipe(), inputs = steps_inputs("aaaa"))
  other <- eng_plan(steps_recipe(), inputs = steps_inputs("bbbb"))
  expect_identical(
    eng_plan_diff(base, other),
    c("d01/assemble", "d01/groupstats:celltype", "package")
  )
  # a new column is a new step; the expression step is untouched
  more <- eng_plan(
    steps_recipe(),
    inputs = list(
      d01 = list("groupstats:celltype" = "aaaa", "groupstats:batch" = "cc")
    )
  )
  expect_true("d01/groupstats:batch" %in% names(more$nodes))
  expect_false("d01/expression" %in% eng_plan_diff(base, more))
})

test_that("the output choices change the package step only", {
  base <- eng_plan(steps_recipe(), inputs = steps_inputs())
  for (row in list(
    list("kind", "datasets"),
    list("name", "MyApp"),
    list("login", TRUE),
    list("upload_ui", TRUE),
    list("welcome", "Hello")
  )) {
    recipe <- eng_recipe_edit(steps_recipe(), c("output", row[[1]]), row[[2]])
    expect_identical(
      eng_plan_diff(base, eng_plan(recipe, inputs = steps_inputs())),
      "package",
      label = row[[1]]
    )
  }
})

test_that("a field no step reads changes no key", {
  base <- eng_plan(steps_recipe(), inputs = steps_inputs())
  for (edit in list(
    list("name", "another name"),
    list(c("output", "dir"), "D:/out"),
    list(
      c("datasets", "d01", "acknowledged"),
      list(list(code = "BI-C07", fact = "x"))
    )
  )) {
    recipe <- eng_recipe_edit(steps_recipe(), edit[[1]], edit[[2]])
    expect_identical(
      eng_plan_diff(base, eng_plan(recipe, inputs = steps_inputs())),
      character(),
      label = paste(edit[[1]], collapse = ".")
    )
  }
})

test_that("a second data set has its own keys and the same package", {
  one <- eng_plan(steps_recipe(), inputs = steps_inputs())
  recipe <- eng_recipe_edit(
    steps_recipe(),
    c("datasets", "d02"),
    list(
      id = "d02",
      name = "second",
      source = list(kind = "example", id = "pbmc")
    )
  )
  two <- eng_plan(recipe, inputs = steps_inputs())
  expect_true(all(startsWith(
    setdiff(names(two$nodes), names(one$nodes)),
    "d02/"
  )))
  expect_identical(
    eng_plan_diff(one, two)[eng_plan_diff(one, two) != "package"],
    grep("^d02/", names(two$nodes), value = TRUE) |> sort(method = "radix")
  )
  # editing d02 leaves d01 alone
  edited <- eng_recipe_edit(recipe, c("datasets", "d02", "name"), "x")
  changed <- eng_plan_diff(two, eng_plan(edited, inputs = steps_inputs()))
  expect_identical(changed, c("d02/assemble", "package"))
})

test_that("raising the version of a step changes it and what needs it", {
  steps <- eng_steps()
  base <- eng_plan(steps_recipe(), steps, steps_inputs())
  steps[[3]]$version <- steps[[3]]$version + 1L
  expect_identical(steps[[3]]$name, "expression")
  changed <- eng_plan_diff(
    base,
    eng_plan(steps_recipe(), steps, steps_inputs())
  )
  expect_setequal(changed, c(expr_users, "d01/assemble", "package"))
})

test_that("a plan with a missing or repeated step is refused", {
  steps <- eng_steps()
  expect_error(
    eng_plan(steps_recipe(), steps[-3], steps_inputs()),
    class = "eng_bad_plan"
  )
  expect_error(
    eng_plan(steps_recipe(), c(steps, steps[3]), steps_inputs()),
    class = "eng_bad_plan"
  )
})

# -- the executor --------------------------------------------------------------

counting_steps <- function(env) {
  env$ran <- character()
  run_with <- function(name) {
    function(ctx) {
      env$ran <- c(env$ran, ctx$name)
      writeLines(c(ctx$name, names(ctx$deps)), file.path(ctx$dir, "out.txt"))
    }
  }
  steps <- eng_steps()
  lapply(steps, function(step) {
    step$run <- run_with(step$name)
    step
  })
}

test_that("a second run finds everything in the cache", {
  env <- new.env()
  steps <- counting_steps(env)
  cache <- withr::local_tempdir()
  plan <- eng_plan(steps_recipe(), steps, steps_inputs())
  first <- eng_run(plan, cache)
  expect_length(env$ran, length(steps_all))
  expect_false(any(vapply(first, function(r) r$reused, NA)))
  expect_true(all(file.exists(file.path(
    vapply(first, function(r) r$dir, ""),
    "step.json"
  ))))
  # a step sees the directories of the steps it needs
  out <- readLines(file.path(first[["d01/analysis:pathways"]]$dir, "out.txt"))
  expect_identical(out, c("analysis:pathways", "analysis:markers"))

  env$ran <- character()
  second <- eng_run(plan, cache)
  expect_length(env$ran, 0L)
  expect_true(all(vapply(second, function(r) r$reused, NA)))
})

test_that("only the steps with a new key run again", {
  env <- new.env()
  steps <- counting_steps(env)
  cache <- withr::local_tempdir()
  eng_run(eng_plan(steps_recipe(), steps, steps_inputs()), cache)

  env$ran <- character()
  renamed <- eng_recipe_edit(steps_recipe(), c("datasets", "d01", "name"), "X")
  eng_run(eng_plan(renamed, steps, steps_inputs()), cache)
  expect_identical(env$ran, c("assemble", "package"))

  env$ran <- character()
  layer <- eng_recipe_edit(
    steps_recipe(),
    c("datasets", "d01", "expression", "layer"),
    "counts"
  )
  eng_run(eng_plan(layer, steps, steps_inputs()), cache)
  expect_setequal(
    env$ran,
    c(sub("^d01/", "", expr_users), "assemble", "package")
  )
  expect_false(any(c("probe", "ingest", "attach") %in% env$ran))
})

test_that("a run can ask for some steps; it runs what they need", {
  env <- new.env()
  steps <- counting_steps(env)
  cache <- withr::local_tempdir()
  plan <- eng_plan(steps_recipe(), steps, steps_inputs())
  got <- eng_run(plan, cache, targets = "d01/analysis:pathways")
  expect_identical(
    env$ran,
    c("ingest", "expression", "analysis:markers", "analysis:pathways")
  )
  expect_identical(
    names(got),
    c(
      "d01/ingest",
      "d01/expression",
      "d01/analysis:markers",
      "d01/analysis:pathways"
    )
  )
  expect_error(eng_run(plan, cache, targets = "nope"), class = "eng_bad_plan")
})

test_that("progress is reported per step", {
  env <- new.env()
  steps <- counting_steps(env)
  cache <- withr::local_tempdir()
  plan <- eng_plan(steps_recipe(), steps, steps_inputs())
  events <- list()
  record <- function(e) events[[length(events) + 1L]] <<- e
  eng_run(plan, cache, targets = "d01/ingest", progress = record)
  eng_run(plan, cache, targets = "d01/ingest", progress = record)
  status <- vapply(events, function(e) e$status, "")
  expect_identical(status, c("start", "done", "reused"))
  expect_identical(events[[1]]$id, "d01/ingest")
})

test_that("a step that fails leaves no result and says which one", {
  env <- new.env()
  steps <- counting_steps(env)
  steps[[3]]$run <- function(ctx) {
    writeLines("half", file.path(ctx$dir, "partial.txt"))
    stop("the matrix is not readable")
  }
  cache <- withr::local_tempdir()
  plan <- eng_plan(steps_recipe(), steps, steps_inputs())
  events <- list()
  err <- expect_error(
    eng_run(plan, cache, progress = function(e) {
      events[[length(events) + 1L]] <<- e
    }),
    class = "eng_step_failed"
  )
  expect_identical(err$step, "expression")
  expect_match(conditionMessage(err), "matrix is not readable")
  expect_identical(events[[length(events)]]$status, "failed")
  expect_false(eng_result_exists(cache, plan$nodes[["d01/expression"]]$key))
  expect_identical(
    list.files(file.path(cache, "res"), pattern = "tmp"),
    character()
  )
  # the steps before it are kept, and the next run starts at the failed one
  steps[[3]]$run <- function(ctx) writeLines("fixed", file.path(ctx$dir, "x"))
  env$ran <- character()
  eng_run(
    eng_plan(steps_recipe(), steps, steps_inputs()),
    cache,
    targets = "d01/expression"
  )
  expect_false("probe" %in% env$ran)
})

test_that("a directory that was not finished is made again", {
  env <- new.env()
  steps <- counting_steps(env)
  cache <- withr::local_tempdir()
  plan <- eng_plan(steps_recipe(), steps, steps_inputs())
  eng_run(plan, cache, targets = "d01/ingest")
  key <- plan$nodes[["d01/ingest"]]$key
  unlink(file.path(cache, "res", key, "step.json"))
  env$ran <- character()
  eng_run(plan, cache, targets = "d01/ingest")
  expect_identical(env$ran, "ingest")
})

test_that("a step that is declared but not written stops the run", {
  cache <- withr::local_tempdir()
  declared <- lapply(eng_steps(), function(step) {
    step["run"] <- list(NULL)
    step
  })
  plan <- eng_plan(steps_recipe(), declared, inputs = steps_inputs())
  err <- expect_error(
    eng_run(plan, cache, targets = "d01/expression"),
    class = "eng_step_unimplemented"
  )
  expect_identical(err$step, "expression")
})

test_that("the genes are read in runs of about the same number of stored values", {
  expect_identical(eng_groupstats_runs(integer()), list())
  expect_identical(eng_groupstats_runs(5, budget = 10), list(1L))
  # neighbours are joined until the next one would go over the budget
  expect_identical(
    eng_groupstats_runs(c(4, 4, 4, 4, 4), budget = 10),
    list(1:2, 3:4, 5L)
  )
  # a gene that is over the budget by itself is a run of its own
  expect_identical(
    eng_groupstats_runs(c(1, 50, 1, 1), budget = 10),
    list(1L, 2L, 3:4)
  )
  expect_identical(eng_groupstats_runs(c(0, 0, 0)), list(1:3))
})
