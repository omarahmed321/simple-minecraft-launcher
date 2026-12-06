// the launcher reopens itself after a game or back, this keeps that working on every system
import { spawnSync } from "node:child_process";

process.title = "simple-launcher";

// the child closes with this to ask the parent for a fresh child
const RESTART_EXIT_CODE = 2;

// linux and mac can swap the launcher with a fresh copy so no manager is needed
const canSwap =
  process.platform !== "win32" && typeof process.execve === "function";
// true when the launcher opens again after a game or back
const isRestart = process.env.LAUNCHER_CHILD === "restart";

// on windows the first copy only keeps running the real launcher again every time it closes with code 2
if (!canSwap && !process.env.LAUNCHER_CHILD) {
  let launcher;
  do {
    launcher = spawnSync(process.execPath, process.argv.slice(1), {
      // the child uses this same window instead of a hidden one
      stdio: "inherit",
      env: { ...process.env, LAUNCHER_CHILD: launcher ? "restart" : "first" },
    });
  } while (launcher.status === RESTART_EXIT_CODE);
  process.exit(launcher.status ?? 0);
}

// swaps this process with a fresh launcher or asks the manager on windows to open one
function restartLauncher() {
  if (canSwap) {
    process.execve(
      process.execPath,
      [process.execPath, ...process.argv.slice(1)],
      { ...process.env, LAUNCHER_CHILD: "restart" },
    );
  }
  process.exit(RESTART_EXIT_CODE);
}

export {
  RESTART_EXIT_CODE,
  canSwap,
  isRestart,
  restartLauncher,
};
