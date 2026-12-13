#!/usr/bin/env Rscript
# Hard rules of the rebuild (docs/rebuild/spec.md, section 12.3).
#
# Usage: Rscript tools/check_rebuild_rules.R [root]
#   root defaults to the working directory (the repository root).
# Output: one line per violation, "<file>:<line>: [<rule>] <message>".
# Exit status: 0 when clean, 1 when there is any violation.
#
# Only base R is used, so the check runs anywhere R runs.
#
# A violation can be waived on one line with a comment on that line or the
# line before:  # cnx-rules: allow <rule>   (R)   or   // cnx-rules: allow <rule>   (TypeScript)
# Use it only where the spec itself names the exception (for example the
# access token in the Builder), and say why in the same comment.

# ---- scope ---------------------------------------------------------------

# "New R code" of section 12.3. The export and convert files join this list
# when the X tasks rewrite them (see the note under 12.3 in the spec).
NEW_R <- "^R/(cnx|eng|vapp|bapp|img)_.*\\.R$"
APP_R <- "^R/(vapp|bapp)_.*\\.R$"
ENGINE_R <- "^R/(eng|cnx|img)_.*\\.R$"
IMG_REMOTE_R <- "^R/img_remote.*\\.R$"
# What reaches out to the web from R (spec 12.3, decision 28): only
# R/img_remote*.R may, and each exit there must be preceded by a call of
# img_host_allowed() in the same function. (`httr`, the package of the Enrichr
# reachability check, is not in the list: that is not a fetch of an image.)
REMOTE_FETCH <- paste0(
  "\\b(httr2|curl)::|\\bdownload\\.file\\s*\\(|\\bcurlGetHeaders\\s*\\(|",
  "(^|[^A-Za-z0-9_.$])url\\s*\\("
)
H5AD_ADAPTER_R <- "^R/eng_source_h5ad.*\\.R$"
CNX_R <- "^R/cnx_.*\\.R$"
MESSAGE_SENDERS <- c(
  "R/vapp_data_service.R",
  "R/vapp_derive_service.R",
  "R/bapp_sync.R"
)
# First path segment of resource files inside a .cnx directory (spec section 4).
CNX_DIRS <- c(
  "cells",
  "expr",
  "meta",
  "proj",
  "groupstats",
  "tables",
  "spatial",
  "traj",
  "immune",
  "hla",
  "trekker",
  "images",
  "extra"
)
TS_EXT <- "\\.(ts|tsx|js|mjs)$"

# Allowed imports between front-end modules (spec section 8.2). `builder*`
# modules may use every shared module; nothing may import a `builder*` module
# except another `builder*` module.
MODULE_DEPS <- list(
  protocol = character(),
  store = "protocol",
  dataset = c("protocol", "store"),
  state = c("protocol", "dataset"),
  derive = c("protocol", "dataset", "state"),
  render = c("protocol", "state", "derive"),
  interact = c("protocol", "state", "derive"),
  layout = c("protocol", "state", "derive"),
  charts = c("protocol", "state", "derive"),
  ui = c("protocol", "state", "derive", "layout", "charts", "interact"),
  pages = c(
    "protocol",
    "store",
    "dataset",
    "state",
    "derive",
    "render",
    "interact",
    "layout",
    "charts",
    "ui",
    "bridge"
  ),
  bridge = c("protocol", "dataset", "state")
)

# ---- helpers -------------------------------------------------------------

violations <- list()

report <- function(file, line, rule, msg) {
  violations[[length(violations) + 1L]] <<- list(
    file = file,
    line = line,
    rule = rule,
    msg = msg
  )
}

read_lines <- function(root, rel) {
  readLines(file.path(root, rel), warn = FALSE, encoding = "UTF-8")
}

list_rel <- function(root, dir, pattern) {
  base <- file.path(root, dir)
  if (!dir.exists(base)) {
    return(character())
  }
  f <- list.files(base, pattern = pattern, recursive = TRUE, all.files = TRUE)
  f <- f[!grepl("(^|/)node_modules/", f)]
  paste0(dir, "/", f)
}

# Remove a trailing comment (outside of string literals). `marker` is "#" for
# R and "//" for TypeScript.
strip_comment <- function(line, marker = "#") {
  ch <- strsplit(line, "", fixed = TRUE)[[1]]
  n <- length(ch)
  q <- ""
  i <- 1L
  m <- nchar(marker)
  while (i <= n) {
    c <- ch[i]
    if (nzchar(q)) {
      if (c == "\\") {
        i <- i + 1L
      } else if (c == q) {
        q <- ""
      }
    } else if (c %in% c("\"", "'", "`")) {
      q <- c
    } else if (
      identical(paste(ch[i:min(n, i + m - 1L)], collapse = ""), marker)
    ) {
      return(substr(line, 1L, i - 1L))
    }
    i <- i + 1L
  }
  line
}

waived <- function(lines, i, rule) {
  pat <- paste0("cnx-rules:\\s*allow\\s+", rule, "(\\s|$)")
  grepl(pat, lines[i]) || (i > 1L && grepl(pat, lines[i - 1L]))
}

# Scan a file line by line. `fun(code, i)` returns a message or NULL; `code`
# is the line without its comment.
scan <- function(root, rel, rule, regex, msg, marker = "#", skip = NULL) {
  lines <- read_lines(root, rel)
  code <- vapply(lines, strip_comment, "", marker = marker, USE.NAMES = FALSE)
  hit <- which(grepl(regex, code, perl = TRUE))
  for (i in hit) {
    if (!waived(lines, i, rule)) {
      report(rel, i, rule, msg)
    }
  }
  invisible(NULL)
}

# Text of a call starting at `start` (the position of its opening paren) in
# `txt`, up to the matching closing paren. Strings are not parsed; the rules
# below only need a rough extent.
call_extent <- function(txt, start) {
  ch <- strsplit(substr(txt, start, nchar(txt)), "", fixed = TRUE)[[1]]
  depth <- 0L
  for (k in seq_along(ch)) {
    if (ch[k] == "(") {
      depth <- depth + 1L
    }
    if (ch[k] == ")") {
      depth <- depth - 1L
      if (depth == 0L) return(substr(txt, start, start + k - 1L))
    }
  }
  substr(txt, start, nchar(txt))
}

# ---- R rules -------------------------------------------------------------

# In R/img_remote*.R every exit to the web must come after a call of
# img_host_allowed() in the same top-level function (decision 28).
check_remote_exits <- function(root, rel) {
  lines <- read_lines(root, rel)
  code <- vapply(lines, strip_comment, "", USE.NAMES = FALSE)
  starts <- grep("^[A-Za-z_.][A-Za-z0-9_.]*\\s*<-\\s*function", code)
  for (i in grep(REMOTE_FETCH, code, perl = TRUE)) {
    from <- suppressWarnings(max(starts[starts <= i]))
    checked <- is.finite(from) &&
      any(grepl("img_host_allowed\\s*\\(", code[from:i], perl = TRUE))
    if (!checked && !waived(lines, i, "remote-fetch-only-in-img-remote")) {
      report(
        rel,
        i,
        "remote-fetch-only-in-img-remote",
        "call img_host_allowed() before every exit to the web in this function"
      )
    }
  }
}

check_r <- function(root) {
  new_r <- grep(NEW_R, list_rel(root, "R", "\\.R$"), value = TRUE)
  app_r <- grep(APP_R, new_r, value = TRUE)

  for (f in app_r) {
    scan(
      root,
      f,
      "no-superassign",
      "<<-",
      "`<<-` is not allowed in the Shiny layers"
    )
    scan(
      root,
      f,
      "no-later-order",
      "\\blater::later\\s*\\(|\\blater\\s*\\(",
      "do not order work with `later::later`"
    )
    if (!(f %in% MESSAGE_SENDERS)) {
      scan(
        root,
        f,
        "no-custom-message",
        "sendCustomMessage",
        "only vapp_data_service.R, vapp_derive_service.R and bapp_sync.R may send custom messages"
      )
    }
    # renderUI that builds an input control
    lines <- read_lines(root, f)
    code <- vapply(lines, strip_comment, "", USE.NAMES = FALSE)
    txt <- paste(code, collapse = "\n")
    starts <- gregexpr("renderUI\\s*\\(", txt, perl = TRUE)[[1]]
    if (starts[1] != -1L) {
      input_pat <- paste0(
        "(Input|actionButton|actionLink|radioButtons|pickerInput|selectizeInput|",
        "switchInput|materialSwitch|prettyCheckbox|prettyRadioButtons|colourInput|",
        "radioGroupButtons|checkboxGroupButtons|downloadButton)\\s*\\("
      )
      for (s in starts) {
        open <- s + attr(starts, "match.length")[match(s, starts)] - 1L
        body <- call_extent(txt, open)
        if (grepl(input_pat, body, perl = TRUE)) {
          line <- lengths(regmatches(
            substr(txt, 1L, s),
            gregexpr("\n", substr(txt, 1L, s))
          )) +
            1L
          if (!waived(lines, line, "no-renderui-input")) {
            report(
              f,
              line,
              "no-renderui-input",
              "`renderUI` must not generate input controls"
            )
          }
        }
      }
    }
  }

  for (f in new_r) {
    scan(
      root,
      f,
      "no-old-format",
      "\\.crb\\b|\\bcrb_|viewer_pack|Cerebro\\$new",
      "old format names (.crb, crb_, viewer_pack, Cerebro$new) are not allowed"
    )
    if (!grepl(H5AD_ADAPTER_R, f)) {
      scan(
        root,
        f,
        "hdf5-only-in-h5ad-adapter",
        "rhdf5|HDF5Array",
        "rhdf5 and HDF5Array may only appear in the h5ad source adapter (R/eng_source_h5ad*.R)"
      )
    }
    if (!grepl(CNX_R, f)) {
      dirs <- paste(CNX_DIRS, collapse = "|")
      scan(
        root,
        f,
        "no-path-literal",
        paste0("[\"'](", dirs, ")/|file\\.path\\(\\s*[\"'](", dirs, ")[\"']"),
        "dataset-internal paths belong to R/cnx_*.R only"
      )
    }
    scan(
      root,
      f,
      "no-runtime-source",
      "(^|[^A-Za-z0-9_.])(sys\\.source|source)\\s*\\(",
      "do not source() package files at run time"
    )
    scan(
      root,
      f,
      "no-legacy-branch",
      "(?i)legacy|backward[- ]compat|兼容|旧格式",
      "no 'legacy' or compatibility branches in new code"
    )
  }

  for (f in new_r) {
    if (grepl(IMG_REMOTE_R, f)) {
      check_remote_exits(root, f)
    } else {
      scan(
        root,
        f,
        "remote-fetch-only-in-img-remote",
        REMOTE_FETCH,
        "only R/img_remote*.R may fetch from the web (httr2, curl, download.file, url())"
      )
    }
  }

  for (f in grep(ENGINE_R, new_r, value = TRUE)) {
    scan(
      root,
      f,
      "no-shiny-in-engine",
      "\\bshiny::|library\\(\\s*shiny|require\\(\\s*shiny|requireNamespace\\(\\s*[\"']shiny|@import(From)?\\s+shiny\\b",
      "the engine and the CNX library must not depend on shiny"
    )
  }

  for (f in grep("^R/(eng|bapp)_.*\\.R$", new_r, value = TRUE)) {
    scan(
      root,
      f,
      "no-staleness-field",
      "\\b(epoch|generation|nonce|token)\\b",
      "no sequence/staleness fields (epoch, generation, nonce, token); the access token needs an explicit waiver"
    )
    scan(
      root,
      f,
      "no-file-hash",
      "\\bmd5sum\\s*\\(|digest\\s*\\([^)]*file\\s*=",
      "do not hash whole source files"
    )
  }

  for (f in new_r) {
    n <- length(read_lines(root, f))
    if (n > 1000L) {
      report(f, n, "max-lines-r", sprintf("%d lines; the limit is 1000", n))
    }
  }
}

# ---- recipe schema -------------------------------------------------------

check_recipe_schema <- function(root) {
  rel <- "inst/cnx/recipe.schema.json"
  if (!file.exists(file.path(root, rel))) {
    return(invisible(NULL))
  }
  lines <- read_lines(root, rel)
  for (i in grep(
    "\"[^\"]*(pass(word|wd|phrase)?|secret|credential)[^\"]*\"\\s*:",
    lines,
    ignore.case = TRUE,
    perl = TRUE
  )) {
    report(
      rel,
      i,
      "no-recipe-password",
      "the recipe schema must not define password or secret fields"
    )
  }
}

# ---- front end -----------------------------------------------------------

module_of <- function(rel) {
  sub("^srcts/src/([^/]+)/.*$", "\\1", rel)
}

# A variable or field named like a queue or a busy flag. The name must end with
# the word, so a status label such as `queued` is not a hit.
LOCAL_STATE_NAME <- paste0(
  "(?:\\w*[Qq]ueues?|[Pp]ending\\w*|\\w*[Ii]nFlight\\w*|\\w*[Aa]ctiveJobs?",
  "|\\w*[Rr]unningJobs?|[Bb]usy\\w*|[Ii]sBusy\\w*)"
)
LOCAL_STATE_RE <- paste0(
  "(?:\\b(?:const|let|var)\\s+|^\\s*(?:readonly\\s+|private\\s+)?)",
  LOCAL_STATE_NAME,
  "\\??\\s*(?::|=(?![=>]))"
)

check_ts <- function(root) {
  files <- grep(
    "^srcts/src/[^/]+/",
    list_rel(root, "srcts/src", TS_EXT),
    value = TRUE
  )
  edges <- list()
  for (f in files) {
    mod <- module_of(f)
    lines <- read_lines(root, f)
    n <- length(lines)
    if (n > 800L) {
      report(f, n, "max-lines-ts", sprintf("%d lines; the limit is 800", n))
    }
    code <- vapply(lines, strip_comment, "", marker = "//", USE.NAMES = FALSE)
    if (mod != "bridge") {
      scan(
        root,
        f,
        "bridge-only-shiny",
        "\\bShiny\\.",
        "only the bridge module may use Shiny.*",
        marker = "//"
      )
    }
    if (mod != "store") {
      scan(
        root,
        f,
        "store-only-fetch",
        "(^|[^A-Za-z0-9_.])fetch\\s*\\(",
        "only the store module may call fetch(",
        marker = "//"
      )
    }
    if (mod != "store") {
      scan(
        root,
        f,
        "wasm-only-in-store",
        "\\bWebAssembly\\.",
        "only the store module may use WebAssembly.*",
        marker = "//"
      )
    }
    if (mod != "render") {
      scan(
        root,
        f,
        "render-only-getcontext",
        "\\bgetContext\\s*\\(",
        "only the render module may call getContext(",
        marker = "//"
      )
    }
    if (grepl("^builder", mod)) {
      scan(
        root,
        f,
        "no-staleness-field",
        "\\b(epoch|generation|nonce)\\b",
        "no sequence/staleness fields in the Builder front end",
        marker = "//"
      )
    }
    if (grepl("^builder", mod)) {
      scan(
        root,
        f,
        "no-builder-local-state",
        LOCAL_STATE_RE,
        "the Builder front end keeps no queue or busy state of its own; read bld_state and bld_jobs",
        marker = "//"
      )
    }
    scan(
      root,
      f,
      "no-legacy-branch",
      "(?i)legacy|backward[- ]compat|兼容|旧格式",
      "no 'legacy' or compatibility branches in new code",
      marker = "//"
    )
    scan(
      root,
      f,
      "no-old-format",
      "\\.crb\\b|\\bcrb_|viewer_pack|Cerebro\\$new",
      "old format names are not allowed",
      marker = "//"
    )
    scan(
      root,
      f,
      "hdf5-only-in-h5ad-adapter",
      "rhdf5|HDF5Array",
      "rhdf5 and HDF5Array may only appear in the h5ad source adapter",
      marker = "//"
    )
    # imports
    for (i in seq_along(code)) {
      m <- regmatches(
        code[i],
        gregexpr(
          "(from|import)\\s*\\(?\\s*[\"']([^\"']+)[\"']",
          code[i],
          perl = TRUE
        )
      )[[1]]
      for (x in m) {
        spec <- sub(".*[\"']([^\"']+)[\"'].*", "\\1", x)
        target <- NA_character_
        if (grepl("^@cnx/", spec)) {
          target <- sub("^@cnx/([^/]+).*", "\\1", spec)
        } else if (grepl("^\\.", spec)) {
          parts <- strsplit(c(dirname(f), spec), "/", fixed = TRUE)
          stack <- character()
          for (p in c(parts[[1]], parts[[2]])) {
            if (p == "..") {
              stack <- head(stack, -1L)
            } else if (p != "." && nzchar(p)) {
              stack <- c(stack, p)
            }
          }
          if (length(stack) >= 3L && identical(stack[1:2], c("srcts", "src"))) {
            target <- stack[3]
          }
        }
        if (!is.na(target) && target != mod) {
          edges[[length(edges) + 1L]] <- c(mod, target, f, i)
          allowed <- if (grepl("^builder", mod)) {
            c(names(MODULE_DEPS), "builder")
          } else {
            MODULE_DEPS[[mod]]
          }
          ok <- if (grepl("^builder", target)) {
            grepl("^builder", mod)
          } else {
            target %in% allowed
          }
          if (is.null(MODULE_DEPS[[mod]]) && !grepl("^builder", mod)) {
            report(
              f,
              i,
              "module-direction",
              sprintf(
                "unknown module '%s' (add it to spec 8.2 and MODULE_DEPS)",
                mod
              )
            )
          } else if (!ok && !waived(lines, i, "module-direction")) {
            report(
              f,
              i,
              "module-direction",
              sprintf(
                "module '%s' must not import '%s' (spec 8.2)",
                mod,
                target
              )
            )
          }
        }
      }
    }
  }
  # cycles between modules
  if (length(edges)) {
    mods <- unique(unlist(lapply(edges, `[`, 1:2)))
    adj <- setNames(
      lapply(mods, function(m) {
        unique(vapply(Filter(function(e) e[1] == m, edges), `[`, "", 2))
      }),
      mods
    )
    state <- setNames(rep(0L, length(mods)), mods)
    found <- character()
    dfs <- function(u, path) {
      state[u] <<- 1L
      for (v in adj[[u]]) {
        if (state[v] == 1L) {
          found <<- c(
            found,
            paste(c(path[match(v, path):length(path)], v), collapse = " -> ")
          )
        } else if (state[v] == 0L) {
          dfs(v, c(path, v))
        }
      }
      state[u] <<- 2L
    }
    for (m in mods) {
      if (state[m] == 0L) dfs(m, m)
    }
    for (cyc in unique(found)) {
      e <- Filter(function(e) e[1] == strsplit(cyc, " -> ")[[1]][1], edges)[[1]]
      report(
        e[3],
        as.integer(e[4]),
        "no-module-cycle",
        paste("import cycle:", cyc)
      )
    }
  }
}

# ---- tests ---------------------------------------------------------------

check_tests <- function(root) {
  rtests <- grep(
    "^tests/testthat/test-(cnx|eng|vapp|bapp)-.*\\.R$",
    list_rel(root, "tests/testthat", "\\.R$"),
    value = TRUE
  )
  for (f in rtests) {
    scan(
      root,
      f,
      "no-source-regex-in-tests",
      "(readLines|readr::read_lines|read_file)\\s*\\([^)]*(\"R/|'R/|inst/|srcts|system\\.file|\\.R\"|\\.ts\")",
      "tests must not read source files to match them with regular expressions"
    )
    scan(
      root,
      f,
      "no-old-format",
      "\\.crb\\b|\\bcrb_|viewer_pack|Cerebro\\$new",
      "old format names are not allowed"
    )
  }
  tstests <- list_rel(root, "srcts/test", TS_EXT)
  for (f in tstests) {
    scan(
      root,
      f,
      "no-source-regex-in-tests",
      "(readFileSync|readFile)\\s*\\([^)]*(src/|\\.ts|\\.js)",
      "tests must not read source files to match them with regular expressions",
      marker = "//"
    )
  }
}

# ---- run -----------------------------------------------------------------

run_checks <- function(root) {
  violations <<- list()
  check_r(root)
  check_recipe_schema(root)
  check_ts(root)
  check_tests(root)
  if (length(violations)) {
    ord <- order(
      vapply(violations, `[[`, "", "file"),
      vapply(violations, `[[`, 0L, "line")
    )
    violations <<- violations[ord]
  }
  violations
}

main <- function() {
  args <- commandArgs(trailingOnly = TRUE)
  root <- if (length(args)) args[1] else getwd()
  v <- run_checks(normalizePath(root, winslash = "/", mustWork = TRUE))
  for (x in v) {
    cat(sprintf("%s:%d: [%s] %s\n", x$file, x$line, x$rule, x$msg))
  }
  if (length(v)) {
    cat(sprintf("%d violation(s)\n", length(v)))
    quit(status = 1L)
  }
  cat("rebuild rules: no violations\n")
}

if (
  sys.nframe() == 0L &&
    !interactive() &&
    !identical(Sys.getenv("CNX_RULES_NO_MAIN"), "1")
) {
  main()
}
