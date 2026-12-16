// FP-07: the sign-in in a real browser (SHL-104, SHL-105, SHL-106, SHL-109):
// the form in the old Viewer's words, the lockout after five failures, no data
// before the sign-in, data under a prefix of the session after it, and a copy
// of the address that holds the login token opens nothing.
//
//   CNX_E2E_TMP=<temp> node --test --test-timeout=240000 ../tests/e2e/login/login.e2e.mjs
//
// The lockout waits 30 s once (the first wait of spec 7.4), so the file takes
// about a minute.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { ROOT, startApp, startBrowser } from "../projection/harness.mjs";

const USER = "ann";
const PASSWORD = "a-long-password";
const WRONG = "not-the-password";
const INCORRECT = "Username or password is incorrect. Check your details and try again.";
const SESSION_PREFIX = /\/cnx-[0-9a-f]{32}\//;

let browser;
let app;

before(async () => {
  browser = await startBrowser();
  app = await startApp({
    beforeStart: (tmp) => {
      execFileSync("Rscript", [path.join(import.meta.dirname, "prepare.R"), ROOT, tmp, USER, PASSWORD], { stdio: "inherit" });
      const env = readFileSync(path.join(tmp, "viewer-auth.env"), "utf8");
      const found = /CEREBRO_AUTH_PASSPHRASE=(\S+)/.exec(env);
      assert.ok(found, "the passphrase file has the variable");
      process.env.CEREBRO_AUTH_PASSPHRASE = found[1];
    },
  });
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

/** A page on the sign-in, with the requests for data sets written down in `data`. */
async function openForm(context = browser) {
  const page = context === browser ? await browser.newPage({ viewport: { width: 1100, height: 720 } }) : await context.newPage();
  page.problems = [];
  page.data = [];
  page.navigations = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("request", (r) => {
    const url = r.url();
    if (/\/cnx-(data|[0-9a-f]{32})\//.test(url)) page.data.push({ url, status: null });
    if (r.isNavigationRequest()) page.navigations.push(url);
  });
  page.on("response", (r) => {
    const hit = page.data.find((d) => d.url === r.url());
    if (hit !== undefined) hit.status = r.status();
  });
  await page.goto(app.url, { waitUntil: "networkidle" });
  return page;
}

// Shiny sends a text field's value 250 ms after the last key; a click sooner than that goes without it
const settle = (page) => page.waitForTimeout(600);

async function submit(page, user, password) {
  await page.locator("#auth-user_id").fill(user);
  await page.locator("#auth-user_pwd").fill(password);
  await settle(page);
  await page.locator("#auth-go_auth").click();
}

const message = (page) => page.locator("#auth-msg_auth");

const shots = process.env.CNX_E2E_SHOTS;
async function shot(page, name) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, "login-" + name + ".png"), mask: name === "handoff" ? [] : [page.locator("#auth-user_id, #auth-user_pwd")], maskColor: "#fff" });
}

describe("the sign-in form (LG-01 to LG-10, SHL-109)", () => {
  test("LG-08: a local demo account opens the intended workspace", async () => {
    const page = await openForm();
    try {
      await submit(page, USER, PASSWORD);
      await page.waitForSelector("#cnx-app .cnx-shell", { timeout: 60_000 });
      await page.waitForFunction(() => window.__cnxProbe?.fingerprint() != null, null, { timeout: 60_000 });
      assert.equal(await page.evaluate(() => window.__cnxProbe.fingerprint()), app.a.fingerprint);
      await page.waitForSelector("#auth-go_auth", { state: "detached" });
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });

  test("LG-07: the transition screen clears on restored pages", async () => {
    const page = await openForm();
    // Simulate only the visual events. No form submission or navigation.
    await page.evaluate(() => {
      window.jQuery(document).triggerHandler({ type: "shiny:inputchanged.cnxLogin", name: "auth-go_auth", value: 1 });
      window.dispatchEvent(new Event("beforeunload"));
      window.dispatchEvent(new Event("beforeunload"));
    });
    const overlay = page.locator("#cnx-login-handoff");
    assert.equal(await overlay.count(), 1);
    assert.equal(await overlay.getAttribute("role"), "status");
    assert.equal(await overlay.locator("input").count(), 0);
    assert.match(await overlay.innerText(), /Opening workspace…/);
    await shot(page, "handoff");
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    assert.equal(await overlay.count(), 0);
    assert.equal(await page.locator("#auth-go_auth").isEnabled(), true);
    assert.equal(await page.locator("#auth-go_auth").getAttribute("aria-busy"), "false");
    await page.close();
  });

  test("it is in the old Viewer's words and nothing of the app is in the page", async () => {
    const page = await openForm();
    assert.equal(await page.title(), "Sign in | e2e");
    assert.equal((await page.locator("h1").innerText()).trim(), "Sign in");
    assert.equal(await page.locator(".cnx-login-intro").innerText(), "Use the account provided for this app.");
    assert.equal((await page.locator("label[for=auth-user_id]").innerText()).trim(), "Username");
    assert.equal((await page.locator("label[for=auth-user_pwd]").innerText()).trim(), "Password");
    assert.equal((await page.locator("#auth-go_auth .action-label").innerText()).trim(), "Sign in");
    assert.equal(await page.locator(".cnx-login-footer").innerText(), "Need access? Contact the person who shared this app.");
    assert.equal(await page.locator("#cnx-app").count(), 0, "the application is not in the page");
    // the orange button, 46 px high
    const button = await page.locator("#auth-go_auth").evaluate((e) => ({ color: getComputedStyle(e).backgroundColor, height: e.getBoundingClientRect().height }));
    assert.equal(button.color, "rgb(255, 120, 0)");
    assert.equal(Math.round(button.height), 46);
    await shot(page, "initial");
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("no data set file is served before the sign-in, whatever address is tried", async () => {
    const fp = app.a.fingerprint;
    for (const where of ["cnx-data", "cnx-00000000000000000000000000000000"]) {
      for (const file of ["manifest.json", "cells/names.txt.gz"]) {
        const res = await fetch(`${app.url}${where}/${fp}/${file}`);
        assert.equal(res.status, 404, `${where}/${file}`);
      }
    }
  });

  test("a failed sign-in says so in the old words and can be tried again (LG-05)", async () => {
    const page = await openForm();
    await submit(page, USER, WRONG);
    await message(page).waitFor();
    assert.equal((await message(page).innerText()).trim(), INCORRECT);
    await shot(page, "error");
    assert.equal(await page.locator("#auth-go_auth").isDisabled(), false, "the button is back");
    assert.equal(await page.locator("#auth-go_auth").getAttribute("aria-busy"), "false");
    assert.equal(await page.locator("#cnx-app").count(), 0);
    await page.close();
  });

  test("while it waits for the answer the button says so and cannot be pressed twice (LG-06)", async () => {
    // a right password, so that the failure of the test before is cleared again
    const page = await openForm();
    await page.locator("#auth-user_id").fill(USER);
    await page.locator("#auth-user_pwd").fill(PASSWORD);
    await settle(page);
    // pressed twice in one turn of the event loop: what the page does in between is what is read
    const state = await page.locator("#auth-go_auth").evaluate((e) => {
      e.click();
      const afterFirst = { busy: e.getAttribute("aria-busy"), cls: e.classList.contains("is-signing-in"), disabled: e.disabled, label: e.getAttribute("aria-label"), status: document.getElementById("cnx-login-status").textContent };
      e.click();
      return { afterFirst, disabledAfterSecond: e.disabled };
    });
    assert.equal(state.afterFirst.busy, "true");
    assert.equal(state.afterFirst.cls, true);
    assert.equal(state.afterFirst.disabled, true);
    assert.equal(state.afterFirst.label, "Signing in…");
    assert.equal(state.afterFirst.status, "Signing in…");
    assert.equal(state.disabledAfterSecond, true);
    await shot(page, "busy");
    // let the sign-in finish: closing the page first would leave the answer unread and the failure of the test before not cleared
    await page.waitForSelector("#cnx-app .cnx-shell", { timeout: 60_000 }).catch(async (e) => {
      throw new Error(`${e.message} | message: ${await message(page).innerText().catch(() => "none")} | url: ${page.url()}`);
    });
    await page.close();
  });
});

describe("the lockout and the way in (SHL-104, SHL-105, SHL-106)", () => {
  test("the fifth failure locks the account, the right password is not looked at, then it works", async () => {
    const page = await openForm();
    for (let i = 1; i <= 5; i++) {
      await page.locator("#auth-msg_auth").evaluate((e) => e.remove()).catch(() => {});
      await submit(page, USER, WRONG);
      await message(page).waitFor();
      assert.equal((await message(page).innerText()).trim(), INCORRECT, `failure ${i}`);
      await page.locator("#auth-go_auth:not([disabled])").waitFor();
    }
    // the sixth try has the right password and is refused unchecked
    await page.locator("#auth-msg_auth").evaluate((e) => e.remove()).catch(() => {});
    await submit(page, USER, PASSWORD);
    await message(page).waitFor();
    assert.match((await message(page).innerText()).trim(), /^Too many sign-in attempts\. Try again in \d+ s\.$/);
    assert.equal(await page.locator("#cnx-app").count(), 0, "the app was not opened");
    assert.equal(page.data.length, 0, "no data was asked for");
    await page.close();
  });

  test("after the wait the right password opens the workspace, with data under the session's own prefix", async () => {
    await new Promise((r) => setTimeout(r, 31_000));
    const page = await openForm();
    await submit(page, USER, PASSWORD);
    await page.waitForSelector("#cnx-app .cnx-shell", { timeout: 60_000 });
    await page.waitForFunction(() => window.__cnxProbe?.fingerprint() != null, null, { timeout: 60_000 });
    assert.equal(await page.evaluate(() => window.__cnxProbe.fingerprint()), app.a.fingerprint);
    assert.ok(page.data.length > 0, "the page asked for data");
    assert.ok(page.data.every((d) => SESSION_PREFIX.test(d.url)), `all of it under a prefix of the session: ${JSON.stringify(page.data.map((d) => d.url))}`);
    assert.ok(page.data.every((d) => d.status === 200 || d.status === null), "and it was served");
    // the fixed prefix of an app without a login is not served
    assert.equal((await fetch(`${app.url}cnx-data/${app.a.fingerprint}/manifest.json`)).status, 404);
    // the session's own prefix is not served to a request that does not know it
    const own = new URL(page.data[0].url).pathname.split("/")[1];
    assert.match(own, /^cnx-[0-9a-f]{32}$/);
    assert.deepEqual(page.problems, []);
    const first = page.navigations.find((u) => /[?&]token=/.test(u));
    page.replayAddress = first;
    app.replay = { address: first, prefix: own };
    await page.close();
  });

  test("a copy of the address with the login token opens no data in a second browser", async () => {
    assert.ok(app.replay?.address, "the address with the token was seen after the sign-in");
    const other = await browser.newContext();
    const page = await openForm(other);
    page.data.length = 0;
    await page.goto(app.replay.address, { waitUntil: "networkidle" });
    // give a session that was let in time to ask for its data
    await new Promise((r) => setTimeout(r, 4000));
    assert.equal(page.data.length, 0, `no data was asked for: ${JSON.stringify(page.data.map((d) => d.url))}`);
    assert.equal(await page.evaluate(() => window.__cnxProbe?.fingerprint?.() ?? null), null, "no data set is open");
    // and the first session's prefix is not served to it either
    const res = await other.request.get(`${app.url}${app.replay.prefix}/${app.a.fingerprint}/manifest.json`);
    assert.equal(res.status(), 404, "the prefix went away with the session that had it");
    await other.close();
  });
});
