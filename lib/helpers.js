// going back to the menu, exiting, and reading or writing json
import * as p from "@clack/prompts";
import { writeFile, readFile, rm } from "node:fs/promises";
import { VERIFIED_PATH } from "./constants.js";
import { restartLauncher } from "./restart.js";

// waits so the person can read the error before going back
async function waitForEnter() {
  const answer = await p.text({
    message: "Press Enter to go back to the menu",
  });
  exitIfCancelled(answer);
}

async function backToMenu(message) {
  p.cancel(message);
  await waitForEnter();
  restartLauncher();
}

// ctrl+c at any question closes the launcher
function exitIfCancelled(answer) {
  if (!p.isCancel(answer)) return;
  p.cancel("Cancelled");
  process.exit(0);
}

// shows the same menu again and again until it returns false
async function repeatUntilBack(menu) {
  while (await menu()) {}
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function writeJson(filePath, data) {
  await writeFile(filePath, JSON.stringify(data, null, 2));
}

async function deleteFolder(folderPath) {
  await rm(folderPath, { recursive: true, force: true });
}

// another launcher may have saved files it checked so its keys stay and ours win
// forget is for keys a crash wants checked again so the merge cant bring them back
async function saveVerified(forget = []) {
  let saved = {};
  try {
    saved = await readJson(VERIFIED_PATH);
  } catch {
    // no file yet or a broken one so there is nothing to keep
  }
  const merged = { ...saved, ...state.verified };
  for (const key of forget) delete merged[key];
  await writeJson(VERIFIED_PATH, merged);
}

export {
  backToMenu,
  deleteFolder,
  exitIfCancelled,
  readJson,
  repeatUntilBack,
  saveVerified,
  waitForEnter,
  writeJson,
};
