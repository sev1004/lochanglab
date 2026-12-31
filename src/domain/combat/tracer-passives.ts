import type {CharacterProfile} from "../character/character-mapper.ts";
import {actionKey,basic,compact,type Cast,type Interpretation,type TracerStyle} from "./tracer-grid.ts";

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
  const protocol=passive("퀘이사 프로토콜"),solar=passive("솔라 인퓨전"),chain=passive("크로스 체인");
  const limit=passive("리미트 해제"),echo=passive("잔상의 사수");
  return {
    gridRequires:{
      "셀레스티얼 보우":draw&&!over?"오버 드로우":null,
      "퀘이사 프로토콜":protocol&&!limit?"리미트 해제":null,
    },
    quasar:{
      learned:!!protocol,
      skillCost:percent(protocol,/사용 시 포톤 애로우\s*(\d+)\s*개/),
      basicCost:percent(protocol,/보유하고 있는 포톤 애로우\s*(\d+)\s*개/),
      extraCost:percent(limit,/포톤 애로우 소모량이\s*(\d+)\s*증가/),
      max:percent(limit,/최대\s*(\d+)\s*으로/)||percent(protocol,/최대\s*(\d+)\s*까지/),
      critical:percent(solar,/치명타 시 적에게 주는 피해가\s*([\d.]+)%/),
      speed:percent(solar,/공격 속도 및 이동 속도가\s*([\d.]+)%/),
      duration:percent(solar,/([\d.]+)\s*초 동안/),
      reduction:percent(solar,/재사용 대기 시간이\s*([\d.]+)\s*초 감소/),
      global:factor(percent(chain,damage))*factor(percent(passive("날카로운 움직임"),damage)),
      cross:percent(chain,/크로스 보우 스킬의 피해량이\s*([\d.]+)%/),
      bolts:percent(chain,/추가로\s*(\d+)\s*발/),
      chain:percent(chain,/피해량의\s*([\d.]+)%/),
      skill:percent(limit,/제외한 퀘이사 보우 스킬의 피해량이\s*([\d.]+)%/),
      basic:percent(limit,/연속적으로 사용이 가능하도록 변경되고 피해량이\s*([\d.]+)%/),
      echo:percent(echo,/피해량이\s*([\d.]+)%/),
      castSpeed:percent(echo,/시전 속도가\s*([\d.]+)%/),
    },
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
  "와이어 강화","별빛 역류","점착 볼트","비장의 한 발","팬텀 볼트","플레임 베일","플린트 스트라이크","화살촉 강화","강화 릴리즈","집중 폭우","장대비","약점 화살","회전력 강화","뇌진탕","실버 리차지","웨이브 해일","안정된 사격","집중 사격","일점 사격","선제 사격","트리플 택티컬 샷","에어 워킹","불굴의 사격","동시 탄착 사격","블레이드 컷","숙련된 조준","옵티컬 사이트","프리 드로우","공명 강화","강화된 일격","전략 조준경 부착","활공","더블 액션"]);
export function tripodModifiers(data:ReturnType<typeof readTracerEffects>,cast:Cast,stage?:number){
  const selected=data.tips.find(t=>t.name===cast.name)?.rows??[];
  let multiplier=1,delta=0,speed=0,weak=0,move=0,duration=0,crit=0,critDamage=0,normal=false,capacity=1;
  for(const {name,text} of selected){
    if(!cast.tripods.some(t=>compact(t)===compact(name)))continue;
    if(directNames.has(name)){
      multiplier*=factor(percent(text,/적에게 주는 피해(?:량)?(?:가|이)\s*(?:총\s*)?([\d.]+)%\s*증가/));
      delta-=percent(text,/재사용 대기\s*시간이\s*([\d.]+)\s*초 감소/);
      delta+=percent(text,/재사용 대기\s*시간이\s*([\d.]+)\s*초 늘어/);
    }
    if(cast.name==="레조넌스 볼트"&&name==="피해 확산")
      multiplier*=factor(percent(text,/적에게 총\s*([\d.]+)%\s*증가된 피해/));
    if(name==="약점 포착")multiplier*=factor(percent(text,/피격이상 면역인 적에게 공격 적중 시 주는 피해가\s*([\d.]+)%/));
    if(name==="가벼운 발걸음"){
      move=percent(text,/이동속도가\s*([\d.]+)%/);
      duration=percent(text,/([\d.]+)\s*초간/);
    }
    if(name==="예리한 사격"){
      crit=percent(text,/치명타 적중률이\s*([\d.]+)%/);
      critDamage=percent(text,/치명타 피해가\s*([\d.]+)%/);
    }
    if(name==="헤비 애로우")multiplier*=factor(stage===3&&text.includes("총")?percent(text,/총\s*([\d.]+)%/):percent(text,/적에게 주는 피해가\s*([\d.]+)%/));
    if(name==="명확한 타이밍"&&stage){
      multiplier*=stage===3?factor(percent(text,/적에게 주는 피해가\s*([\d.]+)%/)):1-percent(text,/피해량이\s*([\d.]+)%\s*감소/)/100;
      if(stage===1)speed-=percent(text,/시전 속도가\s*([\d.]+)%/);
    }
    if(name==="숙련된 조준"&&stage&&stage<3)speed+=percent(text,/시전 속도가\s*([\d.]+)%/);
    if(name==="약점 공략"&&/받는 피해가\s*8(?:\.0)?%/.test(text))weak=percent(text,/([\d.]+)\s*초 동안/);
    if(name==="팬텀 배러지"){
      const hits=text.match(/공격 횟수가\s*(\d+)\s*배.*각 타격이 적에게 주는 피해가\s*([\d.]+)%\s*증가/);
      if(hits)multiplier*=Number(hits[1])*factor(Number(hits[2]));
    }
    if(name==="더블 액션"||name==="추가 화살"||name==="추가 볼트")capacity=percent(text,/최대\s*(\d+)\s*회까지 중첩/)||1;
    if(name==="별빛 역류"&&text.includes("일반 조작으로 변경"))normal=true;
    if(name==="쏜살"||name==="재빠른 손놀림")speed+=percent(text,/시전 속도가\s*([\d.]+)%/);
  }
  return {multiplier,delta,speed,weak,normal,capacity,move,duration,crit,critDamage};
}

// State is scoped to one timeline. Only learned tooltip values are used.
export function quasarTimeline(data:ReturnType<typeof readTracerEffects>,policy:Interpretation){
  const q=data.quasar;
  let chainReady=false,infusionUntil=0;
  return (cast:Cast & {awakening?:boolean},instant:boolean)=>{
    const auto=actionKey(cast.name)===actionKey(basic)&&cast.bow==="퀘이사 보우";
    const shift=compact(cast.name)==="퀘이사시프트"||compact(cast.name)==="퀘이사리버트";
    const weapon=cast.bow==="퀘이사 보우"&&!shift;
    const cross=cast.bow==="크로스 보우";
    const consume=chainReady&&cross;
    if(shift||weapon||cross)chainReady=false;
    else if(cast.bow==="롱 보우"&&q.chain)chainReady=true;
    const pending=consume&&!policy.chain?"크로스 체인 추가 피해":"";
    const boltBonus=consume&&policy.chain&&policy.chain!=="miss"?q.chain*(policy.chain==="each"?q.bolts:1):0;
    const multiplier=q.global*factor(cross?q.cross:0)*factor(boltBonus)*
      (weapon?factor(q.echo)*factor(auto?q.basic:q.skill):1)*
      factor(cast.awakening?data.specAwake:0)*factor(cast.operation==="드로우"?data.specDraw:0);
    const cost=auto?q.basicCost: q.skillCost;
    const photons=weapon&&cost?cost+(auto?q.extraCost:0):null;
    const spent=weapon&&(cast.solar??(auto?cast.at<infusionUntil:instant&&q.duration>0));
    if(weapon&&!auto)infusionUntil=cast.at+q.duration;
    if(spent||shift)infusionUntil=0;
    return {multiplier,pending,photons,consume,spent,speed:weapon?q.castSpeed:0,
      reduction:spent?q.reduction:0};
  };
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
