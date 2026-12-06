// paths, links, defaults and limits the whole launcher shares
import os from "node:os";
import path from "node:path";

// settings.json next to the launcher overrides these
const DEFAULT_SETTINGS = {
  JAVA_PATH: "java",
  AUTO_UPDATE: 1,
  LIBRARY_FILES_DOWNLOAD_LIMIT: 8,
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

// this file lives in lib so the launcher folder is one up
const BASE_DIR = path.dirname(import.meta.dirname);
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
const UPDATE_PACKAGE_URL =
  "https://raw.githubusercontent.com/omarahmed321/simple-minecraft-launcher/main/package.json";
const UPDATE_ZIP_URL =
  "https://github.com/omarahmed321/simple-minecraft-launcher/archive/refs/heads/main.zip";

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

// the system and cpu the launcher runs on, checked for support when the launcher starts
const platform = os.platform();
const minecraftPlatform = PLATFORMS[platform]?.minecraftName;
const nativeExtension = PLATFORMS[platform]?.nativeExtension;
const minecraftArch = ARCH_MAP[process.arch];

export {
  ARCH_MAP,
  ASSETS_DIR,
  ASSETS_URL,
  BACK_OPTION,
  BASE_DIR,
  DEFAULT_SETTINGS,
  DOWNLOAD_TRIES,
  FAKE_AUTH_VERSIONS,
  INSTANCES_DIR,
  JAVA_RUNTIME_DIR,
  JAVA_RUNTIME_PLATFORMS,
  JAVA_RUNTIME_URL,
  JAVA_SEARCH_DIRS,
  LIBRARIES_DIR,
  LIBRARIES_URL,
  LOGO,
  MANIFEST_URL,
  MINECRAFT_DIR,
  MODPACKS_DIR,
  PLATFORMS,
  PROFILES_PATH,
  PURPLE,
  RESET_COLOR,
  RETRY_WAIT_MS,
  SETTINGS_PATH,
  SETTING_RANGES,
  UPDATE_PACKAGE_URL,
  UPDATE_ZIP_URL,
  VERIFIED_PATH,
  VERSIONS_DIR,
  hasBadFolder,
  minecraftArch,
  minecraftPlatform,
  nativeExtension,
  platform,
};
