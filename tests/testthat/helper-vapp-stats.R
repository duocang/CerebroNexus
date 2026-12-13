# What the tests of the result pages (Marker genes, Enriched pathways, Most
# expressed genes) stand on: the sample data set, a stand-in with tables made
# for the case at hand, and the numeric references of the old implementation
# (tests/reference/stats/<name>/<page>.json, spec 11).

vapp_stats_sample <- function() cnx_open_dataset(vapp_test_sample())

# A data set that holds the given stored tables and group statistics: only
# what the result pages read (`manifest`, `table()`, `group_stats()`).
# `tables`: a list of `list(kind, key, status, n_rows, data)`.
vapp_stats_fake <- function(tables = list(), stats = list(), meta = list()) {
  entries <- lapply(seq_along(tables), function(i) {
    t <- tables[[i]]
    list(
      id = sprintf("%03d", i),
      kind = t$kind,
      key = t$key,
      status = t$status %||% "ok",
      metric = t$metric,
      n_rows = t$n_rows %||% (if (is.data.frame(t$data)) nrow(t$data) else 0L)
    )
  })
  list(
    fingerprint = "cnx1-fake",
    manifest = list(
      tables = entries,
      meta = meta,
      expression = list(list(name = "main", groupstats = list()))
    ),
    table = function(kind, key = NULL) {
      for (t in tables) {
        if (
          identical(t$kind, kind) && identical(as.list(t$key), as.list(key))
        ) {
          return(t$data)
        }
      }
      stop("no such table")
    },
    group_stats = function(group, what = "mean", expr = NULL) stats[[group]]
  )
}

# The reference of one page of a data set.
vapp_stats_ref <- function(name, page) {
  file <- testthat::test_path(
    "..",
    "reference",
    "stats",
    name,
    paste0(page, ".json")
  )
  jsonlite::fromJSON(file, simplifyVector = FALSE)
}

# The signature the reference keeps of a table (tools/reference/capture_stats.R):
# row and column counts and a checksum of each column.
vapp_stats_signature <- function(df) {
  df <- as.data.frame(df, stringsAsFactors = FALSE)
  sig <- lapply(df, function(x) {
    if (is.numeric(x)) {
      v <- x[is.finite(x)]
      list(
        n_na = sum(!is.finite(x)),
        sum = ref_num(sum(v)),
        min = if (length(v)) ref_num(min(v)),
        max = if (length(v)) ref_num(max(v))
      )
    } else {
      s <- as.character(x)
      s[is.na(s)] <- "\001NA"
      list(
        n_na = sum(is.na(x)),
        n_unique = length(unique(s)),
        md5 = digest::digest(
          paste(s, collapse = "\n"),
          algo = "md5",
          serialize = FALSE
        )
      )
    }
  })
  list(nrow = nrow(df), ncol = ncol(df), columns = names(df), checksums = sig)
}

# A data set of the sample folder, opened, or a skip.
vapp_stats_large <- function(name) {
  cnx_open_dataset(ref_sample_file(file.path("cnx", paste0(name, ".cnx"))))
}
