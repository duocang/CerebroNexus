"""VIV-1111. Run in a checkout with numpy and tifffile. No network access.

Use the MIT Viv/Bio-Formats test image, not patient or instrument data.
Exercise file layouts only. Names below describe the intended test, not
the producer of these files. See tests/testthat/fixtures/viv/LICENSE.
"""
from pathlib import Path
import numpy as np
import tifffile as tif

fixtures = Path(__file__).resolve().parents[2] / "tests/testthat/fixtures"
output = fixtures / "platform-images"
output.mkdir(exist_ok=True)
src = tif.imread(fixtures / "viv/multi-channel.ome.tif")
assert src.shape == (3, 167, 439)
planes = src[:, :128:2, :384:3].astype(np.int16) + 128
planes[1] = np.flip(planes[1], axis=1)
planes[2] = np.flip(planes[2], axis=0)
for name, data, code in [
    ("comet", planes.astype(np.uint8), 1),
    ("orion", (planes[::-1] * 127).astype(np.uint16), 2),
]:
    meta = dict(axes="CYX", Channel={"Name": ["A", "B", "C"]},
                UUID=f"urn:uuid:01301acf-b52c-453f-8277-91000ba01b0{code}")
    with tif.TiffWriter(output / f"{name}.ome.tif", ome=True, byteorder="<") as out:
        out.write(data, photometric="minisblack", tile=(32, 32), compression=8,
                  metadata=meta, subifds=1)
        out.write(data[:, ::2, ::2], photometric="minisblack", tile=(32, 32),
                  compression=8, subfiletype=1, metadata=None)
    print(name, data[:, 4, 10].tolist())

# The flat file has too many tiles for a thumbnail. The second file
# uses the very same pixels and adds a reduced resolution directory.
pixels = np.tile(planes[0, :16, :16].astype(np.uint8), (24, 24))
for pyramid in [False, True]:
    name = "ssdna-pyramid" if pyramid else "ssdna-flat"
    opts = dict(photometric="minisblack", tile=(16, 16), metadata=None, compression=8)
    with tif.TiffWriter(output / f"{name}.tif", byteorder="<") as out:
        out.write(pixels, **opts)
        if pyramid:
            out.write(pixels[::2, ::2], subfiletype=1, **opts)

# Five distinct planes. The two containers use different page layouts and
# compression so the comparison checks decoded values, including edge tiles.
bands = np.stack([np.roll(planes[i % 3], 7 * i, axis=1) for i in range(5)])
bands = bands[:, :62, :118].astype(np.uint8)
names = list("ABCDE")
with tif.TiffWriter(output / "five.qptiff", byteorder="<") as out:
    def write_band(kind, channel, step):
        description = (
            "<PerkinElmer-QPI-ImageDescription><DescriptionVersion>2</DescriptionVersion>"
            f"<ImageType>{kind}</ImageType><Name>{names[channel]}</Name>"
            "<Color>255,255,255</Color></PerkinElmer-QPI-ImageDescription>"
        )
        out.write(bands[channel, ::step, ::step], tile=(32, 32), compression=8,
                  description=description, metadata=None, software="PerkinElmer-QPI",
                  subfiletype=int(step > 1), photometric="minisblack")

    for i in range(5):
        write_band("FullResolution", i, 1)
    write_band("Thumbnail", 0, 4)
    for i in range(5):
        write_band("ReducedResolution", i, 2)
    write_band("Overview", 0, 4)

with tif.TiffWriter(output / "five.ome.tif", ome=True, byteorder="<") as out:
    out.write(bands, tile=(32, 32), photometric="minisblack", subifds=1,
              metadata=dict(axes="CYX", Channel={"Name": names},
                            UUID="urn:uuid:01301acf-b52c-453f-8277-91000ba01b05"))
    out.write(bands[:, ::2, ::2], tile=(32, 32), photometric="minisblack",
              subfiletype=1, metadata=None)
