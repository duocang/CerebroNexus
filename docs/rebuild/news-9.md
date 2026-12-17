# CerebroNexus 9.0.0 (development)

- Spatial and Linked views can display tiled microscope pictures, channel
  windows, colour maps and cell outlines. A failed tile can be retried.
- Attach pictures at CNX export. Move old app-level `spatial_images` and
  `spatial_image_settings` entries to section pictures and Builder alignment.
  The old `bounds` argument is replaced by picture placement in the recipe.
  Replace `spatialImageReference()` with named source metadata. See the
  spatial analysis article for examples.
- `readSpatialDataAsSCE()` and `convertSpatialDataToCerebro()` accept
  `regions` and `spatial_images`. References require unpacked stores.
  `createShinyApp()` accepts `remote_image_hosts` and `linked_image_dirs`.
