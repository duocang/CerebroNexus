import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { RecipeDataset } from "../recipe";

type Picture = NonNullable<NonNullable<RecipeDataset["spatial"]>["images"]>[number];

export function Registration({ picture, change }: {
  picture: Picture; change: (next: Picture) => void;
}): VNode {
  const prior = picture.registration;
  const [text, setText] = useState(Array.isArray(prior) ? prior.join(", ") : "");
  const values = text.trim().split(/[,\s]+/).map(Number);
  const [a, b, c, d, x, y] = values;
  const reset = () => {
    const next = { ...picture };
    delete next.registration;
    change(next);
    setText("");
  };
  const transform = (): Picture["registration"] => {
    if (values.length !== 6 || !values.every(Number.isFinite) ||
        a === undefined || b === undefined || c === undefined || d === undefined ||
        x === undefined || y === undefined || !Number.isFinite(a*d - b*c) || a*d === b*c) return;
    return [a, b, c, d, x, y];
  };
  const matrix = transform();
  return <details class="bld-panel" data-registration>
    <summary>Image registration</summary>
    {prior && !Array.isArray(prior) && <p>Using {prior.format} registration from a file. Applying numbers replaces it.</p>}
    <p class="bld-hint">Map pixel (u, v) to section coordinates, with Y increasing downwards. Enter a, b, c, d, x, y for (a·u + c·v + x, b·u + d·v + y).</p>
    <label class="bld-field">Pixel transform
      <input placeholder="1, 0, 0, 1, 0, 0" value={text} onInput={e => setText(e.currentTarget.value)}/>
    </label>
    {text && !matrix && <p role="alert">Enter six numbers that keep both image axes distinct.</p>}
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
