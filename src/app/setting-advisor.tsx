import type { CharacterProfile } from "../domain/character/character-mapper";
export type Inspect = (profile: CharacterProfile, critSynergy?:number, raid?:import("../domain/combat/consult-speed").RaidSpeedPolicy, back?:number, directComparison?:boolean) => {
  food?: import("../domain/combat/part-two").ManualStats["food"];
  banquet?: number;
  cooldown?: number;
  attack?: number;
  exposure?:import("../domain/combat/consult-practice").Exposure[];
  raidNote?:string;
  configured?:{attackSpeed:number;moveSpeed:number};
  motion?:import("../data/guide-motion").MotionSetup;
  grid?: string | null;
  supportGain?: number;
  gaugeBonus?: number | null;
  context?:string[];
  dps: number; seconds: number; attackSpeed: number; moveSpeed: number;
  crit: number; critDamage: number; skills: {name:string; dps:number}[];
} | null;
export const endpoint = () => {
  const configured = process.env.NEXT_PUBLIC_SETTING_ADVISOR_URL;
  if (typeof location === "undefined") return "";
  if (configured) return configured.replace(/\/$/, "");
  return ["localhost", "127.0.0.1"].includes(location.hostname) ? "http://127.0.0.1:8788" : "";
};
