# Convert the five primary bands independently of the R reader.
import tifffile as tf
import numpy as np

with tf.TiffFile("LuCa.qptiff") as src:
    pages = list(src.pages)[:5]
    assert all(p.shape == (34560, 24960) and p.dtype == np.uint8 for p in pages)
    with tf.TiffWriter("LuCa.ome.tif", bigtiff=True, ome=True) as out:
        data = np.stack([p.asarray(maxworkers=4) for p in pages])
        for i in range(6):
            out.write(data[:, ::2**i, ::2**i], tile=(512,512), photometric="minisblack",
                      compression="deflate", maxworkers=4, subifds=5 if not i else None,
                      subfiletype=int(i>0), metadata={"axes":"CYX"})
            print("level", i, flush=True)
        del data

# Verify the full-resolution conversion separately from R's tile selection.
with tf.TiffFile("LuCa.qptiff") as src, tf.TiffFile("LuCa.ome.tif") as dst:
    for band in range(5):
        original = src.pages[band].asarray(maxworkers=4)
        converted = dst.pages[band].asarray(maxworkers=4)
        assert np.array_equal(original, converted)
        print("verified band", band + 1, original.size, flush=True)
