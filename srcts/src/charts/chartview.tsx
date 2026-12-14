// A chart on the page: the drawing, the legend that switches series off, the
// tip under the pointer and the two buttons that save the picture. The data,
// the style and the host (the canvas functions of `render`) come as props.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { drawChart, exportPng, exportSvg, isEmpty, legendOf } from "./chart";
import type { ChartHost } from "./chart";
import { saveBlob, svgBlob } from "./download";
import { DOWNLOAD_ICON } from "./icon";
import type { ChartSpec, ChartStyle, Measure, Tip } from "./types";

export interface ChartProps {
  spec: ChartSpec;
  style: ChartStyle;
  host: ChartHost;
  /** CSS pixels of the plot; when both are missing the element's own size is followed. */
  width?: number;
  height?: number;
  /** The name of the saved files, without the extension. */
  filename: string;
  /** What to say when there is nothing to draw. */
  empty?: string;
  measure?: Measure;
  /** Where a picture goes; default is a download. */
  save?: (blob: Blob, filename: string) => void;
}

const DEFAULT_HEIGHT = 400;
const TIP_OFFSET = 14;

function useSize(ref: { current: HTMLElement | null }, width: number | undefined, height: number | undefined): { width: number; height: number } {
  const [seen, setSeen] = useState({ width: 0, height: 0 });
  const fixed = width !== undefined && height !== undefined;
  useEffect(() => {
    const el = ref.current;
    if (fixed || el === null) return undefined;
    const read = () => setSeen({ width: el.clientWidth, height: el.clientHeight || DEFAULT_HEIGHT });
    read();
    if (typeof ResizeObserver === "undefined") return undefined;
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [fixed, ref]);
  return { width: width ?? seen.width, height: height ?? seen.height };
}

function TipView({ tip }: { tip: Tip }) {
  return (
    <>
      {tip.title !== undefined && (
        <div class="cnx-chart-tip-title">
          {tip.title.color !== undefined && <span class="cnx-dot" style={{ background: tip.title.color }} aria-hidden="true" />}
          {tip.title.text}
        </div>
      )}
      {tip.rows.map((r, i) => (
        <div key={i}>
          {r.color !== undefined && <span class="cnx-dot" style={{ background: r.color }} aria-hidden="true" />}
          <b>{r.label}:</b> {r.value}
        </div>
      ))}
      {tip.note !== undefined && tip.note !== "" && <i>{tip.note}</i>}
    </>
  );
}

/** The glyph before "SVG" and "PNG", the one the old Viewer's buttons carry. */
function DownloadGlyph() {
  return (
    <svg class="cnx-icon" viewBox={DOWNLOAD_ICON[0]} aria-hidden="true" focusable="false">
      <path d={DOWNLOAD_ICON[1]} />
    </svg>
  );
}

export function Chart(props: ChartProps) {
  const { spec, style, host, measure } = props;
  const plot = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const tipBox = useRef<HTMLDivElement | null>(null);
  const size = useSize(plot, props.width, props.height);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const [tip, setTip] = useState<{ tip: Tip; left: number; top: number } | null>(null);
  const [failure, setFailure] = useState("");
  const empty = isEmpty(spec);
  const ready = !empty && size.width > 0 && size.height > 0;
  const drawing = useMemo(
    () => (ready ? drawChart(spec, size.width, size.height, { style, hidden, interactive: true, ...(measure === undefined ? {} : { measure }) }) : null),
    [ready, spec, style, size.width, size.height, hidden, measure],
  );
  const legend = useMemo(() => legendOf(spec, style), [spec, style]);
  const ratio = typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const layer = drawing?.points ?? null;

  useEffect(() => {
    const el = canvas.current;
    if (layer === null || el === null) return;
    el.width = Math.ceil(layer.area.width * ratio);
    el.height = Math.ceil(layer.area.height * ratio);
    host.paintCanvas(el, (g) => layer.paint(g, ratio));
  }, [layer, host, ratio]);

  const toggle = (i: number) => {
    const next = new Set(hidden);
    if (!next.delete(i)) next.add(i);
    setHidden(next);
  };
  const move = (e: MouseEvent) => {
    const box = plot.current;
    if (box === null || drawing === null) return;
    const at = box.getBoundingClientRect();
    const x = e.clientX - at.left;
    const y = e.clientY - at.top;
    let found: Tip | null = null;
    if (drawing.hover !== null) {
      found = drawing.hover(x, y);
    } else {
      const hit = e.target instanceof Element ? e.target.closest("[data-tip]") : null;
      found = hit === null ? null : (drawing.tips[Number(hit.getAttribute("data-tip"))] ?? null);
    }
    if (found === null) {
      setTip(null);
      return;
    }
    const w = tipBox.current?.offsetWidth ?? 0;
    const h = tipBox.current?.offsetHeight ?? 0;
    setTip({
      tip: found,
      left: x + TIP_OFFSET + w > size.width ? Math.max(0, x - w - TIP_OFFSET) : x + TIP_OFFSET,
      top: y + TIP_OFFSET + h > size.height ? Math.max(0, y - h - TIP_OFFSET) : y + TIP_OFFSET,
    });
  };
  const options = () => ({ style, hidden, ...(measure === undefined ? {} : { measure }) });
  const save = props.save ?? saveBlob;
  const download = async (kind: "svg" | "png") => {
    setFailure("");
    try {
      if (kind === "svg") {
        const picture = exportSvg(spec, size.width, size.height, {
          ...options(),
          rasterize: (p) => host.pointsImage(p.area.width, p.area.height, 2, (g) => p.paint(g, 2)),
        });
        save(svgBlob(picture.svg), `${props.filename}.svg`);
      } else {
        save(await exportPng(spec, size.width, size.height, options(), host), `${props.filename}.png`);
      }
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
    }
  };

  if (empty) return <div class="cnx-chart-empty">{props.empty ?? "No cells to display."}</div>;
  const fixedSize = props.width !== undefined && props.height !== undefined ? { width: `${props.width}px`, height: `${props.height}px` } : undefined;
  return (
    <div class="cnx-chart" data-kind={spec.kind}>
      <div class="cnx-chart-plot" ref={plot} style={fixedSize} onMouseMove={move} onMouseLeave={() => setTip(null)}>
        {layer !== null && <canvas class="cnx-chart-canvas" ref={canvas} style={{ left: `${layer.area.x}px`, top: `${layer.area.y}px`, width: `${layer.area.width}px`, height: `${layer.area.height}px` }} />}
        {drawing !== null && <div class="cnx-chart-drawing" dangerouslySetInnerHTML={{ __html: drawing.svg }} />}
        <div class="cnx-chart-toolbar" role="toolbar" aria-label="Chart tools">
          <button type="button" data-action="svg" title="Download plot as SVG" aria-label="Download plot as SVG" disabled={!ready} onClick={() => void download("svg")}>
            <DownloadGlyph />
            SVG
          </button>
          <button type="button" data-action="png" title="Download plot as a png" aria-label="Download plot as a png" disabled={!ready} onClick={() => void download("png")}>
            <DownloadGlyph />
            PNG
          </button>
        </div>
        {tip !== null && (
          <div class="cnx-chart-tip" role="tooltip" ref={tipBox} style={{ left: `${tip.left}px`, top: `${tip.top}px` }}>
            <TipView tip={tip.tip} />
          </div>
        )}
        {failure !== "" && (
          <p class="cnx-error" role="alert">
            {failure}
          </p>
        )}
      </div>
      {legend !== null && (
        <section class="cnx-legend cnx-chart-legend" aria-label={legend.title === "" ? "Legend" : legend.title}>
          {legend.title !== "" && <h4>{legend.title}</h4>}
          <ul>
            {legend.items.map((it, i) => (
              <li key={i}>
                <button type="button" aria-pressed={!hidden.has(i)} class={hidden.has(i) ? "cnx-hidden" : undefined} title={it.label} data-series={i} onClick={() => toggle(i)}>
                  <span class="cnx-dot" style={{ background: it.color }} aria-hidden="true" />
                  <span class="cnx-legend-label">{it.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
