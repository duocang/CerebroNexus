# Recipes and file lists the build tests share.

bld_recipe <- function(file, out, format = "h5ad", ...) {
  recipe <- eng_recipe_single(
    list(
      kind = "file",
      path = normalizePath(file, winslash = "/"),
      format = format,
      identity = eng_identity(file)
    ),
    output = list(dir = out, kind = "datasets")
  )
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", strsplit(path, ".", fixed = TRUE)[[1L]]),
      edits[[path]]
    )
  }
  recipe
}

bld_files <- function(path) {
  rel <- sort(list.files(path, recursive = TRUE), method = "radix")
  rel <- setdiff(rel, "build.json")
  stats::setNames(unname(tools::md5sum(file.path(path, rel))), rel)
}
