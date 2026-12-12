// A vertical two-level Sankey: `sources` on top, `targets` below, links as wide as their value.
import { fixed } from "./format";
import { clip, estimateWidth, FONT_SIZE, maxOf, px, safeColor, svgOpen, text } from "./svg";
import type { ChartDrawing, DrawOptions, Measure, SankeySpec, Tip } from "./types";

type Link = SankeySpec["links"][number];

interface Node {
  x: number;
  width: number;
  offset: number;
}

function row(totals: readonly number[], width: number, pad: number, scale: number): Node[] {
  const used = totals.reduce((a, t) => a + t * scale, 0);
  let x = (width - used - pad * Math.max(0, totals.length - 1)) / 2;
  return totals.map((t) => {
    const node = { x, width: t * scale, offset: 0 };
    x += node.width + pad;
    return node;
  });
}

function labelsOf(labels: readonly string[], nodes: readonly Node[], y: number, above: boolean, tick: string, measure: Measure): { markup: string; extent: number } {
  const shown = labels.map((l) => clip(l, 20));
  const rotate = shown.some((l, i) => measure(l, FONT_SIZE) + 4 > (nodes[i] as Node).width + 15);
  const extent = rotate ? maxOf(shown.map((l) => measure(l, FONT_SIZE)), 0) * 0.71 + 12 : 20;
  const markup = shown
    .map((label, i) => {
      const node = nodes[i] as Node;
      const cx = node.x + node.width / 2;
      if (!rotate) return text(cx, above ? y - 6 : y + 15, label, ` text-anchor="middle" fill="${tick}"`);
      const ly = above ? y - 6 : y + 6;
      return text(cx, ly, label, ` fill="${tick}" dominant-baseline="${above ? "auto" : "hanging"}" transform="rotate(${above ? -45 : 45} ${px(cx)} ${px(ly)})"`);
    })
    .join("");
  return { markup, extent };
}

export function drawSankey(spec: SankeySpec, width: number, height: number, opts: DrawOptions): ChartDrawing {
  const style = opts.style;
  const measure = opts.measure ?? estimateWidth;
  const interactive = opts.interactive === true;
  const { sources, targets } = spec;
  const links = spec.links.filter((l) => l.value > 0 && l.source >= 0 && l.source < sources.length && l.target >= 0 && l.target < targets.length);
  const L = (k: number): Link => links[k] as Link;
  const sourceTotals = sources.map(() => 0);
  const targetTotals = targets.map(() => 0);
  for (const l of links) {
    sourceTotals[l.source] = (sourceTotals[l.source] as number) + l.value;
    targetTotals[l.target] = (targetTotals[l.target] as number) + l.value;
  }
  const pad = 15;
  const thickness = 20;
  const margin = 16;
  const inner = Math.max(10, width - 2 * margin);
  const available = (count: number) => Math.max(1, inner - pad * Math.max(0, count - 1));
  const total = Math.max(maxOf([sourceTotals.reduce((a, b) => a + b, 0), targetTotals.reduce((a, b) => a + b, 0)], 0), 1);
  const scale = Math.min(available(sources.length), available(targets.length)) / total;
  const top = row(sourceTotals, inner, pad, scale);
  const bottom = row(targetTotals, inner, pad, scale);
  for (const r of [top, bottom]) for (const node of r) node.x += margin;
  const topLabels = labelsOf(sources, top, 0, true, style.title, measure);
  const bottomLabels = labelsOf(targets, bottom, 0, false, style.title, measure);
  let y0 = Math.min(height * 0.35, topLabels.extent + 4);
  let y1 = height - Math.min(height * 0.35, bottomLabels.extent + 4);
  if (y1 - y0 < 3 * thickness) {
    y0 = thickness;
    y1 = height - thickness;
  }
  const out: string[] = [svgOpen(width, height, style, !interactive)];
  const tips: Tip[] = [];
  const order = links.map((_, k) => k);
  const bySource = order.slice().sort((a, b) => L(a).source - L(b).source || L(a).target - L(b).target);
  const byTarget = order.slice().sort((a, b) => L(a).target - L(b).target || L(a).source - L(b).source);
  const start = new Map<number, number>();
  const end = new Map<number, number>();
  for (const k of bySource) {
    const link = L(k);
    const node = top[link.source] as Node;
    start.set(k, node.x + node.offset);
    node.offset += link.value * scale;
  }
  for (const k of byTarget) {
    const link = L(k);
    const node = bottom[link.target] as Node;
    end.set(k, node.x + node.offset);
    node.offset += link.value * scale;
  }
  const ya = y0 + thickness;
  const yb = y1 - thickness;
  const mid = (ya + yb) / 2;
  const colorOf = (colors: readonly string[], i: number) => safeColor(colors[i], style.fallback);
  for (const k of bySource) {
    const link = L(k);
    const w = link.value * scale;
    const a0 = start.get(k) as number;
    const a1 = a0 + w;
    const b0 = end.get(k) as number;
    const b1 = b0 + w;
    const d = `M${px(a0)},${px(ya)}C${px(a0)},${px(mid)} ${px(b0)},${px(mid)} ${px(b0)},${px(yb)}L${px(b1)},${px(yb)}C${px(b1)},${px(mid)} ${px(a1)},${px(mid)} ${px(a1)},${px(ya)}Z`;
    let tip = "";
    if (interactive) {
      tips.push({
        rows: [
          { label: spec.firstTitle ?? "From", value: sources[link.source] as string },
          { label: spec.secondTitle ?? "To", value: targets[link.target] as string },
          { label: "Number of cells", value: fixed(link.value, 0) },
        ],
      });
      tip = ` class="cnx-chart-link" data-tip="${tips.length - 1}"`;
    }
    out.push(`<path${tip} d="${d}" fill="${colorOf(spec.sourceColors, link.source)}" fill-opacity="0.35"/>`);
  }
  const nodes = (r: Node[], labels: readonly string[], totals: readonly number[], colors: readonly string[], y: number) => {
    r.forEach((node, i) => {
      let tip = "";
      if (interactive) {
        tips.push({ title: { text: labels[i] as string }, rows: [{ label: "cells", value: fixed(totals[i] as number, 0) }] });
        tip = ` data-tip="${tips.length - 1}"`;
      }
      out.push(`<rect${tip} x="${px(node.x)}" y="${px(y)}" width="${px(Math.max(1, node.width))}" height="${thickness}" fill="${colorOf(colors, i)}" stroke="${style.axis}" stroke-width="0.5"/>`);
    });
  };
  nodes(top, sources, sourceTotals, spec.sourceColors, y0);
  nodes(bottom, targets, targetTotals, spec.targetColors, yb);
  out.push(labelsOf(sources, top, y0, true, style.title, measure).markup);
  out.push(labelsOf(targets, bottom, y1, false, style.title, measure).markup);
  out.push("</svg>");
  return { svg: out.join(""), tips, hover: null, points: null };
}
