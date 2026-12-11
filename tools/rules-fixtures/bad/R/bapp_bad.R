observe({ x <<- 1 })
output$u <- renderUI({ actionButton("go", "Go") })
output$v <- renderUI({ tags$div("no input here") })
