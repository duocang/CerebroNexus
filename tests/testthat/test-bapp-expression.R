# B-10 (expression source and species) and B-12 (projections): what R tells
# the page of the head's assays and of what the gene names say, what the
# panels' edits do to the recipe and to the keys of the steps, and when the
# species is required.

# A recipe with the choices that reach the steps; `analyses` says which of them
# are on.
expr_recipe <- function(analyses = list(), organism = "hg") {
  id <- list(bytes = 1000, mtime = "2026-01-01T00:00:00.000Z", file_id = "1:2")
  recipe <- eng_recipe_single(
    list(kind = "file", path = "D:/x/a.h5ad", format = "h5ad", identity = id)
  )
  set <- function(recipe, path, value) {
    eng_recipe_edit(recipe, c("datasets", "d01", path), value)
  }
  recipe <- set(recipe, "expression", list(assay = "RNA", layer = "data"))
  if (!is.null(organism)) {
    recipe <- set(recipe, "organism", organism)
  }
  recipe <- set(recipe, c("meta", "groups"), list("celltype"))
  recipe <- set(recipe, c("meta", "main_group"), "celltype")
  recipe <- set(
    recipe,
    "projections",
    list(exclude = list("pca"), default = "umap")
  )
  for (a in names(analyses)) {
    recipe <- set(recipe, c("analyses", a), analyses[[a]])
  }
  recipe
}

expr_keys <- function(recipe) {
  plan <- eng_plan(
    recipe,
    inputs = list(d01 = list("groupstats:celltype" = "aa"))
  )
  vapply(plan$nodes, function(n) n$key, "")
}

# the steps whose key a change made different
expr_changed <- function(before, after) {
  gone <- names(after)[!names(after) %in% names(before)]
  same <- intersect(names(before), names(after))
  sort(c(gone, same[before[same] != after[same]]), method = "radix")
}

all_on <- list(
  percent_mt_ribo = TRUE,
  most_expressed = TRUE,
  markers = list(mode = "compute"),
  pathways = TRUE
)

# -- the head: assays and layers ---------------------------------------------------------

test_that("the head lists the assays with the layers to choose from, `data`, `counts`, `scale.data` first", {
  file <- withr::local_tempfile(fileext = ".json")
  writeLines(
    cnx_to_json(list(
      format = "seurat_rds",
      n_cells = 3L,
      layers = list(
        default_assay = "RNA",
        assays = list(
          RNA = list(
            class = "Assay5",
            layers = list(
              "scale.data",
              "counts.1",
              "counts.2",
              "data",
              "counts"
            ),
            logical = list("scale.data", "counts", "data")
          ),
          ADT = list(class = "Assay", layers = list("norm", "counts")),
          EMPTY = list(class = "Assay", layers = list(), logical = list())
        )
      ),
      meta = list(cell_type = "factor"),
      embeddings = list(umap = 2L)
    )),
    file
  )
  head <- bapp_head_of(file)
  expect_equal(
    vapply(head$assays, function(a) a$name, ""),
    c("RNA", "ADT")
  )
  rna <- head$assays[[1L]]
  # the logical layers (the split `counts.1`, `counts.2` are one `counts`), in the order of BI-E02
  expect_equal(unlist(rna$layers), c("data", "counts", "scale.data"))
  expect_equal(rna$default_layer, "data")
  adt <- head$assays[[2L]]
  expect_equal(unlist(adt$layers), c("counts", "norm"))
  # the layer the expression step takes when the recipe names none
  expect_equal(adt$default_layer, "counts")
})

test_that("a probe without layers gives no assays, and a one-layer assay is a list of one", {
  expect_null(bapp_assays_of(NULL))
  one <- bapp_assays_of(list(
    assays = list(X = list(layers = list("X"), logical = list("X")))
  ))
  expect_equal(
    jsonlite::toJSON(one, auto_unbox = TRUE, null = "null") |> as.character(),
    '[{"name":"X","layers":["X"],"default_layer":"X"}]'
  )
})

# -- what the gene names say -----------------------------------------------------------------

test_that("the gene names say the species and how the genes are written, and nothing before they are known", {
  expect_null(bapp_detected_of(NULL))
  human <- bapp_detected_of(c("CD3E", "MS4A1", "GAPDH", "ACTB"))
  expect_equal(human, list(organism = "hg", nomenclature = "name"))
  mouse <- bapp_detected_of(c("Cd3e", "Ms4a1", "Gapdh", "Actb"))
  expect_equal(mouse$organism, "mm")
  ids <- bapp_detected_of(sprintf("ENSG%011d", 1:50))
  expect_equal(ids, list(organism = "hg", nomenclature = "id"))
  mouse_ids <- bapp_detected_of(sprintf("ENSMUSG%011d", 1:50))
  expect_equal(mouse_ids, list(organism = "mm", nomenclature = "id"))
  # names that do not tell: the species is left empty (not "other"), the page says so
  unknown <- bapp_detected_of(c("gene_1", "gene_2", "x3"))
  expect_null(unknown$organism)
  expect_equal(unknown$nomenclature, "name")
})

test_that("the heads carry what the gene names say once the matrix is written, from the facts the problem list read", {
  cache <- withr::local_tempdir()
  key <- "k0123456789abcdef01234567"
  dir <- eng_result_dir(cache, key)
  dir.create(dir, recursive = TRUE)
  writeLines(
    cnx_to_json(list(
      format = "seurat_rds",
      n_cells = 3L,
      layers = list(
        default_assay = "RNA",
        assays = list(RNA = list(layers = list("data"), logical = list("data")))
      ),
      meta = list(cell_type = "factor"),
      embeddings = list(umap = 2L)
    )),
    file.path(dir, "probe.json")
  )
  writeLines("{}", file.path(dir, "step.json"))
  tmp <- withr::local_tempdir()
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(tmp, "a.rds")))
  ws <- bapp_workspace(recipe)
  ws$jobs <- list(cache = cache)
  ws$plan_nodes <- data.frame(
    key = key,
    id = "d01/probe",
    step = "probe",
    dataset = "d01",
    stringsAsFactors = FALSE
  )
  # the problem list has not read the matrix yet: no facts
  heads <- bapp_ws_heads(ws)
  expect_null(heads$d01$detected)
  expect_equal(heads$d01$assays[[1L]]$name, "RNA")
  # once it has, the heads say what the names say
  ws$facts$d01 <- list(
    sig = "x",
    value = list(features = c("CD3E", "MS4A1")),
    detected = bapp_detected_of(c("CD3E", "MS4A1"))
  )
  heads <- bapp_ws_heads(ws)
  expect_equal(heads$d01$detected, list(organism = "hg", nomenclature = "name"))
  # and the message gives the page both
  m <- bapp_state_message(recipe, 1L, eng_issues(recipe, list()), heads = heads)
  d <- m$datasets[[1L]]
  expect_equal(d$assays[[1L]]$default_layer, "data")
  expect_equal(d$detected$organism, "hg")
  none <- bapp_state_message(recipe, 1L, eng_issues(recipe, list()))
  expect_null(none$datasets[[1L]]$assays)
  expect_null(none$datasets[[1L]]$detected)
})

# -- the species is required only by the analyses that use it ----------------------------------

# What the staging says of a data set that is read: a few cells and two
# projections.
expr_staged <- function() {
  list(
    d01 = list(
      source = list(state = "ok"),
      manifest = list(
        n_cells = 10,
        meta = list(),
        projections = list(
          list(name = "pca", dims = 2L),
          list(name = "umap", dims = 2L)
        )
      )
    )
  )
}
issues_of <- function(recipe) {
  eng_issues(recipe, expr_staged())
}
codes <- function(issues, field) {
  issues[issues$field == field, c("code", "level")]
}

test_that("with no analysis that needs the species, not knowing it is a note and blocks nothing", {
  for (analyses in list(
    list(),
    list(most_expressed = TRUE),
    list(markers = list(mode = "compute"))
  )) {
    i <- issues_of(expr_recipe(analyses, organism = NULL))
    expect_equal(codes(i, "organism")$code, "BI-C07")
    expect_equal(codes(i, "organism")$level, "warning")
    expect_false(any(i$level == "blocking" & i$field == "organism"))
  }
  # a species that is not human or mouse is fine too
  i <- issues_of(expr_recipe(list(), organism = "other"))
  expect_equal(nrow(codes(i, "organism")), 0L)
})

test_that("the mitochondrial share and the pathways need it, and it must be human or mouse", {
  for (analysis in c("percent_mt_ribo", "pathways")) {
    on <- stats::setNames(list(TRUE), analysis)
    i <- issues_of(expr_recipe(on, organism = NULL))
    expect_equal(codes(i, "organism")$code, "BI-C06", label = analysis)
    expect_equal(codes(i, "organism")$level, "blocking", label = analysis)
    other <- issues_of(expr_recipe(on, organism = "other"))
    expect_equal(codes(other, "organism")$code, "BI-A10", label = analysis)
    expect_equal(codes(other, "organism")$level, "blocking", label = analysis)
    for (organism in c("hg", "mm")) {
      ok <- issues_of(expr_recipe(on, organism = organism))
      expect_equal(nrow(codes(ok, "organism")), 0L, label = analysis)
    }
  }
})

test_that("choosing the species through the page's edit clears the block, and handing the choice back brings it again", {
  tmp <- withr::local_tempdir()
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(tmp, "a.rds")))
  ws <- bapp_workspace(recipe)
  say <- function(path, value) {
    bapp_ws_edit(ws, bapp_test_edit(path, value))
  }
  # a workspace that runs no queue knows nothing of the staging: the problems
  # are the engine's, made from the workspace's recipe and a manifest
  wanted <- function() "BI-C06" %in% issues_of(ws$recipe)$code
  expect_true(say(c("datasets", "d01", "analyses", "percent_mt_ribo"), TRUE)$ok)
  expect_true(wanted())
  expect_true(say(c("datasets", "d01", "organism"), "mm")$ok)
  expect_equal(ws$recipe$datasets[[1L]]$organism, "mm")
  expect_false(wanted())
  expect_true(
    bapp_ws_edit(ws, bapp_test_remove(c("datasets", "d01", "organism")))$ok
  )
  expect_null(ws$recipe$datasets[[1L]]$organism)
  expect_true(wanted())
  # something the page cannot offer is refused and the recipe stays
  before <- ws$version
  expect_false(say(c("datasets", "d01", "organism"), "dog")$ok)
  expect_equal(ws$version, before)
})

# -- what the panels' edits make run again --------------------------------------------------------

test_that("another species runs again only the analyses that use it, with the assembly", {
  base <- expr_keys(expr_recipe(all_on))
  after <- expr_keys(eng_recipe_edit(
    expr_recipe(all_on),
    c("datasets", "d01", "organism"),
    "mm"
  ))
  expect_equal(
    expr_changed(base, after),
    c(
      "d01/analysis:markers",
      "d01/analysis:pathways",
      "d01/analysis:percent_mt_ribo",
      "d01/assemble",
      "package"
    )
  )
  # with no analysis on, the species is read by the assembly alone: the matrix is not computed again
  none <- expr_keys(expr_recipe())
  other <- expr_keys(eng_recipe_edit(
    expr_recipe(),
    c("datasets", "d01", "organism"),
    "mm"
  ))
  expect_equal(expr_changed(none, other), c("d01/assemble", "package"))
  # handing the choice back (the key is removed) is a change of the same kind
  gone <- expr_keys(eng_recipe_edit(
    expr_recipe(),
    c("datasets", "d01", "organism"),
    NULL
  ))
  expect_equal(expr_changed(none, gone), c("d01/assemble", "package"))
})

test_that("the way genes are written reaches the mitochondrial share and the assembly", {
  base <- expr_keys(expr_recipe(all_on))
  after <- expr_keys(eng_recipe_edit(
    expr_recipe(all_on),
    c("datasets", "d01", "expression", "nomenclature"),
    "id"
  ))
  expect_equal(
    expr_changed(base, after),
    c("d01/analysis:percent_mt_ribo", "d01/assemble", "package")
  )
})

test_that("a new assay and layer, sent as one edit, run the matrix again and everything made from it", {
  base <- expr_keys(expr_recipe(all_on))
  edited <- eng_recipe_edit(
    expr_recipe(all_on),
    c("datasets", "d01", "expression"),
    list(assay = "ADT", layer = "counts")
  )
  expect_equal(
    edited$datasets[[1L]]$expression,
    list(assay = "ADT", layer = "counts")
  )
  expect_equal(
    expr_changed(base, expr_keys(edited)),
    c(
      "d01/analysis:markers",
      "d01/analysis:most_expressed",
      "d01/analysis:pathways",
      "d01/analysis:percent_mt_ribo",
      "d01/assemble",
      "d01/expression",
      "d01/groupstats:celltype",
      "package"
    )
  )
  # the layer alone does the same, and the reading of the file is not asked again for the head
  layer <- eng_recipe_edit(
    expr_recipe(all_on),
    c("datasets", "d01", "expression", "layer"),
    "counts"
  )
  expect_true("d01/expression" %in% expr_changed(base, expr_keys(layer)))
  expect_false(any(
    c("d01/probe", "d01/ingest") %in% expr_changed(base, expr_keys(layer))
  ))
})

test_that("the projections the page sends change the assembly and nothing else", {
  base <- expr_keys(expr_recipe(all_on))
  for (value in list(
    list(exclude = list("pca", "umap3d"), default = "umap"),
    list(exclude = list(), default = "pca"),
    # the default dropped, as the page does when it is the one left out
    list(exclude = list("umap"))
  )) {
    edited <- eng_recipe_edit(
      expr_recipe(all_on),
      c("datasets", "d01", "projections"),
      value
    )
    expect_equal(
      expr_changed(base, expr_keys(edited)),
      c("d01/assemble", "package")
    )
  }
  # the default alone
  one <- eng_recipe_edit(
    expr_recipe(all_on),
    c("datasets", "d01", "projections", "default"),
    "umap3d"
  )
  expect_equal(expr_changed(base, expr_keys(one)), c("d01/assemble", "package"))
})

# -- the problems the panels lead to ------------------------------------------------------------

test_that("a default that is left out is a blocking problem at `projections.default`, and none kept is a note at `projections`", {
  man <- list(
    meta = list(),
    projections = list(
      list(name = "pca", dims = 2L),
      list(name = "umap", dims = 2L)
    )
  )
  staged <- list(
    d01 = list(source = list(state = "ok"), manifest = man)
  )
  recipe <- expr_recipe()
  # the page never sends this pair; a recipe that has it is told what is wrong
  bad <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "projections"),
    list(exclude = list("pca", "umap"), default = "umap")
  )
  i <- eng_issues(bad, staged)
  j <- i[i$field == "projections", ]
  expect_equal(j$code, "BI-J05")
  expect_equal(j$level, "warning")
  mixed <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "projections"),
    list(exclude = list("umap"), default = "umap")
  )
  i <- eng_issues(mixed, staged)
  j <- i[i$field == "projections.default", ]
  expect_equal(j$code, "BI-J06")
  expect_equal(j$level, "blocking")
  # what the page sends when the default is left out: no default, and the engine picks the next
  dropped <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "projections"),
    list(exclude = list("umap"))
  )
  expect_equal(
    nrow(eng_issues(dropped, staged)[
      eng_issues(dropped, staged)$field == "projections.default",
    ]),
    0L
  )
})

test_that("a default taken out with the list gets a new one from the engine's rule, with the left-out projection not a candidate", {
  man <- list(
    meta = list(),
    projections = list(
      list(name = "pca", dims = 2L),
      list(name = "umap", dims = 2L),
      list(name = "tsne", dims = 2L)
    )
  )
  d <- eng_default_dataset(man, exclude_projections = "umap")
  expect_equal(d$projections$default, "tsne")
  filled <- eng_fill_defaults(
    list(id = "d01", projections = list(exclude = list("umap"))),
    d
  )
  expect_equal(filled$projections$default, "tsne")
  expect_equal(unlist(filled$projections$exclude), "umap")
})
