library(CerebroNexus)
args <- commandArgs(TRUE)
n <- 20L
out <- tempfile(fileext = ".cnx")
w <- cnxWriter(out, paste0("cell", seq_len(n)))
w$dataset("test")
w$add_section("s", rows = seq_len(n), xy = cbind(seq_len(n), seq_len(n)),
  images = list(list(file = args[1])))
w$finalize()
stopifnot(file.copy(file.path(out, "build.json"), args[2]))
cat("peak",grep("^VmHWM",readLines("/proc/self/status"),value=TRUE),"\n")
system2("du",c("-sB1",out))
