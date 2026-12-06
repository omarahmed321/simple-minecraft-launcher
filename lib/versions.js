// the version list, version json merging and the rules that pick what fits this system
import path from "node:path";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { MANIFEST_URL, MODPACKS_DIR, VERSIONS_DIR, minecraftArch, minecraftPlatform } from "./constants.js";
import { fetchJson } from "./downloads.js";
import { backToMenu } from "./helpers.js";
import { state } from "./state.js";

async function getInstalledVersions() {
  if (!existsSync(VERSIONS_DIR)) return [];
  const folders = await readdir(VERSIONS_DIR);
  // a folder without its json is a broken or half installed version
  return folders.filter((id) =>
    existsSync(path.join(VERSIONS_DIR, id, `${id}.json`)),
  );
}

// only folders count since a zip or any file is not a ready modpack
async function getModpacks() {
  const entries = await readdir(MODPACKS_DIR, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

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
    let manifest = await state.manifestPromise;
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

export {
  collectArguments,
  fetchAllVersions,
  getInstalledVersions,
  getModpacks,
  getPackVersionId,
  isAllowed,
  mavenToPath,
  mergeVersionJson,
  prefetchManifest,
};
