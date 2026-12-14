# Fragments and their assembly (spec 5.4). A build step writes a fragment with
# `cnxWriter(fragment = TRUE)`: resources plus a `fragment.json` shaped like a
# manifest. `cnxAssemble()` picks from the fragments, numbers the pieces anew,
# puts the files in one directory (hard links when it can, copies when not),
# and writes the manifest. The byte counts and checksums come from the
# fragments, so no array is read; the only arrays it reads and writes are the
# ones whose levels the author reordered, renamed or merged.

#' Assemble a data set from fragments
#'
#' Picks resources from fragments, renumbers them and writes one data set. A
#' data set assembled from fragments is byte for byte the data set a single
#' writer would have written with the same calls in the same order.
#'
#' Names in `select`, `rename`, `levels` and `colors` are the names in the
#' fragments; names in `defaults` are the final ones (after `rename`). The
#' order of the pieces is the order of the fragments, and within a fragment the
#' order it was written in; `select` only takes pieces out.
#'
#' @param path Where the data set goes, normally ending in `.cnx`.
#' @param fragments Directories of fragments, in order. Columns that are
#'   in several fragments (a grouping column an expression step needed) must be
#'   the same in all and are taken once; everything else may come from one
#'   fragment only.
#' @param select A named list of what to keep, by name: `meta`, `projections`,
#'   `expression`, `sections`, `trajectories` (`"<method>/<name>"`) and
#'   `tables` (by `kind`) are character vectors (the trajectories are written
#'   in the order given, the first being the one the Viewer opens on); `immune`, `hla`, `trekker` and
#'   `gene_lists` are `TRUE` or `FALSE`. What is not mentioned is kept.
#' @param rename A named list with the same names as `select` (not the
#'   logical ones), each a named character vector of new names by old name.
#' @param levels A named list by metadata column: a named list of the new
#'   levels in their new order, each giving the old levels it takes, e.g.
#'   `list(B = "A", A = c("B", "C"))`. Every old level appears once. The
#'   level of missing values (`N/A`) can be moved, not renamed or merged.
#'   Rewrites the column's codes and its group statistics.
#' @param colors A named list by metadata column: colours by level name.
#' @param dataset Arguments of the writer's `dataset()` method, as a list.
#' @param defaults Arguments of the writer's `set_defaults()` method, as a list.
#' @param groups What the data set says about its grouping columns, by the
#'   names in the fragments: `list(columns, main_group, cell_cycle)`. Without
#'   it the fragments' own declarations are used. With it, these are the
#'   grouping columns, in this order, and the group statistics of any other
#'   column are left out.
#' @param sample_column The column that says which sample a cell is from, by
#'   its name in the fragments; without it a fragment's own is used.
#' @param pictures Pictures to put behind the points of sections: a list of
#'   `list(section, label, file, range, align, region, opacity)`. `section` is
#'   a section's name in the fragments, `label` the picture's name, which the
#'   section must not have yet, `file` a PNG or JPEG file. `range` says where
#'   the picture lies, in the section's coordinates: `list(mode = "pixels")`
#'   (a picture pixel is one unit), `list(mode = "units", per_pixel = p)` (a
#'   picture pixel is `p` units, the top left corner at the origin),
#'   `list(mode = "cell_box")` (the picture covers the box of the section's
#'   points, and may be stretched) or `list(mode = "fit")` (the default: the
#'   picture fills the box in one direction, keeps its proportions and is
#'   centred). `align` moves it from there: `dx`, `dy` (section units, right
#'   and up), `scale_x`, `scale_y`, `rotation` (degrees, counter-clockwise),
#'   `flip_x`, `flip_y`, all about the middle of the picture, all optional
#'   (spec 4.8.2). `region` is a value of the ROI column: the picture is then
#'   the ROI's, and the manifest holds the box of the ROI's cells in that
#'   section as its `roi`. `opacity` (0 to 1) is the picture's starting
#'   opacity. The picture is kept in the data set at the size of the file, or
#'   halved until it fits.
#' @param pictures_source Changes to the pictures a section brought:
#'   `list(section, label, align, opacity)` for each. `align` is laid over the
#'   picture's own placement, as above, and `opacity` replaces its starting
#'   opacity; what is not given is not touched. The picture must be there.
#' @param presets The author's presets of sections, by section name in the
#'   fragments: what `add_section(presets = )` takes (`rotation_degrees`,
#'   `flip_x`, `flip_y`, `point_size`, `point_opacity`, `rois`). They are laid
#'   over the presets the fragment's section has. `rois` needs the ROI column.
#' @param spatial `list(sample_column, roi_column)`: the metadata columns (by
#'   name in the fragments, categorical, kept) that say which sample and which
#'   ROI a cell belongs to. Without it the fragments' own are used.
#' @param link Use hard links where the target is on the same volume; copy
#'   when it is not (or when `FALSE`).
#' @param overwrite Replace an existing data set at `path`.
#' @return The fingerprint of the new data set. `build.json` says how many
#'   files were linked and how many copied.
#' @export
cnxAssemble <- function(
  path,
  fragments,
  select = NULL,
  rename = NULL,
  levels = NULL,
  colors = NULL,
  dataset = NULL,
  defaults = NULL,
  groups = NULL,
  sample_column = NULL,
  pictures = NULL,
  pictures_source = NULL,
  presets = NULL,
  spatial = NULL,
  link = TRUE,
  overwrite = FALSE
) {
  if (
    !is.character(path) || length(path) != 1L || is.na(path) || !nzchar(path)
  ) {
    cnx_abort("`path` must be one non-empty string", class = "cnx_bad_path")
  }
  path <- normalizePath(path, winslash = "/", mustWork = FALSE)
  if (!dir.exists(dirname(path))) {
    cnx_abort(
      sprintf("the directory %s does not exist", dirname(path)),
      class = "cnx_bad_path"
    )
  }
  if (file.exists(path) && !isTRUE(overwrite)) {
    cnx_abort(
      sprintf("%s already exists; use overwrite = TRUE to replace it", path),
      class = "cnx_exists"
    )
  }
  fragments <- unlist(fragments, use.names = FALSE)
  if (!is.character(fragments) || !length(fragments) || anyNA(fragments)) {
    cnx_abort(
      "`fragments` must be the directories of at least one fragment",
      class = "cnx_bad_fragment"
    )
  }
  frags <- lapply(seq_along(fragments), function(i) {
    cnx_read_fragment(fragments[[i]], i)
  })
  cnx_check_fragments_agree(frags)
  st <- cnx_new_state(path, frags[[1L]]$m[["n_cells"]], overwrite, FALSE)
  cnx_guard(st, "cnxAssemble()", {
    asm <- cnx_asm_new(st, frags, link)
    asm$groups <- cnx_asm_check_groups(groups)
    asm$sample_column <- sample_column
    asm$pictures <- pictures
    asm$pictures_source <- pictures_source
    asm$presets <- presets
    asm$spatial <- cnx_asm_check_spatial(spatial)
    cnx_asm_run(asm, select, rename, levels, colors)
    if (!is.null(dataset)) {
      do.call(cnx_w_dataset(st), as.list(dataset))
    }
    if (!is.null(defaults)) {
      do.call(cnx_w_set_defaults(st), as.list(defaults))
    }
    cnx_asm_place_files(asm)
    cnx_finalize(st)
  })
}

# -- reading the fragments ---------------------------------------------------

CNX_BUILD_KEYS <- c(
  "tool",
  "tool_version",
  "r_version",
  "qs2_version",
  "platform",
  "created",
  "fragment"
)

cnx_bad_fragment <- function(...) {
  cnx_abort(sprintf(...), class = "cnx_bad_fragment")
}

cnx_read_fragment <- function(dir, index) {
  ffile <- file.path(dir, "fragment.json")
  if (!file.exists(ffile)) {
    cnx_bad_fragment("%s is not a fragment: it has no fragment.json", dir)
  }
  m <- cnx_read_json(ffile)
  if (!identical(m[["format"]], "cnx-fragment")) {
    cnx_bad_fragment("%s: fragment.json is not a fragment", dir)
  }
  if (!identical(as.integer(m[["version"]]), as.integer(CNX_VERSION))) {
    cnx_bad_fragment(
      "%s: the fragment is of version %s, this package reads %s",
      dir,
      m[["version"]],
      CNX_VERSION
    )
  }
  problems <- cnx_file_problems(dir, m)
  if (nrow(problems)) {
    cnx_bad_fragment(
      "%s is not a complete fragment: %s",
      dir,
      paste(utils::head(problems$message, 3L), collapse = "; ")
    )
  }
  bfile <- file.path(dir, "build.json")
  notes <- if (file.exists(bfile)) cnx_read_json(bfile) else list()
  notes <- notes[setdiff(names(notes), CNX_BUILD_KEYS)]
  list(dir = dir, m = cnx_asm_vectorize(m), notes = notes, index = index)
}

# The writer makes an array of numbers or text a vector (`I()`), which JSON
# prints on one line; a parsed one is a list of single values, which would be
# printed one line each. Turn them back, so an assembled manifest has the bytes
# a written one has. A null among the values becomes a missing value.
cnx_asm_vectorize <- function(x) {
  if (!is.list(x)) {
    return(x)
  }
  if (is.null(names(x)) && length(x)) {
    null <- vapply(x, is.null, NA)
    single <- vapply(
      x,
      function(v) is.null(v) || (is.atomic(v) && length(v) == 1L),
      NA
    )
    kinds <- unique(vapply(
      x[!null],
      function(v) if (is.numeric(v)) "number" else class(v)[[1L]],
      ""
    ))
    if (all(single) && length(kinds) == 1L) {
      return(I(unlist(lapply(x, function(v) if (is.null(v)) NA else v))))
    }
  }
  for (i in seq_along(x)) {
    if (is.list(x[[i]])) {
      x[i] <- list(cnx_asm_vectorize(x[[i]]))
    }
  }
  x
}

cnx_check_fragments_agree <- function(frags) {
  first <- frags[[1L]]$m
  for (f in frags[-1L]) {
    if (
      !identical(f$m[["n_cells"]], first[["n_cells"]]) ||
        !identical(f$m$cells$names$hash, first$cells$names$hash)
    ) {
      cnx_abort(
        sprintf(
          "the fragments are about different cells: %s and %s",
          frags[[1L]]$dir,
          f$dir
        ),
        class = "cnx_inconsistent"
      )
    }
  }
  invisible(NULL)
}

# -- the assembly state ------------------------------------------------------

cnx_asm_new <- function(st, frags, link) {
  asm <- new.env(parent = emptyenv())
  asm$st <- st
  asm$frags <- frags
  asm$link <- isTRUE(link)
  asm$from <- character()
  asm$to <- character()
  asm$meta_key <- list() # "f<fragment>:<old id>" -> list(id, name, recode)
  asm
}

# A file to carry over from a fragment, under its new path.
cnx_asm_file <- function(asm, frag, old, new) {
  asm$from <- c(asm$from, file.path(frag$dir, old))
  asm$to <- c(asm$to, new)
  invisible(NULL)
}

# Put every file in the new directory: a hard link when asked and possible,
# else a copy.
cnx_asm_place_files <- function(asm) {
  st <- asm$st
  if (anyDuplicated(asm$to)) {
    cnx_abort(
      sprintf(
        "two fragments write the same file: %s",
        asm$to[[which(duplicated(asm$to))[[1L]]]]
      ),
      class = "cnx_inconsistent"
    )
  }
  linked <- 0L
  copied <- 0L
  for (i in seq_along(asm$to)) {
    dest <- file.path(st$tmp, asm$to[[i]])
    dir.create(dirname(dest), recursive = TRUE, showWarnings = FALSE)
    if (asm$link && cnx_hard_link(asm$from[[i]], dest)) {
      linked <- linked + 1L
    } else if (file.copy(asm$from[[i]], dest, copy.date = FALSE)) {
      copied <- copied + 1L
    } else {
      cnx_abort(
        sprintf("cannot copy %s", asm$from[[i]]),
        class = "cnx_assemble_failed"
      )
    }
  }
  st$notes[["assembled_files"]] <- list(linked = linked, copied = copied)
  invisible(NULL)
}

# TRUE when `to` is now a second name of the file `from`.
cnx_hard_link <- function(from, to) {
  isTRUE(suppressWarnings(tryCatch(file.link(from, to), error = function(e) {
    FALSE
  })))
}

# -- what to take ------------------------------------------------------------

CNX_ASM_LISTS <- c(
  "meta",
  "projections",
  "expression",
  "sections",
  "trajectories",
  "tables"
)
CNX_ASM_SWITCHES <- c("immune", "hla", "trekker", "gene_lists")

cnx_asm_check_arg <- function(x, what, allowed) {
  if (is.null(x)) {
    return(list())
  }
  if (!is.list(x) || (length(x) && is.null(names(x)))) {
    cnx_abort(
      sprintf("`%s` must be a named list", what),
      class = "cnx_bad_assemble"
    )
  }
  unknown <- setdiff(names(x), allowed)
  if (length(unknown)) {
    cnx_abort(
      sprintf(
        "`%s` has %s; it knows %s",
        what,
        paste(deparse(unknown), collapse = ""),
        paste(allowed, collapse = ", ")
      ),
      class = "cnx_bad_assemble"
    )
  }
  x
}

# Label of an entry in the lists above: what `select` and `rename` call it.
cnx_asm_label <- function(kind, e) {
  switch(
    kind,
    trajectories = paste(e[["method"]], e[["name"]], sep = "/"),
    tables = e[["kind"]],
    e[["name"]]
  )
}

# Every entry of one list over the fragments, in order, with where it is from.
# A metadata column in several fragments must be the same and counts once.
cnx_asm_items <- function(asm, kind, key, select) {
  items <- list()
  for (f in asm$frags) {
    for (e in f$m[[key]]) {
      if (kind == "expression" && isTRUE(e[["stats_only"]])) {
        next # statistics of a feature space another fragment holds
      }
      label <- cnx_asm_label(kind, e)
      at <- if (kind == "tables") {
        NA_integer_
      } else {
        match(label, vapply(items, function(i) i$label, ""))
      }
      if (!is.na(at)) {
        if (kind != "meta" || !cnx_asm_same_column(items[[at]]$entry, e)) {
          cnx_abort(
            sprintf(
              "%s %s is in fragment %d and in fragment %d%s",
              sub("s$", "", kind),
              deparse(label),
              items[[at]]$frag$index,
              f$index,
              if (kind == "meta") " with different content" else ""
            ),
            class = "cnx_inconsistent"
          )
        }
        items[[at]]$also <- c(items[[at]]$also, list(list(frag = f, id = e$id)))
        next
      }
      items[[length(items) + 1L]] <- list(
        frag = f,
        entry = e,
        label = label,
        also = list()
      )
    }
  }
  want <- select[[kind]]
  if (!is.null(want)) {
    if (!is.character(want)) {
      cnx_abort(
        sprintf("`select$%s` must be names", kind),
        class = "cnx_bad_assemble"
      )
    }
    have <- vapply(items, function(i) i$label, "")
    missing <- setdiff(want, have)
    if (length(missing)) {
      cnx_abort(
        sprintf(
          "`select$%s`: no %s in the fragments",
          kind,
          paste(deparse(missing), collapse = "")
        ),
        class = "cnx_bad_assemble"
      )
    }
    items <- items[have %in% want]
    if (kind == "trajectories") {
      # the order asked for: the Viewer opens on the first
      items <- items[order(match(vapply(items, function(i) i$label, ""), want))]
    }
  }
  items
}

cnx_asm_same_column <- function(a, b) {
  identical(a$res$hash, b$res$hash) &&
    identical(a[["kind"]], b[["kind"]]) &&
    identical(a[["levels"]], b[["levels"]]) &&
    identical(a[["levels_res"]]$hash, b[["levels_res"]]$hash)
}

# A second view of the items by the key (fragment index, old id), for the
# entries that point to metadata columns.
cnx_asm_register_meta <- function(asm, item, new_id, final_name) {
  keys <- c(
    list(list(frag = item$frag, id = item$entry$id)),
    item$also
  )
  for (k in keys) {
    asm$meta_key[[sprintf("f%d:%s", k$frag$index, k$id)]] <- list(
      id = new_id,
      name = final_name
    )
  }
}

# -- renaming paths ----------------------------------------------------------

# Rewrite the paths of every resource inside `x` with `map` (a function of one
# path) and note the files to carry. Also the `chunk_path` template.
cnx_asm_rewrite <- function(asm, frag, x, map, carry = TRUE) {
  walk <- function(v) {
    if (!is.list(v)) {
      return(v)
    }
    nm <- names(v)
    if (!is.null(nm) && all(c("path", "bytes", "hash") %in% nm)) {
      new <- map(v$path)
      if (carry) {
        cnx_asm_carry(asm, frag, v, new)
      }
      v$path <- new
      return(v)
    }
    if (!is.null(nm) && "chunk_path" %in% nm) {
      v$chunk_path <- map(v$chunk_path)
    }
    for (i in seq_along(v)) {
      if (is.list(v[[i]])) {
        v[i] <- list(walk(v[[i]]))
      }
    }
    v
  }
  walk(x)
}

# Carry the file of a resource to its new path. A tree resource is a directory:
# its index file and every file the index lists go instead (spec 4.3).
cnx_asm_carry <- function(asm, frag, res, new) {
  if (!identical(res$dtype, "tree")) {
    return(cnx_asm_file(asm, frag, res$path, new))
  }
  members <- cnx_read_tree_index(frag$dir, res)
  if (!is.data.frame(members)) {
    cnx_abort(
      sprintf(
        "the tree %s of a fragment has no usable index (%s)",
        res$path,
        members %||% "missing"
      ),
      class = "cnx_assemble_failed"
    )
  }
  cnx_asm_file(
    asm,
    frag,
    cnx_tree_index_path(res$path),
    cnx_tree_index_path(new)
  )
  for (m in members$path) {
    cnx_asm_file(asm, frag, paste0(res$path, "/", m), paste0(new, "/", m))
  }
  invisible(NULL)
}

# A path mapper: `from` and `to` are prefixes; a path that does not start
# with `from` is a mistake of the caller.
cnx_asm_prefix <- function(from, to) {
  function(path) {
    if (!startsWith(path, from)) {
      cnx_abort(
        sprintf("%s is not under %s", path, from),
        class = "cnx_assemble_failed"
      )
    }
    paste0(to, substring(path, nchar(from) + 1L))
  }
}

cnx_asm_ids <- function(n) {
  vapply(seq_len(n) - 1L, cnx_id, "")
}

# -- the work ----------------------------------------------------------------

cnx_asm_run <- function(asm, select, rename, levels, colors) {
  st <- asm$st
  select <- cnx_asm_check_arg(
    select,
    "select",
    c(CNX_ASM_LISTS, CNX_ASM_SWITCHES)
  )
  rename <- cnx_asm_check_arg(rename, "rename", CNX_ASM_LISTS)
  levels <- cnx_asm_check_arg_by_column(levels, "levels")
  colors <- cnx_asm_check_arg_by_column(colors, "colors")
  for (k in CNX_ASM_SWITCHES) {
    v <- select[[k]]
    if (
      !is.null(v) &&
        !(is.logical(v) && length(v) == 1L && !is.na(v)) &&
        !(is.numeric(v) &&
          length(v) == 1L &&
          !is.na(v) &&
          v >= 1 &&
          v <= length(asm$frags) &&
          v == round(v))
    ) {
      cnx_abort(
        sprintf(
          "`select$%s` must be TRUE or FALSE, or the number of the one fragment that brings it",
          k
        ),
        class = "cnx_bad_assemble"
      )
    }
  }
  new_name <- function(kind, label) {
    r <- rename[[kind]]
    if (is.null(r) || !(label %in% names(r))) label else unname(r[[label]])
  }

  st$parts$cells <- list(names = asm$frags[[1L]]$m$cells$names)
  cnx_asm_file(asm, asm$frags[[1L]], "cells/names.txt.gz", "cells/names.txt.gz")

  meta <- cnx_asm_meta(asm, select, rename, levels, colors)
  st$parts$meta <- meta$entries
  cnx_asm_check_recoded(levels, colors, meta)
  cnx_asm_set_group_ids(asm, meta)

  proj <- cnx_asm_items(asm, "projections", "projections", select)
  st$parts$projections <- lapply(seq_along(proj), function(i) {
    it <- proj[[i]]
    id <- cnx_id(i - 1L)
    e <- cnx_asm_rewrite(
      asm,
      it$frag,
      it$entry,
      cnx_asm_prefix(sprintf("proj/%s.", it$entry$id), sprintf("proj/%s.", id))
    )
    e$id <- id
    e$name <- new_name("projections", it$label)
    e
  })
  cnx_asm_unique(st$parts$projections, "projection")

  expr <- cnx_asm_expression(asm, select, rename, meta, new_name)
  st$parts$expression <- expr

  cnx_asm_spatial(asm, select, rename, new_name)

  traj <- cnx_asm_items(asm, "trajectories", "trajectories", select)
  st$parts$trajectories <- lapply(seq_along(traj), function(i) {
    it <- traj[[i]]
    id <- cnx_id(i - 1L)
    e <- cnx_asm_rewrite(
      asm,
      it$frag,
      it$entry,
      cnx_asm_prefix(sprintf("traj/%s/", it$entry$id), sprintf("traj/%s/", id))
    )
    e$id <- id
    # renamed by "<method>/<name>"; the new name replaces the name only
    e$name <- if (it$label %in% names(rename$trajectories)) {
      unname(rename$trajectories[[it$label]])
    } else {
      it$entry$name
    }
    e
  })
  labels <- vapply(
    st$parts$trajectories,
    function(e) paste(e$method, e$name),
    ""
  )
  if (anyDuplicated(labels)) {
    cnx_abort(
      "two trajectories get the same method and name",
      class = "cnx_inconsistent"
    )
  }

  tabs <- cnx_asm_latest_tables(cnx_asm_items(asm, "tables", "tables", select))
  st$parts$tables <- lapply(seq_along(tabs), function(i) {
    it <- tabs[[i]]
    id <- cnx_id(i - 1L)
    e <- cnx_asm_rewrite(
      asm,
      it$frag,
      it$entry,
      cnx_asm_prefix(
        sprintf("tables/%s.", it$entry$id),
        sprintf("tables/%s.", id)
      )
    )
    e$id <- id
    e
  })
  keys <- vapply(
    st$parts$tables,
    function(e) paste(e$kind, jsonlite::toJSON(e$key, auto_unbox = TRUE)),
    ""
  )
  if (anyDuplicated(keys)) {
    cnx_abort(
      "two tables have the same kind and key",
      class = "cnx_inconsistent"
    )
  }

  # what only one fragment may bring
  for (k in c("immune", "hla", "trekker", "gene_lists")) {
    st$parts[[k]] <- cnx_asm_single(asm, k, select)
  }
  has_typing <- any(vapply(
    st$parts$tables,
    function(e) e$kind == "hla_typing",
    NA
  ))
  if (!is.null(st$parts$hla) && !has_typing && isTRUE(st$parts$hla$typing)) {
    st$parts$hla$typing <- FALSE
  }

  cnx_asm_groups(asm, meta)
  for (f in asm$frags) {
    for (k in names(f$notes)) {
      st$notes[[k]] <- cnx_asm_merge_note(st$notes[[k]], f$notes[[k]])
    }
  }
  invisible(NULL)
}

# A table that a later fragment makes again (the same kind and key) is the
# later one's: what the user asked to be computed replaces what the source
# brought. Two tables of one fragment with the same key stay an error.
cnx_asm_latest_tables <- function(tabs) {
  if (length(tabs) < 2L) {
    return(tabs)
  }
  keys <- vapply(
    tabs,
    function(it) {
      paste(it$entry$kind, jsonlite::toJSON(it$entry$key, auto_unbox = TRUE))
    },
    ""
  )
  at <- vapply(tabs, function(it) as.integer(it$frag$index), 1L)
  replaced <- vapply(
    seq_along(tabs),
    function(i) {
      later <- seq_along(tabs) > i
      any(later & keys == keys[[i]] & at > at[[i]])
    },
    NA
  )
  tabs[!replaced]
}

cnx_asm_merge_note <- function(old, new) {
  if (is.null(old)) {
    return(new)
  }
  if (is.numeric(old) && is.numeric(new)) {
    return(old + new)
  }
  c(as.list(old), as.list(new))
}

cnx_asm_check_arg_by_column <- function(x, what) {
  if (is.null(x)) {
    return(list())
  }
  if (!is.list(x) || (length(x) && is.null(names(x)))) {
    cnx_abort(
      sprintf("`%s` must be a list by column name", what),
      class = "cnx_bad_assemble"
    )
  }
  x
}

cnx_asm_unique <- function(entries, what) {
  nm <- vapply(entries, function(e) e$name, "")
  if (anyDuplicated(nm)) {
    cnx_abort(
      sprintf("two %ss get the name %s", what, deparse(nm[anyDuplicated(nm)])),
      class = "cnx_inconsistent"
    )
  }
  invisible(NULL)
}

# Immune, HLA, Trekker, gene lists: their files keep their paths. One fragment
# at most brings each, unless `select` names the one to take (the number of the
# fragment); gene lists of several fragments are put together, and a name may
# be in one of them only.
cnx_asm_single <- function(asm, key, select) {
  from <- Filter(function(f) !is.null(f$m[[key]]), asm$frags)
  pick <- select[[key]]
  if (isFALSE(pick) || (!length(from) && !is.numeric(pick))) {
    return(NULL)
  }
  if (is.numeric(pick)) {
    from <- Filter(function(f) f$index == pick, from)
    if (!length(from)) {
      cnx_abort(
        sprintf("fragment %d has no %s", pick, key),
        class = "cnx_bad_assemble"
      )
    }
  }
  if (length(from) > 1L && key == "gene_lists") {
    return(cnx_asm_merge_gene_lists(asm, from))
  }
  if (length(from) > 1L) {
    cnx_abort(
      sprintf(
        "%s is in fragments %s: only one may bring it",
        key,
        paste(vapply(from, function(f) f$index, 0L), collapse = " and ")
      ),
      class = "cnx_inconsistent"
    )
  }
  f <- from[[1L]]
  cnx_asm_rewrite(asm, f, f$m[[key]], identity)
}

cnx_asm_merge_gene_lists <- function(asm, from) {
  lists <- list()
  for (f in from) {
    res <- f$m$gene_lists
    one <- cnx_read_json(file.path(f$dir, res$path), res$codec %||% "none")
    twice <- intersect(names(lists), names(one))
    if (length(twice)) {
      cnx_abort(
        sprintf(
          "the gene list %s is in fragment %d and in an earlier one",
          deparse(twice[[1L]]),
          f$index
        ),
        class = "cnx_inconsistent"
      )
    }
    lists <- c(lists, one)
  }
  lists <- lapply(lists, function(v) I(as.character(unlist(v))))
  cnx_write_json(asm$st$tmp, "gene_lists.json", lists)
}

# -- metadata ----------------------------------------------------------------
