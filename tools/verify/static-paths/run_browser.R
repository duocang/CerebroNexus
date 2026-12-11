# Drives app.R with headless Chrome (chromote) and prints the page's results.
# Usage: Rscript tools/verify/static-paths/run_browser.R [port]
args <- commandArgs(trailingOnly = TRUE)
port <- if (length(args)) as.integer(args[1]) else 8765L
here <- local({
  f <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  dirname(sub("^--file=", "", f[1]))
})
log <- tempfile("app-log-", fileext = ".txt")
p <- processx::process$new(
  file.path(R.home("bin"), "Rscript"),
  c(file.path(here, "app.R"), port),
  stdout = log, stderr = log
)
on.exit(p$kill(), add = TRUE)
for (i in 1:60) {
  ok <- tryCatch(
    {
      con <- url(sprintf("http://127.0.0.1:%d/", port))
      readLines(con, n = 1L, warn = FALSE)
      close(con)
      TRUE
    },
    error = function(e) FALSE
  )
  if (ok) break
  Sys.sleep(0.5)
}
b <- chromote::ChromoteSession$new()
b$Page$navigate(sprintf("http://127.0.0.1:%d/", port))
for (i in 1:120) {
  done <- b$Runtime$evaluate("window.__done === true")$result$value
  if (isTRUE(done)) break
  Sys.sleep(0.5)
}
res <- b$Runtime$evaluate("JSON.stringify(window.__results)")$result$value
ua <- b$Runtime$evaluate("navigator.userAgent")$result$value
cat("UA:", ua, "\n")
cat(res, "\n")
cat("---- app log ----\n")
cat(readLines(log), sep = "\n")
b$close()
# Session-end removal: a second page keeps its prefix (?keep=1), is closed, and the
# prefix must be gone afterwards.
b2 <- chromote::ChromoteSession$new()
b2$Page$navigate(sprintf("http://127.0.0.1:%d/?keep=1", port))
for (i in 1:120) {
  if (isTRUE(b2$Runtime$evaluate("window.__done === true")$result$value)) break
  Sys.sleep(0.5)
}
u <- b2$Runtime$evaluate("window.__results.filter(function(r){return r.url && /^s-/.test(r.url)})[0].url")$result$value
b2$close()
Sys.sleep(5)
code <- function(u) tryCatch({con <- url(sprintf("http://127.0.0.1:%d/%s", port, u), "rb"); on.exit(close(con)); length(readBin(con, "raw", 200)); "200"}, error = function(e) conditionMessage(e), warning = function(w) conditionMessage(w))
cat("after the page closed, ", u, " -> ", code(u), "\n", sep = "")
cat("---- app log ----\n")
cat(readLines(log), sep = "\n")
