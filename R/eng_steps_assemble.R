# The `assemble` step (spec 6.6, E-16): the recipe turned into the arguments of
# `cnxAssemble()`, and the data set written from the fragments the other steps
# left in the cache.
#
# `ingest` wrote everything the source has; here the choices are made: which
# columns, projections, sections and kinds of content to keep, what to rename,
# which columns are the groups, what colours the levels get, and the author's
# defaults. Nothing is read from the source, and no array is rewritten except
# a column whose levels the recipe changes. The files of the fragments are
# hard links in the data set, so this step is cheap whatever the size.

# The recipe's content categories (`content.exclude`) and what each one is in
# a data set: kinds of tables, and the switches and lists of `cnxAssemble()`.
ENG_CONTENT_TABLES <- list(
  marker_genes = "marker_genes",
  most_expressed_genes = "most_expressed_genes",
  enriched_pathways = "enriched_pathways",
  extra_material = c("extra_table", "extra_plot"),
  hla = "hla_typing"
)
ENG_CONTENT_SWITCHES <- c(
  gene_lists = "gene_lists",
  immune_repertoire = "immune",
  hla = "hla",
  hla_tcr_motifs = "hla",
  trekker = "trekker"
)

# `eng_assemble_infos(deps)`: the `fragment.json` of each fragment, in the order
# of the plan, with the step's name.
eng_assemble_infos <- function(deps) {
  dirs <- vapply(
    deps,
    function(d) file.path(d, "fragment"),
    ""
  )
  keep <- file.exists(file.path(dirs, "fragment.json"))
  dirs <- dirs[keep]
  infos <- lapply(dirs, function(d) {
    cnx_read_json(file.path(d, "fragment.json"))
  })
  list(dirs = dirs, steps = names(dirs), infos = infos)
}

eng_info_names <- function(infos, key, field = "name") {
  unique(unlist(lapply(infos, function(i) {
    vapply(i[[key]], function(e) e[[field]], "")
  })))
}

# The defaults of the data set, from the first fragment that has a manifest of
# the columns (the `ingest` one): what the recipe leaves out is taken from
# here, so a recipe that names nothing still gives a data set.
eng_assemble_effective <- function(dataset, frags) {
  ingest <- frags$infos[[match("ingest", frags$steps)]]
  features <- NULL
  if (!is.na(match("expression", frags$steps))) {
    e <- frags$infos[[match("expression", frags$steps)]]$expression[[1L]]
    features <- cnx_read_text(
      file.path(frags$dirs[["expression"]], e$genes$path),
      e$genes$codec
    )
  }
  manifest <- list(
    n_cells = ingest$n_cells,
    meta = ingest$meta,
    projections = ingest$projections,
    spatial = ingest$spatial
  )
  defaults <- eng_default_dataset(
    manifest,
    features = features,
    exclude_meta = unlist(dataset$meta$exclude),
    exclude_projections = unlist(dataset$projections$exclude)
  )
  defaults$blocked <- NULL
  eng_fill_defaults(dataset, defaults)
}

# -- the arguments -------------------------------------------------------------

#' The arguments of `cnxAssemble()` for a data set.
#'
#' @param eff The data set of the recipe with the defaults filled in.
#' @param frags `eng_assemble_infos()`.
#' @return `list(args, notes)`: `args` for `cnxAssemble()` (all but `path` and
#'   `fragments`), `notes` what the recipe asks that the data set cannot show.
#' @noRd
eng_assemble_args <- function(eff, frags) {
  infos <- frags$infos
  notes <- character()
  bad <- function(msg) eng_abort(msg, class = "eng_bad_recipe")

  columns <- unlist(lapply(infos, function(i) i$meta), recursive = FALSE)
  labels <- unique(vapply(columns, function(m) m$name, ""))
  first_of <- function(label) {
    columns[[match(label, vapply(columns, function(m) m$name, ""))]]
  }

  # metadata
  exclude <- unlist(eff$meta$exclude)
  kept <- setdiff(labels, exclude)
  groups <- unlist(eff$meta$groups)
  if (!length(groups)) {
    bad("the data set has no grouping column")
  }
  for (g in groups) {
    if (!g %in% labels) {
      bad(sprintf("the grouping column '%s' is not in the data", g))
    }
    if (!g %in% kept) {
      bad(sprintf("the grouping column '%s' is also left out", g))
    }
    if (!identical(first_of(g)$kind, "categorical")) {
      bad(sprintf("the grouping column '%s' is a number", g))
    }
  }
  main <- eff$meta$main_group %||% groups[[1L]]
  if (!main %in% groups) {
    bad(sprintf("the main group '%s' is not one of the groups", main))
  }
  cycle <- unlist(eff$meta$roles$cell_cycle)
  cycle <- cycle[cycle %in% groups]
  if (length(unlist(eff$meta$roles$cell_cycle)) > 1L) {
    notes <- c(
      notes,
      "the data set names one cell-cycle column; the first of those chosen that is a group is used"
    )
  }
  sample <- eff$meta$roles$sample
  if (!is.null(sample)) {
    if (!sample %in% kept || !identical(first_of(sample)$kind, "categorical")) {
      bad(sprintf(
        "the sample column '%s' is not a kept category column",
        sample
      ))
    }
  }

  rename <- unlist(eff$meta$rename)
  rename <- rename[names(rename) %in% kept]
  final <- function(label) {
    if (label %in% names(rename)) unname(rename[[label]]) else label
  }

  select <- list(meta = kept)
  # colours
  colors <- eng_assemble_colors(eff, first_of, groups, kept)
  levels <- eng_assemble_levels(eff, first_of, kept)

  # projections
  proj <- eng_info_names(infos, "projections")
  keep_proj <- setdiff(proj, unlist(eff$projections$exclude))
  select$projections <- keep_proj
  default_proj <- eff$projections$default
  if (!is.null(default_proj) && !default_proj %in% keep_proj) {
    bad(sprintf(
      "the first projection '%s' is not one that is kept",
      default_proj
    ))
  }
  if (!is.null(eff$projections$linked)) {
    notes <- c(
      notes,
      "projections.linked is read by the Viewer from the recipe's defaults only when the manifest has a place for it; it is not written"
    )
  }

  # trajectories
  traj <- unlist(lapply(infos, function(i) {
    vapply(i$trajectories, function(e) paste(e$method, e$name, sep = "/"), "")
  }))
  content_out <- unlist(eff$content$exclude)
  select$trajectories <- if ("trajectory" %in% content_out) {
    character()
  } else {
    setdiff(traj, unlist(eff$trajectories$exclude))
  }
  # The Viewer opens on the first trajectory, and the manifest has no place for
  # a default: the default one is written first.
  default_traj <- eff$trajectories$default
  if (!is.null(default_traj) && length(select$trajectories)) {
    if (!default_traj %in% select$trajectories) {
      bad(sprintf(
        "the default trajectory '%s' is not one that is kept",
        default_traj
      ))
    }
    select$trajectories <- c(
      default_traj,
      setdiff(select$trajectories, default_traj)
    )
  }

  # sections
  sections <- eng_info_names(infos, "sections")
  if (!length(sections)) {
    sections <- unlist(lapply(infos, function(i) {
      vapply(i$spatial$sections, function(s) s$name, "")
    }))
  }
  asked <- unlist(eff$spatial$sections)
  select$sections <- if ("spatial" %in% content_out) {
    character()
  } else if (length(asked)) {
    intersect(sections, asked)
  } else {
    sections
  }
  spatial <- if ("spatial" %in% content_out) {
    list()
  } else {
    eng_assemble_spatial(eff, first_of, kept, bad)
  }

  if ("mean_expression" %in% content_out) {
    notes <- c(
      notes,
      "content.exclude mean_expression is not applied: the group statistics are what the Groups and Expression pages read"
    )
  }
  # tables and the single pieces
  kinds <- unique(unlist(lapply(infos, function(i) {
    vapply(i$tables, function(e) e$kind, "")
  })))
  drop <- unlist(ENG_CONTENT_TABLES[intersect(
    content_out,
    names(ENG_CONTENT_TABLES)
  )])
  select$tables <- setdiff(kinds, drop)
  for (k in unique(ENG_CONTENT_SWITCHES)) {
    gone <- names(ENG_CONTENT_SWITCHES)[ENG_CONTENT_SWITCHES == k]
    if (any(gone %in% content_out)) {
      select[[k]] <- FALSE
    }
  }
  ingest_at <- match("ingest", frags$steps)
  attach_at <- match("attach", frags$steps)
  source_of <- function(key) {
    if (isFALSE(select[[key]])) {
      return(NULL)
    }
    having <- which(vapply(infos, function(i) !is.null(i[[key]]), NA))
    if (length(having) < 2L) {
      return(NULL)
    }
    want <- if (key == "immune") {
      eff$content$sources$immune_repertoire
    } else {
      eff$content$sources$hla_tcr_motifs
    }
    # the attached file, or what the source brought
    if (
      identical(want, "attachment") &&
        !is.na(attach_at) &&
        attach_at %in% having
    ) {
      attach_at
    } else if (!is.na(ingest_at) && ingest_at %in% having) {
      ingest_at
    } else {
      having[[1L]]
    }
  }
  for (k in c("immune", "hla")) {
    pick <- source_of(k)
    if (!is.null(pick)) {
      select[[k]] <- pick
    }
  }

  # defaults, in the final names
  roles <- eff$meta$roles
  have <- function(label) !is.null(label) && label %in% kept
  metrics <- list()
  if (have(roles$nUMI)) {
    metrics$nUMI <- final(roles$nUMI)
  }
  if (have(roles$nGene)) {
    metrics$nGene <- final(roles$nGene)
  }
  if ("percent_mt" %in% kept) {
    metrics$mito <- final("percent_mt")
  }
  if ("percent_ribo" %in% kept) {
    metrics$ribo <- final("percent_ribo")
  }
  appearance <- eff$appearance
  defaults <- list(
    projection = default_proj,
    color_by = final(main),
    point_size = appearance$point_size,
    point_opacity = appearance$point_opacity,
    variable_to_compare = if (!is.null(appearance$variable_to_compare)) {
      final(appearance$variable_to_compare)
    },
    metrics = if (length(metrics)) metrics,
    display = appearance$display,
    immune_tabs = if (!is.null(appearance$immune_tabs)) {
      unlist(appearance$immune_tabs)
    }
  )
  defaults <- defaults[!vapply(defaults, is.null, NA)]

  dataset <- list(name = eff$name)
  if (!is.null(eff$organism) && eff$organism %in% c("hg", "mm")) {
    dataset$organism <- eff$organism
  }
  if (!is.null(eff$source$path)) {
    dataset$source <- basename(eff$source$path)
  }

  list(
    args = list(
      select = select,
      rename = if (length(rename)) list(meta = rename),
      levels = if (length(levels)) levels,
      colors = if (length(colors)) colors,
      dataset = dataset,
      defaults = defaults,
      groups = list(
        columns = groups,
        main_group = main,
        cell_cycle = if (length(cycle)) cycle[[1L]]
      ),
      sample_column = sample,
      pictures = spatial$pictures,
      pictures_source = spatial$pictures_source,
      presets = spatial$presets,
      spatial = spatial$columns
    ),
    notes = notes
  )
}

# What the recipe's `spatial` part says about the pictures, the looks and the
# sample and ROI columns, as the arguments of `cnxAssemble()` (spec 6.5.1,
# 6.6.8). A picture with a `file` is one the recipe adds (`pictures`); one
# without is a picture the source has, of which only `align` is changed
# (`pictures_source`). The opacity is part of `align` in the recipe and a
# setting of its own in the data set. Sections and columns are named as in the
# source, like the other choices.
eng_assemble_spatial <- function(eff, first_of, kept, bad) {
  sp <- eff$spatial
  columns <- list()
  for (what in c("sample_column", "roi_column")) {
    v <- sp[[what]]
    if (is.null(v)) {
      next
    }
    if (!v %in% kept) {
      bad(sprintf("spatial.%s '%s' is not a kept column", what, v))
    }
    if (!identical(first_of(v)$kind, "categorical")) {
      bad(sprintf("spatial.%s '%s' is a number", what, v))
    }
    columns[[what]] <- v
  }
  pictures <- list()
  source <- list()
  for (img in sp$images) {
    align <- img$align
    opacity <- align$opacity
    align$opacity <- NULL
    if (is.null(img$file) && is.null(img$url)) {
      if (!is.null(img$range) || !is.null(img$region)) {
        bad(sprintf(
          "spatial.images '%s' of section '%s' is a picture the source has: only align can be changed",
          img$label,
          img$section
        ))
      }
      source[[length(source) + 1L]] <- list(
        section = img$section,
        label = img$label,
        align = if (length(align)) align,
        opacity = opacity
      )
    } else {
      pictures[[length(pictures) + 1L]] <- list(
        section = img$section,
        label = img$label,
        file = if (!is.null(img$file)) eng_attach_path(img$file),
        url = img$url,
        channels = img$channels,
        link = img$link,
        registration = eng_image_registration(img$registration),
        range = img$range,
        align = if (length(align)) align,
        region = img$region,
        opacity = opacity
      )
    }
  }
  presets <- list()
  for (looks in list(sp$transform, sp$point)) {
    for (section in names(looks)) {
      presets[[section]] <- c(presets[[section]], looks[[section]])
    }
  }
  for (section in names(sp$roi)) {
    if (length(sp$roi[[section]])) {
      presets[[section]] <- c(
        presets[[section]],
        list(rois = sp$roi[[section]])
      )
    }
  }
  list(
    pictures = if (length(pictures)) pictures,
    pictures_source = if (length(source)) source,
    presets = if (length(presets)) presets,
    columns = if (length(columns)) columns
  )
}

# Colours of the levels, by column, for `cnxAssemble()`: the palette's colours
# for the levels of each grouping column (not for `dataset`, which keeps what
# the file brought), then the recipe's own colours over them.
eng_assemble_colors <- function(eff, first_of, groups, kept) {
  palette <- eff$meta$palette %||% "cerebro"
  out <- list()
  levels_of <- function(entry) {
    lv <- as.character(unlist(entry$levels))
    if (!is.null(entry$na_level)) {
      lv <- lv[-(entry$na_level + 1L)]
    }
    lv
  }
  if (!identical(palette, "dataset")) {
    for (g in groups) {
      lv <- levels_of(first_of(g))
      out[[g]] <- stats::setNames(eng_palette_colors(palette, length(lv)), lv)
    }
  }
  for (g in names(eff$meta$colors)) {
    if (!g %in% kept) {
      next
    }
    mine <- unlist(eff$meta$colors[[g]])
    out[[g]] <- c(
      out[[g]][setdiff(names(out[[g]]), names(mine))],
      mine
    )
  }
  out
}

# The levels, by column, for `cnxAssemble()`: the order the recipe gives each
# column (every level takes itself), the level of missing values last. The
# colours stay with the level names, so a new order does not recolour.
eng_assemble_levels <- function(eff, first_of, kept) {
  out <- list()
  for (g in names(eff$meta$level_order)) {
    if (!g %in% kept) {
      next
    }
    entry <- first_of(g)
    have <- eng_meta_orderable(entry)
    wanted <- as.character(unlist(eff$meta$level_order[[g]]))
    if (is.null(have) || !setequal(wanted, have)) {
      eng_abort(
        sprintf("the order of the levels of '%s' does not fit the column", g),
        class = "eng_bad_recipe"
      )
    }
    na <- if (!is.null(entry$na_level)) {
      as.character(unlist(entry$levels))[[entry$na_level + 1L]]
    }
    keep <- c(wanted, na)
    out[[g]] <- stats::setNames(as.list(keep), keep)
  }
  out
}

# What the writer says about the pictures it halved (BI-P17): a note of the
# build report for each, naming the picture and the section by their names.
# A picture is halved until its long side is at most 8,192 pixels (spec 4.8);
# that is not a refusal, but the author should know the first level is smaller
# than the file.
eng_assemble_halved <- function(dataset_dir, build) {
  rows <- build$image_downscaled
  if (!length(rows)) {
    return(character())
  }
  m <- cnx_read_json(file.path(dataset_dir, "manifest.json"))
  vapply(
    rows,
    function(r) {
      section <- Filter(
        function(s) identical(s$id, r$section),
        m$spatial$sections
      )[[1L]]
      picture <- Filter(
        function(i) identical(i$id, r$picture),
        section$images
      )[[1L]]
      first <- picture$levels[[1L]]
      sprintf(
        "picture '%s' of section '%s' is %d x %d pixels, more than a first level may have: it is halved %d time%s, to %d x %d",
        picture$label,
        section$name,
        as.integer(r$source_width),
        as.integer(r$source_height),
        as.integer(r$halvings),
        if (r$halvings == 1L) "" else "s",
        as.integer(first$width),
        as.integer(first$height)
      )
    },
    ""
  )
}

# -- the step ------------------------------------------------------------------

eng_run_assemble <- function(ctx) {
  started <- proc.time()[["elapsed"]]
  frags <- eng_assemble_infos(ctx$deps)
  if (!"ingest" %in% frags$steps) {
    eng_abort("the data set has no ingest result", class = "eng_bad_plan")
  }
  eff <- eng_assemble_effective(ctx$dataset, frags)
  made <- eng_assemble_args(eff, frags)
  if ("images" %in% names(ctx$deps)) {
    made$args$pictures <- eng_cached_images(
      made$args$pictures, ctx$deps[["images"]], eff$spatial$images
    )
  }
  path <- file.path(ctx$dir, "dataset.cnx")
  if (!is.null(ctx$recipe$output$remote_image_hosts)) {
    old <- options(cerebro.remote_image_hosts = unlist(ctx$recipe$output$remote_image_hosts))
    on.exit(options(old), add = TRUE)
  }
  fingerprint <- do.call(
    cnxAssemble,
    c(list(path = path, fragments = unname(frags$dirs)), made$args)
  )
  build <- cnx_read_json(file.path(path, "build.json"))
  writeBin(
    charToRaw(enc2utf8(paste0(
      cnx_to_json(list(
        fingerprint = fingerprint,
        fragments = I(frags$steps),
        assembled_files = build$assembled_files,
        elapsed_seconds = round(proc.time()[["elapsed"]] - started, 3),
        left_out = I(c(made$notes, eng_assemble_halved(path, build)))
      )),
      "\n"
    ))),
    file.path(ctx$dir, "assemble.json")
  )
  invisible(NULL)
}
