##----------------------------------------------------------------------------##
## Tab: Overview
##----------------------------------------------------------------------------##
source(
  paste0(
    Cerebro.options[["cerebro_root"]],
    "/viewer/overview/UI_projection.R"
  ),
  local = TRUE
)

tab_overview <- tabItem(
  tabName = "overview",
  ## necessary to ensure alignment of table headers and content
  cerebroTableHeaderCSS("overview_details_selected_cells_table"),
  overviewProjectionUI(),
  uiOutput("overview_selected_cells_plot_UI"),
  uiOutput("overview_selected_cells_table_UI")
)
