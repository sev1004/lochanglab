import {
  GLAVIER_SKILL_BY_NAME,
  GLAVIER_SKILL_TRIPODS,
  type GlavierSkillData,
  type GlavierTripodEffect,
} from "../../data/generated/glavier-skill-data.ts";

export type GlavierCooldownResolution = {
  baseCooldownSeconds: number;
  cooldownSeconds: number;
  onHitReductionSeconds: number;
  appliedEffects: readonly GlavierTripodEffect[];
  pendingConditionalEffects: readonly GlavierTripodEffect[];
};

/** 정량 변화가 반영된 쿨타임에 쿨감(양수)·쿨증(음수) 원천을 곱연산한다. */
export function applyCooldownReductionRates(
  cooldownSeconds: number,
  reductionRates: readonly number[],
): number {
  return reductionRates.reduce(
    (current, rate) =>
      current *
      (1 -
        Math.min(1, Math.max(-0.99, Number.isFinite(rate) ? rate : 0))),
    Math.max(0, cooldownSeconds),
  );
}

export function getGlavierSkill(skillName: string): GlavierSkillData | null {
  return GLAVIER_SKILL_BY_NAME[skillName] ?? null;
}

export function getGlavierSkillLevelCoefficient(skillName: string, level: number, coefficientRow = 0): number | null {
  const skill = getGlavierSkill(skillName);
  return !skill || level < 1 || level > 14 ? null : skill.damageCoefficientRows[coefficientRow]?.values[level - 1] ?? null;
}

export function getGlavierSkillMotionMultiplier(skillName: string, level: number): number | null {
  const skill = getGlavierSkill(skillName);
  return !skill || level < 1 || level > 14 ? null : skill.motionMultiplier[level - 1] ?? null;
}

export function currentTripodName(skill:string,name:string){
  return skill==="사두룡격" && name==="급소 타격"?"단단한 갑옷":name;
}

// A partial API selection can omit entire tiers. Never shift the remaining
// choices to the left or stack two mutually exclusive effects on replacement.
export function alignTripods(skill: string, selected: {name: string; level: number | null}[]) {
  const groups = GLAVIER_SKILL_TRIPODS[skill];
  if (!groups || hyperTripods[skill]) return selected;
  const result: typeof selected = [];
  for (const [index, entry] of selected.entries()) {
    if (!entry?.name || entry.name === "없음") continue;
    const key = entry.name.replace(/\s/g, "");
    const tier = groups.findIndex(names => names.some(n => n.replace(/\s/g, "") === key));
    const slot = tier < 0 ? index : tier;
    while (result.length <= slot) result.push({name: "없음", level: null});
    result[slot] = tier < 0 ? entry : {
      ...entry, name: groups[tier].find(n => n.replace(/\s/g, "") === key)!,
    };
  }
  return result;
}

export const hyperTripods: Record<string, string[]> = {
  맹룡난무: ["강인한 타격","최후의 판단"],
  적룡필살: ["관통 필살","내지르기"],
};

export function partTwoCooldown(name:string, original:number) {
  const values:Record<string,number> = { 선풍참혼:12, 철량추:8, 맹룡난무:45, 적룡필살:49 };
  return values[name] ?? original;
}

export function resolveGlavierSkillCooldown({
  partTwo = false,
  skillName,
  selectedTripodNames,
  includeConditionalEffects = false,
}: {
  skillName: string;
  selectedTripodNames: readonly string[];
  includeConditionalEffects?: boolean;
  partTwo?: boolean;
}): GlavierCooldownResolution | null {
  const skill = getGlavierSkill(skillName);
  if (!skill) return null;
  const selected = new Set(selectedTripodNames.filter((name) => name && name !== "없음"));
  const appliedEffects: GlavierTripodEffect[] = [];
  const pendingConditionalEffects: GlavierTripodEffect[] = [];
  const baseCooldownSeconds = partTwo ? partTwoCooldown(skillName,skill.baseCooldownSeconds) : skill.baseCooldownSeconds;
  let cooldownSeconds = baseCooldownSeconds;

  for (const effect of skill.tripods) {
    if (!selected.has(effect.name) || effect.flatValue === null) continue;
    if (effect.effectType !== "스킬 쿨타임 정량 감소" && effect.effectType !== "스킬 쿨타임 정량 증가") continue;
    const conditional = effect.status === "조건부 적용" || Boolean(effect.condition);
    if (conditional && !includeConditionalEffects) {
      pendingConditionalEffects.push(effect);
      continue;
    }
    if (partTwo && effect.name==="빠른 준비" && ["선풍참혼","철량추"].includes(skillName)) {
      cooldownSeconds -= 2;
      appliedEffects.push({...effect, flatValue:2});
      continue;
    }
    cooldownSeconds += effect.effectType === "스킬 쿨타임 정량 감소" ? -effect.flatValue : effect.flatValue;
    appliedEffects.push(effect);
  }
  // 단일 대상 전타 적중. 재사용 대기시간이 이미 돌고 있을 때 차감한다.
  const onHitReductionSeconds = partTwo && skillName === "사두룡격" && selected.has("일기당천")
    ? selected.has("그림자 찌르기") ? 9 * 0.2 : 1
    : 0;
  return { baseCooldownSeconds, onHitReductionSeconds, cooldownSeconds: Math.max(0, cooldownSeconds), appliedEffects, pendingConditionalEffects };
}
