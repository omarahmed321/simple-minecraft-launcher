// checking github for a newer launcher and installing it
import AdmZip from "adm-zip";
import path from "node:path";
import { BASE_DIR, UPDATE_PACKAGE_URL, UPDATE_ZIP_URL } from "./constants.js";
import { checkDownloading } from "./downloads.js";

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

export {
  getLatestVersion,
  updateLauncher,
};
