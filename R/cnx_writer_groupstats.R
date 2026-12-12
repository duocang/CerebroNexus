# Group statistics of a feature space that another fragment holds (spec 5.4,
# 6.6). A grouping column added after the expression was written gets its
# statistics from the blocks (the `groupstats` build step); they are written
# in a fragment of their own: the column, and its statistics under the name of
# the feature space they belong to. `cnxAssemble()` puts them in that feature
# space's entry.

cnx_w_add_group_stats <- function(st) {
  function(expression, column, mean, pct) {
    cnx_guard(
      st,
      sprintf("add_group_stats(%s, %s)", deparse(expression), deparse(column)),
      {
        if (!isTRUE(st$fragment)) {
          cnx_abort(
            "add_group_stats() writes into a fragment; the data set's own feature space has its statistics already",
            class = "cnx_bad_expression"
          )
        }
        known <- st$group_codes[[column]]
        if (is.null(known)) {
          cnx_abort(
            sprintf(
              "%s is not a grouping column; add it with group = TRUE first",
              deparse(column)
            ),
            class = "cnx_bad_expression"
          )
        }
        for (m in list(mean, pct)) {
          if (!is.matrix(m) || !is.numeric(m) || ncol(m) != known$n_levels) {
            cnx_abort(
              sprintf(
                "the statistics of %s are genes x %d levels (numbers)",
                deparse(column),
                known$n_levels
              ),
              class = "cnx_bad_expression"
            )
          }
        }
        if (!identical(dim(mean), dim(pct))) {
          cnx_abort(
            "mean and pct must have the same dimensions",
            class = "cnx_bad_expression"
          )
        }
        entries <- st$parts$expression
        at <- which(vapply(
          entries,
          function(e) {
            isTRUE(e[["stats_only"]]) && identical(e$name, expression)
          },
          NA
        ))
        if (length(at)) {
          entry <- entries[[at]]
          if (known$id %in% vapply(entry$groupstats, function(g) g$id, "")) {
            cnx_abort(
              sprintf(
                "the statistics of %s for %s are already written",
                deparse(column),
                deparse(expression)
              ),
              class = "cnx_duplicate_name"
            )
          }
        } else {
          cnx_claim_name(st, "expression", expression)
          entry <- list(
            id = cnx_next_id(st, "expression"),
            name = expression,
            stats_only = TRUE,
            groupstats = list()
          )
          entries[[length(entries) + 1L]] <- entry
          at <- length(entries)
        }
        path <- function(what) {
          sprintf("groupstats/%s/%s.%s.f32", entry$id, known$id, what)
        }
        entry$groupstats[[length(entry$groupstats) + 1L]] <- list(
          id = known$id,
          mean = cnx_write_array(st$tmp, path("mean"), mean, "f32"),
          pct = cnx_write_array(st$tmp, path("pct"), pct, "f32")
        )
        entries[[at]] <- entry
        st$parts$expression <- entries
        invisible(NULL)
      }
    )
  }
}
