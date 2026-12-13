// The output bar (spec 6.11): where the result goes and what it will contain.
// The options are in the recipe from the start and can be changed at any time;
// the summary under them is read off the recipe and is not a stage to enter.
// What a finished build made, and the way into it, are at the bottom.
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { BldBuild, BldDataset, BldIssue } from "@cnx/bridge";
import { CheckField, ChoiceField, NumberField, TextField } from "./fields";
import { IssueList } from "./issuelist";
import type { OutputView, Recipe } from "./recipe";
import { INITIAL_PAGES, outputOf } from "./recipe";

export interface OutputBarProps {
  recipe: Recipe;
  datasets: readonly BldDataset[];
  build: BldBuild;
  issues: readonly BldIssue[];
  refusals: number;
  connected: boolean;
  onSet(key: string, value: unknown): void;
  onPickFolder(): void;
  onAddAccount(username: string, password: string): void;
  onRemoveAccount(username: string): void;
  onReveal(): void;
  onCopyReport(): void;
  /** What the last copy of the report came to, in words. */
  copied: string | null;
}

/** What the app listens on when the recipe says nothing (the app's own default). */
const DEFAULT_HOST = "127.0.0.1";
/** The box takes any whole number from 1; this is only the bound the browser's number box shows. */
const MAX_UPLOAD_MB = 1048576;

const KINDS = [
  { value: "app", label: "App" },
  { value: "datasets", label: "Data sets only" },
];

const pageLabel = (page: string): string => page.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** What will be built, in a sentence or two: read off the recipe, nothing to enter. */
export function summaryOf(out: OutputView, accounts: number, datasets: readonly BldDataset[]): string[] {
  const n = out.datasets === 1 ? "1 data set" : `${out.datasets} data sets`;
  const lines = [out.kind === "app" ? `${n} will be built into an app.` : `${n} will be built, without an app.`];
  if (out.kind === "app") {
    const first = datasets.find((d) => d.id === (out.initialDataset ?? datasets[0]?.id));
    if (first !== undefined) lines.push(`It opens on ${first.name}, ${pageLabel(out.initialPage ?? "projection").toLowerCase()} page.`);
    lines.push(out.login ? `Login is required (${accounts === 1 ? "1 account" : `${accounts} accounts`}).` : "Anyone who can reach the app can open it.");
  }
  return lines;
}

function Accounts({ build, connected, onAdd, onRemove }: { build: BldBuild; connected: boolean; onAdd(u: string, p: string): void; onRemove(u: string): void }): VNode {
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const add = (): void => {
    if (user.trim() === "" || password === "") return;
    onAdd(user.trim(), password);
    setUser("");
    setPassword("");
  };
  return (
    <fieldset class="bld-accounts" data-field="output.accounts">
      <legend>Accounts</legend>
      <ul>
        {build.accounts.map((a) => (
          <li key={a} data-account={a}>
            <span>{a}</span>
            <button type="button" disabled={!connected} onClick={() => onRemove(a)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <label class="bld-field">
        <span class="bld-field-label">User name</span>
        <input type="text" data-field="account.user" autocomplete="off" value={user} disabled={!connected} onInput={(e) => setUser((e.currentTarget as HTMLInputElement).value)} />
      </label>
      <label class="bld-field">
        <span class="bld-field-label">Password</span>
        <input
          type="password"
          data-field="account.password"
          autocomplete="new-password"
          value={password}
          disabled={!connected}
          onInput={(e) => setPassword((e.currentTarget as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
        />
      </label>
      <button type="button" data-action="add-account" disabled={!connected || user.trim() === "" || password === ""} onClick={add}>
        Add account
      </button>
      <small class="bld-hint">Kept in memory while this Builder runs, and written only into the app's login database.</small>
    </fieldset>
  );
}

function Result({ build, copied, onReveal, onCopyReport }: { build: BldBuild; copied: string | null; onReveal(): void; onCopyReport(): void }): VNode | null {
  const r = build.result;
  if (build.phase !== "done" || r === null) return null;
  return (
    <section class="bld-result" aria-label="Result">
      <h3>Built</h3>
      <p class="bld-path" data-field="result.path">
        {r.path}
      </p>
      <p class="bld-result-actions">
        {r.kind === "app" &&
          (r.url === null ? (
            <span data-state="starting">Starting the app</span>
          ) : (
            <a data-action="open-app" href={r.url} target="_blank" rel="noopener">
              Open App
            </a>
          ))}
        <button type="button" data-action="reveal" onClick={onReveal}>
          Show folder
        </button>
        <button type="button" data-action="copy-path" onClick={() => void navigator.clipboard?.writeText(r.path)}>
          Copy path
        </button>
        <button type="button" data-action="copy-report" onClick={onCopyReport}>
          Copy report
        </button>
      </p>
      <p class="bld-hint" role="status" data-field="result.copied">
        {copied ?? ""}
      </p>
    </section>
  );
}

export function OutputBar({ recipe, datasets, build, issues, refusals, connected, copied, onSet, onPickFolder, onAddAccount, onRemoveAccount, onReveal, onCopyReport }: OutputBarProps): VNode {
  const out = outputOf(recipe);
  const app = out.kind === "app";
  const choices = [{ value: "", label: "The first one" }, ...datasets.map((d) => ({ value: d.id, label: d.name }))];
  const pages = [{ value: "", label: "Projection" }, ...INITIAL_PAGES.filter((p) => p !== "projection").map((p) => ({ value: p, label: pageLabel(p) }))];
  const orNone = (v: string): string | null => (v === "" ? null : v);
  return (
    <aside class="bld-outputbar" aria-label="Output">
      <h2>Output</h2>
      <TextField field="output.name" label="Name" value={out.name ?? ""} refusals={refusals} disabled={!connected} onCommit={(v) => onSet("name", v === "" ? null : v)} />
      <ChoiceField field="output.kind" label="Kind" value={out.kind} options={KINDS} disabled={!connected} onCommit={(v) => onSet("kind", v)} />
      <p class="bld-output-dir" data-field="output.dir">
        <span class="bld-field-label">Folder</span>
        <span>{out.dir ?? "Chosen when you build"}</span>
        <button type="button" data-action="pick-folder" disabled={!connected} onClick={onPickFolder}>
          Choose folder
        </button>
      </p>
      {app && (
        <>
          <ChoiceField field="output.initial_dataset" label="Opens on data set" value={out.initialDataset ?? ""} options={choices} disabled={!connected} onCommit={(v) => onSet("initial_dataset", orNone(v))} />
          <ChoiceField field="output.initial_page" label="Opens on page" value={out.initialPage ?? ""} options={pages} disabled={!connected} onCommit={(v) => onSet("initial_page", orNone(v))} />
          <TextField field="output.welcome" label="Welcome text" value={out.welcome} refusals={refusals} disabled={!connected} onCommit={(v) => onSet("welcome", orNone(v))} />
          <CheckField field="output.upload_ui" label="Visitors can upload data" checked={out.uploadUi} disabled={!connected} onCommit={(v) => onSet("upload_ui", v)} />
          {out.uploadUi && (
            <NumberField field="output.max_upload_mb" label="Largest upload (MB)" value={out.maxUploadMb} min={1} max={MAX_UPLOAD_MB} refusals={refusals} disabled={!connected} onCommit={(v) => onSet("max_upload_mb", v)} />
          )}
          <CheckField field="output.login" label="Ask for a login" checked={out.login} disabled={!connected} onCommit={(v) => onSet("login", v)} />
          {out.login && (
            <>
              <NumberField field="output.login_timeout_minutes" label="Log out after (minutes)" value={out.loginTimeout} min={1} max={1440} refusals={refusals} disabled={!connected} onCommit={(v) => onSet("login_timeout_minutes", v)} />
              <Accounts build={build} connected={connected} onAdd={onAddAccount} onRemove={onRemoveAccount} />
            </>
          )}
          <details class="bld-connection-settings" data-field="output.connection">
            <summary>Connection settings</summary>
            <TextField field="output.host" label="Host" value={out.host ?? ""} placeholder={DEFAULT_HOST} refusals={refusals} disabled={!connected} onCommit={(v) => onSet("host", v.trim() === "" ? null : v.trim())} />
            <NumberField field="output.port" label="Port" value={out.port} min={1} max={65535} placeholder="Any free port" refusals={refusals} disabled={!connected} onCommit={(v) => onSet("port", v)} />
          </details>
        </>
      )}
      <div class="bld-output-summary" data-field="datasets" aria-label="Summary">
        {summaryOf(out, build.accounts.length, datasets).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <Result build={build} copied={copied} onReveal={onReveal} onCopyReport={onCopyReport} />
      <IssueList id="bld-issues-output" title="To look at" issues={issues} />
    </aside>
  );
}
