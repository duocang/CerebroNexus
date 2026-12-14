# Spatial sections in an assembly (spec 4.8, 6.6.8): which sections go in,
# the pictures put behind them, and the author's presets.

cnx_asm_spatial <- function(asm, select, rename, new_name) {
  st <- asm$st
  items <- list()
  for (f in asm$frags) {
    for (e in f$m$spatial$sections) {
      items[[length(items) + 1L]] <- list(
        frag = f,
        entry = e,
        label = e$name,
        also = list()
      )
    }
  }
  want <- select$sections
  if (!is.null(want)) {
    have <- vapply(items, function(i) i$label, "")
    miss <- setdiff(want, have)
    if (length(miss)) {
      cnx_abort(
        sprintf(
          "`select$sections`: no section %s",
          paste(deparse(miss), collapse = "")
        ),
        class = "cnx_bad_assemble"
      )
    }
    items <- items[have %in% want]
  }
  labels <- vapply(items, function(i) i$label, "")
  if (anyDuplicated(labels)) {
    cnx_abort(
      sprintf(
        "two fragments have a section %s",
        deparse(labels[anyDuplicated(labels)])
      ),
      class = "cnx_inconsistent"
    )
  }
  pictures <- cnx_asm_pictures(asm$pictures, labels)
  expr_new <- function(old) {
    r <- rename$expression
    if (!is.null(r) && old %in% names(r)) unname(r[[old]]) else old
  }
  sections <- lapply(seq_along(items), function(i) {
    it <- items[[i]]
    id <- cnx_id(i - 1L)
    e <- cnx_asm_rewrite(
      asm,
      it$frag,
      it$entry,
      cnx_asm_prefix(
        sprintf("spatial/%s/", it$entry$id),
        sprintf("spatial/%s/", id)
      )
    )
    want_expr <- e[["expr_name"]]
    e[["expr_name"]] <- NULL
    e["expr"] <- list(if (is.null(want_expr)) NULL else expr_new(want_expr))
    e$id <- id
    e$name <- new_name("sections", it$label)
    if (length(pictures[[it$label]])) {
      e <- cnx_asm_add_pictures(st, e, pictures[[it$label]])
    }
    # the writer's order: id, name, n, expr, expr_id, rows, ...
    first <- c("id", "name", "n", "expr", "expr_id")
    c(e[first], e[setdiff(names(e), first)])
  })
  cnx_asm_unique(sections, "section")
  if (!length(sections)) {
    return(invisible(NULL))
  }
  sp <- list(sections = sections)
  for (what in c("sample_column", "roi_column")) {
    sp[what] <- list(cnx_asm_first(asm, function(f) f$m$spatial[[what]], what))
  }
  st$parts$spatial <- sp
  invisible(NULL)
}

# The pictures asked for, by section, after a look at each: the section is
# there, the file is, the range is one of the three.
cnx_asm_pictures <- function(pictures, labels) {
  out <- list()
  for (p in pictures) {
    bad <- function(why) {
      cnx_abort(
        sprintf("`pictures`: %s", why),
        class = "cnx_bad_assemble"
      )
    }
    if (!is.list(p) || !is.character(p$section) || !is.character(p$file)) {
      bad("each is list(section, label, file, range)")
    }
    if (!p$section %in% labels) {
      bad(sprintf("no section %s", deparse(p$section)))
    }
    if (!is.character(p$label) || length(p$label) != 1L || !nzchar(p$label)) {
      bad("a picture needs a label")
    }
    if (!file.exists(p$file)) {
      bad(sprintf("%s is not there", p$file))
    }
    mode <- p$range$mode %||% "cell_box"
    if (!mode %in% c("pixels", "units", "cell_box")) {
      bad(sprintf("range mode %s is not pixels, units or cell_box", mode))
    }
    if (
      identical(mode, "units") &&
        !(is.numeric(p$range$per_pixel) &&
          length(p$range$per_pixel) == 1L &&
          is.finite(p$range$per_pixel) &&
          p$range$per_pixel > 0)
    ) {
      bad("range units needs a positive per_pixel")
    }
    out[[p$section]] <- c(out[[p$section]], list(p))
  }
  out
}

# Puts pictures behind a section that is already in the assembly. The ones it
# has keep their names, so a new picture cannot take one of them.
cnx_asm_add_pictures <- function(st, e, mine) {
  key <- paste0("image:", e$id)
  for (img in e$images) {
    cnx_claim_name(st, key, img$label)
  }
  x <- unlist(e$bounds[[1L]])
  y <- unlist(e$bounds[[2L]])
  for (p in mine) {
    if (p$label %in% vapply(e$images, function(i) i$label, "")) {
      cnx_abort(
        sprintf(
          "`pictures`: section %s already has a picture %s",
          deparse(e$name),
          deparse(p$label)
        ),
        class = "cnx_bad_assemble"
      )
    }
    info <- cnx_image_info(p$file)
    mode <- p$range$mode %||% "cell_box"
    affine <- switch(
      mode,
      pixels = c(1, 0, 0, 1, 0, 0),
      units = rep(c(p$range$per_pixel, 0, 0), 2L),
      cell_box = c(
        (x[[2L]] - x[[1L]]) / info$width,
        0,
        0,
        (y[[2L]] - y[[1L]]) / info$height,
        x[[1L]],
        y[[1L]]
      )
    )
    if (any(!is.finite(affine)) || affine[[1L]] <= 0 || affine[[4L]] <= 0) {
      cnx_abort(
        sprintf(
          "`pictures`: the points of section %s span no area to put a picture on",
          deparse(e$name)
        ),
        class = "cnx_bad_assemble"
      )
    }
    e$images <- c(
      e$images,
      list(cnx_section_image(
        st,
        e$id,
        list(file = p$file, label = p$label, affine = affine)
      ))
    )
  }
  e
}

