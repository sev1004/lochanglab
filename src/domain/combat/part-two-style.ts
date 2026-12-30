import { requiredTripod } from "./skill-budget.ts";
import type { CharacterProfile } from "../character/character-mapper.ts";
import {
  mapArkPassive,
  type ArkEffectProfile,
} from "../character/character-systems-parser.ts";
import {
  GLAVIER_SKILLS,
  GLAVIER_SKILL_BY_NAME,
} from "../../data/generated/glavier-skill-data.ts";
import {
  ARK_GRID_ORDER_CORE_CATALOG,
  ARK_GRID_ORDER_CORE_TYPES,
  type GlavierClassEngraving,
} from "../../data/ark-grid-order-core-catalog.ts";
import { gridSlots, setGridCore } from "./part-two-grid.ts";

const styleRows = {
  절정: [
    ["절정 I", "lm_2", "피해 +25% · 공격 및 이동 속도 +15%"],
    ["절정 II", "lm_3", "치명타 피해 +70%p"],
    ["절정 III", "lm_4", "피해 +25%"],
    ["강력한 찌르기", "01_17", "공통 피해 +6% · 집중 피해 +6%"],
    ["연가심공", "lm_7", "X 사용 후 다음 스킬 피해 +75%"],
    [
      "전환난무",
      "01_18",
      "난무 피해 +3.5% · 치적 +4%p 상시 적용 · 공통 피해 +6%",
    ],
  ],
  절제: [
    ["절제", "01_52", "난무 전용 · 게이지 획득량 +100%"],
    ["난무 이동", "01_10", "공통 피해 +20%"],
    ["난무 강화", "lm_1", "난무 피해 +60%"],
    ["치명적인 베기", "01_1", "난무 치명타 피해 +20%p · 공통 피해 +6%"],
    ["연가비기", "lm_6", "연가공법 16초간 치적 +20%p"],
    ["연가표식", "lm_5", "공통 피해 +6% · 표식 대상 피해 +6%"],
  ],
};

export function stylePassives(
  style: GlavierClassEngraving,
): ArkEffectProfile[] {
  return styleRows[style].map(([name, icon, description]) => ({
    name,
    description,
    id: "style-" + name,
    grade: null,
    level: 1,
    icon:
      "https://cdn-lostark.game.onstove.com/efui_iconatlas/ark_passive_" +
      icon.split("_")[0] +
      "/ark_passive_" +
      icon +
      ".png",
  }));
}

export function supportsStyleSkill(
  name: string,
  style: GlavierClassEngraving | null,
) {
  if (name === "적룡필살") return style === "절정";
  if (name === "맹룡난무") return style === "절제";
  if (style === "절제") return !GLAVIER_SKILL_BY_NAME[name]?.tags.focus;
  return style !== "절정" || name !== "연가비기";
}

// A class switch can need a skill missing from the original API loadout.
function manualSkill(s: (typeof GLAVIER_SKILLS)[number]) {
  return {
    id: s.name === "연가비기" ? "skill-jeolje-yeonga-vigui" : "manual-" + s.code,
    name: s.name,
    level: 1,
    icon: s.name === "연가비기"
      ? "https://cdn-lostark.game.onstove.com/efui_iconatlas/ark_passive_lm/ark_passive_lm_6.png"
      : null,
    type: s.operationType,
    tripods: [],
    rune: null,
    gems: [],
  };
}

export function ensureControlIdentity(profile: CharacterProfile) {
  if (profile.skills.some(s => s.name === "연가비기")) return profile;
  return { ...profile, skills: [...profile.skills, manualSkill(GLAVIER_SKILL_BY_NAME["연가비기"])] };
}

// Only fill missing skills on an explicit preset choice. Leave the API
// snapshot, existing levels, gems and tripod choices untouched.
export function withPinnacleSkills(profile: CharacterProfile, names: readonly string[]) {
  const needed = new Set(names);
  for (const skill of profile.skills) needed.delete(skill.name);
  const add = GLAVIER_SKILLS.filter(s => needed.has(s.name) && supportsStyleSkill(s.name,"절정"));
  return {...profile, skills:[...profile.skills, ...add.map(manualSkill)].map(requiredTripod)};
}

export function ensureStyleFinisher(profile: CharacterProfile, style: GlavierClassEngraving | null) {
  if (!profile.partTwo || !style) return profile;
  const name = style === "절정" ? "적룡필살" : "맹룡난무";
  const skill = profile.skills.find(s => s.name === name);
  const next = requiredTripod(skill ?? manualSkill(GLAVIER_SKILL_BY_NAME[name]));
  if (next === skill) return profile;
  return {...profile, skills: skill ? profile.skills.map(s => s === skill ? next : s) : [...profile.skills,next]};
}

export function fixedPassives(profile: CharacterProfile) {
  const style = profile.simulatedStyle;
  return style
    ? stylePassives(style)
    : (mapArkPassive(profile.raw.arkPassive, true).styles ?? []);
}

export function changeCombatStyle(
  profile: CharacterProfile,
  style: GlavierClassEngraving,
) {
  const styles = stylePassives(style);
  const names = new Set(profile.skills.map((s) => s.name));
  const extra = GLAVIER_SKILLS.filter(
    (s) =>
      !names.has(s.name) &&
      supportsStyleSkill(s.name, style),
  ).map(manualSkill);
  let next: CharacterProfile = {
    ...profile,
    simulatedStyle: style,
    buildName: style,
    skills: [...profile.skills, ...extra],
    arkPassive: {
      ...profile.arkPassive,
      isActive: true,
      title: style,
      styles,
      effects: styles,
    },
  };
  // Keep slot grades and points. Start a new style with its 222 preset.
  const slots = gridSlots(profile.arkGrid);
  ARK_GRID_ORDER_CORE_TYPES.forEach((type, index) => {
    if (!slots[index]) return;
    const core = ARK_GRID_ORDER_CORE_CATALOG.find(
      (c) => c.classEngraving === style && c.type === type && c.number === 2,
    );
    if (core) next = setGridCore(next, index, { name: core.name });
  });
  return ensureStyleFinisher(next,style);
}
