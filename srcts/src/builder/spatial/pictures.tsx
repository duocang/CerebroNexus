import { Registration } from "./registration";
import { ChannelDefaults } from "./channeldefaults";
import { ImageSource } from "./imagesource";
import { Sections } from "./sections";
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { BldDataset, BldPicture } from "@cnx/bridge";
import { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { Store } from "@cnx/store";
import type { BuilderModel } from "../model";
import { datasetPath, editOutput, type RecipeDataset } from "../recipe";

type Spatial = NonNullable<RecipeDataset["spatial"]>;
type Picture = NonNullable<Spatial["images"]>[number];
type Source = NonNullable<Manifest["spatial"]>;
type Props = { model: BuilderModel; dataset: BldDataset; recipe: RecipeDataset; store: Store; base: string };

export function nameProblem(input: string, taken: readonly string[]): string | null {
  const name = input.trim();
  if (!name) return "Enter a picture name.";
  return taken.includes(name) ? "This section already has a picture with that name." : null;
}

// Do not transfer a crop, an ROI or a registration between coordinate systems.
export function shareFile(images: Picture[], from: Picture, sections: string[]): Picture[] {
  if (!from.file) return images;
  const next = images.slice();
  for (const section of sections) {
    if (section === from.section) continue;
    const i = next.findIndex((p) => p.section === section && p.label === from.label);
    if (i < 0) next.push({ section, label: from.label, file: from.file });
    else if (next[i]?.file) next[i] = { ...next[i], file: from.file };
  }
  return next;
}

function Name({ initial, taken, submit, action }: { initial: string; taken: string[]; submit: (name: string) => void; action: string }): VNode {
  const [text, setText] = useState(initial);
  const [checked, setChecked] = useState(false);
  const error = nameProblem(text, taken);
  return (
    <div class="bld-add-buttons">
      <label class="bld-field">
        <span class="bld-field-label">{initial ? "Picture name" : "New picture name"}</span>
        <input value={text} aria-invalid={checked && !!error} onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      <button
        type="button"
        onClick={() => {
          setChecked(true);
          if (error) return;
          submit(text.trim());
          setChecked(false);
        }}
      >
        {action}
      </button>
      {checked && error && <span role="alert">{error}</span>}
    </div>
  );
}

function Range({ picture, change, tiled }: { tiled: boolean; picture: Picture; change: (p: Picture) => void }): VNode {
  const range = picture.range;
  const current = range?.mode === "units" ? range.per_pixel : 1;
  const [amount, setAmount] = useState(String(current));
  useEffect(() => setAmount(String(current)), [current]);
  const valid = Number.isFinite(Number(amount)) && Number(amount) > 0;
  return (
    <div class="bld-panel-fields">
      <label class="bld-field">
        <span class="bld-field-label">Range</span>
        <select
          value={range?.mode ?? (tiled ? "auto" : "fit")}
          onChange={(e) => {
            const mode = e.currentTarget.value;
            if (mode === "auto" || (!tiled && mode === "fit")) {
              const next = { ...picture };
              delete next.range;
              change(next);
            } else if (mode === "fit" || mode === "pixels" || mode === "cell_box") change({ ...picture, range: { mode } });
            else change({ ...picture, range: { mode: "units", per_pixel: current } });
          }}
        >
          {tiled && <option value="auto">Automatic</option>}
          <option value="fit">Fit</option>
          <option value="pixels">Pixels</option>
          <option value="units">Physical units</option>
          <option value="cell_box">Cell bounding box</option>
        </select>
      </label>
      {range?.mode === "units" && (
        <label class="bld-field">
          <span class="bld-field-label">Units per pixel</span>
          <input
            type="number"
            step="any"
            value={amount}
            aria-invalid={!valid}
            onInput={(e) => setAmount(e.currentTarget.value)}
            onChange={(e) => {
              const per_pixel = Number(e.currentTarget.value);
              if (per_pixel > 0 && Number.isFinite(per_pixel)) change({ ...picture, range: { mode: "units", per_pixel } });
            }}
          />
          {!valid && <span role="alert">Enter a number above zero.</span>}
        </label>
      )}
    </div>
  );
}

function describe(p?: BldPicture): string {
  if (!p) return "Checking picture…";
  if (p.error) return p.error;
  const size = p.width === null ? "Checking size…" : `${p.width} × ${p.height} px`;
  const m = p.microscopy;
  const detail = m && [m.channels.map(c=>c.name).join(", "), "Z " + m.size_z, "T " + m.size_t,
    m.physical_size && [m.physical_size.x, "×", m.physical_size.y, m.physical_size.unit + "/px"].join(" ")].filter(Boolean).join(" · ");
  return [size, p.kind?.toUpperCase(), detail, p.bytes === null ? null : `${p.bytes.toLocaleString("en-US")} bytes`].filter(Boolean).join(" · ");
}

export function Pictures({ model, dataset, recipe, store, base }: Props): VNode | null {
  const [source, setSource] = useState<Source | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  const { id, name, preview } = dataset;
  const fingerprint = preview?.fingerprint;
  const url = preview?.base_url;
  useEffect(() => {
    if (!url || !fingerprint) return;
    let live = true;
    const reader = new Dataset({ key: id, label: name, fingerprint, base_url: new URL(url, base).href }, store);
    void reader
      .manifest()
      .then((m) => {
        if (live) {
          // Classify against the recipe of this preview. A newer edit may have
          // renamed or removed a file while the previous preview is still visible.
          const spatial = m.spatial ? { ...m.spatial, sections: m.spatial.sections.map(s => ({ ...s })) } : null;
          if (spatial) {
            for (const section of spatial.sections) {
              const added = recipe.spatial?.images?.filter(p => p.file && p.section === section.name) ?? [];
              section.images = section.images.filter(i => !added.some(p => p.label === i.label));
            }
          }
          setSource(spatial);
          setFailed(false);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      reader.close();
    };
  }, [store, base, id, url, fingerprint]);
  const images = recipe.spatial?.images ?? [];
  const sections = source?.sections ?? [];
  const load = model.metas.value[id];
  const roi = recipe.spatial?.roi_column ?? source?.roi_column;
  const levels = load?.status === "ready" && load.fingerprint === dataset.meta?.fingerprint ? load.view.columns.find((c) => c.name === roi)?.levels : null;
  const regions = levels?.names.filter((_, i) => i !== levels.na) ?? [];
  const save = (next: Picture[]): void => model.edit({ path: datasetPath(id, "spatial", "images"), value: next.length ? next : null });
  const pick = (section: string, label: string): void => model.action("pick_picture", { dataset: id, section, label });
  const names = Array.from(new Set([...sections.map((s) => s.name), ...images.map((p) => p.section)]));
  if (!names.length && !failed) return null;
  return (
    <>
    {source && <Sections source={source} recipe={recipe}
      columns={load?.status === "ready" && load.fingerprint === dataset.meta?.fingerprint ? load.view.columns.filter(c=>c.levels).map(c=>c.name) : []}
      errors={(model.state.value?.issues ?? []).filter(i=>i.dataset===id && i.code==="BI-P02").map(i=>i.message)}
      edit={e=>model.edit(e)}/>}
    <details class="bld-panel bld-pictures" onToggle={e=>setExpanded(e.currentTarget.open)}>
      <summary>Section pictures</summary>
      {failed && <p role="alert">Unable to read the section list. Check the preview.</p>}
      {expanded && names.map((section) => {
        const own = images.filter((p) => p.section === section && (p.file || p.url));
        const builtIn = (sections.find((s) => s.name === section)?.images ?? []).filter((i) => !own.some((p) => p.label === i.label));
        const labels = [...builtIn, ...own].map((p) => p.label);
        return (
          <fieldset key={section} disabled={!model.connected.value} class="bld-panel">
            <legend>{section}</legend>
            {builtIn.map((p) => (
              <div key={p.label}>
                {p.label} · Source · {p.levels[0].width} × {p.levels[0].height} px · {p.kind.toUpperCase()}
              </div>
            ))}
            {own.map((p) => {
              const change = (newValue: Picture): void => save(images.map((q) => (q === p ? newValue : q)));
              const info = dataset.pictures.find((q) => q.section === section && q.label === p.label);
              const conflict = sections.some(
                (s) =>
                  s.name !== section && s.images.some((x) => x.label === p.label) && !images.some((q) => q.section === s.name && q.label === p.label && q.file),
              );
              return (
                <div class="bld-panel" key={p.label} data-picture={p.label}>
                  <Name initial={p.label} taken={labels.filter((n) => n !== p.label)} action="Rename" submit={(label) => change({ ...p, label })} />
                  <span class="bld-hint">{p.url ? "Remote image · checked when building" : describe(info)}</span>
                  {info?.microscopy && <Registration key={JSON.stringify([info.microscopy.picture, p.registration])}
                    picture={p} change={change}/>}
                  {info?.microscopy && !info.microscopy.rgb && (
                    <ChannelDefaults key={JSON.stringify([info.microscopy.picture, p.channels])}
                      picture={p} channels={info.microscopy.channels} change={change}/>
                  )}
                  {!p.url && !p.registration && <Range tiled={info?.kind === "tiled"} picture={p} change={change} />}
                  {(regions.length > 0 || p.region) && (
                    <label class="bld-field">
                      <span class="bld-field-label">ROI</span>
                      <select
                        value={p.region ?? ""}
                        onChange={(e) => {
                          const next = { ...p };
                          if (e.currentTarget.value) next.region = e.currentTarget.value;
                          else delete next.region;
                          change(next);
                        }}
                      >
                        <option value="">All regions</option>
                        {p.region && !regions.includes(p.region) && <option>{p.region}</option>}
                        {regions.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div class="bld-add-buttons">
                    {!p.url && <button type="button" onClick={() => pick(section, p.label)}>
                      Replace
                    </button>}
                    {p.file && names.length > 1 && (
                      <button
                        type="button"
                        disabled={conflict}
                        onClick={() => {
                          if (
                            images.some((q) => q.section !== section && q.label === p.label) &&
                            !window.confirm("Replace files with this name in other sections? Their ranges and alignments will stay.")
                          )
                            return;
                          save(shareFile(images, p, names));
                        }}
                      >
                        Apply to all sections
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Remove “${p.label}” from ${section}? The original file will stay on disk.`)) save(images.filter((q) => q !== p));
                      }}
                    >
                      Remove
                    </button>
                  </div>
                  {conflict && <span>Choose a different name to avoid replacing a source picture.</span>}
                </div>
              );
            })}
            <ImageSource key={"source-" + own.length} taken={labels}
              hosts={model.state.value?.recipe.output.remote_image_hosts ?? []}
              setHosts={hosts => model.edit(editOutput("remote_image_hosts", hosts.length ? hosts : null))}
              folder={label => model.action("pick_picture", { dataset: id, section, label, folder: true })}
              remote={(label, url) => save([...images, { section, label, url }])}/>
            <Name key={own.length} initial="" taken={labels} action="Add PNG, JPEG or TIFF" submit={(label) => pick(section, label)} />
          </fieldset>
        );
      })}
    </details>
    </>
  );
}
