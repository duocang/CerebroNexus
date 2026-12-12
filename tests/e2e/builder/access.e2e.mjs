// BC-17: the Builder does not answer a request, or a session, without the key
// of this run.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { openBuilder, socketStaysOpen, startBrowser, startBuilder } from "./harness.mjs";

let app;
let browser;

before(async () => {
  app = await startBuilder();
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

describe("the access key (BC-17)", () => {
  test("a request without the key gets 403 and no page", async () => {
    const res = await fetch(app.url);
    assert.equal(res.status, 403);
    const text = await res.text();
    assert.ok(!text.includes("bld-app"), "the page was served");
  });

  test("a wrong key, or the name of the old parameter, gets 403", async () => {
    assert.equal((await fetch(`${app.url}?access_key=wrong`)).status, 403);
    assert.equal((await fetch(`${app.url}?access_key=${app.key.slice(0, 63)}`)).status, 403);
    assert.equal((await fetch(`${app.url}?key=${app.key}`)).status, 403);
  });

  test("with the key the page is served and connects", async () => {
    assert.equal((await fetch(app.address)).status, 200);
    const page = await openBuilder(browser, app);
    await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 20_000 });
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("a session whose address has no key is closed by the server", async () => {
    assert.equal(await socketStaysOpen(app, ""), false);
    assert.equal(await socketStaysOpen(app, "?access_key=wrong"), false);
  });

  test("a session whose address has the key stays open", async () => {
    assert.equal(await socketStaysOpen(app, `?access_key=${app.key}`), true);
  });
});
