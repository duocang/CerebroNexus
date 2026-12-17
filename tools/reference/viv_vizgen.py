# From the VPT smallset folder, use original cell coordinates and the original DAPI plane.
import csv
import numpy as np
import tifffile

with open("cell_metadata.csv") as f:
    xy = np.array([[float(r["center_x"]), float(r["center_y"])] for r in csv.DictReader(f)])
matrix = np.loadtxt("micron_to_mosaic_pixel_transform.csv")
x, y = (xy @ matrix[:2, :2].T + matrix[:2, 2]).round().astype(int).T
image = tifffile.imread("images/mosaic_DAPI_z0.tif")
assert np.all((x >= 0) & (x < image.shape[1]) & (y >= 0) & (y < image.shape[0]))
keep = (x >= 100) & (x < image.shape[1] - 100)
scores = [image[y[keep], x[keep] + shift].mean() for shift in (0, 5, 10, 20, 40, 60, 100)]
print(len(x), keep.sum(), image.shape, list(map(float, scores)))
assert np.all(np.diff(scores) < 0)
