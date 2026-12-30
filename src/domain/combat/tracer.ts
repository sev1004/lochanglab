import {celestial,quasarTimeline,readTracerEffects,tripodModifiers} from "./tracer-passives.ts";
import {readTracerTooltip,type TracerTooltip} from "./tracer-tooltip.ts";
import type { CharacterProfile, EngravingProfile } from "../character/character-mapper.ts";
import { PART_TWO_BOSS_SCALE } from "./combat-engine.ts";
import { calculatePartTwo, tooltipBaseAttack } from "./part-two.ts";
import {tracerCoefficients} from "./tracer-coefficients.ts";
import { actionKey, basic, compact, styles, timeline, readGrid, type TracerStyle,type Cast,type Grid,type Interpretation } from "./tracer-grid.ts";

export type Shot=Cast & {
  // Flat input is pre-crit and pre-defense, at the specified character attack.
  base?:number; coefficient?:number; constant?:number;
  reference?:TracerTooltip; variant?:number; level?:number;
  direction:"비방향"|"방향"|"미확인";
  focusBefore?:number; awakening?:boolean; mana?:boolean; cooldown?:number; bonus?:number;
};
export function tracerStyle(profile:CharacterProfile){
  const text=[profile.arkPassive.title,...(profile.arkPassive.styles??[]).map(s=>s.name)].join(" ");
  const choices=styles.filter(style=>compact(text).includes(compact(style)));
  if(choices.length===1)return choices[0];
  const byGrid=styles.filter(style=>Object.keys(readGrid(profile.arkGrid.cores,style).grid).length>0);
  return byGrid.length===1?byGrid[0]:null;
}
export function tracerShot(profile:CharacterProfile,name:string,at=0):Shot{
  const raw=profile.raw.skills?.find(x=>x.Name===name);
  const skill=profile.skills.find(x=>x.name===name);
  const text=[raw?.Type,raw?.SkillType,raw?.Tooltip,skill?.type].join(" ").replace(/<[^>]*>/g,"");
  const bow=compact(name)===compact(basic)||/^퀘이사\s*[:：]/.test(name)||/퀘이사\s*보우/.test(text)?"퀘이사 보우":
    /크로스\s*보우/.test(text)?"크로스 보우":/롱\s*보우/.test(text)?"롱 보우":"기타";
  const operation=(["드로우","홀딩","캐스팅"] as const).find(op=>(raw?.Type??skill?.type??text).includes(op))??"일반";
  const reference=readTracerTooltip(name,raw?.Tooltip,raw?.Level);
  return {name,at,bow,operation,reference,level:raw?.Level,variant:reference.variants.length===1?0:undefined,
    tripods:skill?.tripods.map(t=>t.name).filter(t=>t!=="없음")??[],
    direction:/(백|헤드)\s*어택/.test(text)?"방향":text.includes("CommonSkillTitle")?"비방향":"미확인",
    awakening:raw?.IsAwakening??(Number(raw?.SkillType)===100||Number(raw?.SkillType)===101),
    mana:/마나\s*[\d,]+\s*소모/.test(text),cooldown:Number(text.match(/재사용 대기시간\s*([\d.]+)\s*초/)?.[1])||undefined};
}

function option(items:EngravingProfile[],name:string,kind:"damage"|"speed"){
  const item=items.find(x=>x.name===name);
  if(!item)return 0;
  const text=(item.description??"").replace(/<[^>]*>/g,"");
  const match=text.match(kind==="damage"?/피해(?:량)?(?:가|이)?\s*([\d.]+)%/:/(?:시전|조작|공격|드로우|캐스팅)\s*속도(?:가)?\s*([\d.]+)%/);
  if(match&&Number.isFinite(+match[1]))return +match[1];
  return null;
}

export function tracerStats(profile:CharacterProfile){
  if(profile.className!=="트레이서")throw Error("트레이서 조회본이 필요해요.");
  // Conditional engravings and class-specific effects must never enter the common bucket.
  const common=calculatePartTwo({...profile,
    engravingDetails:profile.engravingDetails.filter(e=>!["타격의 대가","속전속결"].includes(e.name)),
    arkPassive:{...profile.arkPassive,title:null,styles:[]},
    arkGrid:{...profile.arkGrid,cores:profile.arkGrid.cores.filter(c=>!styles.some(s=>Object.keys(readGrid([c],s).grid).length))},
  },profile.gems);
  const sheetMove=profile.partTwo?.moveSpeed!=null||profile.raw.profile?.Stats?.some(x=>x.Type==="이동 속도");
  const amp=common.inputs?.amplification;
  const observed=tooltipBaseAttack(profile);
  const tooltipAttack=observed!=null&&amp!=null&&amp>0?observed/(1+amp/14000):null;
  return {common,tooltipAttack,sheetMove,effects:readTracerEffects(profile),hitMaster:option(profile.engravingDetails,"타격의 대가","damage"),
    allOut:option(profile.engravingDetails,"속전속결","damage"),allOutSpeed:option(profile.engravingDetails,"속전속결","speed")};
}

export function calculateTracer(stats:ReturnType<typeof tracerStats>,style:TracerStyle,grid:Grid,
  shots:Shot[],seconds:number,policy:Interpretation & {estimateBoss?:boolean}={}){
  if(!Number.isFinite(seconds)||seconds<=0||shots.some(x=>x.at>=seconds))throw Error("모든 시전 시각은 전투 시간 안에 있어야 해요.");
  const {common,hitMaster,allOut,allOutSpeed}=stats;
  const rules=common.combatRules;
  const roll=(rules.minimum+rules.maximum+.7*rules.probability)/2;
  const defense=PART_TWO_BOSS_SCALE/(1-(1-PART_TWO_BOSS_SCALE)*rules.enemyDefenseReduction/100);
  const ready=new Map<string,number[]>();
  const quasar=style==="퀘이사 프로토콜"?stats.effects.quasar:null;
  const applyQuasar=quasarTimeline(stats.effects,policy);
  const moveSpeed=rules.moveSpeed+(stats.sheetMove?0:quasar?.speed??0);
  const quasarSkills=new Set(shots.filter(s=>s.bow==="퀘이사 보우").map(s=>actionKey(s.name)));
  const tips=shots.map(s=>tripodModifiers(stats.effects,s));
  const casts=shots.map((s,i)=>{
    const draw=s.reference?.variants[s.variant??-1]?.draw;
    return {...s,operation:tips[i].normal?"일반" as const:s.operation,
      stage3:draw==null?s.stage3:draw===3};
  });
  let focus=0,weakUntil=0;
  const required=stats.effects.gridRequires[style];
  const rows=timeline(style,required?{}:grid,casts,policy).map((entry,i)=>{
    const s=casts[i], c=entry.changes;
    const passive=celestial(stats.effects,style,s,s.focusBefore??focus,policy);
    const q=quasar?applyQuasar(s,c.instantInfusion):null;
    if(q&&quasar){
      c.quasarReduction=Math.max(c.quasarReduction,q.reduction);
      c.attackSpeed+=quasar.speed;
      passive.multiplier*=q.multiplier;
      passive.speed+=q.speed;
    }
    focus=Math.min(5,passive.focus+c.focus);
    if(s.at<weakUntil)c.incomingCrit=1.08;
    const weak=Math.max(tips[i].weak,s.reference?.weakSeconds??0);
    if(s.hit!==false&&weak)weakUntil=Math.max(weakUntil,s.at+weak);
    const pending=[...entry.pending];
    if(q?.pending)pending.push(q.pending);
    if(s.overdraw&&s.reference?.variants.length&&s.reference.variants[s.variant??-1]?.draw!==3)pending.push("오버 드로우 3단계");
    if(passive.pending)pending.push(passive.pending);
    const key=actionKey(s.name);
    const queue=(ready.get(key)??[]).filter(t=>t>s.at+1e-6);
    const wait=queue.length>=tips[i].capacity?queue[0]-s.at:0;
    const gem=common.skillGems[s.name];
    const channel=s.operation!=="일반";
    const damageCast=s.hit!==false;
    if(!s.awakening&&hitMaster!==0&&s.direction==="미확인")pending.push("방향 판정");
    const hm=!s.awakening&&s.direction==="비방향"?hitMaster:0;
    if(hm==null)pending.push("타격의 대가 최종 수치");
    if(channel&&allOut===null)pending.push("속전속결 최종 수치");
    const haste=1-(gem?.cooldown??0)/100;
    const baseCd=c.fixedCooldown??s.cooldown;
    const cooldown=baseCd==null?null: Math.max(0,baseCd+c.cooldownDelta+tips[i].delta)*(1-(common.cooldown??0)/100)*haste;
    // For stacked skills this models sequential recovery after the initial charges.
    if(cooldown!=null&&!wait)ready.set(key,[...queue,(queue.at(-1)??s.at)+cooldown]);
    if(c.reset)ready.delete(actionKey(c.reset));
    if(c.quasarReduction){
      for(const k of quasarSkills)if(ready.has(k)){
        ready.set(k,ready.get(k)!.map(t=>Math.max(s.at,t-c.quasarReduction)));
      }
    }
    const critRate=Math.max(0,Math.min(100,common.crit))/100;
    const crit=(c.guaranteed||passive.conversion?1:critRate);
    const critExpected=1+crit*((common.critDamage-passive.critPenalty)/100*rules.critical*c.incomingCrit*(1+(quasar?.critical??0)/100)-1);
    const captain=1+Math.min(40,Math.max(0,moveSpeed-100))*rules.speedRate/100;
    const multiplier=entry.multiplier*(1+critRate*c.conversion)*(1+critRate*passive.conversion)*critExpected*
      passive.multiplier*tips[i].multiplier*(s.awakening&&style==="셀레스티얼 보우"?1+stats.effects.specAwake/100:1)*
      (1+(hm??0)/100)*(1+(channel?allOut??0:0)/100)*(s.mana?rules.mana:1)*captain*
      (1+(gem?.damage??0)/100)*(1+(s.bonus??0)/100)*common.enemyMultiplier*
      (1+(common.additional??0)/100)*(1+(common.card??0)/100)*(1+(common.species??0)/100)*defense*roll;
    const condition=s.reference?.variants[s.variant??-1]?.label;
    const fit=tracerCoefficients(s.name,s.level,condition);
    const tooltipEstimate=fit&&stats.tooltipAttack!=null?fit[0]*stats.tooltipAttack+fit[1]:null;
    // The combat path already uses final attack including amplification.
    const estimated=!!(damageCast&&policy.estimateBoss&&fit&&s.base==null&&s.coefficient==null&&s.constant==null&&common.attack!=null);
    const base=s.base??(estimated&&fit?common.attack!*fit[0]+fit[1]:
      s.coefficient!=null&&common.attack!=null&&s.constant!=null?common.attack*s.coefficient+s.constant:null);
    if(base==null||!Number.isFinite(base)||base<=0)pending.push("기준 피해");
    if(!Number.isFinite(multiplier)||multiplier<0)pending.push("공통 배율");
    if(!damageCast)pending.length=0;
    if(wait>1e-6)pending.push("시전 시각");
    const damage=!damageCast?0:pending.length||base==null?null:base*multiplier;
    const referenceDamage=!damageCast?0:s.reference?.variants[s.variant??-1]?.damage??null;
    const photons=q?.photons==null?null:q.photons+c.arrows;
    return {...entry,damage,referenceDamage,fit,tooltipEstimate,estimated,photons,chain:q?.consume,infusion:q?.spent,
      pending,cooldown,wait,crit,focus,passive:passive.multiplier,tripod:tips[i].multiplier,castSpeed:c.castSpeed+tips[i].speed+passive.speed+(gem?.castSpeed??0)+(channel?allOutSpeed??0:0)};
  });
  const total=rows.length&&rows.every(x=>x.damage!==null)?rows.reduce((sum,x)=>sum+x.damage!,0):null;
  const referenceTotal=rows.length&&rows.every(x=>x.referenceDamage!==null)?rows.reduce((sum,x)=>sum+x.referenceDamage!,0):null;
  const photonRows=rows.filter(x=>x.cast.bow==="퀘이사 보우");
  const photonTotal=photonRows.length&&photonRows.every(x=>x.photons!=null)?photonRows.reduce((sum,x)=>sum+x.photons!,0):null;
  return {rows,total,referenceTotal,photonTotal,moveSpeed,dps:total==null?null:total/seconds};
}
