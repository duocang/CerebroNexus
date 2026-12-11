`%||%` <- function(a, b) if (is.null(a)) b else a
# Runs tools/verify/webgl/index.html in a browser and prints the result.
# Usage: Rscript tools/verify/webgl/run.R <browser> <variant> [repeats] [n_points]
#   browser: chrome | edge | firefox
#   variant: hw | sw1 | sw2 | sw3 | sw4 | sw5   (see the flag tables below)
# A private profile directory is used, so a running browser of the user is not touched.
args <- commandArgs(trailingOnly = TRUE)
browser <- args[1]
variant <- args[2]
repeats <- if (length(args) >= 3) as.integer(args[3]) else 5L
npoints <- if (length(args) >= 4) args[4] else "1000000"
here <- local({
  f <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  dirname(sub("^--file=", "", f[1]))
})
page <- paste(readLines(file.path(here, "index.html"), warn = FALSE), collapse = "\n")
exe <- c(
  chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe",
  edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  firefox = "C:/Program Files/Mozilla Firefox/firefox.exe"
)[[browser]]
stopifnot(file.exists(exe))

chromium_flags <- list(
  hw = c("--use-angle=d3d11"),
  sw1 = c("--disable-gpu"),
  sw2 = c("--disable-gpu", "--enable-unsafe-swiftshader"),
  sw3 = c("--use-angle=swiftshader", "--enable-unsafe-swiftshader"),
  sw4 = c("--disable-gpu", "--disable-software-rasterizer"),
  sw5 = c("--disable-3d-apis")
)
firefox_prefs <- list(
  hw = character(),
  sw1 = c('user_pref("layers.acceleration.disabled", true);', 'user_pref("gfx.webrender.software", true);'),
  sw2 = c('user_pref("webgl.disabled", true);'),
  sw3 = c('user_pref("webgl.angle.force-warp", true);')
)

one <- function(i) {
  got <- NULL
  app <- list(
    call = function(req) {
      if (req$PATH_INFO == "/report") {
        got <<- jsonlite::fromJSON(rawToChar(req$rook.input$read()), simplifyVector = TRUE)
        return(list(status = 200L, headers = list(), body = "ok"))
      }
      list(status = 200L, headers = list(`Content-Type` = "text/html"), body = page)
    }
  )
  port <- 19000L + sample.int(500L, 1)
  srv <- httpuv::startServer("127.0.0.1", port, app)
  on.exit(srv$stop(), add = TRUE)
  prof <- file.path("C:/Users/wangx/Projects/catch/rebuild/webgl-profiles", paste(browser, variant, i, sep = "-"))
  unlink(prof, recursive = TRUE)
  dir.create(prof, recursive = TRUE)
  url <- sprintf("http://127.0.0.1:%d/?n=%s", port, npoints)
  if (browser == "firefox") {
    writeLines(c(firefox_prefs[[variant]], 'user_pref("browser.shell.checkDefaultBrowser", false);'), file.path(prof, "user.js"))
    cmd_args <- c("--headless", "-no-remote", "-profile", prof, url)
  } else {
    cmd_args <- c("--headless=new", paste0("--user-data-dir=", prof), "--no-first-run", "--no-default-browser-check", "--window-size=1100,900", chromium_flags[[variant]], url)
  }
  p <- processx::process$new(exe, cmd_args, stdout = "|", stderr = "|")
  t0 <- Sys.time()
  while (is.null(got) && as.numeric(Sys.time() - t0, units = "secs") < 90) {
    httpuv::service(100)
  }
  p$kill_tree()
  Sys.sleep(1)
  got
}

load_pct <- function() {
  as.numeric(system2("powershell", c("-NoProfile", "-Command", "(Get-CimInstance Win32_Processor).LoadPercentage"), stdout = TRUE))
}
cat("load before:", load_pct(), "%\n")
res <- lapply(seq_len(repeats), one)
cat("load after:", load_pct(), "%\n")
for (r in res) {
  if (is.null(r)) {
    cat("no result (timeout)\n")
  } else {
    cat(sprintf(
      "webgl2=%s caveat=%s renderer=%s frames=%s ms_median=%s fps=%s first=%s upload=%s ctx=%s\n",
      r$webgl2, r$major_performance_caveat %||% NA, r$renderer %||% "-", r$frames %||% "-",
      r$frame_ms_median %||% "-", r$fps_median %||% "-", r$first_frame_ms %||% "-", r$upload_ms %||% "-", r$context_ms %||% "-"
    ))
  }
}
ok <- Filter(function(r) !is.null(r) && isTRUE(r$webgl2) && !is.null(r$frame_ms_median), res)
if (length(ok)) {
  cat(sprintf("MEDIAN OF %d: frame_ms=%.2f fps=%.1f\n", length(ok), stats::median(vapply(ok, function(r) r$frame_ms_median, 0)), 1000 / stats::median(vapply(ok, function(r) r$frame_ms_median, 0))))
}
cat("UA:", (Filter(Negate(is.null), res)[[1]])$ua, "\n")
