"use client";

import { TracerPanel } from "./tracer-panel";
import { siteName, siteNameKo, siteUrl } from "../lib/site";
import { ImportPrevious } from "./import-previous";
import { ORIGINAL_REFERENCE } from "./setting-types";
import { loadAttackSettings, saveAttackSettings } from "@/lib/attack-settings";
import { attackFoods, isAttackFood } from "@/domain/combat/part-two-attack";
import { calculatePartTwo, petCorrection } from "@/domain/combat/part-two";
import type {
  CycleSection, CycleEntry, CycleDurationMode, CycleBuilderMode, CycleSkillRatioSettings,
  SavedSetting, SavedSettingComparisonSummary, SavedSettingSnapshot, StoneEffect,
} from "./setting-types";
import { cooldownKey, cooldownSetting, cooldownValue, reportCooldowns, restoreCooldowns, scenarioRates, type CooldownSetting, type CooldownSettings } from "../domain/combat/preset-cooldown";
import { presetNames } from "../lib/consult-preset";
import { addExposure, type ExposureMap } from "../domain/combat/consult-practice";
import { describeWait, type TurnCheck, type TurnHit } from "../domain/combat/consult-wait";
import { compareWaitWindow, reorderOpener, type WaitSample } from "../domain/combat/consult-wait-cycle";
import { cpm as reportCpm } from "../lib/combat-report";
import type { SettingSampler } from "../domain/combat/consult-setting-cpm";
import { raidCpmBasis } from "../domain/combat/consult-raid-cpm";
import { compareDragonCpm, unavailable, type CpmCheck } from "../domain/combat/consult-cpm";
import { raidSpeedBonus, type RaidSpeedPolicy } from "../domain/combat/consult-speed";
import { buildSummary } from "../lib/build-usage";
import { koreanDay, trackBuild, startUsage, trackUsage, usageDisabled, setUsageDisabled } from "../lib/usage";
import { createJeoljeong222SectionedEntries, type FlurryMode, flurryLabels } from "@/domain/combat/flurry-cycle";
import { presetTradeoffs } from "@/data/pinnacle-suggestions";
import { DpsTools, type Tool, type OptionRow } from "./dps-tools";
import { resolveSetting } from "@/lib/share-setting";
import { pointMoves, gemUpgrades } from "@/domain/combat/upgrade-options";
import { applyPinnacleBuild, type StarterCode } from "@/domain/combat/pinnacle-apply";
import { applyControlBuild } from "@/domain/combat/control-apply";
import { combatPresets, controlPresets, isControlPreset, starterForGrid } from "@/domain/combat/part-two-grid";
import { FreeOptimizer } from "./free-optimizer";
import { SettingComparison } from "./setting-comparison";
import { railKey, BattleEditor, GrowthEditor, ResultRail, PinnaclePicker, CycleReport, CycleSummary } from "./battle-editor";
import { buffWeight, resolveBuffOverride, createRotation, cycleYeongaRequest, cycleRate, measuredBurnRow, cpmRounds, standardFocusCycle, usesFlurryPair, type Cast } from "@/domain/combat/part-two-cycle";
import { MAX_SKILL_POINTS, skillCost, spentPoints } from "@/domain/combat/skill-budget";
import { alignTripods, hyperTripods } from "@/domain/skill/glavier-skill-catalog";
import { SIMULATOR_PREFIX } from "@/lib/simulator-storage";
import { readDraft, writeDraft, readAlternatives, writeAlternatives } from "@/lib/character-storage";
import packageJson from "../../package.json";
import {
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { changeCombatStyle, ensureControlIdentity, ensureStyleFinisher, fixedPassives, supportsStyleSkill } from "@/domain/combat/part-two-style";
import { canEquipGem } from "@/domain/combat/part-two-loadout";
import {
  mapCharacterResponse, type CharacterProfile,
} from "@/domain/character/character-mapper";
import type { EquipmentProfile } from "@/domain/character/equipment-parser";
import { readBraceletStats } from "@/domain/bracelet/bracelet-stats";
import {
  type ArkEffectProfile, type ArkGridCoreProfile, type GemProfile, type SkillProfile,
} from "@/domain/character/character-systems-parser";
import { loadLatestCharacter, lookupCharacter } from "@/lib/character-storage";
import { SupportLink, type SupportBinding } from "./support-link";
import { fetchCharacter, LostArkApiError, OPERATOR_API_ENABLED } from "@/lib/lostark-api/client";
import { OperatorApiError } from "@/lib/lostark-api/operator-client";
import { ENGRAVING_NAMES, engravingIcon } from "@/data/engraving-catalog";


import {
  findBraceletOption,
} from "@/domain/bracelet/bracelet-catalog";

import { resolveArkGridCommonCoreEffects } from "@/data/ark-grid-common-core";
import {
  findArkGridOrderCoreDefinition,
  type GlavierClassEngraving,
} from "@/data/ark-grid-order-core-catalog";
import { resolveArkGridOrderSkillEffects } from "@/data/ark-grid-order-skill-effects";


import {
  calculateSingleSkillDamage,
  DEFAULT_TARGET_DEFENSE,
  type SingleSkillCalculationResult,
} from "@/domain/combat/combat-engine";
import { GLAVIER_SKILL_BY_NAME } from "@/data/generated/glavier-skill-data";
import {
  applyCooldownReductionRates,
  getGlavierSkill,
  resolveGlavierSkillCooldown,
} from "@/domain/skill/glavier-skill-catalog";
import { createInternalGearSnapshot } from "@/domain/combat/internal-gear-snapshot";
import {
  createAdditionalDamageSnapshot,
  createSpecificTypeDamageSnapshot,
  createCardAttributeDamageSnapshot,
  createBackAttackDamageSnapshot,
  createConditionalSkillDamageSnapshot,
  createEngravingOutgoingDamageSnapshot,
  createEnemyDamageSnapshot,
  FOCUS_SKILL_DAMAGE_PER_SPECIALIZATION_PERCENT,
  FLURRY_SKILL_DAMAGE_MULTIPLIER,
  createBaseAttackPowerSnapshot,
  createCombatAttributeSnapshots,
  createCurrentCombatAttributeSnapshots,
  createCombatStatSnapshot,
  createCriticalDamageSnapshot,
  createCriticalOutgoingSnapshot,
  createCriticalRateOptionSnapshot,
  createCriticalStatSnapshot,
  createFinalAttackPowerSnapshot,
  createPureAttackPowerSnapshot,
  createWeaponAttackSnapshot,
} from "@/domain/combat/combat-stat-snapshot";
import { enlightenmentWeaponAttackRate } from "@/data/ark-passive-combat-effects";
import {
  baseEvolutionDamageRate,
} from "@/domain/combat/t5-evolution";
import melhaGemIcon from "@/img/10level_a.png";
import hongyeomGemIcon from "@/img/10level_c.png";
import { NoticePage, UsagePage } from "./release-guide";
import engravingValues from "@/data/engraving-outgoing-damage.json";


const appVersion = packageJson.version;

const FLASH_ORB_CRITICAL_RATE_BY_STAGE: Record<string, number> = {
  "0": 0.174,
  "1": 0.192,
  "2": 0.1965,
  "3": 0.2055,
  "4": 0.21,
};

type RatioField = "backAttackRate" | "cooldownRate";

function BulkRate({ label, current, custom, count, apply }: {
  label: string;
  current: string;
  custom: number;
  count: number;
  apply: (rate: string) => void;
}) {
  const [draft, setDraft] = useState(current);
  const valid = draft.trim() !== "" && Number(draft) >= 0 && Number(draft) <= 100;
  const pending = valid && Number(draft) !== Number(current);
  const disabled = !count || !valid || (!pending && !custom);
  function commit() {
    if (disabled) return;
    const value = String(Number(draft));
    setDraft(value);
    apply(value);
  }
  return (
    <div className="rate-batch" data-ui-width-row="">
      <div className="rate-action">
        <span>{label}</span>
        <div className="rate-number">
          <input
            aria-label={label === "백어택" ? "전체 백어택 비율" : "전체 쿨타임 비율"}
            type="number"
            inputMode="decimal"
            min="0"
            max="100"
            step="any"
            disabled={!count}
            value={draft}
            aria-invalid={!valid}
            onFocus={e => e.currentTarget.select()}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") setDraft(current);
            }}
          />
          <span>%</span>
        </div>
        <button
          type="button"
          aria-label={label + " 전체 적용"}
          disabled={disabled}
          onClick={commit}
        >
          전체 적용
        </button>
      </div>
      <small role="status" data-pending={pending || !valid}>
        {!count ? "적용 대상 없음" : !valid ? "0~100 사이로 입력하세요" :
          pending ? "적용 전 · 현재 기준 " + current + "%" :
          custom ? <>기준 {current}% · <b>개별 설정 {custom}개</b></> :
          count + "개 스킬에 " + current + "% 적용 중"}
      </small>
    </div>
  );
}

type MainMenu = "simulation" | "api" | "notice" | "guide" | "bug";
type CyclePreset = {
  version?: 2;
  id: string;
  label: string;
  entries: readonly (Omit<Pick<
    CycleEntry,
    "id" | "skillName" | "azureDragon" | "yeongaSimGong" | "section"
  >, "id"> & {
    id?: string;
    useCount?: number;
  })[];
  calculationEntries?: readonly (Omit<Pick<
    CycleEntry,
    "id" | "skillName" | "azureDragon" | "yeongaSimGong" | "section"
  >, "id"> & {
    id?: string;
    useCount?: number;
  })[];
  guidanceSeconds?: number;
  manualSeconds?: string;
  builderMode?: CycleBuilderMode;
  repeatFinisherEnabled?: boolean;
};
type UserCyclePreset = CyclePreset & {
  createdAt: string;
};
function groupCycleEntriesByUsage(entries: CycleEntry[]) {
  const skillGroups = new Map<string, Map<string, CycleEntry>>();
  entries.forEach((entry) => {
    const buffKey = [
      entry.azureDragon ? "azure-on" : "azure-off",
      entry.yeongaSimGong ? "yeonga-on" : "yeonga-off",
    ].join("|");
    const skillGroup =
      skillGroups.get(entry.skillName) ?? new Map<string, CycleEntry>();
    const groupedEntry = skillGroup.get(buffKey);
    const numericUseCount = Number(entry.useCount);
    const useCount = Number.isFinite(numericUseCount)
      ? Math.max(0, Math.floor(numericUseCount))
      : 1;
    if (groupedEntry) {
      groupedEntry.useCount += useCount;
      return;
    }
    skillGroup.set(buffKey, {
      ...entry,
      useCount,
    });
    skillGroups.set(entry.skillName, skillGroup);
  });
  return [...skillGroups.values()].flatMap((skillGroup) => [
    ...skillGroup.values(),
  ]);
}

function normalizeCycleSection(entry: { section?: CycleSection }): CycleSection | undefined {
  // 구간 정보가 없는 기존 데이터는 원본 순서를 보존한 채
  // 사용자가 직접 구간을 지정하기 전까지 실행 대상이 아니다.
  return entry.section;
}

function isSequenceSkillAllowedInSection(skillName: string, section: CycleSection) {
  const skill = getGlavierSkill(skillName);
  if (section === "repeat-flurry" || section === "repeat-flurry-2") {
    return Boolean(skill?.tags.flurry);
  }
  if (section === "repeat-focus") return Boolean(skill?.tags.focus);
  return true;
}





function motionGems(inventory: readonly GemProfile[], stats: ReturnType<typeof calculatePartTwo>) {
  const seen = new Set<string>();
  return inventory.flatMap(({ slot, skill, level }) => {
    if (slot !== "가속" || !skill || !canEquipGem(skill) || seen.has(skill)) return [];
    seen.add(skill);
    return [{ skill, level, castSpeed: stats.skillGems[skill]?.castSpeed }];
  });
}

function selectableTripodCountForSkillLevel(level: number) {
  return level <= 3 ? 0 : level <= 6 ? 1 : level <= 9 ? 2 : 3;
}

function activeTripodNamesForSkill(skill: SkillProfile) {
  const limit = selectableTripodCountForSkillLevel(skill.level);
  return Array.from({ length: 3 }, (_, index) =>
    index < limit ? (skill.tripods[index]?.name ?? "없음") : "없음",
  );
}

function glavierClassEngraving(
  character: CharacterProfile,
): GlavierClassEngraving | null {
  if (character.simulatedStyle) return character.simulatedStyle;
  const text = [
    character.buildName,
    ...character.arkPassive.enlightenment.map(
      (effect) => `${effect.name} ${effect.description ?? ""}`,
    ),
  ].join(" ");
  if (text.includes("절제")) return "절제";
  if (text.includes("절정")) return "절정";
  return null;
}

const FIXED_LEVEL_ONE_SKILLS = new Set([
  "맹룡난무",
  "적룡필살",
  "연가비기",
]);

function ensureStyleSkills(profile: CharacterProfile): CharacterProfile {
  const character = ensureStyleFinisher(profile, glavierClassEngraving(profile));
  const characterWithYeongaSkill = glavierClassEngraving(character) === "절제"
    ? ensureControlIdentity(character) : character;
  return {
    ...characterWithYeongaSkill,
    skills: characterWithYeongaSkill.skills.map((skill) =>
      FIXED_LEVEL_ONE_SKILLS.has(skill.name)
        ? { ...skill, level: 1 }
        : character.partTwo ? { ...skill, tripods: alignTripods(skill.name, skill.tripods) } : skill,
    ),
  };
}




const bluntJeoljeongFirstRound = [
  { skillName: "청룡진", azureDragon: false, yeongaSimGong: false },
  { skillName: "유성강천", azureDragon: true, yeongaSimGong: false },
  { skillName: "적룡필살", azureDragon: true, yeongaSimGong: true },
  { skillName: "적룡포", azureDragon: false, yeongaSimGong: false },
  { skillName: "굉열파", azureDragon: false, yeongaSimGong: false },
  { skillName: "사두룡격", azureDragon: false, yeongaSimGong: false },
] as const;

const bluntJeoljeongFlurryRound = [
  { skillName: "반월섬", azureDragon: false, yeongaSimGong: false },
  { skillName: "청룡진", azureDragon: false, yeongaSimGong: false },
  { skillName: "맹룡열파", azureDragon: true, yeongaSimGong: true },
] as const;
const bluntJeoljeongFocusRound = [
  { skillName: "적룡포", azureDragon: true, yeongaSimGong: true },
  { skillName: "유성강천", azureDragon: false, yeongaSimGong: false },
  { skillName: "굉열파", azureDragon: false, yeongaSimGong: false },
  { skillName: "사두룡격", azureDragon: false, yeongaSimGong: false },
] as const;
const bluntJeoljeongCycleEntries = [
  ...bluntJeoljeongFirstRound,
  ...bluntJeoljeongFlurryRound,
  ...bluntJeoljeongFocusRound,
  ...bluntJeoljeongFlurryRound,
  ...bluntJeoljeongFocusRound,
  ...bluntJeoljeongFlurryRound,
] as const;
const manaJeoljeongFirstRound = bluntJeoljeongFirstRound;
const manaJeoljeongFollowupRound = [
  { skillName: "청룡진", azureDragon: false, yeongaSimGong: false },
  { skillName: "반월섬", azureDragon: true, yeongaSimGong: false },
  { skillName: "맹룡열파", azureDragon: true, yeongaSimGong: true },
  { skillName: "유성강천", azureDragon: false, yeongaSimGong: false },
  { skillName: "적룡포", azureDragon: false, yeongaSimGong: true },
  { skillName: "굉열파", azureDragon: false, yeongaSimGong: false },
  { skillName: "사두룡격", azureDragon: false, yeongaSimGong: false },
] as const;
const manaJeoljeongFlurryRound = manaJeoljeongFollowupRound.slice(0, 3);
const manaJeoljeongFocusRound = [
  { skillName: "유성강천", azureDragon: true, yeongaSimGong: false },
  { skillName: "적룡포", azureDragon: false, yeongaSimGong: true },
  { skillName: "굉열파", azureDragon: false, yeongaSimGong: false },
  { skillName: "사두룡격", azureDragon: false, yeongaSimGong: false },
] as const;
const manaJeoljeongCycleEntries = [
  ...manaJeoljeongFirstRound,
  ...manaJeoljeongFlurryRound,
  ...manaJeoljeongFocusRound,
  ...manaJeoljeongFlurryRound,
  ...manaJeoljeongFocusRound,
  ...manaJeoljeongFlurryRound,
] as const;
const jeoljeong222FirstRound = [
  { skillName: "반월섬", azureDragon: false, yeongaSimGong: false },
  { skillName: "회선창", azureDragon: false, yeongaSimGong: false },
  { skillName: "청룡진", azureDragon: false, yeongaSimGong: false },
  { skillName: "유성강천", azureDragon: true, yeongaSimGong: false },
  { skillName: "적룡필살", azureDragon: true, yeongaSimGong: true },
  { skillName: "적룡포", azureDragon: true, yeongaSimGong: false },
  { skillName: "굉열파", azureDragon: false, yeongaSimGong: false },
  { skillName: "사두룡격", azureDragon: false, yeongaSimGong: false },
] as const;
const jeoljeong222BlueDragonRound = [
  { skillName: "청룡출수", azureDragon: false, yeongaSimGong: false },
  { skillName: "선풍참혼", azureDragon: false, yeongaSimGong: true },
  { skillName: "유성강천", azureDragon: false, yeongaSimGong: false },
  { skillName: "적룡포", azureDragon: false, yeongaSimGong: true },
  { skillName: "굉열파", azureDragon: false, yeongaSimGong: false },
  { skillName: "사두룡격", azureDragon: false, yeongaSimGong: false },
] as const;
const jeoljeong222RedDragonRound = [
  { skillName: "반월섬", azureDragon: false, yeongaSimGong: true },
  { skillName: "회선창", azureDragon: false, yeongaSimGong: false },
  { skillName: "청룡진", azureDragon: false, yeongaSimGong: false },
  { skillName: "유성강천", azureDragon: true, yeongaSimGong: false },
  { skillName: "적룡포", azureDragon: true, yeongaSimGong: true },
  { skillName: "굉열파", azureDragon: false, yeongaSimGong: false },
  { skillName: "사두룡격", azureDragon: false, yeongaSimGong: false },
] as const;
const jeoljeong222CycleEntries = [
  ...jeoljeong222FirstRound,
  ...jeoljeong222BlueDragonRound,
  ...jeoljeong222RedDragonRound,
  ...jeoljeong222BlueDragonRound,
  ...jeoljeong222RedDragonRound,
  ...jeoljeong222BlueDragonRound,
  ...jeoljeong222RedDragonRound,
] as const;
const jeoljeong222SectionedEntries = [
  ...jeoljeong222FirstRound.map((entry) => ({ ...entry, section: "encounter" as const })),
  ...jeoljeong222BlueDragonRound.map((entry) => ({ ...entry, section: "repeat-flurry" as const })),
  ...jeoljeong222RedDragonRound.map((entry) => ({ ...entry, section: "repeat-flurry-2" as const })),
] as const;

function createJeoljeongSections(
  encounter: readonly Pick<CycleEntry, "skillName" | "azureDragon" | "yeongaSimGong">[],
  flurry: readonly Pick<CycleEntry, "skillName" | "azureDragon" | "yeongaSimGong">[],
  focus: readonly Pick<CycleEntry, "skillName" | "azureDragon" | "yeongaSimGong">[],
) {
  return [
    ...encounter.map((entry) => ({ ...entry, section: "encounter" as const })),
    ...flurry.map((entry) => ({ ...entry, section: "repeat-flurry" as const })),
    ...focus.map((entry) => ({ ...entry, section: "repeat-focus" as const })),
  ];
}


const bluntJeoljeongSectionedEntries = createJeoljeongSections(
  bluntJeoljeongFirstRound,
  bluntJeoljeongFlurryRound,
  bluntJeoljeongFocusRound,
);
const manaJeoljeongSectionedEntries = createJeoljeongSections(
  manaJeoljeongFirstRound,
  manaJeoljeongFlurryRound,
  manaJeoljeongFocusRound,
);

const control333Entries = Object.entries({
  연가비기: 12, 맹룡난무: 4, 반월섬: 12, 선풍참혼: 23,
  맹룡열파: 11, 연환섬: 23, 이연격: 12, 공의연무: 12,
}).map(([skillName, useCount]) => ({
  skillName, useCount, azureDragon: false, yeongaSimGong: false,
}));

const controlCountCycleEntries = [
  {
    skillName: "연가비기",
    azureDragon: false,
    yeongaSimGong: false,
    useCount: 19,
  },
  {
    skillName: "맹룡난무",
    azureDragon: false,
    yeongaSimGong: false,
    useCount: 6,
  },
  {
    skillName: "반월섬",
    azureDragon: false,
    yeongaSimGong: false,
    useCount: 15,
  },
  {
    skillName: "선풍참혼",
    azureDragon: false,
    yeongaSimGong: false,
    useCount: 21,
  },
  {
    skillName: "청룡출수",
    azureDragon: false,
    yeongaSimGong: false,
    useCount: 15,
  },
  {
    skillName: "맹룡열파",
    azureDragon: false,
    yeongaSimGong: false,
    useCount: 14,
  },
  {
    skillName: "연환섬",
    azureDragon: false,
    yeongaSimGong: false,
    useCount: 19,
  },
  {
    skillName: "열공참",
    azureDragon: false,
    yeongaSimGong: false,
    useCount: 46,
  },
] as const;

function createCyclePresets(
  classEngraving: GlavierClassEngraving | null,
  shorthand: string | null,
  hasBluntEdge: boolean,
  hasManaFurnace: boolean,
  availableSkills: readonly SkillProfile[] = [],
): CyclePreset[] {
  if (classEngraving === "절제") {
    return controlPresets.map(({grid: presetShorthand}) => ({
      id: `jeolje-${presetShorthand}-count`,
      label: `절제 ${presetShorthand} 기본 사이클 (횟수 방식)`,
      entries: presetShorthand === "333" ? control333Entries : controlCountCycleEntries,
      guidanceSeconds: 123,
      builderMode: "count" as const,
    }));
  }
  if (classEngraving !== "절정") return [];
  const rounds = availableSkills.length ? createJeoljeong222SectionedEntries(availableSkills) : null;
  const repeat = (second:boolean) => rounds?.filter(entry =>
    entry.section === (second ? "repeat-flurry-2" : "repeat-flurry") || entry.section === "repeat-focus"
  ).map(entry => second ? {...entry,azureDragon:false} : entry) ?? [];
  return [
    {
      id: "jeoljeong-222",
      label: "연격",
      entries: rounds ?? jeoljeong222SectionedEntries,
      calculationEntries: rounds ? [
        ...rounds.filter(e => e.section === "encounter"),
        ...Array.from({length:6},(_,i) => repeat(i%2 === 0)).flat(),
      ] : jeoljeong222CycleEntries,
    },
    {
      id: "jeoljeong-mana",
      label: "청맹반 사이클(마용)",
      entries: manaJeoljeongSectionedEntries,
      calculationEntries: manaJeoljeongCycleEntries,
    },
    {
      id: "jeoljeong-blunt",
      label: "청맹적 사이클 (뭉가)",
      entries: bluntJeoljeongSectionedEntries,
      calculationEntries: bluntJeoljeongCycleEntries,
    },
  ];
}

function buildUnifiedCombatSnapshot(
  character: CharacterProfile,
  avatarGrades: Record<string, string>,
  stoneEffects: StoneEffect[],
  gems: GemProfile[],
  supportRageBuff: boolean,
  criticalRateSynergyEnabled = false,
  criticalRateSynergyValue = "",
  additionalCriticalRate = 0,
  attackMoveSpeedSynergyEnabled = false,
  attackMoveSpeedSynergyValue = "",
) {
  const classEngraving = glavierClassEngraving(character);
  if (character.partTwo) {
    const common = calculatePartTwo(character, gems);
    const criticalRate = common.crit / 100 +
      (criticalRateSynergyEnabled ? Math.min(30, Math.max(0, Number(criticalRateSynergyValue))) / 100 : 0);
    const synergy = attackMoveSpeedSynergyEnabled ? Math.min(30, Math.max(0, Number(attackMoveSpeedSynergyValue))) : 0;
    const speedTotal = (key: "attackSpeed" | "moveSpeed", support: number) => {
      const rows = common.statLines[key];
      if (character.partTwo?.[key] == null) {
        if (synergy) rows.push(["공이속 시너지", synergy]);
      }
      if (support) rows.push(["서포터 지원", support]);
      return rows.reduce((sum, [, value]) => sum + value, 0);
    };
    const combatAttributes = Object.fromEntries(
      Object.entries(common.attributes).map(([key,value]) => [key,{internalTotal:value ?? 0}]),
    );
    return {
      partTwo: common,
      combatAttributes,
      finalAttackPower: common.attack ?? 0,
      finalAttackPowerSnapshot: { total: common.attack ?? 0 },
      criticalRate,
      criticalRateSnapshot: { total: criticalRate },
      criticalDamageMultiplier: common.critDamage / 100,
      criticalOutgoingMultiplier: 1,
      additionalDamageSnapshot: { total: common.additional },
      specificTypeDamageSnapshot: { total: common.species ?? 0 },
      cardAttributeDamageSnapshot: { totalMultiplier: (1 + (common.card ?? 0) / 100) },
      enemyDamageSnapshot: { totalMultiplier: common.enemyMultiplier },
      backAttackDamageSnapshot: createBackAttackDamageSnapshot([]),
      conditionalSkillDamageSnapshot: createConditionalSkillDamageSnapshot({engravings: [], stoneEffects: []}),
      attackSpeedPercent: speedTotal("attackSpeed", common.supportSpeed),
      moveSpeedPercent: speedTotal("moveSpeed", common.supportMove),
      targetDefense: DEFAULT_TARGET_DEFENSE,
      defenseReductionRate: 0,
      incomingDamageMultiplier: 1,

      ...common.skillModifiers,
    };
  }
  const attributes = character.initialCombatAttributes
    ? createCurrentCombatAttributeSnapshots({
        baseline: character.initialCombatAttributes,
        evolution: character.arkPassive.evolution,
        braceletStats: combatAttributeInput(character).braceletStats,
      })
    : createCombatAttributeSnapshots(combatAttributeInput(character));
  const speed = buildSpeedSnapshotValues(
    character,
    supportRageBuff,
    false,
    false,
    false,
    attributes["신속"].internalTotal,
    attackMoveSpeedSynergyEnabled && attackMoveSpeedSynergyValue !== ""
      ? Math.min(30, Math.max(0, Number(attackMoveSpeedSynergyValue)))
      : 0,
  );
  const combatStats = createCombatStatSnapshot({
    equipment: character.equipment,
    avatarGrades,
    azenaBonus: 0,
  });
  const weaponAttack = createWeaponAttackSnapshot({
    equipment: character.equipment,
    banquetBonus: 0,
    arkGridCores: character.arkGrid.cores,
    enlightenmentRate: enlightenmentWeaponAttackRate(
      character.arkPassive.points.find((point) => point.name === "깨달음")
        ?.level ?? 0,
    ),
  });
  const pureAttackPower = createPureAttackPowerSnapshot(
    combatStats.total,
    weaponAttack.total,
  );
  const internalGearSnapshot = createInternalGearSnapshot(character.equipment);
  const baseAttackPower = createBaseAttackPowerSnapshot({
    pureAttackPower: pureAttackPower.total,
    gauntletFlat: internalGearSnapshot.baseAttackFlat,
    gauntletRate: internalGearSnapshot.baseAttackRate,
    stoneLevels: stoneEffects.map((effect) => effect.level),
    gems,
  });
  const finalAttackPower = createFinalAttackPowerSnapshot({
    baseAttackPower: baseAttackPower.total,
    equipment: character.equipment,
    arkGridEffects: character.arkGrid.effects,
    arkGridCores: character.arkGrid.cores,
    engravings: character.engravingDetails,
    stoneEffects,
  });
  const criticalStat = createCriticalStatSnapshot({
    apiTotal: attributes["치명"].internalTotal,
    evolutionT1Level: 0,
    braceletStat: 0,
  });
  const configuredCriticalRateSynergy =
    criticalRateSynergyEnabled && criticalRateSynergyValue !== ""
      ? Math.min(30, Math.max(0, Number(criticalRateSynergyValue))) / 100
      : 0;
  const criticalRate = createCriticalRateOptionSnapshot({
    criticalStat,
    accessories: character.equipment.filter((item) =>
      ["목걸이", "귀걸이", "반지"].includes(item.slot),
    ),
    bracelet: character.equipment.find((item) => item.slot === "팔찌"),
    evolution: character.arkPassive.evolution,
    enlightenment: character.arkPassive.enlightenment,
    engravings: character.engravingDetails,
    stoneEffects,
    arkGridCores: character.arkGrid.cores,
    synergyRate: configuredCriticalRateSynergy + additionalCriticalRate,
  });
  const criticalDamage = createCriticalDamageSnapshot({
    accessories: character.equipment.filter((item) =>
      ["목걸이", "귀걸이", "반지"].includes(item.slot),
    ),
    bracelet: character.equipment.find((item) => item.slot === "팔찌"),
    enlightenment: character.arkPassive.enlightenment,
    engravings: character.engravingDetails,
    stoneEffects,
    arkGridCores: character.arkGrid.cores,
  });
  const criticalOutgoing = createCriticalOutgoingSnapshot({
    evolution: character.arkPassive.evolution,
    bracelet: character.equipment.find((item) => item.slot === "팔찌"),
    arkGridCores: character.arkGrid.cores,
  });
  const additionalDamage = createAdditionalDamageSnapshot({
    weaponQuality:
      character.equipment.find((item) => item.slot === "무기")?.quality ?? 0,
    accessories: character.equipment.filter((item) =>
      ["목걸이", "귀걸이", "반지"].includes(item.slot),
    ),
    evolution: character.arkPassive.evolution,
    bracelet: character.equipment.find((item) => item.slot === "팔찌"),
    arkGridCores: character.arkGrid.cores,
    arkGridEffects: character.arkGrid.effects,
  });
  const specificTypeDamage = createSpecificTypeDamageSnapshot({
    bracelet: character.equipment.find((item) => item.slot === "팔찌"),
  });
  const cardAttributeDamage =
    createCardAttributeDamageSnapshot(false);
  const backAttackDamage = createBackAttackDamageSnapshot(
    character.engravingDetails,
    character.equipment.find((item) => item.slot === "팔찌"),
  );
  const engravingOutgoingDamage = createEngravingOutgoingDamageSnapshot({
    engravings: character.engravingDetails,
    stoneEffects,
  });
  const conditionalSkillDamage = createConditionalSkillDamageSnapshot({
    engravings: character.engravingDetails,
    stoneEffects,
  });
  const enemyDamage = createEnemyDamageSnapshot({
    engravings: character.engravingDetails,
    stoneEffects,
    accessories: character.equipment.filter((item) =>
      ["목걸이", "귀걸이", "반지"].includes(item.slot),
    ),
    bracelet: character.equipment.find((item) => item.slot === "팔찌"),
    arkGridCores: character.arkGrid.cores,
    arkGridEffects: character.arkGrid.effects,
    enlightenment: character.arkPassive.enlightenment,
    moveSpeedPercent: speed.moveSpeedPercent,
    classEngraving,
  });
  const braceletDefenseReduction = (
    character.equipment.find((item) => item.slot === "팔찌")?.options ?? []
  ).reduce((total, text) => {
    const definition = findBraceletOption(text);
    return (
      total +
      (definition?.modifiers
        .filter((modifier) => modifier.type === "enemyDefenseReductionPct")
        .reduce((sum, modifier) => sum + modifier.value / 100, 0) ?? 0)
    );
  }, 0);
  return {
    partTwo: null,
    combatAttributes: attributes,
    internalGearSnapshot,
    combatStatsSnapshot: combatStats,
    weaponAttackSnapshot: weaponAttack,
    baseAttackPowerSnapshot: baseAttackPower,
    finalAttackPowerSnapshot: finalAttackPower,
    criticalRateSnapshot: criticalRate,
    criticalDamageSnapshot: criticalDamage,
    criticalOutgoingSnapshot: criticalOutgoing,
    additionalDamageSnapshot: additionalDamage,
    specificTypeDamageSnapshot: specificTypeDamage,
    cardAttributeDamageSnapshot: cardAttributeDamage,
    backAttackDamageSnapshot: backAttackDamage,
    engravingOutgoingDamageSnapshot: engravingOutgoingDamage,
    conditionalSkillDamageSnapshot: conditionalSkillDamage,
    enemyDamageSnapshot: enemyDamage,
    arkGridOrderSkillEffects: resolveArkGridOrderSkillEffects(
      character.arkGrid.cores,
      classEngraving,
    ),
    focusSkillDamageMultiplier:
      1 +
      (attributes["특화"].internalTotal *
        FOCUS_SKILL_DAMAGE_PER_SPECIALIZATION_PERCENT) /
        100,
    flurrySkillDamageMultiplier: FLURRY_SKILL_DAMAGE_MULTIPLIER,
    finalAttackPower: finalAttackPower.total,
    criticalRate: criticalRate.total,
    criticalDamageMultiplier: criticalDamage.total,
    criticalOutgoingMultiplier: criticalOutgoing.total,
    attackSpeedPercent: speed.attackSpeedPercent,
    moveSpeedPercent: speed.moveSpeedPercent,
    targetDefense: DEFAULT_TARGET_DEFENSE,
    defenseReductionRate: braceletDefenseReduction,
    incomingDamageMultiplier:
      1 +
      (character.arkPassive.enlightenment.find(
        (effect) => effect.name === "연가표식",
      )?.level ?? 0) *
        0.012,
    evolution: baseEvolutionDamageRate({
      evolution: character.arkPassive.evolution,
      evolutionRank: character.arkPassive.points.find(
        (point) => point.name === "진화",
      )?.rank,
      attackSpeedPercent: speed.attackSpeedPercent,
      moveSpeedPercent: speed.moveSpeedPercent,
      supportRageBuff,
    }),
  };
}

function buildSpeedSnapshotValues(
  character: CharacterProfile,
  supportRageBuff: boolean,
  banquetBuff: boolean,
  blessingFood: boolean,
  wineFood: boolean,
  internalSwiftness?: number,
  attackMoveSpeedSynergy = 0,
) {
  const swiftness = internalSwiftness ?? 0;
  const bracelet = character.equipment.find((item) => item.slot === "팔찌");
  const braceletSpeed = (bracelet?.options ?? []).reduce((total, text) => {
    const definition = findBraceletOption(text);
    return (
      total +
      (definition?.modifiers
        .filter((modifier) => modifier.type === "attackMoveSpeedPct")
        .reduce((sum, modifier) => sum + modifier.value * 6, 0) ?? 0)
    );
  }, 0);
  const speedEngravingLevels = engravingValues.speed["정기 흡수"] as Record<
    string,
    number
  >;
  const speedStoneLevels = engravingValues.speed["정기 흡수Stone"] as Record<
    string,
    number
  >;
  const engravings = character.engravingDetails.reduce((total, engraving) => {
    if (engraving.name !== "정기 흡수") return total;
    return (
      total +
      (engraving.grade === "전설"
        ? speedEngravingLevels.전설4
        : (speedEngravingLevels[`유물${engraving.level}`] ?? 0))
    );
  }, 0);
  const stone = character.engravingDetails.reduce((total, engraving) => {
    if (engraving.name !== "정기 흡수") return total;
    return total + (speedStoneLevels[String(engraving.abilityStoneLevel)] ?? 0);
  }, 0);
  const massIncrease = character.engravingDetails.some(
    (engraving) => engraving.name === "질량 증가",
  )
    ? engravingValues.speed["질량 증가"]
    : 0;
  const destructionTrain =
    (character.arkPassive.evolution.find(
      (effect) => effect.name === "파괴 전차",
    )?.level ?? 0) * 4;
  const classBonus = character.buildName.includes("절정") ? 15 : 0;
  const gridEffects = character.arkGrid.cores.flatMap((core) =>
    resolveArkGridCommonCoreEffects(core),
  );
  const gridAttackSpeed = gridEffects
    .filter((effect) => effect.effect === "attackSpeed")
    .reduce((total, effect) => total + (effect.value ?? 0), 0);
  const gridMoveSpeed = gridEffects
    .filter((effect) => effect.effect === "movementSpeed")
    .reduce((total, effect) => total + (effect.value ?? 0), 0);
  const common =
    swiftness * 0.01716 +
    (supportRageBuff ? 9 : 0) +
    (banquetBuff ? 5 : 0) +
    attackMoveSpeedSynergy +
    braceletSpeed +
    engravings +
    stone +
    classBonus;
  const attackFood = blessingFood ? 3 : 0;
  const moveFood = wineFood ? 3 : 0;
  return {
    attackSpeedPercent:
      100 +
      common +
      gridAttackSpeed +
      destructionTrain +
      massIncrease +
      attackFood,
    moveSpeedPercent: 100 + common + gridMoveSpeed + moveFood,
  };
}

const errors: Record<number, string> = {
  401: "API 키가 올바르지 않습니다.",
  403: "API 접근 권한이 없습니다.",
  404: "캐릭터를 찾을 수 없습니다.",
  429: "요청 한도를 초과했습니다. 잠시 후 다시 시도해주세요.",
};

const SAVED_SETTINGS_KEY = SIMULATOR_PREFIX + "saved-settings";
const USER_CYCLE_PRESETS_KEY = SIMULATOR_PREFIX + "user-cycle-presets";
const API_KEY_STORAGE_KEY = "glavier-dps-simulator:lostark-api-key";









const alwaysVisibleSkills = new Set(["맹룡난무", "적룡필살"]);
const gemIconCdn: Record<string, Record<number, string>> = {
  겁화: {
    10: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_105.png",
    9: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_104.png",
    8: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_103.png",
    7: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_102.png",
    6: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_101.png",
  },
  작열: {
    10: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_115.png",
    9: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_114.png",
    8: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_113.png",
    7: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_112.png",
    6: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_111.png",
  },
};
const radiantGemIconCdn: Record<number, string> = {
  10: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_13_55.png",
  9: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_13_54.png",
  8: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_13_53.png",
  7: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_13_52.png",
  6: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_13_51.png",
};
function gemIconFor(type: string, level: number) {
  return gemIconCdn[type]?.[level] ?? null;
}
function isRadiantGem(gem: GemProfile) {
  return gem.name.includes("광휘");
}
function gemDisplayIcon(
  gem: GemProfile,
  type = gem.type,
  level = gem.level ?? 10,
) {
  if (isRadiantGem(gem)) return radiantGemIconCdn[level] ?? gem.icon;
  if (gem.name.includes("멸화")) return melhaGemIcon.src;
  if (gem.name.includes("홍염")) return hongyeomGemIcon.src;
  return gemIconFor(type, level) ?? gem.icon;
}
function normalizeGem(gem: GemProfile): GemProfile {
  if (gem.slot) return gem;
  const level = Math.max(6, Math.min(10, gem.level ?? 10));
  const cooldown = /재사용 대기시간|쿨타임/.test(gem.effect ?? "");
  const type =
    gem.type === "작열" ||
    gem.type === "홍염" ||
    (isRadiantGem(gem) && cooldown)
      ? "작열"
      : "겁화";
  const normalized = { ...gem, type, level };
  return { ...normalized, icon: gemDisplayIcon(normalized) };
}
function cooldownGemReductionRate(gems: readonly GemProfile[]) {
  return gems.reduce((highestRate, gem) => {
    // 홍염은 현재 계산 입력으로 받지 않으므로 계산에 포함하지 않는다.
    if (gem.name.includes("홍염")) return highestRate;
    const isCooldownGem =
      gem.type === "작열" ||
      (isRadiantGem(gem) && /재사용 대기시간|쿨타임/.test(gem.effect ?? ""));
    if (!isCooldownGem || gem.level === null) return highestRate;
    const rate = Math.max(0, 0.24 - (10 - gem.level) * 0.02);
    return Math.max(highestRate, rate);
  }, 0);
}
function braceletCooldownIncreaseRate(bracelet: EquipmentProfile | undefined) {
  return (bracelet?.options ?? []).reduce((total, option) => {
    const catalogRate = findBraceletOption(option)?.modifiers
      .filter((modifier) => modifier.type === "skillCooldownIncreasePct")
      .reduce((sum, modifier) => sum + modifier.value / 100, 0);
    if (catalogRate) return total + catalogRate;
    const textRate = Number(option.match(/쿨\s*\+\s*([\d.]+)%/)?.[1] ?? 0);
    return total + textRate / 100;
  }, 0);
}

const avatarSlots = ["무기", "머리", "상의", "하의"] as const;








function errorMessage(error: unknown) {
  if (error instanceof OperatorApiError) {
    if (error.code === "OPERATOR_DISABLED") return "API 키를 입력하거나 운영 조회 기능을 설정해주세요.";
    if (error.code === "CHARACTER_NOT_FOUND") return "캐릭터를 찾을 수 없습니다.";
    if (error.code === "RATE_LIMITED") return `조회 요청이 많습니다. ${error.retryAfterSeconds ?? 1}초 후 다시 시도해주세요.`;
    if (error.code === "OPERATOR_AUTH_UNAVAILABLE") return "운영 API 설정에 문제가 있습니다. 개인 API 키를 사용해주세요.";
    if (error.code === "OPERATOR_TIMEOUT") return "운영 API 응답 시간이 초과되었습니다. 잠시 후 다시 시도해주세요.";
    return "운영 API에 연결하지 못했습니다. 개인 API 키를 입력해 다시 시도해주세요.";
  }
  if (error instanceof LostArkApiError)
    return (
      errors[error.status] ??
      `로스트아크 API 요청에 실패했습니다. (${error.status})`
    );
  return error instanceof TypeError
    ? "로스트아크 API에 연결하지 못했습니다. 네트워크와 브라우저 설정을 확인해주세요."
    : "캐릭터 조회에 실패했습니다.";
}
function Artwork({
  icon,
  label,
  title,
  className,
  dataArkGrade,
}: {
  icon: string | null;
  label: string;
  title?: string;
  className?: string;
  dataArkGrade?: string;
}) {
  return (
    <span
      className={`compact-art${icon ? "" : " compact-art-empty"}${className ? ` ${className}` : ""}`}
      aria-label={title}
      data-tooltip={title}
      data-ark-grade={dataArkGrade}
    >
      {icon ? <img src={icon} alt="" /> : <span>{label}</span>}
    </span>
  );
}

function CycleCard({
  mode,
  entry,
  order,
  sectionLength,
  classEngraving,
  skill,
  onUpdate,
  onMove,
  onRemove,
  onSectionChange,
  allowSectionChange = true,
  onDragStart,
  onDrop,
  onDragEnd,
}: {
  mode: CycleBuilderMode;
  entry: CycleEntry;
  order: number;
  sectionLength: number;
  classEngraving: string | null;
  skill: SkillProfile | undefined;
  onUpdate: (id: string, update: Partial<CycleEntry>) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onRemove: (id: string) => void;
  onSectionChange: (id: string, section: CycleSection) => void;
  allowSectionChange?: boolean;
  onDragStart: (id: string) => void;
  onDrop: (id: string) => void;
  onDragEnd: () => void;
}) {
  const skillName = entry.skillName;
  const sequence = mode === "sequence";
  return (
    <div
      className="cycle-skill-tile"
      data-cycle-card-id={entry.id}
      data-stance={getGlavierSkill(skillName)?.tags.focus ? "focus" : "flurry"}
      draggable={sequence}
      onDragStart={sequence ? () => onDragStart(entry.id) : undefined}
      onDragOver={sequence ? (event) => event.preventDefault() : undefined}
      onDrop={sequence ? (event) => { event.preventDefault(); onDrop(entry.id); } : undefined}
      onDragEnd={onDragEnd}
    >
      {sequence && !entry.section && allowSectionChange ? (
        <select
          className="cycle-section-select"
          aria-label={`${skillName} 사이클 구간 지정`}
          value=""
          onChange={(event) => onSectionChange(entry.id, event.target.value as CycleSection)}
        >
          <option value="" disabled>구간 지정</option>
          <option value="encounter">조우</option>
          {getGlavierSkill(skillName)?.tags.flurry ? <option value="repeat-flurry">난무 사이클</option> : null}
          {getGlavierSkill(skillName)?.tags.focus ? <option value="repeat-focus">집중 사이클</option> : null}
        </select>
      ) : null}
      <b className="cycle-skill-order">{order + 1}</b>
      <Artwork icon={skill?.icon ?? null} label={skillName.slice(0, 1)} title={skillName} />
      <span className="cycle-skill-name">{skillName}</span>
      {classEngraving !== "절제" ? (
        <div className="cycle-skill-buffs">
          <button
            className={entry.azureDragon ? "active" : ""}
            type="button"
            title="청룡진 적용"
            aria-label={`${skillName} 청룡진 적용`}
            aria-pressed={entry.azureDragon}
            onClick={() => onUpdate(entry.id, { azureDragon: !entry.azureDragon })}
          >
            <span>청</span>
          </button>
          <button
            className={entry.yeongaSimGong ? "active" : ""}
            type="button"
            title="연가심공 적용"
            aria-label={`${skillName} 연가심공 적용`}
            aria-pressed={entry.yeongaSimGong}
            onClick={() => onUpdate(entry.id, { yeongaSimGong: !entry.yeongaSimGong })}
          >
            <span>연</span>
          </button>
        </div>
      ) : null}
      {sequence ? (
        <div className="cycle-skill-actions">
          <button type="button" aria-label={skillName + " 한 칸 왼쪽 이동"}
            disabled={order === 0} onClick={() => onMove(entry.id, -1)}>
            ←
          </button>
          <button type="button" aria-label={skillName + " 한 칸 오른쪽 이동"}
            disabled={order === sectionLength - 1} onClick={() => onMove(entry.id, 1)}>
            →
          </button>
        </div>
      ) : (
        <label className="cycle-use-count">
          <span>횟수</span>
          <input
            type="number"
            aria-label={skillName + " 사용 횟수"}
            min="0"
            step="1"
            value={entry.useCount}
            onChange={event => onUpdate(entry.id, {
              useCount: Math.max(0, Math.floor(Number(event.target.value) || 0)),
            })}
          />
        </label>
      )}
      <button className="cycle-skill-remove" type="button" aria-label={skillName + " 삭제"} onClick={() => onRemove(entry.id)}>
        ×
      </button>
    </div>
  );
}

function deriveGridShorthand(
  cores: ArkGridCoreProfile[],
  classEngraving?: GlavierClassEngraving | null,
) {
  const definitions = cores
    .slice(0, 3)
    .map((core) => findArkGridOrderCoreDefinition(core.name));
  const types = ["해", "달", "별"] as const;
  const valid =
    definitions.length === 3 &&
    definitions.every(
      (definition, index) =>
        definition !== null &&
        definition.type === types[index] &&
        (!classEngraving || definition.classEngraving === classEngraving),
    );
  return valid
    ? definitions.map((definition) => definition!.number).join("")
    : null;
}
function initialStoneEffects(profile: CharacterProfile): StoneEffect[] {
  const active = profile.engravingDetails
    .filter((engraving) => engraving.abilityStoneLevel > 0)
    .slice(0, 2);
  return (active.length ? active : profile.engravingDetails.slice(0, 2)).map(
    (engraving) => ({
      engraving: engraving.name,
      level: engraving.abilityStoneLevel || 1,
    }),
  );
}
function initialAvatarGrades(profile: CharacterProfile) {
  const avatarFor = (slot: (typeof avatarSlots)[number]) => {
    const direct = profile.avatars.find(
      (item) =>
        item.slot.includes(slot) ||
        (slot === "머리" && item.slot.includes("투구")),
    );
    // 상·하의 일체형 아바타는 API에서 상의 한 칸만 내려오는 경우가 있다.
    // 하의 데이터가 없을 때만 상의 등급을 하의에도 적용한다.
    if (slot === "하의" && !direct)
      return profile.avatars.find((item) => item.slot.includes("상의"));
    return direct;
  };
  return Object.fromEntries(
    avatarSlots.map((slot) => {
      const avatar = avatarFor(slot);
      return [
        slot,
        avatar?.grade === "전설" ? "전설" : avatar ? "영웅" : "없음",
      ];
    }),
  ) as Record<(typeof avatarSlots)[number], string>;
}

function criticalBraceletStat(profile: CharacterProfile) {
  return readBraceletStats(profile.equipment.find((item) => item.slot === "팔찌"))["치명"] ?? 0;
}
function combatAttributeInput(profile: CharacterProfile) {
  const names = ["특화", "신속", "치명", "제압", "인내", "숙련"];
  const bracelet = profile.equipment.find((item) => item.slot === "팔찌");
  return {
    apiTotals: {
      특화: profile.combat.specializationStat ?? 0,
      신속: profile.combat.swiftnessStat ?? 0,
      치명: profile.combat.criticalStat ?? 0,
      제압: profile.combat.dominationStat ?? 0,
      인내: profile.combat.enduranceStat ?? 0,
      숙련: profile.combat.expertiseStat ?? 0,
    },
    evolution: profile.arkPassive.evolution,
    braceletStats: Object.fromEntries(
      names.map((name) => [
        name,
        readBraceletStats(bracelet)[name] ?? 0,
      ]),
    ),
  };
}



function BugReportPage() {
  return (
    <section className="workspace information-workspace">
      <div className="workspace-title">
        <div>
          <h1>버그 제보</h1>
          <p>사용 중 발견한 문제나 개선 의견을 디스코드로 보내주세요.</p>
        </div>
      </div>
      <div className="notice-list">
        <article className="notice-card">
          <div className="notice-card-heading">
            <div className="notice-version-title">
              <h2>버그 문의 및 개선안 제안</h2>
            </div>
          </div>
          <p>
            아래 디스코드 서버에 입장한 뒤 버그 문의 및 개선안 제안 채널에
            내용을 작성해주세요.
          </p>
          <a
            className="bug-report-link"
            href="https://discord.gg/PZruB6gyPk"
            target="_blank"
            rel="noreferrer"
          >
            디스코드에서 제보하기
          </a>
        </article>
      </div>
    </section>
  );
}

export default function Home() {
  const [noUsage,disableUsage]=useState(false);
  useEffect(()=>{disableUsage(usageDisabled());return startUsage();},[]);
  const [shared,setShared] = useState(false);
  const priorSetting = useRef<{snapshot:SavedSettingSnapshot; baseline:SavedSettingSnapshot|null; id:string; shared:boolean} | null>(null);
  const [legacySupportRage, setLegacySupportRage] = useState(true);
  const [criticalRateSynergyEnabled, setCriticalRateSynergyEnabled] =
    useState(false);
  const [criticalRateSynergyValue, setCriticalRateSynergyValue] =
    useState("");
  const [attackMoveSpeedSynergyEnabled, setAttackMoveSpeedSynergyEnabled] =
    useState(false);
  const [attackMoveSpeedSynergyValue, setAttackMoveSpeedSynergyValue] =
    useState("");
  const [flashOrbEnabled, setFlashOrbEnabled] = useState(false);
  const [flashOrbStage, setFlashOrbStage] = useState("0");
  const [flashOrbUptime, setFlashOrbUptime] = useState("36.41");
  const [dopingPanelLeft, setDopingPanelLeft] = useState<number | null>(null);
  const [menu, setMenu] = useState<MainMenu>("simulation");
  const alternateStyle = useRef<SavedSettingSnapshot | undefined>(undefined);
  const [screen,setScreen]=useState("전투 세팅");
  const [selectedName,selectName]=useState("적룡포");
  const [baseline,setBaseline]=useState<SavedSettingSnapshot|null>(null);
  const [apiKey, setApiKey] = useState("");
  const [rememberApiKey, setRememberApiKey] = useState(false);
  const [hasSavedApiKey, setHasSavedApiKey] = useState(false);
  const [appliedStarter, setAppliedStarter] = useState<{
    before: SavedSettingSnapshot;
    source: Pick<SavedSettingSnapshot, "character" | "gems" | "visibleSkillIds">;
    after: CharacterProfile;
    afterGems: GemProfile[];
    report: string;
  }>();
  const [characterName, setCharacterName] = useState("");
  const consultDraft=useRef<import("./combat-report").ConsultDraft>({});
  const [combatLog,attachLog]=useState<import("../lib/combat-report").ReportData>();
  const [tracer,setTracer]=useState<CharacterProfile|null>(null);
  const [character, setCharacter] = useState<CharacterProfile | null>(null);
  const [restoringProfile, setRestoringProfile] = useState(true);
  const [searchReady, setSearchReady] = useState(false);
  const skipStartupRestore = useRef(false);
  const supportRageBuff = !character?.partTwo && legacySupportRage;
  const [message, setMessage] = useState(
    "개인 API 키를 입력하거나 운영 조회 기능으로 캐릭터를 조회하세요.",
  );
  const [searching, setSearching] = useState(false);
  const [sequenceCycle, setSequenceCycle] = useState<CycleEntry[]>([]);
  const [countCycle, setCountCycle] = useState<CycleEntry[]>([]);
  const [cycleBuilderMode, setCycleBuilderMode] =
    useState<CycleBuilderMode>("sequence");
  const [sequenceCycleBackup, setSequenceCycleBackup] = useState<
    CycleEntry[] | null
  >(null);
  const [countModeBaselineSignature, setCountModeBaselineSignature] = useState<
    string | null
  >(null);
  const [cycleSkill, setCycleSkill] = useState("");
  const [cycleSection, setCycleSection] = useState<CycleSection>("repeat-flurry");
  const [cyclePresetId, setCyclePresetId] = useState("");
  const [userCyclePresets, setUserCyclePresets] = useState<UserCyclePreset[]>(
    [],
  );
  const automaticCycleKeyRef = useRef<string | null>(null);
  const manualCycleEditRef = useRef(false);
  const restoreSavedCycleRef = useRef(false);
  const simulationWorkspaceRef = useRef<HTMLElement | null>(null);
  const [dopingElement,setDopingElement]=useState<HTMLElement|null>(null);
  const [dopingInline, setDopingInline] = useState(true);

  const [rateSession, resetRateSession] = useState(0);
  const [cycleSkillRatioSettings, setCycleSkillRatioSettings] =
    useState<CycleSkillRatioSettings>({});
  const [allCycleBackAttack, setAllCycleBackAttack] = useState(true);
  const [presetCooldowns,setPresetCooldowns] = useState<CooldownSettings>({});
  const [backAttackInput, setAllCycleBackAttackRate] = useState("100");
  const allCycleBackAttackRate = String(cycleRate(backAttackInput, 100));
  const [cycleDurationMode, setCycleDurationMode] =
    useState<CycleDurationMode>("guideline");
  const [manualCycleSeconds, setManualCycleSeconds] = useState("");
  const [fractionalCasts, setFractionalCasts] = useState(true);
  // A manual time for another preset is independent of the 222 CPM setting.
  const [custom222,setCustom222]=useState(false);
  const [manualCycleCpm, setManualCycleCpm] = useState("8.50");
  const [draggedCycleIndex, setDraggedCycleIndex] = useState<number | null>(
    null,
  );
  const [skillToAdd, setSkillToAdd] = useState("");
  const [visibleSkillIds, setVisibleSkillIds] = useState<string[]>([]);
  const [savedSettings, setSavedSettings] = useState<SavedSetting[]>([]);
  const [plansFor, setPlansFor] = useState("");
  const [comparisonSettingId, setComparisonSettingId] = useState("");
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveSettingName, setSaveSettingName] = useState("");
  const [saveOverwriteId, setSaveOverwriteId] = useState("");
  const [gems, setGems] = useState<GemProfile[]>([]);
  const [gemMessage, setGemMessage] = useState("");
  const [stoneEffects, setStoneEffects] = useState<StoneEffect[]>([]);
  const [avatarGrades, setAvatarGrades] = useState<Record<string, string>>({});
  const flashOrbCriticalRate = flashOrbEnabled
    ? FLASH_ORB_CRITICAL_RATE_BY_STAGE[flashOrbStage] ?? 0
    : 0;
  const flashOrbUptimeRate = flashOrbEnabled
    ? Math.min(1, Math.max(0, Number(flashOrbUptime) || 0) / 100)
    : 0;
  const sharedCombatSnapshot = useMemo(
    () =>
      character
        ? buildUnifiedCombatSnapshot(
            character,
            avatarGrades,
            stoneEffects,
            gems,
            supportRageBuff,
            criticalRateSynergyEnabled,
            criticalRateSynergyValue,
            0,
            attackMoveSpeedSynergyEnabled,
            attackMoveSpeedSynergyValue,
          )
        : null,
    [
      character,
      avatarGrades,
      stoneEffects,
      gems,
      supportRageBuff,
      criticalRateSynergyEnabled,
      criticalRateSynergyValue,
      attackMoveSpeedSynergyEnabled,
      attackMoveSpeedSynergyValue,
    ],
  );

  const cycle = cycleBuilderMode === "sequence" ? sequenceCycle : countCycle;
  const setActiveCycle = (update: CycleEntry[] | ((current: CycleEntry[]) => CycleEntry[])) => {
    if (cycleBuilderMode === "sequence") {
      setSequenceCycle(update);
    } else {
      setCountCycle(update);
    }
  };
  const flashOrbCombatSnapshot = useMemo(
    () =>
      character && flashOrbCriticalRate > 0
        ? buildUnifiedCombatSnapshot(
            character,
            avatarGrades,
            stoneEffects,
            gems,
            supportRageBuff,
            criticalRateSynergyEnabled,
            criticalRateSynergyValue,
            flashOrbCriticalRate,
            attackMoveSpeedSynergyEnabled,
            attackMoveSpeedSynergyValue,
          )
        : null,
    [
      character,
      avatarGrades,
      stoneEffects,
      gems,
      supportRageBuff,
      criticalRateSynergyEnabled,
      criticalRateSynergyValue,
      flashOrbCriticalRate,
      attackMoveSpeedSynergyEnabled,
      attackMoveSpeedSynergyValue,
    ],
  );
  const braceletFreeSnapshot = useMemo(
    () =>
      character && !character.partTwo
        ? buildUnifiedCombatSnapshot(
            {
              ...character,
              equipment: character.equipment.filter(
                (item) => item.slot !== "팔찌",
              ),
            },
            avatarGrades,
            stoneEffects,
            gems,
            supportRageBuff,
            criticalRateSynergyEnabled,
            criticalRateSynergyValue,
            0,
            attackMoveSpeedSynergyEnabled,
            attackMoveSpeedSynergyValue,
          )
        : null,
    [
      character,
      avatarGrades,
      stoneEffects,
      gems,
      supportRageBuff,
      criticalRateSynergyEnabled,
      criticalRateSynergyValue,
      attackMoveSpeedSynergyEnabled,
      attackMoveSpeedSynergyValue,
    ],
  );
  const braceletFreeFlashOrbSnapshot = useMemo(
    () =>
      character && !character.partTwo && flashOrbCriticalRate > 0
        ? buildUnifiedCombatSnapshot(
            {
              ...character,
              equipment: character.equipment.filter(
                (item) => item.slot !== "팔찌",
              ),
            },
            avatarGrades,
            stoneEffects,
            gems,
            supportRageBuff,
            criticalRateSynergyEnabled,
            criticalRateSynergyValue,
            flashOrbCriticalRate,
            attackMoveSpeedSynergyEnabled,
            attackMoveSpeedSynergyValue,
          )
        : null,
    [
      character,
      avatarGrades,
      stoneEffects,
      gems,
      supportRageBuff,
      criticalRateSynergyEnabled,
      criticalRateSynergyValue,
      flashOrbCriticalRate,
      attackMoveSpeedSynergyEnabled,
      attackMoveSpeedSynergyValue,
    ],
  );
  useEffect(() => {
    if (shared || !character?.partTwo) return;
    try {
      saveAttackSettings(character.name, character.partTwo);
    } catch {
      setMessage("동료·아제나 설정을 브라우저에 저장하지 못했습니다.");
    }
  }, [character?.name, character?.partTwo]);

  const buildOrigin=useRef<{id:string;day:string;grid:string}|null>(null);
  const buildStart=useRef<{id:string;summary:string}|null>(null);
  function applyProfile(profile: CharacterProfile, searched=false) {
    resetRateSession(n => n + 1);
    alternateStyle.current = undefined;
    setComparisonSettingId("");
    setScreen("전투 세팅");
    setBaseline(null);
    restoreSavedCycleRef.current = false;
    setCyclePresetId("");
    setSequenceCycle([]);
    setCountCycle([]);
    setCycleBuilderMode("sequence");
    setCycleDurationMode("guideline");
    setCustom222(false);
    setManualCycleCpm("8.50");
    setAllCycleBackAttack(true);
    setAllCycleBackAttackRate("100");
    setPresetCooldowns({});
    setCriticalRateSynergyEnabled(false);
    setAttackMoveSpeedSynergyEnabled(false);
    automaticCycleKeyRef.current=null;
    if(profile.className==="트레이서"){
      setCharacter(null);
      setTracer(profile);
      setCharacterName(profile.name);
      buildStart.current=null;
      buildOrigin.current=null;
      return;
    }
    setTracer(null);
    const profileWithClassSkill = ensureStyleSkills(profile);
    const cleanProfile = {
      ...profileWithClassSkill,
      combatAttributeBaselineVersion: 1,
      gems: profileWithClassSkill.gems.map(normalizeGem),
      arkPassive: {
        ...profileWithClassSkill.arkPassive,
        evolution: profileWithClassSkill.arkPassive.evolution.filter(
          (effect): effect is ArkEffectProfile => Boolean(effect),
        ),
        enlightenment: profileWithClassSkill.arkPassive.enlightenment
          .filter((effect): effect is ArkEffectProfile => Boolean(effect))
          .map((effect, index) => ({
            ...effect,
            id: `enlightenment-api-${index}-${effect.id}`,
          })),
        leap: profileWithClassSkill.arkPassive.leap.filter(
          (effect): effect is ArkEffectProfile => Boolean(effect),
        ),
      },
    };
    if (!cleanProfile.partTwo) {
      cleanProfile.initialCriticalStat = {
        evolutionT1Level:
          cleanProfile.arkPassive.evolution.find(
            (effect) => effect.name === "치명",
          )?.level ?? 0,
        braceletStat: criticalBraceletStat(cleanProfile),
      };
      cleanProfile.initialCombatAttributes = createCombatAttributeSnapshots(
        combatAttributeInput(cleanProfile),
      );
    }
    if (cleanProfile.partTwo) {
      cleanProfile.partTwo = {
        ...cleanProfile.partTwo,
        companionPercent: loadAttackSettings(cleanProfile.name).companionPercent,
        azenaMode: "auto",
      };
    }
    consultDraft.current={};
    attachLog(undefined);
    setCharacter(cleanProfile);
    setFractionalCasts(true);
    setCharacterName(cleanProfile.name);
    automaticCycleKeyRef.current = null;
    manualCycleEditRef.current = false;
    setGems(cleanProfile.gems);
    setCycleSkillRatioSettings({});
    const initialStyle = glavierClassEngraving(cleanProfile);
    const initialSkills=cleanProfile.skills
        .filter(skill => !cleanProfile.partTwo || supportsStyleSkill(skill.name, initialStyle))
        .filter(
          (skill) => skill.level >= 2 || alwaysVisibleSkills.has(skill.name) || skill.name === "연가비기",
        );
    setVisibleSkillIds(initialSkills.map(skill=>skill.id));
    buildStart.current=null;
    buildOrigin.current=null;
    if(searched){
      const id=JSON.stringify([cleanProfile.server,cleanProfile.name]);
      const summary=buildSummary(cleanProfile,initialStyle,deriveGridShorthand(cleanProfile.arkGrid.cores,initialStyle),cleanProfile.gems,initialSkills);
      buildStart.current={id,summary:JSON.stringify(summary)};
      if(summary&&!noUsage)buildOrigin.current={id,day:koreanDay(Date.now()),grid:summary.grid};
      trackBuild("검색",id,summary);
    }
    setStoneEffects(cleanProfile.partTwo ? [] : initialStoneEffects(cleanProfile));
    setAvatarGrades(initialAvatarGrades(cleanProfile));
    setGemMessage("");
  }
  useEffect(() => {
    let active = true;
    setSearchReady(true);
    async function boot() {
      if (!/^#(setting|s)=/.test(location.hash)) return loadLatestCharacter();
      const snapshot = await resolveSetting(location.hash);
      if (!active || skipStartupRestore.current) return null;
      setShared(true);
      setBaseline(snapshot);
      restoreSnapshot(snapshot,"공유");
      setMessage("공유 세팅 · 변경 사항은 자동 저장되지 않습니다.");
      return null;
    }
    boot()
      .then(async (stored) => {
        if (!active || skipStartupRestore.current) return;
        if (stored) {
          const draft = await readDraft<SavedSettingSnapshot>(stored.source.name).catch(() => null);
          if (!active || skipStartupRestore.current) return;
          if (stored.source.className!=="트레이서" && draft?.current?.character?.partTwo && draft?.baseline?.character?.partTwo) {
            setBaseline(draft.baseline);
            setComparisonSettingId(draft.referenceId ?? "");
            restoreSnapshot(draft.current);
          } else applyProfile(stored.source);
          setMessage(`${stored.source.name}의 저장된 정보를 복원했습니다.`);
        }
      })
      .catch(() => {
        if (active) setMessage("세팅을 복원할 수 없습니다. 링크나 저장본을 확인해주세요.");
      })
      .finally(() => {
        if (active) setRestoringProfile(false);
      });
    return () => { active = false; };
  }, []);
  const planOwner = character?.name;
  useEffect(() => {
    if (!planOwner) return;
    let active = true;
    setPlansFor("");
    setSavedSettings([]);
    readAlternatives<SavedSetting>(planOwner).then(items => {
      if (!active) return;
      const legacy = items ?? JSON.parse(localStorage.getItem(SAVED_SETTINGS_KEY) ?? "[]") as SavedSetting[];
      const valid = legacy.filter(item => item?.snapshot?.character?.partTwo &&
        item.snapshot.character.name === planOwner);
      setSavedSettings(valid);
      setComparisonSettingId(id => id === ORIGINAL_REFERENCE || valid.some(item => item.id === id) ? id : "");
      setPlansFor(planOwner);
    }).catch(() => {
      if (active) setMessage("저장된 안을 불러올 수 없어 덮어쓰기를 중단했습니다.");
    });
    return () => { active = false; };
  }, [planOwner]);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(API_KEY_STORAGE_KEY);
      if (saved) {
        setApiKey(saved);
        setRememberApiKey(true);
        setHasSavedApiKey(true);
      }
    } catch {
      /* 브라우저 저장소를 사용할 수 없으면 저장 기능만 비활성화한다. */
    }
  }, []);





  const classEngraving = character ? glavierClassEngraving(character) : null;
  const arkGridShorthand = character
    ? deriveGridShorthand(character.arkGrid.cores, classEngraving)
    : null;
  const rateKey = cooldownKey(classEngraving==="절정" ? arkGridShorthand : null);
  const reportBuild = classEngraving==="절제" ? "절제" : arkGridShorthand==="222" ? "222" :
    rateKey==="other" ? "기타" : rateKey;
  const currentCooldown = cooldownSetting(presetCooldowns,rateKey);
  const allCycleCooldown = !Object.keys(currentCooldown.skills).length;
  const allCycleCooldownRate = currentCooldown.base;
  const isClassSkillVisible = (skill: SkillProfile) =>
    !character?.partTwo && classEngraving === "절제" && skill.name === "연가비기";
  const styleSkills = character?.skills.filter((skill) =>
    !character.partTwo || supportsStyleSkill(skill.name, classEngraving),
  ) ?? [];
  const visibleSkills =
    styleSkills.filter(
      (skill) => visibleSkillIds.includes(skill.id) || isClassSkillVisible(skill),
    ) ?? [];
  // 사이클 선택지는 현재 스킬 영역에 실제로 노출된 스킬과 완전히 같은 목록을 쓴다.
  // 따라서 사용자가 특정 스킬을 추가하면 별도 목록 갱신 없이 즉시 사이클 선택지에도 나타난다.
  function fitsCycle(preset: CyclePreset) {
    const names = new Set(preset.entries.map(e => e.skillName));
    return spentPoints(styleSkills.filter(s => visibleSkillIds.includes(s.id) || names.has(s.name))) <= MAX_SKILL_POINTS;
  }
  const cycleSkills = visibleSkills;
  const buildId=character&&!shared ? JSON.stringify([character.server,character.name]) : "";
  function recordBuild(phase:"편집"|"저장",id:string,encoded:string){
    const build=JSON.parse(encoded);
    if(!id||!build)return;
    const origin=buildOrigin.current;
    if(origin?.id===id&&origin.day===koreanDay(Date.now()))build.sourceGrid=origin.grid;
    trackBuild(phase,id,build);
  }
  const buildText=JSON.stringify(character && buildId && !noUsage
    ? buildSummary(character,classEngraving,arkGridShorthand,gems,visibleSkills) : null);
  useEffect(()=>{
    if(!buildId || buildText==="null"){buildStart.current=null;return;}
    if(buildStart.current?.id!==buildId){
      buildStart.current={id:buildId,summary:buildText};
      return;
    }
    if(buildStart.current.summary===buildText)return;
    const timer=setTimeout(()=>{
      buildStart.current={id:buildId,summary:buildText};
      recordBuild("편집",buildId,buildText);
    },1500);
    return ()=>clearTimeout(timer);
  },[buildId,buildText]);
  const cycleSkillCards = cycle.reduce<SkillProfile[]>((skills, entry) => {
    const skill = visibleSkills.find(
      (candidate) => candidate.name === entry.skillName,
    );
    if (skill && !skills.some((item) => item.name === skill.name)) {
      skills.push(skill);
    }
    return skills;
  }, []);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(USER_CYCLE_PRESETS_KEY);
      if (!saved) return;
      const parsed: unknown = JSON.parse(saved);
      if (!Array.isArray(parsed)) return;
    const valid = parsed.filter(
        (preset: unknown): preset is UserCyclePreset => {
          if (typeof preset !== "object" || preset === null) return false;
          const candidate = preset as {
            id?: unknown;
            label?: unknown;
            entries?: unknown;
          };
          return (
            typeof candidate.id === "string" &&
            typeof candidate.label === "string" &&
            Array.isArray(candidate.entries) &&
            candidate.entries.every((entry: unknown) => {
              if (typeof entry !== "object" || entry === null) return false;
              const item = entry as Record<string, unknown>;
              return (
                typeof item.skillName === "string" &&
                typeof item.azureDragon === "boolean" &&
                typeof item.yeongaSimGong === "boolean"
              );
            })
          );
        },
      );
      const migrated = valid.map((preset) => ({
        ...preset,
        version: 2 as const,
        calculationEntries:
          preset.calculationEntries ??
          preset.entries.map((entry) => ({ ...entry, section: undefined })),
      }));
      setUserCyclePresets(migrated);
      localStorage.setItem(USER_CYCLE_PRESETS_KEY, JSON.stringify(migrated));
    } catch {
      /* 사용자 프리셋 복원 실패는 무시한다. */
    }
  }, []);
  useEffect(() => {
    const workspace = simulationWorkspaceRef.current;
    const panel = dopingElement;
    if (!workspace || !panel) {
      setDopingPanelLeft(null);
      return;
    }
    let animationFrame = 0;
    const updatePosition = () => {
      cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(() => {
        const workspaceRect = workspace.getBoundingClientRect();
        const tokens = getComputedStyle(document.documentElement);
        const leftGap = parseFloat(tokens.getPropertyValue("--ui-panel-gap-left"));
        const dopingWidth = parseFloat(getComputedStyle(panel).getPropertyValue("--condition-width"));
        const needsInline = window.innerWidth <= 700 || window.innerHeight < 850 ||
          workspaceRect.left < dopingWidth + leftGap;
        setDopingInline(needsInline);
        if (needsInline) return;
        // 본문 카드 외곽선과 도핑 패널 사이에 눈에 보이는 여백을 유지한다.
        const nextLeft = Math.max(
          0,
          workspaceRect.left - dopingWidth - leftGap,
        );
        setDopingPanelLeft(nextLeft);
      });
    };
    const observer = new ResizeObserver(updatePosition);
    observer.observe(workspace);
    observer.observe(panel);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    updatePosition();
    return () => {
      cancelAnimationFrame(animationFrame);
      observer.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [character,tracer,menu,dopingInline,dopingElement]);

  function switchCycleBuilderMode(nextMode: CycleBuilderMode) {
    if (nextMode === "sequence" && classEngraving === "절제") return;
    if (nextMode === cycleBuilderMode) return;
    manualCycleEditRef.current = true;
    setDraggedCycleIndex(null);
    setCycleBuilderMode(nextMode);
  }

  const hasBluntEdge = character?.partTwo ? false : character?.arkPassive.evolution.some(
    (effect) => effect.name === "뭉툭한 가시" && (effect.level ?? 0) > 0,
  ) ?? false;
  const hasManaFurnace = character?.partTwo ? false : character?.arkPassive.evolution.some(
    (effect) => effect.name === "마나 용광로" && (effect.level ?? 0) > 0,
  ) ?? false;
  const cyclePresets = createCyclePresets(
    classEngraving,
    arkGridShorthand,
    hasBluntEdge,
    hasManaFurnace,
    visibleSkills,
  ).map(preset=>character?.partTwo ? {
    ...preset,label:preset.label.replace(/\s*\((마용|뭉가)\)/g,""),
  }:preset);
  const automaticCyclePreset =
    classEngraving === "절제"
      ? cyclePresets.find((preset) => preset.id === `jeolje-${arkGridShorthand}-count`) ?? cyclePresets[0] ?? null
      : classEngraving === "절정"
        ? cyclePresets.find(
            (preset) =>
              (arkGridShorthand === "222" && preset.id === "jeoljeong-222") ||
              (arkGridShorthand === "333" && preset.id === (character?.partTwo ? "jeoljeong-blunt" : "jeoljeong-mana") && (character?.partTwo || hasManaFurnace)) ||
              (hasBluntEdge && preset.id === "jeoljeong-blunt") ||
              (!hasBluntEdge && ["113", "111", "122"].includes(arkGridShorthand ?? "") && preset.id === "jeoljeong-blunt"),
          ) ?? (character?.simulatedStyle === "절정" ? cyclePresets.find(preset => preset.id === "jeoljeong-blunt") : null)
        : null;
  const availableCyclePresets: CyclePreset[] = [
    ...cyclePresets,
    ...userCyclePresets,
  ];
  const automaticCycleKey = character
    ? [
        character.name,
        classEngraving ?? "",
        arkGridShorthand ?? "",
        hasManaFurnace ? "mana" : "no-mana",
        hasBluntEdge ? "blunt" : "no-blunt",
        automaticCyclePreset?.id ?? "",
      ].join("|")
    : null;
  const selectedCyclePreset = availableCyclePresets.find(
    (preset) => preset.id === cyclePresetId,
  );
  /**
   * 단일 계산 모델: UI 상태를 한 번의 내부 스냅샷으로 고정하고, 디버그와 스킬 UI는
   * 여기서 산출한 결과만 읽는다. API 원본은 applyProfile 단계의 초기값 생성에만 쓰인다.
   */
  const buildSimulationForSnapshot = (
    simulationSnapshot: NonNullable<typeof sharedCombatSnapshot>,
    includeBracelet = true,
    simulationSkills = visibleSkills,
  ) => {
    if (!character || simulationSnapshot.partTwo?.attack === null) return null;
    const evolutionRank =
      simulationSnapshot.partTwo ? null : character.arkPassive.points.find((point) => point.name === "진화")
        ?.rank ?? null;
    const evolutionLevel = (name: string) => simulationSnapshot.partTwo ? 0 :
      character.arkPassive.evolution.find((effect) => effect.name === name)
        ?.level ?? 0;
    const braceletCooldownIncrease = includeBracelet && !simulationSnapshot.partTwo
      ? braceletCooldownIncreaseRate(
          character.equipment.find((item) => item.slot === "팔찌"),
        )
      : 0;
    const skills = Object.fromEntries(
      simulationSkills.flatMap((skill) => {
        if (!GLAVIER_SKILL_BY_NAME[skill.name]) return [];
        const effectiveSkillLevel = FIXED_LEVEL_ONE_SKILLS.has(skill.name)
          ? 1
          : Math.max(1,skill.level);
        const v11 = simulationSnapshot.partTwo;
        const selectedTripodNames = v11 && hyperTripods[skill.name] ? skill.tripods.slice(0,1).map(t=>t.name) : activeTripodNamesForSkill({
          ...skill,
          level: effectiveSkillLevel,
        });
        const skillGems = gems.filter((gem) => gem.skill === skill.name);
        const resolveCast = (cast?:Cast) => calculateSingleSkillDamage({
          partTwo:v11 ? {...v11.combatRules,moveSpeed:simulationSnapshot.moveSpeedPercent} : undefined,
          cast,
          base: {
            primaryStat: 6,
            weaponAttack: simulationSnapshot.finalAttackPower ** 2,
            criticalRate: simulationSnapshot.criticalRate,
          },
          effects: [
            {
              id: "enlightenment-incoming-damage",
              label: "연가 표식",
              bucket: "incomingDamage",
              value: simulationSnapshot.incomingDamageMultiplier - 1,
              source: { system: "arkPassive" },
            },
            {
              id: "bracelet-defense-reduction",
              label: "팔찌 방어력 감소",
              bucket: "defenseReduction",
              value: simulationSnapshot.defenseReductionRate,
              source: { system: "bracelet" },
            },
          ],
          target: { defense: simulationSnapshot.targetDefense },
          snapshot: {
            finalAttackPower: simulationSnapshot.finalAttackPower,
            criticalDamageMultiplier:
              simulationSnapshot.criticalDamageMultiplier,
            criticalOutgoingMultiplier:
              simulationSnapshot.criticalOutgoingMultiplier,
            additionalDamageMultiplier:
              1 + simulationSnapshot.additionalDamageSnapshot.total / 100,
            specificTypeDamageMultiplier:
              1 + simulationSnapshot.specificTypeDamageSnapshot.total / 100,
            cardAttributeDamageMultiplier:
              simulationSnapshot.cardAttributeDamageSnapshot.totalMultiplier,
            commonEnemyDamageMultiplier:
              simulationSnapshot.enemyDamageSnapshot.totalMultiplier,
            backAttackSkillDamageMultiplier:
              simulationSnapshot.backAttackDamageSnapshot.skillMultiplier,
            backAttackSuccessDamageMultiplier:
              simulationSnapshot.backAttackDamageSnapshot.successMultiplier,
            backAttackCriticalRateBonus:
              simulationSnapshot.partTwo?.skillModifiers.backAttackCriticalRateBonus,
            focusSkillDamageMultiplier:
              simulationSnapshot.focusSkillDamageMultiplier,
            flurrySkillDamageMultiplier:
              simulationSnapshot.flurrySkillDamageMultiplier,
            manaSkillDamageMultiplier:
              simulationSnapshot.conditionalSkillDamageSnapshot.manaSkill
                .totalMultiplier,
            holdingCastingSkillDamageMultiplier:
              simulationSnapshot.conditionalSkillDamageSnapshot
                .holdingCastingSkill.totalMultiplier,
            superChargeSkillDamageMultiplier:
              simulationSnapshot.conditionalSkillDamageSnapshot
                .superChargeSkill.totalMultiplier,
            arkGridOrderSkillEffects:
              simulationSnapshot.arkGridOrderSkillEffects,
          },
          evolutionContext: simulationSnapshot.partTwo ? undefined : {
            evolution: character.arkPassive.evolution,
            enlightenment: character.arkPassive.enlightenment,
            evolutionRank,
            attackSpeedPercent: simulationSnapshot.attackSpeedPercent,
            moveSpeedPercent: simulationSnapshot.moveSpeedPercent,
            supportRageBuff,
          },
          leapEffects: v11 ? undefined : character.arkPassive.leap,
          skill: {
            name: skill.name,
            level: effectiveSkillLevel,
            selectedTripodNames,
            gems: simulationSnapshot.partTwo ? [] : skillGems,
            damageGemPercent: simulationSnapshot.partTwo?.skillGems[skill.name]?.damage,
          },
        });
        const calculation = resolveCast();
        const baseCooldown = resolveGlavierSkillCooldown({
          partTwo:!!v11,
          skillName: skill.name,
          selectedTripodNames,
        });
        const catalogSkill = getGlavierSkill(skill.name);
        const manaCooldownReduction = catalogSkill?.tags.mana
          ? (evolutionLevel("끝없는 마나") +
              evolutionLevel("무한한 마력")) *
            0.07
          : 0;
        const awakeningCooldownReduction = v11 ? 0 :
          skill.name === "맹룡난무" || skill.name === "적룡필살"
            ? (character.arkPassive.leap.find(
                (effect) => effect.name === "잠재력 해방",
              )?.level ?? 0) * 0.02
            : 0;
        const cooldown = baseCooldown
          ? {
              ...baseCooldown,
              cooldownSeconds: Math.max(0, applyCooldownReductionRates(
                baseCooldown.cooldownSeconds +
                  calculation.arkGridOrder.cooldownFlatSeconds,
                [
                  simulationSnapshot.partTwo
                    ? (simulationSnapshot.partTwo.skillGems[skill.name]?.cooldown ?? 0) / 100
                    : cooldownGemReductionRate(skillGems),
                  simulationSnapshot.partTwo
                    ? simulationSnapshot.partTwo.cooldown / 100
                    : simulationSnapshot.combatAttributes["신속"].internalTotal *
                    0.000215,
                  (v11?.manaCoreCooldown ?? 0) / 100,
                  manaCooldownReduction,
                  evolutionLevel("최적화 훈련") * 0.04,
                  evolutionLevel("타이밍 지배") * 0.05,
                  awakeningCooldownReduction,
                  -braceletCooldownIncrease,
                ],
              ) - baseCooldown.onHitReductionSeconds),
            }
          : baseCooldown;
        return [
          [
            skill.id,
            {
              calculation, resolveCast, selectedTripodNames,
              cooldown,
            },
          ],
        ];
      }),
    ) as Record<
      string,
      {
        calculation: SingleSkillCalculationResult;
        resolveCast:(cast?:Cast)=>SingleSkillCalculationResult;
        selectedTripodNames:string[];
        cooldown: ReturnType<typeof resolveGlavierSkillCooldown>;
      }
    >;
    return { snapshot: simulationSnapshot, skills };
  };
  const blendFlashOrbSimulation = (
    baseSimulation: ReturnType<typeof buildSimulationForSnapshot>,
    flashOrbSimulation: ReturnType<typeof buildSimulationForSnapshot>,
    uptimeRate: number,
  ) => {
    if (!baseSimulation || !flashOrbSimulation || uptimeRate <= 0) {
      return baseSimulation;
    }
    const baseRate = 1 - uptimeRate;
    return {
      ...baseSimulation,
      skills: Object.fromEntries(
        Object.entries(baseSimulation.skills).map(([skillId, baseSkill]) => {
          const flashOrbSkill = flashOrbSimulation.skills[skillId];
          if (!flashOrbSkill) return [skillId, baseSkill];
          const scenarios = baseSkill.calculation.scenarios.map(
            (baseScenario) => {
              const flashOrbScenario = flashOrbSkill.calculation.scenarios.find(
                (scenario) =>
                  scenario.conditions.azureDragonBuff ===
                    baseScenario.conditions.azureDragonBuff &&
                  scenario.conditions.backAttack ===
                    baseScenario.conditions.backAttack &&
                  scenario.conditions.yeongaSimGong ===
                    baseScenario.conditions.yeongaSimGong,
              );
              if (!flashOrbScenario) return baseScenario;
              // 치명·비치명 각각의 피해는 해당 결과가 발생하는 비중으로 섞는다.
              const baseCriticalWeight = baseScenario.criticalRate * baseRate;
              const orbCriticalWeight = flashOrbScenario.criticalRate * uptimeRate;
              const criticalRate = baseCriticalWeight + orbCriticalWeight;
              const baseNormalWeight = (1 - baseScenario.criticalRate) * baseRate;
              const orbNormalWeight = (1 - flashOrbScenario.criticalRate) * uptimeRate;
              const normalWeight = baseNormalWeight + orbNormalWeight;
              const baseCriticalDamage = baseScenario.expectedCriticalDamage ?? baseScenario.maximumDamage;
              const orbCriticalDamage = flashOrbScenario.expectedCriticalDamage ?? flashOrbScenario.maximumDamage;
              return {
                ...baseScenario,
                criticalRate,
                nonCriticalDamage: normalWeight > 0
                  ? (baseScenario.nonCriticalDamage * baseNormalWeight +
                      flashOrbScenario.nonCriticalDamage * orbNormalWeight) / normalWeight
                  : baseScenario.nonCriticalDamage,
                expectedCriticalDamage: criticalRate > 0
                  ? (baseCriticalDamage * baseCriticalWeight + orbCriticalDamage * orbCriticalWeight) / criticalRate
                  : baseCriticalDamage,
                maximumDamage: flashOrbScenario.maximumDamage,
                averageDamage:
                  baseScenario.averageDamage * baseRate +
                  flashOrbScenario.averageDamage * uptimeRate,
              };
            },
          );
          const defaultScenario = scenarios.find(
            (scenario) =>
              !scenario.conditions.azureDragonBuff &&
              !scenario.conditions.backAttack &&
              !scenario.conditions.yeongaSimGong,
          );
          return [
            skillId,
            {
              ...baseSkill,
              calculation: {
                ...baseSkill.calculation,
                scenarios,
                expectedDamage:
                  defaultScenario?.averageDamage ??
                  baseSkill.calculation.expectedDamage,
              },
            },
          ];
        }),
      ) as typeof baseSimulation.skills,
    };
  };
  const baseUnifiedSimulation = useMemo(
    () =>
      character && sharedCombatSnapshot
        ? buildSimulationForSnapshot(sharedCombatSnapshot)
        : null,
    [character, gems, sharedCombatSnapshot, supportRageBuff, visibleSkills],
  );
  const flashOrbSimulation = useMemo(
    () =>
      flashOrbCombatSnapshot
        ? buildSimulationForSnapshot(flashOrbCombatSnapshot)
        : null,
    [character, gems, flashOrbCombatSnapshot, supportRageBuff, visibleSkills],
  );
  const unifiedSimulation = useMemo(
    () =>
      blendFlashOrbSimulation(
        baseUnifiedSimulation,
        flashOrbSimulation,
        flashOrbUptimeRate,
      ),
    [baseUnifiedSimulation, flashOrbSimulation, flashOrbUptimeRate],
  );
  const baseBraceletFreeSimulation = useMemo(
    () =>
      braceletFreeSnapshot
        ? buildSimulationForSnapshot(braceletFreeSnapshot, false)
        : null,
    [character, gems, braceletFreeSnapshot, supportRageBuff, visibleSkills],
  );
  const braceletFreeFlashOrbSimulation = useMemo(
    () =>
      braceletFreeFlashOrbSnapshot
        ? buildSimulationForSnapshot(braceletFreeFlashOrbSnapshot, false)
        : null,
    [
      character,
      gems,
      braceletFreeFlashOrbSnapshot,
      supportRageBuff,
      visibleSkills,
    ],
  );
  const braceletFreeSimulation = useMemo(
    () =>
      blendFlashOrbSimulation(
        baseBraceletFreeSimulation,
        braceletFreeFlashOrbSimulation,
        flashOrbUptimeRate,
      ),
    [
      baseBraceletFreeSimulation,
      braceletFreeFlashOrbSimulation,
      flashOrbUptimeRate,
    ],
  );
  useEffect(() => {
    if (!character || !unifiedSimulation) return;
    if (restoreSavedCycleRef.current) {
      restoreSavedCycleRef.current = false;
      automaticCycleKeyRef.current = automaticCycleKey;
      return;
    }
    const preset = automaticCyclePreset;
    if (automaticCycleKeyRef.current === automaticCycleKey) {
      return;
    } else {
      manualCycleEditRef.current = false;
    }
    automaticCycleKeyRef.current = automaticCycleKey;
    if (!preset || !fitsCycle(preset)) {
      if (preset) setMessage("사이클 적용 시 스킬 포인트가 483P를 초과합니다.");
      setCyclePresetId("");
      setSequenceCycle([]);
      setCountCycle([]);
      setSequenceCycleBackup(null);
      setCountModeBaselineSignature(null);
      return;
    }
    const available = new Map(
      styleSkills.map((skill) => [skill.name, skill.id]),
    );
    setVisibleSkillIds((current) => [
      ...current,
      ...preset.entries
        .map((entry) => available.get(entry.skillName))
        .filter(
          (skillId): skillId is string =>
            skillId !== undefined && !current.includes(skillId),
        ),
    ]);
    setCyclePresetId(preset.id);

    const sequenceEntries = preset.entries
      .filter((entry) => available.has(entry.skillName))
      .map((entry) => ({
        ...entry,
        section: normalizeCycleSection(entry),
        id: entry.id ?? crypto.randomUUID(),
        useCount: 1,
      }));
    const countEntries = (preset.calculationEntries ?? preset.entries)
      .filter((entry) => available.has(entry.skillName))
      .map((entry) => ({
        ...entry,
        section: undefined,
        id: entry.id ?? crypto.randomUUID(),
        useCount: entry.useCount ?? 1,
      }));
    setSequenceCycle(sequenceEntries);
    setCountCycle(groupCycleEntriesByUsage(countEntries));
    setCycleBuilderMode(preset.builderMode === "count" ? "count" : "sequence");
    setSequenceCycleBackup(null);
    setCountModeBaselineSignature(null);
    setCycleDurationMode(preset.id==="jeoljeong-222" && custom222 ? "manual" : "guideline");
  }, [
    automaticCycleKey,
    character,
  ]);
  const isJeoljeong222 = cycleBuilderMode === "sequence" && classEngraving === "절정" &&
    usesFlurryPair(cyclePresetId, arkGridShorthand, cycle.some(entry => entry.section === "repeat-flurry-2"));
  const selected222 = isJeoljeong222 ? cycleDurationMode==="manual" : custom222;
  const target222 = selected222 ? Number(manualCycleCpm) : 8.5;
  type CycleSimulation = typeof unifiedSimulation;
  const buildSequence = (
    unifiedSimulation: CycleSimulation,
    preset?: { entries: CycleEntry[]; id: string },
    targetCpm = target222,
  ) => {
    // A comparison can preview a pinnacle rotation while the editor is on 절제.
    if (!unifiedSimulation || (!preset && (cycleBuilderMode !== "sequence" || classEngraving !== "절정"))) return null;
    const sequence = preset?.entries ?? cycle;
    const encounter = sequence.filter((entry) => entry.section === "encounter");
    if (preset ? preset.id === "jeoljeong-222" : isJeoljeong222) {
      const flurryOne = sequence.filter((entry) => entry.section === "repeat-flurry");
      const flurryTwo = sequence.filter((entry) => entry.section === "repeat-flurry-2");
      const focus = sequence.filter((entry) => entry.section === "repeat-focus");
      const cooldownOf = (skillName: string) => Object.values(unifiedSimulation.skills).find((entry) => entry.calculation.skill.name === skillName)?.cooldown?.cooldownSeconds ?? 0;
      const finisherCooldown = cooldownOf("적룡필살");
      const cycleCount = cpmRounds(targetCpm, finisherCooldown, fractionalCasts);
      if (!cycleCount || encounter.length === 0 || flurryOne.length === 0 || flurryTwo.length === 0 || focus.length === 0) return null;
      const repeatCount = Math.max(0, cycleCount - 1);
      const flurryTwoCount = Math.ceil(repeatCount / 2);
      const flurryOneCount = Math.max(0, repeatCount - flurryTwoCount);
      const repeatEntries = [
        ...flurryTwo.map((entry) => ({ ...entry, id: `${entry.id}-repeat-flurry-2`, useCount: flurryTwoCount })),
        ...flurryOne.map((entry) => ({ ...entry, id: `${entry.id}-repeat-flurry-1`, useCount: flurryOneCount })),
        ...focus.map((entry) => ({
          ...entry,
          id: `${entry.id}-repeat-focus-even`,
          useCount: flurryTwoCount,
          azureDragon: false,
        })),
        ...focus.map((entry) => ({
          ...entry,
          id: `${entry.id}-repeat-focus-odd`,
          useCount: flurryOneCount,
        })),
      ];
      return {
        entries: [...encounter, ...(character?.partTwo
          ? Array.from({length:Math.min(1000,Math.ceil(repeatCount))},(_,i)=>
              [...(i%2 ? flurryOne : flurryTwo), ...focus.map(entry=>({...entry,azureDragon:i%2 ? entry.azureDragon : false}))]
              .map(entry=>({...entry,useCount:Math.min(1,repeatCount-i)}))).flat()
          : repeatEntries)],
        seconds: finisherCooldown,
        cpm: targetCpm,
        cycleCount,
      };
    }
    const repeat = sequence.filter((entry) => entry.section === "repeat-flurry" || entry.section === "repeat-focus");
    const repeatFlurry = sequence.filter((entry) => entry.section === "repeat-flurry");
    const regularRepeat = repeat.filter((entry) => entry.skillName !== "적룡필살");
    const cooldownOf = (skillName: string) => Object.values(unifiedSimulation.skills).find((entry) => entry.calculation.skill.name === skillName)?.cooldown?.cooldownSeconds ?? 0;
    const longest = regularRepeat.reduce((best, entry) => Math.max(best, cooldownOf(entry.skillName)), 0);
    const redDragonCooldown = cooldownOf("적룡포");
    const baseSeconds = longest > 0 ? longest : redDragonCooldown;
    if (!baseSeconds) return null;
    const finisherCooldown = cooldownOf("적룡필살");
    const standard = standardFocusCycle(preset?.id ?? cyclePresetId, encounter, repeat, cooldownOf);
    const cycleCount = standard ? 3 : Math.max(1, Math.ceil(finisherCooldown / baseSeconds));
    const repeatCount = standard?.repeats ?? (encounter.length > 0 ? Math.max(0, cycleCount - 1) : cycleCount);
    const encounterFlurryCount = encounter.filter((entry) =>
      repeatFlurry.some((flurryEntry) => flurryEntry.skillName === entry.skillName),
    ).length;
    const needsTrailingFlurry =
      encounter.length > 0 && encounterFlurryCount < repeatFlurry.length;
    const trailingFlurry = needsTrailingFlurry
      ? repeatFlurry.map((entry, index) => ({
          ...entry,
          id: `${entry.id}-trailing-flurry-${index}`,
        }))
      : [];
    return {
      entries: [
        ...encounter,
        ...(character?.partTwo ? Array.from({length:repeatCount},()=>repeat).flat() : repeat.flatMap((entry) =>
          Array.from({ length: repeatCount }, (_, index) => ({
            ...entry,
            id: `${entry.id}-repeat-${index}`,
          })),
        )),
        ...trailingFlurry,
      ],
      standard,
      seconds: standard?.seconds ?? baseSeconds * cycleCount,
      cpm: (60 * cycleCount) / (standard?.seconds ?? baseSeconds * cycleCount),
      cycleCount,
    };
  };
  const sequenceDpsCycle = buildSequence(unifiedSimulation);
  const dpsCycleEntries = cycleBuilderMode === "count" ? countCycle : sequenceDpsCycle?.entries ?? [];
  const calculateGuidelineCycleSeconds = (
    simulation: typeof unifiedSimulation,
  ) => {
    if (cycleBuilderMode === "sequence") return sequenceDpsCycle?.seconds ?? null;
    if (!simulation) return null;
    if (classEngraving === "절제") return selectedCyclePreset?.guidanceSeconds ?? 123;
    if (!selectedCyclePreset) return null;
    if (
      selectedCyclePreset.guidanceSeconds !== undefined &&
      !selectedCyclePreset.id.startsWith("user-cycle-")
    ) {
      return selectedCyclePreset.guidanceSeconds;
    }
    const targetSkillName =
      selectedCyclePreset.id === "jeoljeong-222" ? "적룡필살" : "적룡포";
    const targetCooldown = Object.values(simulation.skills).find(
      (entry) => entry.calculation.skill.name === targetSkillName,
    )?.cooldown?.cooldownSeconds;
    if (targetCooldown === undefined || !Number.isFinite(targetCooldown)) return null;
    if (classEngraving === "절정" && cycleBuilderMode === "count") {
      const targetUseCount = cycle.reduce(
        (total, entry) =>
          entry.skillName === targetSkillName
            ? total + Math.max(0, Math.floor(Number(entry.useCount) || 0))
            : total,
        0,
      );
      return targetUseCount > 0 ? targetCooldown * targetUseCount : null;
    }
    return selectedCyclePreset.id === "jeoljeong-222"
      ? targetCooldown
      : targetCooldown * 3;
  };
  const guidelineCycleCpm = isJeoljeong222 ? 8.5 : null;
  const calculatedGuidelineCycleSeconds = calculateGuidelineCycleSeconds(unifiedSimulation);
  const guidelineCycleSeconds = isJeoljeong222
    ? sequenceDpsCycle?.seconds ?? null
    : calculatedGuidelineCycleSeconds;

  const cycleSecondsForSimulation = (
    simulation: typeof unifiedSimulation,
  ) => {
    if (!simulation) return null;
    if (isJeoljeong222) {
      return Object.values(simulation.skills).find(
        (entry) => entry.calculation.skill.name === "적룡필살",
      )?.cooldown?.cooldownSeconds ?? null;
    }
    return cycleDurationMode === "guideline"
      ? calculateGuidelineCycleSeconds(simulation)
      : Number(manualCycleSeconds);
  };
  const braceletFreeCycleSeconds = cycleSecondsForSimulation(
    braceletFreeSimulation,
  );
  const selectedCycleSeconds =
    isJeoljeong222
      ? sequenceDpsCycle?.seconds ?? 0
      : cycleDurationMode === "manual"
      ? Number(manualCycleSeconds)
      : cycleBuilderMode === "sequence"
        ? sequenceDpsCycle?.seconds ?? 0
        : guidelineCycleSeconds;
  const cycleSeconds =
    typeof selectedCycleSeconds === "number" &&
    Number.isFinite(selectedCycleSeconds)
      ? selectedCycleSeconds
      : 0;
  const castLog: Array<Cast & {time:number;name:string;damage:number}> = [];
  const cycleRatioFor = (skillName: string, key: "backAttackRate" | "cooldownRate", cpm = isJeoljeong222) => {
    if (key === "cooldownRate") return cpm ? 100 : cooldownValue(currentCooldown,skillName);
    const global = Number(allCycleBackAttackRate);
    return allCycleBackAttack ? global : cycleRate(cycleSkillRatioSettings[skillName]?.backAttackRate,global);
  };
  const calculateCycleDamageRows = (
    simulation: typeof unifiedSimulation,
    entries = dpsCycleEntries,
    seconds = cycleSeconds,
    presetSkills?: SkillProfile[],
    presetCpm: boolean | "count" = false,
    cache = new Map<string, SingleSkillCalculationResult>(),
    utilization: CooldownSetting = currentCooldown,
    exposure?: ExposureMap,
    consultBackRate?: number,
  ) => {
    const mode = presetSkills ? (presetCpm === "count" ? "count" : "sequence") : cycleBuilderMode;
    const cpm = presetSkills ? presetCpm === true : isJeoljeong222;
    if (!simulation || entries.length === 0) return [];
    const rows = new Map<
      string,
      { skillName: string; count: number; totalDamage: number;
        azureCount?: number; yeongaCount?: number; backRate?: number }
    >();
    const applyDamage: Array<() => void> = [];
    const part = simulation.snapshot.partTwo;
    const countFate = mode === "count" && !!part &&
      (!!part.combatRules.fateWindow || part.combatRules.red >= 14 ||
        Object.values(simulation.skills).some(skill => skill.selectedTripodNames.includes("약점 공략")));
    const next = part && (mode === "sequence" || countFate)
      ? createRotation(part.combatRules, countFate) : null;
    // Count rows have no chronology. Interleave evenly; ties follow editor order.
    const schedule = countFate ? entries.flatMap(entry => {
      const uses = Math.floor(Number(entry.useCount) || 0);
      const samples = Math.min(1000, uses);
      return Array.from({length: samples}, (_, index) => ({
        entry, time: seconds * index / samples, count: uses / samples,
      }));
    }).sort((a,b) => a.time - b.time) : entries.map(entry => ({entry, time: null, count: null}));
    const totals = new Map<string, number>();
    const seen = new Map<string, number>();
    const unitsOf = (entry: CycleEntry, count: number | null) => count ?? (
      mode === "count" ? Math.max(0, Math.floor(Number(entry.useCount) || 0))
      : cpm ? Math.max(0, Number(entry.useCount) || 0) : 1);
    const automaticX = new Map<string,number>();
    const preview = next && part ? createRotation(part.combatRules,countFate) : null;
    for (const {entry, count} of schedule) {
      const units = unitsOf(entry,count);
      if (!units) continue;
      const name = entry.skillName;
      totals.set(name, (totals.get(name) ?? 0) + units);
      // Stance and gauge alone determine the unedited X count.
      const on = preview?.(name,entry.yeongaSimGong,[],0,0).active ?? entry.yeongaSimGong;
      if (on) automaticX.set(name,(automaticX.get(name) ?? 0) + units);
    }
    // The editor contains no timestamps. Spread actions over the selected
    // window by relative cast duration; report cooldown conflicts separately.
    const duration = (name:string) => 1/(1+(part?.skillGems[name]?.castSpeed??0)/100);
    const weight = schedule.reduce((sum,{entry,count})=>sum+duration(entry.skillName)*unitsOf(entry,count),0);
    let elapsed=0;
    schedule.forEach(({entry, time: scheduled, count}) => {
      const skill = (presetSkills ?? visibleSkills).find(
        (candidate) => candidate.name === entry.skillName,
      );
      if (!skill) return;
      const simulationSkill = simulation.skills[skill.id];
      if (!simulationSkill) return;
      const backAttackRate = consultBackRate ?? cycleRatioFor(skill.name, "backAttackRate");
      const cooldownRate = cpm ? 100 : cooldownValue(utilization,skill.name);
      const time = scheduled ?? elapsed;
      const total = totals.get(skill.name) ?? 0;
      const target = resolveBuffOverride(cycleSkillRatioSettings[skill.name]?.yeongaCount,
        automaticX.get(skill.name) ?? 0,total);
      const index = seen.get(skill.name) ?? 0;
      const units = unitsOf(entry,count);
      if (!(units > 0)) return;
      seen.set(skill.name, index + units);
      const requestX = cycleYeongaRequest(entry.yeongaSimGong, target, index, units, total);
      const cast = next?.(skill.name,requestX,simulationSkill.selectedTripodNames,time,simulationSkill.cooldown?.cooldownSeconds??0);
      const key = cast && [skill.name, cast.fate, cast.windowMultiplier, cast.weakness].join("/");
      let calculation = simulationSkill.calculation;
      if (cast && key) {
        calculation = cache.get(key) ?? simulationSkill.resolveCast(cast);
        cache.set(key, calculation);
      }
      const azure = entry.azureDragon;
      const yeonga = !!part?.combatRules.yeonga && part.combatRules.gauge &&
        (cast?.active ?? entry.yeongaSimGong);
      const scenarioFor = (backAttack: boolean, a = azure, y = part ? yeonga : entry.yeongaSimGong) =>
        calculation.scenarios.find(({ conditions: c }) =>
          c.azureDragonBuff === a && c.yeongaSimGong === y && c.backAttack === backAttack);
      const nonBackAttackScenario = scenarioFor(false);
      if (!nonBackAttackScenario) return;
      const damage = (a: boolean, y: boolean) => {
        const front = scenarioFor(false, a, y)?.averageDamage ?? 0;
        const back = scenarioFor(true, a, y)?.averageDamage ?? front;
        return front * (1 - backAttackRate / 100) + back * backAttackRate / 100;
      };
      const current = rows.get(skill.name) ?? {
        skillName: skill.name,
        count: 0,
        totalDamage: 0,
      };
      const useCount = units;
      elapsed += duration(skill.name) * useCount * seconds / weight;
      current.count += useCount;
      if (part) {
        current.azureCount = (current.azureCount ?? 0) +
          (nonBackAttackScenario.conditions.azureDragonBuff ? useCount : 0);
        current.yeongaCount = (current.yeongaCount ?? 0) +
          (nonBackAttackScenario.yeongaSimGongMultiplier > 1 ? useCount : 0);
        if (calculation.skill.tags.backAttack)
          current.backRate = current.count > 0
            ? ((current.backRate ?? 0) * (current.count - useCount) +
              (nonBackAttackScenario.backAttackDamageMultiplier > 1 ? 100 : backAttackRate) * useCount) / current.count
            : backAttackRate;
      }
      applyDamage.push(() => {
        const override = part && cycleSkillRatioSettings[skill.name];
        const azureAuto = current.azureCount ?? 0;
        const a = buffWeight(azure, azureAuto, current.count,
          resolveBuffOverride(override?.azureCount, azureAuto, current.count));
        const y = part ? (part.combatRules.yeonga && part.combatRules.gauge
          ? buffWeight(yeonga, current.yeongaCount ?? 0, current.count, target)
          : 0) : Number(entry.yeongaSimGong);
        let expected = 0, backGain = 0, blueGain = 0, forced = 0, freeBack = 0;
        for (const blue of [false, true]) for (const x of [false, true]) {
          const probability = (blue ? a : 1 - a) * (x ? y : 1 - y);
          if (!probability) continue;
          const value = damage(blue, x);
          expected += probability * value;
          if (exposure) {
            const front = scenarioFor(false,blue,x);
            const back = scenarioFor(true,blue,x);
            if ((front?.backAttackDamageMultiplier??1)>1) forced += probability;
            else if (front && back) {
              freeBack += probability * back.averageDamage;
              backGain += probability * (back.averageDamage - front.averageDamage);
            }
            if (blue) blueGain += probability * (value - damage(false,x));
          }
        }
        const uses = (cooldownRate / 100) * useCount;
        current.totalDamage += expected * uses;
        if (exposure) addExposure(exposure,skill.name,backAttackRate,uses,expected*uses,
          backGain*uses,blueGain*uses,a*uses,forced*uses,freeBack*uses);
        if (cast && !countFate && simulation === unifiedSimulation)
          castLog.push({ ...cast, time, name: skill.name, damage: expected });
      });
      rows.set(skill.name, current);
    });
    applyDamage.forEach(apply => apply());
    if (part?.combatRules.yeonga && part.combatRules.gauge) {
      for (const row of rows.values()) row.yeongaCount = automaticX.get(row.skillName) ?? 0;
    }
    if (part?.burnDps && [...rows.values()].some(row => row.totalDamage > 0)) {
      const burn = measuredBurnRow(part.burnDps, seconds);
      if (burn) rows.set(burn.skillName, burn);
    }
    return [...rows.values()].map((row) => ({
      ...row,
      averageDamage: row.count > 0 ? row.totalDamage / row.count : 0,
    }));
  };
  const cycleDamageRows = calculateCycleDamageRows(unifiedSimulation);
  const actualDragonCpm = isJeoljeong222 && cycleSeconds>0
    ? +(((cycleDamageRows.find(row=>row.skillName==="적룡포")?.count ?? 0)*60)/cycleSeconds).toFixed(2)
    : undefined;
  const braceletFreeCycleDamageRows =
    calculateCycleDamageRows(braceletFreeSimulation);
  const expectedDps =
    cycleSeconds > 0 && cycleDamageRows.length > 0
      ? cycleDamageRows.reduce((total, row) => total + row.totalDamage, 0) /
        cycleSeconds
      : null;
  function applyRaidSpeed(snapshot: ReturnType<typeof buildUnifiedCombatSnapshot>, candidate: CharacterProfile, raid?: RaidSpeedPolicy) {
    let raidNote = "";
    if (raid && snapshot.partTwo) {
      const {bonus,note} = raidSpeedBonus(raid, snapshot.partTwo.supportBoth,
        attackMoveSpeedSynergyEnabled ? Math.max(0,Number(attackMoveSpeedSynergyValue)) : 0,
        snapshot.partTwo.selectedBanquet);
      const attack = candidate.partTwo?.attackSpeed == null;
      const move = candidate.partTwo?.moveSpeed == null;
      if (attack) snapshot.attackSpeedPercent += bonus;
      if (move) snapshot.moveSpeedPercent += bonus;
      if (bonus && (attack || move)) raidNote = "레이드 가정 · "+note+" ("+
        (attack && move ? "공이속" : attack ? "공속" : "이속")+"만 +"+bonus+"%p 반영)";
    }
    return raidNote;
  }
  function scoreControlPreset(candidate: CharacterProfile, inventory: GemProfile[], roster: SkillProfile[]) {
    const grid = candidate.arkGrid.shorthand;
    const preset = createCyclePresets("절제",grid,false,false).find(p => p.id === `jeolje-${grid}-count`);
    if (!preset?.guidanceSeconds) return null;
    const snapshot = buildUnifiedCombatSnapshot(
      candidate, avatarGrades, stoneEffects, inventory, supportRageBuff,
      criticalRateSynergyEnabled, criticalRateSynergyValue, 0,
      attackMoveSpeedSynergyEnabled, attackMoveSpeedSynergyValue,
    );
    const simulation = buildSimulationForSnapshot(snapshot, true, roster);
    if (!simulation) return null;
    const entries = preset.entries.map((e,i) => ({ ...e, id: String(i), useCount: e.useCount ?? 1 }));
    const rows = calculateCycleDamageRows(simulation,entries,preset.guidanceSeconds,roster,"count",
      new Map(),cooldownSetting(presetCooldowns,"other"));
    return rows.length ? rows.reduce((sum,row)=>sum+row.totalDamage,0)/preset.guidanceSeconds : null;
  }
  function scorePinnaclePreset(candidate: CharacterProfile, inventory: GemProfile[], roster?: SkillProfile[], raid?: RaidSpeedPolicy) {
    const is222 = !!roster && candidate.arkGrid.shorthand === "222";
    const presets = createCyclePresets("절정",candidate.arkGrid.shorthand,false,false,roster);
    const preset = is222 ? presets[0] : presets.find(x => x.id === "jeoljeong-blunt");
    if (!preset) return null;
    const names = new Set(preset.entries.map(e => e.skillName));
    const active = candidate.skills.filter(s => names.has(s.name));
    if (active.length !== names.size) return null;
    const snapshot = buildUnifiedCombatSnapshot(
      candidate, avatarGrades, stoneEffects, inventory, supportRageBuff,
      criticalRateSynergyEnabled, criticalRateSynergyValue, 0,
      !!roster && attackMoveSpeedSynergyEnabled, roster ? attackMoveSpeedSynergyValue : "",
    );
    if (roster && raid) applyRaidSpeed(snapshot,candidate,raid);
    // Preset ranking standardizes external speed to 14%, including an existing banquet.
    if (!roster) {
      const meal = snapshot.partTwo?.selectedBanquet;
      const external = 14 - (meal === 5 ? 6 : meal === 4 ? 5 : 0);
      if (candidate.partTwo?.moveSpeed == null) snapshot.moveSpeedPercent += external - (snapshot.partTwo?.supportMove ?? 0);
      if (candidate.partTwo?.attackSpeed == null) snapshot.attackSpeedPercent += external - (snapshot.partTwo?.supportSpeed ?? 0);
    }
    const simulation = buildSimulationForSnapshot(snapshot, true, active);
    const entries = preset.entries.map((entry,i) => ({
      ...entry, id: String(i), section: normalizeCycleSection(entry), useCount: 1,
    }));
    const sequence = buildSequence(simulation, {id: preset.id, entries});
    if (!sequence?.seconds) return null;
    const key = cooldownKey(candidate.arkGrid.shorthand);
    const setting = cooldownSetting(presetCooldowns,key,raid ? combatLog : undefined);
    const cache = new Map<string,SingleSkillCalculationResult>();
    const score = (rates:CooldownSetting) => {
      const rows = calculateCycleDamageRows(simulation,sequence.entries,sequence.seconds,active,is222,cache,rates);
      return rows.reduce((sum,row)=>sum+row.totalDamage,0)/sequence.seconds;
    };
    const recorded = raid ? reportCooldowns(combatLog,key) : {};
    const applied = active.filter(s=>recorded[s.name]!=null).length;
    const custom = active.filter(s=>setting.skills[s.name]!=null && recorded[s.name]==null).length;
    return { move: snapshot.moveSpeedPercent, dps:score(setting),
      label:[setting.base+"%",custom?"개별 "+custom+"개":"",applied?"전분 "+applied+"개":""].filter(Boolean).join(" · "),
      scenarios:raid && !is222 ? scenarioRates.map(base=>score({base:String(base),skills:{}})) : undefined };
  }
  function inspectFreeSetting(candidate: CharacterProfile, inventory = gems, critSynergy?:number, raid?:RaidSpeedPolicy, consultBackRate?:number) {
    const grid = deriveGridShorthand(candidate.arkGrid.cores, classEngraving);
    if (cycleBuilderMode === "sequence" && (grid === "222") !== (arkGridShorthand === "222")) return null;
    const snapshot = buildUnifiedCombatSnapshot(
      candidate, avatarGrades, stoneEffects, inventory, supportRageBuff,
      critSynergy==null ? criticalRateSynergyEnabled : critSynergy>0, critSynergy==null ? criticalRateSynergyValue : String(critSynergy), 0,
      attackMoveSpeedSynergyEnabled, attackMoveSpeedSynergyValue,
    );
    const configured = {attackSpeed:snapshot.attackSpeedPercent,moveSpeed:snapshot.moveSpeedPercent};
    const raidNote = applyRaidSpeed(snapshot,candidate,raid);
    const active = candidate.skills.filter(s => visibleSkills.some(v => v.id === s.id));
    const simulation = buildSimulationForSnapshot(snapshot, true, active);
    if (!simulation) return null;
    const sequence = buildSequence(simulation);
    const seconds = isJeoljeong222 ? sequence?.seconds :
      cycleDurationMode === "manual" ? Number(manualCycleSeconds) :
      cycleBuilderMode === "sequence" ? sequence?.seconds :
      calculateGuidelineCycleSeconds(simulation);
    if (!seconds || seconds <= 0) return null;
    const key = cooldownKey(classEngraving==="절정" ? grid : null);
    const utilization = cooldownSetting(presetCooldowns,key,raid ? combatLog : undefined);
    const exposure: ExposureMap | undefined = raid && candidate === character ? new Map() : undefined;
    const spin = exposure && active.find(s=>s.name==="회선창");
    const rows = calculateCycleDamageRows(simulation, sequence?.entries ?? countCycle, seconds,undefined,false,undefined,utilization,exposure,consultBackRate);
    return {
      exposure: exposure && [...exposure.values()],
      // Keep the configured speed separate from the consultation's hypothetical raid buffs.
      configured,
      motion: raid && candidate===character && snapshot.partTwo ? {
        attackSpeed: configured.attackSpeed,
        skills: active,
        cycle: {
          entries: sequence ? cycle : [],
          uses: rows,
          seconds,
          paired: isJeoljeong222 && grid==="222",
          target: isJeoljeong222 && grid==="222" ? target222 : undefined,
          dragonCount: rows.find(row=>row.skillName==="적룡포")?.count ?? 0,
        },
        spin: spin && {
          level:spin.level, combo:spin.level>=10 && spin.tripods.some(t=>t.name==="연속 회전"),
        },
        gems: motionGems(inventory, snapshot.partTwo),
      } : undefined,
      raidNote,
      food: snapshot.partTwo?.food,
      banquet: snapshot.partTwo?.selectedBanquet,
      cooldown: snapshot.partTwo?.cooldown,
      attack: snapshot.finalAttackPowerSnapshot.total,
      context: [
        "전투 특성 " + Object.entries(snapshot.partTwo?.attributes ?? {}).map(([k,v])=>k+" "+(v??"미확인")).join(" · "),
        ...(snapshot.partTwo ? [
          "만찬 주스탯 "+snapshot.partTwo.selectedBanquet+"% · 요리 "+
          (isAttackFood(snapshot.partTwo.food) ? attackFoods[snapshot.partTwo.food].name+" "+attackFoods[snapshot.partTwo.food].effect :
            ({none:"없음",wine:"와인",blessing:"축복",azena:"아제나"})[snapshot.partTwo.food])+
          " · 공격력 기준 "+snapshot.partTwo.attackSource+" · 서폿 고정 공증 +"+Math.round(snapshot.partTwo.rawSupportGain)+
          " × 딜러 공증 배율 "+snapshot.partTwo.supportAttackMultiplier.toFixed(5)+" → 공격력 +"+Math.round(snapshot.partTwo.supportGain),
        ] : []),
        "공격력 " + snapshot.finalAttackPowerSnapshot.total + " · " + (cycleBuilderMode==="sequence"?"순서":"횟수") + " 방식",
        ...Object.values(simulation.skills).flatMap(({calculation,cooldown}) =>
          ["적룡포","유성강천","굉열파","맹룡열파"].includes(calculation.skill.name) && cooldown?.cooldownSeconds
            ? [calculation.skill.name+" 현재 쿨타임 "+cooldown.cooldownSeconds.toFixed(2)+"초"] : []),
        "보석 " + inventory.map(g=>g.skill+" "+g.slot+g.level).join(", "),
        ...rows.map(row=>row.skillName+" DPS "+Math.round(row.totalDamage/seconds)+" · 사용 "+row.count.toFixed(2)+"회"+(isJeoljeong222?"":" · 적용 쿨 "+cooldownValue(utilization,row.skillName)+"%")+" · 백어택 설정 "+cycleRatioFor(row.skillName,"backAttackRate")+"% · 청룡진 "+Number((row.azureCount??0).toFixed(3))+"회 · 연가심공 "+Number((row.yeongaCount??0).toFixed(3))+"회"),
      ],
      grid,
      supportGain: snapshot.partTwo?.supportGain,
      gaugeBonus: classEngraving === "절정" ? snapshot.partTwo?.gaugeBonus : null,
      dps: rows.reduce((sum, row) => sum + row.totalDamage, 0) / seconds,
      attackSpeed: snapshot.attackSpeedPercent,
      moveSpeed: snapshot.moveSpeedPercent,
      crit: snapshot.criticalRate * 100,
      critDamage: snapshot.criticalDamageMultiplier * 100,
      seconds,
      skills: rows.map(row => ({ name: row.skillName, dps: row.totalDamage / seconds })),
    };
  }
  function scoreFreeSetting(candidate: CharacterProfile) {
    return inspectFreeSetting(candidate)?.dps ?? 0;
  }
  const braceletFreeExpectedDps =
    braceletFreeCycleSeconds !== null &&
    Number.isFinite(braceletFreeCycleSeconds) &&
    braceletFreeCycleSeconds > 0 &&
    braceletFreeCycleDamageRows.length > 0
      ? braceletFreeCycleDamageRows.reduce(
          (total, row) => total + row.totalDamage,
          0,
        ) / braceletFreeCycleSeconds
      : null;
  const braceletEfficiency =
    !character?.partTwo && expectedDps !== null &&
    braceletFreeExpectedDps !== null &&
    braceletFreeExpectedDps > 0
      ? (expectedDps / braceletFreeExpectedDps - 1) * 100
      : null;
  const cycleTotalDamage = cycleDamageRows.reduce(
    (total, row) => total + row.totalDamage,
    0,
  );
  const timedSkills = cycleDamageRows.filter(row => row.skillName !== "화상 (실측)");
  const timedDamage = timedSkills.reduce((sum, row) => sum + row.totalDamage, 0);
  const weightedCycleRatio = (key: "backAttackRate" | "cooldownRate") =>
    timedDamage > 0
      ? timedSkills.reduce(
          (total, row) =>
            total +
            (row.totalDamage / timedDamage) * cycleRatioFor(row.skillName, key),
          0,
        )
      : 0;
  const currentComparisonSummary: SavedSettingComparisonSummary | null =
    character &&
    sharedCombatSnapshot &&
    sharedCombatSnapshot.partTwo?.attack !== null &&
    (cycleBuilderMode === "count" || cycleBuilderMode === "sequence")
      ? {
          rail: sharedCombatSnapshot.partTwo ? {
            crit: sharedCombatSnapshot.partTwo.crit,
            baseSkill: sharedCombatSnapshot.partTwo.baseSkill,
            power: sharedCombatSnapshot.partTwo.power,
            skill: sharedCombatSnapshot.partTwo.skill,
            rows: Object.fromEntries(Object.values(unifiedSimulation?.skills ?? {}).flatMap(
              ({ calculation, cooldown }) => calculation.scenarios.map(s => [
                railKey(calculation.skill.name, s.conditions),
                { damage: s.averageDamage, cooldown: cooldown?.cooldownSeconds,
                  crit: s.rawCriticalRate, reference: s.rolls?.reference,
                  normal: s.rolls?.normal, maximized: s.rolls?.maximized },
              ]),
            )),
          } : undefined,
          classLabel: classEngraving ?? character.className,
          coreLabel: arkGridShorthand,
          expectedDps,
          cycleSeconds,
          skills:
            cycleTotalDamage > 0
              ? cycleDamageRows
                  .map((row) => ({
                    skillName: row.skillName,
                    damageShare: (row.totalDamage / cycleTotalDamage) * 100,
                    averageDamage: row.averageDamage,
                    usesPerMinute:
                      cycleSeconds > 0 ? (row.count * 60) / cycleSeconds : 0,
                  }))
                  .sort((a, b) => b.damageShare - a.damageShare)
              : [],
          finalAttackPower: sharedCombatSnapshot.finalAttackPower,
          baseCriticalRate:
            sharedCombatSnapshot.criticalRateSnapshot.total * 100,
          attackSpeedPercent: sharedCombatSnapshot.attackSpeedPercent,
          moveSpeedPercent: sharedCombatSnapshot.moveSpeedPercent,
          criticalDamagePercent:
            sharedCombatSnapshot.criticalDamageMultiplier * 100,
          braceletEfficiency,
          averageBackAttackRate: weightedCycleRatio("backAttackRate"),
          averageCooldownRate: weightedCycleRatio("cooldownRate"),
        }
      : null;






  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = characterName.trim();
    if (searching) return;
    if (!query) {
      setMessage("캐릭터명을 입력해주세요.");
      return;
    }
    setSearching(true);
    setMessage("최신 정보를 조회하는 중입니다.");
    try {
      const result = await lookupCharacter(query, async () => {
        if (!apiKey.trim() && !OPERATOR_API_ENABLED) {
          setMenu("api");
          throw new Error("API 키를 입력하거나 운영 조회 기능을 설정해주세요.");
        }
        return mapCharacterResponse(await fetchCharacter(query, apiKey.trim() || undefined));
      }, { refresh: true });
      const profile = result.profile;
      skipStartupRestore.current = true;
      setRestoringProfile(false);
      if (/^#(setting|s)=/.test(location.hash)) history.replaceState(history.state,"",location.pathname + location.search);
      priorSetting.current = null;
      setShared(false);
      applyProfile(profile,true);
      trackUsage("search");
      setMessage("최신 정보 조회 완료" +
        " · " + new Date(result.savedAt).toLocaleString("ko-KR") +
        (result.persistent ? "" : " · 브라우저 저장 실패, 현재 탭에서만 유지됩니다."));
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setSearching(false);
    }
  }
  function updateApiKey(value: string) {
    setApiKey(value);
    if (!rememberApiKey) return;
    try {
      if (value.trim()) {
        localStorage.setItem(API_KEY_STORAGE_KEY, value.trim());
        setHasSavedApiKey(true);
      } else {
        localStorage.removeItem(API_KEY_STORAGE_KEY);
        setHasSavedApiKey(false);
      }
    } catch {
      setMessage("브라우저 저장소에 API 키를 저장하지 못했습니다.");
    }
  }
  function updateCycleSkillRatio(
    skillName: string,
    key: "backAttackRate" | "cooldownRate",
    value: string,
  ) {
    if (key==="cooldownRate") {
      setPresetCooldowns(prev=>{
        const setting=cooldownSetting(prev,rateKey);
        const skills={...setting.skills};
        const normalized=value==="" ? "" : String(cycleRate(value,Number(setting.base)));
        if (normalized===setting.base) delete skills[skillName];
        else skills[skillName]=normalized;
        return {...prev,[rateKey]:{...setting,skills}};
      });
      return;
    }
    const global = allCycleBackAttackRate;
    const wasGlobal = allCycleBackAttack;
    setAllCycleBackAttack(false);
    setCycleSkillRatioSettings(current => {
      const next = { ...current };
      // Older snapshots may contain individual rates hidden by global mode.
      if (wasGlobal) {
        for (const [name, rates] of Object.entries(current))
          next[name] = { ...rates, [key]: global };
      }
      next[skillName] = {
        ...next[skillName],
        cooldownRate: next[skillName]?.cooldownRate ?? allCycleCooldownRate,
        backAttackRate: value === "" ? "" : String(cycleRate(value, Number(global))),
      };
      return next;
    });
  }

  function toggleApiKeyRemember(checked: boolean) {
    if (checked && !apiKey.trim()) {
      setMessage("저장할 API 키를 먼저 입력해주세요.");
      return;
    }
    try {
      if (checked) {
        localStorage.setItem(API_KEY_STORAGE_KEY, apiKey.trim());
        setHasSavedApiKey(true);
        setMessage("이 브라우저에 API 키를 저장했습니다.");
      } else {
        localStorage.removeItem(API_KEY_STORAGE_KEY);
        setHasSavedApiKey(false);
        setMessage("저장된 API 키를 삭제했습니다.");
      }
      setRememberApiKey(checked);
    } catch {
      setMessage("브라우저 저장소를 사용할 수 없습니다.");
    }
  }
  function removeSavedApiKey() {
    try {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
      setApiKey("");
      setRememberApiKey(false);
      setHasSavedApiKey(false);
      setMessage("저장된 API 키를 삭제했습니다.");
    } catch {
      setMessage("브라우저 저장소를 사용할 수 없습니다.");
    }
  }








  function updateSkill(id: string, patch: Partial<SkillProfile>) {
    const skill = visibleSkills.find(s => s.id === id);
    if (skill && patch.level != null && patch.level > skill.level &&
        spentPoints(visibleSkills) - skillCost(skill) + skillCost(skill,patch.level) > MAX_SKILL_POINTS) return;
    setCharacter((current) =>
      current
        ? {
            ...current,
            skills: current.skills.map((skill) =>
              skill.id === id
                ? {
                    ...skill,
                    ...patch,
                    level: FIXED_LEVEL_ONE_SKILLS.has(skill.name)
                      ? 1
                      : (patch.level ?? skill.level),
                  }
                : skill,
            ),
          }
        : current,
    );
  }
  function switchCombatStyle(target: GlavierClassEngraving) {
    if (!character?.partTwo || target === classEngraving) return;
    const current = currentSettingSnapshot();
    if (!current) return;
    const previous = alternateStyle.current;
    delete current.alternateStyle;
    if (previous?.character.name === character.name && glavierClassEngraving(previous.character) === target) {
      restoreSnapshot({ ...previous, alternateStyle: current }, target);
    } else {
      alternateStyle.current = current;
      const next = ensureStyleSkills(changeCombatStyle(character, target));
      const allowed = (name: string) => supportsStyleSkill(name, target);
      automaticCycleKeyRef.current = null;
      setCharacter(next);
      setGems((items) => items.filter((g) => g.skill && allowed(g.skill) && canEquipGem(g.skill)));
      setVisibleSkillIds(next.skills.filter((skill) => allowed(skill.name) &&
        (visibleSkillIds.includes(skill.id) || alwaysVisibleSkills.has(skill.name) || skill.name === "연가비기")
      ).map((skill) => skill.id));
      setCycleSkillRatioSettings({});
      setPresetCooldowns({});
      setCycleDurationMode("guideline");
      setMessage(target + " 기본 세팅을 적용했습니다. 스킬 레벨과 트라이포드를 확인해주세요.");
    }
    selectName(target === "절제" ? "연가비기" : "적룡포");
  }

  function removeBattleSkill(skill: SkillProfile) {
    const withoutSkill = (entries: CycleEntry[]) =>
      entries.filter((entry) => entry.skillName !== skill.name);
    manualCycleEditRef.current = true;
    // A removed skill releases its points, even if a later cycle brings it back.
    updateSkill(skill.id,{level:1});
    setVisibleSkillIds((ids) => ids.filter((id) => id !== skill.id));
    setGems((items) => items.filter((gem) => gem.skill !== skill.name));
    setSequenceCycle(withoutSkill);
    setCountCycle(withoutSkill);
    setSequenceCycleBackup((entries) => entries && withoutSkill(entries));
    setCountModeBaselineSignature(null);
    setCycleSkillRatioSettings((settings) => {
      const next = { ...settings };
      delete next[skill.name];
      return next;
    });
    setPresetCooldowns(prev=>{
      const setting=cooldownSetting(prev,rateKey);
      const skills={...setting.skills};
      delete skills[skill.name];
      return {...prev,[rateKey]:{...setting,skills}};
    });
    selectName(visibleSkills.find((other) => other !== skill && GLAVIER_SKILL_BY_NAME[other.name])?.name ?? "");
  }


  function openSaveSettingDialog() {
    if (!character) return;
    let index = 1;
    while (comparisonChoices.some(item => item.name === String(index) + "안")) index++;
    setSaveSettingName(String(index) + "안");
    setSaveOverwriteId("");
    setSaveDialogOpen(true);
  }
  function applyAllRates(key: RatioField, value: string) {
    if (key === "backAttackRate") {
      setAllCycleBackAttackRate(value);
      setAllCycleBackAttack(true);
    } else {
      setPresetCooldowns(prev=>({...prev,[rateKey]:{base:value,skills:{}}}));
      return;
    }
    setCycleSkillRatioSettings(current => Object.fromEntries(
      Object.entries(current).map(([name, rates]) => [name, { ...rates, [key]: value }]),
    ));
  }

  function saveCurrentCyclePreset() {
    if (!character || cycle.length === 0) {
      setMessage("저장할 스킬 사이클을 먼저 구성해주세요.");
      return;
    }
    const name = window.prompt("스킬 프리셋 이름을 입력하세요.");
    if (!name?.trim()) return;
    const preset: UserCyclePreset = {
      version: 2,
      id: `user-cycle-${crypto.randomUUID()}`,
      label: name.trim(),
      entries: sequenceCycle.map((entry) => ({
        ...entry,
        section: normalizeCycleSection(entry),
      })),
      calculationEntries: countCycle.map((entry) => ({
        ...entry,
        section: undefined,
      })),
      builderMode: cycleBuilderMode,
      // 사용자 프리셋은 자동 시간 숫자를 고정하지 않는다. 복원 후에도
      // 현재 세팅의 보석·신속으로 다시 계산되어야 한다.
      guidanceSeconds: undefined,
      manualSeconds:
        cycleDurationMode === "manual" ? manualCycleSeconds : undefined,
      createdAt: new Date().toISOString(),
    };
    const existing = userCyclePresets.find(
      (candidate) => candidate.label === preset.label,
    );
    const next = existing
      ? userCyclePresets.map((candidate) =>
          candidate.id === existing.id ? { ...preset, id: existing.id } : candidate,
        )
      : [...userCyclePresets, preset];
    try {
      localStorage.setItem(USER_CYCLE_PRESETS_KEY, JSON.stringify(next));
    } catch {
      setMessage("스킬 프리셋을 저장하지 못했습니다. 브라우저 저장 공간을 확인해주세요.");
      return;
    }
    setUserCyclePresets(next);
    setCyclePresetId(existing?.id ?? preset.id);
    setMessage(
      `'${preset.label}' 스킬 프리셋을 ${existing ? "덮어써서 저장했습니다." : "저장했습니다."}`,
    );
  }

  function deleteSelectedCyclePreset() {
    const preset = userCyclePresets.find((item) => item.id === cyclePresetId);
    if (!preset) return;
    if (!window.confirm(`'${preset.label}' 스킬 프리셋을 삭제할까요?`)) return;
    const next = userCyclePresets.filter((item) => item.id !== preset.id);
    try {
      localStorage.setItem(USER_CYCLE_PRESETS_KEY, JSON.stringify(next));
    } catch {
      setMessage("스킬 프리셋을 삭제하지 못했습니다. 브라우저 저장 공간을 확인해주세요.");
      return;
    }
    setUserCyclePresets(next);
    setCyclePresetId("");
    setMessage(`'${preset.label}' 스킬 프리셋을 삭제했습니다.`);
  }

  function liveSetting(): SavedSettingSnapshot | null {
    if (!character) return null;
    return {
      version: 2,
      alternateStyle: alternateStyle.current,
      character,
      gems,
      stoneEffects,
      avatarGrades,
      visibleSkillIds,
      cycle,
      sequenceCycle,
      countCycle,
      cycleBuilderMode,
      sequenceCycleBackup,
      countModeBaselineSignature,
      cyclePresetId,
      cycleDurationMode,
      manualCycleSeconds,
      manualCycleCpm,
      custom222:selected222,
      fractionalCasts,
      presetCooldowns,
      cycleSkillRatioSettings: Object.fromEntries(
        [...new Set([...Object.keys(cycleSkillRatioSettings),...Object.keys(currentCooldown.skills)])].map(name => [name, {
          ...cycleSkillRatioSettings[name],
          backAttackRate: String(cycleRate(cycleSkillRatioSettings[name]?.backAttackRate, Number(allCycleBackAttackRate))),
          cooldownRate: String(cooldownValue(currentCooldown,name)),
        }]),
      ),
      allCycleBackAttack,
      allCycleCooldown,
      allCycleBackAttackRate,
      allCycleCooldownRate,
      ...(!character.partTwo && { supportRageBuff }),
      selectedFood: sharedCombatSnapshot?.partTwo?.food,
      mealPercent: sharedCombatSnapshot?.partTwo?.selectedBanquet ?? 0,
      banquetBuff: !!sharedCombatSnapshot?.partTwo?.selectedBanquet,
      blessingFood: sharedCombatSnapshot?.partTwo?.food === "blessing",
      wineFood: sharedCombatSnapshot?.partTwo?.food === "wine",
      azenaBuff: sharedCombatSnapshot?.partTwo?.azena ?? false,
      vulnerableAttribute: false,
      criticalRateSynergyEnabled,
      criticalRateSynergyValue,
      attackMoveSpeedSynergyEnabled,
      attackMoveSpeedSynergyValue,
      flashOrbEnabled,
      flashOrbStage,
      flashOrbUptime,
      comparisonSummary: currentComparisonSummary ?? undefined,
    };
  }

  function currentSettingSnapshot(): SavedSettingSnapshot | null {
    const live = liveSetting();
    return live ? JSON.parse(JSON.stringify(live)) : null;
  }

  async function storePlans(items: SavedSetting[]) {
    if (!character || plansFor !== character.name) return false;
    try {
      await writeAlternatives(character.name, items);
      setSavedSettings(items);
      return true;
    } catch {
      setMessage("저장소에 기록할 수 없습니다. 브라우저의 저장 공간과 권한을 확인해주세요.");
      return false;
    }
  }

  async function saveCurrentSetting() {
    const snapshot = currentSettingSnapshot();
    if (!character || !snapshot) return;
    const name = saveSettingName.trim() || `${character.name} 세팅`;
    const savedAt = new Date().toLocaleString("ko-KR");
    const isOverwriting = Boolean(saveOverwriteId);
    const current = comparisonChoices;
    const overwrite = current.find(setting => setting.id === saveOverwriteId);
    const setting: SavedSetting = {
      id: overwrite?.id ?? crypto.randomUUID(),
      name,
      cycle: sequenceCycle.map((entry) => entry.skillName),
      itemLevel: character.level,
      attackPower: sharedCombatSnapshot?.partTwo?.attack === null
        ? "미확인"
        : sharedCombatSnapshot?.finalAttackPowerSnapshot.total.toFixed(2) ?? "0",
      savedAt,
      snapshot,
    };
    const next = overwrite
      ? current.map((candidate) =>
          candidate.id === overwrite.id ? setting : candidate,
        )
      : [...current, setting];
    if (!await storePlans(next)) return;
    if(buildId)recordBuild("저장",buildId,buildText);
    setSaveDialogOpen(false);
    setMessage(`'${name}' 세팅을 ${isOverwriting ? "덮어써서" : "새로"} 저장했습니다.`);
  }

  async function deleteSavedSetting(id: string) {
    const setting = savedSettings.find((candidate) => candidate.id === id);
    if (!setting) return;
    if (!window.confirm(`'${setting.name}' 세팅을 삭제할까요?`)) return;
    const next = savedSettings.filter((candidate) => candidate.id !== id);
    if (!await storePlans(next)) return;
    if (comparisonSettingId === id) setComparisonSettingId("");
    if (saveOverwriteId === id) {
      setSaveOverwriteId("");
      setSaveSettingName("");
    }
    setMessage(`'${setting.name}' 세팅을 삭제했습니다.`);
  }

  function loadSavedSetting(id: string) {
    const setting = savedSettings.find((candidate) => candidate.id === id);
    if (!setting?.snapshot?.character?.partTwo) {
      setMessage("이전 형식으로 저장된 세팅입니다. 현재 세팅을 다시 저장해주세요.");
      return;
    }
    if (!window.confirm(`'${setting.name}' 세팅을 불러올까요? 현재 편집 내용은 덮어씁니다.`)) {
      return;
    }
    const snapshot = JSON.parse(
      JSON.stringify(setting.snapshot),
    ) as SavedSettingSnapshot;
    restoreSnapshot(snapshot,setting.name);
  }
  function restoreSnapshot(snapshot:SavedSettingSnapshot,name="기준") {
    consultDraft.current={};
    attachLog(undefined);
    resetRateSession(n => n + 1);
    restoreSavedCycleRef.current = true;
    manualCycleEditRef.current = true;
    buildOrigin.current=null;
    setTracer(null);
    const restored = ensureStyleSkills(snapshot.character);
    const characterWithClassSkill = restored.partTwo?.missingPet && !petCorrection(restored)?.needsCheck
      ? { ...restored, partTwo: { ...restored.partTwo, missingPet: undefined } }
      : restored;
    alternateStyle.current = snapshot.alternateStyle;
    const learned = fixedPassives(characterWithClassSkill);
    setCharacter({
      ...characterWithClassSkill,
      ...(characterWithClassSkill.partTwo && snapshot.mealPercent == null && {
        partTwo: {
          ...characterWithClassSkill.partTwo,
          banquetPercent: snapshot.banquetBuff ? characterWithClassSkill.partTwo.banquetPercent ?? 4 : 0,
          food: snapshot.azenaBuff ? "azena" as const : snapshot.blessingFood ? "blessing" as const :
            snapshot.wineFood ? "wine" as const : "none" as const,
        },
      }),
      gems: characterWithClassSkill.gems.filter((g) => canEquipGem(g.skill)),
      arkPassive: { ...characterWithClassSkill.arkPassive, styles: learned, effects: learned },
    });
    setCharacterName(characterWithClassSkill.name);
    setGems(snapshot.gems.filter((g) => canEquipGem(g.skill)).map((g) =>
      g.manualPercent == null ? g : { ...g, manualPercent: undefined },
    ));
    setStoneEffects(snapshot.stoneEffects);
    setAvatarGrades(snapshot.avatarGrades);
    const style = glavierClassEngraving(characterWithClassSkill);
    const allowed = (name: string) => !characterWithClassSkill.partTwo || supportsStyleSkill(name, style);
    const validEntry = (entry: CycleEntry) => allowed(entry.skillName);
    setVisibleSkillIds(characterWithClassSkill.skills
      .filter(skill => allowed(skill.name) && (
        snapshot.visibleSkillIds.includes(skill.id) ||
        !snapshot.character.skills.some(original => original.id === skill.id) && alwaysVisibleSkills.has(skill.name)
      ))
      .map(skill => skill.id));
    const restoredLegacyCycle = (snapshot.cycle ?? []).filter(validEntry).map((entry) => ({
      ...entry,
      id: entry.id ?? crypto.randomUUID(),
      section: normalizeCycleSection(entry),
      useCount: Math.max(0, Math.floor(Number(entry.useCount ?? 1))),
    }));
    const hasSplitCycle = Boolean(snapshot.sequenceCycle || snapshot.countCycle);
    const legacySequence = restoredLegacyCycle.map((entry) => ({
      ...entry,
      useCount: 1,
    }));
    const legacyCount = groupCycleEntriesByUsage(
      restoredLegacyCycle.map((entry) => ({ ...entry, section: undefined })),
    );
    setSequenceCycle(
      (snapshot.sequenceCycle ?? (hasSplitCycle ? [] : legacySequence))
        .filter(validEntry)
        .map((entry) => ({
          ...entry,
          id: entry.id ?? crypto.randomUUID(),
          section: normalizeCycleSection(entry),
          useCount: 1,
        })),
    );
    setCountCycle(
      (snapshot.countCycle ?? (hasSplitCycle ? [] : legacyCount))
        .filter(validEntry)
        .map((entry) => ({
          ...entry,
          id: entry.id ?? crypto.randomUUID(),
          section: undefined,
          useCount: Math.max(0, Math.floor(Number(entry.useCount ?? 1))),
        })),
    );
    setCycleBuilderMode(style === "절제" ? "count" : snapshot.cycleBuilderMode ?? "sequence");
    setSequenceCycleBackup(
      snapshot.sequenceCycleBackup?.filter(validEntry).map((entry) => ({
        ...entry,
        useCount: Math.max(1, Math.floor(Number(entry.useCount) || 1)),
      })) ?? null,
    );
    setCountModeBaselineSignature(snapshot.countModeBaselineSignature ?? null);
    setCyclePresetId(snapshot.cyclePresetId);
    setCycleDurationMode(snapshot.cycleDurationMode);
    setManualCycleSeconds(snapshot.manualCycleSeconds);
    setFractionalCasts(snapshot.fractionalCasts ?? true);
    setCustom222(snapshot.custom222 ?? (snapshot.cycleDurationMode==="manual" && snapshot.cyclePresetId==="jeoljeong-222"));
    setManualCycleCpm(snapshot.manualCycleCpm ?? "8.50");
    setCycleSkillRatioSettings(snapshot.cycleSkillRatioSettings);
    setAllCycleBackAttack(snapshot.allCycleBackAttack);
    const restoredStyle = glavierClassEngraving(restored);
    setPresetCooldowns(restoreCooldowns(snapshot,cooldownKey(restoredStyle==="절정"
      ? deriveGridShorthand(restored.arkGrid.cores,restoredStyle) : null)));
    setAllCycleBackAttackRate(String(cycleRate(snapshot.allCycleBackAttackRate, 100)));
    if (!characterWithClassSkill.partTwo) setLegacySupportRage(snapshot.supportRageBuff ?? false);
    setCriticalRateSynergyEnabled(snapshot.criticalRateSynergyEnabled);
    setCriticalRateSynergyValue(snapshot.criticalRateSynergyValue);
    setAttackMoveSpeedSynergyEnabled(snapshot.attackMoveSpeedSynergyEnabled ?? false);
    setAttackMoveSpeedSynergyValue(snapshot.attackMoveSpeedSynergyValue ?? "");
    setFlashOrbEnabled(snapshot.flashOrbEnabled ?? false);
    setFlashOrbStage(snapshot.flashOrbStage ?? "0");
    setFlashOrbUptime(snapshot.flashOrbUptime ?? "36.41");
    setMenu("simulation");
    setMessage(`'${name}' 세팅을 불러왔습니다.`);
  }

  const updateCycleEntry = (id: string, update: Partial<CycleEntry>) => {
    manualCycleEditRef.current = true;
    const name = cycle.find(entry => entry.id === id)?.skillName;
    const key = update.azureDragon != null ? "azureCount" : "yeongaCount";
    if (name && (update.azureDragon != null || update.yeongaSimGong != null)) {
      setCycleSkillRatioSettings(prev => prev[name]?.[key] == null ? prev : {
        ...prev,
        [name]: { ...prev[name], [key]: undefined },
      });
    }
    setActiveCycle((value) =>
      value.map((entry) => (entry.id === id ? { ...entry, ...update } : entry)),
    );
  };
  const moveSequenceEntry = (id: string, direction: -1 | 1) => {
    manualCycleEditRef.current = true;
    setSequenceCycle((value) => {
      const currentIndex = value.findIndex((entry) => entry.id === id);
      if (currentIndex < 0) return value;
      const section = value[currentIndex].section;
      const sectionIndices = value
        .map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => entry.section === section)
        .map(({ index }) => index);
      const position = sectionIndices.indexOf(currentIndex);
      const targetIndex = sectionIndices[position + direction];
      if (targetIndex === undefined) return value;
      const next = [...value];
      [next[currentIndex], next[targetIndex]] = [next[targetIndex], next[currentIndex]];
      return next;
    });
  };
  const removeCycleEntry = (id: string) => {
    manualCycleEditRef.current = true;
    setActiveCycle((value) => value.filter((entry) => entry.id !== id));
  };
  const changeSequenceSection = (id: string, section: CycleSection) => {
    manualCycleEditRef.current = true;
    setSequenceCycle((value) =>
      value.map((entry) => (entry.id === id ? { ...entry, section } : entry)),
    );
  };
  const startSequenceDrag = (id: string) => {
    setDraggedCycleIndex(sequenceCycle.findIndex((entry) => entry.id === id));
  };
  const dropSequenceDrag = (targetId: string) => {
    if (draggedCycleIndex === null) return;
    manualCycleEditRef.current = true;
    setSequenceCycle((value) => {
      const targetIndex = value.findIndex((entry) => entry.id === targetId);
      const source = value[draggedCycleIndex];
      if (!source || targetIndex < 0 || source.section !== value[targetIndex].section) return value;
      const sectionIndices = value
        .map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => entry.section === source.section)
        .map(({ index }) => index);
      const entries = sectionIndices.map(index => value[index]);
      const [moved] = entries.splice(sectionIndices.indexOf(draggedCycleIndex), 1);
      entries.splice(sectionIndices.indexOf(targetIndex), 0, moved);
      const next = [...value];
      sectionIndices.forEach((index, position) => { next[index] = entries[position]; });
      return next;
    });
    setDraggedCycleIndex(null);
  };
  const endSequenceDrag = () => setDraggedCycleIndex(null);
  const renderCycleCard = (entry: CycleEntry, index: number, entries: CycleEntry[]) => (
    <CycleCard
      key={entry.id}
      mode={cycleBuilderMode}
      entry={entry}
      order={index}
      sectionLength={entries.length}
      classEngraving={classEngraving}
      skill={visibleSkills.find(candidate => candidate.name === entry.skillName)}
      onUpdate={updateCycleEntry}
      onMove={moveSequenceEntry}
      onRemove={removeCycleEntry}
      onSectionChange={changeSequenceSection}
      allowSectionChange={selectedCyclePreset?.id !== "jeoljeong-222"}
      onDragStart={startSequenceDrag}
      onDrop={dropSequenceDrag}
      onDragEnd={endSequenceDrag}
    />
  );
  const toolRef = useRef<((tool:Tool)=>void) | null>(null);
  function prepareStarter(code: StarterCode, mode: FlurryMode = "auto") {
    const before = currentSettingSnapshot();
    if (!before) return;
    // Consecutive previews share one inventory. A manual edit starts a new series.
    const source = appliedStarter?.after === character && appliedStarter.afterGems === gems
      ? appliedStarter.source : before;
    if (isControlPreset(code)) {
      const result = applyControlBuild(source.character, source.gems, code);
      if (!result) return;
      const active = result.profile.skills.filter(s => result.priority.includes(s.name));
      return { before, source, result, active };
    }
    const switchingStyle = glavierClassEngraving(source.character) === "절제";
    const input = switchingStyle
      ? ensureStyleSkills(changeCombatStyle(source.character,"절정")) : source.character;
    const result = applyPinnacleBuild(input, source.gems, code, scorePinnaclePreset, mode, switchingStyle);
    if (!result) return;
    const active = result.profile.skills.filter(s =>
      (result.preserveRoster && source.visibleSkillIds.includes(s.id)) ||
      result.priority.includes(s.name) || s.name === "적룡필살" ||
      result.gems.some(g => g.skill === s.name));
    return { before, source, result, active };
  }
  const checkTurn:TurnCheck|undefined=isJeoljeong222 && arkGridShorthand==="222" && character?.partTwo
    ? async (input,signal,requested)=>{
      // Build a private consultation snapshot. The live simulation owns the editor's cast log.
      const {raid}=input;
      const snapshot=buildUnifiedCombatSnapshot(character,avatarGrades,stoneEffects,gems,supportRageBuff,
        criticalRateSynergyEnabled,criticalRateSynergyValue,0,attackMoveSpeedSynergyEnabled,attackMoveSpeedSynergyValue);
      applyRaidSpeed(snapshot,character,raid);
      const sim=buildSimulationForSnapshot(snapshot);
      const rules=snapshot.partTwo?.combatRules;
      if(!sim || !rules?.yeonga || !rules.gauge)return null;
      // Both casts stay inside the same stance/weakness window. Blue is varied explicitly.
      const single:TurnHit=(name,blue,x)=>{
        const skill=visibleSkills.find(s=>s.name===name);
        const action=skill&&sim.skills[skill.id];
        if(!action)return NaN;
        const rotate=createRotation(rules,false);
        rotate("청룡진",false,[],0,0);
        rotate("유성강천",false,[],0,0);
        if(!x)rotate(name==="적룡포"?"적룡필살":"적룡포",true,[],0,0);
        const cast=rotate(name,x,action.selectedTripodNames,0,0);
        const {scenarios}=action.resolveCast(cast);
        const hit=(back:boolean)=>scenarios.find(({conditions:c})=>c.azureDragonBuff===blue &&
          c.yeongaSimGong===x && c.backAttack===back)?.averageDamage;
        const rate=cycleRatioFor(name,"backAttackRate")/100;
        const front=hit(false)??NaN;
        return front*(1-rate)+(hit(true)??front)*rate;
      };
      const logRow=combatLog?.build==="222" && combatLog.rows.find(row=>row.name==="적룡포");
      const speedGem=(name:string)=>gems.find(g=>g.slot==="가속" && g.skill===name)?.level;
      const context={
        attackSpeed:snapshot.attackSpeedPercent,
        dragonGem:speedGem("적룡포"), meteorGem:speedGem("유성강천"),
        recorded:logRow && combatLog ? reportCpm(logRow.uses,combatLog.seconds) : null,
      };
      const customBuffs=["적룡포","적룡필살"].some(name=>{
        const setting=cycleSkillRatioSettings[name];
        return setting?.azureCount!=null || setting?.yeongaCount!=null;
      });
      if(customBuffs || (cycleSkillRatioSettings["유성강천"]?.yeongaCount??0)>0)return describeWait(single,input,context,null,
        "청룡진·연가심공 횟수가 직접 지정돼 있어 순서별 CPM 비교는 생략했어요. 위 피해는 첫 스킬에 연가심공을 쓴 가정이에요.");
      if(!["유성강천","청룡진"].every(name=>visibleSkills.some(s=>s.name===name && sim.skills[s.id])))
        return describeWait(single,input,context,null,"유성강천과 청룡진이 모두 있는 조우를 가정했어요. 현재 스킬로는 순서별 CPM을 비교할 수 없어요.");
      const cache=new Map<string,SingleSkillCalculationResult>();
      const samples=new Map<string,WaitSample>();
      const basis=raidCpmBasis(combatLog,selected222 ? target222 : undefined,requested);
      const compareWindow=(target:number)=>compareWaitWindow({
        target, fractional:fractionalCasts, afterCpm:input.afterCpm, signal,
        simulate:(rate,order,blue)=>{
          const seq=buildSequence(sim,undefined,rate);
          if(!seq?.seconds)return null;
          const key=[order,blue,seq.cycleCount].join("/");
          const prior=samples.get(key);
          if(prior)return prior;
          const entries=reorderOpener(seq.entries,order,blue);
          if(!entries)return null;
          const rows=calculateCycleDamageRows(sim,entries,seq.seconds,undefined,true,cache);
          const dragon=rows.find(r=>r.skillName==="적룡포");
          const finisher=rows.find(r=>r.skillName==="적룡필살");
          if(!dragon || Math.abs(dragon.count-seq.cycleCount)>1e-6 || finisher?.count!==1 ||
              finisher.yeongaCount!==(order==="wait"?1:0))return null;
          const sample={dps:rows.reduce((sum,r)=>sum+r.totalDamage,0)/seq.seconds,
            seconds:seq.seconds,count:dragon.count};
          samples.set(key,sample);
          return sample;
        },
      });
      const first=await compareWindow(basis.rates[0]);
      const second=first && basis.rates.length>1 ? await compareWindow(basis.rates[1]) : null;
      return describeWait(single,input,context,first,undefined,second??undefined,basis.source);
    }:undefined;
  // One private sampler per consultation profile. Reuse only the single-hit
  // cache for that profile, rebuilding the actual rotation at each CPM.
  const sampleSettingCpm: SettingSampler | undefined = isJeoljeong222 && arkGridShorthand === "222" && character?.partTwo
    ? (candidate,raid) => {
      if(deriveGridShorthand(candidate.arkGrid.cores,classEngraving)!=="222")return;
      const snapshot = buildUnifiedCombatSnapshot(candidate,avatarGrades,stoneEffects,gems,supportRageBuff,
        criticalRateSynergyEnabled,criticalRateSynergyValue,0,attackMoveSpeedSynergyEnabled,attackMoveSpeedSynergyValue);
      applyRaidSpeed(snapshot,candidate,raid);
      const active = candidate.skills.filter(s => visibleSkills.some(v => v.id === s.id));
      const simulation = buildSimulationForSnapshot(snapshot,true,active);
      const dragons = cycle.filter(entry=>entry.skillName==="적룡포");
      if (!simulation || dragons.length !== 2 || !dragons.some(e=>e.section==="encounter") ||
          !dragons.some(e=>e.section==="repeat-focus")) return;
      const cache = new Map<string,SingleSkillCalculationResult>();
      const rounds = new Map<number,{dps:number;effective:number}>();
      return {
        fractional:fractionalCasts, target:target222,
        basis:raidCpmBasis(combatLog,selected222 ? target222 : undefined),
        manual:selected222,
        simulate:target=>{
          const seq = buildSequence(simulation,undefined,target);
          if (!seq?.seconds) return null;
          const prior = rounds.get(seq.cycleCount);
          if (prior) return prior;
          const rows = calculateCycleDamageRows(simulation,seq.entries,seq.seconds,undefined,true,cache);
          const count = rows.find(row=>row.skillName==="적룡포")?.count;
          if (!count || Math.abs(count-seq.cycleCount)>1e-6) return null;
          const sample = { dps:rows.reduce((sum,row)=>sum+row.totalDamage,0)/seq.seconds,
            effective:count*60/seq.seconds };
          rounds.set(seq.cycleCount,sample);
          return sample;
        },
      };
    } : undefined;
  const checkDragonCpm: CpmCheck | undefined = sampleSettingCpm && character
    ? async (raid,signal,requested) => {
      const run=sampleSettingCpm(character,raid);
      if(!run)return unavailable("조우와 집중 반복에 적룡포를 한 번씩 넣어 주세요.");
      return compareDragonCpm({
        ...run, signal, report:combatLog,
        basis:raidCpmBasis(combatLog,selected222 ? target222 : undefined,requested),
        compare:code=>{
          const plan = prepareStarter(code);
          if (!plan || spentPoints(plan.active)>MAX_SKILL_POINTS) return null;
          return scorePinnaclePreset(plan.result.profile,plan.result.gems,plan.active,raid);
        },
      });
    } : undefined;
  function chooseStarter(code: StarterCode, mode: FlurryMode = "auto") {
    const plan = prepareStarter(code,mode);
    if (!plan) {
      setMessage("프리셋을 적용할 수 없습니다. 질서 코어와 스킬 구성을 확인해 주세요.");
      return;
    }
    const { before, source, result, active } = plan;
    if (spentPoints(active) > MAX_SKILL_POINTS) {
      setMessage("스킬 포인트 483P를 초과해 적용할 수 없습니다.");
      return;
    }
    automaticCycleKeyRef.current = null;
    restoreSavedCycleRef.current = false;
    setCharacter(result.profile);
    setGems(result.gems);
    setVisibleSkillIds(active.map(s => s.id));
    selectName(isControlPreset(code) ? "반월섬" : "적룡포");
    if (!isControlPreset(code)) trackUsage(code);
    setAppliedStarter({ before, source, after: result.profile, afterGems: result.gems,
      report: [(mode === "auto" ? presetNames[code] : flurryLabels[mode].split(" · ")[0]) + " 적용됨", ...result.notes].join(" · ") });
  }
  function preview(p: CharacterProfile, inventory = gems) {
    return inspectFreeSetting(p,inventory)?.dps ?? null;
  }
  async function compareOptions(tool: Tool, target: number): Promise<OptionRow[]> {
    if (!character) return [];
    if (tool === "특성 1P") return pointMoves(character).map(({label,profile}) => ({
      label, dps: preview(profile), apply: () => setCharacter(profile),
    }));
    if (tool === "보석 효율") return gemUpgrades(character,gems,target).map(({label,inventory}) => ({
      label, dps: preview(character,inventory), apply: () => setGems(inventory),
    }));
    const rows: OptionRow[] = [];
    for (const {code} of combatPresets) {
      await new Promise(resolve => setTimeout(resolve,0));
      const plan = prepareStarter(code);
      const valid = plan && spentPoints(plan.active) <= MAX_SKILL_POINTS;
      rows.push({
        notes:presetTradeoffs[code],
        label: code==="222" ? "연격 222 · 목표 "+target222.toFixed(2)+" CPM" :
          presetNames[code],
        dps: !valid ? null : isControlPreset(code) ? scoreControlPreset(plan.result.profile,plan.result.gems,plan.active) :
          scorePinnaclePreset(plan.result.profile,plan.result.gems,plan.active)?.dps ?? null,
        apply: () => chooseStarter(code),
      });
    }
    return rows;
  }
  const base = baseline?.character.name === character?.name ? baseline : null;
  const comparisonChoices = savedSettings.filter(({ snapshot }) =>
    snapshot?.character?.partTwo && snapshot.character.name === character?.name,
  );
  const selectedReference = comparisonChoices.find(({ id }) => id === comparisonSettingId);
  const originalSelected = comparisonSettingId === ORIGINAL_REFERENCE;
  const reference = originalSelected ? base : selectedReference?.snapshot ?? null;
  const referenceId = originalSelected ? ORIGINAL_REFERENCE : selectedReference?.id ?? "";
  const referenceLabel = originalSelected ? "조회 원본" : selectedReference?.name ?? "비교 안 함";
  useEffect(()=>{
    if(shared || !character?.partTwo) return;
    const current=currentSettingSnapshot();
    if(!current) return;
    // Wait only for a preset the automatic cycle effect can actually apply.
    if (!base && automaticCyclePreset && cyclePresetId !== automaticCyclePreset.id && fitsCycle(automaticCyclePreset)) return;
    const initial = base ?? current;
    if (!base) setBaseline(initial);
    void writeDraft(character.name,current,initial,comparisonSettingId).catch(()=>setMessage("편집본을 저장할 수 없습니다."));
  },[character,gems,baseline,comparisonSettingId,cyclePresetId,sequenceCycle,countCycle,cycleSkillRatioSettings,cycleBuilderMode,cycleDurationMode,manualCycleSeconds,manualCycleCpm,custom222,fractionalCasts,allCycleBackAttack,allCycleCooldown,allCycleBackAttackRate,allCycleCooldownRate,presetCooldowns,supportRageBuff,criticalRateSynergyEnabled,criticalRateSynergyValue,attackMoveSpeedSynergyEnabled,attackMoveSpeedSynergyValue,visibleSkillIds]);
  const sequenceSections: { key: CycleSection; label: string; required: boolean }[] = [
    { key: "encounter", label: "조우 사이클", required: false },
    { key: "repeat-flurry", label: "난무 사이클", required: true },
    ...(isJeoljeong222
      ? [{ key: "repeat-flurry-2" as const, label: "난무 사이클 2", required: true }]
      : []),
    { key: "repeat-focus", label: "집중 사이클", required: true },
  ];

  function workspace(character:CharacterProfile,support:SupportBinding,actions:React.ReactNode,conditions:React.ReactNode,content:React.ReactNode){
    return (
            <section
              className="workspace simulation-workspace"
              ref={simulationWorkspaceRef}
            >
              <div className="profile-strip">
                <Artwork icon={character.characterImage} label="⚔" />
                <div className="profile-identity">
                  <span>
                    {character.server} · {character.className}
                  </span>
                  <h1>{character.name}</h1>
                </div>

                <div className="profile-actions">
{actions}
                </div>
              </div>


              {<nav className="sim-tabs battle-tabs" aria-label="시뮬레이션 탭">
                  {["전투 세팅", "장비·성장", "사이클 분석", "세팅 비교", "AI 상담"].map(item=>(
                    <button key={item} className={item===screen?"active":""} type="button" onClick={()=>setScreen(item)}>
                      {item}
                    </button>
                  ))}
                </nav>}
              <aside
                className={`floating-doping-panel${dopingInline ? " doping-panel-inline" : ""}`}
                ref={setDopingElement}
                style={
                  dopingInline || dopingPanelLeft === null
                    ? undefined
                    : { left: `${dopingPanelLeft}px` }
                }
              >
                <strong>도핑 · 시너지</strong>
                <SupportLink key={"support:" + character.name} apiKey={apiKey}
                  selected={character.support ?? null} {...support} />
                {conditions}
              </aside>

              <div className="sim-content">
{content}
              </div>

            </section>
);
}
  return (
    <main className="shell simulator-shell" data-battle="">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context":"https://schema.org", "@type":"WebSite", name:siteName, alternateName:siteNameKo, url:siteUrl, inLanguage:"ko-KR",
        }) }}
      />
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <strong title={siteNameKo}>{siteName}</strong>
            <small>{tracer ? "트레이서" : character ? "창술사" : "창술사 · 트레이서"} DPS · v{appVersion}</small>
          </div>
        </div>
        <nav className="main-menu">
          {[
            ["simulation", "시뮬레이션"],
            ["api", "API 설정"],
            ["notice", "공지사항"],
            ["guide", "사용법"],
            ["bug", "버그 제보"],
          ].map(([id, label]) => (
            <button
              type="button"
              className={menu === id ? "active" : ""}
              onClick={() => setMenu(id as MainMenu)}
              key={id}
            >
              {label}
            </button>
          ))}
          <div className="header-character-search">
            <form onSubmit={search}>
              <input
                aria-label="캐릭터명"
                disabled={!searchReady}
                value={characterName}
                onChange={(event) => setCharacterName(event.target.value)}
                placeholder={searchReady ? "캐릭터명 입력" : "검색 준비 중…"}
                maxLength={24}
              />
              <button type="submit" disabled={searching || !characterName.trim()}
                title="최신 정보로 교체합니다. 편집한 세팅은 먼저 저장하세요.">
                {searching ? "조회 중" : "검색"}
              </button>
            </form>
          </div>
        </nav>
      </header>
      {menu === "notice" ? (
        <NoticePage version={appVersion} guide={() => setMenu("guide")} />
      ) : menu === "guide" ? (
        <UsagePage start={() => setMenu("simulation")} />
      ) : menu === "bug" ? (
        <BugReportPage />
      ) : menu === "api" ? (
        <section className="workspace api-workspace">
          <div className="workspace-title">
            <span>03</span>
            <div>
              <h1>API 설정</h1>
              <p>
                개인 API 키를 입력하면 우선 사용합니다. 입력하지 않으면 운영
                조회 기능을 사용합니다.
              </p>
            </div>
          </div>
          <label className="api-field">
            Lost Ark API Key
            <input
              type="password"
              value={apiKey}
              onChange={(event) => updateApiKey(event.target.value)}
              placeholder="API 키 또는 bearer API 키"
              autoComplete="off"
            />
          </label>
          <div className="api-storage-controls">
            <label>
              <input
                type="checkbox"
                checked={rememberApiKey}
                onChange={(event) => toggleApiKeyRemember(event.target.checked)}
              />{" "}
              이 브라우저에 API 키 저장
            </label>
            {hasSavedApiKey ? (
              <>
                <span>
                  저장됨 ·{" "}
                  {apiKey.length > 8
                    ? `${apiKey.slice(0, 4)}••••${apiKey.slice(-4)}`
                    : "••••••••"}
                </span>
                <button type="button" onClick={removeSavedApiKey}>
                  저장된 키 삭제
                </button>
              </>
            ) : (
              <span>저장하지 않음</span>
            )}
          </div>
          <p className="api-storage-note">
            공용 PC에서는 저장하지 마세요. 키는 이 브라우저에서만 사용됩니다.
          </p>
          <a
            className="guide-link"
            href="https://developer-lostark.game.onstove.com/"
            target="_blank"
            rel="noreferrer"
          >
            로스트아크 Open API 키 발급 가이드 ↗
          </a>
          <ImportPrevious />
        </section>
      ) : null}
      {menu === "simulation" && tracer ? (
        <TracerPanel frame={workspace} screen={screen} setScreen={setScreen} key={tracer.name} profile={tracer} />
      ) : menu === "simulation" ? (
        <>
          {character ? (
            workspace(character,{
              attack:sharedCombatSnapshot?.partTwo?.soloAttack,
              attackMultiplier:sharedCombatSnapshot?.partTwo?.supportAttackMultiplier??1,
              select:support=>setCharacter(current=>current?{...current,support:support??undefined}:current),
            },<>
                  {savedSettings.some((setting) => setting.snapshot) ? (
                    <label className="saved-setting-load-control">
                      <select
                        aria-label="저장 세팅 불러오기"
                        defaultValue=""
                        onChange={(event) => {
                          if (event.target.value) {
                            loadSavedSetting(event.target.value);
                            event.target.value = "";
                          }
                        }}
                      >
                        <option value="">세팅 불러오기</option>
                        {savedSettings
                          .filter((setting) => setting.snapshot)
                          .map((setting) => (
                            <option value={setting.id} key={setting.id}>
                              {setting.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  ) : null}
                  <button
                    type="button"
                    className="profile-save-setting-button"
                    disabled={plansFor !== character.name || !base}
                    onClick={openSaveSettingDialog}
                  >
                    현재 세팅 저장
                  </button>
                  <button type="button" className="profile-save-setting-button" onClick={() => toolRef.current?.("공유 URL")}>
                    공유 URL
                  </button>
                  {shared && (
                    <button type="button" className="profile-save-setting-button" onClick={() => {
                      const previous = priorSetting.current;
                      if (!previous) {
                        history.replaceState(history.state,"",location.pathname + location.search);
                        location.reload();
                        return;
                      }
                      priorSetting.current = null;
                      setShared(previous.shared);
                      setBaseline(previous.baseline);
                      setComparisonSettingId(previous.id);
                      restoreSnapshot(previous.snapshot,"이전 편집본");
                    }}>이전 세팅으로</button>
                  )}
                  {savedSettings.length ? (
                    <details className="saved-setting-management">
                      <summary>세팅 관리</summary>
                      <div className="saved-setting-management-list">
                        {savedSettings.map((setting) => (
                          <div className="saved-setting-delete-row" key={setting.id}>
                            <span title={setting.name}>{setting.name}</span>
                            <button
                              type="button"
                              onClick={() => deleteSavedSetting(setting.id)}
                            >
                              삭제
                            </button>
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : null}
</>,<>

                {sharedCombatSnapshot?.partTwo && (() => {
                  const { selectedBanquet, food, inferred } = sharedCombatSnapshot.partTwo;
                  const manual = character.partTwo ?? {};
                  const change = (patch: Partial<typeof manual>) => setCharacter(p =>
                    p ? { ...p, partTwo: { ...p.partTwo, ...patch } } : p);
                  return (
                    <div className="meal-picker">
                      <div className="meal-choice">
                        <i aria-hidden="true" data-meal={selectedBanquet} />
                        <select
                          aria-label="만찬 선택"
                          value={selectedBanquet}
                          onChange={e => change({ banquetPercent: Number(e.target.value) })}
                        >
                          <option value="0">만찬 없음</option>
                          <option value="4">기본 만찬</option>
                          <option value="5">VIP 만찬</option>
                        </select>
                      </div>
                      {selectedBanquet > 0 && <small>힘민지 +{selectedBanquet}% · 공이속 +{selectedBanquet + 1}%</small>}
                      <select
                        aria-label="요리 선택"
                        value={food}
                        onChange={e => change({ food: e.target.value as typeof manual.food, azenaMode: "auto" })}
                      >
                        <option value="none">요리 없음</option>
                        <option value="blessing">축복 · 공속 +3%</option>
                        <option value="azena">아제나 · +6,000</option>
                        <option value="wine">와인 · 이속 +3%</option>
                        {Object.entries(attackFoods).map(([key,item])=>(
                          <option key={key} value={key} title={item.name}>
                            {item.effect} · {item.name}
                          </option>
                        ))}
                      </select>
                      <div className="meal-state">
                        <small title="기본 공격력과 일치하는 만찬·요리 조합이 하나일 때만 자동으로 선택합니다. 동료 효과는 장비·성장에서 입력하세요.">
                          {isAttackFood(food) && !inferred ? "조회 시 요리 없음 가정" : manual.food != null || manual.banquetPercent != null ? "직접 선택" : inferred ? "역산 일치" : "자동 판정 불가"}
                        </small>
                        <button
                          type="button"
                          onClick={() => change({ food: undefined, banquetPercent: undefined, azenaMode: "auto" })}
                        >자동 복원</button>
                      </div>
                    </div>
                  );
                })()}
                <label className="critical-rate-synergy-control">
                  <input
                    type="checkbox"
                    checked={criticalRateSynergyEnabled}
                    onChange={(event) =>
                      setCriticalRateSynergyEnabled(event.target.checked)
                    }
                  />
                  <span title="치명타 적중률 시너지">치적</span>
                  <input
                    aria-label="치명타 적중률 시너지"
                    type="number"
                    min="0"
                    max="30"
                    step="0.1"
                    value={criticalRateSynergyValue}
                    onChange={(event) => {
                      const nextValue = event.target.value;
                      if (nextValue === "") {
                        setCriticalRateSynergyValue("");
                        return;
                      }
                      const numericValue = Number(nextValue);
                      if (!Number.isFinite(numericValue)) return;
                      setCriticalRateSynergyValue(
                        String(Math.min(30, Math.max(0, numericValue))),
                      );
                    }}
                  />
                  <span>%</span>
                </label>
                <label className="critical-rate-synergy-control">
                  <input
                    type="checkbox"
                    checked={attackMoveSpeedSynergyEnabled}
                    onChange={(event) =>
                      setAttackMoveSpeedSynergyEnabled(event.target.checked)
                    }
                  />{" "}
                  <span
                    className="doping-buff-label"
                    title="공격 속도·이동 속도"
                  >
                    공이속
                  </span>
                  <input
                    aria-label="공이속 시너지"
                    type="number"
                    min="0"
                    max="30"
                    step="0.1"
                    value={attackMoveSpeedSynergyValue}
                    onChange={(event) => {
                      const nextValue = event.target.value;
                      if (nextValue === "") {
                        setAttackMoveSpeedSynergyValue("");
                        return;
                      }
                      const numericValue = Number(nextValue);
                      if (!Number.isFinite(numericValue)) return;
                      setAttackMoveSpeedSynergyValue(
                        String(Math.min(30, Math.max(0, numericValue))),
                      );
                    }}
                  />
                  <span>%</span>
                </label>

              <details className="ratio-settings" key={"ratios:" + character.name}>
                <summary>전투 조건(백어택 적중률)</summary>
                {rateKey!=="other" && (
                  <small>{presetNames[rateKey]} · 쿨 활용률은 이 프리셋에만 저장돼요.</small>
                )}
                <div className="ratio-fields">
                  <div className="rate-actions" data-ui-width-group="전투 조건 일괄 변경">
                    {(["backAttackRate", "cooldownRate"] as const).map(key => {
                      const back = key === "backAttackRate";
                      if (!back && isJeoljeong222) return null;
                      const current = back ? allCycleBackAttackRate : allCycleCooldownRate;
                      const targets = cycleSkillCards.filter(skill =>
                        !back || getGlavierSkill(skill.name)?.tags.backAttack);
                      const custom = targets.filter(skill => cycleRatioFor(skill.name, key) !== Number(current));
                      return (
                        <BulkRate
                          key={key + rateSession + classEngraving + cycleBuilderMode + rateKey}
                          label={back ? "백어택" : "쿨 활용률"}
                          current={current}
                          count={targets.length}
                          custom={custom.length}
                          apply={value => applyAllRates(key, value)}
                        />
                      );
                    })}
                    {isJeoljeong222 && <small data-ui-width-row="">쿨 활용률은 CPM으로 계산</small>}
                  </div>
                  <div className="rates" data-cpm={isJeoljeong222}>
                    <div className="rate-line rate-heading">
                      <span>스킬별 즉시 적용</span>
                      <span>백 %</span>
                      {!isJeoljeong222 && <span>쿨 %</span>}
                    </div>
                    {cycleSkillCards.map(skill => (
                      <div className="rate-line" key={skill.id}>
                        <span title={skill.name}>
                          <Artwork icon={skill.icon} label={skill.name.slice(0,1)} title={skill.name} />
                          {skill.name}
                        </span>
                        {(["backAttackRate", "cooldownRate"] as const).map(key => {
                          const back = key === "backAttackRate";
                          if (!back && isJeoljeong222) return null;
                          if (back && !getGlavierSkill(skill.name)?.tags.backAttack)
                            return <span key={key} className="rate-value" data-label="백 %" title="백어택 미적용">—</span>;
                          const all = back ? allCycleBackAttack : allCycleCooldown;
                          const global = back ? allCycleBackAttackRate : allCycleCooldownRate;
                          const value = all ? global : (back ? cycleSkillRatioSettings[skill.name]?.backAttackRate :
                            currentCooldown.skills[skill.name]) ?? global;
                          return (
                            <span className="rate-value" key={key} data-label={back ? "백 %" : "쿨 %"}>
                              <input
                                inputMode="decimal"
                                aria-label={skill.name + (back ? " 백어택 비율" : " 쿨타임 비율")}
                                type="number" min="0" max="100" step="any"
                                onFocus={e => e.currentTarget.select()}
                                data-custom={cycleRatioFor(skill.name, key) !== Number(global)}
                                value={value}
                                onBlur={() => {
                                  if (!all) updateCycleSkillRatio(skill.name, key, String(cycleRate(value, Number(global))));
                                }}
                                onChange={e => {
                                  updateCycleSkillRatio(skill.name, key, e.target.value);
                                }}
                              />
                            </span>
                          );
                        })}
                      </div>
                    ))}
                    {!cycleSkillCards.length && <small>사이클에 스킬을 추가하세요.</small>}
                  </div>
                </div>
              </details>
</>,<>
                {sharedCombatSnapshot?.partTwo ? (
                  <>
                    <DpsTools current={liveSetting()!} compare={compareOptions} openRef={toolRef}
                      onImport={snapshot => {
                        priorSetting.current ??= {snapshot:currentSettingSnapshot()!,baseline,id:comparisonSettingId,shared};
                        setShared(true);
                        setBaseline(snapshot);
                        setComparisonSettingId("");
                        setAppliedStarter(undefined);
                        restoreSnapshot(snapshot,"공유 참고용");
                        setMessage("공유 참고용 세팅 · 현재 세팅 저장으로 별도 보관할 수 있습니다.");
                      }}
                    />
                    <ResultRail
                      common={sharedCombatSnapshot.partTwo}
                      dps={expectedDps}
                      originalDps={base?.comparisonSummary?.expectedDps}
                      originalLabel={shared ? "공유 원본" : "조회 원본"}
                      baseline={reference?.comparisonSummary?.expectedDps}
                      comparison={(referenceId ? reference : base)?.comparisonSummary}
                      referenceLabel={referenceLabel}
                      referenceId={referenceId}
                      choices={comparisonChoices}
                      ready={plansFor === character.name && !!base}
                      chooseReference={setComparisonSettingId}
                      saveCurrent={openSaveSettingDialog}
                      loadReference={() => {
                        const name = referenceLabel;
                        if (reference && window.confirm(`‘${name}’을 불러오면 편집 중인 세팅이 교체됩니다. 불러올까요?`))
                          restoreSnapshot(structuredClone(reference), name);
                      }}
                      skills={unifiedSimulation?.skills ?? {}}
                      motionSkills={visibleSkills}
                      motionGems={motionGems(gems, sharedCombatSnapshot.partTwo)}
                      selected={selectedName}
                      select={selectName}
                      move={sharedCombatSnapshot.moveSpeedPercent}
                      speed={sharedCombatSnapshot.attackSpeedPercent}
                    >
                      {classEngraving && (
                        <PinnaclePicker
                          profile={character}
                          starter={starterForGrid(classEngraving,arkGridShorthand)}
                          chooseStarter={chooseStarter}
                          compare={() => toolRef.current?.("프리셋 비교")}
                          applied={appliedStarter?.after === character && appliedStarter.afterGems === gems ? {
                            report: appliedStarter.report,
                            undo: () => {
                              restoreSnapshot(appliedStarter.before, "프리셋 적용 전");
                              setAppliedStarter(undefined);
                            },
                          } : undefined}
                        />
                      )}
                    </ResultRail>
                    {screen==="전투 세팅" ? (
                      <>
                      <BattleEditor
                        openTool={tool => toolRef.current?.(tool)}
                        profile={character}
                        common={sharedCombatSnapshot.partTwo}
                        change={setCharacter}
                        skills={visibleSkills}
                        selected={selectedName}
                        select={selectName}
                        updateSkill={updateSkill}
                        gems={gems}
                        setGems={setGems}
                        add={(id) => setVisibleSkillIds((ids) => [...ids, id])}
                        remove={removeBattleSkill}
                        style={classEngraving}
                        switchStyle={switchCombatStyle}
                      />
                      </>
                    ) : screen==="장비·성장" ? (
                      <GrowthEditor
                        profile={character}
                        change={setCharacter}
                        common={sharedCombatSnapshot.partTwo}
                      />
                    ) : screen === "세팅 비교" || screen === "AI 상담" ? (
                      <SettingComparison
                        consultOnly={screen==="AI 상담"}
                        tools={<div className="dps-tools">
                          {(["보석 효율","특성 1P","프리셋 비교","공유 URL"] as const)
                            .filter(t => t !== "프리셋 비교" || classEngraving === "절정")
                            .map(t => <button key={t} onClick={() => toolRef.current?.(t)}>{t === "공유 URL" ? "공유 링크 관리" : t}</button>)}
                        </div>}
                        current={liveSetting()!}
                        original={base}
                        save={openSaveSettingDialog}
                        ready={plansFor === character.name && !!base}
                        reference={reference}
                        choices={comparisonChoices}
                        selectedId={referenceId}
                        select={setComparisonSettingId}
                        openCycle={() => setScreen("사이클 분석")}
                      >
                        <FreeOptimizer
                          consultOnly={screen==="AI 상담"}
                          report={{data:combatLog,attach:attachLog,draft:consultDraft.current,
                            checkDragonCpm,sampleSettingCpm,checkTurn,build:reportBuild,
                            applyCooldowns:(code,skills)=>{
                              setPresetCooldowns(prev=>{
                                const setting=cooldownSetting(prev,code);
                                return {...prev,[code]:{...setting,skills:{...setting.skills,...skills}}};
                              });
                            },
                            current:isJeoljeong222 && arkGridShorthand === '222' ? target222:undefined,
                            effective:actualDragonCpm,
                            apply:checkDragonCpm ? value=>{
                              setCustom222(true);
                              setManualCycleCpm(String(value));
                              setCycleDurationMode("manual");
                            }:undefined}}
                          openConsult={()=>{
                            setScreen("AI 상담");
                            requestAnimationFrame(()=>document.getElementById("consult-question")?.scrollIntoView({block:"center"}));
                          }}
                          starterPreview={(code,mode)=>{
                            const plan=prepareStarter(code,mode);
                            if(!plan)return {error:"질서 해·달·별 코어의 등급과 포인트를 먼저 설정해 주세요."};
                            const {active,result}=plan;
                            if(spentPoints(active)>MAX_SKILL_POINTS)return {error:"스킬 포인트가 483P를 초과해 적용할 수 없어요."};
                            return {
                              skills:active.filter(s=>s.level>=7 || FIXED_LEVEL_ONE_SKILLS.has(s.name)).map(s=>s.name+" "+s.level).join(" · "),
                              gems:result.gems.length,
                              notes:[...(isControlPreset(code) ? [presetTradeoffs[code][0]] : []),...result.notes],
                              apply:()=>{chooseStarter(code,mode);setScreen("전투 세팅");},
                            };
                          }}
                          key={JSON.stringify([character.name, classEngraving, cycle, cycleDurationMode,
                            manualCycleSeconds, manualCycleCpm, fractionalCasts, cycleSkillRatioSettings, allCycleBackAttack,
                            allCycleCooldown, backAttackInput, presetCooldowns, visibleSkillIds, gems,
                            criticalRateSynergyEnabled, criticalRateSynergyValue,
                            attackMoveSpeedSynergyEnabled, attackMoveSpeedSynergyValue])}
                          profile={character}
                          style={classEngraving}
                          base={expectedDps}
                          score={scoreFreeSetting}
                          inspect={(p,crit,raid,back)=>inspectFreeSetting(p,gems,crit,raid,back)}
                          activeNames={new Set(cycleSkillCards.map(s => s.name))}
                          apply={p => {
                            restoreSavedCycleRef.current = true;
                            setCharacter(p);
                          }}
                        />
                      </SettingComparison>
                    ) : (
                      <CycleSummary
                        motion={{
                          skills: visibleSkills,
                          attackSpeed: sharedCombatSnapshot.attackSpeedPercent,
                          gems: motionGems(gems, sharedCombatSnapshot.partTwo),
                          cycle: {
                            seconds: cycleSeconds,
                            entries: cycleBuilderMode === "sequence" ? cycle : [],
                            uses: cycleDamageRows,
                            paired: isJeoljeong222,
                            dragonCount: cycleDamageRows.find((r) => r.skillName === "적룡포")?.count ?? 0,
                          },
                        }}
                        dps={expectedDps}
                        seconds={cycleSeconds}
                        damage={cycleTotalDamage}
                      />
                    )}
                  </>
                ) : null}


                {screen === "사이클 분석" && sharedCombatSnapshot?.partTwo ? (
                  <>

                    <section
                      id="cycle-editor"
                      tabIndex={-1}
                      className="cycle-builder cycle-panel"
                    >
                      <div className="section-heading">
                        <div>
                          <h2>{cycleBuilderMode === "count" ? "스킬 사용 횟수" : "스킬 사용 순서"}</h2>
                          <small>
                            {cycleBuilderMode === "count" ? "스킬별 사용 횟수를 입력하세요." : "같은 구간에서 스킬을 끌거나 화살표로 순서를 바꾸세요."}
                          </small>
                        </div>
                      </div>
                      <div className="cycle-add">
                        <div className="cycle-selection-controls">
                          <select
                            aria-label="스킬 프리셋 선택"
                            value={cyclePresetId}
                            onChange={(event) => {
                              manualCycleEditRef.current = true;
                              const preset = availableCyclePresets.find(
                                (candidate) => candidate.id === event.target.value,
                              );
                              if (preset && !fitsCycle(preset)) {
                                setMessage("사이클 적용 시 스킬 포인트가 483P를 초과합니다.");
                                return;
                              }
                              setCyclePresetId(event.target.value);
                              if (!preset) return;
                              const available = new Map(
                                styleSkills.map((skill) => [
                                  skill.name,
                                  skill.id,
                                ]),
                              );
                              setVisibleSkillIds((current) => [
                                ...current,
                                ...preset.entries
                                  .map((entry) => available.get(entry.skillName))
                                  .filter(
                                    (skillId): skillId is string =>
                                      skillId !== undefined &&
                                      !current.includes(skillId),
                                  ),
                              ]);
                              const presetCycle = preset.entries
                                .filter((entry) =>
                                  available.has(entry.skillName),
                                )
                                .map((entry, index) => ({
                                  ...entry,
                                  section: normalizeCycleSection(entry),
                                  id: entry.id ?? crypto.randomUUID(),
                                  useCount: entry.useCount ?? 1,
                                }));
                              const missingSkillCount =
                                preset.entries.filter(
                                  (entry) => !available.has(entry.skillName),
                                ).length;
                              const countEntries = (preset.calculationEntries ?? preset.entries)
                                .filter((entry) => available.has(entry.skillName))
                                .map((entry) => ({
                                  ...entry,
                                  section: undefined,
                                  id: entry.id ?? crypto.randomUUID(),
                                  useCount: entry.useCount ?? 1,
                                }));
                              setSequenceCycle(presetCycle.map((entry) => ({ ...entry, useCount: 1 })));
                              setCountCycle(groupCycleEntriesByUsage(countEntries));
                              setCycleBuilderMode(classEngraving === "절제" || preset.builderMode === "count" ? "count" : "sequence");
                              setSequenceCycleBackup(null);
                              setCountModeBaselineSignature(null);
                              if (preset.manualSeconds === undefined) setCycleDurationMode(preset.id==="jeoljeong-222" && custom222 ? "manual" : "guideline");
                              if (preset.manualSeconds !== undefined) {
                                setCycleDurationMode("manual");
                                setManualCycleSeconds(preset.manualSeconds);
                              }
                              setMessage(
                                missingSkillCount
                                  ? `'${preset.label}'을 불러왔지만 현재 캐릭터에 없는 스킬 ${missingSkillCount}개를 제외했습니다.`
                                  : `'${preset.label}'을 불러왔습니다.`,
                              );
                            }}
                          >
                            <option value="">프리셋 불러오기</option>
                            {cyclePresets.map((preset) => (
                              <option value={preset.id} key={preset.id}>
                                {preset.label}
                              </option>
                            ))}
                            {userCyclePresets.length ? (
                              <optgroup label="내 스킬 프리셋">
                                {userCyclePresets.map((preset) => (
                                  <option value={preset.id} key={preset.id}>
                                    {preset.label}
                                  </option>
                                ))}
                              </optgroup>
                            ) : null}
                          </select>
                          <div className="cycle-preset-actions">
                            <button
                              type="button"
                              onClick={saveCurrentCyclePreset}
                            >
                              스킬 프리셋 저장
                            </button>
                            <button
                              type="button"
                              onClick={deleteSelectedCyclePreset}
                              disabled={
                                !userCyclePresets.some(
                                  (preset) => preset.id === cyclePresetId,
                                )
                              }
                            >
                              프리셋 삭제
                            </button>
                          </div>
                          <div className="cycle-section-skill-row">
                            <select
                              aria-label="사이클 구간"
                              value={cycleSection}
                              disabled={cycleBuilderMode === "count"}
                              onChange={(event) =>
                                setCycleSection(event.target.value as CycleSection)
                              }
                            >
                              <option value="encounter">조우 사이클(선택)</option>
                              <option value="repeat-flurry">난무 사이클</option>
                              {isJeoljeong222 ? (
                                <option value="repeat-flurry-2">난무 사이클 2</option>
                              ) : null}
                              <option value="repeat-focus">집중 사이클</option>
                            </select>
                            <select
                              aria-label="사이클 스킬 추가"
                              value={cycleSkill}
                              onChange={(event) => {
                              const selectedSkill = event.target.value;
                              setCycleSkill("");
                              if (!selectedSkill) return;
                              if (
                                cycleBuilderMode === "sequence" &&
                                !isSequenceSkillAllowedInSection(selectedSkill, cycleSection)
                              ) {
                                setMessage("해당 스킬은 선택한 사이클 구간에 배치할 수 없습니다.");
                                return;
                              }
                              manualCycleEditRef.current = true;
                              setActiveCycle((value) => {
                                const next = [
                                  ...value,
                                  {
                                    id: crypto.randomUUID(),
                                    skillName: selectedSkill,
                                    azureDragon: false,
                                    yeongaSimGong: false,
                                    useCount: 1,
                                    section: cycleSection,
                                  },
                                ];
                                return cycleBuilderMode === "count"
                                  ? groupCycleEntriesByUsage(next)
                                  : next;
                              });
                              }}
                            >
                              <option value="">스킬 선택</option>
                              {cycleSkills
                                .filter(
                                  (skill) =>
                                    cycleBuilderMode !== "sequence" ||
                                    cycleSection === "encounter" ||
                                    isSequenceSkillAllowedInSection(skill.name, cycleSection),
                                )
                                .map((skill) => (
                                  <option value={skill.name} key={skill.id}>
                                    {skill.name}
                                  </option>
                                ))}
                            </select>
                          </div>
                        </div>
                        <div className="cycle-duration-controls">
                          <label className="cycle-duration-option">
                            <input
                              type="checkbox"
                              checked={cycleDurationMode === "guideline"}
                              disabled={guidelineCycleSeconds === null}
                              onChange={() => {
                                if(isJeoljeong222)setCustom222(false);
                                setCycleDurationMode("guideline");
                              }}
                            />
                              <span>{isJeoljeong222 ? "기본 CPM" : "예상 사이클 시간"}</span>
                              <strong>
                              {isJeoljeong222
                                ? `${guidelineCycleCpm?.toFixed(2) ?? "-"} CPM`
                                : guidelineCycleSeconds === null
                                  ? "내부 지침 미등록"
                                  : `${guidelineCycleSeconds.toFixed(2)}초`}
                            </strong>
                          </label>
                          <label className="cycle-duration-option">
                            <input
                              type="checkbox"
                              checked={cycleDurationMode === "manual"}
                              disabled={false}
                              onChange={() => {
                                if(isJeoljeong222)setCustom222(true);
                                setCycleDurationMode("manual");
                              }}
                            />
                            <span>{isJeoljeong222 ? "선택 CPM" : "선택 사이클 시간"}</span>
                            <input
                              aria-label={isJeoljeong222 ? "선택 CPM" : "선택 사이클 시간(초)"}
                              type="number"
                              min={isJeoljeong222 ? "1" : "0"}
                              max={isJeoljeong222 ? "10" : undefined}
                              step={isJeoljeong222 ? "0.01" : "0.1"}
                              value={isJeoljeong222 ? manualCycleCpm : manualCycleSeconds}
                              disabled={cycleDurationMode !== "manual"}
                              onChange={(event) => {
                                if (isJeoljeong222) {
                                  const value = Number(event.target.value);
                                  if (event.target.value === "" || (value >= 1 && value <= 10)) {
                                    setManualCycleCpm(event.target.value);
                                  }
                                } else {
                                  setManualCycleSeconds(event.target.value);
                                }
                              }}
                            />
                            <em>{isJeoljeong222 ? "CPM" : "초"}</em>
                          </label>
                          <fieldset
                            className="cycle-builder-mode-options"
                            aria-label="사이클 구성 방식"
                          >
                            <label
                              className="cycle-builder-mode-option"
                              data-tooltip="스킬을 실제 사용 순서대로 배치하고 이동할 수 있는 방식입니다."
                            >
                              <input
                                type="radio"
                                name="cycle-builder-mode"
                                value="sequence"
                                checked={cycleBuilderMode === "sequence"}
                                disabled={classEngraving === "절제"}
                                onChange={() =>
                                  switchCycleBuilderMode("sequence")
                                }
                              />
                              <span>사이클 방식</span>
                            </label>
                            <label
                              className="cycle-builder-mode-option"
                              data-tooltip="동일한 스킬과 버프 조합을 묶어 사용 횟수로 계산하는 방식입니다."
                            >
                              <input
                                type="radio"
                                name="cycle-builder-mode"
                                value="count"
                                checked={cycleBuilderMode === "count"}
                                onChange={() => switchCycleBuilderMode("count")}
                              />
                              <span>횟수 방식</span>
                            </label>
                          </fieldset>
                          <button
                            type="button"
                            className="cycle-clear-button"
                            onClick={() => {
                              manualCycleEditRef.current = true;
                              setCyclePresetId("");
                              setActiveCycle([]);
                            }}
                            disabled={cycle.length === 0}
                          >
                            전체 스킬 제거
                          </button>
                        </div>
                      </div>
                      {isJeoljeong222 && (
                        <div className="cycle-precision">
                          <label>
                            <input type="checkbox" checked={fractionalCasts}
                              onChange={e => setFractionalCasts(e.target.checked)} />
                            소수점 횟수 반영
                          </label>
                          <span>
                            {actualDragonCpm!=null && <>목표 {target222.toFixed(2)} · 적룡포 계산 {actualDragonCpm.toFixed(2)} CPM · </>}
                            {fractionalCasts ? "마지막 반복은 남은 비율만큼 계산해요." : "마지막 미완료 반복을 제외해요. 조우는 유지해요."}
                          </span>
                        </div>
                      )}
                      {sequenceDpsCycle?.standard && cycleDurationMode === "guideline" && (
                        <p className="cycle-note">
                          적룡포 쿨타임 {sequenceDpsCycle.standard.period.toFixed(2)}초 × {sequenceDpsCycle.standard.count}회
                          {sequenceDpsCycle.seconds > sequenceDpsCycle.standard.period * sequenceDpsCycle.standard.count && " · 적룡필살 쿨타임까지 대기"}
                          {" "}· 다른 스킬의 쿨 부족은 아래 시전 내역에서 확인하세요.
                        </p>
                      )}
                      {cycleBuilderMode === "sequence" ? (
                        <div className="cycle-section-panels" data-cycle-section-panels>
                          <div className="cycle-key">
                            <span data-stance="flurry">난무</span>
                            {classEngraving !== "절제" && (
                              <>
                                <span data-stance="focus">집중</span>
                                <span><b>청</b>청룡진</span>
                                <span><b>연</b>연가심공</span>
                              </>
                            )}
                          </div>
                          {cycle.some((entry) => !entry.section) ? (
                            <section className="cycle-section-panel cycle-section-panel-unclassified">
                              <div className="cycle-section-panel-heading">
                                <strong>
                                  {selectedCyclePreset?.id === "jeoljeong-222"
                                    ? "연격"
                                    : "미분류 기존 카드"}
                                </strong>
                                <span>
                                  {selectedCyclePreset?.id === "jeoljeong-222"
                                    ? "기존 사이클 순서를 유지합니다."
                                    : "구간을 지정하면 해당 그리드로 이동합니다."}
                                </span>
                              </div>
                              <div className="cycle-list sequence-mode">
                                {cycle.filter((entry) => !entry.section).map(renderCycleCard)}
                              </div>
                            </section>
                          ) : null}
                          {sequenceSections
                            .filter(({ key }) => !(key === "repeat-focus" && classEngraving === "절제"))
                            .map(({ key, label, required }) => {
                              const entries = cycle.filter((entry) => entry.section === key);
                              return (
                                <section className="cycle-section-panel" data-cycle-section={key} key={key}>
                                  <div className="cycle-section-panel-heading">
                                    <strong>
                                      {label}
                                      <small>{entries.length}회</small>
                                    </strong>
                                    {entries.length === 0 ? <span>{required || isJeoljeong222 ? "이 구간에 스킬을 추가하세요." : "선택 구간"}</span> : null}
                                  </div>
                                  <div className="cycle-list sequence-mode">
                                    {entries.map(renderCycleCard)}
                                  </div>
                                </section>
                              );
                            })}
                        </div>
                      ) : cycle.length ? (
                        <div className="cycle-list count-mode">
                          {cycle.map(renderCycleCard)}
                        </div>
                      ) : (
                        <p className="empty-copy">
                          전투 사이클에 사용할 스킬을 추가하세요.
                        </p>
                      )}
                    </section>

                    <CycleReport
                      skills={visibleSkills}
                      rows={cycleDamageRows}
                      log={castLog}
                      overrides={cycleSkillRatioSettings}
                      canYeonga={sharedCombatSnapshot.partTwo.combatRules.yeonga && sharedCombatSnapshot.partTwo.combatRules.gauge}
                      updateCount={(name, key, value) => setCycleSkillRatioSettings(prev => ({
                        ...prev,
                        [name]: {
                          ...(prev[name] ?? {
                            backAttackRate: allCycleBackAttackRate,
                            cooldownRate: allCycleCooldownRate,
                          }),
                          [key]: value,
                        },
                      }))}
                    />
                  </>
                ) : null}
</>)
          ) : (
            <section className="empty-start">
              <h1>로스트아크 창술사 · 트레이서 DPS 계산기</h1>
              <p>캐릭터명을 검색하고 현재 장비로 프리셋별 DPS를 비교해 보세요.</p>
              <p>트레이서는 셀레 111·333과 퀘이사 111·222·333을 지원해요. 사이클 분석에서 한 주기의 기준 스킬과 시간을 바꿀 수 있어요.</p>
              <p>창술사는 절정·절제 세팅 비교와 AI 상담을 지원해요.</p>
              {restoringProfile && <p role="status">저장한 세팅을 불러오는 중…</p>}
              {!restoringProfile && <ImportPrevious />}
            </section>
          )}
        </>
      ) : null}
      {saveDialogOpen && character ? (
        <div
          className="setting-save-backdrop"
          role="presentation"
          onMouseDown={() => setSaveDialogOpen(false)}
        >
          <form
            className="setting-save-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="setting-save-dialog-title"
            onMouseDown={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              saveCurrentSetting();
            }}
          >
            <div>
              <h2 id="setting-save-dialog-title">현재 세팅 저장</h2>
              <p>
                장비, 각인, 아크패시브, 보석, 도핑, 전투 사이클과 비율을 현재
                상태 그대로 저장합니다.
              </p>
            </div>
            <label>
              <span>세팅 이름</span>
              <input
                autoFocus
                value={saveSettingName}
                onChange={(event) => setSaveSettingName(event.target.value)}
                placeholder={`${character.name} 세팅`}
                maxLength={40}
              />
            </label>
            <label>
              <span>기존 세팅</span>
              <select
                value={saveOverwriteId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setSaveOverwriteId(nextId);
                  const selected = savedSettings.find(
                    (setting) => setting.id === nextId,
                  );
                  if (selected) setSaveSettingName(selected.name);
                }}
              >
                <option value="">새 세팅으로 저장</option>
                {savedSettings.map((setting) => (
                  <option value={setting.id} key={setting.id}>
                    {setting.name} · {setting.savedAt}
                  </option>
                ))}
              </select>
            </label>
            {saveOverwriteId ? (
              <p className="setting-save-overwrite-note">
                선택한 기존 세팅의 전체 스냅샷을 현재 상태로 덮어씁니다.
              </p>
            ) : null}
            <div className="setting-save-actions">
              <button
                type="button"
                onClick={() => setSaveDialogOpen(false)}
              >
                취소
              </button>
              <button type="submit">
                {saveOverwriteId ? "덮어쓰기" : "저장"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      <footer className="site-attribution" aria-label="서비스 출처 안내">
        <p>This site is not associated with Smilegate RPG &amp; Smilegate Stove.</p>
        <p>Data based on Lostark Open API.</p>
        <details>
          <summary>이용 통계 설정</summary>
          <p>방문·재방문, 화면 표시 시간, 검색·프리셋 적용·GPT 상담 횟수를 집계합니다. 브라우저에 방문 날짜와 매일 바뀌는 임의 번호를 저장합니다. 검색·편집·저장 시 코어, 보석, 스킬·트포, 각인·슬롯, 특성 분포도 집계합니다. 중복 제거를 위해 서버와 캐릭터명을 일별 해시로 변환해 전송합니다. 다음 날 집계 후 해시를 지우고 분포는 30일간 보관합니다. 이름 원문·장비·전분·상담 내용은 통계에 보내지 않습니다.</p>
          <label>
            <input type="checkbox" checked={noUsage} onChange={e=>disableUsage(setUsageDisabled(e.target.checked))} />
            이 브라우저에서 통계 수집 끄기
          </label>
        </details>
      </footer>
    </main>
  );
}
