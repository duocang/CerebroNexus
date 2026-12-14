// What a finished build offers (spec 6.11; `features/builder-output.md` BOU-601
// to BOU-605): open the app, show its folder, copy its path, look at and copy
// the report, and the details of the build. A demonstration has no folder and
// no app to open: the result is downloaded as a zip file. Everything shown is
// what R said about the build; the buttons ask.
import type { VNode } from "preact";
import type { BldBuild, BldDownload, BldResult } from "@cnx/bridge";

export interface ResultCardProps {
  build: BldBuild;
  /** `true` in a public demonstration. */
  demo: boolean;
  download: BldDownload | null;
  /** What the last copy came to, in words. */
  copied: string | null;
  /** The text of the report, while it is shown. */
  report: string | null;
  onReveal(): void;
  onCopyPath(path: string): void;
  onCopyReport(): void;
  onViewReport(): void;
}

/** The app: a link once it answers, else what it is doing. */
function AppLink({ result }: { result: BldResult }): VNode {
  if (result.url !== null) {
    return (
      <>
        <a data-action="open-app" href={result.url} target="_blank" rel="noopener">
          Open App
        </a>{" "}
        <span class="bld-hint" data-field="result.url">
          {result.url}
        </span>
      </>
    );
  }
  if (result.app_error !== null) {
    return (
      <span role="alert" data-state="app-failed" data-field="result.app_error">
        The app could not be started: {result.app_error}
      </span>
    );
  }
  return <span data-state="starting">Starting the app</span>;
}

/** What the report says of the build besides the data sets: the warnings and the files of the output. */
function Details({ result }: { result: BldResult }): VNode | null {
  if (result.notes.length === 0 && result.files.length === 0) return null;
  return (
    <details class="bld-result-details" data-field="result.details" open={result.notes.some((n) => !n.acknowledged)}>
      <summary>Build details</summary>
      {result.notes.length > 0 && (
        <ul data-field="result.notes" aria-label="Warnings">
          {result.notes.map((n, i) => (
            <li key={`${n.code}-${i}`} data-acknowledged={String(n.acknowledged)}>
              {n.message}
              {n.acknowledged ? " (acknowledged)" : ""}
            </li>
          ))}
        </ul>
      )}
      {result.files.length > 0 && (
        <ul data-field="result.files" aria-label="Files of the output">
          {result.files.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
    </details>
  );
}

export function ResultCard({ build, demo, download, copied, report, onReveal, onCopyPath, onCopyReport, onViewReport }: ResultCardProps): VNode | null {
  const r = build.result;
  if (build.phase !== "done" || r === null) return null;
  return (
    <section class="bld-result" aria-label="Result">
      <h3>Built</h3>
      <p class="bld-path" data-field="result.path">
        {r.path}
      </p>
      <p class="bld-result-actions">
        {demo ? (
          download !== null && (
            <a data-action="download" href={download.url} download={download.name}>
              {r.kind === "app" ? "Download App (.zip)" : "Download datasets (.zip)"}
            </a>
          )
        ) : (
          <>
            {r.kind === "app" && <AppLink result={r} />}
            <button type="button" data-action="reveal" onClick={onReveal}>
              Show folder
            </button>
            <button type="button" data-action="copy-path" onClick={() => onCopyPath(r.path)}>
              Copy path
            </button>
          </>
        )}
        <button type="button" data-action="view-report" aria-pressed={report !== null} onClick={onViewReport}>
          {report === null ? "View report" : "Hide report"}
        </button>
        <button type="button" data-action="copy-report" onClick={onCopyReport}>
          Copy report
        </button>
      </p>
      {demo && <p class="bld-hint">The download is kept until you close this page.</p>}
      <p class="bld-hint" role="status" data-field="result.copied">
        {copied ?? ""}
      </p>
      {report !== null && (
        <pre class="bld-report" data-field="result.report" tabIndex={0} aria-label="Report of the build">
          {report}
        </pre>
      )}
      <Details result={r} />
    </section>
  );
}
