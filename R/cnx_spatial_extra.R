# Cell outlines and molecule points of a section (spec 4.8): `bounds.bin` and
# `mol.bin`. Both are packed files, so the Viewer fetches one file per section
# and views each array in it without copying.

# Most molecule points kept per section (spec 4.8).
CNX_MOLECULE_MAX <- 200000L

# Rows of a data frame of points as 0-based rows of the data set, checking that
# each cell is in the section.
cnx_points_cells <- function(cell, cell_names, section_rows, what, name) {
  bad <- function(why) {
    cnx_abort(
      sprintf("section %s: %s: %s", deparse(name), what, why),
      class = "cnx_bad_section"
    )
  }
  if (is.character(cell) || is.factor(cell)) {
    row <- match(as.character(cell), cell_names)
  } else if (is.numeric(cell)) {
    row <- as.integer(cell)
    row[row < 1L | row > length(cell_names)] <- NA_integer_
  } else {
    bad("`cell` must be cell names or row numbers")
  }
  if (anyNA(row)) {
    bad(sprintf(
      "%d points belong to cells that are not in the data set",
      sum(is.na(row))
    ))
  }
  if (!all(row %in% section_rows)) {
    bad("some points belong to cells that are not in this section")
  }
  row - 1L
}

# `boundaries`: a data frame with `cell` (name or 1-based row), `x`, `y` and,
# when a cell has several pieces, `part`. The vertices of a polygon follow each
# other in the order given.
cnx_section_boundaries <- function(
  st,
  sid,
  boundaries,
  section_rows,
  y_axis,
  name
) {
  if (is.null(boundaries)) {
    return(NULL)
  }
  bad <- function(why) {
    cnx_abort(
      sprintf("section %s: boundaries: %s", deparse(name), why),
      class = "cnx_bad_section"
    )
  }
  if (
    !is.data.frame(boundaries) ||
      !all(c("cell", "x", "y") %in% names(boundaries))
  ) {
    bad("must be a data frame with columns cell, x, y (and part)")
  }
  x <- as.numeric(boundaries[["x"]])
  y <- as.numeric(boundaries[["y"]])
  if (!length(x)) {
    return(NULL)
  }
  if (!all(is.finite(x)) || !all(is.finite(y))) {
    bad("vertices must be finite")
  }
  if (identical(y_axis, "up")) {
    y <- -y
  }
  cell <- cnx_points_cells(
    boundaries[["cell"]],
    st$cell_names,
    section_rows,
    "boundaries",
    name
  )
  part <- if ("part" %in% names(boundaries)) {
    as.character(boundaries[["part"]])
  } else {
    rep("1", length(x))
  }
  part[is.na(part)] <- "1"
  part_code <- match(part, unique(part))
  ord <- order(cell, part_code, seq_along(cell))
  cell <- cell[ord]
  part_code <- part_code[ord]
  x <- x[ord]
  y <- y[ord]
  new_polygon <- c(
    TRUE,
    cell[-1L] != cell[-length(cell)] |
      part_code[-1L] != part_code[-length(part_code)]
  )
  poly <- cumsum(new_polygon)
  size <- tabulate(poly)
  # a polygon needs three vertices; the rest are dropped and counted
  keep_poly <- size >= 3L
  dropped <- sum(!keep_poly)
  if (dropped) {
    st$notes[["boundaries_dropped"]] <- c(
      st$notes[["boundaries_dropped"]],
      list(list(section = sid, polygons = dropped))
    )
  }
  keep <- keep_poly[poly]
  if (!any(keep)) {
    return(NULL)
  }
  cell <- cell[keep]
  x <- x[keep]
  y <- y[keep]
  poly <- match(poly[keep], which(keep_poly))
  size <- size[keep_poly]
  first <- !duplicated(poly)
  res <- cnx_write_packed(
    st$tmp,
    sprintf("spatial/%s/bounds.bin", sid),
    list(
      cell = list(x = cell[first], dtype = "u32"),
      start = list(x = c(0, cumsum(size)), dtype = "u32"),
      xy = list(x = as.vector(rbind(x, y)), dtype = "f32")
    )
  )
  list(res = res, n_polygons = length(size), n_vertices = sum(size))
}

# `molecules`: a data frame with `gene`, `x`, `y`, or list(data = , total_count
# = ) when the caller already sampled and knows how many there were. More than
# CNX_MOLECULE_MAX points are thinned to that many, evenly through the table.
cnx_section_molecules <- function(st, sid, molecules, y_axis, name) {
  if (is.null(molecules)) {
    return(NULL)
  }
  bad <- function(why) {
    cnx_abort(
      sprintf("section %s: molecules: %s", deparse(name), why),
      class = "cnx_bad_section"
    )
  }
  total <- NULL
  if (is.list(molecules) && !is.data.frame(molecules)) {
    total <- molecules$total_count
    molecules <- molecules$data
  }
  if (
    !is.data.frame(molecules) || !all(c("gene", "x", "y") %in% names(molecules))
  ) {
    bad("must be a data frame with columns gene, x, y")
  }
  n <- nrow(molecules)
  if (!n) {
    return(NULL)
  }
  total <- total %||% n
  if (!is.numeric(total) || length(total) != 1L || total < n) {
    bad("total_count must be a number, not less than the points given")
  }
  x <- as.numeric(molecules[["x"]])
  y <- as.numeric(molecules[["y"]])
  gene <- as.character(molecules[["gene"]])
  if (anyNA(gene) || !all(is.finite(x)) || !all(is.finite(y))) {
    bad("genes and positions must not be missing")
  }
  if (n > CNX_MOLECULE_MAX) {
    pick <- unique(round(seq.int(1, n, length.out = CNX_MOLECULE_MAX)))
    gene <- gene[pick]
    x <- x[pick]
    y <- y[pick]
  }
  if (identical(y_axis, "up")) {
    y <- -y
  }
  dict <- sort(unique(gene), method = "radix")
  code <- match(gene, dict) - 1L
  ord <- order(code, seq_along(code))
  code <- code[ord]
  x <- x[ord]
  y <- y[ord]
  starts <- c(0, cumsum(tabulate(code + 1L, nbins = length(dict))))
  res <- cnx_write_packed(
    st$tmp,
    sprintf("spatial/%s/mol.bin", sid),
    list(
      gene = list(x = code, dtype = "u32"),
      start = list(x = starts, dtype = "u32"),
      xy = list(x = as.vector(rbind(x, y)), dtype = "f32")
    )
  )
  genes_res <- cnx_write_text(
    st$tmp,
    sprintf("spatial/%s/mol.genes.txt.gz", sid),
    dict
  )
  list(
    res = res,
    genes = genes_res,
    n = length(code),
    total_count = as.numeric(total),
    truncated = total > length(code)
  )
}
