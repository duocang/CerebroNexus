##----------------------------------------------------------------------------##
## Tab: Trajectory
##
## States by group.
##----------------------------------------------------------------------------##

##----------------------------------------------------------------------------##
## UI element for output.
##----------------------------------------------------------------------------##

output[["trajectory_states_by_group_UI"]] <- renderUI({
  req(input[["trajectory_states_section_visible"]])
  req(trajectory_projection_sent())
  req(trajectory_selection_ok())

  fluidRow(
    cerebroBox(
      title = tagList(
        boxTitle("States by group"),
        cerebroInfoButton("states_by_group_info")
      ),
      tagList(
        ## The same fields as the page toolbars, in a row of the box.
        div(
          class = "cerebro-viz-toolbar cerebro-box-toolbar",
          selectInput(
            "states_by_group_select_other_group",
            label = "Group to compare to",
            choices = c(getGroups(), getCellCycle())
          ),
          selectInput(
            "states_by_group_plot_type",
            label = "Plot type",
            choices = c("Bar chart", "Sankey plot"),
            selected = "Bar chart"
          ),
          ## The values are the keys of the plot's views ("Bar chart|TRUE").
          conditionalPanel(
            condition = "input.states_by_group_plot_type !== 'Sankey plot'",
            selectInput(
              "states_by_group_show_as_percent",
              label = "Bars show",
              choices = c(
                "Number of cells" = "FALSE",
                "Percent of cells" = "TRUE"
              ),
              selected = "FALSE"
            )
          ),
          div(
            class = "cerebro-groups-switches",
            shinyWidgets::materialSwitch(
              inputId = "states_by_group_show_table",
              label = "Show table",
              status = "primary",
              inline = TRUE
            )
          )
        ),
        uiOutput("states_by_group_table_UI")
      )
    )
  )
})
outputOptions(output, "trajectory_states_by_group_UI", priority = 10)

##----------------------------------------------------------------------------##
## UI element that either shows just the plot or also a table.
##----------------------------------------------------------------------------##

output[["states_by_group_table_UI"]] <- renderUI({
  tagList(
    cerebroChartOutput("states_by_group_plot"),
    {
      if (
        !is.null(input[["states_by_group_show_table"]]) &&
          input[["states_by_group_show_table"]] == TRUE
      ) {
        DT::dataTableOutput("states_by_group_table")
      }
    }
  )
})
outputOptions(output, "states_by_group_table_UI", priority = 10)

##----------------------------------------------------------------------------##
## Counts.
##----------------------------------------------------------------------------##

## The cells of the trajectory counted by state and the group to compare to,
## once for the plot and the table: list(counts, levels_group_b) of
## countTableAB().
states_by_group_counts <- reactive({
  grouping_variable <- input[["states_by_group_select_other_group"]]
  countTableAB(
    trajectory_cells_reactive(grouping_variable),
    "state",
    grouping_variable
  )
})

##----------------------------------------------------------------------------##
## Plot.
##----------------------------------------------------------------------------##

## The counts, the percentages and the Sankey plot go in one value; the browser
## shows the one the plot type and percent controls ask for, so changing those
## controls does not come back to R (as in Groups' composition plot).
output[["states_by_group_plot"]] <- renderCerebroChart({
  ## wait for this input
  req(
    trajectory_selection_ok(),
    input[["states_by_group_select_other_group"]]
  )
  grouping_variable <- input[["states_by_group_select_other_group"]]
  counts <- states_by_group_counts()$counts
  colors_for_groups <- assignColorsToGroups(counts, grouping_variable)
  compositionSwitchChart(
    counts,
    "state",
    grouping_variable,
    colors_first = assignColorsToGroups(counts, "state"),
    colors_second = colors_for_groups,
    inputs = c(
      "states_by_group_plot_type",
      "states_by_group_show_as_percent"
    )
  )
})

##----------------------------------------------------------------------------##
## Table.
##----------------------------------------------------------------------------##

output[["states_by_group_table"]] <- viewerLazyRender(function() {
  DT::renderDataTable({
    ## wait for these inputs
    req(
      trajectory_selection_ok(),
      input[["states_by_group_select_other_group"]]
    )

    ##
    grouping_variable <- input[["states_by_group_select_other_group"]]
    counted <- states_by_group_counts()

    ## generate table
    percent <- isTRUE(as.logical(input[["states_by_group_show_as_percent"]]))
    compositionDataTable(
      formatTableAB(
        counted$counts,
        "state",
        grouping_variable,
        "wide",
        percent,
        counted$levels_group_b
      ),
      percent
    )
  })
})

##----------------------------------------------------------------------------##
## Info box that gets shown when pressing the "info" button.
##----------------------------------------------------------------------------##

cerebroRegisterInfo(input, "states_by_group_info", states_by_group_info)

##----------------------------------------------------------------------------##
## Text in info box.
##----------------------------------------------------------------------------##

states_by_group_info <- list(
  title = "Composition of states by another group",
  text = p(
    "Compare trajectory states with the selected group using bars or a Sankey plot. Show the table for exact values. Percentages apply to bars and the table; Sankey links show cell counts."
  )
)
