"""Independent reference for the two local Xenium V1 rasters. No CNX reader."""
import argparse

import numpy as np
import tifffile
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument("morphology")
parser.add_argument("dapi")
args = parser.parse_args()
with tifffile.TiffFile(args.morphology) as handle:
    planes = handle.series[0].levels[-1].asarray()
assert planes.shape == (11, 260, 400)
with Image.open(args.dapi) as thumb:
    assert thumb.size == (1400, 909)
    pixels = np.asarray(thumb.convert("L").resize((400, 260)))
projection = planes.max(axis=0)
scores = [
    float(np.corrcoef(pixels.ravel(), candidate.ravel())[0, 1])
    for candidate in (projection, projection[::-1], projection[:, ::-1], projection[::-1, ::-1])
]
print("original, vertical, horizontal, both", scores)
assert scores[0] > 0.8 and max(scores[1:]) < 0.1
for i, plane in enumerate(planes, 1):
    bounds = np.quantile(plane[plane > 0], [0.0005, 0.9995], method="nearest")
    print(i, bounds.tolist())
