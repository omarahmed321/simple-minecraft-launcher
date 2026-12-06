// downloading with retries and sha1 checks so a broken file is never used
import path from "node:path";
import crypto from "node:crypto";
import { existsSync, createReadStream } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import * as p from "@clack/prompts";
import { writeFile, mkdir, stat, rename } from "node:fs/promises";
import { ASSETS_DIR, ASSETS_URL, DOWNLOAD_TRIES, LIBRARIES_DIR, MINECRAFT_DIR, RETRY_WAIT_MS } from "./constants.js";
import { backToMenu } from "./helpers.js";
import { state } from "./state.js";

// runs the worker on every item but only limit at the same time
async function limiter(worker, items, limit, title) {
  let turn = 0;
  let done = 0;
  const bar = p.progress({
    max: items.length,
    size: state.settings.BAR_SIZE,
    delay: state.settings.BAR_RENDERING_DELAY,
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
      const response = await fetch(url);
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
  const [savedSize, savedTime, savedSha1] = state.verified[key] ?? [];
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

  state.verified[key] = [size, mtimeMs, expectedSha1];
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

async function fetchJson(url) {
  const response = await checkDownloading(url);
  return response.json();
}

export {
  assetHashPath,
  checkDownloading,
  checkSha1,
  downloadAsset,
  downloadFile,
  downloadLibrary,
  fetchJson,
  libraryFile,
  limiter,
};
