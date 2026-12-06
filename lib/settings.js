// the settings menu and the checks every setting goes through
import * as p from "@clack/prompts";
import { BACK_OPTION, DEFAULT_SETTINGS, SETTINGS_PATH, SETTING_RANGES } from "./constants.js";
import { writeJson } from "./helpers.js";
import { state } from "./state.js";

// returns what is wrong with the value or nothing when it is fine
function settingProblem(name, value) {
  const [min, max] = SETTING_RANGES[name];
  if (!Number.isInteger(value) || value < min || value > max) {
    return `${name} must be a whole number from ${min} to ${max}`;
  }
}

// returns false when the person is done so the loop stops
async function editSettings() {
  const currentSettings = { ...DEFAULT_SETTINGS, ...state.savedSettings };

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
  state.savedSettings = currentSettings;
  return true;
}

export {
  editSettings,
  settingProblem,
};
