# The ingest fragment of seven cells in two groups, and the context of an
# attach step over it.
attach_ctx <- function(dataset, n = 7L, env = parent.frame()) {
  counts <- percent_counts(c("ACTB", "GAPDH", "MALAT1"), n_cells = n)
  groups <- list(g = factor(c("x", "y", "z", "x", "y", "z", "x")[seq_len(n)]))
  deps <- analysis_deps(counts, groups, env = env)
  analysis_ctx(
    list(ingest = deps$ingest),
    dataset,
    "attach",
    env = env
  )
}

file_ref <- function(path) {
  list(
    path = normalizePath(path, winslash = "/"),
    identity = eng_identity(path)
  )
}


# What the step wrote, assembled with the ingest fragment into a data set.
attach_result <- function(ctx, env = parent.frame()) {
  eng_run_attach(ctx)
  path <- fragment_dataset(
    list(
      file.path(ctx$deps$ingest, "fragment"),
      file.path(ctx$dir, "fragment")
    ),
    env = env
  )
  list(
    path = path,
    ds = cnx_open_dataset(path),
    manifest = cnx_read_json(file.path(path, "manifest.json")),
    info = cnx_read_json(file.path(ctx$dir, "analysis.json"))
  )
}

table_keys <- function(manifest) {
  vapply(
    manifest$tables,
    function(t) paste(c(t$kind, unlist(t$key)), collapse = "/"),
    ""
  )
}

test_that("tables of every format become extra tables with the names they should have", {
  skip_if_not_installed("writexl")
  skip_if_not_installed("readxl")
  dir <- withr::local_tempdir()
  csv <- file.path(dir, "scores.csv")
  writeLines(c("id,score,label", "007,1.5,a", "012,2.5,b"), csv)
  tsv <- file.path(dir, "scores.tsv")
  writeLines(c("id\tn", "a\t1", "b\t2"), tsv)
  semi <- file.path(dir, "euro.txt")
  writeLines(c("name;value", "u;1,5", "v;2,25"), semi)
  book <- file.path(dir, "book.xlsx")
  writexl::write_xlsx(
    list(
      first = data.frame(a = 1:2, b = c("p", "q")),
      second = data.frame(c = c(0.5, 0.25))
    ),
    book
  )
  ctx <- attach_ctx(list(
    attachments = list(
      tables = list(
        list(file = file_ref(csv)),
        list(file = file_ref(tsv), name = "Mine"),
        list(file = file_ref(semi)),
        list(file = file_ref(book), sheet = "second"),
        list(file = file_ref(book)),
        list(file = file_ref(csv), name = "Mine")
      )
    )
  ))
  x <- attach_result(ctx)
  expect_setequal(
    table_keys(x$manifest),
    c(
      "extra_table/scores",
      "extra_table/Mine",
      "extra_table/euro",
      "extra_table/book · second",
      "extra_table/book · first",
      "extra_table/Mine 2"
    )
  )
  scores <- x$ds$table("extra_table", list(name = "scores"))
  expect_identical(scores$id, c("007", "012"))
  expect_identical(scores$score, c(1.5, 2.5))
  expect_identical(scores$label, c("a", "b"))
  expect_identical(
    x$ds$table("extra_table", list(name = "euro"))$value,
    c(1.5, 2.25)
  )
  expect_identical(x$ds$table("extra_table", list(name = "Mine"))$n, c(1L, 2L))
  expect_equal(
    x$ds$table("extra_table", list(name = "book · first"))$a,
    1:2
  )
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("a table that cannot be read says which file and which line", {
  dir <- withr::local_tempdir()
  run <- function(path, ...) {
    eng_run_attach(attach_ctx(list(
      attachments = list(tables = list(list(file = file_ref(path), ...)))
    )))
  }
  open_quote <- file.path(dir, "open.csv")
  writeLines(c("a,b", "1,2", "3,\"four", "5,6"), open_quote)
  err <- expect_error(run(open_quote), class = "eng_bad_attachment")
  expect_match(conditionMessage(err), "open.csv", fixed = TRUE)
  expect_match(conditionMessage(err), "line 3", fixed = TRUE)
  expect_identical(err$line, 3L)

  ragged <- file.path(dir, "ragged.tsv")
  writeLines(c("a\tb\tc", "1\t2\t3", "4\t5", "6\t7\t8"), ragged)
  err <- expect_error(run(ragged), class = "eng_bad_attachment")
  expect_match(conditionMessage(err), "ragged.tsv: line 3", fixed = TRUE)

  other <- file.path(dir, "notes.docx")
  writeLines("x", other)
  expect_error(run(other), ".docx", class = "eng_bad_attachment")

  empty <- file.path(dir, "empty.csv")
  writeLines("a,b", empty)
  expect_error(run(empty), "any rows", class = "eng_bad_attachment")
})

test_that("a file that changed since the recipe saw it is not read", {
  dir <- withr::local_tempdir()
  csv <- file.path(dir, "t.csv")
  writeLines(c("a", "1"), csv)
  ref <- file_ref(csv)
  writeLines(c("a", "1", "2", "3"), csv)
  ctx <- attach_ctx(list(attachments = list(tables = list(list(file = ref)))))
  expect_error(eng_run_attach(ctx), "changed", class = "eng_source_changed")
  unlink(csv)
  expect_error(eng_run_attach(ctx), "not there", class = "eng_bad_attachment")
})

marker_files <- function(dir) {
  a <- file.path(dir, "x_markers.csv")
  writeLines(c("gene,p_val,avg_log2FC", "G1,0.001,1.5", "G2,0.01,1.1"), a)
  b <- file.path(dir, "y_markers.csv")
  writeLines(c("gene,p_val,avg_log2FC", "G3,0.002,2"), b)
  list(a = a, b = b)
}

test_that("imported marker tables are one table of the method, in the group's own order", {
  dir <- withr::local_tempdir()
  f <- marker_files(dir)
  both <- file.path(dir, "both.csv")
  writeLines(
    c("cluster,gene,p_val,avg_log2FC", "z,G4,0.003,3", "y,G5,0.004,1.2"),
    both
  )
  ctx <- attach_ctx(list(
    analyses = list(
      markers = list(
        mode = "import",
        method = "published",
        group = "g",
        sources = list(
          list(
            file = file_ref(f$a),
            sheet = NULL,
            mapping = "single",
            level = "x"
          ),
          list(
            file = file_ref(f$b),
            sheet = NULL,
            mapping = "single",
            level = "y"
          ),
          list(
            file = file_ref(both),
            sheet = NULL,
            mapping = "multiple",
            column = "cluster"
          )
        )
      )
    )
  ))
  x <- attach_result(ctx)
  expect_identical(table_keys(x$manifest), "marker_genes/published/g")
  table <- x$ds$table("marker_genes", list(method = "published", group = "g"))
  expect_identical(names(table), c("g", "gene", "p_val", "avg_log2FC"))
  expect_identical(
    as.character(table$g),
    c("x", "x", "y", "z", "y")
  )
  expect_identical(levels(table$g), c("x", "y", "z"))
  expect_identical(table$gene, c("G1", "G2", "G3", "G4", "G5"))
  expect_equal(table$avg_log2FC, c(1.5, 1.1, 2, 3, 1.2))
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("a level without rows is noted and a wrong import is refused", {
  dir <- withr::local_tempdir()
  f <- marker_files(dir)
  import <- function(sources, env = parent.frame()) {
    attach_ctx(
      list(
        analyses = list(
          markers = list(
            mode = "import",
            method = "m",
            group = "g",
            sources = sources
          )
        )
      ),
      env = env
    )
  }
  single <- function(path, level) {
    list(file = file_ref(path), sheet = NULL, mapping = "single", level = level)
  }
  x <- attach_result(import(list(single(f$a, "x"))))
  expect_match(unlist(x$info$left_out), "no imported marker rows for y, z")

  expect_error(
    eng_run_attach(import(list(single(f$a, "nope")))),
    "nope",
    class = "eng_bad_attachment"
  )
  expect_error(
    eng_run_attach(import(list(single(f$a, "x"), single(f$b, "x")))),
    "two files",
    class = "eng_bad_attachment"
  )
  other <- file.path(dir, "other.csv")
  writeLines(c("gene,score", "G1,1"), other)
  err <- expect_error(
    eng_run_attach(import(list(single(f$a, "x"), single(other, "y")))),
    class = "eng_bad_attachment"
  )
  expect_match(conditionMessage(err), "other.csv", fixed = TRUE)
  expect_match(conditionMessage(err), "columns differ", fixed = TRUE)
  ctx <- import(list(single(f$a, "x")))
  ctx$dataset$analyses$markers$group <- "nope"
  expect_error(eng_run_attach(ctx), "nope", class = "eng_bad_recipe")
})

test_that("a marker file over the row limit is refused", {
  dir <- withr::local_tempdir()
  f <- marker_files(dir)
  local_mocked_bindings(ENG_ATTACH_MAX_ROWS = 1)
  ctx <- attach_ctx(list(
    analyses = list(
      markers = list(
        mode = "import",
        method = "m",
        group = "g",
        sources = list(list(
          file = file_ref(f$a),
          sheet = NULL,
          mapping = "single",
          level = "x"
        ))
      )
    )
  ))
  expect_error(eng_run_attach(ctx), "rows", class = "eng_bad_attachment")
})

immune_cells <- function() sprintf("c%d", 1:7)

immune_repertoire <- function() {
  cells <- immune_cells()
  trb <- c(
    "CASSLGQAYEQYF",
    "CASSLGQAYEQYY",
    "CASSLGQGYEQYF",
    "CASSLGQAYEQYF",
    "CASRDRGNTEAFF",
    "CASRDRGNTEAFY",
    "CASSWWWWWWQYF"
  )
  list(
    s1 = data.frame(
      barcode = cells,
      CTgene = "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1",
      CTnt = NA_character_,
      CTaa = paste("CAVXXXX", trb, sep = "_"),
      CTstrict = NA_character_,
      stringsAsFactors = FALSE
    )
  )
}

test_that("an attached immune repertoire and HLA typing give the immune and HLA pages", {
  skip_if_not_installed("igraph")
  skip_if_not_installed("stringdist")
  dir <- withr::local_tempdir()
  rep_file <- file.path(dir, "ir.rds")
  saveRDS(immune_repertoire(), rep_file)
  hla_file <- file.path(dir, "hla.rds")
  saveRDS(list(s1 = c("HLA-A*02:01", "HLA-B*07:02")), hla_file)
  ctx <- attach_ctx(list(
    attachments = list(
      immune = list(list(file = file_ref(rep_file))),
      hla = list(list(file = file_ref(hla_file)))
    )
  ))
  x <- attach_result(ctx)
  expect_true(all(c("immune", "hla") %in% unlist(x$manifest$pages)))
  expect_true(x$manifest$hla$typing)
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("what the recipe declares of the receptors goes with an attached repertoire (FP-05)", {
  skip_if_not_installed("igraph")
  skip_if_not_installed("stringdist")
  dir <- withr::local_tempdir()
  rep_file <- file.path(dir, "ir.rds")
  saveRDS(immune_repertoire(), rep_file)
  hla_file <- file.path(dir, "hla.rds")
  saveRDS(list(s1 = c("HLA-A*02:01", "HLA-B*07:02")), hla_file)
  ctx <- attach_ctx(list(
    attachments = list(
      immune = list(list(file = file_ref(rep_file))),
      hla = list(list(file = file_ref(hla_file)))
    ),
    content = list(
      hla = list(
        receptor_key = "v_gene+cdr3",
        tcr_selection = "synthetic",
        observation_unit = "cell",
        lineage_column = "g"
      )
    )
  ))
  x <- attach_result(ctx)
  expect_identical(x$manifest$hla$receptor_key, "v_gene+cdr3")
  expect_identical(x$manifest$hla$tcr_selection, "synthetic")
  expect_identical(x$manifest$hla$lineage_column, "g")
  expect_true(x$manifest$hla$lineage_declared)
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("the grouping columns the recipe declares are the network's filters and colourings (FP-05)", {
  skip_if_not_installed("igraph")
  skip_if_not_installed("stringdist")
  dir <- withr::local_tempdir()
  rep_file <- file.path(dir, "ir.rds")
  saveRDS(immune_repertoire(), rep_file)
  hla_file <- file.path(dir, "hla.rds")
  saveRDS(list(s1 = c("HLA-A*02:01", "HLA-B*07:02")), hla_file)
  ctx <- attach_ctx(list(
    meta = list(groups = list("g")),
    attachments = list(
      immune = list(list(file = file_ref(rep_file))),
      hla = list(list(file = file_ref(hla_file)))
    )
  ))
  x <- attach_result(ctx)
  # the fragment has no groups of its own: they come from the recipe
  expect_true("g" %in% names(x$manifest$hla$filters))
  expect_true("g" %in% names(x$manifest$hla$color_levels))
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("an HLA typing alone is kept as a table, in any of its file forms", {
  dir <- withr::local_tempdir()
  csv <- file.path(dir, "typing.csv")
  writeLines(
    c("sample,allele", "s1,HLA-A*02:01", "s1,HLA-B*07:02"),
    csv
  )
  x <- attach_result(attach_ctx(list(
    attachments = list(hla = list(list(file = file_ref(csv))))
  )))
  expect_identical(table_keys(x$manifest), "hla_typing")
  typing <- x$ds$table("hla_typing", NULL)
  expect_true(all(c("sample", "allele") %in% names(typing)))
  expect_equal(nrow(typing), 2L)

  rds <- file.path(dir, "typing.rds")
  saveRDS(list(s1 = c("HLA-A*02:01", "HLA-B*07:02")), rds)
  y <- attach_result(attach_ctx(list(
    attachments = list(hla = list(list(file = file_ref(rds))))
  )))
  expect_equal(nrow(y$ds$table("hla_typing", NULL)), 2L)

  expect_error(
    eng_run_attach(attach_ctx(list(
      attachments = list(
        hla = list(list(file = file_ref(csv)), list(file = file_ref(rds)))
      )
    ))),
    "one HLA typing",
    class = "eng_bad_recipe"
  )
})

test_that("immune files must be repertoires, and samples must not repeat", {
  dir <- withr::local_tempdir()
  csv <- file.path(dir, "contigs.csv")
  writeLines("a,b", csv)
  expect_error(
    eng_run_attach(attach_ctx(list(
      attachments = list(immune = list(list(file = file_ref(csv))))
    ))),
    ".rds",
    class = "eng_bad_attachment"
  )
  bad <- file.path(dir, "bad.rds")
  saveRDS(list(s1 = data.frame(x = 1)), bad)
  err <- expect_error(
    eng_run_attach(attach_ctx(list(
      attachments = list(immune = list(list(file = file_ref(bad))))
    ))),
    class = "eng_bad_attachment"
  )
  expect_match(conditionMessage(err), "bad.rds", fixed = TRUE)
  one <- file.path(dir, "one.rds")
  two <- file.path(dir, "two.rds")
  saveRDS(immune_repertoire(), one)
  saveRDS(immune_repertoire(), two)
  expect_error(
    eng_run_attach(attach_ctx(list(
      attachments = list(
        immune = list(
          list(file = file_ref(one)),
          list(file = file_ref(two))
        )
      )
    ))),
    "s1",
    class = "eng_bad_attachment"
  )
})

test_that("PNG and TIFF are described, broken files are refused", {
  skip_if_not_installed("png")
  dir <- withr::local_tempdir()
  img <- file.path(dir, "slide.png")
  png::writePNG(array(0.5, c(12, 20, 3)), img)
  ctx <- attach_ctx(list(
    attachments = list(
      images = list(
        list(file = file_ref(img), name = "H&E"),
        list(file = file_ref(img))
      )
    )
  ))
  eng_run_attach(ctx)
  info <- cnx_read_json(file.path(ctx$dir, "analysis.json"))
  expect_identical(info$images[["H&E"]]$width, 20L)
  expect_identical(info$images[["H&E"]]$height, 12L)
  expect_identical(info$images[["slide.png"]]$format, "png")

  tiff <- file.path(dir, "slide.tif")
  write_test_tiff(tiff, levels = 2L)
  facts <- eng_attach_images(list(list(file = file_ref(tiff))))[["slide.tif"]]
  expect_equal(facts$width, 40)
  expect_equal(facts$height, 30)
  expect_equal(facts$bytes, file.size(tiff))
  writeLines("II*", tiff)
  expect_error(
    eng_run_attach(attach_ctx(list(
      attachments = list(images = list(list(file = file_ref(tiff))))
    ))),
    "slide.tif",
    class = "eng_bad_attachment"
  )
  fake <- file.path(dir, "fake.png")
  writeLines("not a picture", fake)
  err <- expect_error(
    eng_run_attach(attach_ctx(list(
      attachments = list(images = list(list(file = file_ref(fake))))
    ))),
    class = "eng_bad_attachment"
  )
  expect_match(conditionMessage(err), "fake.png", fixed = TRUE)
})
