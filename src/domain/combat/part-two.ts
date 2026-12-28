import { avatarBonus } from "../character/avatar-settings.ts";
import { growthCombatLines, isAccessory } from "../character/part-two-growth.ts";
import {
  withFood, isAttackFood, type AttackFood,
  detectAzena,
  inferGrowthBuffs,
  missingPrimaryRange,
  pet,
  equipmentAttack,
  normalizeAttackSettings,
  type AttackSettings,
} from "./part-two-attack.ts";
import {
  mapCharacterResponse,
  type CharacterProfile,
} from "../character/character-mapper.ts";
import { mapArkPassive, type GemProfile } from "../character/character-systems-parser.ts";
import {
  canEquipGem,
  setEngravingStage,
  gemChoices,
} from "./part-two-loadout.ts";
import {
  resolveArkGridCommonCoreEffects,
  resolveArkGridOrderCoreEffects,
} from "../../data/ark-grid-common-core.ts";
import { findArkGridOrderCoreDefinition } from "../../data/ark-grid-order-core-catalog.ts";
import {
  createArkGridOrderCommonDamageSnapshot,
  resolveArkGridOrderSkillEffects,
} from "../../data/ark-grid-order-skill-effects.ts";
import { parseTooltip } from "../character/equipment-parser.ts";
import {
  FLURRY_SKILL_DAMAGE_MULTIPLIER,
} from "./combat-stat-snapshot.ts";

import { observedAttributes, attributeRange, convertedAttribute, type AttributeEffect, observedGaugeBonus } from "../../data/part-two-attributes.ts";

export const manualFields = {
  switchSeconds: "스탠스 전환 후 (초)",
  bossScale: "보스 방어 적용 후 피해 (%)",
  burnDps: "불타는 일격 실측 화상 DPS",
  bossDamage: "보스 피해 총합 (%)",
  secretBonus: "연가비기 기본 피해 이관 (%)",
  power: "스킬 위력 (%)",
  adrenalineStacks: "아드레날린 중첩 (0~6)",
  keenChance: "예리한 둔기 감소 확률 (%)",
  equipmentPrimary: "장비 주스탯 합계",
  weaponFlat: "무기 공격력 합계 (증가율 전)",
  amplification: "공격 증폭력",
  baseFlat: "기본 공격력 고정 증가량",
  expedition: "물약·원정대 주스탯",
  cards: "카드 누적 주스탯",
  avatarPercent: "아바타 주스탯 (%)",
  banquetPercent: "만찬 주스탯 (%)",
  minRoll: "일반 최소 피해 (%)",
  maxChance: "극대화 확률 (%)",
  card: "카드 피해 (%)",
  species: "종족 피해 (%)",
  attack: "최종 공격력",
  baseAttack: "기본 공격력 (코어·젬 적용 전)",
  criticalStat: "치명",
  specialization: "특화",
  swiftness: "신속",
  prowess: "기량",
  crit: "치명타 적중률 (%)",
  critDamage: "치명타 피해 총합 (%)",
  skill: "스킬 피해 (%)",
  additional: "추가 피해 (%)",
  outgoing: "적에게 주는 피해 (%)",
  cooldown: "공통 쿨감 (%)",
  attackSpeed: "공격 속도 총합 (%)",
  moveSpeed: "이동 속도 총합 (%)",
};
export type ManualStats = AttackSettings & {
  food?: AttackFood | "none" | "azena" | "blessing" | "wine";
  missingPet?: "치명" | "특화" | "신속" | "기량";
  nonBoss?: boolean;
  noYeongaBuff?: boolean;
  noMark?: boolean;
  weakness?: boolean;
  useEstimate?: boolean;
  noGauge?: boolean;
  below65?: boolean;
  attackCore20?: boolean;
} & Partial<Record<keyof typeof manualFields, number>>;
type Source = Pick<
  CharacterProfile,
  | "raw"
  | "support"
  | "avatars"
  | "stats"
  | "equipment"
  | "engravingDetails"
  | "arkPassive"
  | "arkGrid"
  | "combat"
  | "partTwo"
>;
type GemBonus = { damage?: number; cooldown?: number; castSpeed?: number };
const labels = {
  "스킬 피해": "skill",
  "추가 피해": "additional",
  "적에게 주는 피해": "outgoing",
  "보스 몬스터에게 주는 피해": "boss",
  "보스 등급 이상 몬스터에게 주는 피해": "boss",
  "보스 피해": "boss",
  보스피해: "boss",
  "치명타 적중률": "crit",
  "치명타 피해": "critDamage",
  "치명타 피해량": "critDamage",
  "공격 속도": "attackSpeed",
  "이동 속도": "moveSpeed",
  "기본 공격력": "baseAttack",
  "무기 공격력": "weapon",
  공격력: "attack",
  힘: "strength",
  "주 스탯": "strength",
  주스탯: "strength",
  "모든 능력치": "strength",
  "공격력 증폭": "amplification",
  "공격 증폭": "amplification",
  민첩: "dexterity",
  지능: "intelligence",
  "스킬 위력": "power",
  "공격 증폭력": "amplification",
  극대화: "maximum",
  숙련도: "mastery",
  피해량: "damage",
  "피해량 증가": "damage",
  "재사용 대기시간": "cooldown",
  "재사용 대기시간 감소": "cooldown",
  "스킬 시전 속도": "castSpeed",
} as const;
type Key = (typeof labels)[keyof typeof labels];
type Contribution = {
  origin: "equipment" | "gem" | "core" | "grid" | "other";
  section?: string;
  source: string;
  label: string;
  key: Key;
  value: number;
  percent: boolean;
};
function numeric(value?: string) {
  const raw = value?.replaceAll(",", "").trim();
  return raw &&
    /^\d+(?:\.\d+)?%?$/.test(raw) &&
    Number.isFinite(parseFloat(raw))
    ? parseFloat(raw)
    : null;
}

// Accept only a complete, unconditional statement. Ranges, thresholds,
// alternatives and tooltips describing another level cannot be summed safely.
function parseEffect(
  line: string,
  source: string,
  origin: Contribution["origin"],
): Contribution | null {
  const match = line
    .trim()
    .replace(/^힘\s*[,/·]\s*민첩\s*[,/·]\s*지능/, "힘")
    .replace(/^(기본|무기)공격력/, "$1 공격력")
    .replace(/^기본 공격력 증가율/, "기본 공격력")
    .replace(/^공격증폭력/, "공격 증폭력")
    .match(
      /^([가-힣 ]+?)(?:이|가)?\s*[:+]?\s*([\d,.]+)\s*(%)?\s*(증가|감소)?(?:한다|합니다)?\.?\s*(?:\((?:초|중|상|최상)급\))?$/,
    );
  if (!match) return null;
  const label = match[1].trim();
  if (!Object.hasOwn(labels, label)) return null;
  const key = labels[label as keyof typeof labels];
  const value = numeric(match[2]);
  if (
    value === null ||
    (match[4] === "감소" && key !== "cooldown") ||
    (key === "cooldown" && !line.includes("감소"))
  )
    return null;
  return { origin, key, label, source, value, percent: !!match[3] };
}

function collectStats(
  profile: Source,
  gems: readonly GemProfile[],
  banquet: boolean,
  companionPercent: number,
  secondsSinceStanceSwitch?: number,
  originalSkill?: {
    sourceSkill: number;
    sourcePower: number;
    power: number;
    gridAdditional: number;
  } | null,
) {
  const manual = profile.partTwo ?? {};
  const boss = !manual.nonBoss;
  secondsSinceStanceSwitch ??= manual.switchSeconds;
  const conditional = { back: 1, mana: 1, speedRate: 0 };
  const warnings = new Set<string>();
  const contributions: Contribution[] = [];
  const skillGems: Record<string, GemBonus> = Object.create(null);
  const stat = (name: string) =>
    numeric(profile.stats.find(([type]) => type === name)?.[1]);
  const totals = (key: Key, percent = true) =>
    contributions.filter((c) => c.key === key && c.percent === percent);
  const sum = (key: Key, percent = true) =>
    totals(key, percent).reduce((n, c) => n + c.value, 0);
  const product = (key: Key) =>
    totals(key).reduce((n, c) => n * (1 + c.value / 100), 1);
  function collect(
    source: string,
    lines: string[],
    origin: Contribution["origin"],
    gem?: GemProfile,
  ) {
    let section = "";
    const seen = new Set<string>();
    for (const line of lines) {
      const heading =
        origin === "equipment" &&
        line.match(
          /^\[?(연마|마력|기본|특수|추가|위상)(?:\s*주입|\s*효과|\s*옵션|\s*단계|\s*위상|\s*\d|\]|[:：]|$)/,
        );
      if (heading) section = heading[1];
      const row = parseEffect(
        line.replace(
          /^(?:\[(?:연마|마력|특수|위상)(?:\s*효과)?\]\s*[:：]?|(?:연마|마력|특수|위상)(?:\s*효과)?\s*[:：])\s*/,
          "",
        ),
        source,
        origin,
      );
      if (origin === "core" && row?.key !== "attack") continue;
      if (!row) continue;
      if (section) row.section = section;
      const id = [section, row.key, row.value, row.percent].join("/");
      if (section !== "연마" && section !== "마력" && seen.has(id)) {
        warnings.add(source + " 반복 문구 한 번만 반영");
        continue;
      }
      seen.add(id);
      if (
        gem?.skill &&
        row.percent &&
        (row.key === "damage" ||
          row.key === "skill" ||
          row.key === "cooldown" ||
          row.key === "castSpeed")
      ) {
        const bonus = (skillGems[gem.skill] ??= {});
        if (
          gem.slot === "피해" &&
          (row.key === "damage" || row.key === "skill")
        )
          bonus.damage = row.value;
        if (gem.slot === "가속" && row.key === "cooldown" && row.value <= 100)
          bonus.cooldown = row.value;
        if (gem.slot === "가속" && row.key === "castSpeed")
          bonus.castSpeed = row.value;
      } else if (!gem || row.key === "baseAttack") contributions.push(row);
    }
  }
  if (!profile.equipment.length) warnings.add("장비 정보 없음");
  if (!profile.engravingDetails.length) warnings.add("각인 정보 없음");
  if (!profile.arkPassive.styles?.length) warnings.add("습득 패시브 정보 없음");
  if (!profile.arkGrid.effects.length) warnings.add("그리드 합산 효과 없음");

  if (!gems.length) warnings.add("장착 보석 정보 없음");
  for (const item of profile.equipment) {
    if (!item.growth) continue;
    collect(item.id, growthCombatLines(item), "equipment");
    if (!item.growth.lines.length) warnings.add(item.slot + " 툴팁 누락");
  }
  const seen = new Set<string>();
  let adrenaline = 0;
  let keenPenalty = 1;
  for (const item of profile.engravingDetails) {
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    const description =
      (
        item.description ||
        setEngravingStage(
          item,
          item.apiLevel ?? item.level,
          item.enhanceLevel ?? 0,
        ).description
      )?.replace(/<[^>]*>/g, "") ?? "";
    const rate = (pattern: RegExp) =>
      Number(description.match(pattern)?.[1] ?? 0);
    const direct = rate(/주는 피해(?:량)?가\s*([\d.]+)%/);
    if (item.name === "아드레날린") {
      const stack = rate(/공격력이\s*([\d.]+)%/);
      const chance = rate(/치명타 적중률이(?: 추가로)?\s*([\d.]+)%/);
      if (stack && chance) {
        const stacks = Math.min(
          6,
          Math.max(0, Math.floor(manual.adrenalineStacks ?? 6)),
        );
        adrenaline = stack * stacks;
        if (stacks === 6)
          contributions.push({
            origin: "other",
            source: item.name,
            key: "crit",
            label: "6중첩 치명타 적중률",
            value: chance,
            percent: true,
          });
        continue;
      }
    }
    if (item.name === "예리한 둔기") {
      const damage = rate(/치명타 피해(?:량)?이?\s*([\d.]+)%/);
      if (damage) {
        keenPenalty = 1 - (manual.keenChance ?? 10) * 0.002;
        contributions.push({
          origin: "other",
          source: item.name,
          key: "critDamage",
          label: "치명타 피해",
          value: damage,
          percent: true,
        });
        continue;
      }
    }
    if (item.name === "안정된 상태" && manual.below65) continue;
    if (item.name === "질량 증가" && direct) {
      contributions.push({
        origin: "other",
        source: item.name,
        key: "attackSpeed",
        label: "공격 속도",
        value: -10,
        percent: true,
      });
    }
    if (item.name === "돌격대장" && /이동속도/.test(description)) {
      conditional.speedRate = rate(/증가량의\s*([\d.]+)%/) / 100;
      if (conditional.speedRate) continue;
    }
    if (
      /주는 피해(?:량)?가/.test(description) &&
      item.name === "마나 효율 증가"
    ) {
      conditional.mana = 1 + direct / 100;
      continue;
    }
    if (
      /주는 피해(?:량)?가/.test(description) &&
      ["원한", "기습의 대가", "저주받은 인형", "질량 증가", "안정된 상태"].includes(item.name)
    ) {
      if (item.name === "기습의 대가")
        conditional.back = 1 + rate(/백어택 성공 시[^%]*?([\d.]+)%/) / 100;
      contributions.push({
        origin: "other",
        source: item.name,
        key: item.name === "원한" ? "boss" : "outgoing",
        label: "각인 피해",
        value: direct,
        percent: true,
      });
      continue;
    }
    const count = contributions.length;
    collect(item.name, parseTooltip(item.description, true).lines, "other");
    if (item.enhanceLevel && !item.description?.includes("강화"))
      warnings.add(item.name + " 슬롯 강화 포함 여부 미확인");
    if (count === contributions.length || item.enhanceLevel == null)
      warnings.add(item.name + " 각인 효과 또는 강화 미확인");
  }
  // v11 Styles contains learned rows only. Own these effects by name so a
  // separate tooltip line or a duplicate style cannot add another 6%.
  const learned = new Set<string>();
  // Grid Effects is the active aggregate. Socket gems and threshold
  // previews from Slots must not be applied a second time.
  for (const effect of [
    ...(profile.arkPassive.styles ?? []),
    ...profile.arkGrid.effects,
  ]) {
    const grid = profile.arkGrid.effects.includes(effect);
    const name = effect.name.replace(/\s/g, "");
    if (
      !grid &&
      [
        "절제",
        "난무이동",
        "난무강화",
        "치명적인베기",
        "연가비기",
        "연가표식",
      ].includes(name)
    ) {
      if (learned.has(name)) continue;
      learned.add(name);
      if (
        name === "난무이동" ||
        name === "치명적인베기" ||
        name === "연가표식"
      ) {
        contributions.push({
          origin: "other",
          source: effect.name,
          key: "outgoing",
          label: "적에게 주는 피해",
          value: name === "난무이동" ? 20 : 6,
          percent: true,
        });
      }
      continue;
    }
    if (
      !grid &&
      [
        "강력한찌르기",
        "전환난무",
        "절정I",
        "절정II",
        "절정III",
        "연가심공",
      ].includes(name)
    ) {
      if (learned.has(name)) continue;
      learned.add(name);
      if ((name !== "절정I" && name.startsWith("절정")) || name === "연가심공")
        continue;
      contributions.push({
        origin: "other",
        source: effect.name,
        key: "outgoing",
        label: "적에게 주는 피해",
        value: name === "절정I" ? 25 : 6,
        percent: true,
      });
      continue;
    }
    const count = contributions.length;
    collect(
      effect.name,
      effect.tooltip
        ? parseTooltip(effect.tooltip, true).lines
        : (effect.description ?? "").split(" · "),
      grid ? "grid" : "other",
    );
    if (count === contributions.length)
      warnings.add(effect.name + " 효과 미확인");
  }
  const piercing = learned.has("강력한찌르기");
  const conversion = learned.has("전환난무");
  const yeonga = learned.has("연가심공");
  if (learned.has("연가비기") && manual.secretBonus == null)
    warnings.add("연가비기 구 계수에 이관 피해 +200% 가정");
  const stanceSpeed = learned.has("절정I") ? 15 : 0;
  // The three 222 cores already have separate v11 hooks for the tooltip,
  // fate, cooldown and hit conditions. Resolve the remaining slots individually
  // so mixed builds keep their modifiers without multiplying 222 twice.
  const orderNames = ["적룡연격", "집중 강화", "한 점 돌파"];
  const styleText = [
    profile.arkPassive.title,
    ...(profile.arkPassive.styles ?? []).map((s) => s.name),
  ].join(" ");
  const style = styleText.includes("절제")
    ? "절제"
    : styleText.includes("절정") || yeonga
      ? "절정"
      : null;
  const otherOrder: Source["arkGrid"]["cores"] = [];
  const points = new Map<string, number>();
  let manaCoreCooldown = 0, enemyDefenseReduction = 0, incomingCritical = 0;
  const relicCore = (name: string) =>
    profile.arkGrid.cores.find((c) => c.name === name)?.grade === "유물";
  const orderRows = new Map<string, Map<number, string>>();
  const chaosRows = {
    normal: new Map<number, number>(),
    critical: new Map<number, number>(),
    boss: new Map<number, number>(),
  };
  // The test core replaces the star core. Never feed it into final attack twice.
  if (manual.attackCore20) {
    contributions.push(
      {
        origin: "core",
        source: "공격 20P 실험",
        label: "공격력",
        key: "attack",
        value: 3600,
        percent: false,
      },
      {
        origin: "core",
        source: "공격 20P 실험",
        label: "공격력",
        key: "attack",
        value: 2.68,
        percent: true,
      },
    );
  }
  for (const sourceCore of profile.arkGrid.cores) {
    const definition = findArkGridOrderCoreDefinition(sourceCore.name);
    const core = definition ? { ...sourceCore, name: definition.name } : sourceCore;
    if (manual.attackCore20 && (core.name === "공격" || core.name === "구원"))
      continue;
    if (points.has(core.name)) continue;
    if (definition && style && definition.classEngraving !== style) continue;
    const order = orderNames.includes(core.name);
    if (order && !yeonga) continue;
    const point = core.point ?? 0;
    points.set(core.name, point);
    if (definition && !order) {
      if (core.grade !== "고대" && core.grade !== "유물") {
        warnings.add(core.name + " 코어 등급 미확인");
      } else {
        otherOrder.push(core);
      }
      continue;
    }
    const lines = core.tooltip
      ? parseTooltip(core.tooltip, true).lines
      : (core.description ?? "").split(" · ");
    // Public grade table fallback. Prefer the equipped tooltip for each threshold.
    if (["흐르는 마나", "강철의 흔적", "치명적인 흔적"].includes(core.name)) {
      const text = lines.join(" ").split(/(?=\[\d+P\])/i);
      const row = (tier: number, pattern: RegExp, ancient: number, relic = ancient) => {
        if (point < tier) return 0;
        const match = text.find(s => s.toUpperCase().startsWith("[" + tier + "P]"))?.match(pattern);
        if (match) return Number(match[1]);
        if (ancient !== relic && !["유물","고대"].includes(core.grade ?? "")) {
          warnings.add(core.name + " 등급 미확인");
          return 0;
        }
        return core.grade === "유물" ? relic : ancient;
      };
      if (core.name === "흐르는 마나") {
        const cd = /재사용 대기시간이\s*([\d.]+)%/;
        manaCoreCooldown = row(14, cd, 0.4) + row(17, cd, 1.6, 0.8) +
          [18, 19, 20].reduce((v, n) => v + row(n, cd, 0.13), 0);
      } else if (core.name === "강철의 흔적") {
        const defense = /대상의 모든 방어력을\s*-?([\d.]+)%/;
        enemyDefenseReduction = row(10, defense, 0.2) + row(17, defense, 0.8, 0.4);
      } else {
        const crit = /치명타 피해량을\s*([\d.]+)%/;
        incomingCritical = row(10, crit, 0.3) + row(17, crit, 1.2, 0.6);
      }
      if (enemyDefenseReduction || incomingCritical) warnings.add("혼돈의 달 6초 효과 상시 유지 가정");
      continue;
    }
    if (["신념의 강화", "불굴의 강화", "낙인의 흔적", "생명", "방어"].includes(core.name)) continue;
    if (order) {
      const rows = new Map<number, string>();
      for (const row of lines.join(" ").split(/(?=\[\d+P\])/)) {
        const tier = Number(row.match(/^\[(\d+)P\]/)?.[1]);
        if (tier && tier <= point) rows.set(tier, row);
      }
      if (!rows.size && core.grade === "유물") {
        for (const r of resolveArkGridOrderCoreEffects(core)) {
          if (r.originalEffect)
            rows.set(
              r.point,
              (rows.get(r.point) ?? "") + " " + r.originalEffect,
            );
        }
      }
      orderRows.set(core.name, rows);
    } else if (core.name === "현란한 공격" || core.name === "불타는 일격") {
      for (const row of lines.join(" ").split(/(?=\[\d+P\])/)) {
        const threshold = Number(row.match(/^\[(\d+)P\]/)?.[1]);
        if (!threshold || threshold > point) continue;
        for (const match of row.matchAll(
          /(치명타 시 |보스 이상 )?적에게 주는 피해(?:량)?가\s*([\d.]+)%/g,
        )) {
          const bucket = match[1]?.startsWith("치명")
            ? "critical"
            : match[1]
              ? "boss"
              : "normal";
          chaosRows[bucket].set(threshold, Number(match[2]));
        }
      }
    } else if (
      core.name === "공격" &&
      lines.some((l) => l.includes("P]") || l.includes("공격력"))
    ) {
      for (const line of lines.join(" ").split(/(?=\[\d+P\])/)) {
        const threshold = line.match(/^\[(\d+)P\]/);
        if (!threshold || Number(threshold[1]) > point) continue;
        for (const match of line.matchAll(
          /(?:^|\s)(?:공격력(?:이)?|추가로)\s*\+?([\d,.]+)(%)?\s*(?:추가로\s*)?증가/g,
        )) {
          contributions.push({
            origin: "core",
            source: core.name + threshold[0],
            label: "공격력",
            key: "attack",
            value: Number(match[1].replaceAll(",", "")),
            percent: !!match[2],
          });
        }
      }
      if (!lines.some((l) => l.includes("P]")))
        collect(core.name, lines, "core");
    } else if (!order && core.name !== "구원") {
      const fields: Record<string, Key> = {
        attackPower: "attack",
        weaponAttack: "weapon",
        critRate: "crit",
        damageToEnemy: "outgoing",
        additionalDamage: "additional",
        critDamage: "critDamage",
        attackSpeed: "attackSpeed",
        movementSpeed: "moveSpeed",
      };
      const rows = resolveArkGridCommonCoreEffects({
        ...core,
        grade: core.grade ?? "고대",
      });
      if (!rows.length && point >= 10)
        warnings.add(core.name + " 조건부 효과 미확인");
      else if (core.name !== "공격")
        warnings.add(core.name + " 공통 코어 수치 추정");
      const sums = new Map<Key, number>();
      for (const row of rows) {
        const key = row.effect && fields[row.effect];
        if (!key || !row.value) continue;
        if (row.operation === "flat_add")
          contributions.push({
            origin: "core",
            source: core.name,
            label: core.name,
            key,
            value: row.value,
            percent: false,
          });
        else sums.set(key, (sums.get(key) ?? 0) + row.value);
      }
      for (const [key, value] of sums)
        contributions.push({
          origin: "core",
          source: core.name,
          label: core.name,
          key,
          value: Number(value.toFixed(5)),
          percent: true,
        });
      if (!rows.length)
        collect(
          core.name,
          lines.filter((line) => !line.includes("P]")),
          "core",
        );
    }
  }
  const at = (name: string) => points.get(name) ?? 0;
  const orderValue = (
    name: string,
    tier: number,
    pattern: RegExp,
    fallback: number,
  ) => {
    if (at(name) < tier) return 0;
    const text = orderRows.get(name)?.get(tier);
    const amount = text?.match(pattern)?.[1];
    return amount == null ? fallback : Number(amount);
  };
  const orderMultiplier = (
    name: string,
    tier: number,
    pattern: RegExp,
    fallback: number,
  ) => 1 + orderValue(name, tier, pattern, fallback) / 100;
  const red = at("적룡연격"),
    focus = at("집중 강화"),
    strike = at("한 점 돌파");
  const flash = at("현란한 공격"),
    burn = at("불타는 일격");
  const otherCommon = createArkGridOrderCommonDamageSnapshot(otherOrder, style);
  // Only 14P is timed. Ancient 17P passive bonuses and 18–20P stay unconditional.
  const windows: Record<string, [number, number]> = {
    "적룡의 기운": [10, 1], 질풍연격: [15, 2], 연가일섬: [12, 1], 맹룡오격: [12, 4],
  };
  const timed = otherCommon.rows.find(row => row.point === 14 && windows[row.coreName]);
  const fateWindow = timed && {
    name: timed.coreName,
    seconds: windows[timed.coreName][0],
    charges: at(timed.coreName) >= 17 ? windows[timed.coreName][1] : 0,
    multiplier: 1 + timed.percent / 100,
  };
  const arkGridOrderSkillEffects = resolveArkGridOrderSkillEffects(
    otherOrder,
    style,
  );
  if (fateWindow || red >= 14)
    warnings.add("운명은 입력 순서 기준이며 횟수 모드는 스킬별 균등 간격으로 추정");
  if (at("비기승화") >= 14 && !manual.noGauge)
    warnings.add("최후의 판단 사용 시 듀얼 게이지 소모 가정");
  const orderCommon =
    otherCommon.rows.reduce((n, row) => row === timed ? n : n * (1 + row.percent / 100), 1) *
    orderNames.reduce(
      (multiplier, name) =>
        [18, 19, 20].reduce(
          (n, tier) =>
            n * orderMultiplier(name, tier, /주는 피해량?이?\s*([\d.]+)%/, 0.2),
          multiplier,
        ),
      1 - orderValue("적룡연격", 14, /주는 피해가\s*([\d.]+)% 감소/, 15) / 100,
    );
  const focusBase = orderNames.reduce(
    (n, name) =>
      n *
      orderMultiplier(
        name,
        10,
        /집중 스킬의 피해량이\s*([\d.]+)%/,
        name === "한 점 돌파" ? 3 : 5,
      ),
    1,
  );
  const flurryBase = orderNames.reduce(
    (n, name) =>
      n *
      (1 -
        orderValue(name, 10, /난무 스킬의 피해량이\s*([\d.]+)% 감소/, 20) /
          100),
    1,
  );
  // Prefer the actual point text, including rarity-specific 17P lines.
  const thresholdSum = (
    point: number,
    rows: Map<number, number>,
    defaults: Record<number, number>,
  ) =>
    Object.entries(defaults).reduce(
      (total, [tier, value]) =>
        total + (point >= Number(tier) ? (rows.get(Number(tier)) ?? value) : 0),
      0,
    );
  const tail = { 18: 0.16, 19: 0.16, 20: 0.16 };
  const normalChaos = thresholdSum(flash, chaosRows.normal, {
    14: 0.5,
    17: relicCore("현란한 공격") ? 1.2 : 1.7,
    ...tail,
  });
  const critChaos = thresholdSum(flash, chaosRows.critical, {
    10: 0.55,
    17: relicCore("현란한 공격") ? 0.55 : 1.1,
  });
  const bossChaos = thresholdSum(burn, chaosRows.boss, {
    14: 0.5,
    17: relicCore("불타는 일격") ? 1 : 2,
    ...tail,
  });
  const burnActive = boss && burn >= 10;
  const burnDps =
    burnActive &&
    manual.burnDps != null &&
    Number.isFinite(manual.burnDps) &&
    manual.burnDps > 0
      ? manual.burnDps
      : 0;
  if (burnActive && !burnDps)
    warnings.add("화상 실측 DPS 미입력 · 화상 피해 제외");
  const slots = new Set<string>();
  for (const gem of gems) {
    if (!gem.slot || !gem.skill || !canEquipGem(gem.skill)) continue;
    const slotId = gem.skill + "/" + gem.slot;
    if (slots.has(slotId)) continue;
    slots.add(slotId);
    const lines = gem.lines ?? [];
    collect(gem.id, lines, "gem", gem);
    const table = gemChoices.find((x) => x.level === gem.level);
    if (table) {
      const bonus = (skillGems[gem.skill] ??= {});
      if (gem.slot === "피해") bonus.damage ??= table.damage;
      else {
        bonus.cooldown ??= table.cooldown;
        bonus.castSpeed ??= table.castSpeed;
      }
      if (
        !contributions.some(
          (x) =>
            x.origin === "gem" &&
            x.source === gem.id &&
            x.key === "baseAttack" &&
            x.percent,
        )
      )
        contributions.push({
          key: "baseAttack",
          origin: "gem",
          label: "기본 공격력",
          percent: true,
          value: table.base,
          source: gem.id,
        });
    }
    const bonus = skillGems[gem.skill];
    if ((gem.slot === "피해" ? bonus?.damage : bonus?.cooldown) == null)
      warnings.add(gem.id + " 수치 미확인");
  }
  const from = (origin: Contribution["origin"], key: Key, percent = true) =>
    totals(key, percent)
      .filter((c) => c.origin === origin)
      .reduce((n, c) => n + c.value, 0);
  const avatarPercent = avatarBonus(profile.avatars);
  // Only isolated source amounts are eligible. Profile strength already includes equipment.
  const strengthTooltip = profile.raw.profile?.Stats?.find(
    (s) => ["힘", "민첩", "지능"].includes(s.Type ?? ""),
  )?.Tooltip;
  const strengthLines = [strengthTooltip ?? []]
    .flat()
    .flatMap((t) => parseTooltip(t, true).lines);
  const component = (pattern: RegExp) =>
    numeric(
      strengthLines.find((line) => pattern.test(line))?.match(pattern)?.[1],
    );
  const expedition =
    manual.expedition ??
    stat("원정대 힘") ?? stat("원정대 지능") ?? stat("원정대 민첩") ??
    stat("원정대 주스탯") ??
    component(/물약 및 원정대 레벨 보상 효과로\s*([\d,]+)\s*만큼/) ??
    component(/^원정대(?:(?:\s*레벨)?\s*효과)?\s*[:：]?\s*\+?\s*([\d,]+)$/);
  const cards =
    manual.cards ??
    stat("카드 힘") ?? stat("카드 지능") ?? stat("카드 민첩") ??
    stat("카드 주스탯") ??
    component(/카드 누적 도감 효과로\s*([\d,]+)\s*만큼/) ??
    component(/^카드(?:\s*도감)?(?:\s*효과)?\s*[:：]?\s*\+?\s*([\d,]+)$/);
  const banquetPercent = banquet
    ? (manual.banquetPercent ??
      stat("만찬 주스탯 증가율") ??
      component(/^만찬(?:\s*효과)?\s*[:：]?\s*\+?\s*([\d.]+)\s*%$/))
    : 0;
  const equipmentPrimary =
    manual.equipmentPrimary ?? from("equipment", "strength", false);
  const weaponFlat =
    manual.weaponFlat ??
    from("equipment", "weapon", false) + from("core", "weapon", false);
  const hasWeapon = profile.equipment.some(
    (item) =>
      item.slot === "무기" &&
      totals("weapon", false).some((c) => c.source === item.id && c.value > 0),
  );
  const inputs =
    (hasWeapon || manual.weaponFlat != null) &&
    (equipmentPrimary > 0 || manual.equipmentPrimary != null)
      ? {
          equipmentPrimary,
          expedition: expedition ?? 0,
          cards: cards ?? 0,
          avatarPercent: manual.avatarPercent ?? avatarPercent,
          banquetPercent: banquetPercent ?? 0,
          weaponFlat,
          weaponPercent: from("equipment", "weapon") + from("core", "weapon"),
          baseFlat: manual.baseFlat ?? from("equipment", "baseAttack", false),
          amplification:
            manual.amplification ?? from("equipment", "amplification", false),
          gemPercent: from("gem", "baseAttack"),
          phasePercent: from("equipment", "baseAttack"),
          companionPercent,
          coreFlat: from("core", "attack", false),
          corePercent: from("core", "attack"),
          gridGemPercent: from("grid", "attack"),
        }
      : null;
  if (!inputs) warnings.add("장비 힘 또는 무기 공격력 부족 · 장비 계산 불가");
  if (expedition == null) warnings.add("원정대 힘 미확인 · 0 가정");
  if (cards == null) warnings.add("카드 힘 미확인 · 0 가정");
  if (banquetPercent == null)
    warnings.add("만찬 주스탯 증가율 미확인 · 0% 가정");
  if (inputs && !inputs.amplification)
    warnings.add("공격 증폭력 미확인 · 0 가정");
  const apiAttack = stat("공격력");
  const corrected = (name: string, value: number | null) =>
    value == null ? null : value + (manual.missingPet === name ? 160 : 0);
  const prowess = corrected("기량", manual.prowess ?? stat("기량"));
  const attributes: Record<string, number | null> = {
    치명: corrected("치명", manual.criticalStat ?? stat("치명")),
    특화: corrected("특화", manual.specialization ?? stat("특화")),
    신속: corrected("신속", manual.swiftness ?? stat("신속")),
    기량: prowess,
  };
  for (const [key, value] of Object.entries(attributes))
    if (value === null) warnings.add(key + " 누락");
  for (const key of ["card", "species"] as const)
    if (manual[key] == null) warnings.add(manualFields[key] + " 미입력");
  const critChanged = attributes.치명 !== stat("치명");
  const swiftChanged = attributes.신속 !== stat("신속");
  const critical = manual.crit ?? (critChanged ? null : stat("치명타 적중률"));
  // A displayed total already includes active buffs. Do not assume a switch
  // just because a skill is tagged as focus or flurry (notice 13623).
  const conversionCrit =
    conversion &&
    secondsSinceStanceSwitch != null &&
    secondsSinceStanceSwitch >= 0 &&
    secondsSinceStanceSwitch < 10
      ? 4
      : 0;
  const speed = manual.attackSpeed ?? (swiftChanged ? null : stat("공격 속도"));
  const move = manual.moveSpeed ?? (swiftChanged ? null : stat("이동 속도"));
  const swift = attributes.신속 ?? 0;
  function converted(key: AttributeEffect, value: number) {
    if (value > 0 && observedAttributes[key][value] == null && !(key === "ally" && value === 100)) {
      const label = { crit:"치명 치적", focus:"특화 집중 피해", speed:"신속 공이속", cooldown:"신속 쿨감", damage:"기량 적주피", ally:"기량 아군 공증" };
      const {min,max} = attributeRange(key,value);
      warnings.add(label[key] + " 환산 · " + (min === max
        ? min.toFixed(2) + "% (표본 기반)"
        : min.toFixed(2) + "~" + max.toFixed(2) + "% (추정)"));
    }
    return convertedAttribute(key,value);
  }
  const cooldown =
    manual.cooldown ??
    (swiftChanged
      ? null
      : (stat("재사용 대기시간 감소") ??
        numeric(profile.combat.cooldownReduction))) ??
    converted("cooldown", swift);
  const tooltipCrit =
    (critChanged ? null : numeric(profile.combat.criticalChance)) ??
    (critical == null ? converted("crit", attributes.치명 ?? 0) : critical);
  const tooltipAttack = speed ?? (swiftChanged ? null : numeric(profile.combat.attackSpeed)) ??
    (100 + converted("speed", swift));
  const tooltipMove = move ?? (swiftChanged ? null : numeric(profile.combat.moveSpeed)) ??
    (100 + converted("speed", swift));
  // 13623, 전투 특성 개편. Profile totals already include allocated
  // points. Never add the old pet, evolution or removed attributes.
  function tooltipPercent(type: string, phrase: string) {
    const lines =
      profile.raw.profile?.Stats?.find((row) => row.Type === type)?.Tooltip ??
      [];
    const line = [lines]
      .flat()
      .map((t) => t.replace(/<[^>]*>/g, ""))
      .find((t) => t.includes(phrase));
    return numeric(line?.split(phrase)[1]?.match(/([\d.]+)%/)?.[1]);
  }
  const spec = attributes.특화 ?? 0;
  const gaugeBonus = attributes.특화 == null ? null :
    (spec === stat("특화") ? tooltipPercent("특화", "듀얼 게이지 회복량") : null) ??
    observedGaugeBonus[spec] ?? null;
  const focusPercent =
    (spec === stat("특화") ? tooltipPercent("특화", "집중 스킬") : null) ??
    converted("focus", spec);
  const prowessDamage = prowess == null ? null :
    (prowess === stat("기량") ? tooltipPercent("기량", "적에게 주는 피해") : null) ??
    converted("damage", prowess);
  const allyAttackBuff = prowess == null ? null :
    (prowess === stat("기량") ? tooltipPercent("기량", "아군 공격력") : null) ??
    converted("ally", prowess);
  // Missing optional multipliers are neutral for the estimate only.
  // 캐릭터 창 스킬 피해는 일반 위력을 이미 포함한다. 보스 추가분만 한 번 더한다.
  const sourcePower = sum("power");
  const sheetPower = stat("스킬 위력");
  const power = manual.power ?? (sheetPower == null ? sourcePower :
    sheetPower + (sourcePower - (originalSkill?.sourcePower ?? sourcePower)));
  const sheetSkill = stat("스킬 피해");
  const toUnits = (value: number) => Math.floor(value * 100 + 1e-8);
  const bossUnits = (value: number) => boss ? Math.floor(value * 35 + 1e-8) : 0;
  const effectiveSkill = (value: number) => (toUnits(value) + bossUnits(value)) / 100;
  const sourceSkill = sum("skill");
  const originalPower = originalSkill?.power ?? sheetPower ?? sourcePower;
  // 위력이 함께 조회되면 일반 캐릭터 창 수치다. 단독 합계는 기존 최종 입력 규칙을 유지한다.
  const includedPower = toUnits(originalPower) + (sheetPower == null ? bossUnits(originalPower) : 0);
  const baseSkill = sheetSkill == null ? sourceSkill :
    (Math.round(sheetSkill * 100) - includedPower +
      Math.round((sourceSkill - (originalSkill?.sourceSkill ?? sourceSkill)) * 100)) / 100;
  const soloSkill = manual.skill ?? (sheetSkill != null || totals("skill").length || power
    ? (Math.round(baseSkill * 100) + toUnits(power) + bossUnits(power)) / 100 : null);
  const support=profile.support;
  const buffs=support?.buffs, on=support?.enabled;
  const uptime = (key: keyof NonNullable<typeof on>) =>
    on?.[key] ? Math.min(100, Math.max(0, support?.uptime?.[key] ?? 100)) / 100 : 0;
  const assist = buffs ? uptime("assistance") *
    (buffs.skill + effectiveSkill(power + buffs.power) - effectiveSkill(power)) : 0;
  const skill = assist ? (soloSkill ?? 0) + assist : soloSkill;
  const identityBoost = 1 + (uptime("bright") * (buffs?.bright ?? 0) +
    uptime("fate") * (buffs?.fateIdentity ?? 0)) / 100;
  const identityDamage = (uptime("moon") * (buffs?.moon ?? 0) +
    uptime("secondary") * (buffs?.secondary ?? 0)) * identityBoost;
  const specialDamage = uptime("mir") * ((buffs?.mir ?? 0) + uptime("fate") * (buffs?.fateSpecial ?? 0));
  const supportMultiplier = buffs ?
    (1 + uptime("ink") * buffs.ink / 100) * (1 + uptime("brand") * buffs.brand / 100) *
    (support?.job === "바드" || support?.job === "발키리"
      ? 1 + (identityDamage + specialDamage) / 100
      : (1 + identityDamage / 100) * (1 + specialDamage / 100)) : 1;
  if (support) warnings.add("서포터 유효율 가중 평균 · 서폿 공증 후 딜러 공증 적용, 버프 독립 적용 가정");
  // Compare single casts separately for the normal and Fate windows.
  const plainGain = Math.max(0,...(support?.skills ?? []).map(s => s.gain ?? 0));
  const enhancedGain = support?.skills.some(s => s.fateGain != null)
    ? Math.max(0,...support.skills.map(s => (s.gain ?? 0) + (s.fateGain ?? 0)))
    : plainGain + (buffs?.fateAttack ?? 0);
  const supportBoth = uptime("ink") * (buffs?.speed ?? 0);
  const supportSpeed = supportBoth + uptime("haste") * (buffs?.haste ?? 0);
  const supportMove = supportBoth + uptime("moon") * (buffs?.move ?? 0) +
    uptime("secondary") * (buffs?.secondaryMove ?? 0);
  const sheetAdditional = stat("추가 피해");
  const gridAdditional =
    from("grid", "additional") + from("core", "additional");
  const additionalFactor = learned.has("절정III") ? 1.25 : 1;
  const additional =
    manual.additional ??
    (sheetAdditional == null
      ? (100 + sum("additional")) * additionalFactor - 100
      : sheetAdditional +
        (gridAdditional - (originalSkill?.gridAdditional ?? gridAdditional)) *
          additionalFactor);
  const outgoing = manual.outgoing ?? stat("적에게 주는 피해");
  if (skill === null) warnings.add("스킬 피해 미확인");
  if (
    manual.critDamage == null &&
    stat("치명타 피해") === null &&
    !learned.has("절정II")
  )
    warnings.add("치명타 피해 기본 200% 가정");
  if (outgoing === null && (totals("boss").length || totals("outgoing").length))
    warnings.add("보스 및 적 피해 효과 간 곱연산 가정");
  const enemyMultiplier =
    supportMultiplier * keenPenalty *
    (1 + (prowessDamage ?? 0) / 100) *
    (1 + (skill ?? 0) / 100) *
    (outgoing === null ? product("outgoing") : 1 + outgoing / 100) *
    (learned.has("연가표식") && !manual.noMark ? 1.06 : 1) *
    (boss
      ? manual.bossDamage == null
        ? product("boss") * (1 + bossChaos / 100)
        : 1 + manual.bossDamage / 100
      : 1) *
    (1 + normalChaos / 100) *
    orderCommon;
  // Compose the displayed totals and their explanations from the same rows.
  type StatLine = [string, number];
  function sources(key: Key): StatLine[] {
    const grouped = new Map<string, number>();
    for (const row of totals(key)) {
      const name = row.origin === "equipment"
        ? row.section === "마력" ? "장신구·보구 마력 주입" : "장비 " + (row.section || "효과")
        : row.origin === "grid" ? "아크그리드 젬" : row.source;
      grouped.set(name, (grouped.get(name) ?? 0) + row.value);
    }
    return [...grouped];
  }
  const total = (rows: StatLine[]) => rows.reduce((n, [, v]) => n + v, 0);
  function breakdown(direct: number | undefined, sheet: number | null, rows: StatLine[]): StatLine[] {
    if (direct != null) return [["직접 입력", direct]];
    if (sheet != null) return [["API 조회 합계", sheet]];
    return rows.filter(([, v]) => v !== 0);
  }
  const speedLines = (key: "attackSpeed" | "moveSpeed", sheet: number | null, tooltip: number) =>
    breakdown(manual[key], sheet, [
      ["기본", 100],
      ["신속 " + swift, tooltip - 100],
      ...sources(key),
      ["절정 I", stanceSpeed],
    ]);
  // Group the same contributions used for damage. Duplicate lines within a
  // slot stack, but two equipped rings must never share the same row.
  const slotOrder = ["목걸이", "귀걸이", "반지", "팔찌", "인장", "성물"];
  const slotNames = new Map<string, string>();
  const skillRows = new Map<string, { name: string; skill: number; power: number }>();
  function sourceRow(name: string) {
    let row = skillRows.get(name);
    if (!row) {
      row = { name, skill: 0, power: 0 };
      skillRows.set(name, row);
    }
    return row;
  }
  for (const slot of slotOrder) {
    const items = profile.equipment.filter(item => item.slot === slot);
    items.forEach((item, i) => {
      const name = items.length > 1 ? slot + " " + (i + 1) : slot;
      slotNames.set(item.id, name);
      sourceRow(name);
    });
  }
  for (const item of profile.equipment)
    if (!isAccessory(item.slot)) slotNames.set(item.id, item.slot);
  for (const key of ["skill", "power"] as const) {
    if (key === "power" && manual.power != null) {
      sourceRow("직접 입력").power = manual.power;
      continue;
    }
    for (const row of totals(key)) {
      const label = row.origin === "equipment" ? slotNames.get(row.source) ?? row.source
        : row.origin === "grid" ? "아크그리드 젬" : row.source;
      sourceRow(label)[key] += row.value;
    }
  }
  const skillGap = baseSkill - sourceSkill;
  const powerGap = power - sourcePower;
  if (Math.abs(skillGap) > 1e-8) sourceRow("API 합계 차이").skill = skillGap;
  if (manual.power == null && Math.abs(powerGap) > 1e-8) sourceRow("API 합계 차이").power = powerGap;
  const statLines = {
    attackSpeed: speedLines("attackSpeed", speed, tooltipAttack),
    moveSpeed: speedLines("moveSpeed", move, tooltipMove),
    crit: breakdown(manual.crit, critical, [
      ["치명 " + attributes.치명, tooltipCrit],
      ...sources("crit"),
      ["전환난무", conversionCrit],
      ["연가비기", learned.has("연가비기") && !manual.noYeongaBuff ? 20 : 0],
    ]),
    critDamage: breakdown(manual.critDamage, stat("치명타 피해"), [
      ["기본", 200],
      ...sources("critDamage"),
      ["절정 II", learned.has("절정II") ? 70 : 0],
      ["치명적인 베기", learned.has("치명적인베기") ? 20 : 0],
    ]),
    baseSkill: breakdown(undefined, null, [...sources("skill"), ["API 합계 차이", skillGap]]),
    power: breakdown(manual.power, null, [...sources("power"), ["API 합계 차이", power - sourcePower]]),
    skill: breakdown(manual.skill, null, [
      ["스킬 피해", baseSkill],
      ["스킬 위력", toUnits(power) / 100],
      ["보스 추가 피해 · 스킬 위력의 35%", bossUnits(power) / 100],
    ]),
  };
  if (assist) statLines.skill.push(["서포터 지원", assist]);
  // 최소 피해가 기존 상한을 넘으면 초과분의 25%를 상한으로 이전한다.
  const rawMinimum = manual.minRoll ?? 95 + sum("mastery", false) * 0.055;
  return {
    statLines,
    skillSources: [...skillRows.values()],
    supportBoth,supportSpeed,supportMove,supportMultiplier,
    supportGain: uptime("attack") * (plainGain + uptime("fate") * (enhancedGain - plainGain)),
    apiAttack,
    adrenaline,
    gemPercent: from("gem", "baseAttack"),
    phasePercent: from("equipment", "baseAttack"),
    attackModifiers: {
      flat: from("core", "attack", false),
      percent: from("core", "attack") + from("grid", "attack"),
    },
    burnActive,
    burnDps,
    chaos: { normalChaos, critChaos, bossChaos },
    focusPercent,
    gaugeBonus,
    sourceSkill,
    sourcePower,
    power,
    gridAdditional,
    baseSkill,
    combatRules: {
      conversion: conversion && critical === null,
      switchSeconds: secondsSinceStanceSwitch,
      conversionCrit,
      moveSpeed:
        move ??
        tooltipMove + sum("moveSpeed") + stanceSpeed,
      boss,
      bossScale: manual.bossScale == null ? undefined : manual.bossScale / 100,
      yeonga,
      yeongaSecret: learned.has("연가비기")
        ? 1 + (manual.secretBonus ?? 200) / 100
        : 1,
      red,
      focus,
      singleFocus: at("일점 집중"),
      blueFate: at("청룡기") >= 14,
      secretFate: at("맹룡의 기운") >= 14,
      judgmentFate: at("비기승화") >= 14,
      chainFate: at("연환 타격") >= 14,
      fateWindow,
      strike,
      strikeDamage: orderMultiplier(
        "한 점 돌파",
        17,
        /적룡포의 피해량이\s*([\d.]+)%/,
        relicCore("한 점 돌파") ? 5 : 7,
      ),
      meteorDamage: orderMultiplier(
        "한 점 돌파",
        14,
        /적용 시 피해량이\s*([\d.]+)%/,
        7,
      ),
      fateDamage: orderMultiplier("적룡연격", 17, /회 동안\s*([\d.]+)%/, 5),
      gauge: !manual.noGauge,
      weakness: !!manual.weakness,
      minimum: Math.min(105, rawMinimum) / 100,
      maximum: (105 + Math.max(0, rawMinimum - 105) * 0.25) / 100,
      probability:
        Math.max(
          0,
          Math.min(100, manual.maxChance ?? sum("maximum", false) / 18),
        ) / 100,
      enemyDefenseReduction,
      critical: (1 + critChaos / 100) * (1 + incomingCritical / 100),
      ...conditional,
    },
    inputs,
    roster: { expedition, cards },
    attributes,
    prowessDamage,
    allyAttackBuff,
    skill,
    additional,
    enemyMultiplier,
    skillModifiers: {
      arkGridOrderSkillEffects,
      focusSkillDamageMultiplier:
        (1 + focusPercent / 100) *
        (piercing ? 1.06 : 1) *
        focusBase *
        orderMultiplier(
          "적룡연격",
          17,
          /집중 스킬의 피해량이\s*([\d.]+)%/,
          relicCore("적룡연격") ? 0 : 1,
        ) *
        orderMultiplier("집중 강화", 17, /증가하고 피해량이\s*([\d.]+)%/, relicCore("집중 강화") ? 6 : 7),
      flurrySkillDamageMultiplier:
        FLURRY_SKILL_DAMAGE_MULTIPLIER *
        (conversion ? 1.035 : 1) *
        (learned.has("난무강화") ? 1.6 : 1) *
        flurryBase,
      backAttackCriticalRateBonus: 0,
    },
    card: manual.card ?? null,
    species: manual.species ?? null,
    crit: total(statLines.crit),
    critDamage: total(statLines.critDamage),
    attackSpeed: total(statLines.attackSpeed),
    moveSpeed: total(statLines.moveSpeed),
    manaCoreCooldown,
    cooldown,
    rawStats: {
      힘: sum("strength", false),
      민첩: sum("dexterity", false),
      지능: sum("intelligence", false),
      "공격 증폭력": sum("amplification", false),
      "스킬 위력": power,
      극대화: sum("maximum", false),
      숙련도: sum("mastery", false),
    },
    weaponFlat: sum("weapon", false),
    baseFlat: sum("baseAttack", false),
    basePercent: sum("baseAttack"),
    skillGems,
    contributions,
    warnings: [...warnings],
  };
}

export function tooltipBaseAttack(profile: Source) {
  const tooltip =
    profile.raw.profile?.Stats?.filter(
      (stat) => stat.Type === "공격력",
    ).flatMap((stat) => stat.Tooltip ?? []) ?? [];
  const readings = new Set<number>();
  const reverse = new Set<number>();
  const final = numeric(profile.raw.profile?.Stats?.find(s => s.Type === "공격력")?.Value);
  for (const text of tooltip) {
    for (const line of parseTooltip(text, true).lines) {
      const change = line.match(/공격력\s*증감\s*효과로\s*공격력이\s*([\d,]+)\s*(증가|감소)/);
      const delta = numeric(change?.[1]);
      if (final != null && delta != null) {
        const base = final + (change?.[2] === "감소" ? delta : -delta);
        if (base > 0) reverse.add(base);
      }
      const match = line.match(
        /(?:^|기반으로 증가한 )기본\s*공격력(?:은|이)?\s*[:：]?\s*([\d,]+(?:\.\d+)?)\s*(?:입니다|이다)?\.?$/,
      );
      const value = numeric(match?.[1]);
      if (value !== null && value > 0) readings.add(value);
    }
  }
  if (!readings.size && reverse.size === 1) return [...reverse][0];
  return readings.size === 1 ? [...readings][0] : null;
}

// Only use an explicit companion line, never the total with gem and pet effects.
export function tooltipCompanion(profile: Source) {
  const readings = new Set<number>();
  for (const stat of profile.raw.profile?.Stats ?? []) {
    if (stat.Type !== "기본 공격력" && stat.Type !== "공격력") continue;
    for (const text of [stat.Tooltip ?? []].flat()) {
      for (const line of parseTooltip(text, true).lines) {
        const value = numeric(line.match(/동료\s*성장\s*효과로\s*([\d.]+)\s*%/)?.[1]);
        if (value !== null) readings.add(value);
      }
    }
  }
  return readings.size === 1 ? [...readings][0] : null;
}

// Compare the unedited lookup with the two observed 32P scenarios.
// This only controls the prompt. Never infer which stat to change.
export function petCorrection(profile: Pick<CharacterProfile, "stats" | "raw">) {
  const points = mapArkPassive(profile.raw.arkPassive, true).stats ?? [];
  let sum = 0;
  let allocated = 0;
  for (const name of ["치명", "특화", "신속", "기량"]) {
    const value = numeric(profile.stats.find(([key]) => key === name)?.[1]);
    const level = points.find(x => x.name === name)?.level;
    if (value == null || level == null) return null;
    sum += value;
    allocated += level;
  }
  // Halfway between 3,667 and 3,507, adjusted for the original allocation.
  const threshold = 3667 - 160 / 2 + (allocated - 32) * 100;
  return { sum, needsCheck: sum < threshold };
}

export function calculatePartTwo(
  profile: Source,
  gems: readonly GemProfile[],
  banquet?: boolean,
  secondsSinceStanceSwitch?: number,
) {
  const settings = normalizeAttackSettings(profile.partTwo ?? null);
  const observedCompanion = tooltipCompanion(profile);
  const companion = settings.companionPercent ?? observedCompanion ?? 0;
  const observed = tooltipBaseAttack(profile);
  const equipmentEdited = profile.equipment.some((g) => g.growth?.simulated);
  // Compare only with the original lookup, never a previously edited item.
  const original =
    observed === null &&
    !equipmentEdited &&
    !profile.arkGrid.effects.length &&
    !profile.raw.arkGrid &&
    !profile.raw.profile?.Stats?.some(row => row.Type === "공격력")
      ? null
      : mapCharacterResponse(profile.raw);
  if (original) {
    original.partTwo = {
      ...original.partTwo,
      expedition: profile.partTwo?.expedition,
      cards: profile.partTwo?.cards,
    };
  }
  const originalStats =
    original && collectStats(original, original.gems, true, companion);
  const rawInputs = originalStats?.inputs ?? null;
  const missing = rawInputs && originalStats && observed != null && originalStats.apiAttack != null &&
    (originalStats.roster.cards == null || originalStats.roster.expedition == null) &&
    (settings.companionPercent != null || observedCompanion != null)
    ? missingPrimaryRange(rawInputs, observed, originalStats.apiAttack)
    : null;
  const inferred = missing
    ? { azena: false, banquetPercent: rawInputs!.banquetPercent, food: undefined }
    : inferGrowthBuffs(observed, rawInputs, originalStats?.apiAttack ?? null);
  const baseline = rawInputs && inferred
    ? withFood({ ...rawInputs, banquetPercent: inferred.banquetPercent },inferred.food)
    : rawInputs;
  const selectedBanquet = banquet === false ? 0 :
    profile.partTwo?.banquetPercent ?? inferred?.banquetPercent ??
    (banquet || [4, 5].includes(rawInputs?.banquetPercent ?? 0) ? rawInputs?.banquetPercent ?? 0 : 0);
  const stats = collectStats(
    { ...profile, partTwo: { ...profile.partTwo, banquetPercent: selectedBanquet } },
    gems,
    selectedBanquet > 0,
    companion,
    secondsSinceStanceSwitch,
    originalStats,
  );
  const detection = { ...detectAzena(observed, missing ? null : baseline), detected: inferred?.azena ?? null };
  const food = profile.partTwo?.food ??
    (settings.azenaMode === "auto" ? inferred?.food : undefined) ??
    (settings.azenaMode === "on" || (settings.azenaMode === "auto" && inferred?.azena) ? "azena" : "none");
  const azena = food === "azena";
  const foodChanged = inferred?.food !== (isAttackFood(food) ? food : undefined);
  if (stats.inputs) stats.inputs=withFood(stats.inputs,food);
  // An explicit speed total already includes the original meal. Swiftness conversion does not.
  const mealSpeed = (pct: number) => pct === 5 ? 6 : pct === 4 ? 5 : 0;
  for (const key of ["attackSpeed", "moveSpeed"] as const) {
    if (profile.partTwo?.[key] != null) continue;
    const rows = stats.statLines[key];
    const originalSpeed = mealSpeed(baseline?.banquetPercent ?? 0);
    if (originalSpeed && rows.some(([name]) => name === "API 조회 합계"))
      rows.push(["조회 만찬 제외", -originalSpeed]);
    if (mealSpeed(selectedBanquet))
      rows.push([selectedBanquet === 5 ? "VIP 만찬" : "기본 만찬", mealSpeed(selectedBanquet)]);
    if (key === "attackSpeed" && food === "blessing") rows.push(["축복", 3]);
    if (key === "moveSpeed" && food === "wine") rows.push(["와인", 3]);
    stats[key] = rows.reduce((sum, [,value]) => sum + value, 0);
  }
  stats.combatRules.moveSpeed = stats.moveSpeed;
  const estimate = stats.inputs && equipmentAttack(stats.inputs, azena);
  // Carry the same unreported range through edits. The two endpoints bound
  // the resulting final attack, since attack is monotone in primary stat.
  const attackRange = missing && stats.inputs ? [missing.min, missing.max].map(extra =>
    equipmentAttack({...stats.inputs!, equipmentPrimary: stats.inputs!.equipmentPrimary + extra}, azena).final
  ) : null;
  const manualBase = profile.partTwo?.baseAttack;
  const { flat, percent } = stats.attackModifiers;
  const fromBase =
    manualBase != null
      ? Math.floor((manualBase + flat) * (1 + percent / 100))
      : null;
  const previous = originalStats?.attackModifiers;
  const baseStatsEdited = !!(
    baseline &&
    stats.inputs &&
    (foodChanged || (inferred && (azena !== inferred.azena || stats.inputs.banquetPercent !== baseline.banquetPercent)) ||
      stats.inputs.avatarPercent !== baseline.avatarPercent ||
      stats.inputs.weaponFlat !== baseline.weaponFlat ||
      stats.inputs.weaponPercent !== baseline.weaponPercent)
  );
  const gridEdited =
    !!previous &&
    (Math.abs(previous.percent - percent) > 1e-8 || previous.flat !== flat);
  const manualEquipment =
    (
      [
        "equipmentPrimary",
        "weaponFlat",
        "amplification",
        "baseFlat",
        "avatarPercent",
      ] as const
    ).some((key) => profile.partTwo?.[key] != null) ||
    (!missing && (profile.partTwo?.expedition != null || profile.partTwo?.cards != null)) ||
    (!inferred && (selectedBanquet > 0 || azena));
  const useApi =
    !manualEquipment &&
    !profile.partTwo?.attackCore20 &&
    observed !== null &&
    stats.apiAttack !== null &&
    !profile.partTwo?.useEstimate &&
    (!!inferred || ((!companion || companion === observedCompanion) && settings.azenaMode === "auto"));
  // Apply only the relative change to the observed character. This avoids a jump
  // to an incomplete roster estimate on the first edit, even for a non-damage line.
  const gemDelta =
    stats.gemPercent - (originalStats?.gemPercent ?? stats.gemPercent);
  let scaledBase: number | null = null;
  if (useApi && observed != null && originalStats) {
    if (
      (equipmentEdited || baseStatsEdited) &&
      estimate &&
      baseline &&
      stats.inputs
    ) {
      const originalBase = equipmentAttack(
        inferred ? baseline : { ...baseline, banquetPercent: stats.inputs.banquetPercent },
        inferred?.azena ?? azena,
      ).base;
      if (originalBase > 0)
        scaledBase = (observed * estimate.base) / originalBase;
    } else if (Math.abs(gemDelta) > 1e-8) {
      scaledBase =
        observed *
        (1 +
          gemDelta /
            (100 +
              pet.basePercent +
              companion +
              originalStats.phasePercent +
              originalStats.gemPercent));
    }
  }
  const adjusted =
    useApi &&
    (scaledBase != null || gridEdited) &&
    stats.apiAttack != null &&
    observed != null &&
    previous
      ? Math.round(
          stats.apiAttack +
            ((scaledBase ?? observed) + flat) * (1 + percent / 100) -
            (observed + previous.flat) * (1 + previous.percent / 100),
        )
      : null;
  const originalAttack = baseline && inferred && !missing ? equipmentAttack(baseline, inferred.azena) : null;
  const verified = originalAttack && originalAttack.final === stats.apiAttack &&
    (observed == null || Math.floor(originalAttack.base) === observed);
  const calibrated = useApi && attackRange
    ? Math.round((attackRange[0] + attackRange[1]) / 2)
    : verified && estimate && !manualEquipment ? estimate.final : null;
  const unbuffedAttack =
    fromBase ??
    calibrated ??
    adjusted ??
    (useApi ? stats.apiAttack : (estimate?.final ?? stats.apiAttack));
  const soloAttack =
    profile.partTwo?.attack ??
    (unbuffedAttack == null
      ? null
      : Math.round(unbuffedAttack * (1 + stats.adrenaline / (100 + percent))));
  // The API total already includes dealer attack %. Distribute the same
  // multiplier onto the fixed support term only (Inven 4821/107056).
  const supportAttackMultiplier=1+(percent+stats.adrenaline)/100;
  const supportGain=stats.supportGain*supportAttackMultiplier;
  const attack=soloAttack==null?null:soloAttack+supportGain;
  const attackSource =
    profile.partTwo?.attack != null
      ? "수동 총합"
      : fromBase != null
        ? "기본공 환산"
        : adjusted != null
          ? stats.inputs && baseline && stats.inputs.avatarPercent !== baseline.avatarPercent
            ? "아바타 변경 추정"
            : foodChanged || (inferred && (azena !== inferred.azena || selectedBanquet !== inferred.banquetPercent))
              ? "도핑 변경 추정"
            : gridEdited || (!equipmentEdited && baseStatsEdited)
            ? "그리드 변경 추정"
            : equipmentEdited
              ? "장비 변경 추정"
              : "보석 변경 추정"
          : estimate && !useApi
            ? "장비 추정"
            : stats.apiAttack != null
              ? "API 총합"
              : "미확인";
  if (manualEquipment && !estimate)
    stats.warnings.push(
      "장비 주스탯과 무기 공격력을 모두 지정해야 장비 계산이 가능합니다.",
    );
  if (missing && useApi) {
    stats.warnings = stats.warnings.filter(text => !/^(원정대|카드) 힘 미확인/.test(text));
    stats.warnings.push("미확인 주스탯 역산 범위 +" + missing.min + "~" + missing.max);
  }
  if (isAttackFood(food) && !inferred) stats.warnings.push("원본 요리 판정 불가 · 조회 시 요리 없음 가정");
  if (attack === null) stats.warnings.push("공격력 누락");
  return {
    ...stats,
    soloAttack,supportGain,supportAttackMultiplier,rawSupportGain:stats.supportGain,
    attack,
    attackSource:
      stats.adrenaline && profile.partTwo?.attack == null
        ? attackSource + " · 아드"
        : attackSource,
    estimate,
    missingPrimary: missing,
    attackRange: useApi && fromBase == null && profile.partTwo?.attack == null ? attackRange : null,
    settings,
    detection,
    inferred,
    selectedBanquet,
    food,
    azena,
  };
}
