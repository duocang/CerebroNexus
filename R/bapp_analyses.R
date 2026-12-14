# The optional analyses in the Builder (B-15, spec 6.6.5, 6.6.6, 6.11).
#
# An analysis starts when the recipe asks for it: `eng_precompute()` puts its
# step among the work ahead, so there is nothing to start here. What this file
# decides is what an analysis that ended without a result means:
#
# - the data set stays as usable as it was (`bapp_dataset_status()` does not
#   count it) and the other analyses go on;
# - it is a problem of the list: a warning, because the build goes on without
#   it (`BI-A13`), or a blocking one when the user asked that the analyses
#   must succeed (`analyses.must_succeed`, `BI-A11`);
# - the build leaves it out, and the report says so;
# - the user can ask for it again (`retry` with the step), and a change of the
#   recipe that gives the step another key starts it anew.

# What the page and the report call each analysis.
BAPP_ANALYSIS_LABELS <- c(
  percent_mt_ribo = "Mitochondrial and ribosomal share",
  most_expressed = "Most expressed genes",
  markers = "Marker genes",
  pathways = "Enriched pathways"
)

# The analyses that cannot be computed without another: when the second is
# left out, so is the first.
BAPP_ANALYSIS_NEEDS <- c(pathways = "markers")

bapp_analysis_name <- function(step) {
  sub(paste0("^", BAPP_ANALYSIS_PREFIX), "", step)
}

bapp_analysis_label <- function(name) {
  if (name %in% names(BAPP_ANALYSIS_LABELS)) {
    BAPP_ANALYSIS_LABELS[[name]]
  } else {
    name
  }
}

# The text of an error (`NA` or none is no text).
bapp_error_text <- function(error) {
  if (is.null(error) || length(error) != 1L || is.na(error)) "" else error
}

# What a step's error says first: the engine's own wrapper words left off, and
# only the first line (the rest is the chain of causes; the page has all of
# it).
bapp_error_headline <- function(error) {
  text <- sub("^step [^ ]+ failed: ", "", bapp_error_text(error))
  if (!nzchar(text)) {
    return("")
  }
  strsplit(text, "\r?\n")[[1L]][[1L]]
}

# A step and the analyses that cannot be had without it (the marker genes: the
# pathways).
bapp_step_with_dependents <- function(step) {
  name <- bapp_analysis_name(step)
  later <- names(BAPP_ANALYSIS_NEEDS)[BAPP_ANALYSIS_NEEDS == name]
  if (!length(later)) {
    return(step)
  }
  c(step, paste0(BAPP_ANALYSIS_PREFIX, later))
}

# The data set of the recipe with this id.
bapp_recipe_dataset <- function(recipe, id) {
  for (d in recipe$datasets) {
    if (identical(d$id, id)) {
      return(d)
    }
  }
  NULL
}

# The steps of the analyses that ended without a result and are still wanted
# by the recipe, as `ws$ended` keeps them (`ended` is a list by key).
bapp_analyses_ended <- function(ws) {
  keys <- intersect(names(ws$ended), ws$plan_nodes$key)
  keep <- vapply(
    keys,
    function(k) startsWith(ws$ended[[k]]$step, BAPP_ANALYSIS_PREFIX),
    NA
  )
  ws$ended[keys[keep]]
}

# What an analysis that ended says, for the problem list and the report.
bapp_analysis_say <- function(entry, must_succeed) {
  label <- bapp_analysis_label(bapp_analysis_name(entry$step))
  error <- bapp_error_headline(entry$error)
  because <- if (nzchar(error)) paste0(": ", error) else ""
  what <- if (identical(entry$state, "cancelled")) {
    sprintf("%s was stopped", label)
  } else {
    sprintf("%s failed%s", label, because)
  }
  paste0(
    what,
    if (must_succeed) {
      "; the build waits until it succeeds (analyses must succeed is on)"
    } else {
      "; the build goes on without it"
    }
  )
}

#' The problems the analyses that ended add to the list
#'
#' One for each analysis of the data sets that ended without a result: blocking
#' (`BI-A11`) when the data set's analyses must succeed, a warning (`BI-A13`)
#' otherwise. The `fact` holds how it ended, so an acknowledged warning comes
#' back when the analysis ends in another way.
#' @return A list by data set id of the problems `eng_issues()` takes in
#'   `staged[[id]]$problems`.
#' @noRd
bapp_analysis_problems <- function(ws) {
  ended <- bapp_analyses_ended(ws)
  out <- list()
  for (e in ended) {
    set <- bapp_recipe_dataset(ws$recipe, e$dataset)
    if (is.null(set)) {
      next
    }
    must <- isTRUE(set$analyses$must_succeed)
    name <- bapp_analysis_name(e$step)
    out[[e$dataset]] <- c(
      out[[e$dataset]],
      list(list(
        code = if (must) "BI-A11" else "BI-A13",
        field = paste0("analyses.", name),
        message = bapp_analysis_say(e, must),
        fact = paste(e$state, name, bapp_error_text(e$error), sep = ":")
      ))
    )
  }
  out
}

# An analysis the recipe no longer asks for (or asks for with another key) is
# forgotten, so that asking for it again is a fresh try and not the old failure.
bapp_ws_forget_left_analyses <- function(ws) {
  keys <- names(ws$ended)
  gone <- keys[vapply(
    keys,
    function(k) {
      startsWith(ws$ended[[k]]$step, BAPP_ANALYSIS_PREFIX) &&
        !k %in% ws$plan_nodes$key
    },
    NA
  )]
  for (key in gone) {
    ws$ended[[key]] <- NULL
  }
  if (!is.null(ws$jobs)) {
    ws$jobs$stopped_keys <- setdiff(ws$jobs$stopped_keys, gone)
  }
  invisible(gone)
}

#' The analyses the build leaves out
#'
#' The ones that ended without a result, for the data sets whose analyses need
#' not succeed, and what cannot be computed without them (the pathways need the
#' marker genes).
#' @return A list by data set id of `list(name = <analysis>, note = <text>)`,
#'   one for each analysis left out; empty when nothing is.
#' @noRd
bapp_analyses_left_out <- function(ws) {
  out <- list()
  for (e in bapp_analyses_ended(ws)) {
    set <- bapp_recipe_dataset(ws$recipe, e$dataset)
    if (is.null(set) || isTRUE(set$analyses$must_succeed)) {
      next
    }
    if (is.null(out[[e$dataset]])) {
      out[[e$dataset]] <- list()
    }
    out[[e$dataset]][[bapp_analysis_name(e$step)]] <- bapp_analysis_say(
      e,
      FALSE
    )
  }
  for (id in names(out)) {
    set <- bapp_recipe_dataset(ws$recipe, id)
    for (name in names(BAPP_ANALYSIS_NEEDS)) {
      needed <- BAPP_ANALYSIS_NEEDS[[name]]
      if (
        needed %in%
          names(out[[id]]) &&
          isTRUE(set$analyses[[name]]) &&
          is.null(out[[id]][[name]])
      ) {
        out[[id]][[name]] <- sprintf(
          "%s needs %s, which was left out",
          bapp_analysis_label(name),
          tolower(bapp_analysis_label(needed))
        )
      }
    }
  }
  out
}

# The recipe without the analyses of `left` (what `bapp_analyses_left_out()`
# gives), for the build.
bapp_analyses_strip <- function(recipe, left) {
  for (i in seq_along(recipe$datasets)) {
    names <- names(left[[recipe$datasets[[i]]$id]])
    for (name in names) {
      recipe$datasets[[i]]$analyses[[name]] <- NULL
    }
    if (!length(recipe$datasets[[i]]$analyses)) {
      recipe$datasets[[i]]$analyses <- NULL
    }
  }
  recipe
}

# The notes of what was left out, for `left_out` of the report: no path and no
# machine name in them.
bapp_analyses_report_notes <- function(left) {
  lapply(left, function(notes) {
    unname(vapply(notes, eng_report_scrub, ""))
  })
}
