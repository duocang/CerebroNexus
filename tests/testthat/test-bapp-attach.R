# B-14, B-16: what a data set brings and what the user attaches to it. The
# facts the page is told (`content`, `files`, `attached`), the files that are
# added, the mapping of marker tables, and the errors that stay on the page.

# A workspace with one data set that was read (its groups are in the recipe),
# no queue, and the facts the source brought as the test gives them.
attach_ws <- function(content = NULL, attached = NULL, env = parent.frame()) {
  dir <- withr::local_tempdir(.local_envir = env)
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(dir, "a.rds")))
  recipe <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "meta", "groups"),
    list("cluster")
  )
  facts <- list(d01 = list(content = content, attached = attached))
  list(
    ws = bapp_workspace(recipe, facts = facts),
    dir = dir
  )
}

attach_content <- function(...) {
  content <- list(
    trajectories = list(),
    immune = NULL,
    hla = NULL,
    trekker = NULL,
    tables = list(),
    levels = list(cluster = list("T", "B", "NK")),
    left_out = list()
  )
  given <- list(...)
  content[names(given)] <- given
  content
}

attach_action <- function(ws, action, ...) {
  bapp_ws_action(ws, bapp_test_action(action, ...), "page1")
}

write_csv <- function(dir, name, lines) {
  path <- file.path(dir, name)
  writeLines(lines, path)
  normalizePath(path, winslash = "/")
}

test_that("the head of a text table and of every sheet of a workbook is read", {
  dir <- withr::local_tempdir()
  csv <- write_csv(dir, "a.csv", c("gene,score", "x,1"))
  semi <- write_csv(dir, "b.txt", c("gene;score;p", "x;1,5;0.1"))
  tab <- write_csv(dir, "c.tsv", c("\"gene id\"\tscore", "x\t1"))
  look <- bapp_look_table(csv)
  expect_null(look$error)
  expect_identical(unlist(look$sheets[[1L]]$columns), c("gene", "score"))
  expect_null(look$sheets[[1L]]$name)
  expect_identical(
    unlist(bapp_look_table(semi)$sheets[[1L]]$columns),
    c("gene", "score", "p")
  )
  expect_identical(
    unlist(bapp_look_table(tab)$sheets[[1L]]$columns),
    c("gene id", "score")
  )
  skip_if_not_installed("writexl")
  skip_if_not_installed("readxl")
  book <- file.path(dir, "book.xlsx")
  writexl::write_xlsx(
    list(T = data.frame(gene = "x", fc = 1), B = data.frame(g = "y")),
    book
  )
  look <- bapp_look_table(book)
  expect_identical(vapply(look$sheets, function(s) s$name, ""), c("T", "B"))
  expect_identical(unlist(look$sheets[[1L]]$columns), c("gene", "fc"))
})

test_that("a table that cannot be read says why, and the page is told", {
  dir <- withr::local_tempdir()
  pdf <- write_csv(dir, "a.pdf", "x")
  expect_match(bapp_look_table(pdf)$error, "tables are CSV, TSV", fixed = TRUE)
  expect_match(
    bapp_look_table(file.path(dir, "gone.csv"))$error,
    "gone.csv: the file is not there",
    fixed = TRUE
  )
})

test_that("tables are attached through the recipe, one entry for each sheet", {
  skip_if_not_installed("writexl")
  skip_if_not_installed("readxl")
  x <- attach_ws()
  csv <- write_csv(x$dir, "scores.csv", c("id,score", "a,1"))
  book <- file.path(x$dir, "book.xlsx")
  writexl::write_xlsx(
    list(one = data.frame(a = 1), two = data.frame(b = 2)),
    book
  )
  done <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "tables",
    paths = list(csv, normalizePath(book, winslash = "/"))
  )
  expect_true(done$reply$ok)
  entries <- x$ws$recipe$datasets[[1L]]$attachments$tables
  expect_length(entries, 3L)
  expect_identical(
    vapply(entries, function(e) e$sheet %||% "", ""),
    c("", "one", "two")
  )
  expect_identical(entries[[1L]]$file$path, csv)
  expect_identical(entries[[1L]]$file$identity, eng_identity(csv))
  expect_equal(x$ws$version, 1L)
  # the heads are in the state, one look for each file
  state <- bapp_ws_state(x$ws)
  files <- state$datasets[[1L]]$files
  expect_length(files, 2L)
  expect_identical(
    vapply(files, function(f) f$path, ""),
    c(csv, entries[[2L]]$file$path)
  )
  # the same sheet twice is said, and nothing changes
  again <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "tables",
    paths = list(csv)
  )
  expect_false(again$reply$ok)
  expect_match(again$reply$error, "scores.csv is attached already")
  expect_equal(x$ws$version, 1L)
})

test_that("a file of another kind, or from outside the folders, is refused with a reason", {
  x <- attach_ws()
  pdf <- write_csv(x$dir, "a.pdf", "x")
  csv <- write_csv(x$dir, "ok.csv", c("a", "1"))
  withr::local_options(cerebro.builder.read_roots = x$dir)
  done <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "tables",
    paths = list(pdf, csv)
  )
  # one of two was added; the other is said
  expect_true(done$reply$ok)
  expect_match(done$reply$error, "a.pdf is not a tables file")
  expect_length(x$ws$recipe$datasets[[1L]]$attachments$tables, 1L)
  other <- withr::local_tempdir()
  far <- write_csv(other, "far.csv", c("a", "1"))
  done <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "tables",
    paths = list(far)
  )
  expect_false(done$reply$ok)
  expect_match(done$reply$error, "outside the folders the Builder may read")
  gone <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d09",
    kind = "tables",
    paths = list(csv)
  )
  expect_match(gone$reply$error, "no such data set")
})

test_that("an immune repertoire is added to the list and an HLA typing replaces the last", {
  x <- attach_ws()
  one <- file.path(x$dir, "ir.rds")
  saveRDS(list(), one)
  two <- file.path(x$dir, "ir2.rds")
  saveRDS(list(), two)
  hla <- write_csv(x$dir, "typing.csv", c("sample,allele", "s1,A*02:01"))
  hla2 <- write_csv(x$dir, "typing2.tsv", c("sample\tallele", "s1\tA*02:01"))
  for (p in c(one, two)) {
    attach_action(
      x$ws,
      "attach_paths",
      dataset = "d01",
      kind = "immune",
      paths = list(normalizePath(p, winslash = "/"))
    )
  }
  expect_length(x$ws$recipe$datasets[[1L]]$attachments$immune, 2L)
  attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "hla",
    paths = list(hla)
  )
  attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "hla",
    paths = list(hla2)
  )
  entries <- x$ws$recipe$datasets[[1L]]$attachments$hla
  expect_length(entries, 1L)
  expect_identical(entries[[1L]]$file$path, hla2)
  # an immune repertoire is an .rds
  bad <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "immune",
    paths = list(hla)
  )
  expect_match(bad$reply$error, "typing.csv is not a immune file")
})

test_that("a marker table is placed by its name, by a column, or refused", {
  skip_if_not_installed("writexl")
  skip_if_not_installed("readxl")
  x <- attach_ws(attach_content())
  t_cells <- write_csv(x$dir, "T-cells.csv", c("gene,fc", "a,1"))
  nk <- write_csv(x$dir, "nk.csv", c("gene,fc", "a,1"))
  both <- write_csv(
    x$dir,
    "all.csv",
    c("cluster,gene,fc", "T,a,1", "B,b,2", "NK,c,3")
  )
  strange <- write_csv(x$dir, "xyz.csv", c("gene,fc", "a,1"))
  # a name that holds a level is enough: "T-cells" has the key "tcells", which
  # holds "t" only once and the others not at all
  done <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(t_cells, nk)
  )
  expect_true(done$reply$ok)
  m <- x$ws$recipe$datasets[[1L]]$analyses$markers
  expect_identical(m$mode, "import")
  expect_identical(m$group, "cluster")
  expect_identical(m$method, "imported")
  expect_identical(
    vapply(m$sources, function(s) paste(s$mapping, s$level), ""),
    c("single T", "single NK")
  )
  # a column of levels
  attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(both)
  )
  m <- x$ws$recipe$datasets[[1L]]$analyses$markers
  expect_identical(m$sources[[3L]]$mapping, "multiple")
  expect_identical(m$sources[[3L]]$column, "cluster")
  # nothing places this one: it is refused, and says what to do
  no <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(strange)
  )
  expect_false(no$reply$ok)
  expect_match(no$reply$error, "cannot tell which cluster its rows are for")
  # asked for a level, it takes it
  yes <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(strange),
    level = "B"
  )
  expect_true(yes$reply$ok)
  m <- x$ws$recipe$datasets[[1L]]$analyses$markers
  expect_identical(m$sources[[4L]]$level, "B")
  # a level that is not one of the group's
  worse <- write_csv(x$dir, "w.csv", c("gene,fc", "a,1"))
  bad <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(worse),
    level = "Z"
  )
  expect_match(bad$reply$error, "\"Z\" is not a level of cluster")
})

test_that("each sheet of a workbook of marker tables is a source", {
  skip_if_not_installed("writexl")
  skip_if_not_installed("readxl")
  x <- attach_ws(attach_content())
  book <- file.path(x$dir, "markers.xlsx")
  writexl::write_xlsx(
    list(B = data.frame(gene = "a"), `NK cells` = data.frame(gene = "b")),
    book
  )
  done <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(normalizePath(book, winslash = "/"))
  )
  expect_true(done$reply$ok)
  m <- x$ws$recipe$datasets[[1L]]$analyses$markers
  expect_identical(
    vapply(m$sources, function(s) s$sheet, ""),
    c("B", "NK cells")
  )
  expect_identical(vapply(m$sources, function(s) s$level, ""), c("B", "NK"))
})

test_that("the marker import is judged by the problem list, with what was read of the tables", {
  x <- attach_ws(attach_content())
  a <- write_csv(x$dir, "T.csv", c("gene,fc", "a,1"))
  attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(a)
  )
  # B and NK have no rows: the note of the capability list (BI-K19) says which
  # (the problem list needs the staging's manifest to judge, so the test gives
  # one)
  manifest <- list(
    n_cells = 10,
    meta = list(list(
      name = "cluster",
      kind = "categorical",
      levels = list("T", "B", "NK"),
      counts = list(4, 3, 3)
    )),
    projections = list()
  )
  staged <- bapp_staged_with_files(x$ws, list(d01 = list(manifest = manifest)))
  expect_identical(
    names(staged$d01$files),
    a
  )
  expect_identical(unlist(staged$d01$files[[a]]$columns), c("gene", "fc"))
  issues <- eng_issues(x$ws$recipe, staged)
  expect_true("BI-K19" %in% issues$code)
  expect_match(issues$message[issues$code == "BI-K19"], "B, NK")
  # a multiple source knows the levels of its column
  all <- write_csv(x$dir, "all.csv", c("cluster,gene", "T,a", "B,b"))
  attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(all)
  )
  staged <- bapp_staged_with_files(x$ws, list(d01 = list(manifest = manifest)))
  expect_setequal(unlist(staged$d01$files[[all]]$levels), c("T", "B"))
})

test_that("a method that the data set has already is refused", {
  content <- attach_content(
    tables = list(list(kind = "marker_genes", key = "imported / cluster"))
  )
  x <- attach_ws(content)
  a <- write_csv(x$dir, "T.csv", c("gene,fc", "a,1"))
  no <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(a)
  )
  expect_match(no$reply$error, "marker genes of the method \"imported\"")
  ok <- attach_action(
    x$ws,
    "attach_paths",
    dataset = "d01",
    kind = "markers",
    paths = list(a),
    method = "mine"
  )
  expect_true(ok$reply$ok)
  expect_identical(x$ws$recipe$datasets[[1L]]$analyses$markers$method, "mine")
})

test_that("the state carries what the source brought and what the attachments came to", {
  content <- attach_content(
    trajectories = list(list(
      method = "monocle2",
      name = "main",
      supported = TRUE
    )),
    immune = list(samples = list("s1", "s2"), receptors = list("TCR")),
    hla = list(network = TRUE, typing = FALSE),
    trekker = list(nuclei = 12L),
    left_out = list("Trekker: no coordinates")
  )
  attached <- list(
    tables = list(list(
      name = "scores",
      file = "scores.csv",
      rows = 3L,
      columns = 2L
    )),
    markers = NULL,
    immune = NULL,
    hla = NULL,
    notes = list()
  )
  x <- attach_ws(content, attached)
  state <- bapp_ws_state(x$ws)
  d <- state$datasets[[1L]]
  expect_identical(d$content$trajectories[[1L]]$method, "monocle2")
  expect_identical(d$content$immune$samples, list("s1", "s2"))
  expect_identical(d$content$left_out, list("Trekker: no coordinates"))
  expect_identical(d$attached$tables[[1L]]$rows, 3L)
  expect_identical(d$files, list())
  # JSON keeps the lists as lists
  json <- jsonlite::toJSON(d, auto_unbox = TRUE, null = "null")
  expect_match(as.character(json), "\"samples\":[\"s1\",\"s2\"]", fixed = TRUE)
  expect_match(as.character(json), "\"files\":[]", fixed = TRUE)
})

test_that("what an ingest result holds is told as the facts of the content", {
  cells <- sprintf("c%d", 1:7)
  trb <- c(
    "CASSLGQAYEQYF",
    "CASSLGQAYEQYY",
    "CASSLGQGYEQYF",
    "CASSLGQAYEQYF",
    "CASRDRGNTEAFF",
    "CASRDRGNTEAFY",
    "CASSWWWWWWQYF"
  )
  repertoire <- list(
    s1 = data.frame(
      barcode = cells,
      CTgene = "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1",
      CTnt = NA_character_,
      CTaa = paste("CAVXXXX", trb, sep = "_"),
      CTstrict = NA_character_,
      stringsAsFactors = FALSE
    )
  )
  trajectories <- list(
    monocle2 = list(
      main = list(
        meta = data.frame(
          pseudotime = 1:7,
          state = factor(rep("1", 7)),
          DR_1 = seq_len(7),
          DR_2 = rev(seq_len(7)),
          row.names = cells
        ),
        edges = NULL
      )
    )
  )
  src <- new.env()
  src$cell_names <- function() cells
  src$meta <- function() {
    data.frame(
      cluster = factor(rep(c("T", "B"), length.out = 7)),
      row.names = cells
    )
  }
  src$embeddings <- function() list()
  src$spatial <- function(split_by = NULL, reductions = NULL) list()
  src$group_colors <- function() NULL
  src$tables <- function() list()
  src$trajectories <- function() trajectories
  src$immune <- function() list(unified = repertoire, tcr = NULL, bcr = NULL)
  src$hla <- function() list(typing = NULL, source_type = NULL)
  src$trekker <- function() NULL
  src$extra <- function() NULL
  dir <- withr::local_tempdir()
  eng_ingest(src, file.path(dir, "fragment"))
  facts <- bapp_content_facts(dir)
  expect_identical(facts$trajectories[[1L]]$method, "monocle2")
  expect_true(facts$trajectories[[1L]]$supported)
  expect_identical(facts$immune$samples, list("s1"))
  expect_null(facts$hla)
  expect_null(facts$trekker)
  expect_false(facts$gene_lists)
  expect_identical(facts$levels$cluster, list("B", "T"))
})

test_that("a data set that is not read has no content, and says null", {
  x <- attach_ws()
  d <- bapp_ws_state(x$ws)$datasets[[1L]]
  expect_null(d$content)
  expect_null(d$attached)
})

test_that("the dialog for a kind of file offers its extensions", {
  spec <- bapp_pick_spec(
    "attach_tables",
    system = "Linux",
    which = function(x) if (x == "zenity") "/usr/bin/zenity" else "",
    wsl = FALSE
  )
  expect_true("--multiple" %in% spec$args)
  expect_match(
    paste(spec$args, collapse = " "),
    "Choose table files",
    fixed = TRUE
  )
  script <- bapp_pick_powershell("attach_immune")
  expect_match(script, "Immune repertoires (*.rds)|*.rds", fixed = TRUE)
  expect_match(
    bapp_pick_powershell("dataset_files"),
    "Data sets (*.rds;*.qs2;*.h5ad;*.h5mu;*.zip)",
    fixed = TRUE
  )
})

test_that("files chosen in the dialog go to the data set the request named", {
  skip_if_not_installed("processx")
  x <- attach_ws()
  csv <- write_csv(x$dir, "pick.csv", c("a,b", "1,2"))
  withr::local_options(
    cerebro.builder.picker = function(kind) list(paths = csv)
  )
  log <- new.env()
  log$sent <- list()
  bapp_ws_listen(x$ws, function(type, message) {
    log$sent[[length(log$sent) + 1L]] <- list(type = type, message = message)
  })
  done <- attach_action(
    x$ws,
    "pick",
    kind = "attach_tables",
    dataset = "d01"
  )
  expect_true(done$reply$ok)
  # the dialog answers at once here: the timer's look hands it over
  bapp_ws_picks_tick(x$ws)
  entries <- x$ws$recipe$datasets[[1L]]$attachments$tables
  expect_length(entries, 1L)
  expect_identical(entries[[1L]]$file$path, csv)
})
