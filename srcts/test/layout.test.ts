// W-10: the layout is a pure function of the choice and the container size.
import { describe, expect, it } from "vitest";
import { capPanels, layoutPanels, PANEL_LIMIT } from "@cnx/layout";
import type { LayoutSpec, PanelBox } from "@cnx/layout";

const box = { width: 1000, height: 600 };
const overlap = (a: PanelBox, b: PanelBox): boolean =>
  a.rect.x < b.rect.x + b.rect.width &&
  b.rect.x < a.rect.x + a.rect.width &&
  a.rect.y < b.rect.y + b.rect.height &&
  b.rect.y < a.rect.y + a.rect.height;

describe("layoutPanels", () => {
  it("fills the container with one panel", () => {
    const l = layoutPanels({ mode: "single", count: 5 }, box);
    expect(l.boxes).toHaveLength(1);
    expect(l.boxes[0]?.rect).toEqual({ x: 0, y: 0, width: 1000, height: 600 });
    expect(l.contentHeight).toBe(600);
  });

  it("puts panels side by side with the gap between", () => {
    const l = layoutPanels({ mode: "row", count: 4, gap: 10 }, box);
    expect(l.columns).toBe(4);
    expect(l.rows).toBe(1);
    const w = (1000 - 30) / 4;
    l.boxes.forEach((b, i) => {
      expect(b.rect.width).toBeCloseTo(w);
      expect(b.rect.x).toBeCloseTo(i * (w + 10));
      expect(b.rect.height).toBe(600);
    });
  });

  it("is row-major, never overlaps and stays inside the container, for many sizes and counts", () => {
    for (const count of [1, 2, 3, 5, 7, 9, 12, 30]) {
      for (const [width, height] of [[1000, 600], [320, 700], [1920, 400], [640, 640]] as const) {
        for (const mode of ["grid", "facet"] as const) {
          const spec: LayoutSpec = { mode, count, columns: "auto" };
          const l = layoutPanels(spec, { width, height });
          expect(l.boxes).toHaveLength(count);
          l.boxes.forEach((b, i) => {
            expect(b.index).toBe(i);
            expect(b.row).toBe(Math.floor(i / l.columns));
            expect(b.col).toBe(i % l.columns);
            expect(b.rect.x).toBeGreaterThanOrEqual(0);
            expect(b.rect.x + b.rect.width).toBeLessThanOrEqual(width + 1e-9);
            expect(b.rect.width).toBeGreaterThan(0);
            for (let j = i + 1; j < count; j++) expect(overlap(b, l.boxes[j] as PanelBox)).toBe(false);
          });
          const last = l.boxes[count - 1] as PanelBox;
          expect(last.rect.y + last.rect.height).toBeCloseTo(l.contentHeight);
          // in the container-filling mode nothing scrolls
          expect(l.contentHeight).toBeLessThanOrEqual(height + 1e-9);
        }
      }
    }
  });

  it("uses the columns asked for, capped at the count and at 8", () => {
    expect(layoutPanels({ mode: "grid", count: 10, columns: 3 }, box).columns).toBe(3);
    expect(layoutPanels({ mode: "grid", count: 2, columns: 5 }, box).columns).toBe(2);
    expect(layoutPanels({ mode: "grid", count: 40, columns: 20 }, box).columns).toBe(8);
  });

  it("picks the columns whose panels come closest to square when filling the container", () => {
    // a wide container with 4 panels: one row of four
    expect(layoutPanels({ mode: "grid", count: 4 }, { width: 1600, height: 400 }).columns).toBe(4);
    // a tall narrow one: one column
    expect(layoutPanels({ mode: "grid", count: 4, minWidth: 100 }, { width: 300, height: 1500 }).columns).toBe(1);
    // a squarish one: two by two
    expect(layoutPanels({ mode: "grid", count: 4 }, { width: 800, height: 800 }).columns).toBe(2);
  });

  it("scrolls when the panels keep their shape, and marks the ones scrolled out", () => {
    const spec: LayoutSpec = { mode: "grid", count: 12, columns: 2, fit: "aspect", aspect: 1, gap: 0 };
    const top = layoutPanels(spec, { width: 400, height: 500 });
    expect(top.contentHeight).toBe(6 * 200);
    expect(top.boxes.filter((b) => b.visible).map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5]);
    const mid = layoutPanels(spec, { width: 400, height: 500 }, { top: 600 });
    expect(mid.boxes.filter((b) => b.visible).map((b) => b.index)).toEqual([6, 7, 8, 9, 10, 11]);
    // a row that ends exactly at the top edge is out of view; one pixel more and it is in
    const edge = layoutPanels(spec, { width: 400, height: 500 }, { top: 800 });
    expect(edge.boxes.filter((b) => b.visible).map((b) => b.index)).toEqual([8, 9, 10, 11]);
    const near = layoutPanels(spec, { width: 400, height: 500 }, { top: 799 });
    expect(near.boxes.filter((b) => b.visible).map((b) => b.index)).toEqual([6, 7, 8, 9, 10, 11]);
  });

  it("gives a facet panel a title strip above it", () => {
    const l = layoutPanels({ mode: "facet", count: 4, columns: 2, header: 20, gap: 4 }, { width: 404, height: 504 });
    const b = l.boxes[3] as PanelBox;
    expect(b.title).not.toBeNull();
    expect(b.title?.height).toBe(20);
    expect((b.title?.y as number) + 20).toBe(b.rect.y);
    expect(b.title?.width).toBe(b.rect.width);
    expect(l.contentHeight).toBeCloseTo(504);
  });

  it("does not depend on anything but its arguments", () => {
    const spec: LayoutSpec = { mode: "facet", count: 9, columns: "auto" };
    expect(JSON.stringify(layoutPanels(spec, box, { top: 12 }))).toBe(JSON.stringify(layoutPanels(spec, box, { top: 12 })));
  });

  it("returns nothing for no panels", () => {
    expect(layoutPanels({ mode: "grid", count: 0 }, box)).toEqual({ boxes: [], columns: 0, rows: 0, contentHeight: 0 });
  });
});

describe("capPanels", () => {
  it("lets 100 panels through and says what is left out", () => {
    expect(capPanels(100, true, false)).toEqual({ shown: 100, total: 100, notice: null });
    const c = capPanels(130, true, false);
    expect(c.shown).toBe(PANEL_LIMIT);
    expect(c.notice).toContain("first 100 of 130");
  });

  it("shows two without a GPU unless all were asked for", () => {
    const c = capPanels(3, false, false);
    expect(c.shown).toBe(2);
    expect(c.notice).toContain("show all panels");
    expect(capPanels(3, false, true)).toEqual({ shown: 3, total: 3, notice: null });
    expect(capPanels(2, false, false).notice).toBeNull();
  });
});
