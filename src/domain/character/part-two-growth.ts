import type { EquipmentProfile } from "./equipment-parser.ts";
import { gearValues } from "../../data/part-two-growth.ts";

export const grades = ["최하", "하", "중", "상", "최상"];
export const primary = "힘 / 민첩 / 지능";
export const weaponSlots = ["무기", "완갑", "성물", "인장"];
export const isRelic = (slot: string) => slot === "인장" || slot === "성물";
export const isAccessory = (slot: string) =>
  isRelic(slot) || ["목걸이", "귀걸이", "반지", "팔찌"].includes(slot);
export const gearLevels = Array.from({ length: 6 }, (_, i) => 1800 + i * 5);
const slotName = (slot: string) => (slot === "어깨" ? "견갑" : slot);

// The same item-level ratio occurs across all observed tiers of 견갑.
export function gearBase(slot: string, level: number) {
  const row = gearValues[slotName(slot)],
    index = gearLevels.indexOf(level);
  if (!row || index < 0) return null;
  const value = row[index];
  if (value != null) return { value, estimated: false };
  const from = row[index - 1] != null ? index - 1 : index + 1;
  const scale = gearValues.견갑;
  return {
    value: Math.round((row[from]! * scale[index]!) / scale[from]!),
    estimated: true,
  };
}

const weaponAmp: Record<number, number> = {
  16: 1328,
  20: 1830,
  21: 1990,
  22: 2155,
  23: 2324,
  25: 2679,
};
const armorAmp: Record<number, number> = {
  8: 200,
  15: 405,
  18: 524,
  19: 566,
  20: 609,
  21: 662,
  22: 717,
  23: 774,
  24: 832,
  25: 892,
};
export function amplification(slot: string, level: number) {
  if (isAccessory(slot) || !Number.isInteger(level)) return null;
  const row = weaponSlots.includes(slot) ? weaponAmp : armorAmp;
  if (row[level] != null) return { value: row[level], estimated: false };
  const keys = Object.keys(row).map(Number);
  const lo = keys.filter((x) => x < level).at(-1),
    hi = keys.find((x) => x > level);
  if (lo == null || hi == null) return null;
  return {
    value: Math.round(
      row[lo] + ((row[hi] - row[lo]) * (level - lo)) / (hi - lo),
    ),
    estimated: true,
  };
}

// Slot passive and the three rolled magic lines are independent.
export function phasePercent(slot: string, phase: number) {
  const values = isRelic(slot)
    ? [0, 23, 47, 70, 93, 116, 140, 163, 186, 209, 233]
    : [0, 8, 16, 23, 31, 39, 47, 54, 62, 70, 78];
  return isAccessory(slot) && values[phase - 1] != null
    ? values[phase - 1] / 100
    : null;
}
type Scale = Record<string, (number | null)[]>;
const accessoryMagic: Scale = {
  "스킬 피해 지원": [3, 4, 5, 12, null],
  "스킬 위력 지원": [null, 5, null, 12, 17],
  "스킬 위력": [11, 15, 18, 37, 50],
  "스킬 피해": [8, 11, 14, 37, 50],
  "기본 공격력": [170, 230, 280, null, 1080],
  [primary]: [850, 1130, 1410, 2830, null],
  "최대 마나": [4, null, 6, null, null],
  "물리 방어력": [90, 120, 160, 320, null],
  "마법 방어력": [90, 120, 160, 320, null],
};
const relicMagic: Scale = {
  "스킬 피해 지원": [8, null, 14, null, null],
  "스킬 위력": [33, 45, 56, 111, 150],
  "스킬 피해": [24, 32, 40, 111, 150],
  "기본 공격력": [520, 690, 860, null, 3250],
  [primary]: [2550, 3400, null, 8500, 17000],
  "최대 마나": [12, null, null, 40, null],
  "물리 방어력": [290, 380, 480, 960, null],
  "마법 방어력": [290, 380, 480, 960, null],
};
export const magicTable = (slot: string) =>
  isRelic(slot) ? relicMagic : accessoryMagic;
export function magicValue(
  slot: string,
  name: string,
  grade: number,
  phase: number,
) {
  const base = magicTable(slot)[name]?.[grade];
  if (base == null || phasePercent(slot, phase) == null) return null;
  // Inferred from profile values. Integer arithmetic preserves truncation at boundaries.
  return (
    Math.floor((base * (100 + 15 * (phase - 1))) / 100) /
    (name.startsWith("스킬") ? 100 : 1)
  );
}
export function polishTable(slot: string, index: number): Scale {
  const major = weaponSlots.includes(slot),
    special = index === 2 || index === 4;
  const range = (min: number, max: number, flash: number, percent = false) =>
    [
      ...Array.from({ length: 6 }, (_, i) =>
        Math.floor(((5 - i) * min + i * max) / 5),
      ),
      flash,
    ].map((v) => (percent ? v / 100 : v));
  const options: Scale = {
    "무기 공격력": special
      ? major
        ? range(40, 80, 120, true)
        : range(13, 26, 40, true)
      : major
        ? range(30, 60, 90, true)
        : range(10, 20, 30, true),
    "기본 공격력": major ? range(600, 1200, 1800) : range(200, 400, 600),
  };
  if (special)
    options[isAccessory(slot) ? "숙련도" : "극대화"] = major
      ? range(15, 30, 45)
      : range(5, 10, 15);
  else
    options[primary] = major
      ? range(3900, 7800, 11700)
      : range(1300, 2600, 3900);
  options["최대 마나"] = special
    ? major
      ? range(19, 48, 72)
      : range(6, 16, 24)
    : major
      ? range(9, 24, 36)
      : range(3, 8, 12);
  options["최대 생명력"] = special
    ? major
      ? range(1000, 2000, 3000)
      : range(330, 660, 1000)
    : major
      ? range(500, 1000, 1500)
      : range(160, 330, 500);
  options["무력화 피해"] = special
    ? major
      ? range(33, 67, 100, true)
      : range(11, 22, 33, true)
    : major
      ? range(17, 33, 50, true)
      : range(5, 11, 17, true);
  return options;
}
export type GrowthRow = {
  index: number;
  name: string;
  value: number;
  percent: boolean;
};
export function readGrowth(item: EquipmentProfile) {
  const growth = item.growth;
  const lines = growth?.lines ?? [];
  let section = "base";
  let phaseHeader = -1,
    polishHeader = -1,
    honingHeader = -1,
    magicHeader = -1;
  const base: GrowthRow[] = [],
    magic: GrowthRow[] = [],
    polish: GrowthRow[] = [];
  let amp: GrowthRow | undefined, phaseBonus: GrowthRow | undefined;
  for (const [index, line] of lines.entries()) {
    if (/^\[?기본 효과/.test(line)) section = "base";
    else if (/^\[?추가 효과/.test(line)) section = "extra";
    else if (/^\[?재련\]?\s*\d/.test(line)) {
      section = "honing";
      honingHeader = index;
    } else if (/^\[?연마\]?\s*\d/.test(line)) {
      section = "polish";
      polishHeader = index;
    } else if (/^(?:\[?마력 주입\]?\s*)?위상\s*\d/.test(line)) {
      section = "phase";
      phaseHeader = index;
    } else if (/^위상 기본 효과/.test(line)) section = "phase";
    else if (/^\[?마력 주입 효과/.test(line)) {
      section = "magic";
      magicHeader = index;
    }
    const m = line.match(/^(.+?)\s*\+\s*([\d,.]+)(%)?(?:\s*\([가-힣]+\))?$/);
    if (!m) continue;
    const name = m[1]
      .trim()
      .replace(/^힘\s*\/\s*민첩\s*\/\s*지능$/, primary)
      .replace(/^(기본|무기)공격력/, "$1 공격력");
    const row = {
      index,
      name,
      value: Number(m[2].replaceAll(",", "")),
      percent: !!m[3],
    };
    if (
      section === "base" &&
      ["힘", "민첩", "지능", "무기 공격력"].includes(name) &&
      !row.percent
    )
      base.push(row);
    else if (section === "magic" && magic.length < 3) magic.push(row);
    else if (section === "polish" && polish.length < 5) polish.push(row);
    else if (section === "phase" && name === "기본 공격력" && row.percent)
      phaseBonus = row;
    else if (name === "공격 증폭력") amp = row;
  }
  return {
    base,
    magic,
    polish,
    amp,
    phaseBonus,
    phaseHeader,
    magicHeader,
    polishHeader,
    honingHeader,
    phase: growth?.phase ?? 0,
    honing: growth?.honing ?? growth?.enhanceLevel ?? 0,
    level: Number(item.itemLevel?.replaceAll(",", "") ?? 0),
  };
}
export type GrowthChange =
  | { type: "level" | "phase" | "honing"; level: number }
  | { type: "polish" | "magic"; index: number; name: string; rank: number };

export function magicRank(slot: string, row: GrowthRow, phase: number) {
  return grades.findIndex(
    (_, i) => magicValue(slot, row.name, i, phase) === row.value,
  );
}
const text = (name: string, value: number, percent = false) =>
  name + " +" + (percent ? value.toFixed(2) + "%" : value);
export function editGrowth(
  item: EquipmentProfile,
  action: GrowthChange,
): EquipmentProfile {
  if (!item.growth) return item;
  const shape = readGrowth(item),
    slot = item.slot,
    lines = [...item.growth.lines];
  const growth = { ...item.growth, lines, simulated: true };
  const next = { ...item, growth };
  switch (action.type) {
    case "level": {
      const data = gearBase(slot, action.level);
      if (!data || !shape.base.length || shape.level === action.level)
        return item;
      next.itemLevel = String(action.level);
      for (const row of shape.base)
        lines[row.index] = text(row.name, data.value);
      next.baseStats = item.baseStats.map((x) =>
        x.replace(/^(힘|민첩|지능)\s*\+?[\d,]+$/, (_, n) =>
          text(n, data.value),
        ),
      );
      const i = lines.findIndex((x) => /아이템\s*레벨\s*[\d,.]+/.test(x));
      if (i >= 0)
        lines[i] = lines[i].replace(
          /(아이템\s*레벨\s*)[\d,.]+/,
          (_, prefix) => prefix + action.level,
        );
      break;
    }
    case "honing": {
      const result = amplification(slot, action.level);
      if (!result || !shape.amp || shape.honing === action.level) return item;
      growth.honing = action.level;
      if (shape.honingHeader >= 0)
        lines[shape.honingHeader] = "[재련] " + action.level + "단계";
      lines[shape.amp.index] = text("공격 증폭력", result.value);
      break;
    }
    case "phase": {
      const value = phasePercent(slot, action.level);
      if (
        value == null ||
        !shape.phase ||
        shape.phase === action.level ||
        shape.phaseHeader < 0
      )
        return item;
      for (const row of shape.magic) {
        const rank = magicRank(slot, row, shape.phase);
        const known = magicValue(slot, row.name, rank, action.level);
        // A source line without a verified grade can still be scaled when the
        // original (integer or hundredth) seed reproduces its exact display value.
        const units = row.percent ? 100 : 1;
        const seed = Math.ceil(
          (Math.round(row.value * units) * 100) /
            (100 + 15 * (shape.phase - 1)),
        );
        if (
          known == null &&
          Math.floor((seed * (100 + 15 * (shape.phase - 1))) / 100) !==
            Math.round(row.value * units)
        )
          return item;
        const converted =
          known ??
          Math.floor((seed * (100 + 15 * (action.level - 1))) / 100) / units;
        lines[row.index] = text(row.name, converted, row.percent);
      }
      growth.phase = action.level;
      lines[shape.phaseHeader] = "[마력 주입] 위상 " + action.level + "단계";
      if (shape.phaseBonus)
        lines[shape.phaseBonus.index] = text("기본 공격력", value, true);
      else
        lines.splice(
          shape.phaseHeader + 1,
          0,
          "위상 기본 효과",
          text("기본 공격력", value, true),
        );
      break;
    }
    case "magic": {
      const { name, rank, index } = action;
      const row = shape.magic[index],
        value = magicValue(slot, name, rank, shape.phase);
      if (
        value == null ||
        index < 0 ||
        index > 2 ||
        index > shape.magic.length ||
        !Number.isInteger(index)
      )
        return item;
      const formatted = text(name, value, name.startsWith("스킬"));
      if (row) lines[row.index] = formatted;
      else if (shape.magicHeader >= 0)
        lines.splice(
          (shape.magic.at(-1)?.index ?? shape.magicHeader) + 1,
          0,
          formatted,
        );
      else return item;
      break;
    }
    case "polish": {
      const { name, rank, index } = action;
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index > 4 ||
        index > shape.polish.length
      )
        return item;
      const row = shape.polish[index];
      let count = shape.polish.length;
      if (!name && row && index === count - 1) {
        lines.splice(row.index, 1);
        count--;
      } else {
        const value = polishTable(slot, index)[name]?.[rank];
        if (value == null) return item;
        const formatted = text(
          name,
          value,
          name === "무기 공격력" || name === "무력화 피해",
        );
        if (row) lines[row.index] = formatted;
        else {
          if (shape.polishHeader < 0) lines.push("[연마] 1단계");
          const last =
            shape.polish.at(-1)?.index ??
            lines.findIndex((x) => /^\[?연마\]?\s*\d/.test(x));
          lines.splice(last + 1, 0, formatted);
          count++;
        }
      }
      growth.polishing = count;
      if (shape.polishHeader >= 0)
        lines[shape.polishHeader] = "[연마] " + count + "단계";
      break;
    }
  }
  return next;
}
