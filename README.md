# Simple Minecraft Launcher (SL)

A **Minecraft: Java Edition** launcher for the terminal, written in **Node.js**. It downloads any official version from Mojang, runs **Fabric**, **Forge**, and **NeoForge** versions and ready-made **modpacks**, and starts the game in **offline mode**.

![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Java](https://img.shields.io/badge/Java-8_%7C_17_%7C_21_%7C_25-ED8B00?style=flat-square&logo=openjdk&logoColor=white)
![Platform](https://img.shields.io/badge/Platform-Windows_%7C_Linux-555555?style=flat-square)
[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/omarahmed321/simple-minecraft-launcher)

Want to know how the code works? Read the full docs and ask questions about it on [DeepWiki](https://deepwiki.com/omarahmed321/simple-minecraft-launcher).

---

## Install

**Linux** (terminal):
```bash
curl -fsSL https://github.com/omarahmed321/simple-minecraft-launcher/archive/refs/heads/main.tar.gz | tar xz && cd simple-minecraft-launcher-main && ./install.sh
```

**Windows** (Command Prompt, **not** as administrator):
```bat
curl -L -o launcher.zip https://github.com/omarahmed321/simple-minecraft-launcher/archive/refs/heads/main.zip && tar -xf launcher.zip && cd simple-minecraft-launcher-main && install.bat
```

**Without a terminal:** click **Code → Download ZIP** on this page, extract it, and run `install.bat` (Windows) or `./install.sh` (Linux).

The setup script installs **Node.js** if it is missing, asks which of **Java 8, 17, 21, and 25** you already have, installs the rest, and offers a desktop shortcut (a copy of it is also put inside the launcher folder). After that, start the launcher with **`run.bat`** (Windows) or **`run.sh`** (Linux). If Node.js is missing or broken, the run script downloads it next to the launcher on its own.

**Updates:** the launcher checks for a new version at startup and asks before updating. A `git clone` copy is never auto-updated; use `git pull` and `npm install`.

---

## Usage

```
◇  Choose a profile             (or [+] create a new profile, [x] remove profile)
◇  What do you wanna do ?
   run an installed version     versions already in .minecraft, Fabric / Forge / NeoForge included
   run a modpack                download or run a modpack (see Modpacks)
   install new version          any official version or snapshot
   repair an installed version  checks every file again and fixes broken ones
   delete a version or modpack  removes the ones you do not need anymore
   Settings
   Exit
◆  Choose version:              type to search, [back] goes to the start
```

- **Profiles** keep a username (3 to 16 letters, numbers, `_`) and memory (1 to 32 GB).
- After installing a version, the launcher asks **Play now?**
- When the game closes, the launcher goes back to the start. If something goes wrong (no internet, wrong Java, a game crash), it shows why and waits for **Enter** before going back.
- **Delete** asks before removing anything. For a version it also asks if its worlds and mods should go too; a modpack is removed with everything inside it. The list stays open so you can delete more, until you pick **[back]**.
- **Settings** also stay open after saving, so you can change several at once.
- **Offline mode:** singleplayer and offline-mode servers work; Realms and online servers do not.

---

## Modpacks

**From Modrinth, inside the launcher:**

1. Choose **run a modpack**, then **[+] download a modpack**.
2. Write a Minecraft version (or leave it empty for any) and search by name.
3. Pick the modpack and its version. All its mods are downloaded for you.

**Other ways**, both go in **`.minecraft/modpacks/`** and then show up in **run a modpack**:

- A `.mrpack` file from [modrinth.com](https://modrinth.com/modpacks). It is opened into a folder the next time you open the list.
- The folder of an installed CurseForge modpack (in the CurseForge app, right-click the modpack → **Open Folder**). The zip from the CurseForge website does not work, it has no mods inside.

The launcher reads which Minecraft and mod loader version the modpack needs and starts it right away. If something is missing, it lists what to install with the link and the folder to use. A folder that does not say what it needs asks you to pick a version. The game runs inside the modpack folder, so its mods, configs, resource packs, and worlds stay there.

Big modpacks need a lot of memory: use a profile with **8 GB or more**.

---

## Mod loaders

1. Install the base version with the launcher (for example `1.20.1`).
2. Run the official [Fabric](https://fabricmc.net/use/installer/), [Forge](https://files.minecraftforge.net/), or [NeoForge](https://neoforged.net/) installer, choose **Install client**, and set the folder to the **`.minecraft` inside the launcher folder**.
3. The new version shows up in **run an installed version**.

Run the Forge installer with the Java that matches the game, or it fails with `Processor failed, invalid outputs`: Java **8** for 1.16.5 and older, **17** for 1.17 to 1.20.4, **21** for 1.20.5 to 1.21.x, **25** for 26.x.

---

## Java

The launcher picks the exact Java each version needs from `/usr/lib/jvm` (Linux), `C:\Program Files\Eclipse Adoptium` (Windows), or `.minecraft/runtime`. If it is missing or broken, it offers to download it from Mojang (the same Java the official launcher uses) into `.minecraft/runtime/`.

---

## Settings

Choose **Settings** in the menu, or edit `settings.json` next to the launcher.

| Setting | Default | What it does |
|---|---|---|
| `JAVA_PATH` | `java` | Java used when the exact version is not found |
| `AUTO_UPDATE` | `1` | Check for a new launcher version at startup, `0` turns it off |
| `LIBRARY_FILES_DOWNLOAD_LIMIT` | `8` | Library files downloaded at the same time |
| `MOD_DOWNLOAD_LIMIT` | `16` | Modpack mods downloaded at the same time |
| `ASSET_DOWNLOAD_LIMIT` | `16` | Asset files downloaded at the same time |
| `INTRO_ANIMATION_TIME` | `1000` | Intro rainbow in ms, `0` turns it off |
| `OUTRO_ANIMATION_TIME` | `1000` | "Yo Have Fun" rainbow in ms, `0` turns it off |
| `BAR_SIZE` | `20` | Progress bar width |
| `BAR_RENDERING_DELAY` | `16` | Progress bar redraw time in ms |
| `MARGIN_LEFT` | `4` | Left margin, `0` to `40` |
| `MARGIN_TOP` | `2` | Top margin, `0` to `20` |
| `VERSIONS_SHOWN_LIMIT` | `8` | Versions shown in the list at once, from `5` |

---

## Files

```
simple-minecraft-launcher/
├── minecraft-verision-installer.js   the launcher
├── install.sh / install.bat          setup
├── run.sh / run.bat                  start
├── profiles.json / settings.json     made on first run
└── .minecraft/
    ├── versions/      game versions
    ├── instances/     worlds, mods, and settings for each version
    ├── modpacks/      modpack folders and .mrpack files
    ├── runtime/       Java downloaded by the launcher
    ├── libraries/ assets/   shared game files
    └── verified.json  files already checked, so later starts are fast
```

To remove a version or modpack, use **delete a version or modpack** in the menu.

If you move the launcher folder, the shortcut icon stays, but the shortcut itself may stop working; run the setup script again and answer yes only to the shortcut question.

---

## Troubleshooting

- **`Could not download ...`**: no internet or Mojang did not answer. Try again; finished files are kept.
- **`needs Java <n>, but you have Java <m>`**: pick the version again and say yes to the Java download.
- **`<version> needs <base>`** or **`<modpack> needs <loader>`**: install the version or mod loader named in the message.
- **A version crashes for no clear reason**: start it again, a crash makes the next launch check every file. If it still crashes, use **repair an installed version**.
- **`could not find java.dll`** (Windows): a folder in the launcher path ends with a space, or the folder is inside OneDrive. Move the launcher folder to a normal place like `C:\Users\<you>\games`.
- **`node: error while loading shared libraries`** (Arch / CachyOS): the system is only partly updated; run `sudo pacman -Syu`.
- **`profiles.json` or `settings.json` has a mistake in it**: fix the file or delete it.
