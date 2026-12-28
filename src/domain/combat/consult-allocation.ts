import type { CharacterProfile } from "../character/character-mapper.ts";
import type { Change, Plan } from "./free-optimizer.ts";
import { setEngravingStage, supportsEngraving } from "./part-two-loadout.ts";

const names = ["치명", "특화", "신속", "기량"];
export function allocationScope(question: string) {
  const stats = names.filter(name => question.includes(name));
  const slots = /슬롯.*(?:서폿|서포터|공증)|(?:서폿|서포터|공증).*슬롯|각인\s*(?:슬롯|강화|배치|순서|위치)|슬롯\s*각인|슬롯.*(?:배치|비교|추천|변경|바꿔|효율|강화)|^슬롯$/.test(question);
  if (!slots || /대신|교체|미장착|트포|트라이포드|보석/.test(question)) return null;
  if (!stats.length && !/특성|스탯|스텟/.test(question)) return [];
  return stats.length >= 2 ? stats : names;
}

// A slot's enhancement stays in place. Each book keeps its own relic level.
// Equal enhancements are interchangeable, so visit each allocation only once.
function slotChanges(profile: CharacterProfile) {
  const items = profile.engravingDetails;
  if (items.length > 5) throw Error("각인 슬롯 수를 확인해 주세요.");
  const movable = items.flatMap((e,i) => {
    const level = e.apiLevel ?? e.level;
    const slot = e.enhanceLevel;
    return supportsEngraving(e.name) && (e.apiGrade ?? e.grade) === "유물" &&
      Number.isInteger(level) && level >= 0 && level <= 4 &&
      slot != null && Number.isInteger(slot) && slot >= 0 && slot <= 7
      ? [{ i, item:e, level, slot }] : [];
  });
  const changes: Change[] = [];
  const remaining = new Map<number,number>();
  for (const {slot} of movable) remaining.set(slot,(remaining.get(slot) ?? 0)+1);
  const assigned: number[] = [];
  function visit() {
    if (assigned.length < movable.length) {
      for (const [slot,count] of remaining) {
        if (!count) continue;
        remaining.set(slot,count-1);
        assigned.push(slot);
        visit();
        assigned.pop();
        remaining.set(slot,count);
      }
      return;
    }
    if (assigned.every((s,i) => s === movable[i].slot)) return;
    const next = [...items];
    const free = movable.filter((m,i) => m.slot !== assigned[i]);
    movable.forEach((m,i) => {
      if (assigned[i] === m.slot) return;
      const pos = free.findIndex(x => x.slot === assigned[i]);
      const [destination] = free.splice(pos,1);
      next[destination.i] = setEngravingStage(m.item,m.level,destination.slot);
    });
    changes.push({
      group:"각인", from:"장착 각인", to:"슬롯 재배치",
      text:movable.map(({i,slot}) => next[i].name+" +"+slot).join(" · "),
      apply:q => ({ ...q, engravingDetails:next, engraving:next[0].name, engravings:next.map(e=>e.name) }),
    });
  }
  visit();
  return {changes, fixed:items.length-movable.length};
}

export const allocationNames = ["특성만","슬롯만","동시 변경"] as const;
export async function compareAllocations(
  profile:CharacterProfile, candidates:Change[], scope:string[],
  score:(p:CharacterProfile)=>number, signal:AbortSignal, exact?: Change[],
) {
  const stats = exact ? exact.filter(c=>c.group==="특성") : candidates.filter(c => c.group==="특성" && scope.includes(c.from) && scope.includes(c.to));
  const slots = exact ? {changes:exact.filter(c=>c.group==="각인" && !c.book),fixed:0} : slotChanges(profile);
  const ranking: {label:string; dps:number}[] = [];
  const highest = Math.max(...profile.engravingDetails.map(e=>e.enhanceLevel ?? 0));
  const twoLevels = new Set(profile.engravingDetails.map(e=>e.enhanceLevel)).size === 2;
  const topNames = (p:CharacterProfile) => p.engravingDetails.filter(e=>e.enhanceLevel===highest).map(e=>e.name).join(" · ")+" +"+highest;
  const best:Array<Plan | undefined> = [undefined,undefined,undefined];
  let checked=0, last=performance.now();
  for (const stat of [undefined,...stats]) {
    const base = stat ? stat.apply(profile) : profile;
    for (const slot of [undefined,...slots.changes]) {
      if (!stat && !slot) continue;
      if (performance.now()-last>24) {
        await new Promise(resolve=>setTimeout(resolve,0));
        last=performance.now();
      }
      signal.throwIfAborted();
      const candidate=slot ? slot.apply(base) : base;
      const dps=score(candidate);
      if (!Number.isFinite(dps) || dps<=0) continue;
      checked++;
      if (!stat) ranking.push({
        label:twoLevels ? topNames(candidate) : slot!.text,
        dps,
      });
      const index=stat ? slot ? 2 : 0 : 1;
      if (dps > (best[index]?.dps ?? 0)) {
        best[index]={profile:candidate,dps,changes:[...(stat?[stat]:[]),...(slot?[slot]:[])]};
      }
    }
  }
  if (ranking.length) ranking.unshift({label:twoLevels ? topNames(profile)+" (현재)" : "현재 배치",dps:score(profile)});
  return {best,checked,fixed:slots.fixed,ranking:ranking.sort((a,b)=>b.dps-a.dps)};
}


// Each comparison keeps the dealer's current points, skills, cycle and manual synergies.
export async function supportSlotCases(
  profile:CharacterProfile, score:(p:CharacterProfile)=>number, signal:AbortSignal,
) {
  const support=profile.support;
  if (!support) return [];
  const cases: {label:string; candidate:CharacterProfile}[]=[];
  if (support.skills.some(s=>(s.gain??0)>0)) {
    for (const enabled of [true,false]) {
      cases.push({
        label:enabled?"공증 100%":"공증만 끔",
        candidate:{...profile,support:{...support,enabled:{...support.enabled,attack:enabled},
          uptime:{...support.uptime,attack:enabled?100:0}}},
      });
    }
  }
  cases.push({label:"서폿 제외",candidate:{...profile,support:undefined}});
  const rows=[];
  for (const {label,candidate} of cases) {
    signal.throwIfAborted();
    const baseline=score(candidate);
    if (!Number.isFinite(baseline)||baseline<=0) continue;
    const {ranking}=await compareAllocations(candidate,[],[],score,signal);
    if (ranking.length) rows.push({label,baseline,ranking});
  }
  return rows;
}
