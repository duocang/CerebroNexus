# Rscript tools/reference/cosmx_lung.R <Lung13-folder> <new.cnx> <seurat.rds>
args <- commandArgs(TRUE)
stopifnot(length(args) == 3L, !file.exists(args[2]))
pkgload::load_all(".",quiet=TRUE)
obj <- readRDS(args[3])
print(names(obj@meta.data));print(names(obj@images));print(names(obj@reductions))
ids <- colnames(obj)
stopifnot(sum(startsWith(ids,"Lung13_")) == 82800L)
obj@meta.data$fov <- factor(sub("^.*_", "", ids))
obj@misc$cerebro_spatial_images <- list(Lung13=list(scan=list(path=args[1],roi_field="fov")))
pictures <- list.files(file.path(args[1], "CellComposite"), pattern = "[.]jpg$", full.names = TRUE)
stopifnot(length(pictures) == 20L)
for (picture in pictures) {
  stopifnot(identical(dim(jpeg::readJPEG(picture, native = TRUE))[1:2], c(3648L, 5472L)))
}
target <- args[2]
eng_export_build(obj,target,experiment_name="CosMx NSCLC",organism="hg",groups=c("sample","fov"), assay="RNA",nUMI="nCount_RNA",nGene="nFeature_RNA")
m <- cnx_read_json(file.path(target,"manifest.json"))
s <- Filter(function(sec) sec$name == "Lung13",m$spatial$sections)[[1]]
cn <- readLines(gzfile(file.path(target, m$cells$names$path)))
lung_ids <- function(x) sort(x[startsWith(x, "Lung13_")])
stopifnot(identical(lung_ids(ids), lung_ids(cn)))
print(list(n=s$n, n_images=length(s$images),roi=m$spatial$roi_column))
stopifnot(length(s$images)==20L)
refs <- eng_cosmx_refs(args[1],"Lung13","fov")
for (p in s$images) {
  ref <- refs[[match(p$label,vapply(refs,"[[","","label"))]]
  stopifnot(length(p$roi)==4L,isTRUE(all.equal(as.numeric(unlist(p$affine)),unlist(ref$registration),tolerance=1e-6)))
}
stopifnot(validateCerebro(target,level="full")$ok)
cat("full validation OK\n")
