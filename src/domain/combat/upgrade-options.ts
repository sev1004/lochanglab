import type { CharacterProfile } from "../character/character-mapper.ts";
import { mapArkPassive, type GemProfile } from "../character/character-systems-parser.ts";
import { gemChoices, canEquipGem, selectGem } from "./part-two-loadout.ts";

export function gemUpgrades(profile: CharacterProfile, gems: GemProfile[], step: number) {
  return gems.flatMap(({ skill, level, slot }) => {
    if (!skill || !slot || !level || !canEquipGem(skill)) return [];
    return gemChoices.filter(x => x.level === (step || level + 1) && x.level > level).map(x => ({
      label: skill + " " + slot + " " + level + " → " + x.level,
      inventory: selectGem(gems, skill, slot, x.level, profile.gems),
    }));
  });
}

export const statKeys = {
  치명: "criticalStat", 특화: "specialization", 신속: "swiftness", 기량: "prowess",
} as const;
export function changePoints(p: CharacterProfile, id: string, level: number) {
  const stats = p.arkPassive.stats ?? [];
  const stat = stats.find(x => x.id === id);
  if (!stat || !Object.hasOwn(statKeys, stat.name)) return p;
  const initial = mapArkPassive(p.raw.arkPassive, true).stats?.find(x => x.id === id)?.level ?? 0;
  const base = Number(p.stats.find(x => x[0] === stat.name)?.[1]?.replaceAll(",", "") ?? 0);
  return {
    ...p, partTwo: { ...p.partTwo, [statKeys[stat.name as keyof typeof statKeys]]:
      level === initial ? undefined : base + (level - initial) * 100 },
    arkPassive: { ...p.arkPassive, stats: stats.map(x => x.id === id ? {...x, level} : x) },
  };
}

export function pointMoves(p: CharacterProfile) {
  const stats = p.arkPassive.stats ?? [];
  const total = (mapArkPassive(p.raw.arkPassive, true).stats ?? []).reduce((n,s) => n + (s.level ?? 0),0);
  const free = total > stats.reduce((n,s) => n + (s.level ?? 0),0);
  const from = stats.filter(s => s.level);
  return stats.filter(s => (s.level ?? 0) < 16).flatMap(to =>
    [...from, ...(free ? [null] : [])].filter(s => s !== to).map(s => ({
      label: (s?.name ?? "미사용") + " → " + to.name,
      profile: changePoints(s ? changePoints(p,s.id,s.level! - 1) : p,to.id,(to.level ?? 0) + 1),
    })),
  );
}
