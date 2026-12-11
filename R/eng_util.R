# Helpers shared by the build engine (`R/eng_*.R`). The engine never depends on
# Shiny (spec 6.1).

# An error of the engine: `class` first, then `eng_error`.
eng_abort <- function(message, ..., class = NULL, call = NULL) {
  rlang::abort(message, class = c(class, "eng_error"), ..., call = call)
}
