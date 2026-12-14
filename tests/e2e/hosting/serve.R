# Makes an app with createShinyApp() and runs it the way a hosting platform does:
# runApp(<app folder>), the working directory the app's folder, nothing else.
#   Rscript serve.R <package root> <data set .cnx folder> <app folder> <port>
# `<port>` is given to runApp() like Shiny Server and Posit Connect do; the
# app's own config.json asks for another port, which must not win.
args <- commandArgs(TRUE)
pkgload::load_all(args[[1]], quiet = TRUE)
app <- createShinyApp(
  c(Hosted = args[[2]]),
  result_dir = args[[3]],
  welcome_message = "Hosted",
  port = 8080L
)
shiny::runApp(
  app,
  host = "127.0.0.1",
  port = as.integer(args[[4]]),
  launch.browser = FALSE
)
