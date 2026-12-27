import {
  normalizeAttackSettings,
  type AttackSettings,
} from "../domain/combat/part-two-attack.ts";

import { SIMULATOR_PREFIX } from "./simulator-storage.ts";

function settingsKey(name: string) {
  return SIMULATOR_PREFIX + "attack:" + name.trim().toLocaleLowerCase("ko-KR");
}

export function loadAttackSettings(name: string) {
  try {
    const data = localStorage.getItem(settingsKey(name));
    return normalizeAttackSettings(data ? JSON.parse(data) : null);
  } catch {
    return normalizeAttackSettings(null);
  }
}

export function saveAttackSettings(name: string, settings: AttackSettings) {
  localStorage.setItem(
    settingsKey(name),
    JSON.stringify(normalizeAttackSettings(settings)),
  );
}
