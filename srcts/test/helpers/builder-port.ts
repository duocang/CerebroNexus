// A fake Shiny for the tests of the Builder's page: what the page sends is
// kept, what R would send is pushed by the test.
import type { BldDataset, BldIssue, BldMeta, BldPreview, ShinyPort } from "@cnx/bridge";

/** A data set as the tests write it: the preview is left out unless it matters. */
export type DatasetRow = Omit<BldDataset, "preview" | "preview_error" | "values" | "columns" | "reductions" | "assays" | "detected" | "meta" | "pictures" | "content" | "attached" | "files"> & { content?: BldDataset["content"]; attached?: BldDataset["attached"]; files?: BldDataset["files"]; preview?: BldPreview | null; meta?: BldMeta | null; preview_error?: string | null; values?: BldDataset["values"]; columns?: BldDataset["columns"]; reductions?: BldDataset["reductions"]; assays?: BldDataset["assays"]; detected?: BldDataset["detected"]; pictures?: BldDataset["pictures"] };

export class FakeBuilderPort implements ShinyPort {
  handlers = new Map<string, (p: unknown) => void>();
  sent: Array<{ name: string; body: Record<string, unknown> }> = [];
  up = false;
  private readonly onUp: Array<() => void> = [];
  private readonly onDown: Array<() => void> = [];

  onMessage(name: string, h: (p: unknown) => void): void {
    this.handlers.set(name, h);
  }
  send(name: string, value: unknown): void {
    this.sent.push({ name, body: JSON.parse(value as string) as Record<string, unknown> });
  }
  onConnect(cb: () => void): void {
    this.onUp.push(cb);
  }
  onDisconnect(cb: () => void): void {
    this.onDown.push(cb);
  }
  connected(): boolean {
    return this.up;
  }
  connect(): void {
    this.up = true;
    for (const f of this.onUp) f();
  }
  disconnect(): void {
    this.up = false;
    for (const f of this.onDown) f();
  }
  /** R sends a message. */
  receive(name: string, payload: unknown): void {
    const h = this.handlers.get(name);
    if (h === undefined) throw new Error(`nothing listens to ${name}`);
    h(payload);
  }
  /** What the page sent, of one kind. */
  of(name: string): Array<Record<string, unknown>> {
    return this.sent.filter((m) => m.name === name).map((m) => m.body);
  }
}

/** `extra` is what the recipe holds of a data set besides its source, by id: the assay and layer, the species, the projections. */
export function recipeJson(names: string[] = ["PBMC", "Brain"], output: Record<string, unknown> = {}, extra: Record<string, Record<string, unknown>> = {}): string {
  return JSON.stringify({
    recipe: 1,
    name: "test",
    datasets: names.map((name, i) => ({
      id: `d${String(i + 1).padStart(2, "0")}`,
      name,
      source: { kind: "file", path: `/data/${name}.rds`, format: "seurat_rds", identity: { bytes: 12, mtime: "2026-01-01T00:00:00Z", file_id: null } },
      ...extra[`d${String(i + 1).padStart(2, "0")}`],
    })),
    output,
  });
}

/** A `bld_state` payload as R sends it. */
export function statePayload(over: Partial<{ version: number; names: string[]; datasets: DatasetRow[]; issues: BldIssue[]; enabled: boolean; blocking: number; warnings: number; running: boolean; reply: unknown; output: Record<string, unknown>; recipe: Record<string, Record<string, unknown>>; upload: { url: string; max_bytes: number | null }; accounts: string[]; result: unknown; project: unknown; examples: unknown[]; demo: unknown; download: unknown }> = {}): Record<string, unknown> {
  const names = over.names ?? ["PBMC", "Brain"];
  const issues = over.issues ?? [];
  const blocking = over.blocking ?? issues.filter((i) => i.level === "blocking").length;
  const payload: Record<string, unknown> = {
    version: over.version ?? 0,
    recipe: recipeJson(names, over.output ?? {}, over.recipe ?? {}),
    issues,
    datasets: (over.datasets ?? names.map((name, i) => ({ id: `d${String(i + 1).padStart(2, "0")}`, name, status: "ready" as const, detail: null, preview: null }))).map((row) => ({ values: "ready", pictures: [], content: null, attached: null, files: [], ...row })),
    build: { enabled: over.enabled ?? blocking === 0, blocking, warnings: over.warnings ?? 0, running: over.running ?? false, phase: over.running ? "running" : "idle", error: null, accounts: over.accounts ?? [], result: over.result == null ? null : { app_error: null, notes: [], files: [], ...(over.result as Record<string, unknown>) } },
    examples: over.examples ?? [],
    demo: over.demo ?? null,
  };
  if (over.download !== undefined) payload.download = over.download;
  if (over.reply !== undefined) payload.reply = over.reply;
  if (over.upload !== undefined) payload.upload = over.upload;
  if (over.project !== undefined) payload.project = over.project;
  return payload;
}

/** The result of a build as R sends it: what the tests do not set is what a plain build has. */
export const resultOf = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ path: "D:/out/x", kind: "app", datasets: 1, url: null, app_error: null, notes: [], files: [], ...over });

export const issue = (over: Partial<BldIssue> = {}): BldIssue => ({
  code: "BI-S02",
  level: "blocking",
  dataset: "d01",
  field: "source",
  message: "the file does not exist",
  fact: "missing",
  acknowledged: false,
  ...over,
});
