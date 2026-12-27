export type AttackSettings = {
  companionPercent?: number;
  azenaMode?: "auto" | "on" | "off";
};

export const pet = { primaryPercent: 1, basePercent: 1 } as const;

export function normalizeAttackSettings(
  value: AttackSettings | null,
): AttackSettings {
  const companion = value?.companionPercent;
  return {
    companionPercent:
      typeof companion === "number" &&
      Number.isFinite(companion) &&
      companion >= 0
        ? companion
        : undefined,
    azenaMode:
      value?.azenaMode === "on" || value?.azenaMode === "off"
        ? value.azenaMode
        : "auto",
  };
}

export type AttackInputs = {
  equipmentPrimary: number;
  expedition: number;
  cards: number;
  avatarPercent: number;
  banquetPercent: number;
  weaponFlat: number;
  weaponPercent: number;
  baseFlat: number;
  amplification: number;
  gemPercent: number;
  phasePercent: number;
  companionPercent: number;
  coreFlat: number;
  corePercent: number;
  gridGemPercent: number;
};

export function equipmentAttack(input: AttackInputs, azena: boolean) {
  const primary =
    (477 +
      input.expedition +
      input.cards +
      input.equipmentPrimary +
      (azena ? 6000 : 0)) *
    (1 +
      (input.avatarPercent + pet.primaryPercent + input.banquetPercent) / 100);
  const weapon = input.weaponFlat * (1 + input.weaponPercent / 100);
  const increase =
    input.gemPercent +
    input.phasePercent +
    pet.basePercent +
    input.companionPercent;
  const base =
    (Math.sqrt((primary * weapon) / 6) + input.baseFlat) *
    (1 + input.amplification / 14000) *
    (1 + increase / 100);
  const final = Math.floor(
    (base + input.coreFlat) *
      (1 + (input.corePercent + input.gridGemPercent) / 100),
  );
  return { primary, weapon, increase, base, final };
}

export function detectAzena(
  observed: number | null,
  input: AttackInputs | null,
) {
  // Tooltip is displayed as an integer. Permit truncation or rounding only.
  const off = input && equipmentAttack(input, false).base;
  const on = input && equipmentAttack(input, true).base;
  const matches = (candidate: number | null) =>
    observed !== null &&
    candidate !== null &&
    Math.abs(observed - candidate) < 1;
  const detected = matches(on) === matches(off) ? null : matches(on);
  return { observed, off, on, detected };
}
