import numpy as np
import tifffile

prefix = "Xenium_V1_humanLung_Cancer_FFPE"
m = np.loadtxt(prefix + "_he_imagealignment.csv", delimiter=",")
xy = np.loadtxt(prefix + "_cells.csv.gz", delimiter=",", usecols=(1, 2), skiprows=1)
pixels = (xy / 0.2125 - m[:2, 2]) @ np.linalg.inv(m[:2, :2]).T
with tifffile.TiffFile(prefix + "_he_image.ome.tif") as tf:
    image = tf.series[0].levels[-2].asarray()
    h, w = tf.pages[0].shape[:2]
print(image.shape, h, w)
# Compare the green-channel staining at registered cells against fixed offsets.
ink = 255.0 - image[:, :, 1].astype(float)
x, y = (pixels * [image.shape[1]/w, image.shape[0]/h]).astype(int).T
valid = (x >= 64) & (x < ink.shape[1]-64) & (y >= 64) & (y < ink.shape[0]-64)
x, y = x[valid], y[valid]
scores = [ink[y, x+offset].mean() for offset in (-64, 0, 64)]
print(len(x), scores)
assert len(x) > 100000 and scores[1] > max(scores[0], scores[2])
