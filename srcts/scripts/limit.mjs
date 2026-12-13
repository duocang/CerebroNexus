// Runs a command with a total time limit and kills its whole process tree when the limit is over,
// or when this process is told to stop. A test that loops without end holds a core for hours when
// nothing does this (the runner's own per-test timeout cannot break into a loop that never yields).
//
// usage: node scripts/limit.mjs <seconds> <command> [arguments...]
import { spawn, spawnSync } from "node:child_process";
import { clearTimeout, setTimeout } from "node:timers";

const [seconds, command, ...args] = process.argv.slice(2);
const limit = Number(seconds);
if (!Number.isFinite(limit) || limit <= 0 || command === undefined) {
  console.error("usage: node scripts/limit.mjs <seconds> <command> [arguments...]");
  process.exit(2);
}

const windows = process.platform === "win32";
const child = spawn(command, args, { stdio: "inherit", shell: windows, detached: !windows });

let over = false;

function killTree() {
  if (child.pid === undefined) return;
  if (windows) {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // the tree is already gone
    }
  }
}

const timer = setTimeout(() => {
  over = true;
  console.error(`limit: "${[command, ...args].join(" ")}" is still running after ${limit} s; stopping it and everything it started`);
  killTree();
}, limit * 1000);

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    killTree();
    process.exit(130);
  });
}

child.on("exit", (code, signal) => {
  clearTimeout(timer);
  // whatever the command left behind goes with it
  killTree();
  if (over) process.exit(124);
  process.exit(code ?? (signal === null ? 1 : 128));
});
