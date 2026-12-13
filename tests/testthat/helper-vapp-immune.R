# What the immune repertoire tests stand on: the stacked rows of the sample data
# set, and the old implementation's repertoire of the tcell data set, kept next
# to its .crb (tests/reference/stats/tcell/immune-repertoire.json is made from
# it, spec 11). The second is only there on the machine that has the data.

vapp_immune_sample_rows <- function() {
  vapp_immune_rows(cnx_open_dataset(vapp_test_sample()))
}

vapp_immune_tcell_file <- function() {
  file <- Sys.getenv(
    "CNX_TCELL_IMMUNE",
    "C:/Users/wangx/Projects/data/large-examples/tcell/viewer/h5/cerebro_tcell_zheng.immune.qs2"
  )
  if (file.exists(file)) file else NULL
}

# The rows of the tcell repertoire (the column `barcode` of those tables is the
# 1-based row of the cell).
vapp_immune_tcell_rows <- function() {
  file <- vapp_immune_tcell_file()
  if (is.null(file)) {
    testthat::skip("the tcell repertoire is not on this machine")
  }
  tables <- qs2::qs_read(file)
  do.call(
    rbind,
    lapply(names(tables), function(s) {
      f <- tables[[s]]
      data.frame(
        sample = s,
        cell = f$barcode - 1L,
        CTgene = f$CTgene,
        CTnt = f$CTnt,
        CTaa = f$CTaa,
        CTstrict = f$CTstrict,
        stringsAsFactors = FALSE
      )
    })
  )
}

# The 1,000 cells evenly spaced over the rows (as the reference took them).
vapp_immune_fixed_subset <- function(n, size = 1000L) {
  if (n <= size) seq_len(n) else unique(round(seq(1, n, length.out = size)))
}
