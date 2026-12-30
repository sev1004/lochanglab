import type {CharacterProfile} from "../character/character-mapper.ts";
import {compact,type Cast,type Interpretation,type TracerStyle} from "./tracer-grid.ts";

const clean=(v:unknown)=>String(v??"").replace(/<[^>]*>/g," ").replace(/\s+/g," ");
const percent=(s:string,regex:RegExp)=>Number(s.match(regex)?.[1]??0);
const factor=(x:number)=>1+x/100;

export function readTracerEffects(p:CharacterProfile){
  const styles=p.arkPassive.styles??[];
  const passive=(name:string)=>{
    const v=styles.find(x=>compact(x.name)===compact(name));
    return clean(v?.tooltip||v?.description);
  };
  const spec=clean(p.raw.profile?.Stats?.find(s=>s.Type==="특화")?.Tooltip);
  const draw=passive("셀레스티얼 보우"), perfect=passive("퍼펙트 릴리즈"), master=passive("롱 보우 마스터리");
  const over=passive("오버 드로우");
  const damage=/적에게 주는 피해가\s*([\d.]+)%\s*증가/;
  return {
    specGungnir:percent(spec,/궁니르 스킬 피해량이\s*([\d.]+)%/),
    specDraw:percent(spec,/드로우 스킬 피해량이\s*([\d.]+)%/),
    specAwake:percent(spec,/각성 스킬의 피해량이\s*([\d.]+)%/),
    draw:percent(draw,/드로우 조작 스킬의 피해량이\s*([\d.]+)%/),
    stack:percent(draw,/1 중첩 당[^%]+%\s*피해량이\s*([\d.]+)%/),
    stackSpeed:percent(draw,/시전 속도가\s*([\d.]+)%/),
    conversion:percent(perfect,/발생 확률\s*1(?:\.0)?%\s*당 적에게 주는 피해가\s*([\d.]+)%/),
    penalty:percent(perfect,/치명타 피해가\s*([\d.]+)%\s*감소/),
    reposition:percent(passive("리포지셔닝"),damage),
    master:percent(master,/피해량이\s*([\d.]+)%/),
    speed:percent(master,/시전 속도가\s*([\d.]+)%/),
    over:percent(over,/피해량이\s*([\d.]+)%\s*증가/),
    gungnir:percent(over,/궁니르의 피해량이\s*([\d.]+)%/),
    devotion:percent(passive("표적을 향한 집념"),damage),
    tips:p.raw.skills?.map(x=>({name:x.Name,rows:(x.Tripods??[]).filter(t=>t.Name&&t.IsSelected===true)
      .map(t=>({name:t.Name!,text:clean(t.Tooltip)}))}))??[],
  };
}

// Only the selected and observed rows are interpreted. A hit-count change
// described by a total damage modifier is not multiplied a second time.
const directNames=new Set(["더블 샷","지속 사격","쏜살","팬텀 애로우","폭풍 해일","마찰 강화",
  "와이어 강화","별빛 역류","점착 볼트","비장의 한 발","팬텀 볼트"]);
export function tripodModifiers(data:ReturnType<typeof readTracerEffects>,cast:Cast){
  const selected=data.tips.find(t=>t.name===cast.name)?.rows??[];
  let multiplier=1,delta=0,speed=0,weak=0,normal=false;
  for(const {name,text} of selected){
    if(!cast.tripods.some(t=>compact(t)===compact(name)))continue;
    if(directNames.has(name)){
      multiplier*=factor(percent(text,/적에게 주는 피해(?:량)?(?:가|이)\s*(?:총\s*)?([\d.]+)%\s*증가/));
      delta-=percent(text,/재사용 대기\s*시간이\s*([\d.]+)\s*초 감소/);
      delta+=percent(text,/재사용 대기\s*시간이\s*([\d.]+)\s*초 늘어/);
    }
    if(name==="약점 공략"&&/받는 피해가\s*8(?:\.0)?%/.test(text))weak=percent(text,/([\d.]+)\s*초 동안/);
    if(name==="별빛 역류"&&text.includes("일반 조작으로 변경"))normal=true;
    if(name==="쏜살"||name==="재빠른 손놀림")speed+=percent(text,/시전 속도가\s*([\d.]+)%/);
  }
  return {multiplier,delta,speed,weak,normal};
}

export function celestial(data:ReturnType<typeof readTracerEffects>,style:TracerStyle,cast:Cast,available:number,policy:Interpretation){
  const effect={multiplier:1,critPenalty:0,conversion:0,speed:0,focus:available,pending:""};
  if(style!=="셀레스티얼 보우")return effect;
  const g=cast.name==="궁니르",long=cast.bow==="롱 보우",draw=cast.operation==="드로우";
  const spend=draw?Math.min(3,available):0;
  effect.focus=data.stack?Math.min(5,available-spend+Number(long&&!draw)+Number(draw&&available===5&&data.conversion>0)):0;
  effect.multiplier=factor(data.reposition)*factor(data.devotion);
  if(long){effect.multiplier*=factor(data.master);effect.speed+=data.speed}
  effect.critPenalty=data.penalty;
  if(draw){
    effect.multiplier*=factor(data.draw)*factor(spend*data.stack);
    effect.speed+=spend*data.stackSpeed;
    effect.conversion=data.conversion;
    if(!g)effect.multiplier*=factor(data.specDraw);
  }
  if(g){
    if(data.specDraw&&draw&&!policy.gungnir)effect.pending="궁니르 특화 중첩";
    effect.multiplier*=factor(data.gungnir)*factor(data.specGungnir+(draw&&policy.gungnir==="sum"?data.specDraw:0));
    if(draw&&policy.gungnir==="product")effect.multiplier*=factor(data.specDraw);
    if(cast.overdraw){effect.multiplier*=factor(data.over);if(data.over)effect.focus=5}
  }
  return effect;
}
