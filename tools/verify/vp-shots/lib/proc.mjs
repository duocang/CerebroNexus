// R servers for the shots: one per (side, data set), started on a free port, stopped with their whole process tree
// (Rscript.exe starts the R process as a child, so a plain kill would leave it behind).
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";

const here = path.resolve(import.meta.dirname, "..");

export const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });

/** Stops a process and its children; only ever called with a pid this tool started. */
export function killTree(pid) {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  else {
    try {
      process.kill(pid);
    } catch {
      /* gone already */
    }
  }
}

async function run(args, cwd, name, timeoutMs) {
  const port = await freePort();
  if (process.env.VP_DEBUG) console.log("Rscript", JSON.stringify(args(port)), cwd);
  const proc = spawn("Rscript", args(port), { cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  let exited = false;
  proc.on("exit", (code, sig) => {
    exited = true;
    log += `\n[exit ${code} ${sig}]`;
  });
  proc.on("error", (e) => (log += `\n[spawn error ${e.message}]`));
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      killTree(proc.pid);
      reject(new Error(`the ${name} server did not start in ${timeoutMs / 1000} s:\n${log}`));
    }, timeoutMs);
    const look = setInterval(() => {
      if (/Listening on/.test(log)) {
        clearInterval(look);
        clearTimeout(t);
        resolve();
      } else if (exited) {
        clearInterval(look);
        clearTimeout(t);
        reject(new Error(`the ${name} server stopped:\n${log}`));
      }
    }, 100);
  });
  return {
    url: `http://127.0.0.1:${port}/`,
    pid: proc.pid,
    log: () => log,
    stop: () => killTree(proc.pid),
  };
}

/** The old Viewer on one CRB file; `label` is the name the Viewer shows for the data set. */
export function startOld({ checkout, crb, label, workDir, timeoutMs = 300_000 }) {
  mkdirSync(workDir, { recursive: true });
  return run((port) => [path.join(here, "serve-old.R"), checkout, String(port), crb, label], workDir, "old", timeoutMs);
}

/** The new Viewer of `checkout` on one CNX folder, served as the data set `main`. */
export function startNew({ checkout, cnx, label, workDir, timeoutMs = 300_000 }) {
  mkdirSync(workDir, { recursive: true });
  const fingerprint = `cnx1-${createHash("md5").update(readFileSync(path.join(cnx, "manifest.json"))).digest("hex")}`;
  const config = {
    config: 1,
    package_version: "9.0.0",
    cnx_version: 1,
    name: "vp-shots",
    datasets: [{ id: "main", name: label, path: cnx, fingerprint }],
    initial_dataset: "main",
    initial_page: "data_info",
    welcome: process.env.VP_WELCOME || null,
    host: "127.0.0.1",
    port: null,
    upload_ui: false,
    max_upload_mb: null,
    login: false,
  };
  const file = path.join(workDir, "config.json");
  writeFileSync(file, JSON.stringify(config));
  return run((port) => [path.join(here, "serve-new.R"), checkout, file, String(port)], workDir, "new", timeoutMs);
}
