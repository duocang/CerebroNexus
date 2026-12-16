import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

// Playwright keeps downloads on the browser host. Writing their bytes also
// works when the screenshot directory is on a different filesystem in WSL.
export async function checkDownloadedPng(download, target) {
  const bytes = await readFile(await download.path());
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(bytes.toString("ascii", 12, 16), "IHDR");
  assert.ok(bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0);
  assert.equal(bytes.toString("ascii", bytes.length - 8, bytes.length - 4), "IEND");
  if (target) await writeFile(target, bytes);
}
