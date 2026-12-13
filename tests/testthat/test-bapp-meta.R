# B-11: what the page configures the metadata from, and what each kind of
# change to it costs. The file of the columns is made once for an `ingest`
# result; an edit of the recipe never makes it again and, apart from a new
# grouping column (which adds its `groupstats`), only `assemble` and `package`
# have another key.

test_that("the columns of a data set are listed from what ingest wrote", {
  skip_if_not_installed("mirai")
  skip_if_not_installed("Seurat")
  ws <- bapp_test_ws(workers = 2L)
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  state <- bapp_test_settle(ws, function(state) {
    !is.null(state$datasets[[1L]]$meta)
  })
  entry <- state$datasets[[1L]]$meta
  expect_false(is.null(entry))
  expect_match(
    entry$url,
    "^bld-preview-[0-9a-f]{24}/d01-[0-9a-f]{10}\\.meta\\.json$"
  )
  expect_equal(sub("/.*", "", entry$url), ws$preview_prefix)
  expect_equal(entry$fingerprint, ws$previews$d01$key)
  file <- file.path(bapp_preview_root(ws), sub("^[^/]+/", "", entry$url))
  view <- jsonlite::fromJSON(file, simplifyVector = FALSE)

  expect_equal(view$n_cells, 80L)
  names <- vapply(view$columns, function(c) c$name, "")
  expect_true(all(
    c("orig.ident", "nCount_RNA", "sample", "seurat_clusters") %in% names
  ))
  column <- function(name) view$columns[[match(name, names)]]
  # a column that can be a group lists its levels, the cells in each and its
  # own colours
  clusters <- column("seurat_clusters")
  expect_true(clusters$group)
  expect_equal(unlist(clusters$levels$names), c("0", "1"))
  expect_equal(unlist(clusters$levels$counts), c(50, 30))
  expect_equal(clusters$n_levels, 2L)
  # one that cannot says why, and lists no levels
  expect_false(column("orig.ident")$group)
  expect_match(column("orig.ident")$why, "only one value")
  expect_null(column("orig.ident")$levels)
  expect_false(column("nCount_RNA")$group)
  expect_equal(column("nCount_RNA")$kind, "numeric")
  # the defaults are the engine's own
  expect_equal(unlist(view$defaults$groups), c("seurat_clusters", "sample"))
  expect_equal(view$defaults$main_group, "seurat_clusters")
  expect_equal(view$defaults$palette, "cerebro")
  expect_equal(view$defaults$roles$nUMI, "nCount_RNA")
  expect_equal(view$defaults$roles$nGene, "nFeature_RNA")
  expect_equal(unlist(view$options$nUMI), "nCount_RNA")
  expect_equal(unlist(view$options$nGene), "nFeature_RNA")
  # the colours of a palette are the ones the build gives: the first k of the
  # palette for k levels, and the hue for exactly k
  for (id in c("cerebro", "distinct", "okabe_ito")) {
    have <- unlist(view$palettes[[id]])
    expect_equal(have, eng_palette_colors(id, length(have)))
  }
  for (n in names(view$palettes$hue)) {
    expect_equal(
      unlist(view$palettes$hue[[n]]),
      eng_palette_colors("hue", as.integer(n))
    )
  }
  expect_true(all(c("2", "3") %in% names(view$palettes$hue)))
  # a choice of colours for a picker even where the levels are few
  expect_gte(length(view$palettes$cerebro), 40L)
  expect_false(view$own_colors)

  # the recipe has no say in it: the file is not made again by an edit, and
  # the data set is not its own preview any more than that
  made <- ws$previews$d01
  expect_true(
    bapp_ws_edit(
      ws,
      bapp_test_edit(c("datasets", "d01", "meta", "exclude"), list("sample"))
    )$ok
  )
  bapp_ws_tick(ws)
  expect_identical(ws$previews$d01, made)
  expect_equal(bapp_ws_state(ws)$datasets[[1L]]$meta, entry)
  expect_true(file.exists(file))
  # a column that is left out can be drawn again: the preview has it
  manifest <- jsonlite::fromJSON(
    file.path(
      bapp_preview_root(ws),
      sub("^[^/]+/", "", state$datasets[[1L]]$preview$base_url),
      "manifest.json"
    ),
    simplifyVector = FALSE
  )
  expect_true("sample" %in% vapply(manifest$meta, function(m) m$name, ""))
  # a data set that is taken out takes its file with it
  expect_true(bapp_ws_edit(ws, bapp_test_remove(c("datasets", "d01")))$ok)
  bapp_ws_previews(ws)
  expect_false(file.exists(file))
})

test_that("a data set whose values are not written has no list of columns", {
  dir <- withr::local_tempdir()
  ws <- bapp_workspace(bapp_test_recipe(list(A = bapp_test_file(dir))))
  expect_null(bapp_ws_state(ws)$datasets[[1L]]$meta)
})

# The keys of the steps of the plan, by name.
bapp_test_keys <- function(ws) {
  vapply(ws$plan$nodes, function(n) n$key, "")
}

test_that("every change to the metadata only has assemble make another key", {
  skip_if_not_installed("mirai")
  skip_if_not_installed("Seurat")
  ws <- bapp_test_ws(workers = 2L)
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  bapp_test_settle(ws, function(state) {
    identical(state$datasets[[1L]]$status, "ready")
  })
  recipe <- ws$recipe$datasets[[1L]]
  # the defaults are fixed in the recipe when the expression is written
  expect_equal(unlist(recipe$meta$groups), c("seurat_clusters", "sample"))
  apply_edit <- function(path, value) {
    before <- bapp_test_keys(ws)
    text <- if (is.null(value)) {
      bapp_test_remove(c("datasets", "d01", path))
    } else {
      bapp_test_edit(c("datasets", "d01", path), value)
    }
    reply <- bapp_ws_edit(ws, text)
    expect_true(reply$ok, info = paste(path, collapse = "/"))
    after <- bapp_test_keys(ws)
    list(
      changed = sort(names(after)[
        is.na(match(names(after), names(before))) |
          after != before[names(after)]
      ]),
      before = before,
      after = after
    )
  }
  only_assemble <- c("d01/assemble", "package")
  cases <- list(
    list(c("name"), "Another name"),
    list(c("meta", "rename"), list(seurat_clusters = "clusters")),
    list(c("meta", "exclude"), list("RNA_snn_res.0.5")),
    list(c("meta", "colors", "seurat_clusters", "0"), "#112233"),
    list(c("meta", "palette"), "okabe_ito"),
    list(c("meta", "palette"), "hue"),
    list(c("meta", "level_order", "seurat_clusters"), list("1", "0")),
    list(c("meta", "main_group"), "sample"),
    list(c("meta", "groups"), list("sample")),
    list(c("meta", "roles", "nGene"), "nCount_RNA"),
    list(c("meta", "roles", "sample"), "sample"),
    list(c("meta", "roles", "cell_cycle"), list("sample"))
  )
  for (case in cases) {
    got <- apply_edit(case[[1L]], case[[2L]])
    expect_equal(
      got$changed,
      sort(only_assemble),
      info = paste(case[[1L]], collapse = "/")
    )
    # the expensive step keeps its key, whatever is changed
    expect_equal(
      got$after[["d01/expression"]],
      got$before[["d01/expression"]]
    )
  }
  # a colour taken back, and the order of the levels
  got <- apply_edit(c("meta", "colors", "seurat_clusters", "0"), NULL)
  expect_equal(got$changed, sort(only_assemble))
  got <- apply_edit(c("meta", "level_order", "seurat_clusters"), NULL)
  expect_equal(got$changed, sort(only_assemble))
  expect_equal(got$after[["d01/expression"]], got$before[["d01/expression"]])
  # a grouping column that the expression step did not count adds its
  # statistics, and the expression keeps its key
  got <- apply_edit(
    c("meta", "groups"),
    list("seurat_clusters", "sample", "RNA_snn_res.0.8")
  )
  expect_equal(
    got$changed,
    sort(c(only_assemble, "d01/groupstats:RNA_snn_res.0.8"))
  )
  expect_equal(got$after[["d01/expression"]], got$before[["d01/expression"]])
  # and takes them away again without touching anything else
  got <- apply_edit(c("meta", "groups"), list("seurat_clusters", "sample"))
  expect_equal(got$changed, sort(only_assemble))
  expect_false("d01/groupstats:RNA_snn_res.0.8" %in% names(got$after))
})
