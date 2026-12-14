# Checking a data set (spec 4.13): `validateCerebro()`.
#
# Two levels. `manifest` is what the Viewer does when it opens a data set: the
# manifest can be read, every listed file is there with the size the manifest
# gives, and there is no other file. `full` also reads every resource: the MD5
# of each file, and what the numbers must obey (a code is a level, rows rise and
# stay inside the cells, the gene index agrees with the chunks, a picture is as
# large as the manifest says).
#
# Every problem names the resource it is about, so that "a file was changed"
# says which one.

CNX_CHECKS <- c(
  "manifest",
  "schema",
  "missing",
  "size",
  "extra",
  "listed-twice",
  "chunk-list",
  "hash",
  "shape",
  "codes",
  "counts",
  "range",
  "rows",
  "index",
  "image",
  "table",
  "graph",
  "text",
  "tree",
  "link"
)

cnx_problem_set <- function() {
  acc <- new.env(parent = emptyenv())
  acc$resource <- character()
  acc$check <- character()
  acc$message <- character()
  acc$add <- function(resource, check, message) {
    stopifnot(check %in% CNX_CHECKS)
    acc$resource <- c(acc$resource, resource)
    acc$check <- c(acc$check, check)
    acc$message <- c(acc$message, message)
    invisible(NULL)
  }
  acc$table <- function() {
    data.frame(
      resource = acc$resource,
      check = acc$check,
      message = acc$message,
      stringsAsFactors = FALSE
    )
  }
  acc
}

# The files of a data set against its manifest: present, the right size, no
# strangers. Returns a table of problems (resource, check, message).
cnx_file_problems <- function(
  dir,
  manifest,
  extra_ok = c("manifest.json", "build.json", "fragment.json"),
  inventory = NULL
) {
  acc <- cnx_problem_set()
  res <- cnx_collect_resources(manifest)
  chunks <- cnx_chunk_resources(dir, manifest)
  res <- c(res, chunks$resources)
  for (i in seq_along(chunks$problems)) {
    acc$add(names(chunks$problems)[i], "chunk-list", chunks$problems[[i]])
  }
  trees <- cnx_expand_trees(dir, res)
  res <- trees$resources
  for (i in seq_len(nrow(trees$problems))) {
    acc$add(
      trees$problems$resource[i],
      trees$problems$check[i],
      trees$problems$message[i]
    )
  }
  listed <- vapply(res, function(r) r$path, "")
  if (anyDuplicated(listed)) {
    twice <- unique(listed[duplicated(listed)])
    acc$add(
      twice[1],
      "listed-twice",
      sprintf("resource listed twice: %s", paste(twice, collapse = ", "))
    )
  }
  on_disk <- list.files(dir, recursive = TRUE, all.files = TRUE)
  sizes <- file.size(file.path(dir, on_disk))
  if (!is.null(inventory)) {
    inventory$files <- length(on_disk)
    inventory$bytes <- sum(sizes)
  }
  actual <- sizes[match(listed, on_disk)]
  for (i in seq_along(res)) {
    r <- res[[i]]
    if (is.na(actual[i])) {
      acc$add(r$path, "missing", sprintf("missing: %s", r$path))
    } else if (actual[i] != r$bytes) {
      acc$add(
        r$path,
        "size",
        sprintf(
          "size differs: %s is %s bytes, manifest says %s",
          r$path,
          format(actual[i]),
          format(r$bytes)
        )
      )
    }
  }
  extra <- setdiff(on_disk, c(listed, extra_ok))
  if (length(extra)) {
    acc$add(
      extra[1],
      "extra",
      sprintf(
        "not in the manifest: %s",
        paste(utils::head(extra, 5), collapse = ", ")
      )
    )
  }
  acc$table()
}

cnx_elems <- function(res) {
  if (cnx_is_array_dtype(res[["dtype"]])) {
    prod(unlist(res[["shape"]]))
  } else {
    NA_real_
  }
}

# Does an array resource's size follow from its shape (uncompressed files)?
cnx_check_array_size <- function(acc, res) {
  dtype <- res[["dtype"]]
  codec <- res[["codec"]] %||% "none"
  if (identical(dtype, "packed")) {
    if (identical(codec, "none")) {
      want <- sum(vapply(
        res[["parts"]],
        function(p) p[["n"]] * cnx_dtype_info(p[["dtype"]])$bytes,
        0
      ))
      if (want != res[["bytes"]]) {
        acc$add(
          res[["path"]],
          "shape",
          sprintf(
            "%s: its parts take %s bytes, the manifest says %s",
            res[["path"]],
            format(want),
            format(res[["bytes"]])
          )
        )
      }
    }
    return(invisible(NULL))
  }
  if (!cnx_is_array_dtype(dtype) || !identical(codec, "none")) {
    return(invisible(NULL))
  }
  want <- cnx_elems(res) * cnx_dtype_info(dtype)$bytes
  if (want != res[["bytes"]]) {
    acc$add(
      res[["path"]],
      "shape",
      sprintf(
        "%s: shape [%s] takes %s bytes, the manifest says %s",
        res[["path"]],
        paste(unlist(res[["shape"]]), collapse = ", "),
        format(want),
        format(res[["bytes"]])
      )
    )
  }
}

# A reader that turns a read error into a problem instead of stopping.
cnx_try_read <- function(acc, res, check, read) {
  tryCatch(
    read(),
    error = function(e) {
      acc$add(
        res[["path"]],
        check,
        sprintf("%s cannot be read: %s", res[["path"]], conditionMessage(e))
      )
      NULL
    }
  )
}

cnx_full_checks <- function(dir, manifest, acc) {
  n <- as.integer(manifest[["n_cells"]])
  read <- function(res, check = "shape") {
    cnx_try_read(acc, res, check, function() {
      f <- file.path(dir, res[["path"]])
      codec <- res[["codec"]] %||% "none"
      dtype <- res[["dtype"]]
      if (cnx_is_array_dtype(dtype)) {
        cnx_read_array(f, dtype, unlist(res[["shape"]]), codec)
      } else if (identical(dtype, "packed")) {
        cnx_read_packed(f, res[["parts"]], codec)
      } else if (identical(dtype, "text")) {
        cnx_read_text(f, codec)
      } else if (identical(dtype, "json")) {
        cnx_read_json(f, codec)
      } else {
        NULL
      }
    })
  }
  rows_ok <- function(res, rows, what, ascending = TRUE, unique_ok = TRUE) {
    if (is.null(rows)) {
      return(invisible(NULL))
    }
    if (anyNA(rows) || (length(rows) && (min(rows) < 0 || max(rows) >= n))) {
      acc$add(
        res[["path"]],
        "rows",
        sprintf("%s: %s has a row outside 0 to %d", res[["path"]], what, n - 1L)
      )
    } else if (
      ascending && length(rows) > 1L && any(diff(as.numeric(rows)) <= 0)
    ) {
      acc$add(
        res[["path"]],
        "rows",
        sprintf("%s: the rows of %s do not rise", res[["path"]], what)
      )
    } else if (!ascending && unique_ok && anyDuplicated(rows)) {
      acc$add(
        res[["path"]],
        "rows",
        sprintf("%s: a row of %s is there twice", res[["path"]], what)
      )
    }
  }
  codes_ok <- function(res, codes, n_levels, what) {
    if (is.null(codes)) {
      return(invisible(NULL))
    }
    if (length(codes) && max(codes) >= n_levels) {
      acc$add(
        res[["path"]],
        "codes",
        sprintf(
          "%s: %s has a code %s, but there are only %d levels",
          res[["path"]],
          what,
          format(max(codes)),
          n_levels
        )
      )
      return(invisible(FALSE))
    }
    invisible(TRUE)
  }
  length_ok <- function(res, x, want, what) {
    if (!is.null(x) && length(x) != want) {
      acc$add(
        res[["path"]],
        "shape",
        sprintf(
          "%s: %s has %d values, expected %d",
          res[["path"]],
          what,
          length(x),
          want
        )
      )
      return(FALSE)
    }
    TRUE
  }

  # every array's size follows from its shape
  for (r in cnx_collect_resources(manifest)) {
    cnx_check_array_size(acc, r)
  }

  # cell names
  nm <- read(manifest[["cells"]][["names"]], "text")
  if (!is.null(nm)) {
    length_ok(manifest[["cells"]][["names"]], nm, n, "the list of cell names")
    if (anyDuplicated(nm)) {
      acc$add(
        manifest[["cells"]][["names"]][["path"]],
        "text",
        "the cell names are not unique"
      )
    }
  }

  # metadata columns
  for (m in manifest[["meta"]]) {
    x <- read(m[["res"]])
    if (is.null(x)) {
      next
    }
    if (
      !length_ok(m[["res"]], x, n, sprintf("column %s", deparse(m[["name"]])))
    ) {
      next
    }
    if (identical(m[["kind"]], "categorical")) {
      lv <- tryCatch(
        cnx_meta_level_names(dir, m),
        error = function(e) NULL
      )
      if (is.null(lv)) {
        acc$add(
          m[["res"]][["path"]],
          "text",
          sprintf("column %s: its levels cannot be read", deparse(m[["name"]]))
        )
        next
      }
      if (
        !isTRUE(codes_ok(
          m[["res"]],
          x,
          length(lv),
          sprintf("column %s", deparse(m[["name"]]))
        ))
      ) {
        next
      }
      counts <- unlist(m[["counts"]])
      if (
        !identical(
          as.numeric(counts),
          as.numeric(tabulate(x + 1L, nbins = length(lv)))
        )
      ) {
        acc$add(
          m[["res"]][["path"]],
          "counts",
          sprintf(
            "column %s: the counts in the manifest are not the counts of the codes",
            deparse(m[["name"]])
          )
        )
      }
    } else {
      fin <- x[is.finite(x)]
      lo <- m[["min"]]
      hi <- m[["max"]]
      if (length(fin) && !is.null(lo) && !is.null(hi)) {
        if (
          signif(cnx_round_f32(min(fin)), 9) != lo ||
            signif(cnx_round_f32(max(fin)), 9) != hi
        ) {
          acc$add(
            m[["res"]][["path"]],
            "range",
            sprintf(
              "column %s: min and max in the manifest are not those of the values",
              deparse(m[["name"]])
            )
          )
        }
      }
    }
  }

  # projections
  for (p in manifest[["projections"]]) {
    shp <- unlist(p[["res"]][["shape"]])
    if (length(shp) != 2L || shp[1] != n || shp[2] != p[["dims"]]) {
      acc$add(
        p[["res"]][["path"]],
        "shape",
        sprintf(
          "projection %s: its shape is [%s], expected [%d, %d]",
          deparse(p[["name"]]),
          paste(shp, collapse = ", "),
          n,
          p[["dims"]]
        )
      )
    }
  }

  # expression
  for (e in manifest[["expression"]]) {
    cnx_full_expression(dir, manifest, e, acc, n)
  }

  # spatial
  for (s in manifest[["spatial"]][["sections"]]) {
    rows <- read(s[["rows"]])
    rows_ok(s[["rows"]], rows, sprintf("section %s", deparse(s[["name"]])))
    xy <- read(s[["xy"]])
    if (!is.null(xy) && !is.null(rows)) {
      length_ok(s[["xy"]], xy[, 1], length(rows), "the positions")
    }
    for (pic in s[["images"]]) {
      if (identical(pic[["kind"]], "tiled")) {
        cnx_full_tiled(dir, pic, acc, read)
        next
      }
      for (lv in pic[["levels"]]) {
        f <- file.path(dir, lv[["res"]][["path"]])
        if (!file.exists(f)) {
          next
        }
        info <- tryCatch(cnx_image_info(f), error = function(e) NULL)
        if (is.null(info)) {
          acc$add(
            lv[["res"]][["path"]],
            "image",
            sprintf("%s is not a PNG or JPEG picture", lv[["res"]][["path"]])
          )
        } else if (
          info$width != lv[["width"]] || info$height != lv[["height"]]
        ) {
          acc$add(
            lv[["res"]][["path"]],
            "image",
            sprintf(
              "%s is %d x %d pixels, the manifest says %d x %d",
              lv[["res"]][["path"]],
              info$width,
              info$height,
              lv[["width"]],
              lv[["height"]]
            )
          )
        }
      }
    }
    b <- s[["boundaries"]]
    if (!is.null(b)) {
      parts <- read(b[["res"]], "graph")
      if (!is.null(parts)) {
        rows_ok(
          b[["res"]],
          parts$cell,
          "the cells of the polygons",
          ascending = FALSE,
          unique_ok = FALSE
        )
        st <- parts$start
        if (
          length(st) < 1L ||
            st[1] != 0 ||
            any(diff(st) < 0) ||
            st[length(st)] != length(parts$xy) / 2
        ) {
          acc$add(
            b[["res"]][["path"]],
            "graph",
            sprintf(
              "%s: the polygon starts do not fit the vertices",
              b[["res"]][["path"]]
            )
          )
        }
      }
    }
  }

  # trajectories
  for (t in manifest[["trajectories"]]) {
    rows <- read(t[["rows"]])
    rows_ok(t[["rows"]], rows, sprintf("trajectory %s", deparse(t[["name"]])))
    if (!is.null(rows)) {
      length_ok(
        t[["pseudotime"]][["res"]],
        read(t[["pseudotime"]][["res"]]),
        length(rows),
        "the pseudotime"
      )
      st <- t[["state"]]
      if (!is.null(st) && !is.null(st[["res"]])) {
        codes <- read(st[["res"]])
        if (length_ok(st[["res"]], codes, length(rows), "the states")) {
          lv <- tryCatch(cnx_meta_level_names(dir, st), error = function(e) {
            NULL
          })
          if (!is.null(lv)) {
            codes_ok(st[["res"]], codes, length(lv), "the states")
          }
        }
      }
    }
  }

  # immune
  for (r in manifest[["immune"]][["receptors"]]) {
    rows <- read(r[["rows"]])
    rows_ok(r[["rows"]], rows, sprintf("the %s cells", r[["receptor"]]))
    for (d in names(r[["clones"]])) {
      ids <- read(r[["clones"]][[d]])
      if (
        !is.null(ids) &&
          length_ok(
            r[["clones"]][[d]],
            ids,
            length(rows),
            sprintf("the %s clones", d)
          )
      ) {
        k <- r[["n_clones"]][[d]]
        if (any(ids >= k, na.rm = TRUE)) {
          acc$add(
            r[["clones"]][[d]][["path"]],
            "codes",
            sprintf(
              "%s: a clone number is not below the %d clones",
              r[["clones"]][[d]][["path"]],
              k
            )
          )
        }
      }
    }
  }

  # HLA networks
  for (ch in manifest[["hla"]][["chains"]]) {
    if (!identical(ch[["status"]], "ok")) {
      next
    }
    g <- read(ch[["graph"]], "graph")
    mem <- read(ch[["members"]], "graph")
    nodes <- ch[["n_nodes"]]
    if (!is.null(g)) {
      length_ok(ch[["graph"]], g$count, nodes, "the node counts")
      length_ok(ch[["graph"]], g$comp, nodes, "the components")
      length_ok(ch[["graph"]], g$xy, 2 * nodes, "the layout")
      if (
        length(g$edges) != 2 * ch[["n_edges"]] ||
          (length(g$edges) && max(g$edges) >= nodes)
      ) {
        acc$add(
          ch[["graph"]][["path"]],
          "graph",
          sprintf(
            "%s: an edge ends at a node that is not there",
            ch[["graph"]][["path"]]
          )
        )
      }
    }
    if (!is.null(mem)) {
      st <- mem$start
      if (
        length(st) != nodes + 1L ||
          st[1] != 0 ||
          any(diff(st) < 0) ||
          st[length(st)] != length(mem$rows)
      ) {
        acc$add(
          ch[["members"]][["path"]],
          "graph",
          sprintf(
            "%s: the node starts do not fit the member rows",
            ch[["members"]][["path"]]
          )
        )
      } else {
        rows_ok(
          ch[["members"]],
          mem$rows,
          "the members",
          ascending = FALSE,
          unique_ok = FALSE
        )
      }
    }
  }

  # Trekker
  tk <- manifest[["trekker"]]
  if (!is.null(tk)) {
    rows <- read(tk[["rows"]])
    rows_ok(tk[["rows"]], rows, "the nuclei", ascending = FALSE)
    for (what in c("cluster", "type")) {
      codes <- read(tk[[what]][["res"]])
      if (
        !is.null(rows) &&
          length_ok(tk[[what]][["res"]], codes, length(rows), what)
      ) {
        lv <- tryCatch(
          cnx_meta_level_names(dir, tk[[what]]),
          error = function(e) NULL
        )
        if (!is.null(lv)) {
          codes_ok(tk[[what]][["res"]], codes, length(lv), what)
        }
      }
    }
  }

  # tables
  for (t in manifest[["tables"]]) {
    f <- file.path(dir, t[["res"]][["path"]])
    if (!file.exists(f)) {
      next
    }
    data <- tryCatch(qs2::qs_read(f), error = function(e) e)
    if (inherits(data, "error")) {
      acc$add(
        t[["res"]][["path"]],
        "table",
        sprintf(
          "%s cannot be read: %s",
          t[["res"]][["path"]],
          conditionMessage(data)
        )
      )
    } else if (
      is.data.frame(data) &&
        !is.null(t[["n_rows"]]) &&
        nrow(data) != t[["n_rows"]]
    ) {
      acc$add(
        t[["res"]][["path"]],
        "table",
        sprintf(
          "%s has %d rows, the manifest says %d",
          t[["res"]][["path"]],
          nrow(data),
          t[["n_rows"]]
        )
      )
    }
  }
  invisible(NULL)
}

# The gene index against the chunks of one feature space: each gene's record
# decodes to as many rows as the index says, the rows rise inside the cells,
# and the largest value and the mean are those of the values.
cnx_full_expression <- function(dir, manifest, e, acc, n) {
  fs <- cnx_expr_open(dir, manifest, e[["id"]])
  idx <- tryCatch(cnx_expr_index(fs), error = function(err) NULL)
  genes <- tryCatch(cnx_expr_genes(fs), error = function(err) NULL)
  if (is.null(idx) || is.null(genes)) {
    acc$add(
      e[["index"]][["path"]],
      "index",
      sprintf(
        "feature space %s: the gene index or the gene names cannot be read",
        e[["id"]]
      )
    )
    return(invisible(NULL))
  }
  g <- e[["n_genes"]]
  if (length(genes) != g || length(idx[["nnz"]]) != g) {
    acc$add(
      e[["genes"]][["path"]],
      "index",
      sprintf(
        "feature space %s: %d gene names and %d index rows for %d genes",
        e[["id"]],
        length(genes),
        length(idx[["nnz"]]),
        g
      )
    )
    return(invisible(NULL))
  }
  if (anyDuplicated(genes)) {
    acc$add(
      e[["genes"]][["path"]],
      "index",
      sprintf("feature space %s: a gene name is there twice", e[["id"]])
    )
  }
  if (any(idx[["nnz"]] > n)) {
    acc$add(
      e[["index"]][["path"]],
      "index",
      sprintf("feature space %s: a gene has more values than cells", e[["id"]])
    )
    return(invisible(NULL))
  }
  has <- idx[["nnz"]] > 0
  if (any(idx[["chunk"]][has] >= e[["n_chunks"]])) {
    acc$add(
      e[["index"]][["path"]],
      "index",
      sprintf(
        "feature space %s: a gene points at a chunk that is not there",
        e[["id"]]
      )
    )
    return(invisible(NULL))
  }
  bad <- new.env(parent = emptyenv())
  bad$rows <- character()
  bad$nnz <- character()
  bad$stats <- character()
  result <- tryCatch(
    {
      cnx_expr_each_gene(fs, seq_len(g), function(i, rows, vals) {
        if (length(rows) != idx[["nnz"]][i]) {
          bad$nnz <- c(bad$nnz, genes[i])
          return(invisible(NULL))
        }
        if (
          length(rows) &&
            (max(rows) >= n || (length(rows) > 1L && any(diff(rows) <= 0)))
        ) {
          bad$rows <- c(bad$rows, genes[i])
        }
        top <- if (length(vals)) max(vals) else 0
        if (length(vals) < n) {
          top <- max(top, 0)
        }
        mean_v <- sum(vals) / n
        if (
          !isTRUE(all.equal(
            cnx_round_f32(top),
            idx[["max"]][i],
            tolerance = 1e-6
          )) ||
            !isTRUE(all.equal(
              cnx_round_f32(mean_v),
              idx[["mean"]][i],
              tolerance = 1e-5
            ))
        ) {
          bad$stats <- c(bad$stats, genes[i])
        }
      })
      NULL
    },
    error = function(err) conditionMessage(err)
  )
  if (!is.null(result)) {
    acc$add(
      e[["index"]][["path"]],
      "index",
      sprintf(
        "feature space %s: the chunks cannot be read: %s",
        e[["id"]],
        result
      )
    )
    return(invisible(NULL))
  }
  say <- function(x) paste(utils::head(x, 3), collapse = ", ")
  if (length(bad$nnz)) {
    acc$add(
      e[["index"]][["path"]],
      "index",
      sprintf(
        "feature space %s: %d genes whose record is not as long as the index says, such as %s",
        e[["id"]],
        length(bad$nnz),
        say(bad$nnz)
      )
    )
  }
  if (length(bad$rows)) {
    acc$add(
      e[["index"]][["path"]],
      "rows",
      sprintf(
        "feature space %s: %d genes with rows that do not rise or leave the cells, such as %s",
        e[["id"]],
        length(bad$rows),
        say(bad$rows)
      )
    )
  }
  if (length(bad$stats)) {
    acc$add(
      e[["index"]][["path"]],
      "index",
      sprintf(
        "feature space %s: %d genes whose maximum or mean in the index is not that of the values, such as %s",
        e[["id"]],
        length(bad$stats),
        say(bad$stats)
      )
    )
  }
  invisible(NULL)
}

#' Check a CNX data set
#'
#' @param path A `.cnx` directory or a `.cnx.tar` file.
#' @param level `"manifest"` checks that the manifest can be read, every listed
#'   file is there with the size it should have and no other file is. `"full"`
#'   also reads every resource: the MD5 of each file, and that codes are levels,
#'   rows rise and stay inside the cells, the gene index agrees with the chunks
#'   and pictures are the size the manifest says.
#' @return A `cnx_validation`: a list with `ok`, `level`, `path` and `problems`,
#'   a table with one row per problem and the columns `resource` (the file it
#'   is about), `check` and `message`.
#' @export
validateCerebro <- function(path, level = c("manifest", "full")) {
  cnx_validate_dir(path, match.arg(level))
}

# A fresh assembly has already checked the schema. Reuse that result only
# for its unchanged manifest. Always inspect the actual destination files.
cnx_validate_dir <- function(path, level, fresh = NULL, inventory = NULL) {
  dir <- cnx_resolve_dataset(path)
  acc <- cnx_problem_set()
  mfile <- file.path(dir, "manifest.json")
  manifest <- NULL
  if (!file.exists(mfile)) {
    acc$add("manifest.json", "manifest", "manifest.json is missing")
  } else {
    manifest <- tryCatch(cnx_read_json(mfile), error = function(e) {
      acc$add(
        "manifest.json",
        "manifest",
        sprintf("manifest.json cannot be read: %s", conditionMessage(e))
      )
      NULL
    })
  }
  if (!is.null(manifest)) {
    if (!identical(manifest[["format"]], CNX_FORMAT)) {
      acc$add(
        "manifest.json",
        "manifest",
        sprintf(
          "the format is %s, not %s",
          deparse(manifest[["format"]]),
          CNX_FORMAT
        )
      )
      manifest <- NULL
    } else if (
      !identical(as.integer(manifest[["version"]]), as.integer(CNX_VERSION))
    ) {
      acc$add(
        "manifest.json",
        "manifest",
        sprintf(
          "the version is %s, this package reads %s",
          manifest[["version"]],
          CNX_VERSION
        )
      )
      manifest <- NULL
    }
  }
  if (!is.null(manifest) && !is.null(fresh)) {
    key <- paste0(CNX_FINGERPRINT_PREFIX, unname(tools::md5sum(mfile)))
    if (!identical(key, fresh)) {
      acc$add("manifest.json", "manifest", "manifest changed after assembly")
      manifest <- NULL
    }
  }
  if (!is.null(manifest) && is.null(fresh)) {
    schema_problems <- cnx_schema_check(manifest)
    if (!length(schema_problems)) {
      schema_problems <- c(
        cnx_tiled_problems(manifest),
        cnx_preset_problems(manifest)
      )
    }
    for (msg in schema_problems) {
      acc$add("manifest.json", "schema", msg)
    }
    if (length(schema_problems)) {
      manifest <- NULL
    }
  }
  if (!is.null(manifest)) {
    files <- cnx_file_problems(dir, manifest, inventory = inventory)
    for (i in seq_len(nrow(files))) {
      acc$add(files$resource[i], files$check[i], files$message[i])
    }
    cnx_check_links(manifest, acc)
    if (level == "full") {
      cnx_check_hashes(dir, manifest, acc)
      cnx_full_checks(dir, manifest, acc)
    }
  }
  problems <- acc$table()
  structure(
    list(
      ok = nrow(problems) == 0L,
      level = level,
      path = dir,
      problems = problems
    ),
    class = "cnx_validation"
  )
}

# The MD5 of every file that is there and the right size.
cnx_check_hashes <- function(dir, manifest, acc) {
  res <- cnx_expand_trees(
    dir,
    c(
      cnx_collect_resources(manifest),
      cnx_chunk_resources(dir, manifest)$resources
    )
  )$resources
  for (r in res) {
    f <- file.path(dir, r$path)
    if (is.na(r$hash) || !file.exists(f) || file.size(f) != r$bytes) {
      next
    }
    if (!identical(paste0("md5:", unname(tools::md5sum(f))), r$hash)) {
      acc$add(
        r$path,
        "hash",
        sprintf(
          "content differs: %s does not have the MD5 the manifest gives",
          r$path
        )
      )
    }
  }
  invisible(NULL)
}

#' @export
#' @noRd
print.cnx_validation <- function(x, ...) {
  if (x$ok) {
    cat("<cnx_validation> ", x$level, " level: no problem\n", sep = "")
  } else {
    cat(
      "<cnx_validation> ",
      x$level,
      " level: ",
      nrow(x$problems),
      " problem(s)\n",
      sep = ""
    )
    p <- utils::head(x$problems, 20L)
    cat(paste0("  [", p$check, "] ", p$message), sep = "\n")
    if (nrow(x$problems) > nrow(p)) {
      cat("  ...\n")
    }
  }
  invisible(x)
}
