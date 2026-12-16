library(testthat)
pkgload::load_all()
local({
  project_env()
  dir <- withr::local_tempdir()
  recipe <- project_recipe(12L)
  for(i in 1:12) {
    id <- sprintf("d%02d", i)
    recipe <- eng_recipe_edit(recipe,c("datasets",id,"meta","groups"),list("seurat_clusters","sample","cell_type"))
    recipe <- eng_recipe_edit(recipe,c("datasets",id,"meta","colors","sample","A"),"#336699")
  }
  project_write(dir,recipe)
  now <- function() proc.time()[[3]]
  measure <- function(i) {
    recipe <- eng_recipe_edit(recipe,c("datasets","d01","name"),paste("Renamed",i))
    json <- bapp_recipe_text(recipe)
    start <- now()
    bapp_project_write(dir,json)
    saved <- now()
    ws <- project_ws()
    start_open <- now()
    opened <- bapp_action_open_project(ws,list(path=dir),"p")
    state <- bapp_ws_state(ws)
    end <- now()
    stopifnot(opened$ok,length(state$datasets)==12,state$datasets[[1]]$name==paste("Renamed",i))
    c(write_ms=saved-start,open_ms=end-start_open)*1000
  }
  print(apply(vapply(1:30,measure,c(write_ms=0,open_ms=0)),1,quantile,c(0.5,0.95,1)))
})
