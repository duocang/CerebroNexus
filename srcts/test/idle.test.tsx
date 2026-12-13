// @vitest-environment happy-dom
// F-23: a page left alone for too long warns, then tells R to end the session.
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bridge, ShinyPort } from "@cnx/bridge";
import { createBridge } from "@cnx/bridge";
import { IdleGuard, idlePhase } from "../src/pages/shell/idle";

let host: HTMLElement | null = null;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
  vi.useRealTimers();
});

function mount(seconds: number, bridge: Bridge): HTMLElement {
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(<IdleGuard seconds={seconds} bridge={bridge} doc={document} />, host as HTMLElement));
  return host;
}
const wait = (s: number): void => {
  act(() => {
    vi.advanceTimersByTime(s * 1000);
  });
};
const fake = (): { bridge: Bridge; ends: number[] } => {
  const ends: number[] = [];
  return { bridge: { endSession: (s: number) => ends.push(s) } as unknown as Bridge, ends };
};

describe("idlePhase", () => {
  it("is active until the last minute, then warns, then has ended", () => {
    expect(idlePhase(0, 600)).toEqual({ phase: "active", left: 600 });
    expect(idlePhase(539, 600).phase).toBe("active");
    expect(idlePhase(540, 600)).toEqual({ phase: "warning", left: 60 });
    expect(idlePhase(599.2, 600)).toEqual({ phase: "warning", left: 1 });
    expect(idlePhase(600, 600)).toEqual({ phase: "ended", left: 0 });
    // a short limit warns in its last half
    expect(idlePhase(1, 10).phase).toBe("active");
    expect(idlePhase(5, 10)).toEqual({ phase: "warning", left: 5 });
  });
});

describe("IdleGuard", () => {
  it("shows nothing while the page is used", () => {
    const { bridge, ends } = fake();
    const root = mount(600, bridge);
    wait(100);
    expect(root.querySelector("dialog")).toBeNull();
    expect(ends).toEqual([]);
  });
  it("warns with the seconds left and keeps the session when the button is pressed", () => {
    const { bridge, ends } = fake();
    const root = mount(600, bridge);
    wait(545);
    expect(root.querySelector("dialog")?.id).toBe("session-timeout-warning");
    expect(root.querySelector("h2")?.textContent).toBe("Session expiring");
    expect(root.querySelector("p")?.textContent).toBe("Your session will end in 55 seconds unless you continue.");
    act(() => (root.querySelector(".cnx-idle-continue") as HTMLElement).click());
    expect(root.querySelector("dialog")).toBeNull();
    wait(545);
    expect(root.querySelector("dialog")).not.toBeNull();
    expect(ends).toEqual([]);
  });
  it("is kept by use of the page before the warning, not by use while the warning is up", () => {
    const { bridge, ends } = fake();
    const root = mount(200, bridge);
    wait(30);
    act(() => {
      document.dispatchEvent(new Event("pointerdown"));
    });
    wait(100);
    expect(root.querySelector("dialog")).toBeNull();
    wait(50);
    expect(root.querySelector("dialog")).not.toBeNull();
    act(() => {
      document.dispatchEvent(new Event("keydown"));
    });
    wait(60);
    expect(root.querySelector("h2")?.textContent).toBe("Session ended");
    expect(ends).toEqual([200]);
  });
  it("tells R once, and offers Reload when the time is over", () => {
    const { bridge, ends } = fake();
    const root = mount(130, bridge);
    wait(140);
    expect(root.querySelector("h2")?.textContent).toBe("Session ended");
    expect(root.querySelector("button")?.textContent).toBe("Reload");
    wait(30);
    expect(ends).toEqual([130]);
  });
});

describe("the bridge", () => {
  it("sends cnx_timeout with the idle seconds, and nothing after it is closed", () => {
    const sent: Array<[string, unknown]> = [];
    const port: ShinyPort = { onMessage: () => undefined, send: (n: string, v: unknown) => sent.push([n, v]), onConnect: () => undefined, onDisconnect: () => undefined, connected: () => true };
    const bridge = createBridge(port);
    bridge.endSession(600);
    expect(sent).toEqual([["cnx_timeout", { idle_seconds: 600 }]]);
    bridge.close();
    bridge.endSession(600);
    expect(sent.length).toBe(1);
  });
});
