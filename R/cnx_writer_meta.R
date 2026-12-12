# Writer methods for the per-cell metadata columns (spec 4.5): add_meta() and
# set_groups(). A column is written the moment it is added; the manifest entry
# is kept in `st$parts$meta`.

CNX_NA_LEVEL <- "N/A"

# Largest whole number an i32 column may hold: the type's missing value takes
# the smallest, and one more is kept in reserve (spec 4.5).
CNX_I32_MAX <- 2147483646

#' Natural order of strings: runs of digits compare as numbers, so "Cluster 2"
#' comes before "Cluster 10" and "res_0.25" before "res_0.5". A number is a run
#' of digits with an optional decimal part. In the sort key its whole part is
#' padded with leading zeros and its decimal part with trailing zeros to a
#' common width, so the key compares digit by digit. Equal keys fall back to the
#' plain order. Missing values come last.
#' @return The permutation that sorts `x`.
#' @noRd
cnx_natural_order <- function(x) {
  x <- as.character(x)
  key <- x
  known <- !is.na(x)
  numbers <- gregexpr("[0-9]+(\\.[0-9]+)?", x[known])
  runs <- regmatches(x[known], numbers)
  all_runs <- unlist(runs, use.names = FALSE)
  if (length(all_runs)) {
    # one pass over every run of every string (a column of long strings with
    # many numbers each, such as polygon outlines, must not cost a call per
    # string)
    whole_all <- sub("\\..*$", "", all_runs)
    decimal_all <- substring(all_runs, nchar(whole_all) + 2L)
    width <- max(nchar(whole_all))
    places <- max(nchar(decimal_all))
    new_runs <- paste0(
      strrep("0", width - nchar(whole_all)),
      whole_all,
      decimal_all,
      strrep("0", places - nchar(decimal_all))
    )
    padded <- x[known]
    owner <- rep.int(seq_along(runs), lengths(runs))
    regmatches(padded, numbers) <- unname(split(
      new_runs,
      factor(owner, levels = seq_along(runs))
    ))
    key[known] <- padded
  }
  order(key, x, method = "radix")
}

cnx_natural_sort <- function(x) {
  x <- as.character(x)
  x[cnx_natural_order(x)]
}

# The type of the code array for a categorical column with `n` levels.
cnx_code_dtype <- function(n) {
  if (n <= 256) {
    "u8"
  } else if (n <= 65536) {
    "u16"
  } else {
    "u32"
  }
}

# A column's values as a character vector or a factor (categorical), or as a
# number vector (numeric). Anything else is refused.
cnx_meta_kind <- function(values, name) {
  if (inherits(values, c("Date", "POSIXt"))) {
    return("categorical-text")
  }
  if (is.factor(values)) {
    return("categorical-factor")
  }
  if (is.character(values)) {
    return("categorical-text")
  }
  if (is.logical(values)) {
    return("categorical-logical")
  }
  if (is.numeric(values)) {
    return("numeric")
  }
  cnx_abort(
    sprintf(
      "column %s is of class %s; a metadata column is text, a factor, logical or numeric",
      deparse(name),
      class(values)[1]
    ),
    class = "cnx_bad_meta"
  )
}

# Levels and 0-based codes of a categorical column. A missing value becomes the
# level "N/A" (appended, or reused when the data already has it).
cnx_meta_levels <- function(values, kind) {
  na_level <- NULL
  if (kind == "categorical-logical") {
    lv <- c("FALSE", "TRUE")
    chr <- as.character(values)
  } else if (kind == "categorical-factor") {
    lv <- levels(values)
    chr <- as.character(values)
  } else {
    chr <- as.character(values)
    lv <- cnx_natural_sort(unique(chr[!is.na(chr)]))
  }
  if (anyNA(chr)) {
    chr[is.na(chr)] <- CNX_NA_LEVEL
    if (!(CNX_NA_LEVEL %in% lv)) {
      lv <- c(lv, CNX_NA_LEVEL)
    }
    na_level <- match(CNX_NA_LEVEL, lv) - 1L
  }
  if (anyDuplicated(lv)) {
    cnx_abort("a column has the same level twice", class = "cnx_bad_meta")
  }
  codes <- match(chr, lv) - 1L
  list(levels = enc2utf8(lv), codes = codes, na_level = na_level)
}

# Colours given for a column as one "#rrggbb" per level (null where none).
cnx_meta_colors <- function(colors, lv, name) {
  if (is.null(colors)) {
    return(NULL)
  }
  if (!is.character(colors)) {
    cnx_abort(
      sprintf("colors of column %s must be text", deparse(name)),
      class = "cnx_bad_meta"
    )
  }
  if (!is.null(names(colors))) {
    unknown <- setdiff(names(colors), lv)
    if (length(unknown)) {
      cnx_abort(
        sprintf(
          "colors of column %s name levels it does not have: %s",
          deparse(name),
          paste(utils::head(unknown, 3), collapse = ", ")
        ),
        class = "cnx_bad_meta"
      )
    }
    full <- stats::setNames(rep(NA_character_, length(lv)), lv)
    full[names(colors)] <- colors
    colors <- unname(full)
  } else if (
    length(colors) == length(lv) - 1L && lv[length(lv)] == CNX_NA_LEVEL
  ) {
    colors <- c(colors, NA_character_)
  } else if (length(colors) != length(lv)) {
    cnx_abort(
      sprintf(
        "column %s has %d levels but %d colors were given",
        deparse(name),
        length(lv),
        length(colors)
      ),
      class = "cnx_bad_meta"
    )
  }
  vapply(
    colors,
    function(col) {
      if (is.na(col)) {
        return(NA_character_)
      }
      rgb <- tryCatch(
        grDevices::col2rgb(col),
        error = function(e) {
          cnx_abort(
            sprintf(
              "%s is not a colour (column %s)",
              deparse(col),
              deparse(name)
            ),
            class = "cnx_bad_meta"
          )
        }
      )
      sprintf("#%02x%02x%02x", rgb[1], rgb[2], rgb[3])
    },
    ""
  )
}

# An f32 rounds; the min and max kept in the manifest are the values the array
# holds, so a reader comparing them with the data finds them.
cnx_round_f32 <- function(x) {
  if (!length(x) || anyNA(x)) {
    return(x)
  }
  readBin(
    writeBin(as.double(x), raw(), size = 4L, endian = "little"),
    "double",
    n = length(x),
    size = 4L,
    endian = "little"
  )
}

cnx_meta_numeric <- function(values) {
  x <- as.vector(values)
  finite <- is.finite(x)
  # whole numbers within range go to i32; a column with no value at all keeps
  # the type R gave it
  whole <- if (is.integer(x)) {
    TRUE
  } else {
    any(finite) && !any(is.infinite(x)) && all(x[finite] == floor(x[finite]))
  }
  fits <- !any(finite) || max(abs(x[finite])) <= CNX_I32_MAX
  dtype <- if (whole && fits) "i32" else "f32"
  if (dtype == "i32") {
    x <- as.integer(x)
  } else {
    x <- as.double(x)
    x[is.nan(x)] <- NA_real_
  }
  rng <- if (any(finite)) range(x[finite]) else c(NA_real_, NA_real_)
  if (dtype == "f32") {
    # 9 significant digits name an f32 exactly, and survive the JSON text
    rng <- signif(cnx_round_f32(rng), 9)
  }
  list(x = x, dtype = dtype, min = rng[1], max = rng[2])
}

# Write a categorical column or trajectory state under `stem` ("meta/000"):
# the codes as `<stem>.<u8|u16|u32>`, the levels inline or, past 256 of them, as
# `<stem>.levels.json.gz`. Returns the manifest fields, in their fixed order.
# `colors` is only for a metadata column (NULL there means none, and the field
# is `colors: null`); a state has no colors field.
cnx_write_categorical <- function(
  st,
  stem,
  values,
  kind,
  name,
  colors = NULL,
  with_colors = grepl("^meta/", stem)
) {
  cat <- cnx_meta_levels(values, kind)
  n_lv <- length(cat$levels)
  dtype <- cnx_code_dtype(n_lv)
  res <- cnx_write_array(
    st$tmp,
    sprintf("%s.%s", stem, dtype),
    cat$codes,
    dtype
  )
  out <- list(dtype = dtype)
  if (n_lv <= 256) {
    out$levels <- I(cat$levels)
  } else {
    out$levels_res <- cnx_write_json(
      st$tmp,
      sprintf("%s.levels.json.gz", stem),
      I(cat$levels),
      codec = "gzip"
    )
  }
  out$counts <- I(tabulate(cat$codes + 1L, nbins = n_lv))
  if (with_colors) {
    cols <- cnx_meta_colors(colors, cat$levels, name)
    out["colors"] <- list(if (is.null(cols)) NULL else I(unname(cols)))
  }
  out["na_level"] <- list(cat$na_level)
  out$res <- res
  # in memory only: the writer keeps the codes of a grouping column
  attr(out, "codes") <- cat$codes
  attr(out, "n_levels") <- n_lv
  out
}

cnx_w_add_meta <- function(st) {
  function(name, values, group = FALSE, colors = NULL) {
    cnx_guard(st, sprintf("add_meta(%s)", deparse(name)), {
      cnx_claim_name(st, "meta", name)
      id <- cnx_next_id(st, "meta")
      if (length(values) != st$n_cells) {
        cnx_abort(
          sprintf(
            "column %s has %s values but the data set has %s cells",
            deparse(name),
            format(length(values)),
            format(st$n_cells)
          ),
          class = "cnx_bad_meta"
        )
      }
      if (!is.null(dim(values))) {
        cnx_abort(
          sprintf("column %s must be a vector, not a matrix", deparse(name)),
          class = "cnx_bad_meta"
        )
      }
      kind <- cnx_meta_kind(values, name)
      if (isTRUE(group) && kind == "numeric") {
        cnx_abort(
          sprintf(
            "column %s is numeric and cannot be a grouping column",
            deparse(name)
          ),
          class = "cnx_bad_meta"
        )
      }
      if (kind == "numeric") {
        if (!is.null(colors)) {
          cnx_abort(
            sprintf("column %s is numeric and takes no colors", deparse(name)),
            class = "cnx_bad_meta"
          )
        }
        num <- cnx_meta_numeric(values)
        res <- cnx_write_array(
          st$tmp,
          sprintf("meta/%s.%s", id, num$dtype),
          num$x,
          num$dtype
        )
        entry <- list(
          id = id,
          name = name,
          kind = "numeric",
          dtype = num$dtype,
          min = num$min,
          max = num$max,
          res = res
        )
      } else {
        written <- cnx_write_categorical(
          st,
          sprintf("meta/%s", id),
          values,
          kind,
          name,
          colors = colors
        )
        entry <- c(list(id = id, name = name, kind = "categorical"), written)
      }
      st$parts$meta[[length(st$parts$meta) + 1L]] <- entry
      if (isTRUE(group)) {
        # kept for the statistics of an expression matrix written later
        st$group_codes[[name]] <- list(
          id = id,
          codes = attr(written, "codes"),
          n_levels = attr(written, "n_levels")
        )
      }
      if (isTRUE(group)) {
        g <- st$parts$groups %||% list(columns = character())
        g$columns <- c(g$columns, name)
        st$parts$groups <- g
      }
      invisible(id)
    })
  }
}

# Which grouping column the pages open on, and which column holds the cell
# cycle phase. Both must be grouping columns already added.
cnx_w_set_groups <- function(st) {
  function(main_group = NULL, cell_cycle = NULL) {
    cnx_guard(st, "set_groups()", {
      cols <- st$parts$groups$columns
      for (what in c("main_group", "cell_cycle")) {
        v <- get(what)
        if (is.null(v)) {
          next
        }
        if (!is.character(v) || length(v) != 1L || is.na(v)) {
          cnx_abort(
            sprintf("%s must be the name of one column", what),
            class = "cnx_bad_meta"
          )
        }
        if (!(v %in% cols)) {
          cnx_abort(
            sprintf(
              "%s %s is not a grouping column; add it with group = TRUE first",
              what,
              deparse(v)
            ),
            class = "cnx_bad_meta"
          )
        }
      }
      g <- st$parts$groups %||% list(columns = character())
      g["main_group"] <- list(main_group)
      g["cell_cycle"] <- list(cell_cycle)
      st$parts$groups <- g
      invisible(NULL)
    })
  }
}

# The column that says which sample a cell is from (spec 4.14): a categorical
# column that was added. Can be set once.
cnx_w_set_sample_column <- function(st) {
  function(column) {
    cnx_guard(st, "set_sample_column()", {
      if (!is.null(st$parts$sample_column)) {
        cnx_abort(
          "the sample column was already set",
          class = "cnx_bad_meta"
        )
      }
      cols <- vapply(st$parts$meta, function(e) e$name, "")
      kinds <- vapply(st$parts$meta, function(e) e$kind, "")
      at <- match(column, cols)
      if (
        !is.character(column) ||
          length(column) != 1L ||
          is.na(at) ||
          kinds[at] != "categorical"
      ) {
        cnx_abort(
          sprintf(
            "the sample column %s is not a categorical column that was added",
            deparse(column)
          ),
          class = "cnx_bad_meta"
        )
      }
      st$parts$sample_column <- column
      invisible(NULL)
    })
  }
}

# The manifest's `groups` object: always there, with the columns that were
# marked as groups, and the main group (the first one unless set).
cnx_groups_entry <- function(groups) {
  cols <- groups$columns %||% character()
  main <- groups$main_group
  if (is.null(main) && length(cols)) {
    main <- cols[[1]]
  }
  out <- list(columns = I(cols))
  out["main_group"] <- list(main)
  out["cell_cycle"] <- list(groups$cell_cycle)
  out
}
