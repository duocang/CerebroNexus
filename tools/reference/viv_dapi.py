import numpy as np
import zarr
from scipy.spatial import cKDTree
for well in ("B2", "H3"):
    g = zarr.open("spacem_helanih3t3/data.zarr", mode="r")[f"images/Slide2.{well}.pre_maldi"]
    m = g.attrs["ome"]["multiscales"][0]["coordinateTransformations"]
    a = np.array(next(t["affine"] for t in m if t["output"]["name"] == "global"))
    xy = np.loadtxt(f"Slide2.{well}.0.cells.csv", delimiter=",", skiprows=1, usecols=(1, 2))
    y, x = np.rint((xy[:, ::-1] * [-1, 1] - a[1:, 3]) / a[[1, 2], [1, 2]]).astype(int).T
    # Compute independent mask centroids without using the imported table.
    mask = zarr.open("spacem_helanih3t3/data.zarr", mode="r")[f"labels/Slide2.{well}.0.cells"]
    transforms = mask.attrs["ome"]["multiscales"][0]["coordinateTransformations"]
    transform = np.array(next(t["affine"] for t in transforms if t["output"]["name"] == "global"))
    labels = mask["0"][:]
    rows, cols = np.nonzero(labels)
    _, indices, counts = np.unique(labels[rows, cols], return_inverse=True, return_counts=True)
    centres = np.stack([np.bincount(indices, weights=v) / counts for v in (rows, cols)], axis=1)
    global_yx = centres @ transform[:, :2].T + transform[:, 2]
    distance, matched = cKDTree(global_yx).query(xy[:, ::-1] * [-1, 1])
    print("centroid deviation", well, distance.max(), len(set(matched)))
    assert distance.max() < 1e-6 and len(set(matched)) == len(xy)
    im = g["0"][1].astype(float)
    assert np.all((x >= 20) & (x < im.shape[1]-20) & (y >= 0) & (y < im.shape[0]))
    baseline = im[y.min():y.max()+1, x.min():x.max()+1].mean()
    signal = im[y, x].mean()
    shifted = im[y, x+20].mean()
    print(well, len(x), signal, shifted, baseline, signal/baseline)
    assert signal > 7 * baseline and shifted < signal / 3
