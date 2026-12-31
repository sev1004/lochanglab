import type { ArkGridCoreProfile } from "../character/character-systems-parser.ts";

// Reference table and exceptions: docs/tracer-research.md. Keep the source
// separate from calibrated character data and never infer grade from points.
export const styles = ["셀레스티얼 보우","퀘이사 프로토콜"] as const;
export type TracerStyle = typeof styles[number];
export const slots = ["해","달","별"] as const;
export type Slot = typeof slots[number];
export const catalog = {
  "셀레스티얼 보우": {
    해:["신궁","스트릿 헌트리스","무명의 사수"],
    달:["헤비 보우스트링","헌팅 웨폰","절제된 움직임"],
    별:["최후의 한 발","긴박한 조준","모멘텀 슈터"],
  },
  "퀘이사 프로토콜":{
    해:["광자 가속","포톤 리피터","오로라 아처"],
    달:["애프터버너 - 오메가","애프터버너 - 알파","별무리"],
    별:["미라지 워커","캐스케이드","만천성하"],
  },
} as const;
export type Core = {name:string;point:number;grade:"유물"|"고대"};
export type Grid = Partial<Record<Slot,Core>>;
export const compact=(text:string)=>text.replace(/[\s:：-]/g,"");
export function readGrid(cores:ArkGridCoreProfile[],style:TracerStyle){
  const grid:Grid={};
  const unknown:string[]=[];
  for(const raw of cores){
    for(const slot of slots){
      const name=catalog[style][slot].find(x=>compact(raw.name).endsWith(compact(x)));
      if(!name)continue;
      if(grid[slot] || (raw.grade!=="유물"&&raw.grade!=="고대") || raw.point==null || !Number.isInteger(raw.point) || raw.point<0 || raw.point>20)unknown.push(name);
      else grid[slot]={name,point:raw.point,grade:raw.grade};
    }
  }
  return {grid,unknown};
}
export const basic="퀘이사 : 기본 공격";
// Tooltips sometimes include the transformation prefix, action names often omit it.
export const actionKey=(s:string)=>compact(s.replace(/^퀘이사\s*[:：]\s*/, ""));
export type Cast={
  at:number; name:string; tripods:string[];
  bow:"롱 보우"|"크로스 보우"|"퀘이사 보우"|"기타";
  operation:"일반"|"홀딩"|"캐스팅"|"드로우";
  overdraw?:boolean; stage3?:boolean; solar?:boolean; hit?:boolean;
};
export type Interpretation={
  shooter?:"all"|"skill"; gungnir?:"only"|"product"|"sum";
  chain?:"total"|"each"|"miss";
};
export function timeline(style:TracerStyle,grid:Grid,casts:Cast[],interpretation:Interpretation={},initialFate=false){
  for(const slot of slots){
    const c=grid[slot];
    if(c&&(!catalog[style][slot].some(n=>n===c.name)||!Number.isInteger(c.point)||c.point<0||c.point>20||
        !["유물","고대"].includes(c.grade)))throw Error("코어와 전투 스타일을 확인하세요.");
  }
  let fateUntil=initialFate&&(grid.해?.name==="신궁"||grid.해?.name==="포톤 리피터")&&grid.해.point>=14?30:0,weakUntil=0,searchUntil=0,search=0,immersionUntil=0,rechargeUntil=0,charge=0;
  return casts.map((cast,index)=>{
    const t=cast.at;
    if(!Number.isFinite(t)||t<0||(index>0&&t<casts[index-1].at))throw Error("시전 시각을 오름차순으로 입력하세요.");
    const is=(s:string)=>actionKey(cast.name)===actionKey(s);
    const has=(s:string)=>cast.tripods.some(a=>compact(a)===compact(s));
    const auto=compact(cast.name)===compact(basic)||(cast.bow==="퀘이사 보우"&&is(basic)), q=!auto&&cast.bow==="퀘이사 보우",long=cast.bow==="롱 보우",cross=cast.bow==="크로스 보우";
    const trio=is("이그니션 드로우")||is("스텔라 트레이스")||is("트라이 벡터");
    const sun=grid.해,moon=grid.달;
    const trigger=moon&&moon.point>=14&&is(({
      "헤비 보우스트링":"애로우 슬램","헌팅 웨폰":"볼트 스톰","절제된 움직임":"체이싱 볼트",
      "애프터버너 - 오메가":"퀘이사 시프트","애프터버너 - 알파":"피어싱 게일","별무리":"퀘이사 시프트",
    } as Record<string,string>)[moon.name]);
    const fate=!!trigger&&!!sun&&sun.point>=14;
    if(fate)fateUntil=t+(sun.name==="오로라 아처"?60:30);
    if(t>=searchUntil)search=0;
    if(t>=rechargeUntil)charge=0;
    const active=t<fateUntil;
    const effects:{source:string;percent:number}[]=[];
    const pending=new Set<string>();
    const changes={fixedCooldown:null as number|null, cooldownDelta:0, reset:"", quasarReduction:0,
      castSpeed:0, attackSpeed:0, mana:1, silver:1, silverFlat:0, focus:0, arrows:0,solarEnergy:1,stagger:1,
      guaranteed:false, conversion:0, incomingCrit:t<weakUntil?1.08:1, instantInfusion:false};
    for(const slot of slots){
      const c=grid[slot];
      if(!c||c.point<10)continue;
      const n=c.name,ancient=c.grade==="고대",p14=c.point>=14,p17=c.point>=17;
      const add=(percent:number)=>{if(percent)effects.push({source:n,percent})};
      const tier=(r:number,a:number)=>p17?(ancient?a:r):0;
      const repeat=(v:number)=>{
        if(c.point<=17)return;
        for(let i=18;i<=c.point;i++)add(v);
      };
      switch(n){
        case "신궁":
          if(is("궁니르")){add(3);if(active)add(22);if(cast.overdraw)add(tier(16,18));repeat(.3)}
          break;
        case "스트릿 헌트리스":
          add(1.5);repeat(.17);
          if(p14&&long)changes.silver*=.7;
          if(p14&&cross){changes.fixedCooldown=5;changes.mana*=.4}
          if(t<immersionUntil && cast.operation==="드로우"&&!is("궁니르")){
            if(trio)add(tier(12,14));immersionUntil=0;
          }
          if(active){
            add(8);
            if(cross){
              changes.silverFlat=120;changes.focus=1;
              if(p17){searchUntil=t+30;if(++search===4){immersionUntil=t+30;search=0}}
            }
          }
          break;
        case "무명의 사수":
          add(1.5);repeat(.17);
          if(fate)changes.reset="퓨실레이드";
          if(is("퓨실레이드")&&p14){
            add(-20);changes.mana*=.2;changes.silver*=.35;changes.stagger*=.35;
            if(p17){changes.guaranteed=true;changes.conversion=.7}
          }
          if(p17&&ancient){
            if(is("퓨실레이드")||interpretation.shooter==="all")add(1);
            else if(!interpretation.shooter)pending.add("무명의 사수 1% 대상");
          }
          break;
        case "헤비 보우스트링":
          if(is("궁니르")){add(3);repeat(.3)}
          if(long)add(tier(4,5));break;
        case "헌팅 웨폰":
          add(1.5);if(trio)add(tier(8,10));repeat(.17);break;
        case "절제된 움직임":
          add(1.5);repeat(.17);
          if(p17&&is("퓨실레이드")){changes.castSpeed+=12;add(tier(35,42))}break;
        case "최후의 한 발":
          if(long&&p14)add(1.5);
          if(is("궁니르")){add(2);add(tier(5,7));repeat(.3);if(p17&&(cast.stage3||cast.overdraw))changes.castSpeed+=10}break;
        case "긴박한 조준":
          if(is("이그니션 드로우")&&has("플린트 스트라이크"))add(15);
          if(p14&&is("스텔라 트레이스")&&has("숙련된 조준"))add(20);
          if(is("트라이 벡터")&&has("숙련된 조준"))add(tier(26,30));
          repeat(.17);break;
        case "모멘텀 슈터":
          if(is("퓨실레이드")){
            if(has("숙련된 움직임")){changes.silver*=1.75;add(50)}
            if(p14&&has("안정된 사격"))add(16);
            if(has("일점 사격"))add(tier(16,22));
          }
          repeat(.17);break;
        case "광자 가속":
          if(q){
            add(2.5);repeat(.25);
            if(active){
              changes.instantInfusion=true;
              if(cast.solar)changes.quasarReduction=2;
              add(p17?tier(10,12):4);
            }
          }break;
        case "포톤 리피터":
          if(fate)changes.reset="크로스컷";
          if(auto){add(3);if(active)add(tier(32,35));repeat(.3);if(p14&&cast.hit!==false)weakUntil=t+5}break;
        case "오로라 아처":
          add(1.5);
          if(active){
            changes.attackSpeed+=10;
            if((q||auto)&&!is("스텔라 트레이스")&&!is("퀘이사 시프트")){charge=Math.min(23,charge+1);rechargeUntil=t+60}
          }
          if(is("스텔라 트레이스")){add(charge*(p17?tier(7.5,8):4.5));charge=0;repeat(.6)}break;
        case "애프터버너 - 오메가":
          if(q){add(2.5);repeat(.25);if(p17){changes.arrows+=2;add(tier(24,26))}}break;
        case "애프터버너 - 알파":
          if(auto){add(3);repeat(.3);if(p17){changes.arrows+=2;add(tier(26,28))}}break;
        case "별무리":
          add(1.5);
          if(is("스텔라 트레이스")){repeat(.6);if(p17){changes.castSpeed+=20;add(tier(24,30))}}break;
        case "미라지 워커":
          if(q){add(2);repeat(.25)}
          if(p14&&(is("블리츠 샷")||is("피어싱 게일")))add(15);
          if(is("퀘이사 : 체이싱 글로우"))add(tier(6,9));break;
        case "캐스케이드":
          if(is("크로스컷")){changes.castSpeed+=20;changes.cooldownDelta-=3;changes.mana*=.5}
          if(p14&&is("레조넌스 볼트")){add(-50);changes.cooldownDelta-=5;changes.mana*=.5}
          if(auto){repeat(.3);if(p17){changes.castSpeed+=30;add(tier(4,6))}}break;
        case "만천성하":
          if(is("스텔라 트레이스")){
            add(7);add(tier(14,20));repeat(.6);
            if(p14&&has("옵티컬 사이트")){add(6);if(cast.hit!==false)changes.solarEnergy=2}
          }break;
      }
    }
    return {cast,changes,effects,fate,charge,pending:[...pending],
      multiplier:effects.reduce((acc,e)=>acc*(1+e.percent/100),1)};
  });
}
