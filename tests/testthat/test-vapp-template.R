# The page template (V-04): decoding what the browser sends, and the three
# shared inputs, over the samples both sides read (tests/protocol-samples).

samples <- function() {
  jsonlite::read_json(
    testthat::test_path("..", "protocol-samples", "messages.json"),
    simplifyVector = FALSE
  )
}

test_that("a selection sent as rows is decoded to 1-based row numbers", {
  x <- samples()$cnx_view$selection
  expect_equal(x$enc, "rows")
  sel <- vapp_selection_decode(x)
  expect_equal(sel$n, 100L)
  expect_equal(sel$rows, c(4L, 6L, 78L))
  expect_equal(sel$count, 3L)
  expect_equal(sel$hash, x$hash)
})

test_that("a selection sent as a bitmap is decoded to the same kind of rows", {
  x <- samples()$selection_bits
  expect_equal(x$enc, "bits")
  sel <- vapp_selection_decode(x)
  expect_equal(sel$rows, c(1L, 2L, 3L, 4L, 65L, 100L))
  expect_equal(sel$count, 6L)
})

test_that("both encodings of one selection give one answer", {
  # built here the way the browser builds them
  rows0 <- c(0L, 7L, 8L, 31L, 32L, 99L)
  n <- 100L
  rows <- list(
    n = n,
    enc = "rows",
    hash = "h",
    data = openssl::base64_encode(writeBin(
      rows0,
      raw(),
      size = 4L,
      endian = "little"
    ))
  )
  bits <- logical(n)
  bits[rows0 + 1L] <- TRUE
  bytes <- packBits(c(bits, rep(FALSE, 4L)), "raw")
  expect_length(bytes, 13L)
  bitmap <- list(
    n = n,
    enc = "bits",
    hash = "h",
    data = openssl::base64_encode(bytes)
  )
  expect_equal(vapp_selection_decode(rows)$rows, rows0 + 1L)
  expect_equal(vapp_selection_decode(bitmap)$rows, rows0 + 1L)
  # an empty selection and a full one
  none <- list(n = 10L, enc = "rows", hash = "h", data = "")
  expect_equal(vapp_selection_decode(none)$count, 0L)
  all <- list(
    n = 10L,
    enc = "bits",
    hash = "h",
    data = openssl::base64_encode(as.raw(c(255, 3)))
  )
  expect_equal(vapp_selection_decode(all)$rows, 1:10)
  expect_null(vapp_selection_decode(NULL))
})

test_that("a selection that does not hold together is refused", {
  good <- samples()$cnx_view$selection
  refused <- function(x) {
    expect_error(vapp_selection_decode(x), class = "vapp_bad_selection")
  }
  refused(modifyList(good, list(n = 4)))
  refused(modifyList(good, list(enc = "other")))
  refused(modifyList(good, list(data = "!!")))
  refused(modifyList(good, list(data = openssl::base64_encode(as.raw(1:3)))))
  # rows not ascending
  down <- writeBin(c(5L, 2L), raw(), size = 4L, endian = "little")
  refused(modifyList(good, list(data = openssl::base64_encode(down))))
  # bits beyond n
  refused(list(
    n = 4L,
    enc = "bits",
    hash = "h",
    data = openssl::base64_encode(as.raw(0xF0))
  ))
  refused(list(n = -1, enc = "rows", hash = "h", data = ""))
})

test_that("the palette is a named list of colour vectors", {
  p <- vapp_palette_decode(samples()$cnx_view$palette)
  expect_equal(p$cell_type, c("#e41a1c", "#377eb8"))
  expect_null(vapp_palette_decode(NULL))
})

# A registry over the small sample data set.
view_registry <- function() {
  dir <- vapp_test_app_dir(n = 1L, envir = parent.frame())
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  list(config = config, registry = vapp_registry(config))
}

test_that("the shared inputs follow cnx_view and keep nothing of their own", {
  r <- view_registry()
  fp <- r$config$datasets[[1]]$fingerprint
  view <- function(selection = NULL) {
    list(
      page = "projection",
      fingerprint = fp,
      selection = selection,
      palette = list(a = list("#000000"))
    )
  }
  server <- function(input, output, session) {
    inputs <- vapp_view_inputs(input, r$registry)
    output$out <- shiny::renderText(
      paste(
        inputs$page(),
        inputs$dataset()$n_cells,
        inputs$selection()$count %||% 0L
      )
    )
    session$userData$inputs <- inputs
  }
  shiny::testServer(server, {
    # before the page has said anything
    expect_null(session$userData$inputs$dataset())
    expect_null(session$userData$inputs$selection())
    session$setInputs(cnx_view = view())
    expect_equal(
      session$userData$inputs$dataset()$fingerprint,
      r$registry$open_fingerprint(fp)$fingerprint
    )
    expect_equal(session$userData$inputs$page(), "projection")
    expect_null(session$userData$inputs$selection())
    expect_equal(session$userData$inputs$palette()$a, "#000000")
    # a selection over the 300 cells of the sample, as bits
    bits <- logical(304)
    bits[c(1, 2, 300)] <- TRUE
    sel <- list(
      n = 300L,
      enc = "bits",
      hash = "abc",
      data = openssl::base64_encode(packBits(bits[seq_len(304)], "raw")[1:38])
    )
    session$setInputs(cnx_view = view(sel))
    expect_equal(session$userData$inputs$selection()$rows, c(1L, 2L, 300L))
    expect_equal(output$out, "projection 300 3")
    # a selection over another number of cells is a mistake of the page
    sel$n <- 100L
    sel$data <- openssl::base64_encode(as.raw(0:12))
    session$setInputs(cnx_view = view(sel))
    expect_error(
      session$userData$inputs$selection(),
      class = "vapp_bad_selection"
    )
    # a fingerprint that is not served
    session$setInputs(cnx_view = list(fingerprint = "nope"))
    expect_error(session$userData$inputs$dataset(), class = "vapp_no_dataset")
  })
})

test_that("the template module shows the data set and the selection", {
  r <- view_registry()
  ds <- r$registry$open(r$registry$ids[[1]])
  selection <- shiny::reactiveVal(NULL)
  shiny::testServer(
    vapp_template_server,
    args = list(
      dataset = shiny::reactive(ds),
      selection = selection,
      palette = shiny::reactive(NULL)
    ),
    {
      expect_equal(output$summary, "300 cells, none selected")
      selection(list(n = 300L, rows = 1:12, hash = "h", count = 12L))
      session$flushReact()
      expect_equal(output$summary, "300 cells, 12 selected")
      expect_true(nzchar(output$title))
    }
  )
  expect_s3_class(vapp_template_ui("t"), "shiny.tag.list")
})
