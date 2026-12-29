import type { CharacterProfile } from "../character/character-mapper.ts";
import type { Change, Plan } from "./free-optimizer.ts";
import { setEngravingStage, supportsEngraving } from "./part-two-loadout.ts";

export const bookAliases: Record<string,string> = {
  원한:"원한", 아드:"아드레날린", 마효:"마나 효율 증가", 저받:"저주받은 인형", 질증:"질량 증가",
  돌대:"돌격대장", 기습:"기습의 대가", 예둔:"예리한 둔기", 안상:"안정된 상태",
};

export function namedBooks(q:string) {
  const text=q.replace(/\s/g,"");
  return Object.entries(bookAliases).filter(([short,name])=>
    text.includes(short)||text.includes(name.replace(/\s/g,""))).map(([,name])=>name);
}

// Whitespace between numbers separates inputs ("슬롯 +1 5장", "+7 8.3 CPM").
export const compactSetting = (text:string) =>
  text.replace(/(?<=\d)\s+(?=\d)/g,",").replace(/\s/g,"");

// Read a number following "슬롯" before considering numbers on its left.
// "유물 4단계 슬롯 +1" has two independent numbers. Keep the book level intact.
export function engravingSlot(question:string) {
  const q=compactSetting(question);
  const suffix=/(?:슬롯|자리)(?:은|는|을|이|가)?\+?(\d+)(?![\d.])(?:강|레벨|단계)?/g;
  const prefix=/(?<![\d.])\+?(\d+)(?:강|레벨|단계)?(?:슬롯|자리)/g;
  const slots=new Set<number>();
  const rest=q.replace(suffix,(_,n)=>{slots.add(Number(n));return "";})
    .replace(/(?:(?:유물(?:각인서?)?|유각|각인서)\+?\d+(?:단계|칸|장)?)(?=슬롯|자리)/g,"$& ")
    .replace(prefix,(_,n)=>{slots.add(Number(n));return "";});
  const [level]=slots;
  return {level:slots.size?level:undefined,invalid:slots.size>1 || level>7,text:rest.replace(/\s/g,"")};
}

// A comparison at one fixed slot keeps every other book and enhancement in place.
export function fixedBookComparison(question:string, profile:CharacterProfile, changes:Change[]){
  const q=compactSetting(question);
  const books=namedBooks(q);
  if(books.length!==2 || !/(?:같은|동일한?|똑같은)(?:각인)?(?:슬롯|자리)|슬롯(?:은|을)?(?:고정|그대로|유지)/.test(q))return;
  if(/특성|신속|기량|특화|치명|트포|코어|보석|세팅도|같이바|동시/.test(q))return;
  const worn=profile.engravingDetails.filter(x=>books.includes(x.name));
  const {level:slotLevel,invalid}=engravingSlot(q);
  const eligible=invalid?[]:changes.filter(c=>c.book && books.includes(c.book) && c.slot!=null &&
    (slotLevel==null||profile.engravingDetails[c.slot]?.enhanceLevel===slotLevel));
  const choices=eligible.filter(c=>worn.length===1 ? c.from===worn[0].name :
    worn.length===0 && eligible.some(other=>other.slot===c.slot && other.book!==c.book));
  return {changes:choices,note:books.join(" / ")+" 같은 슬롯 비교 · "+
    (!choices.length ? "해당 보유 조건에서 동일 슬롯의 교체안 없음. 다른 슬롯을 대신 추천하지 않는다." :
     worn.length===1 ? "현재 "+worn[0].name+" 유지와 그 자리의 단일 교체만 비교한다." :
     "두 각인이 모두 미장착이다. 같은 자리를 대체하는 두 후보끼리만 비교한다.")};
}

const names = ["치명", "특화", "신속", "기량"];
export function allocationScope(question: string, equipped?:readonly string[]) {
  if(/(?:같은|동일한?|똑같은)\s*(?:각인\s*)?(?:슬롯|자리)|슬롯\s*(?:은|을)?\s*(?:고정|그대로|유지)/.test(question)) return null;
  if(equipped && namedBooks(question).some(name=>!equipped.includes(name)))return null;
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
