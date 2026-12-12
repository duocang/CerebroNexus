# A stand-in for Enrichr in a second R process: it takes the genes that were
# posted and answers every export with a few terms whose p-values depend on
# the database and the genes. `mode = "html"` answers with a page instead of a
# table, as a proxy in the way would.
enrichr_stand_in <- function(mode = "table", env = parent.frame()) {
  skip_if_not_installed("httpuv")
  skip_if_not_installed("callr")
  skip_if_not_installed("httr")
  port <- httpuv::randomPort()
  proc <- callr::r_bg(
    function(port, mode) {
      state <- new.env()
      state$genes <- character()
      app <- list(
        call = function(req) {
          reply <- function(body, type = "text/plain") {
            list(
              status = 200L,
              headers = list("Content-Type" = type),
              body = body
            )
          }
          if (identical(req$PATH_INFO, "/Enrichr/enrich")) {
            raw <- req$rook.input$read()
            text <- rawToChar(raw)
            list_part <- sub(
              '(?s).*name="list"\r\n\r\n(.*?)\r\n--.*',
              "\\1",
              text,
              perl = TRUE
            )
            state$genes <- strsplit(list_part, "\n", fixed = TRUE)[[1L]]
            return(reply("{}", "application/json"))
          }
          if (identical(req$PATH_INFO, "/Enrichr/export")) {
            if (identical(mode, "html")) {
              return(reply("<html>busy</html>", "text/html"))
            }
            db <- sub(".*backgroundType=([^&]*).*", "\\1", req$QUERY_STRING)
            genes <- state$genes
            n <- min(5L, length(genes))
            weight <- (nchar(db) %% 5L) + 1L
            adj <- c(0.001, 0.02, 0.04, 0.2, 0.9)[seq_len(n)] * weight
            rows <- vapply(
              seq_len(n),
              function(i) {
                paste(
                  c(
                    paste0(db, " term ", genes[[i]]),
                    "3/100",
                    format(adj[[i]] / 2),
                    format(adj[[i]]),
                    "0.5",
                    "0.6",
                    "12.5",
                    "99.1",
                    paste(
                      genes[seq_len(min(3L, length(genes)))],
                      collapse = ";"
                    )
                  ),
                  collapse = "\t"
                )
              },
              ""
            )
            head <- paste(
              c(
                "Term",
                "Overlap",
                "P-value",
                "Adjusted P-value",
                "Old P-value",
                "Old adjusted P-value",
                "Odds Ratio",
                "Combined Score",
                "Genes"
              ),
              collapse = "\t"
            )
            return(reply(paste(c(head, rows), collapse = "\n")))
          }
          reply("ok")
        }
      )
      httpuv::runServer("127.0.0.1", port, app)
    },
    list(port = port, mode = mode),
    supervise = TRUE
  )
  withr::defer(proc$kill(), envir = env)
  url <- sprintf("http://127.0.0.1:%d/Enrichr", port)
  for (i in 1:50) {
    up <- tryCatch(
      {
        httr::GET(url, httr::timeout(2))
        TRUE
      },
      error = function(e) FALSE
    )
    if (up) {
      return(url)
    }
    Sys.sleep(0.2)
  }
  skip("the stand-in for Enrichr did not start")
}

# A fragment of marker tables for the groups `g` (three levels, one of them
# with a single gene) and `h` (no markers).
marker_fragment <- function(env = parent.frame()) {
  cells <- sprintf("c%02d", 1:12)
  dir <- withr::local_tempdir(.local_envir = env)
  w <- cnxWriter(file.path(dir, "fragment"), cells, fragment = TRUE)
  genes <- sprintf("GENE%02d", 1:20)
  g <- factor(
    c(rep("a", 8), rep("b", 6), rep("c", 1)),
    levels = c("a", "b", "c")
  )
  table <- data.frame(
    g = g,
    gene = genes[c(1:8, 9:14, 15)],
    p_val = 1e-5,
    avg_log2FC = 1.5,
    stringsAsFactors = FALSE
  )
  w$add_table(
    "marker_genes",
    list(method = "cerebro_seurat", group = "g"),
    table,
    group_by = "g"
  )
  w$add_table(
    "marker_genes",
    list(method = "cerebro_seurat", group = "h"),
    data.frame(h = factor(character()), gene = character()),
    status = "no_markers_found",
    group_by = "h"
  )
  w$finalize()
  list(dir = dir, table = table)
}

pathway_ctx <- function(dir, env = parent.frame()) {
  analysis_ctx(
    list("analysis:markers" = dir),
    list(analyses = list(markers = list(mode = "compute"), pathways = TRUE)),
    "analysis:pathways",
    env = env
  )
}

test_that("the pathways of each group level are what the old function makes of the same answers", {
  skip_if_not_installed("Seurat")
  url <- enrichr_stand_in()
  withr::local_options(cerebro.enrichr_url = url)
  m <- marker_fragment()
  ctx <- pathway_ctx(m$dir)
  eng_run_pathways(ctx)

  path <- fragment_dataset(list(file.path(ctx$dir, "fragment")))
  manifest <- cnx_read_json(file.path(path, "manifest.json"))
  keys <- vapply(
    manifest$tables,
    function(t) paste(t$kind, t$key$method, t$key$group, t$status),
    ""
  )
  expect_setequal(
    keys,
    c(
      "enriched_pathways cerebro_seurat_enrichr g ok",
      "enriched_pathways cerebro_seurat_enrichr h no_pathways_found"
    )
  )
  new <- cnx_open_dataset(path)$table(
    "enriched_pathways",
    list(method = "cerebro_seurat_enrichr", group = "g")
  )

  obj <- suppressWarnings(Seurat::CreateSeuratObject(
    matrix(1, 2, 2, dimnames = list(c("A", "B"), c("c1", "c2")))
  ))
  obj@misc$marker_genes <- list(cerebro_seurat = list(g = m$table))
  old <- suppressMessages(CerebroNexus::getEnrichedPathways(
    obj,
    marker_genes_input = "cerebro_seurat",
    URL_API = url
  ))@misc$enriched_pathways$cerebro_seurat_enrichr$g
  expect_gt(nrow(old), 5L)
  expect_identical(names(new), names(old))
  expect_identical(levels(new$g), levels(old$g))
  expect_identical(levels(new$db), levels(old$db))
  expect_identical(as.character(new$Term), as.character(old$Term))
  expect_identical(as.character(new$g), as.character(old$g))
  expect_identical(as.character(new$db), as.character(old$db))
  expect_equal(new$Adjusted.P.value, old$Adjusted.P.value)
  expect_true(all(new$Adjusted.P.value <= 0.05))
  expect_true(validateCerebro(path, "full")$ok)

  empty <- cnx_open_dataset(path)$table(
    "enriched_pathways",
    list(method = "cerebro_seurat_enrichr", group = "h")
  )
  expect_equal(nrow(empty), 0L)
})

test_that("an Enrichr that cannot be reached is an error that says so, quickly", {
  withr::local_options(cerebro.enrichr_url = "http://127.0.0.1:1/Enrichr")
  m <- marker_fragment()
  ctx <- pathway_ctx(m$dir)
  started <- Sys.time()
  err <- expect_error(
    eng_run_pathways(ctx),
    class = "eng_enrichr_unreachable"
  )
  expect_match(conditionMessage(err), "127.0.0.1:1", fixed = TRUE)
  expect_lt(as.numeric(difftime(Sys.time(), started, units = "secs")), 30)
})

test_that("an answer that is not a table is an error, not an empty result", {
  url <- enrichr_stand_in("html")
  withr::local_options(cerebro.enrichr_url = url)
  m <- marker_fragment()
  ctx <- pathway_ctx(m$dir)
  err <- expect_error(eng_run_pathways(ctx), class = "eng_enrichr_failed")
  expect_match(conditionMessage(err), url, fixed = TRUE)
})

test_that("a database keeps at most max_terms terms, ties included", {
  answer <- list(
    db1 = data.frame(
      Term = letters[1:6],
      Adjusted.P.value = c(0.001, 0.002, 0.002, 0.003, 0.2, 0.5)
    ),
    db2 = data.frame(Term = "z", Adjusted.P.value = 0.9)
  )
  got <- eng_enrichr_terms(
    answer,
    names(answer),
    list(adj_p_cutoff = 0.05, max_terms = 2L)
  )
  expect_identical(got$Term, c("a", "b", "c"))
  expect_identical(unique(got$db), "db1")
  expect_null(eng_enrichr_terms(
    answer["db2"],
    "db2",
    list(adj_p_cutoff = 0.05, max_terms = 2L)
  ))
})

test_that("pathways without marker genes to look up stop the step", {
  ctx <- analysis_ctx(
    list(),
    list(analyses = list(markers = list(mode = "compute"), pathways = TRUE)),
    "analysis:pathways"
  )
  expect_error(eng_run_pathways(ctx), "marker genes", class = "eng_bad_recipe")
})
