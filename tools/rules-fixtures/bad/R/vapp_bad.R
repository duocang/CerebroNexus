state <- NULL
f <- function() {
  state <<- 1
  later::later(function() NULL, 1)
  session$sendCustomMessage("x", list())
  old <- readCerebro("a.crb")
  viewer_pack <- 1
  h <- rhdf5::h5read("a", "b")
  p <- file.path("expr", "000")
  q <- "meta/000/data.bin"
  source("other.R")
  x <- "legacy path"
  output$ui <- renderUI({
    selectInput("a", "A", choices = 1)
  })
}
# a comment with <<- and .crb is ignored
