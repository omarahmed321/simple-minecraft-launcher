import AdmZip from "adm-zip";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, createReadStream } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { format } from "node:util";
import * as p from "@clack/prompts";
// imported instead of read from disk so the exe carries its own version inside it
import localPackage from "./package.json" with { type: "json" };
import {
  writeFile,
  mkdir,
  readFile,
  readdir,
  copyFile,
  stat,
  chmod,
  rm,
  rename,
} from "node:fs/promises";

// node and bun run the js file by name, anything else running this code is the compiled exe
const runtimeName = path.basename(process.execPath).toLowerCase();
const isExe = !["node", "node.exe", "bun", "bun.exe"].includes(runtimeName);

// ============================================================================
// windows terminal profile
// ============================================================================
// the exe opens in a plain black window when it is double clicked, so it writes the same
// see through profile install.bat writes for run.bat and opens itself again inside it
const PROFILE_NAME = "Simple Launcher";
// added to the command inside the profile so the copy there knows it is already inside
const IN_PROFILE_FLAG = "--in-profile";
// kitty's default colors so windows looks like the launcher on linux
const PROFILE_COLORS = {
  background: "#000000",
  foreground: "#DDDDDD",
  cursorColor: "#CCCCCC",
  selectionBackground: "#FFFACD",
  black: "#000000",
  red: "#CC0403",
  green: "#19CB00",
  yellow: "#CECB00",
  blue: "#0D73CC",
  purple: "#CB1ED1",
  cyan: "#0DCDCD",
  white: "#DDDDDD",
  brightBlack: "#767676",
  brightRed: "#F2201F",
  brightGreen: "#23FD00",
  brightYellow: "#FFFD00",
  brightBlue: "#1A8FFF",
  brightPurple: "#FD28FF",
  brightCyan: "#14FFFF",
  brightWhite: "#FFFFFF",
};

// double clicking the exe always flashes a cmd window first because windows opens one for every
// console program before any code runs, these shortcuts open windows terminal with the profile
// directly so the flash only happens the very first time the exe is opened
function createShortcuts(wtPath) {
  const script = `
    $shell = New-Object -ComObject WScript.Shell
    $folders = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))
    foreach ($folder in $folders) {
      $link = $shell.CreateShortcut((Join-Path $folder 'Simple Launcher.lnk'))
      $link.TargetPath = $env:SL_WT
      $link.Arguments = '-p "Simple Launcher"'
      $link.IconLocation = $env:SL_EXE + ',0'
      $link.WorkingDirectory = Split-Path $env:SL_EXE
      $link.Save()
    }`;
  // the paths go in as env vars so spaces or arabic letters in them cant break the script
  spawnSync("powershell", ["-NoProfile", "-Command", script], {
    stdio: "ignore",
    env: { ...process.env, SL_WT: wtPath, SL_EXE: process.execPath },
  });
}

async function openInTerminalProfile() {
  // a restarted launcher or one already in the profile must not open another window
  const alreadyInside =
    process.argv.includes(IN_PROFILE_FLAG) || process.env.LAUNCHER_CHILD;
  if (!isExe || process.platform !== "win32" || alreadyInside) return;
  const findWt = spawnSync("where", ["wt"], { encoding: "utf8" });
  // without windows terminal the exe just stays in the window it got
  if (findWt.status !== 0) return;
  // where can print more than one path so the first one is used
  const wtPath = findWt.stdout.split(/\r?\n/)[0];

  const fragment = {
    profiles: [
      {
        name: PROFILE_NAME,
        tabTitle: PROFILE_NAME,
        suppressApplicationTitle: true,
        commandline: `"${process.execPath}" ${IN_PROFILE_FLAG}`,
        startingDirectory: path.dirname(process.execPath),
        // windows terminal reads the icon straight out of the exe
        icon: process.execPath,
        colorScheme: PROFILE_NAME,
        scrollbarState: "hidden",
        padding: "25",
        opacity: 10,
        useAcrylic: true,
      },
    ],
    schemes: [{ name: PROFILE_NAME, ...PROFILE_COLORS }],
  };
  // windows terminal loads every json in its fragments folder as extra profiles
  const fragmentFolder = path.join(
    process.env.LOCALAPPDATA,
    "Microsoft",
    "Windows Terminal",
    "Fragments",
    "SimpleLauncher",
  );
  try {
    await mkdir(fragmentFolder, { recursive: true });
    await writeFile(
      path.join(fragmentFolder, "simple-launcher.json"),
      JSON.stringify(fragment, null, 2),
    );
    // made only once so a shortcut the user deleted from the desktop does not come back every time
    const startMenuShortcut = path.join(
      process.env.APPDATA,
      "Microsoft",
      "Windows",
      "Start Menu",
      "Programs",
      "Simple Launcher.lnk",
    );
    if (!existsSync(startMenuShortcut)) createShortcuts(wtPath);
    // the exe path is given too so it still opens if terminal has not loaded the new profile yet
    spawn(
      "wt",
      ["-w", "new", "-p", PROFILE_NAME, process.execPath, IN_PROFILE_FLAG],
      { detached: true, stdio: "ignore" },
    ).unref();
    process.exit(0);
  } catch {
    // no write access or wt failed so the launcher runs in this window like before
  }
}
await openInTerminalProfile();

// ============================================================================
// restart manager
// ============================================================================
process.title = "Simple Launcher";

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

// ============================================================================
// constants
// ============================================================================
// settings.json next to the launcher overrides these
const DEFAULT_SETTINGS = {
  JAVA_PATH: "java",
  AUTO_UPDATE: 1,
  LIBRARY_FILES_DOWNLOAD_LIMIT: 8,
  // heavy packs have hundreds of small mods where most of the time is waiting for the server
  MOD_DOWNLOAD_LIMIT: 16,
  ASSET_DOWNLOAD_LIMIT: 16,
  INTRO_ANIMATION_TIME: 1000,
  OUTRO_ANIMATION_TIME: 1000,
  BAR_SIZE: 20,
  BAR_RENDERING_DELAY: 16,
  MARGIN_LEFT: 4,
  MARGIN_TOP: 2,
  VERSIONS_SHOWN_LIMIT: 8,
};

const LOGO = [
  "███████╗██╗     ",
  "██╔════╝██║     ",
  "███████╗██║     ",
  "╚════██║██║     ",
  "███████║███████╗",
  "╚══════╝╚══════╝",
];
const PURPLE = "\x1b[38;2;166;120;240m";
const RESET_COLOR = "\x1b[39m";

// inside a compiled exe import.meta.dirname is a folder that only exists inside the exe
// so the files go next to the exe, when node or bun runs the js file they stay next to it
const BASE_DIR = isExe ? path.dirname(process.execPath) : import.meta.dirname;
// windows drops spaces at the end of folder names so java cant find its own files like in Desktop\ \games
const hasBadFolder = BASE_DIR.split(path.sep).some(
  (part) => part !== part.trimEnd(),
);
if (hasBadFolder) {
  console.log(
    "Warning: a folder in the launcher path ends with a space so Java will not start. Move the launcher folder somewhere else.",
  );
}
const MINECRAFT_DIR = path.join(BASE_DIR, ".minecraft");
const PROFILES_PATH = path.join(BASE_DIR, "profiles.json");
const SETTINGS_PATH = path.join(BASE_DIR, "settings.json");
const VERIFIED_PATH = path.join(MINECRAFT_DIR, "verified.json");
const MODPACKS_DIR = path.join(MINECRAFT_DIR, "modpacks");
const JAVA_RUNTIME_DIR = path.join(MINECRAFT_DIR, "runtime");
const JAVA_SEARCH_DIRS = [
  JAVA_RUNTIME_DIR,
  "/usr/lib/jvm",
  "C:\\Program Files\\Eclipse Adoptium",
];
const LIBRARIES_URL = "https://libraries.minecraft.net/";
const MANIFEST_URL =
  "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const ASSETS_URL = "https://resources.download.minecraft.net";
const JAVA_RUNTIME_URL =
  "https://piston-meta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json";

const MODRINTH_API_URL = "https://api.modrinth.com/v2";
// modrinth blocks requests that do not say which program sent them
const USER_AGENT = `omarahmed321/simple-minecraft-launcher/${localPackage.version}`;
const UPDATE_PACKAGE_URL =
  "https://raw.githubusercontent.com/omarahmed321/simple-minecraft-launcher/main/package.json";
const UPDATE_ZIP_URL =
  "https://github.com/omarahmed321/simple-minecraft-launcher/archive/refs/heads/main.zip";
// every release has its exe files uploaded under the tag v + the version in package.json
const RELEASE_DOWNLOAD_URL =
  "https://github.com/omarahmed321/simple-minecraft-launcher/releases/download";
// the file name of the exe in the release for each system
const EXE_FILE_NAMES = {
  win32: "simple-launcher.exe",
  linux: "simple-launcher-linux",
};

// the name mojang uses for each system and cpu in the java runtime list
const JAVA_RUNTIME_PLATFORMS = {
  "linux-x64": "linux",
  "linux-ia32": "linux-i386",
  "win32-x64": "windows-x64",
  "win32-ia32": "windows-x86",
  "win32-arm64": "windows-arm64",
};

const LIBRARIES_DIR = path.join(MINECRAFT_DIR, "libraries");
const VERSIONS_DIR = path.join(MINECRAFT_DIR, "versions");
const INSTANCES_DIR = path.join(MINECRAFT_DIR, "instances");
const ASSETS_DIR = path.join(MINECRAFT_DIR, "assets");
const DOWNLOAD_TRIES = 3;
const RETRY_WAIT_MS = 1000;
// [min, max] for every number setting so the menu and a hand edited settings.json follow the same rules
// limits need 1 or nothing downloads and clack never shows a list shorter than 5
const SETTING_RANGES = {
  AUTO_UPDATE: [0, 1],
  LIBRARY_FILES_DOWNLOAD_LIMIT: [1, 64],
  MOD_DOWNLOAD_LIMIT: [1, 64],
  ASSET_DOWNLOAD_LIMIT: [1, 64],
  INTRO_ANIMATION_TIME: [0, 5000],
  OUTRO_ANIMATION_TIME: [0, 5000],
  BAR_SIZE: [5, 60],
  BAR_RENDERING_DELAY: [16, 500],
  MARGIN_LEFT: [0, 40],
  MARGIN_TOP: [0, 20],
  VERSIONS_SHOWN_LIMIT: [5, 50],
};
// authlib in these versions turns off multiplayer for offline accounts
const FAKE_AUTH_VERSIONS = ["1.16.4", "1.16.5"];
const BACK_OPTION = { value: "back", label: "[back]" };

// mojang's name for each system and cpu and the file type the natives come in
const PLATFORMS = {
  win32: { minecraftName: "windows", nativeExtension: ".dll" },
  darwin: { minecraftName: "osx", nativeExtension: ".dylib" },
  linux: { minecraftName: "linux", nativeExtension: ".so" },
};
const ARCH_MAP = { x64: "x86_64", ia32: "x86", arm64: "arm64" };

// ============================================================================
// going back and exiting
// ============================================================================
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

// for problems the user has to fix, every step says exactly what to do
async function showSteps(title, steps) {
  const lines = steps.map((step, i) => `${i + 1}. ${step}`);
  p.log.warn([title, ...lines].join("\n"));
  await backToMenu("Do these steps then try again.");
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
// null, 2 keeps the file readable for people who open it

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
  const merged = { ...saved, ...verified };
  for (const key of forget) delete merged[key];
  await writeJson(VERIFIED_PATH, merged);
}

// ============================================================================
// printing
// ============================================================================
// returns what is wrong with the value or nothing when it is fine
function settingProblem(name, value) {
  const [min, max] = SETTING_RANGES[name];
  if (!Number.isInteger(value) || value < min || value > max) {
    return `${name} must be a whole number from ${min} to ${max}`;
  }
}

// a new line or clack jumping back to the line start
const LINE_START = /\n|\x1b\[1?G|\x1b\[999D/g;
// only cursor moves up or to the line start and erase with no text
const ONLY_MOVE_OR_ERASE = /^(\x1b\[\d*[AGJ])+$/;
// clack draws each bar frame as jump then erase then the new bar in 3 writes
// and the terminal can show the erased line between them which is the flicker
let heldWrite = "";

function printWithMargin(text, encoding, callback) {
  const textWithMargin = String(text).replaceAll(
    LINE_START,
    (lineStart) => lineStart + margin,
  );
  // held so it goes out together with the text that comes right after it
  if (ONLY_MOVE_OR_ERASE.test(String(text))) {
    heldWrite += textWithMargin;
    return true;
  }
  const output = heldWrite + textWithMargin;
  heldWrite = "";
  return printOnScreen(output, encoding, callback);
}

async function showAnimatedText(text, time) {
  if (time === 0) return console.log(text);

  const { default: chalkAnimation } = await import("chalk-animation");
  const animation = chalkAnimation.rainbow(text);
  await sleep(time);
  animation.stop();
}

// ============================================================================
// downloads
// ============================================================================
// runs the worker on every item but only limit at the same time
async function limiter(worker, items, limit, title) {
  let turn = 0;
  let done = 0;
  const bar = p.progress({
    max: items.length,
    size: BAR_SIZE,
    delay: BAR_RENDERING_DELAY,
  });
  bar.start(title);
  async function runner() {
    while (turn < items.length) {
      const item = items[turn];
      turn++;
      await worker(item);
      done++;
      // libraries have a path and assets and java files come as [name, info]
      const name = path.basename(item.path ?? item[0]);
      bar.advance(1, `${title} ${done}/${items.length} ${name}`);
    }
  }
  const runners = [];
  for (let i = 0; i < limit; i++) {
    runners.push(runner());
  }
  await Promise.all(runners);
  bar.stop(`${title} done`);
}

// 3 tries so one bad second of internet doesnt stop everything
async function checkDownloading(url) {
  for (let attempt = 1; attempt <= DOWNLOAD_TRIES; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
      });
      if (response.ok) return response;
    } catch {
      // no internet or the server did not answer so it tries again
    }
    if (attempt < DOWNLOAD_TRIES) await sleep(RETRY_WAIT_MS * attempt);
  }
  await backToMenu(
    `Could not download ${path.basename(url)}. Check your internet and try again.`,
  );
}

async function checkSha1(filePath, expectedSha1) {
  if (!existsSync(filePath)) return false;
  // no sha1 to compare with so being there is enough
  if (!expectedSha1) return true;

  const key = path.relative(MINECRAFT_DIR, filePath);
  const { size, mtimeMs } = await stat(filePath);
  // a file that passed before and did not change skips the hashing
  const [savedSize, savedTime, savedSha1] = verified[key] ?? [];
  if (
    savedSize === size &&
    savedTime === mtimeMs &&
    savedSha1 === expectedSha1
  ) {
    return true;
  }

  // reads the file in small pieces so a big jar never sits in ram all at once
  const hash = crypto.createHash("sha1");
  for await (const piece of createReadStream(filePath)) hash.update(piece);
  if (hash.digest("hex") !== expectedSha1) return false;

  verified[key] = [size, mtimeMs, expectedSha1];
  return true;
}

async function downloadFile(url, filePath, sha1) {
  if (await checkSha1(filePath, sha1)) return;
  const response = await checkDownloading(url);
  await mkdir(path.dirname(filePath), { recursive: true });
  // two launchers can download the same file at once so each writes its own copy
  // and rename swaps it in whole so nobody ever reads a half written file
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(tempPath, response.body);
  await rename(tempPath, filePath);
  // catches a broken download right away
  if (!(await checkSha1(filePath, sha1))) {
    await backToMenu(
      `${path.basename(filePath)} came broken. Check your internet and try again.`,
    );
  }
}

// artifact and classifier downloads have the same shape so both become one file entry
function libraryFile(download, isNative) {
  return {
    path: download.path,
    url: download.url,
    sha1: download.sha1,
    isNative,
  };
}

async function downloadLibrary(file) {
  // forge makes some libraries itself so they have no url
  if (!file.url) return;
  await downloadFile(file.url, path.join(LIBRARIES_DIR, file.path), file.sha1);
}

// assets are saved in a folder named after the first 2 letters of their sha1
// abcd1234 -> ab/abcd1234
function assetHashPath(hash) {
  return `${hash.substring(0, 2)}/${hash}`;
}

async function downloadAsset([, asset]) {
  const hashPath = assetHashPath(asset.hash);
  await downloadFile(
    `${ASSETS_URL}/${hashPath}`,
    path.join(ASSETS_DIR, "objects", hashPath),
    asset.hash,
  );
}

// ============================================================================
// versions
// ============================================================================
async function getInstalledVersions() {
  if (!existsSync(VERSIONS_DIR)) return [];
  const folders = await readdir(VERSIONS_DIR);
  // a folder without its json is a broken or half installed version
  return folders.filter((id) =>
    existsSync(path.join(VERSIONS_DIR, id, `${id}.json`)),
  );
}

async function getModpacks() {
  const entries = await readdir(MODPACKS_DIR, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

// a .mrpack from modrinth.com only lists its mods with links, so it is opened into a normal
// modpack folder and every mod is downloaded into it once, then it runs like any other pack
async function unpackMrpack(fileName) {
  const packDir = path.join(MODPACKS_DIR, fileName.replace(/\.mrpack$/, ""));
  const zip = new AdmZip(path.join(MODPACKS_DIR, fileName));
  const index = JSON.parse(zip.readAsText("modrinth.index.json"));
  const mods = index.files.filter(
    // server only files would just sit in a player's folder, and a path with .. could
    // write outside the pack folder
    (file) => file.env?.client !== "unsupported" && !file.path.includes(".."),
  );
  await limiter(
    (file) =>
      downloadFile(
        file.downloads[0],
        path.join(packDir, file.path),
        file.hashes.sha1,
      ),
    mods,
    MOD_DOWNLOAD_LIMIT,
    "Mods",
  );
  // overrides has files every copy of the pack gets (like mod configs) and client overrides
  // has player only files (like options.txt) both are copied into the pack folder as they are
  for (const entry of zip.getEntries()) {
    const [top, ...rest] = entry.entryName.split("/");
    if (entry.isDirectory) continue;
    if (top !== "overrides" && top !== "client-overrides") continue;
    // same as the mods a path with .. could write outside the pack folder
    if (entry.entryName.includes("..")) continue;
    const targetFolder = path.join(packDir, path.dirname(rest.join("/")));
    // false skips the zip folders and true writes over an old file
    zip.extractEntryTo(entry, targetFolder, false, true);
  }
  // kept so the pack knows its minecraft and loader versions like manifest.json in curseforge packs
  await writeJson(path.join(packDir, "modrinth.index.json"), index);
  // the folder is the pack now so the file goes and is not opened again next time
  await rm(path.join(MODPACKS_DIR, fileName));
}

// starts early so the list is ready when install is picked and null means no internet
// starts early so the list is ready when install is picked and null means no internet
async function prefetchManifest() {
  try {
    const response = await fetch(MANIFEST_URL);
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

// in the else section all other options cuz they deal with the local ones
async function fetchAllVersions(action) {
  let shownVersions;
  if (action === "install") {
    let manifest = await manifestPromise;
    // no internet at the start so it tries again with retries and a clear error
    if (!manifest) manifest = await fetchJson(MANIFEST_URL);
    shownVersions = manifest.versions;
  } else {
    const installedIds = await getInstalledVersions();
    shownVersions = installedIds.map((id) => ({ id, type: "installed" }));
  }
  if (shownVersions.length === 0) await backToMenu("No versions found");
  return shownVersions;
}

async function fetchJson(url) {
  const response = await checkDownloading(url);
  return response.json();
}

// fabric and forge only list what they add on top of the vanilla version they inherit from
function mergeVersionJson(parentJson, childJson) {
  const merged = { ...parentJson, ...childJson };
  merged.libraries = [...childJson.libraries, ...parentJson.libraries];
  if (parentJson.arguments) {
    merged.arguments = {
      jvm: [
        ...(parentJson.arguments.jvm ?? []),
        ...(childJson.arguments?.jvm ?? []),
      ],
      game: [
        ...(parentJson.arguments.game ?? []),
        ...(childJson.arguments?.game ?? []),
      ],
    };
  } else {
    // old versions use minecraftArguments so half an arguments list would break them
    delete merged.arguments;
  }
  return merged;
}

// mojang rules decide which libraries and arguments fit this system
function isAllowed(rules) {
  if (!rules) return true;
  let allowed = false;
  for (const rule of rules) {
    let matches = true;
    // features are things like demo mode that the launcher never turns on
    if (rule.features) matches = false;
    if (rule.os?.name && rule.os.name !== minecraftPlatform) matches = false;
    if (rule.os?.arch && rule.os.arch !== minecraftArch) matches = false;
    if (matches) allowed = rule.action === "allow";
  }
  return allowed;
}

// plain arguments always count and the ones with rules only on the right system
function collectArguments(list) {
  const result = [];
  for (const argument of list) {
    if (typeof argument === "string") {
      result.push(argument);
    } else if (isAllowed(argument.rules)) {
      // value is one argument or a list of them
      if (Array.isArray(argument.value)) result.push(...argument.value);
      else result.push(argument.value);
    }
  }
  return result;
}
// turns a maven name into its file path
// org.lwjgl:lwjgl:3.3.3 -> org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3.jar
function mavenToPath(name) {
  const [group, artifact, version] = name.split(":");
  const groupPath = group.replaceAll(".", "/");
  return `${groupPath}/${artifact}/${version}/${artifact}-${version}.jar`;
}

// each loader names its installed version in its own way
function getPackVersionId(minecraftVersion, loader) {
  const [name, loaderVersion] = loader.split("-");
  if (name === "forge") return `${minecraftVersion}-${loader}`;
  if (name === "neoforge") return loader;
  return `${name}-loader-${loaderVersion}-${minecraftVersion}`;
}

// curseforge and modrinth packs write the versions they need in different files, both come
// out in one shape here and null means a plain folder so the user picks the version
async function getPackNeeds(packDir) {
  const curseforgePath = path.join(packDir, "manifest.json");
  if (existsSync(curseforgePath)) {
    const { minecraft } = await readJson(curseforgePath);
    return {
      minecraft: minecraft.version,
      loader: minecraft.modLoaders[0].id,
    };
  }
  const modrinthPath = path.join(packDir, "modrinth.index.json");
  if (!existsSync(modrinthPath)) return null;
  const { minecraft, ...loaders } = (await readJson(modrinthPath)).dependencies;
  const [loader] = Object.entries(loaders);
  if (!loader) return null;
  const [name, version] = loader;
  // modrinth says fabric-loader and curseforge says fabric
  return { minecraft, loader: `${name.replace("-loader", "")}-${version}` };
}

// the user installs the loader, so this gives the exact version, link and folder to use
// instead of leaving them to search for it, an empty list means the pack is ready to run
function getMissingSteps({ minecraft, loader }, packVersion) {
  const [name] = loader.split("-");
  const loaderVersion = loader.slice(name.length + 1);
  const links = {
    fabric: "https://fabricmc.net/use/installer/",
    // forge asks launchers to send people to its page since the ads there pay for it
    forge: `https://files.minecraftforge.net/net/minecraftforge/forge/index_${minecraft}.html`,
    neoforge: `https://maven.neoforged.net/releases/net/neoforged/neoforge/${loaderVersion}/neoforge-${loaderVersion}-installer.jar`,
  };
  const steps = [];
  if (!existsSync(path.join(VERSIONS_DIR, minecraft))) {
    steps.push(`Minecraft ${minecraft} from "install new version"`);
  }
  if (!existsSync(path.join(VERSIONS_DIR, packVersion))) {
    steps.push(
      `${name} ${loaderVersion}: ${links[name] ?? ""}`,
      // the installers pick the official launcher's folder by default
      `install it in: ${MINECRAFT_DIR}`,
    );
  }
  return steps;
}

// modrinth is used since its packs come with links to every mod, curseforge needs a private key
async function downloadModpack() {
  const versionAnswer = await p.text({
    message: "Minecraft version (empty = any)",
    placeholder: "1.20.1",
  });
  exitIfCancelled(versionAnswer);
  const nameAnswer = await p.text({
    message: "Search modpacks (empty = most popular)",
    placeholder: "optimized",
  });
  exitIfCancelled(nameAnswer);
  const minecraft = versionAnswer?.trim();
  const query = nameAnswer?.trim() ?? "";

  // modrinth calls its search filters facets
  const facets = [["project_type:modpack"]];
  if (minecraft) facets.push([`versions:${minecraft}`]);
  const search = new URLSearchParams({
    query,
    facets: JSON.stringify(facets),
    index: query ? "relevance" : "downloads",
    limit: 20,
  });
  const { hits } = await fetchJson(`${MODRINTH_API_URL}/search?${search}`);
  if (hits.length === 0) {
    await backToMenu("No modpacks found. Try another name or version.");
  }
  const slug = await p.select({
    message: "Choose a modpack",
    maxItems: VERSIONS_SHOWN_LIMIT,
    options: [
      BACK_OPTION,
      ...hits.map((hit) => ({
        value: hit.slug,
        label: hit.title,
        hint: `${hit.downloads.toLocaleString("en")} downloads`,
      })),
    ],
  });
  if (slug === "back") restartLauncher();
  exitIfCancelled(slug);

  const filter = minecraft
    ? `?${new URLSearchParams({ game_versions: JSON.stringify([minecraft]) })}`
    : "";
  const versions = await fetchJson(
    `${MODRINTH_API_URL}/project/${slug}/version${filter}`,
  );
  const file = await p.select({
    message: "Choose its version",
    maxItems: VERSIONS_SHOWN_LIMIT,
    options: [
      BACK_OPTION,
      ...versions.map((version) => ({
        value: version.files.find((file) => file.primary) ?? version.files[0],
        label: version.name,
                // the newest one is often an alpha so the user should see that before picking it
        hint: `${version.version_type} ${version.game_versions.join(" ")} ${version.loaders.join(" ")}`,
      })),
    ],
  });
  if (file === "back") restartLauncher();
  exitIfCancelled(file);

  await downloadFile(
    file.url,
    path.join(MODPACKS_DIR, file.filename),
    file.hashes.sha1,
  );
  await unpackMrpack(file.filename);
  return file.filename.replace(/\.mrpack$/, "");
}

// ============================================================================
// java
// ============================================================================
// 1.8.0_392 -> 8 and 21.0.5 -> 21
function parseJavaVersion(versionText) {
  const parts = versionText.split(".");
  // java 8 and older wrote their version as 1.8 so the real number is the second one
  if (parts[0] === "1") return parseInt(parts[1]);
  return parseInt(parts[0]);
}

// the release file says the version without starting java
async function readReleaseFile(javaHome) {
  const releasePath = path.join(javaHome, "release");
  if (!existsSync(releasePath)) return null;
  const text = await readFile(releasePath, "utf8");
  const versionText = text.split('JAVA_VERSION="')[1];
  if (!versionText) return null;
  return parseJavaVersion(versionText.split('"')[0]);
}

// slower since it starts java so its only for folders without a release file
function runJavaVersion(javaPath) {
  const result = spawnSync(javaPath, ["-version"], { encoding: "utf8" });
  if (result.error) return null;
  // java prints it to stderr like: openjdk version "21.0.5"
  const versionText = result.stderr.split('"')[1];
  if (!versionText) return null;
  return parseJavaVersion(versionText);
}

async function getJavaVersion(javaPath) {
  // java-runtime-epsilon/bin/java.exe -> java-runtime-epsilon where the release file is
  const javaHome = path.dirname(path.dirname(javaPath));
  return (await readReleaseFile(javaHome)) ?? runJavaVersion(javaPath);
}

// a java with missing files still has its release file so run it once to be sure
function javaWorks(javaPath) {
  const key = `java-${javaPath}`;
  if (verified[key]) return true;
  const works = spawnSync(javaPath, ["-version"]).status === 0;
  if (works) verified[key] = true;
  return works;
}

// looks for the exact java a version needs and falls back to JAVA_PATH
async function findJava(requiredJava) {
  const javaFile = platform === "win32" ? "java.exe" : "java";
  for (const baseDir of JAVA_SEARCH_DIRS) {
    if (!existsSync(baseDir)) continue;
    for (const folder of await readdir(baseDir)) {
      // a java still downloading is not ready yet
      if (folder.endsWith("-download")) continue;
      const javaPath = path.join(baseDir, folder, "bin", javaFile);
      if (!existsSync(javaPath) || !javaWorks(javaPath)) continue;
      if ((await getJavaVersion(javaPath)) === requiredJava) return javaPath;
    }
  }
  p.log.warn(`Java ${requiredJava} not found, using default java instead`);
  return JAVA_PATH;
}

// gets the same java the official launcher uses into .minecraft/runtime where findJava looks first
async function downloadJava(component) {
  const javaPlatform = JAVA_RUNTIME_PLATFORMS[`${platform}-${process.arch}`];
  const allRuntimes = await fetchJson(JAVA_RUNTIME_URL);
  const runtime = allRuntimes[javaPlatform]?.[component]?.[0];
  if (!runtime) {
    p.log.warn(`Mojang has no ${component} for this system`);
    return;
  }

  const manifest = await fetchJson(runtime.manifest.url);
  const javaHome = path.join(JAVA_RUNTIME_DIR, component);
  // download in a temp folder so a half java never looks like a real one
  const tempHome = `${javaHome}-download`;
  // the list also has folders and links but only real files need downloading
  const files = Object.entries(manifest.files).filter(
    ([, file]) => file.type === "file",
  );

  await limiter(
    async ([name, file]) => {
      const filePath = path.join(tempHome, name);
      const { url, sha1 } = file.downloads.raw;
      await downloadFile(url, filePath, sha1);
      // java and its tools must be marked as programs on linux or they cannot run
      if (file.executable) await chmod(filePath, 0o755);
    },
    files,
    ASSET_DOWNLOAD_LIMIT,
    "Java",
  );
  // all files are here now so it becomes the real java
  await deleteFolder(javaHome);
  await rename(tempHome, javaHome);
}

// ============================================================================
// profiles
// ============================================================================
async function loadProfiles() {
  if (!existsSync(PROFILES_PATH)) return [];
  try {
    const data = await readJson(PROFILES_PATH);
    return data.profiles;
  } catch {
    console.log(
      "profiles.json has a mistake in it. fix it or delete it to start with no profiles",
    );
    process.exit(1);
  }
}

async function saveProfiles(profiles) {
  await writeJson(PROFILES_PATH, { profiles });
}

async function createProfile(profiles) {
  const name = await p.text({
    message: "The name of the user in the game?",
    placeholder: "Omar",
    validate: (value) => {
      if (!/^\w{3,16}$/.test(value)) {
        return "username must be 3-16 characters, letters, numbers, and u can use _";
      }
    },
  });
  exitIfCancelled(name);

  const memoryAnswer = await p.text({
    message:
      "How much memory u wanna the game allocate (write number for example 3)?",
    placeholder: "8",
    validate: (value) => {
      // Number ignores spaces so "8 " still counts
      const number = Number(value);
      if (!Number.isInteger(number) || number < 1 || number > 32) {
        return "Memory must be a whole number between 1 and 32";
      }
    },
  });
  exitIfCancelled(memoryAnswer);

  const profile = { name, memory: Number(memoryAnswer) };
  profiles.push(profile);
  await saveProfiles(profiles);
  p.log.success(`Profile "${name}" saved`);
  return profile;
}

async function removeProfile(profiles) {
  const toRemove = await p.select({
    message: "Which profile do you wanna remove ?",
    options: [
      BACK_OPTION,
      ...profiles.map((saved) => ({
        value: saved,
        label: saved.name,
        hint: `${saved.memory} GB`,
      })),
    ],
  });
  if (p.isCancel(toRemove) || toRemove === "back") return;

  const isSure = await p.confirm({
    message: `Delete "${toRemove.name}" ?`,
    initialValue: false,
  });
  if (p.isCancel(isSure) || !isSure) return;

  const remaining = profiles.filter((saved) => saved !== toRemove);
  await saveProfiles(remaining);
  p.log.success(`Profile "${toRemove.name}" removed`);
}

// offline servers know a player by this uuid so the same name always gets the same one
function getOfflineUUID(username) {
  const hash = crypto
    .createHash("md5")
    .update(`OfflinePlayer:${username}`)
    .digest();

  // marks it as a version 3 uuid the same way minecraft does
  hash[6] = (hash[6] & 0x0f) | 0x30;
  hash[8] = (hash[8] & 0x3f) | 0x80;

  const hex = hash.toString("hex");
  return `${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}`;
}

// ============================================================================
// settings menu
// ============================================================================
// returns false when the person is done so the loop stops
async function editSettings() {
  const currentSettings = { ...DEFAULT_SETTINGS, ...savedSettings };

  const name = await p.select({
    message: "which setting you wanna change ?",
    options: [
      BACK_OPTION,
      ...Object.keys(DEFAULT_SETTINGS).map((name) => ({
        value: name,
        label: name,
        hint: String(currentSettings[name]),
      })),
    ],
  });
  if (p.isCancel(name) || name === "back") return false;

  const value = await p.text({
    message: `New value for ${name}`,
    initialValue: String(currentSettings[name]),
    validate: (text) => {
      if (name === "JAVA_PATH") {
        if (!text?.trim()) return "write a java path or just java";
        return;
      }
      // Number("") is 0 so an empty box has to be caught before the range
      if (!text?.trim()) return "write a number";
      return settingProblem(name, Number(text));
    },
  });
  if (p.isCancel(value)) return true;

  currentSettings[name] = name === "JAVA_PATH" ? value.trim() : Number(value);
  await writeJson(SETTINGS_PATH, currentSettings);
  p.log.success(`${name} saved`);
  // the next edit starts from this one or it would bring back the old value
  savedSettings = currentSettings;
  return true;
}

// ============================================================================
// delete menu
// ============================================================================
// returns false when the person is done so repeatUntilBack stops
async function deleteMenu() {
  const versions = await getInstalledVersions();
  const modpacks = await getModpacks();

  const choice = await p.select({
    message: "What do you wanna delete ?",
    options: [
      BACK_OPTION,
      ...versions.map((id) => ({
        value: { name: id, isModpack: false },
        label: id,
        hint: "version",
      })),
      ...modpacks.map((name) => ({
        value: { name, isModpack: true },
        label: name,
        hint: "modpack",
      })),
    ],
  });
  if (p.isCancel(choice) || choice === "back") return false;

  const isSure = await p.confirm({
    message: `Delete "${choice.name}" ?`,
    initialValue: false,
  });
  if (p.isCancel(isSure) || !isSure) return true;

  if (choice.isModpack) {
    await deleteFolder(path.join(MODPACKS_DIR, choice.name));
  } else {
    await deleteFolder(path.join(VERSIONS_DIR, choice.name));
    const deleteWorlds = await p.confirm({
      message: "Delete its worlds and mods too ?",
      initialValue: false,
    });
    if (!p.isCancel(deleteWorlds) && deleteWorlds) {
      await deleteFolder(path.join(INSTANCES_DIR, choice.name));
    }
  }
  p.log.success(`${choice.name} deleted`);
  return true;
}

// ============================================================================
// launcher updates
// ============================================================================
// null means no internet so the launcher just keeps going
async function getLatestVersion() {
  try {
    const response = await fetch(UPDATE_PACKAGE_URL, {
      // a stuck connection would freeze the launcher forever without this
      signal: AbortSignal.timeout(10000),
    });
    const latestPackage = await response.json();
    return latestPackage.version;
  } catch {
    return null;
  }
}

// unpacks the newest launcher from github over the current files
async function updateLauncher() {
  const response = await checkDownloading(UPDATE_ZIP_URL);
  const zip = new AdmZip(Buffer.from(await response.arrayBuffer()));
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    // every file in the zip is inside one top folder so drop that folder from the path
    const relativePath = entry.entryName.split("/").slice(1).join("/");
    // windows keeps reading run.bat while it runs so changing it now could break the window
    if (relativePath === "run.bat") continue;
    const targetFolder = path.join(BASE_DIR, path.dirname(relativePath));
    // false skips the zip folders and true writes over the old file
    zip.extractEntryTo(entry, targetFolder, false, true);
  }
}

// the exe cant swap its own code like the js copy so the whole new exe is downloaded,
// windows lets a running exe be renamed but not deleted so the old one moves aside
// to .old and the new one takes its name, the .old is deleted on the next start
async function updateExe(version) {
  const exePath = process.execPath;
  const newPath = `${exePath}.new`;
  const oldPath = `${exePath}.old`;
  const url = `${RELEASE_DOWNLOAD_URL}/v${version}/${EXE_FILE_NAMES[process.platform]}`;
  const response = await checkDownloading(url);
  await writeFile(newPath, Buffer.from(await response.arrayBuffer()));
  await rm(oldPath, { force: true });
  await rename(exePath, oldPath);
  await rename(newPath, exePath);
  // linux only runs files marked as programs
  if (process.platform !== "win32") await chmod(exePath, 0o755);
}

// ============================================================================
// start
// ============================================================================
//------------------------------------- settings.json
if (!existsSync(SETTINGS_PATH)) {
  await writeJson(SETTINGS_PATH, DEFAULT_SETTINGS);
}

let savedSettings;
try {
  savedSettings = await readJson(SETTINGS_PATH);
} catch {
  console.log(
    "settings.json has a mistake in it. fix it or delete it to get the default settings back.",
  );
  process.exit(1);
}

// saved values win and anything missing from the file uses its default
const settings = { ...DEFAULT_SETTINGS, ...savedSettings };
// a hand edited settings.json can hold anything so a bad value goes back to its default
for (const name of Object.keys(SETTING_RANGES)) {
  const problem = settingProblem(name, settings[name]);
  if (problem) {
    console.log(
      `settings.json: ${problem}, using ${DEFAULT_SETTINGS[name]} instead.`,
    );
    settings[name] = DEFAULT_SETTINGS[name];
  }
}
if (typeof settings.JAVA_PATH !== "string" || !settings.JAVA_PATH.trim()) {
  settings.JAVA_PATH = DEFAULT_SETTINGS.JAVA_PATH;
}
const {
  JAVA_PATH,
  AUTO_UPDATE,
  LIBRARY_FILES_DOWNLOAD_LIMIT,
  MOD_DOWNLOAD_LIMIT,
  ASSET_DOWNLOAD_LIMIT,
  INTRO_ANIMATION_TIME,
  OUTRO_ANIMATION_TIME,
  BAR_SIZE,
  BAR_RENDERING_DELAY,
  MARGIN_LEFT,
  MARGIN_TOP,
  VERSIONS_SHOWN_LIMIT,
} = settings;

//------------------------------------- verified.json
// files that already passed sha1 with their size and time so they are not hashed again
let verified = {};
if (existsSync(VERIFIED_PATH)) {
  try {
    verified = await readJson(VERIFIED_PATH);
  } catch {
    // a broken verified.json only means checking every file again
    verified = {};
  }
}
// make the modpacks folder so people see where to put them
await mkdir(MODPACKS_DIR, { recursive: true });
// the exe left from the last update is deleted here, on windows the old one can still be
// running as the restart manager so the delete fails and the next start tries again
if (isExe) await rm(`${process.execPath}.old`, { force: true }).catch(() => {});

//------------------------------------- margin
const margin = " ".repeat(MARGIN_LEFT);
// the real write is kept so printWithMargin can still print after adding the margin
const printOnScreen = process.stdout.write.bind(process.stdout);
process.stdout.write = printWithMargin;
// bun's console.log writes to the screen on its own and skips the replaced write above
// so the logo and the rainbow text lost their margin in the exe -> send it through write too
console.log = (...parts) => process.stdout.write(format(...parts) + "\n");

// a fresh screen after settings back or a game instead of piling up under the old one
if (isRestart) console.clear();
// the terminal shows the exe path or the command as the window title unless it is told a name
process.stdout.write("\x1b]0;Simple Launcher\x07");
process.stdout.write("\n".repeat(MARGIN_TOP));

// starts asking github now so it runs while the intro plays
const skipUpdateCheck = isRestart || AUTO_UPDATE === 0;
const latestVersionPromise = skipUpdateCheck ? null : getLatestVersion();

const manifestPromise = prefetchManifest();
//------------------------------------- intro  lines with clack
// read before the intro so the version shows at the top and the update check below uses it too
console.log(PURPLE + LOGO.join("\n") + RESET_COLOR);
await showAnimatedText("made by Omar", isRestart ? 0 : INTRO_ANIMATION_TIME);
console.log();
p.intro(`Simple Launcher v ${localPackage.version}`);

//------------------------------------- platform
const platform = os.platform();
if (!PLATFORMS[platform]) {
  p.cancel("Your OS is not supported");
  process.exit(1);
}
const minecraftPlatform = PLATFORMS[platform].minecraftName;
const nativeExtension = PLATFORMS[platform].nativeExtension;
const minecraftArch = ARCH_MAP[process.arch];

//------------------------------------- update check
const latestVersion = await latestVersionPromise;

// numeric so 0.6.10 counts as newer than 0.6.9 and a dev copy ahead of github is never sent back
const isNewer =
  latestVersion?.localeCompare(localPackage.version, undefined, {
    numeric: true,
  }) > 0;
if (isNewer) {
  const wantsUpdate = await p.confirm({
    message: `Update available (${localPackage.version} → ${latestVersion}). Update now?`,
  });
  exitIfCancelled(wantsUpdate);
  if (wantsUpdate) {
    try {
      if (isExe) {
        p.log.step("Downloading the new launcher");
        await updateExe(latestVersion);
      } else {
        await updateLauncher();

        // a new version can need new packages
        p.log.step("Installing new packages");
        const install = spawnSync("npm", ["install"], {
          cwd: BASE_DIR,
          stdio: "ignore",
          // windows npm is npm.cmd so it only runs through a shell
          shell: true,
        });
        if (install.status !== 0) throw new Error("npm install failed");
      }
      // start the updated launcher in this same window and close this old one when it closes
      p.outro(`Updated to ${latestVersion}, starting the new version`);
      const newLauncher = spawnSync(process.execPath, process.argv.slice(1), {
        stdio: "inherit",
      });
      process.exit(newLauncher.status ?? 0);
    } catch {
      p.log.warn("Update failed, keeping the current version.");
    }
  }
}

// ============================================================================
// choose
// ============================================================================
//------------------------------------- profile
const profiles = await loadProfiles();
// with no saved profiles, skip the list and go straight to creating one
let profile = "new";
if (profiles.length > 0) {
  profile = await p.select({
    message: "Choose a profile",
    options: [
      { value: "remove", label: "[x] remove profile" },
      ...profiles.map((saved) => ({
        value: saved,
        label: saved.name,
        hint: `${saved.memory} GB`,
      })),
      { value: "new", label: "[+] create a new profile" },
    ],
  });
  exitIfCancelled(profile);

  if (profile === "remove") {
    await removeProfile(profiles);
    restartLauncher();
  }
}
if (profile === "new") profile = await createProfile(profiles);

const username = profile.name;
const memoryGb = profile.memory;

//------------------------------------- action
const action = await p.select({
  message: "What do you wanna do ?",
  options: [
    { value: "play", label: "run an installed version" },
    { value: "modpack", label: "run a modpack" },
    { value: "install", label: "install new version" },
    { value: "repair", label: "repair an installed version" },
    { value: "delete", label: "delete a version or modpack" },
    { value: "settings", label: "Settings" },
    { value: "exit", label: "Exit" },
  ],
});
exitIfCancelled(action);
if (action === "exit") process.exit(0);
if (action === "settings") {
  await repeatUntilBack(editSettings);
  restartLauncher();
}
if (action === "delete") {
  await repeatUntilBack(deleteMenu);
  restartLauncher();
}
// forget every checked file so this launch hashes them all again
if (action === "repair") verified = {};

//------------------------------------- modpack
let modpackDir = null;
let packVersion = null;
if (action === "modpack") {
  // new .mrpack files become folders first so they show in the list below
  for (const fileName of await readdir(MODPACKS_DIR)) {
    if (fileName.endsWith(".mrpack")) await unpackMrpack(fileName);
  }
  const packs = await getModpacks();
  if (packs.length === 0) {
    // the zip from the curseforge site has no mods in it, only an installed pack's folder does
    p.log.info(
      `Download one below, or put a .mrpack file or a CurseForge pack folder (with mods inside) in:\n${MODPACKS_DIR}`,
    );
  }
  const packNeeds = await Promise.all(
    packs.map((name) => getPackNeeds(path.join(MODPACKS_DIR, name))),
  );
  let pack = await p.select({
    message: "Choose a modpack",
    options: [
      BACK_OPTION,
      { value: "download", label: "[+] download a modpack" },
      ...packs.map((name, i) => ({
        value: name,
        label: name,
        hint:
          packNeeds[i] && `${packNeeds[i].minecraft} ${packNeeds[i].loader}`,
      })),
    ],
  });
  if (pack === "back") restartLauncher();
  exitIfCancelled(pack);
  if (pack === "download") pack = await downloadModpack();
  modpackDir = path.join(MODPACKS_DIR, pack);
  // a pack that says what it needs runs right away without asking for a version
  const needs = await getPackNeeds(modpackDir);
  if (needs) {
    packVersion = getPackVersionId(needs.minecraft, needs.loader);
    const steps = getMissingSteps(needs, packVersion);
    if (steps.length > 0) await showSteps(`${pack} needs:`, steps);
  }
}
//------------------------------------- version
const shownVersions = await fetchAllVersions(action);
// a modpack with a known version skips the list
const selectedVersion = packVersion
  ? { id: packVersion, type: "installed" }
  : await p.autocomplete({
      message: "Choose version:",
      placeholder: "write here the version",
      maxItems: VERSIONS_SHOWN_LIMIT,
      options: [
        BACK_OPTION,
        ...shownVersions.map((version) => ({
          value: version,
          label: version.id,
          hint: version.type,
        })),
      ],
    });
if (selectedVersion === "back") restartLauncher();
exitIfCancelled(selectedVersion);

const versionDir = path.join(VERSIONS_DIR, selectedVersion.id);
// a modpack plays from its own folder and a normal version from instances
const gameDir = modpackDir ?? path.join(INSTANCES_DIR, selectedVersion.id);
const jsonPath = path.join(versionDir, `${selectedVersion.id}.json`);
let versionJson;
if (selectedVersion.url) {
  versionJson = await fetchJson(selectedVersion.url);
} else {
  versionJson = await readJson(jsonPath);
}
let jarId = selectedVersion.id;
if (versionJson.inheritsFrom) {
  const parentId = versionJson.inheritsFrom;
  const parentPath = path.join(VERSIONS_DIR, parentId, `${parentId}.json`);
  if (!existsSync(parentPath)) {
    await backToMenu(
      `${selectedVersion.id} needs ${parentId}. choose "install new version" and pick ${parentId}.`,
    );
  }
  const parentJson = await readJson(parentPath);
  versionJson = mergeVersionJson(parentJson, versionJson);
  jarId = parentId;
}
const jarPath = path.join(VERSIONS_DIR, jarId, `${jarId}.jar`);

// versions without javaVersion are the old ones made for java 8
const requiredJava = versionJson.javaVersion?.majorVersion ?? 8;
p.log.info(`Required Java: ${requiredJava}`);
const offlineUUID = getOfflineUUID(username);

// ============================================================================
// prepare
// ============================================================================
//------------------------------------- library list
const libFiles = [];
for (const lib of versionJson.libraries) {
  if (!isAllowed(lib.rules)) continue;
  if (!lib.downloads) {
    const libPath = mavenToPath(lib.name);
    libFiles.push({
      path: libPath,
      url: (lib.url ?? LIBRARIES_URL) + libPath,
      sha1: lib.sha1,
      isNative: false,
    });
    continue;
  }
  const { artifact, classifiers } = lib.downloads;
  if (artifact) {
    libFiles.push(libraryFile(artifact, lib.name.includes("natives")));
  }
  const libNative = lib.natives?.[minecraftPlatform]?.replace("${arch}", "64");
  const libClassifier = classifiers?.[libNative];
  if (libClassifier) libFiles.push(libraryFile(libClassifier, true));
}
//------------------------------------- java
let javaPath = await findJava(requiredJava);
// the exact java was not found so it offers to download it
if (javaPath === JAVA_PATH) {
  const wantsJava = await p.confirm({
    message: `Java ${requiredJava} is not installed. Download it now?`,
  });
  if (!p.isCancel(wantsJava) && wantsJava) {
    await downloadJava(versionJson.javaVersion?.component ?? "jre-legacy");
    javaPath = await findJava(requiredJava);
  }
}

const installedJava = await getJavaVersion(javaPath);
p.log.info(`Installed java: ${installedJava}`);
if (installedJava === null) {
  await backToMenu(
    `java not found at "${javaPath}" install Java ${requiredJava} and try again.`,
  );
}

if (installedJava < requiredJava) {
  await backToMenu(
    `minecraft ${selectedVersion.id} needs Java ${requiredJava} but you have java ${installedJava}.`,
  );
}

//------------------------------------- client.jar
await mkdir(versionDir, { recursive: true });
await mkdir(gameDir, { recursive: true });
// the forge installer refuses to run without this file
const profilesPath = path.join(MINECRAFT_DIR, "launcher_profiles.json");
if (!existsSync(profilesPath)) {
  await writeJson(profilesPath, { profiles: {} });
}

if (selectedVersion.url) {
  await writeJson(jsonPath, versionJson);
}

// only says downloading when the jar is missing or broken
if (!(await checkSha1(jarPath, versionJson.downloads.client.sha1))) {
  p.log.step("client.jar downloading");
}
await downloadFile(
  versionJson.downloads.client.url,
  jarPath,
  versionJson.downloads.client.sha1,
);
p.log.step("client.jar done");
// forge ignores the game jar only if it has the version's own name
let classpathJar = jarPath;
if (jarId !== selectedVersion.id) {
  classpathJar = path.join(versionDir, `${selectedVersion.id}.jar`);
  // copy only once since the game jar never changes
  if (!existsSync(classpathJar)) await copyFile(jarPath, classpathJar);
}

//------------------------------------- libraries
// a version checks its libraries only once
const librariesKey = `libraries-${selectedVersion.id}`;
if (!verified[librariesKey]) {
  await limiter(
    downloadLibrary,
    libFiles,
    LIBRARY_FILES_DOWNLOAD_LIMIT,
    "Libraries",
  );
  verified[librariesKey] = true;
}

//------------------------------------- assets
const indexPath = path.join(
  ASSETS_DIR,
  "indexes",
  `${versionJson.assetIndex.id}.json`,
);
// versions can share one index id with different content so each one is also kept by its sha1
const indexSha1 = versionJson.assetIndex.sha1;
const savedIndexPath = path.join(path.dirname(indexPath), `${indexSha1}.json`);
if (!(await checkSha1(savedIndexPath, indexSha1))) {
  await mkdir(path.dirname(indexPath), { recursive: true });
  if (await checkSha1(indexPath, indexSha1)) {
    await copyFile(indexPath, savedIndexPath);
  } else {
    const response = await checkDownloading(versionJson.assetIndex.url);
    await writeFile(savedIndexPath, await response.text());
  }
}
// the game reads the index by its id so the right copy goes there before every launch
await copyFile(savedIndexPath, indexPath);

const assetIndex = await readJson(indexPath);
const assetList = Object.entries(assetIndex.objects);
const assetsKey = `assets-${indexSha1}`;
if (!verified[assetsKey]) {
  await limiter(downloadAsset, assetList, ASSET_DOWNLOAD_LIMIT, "Assets");
  verified[assetsKey] = true;
}

//------------------------------------- old assets
// versions before 1.7.3 look for files by name not by hash
let gameAssetsDir = ASSETS_DIR;
if (assetIndex.map_to_resources)
  gameAssetsDir = path.join(gameDir, "resources");
if (assetIndex.virtual)
  gameAssetsDir = path.join(ASSETS_DIR, "virtual", versionJson.assetIndex.id);

if (assetIndex.map_to_resources || assetIndex.virtual) {
  for (const [assetPath, asset] of assetList) {
    const target = path.join(gameAssetsDir, assetPath);
    if (existsSync(target)) continue;
    const hashFile = path.join(
      ASSETS_DIR,
      "objects",
      assetHashPath(asset.hash),
    );
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(hashFile, target);
  }
}

//------------------------------------- natives
// natives are .dll or .so files packed inside jars so they come out once for each version
const nativesDir = path.join(versionDir, "natives");
const nativesKey = `natives-${selectedVersion.id}`;
if (!verified[nativesKey]) {
  for (const native of libFiles.filter((file) => file.isNative)) {
    const zip = new AdmZip(path.join(LIBRARIES_DIR, native.path));
    const nativeFiles = zip
      .getEntries()
      .filter(
        (entry) =>
          !entry.isDirectory && entry.entryName.endsWith(nativeExtension),
      );
    for (const entry of nativeFiles) {
      // skip files that are already extracted from an earlier launch
      if (existsSync(path.join(nativesDir, entry.name))) continue;
      zip.extractEntryTo(entry, nativesDir, false, true);
    }
  }
  verified[nativesKey] = true;
}

//------------------------------------- classpath
// every jar the game needs in one string split by ; on windows and : on linux
const libPaths = libFiles.map((file) => path.join(LIBRARIES_DIR, file.path));
const classpathValue = [classpathJar, ...libPaths].join(path.delimiter);
//------------------------------------- arguments
let jvmArguments;
let gameArguments;
if (versionJson.arguments) {
  jvmArguments = collectArguments(versionJson.arguments.jvm);
  gameArguments = collectArguments(versionJson.arguments.game);
} else {
  // versions before 1.13 have one arguments string and no jvm list
  jvmArguments = [
    "-Djava.library.path=${natives_directory}",
    "-cp",
    "${classpath}",
  ];
  gameArguments = versionJson.minecraftArguments.split(" ");
}

//------------------------------------- replacements
const replacements = {
  "${library_directory}": LIBRARIES_DIR,
  "${classpath_separator}": path.delimiter,
  "${user_properties}": "{}",
  "${classpath}": classpathValue,
  "${natives_directory}": nativesDir,
  "${launcher_name}": "OmarsCustomLauncher",
  "${launcher_version}": localPackage.version,

  "${auth_player_name}": username,
  "${auth_uuid}": offlineUUID,
  "${auth_access_token}": "0",
  "${clientid}": "0",
  "${assets_root}": ASSETS_DIR,
  "${game_assets}": gameAssetsDir,
  "${auth_session}": "0",
  "${auth_xuid}": "",
  "${user_type}": "legacy",
  "${version_name}": selectedVersion.id,
  "${version_type}": versionJson.type,

  "${game_directory}": gameDir,

  "${assets_index_name}": versionJson.assetIndex.id,
};

// ${auth_player_name} -> Omar using the table above
function applyReplacements(argument) {
  return argument.replace(/\$\{(\w+)\}/g, (placeholder) => {
    return placeholder in replacements
      ? replacements[placeholder]
      : placeholder;
  });
}

jvmArguments.push(`-Xmx${memoryGb}G`);
// a fake host makes the multiplayer check fail and a failed check leaves multiplayer on
// jarId so fabric or forge on 1.16.5 gets the fix too
if (FAKE_AUTH_VERSIONS.includes(jarId)) {
  jvmArguments.push(
    "-Dminecraft.api.env=custom",
    "-Dminecraft.api.auth.host=https://nope.invalid",
    "-Dminecraft.api.account.host=https://nope.invalid",
    "-Dminecraft.api.session.host=https://nope.invalid",
    "-Dminecraft.api.services.host=https://nope.invalid",
  );
}
const finalJvmArguments = jvmArguments.map(applyReplacements);
const finalGameArguments = gameArguments.map(applyReplacements);
const javaArguments = [
  ...finalJvmArguments,
  versionJson.mainClass,
  ...finalGameArguments,
];

//------------------------------------- save checked files
await saveVerified();

// after installing ask first since the user may only want the files ready for later
if (action === "install") {
  const wantsToPlay = await p.confirm({
    message: `${selectedVersion.id} is installed. Play now?`,
  });
  if (p.isCancel(wantsToPlay) || !wantsToPlay) restartLauncher();
}

// ============================================================================
// launch
// ============================================================================
p.outro("Launching");
await showAnimatedText("Yo Have Fun", OUTRO_ANIMATION_TIME);
const minecraft = spawn(javaPath, javaArguments, {
  cwd: gameDir,
  stdio: "inherit",
});

minecraft.on("error", (error) => {
  console.log("SPAWN ERROR:", error);
});

minecraft.on("close", async (code) => {
  // 0 means the game was closed normally so go back right away
  if (code !== 0) {
    // a crash may mean a broken file so the next launch checks everything again
    await saveVerified([
      assetsKey,
      librariesKey,
      nativesKey,
      `java-${javaPath}`,
    ]);

    p.log.error(
      `Minecraft crashed (code ${code}). The reason is in ${path.join(gameDir, "logs")}`,
    );
    // old versions cant open their window on linux without xrandr and the crash log never says it
    const hasXrandr = spawnSync("sh", ["-c", "command -v xrandr"]).status === 0;
    if (platform === "linux" && !hasXrandr) {
      p.log.warn(
        "xrandr is missing and old versions need it. run ./install.sh again to get it.",
      );
    }
    await waitForEnter();
  }
  restartLauncher();
});
