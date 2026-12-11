# Open a CNX data set for reading (spec 5.2). This is `readCerebro()` of the new
# format. The old function of that name still reads `.crb` files until the old
# format is deleted (REL-04); REL-05 then gives this function the name.
#
# Reads the manifest (and nothing else) and returns a handle whose methods read
# what the data set holds. The handle is read-only and does not keep the
# expression matrix; small things (cell names, gene names, the gene index) are
# read on first use and kept. Rows are always 0-based row numbers, never cell
# names; `ds$rows_of(names)` turns names into rows. A method asked for something
# the manifest does not list stops with an error: nothing falls back to a
# default.
#
# `path` is a `.cnx` directory, or a `.cnx.tar` file (see `packCerebro()`). The
# value is a `cnx_dataset`: an environment with the fields `fingerprint`,
# `manifest`, `n_cells`, `pages`, `path`, and the methods `cell_names()`,
# `rows_of()`, `meta_names()`, `meta()`, `meta_table()`, `projection_names()`,
# `projection()`, `gene_names()`, `gene_stats()`, `expression()`,
# `expression_mean()`, `group_stats()`, `table()`, `tables()`,
# `section_names()`, `section()`, `read()` and `resource_path()`.
cnx_open_dataset <- function(path) {
  dir <- cnx_resolve_dataset(path)
  mfile <- file.path(dir, "manifest.json")
  if (!file.exists(mfile)) {
    cnx_abort(
      sprintf("%s has no manifest.json; it is not a CNX data set", path),
      class = "cnx_not_a_dataset"
    )
  }
  manifest <- cnx_read_json(mfile)
  if (!identical(manifest[["format"]], CNX_FORMAT)) {
    cnx_abort(
      sprintf(
        "%s is not a CNX data set (format is %s)",
        path,
        deparse(manifest[["format"]])
      ),
      class = "cnx_not_a_dataset"
    )
  }
  if (!identical(as.integer(manifest[["version"]]), as.integer(CNX_VERSION))) {
    cnx_abort(
      sprintf(
        "%s is CNX version %s; this package reads version %s",
        path,
        manifest[["version"]],
        CNX_VERSION
      ),
      class = "cnx_bad_version"
    )
  }
  cnx_dataset(dir, manifest, unname(tools::md5sum(mfile)))
}

cnx_dataset <- function(dir, manifest, md5) {
  ds <- new.env(parent = emptyenv())
  class(ds) <- "cnx_dataset"
  cache <- new.env(parent = emptyenv())
  ds$path <- dir
  ds$manifest <- manifest
  ds$fingerprint <- paste0(CNX_FINGERPRINT_PREFIX, md5)
  ds$n_cells <- as.integer(manifest[["n_cells"]])
  ds$pages <- unlist(manifest[["pages"]], use.names = FALSE) %||% character()

  find <- function(entries, name, what) {
    at <- match(name, vapply(entries, function(e) e[["name"]], ""))
    if (is.na(at)) {
      cnx_abort(
        sprintf(
          "the data set has no %s %s; it has %s",
          what,
          deparse(name),
          if (length(entries)) {
            paste(
              utils::head(vapply(entries, function(e) e[["name"]], ""), 8),
              collapse = ", "
            )
          } else {
            "none"
          }
        ),
        class = "cnx_missing_entry"
      )
    }
    entries[[at]]
  }
  file_of <- function(res) {
    cnx_check_path(res[["path"]])
    file.path(dir, res[["path"]])
  }

  ds$resource_path <- function(res) {
    f <- file_of(res)
    if (!file.exists(f)) {
      cnx_abort(
        sprintf("%s is listed but is not there", res[["path"]]),
        class = "cnx_missing_file"
      )
    }
    f
  }

  ds$read <- function(res, rows = NULL) {
    f <- ds$resource_path(res)
    dtype <- res[["dtype"]]
    codec <- res[["codec"]] %||% "none"
    if (cnx_is_array_dtype(dtype)) {
      return(cnx_read_array(
        f,
        dtype,
        unlist(res[["shape"]]),
        codec,
        rows = rows
      ))
    }
    switch(
      dtype,
      packed = cnx_read_packed(f, res[["parts"]], codec),
      text = cnx_read_text(f, codec),
      json = cnx_read_json(f, codec),
      qs2 = qs2::qs_read(f),
      cnx_abort(
        sprintf("%s: cannot read a file of type %s", res[["path"]], dtype),
        class = "cnx_bad_resource"
      )
    )
  }

  ds$cell_names <- function() {
    if (is.null(cache$cells)) {
      cache$cells <- ds$read(manifest[["cells"]][["names"]])
    }
    cache$cells
  }

  ds$rows_of <- function(names, missing = c("error", "na")) {
    missing <- match.arg(missing)
    at <- match(names, ds$cell_names())
    if (missing == "error" && anyNA(at)) {
      cnx_abort(
        sprintf(
          "the data set has no cell %s",
          paste(deparse(utils::head(names[is.na(at)], 3)), collapse = "")
        ),
        class = "cnx_unknown_cells"
      )
    }
    at - 1L
  }

  metas <- manifest[["meta"]]
  meta_entry <- function(name) find(metas, name, "metadata column")
  ds$meta_names <- function(kind = NULL) {
    out <- vapply(metas, function(m) m[["name"]], "")
    if (!is.null(kind)) {
      out <- out[vapply(metas, function(m) identical(m[["kind"]], kind), NA)]
    }
    out
  }
  ds$meta <- function(name, rows = NULL) {
    e <- meta_entry(name)
    x <- ds$read(e[["res"]], rows = rows)
    if (identical(e[["kind"]], "categorical")) {
      lv <- cnx_meta_level_names(dir, e)
      return(factor(lv[x + 1L], levels = lv))
    }
    x
  }
  ds$meta_table <- function(names, rows = NULL) {
    cols <- lapply(names, function(n) ds$meta(n, rows))
    names(cols) <- names
    as.data.frame(cols, check.names = FALSE, stringsAsFactors = FALSE)
  }

  projs <- manifest[["projections"]]
  ds$projection_names <- function() {
    vapply(projs, function(p) p[["name"]], "")
  }
  ds$projection <- function(name, rows = NULL) {
    e <- find(projs, name, "projection")
    x <- ds$read(e[["res"]], rows = rows)
    if (!is.matrix(x)) {
      x <- matrix(x, ncol = 1L)
    }
    colnames(x) <- unlist(e[["axes"]])
    x
  }

  expr_space <- function(expr) {
    key <- if (is.null(expr)) "(only)" else paste0("expr:", expr)
    if (is.null(cache$expr[[key]])) {
      if (is.null(cache$expr)) {
        cache$expr <- list()
      }
      cache$expr[[key]] <- cnx_expr_open(dir, manifest, expr)
    }
    cache$expr[[key]]
  }
  ds$gene_names <- function(expr = NULL) cnx_expr_genes(expr_space(expr))
  ds$gene_stats <- function(expr = NULL) cnx_expr_gene_stats(expr_space(expr))
  ds$expression <- function(
    genes,
    rows = NULL,
    form = c("sparse", "dense"),
    expr = NULL
  ) {
    cnx_expr_expression(expr_space(expr), genes, rows, match.arg(form))
  }
  ds$expression_mean <- function(genes, rows = NULL, expr = NULL) {
    cnx_expr_expression_mean(expr_space(expr), genes, rows)
  }
  ds$group_stats <- function(group, what = c("mean", "pct"), expr = NULL) {
    cnx_expr_group_stats(expr_space(expr), group, match.arg(what))
  }

  tabs <- manifest[["tables"]]
  ds$tables <- function() {
    one <- function(t) {
      key <- t[["key"]]
      data.frame(
        id = t[["id"]],
        kind = t[["kind"]],
        key = if (length(key)) {
          paste(
            vapply(
              names(key),
              function(k) sprintf("%s=%s", k, key[[k]]),
              ""
            ),
            collapse = ","
          )
        } else {
          ""
        },
        status = t[["status"]] %||% "ok",
        n_rows = t[["n_rows"]] %||% NA_integer_,
        stringsAsFactors = FALSE
      )
    }
    if (!length(tabs)) {
      return(data.frame(
        id = character(),
        kind = character(),
        key = character(),
        status = character(),
        n_rows = integer(),
        stringsAsFactors = FALSE
      ))
    }
    do.call(rbind, lapply(tabs, one))
  }
  ds$table <- function(kind, key = NULL) {
    want <- if (length(key)) as.list(key) else list()
    hit <- Filter(
      function(t) {
        identical(t[["kind"]], kind) &&
          identical(
            lapply(t[["key"]] %||% list(), as.character),
            lapply(want, as.character)
          )
      },
      tabs
    )
    if (!length(hit)) {
      cnx_abort(
        sprintf(
          "the data set has no table %s%s",
          kind,
          if (length(want)) {
            paste0(
              " with key ",
              paste(
                vapply(
                  names(want),
                  function(k) sprintf("%s=%s", k, want[[k]]),
                  ""
                ),
                collapse = ","
              )
            )
          } else {
            ""
          }
        ),
        class = "cnx_missing_entry"
      )
    }
    ds$read(hit[[1]][["res"]])
  }

  sections <- manifest[["spatial"]][["sections"]]
  ds$section_names <- function() {
    vapply(sections, function(s) s[["name"]], "")
  }
  ds$section <- function(name) {
    e <- find(sections, name, "spatial section")
    c(
      e[c("id", "name", "n", "expr_id", "point_size", "presets")],
      list(
        entry = e,
        rows = ds$read(e[["rows"]]),
        xy = ds$read(e[["xy"]])
      )
    )
  }
  ds
}

#' @export
#' @noRd
print.cnx_dataset <- function(x, ...) {
  cat(
    "<cnx_dataset> ",
    x$manifest[["dataset"]][["name"]] %||% "(unnamed)",
    ": ",
    format(x$n_cells, big.mark = ","),
    " cells, ",
    x$fingerprint,
    "\n",
    sep = ""
  )
  invisible(x)
}

# The directory a path stands for. A directory is used as it is.
cnx_resolve_dataset <- function(path) {
  if (!is.character(path) || length(path) != 1L || is.na(path)) {
    cnx_abort("`path` must be one path", class = "cnx_bad_path")
  }
  if (!dir.exists(path)) {
    cnx_abort(
      sprintf(
        "%s is not a directory (packed data sets come with packCerebro)",
        path
      ),
      class = "cnx_not_a_dataset"
    )
  }
  normalizePath(path, winslash = "/", mustWork = TRUE)
}
