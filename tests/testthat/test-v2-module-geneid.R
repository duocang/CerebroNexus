# ST-14: the Gene ID conversion and About modules (spec 7.3) in a Shiny test session.

page_args <- function(config = NULL) {
  c(
    list(
      dataset = shiny::reactive(NULL),
      selection = shiny::reactive(NULL),
      palette = shiny::reactive(NULL)
    ),
    if (!is.null(config)) list(config = config)
  )
}

test_that("the table of the species chosen is the one shown, whole, with the four buttons (GID-001 to GID-003)", {
  shiny::testServer(vapp_geneid_server, args = page_args(), {
    session$setInputs(organism = "mouse")
    expect_false(is.null(output$table))
    session$setInputs(organism = "human")
    expect_false(is.null(output$table))
  })
  widget <- vapp_geneid_datatable(vapp_geneid_table("human"))
  options <- widget$x$options
  expect_equal(unlist(options$buttons), c("copy", "excel", "csv", "print"))
  expect_equal(options$pageLength, 50)
  expect_true(options$scrollX)
  expect_true(options$deferRender)
  # the search box is there, the row of filters under the header is not
  expect_match(options$dom, "f")
  # there is no menu of page lengths, as on the old page
  expect_false(grepl("l", options$dom, fixed = TRUE))
  expect_equal(widget$x$filter, "none")
  # every row goes to the browser
  expect_equal(length(widget$x$data[[1L]]), nrow(vapp_geneid_table("human")))
  expect_equal(options$select$style, "multi")
})

test_that("the page's table is the table of the species, as the old page read it", {
  html <- as.character(vapp_geneid_ui("g"))
  expect_match(html, 'id="g-organism"', fixed = TRUE)
  expect_match(
    html,
    "<option value=\"mouse\" selected>mouse</option>",
    fixed = TRUE
  )
  expect_match(html, 'id="g-table"', fixed = TRUE)
  # the box has the old title, a label with a colon, and an info button for the shell's hook
  expect_match(html, "Convert gene ID &lt;-&gt; gene symbol", fixed = TRUE)
  expect_match(html, "Organism:", fixed = TRUE)
  expect_match(html, 'data-cnx-title="Gene ID/symbol conversion"', fixed = TRUE)
  expect_match(html, 'data-cnx-body-id="g-info"', fixed = TRUE)
  expect_match(html, 'id="g-info"', fixed = TRUE)
})

test_that("About shows the version of the app, or unknown (ABT-001)", {
  shiny::testServer(
    vapp_about_server,
    args = page_args(list(package_version = "9.0.0")),
    {
      expect_equal(output$version, "9.0.0")
      expect_equal(output$citation_version, "9.0.0")
    }
  )
  for (bad in list(NULL, NA_character_, "", character())) {
    shiny::testServer(
      vapp_about_server,
      args = page_args(list(package_version = bad)),
      {
        expect_equal(output$version, "unknown")
        expect_equal(output$citation_version, "unknown")
      }
    )
  }
  expect_equal(vapp_about_version(list()), "unknown")
})

test_that("About has the names, the links that open in a new window, the citation and the license (ABT-002 to ABT-005)", {
  html <- as.character(vapp_about_ui("a"))
  expect_match(html, "Michael Heming", fixed = TRUE)
  expect_match(html, "Xuesong Wang", fixed = TRUE)
  expect_match(html, "cerebroApp", fixed = TRUE)
  for (l in VAPP_ABOUT_LINKS) {
    expect_match(html, l$href, fixed = TRUE)
  }
  # every link opens a new window and hands it nothing of this page
  links <- regmatches(html, gregexpr("<a [^>]*>", html))[[1L]]
  expect_gt(length(links), 5L)
  expect_true(all(grepl('target="_blank"', links, fixed = TRUE)))
  expect_true(all(grepl('rel="noopener noreferrer"', links, fixed = TRUE)))
  # the citation and the version line are filled with the same version
  expect_match(html, 'id="a-version"', fixed = TRUE)
  expect_match(html, 'id="a-citation_version"', fixed = TRUE)
  expect_match(html, "MIT license", fixed = TRUE)
  # a coloured glyph leads each heading, and the citation and the license end as the old page's do
  expect_match(html, 'href="#cnx-icon-tag"', fixed = TRUE)
  expect_match(html, "MIT license.</a>", fixed = TRUE)
  expect_match(html, "please cite:\\s*<br")
  # the logo has a text
  expect_match(html, 'aria-label="CerebroNexus logo"', fixed = TRUE)
  # nothing a debug build left behind
  expect_false(grepl("browser", html, fixed = TRUE))
})

test_that("both packaged Gene ID tables preserve every escaped column", {
  for (species in VAPP_GENEID_ORGANISMS) {
    packed <- vapp_geneid_widget(species)
    plain <- vapp_geneid_datatable(vapp_geneid_table(species))
    encode <- function(w) {
      jsonlite::toJSON(w$preRenderHook(w)$x, dataframe = "columns",
                       na = "null", json_verbatim = TRUE, auto_unbox = TRUE)
    }
    expect_identical(encode(packed), encode(plain))
  }
})
