## Builder state loader. Files are evaluated in order in the caller's
## environment so the public and internal API remains identical.

.builder_state_explicit_dir <- get0(
  "dir",
  envir = environment(),
  inherits = FALSE
)
if (
  !is.character(.builder_state_explicit_dir) ||
    length(.builder_state_explicit_dir) != 1L ||
    is.na(.builder_state_explicit_dir)
) {
  .builder_state_explicit_dir <- ""
}
## builder_source_group() comes from prerequisite.R, which every Builder
## runtime sources before this loader.
builder_source_group(
  "state",
  c(
    "core.R",
    "content.R",
    "metadata.R",
    "dataset.R"
  ),
  envir = environment(),
  message = "Builder state source location is unavailable.",
  extra_dirs = file.path(.builder_state_explicit_dir, "state")
)
rm(.builder_state_explicit_dir)
