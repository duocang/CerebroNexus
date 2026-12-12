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
  columns <- unlist(params$columns, use.names = FALSE)
  known <- c(VAPP_TABLE_CELL, dataset$meta_names())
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
  list(rows = rows, columns = columns, format = format)
}

# What goes into the key: the rows only as their hash.
vapp_table_key_parts <- function(canonical) {
  list(
    rows = rlang::hash(canonical$rows),
    columns = as.list(canonical$columns),
    format = canonical$format
  )
}

# The table: a column per name asked for, the cell names under their own
# header, categorical columns as their level names.
vapp_table_frame <- function(dataset, canonical) {
  rows <- canonical$rows
  cols <- lapply(canonical$columns, function(name) {
    if (identical(name, VAPP_TABLE_CELL)) {
      return(dataset$cell_names()[rows + 1L])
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
