import type { SkillProfile } from "../character/character-systems-parser.ts";
import { hyperTripods } from "../skill/glavier-skill-catalog.ts";

export const MAX_SKILL_POINTS = 483;
const costs = [0,0,1,2,4,8,12,20,28,36,48,54,60,66,72];
export function skillCost(skill: Pick<SkillProfile,"name"|"level">, level = skill.level) {
  return hyperTripods[skill.name] || skill.name === "연가비기" ? 0 : costs[level] ?? Infinity;
}
export function spentPoints(skills: readonly SkillProfile[]) {
  return skills.reduce((sum,skill) => sum + skillCost(skill),0);
}
export function requiredTripod(skill: SkillProfile) {
  const options = hyperTripods[skill.name];
  if (!options) return skill;
  const chosen = skill.tripods.find(t => options.includes(t.name));
  if (chosen && skill.tripods.length === 1) return skill;
  return {...skill,tripods:[chosen ?? {name:options[0],level:1}], defaultTripod:!chosen};
}
