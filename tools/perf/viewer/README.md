# Viewer timing (S-10)

`measure.mjs` times what a person sees on the Projection page, for the old Viewer (the frozen baseline checkout) and
the new one, with the same method:

- Chrome (the system one, `channel: "chrome"`) on the real GPU (`--use-angle=d3d11`), headless, 1280 x 800, a fresh
  profile and a fresh R server per session. The GPU name is printed at the end of each run.
- The picture comes from the screen: Chrome's screencast gives a frame with the compositor's time whenever the picture
  changes. A helper tab compares the area of the projection (the canvas) in every frame with the frame before the
  action and with the last frame (`frames.mjs`):
  - `first_ms`: the first frame in which a quarter of what will change in the area has changed;
  - `visual_ms`: the first frame after which the area no longer differs from the final picture.
  Both run from the moment the action is issued. The screencast itself costs some time, the same for both Viewers.
- Per session, in this order: `first_frame` (from the start of the navigation; nothing kept by the browser),
  `colour_by` (the next group in "Colour by"), `switch_dataset` (to the second data set, to its projection),
  `switch_back`, `page_return` (away from the Projection page and back), `reopen` (a new tab, what the browser kept).
  `colour_by` is "not measured" (`changed = -1`) when the data set has only one group.
- Old Viewer: the data set to measure is the last of `crb_file_to_load`, because the old Viewer opens the last file
  first. Switching to the second data set and back needs the Load data page, so `switch_*` there include opening the
  Projection page after the switch. The old Viewer's "Colour by" also offers numeric columns; "next" means the next
  entry whatever it is.

```
node tools/perf/viewer/measure.mjs --kind old --tier mid --runs 5 --out out.tsv \
     --data <large-examples> --checkout <baseline checkout> --tmp <folder> --playwright <package.json with playwright-core>
node tools/perf/viewer/measure.mjs --kind new --tier mid --runs 5 --out out.tsv \
     --data <large-examples> --cnx <folder of .cnx> --checkout <checkout of the new Viewer> --tmp <folder> --playwright ...
```

Tiers: `small` (visium-prostate), `mid` (xenium-prime), `large` (1m); the second data set of a tier is the small
sample used for switching. The idle machine is the caller's job: close other work, and do not build or test meanwhile.
`--shots <folder>` saves the last picture of each step; `--debug` prints what the page offers after the first frame.
