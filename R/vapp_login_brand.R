# The look of the sign-in page (spec 7.4): the Viewer's logo and palette around
# shinymanager's form. The assets are in `inst/web/login/`.

vapp_login_asset <- function(name) {
  file <- system.file("web", "login", name, package = "CerebroNexus")
  if (!nzchar(file) || !file.exists(file)) {
    vapp_abort(
      sprintf("the sign-in page's %s is missing from the package", name),
      class = "vapp_missing_web"
    )
  }
  file
}

# What goes around the form: the head, the logo above it and the line below it.
vapp_login_brand <- function(config) {
  svg <- paste(
    readLines(vapp_login_asset("logo.svg"), warn = FALSE),
    collapse = "\n"
  )
  list(
    head = shiny::tagList(
      shiny::tags$title(paste("Sign in |", config$name)),
      shiny::includeCSS(vapp_login_asset("login.css")),
      shiny::includeScript(vapp_login_asset("login.js"))
    ),
    top = shiny::tags$div(
      class = "cnx-login-brand",
      role = "img",
      `aria-label` = config$name,
      shiny::tags$div(`aria-hidden` = "true", shiny::HTML(svg))
    ),
    bottom = shiny::tags$div(
      class = "cnx-login-footer",
      "Need access? Contact the person who shared this app."
    )
  )
}

# Dresses the provider's form (labels, names the browser's password manager
# knows, a status line for screen readers) and leaves its behaviour alone.
vapp_login_present <- function(ui) {
  query <- htmltools::tagQuery(shiny::tags$div(ui))
  if (!length(query$find("#auth-auth-mod")$selectedTags())) {
    return(ui)
  }
  query$find("#auth-auth-mod")$addAttrs(role = "main")
  query$find("#auth-shinymanager-auth-head")$replaceWith(shiny::tagList(
    shiny::tags$h1(id = "auth-shinymanager-auth-head", "Sign in"),
    shiny::tags$p(
      class = "cnx-login-intro",
      "Use the account provided for this app."
    )
  ))
  query$find("#auth-user_id")$addAttrs(
    name = "username",
    autocomplete = "username",
    autocapitalize = "none",
    spellcheck = "false"
  )$removeAttrs("autofocus")
  query$find("#auth-user_pwd")$addAttrs(
    name = "password",
    autocomplete = "current-password"
  )
  # the button's busy words and the line a screen reader hears while it waits
  query$find("#auth-go_auth")$append(shiny::tags$span(
    class = "cnx-login-busy-label",
    `aria-hidden` = "true",
    "Signing in\u2026"
  ))
  query$find("#auth-container-btn-ok")$append(shiny::tags$span(
    id = "cnx-login-status",
    class = "sr-only",
    role = "status",
    `aria-live` = "polite"
  ))
  query$find("#auth-result_auth")$addAttrs(
    `aria-live` = "polite",
    `aria-atomic` = "true"
  )
  shiny::tagList(query$allTags()$children)
}
