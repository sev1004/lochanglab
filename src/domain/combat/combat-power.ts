import { mapCharacterResponse, type CharacterProfile } from "../character/character-mapper.ts";
import type { GemProfile } from "../character/character-systems-parser.ts";
import { adjustedBase, ella, magicRank, magicTable, primary, readGrowth } from "../character/part-two-growth.ts";
import { avatarBonus } from "../character/avatar-settings.ts";
import { companionGrowth, equipmentAttack, normalizeAttackSettings, pet, type AttackInputs } from "./part-two-attack.ts";
import { gridGem, gridGemPercent, gridSlots, type GridGem } from "./part-two-grid.ts";
import { canEquipGem, gemChoices } from "./part-two-loadout.ts";
import { tooltipBaseAttack, tooltipCompanion } from "./part-two.ts";

// Dealer score factors observed in the supplied LO4 V2 simulator reference.
// Percentages used for combat power are independent of skill damage and uptime.
const gemPoints = [0, 102, 148, 197, 248, 301, 357, 416, 477, 542, 610, 682, 719];
const multiplier = (percent: number) => 1 + percent / 100;
const dealerBooks = new Set([
  "원한", "저주받은인형", "돌격대장", "기습의대가", "마나효율증가", "아드레날린",
  "안정된상태", "질량증가", "예리한둔기", "속전속결", "타격의대가", "바리케이드",
  "결투의대가", "슈퍼차지", "약자무시", "달인의저력", "정밀단도", "에테르포식자", "추진력",
]);

export function parseCombatPower(value: CharacterProfile["apiCombatPower"] | undefined) {
  const text = String(value ?? "").trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null;
  const score = Number(text.replaceAll(",", ""));
  return Number.isFinite(score) ? score : null;
}

function orbBonus(profile: CharacterProfile) {
  const orb = profile.raw.equipment?.find(item => item.Type === "보주");
  if (!orb) return { score: 0, flat: 0 };
  const text = (orb.Tooltip ?? "").replace(/<[^>]*>/g, "").replaceAll(",", "");
  const max = Number(text.match(/최대\s*낙원력\s*[:：]\s*(\d+)/)?.[1]);
  if (orb.Name === "뇌운의 보주" || /시즌\s*5\s*달성/.test(text)) {
    return Number.isFinite(max) ? { score: 0, flat: 4250 + 37 * max / 100000 } : null;
  }
  const weight = ["운율의 파도 보주", "생명의 대지 보주"].includes(orb.Name ?? "") ? 3.6
    : ["확산하는 안개의 보주", "타오르는 태양의 보주"].includes(orb.Name ?? "") ? 4.32 : null;
  return weight && Number.isFinite(max) ? { score: 10.8 + weight * max / 1e6, flat: 0 } : null;
}

function gridPower(profile: CharacterProfile) {
  const level = (kind: GridGem) => gridGemPercent(kind, gridGem(profile.arkGrid, kind)?.level ?? 0);
  let additional = level("추가 피해");
  let coreRate = 1, coreFlat = 0, corePercent = 0, weaponFlat = 0, weaponPercent = 0;
  const unknown: string[] = [];
  for (const [slot, core] of gridSlots(profile.arkGrid).entries()) {
    if (!core?.name) continue;
    const { grade, point, name } = core;
    if (!grade || !["고대", "유물", "전설", "영웅"].includes(grade) || point == null) {
      unknown.push([slot, name, grade, point].join("/"));
      continue;
    }
    const points = Math.min(point, grade === "영웅" ? 10 : grade === "전설" ? 14 : 20);
    if (points < 10) continue;
    const ancient = grade === "고대";
    const extra = Math.max(0, points - 17);
    const tier = points >= 17 ? 2 : points >= 14 ? 1 : 0;
    const bonus = tier === 2 ? (ancient ? 1 : 0) + Math.round(50 * extra / 3) / 100 : 0;
    const rate = (low: number, mid: number, high: number) =>
      multiplier([low, mid, high][tier] + bonus);
    if (slot < 2) coreRate *= rate(1.5, 4, 7.5);
    else if (slot === 2) coreRate *= rate(1, 2.5, 4.5);
    else if (name === "현란한 공격") coreRate *= rate(0.5, 1, 2.7);
    else if (name === "불타는 일격") coreRate *= rate(0.5, 1, 2.5);
    else if (["재빠른 공격", "흡수의 일격", "부수는 일격"].includes(name)) coreRate *= rate(0, 0.5, 1.5);
    else if (name === "안정적인 공격") {
      additional += (tier >= 1 ? 0.7 : 0) + (tier === 2 ? (ancient ? 2.8 : 1.4) : 0) + 0.23 * extra;
    } else if (name === "공격" || name === "무기") {
      const count = tier === 2 ? (ancient ? 3 : 2) : 0;
      const stacks = count + Number(tier >= 1);
      if (name === "공격") {
        coreFlat = 900 * (1 + count);
        corePercent = 0.55 * stacks + 0.16 * extra;
      } else {
        weaponFlat = 1300 * (1 + count);
        weaponPercent = 0.75 * stacks + 0.23 * extra;
      }
    }
  }
  return {
    attack: { coreFlat, corePercent, weaponFlat, weaponPercent, gridGemPercent: level("공격력") },
    factor: coreRate * multiplier(additional) * multiplier(level("보스 피해")),
    unknown,
  };
}

function loadout(p: CharacterProfile, gems: readonly GemProfile[]) {
  const grid = gridPower(p);
  const unknown = grid.unknown;
  const attack: AttackInputs = {
    ...grid.attack, equipmentPrimary: 0, expedition: 0, cards: 0, avatarPercent: avatarBonus(p.avatars),
    banquetPercent: 0, baseFlat: 0, amplification: 0, gemPercent: 0, phasePercent: 0, companionPercent: 0,
  };
  let skillBp = 0, maximum = 0, mastery = 0, esther = 0, score = 0, books = 1;
  for (const item of p.equipment) {
    const growth = readGrowth(item);
    if (item.grade === "에스더") {
      const stage = ella(growth.level);
      if (stage) esther = stage * 2;
      else unknown.push("엘라 " + growth.level);
    }
    // The three primary stat lines describe the same piece of equipment.
    const base = growth.base.find(row => row.name === "무기 공격력") ?? growth.base[0];
    if (base) {
      const value = adjustedBase(base.value, growth.star);
      if (base.name === "무기 공격력") attack.weaponFlat += value;
      else attack.equipmentPrimary += value;
    } else unknown.push(item.id + "/" + item.itemLevel);
    attack.amplification += growth.amp?.value ?? 0;
    attack.phasePercent += growth.phaseBonus?.value ?? 0;
    for (const { name, value, percent } of [...growth.polish, ...growth.magic]) {
      if (name === primary || ["힘", "민첩", "지능"].includes(name)) attack.equipmentPrimary += value;
      if (name === "기본 공격력" && !percent) attack.baseFlat += value;
      if (name === "무기 공격력" && percent) attack.weaponPercent += value;
      if (name === "극대화" || name === "가호") maximum += value;
      if (name === "숙련도" || name === "성흔") mastery += value;
    }
    for (const row of growth.magic) {
      if (row.name === "스킬 피해") skillBp += Math.round(row.value * 100);
      if (row.name !== "스킬 위력") continue;
      // Apply the 35% bonus before truncating each line, using the original
      // tier value. The tooltip already lost precision at the phase step.
      const rank = magicRank(item.slot, row, growth.phase);
      const base = magicTable(item.slot)[row.name]?.[rank];
      if (base == null || growth.phase < 1 || growth.phase > 11) {
        unknown.push([item.id, row.index, growth.phase, row.name, row.value].join("/"));
        continue;
      }
      skillBp += Math.floor(base * (100 + 15 * (growth.phase - 1)) * 135 / 10000);
    }
  }
  const slots = new Set<string>();
  for (const gem of gems) {
    if (!gem.slot || !gem.skill || !canEquipGem(gem.skill)) continue;
    const id = gem.skill + "/" + gem.slot;
    if (slots.has(id)) continue;
    slots.add(id);
    const level = gem.level ?? 0;
    const choice = gemChoices.find(x => x.level === level);
    if (!choice) { unknown.push(id + "/" + level); continue; }
    score += gemPoints[level];
    attack.gemPercent += choice.base;
  }
  for (const book of p.engravingDetails) {
    const stage = book.apiLevel ?? book.level, slot = book.enhanceLevel;
    if (book.grade !== "유물" || !dealerBooks.has(book.name.replaceAll(" ", "")) ||
      slot == null || slot < 0 || slot > 7 || stage < 0 || stage > 4) {
      unknown.push([book.name, book.grade, stage, slot].join("/"));
      continue;
    }
    books *= multiplier(15 + 0.75 * (stage + slot));
  }
  const stats = ["치명", "특화", "신속", "기량"] as const;
  const keys = ["criticalStat", "specialization", "swiftness", "prowess"] as const;
  const traits = stats.reduce((sum, name, i) => sum + (p.partTwo?.[keys[i]] ??
    Number(p.stats.find(([key]) => key === name)?.[1].replaceAll(",", "") ?? 0)), 0)
    + (p.partTwo?.missingPet ? 160 : 0);
  return {
    attack, unknown: JSON.stringify(unknown),
    factors: {
      "연마·마력 주입": multiplier(skillBp / 100) * multiplier(maximum * 0.02) * multiplier(mastery * 0.02),
      "엘라": multiplier(esther), "각인": books, "보석": multiplier(score / 100),
      "특성 합계": multiplier(traits * 0.03), "아크그리드": grid.factor,
    },
  };
}

// Recover one common residual from the lookup. Never fit a new one after editing.
// Missing roster stats, food and companion bonuses cannot be separated by this fit.
function attackRatio(a: AttackInputs, b: AttackInputs, observed: number | null, companion: number, flat: number, growth: number) {
  const normalize = (input: AttackInputs) => ({
    ...input, companionPercent: companion, baseFlat: input.baseFlat + flat,
  });
  const start = normalize(a), end = normalize(b);
  end.companionPercent += growth;
  if (JSON.stringify(start) === JSON.stringify(end)) return 1;
  if (!start.weaponFlat || !start.equipmentPrimary || !end.weaponFlat || !end.equipmentPrimary) return null;
  const { increase, weapon } = equipmentAttack(start, false);
  if (observed && weapon > 0) {
    const raw = observed / multiplier(increase) / (1 + start.amplification / 14000) - start.baseFlat;
    const primary = 6 * raw ** 2 / weapon;
    const residual = primary / multiplier(start.avatarPercent + pet.primaryPercent) - 477 - start.equipmentPrimary;
    if (raw <= 0 || !Number.isFinite(residual)) return null;
    start.expedition = end.expedition = residual;
  }
  const total = (input: AttackInputs) =>
    (equipmentAttack(input, false).base + input.coreFlat) * multiplier(input.corePercent + input.gridGemPercent);
  return total(end) / total(start);
}

export function combatPowerReference(profile: CharacterProfile) {
  const score = parseCombatPower(profile.apiCombatPower);
  if (score == null) return null;
  const source = mapCharacterResponse(profile.raw);
  return {
    score, original: loadout(source, source.gems), orb: orbBonus(source),
    base: tooltipBaseAttack(source), companion: tooltipCompanion(source),
  };
}

export function simulateCombatPower(
  profile: CharacterProfile,
  gems: readonly GemProfile[] = profile.gems,
  reference = combatPowerReference(profile),
) {
  if (!reference) return null;
  const { score, original, orb } = reference;
  const current = loadout(profile, gems);
  const unavailable = (reason: string) => ({ score, reason, projected: null } as const);
  if (current.unknown !== original.unknown) return unavailable("변경한 장비·각인·코어의 기준 수치가 부족해요.");
  const ratings = current.factors;
  const factors = (Object.keys(ratings) as (keyof typeof ratings)[]).map(name => ({
    name, ratio: ratings[name] / original.factors[name],
  }));
  const companion = normalizeAttackSettings(profile.partTwo ?? null).companionPercent ?? reference.companion ?? 0;
  const growth = companionGrowth(profile.partTwo?.companionGrowthPercent, companion);
  const attack = attackRatio(original.attack, current.attack, reference.base, companion, orb?.flat ?? 0, growth);
  if (attack == null) return unavailable("기준 장비의 공격력 정보가 부족해요.");
  const changes = [{ name: "공격력", ratio: attack }, ...factors].filter(x => Math.abs(x.ratio - 1) > 1e-10);
  if (changes.length && (!orb || score <= orb.score)) return unavailable("조회 전투력 또는 보주 점수를 확인할 수 없어요.");
  const fixed = orb?.score ?? 0;
  const power = (score - fixed) * changes.reduce((total, x) => total * x.ratio, 1) + fixed;
  if (!Number.isFinite(power) || power < 0) return unavailable("세팅 수치를 확인해 주세요.");
  const projected = Math.round(power * 100) / 100;
  return { score, projected, delta: Math.round((projected - score) * 100) / 100, changes };
}
