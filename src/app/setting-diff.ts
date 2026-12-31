import { attackFoods, isAttackFood } from "../domain/combat/part-two-attack.ts";
import { cycleRate, usesFlurryPair } from "../domain/combat/part-two-cycle.ts";
import { getGlavierSkill } from "../domain/skill/glavier-skill-catalog.ts";
import { avatarSlots, avatarGrade } from "../domain/character/avatar-settings.ts";
import { readGrowth, type GrowthRow } from "../domain/character/part-two-growth.ts";
import { supportNames } from "../domain/combat/support-preview.ts";
import { manualFields } from "../domain/combat/part-two.ts";
import { gridGem, gridGems, gridSlots } from "../domain/combat/part-two-grid.ts";
import { supportsStyleSkill } from "../domain/combat/part-two-style.ts";
import type { SavedSettingSnapshot, SavedSettingComparisonSummary } from "./setting-types.ts";

type Inputs = Map<string, Map<string, string>>;
const statKeys = {
  criticalStat: "치명", specialization: "특화", swiftness: "신속", prowess: "기량",
};
const coreSlots = ["질서의 해", "질서의 달", "질서의 별", "혼돈의 해", "혼돈의 달", "혼돈의 별"];

function inputs(s: SavedSettingSnapshot, other: SavedSettingSnapshot): Inputs {
  const result: Inputs = new Map();
  function put(group: string, name: string, value: string) {
    if (!result.has(group)) result.set(group, new Map());
    result.get(group)!.set(name, value);
  }
  const p = s.character;
  const manual = p.partTwo ?? {};
  for (const slot of avatarSlots) put("아바타", slot, avatarGrade(p.avatars ?? [], slot));
  const style = p.simulatedStyle ?? p.buildName?.match(/절정|절제/)?.[0]
    ?? s.comparisonSummary?.classLabel?.match(/절정|절제/)?.[0];
  if (style) put("전투 특성", "스타일", style);
  for (const [key, name] of Object.entries(statKeys)) {
    const points = p.arkPassive.stats?.find(x => x.name === name)?.level;
    const stat = manual[key as keyof typeof statKeys] ?? p.stats.find(([k]) => k === name)?.[1];
    put("전투 특성", name, (points == null ? "" : points + "P · ") + (stat == null ? "미확인" : String(stat).replaceAll(",", "")));
  }
  p.engravingDetails.forEach((e, i) => {
    const grade = e.apiGrade ?? e.grade;
    const stage = e.apiLevel ?? e.level;
    put("각인", "각인 " + (i + 1), `${e.name} · ${grade ?? ""} ${stage ?? "?"}단계 · 슬롯 ${e.enhanceLevel ?? "?"}`);
  });
  const active = style === "절정" || style === "절제" ? style : null;
  for (const skill of p.skills) {
    if (!s.visibleSkillIds.includes(skill.id) || !supportsStyleSkill(skill.name, active)) continue;
    const tripods = skill.tripods.map(t => t?.name).filter(t => t && t !== "없음");
    put("스킬", skill.name, ["Lv. " + skill.level, ...tripods].join(" · "));
  }
  for (const g of s.gems) {
    if (g.skill && g.slot) put("보석", g.skill + " " + g.slot, g.level != null ? "Lv. " + g.level : g.name);
  }

  const counts = new Map<string, number>();
  for (const item of p.equipment) {
    const slot = item.slot;
    const index = (counts.get(slot) ?? 0) + 1;
    counts.set(slot, index);
    const label = slot === "귀걸이" || slot === "반지" || index > 1 ? slot + " " + index : slot;
    const growth = readGrowth(item);
    const add = (field: string, value: string) => put("장비·성장", label + " " + field, value);
    const row = (r: GrowthRow) => r.name + " +" + r.value + (r.percent ? "%" : "");
    if (growth.level) {
      add("등급", item.grade);
      add("레벨", String(growth.level));
      add("연마 단계", growth.polishing+"단계");
      add("별 장비", "+"+growth.star+"%");
    }
    if (growth.base.length) add("기본 효과", growth.base.map(row).join(" · "));
    if (growth.honing || growth.amp) add("재련", [growth.honing + "단계", growth.amp && row(growth.amp)].filter(Boolean).join(" · "));
    if (growth.phase || growth.phaseBonus) add("위상", [growth.phase + "단계", growth.phaseBonus && row(growth.phaseBonus)].filter(Boolean).join(" · "));
    growth.magic.forEach((r, i) => add("마력 주입 " + (i + 1), row(r)));
    growth.polish.forEach((r, i) => add("연마 " + ((r.position ?? i) + 1), row(r)));
  }
  gridSlots(p.arkGrid).forEach((core, i) => {
    if (core) put("아크 그리드", coreSlots[i], [core.name, core.grade, (core.point ?? "?") + "P"].filter(Boolean).join(" · "));
  });
  for (const name of gridGems) {
    const level = gridGem(p.arkGrid, name)?.level;
    if (level != null) put("아크 그리드", name + " 젬", "Lv. " + level);
  }

  const condition = (name: string, value: string | boolean) =>
    put("전투 조건", name, typeof value === "boolean" ? (value ? "적용" : "해제") : value);
  condition("서포터",p.support?.name??"없음");
  if(p.support){
    const [ink, moon, mir] = supportNames[p.support.job];
    const labels={haste:"공격속도 지원",fate:"운명",attack:"공증",ink,brand:"낙인",assistance:"스킬 지원",moon,secondary:p.support.buffs.secondaryName ?? "추가 버프",bright:moon+" 추가 강화",mir};
    for(const key of Object.keys(labels) as (keyof typeof labels)[])if(p.support.enabled[key])condition(labels[key],(p.support.uptime?.[key] ?? 100)+"%");
  }
  condition("펫 특성 보정", manual.missingPet ? manual.missingPet + " +160" : "조회값 유지");
  condition("대상", manual.nonBoss ? "일반" : "보스");
  if(p.engravingDetails.some(e=>e.name==="안정된 상태"))condition("생명력 65% 이상",!manual.below65);
  condition("약점 공략", !!manual.weakness);
  condition("듀얼 게이지", manual.noGauge ? "부족" : "충분");
  condition("연가공법", !manual.noYeongaBuff);
  condition("연가표식", !manual.noMark);
  condition("장비 추정 공격력", !!manual.useEstimate);
  condition("실험용 공격 20P", !!manual.attackCore20);
  condition("동료 조회 당시 보정", manual.companionPercent == null ? "미입력" : manual.companionPercent + "%");
  condition("동료 추가 성장", (manual.companionGrowthPercent ?? 0) + "%p");
  const meal = s.mealPercent ?? (s.banquetBuff ? manual.banquetPercent ?? 4 : 0);
  condition("만찬", meal === 5 ? "VIP 만찬" : meal ? "기본 만찬" : "없음");
  const food=s.selectedFood??manual.food;
  condition("요리", isAttackFood(food) ? attackFoods[food].name : s.azenaBuff ? "아제나" : s.blessingFood ? "축복" : s.wineFood ? "와인" : "없음");
  condition("치적 시너지", s.criticalRateSynergyEnabled && s.criticalRateSynergyValue + "%");
  condition("공이속 시너지", s.attackMoveSpeedSynergyEnabled && s.attackMoveSpeedSynergyValue + "%");
  for (const key of Object.keys(manualFields) as (keyof typeof manualFields)[]) {
    if (key in statKeys) continue;
    if (key === "banquetPercent") continue;
    const value = manual[key];
    put("직접 입력", manualFields[key], value == null ? "자동" : String(value));
  }

  const cycle = (key: string, value: string) => put("사이클", key, value);
  const ordered = s.cycleBuilderMode === "sequence";
  cycle("계산 방식", ordered ? "순서" : "횟수");
  const cpm = ordered && style === "절정" && usesFlurryPair(
    s.cyclePresetId, s.comparisonSummary?.coreLabel ?? null, s.cycle.some(e => e.section === "repeat-flurry-2"),
  );
  if (cpm) cycle("소수점 횟수 반영", s.fractionalCasts === false ? "끔" : "켬");
  cycle("주기 설정", s.cycleDurationMode !== "manual" ? "자동" : cpm ? (s.manualCycleCpm ?? "미입력") + " CPM" : s.manualCycleSeconds + "초");
  const sections = { encounter: "조우", "repeat-flurry": "난무", "repeat-flurry-2": "난무 2", "repeat-focus": "집중" };
  const parts = new Map<string, string[]>();
  const activeCycle = s.cycle.filter(entry => supportsStyleSkill(entry.skillName, active));
  for (const entry of activeCycle) {
    const section = ordered && entry.section ? sections[entry.section] : "구성";
    const values = parts.get(section) ?? [];
    const buffs = [entry.azureDragon && "청룡진", entry.yeongaSimGong && "X"].filter(Boolean);
    values.push(entry.skillName + (buffs.length ? " (" + buffs.join("·") + ")" : "") + (ordered ? "" : " ×" + entry.useCount));
    parts.set(section, values);
  }
  for (const [key, values] of parts) cycle(key, ordered ? values.join(" → ") : values.sort().join(" · "));
  for (const name of new Set(activeCycle.map(entry => entry.skillName))) {
    const settings = s.cycleSkillRatioSettings[name];
    if (settings?.azureCount != null) cycle(name + " 청룡진", settings.azureCount + "회");
    if (settings?.yeongaCount != null) cycle(name + " 연가심공", settings.yeongaCount + "회");
  }
  for (const [ratio, flag, rate, name, fallback] of [
    ["backAttackRate", "allCycleBackAttack", "allCycleBackAttackRate", "백어택", 100],
    ["cooldownRate", "allCycleCooldown", "allCycleCooldownRate", "쿨 활용률", 95],
  ] as const) {
    if (ratio === "cooldownRate" && cpm) continue;
    const base = (snapshot: SavedSettingSnapshot) => cycleRate(snapshot[rate], fallback);
    const effective = (snapshot: SavedSettingSnapshot, skill: string) => snapshot[flag]
      ? base(snapshot)
      : cycleRate(snapshot.cycleSkillRatioSettings[skill]?.[ratio], base(snapshot));
    cycle(name, base(s) + "%");
    for (const { skillName } of activeCycle) {
      if (ratio === "backAttackRate" && !getGlavierSkill(skillName)?.tags.backAttack) continue;
      const value = effective(s, skillName);
      if (value !== base(s) || effective(other, skillName) !== base(other))
        cycle(skillName + " " + name, value + "%");
    }
  }
  return result;
}

export function settingDiff(before: SavedSettingSnapshot, after: SavedSettingSnapshot) {
  const left = inputs(before, after);
  const right = inputs(after, before);
  return Array.from(new Set([...left.keys(), ...right.keys()]), group => {
    const a = left.get(group);
    const b = right.get(group);
    const names = new Set([...(a?.keys() ?? []), ...(b?.keys() ?? [])]);
    const rows = Array.from(names, name => ({ name, before: a?.get(name), after: b?.get(name) }))
      .filter(row => row.before !== row.after);
    return { group, rows };
  }).filter(({ rows }) => rows.length);
}

// Stored shares are unrounded percentages of total cycle damage.
export function skillDpsDiff(before?: SavedSettingComparisonSummary, after?: SavedSettingComparisonSummary) {
  if (before?.expectedDps == null || after?.expectedDps == null) return [];
  const byName = (s: SavedSettingComparisonSummary) => {
    const values = new Map<string, number>();
    for (const {skillName, damageShare} of s.skills) {
      values.set(skillName, (values.get(skillName) ?? 0) + s.expectedDps! * damageShare / 100);
    }
    return values;
  };
  const a = byName(before);
  const b = byName(after);
  return Array.from(new Set([...a.keys(), ...b.keys()]), name => {
    const left = a.get(name) ?? 0;
    const right = b.get(name) ?? 0;
    return { name, before: left, after: right, delta: right - left };
  }).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
}
