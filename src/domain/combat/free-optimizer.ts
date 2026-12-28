import { GLAVIER_SKILL_TRIPODS, GLAVIER_SKILL_BY_NAME } from "../../data/generated/glavier-skill-data.ts";
import { ENGRAVING_NAMES } from "../../data/engraving-catalog.ts";
import { arkGridOrderCoreMatchesEngraving, type GlavierClassEngraving } from "../../data/ark-grid-order-core-catalog.ts";
import type { CharacterProfile } from "../character/character-mapper.ts";
import { currentTripodName, hyperTripods } from "../skill/glavier-skill-catalog.ts";
import { gridOptions, gridSlots, setGridCore } from "./part-two-grid.ts";
import { replaceEngraving, setEngravingStage, supportsEngraving } from "./part-two-loadout.ts";

export type Change = {
  group: "특성" | "각인" | "트포" | "코어";
  from: string;
  to: string;
  points?: number;
  skill?: string;
  text: string;
  book?: string;
  slot?: number;
  tier?: number;
  apply: (p: CharacterProfile) => CharacterProfile;
};
export type Plan = { changes: Change[]; dps: number; profile: CharacterProfile };
const statKeys = {
  치명: "criticalStat", 특화: "specialization",
  신속: "swiftness", 기량: "prowess",
} as const;

// Missing preferences default to relic 4. Null means an explicit exclusion.
export type BookPreferences = Record<string, number | null>;
export function recommendationBooks(preferences: BookPreferences) {
  const levels: Record<string, number> = {};
  for (const name of ENGRAVING_NAMES) {
    const level = preferences[name];
    if (level === null) continue;
    levels[name] = Number.isInteger(level) && level >= 0 && level <= 4 ? level : 4;
  }
  return levels;
}

export function meets222SpeedFloor(
  before: CharacterProfile, after: CharacterProfile,
  snapshot: { attackSpeedPercent: number; moveSpeedPercent: number },
) {
  const points = (p: CharacterProfile) =>
    p.arkPassive.stats?.find(stat => stat.name === "신속")?.level ?? 0;
  if (points(after) >= points(before)) return true;
  return snapshot.attackSpeedPercent >= 136 && snapshot.moveSpeedPercent >= 136;
}

export function ownedCoreChoices(p: CharacterProfile, style: GlavierClassEngraving | null) {
  return gridSlots(p.arkGrid).flatMap((core, slot) => {
    if (!core?.grade || !core.point || (slot === 5 && p.partTwo?.attackCore20)) return [];
    const names = gridOptions[slot].filter(name => name !== core.name &&
      (slot >= 3 || (style && arkGridOrderCoreMatchesEngraving(name, style))));
    return [{ core, slot, names }];
  });
}

// The input is the current edit, including manual corrections. Never change
// a skill level, point budget, gem or cycle to manufacture a gain.
export function freeChanges(
  p: CharacterProfile, activeNames: Set<string>, style: GlavierClassEngraving | null,
  owned: Set<string>, books: Readonly<Record<string, number>> = recommendationBooks({}),
) {
  const result: Change[] = [];
  const stats = p.arkPassive.stats ?? [];
  const attributes = stats.flatMap(x => {
    const key = statKeys[x.name as keyof typeof statKeys];
    if (!key || x.level == null) return [];
    const value = p.partTwo?.[key] ?? Number(p.stats.find(([k]) => k === x.name)?.[1].replaceAll(",", ""));
    if (!Number.isFinite(value)) return [];
    return [{ name: x.name, level: x.level, key, value }];
  });
  for (const from of attributes) for (const to of attributes) {
    if (from === to) continue;
    if ((from.name === "신속" && to.name === "치명") ||
        (from.name === "치명" && to.name === "신속")) continue;
    for (let n = 1; n <= Math.min(from.level, 16 - to.level); n++) {
      if (from.value < n * 100) continue;
      result.push({
        group: "특성", from: from.name, to: to.name, points: n,
        text: from.name + " −" + n + "P → " + to.name + " +" + n + "P",
        apply: q => ({
          ...q,
          partTwo: { ...q.partTwo, [from.key]: from.value - n * 100, [to.key]: to.value + n * 100 },
          arkPassive: { ...q.arkPassive, stats: q.arkPassive.stats!.map(x => x.name === from.name
            ? { ...x, level: from.level - n } : x.name === to.name ? { ...x, level: to.level + n } : x) },
        }),
      });
    }
  }
  const equipped = new Set(p.engravingDetails.map(e => e.name));
  const available = Object.entries(books).filter(([name, level]) =>
    !equipped.has(name) && supportsEngraving(name) && Number.isInteger(level) && level >= 0 && level <= 4);
  p.engravingDetails.forEach((a, i) => {
    const slot = a.enhanceLevel;
    if (slot != null && Number.isInteger(slot) && slot >= 0 && slot <= 7 && a.name) {
      for (const [book, level] of available) {
        const replaced = replaceEngraving(p.engravingDetails, i, book, []);
        if (replaced[i].name !== book) continue;
        const replacement = setEngravingStage(replaced[i], level, slot);
        result.push({
          group: "각인", book, slot: i, from: a.name, to: book,
          text: a.name + " → " + book + " · 유물 " + level + "단계 / 슬롯 +" + slot,
          apply: q => {
            const engravingDetails = q.engravingDetails.map((e, index) => index === i ? replacement : e);
            return { ...q, engravingDetails, engraving: engravingDetails[0].name,
              engravings: engravingDetails.map(e => e.name) };
          },
        });
      }
    }
    p.engravingDetails.slice(i + 1).forEach((b, j) => {
      const x = a.enhanceLevel, y = b.enhanceLevel;
      if (x == null || y == null || x === y || ![a, b].every(e => supportsEngraving(e.name) &&
        (e.apiGrade ?? e.grade) === "유물" && (e.apiLevel ?? e.level) <= 4)) return;
      result.push({
        group: "각인", from: a.name, to: b.name, text: a.name + " +" + x + " ↔ " + b.name + " +" + y,
        apply: q => {
          const engravingDetails = q.engravingDetails.map((e, k) =>
            k === i ? setEngravingStage(b, b.apiLevel ?? b.level, x) :
            k === i + j + 1 ? setEngravingStage(a, a.apiLevel ?? a.level, y) : e);
          return {
            ...q, engravingDetails, engraving: engravingDetails[0].name,
            engravings: engravingDetails.map(e => e.name),
          };
        },
      });
    });
  });
  for (const skill of p.skills) {
    if (!activeNames.has(skill.name)) continue;
    const hyper = hyperTripods[skill.name];
    const tiers = hyper ? [hyper] : GLAVIER_SKILL_TRIPODS[skill.name] ?? [];
    tiers.forEach((names, index) => {
      if (!hyper && skill.level < [4, 7, 10][index]) return;
      const before = currentTripodName(skill.name, skill.tripods[index]?.name ?? "없음");
      // Gauge requirements are outside the fixed-cycle DPS comparison.
      if (skill.name === "유성강천" && (before === "지면 폭발" || before === "강력한 마무리")) return;
      // Keep the number of selected tripods fixed.
      if (!before || before === "없음") return;
      for (const name of names) {
        if (name === before || name === "없음" ||
          (!hyper && !GLAVIER_SKILL_BY_NAME[skill.name]?.tripods.some(t => t.name === name))) continue;
        result.push({
          group: "트포", tier:index, skill: skill.name, from: before, to: name, text: skill.name + " · " + before + " → " + name,
          apply: q => ({ ...q, skills: q.skills.map(s => s.id !== skill.id ? s :
            { ...s, ...(hyper && {defaultTripod:false}), tripods: s.tripods.map((t,i) => i === index ? { name, level: 1 } : t) }) }),
        });
      }
    });
  }
  for (const { core, slot, names } of ownedCoreChoices(p, style)) {
    for (const name of names) if (owned.has(name)) result.push({
      group: "코어", slot, from: core.name, to: name, text: core.name + " → " + name + " · " + core.point + "P",
      apply: q => setGridCore(q, slot, { name }),
    });
  }
  return result;
}

const compact = (text: string) => text.replace(/\s/g, "");

// Match the complete clause against available edits. Never apply the recognized
// portion of a request when any other instruction is ambiguous or unsupported.
// All candidates are relative to the same inventory. Never overwrite another edit.
export function compatible(prior: Change[], next: Change) {
  return prior.every(c => {
    if (c.group !== next.group) return true;
    if (c.group === "트포") return c.skill !== next.skill || c.tier !== next.tier;
    if (c.group === "코어") return c.slot !== next.slot;
    return ![c.from,c.to].some(name => name === next.from || name === next.to) &&
      (c.slot == null || c.slot !== next.slot);
  });
}

function fitsClause(clause: string, change: Change) {
  const from = compact(change.from), to = compact(change.to);
  let text = clause.replace(/트라이포드/g, "트포")
    .replace(/말고|빼고/g,"대신").replace(/대신에/g,"대신");
  if (change.group === "트포" && change.tier != null) {
    text = text.replace(new RegExp((change.tier + 1)+"트포"),"트포");
  }
  if (change.skill && text.startsWith(compact(change.skill))) {
    text = text.slice(compact(change.skill).length).replace(/^의/, "");
  }
  text = text.replaceAll(change.group, "").replace(/^(은|는|을|를)/, "");
  if (change.group === "특성") {
    const n = String(change.points);
    text = text.replace(/포인트|[pP]/g, "").replace(/에서|빼서|빼고|줄여서|만큼|으로|로|을|를|→|->/g, "");
    text = text.replace(/대신|내리고|빼고/g,"");
    return text === from+"-"+n+to+"+"+n || text === from + n + to || text === from + to + n || text === from + n + to + n;
  }
  if (change.group === "각인" && !change.book) {
    return [from + "↔" + to, from + "과" + to, from + "와" + to].includes(text.replace(/슬롯/g, ""));
  }
  if (text.startsWith(from)) {
    text = text.slice(from.length).replace(/^(을|를)?(대신|빼고|에서|→|->)?/, "");
  }
  return text === to || text === to + "으로" || text === to + "로" ||
    text === to + "을" || text === to + "를";
}

export function requestedPlans(
  profile: CharacterProfile, candidates: Change[], query: string,
  score: (p: CharacterProfile) => number,
): Plan[] {
  const clauses = compact(query)
    .replace(/기습(?!의대가)/g,"기습의대가").replace(/마효증/g,"마나효율증가")
    .replace(/맹룡(?!열파|난무|회도)/g,"맹룡열파").replace(/우베/g,"우회베기")
    .replace(/추베/g,"추가베기").replace(/정베/g,"정교한베기")
    .replace(/적필/g,"적룡필살").replace(/파창/g,"파괴하는창")
    .replace(/(기량|특화|치명|신속)(\d+)(?:포인트|[pP])?(?:를|을)?(?:빼고|내리고|줄이고)(기량|특화|치명|신속)/g,"$1$2→$3")
    .replace(/예둔/g, "예리한둔기").replace(/아드(?!레날린)/g, "아드레날린")
    .replace(/돌대/g, "돌격대장").replace(/저받/g, "저주받은인형").replace(/질증/g, "질량증가")
    .replace(/[.!?]+$/, "")
    .split(/[,，/;]|그리고|바꾼뒤|바꾼후|바꿔서|끼고|바꾸고|옮기고|넣고|교체하고|변경하고|설정하고|적용하고|하고/)
    .filter(Boolean);
  if (!clauses.length || clauses.length > 4) return [];
  let combinations: Change[][] = [[]];
  for (const clause of clauses) {
    const text = clause.replace(/(해줄래|해줘요?|해주세요|줄래|줘요?|주세요|해)$/, "")
      .replace(/(바꿔|옮겨|넣어|올려|찍어|껴|장착|이동|교체|변경|설정|적용|추천|비교)$/, "");
    const matches = candidates.filter(c => fitsClause(text, c));
    const first = matches[0];
    // Only an unspecified engraving slot has multiple legitimate answers.
    if (!first || (matches.length > 1 &&
      (!first.book || !matches.every(c => c.book === first.book)))) return [];
    combinations = combinations.flatMap(previous => matches.filter(c => compatible(previous,c)).map(c => [...previous, c]));
    if (!combinations.length || combinations.length > 120) return [];
  }
  return combinations.flatMap(changes => {
    const changed = changes.reduce((p, c) => c.apply(p), profile);
    const dps = score(changed);
    return Number.isFinite(dps) && dps > 0 ? [{ profile: changed, changes, dps }] : [];
  }).sort((a, b) => b.dps - a.dps).slice(0,12);
}

export async function rankFreeChanges(
  profile: CharacterProfile, base: number, candidates: Change[],
  score: (p: CharacterProfile) => number, signal: AbortSignal,
) {
  let checked = 0;
  const plans: Plan[] = [];
  const singles: Plan[] = [];
  const seen = new Set<string>();
  const ids = new Map(candidates.map((c,i) => [c,i]));
  const bookResults = new Map<string, Plan>();
  const bookSlots = new Map<string, Plan>();
  let lastYield = performance.now();
  const run = async (changes: Change[]) => {
    const key = changes.map(c => ids.get(c)).sort((a,b)=>a!-b!).join(",");
    if (seen.has(key)) return;
    seen.add(key);
    if (performance.now() - lastYield > 30) {
      await new Promise(resolve => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
    signal.throwIfAborted();
    const changed = changes.reduce((q, c) => c.apply(q), profile);
    const dps = score(changed);
    if (!Number.isFinite(dps) || dps <= 0) return;
    checked++;
    const plan = { profile: changed, changes, dps };
    const book = changes.length === 1 && changes[0].book;
    if (book) bookSlots.set(book + "/" + changes[0].slot, plan);
    if (book && dps > (bookResults.get(book)?.dps ?? 0)) bookResults.set(book, plan);
    if (changes.length === 1) singles.push(plan);
    if (Math.round(dps) > Math.round(base)) plans.push(plan);
    return plan;
  };
  for (const c of candidates) await run([c]);
  // Bounded search. Keep alternatives per category even when the first edit loses DPS.
  const byDps = (a: Plan,b: Plan) => b.dps - a.dps;
  singles.sort(byDps);
  const pool = (["특성","각인","트포","코어"] as const).flatMap(group =>
    singles.filter(p => p.changes[0].group === group).slice(0,5).map(p => p.changes[0]));
  let frontier = pool.map(c => [c]);
  for (let size=2; size<=4; size++) {
    const next: Plan[] = [];
    for (const previous of frontier) for (const c of pool) {
      if (!compatible(previous,c)) continue;
      const plan = await run([...previous,c]);
      if (plan) next.push(plan);
    }
    frontier = next.sort(byDps).slice(0,8).map(p => p.changes);
  }
  // Skip extra changes that score no better than a subset of the same edits.
  const ranked = plans.filter(plan => plan.changes.length === 1 || !plans.some(other =>
    other.changes.length < plan.changes.length &&
    Math.round(other.dps) >= Math.round(plan.dps) &&
    other.changes.every(change => plan.changes.includes(change))));
  return { checked, singles, bookResults, bookSlots, plans: ranked.sort((a,b) => b.dps - a.dps).slice(0,3) };
}
