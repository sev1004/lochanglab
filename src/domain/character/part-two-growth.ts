import type { EquipmentProfile } from "./equipment-parser.ts";
import {
  gradeStarts,
  slotFactors,
  starBonuses,
  weaponAmp,
  armorAmp,
  accessoryMagic,
  relicMagic,
  type Scale,
} from "../../data/part-two-growth.ts";
export { gradeStarts, starBonuses };

import {
  observedMagic,
  observedRelicGear,
} from "../../data/part-two-observed.ts";

export const grades = ["최하", "하", "중", "상", "최상"];
export const primary = "힘 / 민첩 / 지능";
export const weaponSlots = ["무기", "완갑", "성물", "인장"];
export const isRelic = (slot: string) => slot === "인장" || slot === "성물";
export const isAccessory = (slot: string) =>
  isRelic(slot) || ["목걸이", "귀걸이", "반지", "팔찌"].includes(slot);
const slotName = (slot: string) => (slot === "어깨" ? "견갑" : slot);
const estherLevels = {
  2: [1625, 1650, 1670, 1690, 1710, 1730],
  3: [1735, 1745, 1755, 1765, 1775, 1785],
  4: [1840, 1845, 1850, 1855, 1860, 1865],
};
export function ella(level: number) {
  return ([2, 3, 4] as const).find(n => estherLevels[n].includes(level));
}
export function equipmentLevels(
  item: Pick<EquipmentProfile, "grade" | "slot"> & { itemLevel?: string | null },
) {
  if (item.grade === "에스더") {
    const stage = item.itemLevel ? ella(Number(item.itemLevel.replaceAll(",", ""))) : 4;
    return item.slot === "무기" && stage ? [...estherLevels[stage]] : [];
  }
  const start = gradeStarts[item.grade];
  if (
    !Number.isInteger(start) ||
    !Object.hasOwn(slotFactors, slotName(item.slot))
  )
    return [];
  return Array.from({ length: 6 }, (_, i) => start + 5 * i);
}

export function gearBase(slot: string, level: number, grade = "고대") {
  if (!equipmentLevels({ slot, grade, itemLevel: String(level) }).includes(level)) return null;
  if (grade === "에스더" && level < 1675)
    return { value: level === 1625 ? 49646 : level === 1650 ? 62057 : 63101 };
  const name = slotName(slot);
  const observed =
    grade === "유물" ? observedRelicGear[name + ":" + level] : undefined;
  const base = weaponSlots.includes(name) ? 63000 : 105000;
  return {
    value:
      observed ??
      Math.floor(
        ((base * slotFactors[name]) / 100) * 1.15 ** ((level - 1675) / 25) +
          1e-6,
      ),
  };
}

export function amplification(slot: string, level: number) {
  if (
    isAccessory(slot) ||
    !Number.isInteger(level) ||
    !Object.hasOwn(slotFactors, slotName(slot))
  )
    return null;
  const value = (weaponSlots.includes(slot) ? weaponAmp : armorAmp)[level];
  return value == null ? null : { value };
}

export function phasePercent(slot: string, phase: number) {
  if (!isAccessory(slot) || !Number.isInteger(phase) || phase < 0 || phase > 11)
    return null;
  return (
    Math.round((Math.max(phase - 1, 0) * (isRelic(slot) ? 93 : 31)) / 4) / 100
  );
}
export const magicTable = (slot: string) =>
  isRelic(slot) ? relicMagic : accessoryMagic;
export function magicObservation(
  slot: string,
  name: string,
  grade: number,
  phase: number,
) {
  if (!isAccessory(slot)) return undefined;
  return observedMagic[
    [isRelic(slot) ? "보구" : "장신구", name, grade, phase].join(":")
  ];
}
export function magicValue(
  slot: string,
  name: string,
  grade: number,
  phase: number,
) {
  if (
    !isAccessory(slot) ||
    !Number.isInteger(grade) ||
    !Number.isInteger(phase)
  )
    return null;
  if (
    phase < 1 ||
    phase > 11 ||
    grade < 0 ||
    grade >= grades.length ||
    !Object.hasOwn(magicTable(slot), name)
  )
    return null;
  const observed = magicObservation(slot, name, grade, phase);
  if (observed != null) return observed;
  const base = magicTable(slot)[name]?.[grade];
  if (base == null || phasePercent(slot, phase) == null) return null;
  // LO4 and Loaup agree for all 990 combinations. Truncate in integer units.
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
  if (special) {
    const accessory = isAccessory(slot);
    const values = major ? range(15, 30, 45) : range(5, 10, 15);
    options[accessory ? "숙련도" : "극대화"] = values;
    options[accessory ? "성흔" : "가호"] = values;
  } else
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
  // Position in the five polish slots, independent of the tooltip line number.
  position?: number;
  name: string;
  value: number;
  percent: boolean;
};
export function readGrowth(item: EquipmentProfile) {
  const growth = item.growth;
  const lines = growth?.lines ?? [];
  let section = "base";
  let starIndex = -1,
    star = 0;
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
    if (/^장비\s*기본\s*효과$/.test(m[1].trim()) && m[3]) {
      starIndex = index;
      star = Number(m[2]);
      continue;
    }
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
    else if (section === "polish" && polish.length < 5) {
      polish.push({
        ...row,
        position: growth?.polishPositions?.[polish.length] ?? polish.length,
      });
    } else if (section === "phase" && name === "기본 공격력" && row.percent)
      phaseBonus = row;
    else if (name === "공격 증폭력") amp = row;
  }
  const level = Number(item.itemLevel?.replaceAll(",", "") ?? 0);
  const fromLevel = equipmentLevels(item).indexOf(level);
  const polishing =
    fromLevel >= 0 ? fromLevel : (growth?.polishing ?? polish.length);
  // Tooltips may already include the bonus. Keep unmodified raw values in the editor.
  if (star && base.length && !growth?.manualBase) {
    const raw = gearBase(item.slot, level, item.grade)?.value;
    if (raw)
      for (const row of base) {
        const adjusted = (raw * (100 + star)) / 100;
        if (row.value === Math.floor(adjusted) || row.value === adjusted)
          row.value = raw;
      }
  }
  return {
    base,
    star,
    starIndex,
    polishing,
    level,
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
  };
}

export function adjustedBase(value: number, star: number) {
  return (value * (100 + star)) / 100;
}

// Only replace the item's intrinsic stat lines. Repeated polish rolls, slot
// amplification, phase and magic are separate from the star modifier.
export function growthCombatLines(item: EquipmentProfile) {
  const lines = item.growth?.lines ?? [];
  if (!lines.some((line) => /^장비\s*기본\s*효과/.test(line))) return lines;
  const { base, star } = readGrowth(item);
  if (!star) return lines;
  const adjusted = [...lines];
  for (const row of base)
    adjusted[row.index] = text(row.name, adjustedBase(row.value, star));
  return adjusted;
}

export function observedStage(
  item: EquipmentProfile,
  type: "level" | "honing",
  level: number,
) {
  return (
    type === "level"
      ? gearBase(item.slot, level, item.grade)
      : amplification(item.slot, level)
  )?.value;
}
export type GrowthChange =
  | { type: "grade"; grade: string; ella?: 2 | 3 | 4 }
  | { type: "star" | "polishing"; level: number }
  | { type: "honing"; level: number; amount?: number }
  | { type: "phase"; level: number }
  | {
      type: "polish" | "magic";
      index: number;
      name: string;
      rank: number;
      amount?: number;
    };

export function magicRank(slot: string, row: GrowthRow, phase: number) {
  return grades.findIndex(
    (_, i) => magicValue(slot, row.name, i, phase) === row.value,
  );
}
const text = (name: string, value: number, percent = false) =>
  name + " +" + (percent ? value.toFixed(2) + "%" : value);
export function canPolish(item: EquipmentProfile) {
  return item.grade === "고대" ||
    (item.slot === "무기" && item.grade === "에스더" && readGrowth(item).level >= 1840);
}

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
  function setStar(percent: number) {
    const current = readGrowth(next);
    for (const row of current.base)
      lines[row.index] = text(row.name, row.value);
    const effect = text("장비 기본 효과", percent, true);
    if (current.starIndex >= 0) {
      if (percent) lines[current.starIndex] = effect;
      else {
        const hasHeader = /^\[?추가 효과/.test(
          lines[current.starIndex - 1] ?? "",
        );
        lines.splice(
          current.starIndex - Number(hasHeader),
          1 + Number(hasHeader),
        );
      }
    } else if (percent) {
      const start = lines.findIndex((line) =>
        /^\[?(?:재련|마력 주입|연마|위상)/.test(line),
      );
      lines.splice(start < 0 ? lines.length : start, 0, "추가 효과", effect);
    }
  }

  function setLevel(level: number) {
    const stage = equipmentLevels(next).indexOf(level);
    const amount = observedStage(next, "level", level);
    if (
      stage < 0 ||
      !amount ||
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      !shape.base.length
    )
      return false;
    delete growth.manualBase;
    next.itemLevel = String(level);
    for (const row of shape.base) lines[row.index] = text(row.name, amount);
    next.baseStats = item.baseStats.map((x) =>
      x.replace(/^(힘|민첩|지능)\s*\+?[\d,]+$/, (_, n) => text(n, amount)),
    );
    const idx = lines.findIndex((x) => /아이템\s*레벨\s*[\d,.]+/.test(x));
    if (idx >= 0)
      lines[idx] = lines[idx].replace(
        /(아이템\s*레벨\s*)[\d,.]+/,
        (_, p) => p + level,
      );
    growth.polishing = stage;
    return true;
  }

  // Preserve the rolled lines when previewing a lower level. A new slot
  // contributes no option until the user picks one.
  const rolls = Array.from(
    { length: 5 },
    (_, i) => growth.savedPolish?.[i] ?? "",
  );
  shape.polish.forEach((row, i) => {
    rolls[row.position ?? i] = lines[row.index];
  });
  function writePolish() {
    const indexes = [
      shape.polishHeader,
      ...shape.polish.map((row) => row.index),
    ].filter((i) => i >= 0);
    const pos = indexes[0] ?? lines.length;
    for (const i of indexes.reverse()) lines.splice(i, 1);
    const stage = growth.polishing ?? 0;
    const count = canPolish(next) ? stage : 0;
    const active = rolls.flatMap((line, i) => (line && i < count ? [i] : []));
    growth.polishPositions = active;
    if (stage)
      lines.splice(
        pos,
        0,
        "[연마] " + stage + "단계",
        ...active.map((i) => rolls[i]),
      );
    growth.savedPolish = rolls.some((line, i) => line && i >= count)
      ? rolls.map((line, i) => (i >= count ? line : ""))
      : undefined;
  }
  switch (action.type) {
    case "star":
      if (
        item.grade !== "고대" ||
        !shape.base.length ||
        !starBonuses.some((x) => x === action.level) ||
        shape.star === action.level
      )
        return item;
      setStar(action.level);
      growth.savedStar = undefined;
      break;
    case "grade":
    case "polishing": {
      if (action.type === "grade") {
        if (
          (item.grade === action.grade && (action.grade !== "에스더" || ella(shape.level) === (action.ella ?? 4))) ||
          !Object.hasOwn(gradeStarts, action.grade)
        )
          return item;
        next.grade = action.grade;
        if (next.grade === "에스더") {
          if (item.slot !== "무기") return item;
          next.itemLevel = String(estherLevels[action.ella ?? 4][0]);
        }
      }
      const stage = action.type === "grade" ? shape.polishing : action.level;
      if (!Number.isInteger(stage) || !setLevel(equipmentLevels(next)[stage]))
        return item;
      writePolish();
      if (action.type === "grade") {
        if (item.grade === "고대") growth.savedStar = shape.star;
        setStar(next.grade === "에스더" ? (canPolish(next) ? 10 : 0) : next.grade === "고대" ? (growth.savedStar ?? 0) : 0);
      }
      break;
    }
    case "honing": {
      const fixed = observedStage(item, "honing", action.level);
      const amount = action.amount ?? fixed;
      if (
        fixed == null ||
        amount == null ||
        !Number.isSafeInteger(amount) ||
        (action.level === 0 ? amount !== 0 : amount < 1) ||
        (shape.honing === action.level && shape.amp?.value === amount)
      )
        return item;
      growth.manualHoning = action.amount != null;
      growth.honing = action.level;
      const header = "[재련] " + action.level + "단계";
      if (shape.honingHeader >= 0) lines[shape.honingHeader] = header;
      const line = text("공격 증폭력", amount);
      if (shape.amp) lines[shape.amp.index] = line;
      else if (shape.honingHeader >= 0)
        lines.splice(shape.honingHeader + 1, 0, line);
      else
        lines.splice(
          shape.polishHeader < 0 ? lines.length : shape.polishHeader,
          0,
          header,
          line,
        );
      break;
    }
    case "phase": {
      const value = phasePercent(slot, action.level);
      if (value == null || shape.phase === action.level) return item;
      const header = "[마력 주입] 위상 " + action.level + "단계";
      if (!action.level) {
        growth.savedMagic = shape.magic.map((row) => lines[row.index]);
        growth.savedPhase = shape.phase;
        for (const row of [...shape.magic].reverse())
          lines.splice(row.index, 1);
        if (shape.phaseBonus)
          lines[shape.phaseBonus.index] = text("기본 공격력", 0, true);
        if (shape.phaseHeader >= 0) lines[shape.phaseHeader] = header;
        growth.phase = 0;
        break;
      }
      if (!shape.phase && growth.savedPhase && growth.savedMagic) {
        const prior = growth.savedPhase;
        const saved = [...growth.savedMagic];
        growth.savedPhase = undefined;
        growth.savedMagic = undefined;
        growth.phase = prior;
        const pos =
          shape.magicHeader >= 0
            ? shape.magicHeader + 1
            : shape.phaseHeader + 1;
        if (shape.phaseHeader >= 0)
          lines[shape.phaseHeader] = "[마력 주입] 위상 " + prior + "단계";
        if (shape.phaseBonus)
          lines[shape.phaseBonus.index] = text(
            "기본 공격력",
            phasePercent(slot, prior) ?? 0,
            true,
          );
        if (saved.length)
          lines.splice(
            pos,
            0,
            ...(shape.magicHeader < 0 ? ["마력 주입 효과"] : []),
            ...saved,
          );
        if (prior === action.level) return next;
        const restored = editGrowth(next, action);
        return restored === next ? item : restored;
      }
      for (const row of shape.magic) {
        const rank = magicRank(slot, row, shape.phase);
        const converted = magicValue(slot, row.name, rank, action.level);
        if (converted == null) return item;
        lines[row.index] = text(row.name, converted, row.percent);
      }
      growth.manualMagic = [];
      growth.phase = action.level;
      if (shape.phaseHeader < 0) {
        lines.splice(
          shape.polishHeader < 0 ? lines.length : shape.polishHeader,
          0,
          header,
          "위상 기본 효과",
          text("기본 공격력", value, true),
          "마력 주입 효과",
        );
      } else {
        lines[shape.phaseHeader] = header;
        if (shape.phaseBonus)
          lines[shape.phaseBonus.index] = text("기본 공격력", value, true);
        else
          lines.splice(
            shape.phaseHeader + 1,
            0,
            "위상 기본 효과",
            text("기본 공격력", value, true),
          );
      }
      break;
    }
    case "magic": {
      const { name, rank, index } = action;
      if (!isAccessory(slot) || !shape.phase || shape.phaseHeader < 0)
        return item;
      growth.manualMagic = (growth.manualMagic ?? []).filter(
        (i) => i !== index,
      );
      if (
        !name &&
        Number.isInteger(index) &&
        index >= 0 &&
        index === shape.magic.length - 1
      ) {
        lines.splice(shape.magic[index].index, 1);
        break;
      }
      const row = shape.magic[index],
        value = action.amount ?? magicValue(slot, name, rank, shape.phase);
      if (action.amount != null) {
        const unit = name.startsWith("스킬") ? 100 : 1;
        if (
          !Object.hasOwn(magicTable(slot), name) ||
          !Number.isFinite(action.amount) ||
          action.amount <= 0 ||
          action.amount > 99999999 ||
          Math.abs(action.amount * unit - Math.round(action.amount * unit)) >
            1e-7
        )
          return item;
        growth.manualMagic.push(index);
      }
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
      else {
        // A phase may have no option header yet. Keep the phase bonus separate.
        const start = shape.phaseBonus?.index ?? shape.phaseHeader;
        lines.splice(start + 1, 0, "마력 주입 효과", formatted);
      }
      break;
    }
    case "polish": {
      const { name, rank, index } = action;
      if (
        !canPolish(item) ||
        !Number.isInteger(index) ||
        index < 0 ||
        index > 4
      )
        return item;
      let stage = shape.polishing;
      if (!name) {
        if (!rolls[index] || index >= stage) return item;
        if (index === stage - 1) stage--;
        rolls[index] = "";
      } else {
        const choices = polishTable(slot, index);
        const value = Object.hasOwn(choices, name)
          ? choices[name][rank]
          : undefined;
        if (value == null || !Number.isInteger(rank)) return item;
        rolls[index] = text(
          name,
          value,
          name === "무기 공격력" || name === "무력화 피해",
        );
        stage = Math.max(stage, index + 1);
      }
      if (stage !== shape.polishing && !setLevel(equipmentLevels(next)[stage]))
        return item;
      growth.polishing = stage;
      writePolish();
      break;
    }
    default:
      return item;
  }
  return next;
}

export function canMaximizeGear(items: EquipmentProfile[], accessory: boolean) {
  const slots = accessory
    ? ["목걸이", "귀걸이", "귀걸이", "반지", "반지", "팔찌", "성물", "인장"]
    : ["무기", "완갑", "투구", "견갑", "상의", "하의", "장갑", "허리띠"];
  return items.length === slots.length && items.every(item => {
    const index = slots.indexOf(slotName(item.slot));
    if (index < 0 || !item.growth || !canPolish(item) ||
        (item.tier && item.tier !== 4) || !readGrowth(item).base.length) return false;
    slots.splice(index, 1);
    return true;
  });
}

export function maximizeOptions(item: EquipmentProfile) {
  if (!item.growth || !canPolish(item)) return item;
  const slot = item.slot;
  const accessory = isAccessory(slot);
  let next = readGrowth(item).polishing === 5 ? item :
    editGrowth(item, { type: "polishing", level: 5 });
  const shape = readGrowth(next);
  for (let index = 0; index < 5; index++) {
    const table = polishTable(slot, index);
    const name = index === 2 || index === 4
      ? (accessory ? "숙련도" : "극대화")
      : "무기 공격력";
    next = editGrowth(next, { type: "polish", index, name, rank: table[name].length - 1 });
  }
  if (accessory && shape.phase) {
    for (let index = 0; index < 3; index++) {
      const name = "스킬 위력";
      if (magicValue(slot, name, grades.length - 1, shape.phase) != null)
        next = editGrowth(next, { type: "magic", index, name, rank: grades.length - 1 });
    }
  }
  return next;
}
