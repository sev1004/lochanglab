import type { SkillProfile } from "../character/character-systems-parser.ts";

export function ironPartnerSetup(skills: readonly Pick<SkillProfile,"name"|"level">[]) {
  const ready = new Set(skills.filter(s => s.level >= 10).map(s => s.name));
  if (!ready.has("철량추")) return null;
  return { partner:["반월섬","맹룡열파","선풍참혼","회선창"].find(name => ready.has(name)) };
}

export function specialFlurry(skills: readonly Pick<SkillProfile,"name"|"level">[]) {
  const iron = ironPartnerSetup(skills);
  if (iron) return [["철량추","청룡진"], iron.partner ? ["철량추",iron.partner] : ["철량추"]];
  const levels = new Map(skills.map(s => [s.name,s.level]));
  if (["맹룡열파","반월섬","청룡진"].every(name => (levels.get(name) ?? 0) >= 10) &&
      (levels.get("회선창") ?? 0) >= 7) return [["반월섬","청룡진"],["맹룡열파","회선창"]];
  return null;
}

export function createJeoljeong222SectionedEntries(availableSkills: readonly Pick<SkillProfile,"name"|"level">[]) {
  const levelSeven = new Set(
    availableSkills
      .filter((skill) => skill.level >= 7)
      .map((skill) => skill.name)
      .filter((name) => ["청룡진", "반월섬", "선풍참혼", "질풍참", "회선창", "청룡출수", "맹룡열파"].includes(name)),
  );
  const partner = ["반월섬", "청룡출수", "회선창"].find((name) => levelSeven.has(name)) ?? "반월섬";
  const selected = ["청룡진", partner, "선풍참혼", "회선창", "청룡출수", "질풍참", "맹룡열파"]
    .filter((name, index, names) => names.indexOf(name) === index)
    .filter((name) => levelSeven.has(name))
    .slice(0, 4);
  const flurryOnePartner = selected.includes(partner) ? partner : "반월섬";
  const flurryTwo = selected.filter((name) => name !== "청룡진" && name !== flurryOnePartner);
  const flurryTwoFirst = ["선풍참혼", "회선창", "청룡출수", "질풍참", "맹룡열파"].find((name) => flurryTwo.includes(name)) ?? "선풍참혼";
  const flurryTwoSecond = flurryTwo.find((name) => name !== flurryTwoFirst) ?? "질풍참";
  const card = (skillName: string, azureDragon = false, yeongaSimGong = false) => ({ skillName, azureDragon, yeongaSimGong });
  const pair = specialFlurry(availableSkills);
  const opener = pair?.[0][0] ?? "반월섬";
  const first = [card(pair?.[0][0] ?? flurryOnePartner, false, true),card("청룡진")];
  const other = pair?.[1] ?? [flurryTwoFirst,flurryTwoSecond];
  const empowered = other[0] === "철량추" && other.length > 1 ? 1 : 0;
  const second = other.map((name,i) => card(name,false,i === empowered));
  return [
    ...[card(opener), card("청룡진"), card("유성강천", true), card("적룡필살", true, true), card("적룡포", true), card("굉열파"), card("사두룡격")].map((entry) => ({ ...entry, section: "encounter" as const })),
    ...first.map((entry) => ({ ...entry, section: "repeat-flurry" as const })),
    ...second.map((entry) => ({ ...entry, section: "repeat-flurry-2" as const })),
    ...[card("유성강천", true), card("적룡포", true, true), card("굉열파"), card("사두룡격")].map((entry) => ({ ...entry, section: "repeat-focus" as const })),
  ];
}

export const flurryLabels = {
  auto: "현재 구성 자동 인식",
  basic: "기본 · 반월 청룡 / 선풍 질풍",
  iron: "철량추 · 철량 청룡 / 철량 보조",
  four: "4난무 · 반월 청룡 / 맹룡 회선",
};
export type FlurryMode = keyof typeof flurryLabels;
