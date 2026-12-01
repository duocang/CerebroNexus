## Deterministic Builder plan loader.

## builder_source_group() comes from prerequisite.R, which every Builder
## runtime sources before this loader.
builder_source_group(
  "plan",
  c(
    "defaults.R",
    "assets.R",
    "preflight.R",
    "freeze.R"
  ),
  envir = environment(),
  message = "Builder plan source location is unavailable."
)
