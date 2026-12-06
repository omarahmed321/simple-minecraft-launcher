// the launcher from start to launch, every function it uses lives in lib
// restart goes first so on windows the manager runs before anything else
import { isRestart, restartLauncher } from "./lib/restart.js";
import AdmZip from "adm-zip";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import * as p from "@clack/prompts";
import { writeFile, mkdir, copyFile } from "node:fs/promises";
import { ASSETS_DIR, BACK_OPTION, BASE_DIR, DEFAULT_SETTINGS, FAKE_AUTH_VERSIONS, INSTANCES_DIR, LIBRARIES_DIR, LIBRARIES_URL, LOGO, MINECRAFT_DIR, MODPACKS_DIR, PLATFORMS, PURPLE, RESET_COLOR, SETTINGS_PATH, SETTING_RANGES, VERIFIED_PATH, VERSIONS_DIR, minecraftPlatform, nativeExtension, platform } from "./lib/constants.js";
import { deleteMenu } from "./lib/delete.js";
import { assetHashPath, checkDownloading, checkSha1, downloadAsset, downloadFile, downloadLibrary, fetchJson, libraryFile, limiter } from "./lib/downloads.js";
import { backToMenu, exitIfCancelled, readJson, repeatUntilBack, saveVerified, waitForEnter, writeJson } from "./lib/helpers.js";
import { downloadJava, findJava, getJavaVersion } from "./lib/java.js";
import { showAnimatedText, startMargin } from "./lib/printing.js";
import { createProfile, getOfflineUUID, loadProfiles, removeProfile } from "./lib/profiles.js";
import { editSettings, settingProblem } from "./lib/settings.js";
import { state } from "./lib/state.js";
import { getLatestVersion, updateLauncher } from "./lib/updates.js";
import { collectArguments, fetchAllVersions, getModpacks, getPackVersionId, isAllowed, mavenToPath, mergeVersionJson, prefetchManifest } from "./lib/versions.js";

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
  ASSET_DOWNLOAD_LIMIT,
  INTRO_ANIMATION_TIME,
  OUTRO_ANIMATION_TIME,
  BAR_SIZE,
  BAR_RENDERING_DELAY,
  MARGIN_LEFT,
  MARGIN_TOP,
  VERSIONS_SHOWN_LIMIT,
} = settings;
state.settings = settings;
state.savedSettings = savedSettings;

//------------------------------------- verified.json
// files that already passed sha1 with their size and time so they are not hashed again
if (existsSync(VERIFIED_PATH)) {
  try {
    state.verified = await readJson(VERIFIED_PATH);
  } catch {
    // a broken verified.json only means checking every file again
    state.verified = {};
  }
}
// make the modpacks folder so people see where to put them
await mkdir(MODPACKS_DIR, { recursive: true });

//------------------------------------- margin
startMargin(MARGIN_LEFT);

// a fresh screen after settings back or a game instead of piling up under the old one
if (isRestart) console.clear();
process.stdout.write("\n".repeat(MARGIN_TOP));

// starts asking github now so it runs while the intro plays
const skipUpdateCheck = isRestart || AUTO_UPDATE === 0;
const latestVersionPromise = skipUpdateCheck ? null : getLatestVersion();

state.manifestPromise = prefetchManifest();
//------------------------------------- intro  lines with clack
// read before the intro so the version shows at the top and the update check below uses it too
const localPackage = await readJson(path.join(BASE_DIR, "package.json"));
console.log(PURPLE + LOGO.join("\n") + RESET_COLOR);
await showAnimatedText("made by Omar", isRestart ? 0 : INTRO_ANIMATION_TIME);
console.log();
p.intro(`Simple Launcher v ${localPackage.version}`);

//------------------------------------- platform
if (!PLATFORMS[platform]) {
  p.cancel("Your OS is not supported");
  process.exit(1);
}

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
if (action === "repair") state.verified = {};

//------------------------------------- modpack
let modpackDir = null;
let packVersion = null;
if (action === "modpack") {
  const packs = await getModpacks();
  if (packs.length === 0) {
    await backToMenu(
      "No modpacks yet. Put a modpack folder in .minecraft/modpacks first.",
    );
  }
  const pack = await p.select({
    message: "Choose a modpack",
    options: [
      BACK_OPTION,
      ...packs.map((name) => ({ value: name, label: name })),
    ],
  });
  if (pack === "back") restartLauncher();
  exitIfCancelled(pack);
  modpackDir = path.join(MODPACKS_DIR, pack);
  // curseforge packs write their version in manifest.json so it runs that one right away
  const manifestPath = path.join(modpackDir, "manifest.json");
  if (existsSync(manifestPath)) {
    const { minecraft } = await readJson(manifestPath);
    const loader = minecraft.modLoaders[0].id;
    packVersion = getPackVersionId(minecraft.version, loader);
    if (!existsSync(path.join(VERSIONS_DIR, packVersion))) {
      await backToMenu(
        `${pack} needs ${loader} for Minecraft ${minecraft.version}. Install it first.`,
      );
    }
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
if (!state.verified[librariesKey]) {
  await limiter(
    downloadLibrary,
    libFiles,
    LIBRARY_FILES_DOWNLOAD_LIMIT,
    "Libraries",
  );
  state.verified[librariesKey] = true;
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
if (!state.verified[assetsKey]) {
  await limiter(downloadAsset, assetList, ASSET_DOWNLOAD_LIMIT, "Assets");
  state.verified[assetsKey] = true;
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
if (!state.verified[nativesKey]) {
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
  state.verified[nativesKey] = true;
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
