import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { RecipeDataset } from "../recipe";

type Picture = NonNullable<NonNullable<RecipeDataset["spatial"]>["images"]>[number];

export function pixelTransform(text: string, units: "section" | "xenium" | "merscope") {
  const values = text.trim().split(/[,\s]+/).map(Number);
  if (!values.every(Number.isFinite) || ![6, 9].includes(values.length)) return;
  if (values.length === 9 && (values[6] !== 0 || values[7] !== 0 || values[8] !== 1)) return;
  const [a, b, c, d, x, y] = values.length === 9
    ? [values[0], values[3], values[1], values[4], values[2], values[5]] : values;
  if (a === undefined || b === undefined || c === undefined || d === undefined || x === undefined || y === undefined) return;
  const det = a*d - b*c;
  if (!Number.isFinite(det) || det === 0) return;
  const result = units === "merscope"
    ? [d/det, -b/det, -c/det, a/det, (c*y-d*x)/det, (b*x-a*y)/det]
    : valuesInSection([a, b, c, d, x, y], units);
  if (result.every(Number.isFinite)) return result as [number, number, number, number, number, number];
}

function valuesInSection(values: number[], units: "section" | "xenium"): number[] {
  return units === "xenium" ? values.map(n => n * 0.2125) : values;
}

export function Registration({ picture, change }: {
  picture: Picture; change: (next: Picture) => void;
}): VNode {
  const prior = picture.registration;
  const [text, setText] = useState(Array.isArray(prior) ? prior.join(", ") : "");
  const [units, setUnits] = useState<"section" | "xenium" | "merscope">("section");
  const [error, setError] = useState("");
  const reset = () => {
    const next = { ...picture };
    delete next.registration;
    change(next);
    setText("");
  };
  const matrix = pixelTransform(text, units);
  return <details class="bld-panel" data-registration>
    <summary>Image registration</summary>
    {prior && !Array.isArray(prior) && <p>Using {prior.format} registration from a file. Applying numbers replaces it.</p>}
    <p class="bld-hint">Map pixel (u, v) to section coordinates, with Y increasing downwards. Enter a, b, c, d, x, y for (a·u + c·v + x, b·u + d·v + y).</p>
    <label class="bld-field">Matrix coordinates
      <select value={units} onChange={e => setUnits(e.currentTarget.value as typeof units)}>
        <option value="section">Pixels to section units</option>
        <option value="xenium">Xenium alignment (0.2125 µm per pixel)</option>
        <option value="merscope">MERSCOPE (microns to mosaic pixels)</option>
      </select>
    </label>
    <label class="bld-field">Import 3 × 3 CSV
      <input type="file" accept=".csv,.txt" onChange={async e => {
        const file = e.currentTarget.files?.[0];
        if (!file) return;
        setText("");
        if (file.size > 65536) return setError("Choose a small matrix file (up to 64 KB).");
        try {
          const content = await file.text();
          if (!content.trim()) return setError("The matrix file is empty.");
          setError("");
          setText(content.trim().replace(/\r?\n/g, " "));
        } catch { setError("Could not read the matrix file."); }
      }}/>
    </label>
    {error && <p role="alert">{error}</p>}
    <label class="bld-field">Pixel transform
      <input placeholder="1, 0, 0, 1, 0, 0" value={text} onInput={e => { setError(""); setText(e.currentTarget.value); }}/>
    </label>
    {text && !matrix && <p role="alert">Enter six coefficients or a nonsingular 3 × 3 matrix ending in 0, 0, 1.</p>}
    <button type="button" disabled={!matrix} onClick={() => {
      if (matrix) {
        const next = { ...picture, registration: matrix };
        delete next.range;
        change(next);
      }
    }}>Apply registration</button>
    <button type="button" disabled={!prior} onClick={reset}>Remove registration</button>
  </details>;
}
