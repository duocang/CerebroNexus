# The build report (spec 6.7.3): what a build made, in a list that becomes JSON.
#
# It says, for each data set, the fingerprint, the number of cells and genes,
# the files and bytes, and for each step how long it took and whether the
# cache had it; and the warnings of the recipe. It names no machine: no
# absolute path, no host name, no user name, no process number, and nothing
# that is a password. `buildCerebro()` returns it as `$report`.

ENG_REPORT_VERSION <- 1L

# The files and bytes of a directory tree.
eng_report_size <- function(dir) {
  files <- list.files(dir, recursive = TRUE, all.files = TRUE)
  list(
    files = length(files),
    bytes = sum(file.size(file.path(dir, files)))
  )
}

# The entries of the output that are not inside a data set: the files of the
# app, its login files, and the data set directories themselves.
eng_report_members <- function(root) {
  if (is.null(root) || !dir.exists(root)) {
    return(character())
  }
  all <- list.files(
    root,
    recursive = TRUE,
    all.files = TRUE,
    include.dirs = TRUE
  )
  inside <- grepl("\\.cnx/", all)
  sort(all[
    !inside & !(dir.exists(file.path(root, all)) & !grepl("\\.cnx$", all))
  ])
}

# A text with the absolute paths in it cut down to their last part.
eng_report_scrub <- function(text) {
  text <- gsub("[A-Za-z]:[\\\\/][^ \"',;)]*", "<path>", text)
  gsub("(^|[ (\"'])/[^ \"',;)]+/[^ \"',;)]*", "\\1<path>", text)
}

# The report of a finished build.
#
# @param build The data sets as `eng_build_report()` made them.
# @param recipe The completed recipe.
# @param issues The problems of the recipe (`eng_issues()`).
# @param app The directory of the app, or `NULL`.
eng_report <- function(build, recipe, issues, app = NULL) {
  output <- recipe$output
  datasets <- lapply(unname(build), function(d) {
    list(
      id = d$id,
      name = d$name,
      fingerprint = d$fingerprint,
      n_cells = d$n_cells,
      expression = d$expression,
      files = d$files,
      bytes = d$bytes,
      left_out = as.list(d$left_out),
      steps = lapply(seq_len(nrow(d$steps)), function(i) {
        list(
          step = d$steps$step[[i]],
          key = d$steps$key[[i]],
          reused = d$steps$reused[[i]],
          seconds = d$steps$seconds[[i]]
        )
      })
    )
  })
  warnings <- issues[issues$level == "warning", , drop = FALSE]
  kind <- if (identical(output$kind %||% "app", "datasets")) {
    "datasets"
  } else if (isTRUE(output$login)) {
    "app+login"
  } else {
    "app"
  }
  report <- list(
    schema_version = ENG_REPORT_VERSION,
    package_version = eng_package_version(),
    kind = kind,
    datasets = datasets,
    output_members = as.list(eng_report_members(app)),
    warnings = lapply(seq_len(nrow(warnings)), function(i) {
      list(
        code = warnings$code[[i]],
        dataset = if (is.na(warnings$dataset[[i]])) {
          NULL
        } else {
          warnings$dataset[[i]]
        },
        field = warnings$field[[i]],
        message = eng_report_scrub(warnings$message[[i]]),
        acknowledged = isTRUE(warnings$acknowledged[[i]])
      )
    })
  )
  report$identity <- eng_key_hash(eng_key_text(list(
    kind = kind,
    fingerprints = vapply(datasets, function(d) d$fingerprint, "")
  )))
  report
}

# The report as JSON text (what "copy the report" gives).
eng_report_json <- function(report) {
  paste0(cnx_to_json(report), "\n")
}

# Reads a report back; a report of another version is an error.
eng_report_read <- function(path) {
  report <- cnx_read_json(path)
  if (!identical(report$schema_version, ENG_REPORT_VERSION)) {
    eng_abort(
      sprintf(
        "the report has version %s; this package reads version %d",
        format(report$schema_version),
        ENG_REPORT_VERSION
      ),
      class = "eng_bad_report"
    )
  }
  report
}

# The machine's own words in a report: the strings that are an absolute path,
# the host name or the user name, and the keys that name a secret.
eng_report_leaks <- function(report) {
  info <- Sys.info()
  own <- unique(c(info[["nodename"]], info[["user"]]))
  own <- own[nzchar(own) & nchar(own) >= 3L & !own %in% c("root", "user")]
  out <- character()
  walk <- function(x, path) {
    if (is.list(x)) {
      keys <- names(x)
      if (!is.null(keys)) {
        bad <- grepl(
          "password|passphrase|secret|credential",
          keys,
          ignore.case = TRUE
        )
        if (any(bad)) {
          out <<- c(out, paste0(path, "/", keys[bad]))
        }
      }
      for (i in seq_along(x)) {
        walk(x[[i]], paste0(path, "/", if (!is.null(keys)) keys[[i]] else i))
      }
    } else if (is.character(x)) {
      for (s in x) {
        if (
          grepl("^([A-Za-z]:[\\\\/]|/)", s) ||
            any(vapply(own, grepl, NA, x = s, fixed = TRUE))
        ) {
          out <<- c(out, paste0(path, ": ", s))
        }
      }
    }
  }
  walk(report, "")
  out
}

# Writes the report of a build into the cache (`<cache>/reports/<owner>.json`)
# and returns its path.
eng_report_write <- function(cache, owner, report) {
  dir <- file.path(cache, "reports")
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  path <- file.path(dir, paste0(eng_key_hash(owner), ".json"))
  tmp <- paste0(path, ".tmp-", Sys.getpid())
  on.exit(unlink(tmp), add = TRUE)
  writeBin(charToRaw(enc2utf8(eng_report_json(report))), tmp)
  if (!file.rename(tmp, path)) {
    unlink(path)
    file.rename(tmp, path)
  }
  path
}
