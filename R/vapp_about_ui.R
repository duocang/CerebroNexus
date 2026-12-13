# About: the static page (ABT-001 to ABT-005). Everything is written here once;
# the one thing the server fills in is the version, taken from the app's
# configuration (a stand-alone app has no package to ask).

VAPP_ABOUT_LINKS <- list(
  list(
    href = "https://github.com/mihem/CerebroNexus",
    label = "CerebroNexus on GitHub",
    icon = "github",
    bold = TRUE
  ),
  list(
    href = "https://www.mheming.com/CerebroNexus/",
    label = "Documentation",
    icon = "book"
  ),
  list(
    href = "https://osmzhlab.uni-muenster.de/shiny/demo/",
    label = "Live demo",
    icon = "circle-play"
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

# A Font Awesome glyph from the sprite the shell puts into the page; the colour
# comes from the class, one for each glyph (style.css).
vapp_about_icon <- function(name) {
  htmltools::tags$svg(
    class = paste0("cnx-icon cnx-about-icon cnx-about-icon-", name),
    `aria-hidden` = "true",
    focusable = "false",
    htmltools::tags$use(href = paste0("#cnx-icon-", name))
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
  section <- function(title, icon, ...) {
    htmltools::tags$section(
      class = "cnx-about-section",
      htmltools::tags$h3(vapp_about_icon(icon), title),
      ...
    )
  }
  row <- function(icon, ...) {
    htmltools::tags$li(vapp_about_icon(icon), ...)
  }
  htmltools::tags$div(
    class = "cnx-result cnx-about",
    vapp_about_logo(),
    htmltools::tags$h2("About CerebroNexus"),
    section(
      "Version of CerebroNexus",
      "tag",
      htmltools::tags$p(
        "v",
        shiny::textOutput(ns("version"), inline = TRUE)
      )
    ),
    section(
      "Current developers and maintainers",
      "users",
      htmltools::tags$ul(
        row("user", "Michael Heming"),
        row("user", "Xuesong Wang")
      )
    ),
    htmltools::tags$p(
      class = "cnx-about-lead",
      vapp_about_icon("brain"),
      paste(
        "CerebroNexus (CellReportBrowser Nexus) is a Shiny platform for",
        "exploring and sharing single-cell and spatial transcriptomics data,",
        "with gene-expression, immune-repertoire, trajectory, and HLA-TCR",
        "analyses."
      )
    ),
    htmltools::tags$p(
      class = "cnx-about-lead",
      vapp_about_icon("code-branch"),
      "CerebroNexus originated as a fork of ",
      vapp_about_link("https://github.com/romanhaa/cerebroApp", "cerebroApp"),
      ", originally developed by Roman Hillje."
    ),
    section(
      "Links",
      "link",
      htmltools::tags$ul(
        lapply(VAPP_ABOUT_LINKS, function(l) {
          row(
            l$icon,
            if (isTRUE(l$bold)) {
              htmltools::tags$b(vapp_about_link(l$href, l$label))
            } else {
              vapp_about_link(l$href, l$label)
            }
          )
        })
      )
    ),
    section(
      "Citation",
      "quote-left",
      htmltools::tags$p(
        "If you used CerebroNexus for your research, please cite:",
        htmltools::tags$br(),
        "Michael Heming, Xuesong Wang. ",
        htmltools::tags$i("CerebroNexus"),
        " [software]. Version ",
        shiny::textOutput(ns("citation_version"), inline = TRUE),
        ". ",
        vapp_about_link(
          "https://github.com/mihem/CerebroNexus",
          "https://github.com/mihem/CerebroNexus"
        ),
        "."
      )
    ),
    section(
      "License",
      "scale-balanced",
      htmltools::tags$p(
        "CerebroNexus is distributed under the terms of the ",
        vapp_about_link(
          "https://github.com/mihem/CerebroNexus/blob/master/LICENSE.md",
          "MIT license."
        )
      )
    ),
    section(
      "Credit where credit is due",
      "palette",
      htmltools::tags$ul(
        row(
          "droplet",
          "The default plot palettes are a custom low-saturation set; several ",
          "colours draw on ",
          vapp_about_link("https://flatuicolors.com/", "Flat UI Colors 2"),
          "."
        )
      )
    )
  )
}
