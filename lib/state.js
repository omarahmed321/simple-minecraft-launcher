// values worked out when the launcher starts that every file reads or changes
export const state = {
  // files that already passed sha1 with their size and time so they are not hashed again
  verified: {},
  // settings.json as it is on disk, the settings menu edits it
  savedSettings: {},
  // settings.json after the defaults and checks, what the launcher really uses
  settings: {},
  // the version list asked for early so install does not wait
  manifestPromise: null,
};
