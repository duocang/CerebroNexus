# FP-02 · Spatial overlays

Windows Chrome, RTX 4060 D3D11, 1400 × 900. On 2026-12-15 the three runs per dataset used the original large CNX with synthetic polygons (six vertices each) and 199,980 molecule points in the largest section. A separate control opened each unmodified dataset. All twelve browser cases passed with no page or probe errors.

| Dataset | Open median / control (ms) | Cached gene range (ms) | Pan min with outlines / molecules (fps) |
| --- | ---: | ---: | ---: |
| Allen | 2124 / 2145 | 37–47 | 65.3 / 65.5 |
| CosMx | 1779 / 1916 | 23–41 | 65.0 / 65.9 |
| Xenium Prime | 1710 / 1885 | 22–39 | 63.7 / 65.4 |

Run tools/perf/spatial/make-overlay-data.mjs against each original in a new measurement folder. Set CNX_E2E_CNX to that folder, CNX_PERF_ANGLE to d3d11 and CNX_PERF_OUT to a fresh JSON file per run. Use node --test tests/e2e/spatial/overlay-perf.e2e.mjs. Repeat on the original folder for the control. Local records are in resume33/fp02-1.json through fp02-3.json and fp02-control.json.

Open includes network idle and a settling interval. These are control comparisons, not paper timings. The 100 ms cached gene and 30 fps targets passed. Allen still had 255–470 ms main thread tasks during toggles. App assembly ran concurrently. This does not establish real tissue contour fidelity or VIV-16.
