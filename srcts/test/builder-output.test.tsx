// @vitest-environment happy-dom
// B-08: the output bar and the build, as the page does them.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { parseState } from "@cnx/bridge";
import { summaryOf } from "../src/builder/outputbar";
import { outputOf } from "../src/builder/recipe";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { FakeBuilderPort, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

async function open(over: Parameters<typeof statePayload>[0] = {}): Promise<FakeBuilderPort> {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
  port.connect();
  port.receive("bld_state", statePayload(over));
  await flush();
  return port;
}
const q = <T extends Element>(sel: string): T => document.querySelector<T>(sel) as T;
const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("the output options", () => {
  it("are edits of `output.<key>`, and an emptied box removes the key", async () => {
    const port = await open({ output: { kind: "app", welcome: "hello" } });
    const welcome = q<HTMLInputElement>('[data-field="output.welcome"]');
    expect(welcome.value).toBe("hello");
    await type(welcome, "");
    await act(() => void welcome.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "welcome"], value: null });
    const page = q<HTMLSelectElement>('[data-field="output.initial_page"]');
    await act(() => {
      page.value = "expression";
      page.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "initial_page"], value: "expression" });
    const set = q<HTMLSelectElement>('[data-field="output.initial_dataset"]');
    expect([...set.options].map((o) => o.value)).toEqual(["", "d01", "d02"]);
    await act(() => {
      set.value = "d02";
      set.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "initial_dataset"], value: "d02" });
    const upload = q<HTMLInputElement>('[data-field="output.upload_ui"]');
    await act(() => void upload.click());
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "upload_ui"], value: true });
  });

  it("show the login's timeout and accounts only when a login is asked for, and the app's options only for an app", async () => {
    await open({ output: { kind: "app", login: false } });
    expect(document.querySelector('[data-field="output.login_timeout_minutes"]')).toBeNull();
    expect(document.querySelector('[data-field="output.welcome"]')).not.toBeNull();
    for (const s of running.splice(0)) s.stop();
    await open({ output: { kind: "app", login: true, login_timeout_minutes: 30 } });
    expect(q<HTMLInputElement>('[data-field="output.login_timeout_minutes"]').value).toBe("30");
    expect(document.querySelector('[data-field="output.accounts"]')).not.toBeNull();
    for (const s of running.splice(0)) s.stop();
    await open({ output: { kind: "datasets" } });
    expect(document.querySelector('[data-field="output.welcome"]')).toBeNull();
    expect(document.querySelector('[data-field="output.login"]')).toBeNull();
  });

  it("a number that is not a whole number is not sent", async () => {
    const port = await open({ output: { kind: "app", login: true } });
    const n = q<HTMLInputElement>('[data-field="output.login_timeout_minutes"]');
    await type(n, "2.5");
    await act(() => void n.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(port.of("bld_edit")).toHaveLength(0);
    await type(n, "45");
    await act(() => void n.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "login_timeout_minutes"], value: 45 });
  });
});

describe("the login accounts", () => {
  it("go to R as actions, never into the page's own state, and the box is empty afterwards; only the names come back", async () => {
    const port = await open({ output: { kind: "app", login: true }, accounts: ["ann"] });
    expect(document.querySelectorAll("[data-account]")).toHaveLength(1);
    const user = q<HTMLInputElement>('[data-field="account.user"]');
    const pass = q<HTMLInputElement>('[data-field="account.password"]');
    expect(pass.type).toBe("password");
    await type(user, "bob");
    await type(pass, "s3cret");
    await act(() => q<HTMLButtonElement>('[data-action="add-account"]').click());
    expect(port.of("bld_action").find((m) => m.action === "add_account")).toMatchObject({ username: "bob", password: "s3cret" });
    expect(user.value).toBe("");
    expect(pass.value).toBe("");
    port.receive("bld_state", statePayload({ output: { kind: "app", login: true }, accounts: ["ann", "bob"] }));
    await flush();
    expect(document.body.textContent).not.toContain("s3cret");
    await act(() => q<HTMLButtonElement>('[data-account="ann"] button').click());
    expect(port.of("bld_action").find((m) => m.action === "remove_account")).toMatchObject({ username: "ann" });
  });

  it("cannot be added without a name and a password", async () => {
    await open({ output: { kind: "app", login: true } });
    expect(q<HTMLButtonElement>('[data-action="add-account"]').disabled).toBe(true);
  });
});

describe("the build", () => {
  it("is asked for with one click, and the button says Building while R builds", async () => {
    const port = await open();
    await act(() => q<HTMLButtonElement>(".bld-build").click());
    expect(port.of("bld_action").find((m) => m.action === "build")).toBeDefined();
    port.receive("bld_state", statePayload({ running: true, enabled: false }));
    await flush();
    expect(q<HTMLButtonElement>(".bld-build").textContent).toBe("Building");
    expect(q<HTMLButtonElement>(".bld-build").disabled).toBe(true);
    expect(q(".bld-background").textContent).toBe("Building");
  });

  it("the output folder can be chosen without building", async () => {
    const port = await open();
    await act(() => void q<HTMLButtonElement>('[data-action="pick-folder"]').click());
    expect(port.of("bld_action").find((m) => m.action === "pick")).toMatchObject({ kind: "output_folder" });
  });

  it("offers Open App as a link once the app answers, and Show folder", async () => {
    const port = await open({ output: { dir: "D:/out", name: "x" }, result: { path: "D:/out/x", kind: "app", datasets: 2, url: null } });
    // `result` is shown only when the phase is `done`
    expect(document.querySelector(".bld-result")).toBeNull();
    const payload = statePayload({ output: { dir: "D:/out", name: "x" } });
    (payload.build as Record<string, unknown>).phase = "done";
    (payload.build as Record<string, unknown>).result = { path: "D:/out/x", kind: "app", datasets: 2, url: null };
    port.receive("bld_state", payload);
    await flush();
    expect(q(".bld-result").textContent).toContain("Starting the app");
    expect(document.querySelector('[data-action="open-app"]')).toBeNull();
    (payload.build as Record<string, unknown>).result = { path: "D:/out/x", kind: "app", datasets: 2, url: "http://127.0.0.1:4000/" };
    port.receive("bld_state", payload);
    await flush();
    const a = q<HTMLAnchorElement>('[data-action="open-app"]');
    expect(a.getAttribute("href")).toBe("http://127.0.0.1:4000/");
    expect(a.getAttribute("target")).toBe("_blank");
    await act(() => void q<HTMLButtonElement>('[data-action="reveal"]').click());
    expect(port.of("bld_action").some((m) => m.action === "reveal")).toBe(true);
  });

  it("shows why a build did not go through", async () => {
    const port = await open();
    const payload = statePayload();
    (payload.build as Record<string, unknown>).phase = "failed";
    (payload.build as Record<string, unknown>).error = "assemble failed: no room on the disk";
    port.receive("bld_state", payload);
    await flush();
    expect(q(".bld-notice").textContent).toBe("assemble failed: no room on the disk");
  });
});

describe("the summary", () => {
  it("is read off the recipe", () => {
    const s = parseState(statePayload({ output: { kind: "app", login: true, initial_page: "expression", initial_dataset: "d02" }, accounts: ["a", "b"] }));
    expect(summaryOf(outputOf(s.recipe), s.build.accounts.length, s.datasets)).toEqual([
      "2 data sets will be built into an app.",
      "It opens on Brain, expression page.",
      "Login is required (2 accounts).",
    ]);
    const plain = parseState(statePayload({ output: { kind: "datasets" } }));
    expect(summaryOf(outputOf(plain.recipe), 0, plain.datasets)).toEqual(["2 data sets will be built, without an app."]);
  });
});
