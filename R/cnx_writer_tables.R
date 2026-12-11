# Tables for R and gene lists (spec 4.11): add_table() and add_gene_lists().
# A table is one qs2 file that only R pages read; the browser never fetches it.

# The `kind`s of table, and the names of the fields that identify one of the
# kind (its `key`).
CNX_TABLE_KINDS <- list(
  marker_genes = c("method", "group"),
  enriched_pathways = c("method", "group"),
  most_expressed_genes = "group",
  immune_repertoire = "sample",
  hla_typing = character(),
  tree = "group",
  extra_table = "name",
  extra_plot = "name",
  experiment = character(),
  parameters = character(),
  technical_info = character(),
  samples = character()
)

# Kinds that may hold what no other table may: a ggplot object (its plot
# environment is part of it) and a phylo tree (spec 4.11).
CNX_TABLE_OBJECT_KINDS <- list(
  extra_plot = c("gg", "ggplot"),
  tree = "phylo"
)

CNX_TABLE_STATUS <- c(
  "ok",
  "no_markers_found",
  "no_pathways_found",
  "no_gene_sets_enriched"
)

# TRUE if `x` holds an environment, a function or an R6 object where it is not
# allowed. Walks lists and attributes; S4 objects through their slots.
cnx_table_has_code <- function(x, depth = 0L) {
  if (depth > 20L) {
    return(FALSE)
  }
  if (is.environment(x) || is.function(x) || inherits(x, "R6")) {
    return(TRUE)
  }
  if (isS4(x) && !is.environment(x)) {
    for (s in methods::slotNames(x)) {
      if (cnx_table_has_code(methods::slot(x, s), depth + 1L)) {
        return(TRUE)
      }
    }
  }
  if (is.list(x)) {
    for (el in x) {
      if (cnx_table_has_code(el, depth + 1L)) {
        return(TRUE)
      }
    }
  }
  at <- attributes(x)
  if (length(at)) {
    for (a in at) {
      if (cnx_table_has_code(a, depth + 1L)) {
        return(TRUE)
      }
    }
  }
  FALSE
}

cnx_table_check_key <- function(kind, key) {
  want <- CNX_TABLE_KINDS[[kind]]
  bad <- function(why) {
    cnx_abort(
      sprintf("table %s: %s", kind, why),
      class = "cnx_bad_table"
    )
  }
  if (is.null(key)) {
    key <- list()
  }
  if (!is.list(key) && is.character(key) && !is.null(names(key))) {
    key <- as.list(key)
  }
  if (!is.list(key) || (length(key) && is.null(names(key)))) {
    bad("`key` must be a named list")
  }
  if (!setequal(names(key), want) || length(key) != length(want)) {
    bad(
      sprintf(
        "its key is %s; got %s",
        if (length(want)) paste(want, collapse = " and ") else "nothing",
        if (length(key)) paste(names(key), collapse = " and ") else "nothing"
      )
    )
  }
  key <- key[want]
  for (k in want) {
    v <- key[[k]]
    if (!is.character(v) || length(v) != 1L || is.na(v) || !nzchar(v)) {
      bad(sprintf("key field %s must be one non-empty string", k))
    }
  }
  key
}

cnx_w_add_table <- function(st) {
  function(
    kind,
    key = NULL,
    data,
    status = "ok",
    metric = NULL,
    group_by = NULL
  ) {
    cnx_guard(st, sprintf("add_table(%s)", deparse(kind)), {
      if (
        !is.character(kind) ||
          length(kind) != 1L ||
          !(kind %in% names(CNX_TABLE_KINDS))
      ) {
        cnx_abort(
          sprintf(
            "unknown table kind %s; the kinds are %s",
            deparse(kind),
            paste(names(CNX_TABLE_KINDS), collapse = ", ")
          ),
          class = "cnx_bad_table"
        )
      }
      key <- cnx_table_check_key(kind, key)
      label <- paste(c(kind, unlist(key)), collapse = "/")
      cnx_claim_name(st, "table", label)
      tid <- cnx_next_id(st, "table")
      if (
        !(is.character(status) &&
          length(status) == 1L &&
          status %in% CNX_TABLE_STATUS)
      ) {
        cnx_abort(
          sprintf(
            "table %s: status must be one of %s",
            label,
            paste(CNX_TABLE_STATUS, collapse = ", ")
          ),
          class = "cnx_bad_table"
        )
      }
      for (field in list(metric, group_by)) {
        if (
          !is.null(field) &&
            (!is.character(field) || length(field) != 1L || is.na(field))
        ) {
          cnx_abort(
            sprintf("table %s: metric and group_by must be one string", label),
            class = "cnx_bad_table"
          )
        }
      }
      allowed <- CNX_TABLE_OBJECT_KINDS[[kind]]
      if (is.null(allowed) || !inherits(data, allowed)) {
        if (cnx_table_has_code(data)) {
          cnx_abort(
            sprintf(
              "table %s holds an environment, a function or an R6 object; only a data frame or plain lists may go in a table",
              label
            ),
            class = "cnx_bad_table"
          )
        }
      }
      if (is.null(allowed) && !is.data.frame(data) && !is.list(data)) {
        cnx_abort(
          sprintf("table %s must be a data frame or a list", label),
          class = "cnx_bad_table"
        )
      }
      if (!is.null(allowed) && !inherits(data, allowed)) {
        cnx_abort(
          sprintf(
            "table %s must be a %s object",
            label,
            allowed[length(allowed)]
          ),
          class = "cnx_bad_table"
        )
      }
      path <- sprintf("tables/%s.qs2", tid)
      dir.create(file.path(st$tmp, "tables"), showWarnings = FALSE)
      qs2::qs_save(data, file.path(st$tmp, path), nthreads = 1L)
      res <- cnx_describe_file(st$tmp, path, "qs2")
      entry <- list(
        id = tid,
        kind = kind,
        key = if (length(key)) key else NULL,
        status = status,
        metric = metric,
        group_by = group_by,
        n_rows = if (is.data.frame(data)) nrow(data) else NULL,
        columns = if (is.data.frame(data)) I(names(data)) else NULL,
        res = res
      )
      st$parts$tables[[length(st$parts$tables) + 1L]] <- entry
      invisible(tid)
    })
  }
}

cnx_w_add_gene_lists <- function(st) {
  function(lists) {
    cnx_guard(st, "add_gene_lists()", {
      if (!is.null(st$parts$gene_lists)) {
        cnx_abort("gene lists were already written", class = "cnx_bad_table")
      }
      if (is.null(lists) || !length(lists)) {
        return(invisible(NULL))
      }
      if (
        !is.list(lists) ||
          is.null(names(lists)) ||
          anyNA(names(lists)) ||
          any(!nzchar(names(lists))) ||
          anyDuplicated(names(lists))
      ) {
        cnx_abort(
          "gene lists must be a named list with unique, non-empty names",
          class = "cnx_bad_table"
        )
      }
      lists <- lapply(names(lists), function(nm) {
        v <- lists[[nm]]
        if (!is.character(v) || anyNA(v)) {
          cnx_abort(
            sprintf(
              "gene list %s must be a character vector without NA",
              deparse(nm)
            ),
            class = "cnx_bad_table"
          )
        }
        I(unname(v))
      }) |>
        stats::setNames(names(lists))
      st$parts$gene_lists <- cnx_write_json(st$tmp, "gene_lists.json", lists)
      invisible(NULL)
    })
  }
}
