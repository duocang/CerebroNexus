## Guided Core stage loader.

## builder_source_group() comes from prerequisite.R, which every Builder
## runtime sources before this loader.
builder_source_group(
  "ui/core_stage",
  c(
    "assay.R",
    "groups.R",
    "projections.R",
    "trajectory.R",
    "specialized.R",
    "stage.R"
  ),
  envir = environment(),
  message = "Builder Core stage source location is unavailable."
)
