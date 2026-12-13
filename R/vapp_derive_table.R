# The `selection_table` derived value (spec 9.3): the selected cells with the
# chosen columns, as a CSV or an Excel file. Big selections are why R does it:
# the page shows the rows in view and asks for the file only when it is wanted.

# The name that stands for the cell names among the columns.
VAPP_TABLE_CELL <- "@cell"
VAPP_TABLE_FORMATS <- c("csv", "xlsx")
# Excel's own limit of rows below the header.
VAPP_XLSX_MAX_ROWS <- 1048575L

# The selected rows (0-based, ascending) of a selection as the page sent it
# (`{n, enc, data}`, spec 9.2).
vapp_decode_selection <- function(selection, n_cells) {
  bad <- function(message) {
    vapp_derive_error(message, "vapp_derive_bad_params")
  }
  n <- selection$n
  enc <- selection$enc
  if (!is.numeric(n) || length(n) != 1L || !identical(as.integer(n), n_cells)) {
    bad("the selection is not over the cells of this data set")
  }
  if (
    !is.character(selection$data) ||
      length(selection$data) != 1L ||
      !is.character(enc) ||
      length(enc) != 1L
  ) {
    bad("the selection needs `enc` and `data`")
  }
  bytes <- jsonlite::base64_dec(selection$data)
  if (identical(enc, "rows")) {
    if (length(bytes) %% 4L != 0L) {
      bad("the selected rows are not whole numbers")
    }
    rows <- readBin(bytes, "integer", n = length(bytes) %/% 4L, size = 4L)
    ok <- !anyNA(rows) &&
      all(rows >= 0L & rows < n_cells) &&
      (length(rows) < 2L || all(diff(rows) > 0L))
    if (!ok) {
      bad("the selected rows are out of order or out of range")
    }
    return(rows)
  }
  if (identical(enc, "bits")) {
    if (length(bytes) != (n_cells + 7L) %/% 8L) {
      bad("the selection bitmap has the wrong size")
    }
    bits <- as.logical(rawToBits(bytes))
    if (any(bits[-seq_len(n_cells)])) {
      bad("the selection bitmap has bits beyond the cells")
    }
    return(which(bits[seq_len(n_cells)]) - 1L)
  }
  bad("the selection encoding is neither rows nor bits")
}

# The expression columns of a table: `{space, columns: {<name>: [genes]}}`, each
# column the mean over its genes in the selected cells (a single gene is its own
# mean). The names must not be the name of a metadata column.
vapp_table_expression <- function(expression, dataset) {
  if (is.null(expression)) {
    return(NULL)
  }
  bad <- function(message) {
    vapp_derive_error(message, "vapp_derive_bad_params")
  }
  columns <- expression$columns
  if (
    !is.list(expression) ||
      !is.list(columns) ||
      length(columns) == 0L ||
      is.null(names(columns)) ||
      !all(nzchar(names(columns)))
  ) {
    bad("`expression` needs a feature space and named columns of genes")
  }
  columns <- lapply(columns, function(genes) {
    genes <- unlist(genes, use.names = FALSE)
    if (!is.character(genes) || length(genes) == 0L || anyNA(genes)) {
      bad("each expression column needs a list of gene names")
    }
    genes
  })
  taken <- c(VAPP_TABLE_CELL, dataset$meta_names())
  if (any(names(columns) %in% taken)) {
    bad(sprintf(
      "an expression column has the name of another column: %s",
      paste(intersect(names(columns), taken), collapse = ", ")
    ))
  }
  list(
    space = vapp_expression_space(expression$space, dataset),
    columns = columns
  )
}

vapp_table_canonical <- function(params, dataset) {
  bad <- function(message) {
    vapp_derive_error(message, "vapp_derive_bad_params")
  }
  if (!is.list(params$selection)) {
    bad("`selection` must be an object")
  }
  rows <- vapp_decode_selection(params$selection, dataset$n_cells)
  if (length(rows) == 0L) {
    bad("nothing is selected")
  }
  expression <- vapp_table_expression(params$expression, dataset)
  columns <- unlist(params$columns, use.names = FALSE)
  known <- c(VAPP_TABLE_CELL, dataset$meta_names(), names(expression$columns))
  if (!is.character(columns) || length(columns) == 0L || anyNA(columns)) {
    bad("`columns` must be a list of column names")
  }
  columns <- unique(columns)
  if (!all(columns %in% known)) {
    bad(sprintf(
      "the data set has no column %s",
      paste(columns[!columns %in% known], collapse = ", ")
    ))
  }
  format <- params$format
  if (
    !is.character(format) ||
      length(format) != 1L ||
      !format %in% VAPP_TABLE_FORMATS
  ) {
    bad("`format` must be csv or xlsx")
  }
  if (identical(format, "xlsx") && length(rows) > VAPP_XLSX_MAX_ROWS) {
    bad(sprintf(
      "Excel files hold %s rows at most; use csv",
      format(VAPP_XLSX_MAX_ROWS, big.mark = ",")
    ))
  }
  list(rows = rows, columns = columns, format = format, expression = expression)
}

# What goes into the key: the rows only as their hash.
vapp_table_key_parts <- function(canonical) {
  parts <- list(
    rows = rlang::hash(canonical$rows),
    columns = as.list(canonical$columns),
    format = canonical$format
  )
  # a table without expression columns keeps the key it always had
  if (!is.null(canonical$expression)) {
    parts$expression <- canonical$expression
  }
  parts
}

# The table: a column per name asked for, the cell names under their own
# header, categorical columns as their level names.
vapp_table_frame <- function(dataset, canonical) {
  rows <- canonical$rows
  cols <- lapply(canonical$columns, function(name) {
    if (identical(name, VAPP_TABLE_CELL)) {
      return(dataset$cell_names()[rows + 1L])
    }
    genes <- canonical$expression$columns[[name]]
    if (!is.null(genes)) {
      return(dataset$expression_mean(
        genes,
        rows = rows,
        expr = canonical$expression$space
      ))
    }
    x <- dataset$meta(name, rows)
    if (is.factor(x)) as.character(x) else x
  })
  names(cols) <- ifelse(
    canonical$columns == VAPP_TABLE_CELL,
    "barcode",
    canonical$columns
  )
  as.data.frame(cols, check.names = FALSE, stringsAsFactors = FALSE)
}

vapp_table_write <- function(frame, file, format) {
  if (identical(format, "xlsx")) {
    writexl::write_xlsx(frame, file)
  } else {
    # a binary connection, so that the lines end the same way on every system
    con <- file(file, "wb")
    on.exit(close(con), add = TRUE)
    utils::write.csv(frame, con, row.names = FALSE, na = "", eol = "\n")
  }
  invisible(file)
}
