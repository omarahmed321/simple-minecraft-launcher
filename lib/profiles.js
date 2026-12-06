// players with a name and how much memory the game gets
import { existsSync } from "node:fs";
import * as p from "@clack/prompts";
import { BACK_OPTION, PROFILES_PATH } from "./constants.js";
import { exitIfCancelled, readJson, writeJson } from "./helpers.js";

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

export {
  createProfile,
  getOfflineUUID,
  loadProfiles,
  removeProfile,
  saveProfiles,
};
