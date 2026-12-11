# Writer method for trajectories (spec 4.9): add_trajectory(). A trajectory is
# the set of cells that have a pseudotime, their position in a 2-D space, a
# state per cell, and optional edges drawn under the points.

# Methods the Trajectory page can show (TRJ-001). A trajectory of another method
# is written but does not make the page visible.
CNX_TRAJECTORY_METHODS <- c(
  "monocle2",
  "paga",
  "scvelo",
  "pseudotime",
  "marker_guided",
  "illustrative",
  "published_pseudotime"
)

# Edges as an n x 4 matrix of segment ends (x0, y0, x1, y1). Accepts that
# matrix, or the data frame the old exporters made (source_dim_1, source_dim_2,
# target_dim_1, target_dim_2; names and weights are not kept: nothing reads
# them).
cnx_trajectory_edges <- function(edges, label) {
  if (is.null(edges)) {
    return(NULL)
  }
  bad <- function(why) {
    cnx_abort(
      sprintf("trajectory %s: edges: %s", label, why),
      class = "cnx_bad_trajectory"
    )
  }
  cols <- c("source_dim_1", "source_dim_2", "target_dim_1", "target_dim_2")
  if (is.data.frame(edges)) {
    if (!all(cols %in% names(edges))) {
      bad(sprintf(
        "a data frame needs the columns %s",
        paste(cols, collapse = ", ")
      ))
    }
    edges <- as.matrix(edges[, cols])
  }
  if (!is.matrix(edges) || !is.numeric(edges) || ncol(edges) != 4L) {
    bad("must be a numeric matrix with 4 columns (x0, y0, x1, y1)")
  }
  if (!nrow(edges)) {
    return(NULL)
  }
  if (!all(is.finite(edges))) {
    bad("segment ends must be finite")
  }
  unname(edges)
}

cnx_w_add_trajectory <- function(st) {
  function(method, name, rows, xy, pseudotime, state = NULL, edges = NULL) {
    cnx_guard(
      st,
      sprintf("add_trajectory(%s, %s)", deparse(method), deparse(name)),
      {
        for (v in list(method, name)) {
          if (!is.character(v) || length(v) != 1L || is.na(v) || !nzchar(v)) {
            cnx_abort(
              "a trajectory needs a method and a name, each one non-empty string",
              class = "cnx_bad_trajectory"
            )
          }
        }
        label <- sprintf("%s/%s", method, name)
        bad <- function(why) {
          cnx_abort(
            sprintf("trajectory %s: %s", label, why),
            class = "cnx_bad_trajectory"
          )
        }
        cnx_claim_name(st, "trajectory", label)
        tid <- cnx_next_id(st, "trajectory")
        rows <- cnx_section_rows(rows, st$cell_names, label)
        n <- length(rows)
        if (!is.numeric(pseudotime) || length(pseudotime) != n) {
          bad("`pseudotime` must be one number per cell")
        }
        xy <- cnx_section_xy(xy, n, "down", label)
        if (is.null(state)) {
          state <- rep("cells", n)
        }
        if (length(state) != n) {
          bad("`state` must have one value per cell")
        }
        if (is.numeric(state)) {
          state <- factor(state)
        }
        # only cells with a pseudotime belong to the trajectory
        pseudotime <- as.double(pseudotime)
        pseudotime[is.nan(pseudotime) | is.infinite(pseudotime)] <- NA_real_
        keep <- !is.na(pseudotime)
        if (!any(keep)) {
          bad("no cell has a pseudotime")
        }
        if (!all(keep)) {
          st$notes[["trajectory_cells_without_pseudotime"]] <- c(
            st$notes[["trajectory_cells_without_pseudotime"]],
            list(list(trajectory = tid, cells = sum(!keep)))
          )
        }
        rows <- rows[keep]
        xy <- xy[keep, , drop = FALSE]
        pseudotime <- pseudotime[keep]
        state <- state[keep]
        ord <- order(rows)
        rows <- rows[ord]
        xy <- xy[ord, , drop = FALSE]
        pseudotime <- pseudotime[ord]
        state <- state[ord]
        edge_matrix <- cnx_trajectory_edges(edges, label)

        dir <- sprintf("traj/%s", tid)
        rows_res <- cnx_write_array(
          st$tmp,
          paste0(dir, "/rows.u32"),
          rows - 1L,
          "u32"
        )
        xy_res <- cnx_write_array(st$tmp, paste0(dir, "/xy.f32"), xy, "f32")
        pt_res <- cnx_write_array(
          st$tmp,
          paste0(dir, "/pseudotime.f32"),
          pseudotime,
          "f32"
        )
        range_ <- signif(cnx_round_f32(range(pseudotime)), 9)
        state_entry <- cnx_write_categorical(
          st,
          paste0(dir, "/state"),
          state,
          cnx_meta_kind(state, label),
          label
        )
        edge_entry <- NULL
        if (!is.null(edge_matrix)) {
          edge_entry <- list(
            n = nrow(edge_matrix),
            res = cnx_write_array(
              st$tmp,
              paste0(dir, "/edges.f32"),
              edge_matrix,
              "f32"
            )
          )
        }
        entry <- list(
          id = tid,
          method = method,
          name = name,
          n = length(rows),
          rows = rows_res,
          xy = xy_res,
          bounds = cnx_projection_bounds(xy),
          pseudotime = list(min = range_[1], max = range_[2], res = pt_res),
          state = state_entry,
          edges = edge_entry
        )
        st$parts$trajectories[[length(st$parts$trajectories) + 1L]] <- entry
        invisible(tid)
      }
    )
  }
}
