# About: the static page (ABT-001 to ABT-005). Everything is written here once;
# the one thing the server fills in is the version, taken from the app's
# configuration (a stand-alone app has no package to ask).

VAPP_ABOUT_LINKS <- list(
  list(
    href = "https://github.com/mihem/CerebroNexus",
    label = "CerebroNexus on GitHub"
  ),
  list(
    href = "https://www.mheming.com/CerebroNexus/",
    label = "Documentation"
  ),
  list(
    href = "https://osmzhlab.uni-muenster.de/shiny/demo/",
    label = "Live demo"
  )
)

# A link that opens in a new window and does not hand the page to it.
vapp_about_link <- function(href, label) {
  htmltools::tags$a(
    href = href,
    target = "_blank",
    rel = "noopener noreferrer",
    label
  )
}

# The project's logo, with a text for it.
vapp_about_logo <- function() {
  svg <- paste(
    readLines(vapp_login_asset("logo.svg"), warn = FALSE),
    collapse = "\n"
  )
  htmltools::tags$div(
    class = "cnx-about-logo",
    role = "img",
    `aria-label` = "CerebroNexus logo",
    htmltools::tags$div(`aria-hidden` = "true", htmltools::HTML(svg))
  )
}

vapp_about_ui <- function(id) {
  ns <- shiny::NS(id)
  section <- function(title, ...) {
    htmltools::tags$section(
      class = "cnx-about-section",
      htmltools::tags$h3(title),
      ...
    )
  }
  htmltools::tags$div(
    class = "cnx-result cnx-about",
    vapp_about_logo(),
    htmltools::tags$h2("About CerebroNexus"),
    section(
      "Version of CerebroNexus",
      htmltools::tags$p(
        "v",
        shiny::textOutput(ns("version"), inline = TRUE)
      )
    ),
    section(
      "Current developers and maintainers",
      htmltools::tags$ul(
        htmltools::tags$li("Michael Heming"),
        htmltools::tags$li("Xuesong Wang")
      )
    ),
    htmltools::tags$p(
      paste(
        "CerebroNexus (CellReportBrowser Nexus) is a Shiny platform for",
        "exploring and sharing single-cell and spatial transcriptomics data,",
        "with gene-expression, immune-repertoire, trajectory, and HLA-TCR",
        "analyses."
      )
    ),
    htmltools::tags$p(
      "CerebroNexus originated as a fork of ",
      vapp_about_link("https://github.com/romanhaa/cerebroApp", "cerebroApp"),
      ", originally developed by Roman Hillje."
    ),
    section(
      "Links",
      htmltools::tags$ul(
        lapply(VAPP_ABOUT_LINKS, function(l) {
          htmltools::tags$li(vapp_about_link(l$href, l$label))
        })
      )
    ),
    section(
      "Citation",
      htmltools::tags$p(
        "If you used CerebroNexus for your research, please cite: ",
        "Michael Heming, Xuesong Wang. ",
        htmltools::tags$i("CerebroNexus"),
        " [software]. Version ",
        shiny::textOutput(ns("citation_version"), inline = TRUE),
        ". ",
        vapp_about_link(
          "https://github.com/mihem/CerebroNexus",
          "https://github.com/mihem/CerebroNexus"
        )
      )
    ),
    section(
      "License",
      htmltools::tags$p(
        "CerebroNexus is distributed under the terms of the ",
        vapp_about_link(
          "https://github.com/mihem/CerebroNexus/blob/master/LICENSE.md",
          "MIT license"
        ),
        "."
      )
    ),
    section(
      "Credit where credit is due",
      htmltools::tags$p(
        "The default plot palettes are a custom low-saturation set; several ",
        "colours draw on ",
        vapp_about_link("https://flatuicolors.com/", "Flat UI Colors 2"),
        "."
      )
    )
  )
}
