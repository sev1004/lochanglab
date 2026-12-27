import {
  detectAzena,
  pet,
  equipmentAttack,
  normalizeAttackSettings,
  type AttackSettings,
} from "./part-two-attack.ts";
import {
  mapCharacterResponse,
  type CharacterProfile,
} from "../character/character-mapper.ts";
import type { GemProfile } from "../character/character-systems-parser.ts";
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
  FOCUS_SKILL_DAMAGE_PER_SPECIALIZATION_PERCENT,
} from "./combat-stat-snapshot.ts";

export const manualFields = {
  switchSeconds: "스탠스 전환 후 (초)",
  bossScale: "보스 방어 적용 후 피해 (%)",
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
  nonBoss?: boolean;
  noYeongaBuff?: boolean;
  noMark?: boolean;
  weakness?: boolean;
  useEstimate?: boolean;
  noGauge?: boolean;
  attackCore20?: boolean;
} & Partial<Record<keyof typeof manualFields, number>>;
type Source = Pick<
  CharacterProfile,
  | "raw"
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
    baseSkill: number;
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
    collect(item.id, item.growth.lines, "equipment");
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
      ["원한", "기습의 대가", "저주받은 인형", "질량 증가"].includes(item.name)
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
  for (const core of profile.arkGrid.cores) {
    if (manual.attackCore20 && (core.name === "공격" || core.name === "구원"))
      continue;
    if (points.has(core.name)) continue;
    const definition = findArkGridOrderCoreDefinition(core.name);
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
  const arkGridOrderSkillEffects = resolveArkGridOrderSkillEffects(
    otherOrder,
    style,
  );
  if (otherOrder.some((c) => (c.point ?? 0) >= 14))
    warnings.add("질서 코어의 시간·횟수 조건은 기존 계산기 적용 기준");
  const orderCommon =
    otherCommon.totalMultiplier *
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
  if (manual.skill == null && stat("스킬 피해") == null && sum("power") > 0)
    warnings.add(
      "스킬 위력은 일반 1배·보스 1.35배, 소수점 둘째 자리 절사 가정",
    );
  if (boss && burn >= 10) warnings.add("화상 별도 피해 제외");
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
  const avatarPercent = ["무기", "머리", "상의", "하의"].reduce(
    (total, slot) => {
      const grade = profile.avatars.find(
        (a) =>
          a.slot.includes(slot) || (slot === "머리" && a.slot.includes("투구")),
      )?.grade;
      return total + (grade === "전설" ? 2 : grade === "영웅" ? 1 : 0);
    },
    0,
  );
  // Only isolated source amounts are eligible. Profile strength already includes equipment.
  const strengthTooltip = profile.raw.profile?.Stats?.find(
    (s) => s.Type === "힘",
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
    stat("원정대 힘") ??
    stat("원정대 주스탯") ??
    component(/^원정대(?:(?:\s*레벨)?\s*효과)?\s*[:：]?\s*\+?\s*([\d,]+)$/);
  const cards =
    manual.cards ??
    stat("카드 힘") ??
    stat("카드 주스탯") ??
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
  const prowess = manual.prowess ?? stat("기량");
  const attributes: Record<string, number | null> = {
    치명: manual.criticalStat ?? stat("치명"),
    특화: manual.specialization ?? stat("특화"),
    신속: manual.swiftness ?? stat("신속"),
    기량: prowess,
  };
  for (const [key, value] of Object.entries(attributes))
    if (value === null) warnings.add(key + " 누락");
  for (const key of ["card", "species"] as const)
    if (manual[key] == null) warnings.add(manualFields[key] + " 미입력");
  const critical = manual.crit ?? stat("치명타 적중률");
  // A displayed total already includes active buffs. Do not assume a switch
  // just because a skill is tagged as focus or flurry (notice 13623).
  const conversionCrit =
    conversion &&
    secondsSinceStanceSwitch != null &&
    secondsSinceStanceSwitch >= 0 &&
    secondsSinceStanceSwitch < 10
      ? 4
      : 0;
  const speed = manual.attackSpeed ?? stat("공격 속도");
  const move = manual.moveSpeed ?? stat("이동 속도");
  const cooldown =
    manual.cooldown ??
    stat("재사용 대기시간 감소") ??
    (manual.swiftness == null
      ? numeric(profile.combat.cooldownReduction)
      : null);
  if (critical === null || speed === null || move === null || cooldown === null)
    warnings.add("특성 환산은 툴팁 또는 기존 계수 추정");
  const swift = attributes.신속 ?? 0;
  const tooltipCrit =
    manual.criticalStat == null ? numeric(profile.combat.criticalChance) : null;
  const tooltipAttack =
    manual.swiftness == null ? numeric(profile.combat.attackSpeed) : null;
  const tooltipMove =
    manual.swiftness == null ? numeric(profile.combat.moveSpeed) : null;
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
    return numeric(line?.match(/([\d.]+)%/)?.[1]);
  }
  const focusPercent =
    (manual.specialization == null
      ? tooltipPercent("특화", "집중 스킬")
      : null) ??
    (attributes.특화 ?? 0) * FOCUS_SKILL_DAMAGE_PER_SPECIALIZATION_PERCENT;
  const prowessDamage =
    prowess === null
      ? null
      : ((manual.prowess == null
          ? tooltipPercent("기량", "적에게 주는 피해")
          : null) ?? (prowess / 100) * 2.86);
  const allyAttackBuff =
    prowess === null
      ? null
      : ((manual.prowess == null
          ? tooltipPercent("기량", "아군 공격력")
          : null) ?? (prowess / 100) * 2.51);
  // Missing optional multipliers are neutral for the estimate only.
  const power = manual.power ?? sum("power");
  const sheetSkill = stat("스킬 피해");
  const effectiveSkill = (base: number, power: number) =>
    base + Math.floor(power * (boss ? 135 : 100) + 1e-8) / 100;
  const modeled = effectiveSkill(sum("skill"), power);
  // Keep any other effects in an API total when changing a single equipment line.
  const skill =
    manual.skill ??
    (sheetSkill != null
      ? sheetSkill +
        (originalSkill
          ? modeled -
            effectiveSkill(originalSkill.baseSkill, originalSkill.power)
          : 0)
      : totals("skill").length || power
        ? modeled
        : null);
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
    keenPenalty *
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
  return {
    apiAttack,
    adrenaline,
    gemPercent: from("gem", "baseAttack"),
    phasePercent: from("equipment", "baseAttack"),
    attackModifiers: {
      flat: from("core", "attack", false),
      percent: from("core", "attack") + from("grid", "attack"),
    },
    chaos: { normalChaos, critChaos, bossChaos },
    focusPercent,
    power,
    gridAdditional,
    baseSkill: sum("skill"),
    combatRules: {
      conversion: conversion && critical === null,
      switchSeconds: secondsSinceStanceSwitch,
      conversionCrit,
      moveSpeed:
        move ??
        (tooltipMove ?? 100 + swift * 0.01716) + sum("moveSpeed") + stanceSpeed,
      boss,
      bossScale: manual.bossScale == null ? undefined : manual.bossScale / 100,
      yeonga,
      yeongaSecret: learned.has("연가비기")
        ? 1 + (manual.secretBonus ?? 200) / 100
        : 1,
      red,
      focus,
      strike,
      strikeDamage: orderMultiplier(
        "한 점 돌파",
        17,
        /적룡포의 피해량이\s*([\d.]+)%/,
        7,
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
      minimum:
        Math.min(105, manual.minRoll ?? 95 + sum("mastery", false) * 0.055) /
        100,
      probability:
        Math.max(
          0,
          Math.min(100, manual.maxChance ?? sum("maximum", false) / 18),
        ) / 100,
      critical: 1 + critChaos / 100,
      ...conditional,
    },
    inputs,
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
        orderMultiplier("집중 강화", 17, /증가하고 피해량이\s*([\d.]+)%/, 7),
      flurrySkillDamageMultiplier:
        FLURRY_SKILL_DAMAGE_MULTIPLIER *
        (conversion ? 1.035 : 1) *
        (learned.has("난무강화") ? 1.6 : 1) *
        flurryBase,
      backAttackCriticalRateBonus: 0,
    },
    card: manual.card ?? null,
    species: manual.species ?? null,
    crit:
      critical ??
      (tooltipCrit ?? (attributes.치명 ?? 0) * 0.0357) +
        sum("crit") +
        conversionCrit +
        (learned.has("연가비기") && !manual.noYeongaBuff ? 20 : 0),
    critDamage:
      manual.critDamage ??
      stat("치명타 피해") ??
      200 +
        sum("critDamage") +
        (learned.has("절정II") ? 70 : 0) +
        (learned.has("치명적인베기") ? 20 : 0),
    attackSpeed:
      speed ??
      (tooltipAttack ?? 100 + swift * 0.01716) +
        sum("attackSpeed") +
        stanceSpeed,
    moveSpeed:
      move ??
      (tooltipMove ?? 100 + swift * 0.01716) + sum("moveSpeed") + stanceSpeed,
    cooldown: cooldown ?? swift * 0.0215,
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

function tooltipBaseAttack(profile: Source) {
  const tooltip =
    profile.raw.profile?.Stats?.filter(
      (stat) => stat.Type === "공격력",
    ).flatMap((stat) => stat.Tooltip ?? []) ?? [];
  const readings = new Set<number>();
  for (const text of tooltip) {
    for (const line of parseTooltip(text, true).lines) {
      const match = line.match(
        /(?:^|기반으로 증가한 )기본\s*공격력(?:은|이)?\s*[:：]?\s*([\d,]+(?:\.\d+)?)\s*(?:입니다|이다)?\.?$/,
      );
      const value = numeric(match?.[1]);
      if (value !== null && value > 0) readings.add(value);
    }
  }
  return readings.size === 1 ? [...readings][0] : null;
}

export function calculatePartTwo(
  profile: Source,
  gems: readonly GemProfile[],
  banquet = false,
  secondsSinceStanceSwitch?: number,
) {
  const settings = normalizeAttackSettings(profile.partTwo ?? null);
  const companion = settings.companionPercent ?? 0;
  const observed = tooltipBaseAttack(profile);
  const equipmentEdited = profile.equipment.some((g) => g.growth?.simulated);
  // Compare only with the original lookup, never a previously edited item.
  const original =
    observed === null &&
    !equipmentEdited &&
    !profile.arkGrid.effects.length &&
    !profile.raw.arkGrid
      ? null
      : mapCharacterResponse(profile.raw);
  const originalStats =
    original && collectStats(original, original.gems, true, companion);
  const stats = collectStats(
    profile,
    gems,
    banquet,
    companion,
    secondsSinceStanceSwitch,
    originalStats,
  );
  const baseline = originalStats?.inputs ?? null;
  const detection = detectAzena(observed, baseline);
  const azena =
    settings.azenaMode === "auto"
      ? detection.detected === true
      : settings.azenaMode === "on";
  const estimate = stats.inputs && equipmentAttack(stats.inputs, azena);
  const manualBase = profile.partTwo?.baseAttack;
  const { flat, percent } = stats.attackModifiers;
  const fromBase =
    manualBase != null
      ? Math.floor((manualBase + flat) * (1 + percent / 100))
      : null;
  const previous = originalStats?.attackModifiers;
  const weaponEdited = !!(
    baseline &&
    stats.inputs &&
    (stats.inputs.weaponFlat !== baseline.weaponFlat ||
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
        "expedition",
        "cards",
        "avatarPercent",
      ] as const
    ).some((key) => profile.partTwo?.[key] != null) ||
    (banquet && profile.partTwo?.banquetPercent != null);
  const useApi =
    !manualEquipment &&
    !profile.partTwo?.attackCore20 &&
    observed !== null &&
    stats.apiAttack !== null &&
    !profile.partTwo?.useEstimate &&
    !companion &&
    settings.azenaMode === "auto";
  // Apply only the relative change to the observed character. This avoids a jump
  // to an incomplete roster estimate on the first edit, even for a non-damage line.
  const gemDelta =
    stats.gemPercent - (originalStats?.gemPercent ?? stats.gemPercent);
  let scaledBase: number | null = null;
  if (useApi && observed != null && originalStats) {
    if (
      (equipmentEdited || weaponEdited) &&
      estimate &&
      baseline &&
      stats.inputs
    ) {
      const originalBase = equipmentAttack(
        { ...baseline, banquetPercent: stats.inputs.banquetPercent },
        azena,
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
  const unbuffedAttack =
    fromBase ??
    adjusted ??
    (useApi ? stats.apiAttack : (estimate?.final ?? stats.apiAttack));
  const attack =
    profile.partTwo?.attack ??
    (unbuffedAttack == null
      ? null
      : Math.round(unbuffedAttack * (1 + stats.adrenaline / (100 + percent))));
  const attackSource =
    profile.partTwo?.attack != null
      ? "수동 총합"
      : fromBase != null
        ? "기본공 환산"
        : adjusted != null
          ? gridEdited || (!equipmentEdited && weaponEdited)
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
  if (attack === null) stats.warnings.push("공격력 누락");
  return {
    ...stats,
    attack,
    attackSource:
      stats.adrenaline && profile.partTwo?.attack == null
        ? attackSource + " · 아드"
        : attackSource,
    estimate,
    settings,
    detection,
    azena,
  };
}
