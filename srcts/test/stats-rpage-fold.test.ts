// @vitest-environment happy-dom
// VP-05: the fold button of the boxes R writes for the result pages.
import { afterEach, describe, expect, it } from "vitest";
import { foldBox } from "../src/pages/stats/rpage/fold";

afterEach(() => {
  document.body.innerHTML = "";
});

const box = `
  <section><header>
    <button type="button" data-cnx-fold aria-expanded="true" aria-controls="b-body" aria-label="Collapse Marker genes"><svg><use href="#cnx-icon-minus"></use></svg></button>
  </header><div id="b-body"><p>the table</p></div></section>`;

describe("foldBox", () => {
  it("hides the body and says so, then shows it again", () => {
    document.body.innerHTML = box;
    const button = document.querySelector("button") as HTMLButtonElement;
    const body = document.getElementById("b-body") as HTMLElement;
    expect(foldBox(button.querySelector("use"))).toBe(true);
    expect(body.hidden).toBe(true);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Expand Marker genes");
    expect(button.querySelector("use")?.getAttribute("href")).toBe("#cnx-icon-plus");
    expect(foldBox(button)).toBe(true);
    expect(body.hidden).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.getAttribute("aria-label")).toBe("Collapse Marker genes");
    expect(button.querySelector("use")?.getAttribute("href")).toBe("#cnx-icon-minus");
  });

  it("leaves a click on anything else alone", () => {
    document.body.innerHTML = `${box}<p id="other">x</p>`;
    expect(foldBox(document.getElementById("other"))).toBe(false);
    expect(foldBox(null)).toBe(false);
    expect((document.getElementById("b-body") as HTMLElement).hidden).toBe(false);
  });

  it("does nothing for a button whose body is not there", () => {
    document.body.innerHTML = `<button data-cnx-fold aria-controls="nowhere"></button>`;
    expect(foldBox(document.querySelector("button"))).toBe(false);
  });
});
