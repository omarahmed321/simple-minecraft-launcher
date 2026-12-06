// finding the right java or downloading the one mojang uses
import path from "node:path";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import * as p from "@clack/prompts";
import { readFile, readdir, chmod, rename } from "node:fs/promises";
import { JAVA_RUNTIME_DIR, JAVA_RUNTIME_PLATFORMS, JAVA_RUNTIME_URL, JAVA_SEARCH_DIRS, platform } from "./constants.js";
import { downloadFile, fetchJson, limiter } from "./downloads.js";
import { deleteFolder } from "./helpers.js";
import { state } from "./state.js";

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
  if (state.verified[key]) return true;
  const works = spawnSync(javaPath, ["-version"]).status === 0;
  if (works) state.verified[key] = true;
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
  return state.settings.JAVA_PATH;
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
    state.settings.ASSET_DOWNLOAD_LIMIT,
    "Java",
  );
  // all files are here now so it becomes the real java
  await deleteFolder(javaHome);
  await rename(tempHome, javaHome);
}

export {
  downloadJava,
  findJava,
  getJavaVersion,
  javaWorks,
  parseJavaVersion,
  readReleaseFile,
  runJavaVersion,
};
