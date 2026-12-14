## One-off tool: the text of the HLA & TCR Motifs guide of the old Viewer, as
## TypeScript resources of the new one (srcts/src/pages/hla/guide/).
##
## Usage:
##   Rscript tools/reference/export_hla_guide.R <baseline checkout> <output dir>
##   e.g. ... C:/.../base-cc06cf5e8 srcts/src/pages/hla/guide
##
## Source (read only, never run as a whole and never changed), under the
## baseline checkout (frozen baseline cc06cf5e8):
##   inst/viewer/hla_tcr_motifs/help_guide.R  the guide: HLA_GUIDE_TABS, the
##       schematics, hla_guide_tab_content(), the warning and the "pick a topic" line
##   inst/viewer/hla_tcr_motifs/help.R        the "Evidence status" and "Additional
##       parameters" dialogs
##   inst/viewer/hla_tcr_motifs/settings.R    the info of the cohort filters
##       (registerGroupFiltersInfo(input, "hla", ...))
## Only the top-level assignments of help_guide.R are evaluated; the calls that
## need a Shiny session (observeEvent) are not run, their bodies are read as
## syntax and the pieces that are text are evaluated on their own. The markup is
## what `as.character()` of the shiny tags gives, so it is the old markup as it is.
##
## The files written are generated: do not edit them by hand, run this again.

args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 2L) {
  stop(
    "usage: Rscript tools/reference/export_hla_guide.R <baseline checkout> <output dir>"
  )
}
base <- args[[1]]
out_dir <- args[[2]]
dir_of <- file.path(base, "inst", "viewer", "hla_tcr_motifs")
guide_file <- file.path(dir_of, "help_guide.R")
help_file <- file.path(dir_of, "help.R")
settings_file <- file.path(dir_of, "settings.R")
for (f in c(guide_file, help_file, settings_file)) {
  if (!file.exists(f)) stop("not found in the baseline: ", f)
}
if (!dir.exists(out_dir)) {
  dir.create(out_dir, recursive = TRUE)
}

suppressPackageStartupMessages({
  library(shiny)
  library(htmltools)
})

parse_utf8 <- function(path) {
  parse(file = path, keep.source = FALSE, encoding = "UTF-8")
}

head_name <- function(e) {
  if (!is.call(e)) {
    return("")
  }
  paste(deparse(e[[1]]), collapse = "")
}

## Every call below `e` (and `e` itself) for which `pred` is TRUE, in source order.
find_calls <- function(e, pred) {
  found <- list()
  walk <- function(x) {
    if (is.call(x)) {
      if (pred(x)) {
        found[[length(found) + 1L]] <<- x
      }
      for (i in seq_along(x)) {
        if (!identical(x[[i]], quote(expr = ))) walk(x[[i]])
      }
    }
  }
  walk(e)
  found
}

render <- function(x) {
  s <- as.character(x)
  if (length(s) != 1L) {
    s <- paste(s, collapse = "\n")
  }
  enc2utf8(s)
}

## ---- the guide: top-level assignments only ---------------------------- ##
env <- new.env(parent = globalenv())
guide_exprs <- parse_utf8(guide_file)
guide_events <- list()
for (e in guide_exprs) {
  if (head_name(e) == "observeEvent") {
    guide_events[[length(guide_events) + 1L]] <- e
  } else {
    eval(e, env)
  }
}
tabs <- get("HLA_GUIDE_TABS", env)
content <- get("hla_guide_content", env)
tab_html <- get("hla_guide_tab_content", env)
stopifnot(length(tabs) > 0L, all(tabs %in% names(content)))

## ---- the warning and the "pick a topic" line of the dialog ------------ ##
event_call <- Filter(
  function(e) {
    grepl("hla_visualizations_info", deparse(e[[2]]), fixed = TRUE)
  },
  guide_events
)
stopifnot(length(event_call) == 1L)
alert <- find_calls(event_call[[1]], function(x) {
  head_name(x) == "tags$div" && identical(x[["class"]], "alert alert-warning")
})
stopifnot(length(alert) == 1L)
alert_args <- as.list(alert[[1]])[-1L]
alert_args <- alert_args[
  !nzchar(names(alert_args) %||% rep("", length(alert_args)))
]
warning_html <- render(tagList(lapply(alert_args, eval, envir = env)))

pick <- find_calls(event_call[[1]], function(x) {
  head_name(x) == "tags$p" &&
    "Pick a topic on the left." %in% unlist(as.list(x)[-1L])
})
stopifnot(length(pick) == 1L)
pick_args <- as.list(pick[[1]])[-1L]
pick_text <- Find(is.character, pick_args[!nzchar(names(pick_args))])
stopifnot(identical(pick_text, "Pick a topic on the left."))

## ---- the two dialogs of help.R ---------------------------------------- ##
help_events <- as.list(parse_utf8(help_file))
dialog_body <- function(input_id) {
  hit <- Filter(
    function(e) {
      head_name(e) == "observeEvent" &&
        grepl(input_id, deparse(e[[2]]), fixed = TRUE)
    },
    help_events
  )
  stopifnot(length(hit) == 1L)
  dlg <- find_calls(hit[[1]], function(x) head_name(x) == "modalDialog")
  stopifnot(length(dlg) == 1L)
  parts <- as.list(dlg[[1]])[-1L]
  title <- eval(parts[["title"]], env)
  bodies <- Filter(function(p) head_name(p) == "tagList", parts)
  stopifnot(length(bodies) == 1L)
  list(title = title, html = render(eval(bodies[[1]], env)))
}
evidence <- dialog_body("hla_status_info")
additional <- dialog_body("hla_additional_parameters_info")

## ---- the info of the cohort filters ----------------------------------- ##
gf <- unlist(
  lapply(as.list(parse_utf8(settings_file)), find_calls, function(x) {
    head_name(x) == "registerGroupFiltersInfo"
  }),
  recursive = FALSE
)
gf <- Filter(function(x) identical(x[[3]], "hla"), gf)
stopifnot(length(gf) == 1L)
gf_args <- as.list(gf[[1]])
group_filters <- list(
  title = eval(gf_args[["title"]], env),
  html = render(eval(gf_args[["text"]], env))
)

## ---- TypeScript ------------------------------------------------------- ##
ts_string <- function(s) {
  s <- gsub("\\", "\\\\", s, fixed = TRUE)
  s <- gsub("\"", "\\\"", s, fixed = TRUE)
  s <- gsub("\r", "\\r", s, fixed = TRUE)
  s <- gsub("\n", "\\n", s, fixed = TRUE)
  s <- gsub("\t", "\\t", s, fixed = TRUE)
  paste0("\"", s, "\"")
}

## The text cut into pieces of about `width` characters, at a ">", a space, a line end,
## ";", "," or "}" only, so that the pieces joined again are the text exactly.
pieces <- function(s, width = 96L) {
  cuts <- as.integer(gregexpr("[> \n;,}]", s)[[1]])
  cuts <- cuts[cuts > 0L]
  n <- nchar(s)
  if (length(cuts) == 0L || cuts[[length(cuts)]] != n) {
    cuts <- c(cuts, n)
  }
  starts <- c(1L, head(cuts, -1L) + 1L)
  atoms <- substring(s, starts, cuts)
  stopifnot(identical(paste(atoms, collapse = ""), s))
  res <- character()
  cur <- ""
  for (a in atoms) {
    if (nzchar(cur) && nchar(cur) + nchar(a) > width) {
      res <- c(res, cur)
      cur <- ""
    }
    cur <- paste0(cur, a)
  }
  if (nzchar(cur)) {
    res <- c(res, cur)
  }
  stopifnot(identical(paste(res, collapse = ""), s))
  res
}

ts_const <- function(name, s) {
  p <- pieces(s)
  if (length(p) == 1L) {
    return(paste0("export const ", name, " = ", ts_string(p), ";"))
  }
  lines <- paste0("  ", vapply(p, ts_string, ""), ",")
  ## The old text names the old file format (".crb") where it says what an upload
  ## does not write to. It is the old text as it is, so the rule that keeps old
  ## format names out of new code is waived for exactly those lines.
  old_format <- grepl("\\.crb\\b|\\bcrb_|viewer_pack|Cerebro\\$new", p)
  lines <- as.vector(rbind(
    ifelse(old_format, "  // cnx-rules: allow no-old-format", NA_character_),
    lines
  ))
  c(
    paste0("export const ", name, " = ["),
    lines[!is.na(lines)],
    "].join(\"\");"
  )
}

header <- c(
  "// Generated by tools/reference/export_hla_guide.R from the HLA & TCR Motifs page of the old Viewer",
  "// (inst/viewer/hla_tcr_motifs/help_guide.R, help.R and settings.R of the frozen baseline cc06cf5e8).",
  "// Do not edit by hand: change the source or the tool and run it again.",
  ""
)

write_ts <- function(path, lines) {
  con <- file(file.path(out_dir, path), open = "wb")
  on.exit(close(con))
  writeLines(enc2utf8(c(header, lines)), con, sep = "\n", useBytes = TRUE)
}

slug <- function(x) {
  x <- tolower(gsub("&", "", x, fixed = TRUE))
  gsub("(^-|-$)", "", gsub("[^a-z0-9]+", "-", x))
}
camel <- function(x) {
  p <- strsplit(slug(x), "-", fixed = TRUE)[[1]]
  paste0(
    p[[1]],
    paste0(toupper(substring(p[-1], 1, 1)), substring(p[-1], 2), collapse = "")
  )
}

topic_files <- character()
for (tab in tabs) {
  spec <- content[[tab]]
  stopifnot(is.character(spec$summary), length(spec$summary) == 1L)
  file <- paste0(slug(tab), ".ts")
  topic_files <- c(topic_files, file)
  write_ts(
    file,
    c(
      paste0("export const ID = ", ts_string(slug(tab)), ";"),
      paste0("export const TITLE = ", ts_string(enc2utf8(tab)), ";"),
      paste0("export const SUMMARY = ", ts_string(enc2utf8(spec$summary)), ";"),
      ts_const("HTML", render(tab_html(tab)))
    )
  )
}

write_ts(
  "texts.ts",
  c(
    ts_const("GUIDE_WARNING_HTML", warning_html),
    "",
    paste0("export const GUIDE_PICK_TOPIC = ", ts_string(pick_text), ";"),
    "",
    paste0(
      "export const EVIDENCE_STATUS_TITLE = ",
      ts_string(evidence$title),
      ";"
    ),
    ts_const("EVIDENCE_STATUS_HTML", evidence$html),
    "",
    paste0(
      "export const ADDITIONAL_PARAMETERS_TITLE = ",
      ts_string(additional$title),
      ";"
    ),
    ts_const("ADDITIONAL_PARAMETERS_HTML", additional$html),
    "",
    ts_const("GROUP_FILTERS_TEXT", group_filters$html),
    "",
    "export const GROUP_FILTERS_INFO = {",
    paste0("  title: ", ts_string(group_filters$title), ","),
    "  html: GROUP_FILTERS_TEXT,",
    "};"
  )
)

mods <- vapply(tabs, camel, "")
write_ts(
  "index.ts",
  c(
    "export {",
    "  ADDITIONAL_PARAMETERS_HTML,",
    "  ADDITIONAL_PARAMETERS_TITLE,",
    "  EVIDENCE_STATUS_HTML,",
    "  EVIDENCE_STATUS_TITLE,",
    "  GROUP_FILTERS_INFO,",
    "  GUIDE_PICK_TOPIC,",
    "  GUIDE_WARNING_HTML,",
    "} from \"./texts\";",
    "",
    paste0(
      "import * as ",
      mods,
      " from \"./",
      sub("\\.ts$", "", topic_files),
      "\";"
    ),
    "",
    "/** The topics of the guide, in the order of the old one (HLA_GUIDE_TABS). */",
    "export const GUIDE_TABS: Array<{ id: string; title: string; summary: string; html: string }> = [",
    paste0(
      "  { id: ",
      mods,
      ".ID, title: ",
      mods,
      ".TITLE, summary: ",
      mods,
      ".SUMMARY, html: ",
      mods,
      ".HTML },"
    ),
    "];"
  )
)

cat("wrote", length(topic_files) + 2L, "files to", out_dir, "\n")
