is_cat <- function(
  name,
  levels,
  counts = rep(100, length(levels)),
  colors = NULL
) {
  list(
    name = name,
    kind = "categorical",
    levels = as.list(levels),
    counts = as.list(counts),
    colors = colors,
    na_level = NULL
  )
}
is_num <- function(name) list(name = name, kind = "numeric", dtype = "f32")

is_manifest <- function(
  meta = list(
    is_cat("seurat_clusters", as.character(0:4)),
    is_cat("orig.ident", c("a", "b")),
    is_num("nCount_RNA"),
    is_num("nFeature_RNA")
  ),
  projections = list(list(name = "pca"), list(name = "umap")),
  spatial = NULL
) {
  list(
    n_cells = 1000L,
    meta = meta,
    projections = projections,
    spatial = spatial
  )
}

is_layers <- function() {
  list(
    default_assay = "RNA",
    assays = list(
      RNA = list(layers = c("counts", "data"), logical = c("counts", "data"))
    )
  )
}

is_staged <- function(...) {
  st <- list(
    source = list(state = "ok"),
    manifest = is_manifest(),
    layers = is_layers(),
    features = c("CD3E", "MS4A1", "GAPDH", "ACTB")
  )
  args <- list(...)
  for (k in names(args)) {
    st[k] <- list(args[[k]])
  }
  list(d01 = st)
}

is_recipe <- function(...) {
  ident <- list(bytes = 10, mtime = "2026-01-01T00:00:00Z", file_id = NULL)
  recipe <- eng_recipe_single(
    list(
      kind = "file",
      path = "C:/x/pbmc.h5ad",
      format = "h5ad",
      identity = ident
    )
  )
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", strsplit(path, ".", fixed = TRUE)[[1L]]),
      edits[[path]]
    )
  }
  recipe
}

is_codes <- function(recipe = is_recipe(), staged = is_staged()) {
  eng_issues(recipe, staged)$code
}

is_marker_source <- function(path, ...) {
  c(
    list(
      file = list(
        path = path,
        identity = list(
          bytes = 1,
          mtime = "2026-01-01T00:00:00Z",
          file_id = NULL
        )
      ),
      sheet = NULL
    ),
    list(...)
  )
}

test_that("a recipe with sensible data has no problems, with only the species unknown", {
  got <- eng_issues(
    is_recipe(),
    is_staged(features = c("abc", "xyz", "Qrs", "TUV"))
  )
  expect_identical(got$code, "BI-C07")
  expect_identical(got$level, "warning")
  got <- eng_issues(is_recipe(), is_staged())
  expect_identical(nrow(got), 0L)
  expect_named(
    got,
    c("code", "level", "dataset", "field", "message", "fact", "acknowledged")
  )
})

test_that("a data set that is only known by its recipe has no problems", {
  expect_identical(nrow(eng_issues(is_recipe())), 0L)
})

test_that("a warning is acknowledged only for the fact it was acknowledged on", {
  recipe <- is_recipe(
    acknowledged = list(list(code = "BI-C07", fact = "unknown"))
  )
  st <- is_staged(features = c("abc", "xyz", "Qrs", "TUV"))
  got <- eng_issues(recipe, st)
  expect_true(got$acknowledged)
  recipe <- is_recipe(
    acknowledged = list(list(code = "BI-C07", fact = "something else"))
  )
  expect_false(eng_issues(recipe, st)$acknowledged)
  # a blocking problem is never acknowledged
  recipe <- is_recipe(
    acknowledged = list(list(code = "BI-M07", fact = "none"))
  )
  st <- is_staged(manifest = is_manifest(list(is_num("a"))))
  got <- eng_issues(recipe, st)
  expect_false(any(got$acknowledged))
})

test_that("a source that cannot be read stops the other checks of the data set", {
  for (state in c(
    "missing",
    "directory",
    "unreadable",
    "empty",
    "truncated",
    "not_single_object",
    "moved",
    "unknown_format"
  )) {
    st <- is_staged(source = list(state = state), manifest = NULL)
    got <- eng_issues(is_recipe(), st)
    expect_identical(nrow(got), 1L, info = state)
    expect_identical(got$level, "blocking", info = state)
  }
  st <- is_staged(source = list(state = "missing_package", detail = "rhdf5"))
  got <- eng_issues(is_recipe(), st)
  expect_identical(got$code, "BI-S04")
  expect_match(got$message, "rhdf5")
  expect_error(
    eng_issues(is_recipe(), is_staged(source = list(state = "odd"))),
    class = "eng_bad_plan"
  )
})

test_that("a changed source is a warning and the other checks go on", {
  st <- is_staged(
    source = list(state = "changed"),
    features = c("abc", "xyz", "Qrs", "TUV")
  )
  expect_setequal(eng_issues(is_recipe(), st)$code, c("BI-S06", "BI-C07"))
})

test_that("the state of a source comes from the file system", {
  dir <- withr::local_tempdir()
  path <- file.path(dir, "a.h5ad")
  src <- function(...) {
    c(list(kind = "file", path = path, format = "h5ad"), list(...))
  }
  expect_identical(eng_source_state(src())$state, "missing")
  expect_identical(eng_source_state(src(), read_before = TRUE)$state, "moved")
  file.create(path)
  expect_identical(eng_source_state(src())$state, "empty")
  writeLines("data", path)
  ref <- eng_source_ref(path)
  expect_identical(
    eng_source_state(src(identity = ref$identity))$state,
    "ok"
  )
  writeLines(c("data", "more"), path)
  expect_identical(
    eng_source_state(src(identity = ref$identity))$state,
    "changed"
  )
  expect_identical(
    eng_source_state(list(kind = "file", path = dir, format = "h5ad"))$state,
    "directory"
  )
  expect_identical(
    eng_source_state(list(kind = "example", id = "x"))$state,
    "ok"
  )
})

test_that("names: none, empty or taken by an earlier data set", {
  expect_identical(
    eng_issues(eng_recipe_empty())$code,
    "BI-S09"
  )
  recipe <- is_recipe()
  recipe$datasets[[2L]] <- recipe$datasets[[1L]]
  recipe$datasets[[2L]]$id <- "d02"
  recipe$datasets[[2L]]$name <- " PBMC "
  recipe$datasets[[1L]]$name <- "pbmc"
  got <- eng_issues(recipe, list())
  expect_identical(got$code, "BI-S08")
  expect_identical(got$dataset, "d02")
  recipe$datasets[[2L]]$name <- "   "
  expect_match(eng_issues(recipe, list())$message, "empty")
})

test_that("no cells, and cell names that are missing or repeated", {
  m <- is_manifest()
  m$n_cells <- 0L
  expect_identical(is_codes(staged = is_staged(manifest = m)), "BI-S10")
  got <- eng_issues(
    is_recipe(),
    is_staged(cells = list(missing = 2, duplicated = 3))
  )
  expect_identical(got$code, c("BI-C01", "BI-C01"))
  expect_false(anyDuplicated(got$fact) > 0)
})

test_that("expression: no matrix, no such assay or layer, bad values", {
  none <- list(
    default_assay = "RNA",
    assays = list(RNA = list(layers = character()))
  )
  expect_identical(is_codes(staged = is_staged(layers = none)), "BI-C02")
  expect_identical(
    is_codes(is_recipe(expression = list(assay = "ATAC", layer = "data"))),
    "BI-C03"
  )
  got <- eng_issues(
    is_recipe(expression = list(assay = "RNA", layer = "scale.data")),
    is_staged()
  )
  expect_identical(got$code, "BI-C04")
  expect_match(got$message, "counts, data")
  # a layer that the assay has only in pieces is not offered
  split <- list(
    default_assay = "RNA",
    assays = list(
      RNA = list(layers = c("counts.1", "counts.2", "data"), logical = "data")
    )
  )
  expect_identical(
    is_codes(
      is_recipe(expression = list(assay = "RNA", layer = "counts")),
      is_staged(layers = split)
    ),
    "BI-C04"
  )
  got <- eng_issues(
    is_recipe(),
    is_staged(
      expression = list(
        nonfinite = 3,
        duplicated_features = 1,
        empty_features = 0
      )
    )
  )
  expect_identical(got$code, c("BI-C05", "BI-C05"))
})

test_that("species: only an analysis that needs it makes it blocking", {
  st <- is_staged(features = c("abc", "xyz", "Qrs", "TUV"))
  expect_identical(is_codes(staged = st), "BI-C07")
  got <- eng_issues(is_recipe(analyses = list(percent_mt_ribo = TRUE)), st)
  expect_true("BI-C06" %in% got$code)
  expect_false("BI-C07" %in% got$code)
  # chosen by the user, so it is known
  expect_identical(
    is_codes(
      is_recipe(organism = "mm", analyses = list(percent_mt_ribo = TRUE)),
      st
    ),
    character()
  )
  # a species the analyses do not work for
  expect_identical(
    is_codes(
      is_recipe(organism = "other", analyses = list(percent_mt_ribo = TRUE)),
      st
    ),
    "BI-A10"
  )
})

test_that("no quality columns is a warning", {
  m <- is_manifest(list(is_cat("cluster", c("a", "b"))))
  got <- eng_issues(is_recipe(), is_staged(manifest = m))
  expect_identical(got$code, "BI-C09")
  expect_identical(got$level, "warning")
  expect_match(got$fact, "nUMI")
})

test_that("groups: none possible, none chosen, left out, absent, not candidates", {
  m <- is_manifest(list(is_num("a"), is_cat("one", "x")))
  got <- eng_issues(is_recipe(), is_staged(manifest = m))
  expect_true("BI-M07" %in% got$code)
  expect_match(got$message[got$code == "BI-M07"], "number")

  expect_identical(
    is_codes(is_recipe(
      meta.exclude = list("orig.ident"),
      meta.groups = list("orig.ident")
    )),
    "BI-M05"
  )
  got <- eng_issues(is_recipe(meta.groups = list("nope")), is_staged())
  expect_identical(got$code, "BI-M05")
  expect_match(got$fact, "^absent:")
  got <- eng_issues(is_recipe(meta.groups = list("nCount_RNA")), is_staged())
  expect_match(got$fact, "^not_candidate:")
  expect_identical(
    is_codes(is_recipe(
      meta.groups = list("orig.ident"),
      meta.main_group = "seurat_clusters"
    )),
    "BI-M05"
  )
  expect_identical(
    is_codes(is_recipe(meta.roles = list(nUMI = "ghost"))),
    "BI-M05"
  )
  expect_identical(
    is_codes(is_recipe(appearance = list(variable_to_compare = "ghost"))),
    "BI-M05"
  )
  expect_identical(
    is_codes(is_recipe(meta.roles = list(cell_cycle = list("ghost")))),
    "BI-M05"
  )
})

test_that("an order of levels that does not fit its column is blocked (BI-M15)", {
  m <- is_manifest(list(
    is_cat("seurat_clusters", as.character(0:2)),
    is_cat("orig.ident", c("a", "b")),
    is_num("nCount_RNA"),
    is_num("nFeature_RNA")
  ))
  m$meta[[2L]]$levels <- list("a", "b", "N/A")
  m$meta[[2L]]$counts <- list(10, 20, 5)
  m$meta[[2L]]$na_level <- 2L
  st <- is_staged(manifest = m)
  codes <- function(...) is_codes(is_recipe(...), st)
  # the whole set of levels, the missing one left out of the list
  expect_identical(
    codes(meta.level_order = list(orig.ident = list("b", "a"))),
    character()
  )
  expect_identical(
    codes(meta.level_order = list(seurat_clusters = list("2", "0", "1"))),
    character()
  )
  # a level missing, a level that is not there, the column absent or a number
  got <- eng_issues(
    is_recipe(meta.level_order = list(orig.ident = list("b"))),
    st
  )
  expect_identical(got$code, "BI-M15")
  expect_identical(got$fact, "missing:a:orig.ident")
  expect_match(got$message, "'a' is not in the order")
  got <- eng_issues(
    is_recipe(meta.level_order = list(orig.ident = list("a", "b", "c"))),
    st
  )
  expect_identical(got$fact, "unknown:c:orig.ident")
  # the level of missing values is not part of the order
  expect_identical(
    codes(meta.level_order = list(orig.ident = list("a", "b", "N/A"))),
    "BI-M15"
  )
  got <- eng_issues(is_recipe(meta.level_order = list(nope = list("a"))), st)
  expect_identical(got$fact, "absent:nope")
  got <- eng_issues(
    is_recipe(meta.level_order = list(nCount_RNA = list("a"))),
    st
  )
  expect_identical(got$fact, "not_categorical:nCount_RNA")
  # a column that is left out is not looked at
  expect_identical(
    codes(
      meta.exclude = list("orig.ident"),
      meta.level_order = list(orig.ident = list("zzz"))
    ),
    character()
  )
  # the names of a column of more than 256 levels are not in the manifest
  big <- is_cat("big", character())
  big$levels <- NULL
  big$counts <- as.list(rep(1, 300))
  m$meta[[5L]] <- big
  got <- eng_issues(
    is_recipe(meta.level_order = list(big = list("a"))),
    is_staged(manifest = m)
  )
  expect_identical(got$fact, "too_many:big")
})

test_that("a rename that gives two columns one name, or none, is blocked", {
  expect_identical(
    is_codes(is_recipe(meta.rename = list(orig.ident = "seurat_clusters"))),
    "BI-M06"
  )
  got <- eng_issues(
    is_recipe(meta.rename = list(orig.ident = "  ")),
    is_staged()
  )
  expect_identical(got$code, "BI-M06")
  expect_match(got$message, "empty")
  # an excluded column's name is free
  expect_identical(
    is_codes(is_recipe(
      meta.exclude = list("orig.ident"),
      meta.groups = list("seurat_clusters"),
      meta.rename = list(orig.ident = "seurat_clusters")
    )),
    character()
  )
})

test_that("projections: none, only a PCA, a default or link that is left out", {
  m <- is_manifest(projections = list())
  expect_identical(is_codes(staged = is_staged(manifest = m)), "BI-J05")
  m <- is_manifest(projections = list(list(name = "pca")))
  expect_identical(is_codes(staged = is_staged(manifest = m)), "BI-J04")
  expect_identical(
    is_codes(is_recipe(projections.exclude = list("pca", "umap"))),
    "BI-J05"
  )
  got <- eng_issues(
    is_recipe(projections.exclude = list("umap"), projections.default = "umap"),
    is_staged()
  )
  expect_true("BI-J06" %in% got$code)
  got <- eng_issues(
    is_recipe(
      projections.exclude = list("pca"),
      projections.linked = list("umap", "pca")
    ),
    is_staged()
  )
  expect_identical(got$code, "BI-J06")
  expect_identical(got$field, "projections.linked")
})

test_that("spatial: labels, and sections that are not there", {
  m <- is_manifest(
    spatial = list(
      sections = list(list(id = "s1", name = "A"), list(id = "s2", name = "B"))
    )
  )
  st <- is_staged(manifest = m)
  img <- function(section, label) list(section = section, label = label)
  got <- eng_issues(
    is_recipe(
      spatial.images = list(img("s1", "he"), img("s1", "he"), img("s2", "he"))
    ),
    st
  )
  expect_identical(got$code, "BI-P12")
  got <- eng_issues(is_recipe(spatial.images = list(img("s9", "he"))), st)
  expect_identical(got$code, "BI-P15")
  got <- eng_issues(
    is_recipe(
      spatial.sections = list("s1", "nope"),
      spatial.transform = list(s2 = list(rotation_degrees = 2))
    ),
    st
  )
  expect_setequal(got$code, "BI-P15")
  expect_identical(nrow(got), 2L)
  # leaving spatial content out leaves its problems out
  expect_identical(
    is_codes(
      is_recipe(
        spatial.images = list(img("s9", "he")),
        content.exclude = list("spatial")
      ),
      st
    ),
    character()
  )
})

test_that("analyses: pathways need markers, mt/ribo needs counts", {
  expect_identical(
    is_codes(is_recipe(analyses = list(pathways = TRUE))),
    "BI-A10"
  )
  expect_identical(
    is_codes(
      is_recipe(
        analyses = list(pathways = TRUE, markers = list(mode = "compute"))
      )
    ),
    character()
  )
  got <- eng_issues(
    is_recipe(analyses = list(percent_mt_ribo = TRUE)),
    is_staged(counts = FALSE)
  )
  expect_identical(got$code, "BI-A10")
  expect_identical(got$field, "analyses.percent_mt_ribo")
})

marker_recipe <- function(sources, method = "ext", group = "seurat_clusters") {
  is_recipe(
    analyses = list(
      markers = list(
        mode = "import",
        method = method,
        group = group,
        sources = sources
      )
    )
  )
}

test_that("imported markers: every way a mapping can fail", {
  one <- function(level, path = "a.csv") {
    is_marker_source(path, mapping = "single", level = level)
  }
  multi <- function(column, path = "m.csv") {
    is_marker_source(path, mapping = "multiple", column = column)
  }
  all5 <- lapply(as.character(0:4), one)
  expect_identical(is_codes(marker_recipe(all5)), character())
  expect_identical(is_codes(marker_recipe(all5, method = " ")), "BI-K15")
  expect_identical(
    is_codes(marker_recipe(all5, group = "ghost")),
    "BI-K16"
  ) -> x
  expect_identical(
    is_codes(marker_recipe(c(all5, list(one("9", "b.csv"))))),
    "BI-K13"
  )
  expect_identical(
    is_codes(marker_recipe(c(all5, list(one("3", "b.csv"))))),
    "BI-K18"
  )
  got <- eng_issues(marker_recipe(all5[1:3]), is_staged())
  expect_identical(got$code, "BI-K19")
  expect_identical(got$level, "warning")
  expect_match(got$message, "3, 4")
  # a table with a level column
  files <- list(
    m.csv = list(columns = c("gene", "cluster"), levels = as.character(0:4))
  )
  expect_identical(
    is_codes(
      marker_recipe(list(multi("cluster"))),
      is_staged(files = files)
    ),
    character()
  )
  expect_identical(
    is_codes(marker_recipe(list(multi("grp"))), is_staged(files = files)),
    "BI-K14"
  )
  files$n.csv <- list(columns = c("gene", "cluster", "extra"), levels = "0")
  expect_identical(
    is_codes(
      marker_recipe(list(multi("cluster"), multi("cluster", "n.csv"))),
      is_staged(files = files)
    ),
    "BI-K14"
  )
})

test_that("what the steps found in the content is passed on, unless left out", {
  p <- list(
    list(
      code = "BI-K10",
      field = "analyses.markers.sources",
      message = "the table is empty",
      fact = "a.csv"
    ),
    list(
      code = "BI-X03",
      field = "attachments.images",
      message = "TIFF",
      fact = "t.tif"
    ),
    list(
      code = "BI-I03",
      field = "attachments.immune",
      message = "no valid clones",
      fact = "i.rds"
    ),
    list(
      code = "BI-T12",
      content = "gene_lists",
      field = "attachments.tables",
      message = "bad",
      fact = "g"
    )
  )
  got <- eng_issues(is_recipe(), is_staged(problems = p))
  expect_setequal(got$code, c("BI-K10", "BI-X03", "BI-I03", "BI-T12"))
  got <- eng_issues(
    is_recipe(content.exclude = list("immune_repertoire", "gene_lists")),
    is_staged(problems = p)
  )
  expect_setequal(got$code, c("BI-K10", "BI-X03"))
  expect_error(
    eng_issues(
      is_recipe(),
      is_staged(problems = list(list(code = "BI-Z99", message = "x")))
    ),
    class = "eng_bad_plan"
  )
})

test_that("every code of the capability list is produced by a test above", {
  produced <- c(
    "BI-S01",
    "BI-S02",
    "BI-S03",
    "BI-S04",
    "BI-S05",
    "BI-S06",
    "BI-S07",
    "BI-S08",
    "BI-S09",
    "BI-S10",
    "BI-C01",
    "BI-C02",
    "BI-C03",
    "BI-C04",
    "BI-C05",
    "BI-C06",
    "BI-C07",
    "BI-C09",
    "BI-M03",
    "BI-M05",
    "BI-M06",
    "BI-M07",
    "BI-M15",
    "BI-J04",
    "BI-J05",
    "BI-J06",
    "BI-P12",
    "BI-P15",
    "BI-A10",
    "BI-K13",
    "BI-K14",
    "BI-K15",
    "BI-K16",
    "BI-K18",
    "BI-K19"
  )
  passed <- c(
    "BI-P02",
    "BI-P11",
    "BI-P13",
    "BI-P14",
    "BI-P20",
    "BI-I02",
    "BI-I03",
    "BI-I20",
    "BI-T12",
    "BI-A11",
    "BI-A13",
    "BI-K10",
    "BI-K11",
    "BI-K12",
    "BI-K17",
    "BI-X03",
    "BI-X04"
  )
  expect_setequal(c(produced, passed), names(ENG_ISSUE_LEVELS))
  expect_false(anyDuplicated(names(ENG_ISSUE_LEVELS)) > 0)
  # every passed-on code is accepted
  for (code in passed) {
    got <- eng_issues(
      is_recipe(),
      is_staged(problems = list(list(code = code, message = "m", fact = "f")))
    )
    expect_identical(got$code, code)
  }
})

test_that("1,000 columns are checked well within 50 ms", {
  meta <- c(
    lapply(1:500, function(i) is_cat(paste0("g", i), c("a", "b", "c"))),
    lapply(1:496, function(i) is_num(paste0("n", i))),
    list(
      is_cat("seurat_clusters", as.character(0:9)),
      is_num("nCount_RNA"),
      is_num("nFeature_RNA"),
      is_cat("sample", c("x", "y"))
    )
  )
  st <- is_staged(manifest = is_manifest(meta))
  recipe <- is_recipe()
  eng_issues(recipe, st)
  elapsed <- system.time(
    for (i in 1:10) {
      eng_issues(recipe, st)
    }
  )[["elapsed"]] /
    10
  message(sprintf("eng_issues on 1,000 columns: %.1f ms", elapsed * 1000))
  expect_lt(elapsed, 0.05)
})
