import type { calculatePartTwo } from "./part-two.ts";
import {
  getGlavierSkill,
  hyperTripods,
} from "../skill/glavier-skill-catalog.ts";

// These templates have one opener and two repeat rounds. Match the
// count-mode time basis without stretching every round to the slowest skill.
export function standardFocusCycle(
  preset: string,
  encounter: readonly { skillName: string }[],
  repeat: readonly { skillName: string }[],
  cooldown: (name: string) => number,
) {
  if (preset !== "jeoljeong-mana" && preset !== "jeoljeong-blunt") return null;
  const repeats = encounter.length ? 2 : 3;
  const casts = (rows: readonly { skillName: string }[]) =>
    rows.filter(row => row.skillName === "적룡포").length;
  const count = casts(encounter) + repeats * casts(repeat);
  const period = cooldown("적룡포");
  if (!casts(repeat) || !(period > 0) || !Number.isFinite(period)) return null;
  const finisher = encounter.some(row => row.skillName === "적룡필살") ? cooldown("적룡필살") : 0;
  return { repeats, count, period, seconds: Math.max(period * count, finisher) };
}

export function cpmRounds(cpm: number, seconds: number, fractional: boolean) {
  const rounds = cpm * seconds / 60;
  if (!Number.isFinite(rounds) || cpm <= 0 || seconds <= 0 || rounds > 1000) return 0;
  // Even a short window includes the opening cast.
  return Math.max(1, fractional ? rounds : Math.floor(rounds + 1e-9));
}

// A zero override must suppress the trigger itself as well as the X multiplier.
export function cycleYeongaRequest(original:boolean, target:number | undefined, index:number, units:number, total:number) {
  if (target == null || !Number.isFinite(target) || !(total > 0)) return original;
  const fraction = Math.min(total,Math.max(0,target)) / total;
  if (fraction === 1) return true;
  return Math.ceil((index+units)*fraction - 1e-9) > Math.ceil(index*fraction - 1e-9);
}

export function usesFlurryPair(preset: string, grid: string | null, hasSecond: boolean) {
  if (preset === "jeoljeong-mana" || preset === "jeoljeong-blunt") return false;
  return preset === "jeoljeong-222" || hasSecond || grid === "222";
}

// Empty number inputs are transient while editing. An explicit zero is a valid rate.
export function cycleRate(value: string | null | undefined, fallback: number) {
  if (value == null || !String(value).trim()) return fallback;
  const rate = Number(value);
  return Number.isFinite(rate) ? Math.min(100, Math.max(0, rate)) : fallback;
}

export type Rules = ReturnType<typeof calculatePartTwo>["combatRules"];
export const fateSkills = new Set([
  "맹룡열파",
  "반월섬",
  "맹룡난무",
  "적룡포",
  "적룡필살",
  "굉열파",
  "유성강천",
]);
const debuffSeconds: Record<string, number> = {
  일섬각: 20,
  청룡진: 24,
  나선창: 14,
};

export function castOperationType(name: string, tripods: readonly string[]) {
  const comboTripodBySkill: Record<string, string> = {
    이연격: "속성 강타",
    맹룡열파: "추가 베기",
    회선창: "연속 회전",
    풍진격: "대회전",
    나선창: "어깨 치기",
  };
  return tripods.includes(comboTripodBySkill[name]) ? "콤보" : getGlavierSkill(name)?.operationType ?? "";
}

function consumesFate(rules: Rules, name: string, tripods: readonly string[]) {
  switch (rules.fateWindow?.name) {
    case "적룡의 기운": return name === "적룡포" || name === "적룡필살";
    case "질풍연격": return name === "맹룡열파" || name === "반월섬";
    case "연가일섬": return name === "연가비기";
    case "맹룡오격": return castOperationType(name, tripods) === "콤보";
    default: return fateSkills.has(name);
  }
}

export function createRotation(rules: Rules, countMode = false) {
  let chain = 0, windowUntil = 0;
  let stance = "",
    used = false,
    charges = 0,
    weaknessUntil = 0;
  let switched = rules.switchSeconds == null ? -Infinity : -rules.switchSeconds;
  const ready = new Map<string, number>();
  return (
    name: string,
    x: boolean,
    tripods: readonly string[],
    time: number,
    cooldown: number,
  ) => {
    const tags = getGlavierSkill(name)?.tags;
    const next = tags?.focus ? "focus" : tags?.flurry ? "flurry" : stance;
    if (stance && next !== stance) {
      used = false;
      switched = time;
    }
    stance = next;
    const active = x && (countMode || !used) && rules.yeonga && rules.gauge;
    if (active) used = true;
    const before = active && (rules.focus >= 14 || rules.singleFocus >= 14);
    // Skill-triggered fate starts after its source skill. X precedes the hit.
    const trigger = before || (rules.blueFate && name === "청룡진") ||
      (rules.secretFate && name === "연가비기") ||
      (rules.judgmentFate && rules.gauge && tripods.includes("최후의 판단")) ||
      (rules.chainFate && !!tags && !["이동기", "기상기", "스탠스 변경"].includes(name) && ++chain % 4 === 0);
    const activate = () => {
      if (rules.fateWindow) {
        windowUntil = time + rules.fateWindow.seconds;
        charges = rules.fateWindow.charges;
      } else if (rules.red >= 17) charges = 3;
    };
    if (before) activate();
    const weakness = rules.weakness || time < weaknessUntil || (before && rules.red >= 14);
    if (trigger && rules.red >= 14) {
      weaknessUntil = Math.max(weaknessUntil, time + 16);
      // X happens before the current cast. Only reduce time still outstanding.
      for (const [skill, end] of ready) {
        if (
          end > time &&
          getGlavierSkill(skill)?.tags.focus &&
          !hyperTripods[skill]
        )
          ready.set(skill, time + (end - time) * 0.4);
      }
    }
    const windowMultiplier = time < windowUntil ? rules.fateWindow?.multiplier ?? 1 : 1;
    const fate = charges > 0 && consumesFate(rules, name, tripods);
    if (fate) charges--;
    if (trigger && !before) activate();
    if (tripods.includes("약점 공략"))
      weaknessUntil = Math.max(
        weaknessUntil,
        time + (debuffSeconds[name] ?? 0),
      );
    const delay = Math.max(0, (ready.get(name) ?? 0) - time);
    ready.set(name, time + delay + cooldown);
    const critDelta = !countMode && rules.conversion
      ? ((time - switched < 10 ? 4 : 0) - rules.conversionCrit) / 100
      : 0;
    return { active, fate, weakness, critDelta, delay, trigger, windowMultiplier };
  };
}
export type Cast = ReturnType<ReturnType<typeof createRotation>>;

// The measured DPS already includes uptime and all final damage modifiers.
export function measuredBurnRow(dps: number, seconds: number) {
  const totalDamage = dps * seconds;
  if (!Number.isFinite(totalDamage) || seconds <= 0 || dps <= 0) return null;
  return { skillName: "화상 (실측)", count: 0, totalDamage };
}

// The editor displays two decimals. Re-entering the displayed automatic
// count must not move an X trigger to an earlier skill or drop a partial cast.
export function resolveBuffOverride(value: number | undefined, automatic: number, total: number) {
  if (value == null || !Number.isFinite(value) || value === Number(automatic.toFixed(2))) return undefined;
  return value >= Number(total.toFixed(2)) ? total : Math.max(0,value);
}

// Keep the original casts where possible. Spread additions over unbuffed
// casts and reductions over buffed casts, including a partial final repeat.
export function buffWeight(active: boolean, automatic: number, total: number, target?: number) {
  if (target == null || !Number.isFinite(target) || total <= 0) return Number(active);
  const value = Math.min(total, Math.max(0, target));
  if (active) return automatic > 0 ? Math.min(1, value / automatic) : 0;
  return total > automatic ? Math.max(0, (value - automatic) / (total - automatic)) : 0;
}
