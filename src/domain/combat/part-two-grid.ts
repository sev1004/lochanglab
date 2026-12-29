import {
  GLAVIER_ORDER_CORE_OPTIONS,
  mapArkGrid,
  type ArkGridProfile,
  type ArkGridCoreProfile,
  type ArkEffectProfile,
} from "../character/character-systems-parser.ts";
import { ARK_GRID_ORDER_CORE_CATALOG, ARK_GRID_ORDER_CORE_TYPES, arkGridOrderCoreNumber } from "../../data/ark-grid-order-core-catalog.ts";
import type { CharacterProfile } from "../character/character-mapper.ts";
import { observedGrid } from "../../data/part-two-observed.ts";
export const gridOptions = [
  ...GLAVIER_ORDER_CORE_OPTIONS,
  [
    "현란한 공격",
    "안정적인 공격",
    "재빠른 공격",
    "신념의 강화",
    "흐르는 마나",
    "불굴의 강화",
  ],
  [
    "불타는 일격",
    "흡수의 일격",
    "부수는 일격",
    "낙인의 흔적",
    "강철의 흔적",
    "치명적인 흔적",
  ],
  ["공격", "무기", "구원", "생명", "속도", "방어"],
];
export const gridGems = ["추가 피해", "공격력", "보스 피해"] as const;
export type GridGem = (typeof gridGems)[number];
const hundredths: Record<GridGem, number> = {
  "추가 피해": 970,
  공격력: 650,
  "보스 피해": 1300,
};
// 13623: attack and boss at 120. The additional rate and truncation match
// the previous additional table and 21 profile totals (2026-12-28).
export function gridObservation(kind: GridGem, level: number) {
  return level === 0 ? 0 : observedGrid[kind + ":" + level];
}
export function gridGemPercent(kind: GridGem, level: number) {
  const observed = gridObservation(kind, level);
  if (observed != null) return observed;
  return (
    Math.floor(
      (hundredths[kind] * Math.min(120, Math.max(0, Math.trunc(level)))) / 120,
    ) / 100
  );
}
const matches = (name: string, kind: GridGem) =>
  name.replaceAll(" ", "") === kind.replaceAll(" ", "");
export function gridGem(grid: ArkGridProfile, kind: GridGem) {
  return grid.effects.find((x) => matches(x.name, kind));
}
export function setGridGem(
  p: CharacterProfile,
  kind: GridGem,
  level: number,
): CharacterProfile {
  if (!Number.isInteger(level) || level < 0 || level > 120) return p;
  const grid = p.arkGrid;
  const original = gridGem(mapArkGrid(p.raw.arkGrid, true), kind);
  const current = gridGem(grid, kind);
  if ((current?.level ?? 0) === level) return p;
  const description =
    kind + " +" + gridGemPercent(kind, level).toFixed(2) + "%";
  const next: ArkEffectProfile | undefined =
    (original?.level ?? 0) === level
      ? original
      : {
          id: current?.id ?? "grid-" + kind,
          name: kind,
          level,
          description,
          tooltip: description,
          grade: current?.grade ?? null,
          icon: current?.icon ?? null,
        };
  const effects = grid.effects.filter((x) => !matches(x.name, kind));
  if (next)
    effects.splice(
      current ? grid.effects.indexOf(current) : effects.length,
      0,
      next,
    );
  return { ...p, arkGrid: { ...grid, effects } };
}
export function gridSlots(grid: ArkGridProfile) {
  const slots = Array<ArkGridCoreProfile | undefined>(6).fill(undefined);
  const others: ArkGridCoreProfile[] = [];
  for (const core of grid.cores) {
    const slot = gridOptions.findIndex((names) => names.includes(core.name));
    if (slot >= 0 && !slots[slot]) slots[slot] = core;
    else others.push(core);
  }
  for (const core of others) {
    const index = core.index;
    const slot =
      index != null && index >= 0 && index < 6 && !slots[index]
        ? index
        : slots.findIndex((x) => !x);
    if (slot >= 0) slots[slot] = core;
  }
  return slots;
}
type Patch = Partial<Pick<ArkGridCoreProfile, "name" | "grade" | "point">>;
export function setGridCore(
  p: CharacterProfile,
  slot: number,
  patch: Patch,
): CharacterProfile {
  if (
    !gridOptions[slot] ||
    (patch.point != null &&
      (!Number.isInteger(patch.point) || patch.point < 0 || patch.point > 20))
  )
    return p;
  const slots = gridSlots(p.arkGrid);
  const current = slots[slot];
  const original = gridSlots(mapArkGrid(p.raw.arkGrid, true))[slot];
  if (
    patch.name !== undefined &&
    !gridOptions[slot].includes(patch.name) &&
    patch.name !== original?.name &&
    patch.name !== ""
  )
    return p;
  const name = patch.name ?? current?.name;
  const grade = patch.grade ?? current?.grade ?? original?.grade ?? "고대";
  const same = original?.name === name && original?.grade === grade;
  const source = current ?? original;
  slots[slot] = name
    ? {
        ...source,
        id: source?.id ?? "manual-core-" + slot,
        index: source ? source.index : slot,
        name,
        grade,
        level: null,
        point: patch.point ?? source?.point ?? 0,
        icon: source?.icon ?? null,
        description: same ? (original?.description ?? null) : null,
        tooltip: same ? (original?.tooltip ?? null) : null,
      }
    : undefined;
  const numbers = slots
    .slice(0, 3)
    .map((x) => x && arkGridOrderCoreNumber(x.name));
  const shorthand = numbers.every(Boolean) ? numbers.join("") : null;
  const cores = slots.filter((x): x is ArkGridCoreProfile => !!x);
  return {
    ...p,
    partTwo:
      slot === 5 && p.partTwo?.attackCore20
        ? { ...p.partTwo, attackCore20: false }
        : p.partTwo,
    arkGrid: { ...p.arkGrid, cores, shorthand },
  };
}

export const pinnaclePresets = [
  { code: "222", label: "연격", cycle: "연격" },
  { code: "333", label: "창식이", cycle: "청맹적" },
  { code: "113", label: "적기", cycle: "청맹적" },
  { code: "122", label: "적기", cycle: "청맹적" },
] as const;

// 절정 222와 절제 222는 같은 코어 번호를 쓰므로 프리셋 키를 분리한다.
export const controlPresets = [
  { code: "절제222", grid: "222", label: "절제", cycle: "횟수" },
  { code: "232", grid: "232", label: "절제", cycle: "횟수" },
  { code: "112", grid: "112", label: "절제", cycle: "횟수" },
  { code: "절제333", grid: "333", label: "절제", cycle: "횟수" },
] as const;
export type ControlCode = typeof controlPresets[number]["code"];
export const combatPresets = [
  ...pinnaclePresets.map(p => ({ ...p, grid: p.code })),
  ...controlPresets,
];
export function isControlPreset(code: string): code is ControlCode {
  return controlPresets.some(p => p.code === code);
}
export function starterForGrid(style: string, grid: string | null) {
  return combatPresets.find(p => p.grid === grid && (p.label === "절제") === (style === "절제"))?.code ?? null;
}

export function pinnaclePreset(p: CharacterProfile, code: typeof pinnaclePresets[number]["code"]) {
  return presetCores(p, "절정", code);
}

export function presetCores(p: CharacterProfile, style: "절정" | "절제", code: string) {
  const slots = gridSlots(p.arkGrid);
  if (slots.slice(0, 3).some(core => !core?.grade || core.point == null)) return null;
  return ARK_GRID_ORDER_CORE_TYPES.reduce((current, type, index) => {
    const definition = ARK_GRID_ORDER_CORE_CATALOG.find(core =>
      core.classEngraving === style && core.type === type && core.number === Number(code[index]));
    if (!definition || slots[index]?.name === definition.name) return current;
    return setGridCore(current, index, { name: definition.name });
  }, p);
}
