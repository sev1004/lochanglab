import type { ReportData } from "../../lib/combat-report.ts";
import { cycleRate } from "./part-two-cycle.ts";

export const rivals = ["333","113","122"] as const;
export const scenarioRates = [70,75,80] as const;
export type Rival = typeof rivals[number];
export type CooldownKey = Rival | "other";
export type CooldownSetting = { base: string; skills: Record<string,string> };
export type CooldownSettings = Partial<Record<CooldownKey,CooldownSetting>>;
export const defaultCooldown: CooldownSetting = {base:"95",skills:{}};

export function cooldownKey(grid?: string | null): CooldownKey {
  return rivals.find(code=>code===grid) ?? "other";
}

// A missing OCR cell inherits the preset rate. A confirmed zero is a real override.
export function reportCooldowns(report: ReportData | undefined, code: CooldownKey) {
  if (!report || code==="other" || report.build!==code) return {};
  return Object.fromEntries(report.rows.filter(row=>row.cool.trim()!=="" &&
    Number.isFinite(+row.cool) && +row.cool>=0 && +row.cool<=100).map(row=>[row.name,row.cool]));
}

export function cooldownSetting(settings:CooldownSettings, code:CooldownKey, report?:ReportData):CooldownSetting {
  const saved = settings[code] ?? defaultCooldown;
  return report?.build===code ? {...saved,skills:{...saved.skills,...reportCooldowns(report,code)}} : saved;
}
export function cooldownValue(setting:CooldownSetting, skill:string) {
  return cycleRate(setting.skills[skill],cycleRate(setting.base,95));
}

export function restoreCooldowns(snapshot: {
  presetCooldowns?:CooldownSettings; allCycleCooldown:boolean; allCycleCooldownRate:string;
  cycleSkillRatioSettings: Record<string,{cooldownRate:string}>;
}, active:CooldownKey):CooldownSettings {
  const rates:CooldownSettings={};
  // Old snapshots described only the active preset. Don't leak its per-skill edits to the others.
  for (const code of [...rivals,"other"] as const) {
    const source=snapshot.presetCooldowns?.[code] ?? (!snapshot.presetCooldowns && code===active ? {
      base:snapshot.allCycleCooldownRate,
      skills:snapshot.allCycleCooldown?{}:Object.fromEntries(Object.entries(snapshot.cycleSkillRatioSettings)
        .map(([name,r])=>[name,r.cooldownRate])),
    }:undefined);
    if(!source) continue;
    const base=cycleRate(source.base,95);
    rates[code]={base:String(base),skills:Object.fromEntries(Object.entries(source.skills??{})
      .map(([name,v])=>[name,String(cycleRate(v,base))]))};
  }
  return rates;
}
