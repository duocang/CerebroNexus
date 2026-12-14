# What the page needs to configure the metadata of a data set (spec 6.5.2,
# 6.11, B-11): for each column its kind and whether it can be a grouping column,
# for the ones that can the levels with their cells and own colours, the
# defaults (groups, main group, palette, quality columns, cell cycle), and the
# colours each palette gives. All of it is read from what `ingest` wrote and
# nothing from the recipe, so it is made once for an `ingest` result and edits
# of the recipe never make it again; the page applies the recipe to it.
#
# It goes to the page as a file next to the preview, not inside `bld_state`: a
# data set with a thousand columns would otherwise send it again with every
# edit. `bld_state.datasets[].meta` says where the file is.

# The columns of a data set the page lists, with what it needs of each.
bapp_meta_columns <- function(manifest, candidates) {
  lapply(manifest$meta, function(m) {
    name <- m$name
    categorical <- identical(m$kind, "categorical")
    group <- name %in% candidates$candidates
    list(
      name = name,
      kind = m$kind,
      group = group,
      why = if (group) NA_character_ else unname(candidates$blocked[name]),
      n_levels = if (categorical) eng_meta_n_used(m) else NA_integer_,
      levels = if (group) bapp_meta_levels(m) else NA
    )
  })
}

# The levels of a column as parallel lists (names, cells, own colours), the
# level of missing values marked by its place. `colors` is `null` for a level
# the data set gives none.
bapp_meta_levels <- function(m) {
  names <- as.character(unlist(m$levels))
  colors <- m$colors
  list(
    names = I(names),
    counts = I(as.numeric(unlist(m$counts))),
    colors = I(vapply(
      seq_along(names),
      function(i) {
        own <- if (is.null(colors)) NULL else colors[[i]]
        if (is.null(own)) NA_character_ else toupper(own)
      },
      ""
    )),
    na = if (is.null(m$na_level)) NA_integer_ else as.integer(m$na_level)
  )
}

# The first colours of each palette, and the colours of `hue` for each number
# of levels the columns have (they depend on it). The others only add colours
# past their own, so a column with k levels takes the first k.
bapp_meta_palettes <- function(manifest, candidates) {
  counts <- vapply(
    manifest$meta[vapply(
      manifest$meta,
      function(m) m$name %in% candidates$candidates,
      NA
    )],
    function(m) {
      length(as.character(unlist(m$levels))) -
        as.integer(!is.null(m$na_level))
    },
    1L
  )
  # at least the forty colours of the Viewer's own palette, so the picker of
  # a level offers a choice even where the levels are few
  top <- max(counts, 40L)
  out <- stats::setNames(
    lapply(c("cerebro", "distinct", "okabe_ito"), function(id) {
      I(eng_palette_colors(id, top))
    }),
    c("cerebro", "distinct", "okabe_ito")
  )
  sizes <- sort(unique(counts))
  out$hue <- stats::setNames(
    lapply(sizes, function(n) I(eng_palette_colors("hue", n))),
    as.character(sizes)
  )
  if (!length(sizes)) {
    out$hue <- structure(list(), names = character())
  }
  out
}

#' What the page needs to configure the metadata of one data set
#'
#' @param ingest The directory of the `ingest` result.
#' @param probe The directory of the `probe` result, for the layers (the assay
#'   the quality columns are named after).
#' @return A list that goes to the page as JSON: `n_cells`, `columns`,
#'   `defaults`, `options`, `palettes`, `own_colors`, `left_out`.
#' @noRd
bapp_meta_view <- function(ingest, probe = NULL) {
  fragment <- cnx_read_json(file.path(ingest, "fragment", "fragment.json"))
  manifest <- list(
    n_cells = fragment$n_cells,
    meta = fragment$meta,
    projections = fragment$projections
  )
  layers <- if (!is.null(probe)) {
    cnx_read_json(file.path(probe, "probe.json"))$layers
  }
  candidates <- eng_group_candidates(manifest)
  defaults <- eng_default_dataset(manifest, layers = layers)
  numbers <- eng_numeric_columns(manifest)
  columns <- bapp_meta_columns(manifest, candidates)
  categorical <- vapply(
    manifest$meta,
    function(m) {
      identical(m$kind, "categorical") &&
        eng_meta_n_used(m) >= 2L &&
        eng_meta_n_used(m) < manifest$n_cells
    },
    NA
  )
  names <- vapply(manifest$meta, function(m) m$name, "")
  left_out <- tryCatch(
    cnx_read_json(file.path(ingest, "ingest.json"))$left_out,
    error = function(e) NULL
  )
  list(
    n_cells = manifest$n_cells,
    columns = columns,
    defaults = list(
      groups = I(unlist(defaults$meta$groups) %||% character()),
      main_group = defaults$meta$main_group %||% NA_character_,
      palette = defaults$meta$palette,
      roles = list(
        nUMI = defaults$meta$roles$nUMI %||% NA_character_,
        nGene = defaults$meta$roles$nGene %||% NA_character_,
        cell_cycle = I(unlist(defaults$meta$roles$cell_cycle) %||% character())
      )
    ),
    # what each role can be: the quality columns by their names, a sample of
    # any column that tells the cells apart, the cell cycle by its name
    options = list(
      nUMI = I(numbers[grepl(ENG_UMI_NAME, numbers, ignore.case = TRUE)]),
      nGene = I(numbers[grepl(ENG_GENE_NAME, numbers, ignore.case = TRUE)]),
      sample = I(names[categorical]),
      cell_cycle = I(candidates$candidates[grepl(
        ENG_CELL_CYCLE_NAME,
        candidates$candidates,
        ignore.case = TRUE
      )])
    ),
    palettes = bapp_meta_palettes(manifest, candidates),
    own_colors = any(vapply(
      manifest$meta,
      function(m) m$name %in% candidates$candidates && !is.null(m$colors),
      NA
    )),
    left_out = I(as.character(unlist(left_out)))
  )
}

# The file the page reads, as JSON.
bapp_meta_json <- function(view) {
  as.character(jsonlite::toJSON(
    view,
    auto_unbox = TRUE,
    digits = NA,
    null = "null",
    na = "null"
  ))
}

#' Write the file of a data set's columns next to its preview
#' @return The file name, relative to the preview folder.
#' @noRd
bapp_meta_write <- function(ws, id, key, ingest, probe = NULL) {
  name <- sprintf("%s-%s.meta.json", id, substr(key, 1L, 10L))
  dir <- bapp_preview_root(ws)
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  writeBin(
    charToRaw(enc2utf8(bapp_meta_json(bapp_meta_view(ingest, probe)))),
    file.path(dir, name)
  )
  name
}

#' What `bld_state.datasets[].meta` says of a data set
#'
#' Where the file of its columns is (under the page's own address) and which
#' staged result it describes; `NULL` until `ingest` is done.
#' @noRd
bapp_meta_entry <- function(ws, id) {
  p <- ws$previews[[id]]
  if (is.null(p) || is.null(p$meta)) {
    return(NULL)
  }
  list(
    url = paste0(ws$preview_prefix, "/", p$meta),
    fingerprint = p$ingest_key
  )
}
