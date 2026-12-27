import type { calculatePartTwo } from "./part-two.ts";
import {
  getGlavierSkill,
  hyperTripods,
} from "../skill/glavier-skill-catalog.ts";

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

export function createRotation(rules: Rules) {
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
    const active = x && !used && rules.yeonga && rules.gauge;
    if (active) used = true;
    const trigger = active && rules.focus >= 14;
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
      if (rules.red >= 17) charges = 3;
    }
    const fate = charges > 0 && fateSkills.has(name);
    if (fate) charges--;
    const weakness = rules.weakness || time < weaknessUntil;
    if (tripods.includes("약점 공략"))
      weaknessUntil = Math.max(
        weaknessUntil,
        time + (debuffSeconds[name] ?? 0),
      );
    const delay = Math.max(0, (ready.get(name) ?? 0) - time);
    ready.set(name, time + delay + cooldown);
    const critDelta = rules.conversion
      ? ((time - switched < 10 ? 4 : 0) - rules.conversionCrit) / 100
      : 0;
    return { active, fate, weakness, critDelta, delay, trigger };
  };
}
export type Cast = ReturnType<ReturnType<typeof createRotation>>;
