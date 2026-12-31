import type { GemProfile } from "../character/character-systems-parser.ts";
import type { EngravingProfile } from "../character/character-mapper.ts";

import { hyperTripods } from "../skill/glavier-skill-catalog.ts";
import {
  engravingIcon,
  ENGRAVING_NAMES,
} from "../../data/engraving-catalog.ts";

export function canEquipGem(skill: string | null) {
  return !!skill && !Object.hasOwn(hyperTripods, skill);
}

// 2026-12-28 전투정보실에서 확인한 광휘·성휘 툴팁. 모든 수치는 % 단위.
export const gemChoices = [
  [8, 6, 0],
  [12, 8, 0.05],
  [16, 10, 0.1],
  [20, 12, 0.2],
  [24, 14, 0.3],
  [28, 16, 0.45],
  [32, 18, 0.6],
  [36, 20, 0.8],
  [40, 22, 1],
  [44, 24, 1.2],
  [48, 26, 1.4],
  [50, 27, 1.6],
].map(([damage, cooldown, base], i) => ({
  level: i + 1,
  damage,
  cooldown,
  base,
  castSpeed: 10,
  name: i < 10 ? "광휘" : "성휘",
  icon:
    "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_" +
    (i < 10 ? "13_" + (46 + i) : "15_" + (228 + i)) +
    ".png",
}));
export const gemLimit = 11;
type Slot = NonNullable<GemProfile["slot"]>;
export function levelEquippedGems(
  current: GemProfile[],
  level: 10 | 11 | 12,
  original: GemProfile[] = [],
): GemProfile[] {
  return current.map((gem) => {
    if (!gem.skill || !gem.slot || !canEquipGem(gem.skill) || gem.level === level)
      return gem;
    return selectGem([], gem.skill, gem.slot, level, original)[0] ?? gem;
  });
}

export function selectGem(
  current: GemProfile[],
  skill: string,
  slot: Slot,
  level: number,
  original: GemProfile[] = [],
): GemProfile[] {
  const matches = (g: GemProfile) => g.skill === skill && g.slot === slot;
  const rest = current.filter((g) => !matches(g));
  if (!canEquipGem(skill)) return current.filter((g) => g.skill !== skill);
  if (level === 0) return rest;
  const choice = gemChoices.find((x) => x.level === level);
  if (!choice || rest.length >= gemLimit) return current;
  const api = original.find(matches);
  if (api?.level === level && api.lines?.length && api.manualPercent == null)
    return [...rest, api];
  const lines = [
    ...(slot === "피해"
      ? ["피해량 +" + choice.damage + "%"]
      : [
          "재사용 대기시간 " + choice.cooldown + "% 감소",
          "스킬 시전 속도 +" + choice.castSpeed + "%",
        ]),
    "기본 공격력 +" + choice.base + "%",
  ];
  return [
    ...rest,
    {
      id: skill + "-" + slot,
      skill,
      slot,
      type: slot,
      level,
      lines,
      name: level + "레벨 " + choice.name + "의 보석",
      icon: choice.icon,
      grade: level > 10 ? "고대" : "",
      effect: lines.join(" · "),
    },
  ];
}

// 툴팁의 단계별 누적 보너스를 0.01% 단위로 저장. 유물과 슬롯을 각각 한 번만 더한다.
const regular = [0, 75, 150, 225, 300, 375, 450, 525];
const engravingRules: Record<
  string,
  {
    base: number;
    step: number;
    slots: number[];
    describe: (pct: string, slotBonus: number) => string;
  }
> = {
  "속전속결": {
    base:1800, step:75, slots:regular,
    describe:p=>"홀딩, 캐스팅 및 드로우 속도가 20% 증가하고, 피해량이 "+p+"% 증가한다.",
  },
  "타격의 대가": {
    base:1400, step:75, slots:regular,
    describe:p=>"백 어택 및 헤드 어택에 해당되지 않는 공격의 피해가 "+p+"% 증가한다. 각성기 제외.",
  },
  "안정된 상태": {
    base: 1400,
    step: 75,
    slots: regular,
    describe: (p) => "내 생명력이 65.00% 이상일 때 주는 피해가 " + p + "% 증가한다.",
  },
  "질량 증가": {
    base: 1600,
    step: 75,
    slots: regular,
    describe: (p) =>
      "공격속도가 10.00% 감소하지만, 적에게 주는 피해가 " + p + "% 증가한다.",
  },
  // 인게임 툴팁 기준. 슬롯은 중첩당 공격력, 유물 단계는 최대 중첩 치적에 적용.
  아드레날린: {
    base: 1400,
    step: 150,
    slots: [0, 12, 24, 36, 48, 59, 71, 83],
    describe: (p, slot) =>
      "스킬 사용 시 공격력이 " +
      ((90 + slot) / 100).toFixed(2) +
      "% 증가하며 (최대 6중첩) 최대 중첩 시 치명타 적중률이 " +
      p +
      "% 증가한다.",
  },
  "예리한 둔기": {
    base: 4400,
    step: 200,
    slots: [0, 190, 375, 565, 750, 940, 1125, 1315],
    describe: (p) =>
      "치명타 피해량이 " +
      p +
      "% 증가하지만, 공격 시 일정 확률로 20.00% 감소된 피해를 준다.",
  },
  원한: {
    base: 1800,
    step: 75,
    slots: regular,
    describe: (p) =>
      "보스 및 레이드 몬스터에게 주는 피해가 " +
      p +
      "% 증가하지만, 받는 피해가 20.00% 증가한다.",
  },
  "저주받은 인형": {
    base: 1400,
    step: 75,
    slots: regular,
    describe: (p) =>
      "적에게 주는 피해가 " +
      p +
      "% 증가하지만, 받는 모든 회복 효과가 25.00% 감소한다.",
  },
  "기습의 대가": {
    base: 480,
    step: 70,
    slots: [0, 70, 135, 205, 270, 340, 405, 475],
    describe: (p) =>
      "적에게 주는 피해가 " +
      p +
      "% 증가하며, 백어택 성공 시 피해량이 추가로 15.00% 증가한다.",
  },
  "마나 효율 증가": {
    base: 1300,
    step: 75,
    slots: regular,
    describe: (p) =>
      "마나 회복 속도가 20.00% 증가하며, 마나를 사용하는 스킬이 적에게 주는 피해가 " +
      p +
      "% 증가한다.",
  },
  돌격대장: {
    base: 4000,
    step: 200,
    slots: [0, 190, 375, 565, 750, 940, 1125, 1315],
    describe: (p) =>
      "이동속도 증가량의 " + p + "% 만큼 적에게 주는 피해량이 증가한다.",
  },
};
export function supportsEngraving(name: string) {
  return Object.hasOwn(engravingRules, name);
}
export function engravingSource(
  item: EngravingProfile,
  originals: EngravingProfile[],
) {
  const level = item.apiLevel ?? item.level,
    slot = item.enhanceLevel ?? 0;
  if (
    item.description &&
    originals.some(
      (x) =>
        x.name === item.name &&
        (x.apiLevel ?? x.level) === level &&
        (x.enhanceLevel ?? 0) === slot &&
        x.description === item.description,
    )
  )
    return "조회";
  if (
    !supportsEngraving(item.name) ||
    level > 4 ||
    level < 0 ||
    slot < 0 ||
    slot > 7
  )
    return "미확인";
  return "확인";
}

export function setEngravingStage(
  item: EngravingProfile,
  level: number,
  slot: number,
): EngravingProfile {
  if (
    !supportsEngraving(item.name) ||
    !Number.isInteger(level) ||
    level < 0 ||
    level > 4 ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot > 7
  )
    return item;
  const rule = engravingRules[item.name];
  const slotBonus = rule.slots[slot];
  const pct =
    (rule.base +
      level * rule.step +
      (item.name === "아드레날린" ? 0 : slotBonus)) /
    100;
  return {
    ...item,
    grade: "유물",
    apiGrade: "유물",
    apiLevel: level,
    level,
    enhanceLevel: slot,
    description: rule.describe(pct.toFixed(2), slotBonus),
  };
}

export function replaceEngraving(
  items: EngravingProfile[],
  index: number,
  name: string,
  originals: EngravingProfile[],
): EngravingProfile[] {
  const current = items[index];
  if (!current || items.some((x) => x.name === name)) return items;
  const original = originals.find((x) => x.name === name);
  if (!original && !ENGRAVING_NAMES.includes(name)) return items;
  const slot = current.enhanceLevel ?? 0;
  const level =
    original?.apiLevel ??
    original?.level ??
    Math.min(current.apiLevel ?? current.level, 4);
  const next =
    original && (original.enhanceLevel ?? 0) === slot
      ? original
      : setEngravingStage(
          {
            name,
            icon: original?.icon ?? engravingIcon(name),
            grade: "유물",
            level,
            enhanceLevel: slot,
            abilityStoneLevel: 0,
          },
          level,
          slot,
        );
  return items.map((x, i) => (i === index ? next : x));
}
