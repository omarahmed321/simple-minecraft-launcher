// the menu that deletes versions and modpacks
import path from "node:path";
import * as p from "@clack/prompts";
import { BACK_OPTION, INSTANCES_DIR, MODPACKS_DIR, VERSIONS_DIR } from "./constants.js";
import { deleteFolder } from "./helpers.js";
import { getInstalledVersions, getModpacks } from "./versions.js";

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

export {
  deleteMenu,
};
