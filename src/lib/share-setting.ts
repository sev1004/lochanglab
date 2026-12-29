import type { SavedSettingSnapshot } from "../app/setting-types.ts";
import { spentPoints, MAX_SKILL_POINTS } from "../domain/combat/skill-budget.ts";

const maxBytes = 2_000_000;
const limit = 120_000;
const forbidden = /^(?:__proto__|prototype|constructor|authorization|apiKey|token|secret|password)$/i;
export async function encodeSetting(input: SavedSettingSnapshot) {
  const {alternateStyle, sequenceCycleBackup, comparisonSummary, character, ...setting} = input;
  const {profile, equipment, engravings, skills, avatars, arkGrid, arkPassive} = character.raw;
  const raw = {
    apiVersion:11, profile: { Stats: profile?.Stats, CharacterClassName: character.className, CharacterName: character.name },
    equipment, engravings, avatars, arkGrid, arkPassive,
    skills: skills?.map(({Name, Level, DamageGem, HasteGem, Tripods}) => ({
      Name, Level, DamageGem, HasteGem,
      Tripods:Tripods?.map(({Name,Tier,Slot,IsSelected,Level}) => ({Name,Tier,Slot,IsSelected,Level})),
    })),
  };
  const blob = new Blob([JSON.stringify({...setting,character:{...character, characterImage:null,raw}},
    (key, value) => forbidden.test(key) ? undefined : value)]);
  if (blob.size > maxBytes) throw Error("공유 용량 초과");
  const bytes = new Uint8Array(await new Response(blob.stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const value = btoa(Array.from(bytes, b => String.fromCharCode(b)).join("")).replaceAll("+","-").replaceAll("/","_").replace(/=+$/, "");
  if (value.length > limit) throw Error("공유 용량 초과");
  return "v1." + value;
}

export async function decodeSetting(value: string): Promise<SavedSettingSnapshot> {
  if (value.length > limit + 3 || !/^v1\.[\w-]+$/.test(value)) throw Error("잘못된 링크");
  const binary = atob(value.slice(3).replaceAll("-","+").replaceAll("_","/"));
  const reader = new Blob([Uint8Array.from(binary,c => c.charCodeAt(0))]).stream()
    .pipeThrough(new DecompressionStream("gzip")).getReader();
  let size = 0;
  const chunks: BlobPart[] = [];
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > maxBytes) { await reader.cancel(); throw Error("공유 용량 초과"); }
    chunks.push(new Uint8Array(chunk.value));
  }
  const snapshot: SavedSettingSnapshot = JSON.parse(await new Blob(chunks).text(), (key,v) => {
    if (forbidden.test(key) || (typeof v === "number" && !Number.isFinite(v))) throw Error("잘못된 값");
    if (typeof v === "string" && /^(icon|image|characterImage)$/i.test(key) &&
        !/^(https:\/\/cdn-lostark\.game\.onstove\.com\/|\/(?!\/))/.test(v)) return null;
    return v;
  });
  const p = snapshot.character;
  if (!p?.partTwo || typeof p.name !== "string" || !p.raw?.profile ||
      !p.combat || !p.arkPassive || !snapshot.cycleSkillRatioSettings ||
      ![p.skills,p.equipment,p.arkGrid?.cores,p.stats,p.engravingDetails,p.gems,p.avatars,
        snapshot.visibleSkillIds,snapshot.gems,snapshot.cycle,snapshot.sequenceCycle ?? [],snapshot.countCycle ?? []]
        .every(x => Array.isArray(x) && x.length <= 300) ||
      p.skills.length > 60 || snapshot.gems.length > 11 ||
      p.skills.some(s => !Array.isArray(s.tripods) || typeof s.name !== "string") ||
      spentPoints(p.skills.filter(s => snapshot.visibleSkillIds.includes(s.id))) > MAX_SKILL_POINTS ||
      [...snapshot.cycle,...snapshot.sequenceCycle ?? [],...snapshot.countCycle ?? []]
        .some(x => !Number.isFinite(x.useCount) || x.useCount > 10000 || x.useCount < 0))
    throw Error("잘못된 세팅");
  return snapshot;
}

function settingEndpoint() {
  const base = process.env.NEXT_PUBLIC_SETTING_ADVISOR_URL ||
    (["localhost","127.0.0.1"].includes(location.hostname) ? "http://127.0.0.1:8788" : "");
  if (!base) throw Error("공유 서버 미설정");
  return base.replace(/\/$/,"") + "/v1/settings";
}

export async function createShortLink(token:string) {
  const response = await fetch(settingEndpoint(),{
    method:"POST", body:token, signal:AbortSignal.timeout(8000), credentials:"omit",
  });
  if (!response.ok) throw Error("공유 저장 실패");
  const {id} = await response.json();
  if (!/^[0-9a-f]{32}$/.test(id)) throw Error("공유 주소 오류");
  return location.origin + location.pathname + "#s=" + id;
}

export async function resolveSetting(link:string) {
  // Never make requests to a pasted host. Only the fragment identifies the setting.
  const hash = link.slice(link.indexOf("#"));
  if (hash.startsWith("#setting=")) return decodeSetting(hash.slice(9));
  if (!/^#s=[a-f0-9]{32}$/.test(hash)) throw Error("잘못된 공유 주소");
  const response = await fetch(settingEndpoint()+"/"+hash.slice(3),{signal:AbortSignal.timeout(8000),credentials:"omit"});
  if (!response.ok) throw Error("만료되었거나 찾을 수 없는 세팅");
  const {token} = await response.json();
  return decodeSetting(token);
}

// A portable reference for authoring presets. Exclude identities, item IDs and raw tooltips.
export function presetReference(s:SavedSettingSnapshot) {
  const p = s.character;
  return {
    version:1,
    style:p.simulatedStyle ?? p.arkPassive.title,
    grid:p.arkGrid.shorthand,
    cores:p.arkGrid.cores.map(({name,grade,point})=>({name,grade,point})),
    gridEffects:p.arkGrid.effects.map(({name,level})=>({name,level})),
    stats:p.arkPassive.stats?.map(({name,level})=>({name,points:level})),
    skills:p.skills.filter(x=>s.visibleSkillIds.includes(x.id)).map(x=>({
      name:x.name, level:x.level, tripods:x.tripods.map(t=>t.name), defaultTripod:!!x.defaultTripod,
    })),
    gems:s.gems.map(({skill,slot,level})=>({skill,slot,level})),
    engravings:p.engravingDetails.map(x=>({
      name:x.name, grade:x.apiGrade ?? x.grade, level:x.apiLevel ?? x.level, slot:x.enhanceLevel,
    })),
    mode:s.cycleBuilderMode,
    cycle:s.cycle.map(({section,skillName,azureDragon,yeongaSimGong,useCount})=>
      ({section,skillName,azureDragon,yeongaSimGong,useCount})),
    durationMode:s.cycleDurationMode, seconds:s.manualCycleSeconds, cpm:s.manualCycleCpm,
    fractionalCasts:s.fractionalCasts, rates:s.cycleSkillRatioSettings,
    allBack:s.allCycleBackAttack, backRate:s.allCycleBackAttackRate,
    allCooldown:s.allCycleCooldown, cooldownRate:s.allCycleCooldownRate, presetCooldowns:s.presetCooldowns,
  };
}
