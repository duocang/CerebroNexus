# A recipe with every choice the Builder lets the user make (the feature lists
# builder-input.md and builder-output.md name them by recipe path).
recipe_full <- function() {
  ident <- list(
    bytes = 5368709120,
    mtime = "2026-11-02T08:11:09Z",
    file_id = "x1"
  )
  file <- function(path) list(path = path, identity = ident)
  list(
    recipe = 1L,
    name = "my project",
    datasets = list(
      list(
        id = "d01",
        name = "PBMC",
        source = list(
          kind = "file",
          path = "D:/data/pbmc.rds",
          format = "seurat_rds",
          identity = ident
        ),
        expression = list(assay = "RNA", layer = "data", nomenclature = "name"),
        organism = "hg",
        meta = list(
          exclude = list("junk"),
          rename = list(old = "new"),
          groups = list("seurat_clusters", "sample"),
          main_group = "seurat_clusters",
          palette = "distinct",
          colors = list(sample = list(a = "#AA0000", b = "#00BB00")),
          roles = list(
            nUMI = "nCount_RNA",
            nGene = "nFeature_RNA",
            sample = "sample",
            cell_cycle = list("Phase")
          )
        ),
        projections = list(
          exclude = list("pca"),
          default = "umap",
          linked = list("umap", "tsne")
        ),
        trajectories = list(
          exclude = list("monocle2/b"),
          default = "monocle2/a"
        ),
        spatial = list(
          sections = list("s1", "s2"),
          sample_column = "sample",
          roi_column = "seurat_clusters",
          images = list(
            list(
              section = "s1",
              label = "HE",
              file = file("D:/he.png"),
              range = list(mode = "units", per_pixel = 0.5),
              align = list(
                dx = 3.5,
                dy = -2.25,
                scale_x = 1.1,
                scale_y = 0.9,
                rotation = 5,
                flip_x = TRUE,
                flip_y = FALSE,
                opacity = 0.8
              ),
              region = "a"
            ),
            list(
              section = "s1",
              label = "fitted",
              file = file("D:/fit.jpg"),
              range = list(mode = "fit")
            ),
            list(
              section = "s2",
              label = "own",
              file = NULL,
              align = list(rotation = -90, flip_y = TRUE)
            )
          ),
          transform = list(
            s1 = list(rotation_degrees = 90, flip_x = TRUE, flip_y = FALSE)
          ),
          point = list(s1 = list(point_opacity = 0.5, point_size = 6)),
          roi = list(
            s1 = list(
              a = list(
                rotation_degrees = 15,
                point_opacity = 1,
                point_size = 3
              ),
              b = list(point_size = 8)
            )
          )
        ),
        content = list(
          exclude = list("trekker", "hla"),
          sources = list(
            immune_repertoire = "unified_misc",
            hla_tcr_motifs = "metadata"
          )
        ),
        analyses = list(
          percent_mt_ribo = TRUE,
          most_expressed = TRUE,
          markers = list(
            mode = "import",
            method = "published",
            group = "seurat_clusters",
            sources = list(
              list(
                file = file("D:/m1.csv"),
                sheet = NULL,
                mapping = "single",
                level = "0"
              ),
              list(
                file = file("D:/m2.xlsx"),
                sheet = "all",
                mapping = "multiple",
                column = "cluster"
              )
            )
          ),
          pathways = FALSE
        ),
        attachments = list(
          tables = list(list(
            file = file("D:/t.xlsx"),
            sheet = "S1",
            name = "Table 1"
          )),
          images = list(list(file = file("D:/p.png"), name = "photo")),
          immune = list(list(file = file("D:/tcr.csv"))),
          hla = list(list(file = file("D:/hla.csv")))
        ),
        appearance = list(
          point_size = 4,
          point_opacity = 0.9,
          variable_to_compare = "sample",
          display = list(
            group_labels = TRUE,
            label_size = 12,
            spatial_layout = "single"
          ),
          immune_tabs = list("Abundance", "Diversity")
        ),
        acknowledged = list(list(code = "BI-C07", fact = "organism=unknown"))
      ),
      list(
        id = "d02",
        name = "Allen",
        source = list(kind = "example", id = "visium_breast")
      )
    ),
    output = list(
      dir = "D:/out",
      name = "pbmc_viewer",
      kind = "app",
      initial_dataset = "d01",
      initial_page = "projection",
      welcome = NULL,
      host = "127.0.0.1",
      port = 8080L,
      upload_ui = TRUE,
      max_upload_mb = 100L,
      login = TRUE,
      login_timeout_minutes = 30L
    )
  )
}

test_that("a recipe with every choice is valid and keeps all of them", {
  r <- recipe_full()
  expect_identical(eng_recipe_check(r), character())
  canon <- eng_recipe_canon(r)
  expect_identical(eng_recipe_check(canon), character())
  expect_identical(canon$datasets[[1]]$meta$colors$sample$b, "#00BB00")
  expect_identical(canon$datasets[[1]]$spatial$images[[3]]$file, NULL)
  expect_true("file" %in% names(canon$datasets[[1]]$spatial$images[[3]]))
  # the numbers of a placement are kept as they are: no rounding, two scales
  align <- canon$datasets[[1]]$spatial$images[[1]]$align
  expect_identical(align$dx, 3.5)
  expect_identical(align$dy, -2.25)
  expect_identical(c(align$scale_x, align$scale_y), c(1.1, 0.9))
  expect_true("welcome" %in% names(canon$output))
})

test_that("a recipe is the same bytes however its keys were ordered", {
  r <- recipe_full()
  scrambled <- r
  scrambled$datasets[[1]] <- rev(scrambled$datasets[[1]])
  scrambled$datasets[[1]]$meta <- rev(scrambled$datasets[[1]]$meta)
  scrambled$output <- rev(scrambled$output)
  scrambled <- rev(scrambled)
  a <- withr::local_tempfile(fileext = ".json")
  b <- withr::local_tempfile(fileext = ".json")
  eng_recipe_write(r, a)
  eng_recipe_write(scrambled, b)
  expect_identical(unname(tools::md5sum(a)), unname(tools::md5sum(b)))
  bytes <- readBin(a, "raw", file.size(a))
  expect_false(as.raw(13L) %in% bytes)
  expect_identical(bytes[[length(bytes)]], as.raw(10L))
  # keys come in the order of the schema
  expect_match(readLines(a)[[2]], "\"recipe\"")
  # no half-written file is left behind
  expect_identical(list.files(dirname(a), pattern = "tmp-"), character())
})

test_that("a recipe survives writing and reading", {
  r <- eng_recipe_canon(recipe_full())
  path <- withr::local_tempfile(fileext = ".json")
  eng_recipe_write(r, path)
  back <- eng_recipe_read(path)
  expect_equal(back, r)
  again <- withr::local_tempfile(fileext = ".json")
  eng_recipe_write(back, again)
  expect_identical(unname(tools::md5sum(again)), unname(tools::md5sum(path)))
})

test_that("a recipe of another version or a broken one is refused", {
  r <- recipe_full()
  r$recipe <- 2L
  txt <- jsonlite::toJSON(r, auto_unbox = TRUE, null = "null")
  expect_error(eng_recipe_read(as.character(txt)), class = "eng_recipe_version")
  expect_error(
    eng_recipe_read("{\"datasets\": []}"),
    class = "eng_recipe_version"
  )
  expect_error(eng_recipe_read("{not json"), class = "eng_bad_recipe")
  r2 <- recipe_full()
  r2$datasets[[1]]$meta$password <- "x"
  expect_error(
    eng_recipe_read(as.character(jsonlite::toJSON(r2, auto_unbox = TRUE))),
    class = "eng_bad_recipe"
  )
})

test_that("the schema holds no password and nothing read from a source", {
  keys <- function(x) {
    if (!is.list(x)) {
      return(character())
    }
    here <- if (!is.null(x$properties)) names(x$properties) else character()
    c(here, unlist(lapply(x, keys), use.names = FALSE))
  }
  all_keys <- unique(keys(eng_recipe_schema()))
  expect_gt(length(all_keys), 80L)
  # `key$` is there to keep access keys and API keys out of the recipe.
  # `receptor_key` is not one: it says whether a TCR receptor is told apart by
  # its CDR3 alone or by V gene plus CDR3 (enum "cdr3" | "v_gene+cdr3"). It is
  # the same name as the `add_hla()` argument and the manifest's `hla` entry, so
  # renaming it in the recipe alone would split one concept over two names. Only
  # this exact key is exempt; any other key ending in "key" still fails.
  all_keys <- setdiff(all_keys, "receptor_key")
  forbidden <- "pass|secret|token|credential|key$|n_cells|n_genes|cell_names|barcode|levels|n_features"
  expect_identical(
    grep(forbidden, all_keys, value = TRUE, ignore.case = TRUE),
    character()
  )
})

test_that("recipes name no password even when a map key looks like one", {
  # the schema is closed everywhere except maps keyed by user names
  r <- recipe_full()
  r$output$login_password <- "x"
  expect_true(length(eng_recipe_check(r)) > 0L)
})

test_that("every configuration item of the feature lists has a place", {
  docs <- c("builder-input.md", "builder-output.md")
  paths <- file.path(
    testthat::test_path("..", "..", "docs", "rebuild", "features"),
    docs
  )
  skip_if_not(all(file.exists(paths)), "the docs are not part of the package")
  text <- unlist(lapply(paths, readLines, encoding = "UTF-8", warn = FALSE))
  tokens <- unique(unlist(regmatches(
    text,
    gregexpr("`(d|output)\\.[A-Za-z_]+(\\.[A-Za-z_]+)*", text)
  )))
  tokens <- sub("^`", "", tokens)
  expect_gt(length(tokens), 40L)

  schema <- eng_recipe_schema()
  resolve <- function(s) {
    while (!is.null(s[["$ref"]])) {
      s <- schema[["$defs"]][[sub("^#/\\$defs/", "", s[["$ref"]])]]
    }
    s
  }
  step <- function(s, key) {
    s <- resolve(s)
    if (!is.null(s$oneOf)) {
      for (b in s$oneOf) {
        r <- step(b, key)
        if (!is.null(r)) {
          return(r)
        }
      }
      return(NULL)
    }
    if (identical(s$type, "array") && !is.null(s$items)) {
      return(step(s$items, key))
    }
    if (!is.null(s$properties) && !is.null(s$properties[[key]])) {
      return(s$properties[[key]])
    }
    if (is.list(s$additionalProperties)) {
      return(s$additionalProperties)
    }
    NULL
  }
  found <- function(token) {
    parts <- strsplit(token, ".", fixed = TRUE)[[1]]
    s <- if (identical(parts[[1]], "d")) {
      schema[["$defs"]][["dataset"]]
    } else {
      schema$properties$output
    }
    for (key in parts[-1]) {
      s <- step(s, key)
      if (is.null(s)) {
        return(FALSE)
      }
    }
    TRUE
  }
  missing <- tokens[!vapply(tokens, found, NA)]
  # Paths the feature lists wrote down before the spec settled them (6.5.1);
  # each is replaced by the path on the right.
  superseded <- c(
    d.meta.cell_cycle = "d.meta.roles.cell_cycle",
    d.projections.initial = "d.projections.linked",
    d.content.dispositions = "d.content.exclude and d.content.sources",
    d.content.hla = "d.content.exclude",
    d.content.trekker = "d.content.exclude",
    d.content.spatial = "d.content.exclude",
    d.content.sources.hla_tcr_motifs = "d.content.sources.hla_tcr_motifs",
    d.appearance.percentage_cells = "cancelled: no sampling (spec 6.5.1)",
    d.spatial.percentage_cells = "cancelled: no sampling (spec 6.5.1)",
    d.appearance.display.spatial_layout = "d.appearance.display",
    output.display_mode = "cancelled (spec 6.5.1)"
  )
  expect_identical(setdiff(missing, names(superseded)), character())
})

test_that("editing returns a new recipe and leaves the old one alone", {
  r <- eng_recipe_canon(recipe_full())
  before <- r
  new <- eng_recipe_edit(
    r,
    c("datasets", "d01", "meta", "main_group"),
    "sample"
  )
  expect_identical(r, before)
  expect_identical(new$datasets[[1]]$meta$main_group, "sample")
  expect_identical(new$datasets[[2]], r$datasets[[2]])

  # a map key, an array replaced whole, a top-level key
  new <- eng_recipe_edit(
    r,
    c("datasets", "d01", "meta", "colors", "sample", "a"),
    "#112233"
  )
  expect_identical(new$datasets[[1]]$meta$colors$sample$a, "#112233")
  expect_identical(new$datasets[[1]]$meta$colors$sample$b, "#00BB00")
  new <- eng_recipe_edit(
    r,
    c("datasets", "d01", "projections", "exclude"),
    c("pca", "tsne")
  )
  expect_identical(new$datasets[[1]]$projections$exclude, list("pca", "tsne"))
  new <- eng_recipe_edit(r, "name", "other")
  expect_identical(new$name, "other")
  new <- eng_recipe_edit(r, c("output", "port"), 9000L)
  expect_identical(new$output$port, 9000L)
})

test_that("removing a choice brings the default back and drops empty objects", {
  r <- eng_recipe_edit(
    eng_recipe_canon(eng_recipe_single(list(kind = "example", id = "x"))),
    c("datasets", "d01", "meta", "main_group"),
    "a"
  )
  expect_identical(names(r$datasets[[1]]), c("id", "name", "source", "meta"))
  gone <- eng_recipe_edit(r, c("datasets", "d01", "meta", "main_group"), NULL)
  expect_identical(names(gone$datasets[[1]]), c("id", "name", "source"))
  # the output section stays, it is required
  expect_identical(gone$output, structure(list(), names = character()))
})

test_that("data sets are added, replaced and removed by id", {
  r <- eng_recipe_canon(recipe_full())
  added <- eng_recipe_edit(
    r,
    c("datasets", "d03"),
    list(id = "d03", name = "Third", source = list(kind = "example", id = "y"))
  )
  expect_identical(
    vapply(added$datasets, function(d) d$id, ""),
    c("d01", "d02", "d03")
  )
  removed <- eng_recipe_edit(added, c("datasets", "d01"), NULL)
  expect_identical(
    vapply(removed$datasets, function(d) d$id, ""),
    c("d02", "d03")
  )
  expect_identical(
    eng_recipe_edit(r, c("datasets", "d09"), NULL)$datasets,
    r$datasets
  )
})

test_that("an edit that makes the recipe invalid is refused", {
  r <- eng_recipe_canon(recipe_full())
  expect_error(
    eng_recipe_edit(r, c("datasets", "d01", "appearance", "point_size"), 99),
    class = "eng_bad_recipe"
  )
  expect_error(
    eng_recipe_edit(
      r,
      c("datasets", "d01", "meta", "colors", "sample", "a"),
      "red"
    ),
    class = "eng_bad_recipe"
  )
  expect_error(
    eng_recipe_edit(r, c("datasets", "nope", "name"), "x"),
    class = "eng_bad_edit"
  )
  expect_error(eng_recipe_edit(r, character(), 1), class = "eng_bad_edit")
  expect_error(eng_recipe_edit(r, "datasets", list()), class = "eng_bad_edit")
})

test_that("rules between fields are checked", {
  r <- eng_recipe_canon(recipe_full())
  dup_id <- r
  dup_id$datasets[[2]]$id <- "d01"
  expect_match(eng_recipe_check(dup_id), "id d01 is used twice")
  dup_name <- r
  dup_name$datasets[[2]]$name <- "  pbmc "
  expect_match(eng_recipe_check(dup_name), "used twice")
  stray <- r
  stray$output$initial_dataset <- "d07"
  expect_match(eng_recipe_check(stray), "initial_dataset")
})

test_that("a recipe for one data set takes its name from the file", {
  ident <- list(bytes = 10, mtime = "2026-01-01T00:00:00Z", file_id = NULL)
  r <- eng_recipe_single(
    list(
      kind = "file",
      path = "D:/x/pbmc_3k.h5ad",
      format = "h5ad",
      identity = ident
    )
  )
  expect_identical(r$datasets[[1]]$name, "pbmc_3k")
  expect_identical(r$datasets[[1]]$id, "d01")
  expect_identical(eng_recipe_check(r), character())
  e <- eng_recipe_empty()
  expect_identical(e$datasets, list())
  expect_identical(eng_recipe_check(e), character())
  expect_match(eng_recipe_json(e), "\"datasets\": \\[\\]")
  expect_match(eng_recipe_json(e), "\"output\": \\{\\}")
})

# -- the spatial keys (spec 4.8.2 and 6.5.1, B-13a) ---------------------------

# The schema's keys for one data set's spatial choices, by the path the spec
# gives them. B-13b to B-13l build on these names.
spatial_defs <- function() eng_recipe_schema()[["$defs"]]

test_that("the spatial keys are the ones spec 6.5.1 names, and no others", {
  d <- spatial_defs()
  expect_identical(
    names(d$spatial$properties),
    c(
      "split_by",
      "reductions",
      "sections",
      "sample_column",
      "roi_column",
      "images",
      "coordinate_scale",
      "transform",
      "point",
      "roi"
    )
  )
  expect_identical(
    names(d$spatial_image$properties),
    c(
      "section", "label", "file", "range", "align", "region",
      "url", "link", "channels", "registration"
    )
  )
  expect_identical(
    names(d$image_align$properties),
    c(
      "dx",
      "dy",
      "scale_x",
      "scale_y",
      "rotation",
      "flip_x",
      "flip_y",
      "opacity"
    )
  )
  expect_identical(
    names(d$section_view$properties),
    c("rotation_degrees", "flip_x", "flip_y")
  )
  expect_identical(
    names(d$point_look$properties),
    c("point_size", "point_opacity")
  )
  expect_identical(
    names(d$roi_look$properties),
    c("rotation_degrees", "point_size", "point_opacity")
  )
  modes <- vapply(
    d$image_range$oneOf,
    function(b) b$properties$mode$const,
    ""
  )
  expect_identical(modes, c("pixels", "units", "cell_box", "fit"))
})

test_that("spatial choices are written, edited and removed one key at a time", {
  r <- eng_recipe_canon(recipe_full())
  at <- c("datasets", "d01", "spatial")
  # a picture's placement is replaced whole and may be any real number
  new <- eng_recipe_edit(
    r,
    c(at, "images"),
    list(list(
      section = "s1",
      label = "HE",
      file = r$datasets[[1]]$spatial$images[[1]]$file,
      align = list(dx = 0.125, scale_x = 2)
    ))
  )
  expect_identical(
    new$datasets[[1]]$spatial$images[[1]]$align,
    list(dx = 0.125, scale_x = 2)
  )
  # a section's look and a ROI's look are maps keyed by names
  new <- eng_recipe_edit(r, c(at, "point", "s2"), list(point_size = 12))
  expect_identical(new$datasets[[1]]$spatial$point$s2$point_size, 12)
  expect_identical(new$datasets[[1]]$spatial$point$s1$point_size, 6)
  new <- eng_recipe_edit(
    r,
    c(at, "roi", "s1", "c"),
    list(rotation_degrees = -30)
  )
  expect_identical(new$datasets[[1]]$spatial$roi$s1$c$rotation_degrees, -30)
  expect_identical(new$datasets[[1]]$spatial$roi$s1$a$point_size, 3)
  # the two columns, and taking one away brings the default back
  new <- eng_recipe_edit(r, c(at, "roi_column"), "fov")
  expect_identical(new$datasets[[1]]$spatial$roi_column, "fov")
  gone <- eng_recipe_edit(new, c(at, "roi_column"), NULL)
  expect_false("roi_column" %in% names(gone$datasets[[1]]$spatial))
  # Reset: no placement at all
  none <- eng_recipe_edit(
    r,
    c(at, "images"),
    list(list(section = "s1", label = "HE"))
  )
  expect_identical(
    names(none$datasets[[1]]$spatial$images[[1]]),
    c("section", "label")
  )
})

test_that("a spatial choice the schema does not allow is refused", {
  r <- eng_recipe_canon(recipe_full())
  at <- c("datasets", "d01", "spatial")
  img <- function(...) {
    list(list(section = "s1", label = "HE", ...))
  }
  refused <- function(path, value) {
    expect_error(eng_recipe_edit(r, path, value), class = "eng_bad_recipe")
  }
  # a scale of nothing or less, an opacity outside 0 to 1
  refused(c(at, "images"), img(align = list(scale_x = 0)))
  refused(c(at, "images"), img(align = list(scale_y = -1)))
  refused(c(at, "images"), img(align = list(opacity = 1.5)))
  refused(c(at, "images"), img(align = list(dx = "3")))
  refused(c(at, "images"), img(align = list(flip_x = "yes")))
  # the keys of the first draft of the schema are gone
  refused(c(at, "images"), img(align = list(scale = 1.2)))
  refused(c(at, "images"), img(align = list(image_opacity = 0.8)))
  refused(c(at, "images"), img(align = list(point_size = 4)))
  refused(c(at, "images"), img(align = list(point_opacity = 0.85)))
  refused(c(at, "transform", "s1"), list(scale = 2))
  refused(c(at, "roi", "s1", "a"), list(rect = list(0, 0, 10, 10)))
  # a range is one of four, `per_pixel` goes with `units` only
  refused(c(at, "images"), img(range = list(mode = "stretch")))
  refused(c(at, "images"), img(range = list(mode = "units")))
  refused(c(at, "images"), img(range = list(mode = "units", per_pixel = 0)))
  refused(c(at, "images"), img(range = list(mode = "fit", per_pixel = 1)))
  refused(c(at, "images"), img(range = list(mode = "pixels", per_pixel = 1)))
  # a picture needs its section and its name
  refused(c(at, "images"), list(list(label = "HE")))
  refused(c(at, "images"), list(list(section = "s1")))
  refused(c(at, "images"), img(region = ""))
  refused(c(at, "images"), img(opacity = 0.5))
  # the looks of points: the ranges of the Viewer's own controls
  refused(c(at, "point", "s1"), list(point_size = 21))
  refused(c(at, "point", "s1"), list(point_size = 0.5))
  refused(c(at, "point", "s1"), list(point_opacity = -0.05))
  refused(c(at, "point", "s1"), list(point_opacity = 1.1))
  refused(c(at, "roi", "s1", "a"), list(point_size = 25))
  refused(c(at, "roi", "s1", "a"), list(flip_x = TRUE))
  refused(c(at, "transform", "s1"), list(rotation_degrees = "90"))
  refused(c(at, "transform", "s1"), list(point_size = 4))
  # a column is a name
  refused(c(at, "sample_column"), "")
  refused(c(at, "roi_column"), 3)
  # no key of the spatial choices is made up on the way
  refused(c(at, "names"), list(s1 = "A"))
  # the first draft's ROI: a list of rectangles per section. `eng_recipe_edit()`
  # cannot show this one (the canonical form turns an array where a map is
  # wanted into an empty map), so the check is asked directly.
  old_roi <- r
  old_roi$datasets[[1]]$spatial$roi <- list(
    s1 = list(list(rect = list(0, 0, 10, 10), rotation_degrees = 15))
  )
  expect_match(eng_recipe_check(old_roi), "should be object", all = FALSE)
})

test_that("a spatial recipe is valid as the spec's examples write it", {
  r <- eng_recipe_canon(recipe_full())
  for (range in list(
    list(mode = "pixels"),
    list(mode = "units", per_pixel = 0.65),
    list(mode = "cell_box"),
    list(mode = "fit")
  )) {
    new <- eng_recipe_edit(
      r,
      c("datasets", "d01", "spatial", "images"),
      list(list(
        section = "s1",
        label = "HE",
        file = r$datasets[[1]]$spatial$images[[1]]$file,
        range = range
      ))
    )
    expect_identical(eng_recipe_check(new), character())
  }
  # rotation is any real number; the Builder's slider stops at 180
  new <- eng_recipe_edit(
    r,
    c("datasets", "d01", "spatial", "transform"),
    list(s1 = list(rotation_degrees = 450.5))
  )
  expect_identical(eng_recipe_check(new), character())
})

# The placement of spec 4.8.2 for the numeric examples written there: the
# reference B-13b turns into `eng_spatial_affine()` and its vectors. It lives
# here so that the examples of the spec cannot drift from the formula.
spec_placement <- function(range, w, h, box, per_pixel = NULL, align = list()) {
  W <- box[[2]] - box[[1]]
  H <- box[[4]] - box[[3]]
  m0 <- switch(
    range,
    pixels = c(1, 0, 0, 1, 0, 0),
    units = c(per_pixel, 0, 0, per_pixel, 0, 0),
    cell_box = c(W / w, 0, 0, H / h, box[[1]], box[[3]]),
    fit = {
      s <- min(W / w, H / h)
      c(
        s,
        0,
        0,
        s,
        (box[[1]] + box[[2]]) / 2 - s * w / 2,
        (box[[3]] + box[[4]]) / 2 - s * h / 2
      )
    }
  )
  g <- function(key, default) align[[key]] %||% default
  mid <- c(
    m0[[1]] * w / 2 + m0[[3]] * h / 2 + m0[[5]],
    m0[[2]] * w / 2 + m0[[4]] * h / 2 + m0[[6]]
  )
  # The recipe turns counter-clockwise and moves up for positive values; the
  # formula below is the one of the Viewer's `imageMatrix` (y down, clockwise,
  # `dy` down), so the two signs are flipped here (the "sign conversion" of
  # spec 4.8.2).
  t <- -g("rotation", 0) * pi / 180
  sx <- g("scale_x", 1) * if (isTRUE(align$flip_x)) -1 else 1
  sy <- g("scale_y", 1) * if (isTRUE(align$flip_y)) -1 else 1
  ra <- cos(t) * sx
  rb <- sin(t) * sx
  rc <- -sin(t) * sy
  rd <- cos(t) * sy
  c(
    ra * m0[[1]] + rc * m0[[2]],
    rb * m0[[1]] + rd * m0[[2]],
    ra * m0[[3]] + rc * m0[[4]],
    rb * m0[[3]] + rd * m0[[4]],
    ra *
      (m0[[5]] - mid[[1]]) +
      rc * (m0[[6]] - mid[[2]]) +
      mid[[1]] +
      g("dx", 0),
    rb *
      (m0[[5]] - mid[[1]]) +
      rd * (m0[[6]] - mid[[2]]) +
      mid[[2]] -
      g("dy", 0)
  )
}

test_that("the numeric examples of spec 4.8.2 follow from its formula", {
  box <- c(0, 1000, 0, 600)
  at <- function(range, ...) spec_placement(range, 400, 200, box, ...)
  expect_equal(at("pixels"), c(1, 0, 0, 1, 0, 0))
  expect_equal(at("units", per_pixel = 0.5), c(0.5, 0, 0, 0.5, 0, 0))
  expect_equal(at("cell_box"), c(2.5, 0, 0, 3, 0, 0))
  expect_equal(at("fit"), c(2.5, 0, 0, 2.5, 0, 50))
  expect_equal(
    at("fit", align = list(rotation = 90, dx = 10, dy = 5)),
    c(0, -2.5, 2.5, 0, 260, 795)
  )
  expect_equal(
    at("fit", align = list(flip_x = TRUE)),
    c(-2.5, 0, 0, 2.5, 1000, 50)
  )
  expect_equal(
    at("fit", align = list(scale_x = 2)),
    c(5, 0, 0, 2.5, -500, 50)
  )
  expect_equal(
    round(at("fit", align = list(rotation = 30)), 6),
    c(2.165064, -1.25, 1.25, 2.165064, -58.012702, 333.493649)
  )
  expect_equal(
    round(at("fit", align = list(rotation = -30)), 6),
    c(2.165064, 1.25, -1.25, 2.165064, 191.987298, -166.506351)
  )
  expect_equal(at("fit", align = list(dy = 5)), c(2.5, 0, 0, 2.5, 0, 45))
  # the centre pixel lands on the middle of the picture plus the shift
  m <- at("fit", align = list(rotation = 90, dx = 10, dy = 5))
  px <- function(u, v) {
    c(m[[1]] * u + m[[3]] * v + m[[5]], m[[2]] * u + m[[4]] * v + m[[6]])
  }
  expect_equal(px(200, 100), c(510, 295))
  expect_equal(px(0, 0), c(260, 795))
  # a positive rotation turns the right edge of the picture up on the screen
  # (smaller y), a positive `dy` moves the picture up, a positive `dx` right
  expect_equal(px(400, 100), c(510, -205))
})

test_that("a picture placement edit addresses one existing image by zero-based index", {
  r <- eng_recipe_canon(recipe_full())
  path <- c("datasets", r$datasets[[1]]$id, "spatial", "images", "0", "align")
  next_r <- eng_recipe_edit(r, path, list(dx = 17))
  expect_identical(next_r$datasets[[1]]$spatial$images[[1]]$align, list(dx = 17))
  expect_identical(next_r$datasets[[1]]$spatial$images[-1], r$datasets[[1]]$spatial$images[-1])
  reset <- eng_recipe_edit(next_r, path, NULL)
  expect_false("align" %in% names(reset$datasets[[1]]$spatial$images[[1]]))
  for (bad in c("-1", "3", "0.5", "00", "x")) {
    path[[5]] <- bad
    expect_error(eng_recipe_edit(r, path, list(dx = 2)), class = "eng_bad_edit")
  }
})

test_that("clearing the final host leaves an empty output object", {
  path <- c("output", "remote_image_hosts")
  recipe <- eng_recipe_edit(eng_recipe_empty(), path, list("example.invalid"))
  cleared <- eng_recipe_edit(recipe, path, NULL)
  expect_identical(eng_recipe_json(cleared), eng_recipe_json(eng_recipe_empty()))
})
