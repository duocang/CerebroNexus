# Files from Viv's tests

These are the small test files of [Viv](https://github.com/hms-dbmi/viv)
(`packages/loaders/tests/fixtures`, MIT licence, see `LICENSE`), copied
unchanged to check that the readers of the Viewer read what the writers behind
Viv's loaders produce:

- `multi-channel.ome.tif`: an OME-TIFF of three int8 channels (439 x 167)
  written by Bio-Formats.
- `multi-tiff/Channel_{0,1,2}.tif`: one TIFF file per channel, the layout of
  Viv's multi-TIFF loader (and of a folder of channel files).
- `ome-zarr/blobs_image_v04.ome.zarr` (Zarr v2, OME-NGFF 0.4, Blosc lz4) and
  `blobs_image_v05.ome.zarr` (Zarr v3, OME-NGFF 0.5, Zstd): the same
  3 x 12 x 12 image of 64-bit floats, from SpatialData.
- `bioformats-zarr/data.zarr`: a bioformats2raw store (OME-NGFF 0.1: no axes,
  `bioformats2raw.layout`), two levels of 3 int8 channels, Blosc lz4.
  `METADATA.ome.xml` is the OME-XML bioformats2raw wrote with it.
