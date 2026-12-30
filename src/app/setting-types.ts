import type { CharacterProfile } from "../domain/character/character-mapper.ts";
import type { GemProfile } from "../domain/character/character-systems-parser.ts";

// An empty reference means no comparison, including drafts from before explicit selection.
export const ORIGINAL_REFERENCE = "original";

export type CycleSection =
  | "encounter"
  | "repeat-flurry"
  | "repeat-flurry-2"
  | "repeat-focus";
export type CycleEntry = {
  id: string;
  skillName: string;
  azureDragon: boolean;
  yeongaSimGong: boolean;
  useCount: number;
  section?: CycleSection;
};

export type CycleDurationMode = "guideline" | "manual";
export type CycleBuilderMode = "sequence" | "count";

export type CycleSkillRatioSettings = Record<
  string,
  {
    azureCount?: number;
    yeongaCount?: number;
    backAttackRate: string;
    cooldownRate: string;
  }
>;
export type SavedSettingComparisonSummary = {
  rail?: {
    crit: number;
    baseSkill: number;
    power: number;
    skill: number | null;
    rows: Record<string, {
      damage: number;
      cooldown?: number;
      crit: number;
      reference?: number;
      normal?: number[];
      maximized?: number[];
    }>;
  };
  classLabel: string;
  coreLabel: string | null;
  expectedDps: number | null;
  cycleSeconds: number;
  skills: Array<{
    skillName: string;
    damageShare: number;
    averageDamage: number;
    usesPerMinute: number;
  }>;
  finalAttackPower: number;
  baseCriticalRate: number;
  attackSpeedPercent: number;
  moveSpeedPercent: number;
  criticalDamagePercent: number;
  braceletEfficiency: number | null;
  averageBackAttackRate: number;
  averageCooldownRate: number;
};
export type SavedSettingSnapshot = {
  alternateStyle?: SavedSettingSnapshot;
  version?: 2;
  character: CharacterProfile;
  gems: GemProfile[];
  stoneEffects: StoneEffect[];
  avatarGrades: Record<string, string>;
  visibleSkillIds: string[];
  cycle: CycleEntry[];
  sequenceCycle?: CycleEntry[];
  countCycle?: CycleEntry[];
  cycleBuilderMode: CycleBuilderMode;
  sequenceCycleBackup?: CycleEntry[] | null;
  countModeBaselineSignature?: string | null;
  repeatFinisherEnabled?: boolean;
  cyclePresetId: string;
  cycleDurationMode: CycleDurationMode;
  manualCycleSeconds: string;
  manualCycleCpm?: string;
  custom222?: boolean;
  fractionalCasts?: boolean;
  cycleSkillRatioSettings: CycleSkillRatioSettings;
  allCycleBackAttack: boolean;
  allCycleCooldown: boolean;
  allCycleBackAttackRate: string;
  allCycleCooldownRate: string;
  presetCooldowns?: import("../domain/combat/preset-cooldown.ts").CooldownSettings;
  supportRageBuff?: boolean;
  selectedFood?: import("../domain/combat/part-two-attack.ts").AttackFood | "azena" | "none" | "blessing" | "wine";
  mealPercent?: number;
  banquetBuff: boolean;
  blessingFood: boolean;
  wineFood: boolean;
  azenaBuff: boolean;
  vulnerableAttribute: boolean;
  criticalRateSynergyEnabled: boolean;
  criticalRateSynergyValue: string;
  attackMoveSpeedSynergyEnabled: boolean;
  attackMoveSpeedSynergyValue: string;
  flashOrbEnabled: boolean;
  flashOrbStage: string;
  flashOrbUptime: string;
  comparisonSummary?: SavedSettingComparisonSummary;
};
export type SavedSetting = {
  id: string;
  name: string;
  cycle: string[];
  itemLevel: string;
  attackPower: string;
  savedAt: string;
  snapshot?: SavedSettingSnapshot;
};
export type StoneEffect = { engraving: string; level: number };
