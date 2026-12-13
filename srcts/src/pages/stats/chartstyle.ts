// What a statistics page needs to draw a chart: the style from the style
// variables (read again when the theme changes) and the canvas functions of
// `render` that `Chart` is given as its host.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ChartHost, ChartStyle } from "@cnx/charts";
import { chartHost } from "@cnx/render";
import { readChartStyle, THEME_EVENT } from "@cnx/ui";

export const CHART_HOST: ChartHost = chartHost;

export function useChartStyle(): ChartStyle {
  const [style, setStyle] = useState<ChartStyle>(() => readChartStyle());
  useEffect(() => {
    const again = (): void => setStyle(readChartStyle());
    document.addEventListener(THEME_EVENT, again);
    return () => document.removeEventListener(THEME_EVENT, again);
  }, []);
  return style;
}

/** True once the element has been near the screen; always true where the browser cannot tell. */
export function useNearScreen(margin = "200px"): [{ current: HTMLElement | null }, boolean] {
  const ref = useRef<HTMLElement | null>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (near || el === null) return undefined;
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          watch.disconnect();
        }
      },
      { rootMargin: margin },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [near, margin]);
  return [ref, near];
}
