# Objects in memory as sources (spec 6.2).
#
# The export functions (`exportFromSeurat()` and the others) are given an
# object, not a file. A recipe is plain data, so it cannot hold one: it holds
# `list(kind = "object", id, format)` and the object itself waits in this
# process under that id until the build is done. The id is the only thing a
# step key sees, and no product records it, so the same object gives the same
# data set whatever its id was. A source of this kind only exists in the
# process that registered it: the engine runs such a recipe in this process
# (`eng_export_build()`), never in a worker.

eng_objects <- new.env(parent = emptyenv())
eng_objects$count <- 0L

# Puts an object (Seurat, SingleCellExperiment) where the steps can find it and
# returns the recipe's `source` for it.
eng_object_register <- function(object) {
  format <- if (inherits(object, "Seurat")) {
    "seurat"
  } else if (inherits(object, "SingleCellExperiment")) {
    "sce"
  } else {
    eng_abort(
      "an object source is a Seurat or a SingleCellExperiment object",
      class = "eng_bad_source"
    )
  }
  eng_objects$count <- eng_objects$count + 1L
  id <- sprintf("object-%d", eng_objects$count)
  assign(id, object, envir = eng_objects)
  list(kind = "object", id = id, format = format)
}

eng_object_exists <- function(id) {
  exists(id, envir = eng_objects, inherits = FALSE)
}

eng_object_get <- function(id) {
  if (!eng_object_exists(id)) {
    eng_abort(
      sprintf("the object %s is not in this process any more", id),
      class = "eng_missing_source"
    )
  }
  get(id, envir = eng_objects, inherits = FALSE)
}

eng_object_release <- function(id) {
  if (eng_object_exists(id)) {
    rm(list = id, envir = eng_objects)
  }
  invisible(NULL)
}
