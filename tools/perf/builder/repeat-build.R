library(CerebroNexus)
environment_run <- new.env(parent=asNamespace("CerebroNexus"))
evalq({
local({
 out <- withr::local_tempdir()
 withr::local_options(cerebro.builder.picker=function(kind) list(paths=out))
 root <- withr::local_tempdir()
 ws <- bapp_workspace(scratch=bapp_scratch_create(root),queue=list(workers=2L,estimate=function(task,cache) 0))
 withr::defer(bapp_ws_close(ws))
 bapp_test_statuses <- function(s) vapply(s$datasets,function(d)d$status,"")
 bapp_test_settle <- function(ws,done,timeout) {
   start <- now()
   repeat {
     bapp_ws_tick(ws)
     state <- bapp_ws_state(ws)
     if(done(state)) return(state)
     stopifnot(now()-start<timeout)
     Sys.sleep(.025)
   }
 }
 now <- function() proc.time()[[3]]
 start <- now()
 bapp_ws_add_paths(ws,Sys.getenv("BINPUT"))
 state <- bapp_test_settle(ws,function(s) all(bapp_test_statuses(s)%in%c("ready","failed")),timeout=600)
 print(bapp_test_statuses(state))
 cat("ready",now()-start,"\n")
 stopifnot(all(bapp_test_statuses(state)=="ready"))
 for(i in 1:5){
   if(i==5)stopifnot(bapp_ws_edit(ws,'{"rid":1,"path":["datasets","d01","name"],"value":"Renamed"}')$ok)
   t <- now()
   stopifnot(bapp_action_build(ws,list(),"page1")$ok)
   state <- bapp_test_settle(ws,function(s) s$build$phase%in%c("done","failed"),timeout=600)
   cat("build",i,now()-t,state$build$phase,state$build$error,"\n")
   stopifnot(state$build$phase=="done")
   report <- jsonlite::fromJSON(bapp_action_report(ws,list(),"page1")$text,simplifyVector=FALSE)
   print(vapply(report$datasets[[1]]$steps,function(s)s$reused,NA))
 }
})
},environment_run)
