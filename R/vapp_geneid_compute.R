# Gene ID conversion (ST-14): the table that maps the Gencode, Ensembl and Havana
# ids of a gene to its symbol and type. No Shiny here. The two tables are files
# of the package (`inst/extdata/`), not of a data set; they are read once per
# process, when somebody asks for the species.

VAPP_GENEID_ORGANISMS <- c("mouse", "human")
VAPP_GENEID_FILES <- c(
  mouse = "mm10_gene_ID_name.tsv.xz",
  human = "hg38_gene_ID_name.tsv.xz"
)
# the annotation each table comes from
VAPP_GENEID_REFERENCES <- c(mouse = "M16", human = "27")

vapp_geneid_store <- new.env(parent = emptyenv())

# The table of a species (columns gencode, ensembl, havana, symbol, type), or
# NULL for a species the page does not have.
vapp_geneid_table <- function(organism) {
  if (
    length(organism) != 1L ||
      is.na(organism) ||
      !organism %in% names(VAPP_GENEID_FILES)
  ) {
    return(NULL)
  }
  if (is.null(vapp_geneid_store[[organism]])) {
    file <- system.file(
      "extdata",
      VAPP_GENEID_FILES[[organism]],
      package = "CerebroNexus"
    )
    if (!nzchar(file) || !file.exists(file)) {
      vapp_abort(
        sprintf("the %s gene id table is missing from the package", organism),
        class = "vapp_missing_extdata"
      )
    }
    vapp_geneid_store[[organism]] <- utils::read.table(
      file,
      sep = "\t",
      header = TRUE,
      quote = "",
      comment.char = "",
      stringsAsFactors = FALSE
    )
  }
  vapp_geneid_store[[organism]]
}

# What the page says of the references.
vapp_geneid_info <- function() {
  paste0(
    "<p>Map Gencode, Ensembl and Havana ids to gene symbols and types. ",
    "References: mouse ",
    VAPP_GENEID_REFERENCES[["mouse"]],
    "; human ",
    VAPP_GENEID_REFERENCES[["human"]],
    ".</p><p>Click rows to select them; the buttons copy, save or print the ",
    "selected rows, or all rows when none is selected.</p>"
  )
}
