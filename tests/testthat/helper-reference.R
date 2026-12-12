# The numeric references (tests/reference/<name>.json, spec 11): checksums and
# a few fixed values of each sample data set, taken from the old implementation.
# A new reader or writer must reproduce them. The functions that compute a
# checksum are the ones that made the files; they are here so a test can
# compute the same checksum of what the new code returns.

ref_read <- function(name) {
  file <- testthat::test_path("..", "reference", paste0(name, ".json"))
  jsonlite::fromJSON(file, simplifyVector = FALSE)
}

# Where the sample data sets are (not in the repository): the environment
# variable CNX_SAMPLE_DATA, else the usual places. A test skips when it is not
# there.
ref_sample_dir <- function() {
  from_env <- Sys.getenv("CNX_SAMPLE_DATA", unset = "")
  candidates <- c(
    from_env,
    "C:/Users/wangx/Projects/data/large-examples",
    "/mnt/c/Users/wangx/Projects/data/large-examples"
  )
  hit <- candidates[nzchar(candidates) & dir.exists(candidates)]
  if (length(hit)) hit[[1L]] else NA_character_
}

ref_sample_file <- function(path) {
  dir <- ref_sample_dir()
  if (is.na(dir) || !file.exists(file.path(dir, path))) {
    testthat::skip(sprintf("the sample data %s is not on this machine", path))
  }
  file.path(dir, path)
}

ref_num <- function(x) as.numeric(format(x, digits = 12, scientific = FALSE))

ref_num_sig <- function(x) {
  x <- as.numeric(x)
  ok <- !is.na(x)
  v <- x[ok]
  list(
    n = length(x),
    n_na = sum(!ok),
    min = if (length(v)) ref_num(min(v)) else NULL,
    max = if (length(v)) ref_num(max(v)) else NULL,
    sum = if (length(v) && abs(sum(v)) < 1e-9 * sum(abs(v))) {
      0
    } else {
      ref_num(sum(v))
    },
    abs_sum = ref_num(sum(abs(v))),
    wsum = ref_num(sum(v * (seq_along(x)[ok] %% 9973L)))
  )
}

ref_text_sig <- function(x) {
  s <- as.character(x)
  s[is.na(s)] <- "\001NA"
  list(
    n = length(x),
    n_na = sum(is.na(x)),
    n_unique = length(unique(s)),
    md5 = digest::digest(
      paste(s, collapse = "\n"),
      algo = "md5",
      serialize = FALSE
    )
  )
}

# The fields of a stored signature that say the same thing whatever the type
# the column had when it was stored (a group was a factor, the source holds
# text).
ref_expect_column <- function(x, ref, info = "", tolerance = 1e-9) {
  numeric_ref <- ref$type %in% c("numeric", "integer", "logical")
  if (numeric_ref) {
    # a truth value is a column with the levels False and True
    # (Python spells the levels False and True, R spells them FALSE and TRUE)
    if (is.factor(x) && all(toupper(levels(x)) %in% c("FALSE", "TRUE"))) {
      x <- as.numeric(toupper(as.character(x)) == "TRUE")
    }
    got <- ref_num_sig(x)
    for (key in c("n", "n_na", "min", "max", "sum", "abs_sum", "wsum")) {
      testthat::expect_equal(
        got[[key]],
        ref[[key]],
        tolerance = tolerance,
        info = paste(info, key)
      )
    }
  } else {
    # the writer keeps a missing value as the level "N/A"
    if (is.factor(x) && "N/A" %in% levels(x) && ref$n_na > 0) {
      x <- factor(ifelse(x == "N/A", NA_character_, as.character(x)))
    }
    got <- ref_text_sig(x)
    for (key in c("n", "n_na", "n_unique", "md5")) {
      testthat::expect_identical(
        got[[key]],
        ref[[key]],
        info = paste(info, key)
      )
    }
  }
}

# Columns of `meta` that the reference lists under the same name (or the name
# `rename` gives them) have its checksums. Returns how many were compared.
ref_expect_meta <- function(
  meta,
  ref,
  rename = character(),
  tolerance = 1e-9
) {
  compared <- 0L
  for (col in names(meta)) {
    target <- if (col %in% names(rename)) rename[[col]] else col
    if (is.null(ref$meta[[target]]) || target == "cell_barcode") {
      next
    }
    ref_expect_column(
      meta[[col]],
      ref$meta[[target]],
      info = col,
      tolerance = tolerance
    )
    compared <- compared + 1L
  }
  compared
}

ref_expect_projection <- function(m, ref, tolerance = 1e-9) {
  testthat::expect_identical(nrow(m), as.integer(ref$n))
  testthat::expect_identical(ncol(m), as.integer(ref$dims))
  for (i in seq_len(ncol(m))) {
    got <- ref_num_sig(m[, i])
    want <- ref$columns[[i]]
    for (key in c("n", "n_na", "min", "max", "abs_sum")) {
      testthat::expect_equal(got[[key]], want[[key]], tolerance = tolerance)
    }
    # A sum that cancels (centred coordinates) is compared against the size of
    # the values, not against itself.
    # A sum weighted by the row number is added up from 32-bit values, so its
    # rounding grows with the square root of the number of rows.
    for (key in c("sum", "wsum")) {
      scale <- max(want$abs_sum, 1)
      if (key == "wsum") {
        scale <- scale * max(1, 1e-2 * sqrt(want$n))
      }
      testthat::expect_lte(
        abs(got[[key]] - want[[key]]),
        tolerance * scale
      )
    }
  }
}

# The fixed genes of the reference: `expression` is genes x cells.
ref_expect_expression <- function(expression, ref, tolerance = 1e-9) {
  ref <- ref$expression
  testthat::expect_identical(nrow(expression), as.integer(ref$n_genes_total))
  index <- unlist(ref$cell_index_1based)
  for (gene in unlist(ref$genes)) {
    v <- as.numeric(expression[gene, ])
    want <- ref$values[[gene]]
    testthat::expect_identical(sum(v != 0), as.integer(want$nnz), info = gene)
    testthat::expect_equal(
      ref_num(sum(v)),
      want$sum,
      tolerance = tolerance,
      info = gene
    )
    testthat::expect_equal(
      ref_num(max(v)),
      want$max,
      tolerance = tolerance,
      info = gene
    )
    testthat::expect_equal(
      ref_num(v[index]),
      as.numeric(unlist(want$cells)),
      tolerance = tolerance,
      info = gene
    )
    nz <- head(which(v != 0), 5L)
    testthat::expect_identical(
      as.integer(nz),
      as.integer(unlist(want$nz_head$index_1based))
    )
    testthat::expect_equal(
      ref_num(v[nz]),
      as.numeric(unlist(want$nz_head$value)),
      tolerance = tolerance
    )
  }
}

# One section of the reference (`tables$spatial[[name]]`) against a section a
# source returned. The reference keeps y in the frame the old Viewer drew in
# (y up): spots counted in rows downwards are stored negated.
ref_expect_section <- function(section, ref) {
  y <- if (identical(section$y_axis, "down")) {
    -section$xy[, 2L]
  } else {
    section$xy[, 2L]
  }
  for (pair in list(list("x", section$xy[, 1L]), list("y", y))) {
    got <- ref_num_sig(pair[[2]])
    want <- ref$coordinates$columns[[pair[[1]]]]
    for (key in c("n", "min", "max", "sum", "abs_sum", "wsum")) {
      testthat::expect_equal(
        got[[key]],
        want[[key]],
        tolerance = 1e-9,
        info = pair[[1]]
      )
    }
  }
  got <- ref_text_sig(section$cells)
  for (key in c("n", "n_unique", "md5")) {
    testthat::expect_identical(got[[key]], ref$cell_names[[key]], info = key)
  }
}

# A section as the file keeps it against the reference: the file keeps y down,
# the reference keeps y up, so the reference y is the negated stored y. The
# file keeps 32-bit floats, so the sums agree to about 1e-6 of their scale.
# `ref_y_down`: the reference kept the picture pixels as they are (y down, as a
# h5ad frame `pixels_y_negated` is read back), so the stored y is the reference
# y itself.
ref_expect_section_stored <- function(
  ds,
  name,
  ref,
  more_images = FALSE,
  ref_y_down = FALSE
) {
  s <- ds$section(name)
  expect_identical(
    as.integer(s$n),
    as.integer(ref$coordinates$nrow),
    info = name
  )
  expect_identical(nrow(s$xy), as.integer(ref$coordinates$nrow), info = name)
  for (axis in c("x", "y")) {
    v <- s$xy[, if (axis == "x") 1L else 2L]
    if (axis == "y" && !ref_y_down) {
      v <- -v
    }
    got <- ref_num_sig(v)
    want <- ref$coordinates$columns[[axis]]
    scale <- max(want$abs_sum, 1)
    expect_lt(
      abs(got$min - want$min),
      1e-5 * max(abs(want$min), 1),
      label = paste(name, axis, "min")
    )
    expect_lt(
      abs(got$max - want$max),
      1e-5 * max(abs(want$max), 1),
      label = paste(name, axis, "max")
    )
    expect_lt(
      abs(got$sum - want$sum),
      1e-5 * scale,
      label = paste(name, axis, "sum")
    )
    expect_lt(
      abs(got$abs_sum - want$abs_sum),
      1e-5 * scale,
      label = paste(name, axis, "abs_sum")
    )
  }
  cells <- ds$cell_names()[s$rows + 1L]
  got <- ref_text_sig(cells)
  for (key in c("n", "n_unique", "md5")) {
    expect_identical(got[[key]], ref$cell_names[[key]], info = paste(name, key))
  }
  if (more_images) {
    # the old export left out the pictures a source file carries
    expect_gte(length(s$entry$images), ref$n_images)
  } else {
    expect_length(s$entry$images, ref$n_images)
  }
}

# Every section of a data set against the reference, matched by the cells it
# holds (the cell names, in order) instead of by its name: the name of a
# section comes from the column the writer split by, and a source with several
# such columns may not use the one the reference was taken with.
ref_expect_sections <- function(
  ds,
  ref_spatial,
  more_images = FALSE,
  ref_y_down = FALSE
) {
  want <- ref_spatial
  names(want) <- sub("^spatial \\[(.*)\\]$", "\\1", names(want))
  testthat::expect_identical(length(ds$section_names()), length(want))
  by_cells <- vapply(want, function(w) w$cell_names$md5, "")
  seen <- character()
  for (nm in ds$section_names()) {
    cells <- ds$cell_names()[ds$section(nm)$rows + 1L]
    hit <- match(ref_text_sig(cells)$md5, by_cells)
    testthat::expect_false(is.na(hit), info = nm)
    if (!is.na(hit)) {
      seen <- c(seen, names(want)[[hit]])
      ref_expect_section_stored(ds, nm, want[[hit]], more_images, ref_y_down)
    }
  }
  testthat::expect_setequal(seen, names(want))
}

# A built data set against its numeric reference: the cells, the metadata
# checksums, the projections, the expression of the fixed genes, and the
# statistics the Groups page needs.
ref_expect_cnx <- function(path, ref, rename = character()) {
  expect_true(validateCerebro(path, "full")$ok)
  ds <- cnx_open_dataset(path)
  expect_identical(length(ds$cell_names()), as.integer(ref$n_cells))
  meta <- ds$meta_table(ds$meta_names())
  expect_gte(ref_expect_meta(meta, ref, rename = rename, tolerance = 1e-5), 3L)
  for (p in intersect(names(ref$projections), ds$projection_names())) {
    ref_expect_projection(
      ds$projection(p),
      ref$projections[[p]],
      tolerance = 1e-4
    )
  }
  lazy <- structure(list(), class = "lazy_expression")
  dim.lazy_expression <- function(x) {
    c(length(ds$gene_names()), length(ds$cell_names()))
  }
  `[.lazy_expression` <- function(x, i, j) {
    as.numeric(ds$expression(i, form = "dense"))
  }
  registerS3method("dim", "lazy_expression", dim.lazy_expression)
  registerS3method("[", "lazy_expression", `[.lazy_expression`)
  ref_expect_expression(lazy, ref, tolerance = 1e-6)
  # the groups have statistics, so the Groups page can open
  m <- cnx_read_json(file.path(path, "manifest.json"))
  expect_gt(length(m$groups$columns), 0L)
  expect_identical(
    length(m$expression[[1L]]$groupstats),
    length(m$groups$columns)
  )
}
