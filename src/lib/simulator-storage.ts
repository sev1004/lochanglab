const APP_PREFIX = "glavier-dps-simulator:";
export const SIMULATOR_PREFIX = APP_PREFIX + "v16:";

// Authentication is independent of character and combat settings.
export function clearLegacySettings(storage: Storage) {
  for (const key of ["latest-character", "saved-settings", "user-cycle-presets"]) {
    storage.removeItem(APP_PREFIX + key);
  }
  for (let i = storage.length - 1; i >= 0; i--) {
    const key = storage.key(i);
    if (key?.startsWith(APP_PREFIX + "v15:attack:")) storage.removeItem(key);
  }
}
