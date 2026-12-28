import { alignTripods } from "../skill/glavier-skill-catalog.ts";
import { canEquipGem } from "../combat/part-two-loadout.ts";
import type {
  LostArkGem,
  LostArkGems,
  LostArkSkill,
} from "@/types/lostark-api";
import {
  ARK_GRID_ORDER_CORE_TYPES,
  arkGridOrderCoreNumber,
  arkGridOrderCoreOptions,
  findArkGridOrderCoreDefinition,
} from "../../data/ark-grid-order-core-catalog.ts";

type UnknownRecord = Record<string, unknown>;

export type GemProfile = {
  slot?: "피해" | "가속";
  manualPercent?: number;
  lines?: string[];
  id: string;
  name: string;
  type: string;
  level: number | null;
  grade: string;
  icon: string | null;
  skill: string | null;
  effect: string | null;
};

export type ArkPointProfile = {
  name: string;
  value: string;
  rank: number | null;
  level: number | null;
  description: string | null;
};

export type ArkEffectProfile = {
  original?:{level:number;value:number};
  tooltip?: string | null;
  id: string;
  name: string;
  level: number | null;
  grade: string | null;
  icon: string | null;
  description: string | null;
};

export type ArkPassiveProfile = {
  title?: string | null;
  icon?: string | null;
  styles?: ArkEffectProfile[];
  stats?: ArkEffectProfile[];
  isActive: boolean;
  points: ArkPointProfile[];
  evolution: ArkEffectProfile[];
  enlightenment: ArkEffectProfile[];
  leap: ArkEffectProfile[];
  effects: ArkEffectProfile[];
};

export type ArkGridProfile = {
  cores: ArkGridCoreProfile[];
  effects: ArkEffectProfile[];
  shorthand: string | null;
};

export type ArkGridCoreProfile = {
  tooltip?: string | null;
  index?: number | null;
  activeGems?: {disabled?:boolean;index: number | null; grade: string | null; tooltip: string | null}[];
  id: string;
  name: string;
  grade: string | null;
  point: number | null;
  level: number | null;
  icon: string | null;
  description: string | null;
};

export type SkillProfile = {
  defaultTripod?: boolean;
  id: string;
  name: string;
  level: number;
  type: string;
  icon: string | null;
  tripods: Array<{ name: string; level: number | null }>;
  rune: string | null;
  gems: GemProfile[];
};

export type AvatarProfile = {
  id: string;
  slot: string;
  name: string;
  icon: string | null;
  grade: string | null;
};

export const GLAVIER_ORDER_CORE_OPTIONS = ARK_GRID_ORDER_CORE_TYPES.map(
  arkGridOrderCoreOptions,
);

function asRecord(value: unknown): UnknownRecord | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function asArray(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function plainText(value: string | null) {
  if (!value) return null;
  const text = value
    .replace(/<br\s*\/?>/gi, " · ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
  return text || null;
}

function tooltipLines(tooltip?: string) {
  if (!tooltip) return null;
  let value: unknown = tooltip;
  try {
    value = JSON.parse(tooltip) as unknown;
  } catch {
    return [plainText(tooltip)].filter((line): line is string => Boolean(line));
  }

  const strings: string[] = [];
  function collect(item: unknown) {
    if (typeof item === "string") strings.push(item);
    else if (Array.isArray(item)) item.forEach(collect);
    else if (item && typeof item === "object")
      Object.values(item as UnknownRecord).forEach(collect);
  }
  collect(value);
  return strings
    .flatMap((item) => item.split(/<br\s*\/?>/i))
    .map((item) => plainText(item))
    .filter((line): line is string => Boolean(line));
}

function firstString(record: UnknownRecord, keys: string[]) {
  for (const key of keys) {
    const value = stringValue(record[key]);
    if (value) return value;
  }
  return null;
}

function firstNumber(record: UnknownRecord, keys: string[]) {
  for (const key of keys) {
    const value = numberValue(record[key]);
    if (value !== null) return value;
  }
  return null;
}

function nestedRecord(record: UnknownRecord, keys: string[]) {
  for (const key of keys) {
    const value = asRecord(record[key]);
    if (value) return value;
  }
  return null;
}

function mapArkEffects(value: unknown, prefix: string) {
  return asArray(value)
    .map((item, index): ArkEffectProfile | null => {
      const record = asRecord(item);
      if (!record) return null;
      const name = firstString(record, ["Name", "EffectName", "Title"]);
      if (!name) return null;
      return {
        tooltip: stringValue(record.Tooltip),
        id: `${prefix}-${index}-${name}`,
        name,
        level: firstNumber(record, ["Level", "Rank", "Stage"]),
        grade: firstString(record, ["Grade", "Rarity"]),
        icon: firstString(record, ["Icon", "Image"]) ?? null,
        description: plainText(
          firstString(record, ["Description", "Tooltip", "Detail"]),
        ),
      };
    })
    .filter((item): item is ArkEffectProfile => item !== null);
}

function findEffectArray(record: UnknownRecord, keys: string[]) {
  for (const key of keys) {
    if (Array.isArray(record[key])) return record[key];
  }
  return [];
}

function normalizePassiveEffect(effect: ArkEffectProfile) {
  const match = effect.description?.match(
    /^(진화|깨달음|도약)\s*\d?티어\s+(.+?)(?:\s+Lv\.(\d+))?$/,
  );
  if (!match) return effect;
  return {
    ...effect,
    name: match[2],
    level: match[3] ? Number(match[3]) : effect.level,
  };
}

function gemType(name: string) {
  return (
    ["겁화", "작열", "멸화", "홍염"].find((type) => name.includes(type)) ??
    "보석"
  );
}

function gemTooltipInfo(tooltip?: string) {
  const lines = tooltipLines(tooltip);
  if (!lines?.length) return { skill: null, effect: null };
  const effect =
    lines.find((line) =>
      /\[[^\]]+\].*(?:피해량?|재사용 대기시간|쿨타임).*?(?:증가|감소)/.test(
        line,
      ),
    ) ??
    lines.find((line) =>
      /(?:피해량?|재사용 대기시간|쿨타임).*?(?:증가|감소)/.test(line),
    ) ??
    null;
  if (!effect) return { skill: null, effect: lines.join(" · ") };
  const match = effect.match(
    /(?:\[[^\]]+\]\s*)?(.+?)\s+(?:피해량?|재사용 대기시간|쿨타임)/,
  );
  return { skill: match?.[1].trim() ?? null, effect };
}

export function mapSkillGems(skills: LostArkSkill[] = []): GemProfile[] {
  const slots = new Map<string, GemProfile>();
  for (const skill of skills) {
    if (!skill.Name || !canEquipGem(skill.Name)) continue;
    for (const slot of ["피해", "가속"] as const) {
      const gem = slot === "피해" ? skill.DamageGem : skill.HasteGem;
      const id = skill.Name + "-" + slot;
      if (!gem || slots.has(id)) continue;
      const lines = (tooltipLines(gem.Tooltip) ?? []).flatMap(line => line.split(" · "));
      slots.set(id, { id, slot, lines, name: gem.Name ?? slot, type: slot,
        level: numberValue(Number(String(gem.Level).replace(/^Lv\.\s*/i, ""))), icon: gem.Icon ?? null, grade: gem.Grade ?? "",
        skill: skill.Name, effect: lines.join(" · ") });
    }
  }
  return [...slots.values()];
}

export function mapGems(
  gems: LostArkGems | LostArkGem[] | null | undefined,
): GemProfile[] {
  const gemItems = Array.isArray(gems) ? gems : (gems?.Gems ?? []);
  const effectItems = Array.isArray(gems) ? [] : (gems?.Effects ?? []);
  return gemItems.map((gem, index) => {
    const info = gemTooltipInfo(gem.Tooltip);
    const effect = effectItems[index];
    const fallbackEffect = plainText(
      effect?.Description ?? effect?.Tooltip ?? null,
    );
    const fallbackSkill = effect?.Name?.replace(/\s*(효과|보석)$/g, "") ?? null;
    return {
      id: `gem-${index}-${gem.Name ?? "unknown"}`,
      name: gem.Name ?? "이름 없는 보석",
      type: gemType(gem.Name ?? ""),
      level: numberValue(gem.Level),
      grade: gem.Grade ?? "등급 미상",
      icon: gem.Icon ?? null,
      skill: info.skill ?? fallbackSkill,
      effect: info.effect ?? fallbackEffect,
    };
  });
}

export function mapSkills(
  skills: LostArkSkill[] | null | undefined,
  gems: GemProfile[],
  v11 = false,
): SkillProfile[] {
  return (skills ?? []).map((skill, index) => {
    const selected = (skill.Tripods ?? []).filter(t => t.IsSelected !== false)
      .map(t => ({ name: t.Name ?? "트라이포드", level: t.Level ?? null }));
    return {
      id: `skill-${index}-${skill.Name ?? "unknown"}`,
      name: skill.Name ?? "이름 없는 스킬",
      level: skill.Level ?? 0,
      type: skill.Type ?? skill.SkillType ?? "일반",
      icon: skill.Icon ?? null,
      tripods: v11 ? alignTripods(skill.Name ?? "", selected) : selected,
      rune: v11 ? null : skill.Rune?.Name ?? null,
      gems: gems.filter((gem) => gem.skill === skill.Name),
    };
  });
}

export function mapAvatars(value: unknown): AvatarProfile[] {
  const record = asRecord(value);
  const items = Array.isArray(value)
    ? value
    : asArray(record?.Avatars ?? record?.Items);
  return items
    .map((item, index): AvatarProfile | null => {
      const avatar = asRecord(item);
      const slot = avatar ? firstString(avatar, ["Type", "Slot"]) : null;
      if (!avatar || !slot) return null;
      return {
        id: `avatar-${index}-${slot}`,
        slot,
        name: firstString(avatar, ["Name"]) ?? "아바타",
        icon: firstString(avatar, ["Icon", "Image"]),
        grade: firstString(avatar, ["Grade"]),
      };
    })
    .filter((item): item is AvatarProfile => item !== null);
}

export function mapArkPassive(value: unknown, v11 = false): ArkPassiveProfile {
  const record = asRecord(value);
  if (v11) {
    const styles = mapArkEffects(asArray(record?.Styles).filter(item => asRecord(item)?.IsLearned === true), "style");
    const stats = mapArkEffects(asArray(record?.Stats).map(item => ({
      ...item, Level: item?.Point, Description: item?.ToolTip,
    })), "stat");
    return {
      isActive: styles.length > 0, title: stringValue(record?.Title), icon: stringValue(record?.Icon),
      styles, stats, evolution: [], enlightenment: [], leap: [], points: [], effects: styles,
    };
  }
  if (!record)
    return {
      isActive: false,
      points: [],
      evolution: [],
      enlightenment: [],
      leap: [],
      effects: [],
    };
  const points = findEffectArray(record, ["Points", "Point"])
    .map((item): ArkPointProfile | null => {
      const point = asRecord(item);
      const name = point ? firstString(point, ["Name", "Type"]) : null;
      if (!point || !name) return null;
      const description = firstString(point, ["Description"]);
      const rankLevel = description?.match(/(\d+)\s*랭크\s*(\d+)\s*레벨/);
      return {
        name,
        value: String(point.Value ?? point.Level ?? "-"),
        rank: rankLevel ? Number(rankLevel[1]) : null,
        level: rankLevel ? Number(rankLevel[2]) : null,
        description,
      };
    })
    .filter((item): item is ArkPointProfile => item !== null);

  const directEvolution = mapArkEffects(
    findEffectArray(record, ["EvolutionEffects", "Evolution"]),
    "evolution",
  );
  const directEnlightenment = mapArkEffects(
    findEffectArray(record, ["EnlightenmentEffects", "Enlightenment"]),
    "enlightenment",
  );
  const directLeap = mapArkEffects(
    findEffectArray(record, ["LeapEffects", "Leap"]),
    "leap",
  );
  const commonEffects = mapArkEffects(
    findEffectArray(record, ["Effects", "ArkPassiveEffects"]),
    "effect",
  );
  const commonByPath = (path: string) =>
    commonEffects
      .filter((effect) => effect.name === path)
      .map(normalizePassiveEffect);

  return {
    isActive: record.IsArkPassive === true || record.IsActive === true,
    points,
    evolution: directEvolution.length ? directEvolution : commonByPath("진화"),
    enlightenment: directEnlightenment.length
      ? directEnlightenment
      : commonByPath("깨달음"),
    leap: directLeap.length ? directLeap : commonByPath("도약"),
    effects: commonEffects.filter(
      (effect) => !["진화", "깨달음", "도약"].includes(effect.name),
    ),
  };
}

export function mapArkGrid(value: unknown, v11 = false): ArkGridProfile {
  if (Array.isArray(value))
    return {
      cores: [],
      effects: mapArkEffects(value, "grid"),
      shorthand: null,
    };
  const record = asRecord(value);
  if (!record) return { cores: [], effects: [], shorthand: null };
  const slots = findEffectArray(record, ["Slots", "Cores", "Nodes"]);
  const cores = slots
    .map((item, index): ArkGridCoreProfile | null => {
      const slot = asRecord(item);
      if (!slot) return null;
      const core = nestedRecord(slot, ["Core", "Data", "Item"]) ?? slot;
      const description = plainText(
        firstString(core, ["Description", "Tooltip", "Detail"]) ??
          firstString(slot, ["Description", "Tooltip", "Detail"]),
      );
      const rawName =
        firstString(core, ["Name", "CoreName", "Title"]) ??
        firstString(slot, ["Name", "CoreName", "Title"]);
      const name = rawName
        ?.replace(/^(?:질서|혼돈)의?\s*(?:해|달|별)\s*코어\s*:\s*/, "")
        .trim();
      const point =
        firstNumber(slot, ["Point", "Points", "TotalPoint", "Value"]) ??
        firstNumber(core, ["Point", "Points", "TotalPoint", "Value"]) ??
        Number(description?.match(/(\d+)\s*P/i)?.[1] ?? NaN);
      const normalizedPoint = Number.isFinite(point) ? point : null;
      const explicitLevel =
        firstNumber(slot, ["Level", "Rank", "Stage"]) ??
        firstNumber(core, ["Level", "Rank", "Stage"]) ??
        Number(description?.match(/Lv\.\s*(\d+)/i)?.[1] ?? NaN);
      const level = v11 ? null : Number.isFinite(explicitLevel)
        ? explicitLevel
        : normalizedPoint === null
          ? null
          : normalizedPoint >= 20
            ? 3
            : normalizedPoint >= 17
              ? 2
              : normalizedPoint >= 14
                ? 1
                : 0;
      if (!name && normalizedPoint === null) return null;
      return {
        tooltip: stringValue(core.Tooltip) ?? stringValue(slot.Tooltip),
        index: numberValue(slot.Index),
        activeGems: asArray(slot.Gems).filter(gem => gem?.IsActive === true).map(gem => ({
          index: numberValue(gem.Index), grade: stringValue(gem.Grade), tooltip: stringValue(gem.Tooltip),
        })),
        id: `core-${index}-${name ?? "unknown"}`,
        name: name ?? `${index < 3 ? "질서" : "혼돈"} 코어 ${index + 1}`,
        grade:
          firstString(core, ["Grade", "Rarity"]) ??
          firstString(slot, ["Grade", "Rarity"]),
        point: normalizedPoint,
        level,
        icon:
          firstString(core, ["Icon", "Image"]) ??
          firstString(slot, ["Icon", "Image"]),
        description,
      };
    })
    .filter((item): item is ArkGridCoreProfile => item !== null);
  // The API does not guarantee that the three order cores arrive as 해·달·별.
  // Normalize recognized order cores before deriving the shorthand/tree so a
  // slot-order change cannot turn a valid tree into an invalid one.
  const orderCores = cores
    .filter((core) => findArkGridOrderCoreDefinition(core.name) !== null)
    .sort((left, right) => {
      const leftType = findArkGridOrderCoreDefinition(left.name)?.type;
      const rightType = findArkGridOrderCoreDefinition(right.name)?.type;
      return (
        ARK_GRID_ORDER_CORE_TYPES.indexOf(leftType ?? "해") -
        ARK_GRID_ORDER_CORE_TYPES.indexOf(rightType ?? "해")
      );
    });
  const nonOrderCores = cores.filter(
    (core) => findArkGridOrderCoreDefinition(core.name) === null,
  );
  const normalizedCores = [...orderCores, ...nonOrderCores];
  const candidates = v11 ? ["Effects"] : ["Effects", "ArkGridEffects", "Cores", "Nodes"];
  const effects = candidates
    .flatMap((key) => mapArkEffects(record[key], key.toLocaleLowerCase()))
    .filter(
      (item, index, values) =>
        values.findIndex(
          (value) => value.name === item.name && value.level === item.level,
        ) === index,
    );
  const orderNames =
    normalizedCores.length >= 3
      ? normalizedCores.slice(0, 3).map((core) => core.name)
      : effects.slice(0, 3).map((effect) => effect.name);
  const coreNumbers = orderNames.map(arkGridOrderCoreNumber);
  const shorthand =
    coreNumbers.length === 3 && coreNumbers.every((number) => number !== null)
      ? coreNumbers.join("")
      : null;
  return { cores: normalizedCores, effects, shorthand };
}
