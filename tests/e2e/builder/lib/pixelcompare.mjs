// B-13h and VIV-10. Run in the browser so only the differences cross the test bridge.
export const viewport = { width: 800, height: 600 };

export function readPanel(renderer) {
  if (devicePixelRatio !== 1) throw new Error("Pixel comparison requires DPR 1");
  renderer.invalidate();
  renderer.flush();
  return renderer.snapshot({ x: 0, y: 0, ...viewport });
}

export function pixelCompare(a, b) {
  if (a.length !== viewport.width * viewport.height * 4 || a.length !== b.length) throw new Error("Expected two 800 by 600 RGBA buffers");
  let different = 0;
  let maxChannel = 0;
  for (let i = 0; i < a.length; i += 4) {
    let delta = 0;
    for (let c = 0; c < 4; c++) delta = Math.max(delta, Math.abs(a[i + c] - b[i + c]));
    if (delta) different++;
    maxChannel = Math.max(maxChannel, delta);
  }
  return { different, maxChannel };
}
