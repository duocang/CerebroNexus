# The `assemble` step (E-16): the recipe becomes a data set, and the table of
# effects in spec 6.6 holds.

asm_skip <- function() {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
}

asm_source <- function(name = "small_csr.h5ad", env = parent.frame()) {
  f <- withr::local_tempfile(fileext = ".h5ad", .local_envir = env)
  file.copy(test_path("fixtures", "anndata", name), f)
  f
}

asm_recipe <- function(file, ...) {
  recipe <- eng_recipe_single(list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "h5ad",
    identity = eng_identity(file)
  ))
  asm_edit(recipe, ...)
}

asm_edit <- function(recipe, ...) {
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

# A data set of the recipe (a list) with fields set, without the schema's
# checks: for the step's own refusals.
asm_edit_dataset <- function(dataset, ...) {
  edits <- list(...)
  for (path in names(edits)) {
    at <- strsplit(path, ".", fixed = TRUE)[[1L]]
    dataset[[at]] <- edits[[path]]
  }
  dataset
}

# What the Builder does before it plans the rest: read the source's head and
# its content, fill the defaults in.
asm_resolved <- function(recipe, cache) {
  plan <- eng_plan(recipe)
  done <- eng_run(plan, cache, targets = c("d01/probe", "d01/ingest"))
  defaults <- eng_defaults_from_cache(
    recipe$datasets[[1L]],
    done[["d01/ingest"]]$dir,
    done[["d01/probe"]]$dir
  )
  eng_recipe_resolve(recipe, list(d01 = defaults))
}

asm_build <- function(
  recipe,
  cache = withr::local_tempdir(.local_envir = env),
  env = parent.frame()
) {
  resolved <- asm_resolved(recipe, cache)
  # `expression` counts the statistics of the default groups, which `ingest`
  # (in the cache now) shows
  plan <- eng_plan_with_cache(resolved, cache)
  res <- eng_run(plan, cache, targets = "d01/assemble")
  list(
    plan = plan,
    res = res,
    cache = cache,
    recipe = resolved,
    path = file.path(res[["d01/assemble"]]$dir, "dataset.cnx"),
    manifest = cnx_read_json(
      file.path(res[["d01/assemble"]]$dir, "dataset.cnx", "manifest.json")
    )
  )
}

test_that("a recipe with only the defaults gives a valid data set", {
  asm_skip()
  built <- asm_build(asm_recipe(asm_source()))
  m <- built$manifest
  expect_true(validateCerebro(built$path, "full")$ok)
  expect_identical(unlist(m$groups$columns), "cell_type")
  expect_identical(m$groups$main_group, "cell_type")
  # PCA is left out, the UMAP is the first projection
  expect_identical(vapply(m$projections, function(p) p$name, ""), "UMAP")
  expect_identical(m$defaults$projection, "UMAP")
  expect_identical(m$defaults$color_by, "cell_type")
  expect_identical(m$defaults$metrics$nUMI, "total_counts")
  expect_identical(m$defaults$metrics$nGene, "n_genes_by_counts")
  # the groups have their statistics, and the other columns none
  expect_identical(length(m$expression[[1L]]$groupstats), 1L)
  # every column is there, in the source's order
  expect_identical(
    vapply(m$meta, function(e) e$name, "")[1:3],
    c("cell_type", "donor", "batch_note")
  )
  info <- cnx_read_json(file.path(
    built$res[["d01/assemble"]]$dir,
    "assemble.json"
  ))
  expect_identical(info$fragments, list("ingest", "expression"))
  # the files are links to the cache, not copies
  expect_gt(info$assembled_files$linked, 0)
  expect_identical(info$assembled_files$copied, 0L)
})

test_that("columns, renames, colours, palette and defaults of the recipe are applied", {
  asm_skip()
  recipe <- asm_recipe(
    asm_source(),
    meta.exclude = list("is_flagged", "n_flag"),
    meta.rename = list(cell_type = "Cell type", donor = "Donor"),
    meta.palette = "okabe_ito",
    meta.colors = list(cell_type = list(`T cell` = "#112233")),
    meta.groups = list("donor", "cell_type"),
    meta.roles = list(nUMI = "total_counts", cell_cycle = list("donor")),
    projections.exclude = list("PCA"),
    appearance = list(
      point_size = 7,
      point_opacity = 0.5,
      variable_to_compare = "donor"
    )
  )
  m <- asm_build(recipe)$manifest
  names <- vapply(m$meta, function(e) e$name, "")
  expect_false(any(c("is_flagged", "n_flag") %in% names))
  expect_true(all(c("Cell type", "Donor") %in% names))
  expect_identical(unlist(m$groups$columns), c("Donor", "Cell type"))
  expect_identical(m$groups$main_group, "Donor")
  expect_identical(m$groups$cell_cycle, "Donor")
  expect_identical(m$defaults$color_by, "Donor")
  expect_identical(m$defaults$variable_to_compare, "Donor")
  expect_identical(m$defaults$point_size, 7L)
  expect_identical(m$defaults$point_opacity, 0.5)
  expect_identical(m$defaults$metrics$nUMI, "total_counts")
  cell <- m$meta[[which(names == "Cell type")]]
  lv <- unlist(cell$levels)
  colors <- unlist(cell$colors)
  expect_identical(colors[lv == "T cell"], "#112233")
  # the other levels have the palette's colours, in order
  okabe <- eng_palette_colors("okabe_ito", length(lv))
  expect_identical(colors[lv != "T cell"], tolower(okabe[lv != "T cell"]))
})

test_that("the dataset palette keeps the colours the file brought", {
  asm_skip()
  recipe <- asm_recipe(asm_source(), meta.palette = "dataset")
  m <- asm_build(recipe)$manifest
  cell <- m$meta[[1L]]
  expect_null(cell$colors)
})

test_that("a group that is left out, or a number, is refused with the reason", {
  asm_skip()
  built <- asm_build(asm_recipe(asm_source()))
  plan <- eng_plan_with_cache(
    asm_edit(built$recipe, meta.exclude = list("cell_type")),
    built$cache
  )
  err <- tryCatch(
    eng_run(plan, built$cache, targets = "d01/assemble"),
    eng_step_failed = function(e) e
  )
  expect_s3_class(err, "eng_step_failed")
  expect_match(conditionMessage(err), "also left out")

  deps <- stats::setNames(
    list(
      built$res[["d01/ingest"]]$dir,
      built$res[["d01/expression"]]$dir
    ),
    c("ingest", "expression")
  )
  frags <- eng_assemble_infos(deps)
  eff <- built$recipe$datasets[[1L]]
  expect_error(
    eng_assemble_args(
      asm_edit_dataset(eff, meta.groups = list("total_counts")),
      frags
    ),
    "is a number",
    class = "eng_bad_recipe"
  )
  expect_error(
    eng_assemble_args(
      asm_edit_dataset(eff, meta.groups = list("ghost")),
      frags
    ),
    "not in the data",
    class = "eng_bad_recipe"
  )
  expect_error(
    eng_assemble_args(
      asm_edit_dataset(eff, meta.main_group = "donor"),
      frags
    ),
    "main group",
    class = "eng_bad_recipe"
  )
  expect_error(
    eng_assemble_args(
      asm_edit_dataset(eff, meta.roles = list(sample = "total_counts")),
      frags
    ),
    "sample column",
    class = "eng_bad_recipe"
  )
})

test_that("content that is left out is not in the data set", {
  asm_skip()
  file <- asm_source("small_trajectory.h5ad")
  all <- asm_build(asm_recipe(file))$manifest
  expect_gt(length(all$trajectories), 0L)
  fewer <- asm_build(
    asm_recipe(
      file,
      trajectories.exclude = list("paga/cell_type (dpt_pseudotime)")
    )
  )$manifest
  expect_identical(
    length(fewer$trajectories),
    length(all$trajectories) - 1L
  )
  none <- asm_build(asm_recipe(
    file,
    content.exclude = list("trajectory")
  ))$manifest
  expect_identical(length(none$trajectories), 0L)

  sp <- asm_source("small_spatial.h5ad")
  with <- asm_build(asm_recipe(sp))$manifest
  expect_gt(length(with$spatial$sections), 0L)
  without <- asm_build(asm_recipe(sp, content.exclude = list("spatial")))
  expect_null(without$manifest$spatial)
  expect_true(validateCerebro(without$path, "full")$ok)
})

test_that("the default trajectory is the first one in the data set", {
  asm_skip()
  file <- asm_source("small_trajectory.h5ad")
  all <- asm_build(asm_recipe(file))$manifest
  keys <- vapply(
    all$trajectories,
    function(e) paste(e$method, e$name, sep = "/"),
    ""
  )
  expect_gt(length(keys), 1L)
  last <- keys[[length(keys)]]
  made <- asm_build(asm_recipe(file, trajectories.default = last))$manifest
  made_keys <- vapply(
    made$trajectories,
    function(e) paste(e$method, e$name, sep = "/"),
    ""
  )
  expect_identical(made_keys[[1L]], last)
  expect_setequal(made_keys, keys)
  # the others stay in the order they had
  expect_identical(made_keys[-1L], setdiff(keys, last))
  # no default: the order of the source
  expect_identical(
    vapply(
      asm_build(asm_recipe(file))$manifest$trajectories,
      function(e) paste(e$method, e$name, sep = "/"),
      ""
    ),
    keys
  )
  # a default that is left out is refused with the reason
  expect_error(
    asm_build(asm_recipe(
      file,
      trajectories.default = last,
      trajectories.exclude = list(last)
    )),
    "default trajectory",
    class = "eng_bad_recipe"
  )
  # all trajectories left out: there is nothing to open on, and no refusal
  none <- asm_build(asm_recipe(
    file,
    trajectories.default = last,
    content.exclude = list("trajectory")
  ))$manifest
  expect_identical(length(none$trajectories), 0L)
})

test_that("the same recipe twice reuses the data set; the bytes do not change", {
  asm_skip()
  file <- asm_source()
  cache <- withr::local_tempdir()
  first <- asm_build(asm_recipe(file), cache)
  again <- asm_build(asm_recipe(file), cache)
  expect_true(again$res[["d01/assemble"]]$reused)
  expect_identical(
    first$res[["d01/assemble"]]$dir,
    again$res[["d01/assemble"]]$dir
  )
  # a fresh cache gives the same data set, byte for byte
  other <- asm_build(asm_recipe(file))
  files <- function(x) {
    rel <- sort(list.files(x$path, recursive = TRUE), method = "radix")
    rel <- setdiff(rel, "build.json")
    stats::setNames(unname(tools::md5sum(file.path(x$path, rel))), rel)
  }
  expect_identical(files(first), files(other))
})

test_that("a change of looks reruns the assemble step and nothing before it", {
  asm_skip()
  file <- asm_source()
  cache <- withr::local_tempdir()
  first <- asm_build(asm_recipe(file), cache)
  renamed <- asm_edit(
    first$recipe,
    name = "Another name",
    meta.rename = list(donor = "Donor")
  )
  plan <- eng_plan_with_cache(renamed, cache)
  res <- eng_run(plan, cache, targets = "d01/assemble")
  reused <- vapply(res, function(r) r$reused, NA)
  expect_false(reused[["d01/assemble"]])
  expect_true(all(reused[setdiff(names(reused), "d01/assemble")]))
  m <- cnx_read_json(file.path(
    res[["d01/assemble"]]$dir,
    "dataset.cnx",
    "manifest.json"
  ))
  expect_identical(m$dataset$name, "Another name")
})

test_that("the table of effects in spec 6.6 holds", {
  asm_skip()
  file <- asm_source()
  cache <- withr::local_tempdir()
  base <- asm_build(asm_recipe(file), cache)$recipe
  plan <- eng_plan_with_cache(base, cache)
  diff <- function(recipe, inputs = list()) {
    eng_plan_diff(plan, eng_plan_with_cache(recipe, cache, inputs = inputs))
  }
  # name, columns, colours, default projection, looks, author's presets
  for (edited in list(
    asm_edit(base, name = "x"),
    asm_edit(base, meta.rename = list(donor = "Donor")),
    asm_edit(base, meta.colors = list(donor = list(d0 = "#112233"))),
    asm_edit(base, projections.exclude = list(), projections.default = "PCA"),
    asm_edit(base, meta.palette = "hue"),
    asm_edit(base, appearance = list(point_size = 3)),
    asm_edit(base, appearance = list(display = list(group_labels = TRUE))),
    asm_edit(base, appearance = list(immune_tabs = list("Compare")))
  )) {
    expect_identical(diff(edited), c("d01/assemble", "package"))
  }
  # a new grouping column
  groups <- c(unlist(base$datasets[[1L]]$meta$groups), "batch_note")
  more <- asm_edit(base, meta.groups = as.list(groups))
  expect_identical(
    diff(more, list(d01 = list("groupstats:batch_note" = "hash"))),
    c("d01/assemble", "d01/groupstats:batch_note", "package")
  )
  # the marker analysis
  markers <- asm_edit(base, analyses.markers = list(mode = "compute"))
  expect_identical(
    diff(markers),
    c("d01/analysis:markers", "d01/assemble", "package")
  )
  # another layer
  layer <- asm_edit(base, expression.layer = "counts")
  changed <- diff(layer)
  expect_true(all(c("d01/expression", "d01/assemble", "package") %in% changed))
  expect_false("d01/ingest" %in% changed)
  # the source changed: everything
  src <- base
  src$datasets[[1L]]$source$identity$bytes <- 1
  expect_setequal(
    diff(src),
    names(plan$nodes)
  )
  # nothing changed
  expect_identical(diff(base), character())
})

test_that("the author's presets reach the manifest defaults, a single immune tab as an array", {
  asm_skip()
  recipe <- asm_recipe(
    asm_source(),
    appearance = list(
      point_size = 2.5,
      point_opacity = 0.35,
      display = list(
        group_labels = TRUE,
        color_clip = 0.02,
        spatial_layout = "grid",
        label_size = 14
      ),
      immune_tabs = list("Abundance")
    )
  )
  built <- asm_build(recipe)
  d <- built$manifest$defaults
  expect_identical(d$point_size, 2.5)
  expect_identical(d$point_opacity, 0.35)
  expect_identical(d$display$group_labels, TRUE)
  expect_identical(d$display$color_clip, 0.02)
  expect_identical(d$display$spatial_layout, "grid")
  expect_identical(d$display$label_size, 14L)
  expect_identical(unlist(d$immune_tabs), "Abundance")
  json <- paste(
    readLines(file.path(built$path, "manifest.json"), warn = FALSE),
    collapse = ""
  )
  expect_match(json, '"immune_tabs":\\s*\\[\\s*"Abundance"\\s*\\]')
  # nothing preset: the Viewer's own defaults, null in the manifest
  plain <- asm_build(asm_recipe(asm_source()))$manifest$defaults
  for (key in c("point_size", "point_opacity", "display", "immune_tabs")) {
    expect_null(plain[[key]])
  }
})

test_that("the order of the levels of the recipe is the order of the data set", {
  asm_skip()
  file <- asm_source()
  cache <- withr::local_tempdir()
  base <- asm_build(asm_recipe(file), cache)
  old <- unlist(base$manifest$meta[[1L]]$levels)
  old_colors <- stats::setNames(unlist(base$manifest$meta[[1L]]$colors), old)
  expect_gt(length(old), 2L)
  new <- rev(old)
  ordered <- asm_edit(
    base$recipe,
    meta.level_order = list(cell_type = as.list(new))
  )
  # only the assemble step and the package follow, not one step before them
  expect_identical(
    eng_plan_diff(
      eng_plan_with_cache(base$recipe, cache),
      eng_plan_with_cache(ordered, cache)
    ),
    c("d01/assemble", "package")
  )
  built <- asm_build(ordered, cache)
  col <- built$manifest$meta[[1L]]
  expect_identical(col$name, "cell_type")
  expect_identical(unlist(col$levels), new)
  # the colours stay with their levels; the counts follow
  expect_identical(
    stats::setNames(unlist(col$colors), new),
    old_colors[new]
  )
  expect_identical(
    unlist(col$counts),
    rev(unlist(base$manifest$meta[[1L]]$counts))
  )
  expect_true(validateCerebro(built$path, "full")$ok)
  # what the Viewer reads: the levels in that order, every cell with its own
  was <- cnx_open_dataset(base$path)$meta("cell_type")
  now <- cnx_open_dataset(built$path)$meta("cell_type")
  expect_identical(levels(now), new)
  expect_identical(as.character(now), as.character(was))
  # the statistics of the groups follow the levels
  expect_equal(
    unname(cnx_open_dataset(built$path)$group_stats("cell_type", "mean")),
    unname(cnx_open_dataset(base$path)$group_stats("cell_type", "mean")[,
      match(new, old)
    ]),
    tolerance = 1e-5
  )
  # a column that is not there, or an order that misses a level, stops the step
  bad <- asm_edit(
    base$recipe,
    meta.level_order = list(cell_type = as.list(new[-1L]))
  )
  expect_error(asm_build(bad, cache), "does not fit")
})
