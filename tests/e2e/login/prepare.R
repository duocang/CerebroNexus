# Puts the login files of an e2e app folder next to its config.json and names
# them in the config:
#   Rscript prepare.R <package root> <app folder> <user> <password>
# The passphrase of the database is in <app folder>/viewer-auth.env.
args <- commandArgs(TRUE)
pkgload::load_all(args[[1]], quiet = TRUE)
dir <- args[[2]]
account <- list(username = args[[3]], password = args[[4]])
eng_login_write(dir, eng_login_accounts(list(account)))
file <- file.path(dir, "config.json")
config <- cnx_read_json(file)
config$login <- list(
  credentials = "auth/credentials.sqlite",
  passphrase_env = "CEREBRO_AUTH_PASSPHRASE",
  timeout_minutes = 15
)
jsonlite::write_json(
  config,
  file,
  auto_unbox = TRUE,
  null = "null",
  pretty = TRUE
)
