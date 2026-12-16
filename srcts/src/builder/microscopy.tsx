// A checked local TIFF enters the same spatial session as a published one.
// Only its tile address is different. No preview setting is written to a recipe.
import { datasetPath, type RecipeDataset, type Edit } from "./recipe";
import type { VNode } from "preact";
import { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { BldPicture } from "@cnx/bridge";
import { resolveChannels, resolvePlane } from "@cnx/derive";
import { imageViewKey, setChannels, setPlane } from "@cnx/state";
import type { SpatialSession } from "../pages/spatial/session";
import type { TiledPicture } from "../pages/spatial/tilesource";

export class PreviewDataset extends Dataset {
  endpoint = "";
  override tileUrl(section: string, image: string, q: Parameters<Dataset["tileUrl"]>[2]): string {
    if (!this.endpoint || !/^preview_[0-9a-f]{16}$/.test(image)) return super.tileUrl(section, image, q);
    const query = [`picture=${image.slice(8)}`, `l=${q.level}`, `x=${q.x}`, `y=${q.y}`, `c=${q.channels.join(",")}`, `z=${q.z ?? 0}`, `t=${q.t ?? 0}`];
    return this.endpoint + (this.endpoint.includes("?") ? "&" : "?") + query.join("&");
  }
}

export function previewTiles(m: Manifest, pictures: readonly BldPicture[], spatial?: RecipeDataset["spatial"]): Manifest {
  if (!m.spatial || !pictures.some(p => p.microscopy)) return m;
  const sections = m.spatial.sections.map(s => {
    const images = [...s.images];
    for (const p of pictures) {
      const a = p.microscopy;
      if (!a?.affine || !p.width || !p.height || (p.section !== s.id && p.section !== s.name)) continue;
      const recipe = spatial?.images?.find(q => q.section === p.section && q.label === p.label);
      const defaults = recipe?.channels;
      const channels = defaults && !a.rgb ? a.channels.map(ch => {
        const setting = defaults[ch.name];
        return { ...ch, ...setting, name: setting?.label ?? ch.name, visible: setting?.visible ?? !!setting };
      }) as typeof a.channels : a.channels;
      const item: TiledPicture = {
        id: "preview_" + a.picture, label: p.label, kind: "tiled",
        width: p.width, height: p.height, affine: a.affine, dtype: a.dtype,
        samples: a.samples, rgb: a.rgb, byte_order: a.byte_order, levels: a.pyramid,
        channels, physical_size: a.physical_size, size_z: a.size_z, size_t: a.size_t,
        source: { format: "tiff", res: null, link: null, url: null }, roi: null, region: recipe?.region ?? null, index: null,
      };
      const at = images.findIndex(x => x.label === p.label);
      if (at < 0) images.push(item);
      else images[at] = item;
    }
    return { ...s, images };
  });
  return { ...m, spatial: { ...m.spatial, sections } };
}

export function PreviewChannels({ session, spatial, edit, dataset }: {
  session: SpatialSession; spatial: RecipeDataset["spatial"]; edit?: ((edit: Edit) => void) | undefined; dataset: string;
}): VNode {
  const state = session.state;
  return <>{session.manifest.spatial?.sections.map(s => {
    if (!session.chosen.value.includes(s.id)) return null;
    const image = session.images.tiled({id:s.id,images:[],pictures:s.images});
    if (!image || image.kind !== "tiled") return null;
    const key = imageViewKey(s.id, image.id);
    const view = state.value.imageViews[key];
    const plane = resolvePlane(image, view);
    const pictures = spatial?.images ?? [];
    const recipe = pictures.find(p => p.section === s.name && p.label === image.label);
    const current = session.images.align.value[s.id + "/" + image.id];
    const x = current?.flipX ?? recipe?.align?.flip_x ?? false;
    const y = current?.flipY ?? recipe?.align?.flip_y ?? false;
    const flip = (flipX: boolean, flipY: boolean) => {
      session.images.setAlignAt(s.id, image, { flipX, flipY });
    };
    const save = () => {
      const updated = pictures.map(p => p === recipe
        ? { ...p, align: { ...p.align, flip_x: x, flip_y: y } } : p);
      edit?.({ path: datasetPath(dataset, "spatial", "images"), value: updated });
    };
    return <fieldset key={key} class="bld-panel">
      <legend>{s.name} · {image.label} · Preview only</legend>
      {edit && recipe?.file && <div class="bld-add-buttons">
        <button type="button" aria-pressed={x} onClick={() => flip(!x, y)}>Flip preview horizontally</button>
        <button type="button" aria-pressed={y} onClick={() => flip(x, !y)}>Flip preview vertically</button>
        <button type="button" disabled={x === !!recipe.align?.flip_x && y === !!recipe.align?.flip_y} onClick={save}>Save orientation</button>
      </div>}
      {!image.rgb && resolveChannels(image.channels, view).map((ch,i) =>
        <label key={i}><input type="checkbox" checked={ch.visible} onChange={e => {
          state.value = setChannels(state.value, key, [i], {visible:e.currentTarget.checked});
          session.push();
        }}/>{image.channels[i]?.name}</label>)}
      {(["z","t"] as const).map(axis => {
        const n = axis === "z" ? image.size_z : image.size_t;
        return n > 1 && <label key={axis} class="bld-field">{axis.toUpperCase()} {plane[axis]+1} / {n}
          <input type="range" min={1} max={n} value={plane[axis]+1} onInput={e => {
            state.value = setPlane(state.value, key, {[axis]: e.currentTarget.valueAsNumber-1});
            session.push();
          }}/>
        </label>;
      })}
    </fieldset>;
  })}</>;
}
