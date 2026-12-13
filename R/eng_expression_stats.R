# What the `expression` step is given from outside the recipe (spec 6.6.3).
#
# The step counts the group statistics of some grouping columns in the same
# pass that writes the blocks. Which columns they are must be part of its key,
# and must not follow the recipe's `meta.groups`: a column added to the groups
# later gets its statistics from the `groupstats` step, and the blocks are not
# written again. So the columns are the *default* groups of what `ingest`
# staged (the columns an untouched recipe will have as its groups), whatever
# the recipe says, and the input is each such column's name with the hash of
# its content. A recipe whose groups are the defaults needs no `groupstats`
# step; one with other columns gets one step for each of them.

#' The input of the `expression` step, from an `ingest` result
#'
#' @param ingest The directory of the `ingest` result.
#' @return A named list: the default grouping columns (by name, in byte
#'   order) and the hash of each one's content; `NULL` when the data set has
#'   no column that can be a group.
#' @noRd
eng_expression_input <- function(ingest) {
  manifest <- cnx_read_json(file.path(ingest, "fragment", "fragment.json"))
  columns <- eng_default_groups(eng_group_candidates(manifest)$candidates)
  out <- list()
  for (column in sort(columns, method = "radix")) {
    entry <- Find(function(m) identical(m$name, column), manifest$meta)
    out[[column]] <- entry$res$hash %||% ""
  }
  if (length(out)) out
}

#' The plan of a recipe with the input of each data set's `expression` step
#'
#' The input comes from the `ingest` result in the cache, so a data set that
#' is not ingested yet has the step without it (the step is not asked for
#' before `ingest` is done).
#'
#' @param recipe,inputs As for `eng_plan()`.
#' @param cache The cache directory.
#' @noRd
eng_plan_with_cache <- function(recipe, cache, inputs = list()) {
  plan <- eng_plan(recipe, inputs = inputs)
  more <- eng_expression_inputs(plan, cache)
  for (id in names(more)) {
    inputs[[id]]$expression <- more[[id]]$expression
  }
  eng_plan(recipe, inputs = inputs)
}

# `list(<data set id> = list(expression = <input>))` for the data sets of
# `plan` whose `ingest` result is in the cache.
eng_expression_inputs <- function(plan, cache) {
  out <- list()
  for (d in plan$recipe$datasets) {
    node <- plan$nodes[[paste0(d$id, "/ingest")]]
    if (is.null(node) || !eng_result_exists(cache, node$key)) {
      next
    }
    value <- eng_expression_input(eng_result_dir(cache, node$key))
    if (!is.null(value)) {
      out[[d$id]] <- list(expression = value)
    }
  }
  out
}
