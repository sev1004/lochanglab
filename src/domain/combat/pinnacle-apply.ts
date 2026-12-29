import type { CharacterProfile } from "../character/character-mapper.ts";
import type { GemProfile } from "../character/character-systems-parser.ts";
import { GLAVIER_SKILL_TRIPODS } from "../../data/generated/glavier-skill-data.ts";
import { specialFlurry, ironPartnerSetup, type FlurryMode } from "./flurry-cycle.ts";
import { freeChanges } from "./free-optimizer.ts";
import { withPinnacleSkills } from "./part-two-style.ts";
import { pinnaclePresets, pinnaclePreset } from "./part-two-grid.ts";
import { canEquipGem, replaceEngraving } from "./part-two-loadout.ts";

export type StarterCode = typeof pinnaclePresets[number]["code"];
const focus = ["적룡포", "굉열파", "유성강천", "사두룡격"];
const dragon = ["적룡포", "맹룡열파", "굉열파", "유성강천"];

export function applyPinnacleBuild(
  current: CharacterProfile, inventory: GemProfile[], code: StarterCode,
  speedAllowed: (candidate: CharacterProfile) => boolean,
  score?: (candidate: CharacterProfile, gems: GemProfile[]) => { move: number; dps: number } | null,
  mode: FlurryMode = "auto",
  switchingStyle = false,
) {
  const grid = pinnaclePreset(current, code);
  if (!grid) return null;
  const notes = new Set<string>();
  // Switching through the style selector first can also leave Lv.1 placeholders.
  const resetRoster = switchingStyle || (current.simulatedStyle === "절정" &&
    focus.some(name => !current.skills.some(s => s.name === name && s.level >= 7)));
  const manual = code === "222" && mode !== "auto";
  const partner = ironPartnerSetup([...current.skills,{name:"철량추",level:10}])?.partner ?? "반월섬";
  const pair = !resetRoster && !manual && code === "222" && current.arkGrid.shorthand === "222" && specialFlurry(current.skills);
  const flurry = manual && mode === "iron" ? ["철량추","청룡진",partner] :
    manual && mode === "four" ? ["반월섬","청룡진","맹룡열파","회선창"] :
    pair ? [...new Set(pair.flat())] : code === "222" ? ["반월섬", "청룡진", "선풍참혼", "질풍참"] : ["반월섬", "청룡진", "맹룡열파"];
  const damage = code === "222" ? focus : code === "122"
    ? [...focus, "맹룡열파", "반월섬"] : [...dragon, "사두룡격", "반월섬"];
  const haste = code === "222" ? ["청룡진", "반월섬", ...focus.slice(0,3), "질풍참"] :
    [...dragon, "청룡진"];
  // The 122 gem ranking must not change skill level allocation.
  const priority = code === "222" ? [...focus, ...flurry] :
    [...dragon, "사두룡격", "반월섬", "청룡진"];
  // A matching 222 loadout is the player's reference, including actual gem assignments.
  if (pair || !resetRoster && !manual && code === "222" && priority.every(name => current.skills.some(s => s.name === name && s.level >= 7)) &&
      current.arkGrid.shorthand === "222") {
    return { preserveRoster:true, profile: {...grid}, gems: inventory.map(g => ({...g})), notes: ["연격 스냅샷 유지"], priority };
  }
  const prepared = withPinnacleSkills(grid, [...priority, "적룡필살"]);
  const known = new Set(prepared.skills.map(s => s.name));
  // Within one style keep the level pool. A new style has no usable focus levels to inherit.
  const levels = new Map(prepared.skills.filter(s => canEquipGem(s.name) &&
    GLAVIER_SKILL_TRIPODS[s.name]?.length === 3).map(s => [s.name, s.level]));
  const fixed = new Map<string,number>();
  if (code !== "222") {
    // Reserve the dragon slot separately: its new level must not demote
    // an existing Lv.14 focus skill on a 222 -> 청맹적 switch.
    fixed.set("맹룡열파", Math.max(...levels.values(), 1));
    fixed.set("사두룡격", 14);
    fixed.set("반월섬", 12);
  }
  // A seven-skill build has no eighth donor for 질풍참.
  const rebuildFlurry = code === "222" && (resetRoster || [...levels.values()].filter(l => l >= 14).length >= 4);
  if (manual || rebuildFlurry) {
    for (const name of flurry) fixed.set(name, name === "질풍참" || name === "회선창" && mode === "four" ? 7 : 10);
    for (const name of focus) fixed.set(name,Math.max(1,levels.get(name) ?? 1));
    // Move points off replaced flurry skills so subsequent auto-detection sees only the new set.
    for (const name of ["철량추","반월섬","청룡진","맹룡열파","회선창","질풍참","선풍참혼","청룡출수"])
      if (levels.has(name) && !priority.includes(name)) fixed.set(name,1);
  }
  if (resetRoster) {
    for (const name of levels.keys()) {
      if (!priority.includes(name)) fixed.set(name,1);
      else if (focus.includes(name)) fixed.set(name,14);
    }
    if (code !== "222") {
      fixed.set("맹룡열파",14);
      fixed.set("청룡진",10);
    }
  }
  const ranked = priority.filter(name => levels.has(name) && !fixed.has(name));
  const donors = [...levels.keys()].filter(name => !priority.includes(name));
  for (const target of ranked) {
    const best = donors.reduce((a,b) => levels.get(a)! >= levels.get(b)! ? a : b, target);
    const previous = levels.get(target)!;
    levels.set(target, levels.get(best)!);
    levels.set(best, previous);
  }
  // Reorder within each unlocked tier so no active skill loses a tripod.
  for (const threshold of [10, 7, 4, 1]) {
    const group = ranked.filter(name => [10,7,4,1].find(n => levels.get(name)! >= n) === threshold);
    const values = group.map(name => levels.get(name)!).sort((a,b) => b - a);
    group.forEach((name,i) => levels.set(name,values[i]));
  }
  for (const [name,level] of fixed) levels.set(name,level);
  // Basic 222 matches the reference armory, including all three rows of each focus skill.
  const tips: Record<string, string[]> = {
    적룡포: ["반응 속도","파괴하는 창","약점 포착"],
    굉열파: ["재빠른 손놀림","파괴하는 창","공파섬"],
    유성강천: ["약점 포착","화력 조절",code==="222" ? "지면 폭발" : "강력한 마무리"],
    사두룡격: [code==="222" ? "화력 조절" : "재빠른 손놀림","그림자 찌르기","약점 포착"],
    청룡진: ["약점 공략","집중 공략","빠른 준비"],
    반월섬: ["약점 포착","급소 타격","강풍 베기"],
    맹룡열파: ["급소 타격",code==="122" ? "추가 베기" : "우회 베기","각성"],
    선풍참혼: ["화력 조절","신속 전진","통제"],
    질풍참: ["빠른 준비","신속 강화"],
    철량추: ["화력 조절","강한 올려차기","지면 강타"],
    회선창: ["탁월한 기동성","강인함","연속 회전"],
  };
  const skills = prepared.skills.map(s => {
    if (!levels.has(s.name) || (!priority.includes(s.name) && levels.get(s.name) === s.level)) return s;
    const level = levels.get(s.name)!;
    if (priority.includes(s.name) && level < 7) notes.add(s.name + " 레벨 부족");
    const tripods = GLAVIER_SKILL_TRIPODS[s.name].map((tier,i) => {
      const existing = tier.includes(s.tripods[i]?.name);
      const force = !manual && (s.name==="적룡포" || (s.name==="유성강천" && (code==="222" || i===2)) ||
        (code!=="222" && ((s.name==="맹룡열파" && i===1) || (s.name==="반월섬" && i===2) || (s.name==="사두룡격" && i===0))));
      const pick = priority.includes(s.name) && (resetRoster || force || !existing) ? tips[s.name]?.[i] : undefined;
      const empty = { name: "없음", level: null };
      if (level < [4,7,10][i]) {
        if (pick) notes.add(s.name + " " + pick + " 미개방");
        return empty;
      }
      const prior = s.tripods[i] ?? empty;
      if (!resetRoster && code === "222" && s.name === "유성강천" && i === 2 && prior.name === "강력한 마무리") {
        if (pick) notes.add("유성강천 강력한 마무리 유지");
        return prior;
      }
      if (!pick && priority.includes(s.name) && prior.name === "없음") notes.add(s.name + " 트포 확인");
      return pick && prior.name !== pick ? { name: pick, level: 1 } : prior;
    });
    return { ...s, level, tripods };
  });
  const gems = inventory.map(g => ({ ...g }));
  for (const slot of ["피해","가속"]) {
    const sorted = gems.filter(g => g.slot === slot && g.level && canEquipGem(g.skill))
      .sort((a,b) => b.level! - a.level!);
    if (manual && !resetRoster) {
      const used = new Set(sorted.filter(g => priority.includes(g.skill!)).map(g => g.skill));
      const empty = [...flurry,...focus].filter(n => !used.has(n));
      for (const g of sorted) {
        if (priority.includes(g.skill!)) continue;
        const next = empty.shift();
        if (next) { g.skill = next; g.id = next + "-" + slot; }
        else notes.add("남는 보석 확인");
      }
      continue;
    }
    const wanted = (slot === "피해" ? damage : haste).filter(n => known.has(n) && priority.includes(n));
    const reserved = new Set(gems.filter(g => g.slot === slot && !sorted.includes(g)).map(g => g.skill));
    const targets = [...new Set([...wanted, ...sorted.map(g => g.skill!).filter(n => priority.includes(n)), ...priority, ...sorted.map(g => g.skill!)])].filter(n => !reserved.has(n));
    if (sorted.length < wanted.length) notes.add(slot + " 보석 " + sorted.length + "개만 배치");
    if (targets.length >= sorted.length) sorted.forEach((g,i) => { g.skill = targets[i]; g.id = g.skill + "-" + slot; });
    else notes.add(slot + " 보석 중복 확인");
  }
  let profile: CharacterProfile = { ...prepared, skills };
  if (code !== "222") {
    const desired = ["원한", "기습의 대가", "돌격대장", "저주받은 인형", "질량 증가"];
    let details = current.engravingDetails;
    for (const name of desired) {
      if (details.some(e => e.name === name)) continue;
      const index = details.findIndex(e => !desired.includes(e.name));
      if (index < 0) { notes.add(name + " 슬롯 부족"); continue; }
      details = replaceEngraving(details, index, name, []);
    }
    profile = { ...profile, engravingDetails: details, engraving: details[0]?.name ?? current.engraving,
      engravings: details.map(e => e.name) };
    const best = score && bestChangStyle(profile, q => score(q,gems), code === "333");
    if (best) {
      profile = best.profile;
      notes.add("공이속 +14% 기준 " + best.distribution + " · 이속 " + Math.min(140,best.move).toFixed(2) + "%");
    } else notes.add("특성 비교 불가 · 현재 배분 유지");
    return { profile, gems, notes: [...notes], priority };
  }
  if (manual) return {profile,gems,notes:[...notes],priority};
  const changes = () => freeChanges(profile, new Set(), "절정", new Set(), {});
  const movePoints = (from: string, to: string, leave = 0) => {
    const points = profile.arkPassive.stats?.find(x => x.name === from)?.level ?? 0;
    if (points <= leave) return;
    for (const change of changes().reverse()) {
      if (change.group !== "특성" || change.from !== from || change.to !== to || change.points! > points - leave) continue;
      const next = change.apply(profile);
      if (code === "222" && from === "신속" && !speedAllowed(next)) continue;
      profile = next;
      break;
    }
  };
  movePoints("기량", "특화");
  movePoints("치명", "특화");
  movePoints("신속", "특화", code === "222" ? 5 : 0);
  if (code === "222") {
    movePoints("신속", "기량", 5);
    movePoints("기량", "치명");
  }
  return { profile, gems, notes: [...notes], priority };
}

const attributes = { 치명: "criticalStat", 특화: "specialization", 신속: "swiftness", 기량: "prowess" } as const;
type StatName = keyof typeof attributes;

export function bestChangStyle(
  p: CharacterProfile,
  score: (candidate: CharacterProfile) => {move: number; dps: number} | null,
  compareCooldown = false,
) {
  const stats = p.arkPassive.stats ?? [];
  const names = Object.keys(attributes) as StatName[];
  const base = new Map<StatName,number>();
  let budget = 0;
  for (const name of names) {
    const points = stats.find(x => x.name === name)?.level;
    const value = p.partTwo?.[attributes[name]] ?? Number(p.stats.find(([key]) => key === name)?.[1].replaceAll(",", ""));
    if (points == null || !Number.isInteger(points) || points < 0 || points > 16 ||
        !Number.isFinite(value) || value < 100 * points) return null;
    budget += points;
    base.set(name,value - 100 * points);
  }
  const spec = Math.min(16,budget);
  const rest = budget - spec;
  let best: {profile: CharacterProfile; distribution: string; move: number; dps: number} | null = null;
  // 333 keeps comparing cooldown after reaching the movement cap.
  for (let swift = Math.max(0,rest-32); swift <= Math.min(16,rest); swift++) {
    let capped = false;
    for (let crit = Math.max(0,rest-swift-16); crit <= Math.min(16,rest-swift); crit++) {
      const points = {치명:crit, 특화:spec, 신속:swift, 기량:rest-swift-crit};
      const partTwo = {...p.partTwo};
      for (const name of names) partTwo[attributes[name]] = base.get(name)! + points[name]*100;
      const profile = {...p,partTwo,arkPassive:{...p.arkPassive,stats:stats.map(x =>
        Object.hasOwn(points,x.name) ? {...x,level:points[x.name as StatName]} : x)}};
      const result = score(profile);
      if (!result || !Number.isFinite(result.dps) || result.dps <= 0) continue;
      if (result.move >= 140) capped = true;
      if (!best || (compareCooldown && (result.move >= 140) !== (best.move >= 140)
          ? result.move >= 140 : result.dps > best.dps)) best = {profile, ...result,
        distribution: names.map(n => n + " " + points[n]).join(" · ")};
    }
    if (capped && !compareCooldown) break;
  }
  return best;
}
