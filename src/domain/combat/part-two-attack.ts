export type AttackSettings = {
  companionPercent?: number;
  azenaMode?: "auto" | "on" | "off";
};

export const pet = { primaryPercent: 1, basePercent: 1 } as const;

// Only the lookup correction persists across searches. Growth belongs to
// the edited setup and is expressed in percentage points of base attack.
export const maxCompanionPercent = 12.3;
export function companionGrowth(value: number | undefined, original: number) {
  if (!value || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(value, Math.max(0, Number((maxCompanionPercent - original).toFixed(2))));
}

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

export const attackFoods = {
  specialSkewer: { name:"[특선] 명장의 직화 꼬치구이 정식", effect:"무공 +2%", weapon:2, primary:0 },
  steak: { name:"[일품] 거장의 채끝 스테이크 정식", effect:"힘민지 +12,000", weapon:0, primary:12000 },
  skewer: { name:"[진미] 명장의 직화 꼬치구이", effect:"무공 +1%", weapon:1, primary:0 },
} as const;
export type AttackFood = keyof typeof attackFoods;
export function isAttackFood(value:unknown): value is AttackFood {
  return typeof value==="string" && Object.hasOwn(attackFoods,value);
}
export function withFood(input:AttackInputs, food:unknown) {
  if (!isAttackFood(food)) return input;
  const bonus=attackFoods[food];
  return {...input,equipmentPrimary:input.equipmentPrimary+bonus.primary,weaponPercent:input.weaponPercent+bonus.weapon};
}

export function equipmentAttack(input: AttackInputs, azena: boolean) {
  // Preserve fractions per item. Use the displayed integer stats for attack.
  const primary = Math.floor(
    (477 +
      input.expedition +
      input.cards +
      input.equipmentPrimary +
      (azena ? 6000 : 0)) *
      (1 +
        (input.avatarPercent + pet.primaryPercent + input.banquetPercent) /
          100) +
      1e-8,
  );
  const weapon = Math.floor(
    input.weaponFlat * (1 + input.weaponPercent / 100) + 1e-8,
  );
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

export function inferGrowthBuffs(
  observed: number | null, input: AttackInputs | null, finalAttack: number | null = null,
) {
  if (!input || (observed == null && !(finalAttack != null && finalAttack > 0))) return null;
  const candidates = input.banquetPercent ? [input.banquetPercent] : [0, 4, 5];
  const matches: {azena:boolean;banquetPercent:number;food?:AttackFood}[]=[];
  for (const banquetPercent of candidates) {
    for (const choice of ["none","azena",...Object.keys(attackFoods)]) {
      const azena=choice==="azena";
      const {base,final}=equipmentAttack(withFood({...input,banquetPercent},choice),azena);
      // If the base tooltip is absent require an exact integer match after
      // applying the original attack core and grid gems, never the edited set.
      const match = observed == null ? final === finalAttack : Math.abs(base - observed) < 1;
      if (match) matches.push({azena,banquetPercent,...(isAttackFood(choice)?{food:choice}:{})});
    }
  }
  return matches.length === 1 ? matches[0] : null;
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

// Both displayed attack values are integers. Search their joint preimage, not
// a single rounded inverse, and keep the unreported roster sum unattributed.
export function missingPrimaryRange(input: AttackInputs, observed: number, final: number) {
  if (!(observed > 0 && final > 0 && input.weaponFlat > 0)) return null;
  const at = (extra: number) => equipmentAttack({
    ...input, equipmentPrimary: input.equipmentPrimary + extra,
  }, false);
  const first = (above: boolean) => {
    const reached = (extra: number) => {
      const a = at(extra);
      return above ? Math.floor(a.base) > observed || a.final > final
        : Math.floor(a.base) >= observed && a.final >= final;
    };
    let low = 0, high = 1;
    while (!reached(high)) {
      high *= 2;
      if (!Number.isSafeInteger(high)) return null;
    }
    while (low < high) {
      const mid = low + Math.floor((high - low) / 2);
      if (reached(mid)) high = mid;
      else low = mid + 1;
    }
    return low;
  };
  const min = first(false), end = first(true);
  if (min == null || end == null || min >= end) return null;
  // Larger residuals could also include food or a banquet. Never silently
  // assign those to roster stats or apply the same buff a second time.
  if (end > 6000 || (!input.banquetPercent &&
      equipmentAttack({...input, banquetPercent:4}, false).base < observed + 1)) return null;
  return { min, max: end - 1 };
}
