import type { CharacterProfile } from "../character/character-mapper.ts";
import { mapArkPassive, type GemProfile } from "../character/character-systems-parser.ts";
import { controlPresets, presetCores, type ControlCode } from "./part-two-grid.ts";
import { changeCombatStyle } from "./part-two-style.ts";
import { replaceEngraving, setEngravingStage } from "./part-two-loadout.ts";
import { changePoints } from "./upgrade-options.ts";

// Only the build choices are part of the shared templates.
type Roster = Record<string, [number, ...string[]]>;
const base: Roster = {
  연환섬: [14, "환영섬", "최후의 판단", "광휘의 창"],
  열공참: [14, "약점 포착", "환영참", "초극회전"],
  선풍참혼: [14, "빠른 준비", "협력 강화", "강화된 뇌진탕"],
  일섬각: [8, "약점 공략", "빠른 준비"],
  철량추: [7, "빠른 준비", "뇌진탕"],
  반월섬: [14, "약점 포착", "최후의 판단", "강풍 베기"],
  맹룡열파: [14, "빠른 준비", "우회 베기", "각성"],
  청룡출수: [14, "빠른 준비", "환영 출수", "최후의 판단"],
  맹룡난무: [1, "강인한 타격"],
  연가비기: [1],
};
const rosters: Record<ControlCode, Roster> = {
  "232": base,
  "절제333": {
    ...base,
    이연격: [14, "화염 베기", "최후의 판단", "속성 강타"],
    열공참: [1],
    선풍참혼: [14, "빠른 준비", "광휘의 창", "강화된 뇌진탕"],
    철량추: [7, "탁월한 기동성", "뇌진탕"],
    맹룡열파: [14, "빠른 준비", "추가 베기", "각성"],
    공의연무: [14, "마력 조절", "완벽한 착지", "신속한 대응"],
    청룡출수: [1],
  },
  "112": { ...base, 철량추: [7, "탁월한 기동성", "뇌진탕"] },
  "절제222": {
    ...base,
    열공참: [14, "약점 포착", "환영참", "단극회전"],
    철량추: [7, "화력 조절", "뇌진탕"],
    맹룡난무: [1, "최후의 판단"],
  },
};
const allocation = { 치명: 15, 신속: 13, 기량: 4, 특화: 0 };
const books = ["아드레날린", "예리한 둔기", "기습의 대가", "돌격대장", "원한"];
const commonGems = {
  피해: ["반월섬", "연환섬", "열공참", "선풍참혼", "맹룡열파", "청룡출수"],
  가속: ["연환섬", "열공참", "선풍참혼", "반월섬", "맹룡열파"],
};
const gemPlans = {
  "232": commonGems,
  "절제333": {
    피해: ["반월섬", "이연격", "연환섬", "선풍참혼", "맹룡열파", "공의연무"],
    가속: ["이연격", "연환섬", "선풍참혼", "반월섬", "공의연무"],
  },
  "112": commonGems,
  "절제222": {
    피해: commonGems.피해,
    가속: ["연환섬", "선풍참혼", "반월섬", "맹룡열파", "청룡출수"],
  },
};

export function applyControlBuild(current: CharacterProfile, inventory: GemProfile[], code: ControlCode = "232") {
  const grid = controlPresets.find(p => p.code === code)?.grid;
  if (!grid) return null;
  const prepared = presetCores(changeCombatStyle(current, "절제"), "절제", grid);
  if (!prepared || prepared.arkGrid.shorthand !== grid) return null;
  let profile = prepared;
  const roster = rosters[code];
  const targets = gemPlans[code];
  const notes: string[] = [];
  const priority = Object.keys(roster);
  if (priority.some(name => !profile.skills.some(s => s.name === name))) return null;
  const skills = profile.skills.map(s => {
    if (!Object.hasOwn(roster, s.name)) return s;
    const [level, ...names] = roster[s.name];
    return { ...s, level, defaultTripod: false, tripods: names.map(name => ({ name, level: null })) };
  });

  const original = mapArkPassive(current.raw.arkPassive, true).stats ?? [];
  let remaining = original.reduce((sum, stat) => sum + (stat.level ?? 0), 0);
  const stats = profile.arkPassive.stats ?? [];
  if (remaining && Object.keys(allocation).every(name => stats.some(s => s.name === name))) {
    if (remaining !== 32) notes.push("보유 특성 " + remaining + "P 기준 · 치명, 신속, 기량 순으로 배분");
    for (const [name, points] of Object.entries(allocation)) {
      const stat = stats.find(s => s.name === name)!;
      const level = Math.min(remaining, points);
      profile = changePoints(profile, stat.id, level);
      remaining -= level;
    }
    if (remaining) notes.push("미배분 특성 " + remaining + "P");
  } else notes.push("특성 정보 부족 · 기존 배분 유지");

  // Existing books keep their learned rank. Only replaced books borrow a
  // donor's rank. The enhancement belongs to the physical slot.
  const slots = current.engravingDetails;
  const byRank = slots.map((_, i) => i).sort((a,b) =>
    (slots[b].enhanceLevel ?? 0) - (slots[a].enhanceLevel ?? 0));
  const desired = books.slice(0, slots.length);
  const donors = slots.filter(e => !desired.includes(e.name));
  const details = slots.slice();
  desired.forEach((name, i) => {
    const index = byRank[i];
    const item = slots.find(e => e.name === name) ?? replaceEngraving([donors.shift()!], 0, name, [])[0];
    const slot = slots[index].enhanceLevel ?? 0;
    details[index] = item.enhanceLevel === slot ? item : setEngravingStage(item, item.apiLevel ?? item.level, slot);
  });
  if (slots.length < books.length) notes.push("보유 각인 슬롯 " + slots.length + "개만 적용");
  profile = { ...profile, skills, engravingDetails: details, engravings: details.map(e => e.name),
    engraving: details[0]?.name ?? current.engraving };

  const gems = inventory.map(g => ({ ...g }));
  for (const slot of ["피해","가속"] as const) {
    const sorted = gems.filter(g => g.slot === slot && g.level).sort((a,b) => b.level! - a.level!);
    const names = [...new Set([...targets[slot], ...targets.피해, "일섬각", "철량추"])];
    if (sorted.length !== targets[slot].length) notes.push(slot + " 보석 " + sorted.length + "개 보유 기준");
    sorted.forEach((gem, i) => {
      if (!names[i]) return;
      gem.skill = names[i];
      gem.id = gem.skill + "-" + slot;
    });
  }
  return { profile, gems, priority, notes, preserveRoster: false };
}
