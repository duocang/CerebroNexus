// F-23: a session left alone warns, and ends when the time is over. The app is given 10 seconds, not 600.
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { openPage, settled, startApp, startBrowser } from "./harness.mjs";

let app;
let browser;

before(async () => {
  process.env.CNX_IDLE_SECONDS = "10";
  app = await startApp();
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

describe("F-23 the session of a page that nobody uses", () => {
  test("warns in its last half, is kept by the button, and ends with the server closing it", async () => {
    const page = await openPage(browser, app);
    await settled(page);
    const dialog = page.locator("dialog#session-timeout-warning");
    await dialog.waitFor({ state: "visible", timeout: 20_000 });
    assert.equal(await dialog.locator("h2").innerText(), "Session expiring");
    assert.match(await dialog.locator("p").innerText(), /^Your session will end in \d+ seconds unless you continue\.$/);
    const shots = process.env.CNX_E2E_SHOTS;
    if (shots) await page.screenshot({ path: path.join(shots, "idle-warning.png") });
    const box = await dialog.boundingBox();
    assert.ok(box.width <= 420.5, `the dialog is ${box.width} px wide`);
    await dialog.locator("button", { hasText: "Continue session" }).click();
    await dialog.waitFor({ state: "detached" });
    assert.doesNotMatch(app.log(), /a session was closed/);
    // left alone again: the warning, then the end
    await dialog.waitFor({ state: "visible", timeout: 20_000 });
    await page.locator("dialog#session-timeout-warning h2", { hasText: "Session ended" }).waitFor({ timeout: 20_000 });
    for (let i = 0; i < 50 && !/a session was closed after 10 seconds/.test(app.log()); i++) await new Promise((r) => setTimeout(r, 200));
    assert.match(app.log(), /a session was closed after 10 seconds without use/);
    if (shots) await page.screenshot({ path: path.join(shots, "idle-ended.png") });
    await page.close();
  });
});
