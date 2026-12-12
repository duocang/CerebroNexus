# Reading the tables a user attaches (spec 6.6.7): extra tables and the marker
# gene tables they bring. Every cell is read as text first; a column becomes
# numbers only when no value changes in the conversion (a leading zero, a hex
# number or too many digits keep the whole column as text). A file that cannot
# be read stops the step with the file's name and, where the file says it, the
# line.

# Largest file and most rows a marker table may have.
ENG_ATTACH_MAX_BYTES <- 100 * 1024^2
ENG_ATTACH_MAX_ROWS <- 1e6

eng_bad_attachment <- function(file, message, line = NULL) {
  eng_abort(
    sprintf(
      "%s: %s%s",
      basename(file),
      if (!is.null(line)) sprintf("line %d: ", line) else "",
      message
    ),
    class = "eng_bad_attachment",
    file = file,
    line = line
  )
}

# The lower-case extension of a file, without surrounding spaces.
eng_attach_extension <- function(file) {
  tolower(tools::file_ext(trimws(file)))
}

# The separator from the header line: tab, comma or semicolon, whichever the
# line has most (`.tsv` is always tab).
eng_table_delimiter <- function(path, extension) {
  if (identical(extension, "tsv")) {
    return("\t")
  }
  line <- readLines(path, n = 1L, warn = FALSE)
  candidates <- if (identical(extension, "csv")) {
    c(",", ";", "\t")
  } else {
    c("\t", ",", ";")
  }
  chars <- strsplit(paste(line, collapse = ""), "", fixed = TRUE)[[1L]]
  counts <- vapply(candidates, function(s) sum(chars == s), 0)
  if (!any(counts > 0)) candidates[[1L]] else candidates[[which.max(counts)]]
}

eng_table_numeric_column <- function(values, dec = ".") {
  text <- trimws(values)
  present <- text[!is.na(text) & !text %in% c("", "NA")]
  if (!length(present) || any(grepl("^[+-]?0[0-9xX]", present))) {
    return(values)
  }
  converted <- utils::type.convert(
    text,
    as.is = TRUE,
    na.strings = c("", "NA"),
    dec = dec,
    numerals = "no.loss"
  )
  if (is.numeric(converted)) converted else values
}

eng_table_type_columns <- function(table, dec = ".") {
  for (name in names(table)) {
    if (is.character(table[[name]])) {
      table[[name]] <- eng_table_numeric_column(table[[name]], dec)
    }
  }
  table
}

# The first line whose quotes are never closed, or NULL. An odd number of
# quotes in the file means one is never closed and would swallow the rows
# after it.
eng_table_open_quote <- function(path) {
  lines <- readLines(path, warn = FALSE)
  quotes <- vapply(
    gregexpr('"', lines, fixed = TRUE),
    function(m) sum(m > 0L),
    0L
  )
  state <- cumsum(quotes) %% 2L
  if (!length(state) || state[[length(state)]] == 0L) {
    return(NULL)
  }
  closed <- which(state == 0L)
  if (length(closed)) max(closed) + 1L else 1L
}

# A delimited file as text. A tab file is read without quote handling, so a
# stray quote does not swallow rows.
eng_table_read_delimited <- function(path, separator) {
  tab <- identical(separator, "\t")
  quote <- if (tab) "" else "\""
  if (!tab) {
    at <- eng_table_open_quote(path)
    if (!is.null(at)) {
      eng_bad_attachment(path, "a quote is not closed", at)
    }
  }
  fields <- utils::count.fields(
    path,
    sep = separator,
    quote = quote,
    blank.lines.skip = FALSE,
    comment.char = ""
  )
  if (!length(fields) || is.na(fields[[1L]])) {
    return(data.frame())
  }
  wrong <- which(!is.na(fields) & fields != 0L & fields != fields[[1L]])
  if (length(wrong)) {
    eng_bad_attachment(
      path,
      sprintf(
        "%d fields, the header has %d",
        fields[[wrong[[1L]]]],
        fields[[1L]]
      ),
      wrong[[1L]]
    )
  }
  table <- withCallingHandlers(
    utils::read.table(
      path,
      header = TRUE,
      sep = separator,
      quote = quote,
      colClasses = "character",
      na.strings = character(),
      stringsAsFactors = FALSE,
      check.names = FALSE,
      comment.char = "",
      blank.lines.skip = TRUE
    ),
    warning = function(w) invokeRestart("muffleWarning")
  )
  if (tab) {
    unquote <- function(values) {
      quoted <- grepl('^".*"$', values)
      values[quoted] <- gsub(
        '""',
        '"',
        substr(values[quoted], 2L, nchar(values[quoted]) - 1L),
        fixed = TRUE
      )
      values
    }
    names(table) <- unquote(names(table))
    table[] <- lapply(table, unquote)
  }
  table
}

# The names of the sheets of a workbook.
eng_table_sheets <- function(path) {
  eng_need_package("readxl", "to read Excel tables")
  tryCatch(
    readxl::excel_sheets(path),
    error = function(e) {
      eng_bad_attachment(path, paste("not a workbook:", conditionMessage(e)))
    }
  )
}

# One table of a file as a data frame: `sheet` picks the sheet of a workbook
# (the first when NULL). Types of an Excel sheet are guessed from every row.
# `limits` refuses files over the size and row limits.
eng_read_table <- function(path, sheet = NULL, limits = FALSE) {
  if (!file.exists(path) || dir.exists(path)) {
    eng_bad_attachment(path, "the file is not there")
  }
  extension <- eng_attach_extension(path)
  excel <- extension %in% c("xls", "xlsx", "xlsm")
  if (!(excel || extension %in% c("csv", "tsv", "txt"))) {
    eng_bad_attachment(
      path,
      sprintf(
        "tables are CSV, TSV, TXT, XLS, XLSX or XLSM files%s",
        if (nzchar(extension)) paste0(", not .", extension) else ""
      )
    )
  }
  if (limits && file.size(path) > ENG_ATTACH_MAX_BYTES) {
    eng_bad_attachment(
      path,
      sprintf("the file is over %d MiB", ENG_ATTACH_MAX_BYTES / 1024^2)
    )
  }
  table <- if (excel) {
    sheets <- eng_table_sheets(path)
    sheet <- sheet %||% sheets[[1L]]
    if (!(sheet %in% sheets)) {
      eng_bad_attachment(
        path,
        sprintf(
          "there is no sheet %s; the sheets are %s",
          deparse(sheet),
          paste(sheets, collapse = ", ")
        )
      )
    }
    tryCatch(
      eng_table_type_columns(as.data.frame(
        readxl::read_excel(path, sheet = sheet, guess_max = 1048576L),
        stringsAsFactors = FALSE
      )),
      error = function(e) {
        eng_bad_attachment(
          path,
          sprintf("sheet %s: %s", deparse(sheet), conditionMessage(e))
        )
      }
    )
  } else {
    separator <- eng_table_delimiter(path, extension)
    eng_table_type_columns(
      eng_table_read_delimited(path, separator),
      dec = if (identical(separator, ";")) "," else "."
    )
  }
  if (limits && nrow(table) > ENG_ATTACH_MAX_ROWS) {
    eng_bad_attachment(
      path,
      sprintf(
        "more than %s rows",
        format(ENG_ATTACH_MAX_ROWS, scientific = FALSE)
      )
    )
  }
  table
}

# The display name of an attached table: the name the recipe gives, else the
# file name without its extension (a workbook's sheets are "<workbook> ·
# <sheet>"); a name already taken gets " 2", " 3"...
eng_table_name <- function(entry_name, path, sheet, taken) {
  name <- entry_name
  if (is.null(name) || is.na(name) || !nzchar(name)) {
    base <- tools::file_path_sans_ext(basename(trimws(path)))
    name <- if (eng_attach_extension(path) %in% c("xls", "xlsx", "xlsm")) {
      paste0(base, " · ", sheet %||% eng_table_sheets(path)[[1L]])
    } else {
      base
    }
    if (!nzchar(name)) name <- "Table"
  }
  candidate <- name
  suffix <- 2L
  while (candidate %in% taken) {
    candidate <- paste(name, suffix)
    suffix <- suffix + 1L
  }
  candidate
}
