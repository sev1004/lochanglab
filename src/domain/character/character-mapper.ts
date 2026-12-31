import type { CharacterApiResponse } from "@/types/lostark-api";
import { mapEquipment, type EquipmentProfile } from "./equipment-parser.ts";
import { parseCombatStats } from "./combat-stat-parser.ts";
import { engravingIcon } from "../../data/engraving-catalog.ts";
import type { CombatAttributeBaseline } from "@/domain/combat/combat-stat-snapshot";
import {
  mapArkGrid,
  mapArkPassive,
  mapAvatars,
  mapGems,
  mapSkillGems,
  mapSkills,
  type AvatarProfile,
  type ArkGridProfile,
  type ArkPassiveProfile,
  type GemProfile,
  type SkillProfile,
} from "./character-systems-parser.ts";

export type CharacterProfile = {
  support?: ReturnType<typeof import("../combat/support-preview.ts").supportPreview>;
  simulatedStyle?: "절정" | "절제";
  partTwo?: import("../combat/part-two.ts").ManualStats;
  name: string;
  server: string;
  className: string;
  engraving: string;
  level: string;
  characterImage: string | null;
  /** API가 제공하는 표기 전투력. 내부 시뮬레이션 계산에는 사용하지 않는다. */
  apiCombatPower: string | number | null;
  stats: [string, string][];
  equipment: EquipmentProfile[];
  engravings: string[];
  engravingDetails: EngravingProfile[];
  buildName: string;
  skills: SkillProfile[];
  avatars: AvatarProfile[];
  combat: { prowessStat?: number | null; criticalStat: number; specializationStat: number; swiftnessStat: number; dominationStat: number; enduranceStat: number; expertiseStat: number; cooldownReduction?: string; attackSpeed: string; moveSpeed: string; criticalChance: string; attackPower: string };
  gems: GemProfile[];
  arkPassive: ArkPassiveProfile;
  arkGrid: ArkGridProfile;
  initialCriticalStat?: { evolutionT1Level: number; braceletStat: number };
  initialCombatAttributes?: CombatAttributeBaseline;
  combatAttributeBaselineVersion?: number;
  raw: CharacterApiResponse;
};

export type EngravingProfile = {
  name: string;
  grade: "유물" | "전설";
  level: number;
  abilityStoneLevel: number;
  enhanceLevel?: number | null;
  description?: string;
  apiGrade?: string | null;
  apiLevel?: number | null;
  icon: string | null;
};

export function mapCharacterResponse(data: CharacterApiResponse): CharacterProfile {
  const profile = data.profile ?? {};
  const stats = (profile.Stats ?? []).map((stat) => [stat.Type ?? "알 수 없음", stat.Value ?? "-"] as [string, string]);
  const v11 = data.apiVersion === 11 || Boolean(
    (data.engravings && "Effects" in data.engravings) ||
    data.skills?.some(skill => "DamageGem" in skill || "HasteGem" in skill) ||
    data.equipment?.some(item => "EnhanceLevel" in item || "EnchantLevel" in item || "EnhanceTier" in item) ||
    (data.arkPassive && typeof data.arkPassive === "object" && ("Styles" in data.arkPassive || "Stats" in data.arkPassive)) ||
    stats.some(([name]) => name === "기량")
  );
  const engravingItems = v11 ? data.engravings?.Effects ?? [] : data.engravings?.ArkPassiveEffects?.length
    ? data.engravings.ArkPassiveEffects
    : data.engravings?.Engravings ?? [];
  const gems = v11 ? mapSkillGems(data.skills ?? []) : mapGems(data.gems);
  const arkPassive = mapArkPassive(data.arkPassive, v11);
  const arkGrid = mapArkGrid(data.arkGrid, v11);
  const combat = parseCombatStats(profile.Stats ?? []);
  const engravingNameAliases: Record<string, string> = {
    기습: "기습의 대가",
    돌대: "돌격대장",
    저받: "저주받은 인형",
    질증: "질량 증가",
    속속: "속전속결",
    타대: "타격의 대가",
    마효증: "마나 효율 증가",
  };
  const engravingDetails: EngravingProfile[] = engravingItems.map((item) => {
    const descriptionLevel = item.Description?.match(/(?:Lv\.|레벨)\s*(\d+)/i)?.[1];
    const level = "Level" in item && typeof item.Level === "number" ? item.Level : Number(descriptionLevel ?? 0);
    const grade = "Grade" in item && item.Grade === "전설" ? "전설" : "유물";
    const abilityStoneLevel = "AbilityStoneLevel" in item && typeof item.AbilityStoneLevel === "number" ? item.AbilityStoneLevel : 0;
    const rawName = item.Name ?? "이름 없음";
    const name = engravingNameAliases[rawName] ?? rawName;
    return { name, grade, ...(v11 ? {
      description: item.Description, apiGrade: "Grade" in item ? item.Grade ?? null : null,
      apiLevel: "Level" in item ? item.Level ?? null : null,
      enhanceLevel: "EnhanceLevel" in item ? item.EnhanceLevel ?? null : null,
    } : {}), level: v11 ? level : Math.min(4, Math.max(0, level)), abilityStoneLevel: Math.min(4, Math.max(0, abilityStoneLevel)), icon: engravingIcon(name) ?? ("Icon" in item ? item.Icon : null) ?? null };
  });
  const identityText = v11 ? [arkPassive.title, ...arkPassive.effects.map(effect => effect.name)].join(" ") : [...arkPassive.enlightenment, ...arkPassive.effects].map((effect) => `${effect.name} ${effect.description ?? ""}`).join(" ");
  const identity = profile.CharacterClassName === "트레이서"
    ? ["셀레스티얼 보우","퀘이사 프로토콜"].find(s=>identityText.replace(/\s/g,"").includes(s.replace(/\s/g,""))) ?? "트레이서"
    : identityText.includes("절제") ? "절제" : identityText.includes("절정") ? "절정" : engravingItems.some((item) => item.Name?.includes("절제")) ? "절제" : engravingItems.some((item) => item.Name?.includes("절정")) ? "절정" : "직업 각인 미상";
  return {
    partTwo: v11 ? {} : undefined,
    name: profile.CharacterName ?? "이름 없음",
    server: profile.ServerName ?? "서버 미상",
    className: profile.CharacterClassName ?? "직업 미상",
    engraving: engravingItems[0]?.Name ?? "직업 각인 미상",
    level: profile.ItemAvgLevel ?? profile.ItemMaxLevel ?? "-",
    characterImage: profile.CharacterImage ?? null,
    apiCombatPower: profile.CombatPower ?? null,
    stats,
    equipment: mapEquipment(data.equipment ?? [], v11),
    engravings: engravingItems.map((item) => item.Name ?? "이름 없음"),
    engravingDetails,
    buildName: `${identity}${arkGrid.shorthand ? ` ${arkGrid.shorthand}` : ""}`,
    gems,
    skills: mapSkills(data.skills, gems, v11),
    avatars: mapAvatars(data.avatars),
    combat,
    arkPassive,
    arkGrid,
    raw: data,
  };
}
