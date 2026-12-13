# Assembly of the parts that are rewritten from the fragments: metadata
# (with level recoding), expression, spatial and the group list. Called by
# cnx_asm_run() in cnx_assemble.R.

cnx_asm_meta <- function(asm, select, rename, levels, colors) {
  st <- asm$st
  items <- cnx_asm_items(asm, "meta", "meta", select)
  labels <- vapply(items, function(i) i$label, "")
  for (what in c("levels", "colors")) {
    bad <- setdiff(
      names(list(levels = levels, colors = colors)[[what]]),
      labels
    )
    if (length(bad)) {
      cnx_abort(
        sprintf(
          "`%s`: no metadata column %s",
          what,
          paste(deparse(bad), collapse = "")
        ),
        class = "cnx_bad_assemble"
      )
    }
  }
  r <- rename$meta
  bad <- setdiff(names(r), labels)
  if (length(bad)) {
    cnx_abort(
      sprintf(
        "`rename$meta`: no column %s",
        paste(deparse(bad), collapse = "")
      ),
      class = "cnx_bad_assemble"
    )
  }
  recoded <- list()
  entries <- list()
  for (i in seq_along(items)) {
    it <- items[[i]]
    id <- cnx_id(i - 1L)
    final <- if (it$label %in% names(r)) unname(r[[it$label]]) else it$label
    cnx_asm_register_meta(asm, it, id, final)
    old <- it$entry
    e <- if (old$kind == "categorical" && !is.null(levels[[it$label]])) {
      out <- cnx_asm_recode(asm, it, id, levels[[it$label]], colors[[it$label]])
      recoded[[id]] <- out$recode
      out$entry
    } else {
      e <- cnx_asm_rewrite(
        asm,
        it$frag,
        old,
        cnx_asm_prefix(sprintf("meta/%s.", old$id), sprintf("meta/%s.", id))
      )
      if (!is.null(colors[[it$label]])) {
        if (old$kind != "categorical") {
          cnx_abort(
            sprintf(
              "column %s is numeric and takes no colors",
              deparse(it$label)
            ),
            class = "cnx_bad_assemble"
          )
        }
        lv <- cnx_asm_levels(it$frag, old)
        e["colors"] <- list(cnx_asm_new_colors(
          lv,
          cnx_asm_old_colors(old),
          colors[[it$label]],
          it$label
        ))
      }
      e$id <- id
      e
    }
    e$name <- final
    entries[[i]] <- e
  }
  cnx_asm_unique(entries, "metadata column")
  list(entries = entries, recoded = recoded, items = items)
}

cnx_asm_check_recoded <- function(levels, colors, meta) {
  for (nm in c(names(levels), names(colors))) {
    kind <- meta$items[[match(
      nm,
      vapply(meta$items, function(i) i$label, "")
    )]]$entry$kind
    if (kind != "categorical") {
      cnx_abort(
        sprintf(
          "column %s is numeric: it has no levels or colors",
          deparse(nm)
        ),
        class = "cnx_bad_assemble"
      )
    }
  }
  invisible(NULL)
}

# The levels of a categorical entry (read from the levels file past 256).
cnx_asm_levels <- function(frag, entry) {
  if (!is.null(entry[["levels"]])) {
    return(as.character(unlist(entry[["levels"]])))
  }
  r <- entry[["levels_res"]]
  as.character(unlist(cnx_read_json(file.path(frag$dir, r$path), r$codec)))
}

cnx_asm_old_colors <- function(entry) {
  cols <- entry[["colors"]]
  if (is.null(cols)) {
    return(NULL)
  }
  vapply(cols, function(x) if (is.null(x)) NA_character_ else x, "")
}

# The colours of a column once the author's are laid over the old ones; NULL
# when no level has one. `new` is by level name, or one per level.
cnx_asm_new_colors <- function(lv, old, new, name) {
  base <- if (is.null(old)) rep(NA_character_, length(lv)) else old
  user <- cnx_meta_colors(new, lv, name)
  out <- ifelse(is.na(user), base, user)
  if (all(is.na(out))) NULL else I(unname(out))
}

# A categorical column whose levels the author reordered, renamed or merged:
# its codes are rewritten (the only array this reads) and so are its group
# statistics (see cnx_asm_expression()).
cnx_asm_recode <- function(asm, item, id, spec, colors) {
  st <- asm$st
  old <- item$entry
  frag <- item$frag
  name <- item$label
  bad <- function(why) {
    cnx_abort(
      sprintf("`levels` of column %s: %s", deparse(name), why),
      class = "cnx_bad_assemble"
    )
  }
  lv <- cnx_asm_levels(frag, old)
  if (
    !is.list(spec) ||
      !length(spec) ||
      is.null(names(spec)) ||
      anyNA(names(spec)) ||
      any(!nzchar(names(spec))) ||
      anyDuplicated(names(spec))
  ) {
    bad(
      "give a named list of the new levels, each with the old levels it takes"
    )
  }
  taken <- lapply(spec, function(v) {
    if (!is.character(v) || !length(v) || anyNA(v)) {
      bad("each new level takes one or more old levels (text)")
    }
    v
  })
  all_taken <- unlist(taken, use.names = FALSE)
  if (anyDuplicated(all_taken)) {
    bad(sprintf(
      "the old level %s is taken twice",
      deparse(all_taken[anyDuplicated(all_taken)])
    ))
  }
  if (!setequal(all_taken, lv)) {
    left <- setdiff(lv, all_taken)
    extra <- setdiff(all_taken, lv)
    bad(
      if (length(extra)) {
        sprintf("%s is not a level of the column", deparse(extra[[1L]]))
      } else {
        sprintf(
          "the old level %s is not taken by any new level",
          deparse(left[[1L]])
        )
      }
    )
  }
  na_old <- old[["na_level"]]
  if (!is.null(na_old)) {
    na_name <- lv[[na_old + 1L]]
    at <- which(vapply(taken, function(v) na_name %in% v, NA))
    if (length(taken[[at]]) != 1L || names(taken)[[at]] != na_name) {
      bad(sprintf(
        "the level of missing values (%s) cannot be renamed or merged",
        deparse(na_name)
      ))
    }
  }
  new_levels <- names(taken)
  to_new <- integer(length(lv))
  for (j in seq_along(taken)) {
    to_new[match(taken[[j]], lv)] <- j - 1L
  }
  res <- old$res
  codes <- cnx_read_array(
    file.path(frag$dir, res$path),
    res$dtype,
    unlist(res$shape),
    res$codec
  )
  new_codes <- to_new[codes + 1L]
  values <- factor(new_levels[new_codes + 1L], levels = new_levels)
  if (!is.null(na_old)) {
    values[codes == na_old] <- NA
  }
  old_colors <- cnx_asm_old_colors(old)
  carried <- if (is.null(old_colors)) {
    rep(NA_character_, length(new_levels))
  } else {
    vapply(
      taken,
      function(v) {
        have <- old_colors[match(v, lv)]
        have <- have[!is.na(have)]
        if (length(have)) have[[1L]] else NA_character_
      },
      ""
    )
  }
  user <- if (is.null(colors)) {
    rep(NA_character_, length(new_levels))
  } else {
    cnx_meta_colors(colors, new_levels, name)
  }
  final <- ifelse(is.na(user), carried, user)
  col_arg <- if (all(is.na(final))) {
    NULL
  } else {
    stats::setNames(final[!is.na(final)], new_levels[!is.na(final)])
  }
  written <- cnx_write_categorical(
    st,
    sprintf("meta/%s", id),
    values,
    "categorical-factor",
    name,
    colors = col_arg
  )
  list(
    entry = c(list(id = id, name = name, kind = "categorical"), written),
    recode = list(
      to_new = to_new,
      old_counts = as.numeric(unlist(old[["counts"]])),
      n_new = length(new_levels)
    )
  )
}

# -- expression --------------------------------------------------------------

cnx_asm_expression <- function(asm, select, rename, meta, new_name) {
  st <- asm$st
  cnx_asm_check_stats(asm)
  items <- cnx_asm_items(asm, "expression", "expression", select)
  entries <- lapply(seq_along(items), function(i) {
    it <- items[[i]]
    id <- cnx_id(i - 1L)
    old <- it$entry
    frag <- it$frag
    stats <- list()
    # the feature space's own statistics, then those other fragments hold for
    # it; a column that has them twice keeps the first
    sources <- c(
      list(list(frag = frag, groups = old$groupstats)),
      cnx_asm_stats_for(asm, it$label)
    )
    for (src in sources) {
      for (g in src$groups) {
        hit <- asm$meta_key[[sprintf("f%d:%s", src$frag$index, g$id)]]
        if (is.null(hit) || hit$id %in% vapply(stats, function(s) s$id, "")) {
          next # its column was left out, or is there already
        }
        if (!is.null(asm$group_ids) && !hit$id %in% asm$group_ids) {
          next # not a grouping column of this data set
        }
        stats[[length(stats) + 1L]] <- cnx_asm_groupstat(
          asm,
          src$frag,
          id,
          g,
          hit$id,
          meta$recoded[[hit$id]]
        )
      }
    }
    # listed by column, whichever fragment held the statistics: the pass over
    # the blocks counts the columns the recipe had at the time, and the later
    # steps add the rest, so the order they arrive in is not the same from one
    # build to the next, and the manifest (and the fingerprint) must be
    stats <- stats[order(vapply(stats, function(s) s$id, ""), method = "radix")]
    body <- old
    body$groupstats <- NULL
    e <- cnx_asm_rewrite(
      asm,
      frag,
      body,
      cnx_asm_prefix(sprintf("expr/%s/", old$id), sprintf("expr/%s/", id))
    )
    # the chunks are not listed one by one in the manifest
    chunk_dir <- file.path(frag$dir, "expr", old$id, "c")
    for (rel in list.files(chunk_dir, recursive = TRUE, all.files = TRUE)) {
      cnx_asm_file(
        asm,
        frag,
        sprintf("expr/%s/c/%s", old$id, rel),
        sprintf("expr/%s/c/%s", id, rel)
      )
    }
    e$id <- id
    e$name <- new_name("expression", it$label)
    e["groupstats"] <- list(unname(stats))
    e
  })
  cnx_asm_unique(entries, "feature space")
  entries
}

# Statistics for a feature space that no fragment has are an inconsistency.
cnx_asm_check_stats <- function(asm) {
  entries <- unlist(
    lapply(asm$frags, function(f) f$m[["expression"]]),
    recursive = FALSE
  )
  only <- vapply(entries, function(e) isTRUE(e[["stats_only"]]), NA)
  names <- vapply(entries, function(e) e$name, "")
  missing <- setdiff(names[only], names[!only])
  if (length(missing)) {
    cnx_abort(
      sprintf(
        "group statistics for feature space %s, which no fragment has",
        deparse(missing[[1L]])
      ),
      class = "cnx_inconsistent"
    )
  }
  invisible(NULL)
}

# The statistics other fragments hold for the feature space `label`
# (`add_group_stats()`): `list(frag, groups)` for each.
cnx_asm_stats_for <- function(asm, label) {
  out <- list()
  for (f in asm$frags) {
    for (e in f$m[["expression"]]) {
      if (isTRUE(e[["stats_only"]]) && identical(e$name, label)) {
        out[[length(out) + 1L]] <- list(frag = f, groups = e$groupstats)
      }
    }
  }
  out
}

# One group statistics entry, as it goes into expression `id`: the two files
# renamed, or rewritten when the column's levels were edited.
cnx_asm_groupstat <- function(asm, frag, id, g, col_id, recode) {
  st <- asm$st
  to_path <- function(what) {
    sprintf("groupstats/%s/%s.%s.f32", id, col_id, what)
  }
  out <- list(id = col_id)
  for (what in c("mean", "pct")) {
    res <- g[[what]]
    if (is.null(recode)) {
      cnx_asm_file(asm, frag, res$path, to_path(what))
      res$path <- to_path(what)
      out[[what]] <- res
      next
    }
    m <- cnx_read_array(
      file.path(frag$dir, res$path),
      res$dtype,
      unlist(res$shape),
      res$codec
    )
    out[[what]] <- cnx_write_array(
      st$tmp,
      to_path(what),
      cnx_asm_merge_columns(m, recode),
      "f32"
    )
  }
  out
}

# Columns of a [genes, old levels] matrix as the new levels: a new level that
# takes one old level is a copy of its column; one that takes several is the
# mean of theirs weighted by the number of cells of each.
cnx_asm_merge_columns <- function(m, recode) {
  out <- matrix(0, nrow(m), recode$n_new)
  for (j in seq_len(recode$n_new)) {
    from <- which(recode$to_new == j - 1L)
    if (length(from) == 1L) {
      out[, j] <- m[, from]
    } else {
      w <- recode$old_counts[from]
      if (sum(w) > 0) {
        out[, j] <- (m[, from, drop = FALSE] %*% w) / sum(w)
      }
    }
  }
  out
}

# -- spatial -----------------------------------------------------------------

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

# The first non-null value of a setting over the fragments; two different
# ones are a conflict.
cnx_asm_first <- function(asm, get, what) {
  vals <- Filter(Negate(is.null), lapply(asm$frags, get))
  if (!length(vals)) {
    return(NULL)
  }
  if (length(unique(unlist(vals))) > 1L) {
    cnx_abort(
      sprintf("the fragments give different values for %s", what),
      class = "cnx_inconsistent"
    )
  }
  vals[[1L]]
}

# -- groups and the sample column -------------------------------------------

cnx_asm_groups <- function(asm, meta) {
  st <- asm$st
  labels <- vapply(meta$items, function(i) i$label, "")
  finals <- vapply(meta$entries, function(e) e$name, "")
  # a column's final name, or NULL when it was left out
  final_of <- function(label) {
    if (is.null(label)) {
      return(NULL)
    }
    at <- match(label, labels)
    if (is.na(at)) NULL else finals[[at]]
  }
  cols <- character()
  main <- NULL
  cycle <- NULL
  if (!is.null(asm$groups)) {
    cols <- vapply(asm$groups$columns, final_of, "")
    main <- final_of(asm$groups$main_group)
    cycle <- final_of(asm$groups$cell_cycle)
  } else {
    for (f in asm$frags) {
      g <- f$m$groups
      for (label in unlist(g$columns)) {
        final <- final_of(label)
        if (!is.null(final) && !(final %in% cols)) {
          cols <- c(cols, final)
        }
      }
      if (is.null(main) && !is.null(g$main_group)) {
        main <- final_of(g$main_group)
      }
      if (is.null(cycle) && !is.null(g$cell_cycle)) {
        cycle <- final_of(g$cell_cycle)
      }
    }
  }
  groups <- list(columns = cols)
  groups["main_group"] <- list(if (!is.null(main) && main %in% cols) main)
  groups["cell_cycle"] <- list(if (!is.null(cycle) && cycle %in% cols) cycle)
  st$parts$groups <- groups
  col <- asm$sample_column %||%
    cnx_asm_first(asm, function(f) f$m[["sample_column"]], "sample_column")
  if (!is.null(col)) {
    st$parts$sample_column <- final_of(col)
  }
  # the spatial sample and ROI columns are metadata names too
  if (!is.null(st$parts$spatial)) {
    for (what in c("sample_column", "roi_column")) {
      v <- st$parts$spatial[[what]]
      if (!is.null(v)) {
        st$parts$spatial[what] <- list(final_of(v))
      }
    }
  }
  invisible(NULL)
}

# What `groups` says about the grouping columns, checked.
cnx_asm_check_groups <- function(groups) {
  if (is.null(groups)) {
    return(NULL)
  }
  bad <- function(msg) cnx_abort(msg, class = "cnx_bad_assemble")
  if (
    !is.list(groups) ||
      !all(names(groups) %in% c("columns", "main_group", "cell_cycle"))
  ) {
    bad("`groups` must be list(columns, main_group, cell_cycle)")
  }
  cols <- unlist(groups$columns)
  if (
    !is.null(cols) &&
      (!is.character(cols) || anyNA(cols) || anyDuplicated(cols))
  ) {
    bad("`groups$columns` must be column names, each once")
  }
  for (what in c("main_group", "cell_cycle")) {
    v <- groups[[what]]
    if (!is.null(v) && (!is.character(v) || length(v) != 1L || !v %in% cols)) {
      bad(sprintf("`groups$%s` must be one of `groups$columns`", what))
    }
  }
  groups$columns <- cols
  groups
}

# With `groups`: the new ids of the grouping columns, and a complaint about
# a column that is not there or is not categorical.
cnx_asm_set_group_ids <- function(asm, meta) {
  g <- asm$groups
  if (is.null(g)) {
    return(invisible(NULL))
  }
  labels <- vapply(meta$items, function(i) i$label, "")
  kinds <- vapply(meta$items, function(i) i$entry$kind, "")
  at <- match(g$columns, labels)
  if (anyNA(at)) {
    cnx_abort(
      sprintf(
        "`groups`: no metadata column %s",
        deparse(g$columns[[which(is.na(at))[[1L]]]])
      ),
      class = "cnx_bad_assemble"
    )
  }
  if (any(kinds[at] != "categorical")) {
    cnx_abort(
      sprintf(
        "`groups`: column %s is not categorical",
        deparse(g$columns[[which(kinds[at] != "categorical")[[1L]]]])
      ),
      class = "cnx_bad_assemble"
    )
  }
  asm$group_ids <- vapply(at, function(i) meta$entries[[i]]$id, "")
  invisible(NULL)
}
