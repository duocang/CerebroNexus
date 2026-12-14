// Side-by-side pictures of the old and the new Viewer: the same data, the same viewport, the same state of the same
// page, one picture from each and the two next to each other. Usage and the state list: docs/rebuild/vp-shots.md.
//
//   node tools/verify/vp-shots/shots.mjs --pages projection --states empty,selection --side both --out <folder>
//   node tools/verify/vp-shots/shots.mjs --side old --baseline                  (the old Viewer's baseline set)
//   node tools/verify/vp-shots/shots.mjs --side new --use-baseline --out <f>    (new pictures, old ones from the baseline set)
//   node tools/verify/vp-shots/shots.mjs --list                                  (the matrix: page, state, data set, viewports)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, appendFileSync, rmSync } from "node:fs";
import path from "node:path";
import { launchBrowser, ROOT, takeShot } from "./lib/browser.mjs";
import { NotOffered } from "./lib/notoffered.mjs";
import { composeSideBySide, diffPngs } from "./lib/compose.mjs";
import { labelOf, newCnx, oldCrb } from "./lib/datasets.mjs";
import { startNew, startOld } from "./lib/proc.mjs";
import { loadPages } from "./states/index.mjs";

const CATCH = "C:/Users/wangx/Projects/catch/rebuild/vp";
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0 || argv[i + 1] === undefined || argv[i + 1].startsWith("--")) return fallback;
  return argv[i + 1];
};
const list = (name) => (opt(name, "") === "" ? [] : opt(name, "").split(",").filter(Boolean));

const roots = {
  data: path.resolve(opt("data", "C:/Users/wangx/Projects/data/large-examples")),
  oldCheckout: path.resolve(opt("old-checkout", "C:/Users/wangx/Projects/worktrees/CerebroNexus/base-cc06cf5e8")),
  newCheckout: path.resolve(opt("checkout", ROOT)),
  work: path.resolve(opt("work", `${CATCH}/work`)),
};
const baselineDir = path.resolve(opt("baseline-dir", `${CATCH}/old`));
const out = path.resolve(opt("out", `${CATCH}/out`));
const side = opt("side", "both"); // old | new | both
const baselineMode = flag("baseline"); // old pictures go to the baseline folder, without a suffix
const useBaseline = flag("use-baseline"); // old pictures are read from the baseline folder
const twice = flag("twice"); // take each picture twice and report what differs (the unstable elements)

const pages = await loadPages();
const wantPages = list("pages");
const wantStates = list("states");
const wantViewports = list("viewports");
const parseVp = (s) => {
  const m = /^(\d+)x(\d+)$/.exec(s);
  if (m === null) throw new Error(`bad viewport ${s}`);
  return { w: Number(m[1]), h: Number(m[2]) };
};

// ---- the matrix of shots ----
const shots = [];
for (const p of pages) {
  if (wantPages.length > 0 && !wantPages.includes(p.page)) continue;
  for (const [name, st] of Object.entries(p.states)) {
    if (wantStates.length > 0 && !wantStates.includes(name)) continue;
    for (const vp of st.viewports ?? ["1440x900"]) {
      if (wantViewports.length > 0 && !wantViewports.includes(vp)) continue;
      const dark = st.dark === true;
      shots.push({ page: p.page, state: name, st, vp, dataset: st.dataset ?? p.dataset, dark, id: `${p.page}/${name}-${vp}` });
    }
  }
}

if (flag("list")) {
  for (const s of shots) console.log([s.id, s.dataset, s.dark ? "dark (new only)" : "", s.st.desc ?? ""].join("\t"));
  console.log(`${shots.length} shots`);
  process.exit(0);
}
if (side === "old") {
  for (let i = shots.length - 1; i >= 0; i--) if (shots[i].dark) shots.splice(i, 1);
}
if (shots.length === 0) throw new Error("no shot matches");

const gitHead = (dir) => spawnSync("git", ["-C", dir, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout.trim() || "unknown";
const captions = { old: `OLD ${gitHead(roots.oldCheckout)} (baseline)`, new: `NEW ${gitHead(roots.newCheckout)}` };

const fileFor = (s, kind) => {
  const stem = `${s.state}-${s.vp}`;
  if (kind === "baseline") return path.join(baselineDir, s.page, `${stem}.png`);
  return path.join(out, s.page, `${stem}.${kind}.png`);
};
const write = (file, buf) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, buf);
};

const needOldServer = (side === "old" || side === "both") && !useBaseline;
const needNewServer = side === "new" || side === "both";
const wantOld = side === "old" || side === "both" || useBaseline;
const wantNew = side === "new" || side === "both";

mkdirSync(out, { recursive: true });
const indexFile = path.join(out, "index.tsv");
if (!existsSync(indexFile)) writeFileSync(indexFile, "shot\tdataset\tresult\tnotes\n");
const record = (s, result, notes) => appendFileSync(indexFile, `${s.id}\t${s.dataset}\t${result}\t${notes.join(" | ").replace(/\s+/g, " ").slice(0, 600)}\n`);

const browser = await launchBrowser();
const failures = [];
const byDataset = new Map();
for (const s of shots) byDataset.set(s.dataset, [...(byDataset.get(s.dataset) ?? []), s]);

/** One picture, tried twice (a first try can lose to a slow start). */
async function take(server, which, s) {
  const theme = s.dark && which === "new" ? "dark" : "light";
  const vp = parseVp(s.vp);
  let last;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await takeShot(browser, { side: which, server, dataset: s.dataset, pageId: s.page, vp, theme, state: s.st });
    } catch (e) {
      if (e instanceof NotOffered) throw e;
      last = e;
      console.log(`  ${which} ${s.id}: attempt ${attempt} failed: ${String(e.message).split("\n")[0]}`);
    }
  }
  throw last;
}

try {
  const selected = list("datasets");
  for (const [dataset, group] of byDataset) {
    if (selected.length > 0 && !selected.includes(dataset)) continue;
    console.log(`== ${dataset}: ${group.length} shots`);
    mkdirSync(roots.work, { recursive: true });
    const work = mkdtempSync(path.join(roots.work, "run-"));
    let oldServer = null;
    let newServer = null;
    try {
      const startNeeded = async () => {
        if (needOldServer && group.some((s) => !s.dark)) {
          const crb = oldCrb(dataset, roots);
          if (!existsSync(crb)) throw new Error(`no old CRB for ${dataset}: ${crb}`);
          oldServer = await startOld({ checkout: roots.oldCheckout, crb, label: labelOf(dataset), workDir: path.join(work, "old") });
          console.log(`  old Viewer at ${oldServer.url}`);
        }
        if (needNewServer) {
          const cnx = newCnx(dataset, roots);
          if (!existsSync(cnx)) throw new Error(`no CNX for ${dataset}: ${cnx}`);
          newServer = await startNew({ checkout: roots.newCheckout, cnx, label: labelOf(dataset), workDir: path.join(work, "new") });
          console.log(`  new Viewer at ${newServer.url}`);
        }
      };
      await startNeeded();
      for (const s of group) {
        const notes = [];
        try {
          let oldPng = null;
          let newPng = null;
          if (wantOld && !s.dark) {
            if (useBaseline) {
              const f = fileFor(s, "baseline");
              if (!existsSync(f)) notes.push(`no baseline picture ${f}`);
              else oldPng = readFileSync(f);
            } else {
              try {
                const r = await take(oldServer, "old", s);
                oldPng = r.png;
                notes.push(...r.notes.map((n) => `old ${n}`));
                if (twice) {
                  const r2 = await take(oldServer, "old", s);
                  const d = await diffPngs(browser, r.png, r2.png);
                  console.log(
                    `  ${s.id} old twice: ${(d.different * 100).toFixed(3)} % differ${
                      d.cells.length > 0
                        ? `, cells ${d.cells
                            .slice(0, 12)
                            .map((c) => c.at)
                            .join(" ")}`
                        : ""
                    }`,
                  );
                  notes.push(`twice: ${(d.different * 100).toFixed(3)} % differ at ${d.cells.map((c) => c.at).join(" ")}`);
                }
                write(baselineMode ? fileFor(s, "baseline") : fileFor(s, "old"), oldPng);
              } catch (e) {
                if (!(e instanceof NotOffered)) throw e;
                notes.push(`old not offered: ${e.message}`);
              }
            }
          }
          if (wantNew) {
            try {
              const r = await take(newServer, "new", s);
              newPng = r.png;
              notes.push(...r.notes.map((n) => `new ${n}`));
              if (twice) {
                const r2 = await take(newServer, "new", s);
                const d = await diffPngs(browser, r.png, r2.png);
                console.log(
                  `  ${s.id} new twice: ${(d.different * 100).toFixed(3)} % differ${
                    d.cells.length > 0
                      ? `, cells ${d.cells
                          .slice(0, 12)
                          .map((c) => c.at)
                          .join(" ")}`
                      : ""
                  }`,
                );
                notes.push(`twice: ${(d.different * 100).toFixed(3)} % differ at ${d.cells.map((c) => c.at).join(" ")}`);
              }
              write(fileFor(s, "new"), newPng);
            } catch (e) {
              if (!(e instanceof NotOffered)) throw e;
              notes.push(`new not offered: ${e.message}`);
            }
          }
          if (oldPng !== null && newPng !== null) write(fileFor(s, "side"), await composeSideBySide(browser, oldPng, newPng, { oldCaption: `${captions.old}  ${s.id}`, newCaption: `${captions.new}  ${s.id}` }));
          record(s, "ok", notes);
          console.log(`  ok ${s.id}${notes.length > 0 ? `  (${notes.length} notes)` : ""}`);
        } catch (e) {
          failures.push(s.id);
          record(s, "FAILED", [String(e.message).split("\n")[0]]);
          console.log(`  FAILED ${s.id}: ${String(e.message).split("\n")[0]}`);
        }
      }
    } catch (e) {
      for (const s of group) {
        failures.push(s.id);
        record(s, "FAILED", [`server: ${e.message}`]);
      }
      console.log(`  FAILED ${dataset}: ${e.message.slice(0, 1500)}`);
    } finally {
      oldServer?.stop();
      newServer?.stop();
      try {
        if (path.dirname(work) !== roots.work) throw new Error("Unexpected screenshot work directory");
        rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
      } catch (error) {
        if (error.code !== "EBUSY") throw error;
        console.warn("Temporary screenshot directory still in use, retained:", work);
      }
    }
  }
} finally {
  await browser.close();
}
console.log(failures.length === 0 ? `all ${shots.length} shots done` : `${failures.length} of ${shots.length} failed: ${failures.join(", ")}`);
process.exit(failures.length === 0 ? 0 : 1);
