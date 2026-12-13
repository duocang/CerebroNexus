download.file("http://example.org/a.tif", tempfile())
con <- url("http://example.org/b.tif")
a <- shiny::reactive(1)
