# The sign-in of an app that has a login (spec 6.7.2, 7.4): shinymanager over
# the database `eng_login_write()` made. The page and the data are not reached
# before the user has signed in.

vapp_login_passphrase <- function(config) {
  env <- config$login$passphrase_env
  value <- Sys.getenv(env, unset = "")
  if (!nzchar(value)) {
    vapp_abort(
      sprintf(
        "this app asks for a login, and the passphrase of its database is not in the environment variable %s (it is in viewer-auth.env next to config.json)",
        env
      ),
      class = "vapp_login_passphrase"
    )
  }
  value
}

vapp_login_db <- function(config) {
  db <- file.path(config$root, config$login$credentials)
  if (!file.exists(db)) {
    vapp_abort(
      sprintf("the login database %s is missing", config$login$credentials),
      class = "vapp_bad_config"
    )
  }
  db
}

# The page behind the sign-in form.
vapp_login_ui <- function(ui, config) {
  shinymanager::secure_app(ui, enable_admin = FALSE)
}

# Wires the sign-in into a session; returns what `secure_server()` returns,
# whose `user` is `NULL` until the user has signed in.
vapp_login_server <- function(config) {
  shinymanager::secure_server(
    check_credentials = shinymanager::check_credentials(
      vapp_login_db(config),
      passphrase = vapp_login_passphrase(config)
    ),
    timeout = config$login$timeout_minutes %||% 15
  )
}
