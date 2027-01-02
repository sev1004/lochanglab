import test from 'node:test';
import assert from 'node:assert/strict';
import {mapCharacterResponse} from '../../src/domain/character/character-mapper.ts';
import {styles,basic,readGrid,catalog,slots,timeline,type Core,type Grid,type Cast} from '../../src/domain/combat/tracer-grid.ts';
import {tracerShot,tracerStats,tracerStyle,calculateTracer} from '../../src/domain/combat/tracer.ts';
import {readTracerTooltip} from '../../src/domain/combat/tracer-tooltip.ts';

const [bow,quasar]=styles;
test("툴팁 역산과 최종공 기준 선택 추정, 직접 입력을 분리한다",()=>{
  const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"}});
  const stats=tracerStats(p);
  stats.common.attack=900000;
  stats.tooltipAttack=540147/(1+5088/14000);
  const s={...tracerShot(p,"궁니르"),level:1,variant:2,
    reference:readTracerTooltip("궁니르",description("드로우 단계에 따라 1단계 #10 2단계 #20 3단계 #30의 피해"),10)};
  const calc=(shot:typeof s & {base?:number;coefficient?:number},estimateBoss=true)=>
    calculateTracer(stats,bow,{},[shot],30,{estimateBoss}).rows[0];
  assert.equal(calc(s,false).damage,null);
  assert.equal(Math.round(calc(s).tooltipEstimate!),49898004);
  assert.equal(calc(s).estimated,true);
  assert.ok(calc(s).damage);
  const [m,b]=calc(s).fit!;
  assert.equal(calc(s).damage,calc({...s,base:900000*m+b}).damage);
  assert.equal(calc({...s,base:100}).estimated,false);
  assert.equal(calc({...s,coefficient:1}).damage,null);
  assert.equal(calc({...s,level:2}).damage,null);
  assert.equal(calc({...s,hit:false}).damage,0);
});
const core=(name:string,point=17,grade:Core["grade"]="고대")=>({name,point,grade});
const cast=(name:string,at=0,opts:Partial<Cast>={}):Cast=>({name,at,bow:"기타",operation:"일반",tripods:[],...opts});
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8*Math.max(1,b),a+" != "+b);

const description=(text:string)=>JSON.stringify({
  Element_001:{type:"SingleTextBox",value:"스킬 레벨 10"},
  Element_002:{type:"SingleTextBox",value:text.replace(/#([\d,]+)/g,"<FONT COLOR='#ffbb00'>$1</FONT>")},
  Element_003:{type:"BlinkLineStart"},
  Element_004:{type:"SingleTextBox",value:"<font color='#ffbb00'>999</font>의 피해"},
});
test("현재 레벨의 피해 구성만 읽고 총합, 반복 횟수와 선택지를 구분한다",()=>{
  const read=(name:string,s:string)=>readTracerTooltip(name,description(s),10).variants.map(v=>v.damage);
  assert.deepEqual(read("블리츠 샷","#702,343 #702,343 #936,844의 피해"),[2341530]);
  assert.deepEqual(read("멀티 샷","8발로 총 #100의 피해"),[100]);
  assert.deepEqual(read("애로우 슬램","#12의 피해, 최대 3회"),[12,24,36]);
  assert.deepEqual(read("퓨실레이드","최대 3발 적중 1발당 #10의 피해"),[10,20,30]);
  assert.deepEqual(read("이그니션 드로우","드로우 단계에 따라 1단계 #10 2단계 #20 3단계에서 총 #19의 피해와 #20의 피해"),[10,20,39]);
  assert.deepEqual(read("불명","#10 또는 #20 피해"),[]);
  assert.deepEqual(read("누락","피해 미확인"),[]);
  assert.deepEqual(readTracerTooltip("블리츠 샷",description("#1의 피해"),11).variants,[]);
  assert.deepEqual(readTracerTooltip("블리츠 샷","{}***").variants,[]);
});

test("조회 피해는 계수 입력과 독립이며 드로우 단계는 최후의 한 발에 연결된다",()=>{
  const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"},skills:[
    {Name:"궁니르",Type:"드로우",Level:10,Tooltip:description("드로우 단계에 따라 1단계 #10 2단계 #20 3단계 #30의 피해")}]});
  const s=tracerShot(p,"궁니르");
  const calc=(shot:typeof s)=>calculateTracer(tracerStats(p),bow,{별:core("최후의 한 발")},[shot],60);
  assert.equal(calc(s).referenceTotal,null);
  assert.equal(calc({...s,variant:2}).referenceTotal,30);
  assert.equal(calc({...s,variant:2}).rows[0].changes.castSpeed,10);
  assert.equal(calc({...s,variant:1}).rows[0].changes.castSpeed,0);
  assert.equal(calc({...s,variant:2}).dps,null);
  assert.equal(calc({...s,variant:2,hit:false}).referenceTotal,0);
  assert.ok(calc({...s,variant:2,base:1000}).dps);
  assert.equal(calc({...s,variant:0,base:1000,overdraw:true}).dps,null);
});

function quasarSample(){
  const Styles=[
    ["퀘이사 프로토콜","사용 시 포톤 애로우 8개 소모, 보유하고 있는 포톤 애로우 4개 소모"],
    ["솔라 인퓨전","치명타 시 적에게 주는 피해가 40.0% 증가, 공격 속도 및 이동 속도가 15% 증가, 10.0초 동안 유지, 재사용 대기 시간이 2.0초 감소"],
    ["크로스 체인","적에게 주는 피해가 20% 증가, 크로스 보우 스킬의 피해량이 40% 증가, 추가로 3발 발사, 피해량의 30%"],
    ["날카로운 움직임","적에게 주는 피해가 10% 증가"],
    ["리미트 해제","최대 180으로 증가, 기본 공격을 제외한 퀘이사 보우 스킬의 피해량이 50% 증가, 포톤 애로우 소모량이 4 증가, 연속적으로 사용이 가능하도록 변경되고 피해량이 100% 증가"],
    ["잔상의 사수","시전 속도가 10% 증가, 피해량이 20% 증가"],
  ].map(([Name,Tooltip])=>({Name,Tooltip,IsLearned:true}));
  return mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"},
    arkPassive:{Title:quasar,Styles},skills:[{Name:"퀘이사 : 레조넌스 홀",Level:10,Tooltip:description(
      "총 #10의 피해, 3.0m 이내 기존 피해 대신 총 #15의 피해. 적중된 적은 14.0초 동안 치명타 공격에 받는 피해가 8.0% 증가")} ]});
}
test("퀘이사 111·222의 기본 공격과 강화 스킬은 서로 다른 포톤을 쓰고 인퓨전은 한 번만 소모한다",()=>{
  const p=quasarSample(),stats=tracerStats(p);
  const q={...tracerShot(p,"퀘이사 : 레조넌스 홀",1),variant:1,cooldown:10};
  const auto=tracerShot(p,basic,2);
  const first=calculateTracer(stats,quasar,{해:core("광자 가속",18,"유물"),달:core("애프터버너 - 오메가",17,"유물")},
    [{...tracerShot(p,"퀘이사 시프트"),hit:false},q,auto],30);
  assert.deepEqual(first.rows.map(r=>r.photons),[null,10,8]);
  assert.equal(first.photonTotal,18);
  assert.deepEqual(first.rows.map(r=>r.changes.quasarReduction),[0,2,0]);
  const second=calculateTracer(stats,quasar,{달:core("애프터버너 - 알파",17,"유물")},[q,auto,{...auto,at:3},{...auto,at:15}],30);
  assert.deepEqual(second.rows.map(r=>r.photons),[8,10,10,10]);
  assert.equal(second.photonTotal,38);
  assert.deepEqual(second.rows.map(r=>r.changes.quasarReduction),[0,2,0,0]);
  assert.deepEqual(second.rows.map(r=>r.changes.incomingCrit),[1,1.08,1.08,1]);
  assert.equal(second.rows[0].referenceDamage,15);
  assert.equal(second.rows[1].castSpeed,10);
  near(second.rows[1].passive,1.2*1.1*2*1.2);
  near(second.rows[0].passive,1.2*1.1*1.5*1.2);
  const late=calculateTracer(stats,quasar,{},[{...q,hit:false},{...auto,at:11}],30);
  assert.equal(late.rows[1].changes.incomingCrit,1);
  assert.equal(late.rows[1].changes.quasarReduction,0);
});
test("리미트 해제 미습득 상태에서는 퀘이사 질서 코어와 추가 소모량을 제외한다",()=>{
  const p=quasarSample();
  p.arkPassive.styles=p.arkPassive.styles?.filter(x=>x.name!=="리미트 해제");
  const r=calculateTracer(tracerStats(p),quasar,{달:core("애프터버너 - 알파")},[tracerShot(p,basic)],10);
  assert.equal(r.rows[0].multiplier,1);
  assert.equal(r.photonTotal,4);
});
test("크로스 체인은 첫 크로스 보우에만 적용하고 퀘이사 진입 시 소멸한다",()=>{
  const p=quasarSample(),stats=tracerStats(p);
  const a={...tracerShot(p,"롱"),bow:"롱 보우" as const,base:100};
  const b={...tracerShot(p,"크로스",2),bow:"크로스 보우" as const,base:100};
  assert.equal(calculateTracer(stats,quasar,{},[a,b],20).dps,null);
  const rows=calculateTracer(stats,quasar,{},[a,b,b],20,{chain:"total"}).rows;
  near(rows[1].passive/rows[2].passive,1.3);
  const shift={...tracerShot(p,"퀘이사 시프트",1),hit:false};
  assert.equal(calculateTracer(stats,quasar,{},[a,shift,b],20).rows[2].chain,false);
});
test("추가 화살은 2회까지 시전 가능하며 플레임 베일과 팬텀 배러지는 선택된 툴팁을 읽는다",()=>{
  const skills=[["멀티 샷","추가 화살","최대 2회까지 중첩"],["이그니션 드로우","플레임 베일","적에게 주는 피해가 90.0% 증가"],
    ["익시드 배러지","팬텀 배러지","공격 횟수가 2배로 증가하고 각 타격이 적에게 주는 피해가 60.0% 증가"]]
    .map(([Name,tripod,Tooltip])=>({Name,Level:10,Tripods:[{Name:tripod,IsSelected:true,Tooltip}]}));
  const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"},skills});
  const shot={...tracerShot(p,"멀티 샷"),cooldown:6};
  const rows=calculateTracer(tracerStats(p),bow,{},[shot,{...shot,at:1},{...shot,at:2},
    tracerShot(p,"이그니션 드로우",3),tracerShot(p,"익시드 배러지",4)],30).rows;
  assert.equal(rows[1].wait,0);assert.equal(rows[2].wait,4);
  near(rows[3].tripod,1.9);near(rows[4].tripod,3.2);
});

test("18개 코어는 해달별 슬롯과 스타일별로 분리하고 10P 미만은 비활성",()=>{
  const names=new Set<string>();
  for(const style of styles)for(const slot of slots)for(const name of catalog[style][slot]){
    names.add(name);
    const g:Grid={[slot]:core(name,9)};
    assert.equal(timeline(style,g,[cast("궁니르")])[0].multiplier,1);
    assert.throws(()=>timeline(style===bow?quasar:bow,g,[]));
  }
  assert.equal(names.size,18);
});
test("신궁 운명은 14P 달로 발동하고 30초 경계에서 끝난다",()=>{
  const g={해:core("신궁"),달:core("헤비 보우스트링"),별:core("최후의 한 발")};
  const shot=cast("궁니르",1,{overdraw:true,bow:"롱 보우"});
  const a=timeline(bow,g,[cast("애로우 슬램"),shot,{...shot,at:30}]);
  near(a[1].multiplier,1.03*1.22*1.18*1.03*1.05*1.015*1.02*1.07);
  near(a[1].multiplier/a[2].multiplier,1.22);
  assert.equal(a[1].changes.castSpeed,10);
  assert.equal(timeline(bow,{...g,달:core("헤비 보우스트링",13)},[cast("애로우 슬램")])[0].fate,false);
});
test("스트릿 헌트리스의 몰입은 궁니르에서 유지하고 지정 드로우 1회에 소모",()=>{
  const g={해:core("스트릿 헌트리스"),달:core("헌팅 웨폰"),별:core("긴박한 조준")};
  const draw=cast("트라이 벡터",5,{operation:"드로우",tripods:["숙련된 조준"]});
  const a=timeline(bow,g,[cast("볼트 스톰"),...[0,1,2,3].map(t=>cast("공격",t,{bow:"크로스 보우"})),cast("궁니르",4,{operation:"드로우"}),draw,draw]);
  near(a[6].multiplier/a[7].multiplier,1.14);
  near(a[7].multiplier,1.015*1.08*1.015*1.1*1.3);
  assert.equal(a[1].changes.fixedCooldown,5);
  assert.equal(a[1].changes.silverFlat,120);
});
test("무명의 사수는 혼합 달로 발동 가능하고 퓨실레이드에만 확치 및 0.7 환산",()=>{
  const g={해:core("무명의 사수"),달:core("헌팅 웨폰"),별:core("모멘텀 슈터")};
  const a=timeline(bow,g,[cast("체이싱 볼트"),cast("볼트 스톰"),cast("퓨실레이드",2,{tripods:["숙련된 움직임","안정된 사격","일점 사격"]})]);
  assert.equal(a[0].changes.reset,"");assert.equal(a[1].changes.reset,"퓨실레이드");
  assert.equal(a[1].changes.guaranteed,false);assert.equal(a[2].changes.conversion,.7);
  assert.equal(a[2].changes.guaranteed,true);
  near(a[2].multiplier,1.015*.8*1.01*1.015*1.5*1.16*1.22);
});
test("광자 가속은 기본 공격을 제외하고 솔라 인퓨전 소모를 구분",()=>{
  const g={해:core("광자 가속"),달:core("애프터버너 - 오메가"),별:core("미라지 워커")};
  const a=timeline(quasar,g,[cast("퀘이사 시프트"),cast(basic,1,{bow:"퀘이사 보우"}),cast("퀘이사: 체이싱 글로우",2,{bow:"퀘이사 보우",solar:true})]);
  assert.equal(a[1].multiplier,1);assert.equal(a[1].changes.arrows,0);
  near(a[2].multiplier,1.025*1.12*1.025*1.26*1.02*1.09);
  assert.equal(a[2].changes.arrows,2);assert.equal(a[2].changes.quasarReduction,2);
});
test("포톤 리피터 약점 공략은 적중 후 5초간 적용되고 캐스케이드 쿨과 분리",()=>{
  const g={해:core("포톤 리피터"),달:core("애프터버너 - 알파"),별:core("캐스케이드")};
  const a=timeline(quasar,g,[cast("피어싱 게일"),cast(basic,1),cast("크로스컷",2),cast("레조넌스 볼트",6)]);
  near(a[1].multiplier,1.03*1.35*1.03*1.28*1.06);
  assert.equal(a[1].changes.incomingCrit,1);assert.equal(a[2].changes.incomingCrit,1.08);
  assert.equal(a[3].changes.incomingCrit,1);assert.equal(a[2].changes.cooldownDelta,-3);
  assert.equal(a[3].changes.cooldownDelta,-5);assert.equal(a[3].multiplier,.5);
});
test("오로라 아처는 기본 공격도 23회까지 쌓고 스텔라에 한 번 소모",()=>{
  const g={해:core("오로라 아처"),달:core("별무리"),별:core("만천성하")};
  const s=cast("스텔라 트레이스",32,{tripods:["옵티컬 사이트"]});
  const a=timeline(quasar,g,[cast("퀘이사 시프트"),...Array.from({length:29},(_,i)=>cast(basic,i+1)),s,s]);
  assert.equal(a[29].charge,23);assert.equal(a[30].charge,0);
  near(a[30].multiplier/a[31].multiplier,1+23*.08);
  near(a[31].multiplier,1.015*1.015*1.30*1.07*1.06*1.20);
});
test("v11 트레이서 조회에서 타대·속속은 적용 대상에만 한 번 반영하고 미확인 계수는 합산하지 않는다",()=>{
  const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"},
    arkPassive:{Title:bow},arkGrid:{Slots:["모멘텀 슈터","절제된 움직임","무명의 사수"].map(Name=>({Name,Point:17,Grade:"유물"}))},
    skills:[{Name:"퓨실레이드",Level:14,Type:"드로우",Tripods:[{IsSelected:true,Name:"일점 사격"}]}],
    engravings:{Effects:[{Name:"타격의 대가",Description:"피해가 17% 증가한다."},{Name:"속전속결",Description:"시전 속도가 12% 증가하고 피해량이 20% 증가한다."}]}});
  assert.equal(tracerStyle(p),bow);
  assert.equal(readGrid(p.arkGrid.cores,bow).grid.해?.name,"무명의 사수");
  const shot=tracerShot(p,"퓨실레이드");
  assert.deepEqual(shot.tripods,["일점 사격"]);
  const stats=tracerStats({...p,partTwo:{attack:1000,crit:50,critDamage:200}});
  const s={...shot,base:1000,direction:"비방향" as const};
  const plain={...s,operation:"일반" as const,direction:"방향" as const};
  const a=calculateTracer(stats,bow,{},[s,plain,{...s,awakening:true},{...s,base:undefined,constant:0,coefficient:1}],10);
  near(a.rows[0].damage!/a.rows[1].damage!,1.17*1.2);
  near(a.rows[0].damage!/a.rows[2].damage!,1.17);
  near(a.rows[0].damage!,a.rows[3].damage!);
  const grid=readGrid(p.arkGrid.cores,bow).grid;
  const b=calculateTracer(stats,bow,grid,[s],10);
  near(b.rows[0].damage!/a.rows[0].damage!,1.015*.8*1.015*1.35*1.16*1.35*2/1.5);
  assert.equal(calculateTracer(stats,bow,{},[shot],10).dps,null);
  const at20=calculateTracer(stats,bow,{해:core("무명의 사수",20)},[s],10);
  near(at20.rows[0].multiplier,1.015*.8*1.01*1.0017**3);
  assert.ok(at20.dps);
  assert.equal(calculateTracer(stats,bow,{해:core("무명의 사수",20)},[{...s,name:"멀티 샷"}],10).dps,null);
  assert.throws(()=>calculateTracer(stats,bow,{},[s],0));
});

test("퀘이사 동일 스킬이 여러 번 기록돼도 인퓨전 한 번은 쿨 2초만 줄인다",()=>{
  const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"}});
  const q={...tracerShot(p,"퀘이사: 피어싱 게일"),base:1000,cooldown:10};
  const stats=tracerStats({...p,partTwo:{cooldown:0}});
  const plan=calculateTracer(stats,quasar,{해:core("광자 가속",14),달:core("애프터버너 - 오메가",14)},
    [{...tracerShot(p,"퀘이사 시프트"),hit:false},{...q,solar:true},{...q,at:7}],30);
  assert.equal(plan.rows[2].wait,1);
  assert.equal(plan.dps,null);
});

test("광자 가속 17P는 4%를 교체하고 18~20P는 포인트마다 곱한다",()=>{
  for(const [point,grade,value] of [[14,"유물",1.04],[17,"유물",1.10],[17,"고대",1.12],[20,"고대",1.12*1.0025**3]] as const){
    const a=timeline(quasar,{해:core("광자 가속",point,grade),달:core("애프터버너 - 오메가",14)},
      [cast("퀘이사 시프트"),cast("퀘이사: 체이싱 글로우",1,{bow:"퀘이사 보우"})]);
    near(a[1].multiplier,1.025*1.025*value);
  }
});

test("셀레스티얼 111 궁니르 특화 두 줄은 선택 전 합산을 보류하고 드로우 변경 트포는 따로 판정한다",()=>{
  const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서",Stats:[
    {Type:"특화",Value:"1675",Tooltip:["궁니르 스킬 피해량이 335.47%","드로우 스킬 피해량이 23.96%"]}]},
    arkPassive:{Title:bow,Styles:[
      {Name:bow,IsLearned:true,Tooltip:"드로우 조작 스킬의 피해량이 10%"},
      {Name:"오버 드로우",IsLearned:true,Tooltip:"오버 드로우 단계에 진입할 수 있다."},
      {Name:"퍼펙트 릴리즈",IsLearned:true,Tooltip:"발생 확률 1% 당 적에게 주는 피해가 0.6%"},
      {Name:"리포지셔닝",IsLearned:false,Tooltip:"적에게 주는 피해가 70% 증가"}]},
    skills:[{Name:"스텔라 트레이스",Type:"드로우",Tripods:[{Name:"별빛 역류",IsSelected:true,Tooltip:"일반 조작으로 변경"}]}]});
  const stats=tracerStats(p);
  const grid={해:core("신궁",18),달:core("헤비 보우스트링",18,"유물"),별:core("최후의 한 발",18)};
  const g={...tracerShot(p,"궁니르",1),operation:"드로우" as const,bow:"롱 보우" as const,overdraw:true,base:1000};
  const shots=[{...tracerShot(p,"애로우 슬램"),hit:false},g];
  const r=calculateTracer(stats,bow,grid,shots,10);
  near(r.rows[1].multiplier,1.03*1.22*1.18*1.003*1.03*1.04*1.003*1.015*1.02*1.07*1.003);
  assert.equal(r.rows[1].crit,1);
  assert.equal(r.dps,null);
  assert.deepEqual(r.rows[1].pending,["궁니르 특화 중첩"]);
  for(const [gungnir,expected] of [["only",4.3547],["sum",4.3547+.2396],["product",4.3547*1.2396]] as const){
    const a=calculateTracer(stats,bow,grid,shots,10,{gungnir});
    near(a.rows[1].passive,1.1*expected);
    assert.ok(a.dps);
  }
  const preview=(fate:boolean,synergy:boolean)=>calculateTracer(stats,bow,grid,[g],10,{gungnir:"product"},{fate,synergy}).rows[0];
  const bare=preview(false,false);
  near(preview(true,false).damage!,bare.damage!*1.22);
  near(preview(true,true).damage!,bare.damage!*1.22*1.08);
  near(calculateTracer(stats,bow,grid,[g],10,{gungnir:"product"}).rows[0].damage!,bare.damage!);
  const star=calculateTracer(stats,bow,{},[{...tracerShot(p,"스텔라 트레이스"),base:1000}],10);
  near(star.rows[0].passive,1);
});

import {kietCycle,kietSequence,drawLoopSeconds} from "../../src/domain/combat/tracer.ts";
import {kietPlan,applyPlan,plans,planStyle,editSkill,engraving} from '../../src/domain/combat/tracer-build.ts';
import {spentPoints} from '../../src/domain/combat/skill-budget.ts';
import {selectGem} from '../../src/domain/combat/part-two-loadout.ts';
import {tripodModifiers} from '../../src/domain/combat/tracer-passives.ts';

test("트레이서 공략 5종은 스킬명으로 배분하고 보유 보석과 질서 단계, 슬롯을 유지한다",()=>{
 const names=["블리츠 샷","멀티 샷","애로우 레인","피어싱 게일","퓨실레이드","백스텝 스캐터","애로우 슬램","크로스컷","트라이 벡터","스텔라 트레이스","레조넌스 볼트","볼트 스톰","롤링 스파이럴","체이싱 볼트","궁니르",basic,"퀘이사 : 레조넌스 홀","퀘이사 : 디바이드 스톰","퀘이사 : 체이싱 글로우"];
 const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"},skills:names.map((Name,index)=>({Name,Level:1,SkillType:index<14?"0":"102",Tripods:[0,1,2].flatMap(Tier=>[1,2,3].map(Slot=>({Tier,Slot,Name:Tier+"-"+Slot,IsSelected:false})))})).reverse()});
 p.engravingDetails=[engraving(p,"원한",4,7)];
 for(let i=0;i<11;i++)p.gems=selectGem(p.gems,names[i],i<3?"피해":"가속",i+1);
 const original=JSON.stringify(p);
 assert.equal(plans.length,5);
 const kp=applyPlan(p,p,kietPlan).profile;
 assert.deepEqual(tracerShot(kp,"애로우 슬램").tripods,["0-1","1-1","2-2"]);
 assert.deepEqual(tracerShot(kp,"롤링 스파이럴").tripods,["0-2","1-1","2-1"]);
 const sequence=kietSequence(kp);
 assert.equal(sequence.length,20);
 assert.deepEqual(sequence.filter(s=>s.section===0).map(s=>s.name),["블리츠 샷","궁니르","스텔라 트레이스"]);
 assert.deepEqual(sequence.filter(s=>s.section===4).map(s=>s.name),["애로우 슬램","크로스컷"]);
 assert.ok(sequence.every(s=>s.uses==null));
 const loop=kietCycle(kp,"loop");
 for(const row of loop)assert.equal(sequence.filter(s=>s.name===row.name).length,row.uses);
 assert.deepEqual(loop.map(s=>s.uses),[1,1,2,2]);
 const timings=loop.map((cast,i)=>({cast,cooldown:[null,34.188,17.076906,17.076906][i]}));
 assert.equal(drawLoopSeconds(timings),34.188);
 timings[2].cooldown=18;
 assert.equal(drawLoopSeconds(timings),36);
 timings[2].cooldown=null;
 assert.equal(drawLoopSeconds(timings),null);
 const counts=kietCycle(kp);
 assert.deepEqual(counts.map(s=>s.uses),[5,5,9,8]);
 const counted=calculateTracer(tracerStats(kp),bow,{},counts.map(s=>({...s,direction:"비방향" as const,base:1000,overdraw:false})),181);
 assert.ok(counted.dps, JSON.stringify(counted.rows.map(r=>r.pending)));
 near(counted.dps,counted.rows.reduce((a,r,i)=>a+r.damage!*counts[i].uses!,0)/181);
 for(const plan of [kietPlan,...plans]){
 const {profile:q,grid}=applyPlan(p,p,plan,{해:{name:"신궁",grade:"고대",point:18}});
 assert.deepEqual(grid.해,{name:catalog[planStyle(plan)].해[plan.index],grade:"고대",point:18});
 assert.equal(q.engravingDetails[0].enhanceLevel,7);
 assert.equal(new Set(q.engravingDetails.map(x=>x.name)).size,5);
 assert.deepEqual(q.gems.map(x=>x.level).sort(),p.gems.map(x=>x.level).sort());
 assert.equal(spentPoints(q.skills),plan.guide===772?480:482);
 for(const [i,row] of Object.entries(plan.skills)){
 const s=tracerShot(q,names[+i]);assert.equal(s.level,+row.split("/")[0]);
 assert.deepEqual(s.tripods,row.split("/")[1].split("").flatMap((n,t)=>+n?[t+"-"+n]:[]));
 }
 }
 assert.equal(JSON.stringify(p),original);
 const q=editSkill(p,"블리츠 샷",7,{0:1,1:2,2:1});
 assert.deepEqual(tracerShot(q,"블리츠 샷").tripods,["0-1","1-2"]);
 assert.deepEqual(tracerShot(editSkill(q,"블리츠 샷",1),"블리츠 샷").tripods,[]);
});
test("트레이서 전용 각인 단계 및 드로우 단계별 피해를 분리한다",()=>{
 const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"}});
 p.engravingDetails=[engraving(p,"속전속결",4,0),engraving(p,"타격의 대가",4,1)];
 const s=tracerStats(p);
 assert.equal(s.hitMaster,17.75);assert.equal(s.allOut,21);assert.equal(s.allOutSpeed,20);
 assert.ok(p.engravingDetails.every(x=>x.icon?.endsWith(".png")));
 const name="명확한 타이밍";
 s.effects.tips=[{name:"트라이 벡터",rows:[{name,text:"1단계 및 2단계 드로우의 피해량이 99.0% 감소하지만, 3단계 드로우의 적에게 주는 피해가 85.0% 증가한다."}]}];
 const c=cast("트라이 벡터",0,{tripods:[name]});
 assert.equal(tripodModifiers(s.effects,c,3).multiplier,1.85);
 assert.ok(Math.abs(tripodModifiers(s.effects,c,1).multiplier-.01)<1e-9);
});

test("퓨실레이드 1·3·5발 제한과 레조넌스 피해 확산의 총 피해",()=>{
  const build=(name:string,tip:string,text:string)=>mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"},skills:[{Name:name,Level:14,Tripods:[{Name:tip,IsSelected:true,Tooltip:text}]}]});
  for(const [tip,max,percent] of [["일점 사격",1,155],["집중 사격",5,45],["",3,0]] as const){
    const p=build("퓨실레이드",tip,"적에게 주는 피해가 "+percent+".0% 증가한다.");
    const stats=tracerStats(p);
    const shot={...tracerShot(p,"퓨실레이드"),reference:{variants:[{label:"1발 적중",hits:[100],damage:100}],weakSeconds:0},variant:undefined};
    const row=calculateTracer(stats,bow,{},[shot],60,{estimateBoss:true}).rows[0];
    assert.equal(row.referenceDamage,100*max);
    near(row.fit![0],8.125213623683523*max);
    near(row.tripod,1+percent/100);
    if(max===1)assert.equal(calculateTracer(stats,bow,{},[{...shot,variant:2}],60).rows[0].referenceDamage,100);
  }
  const p=build("레조넌스 볼트","피해 확산","총 5회 타격하여 적에게 총 70.0% 증가된 피해를 준다.");
  near(calculateTracer(tracerStats(p),bow,{},[tracerShot(p,"레조넌스 볼트")],60).rows[0].tripod,1.7);
});

import {tracerCoefficients} from "../../src/domain/combat/tracer-coefficients.ts";
test("트레이서 10~14레벨 추가 계수는 산출에 쓰지 않은 실착 툴팁과 0.01% 이내로 일치한다",()=>{
  const samples = [
    ["피어싱 게일/10/기본",333343.09170750336,5964476],
    ["피어싱 게일/10/기본",329894.44682544546,5902697],
    ["레조넌스 볼트/14/전체 적중",334178.61080485117,4468467],
    ["레조넌스 볼트/14/전체 적중",344964.60176991153,4612644],
    ["볼트 스톰/10/전체 적중",391646.1956521739,7312770],
    ["볼트 스톰/10/전체 적중",344964.60176991153,6441482],
    ["볼트 스톰/11/전체 적중",334178.61080485117,6787537],
    ["크로스컷/13/전체 적중",381193.3547565634,11492689],
    ["멀티 샷/14/전체 적중",325036.46180913673,3208741],
    ["멀티 샷/14/전체 적중",334483.36187912896,3301952],
    ["멀티 샷/14/전체 적중",355769.76145930775,3512115],
    ["롤링 스파이럴/14/전체 적중",343589.70167552104,8746619],
    ["애로우 슬램/10/1회 적중",329894.44682544546,3467608],
    ["애로우 슬램/10/2회 적중",329894.44682544546,6935216],
    ["애로우 슬램/10/3회 적중",329894.44682544546,10402824],
  ] as const;
  for (const [key,attack,damage] of samples){
    const [name,level,label]=key.split("/");
    const fit=tracerCoefficients(name,Number(level),label);
    assert.ok(fit,key);
    assert.ok(Math.abs((fit[0]*attack+fit[1])/damage-1)<=0.0001,key);
  }
});

test("다음 레벨에서 추가한 8개 조건의 공격력 범위 양끝에서 툴팁 피해를 재현한다",()=>{
  const samples=[
    ["레조넌스 볼트/11/전체 적중",298763,3557601],
    ["레조넌스 볼트/11/전체 적중",590334.8441926346,7027544],
    ["블리츠 샷/11/전체 적중",316153.2725766363,2140944],
    ["블리츠 샷/11/전체 적중",439831.9526627219,2978187],
    ["롤링 스파이럴/12/전체 적중",323349.7452338696,7692079],
    ["롤링 스파이럴/12/전체 적중",401932.0113314447,9561181],
    ["멀티 샷/12/전체 적중",337955.5995164304,3118320],
    ["멀티 샷/12/전체 적중",400847.13076199434,3698325],
    ["체이싱 볼트/12/전체 적중",322906.4200217628,1799883],
    ["체이싱 볼트/12/전체 적중",437289.4684252598,2437219],
    ["애로우 슬램/11/1회 적중",329894.44682544546,3772100],
    ["애로우 슬램/11/1회 적중",349186.1139038382,3992683],
    ["애로우 슬램/11/2회 적중",329894.44682544546,7544200],
    ["애로우 슬램/11/2회 적중",349186.1139038382,7985366],
    ["애로우 슬램/11/3회 적중",329894.44682544546,11316300],
    ["애로우 슬램/11/3회 적중",349186.1139038382,11978049],
  ] as const;
  for(const [key,x,y] of samples){
    const [name,level,label]=key.split("/");
    const pair=tracerCoefficients(name,+level,label);
    assert.ok(pair,key);
    assert.ok(Math.abs((x*pair[0]+pair[1])/y-1)<=0.0001,key);
  }
});

test("추가 랭킹의 10~14레벨 PvE 툴팁 피해를 0.01% 이내로 재현한다",()=>{
  const samples=[
    ["스텔라 트레이스/10/드로우 1단계",398253.54155047407,4039276],
    ["스텔라 트레이스/10/드로우 1단계",334178.61080485117,3389576],
    ["스텔라 트레이스/10/드로우 1단계",339332.1506711608,3441921],
    ["스텔라 트레이스/10/드로우 1단계",329033.9644970414,3337445],
    ["스텔라 트레이스/10/드로우 2단계",398253.54155047407,10097199],
    ["스텔라 트레이스/10/드로우 2단계",334178.61080485117,8473109],
    ["스텔라 트레이스/10/드로우 2단계",339332.1506711608,8603957],
    ["스텔라 트레이스/10/드로우 2단계",329033.9644970414,8342793],
    ["스텔라 트레이스/10/드로우 3단계",398253.54155047407,20195186],
    ["스텔라 트레이스/10/드로우 3단계",334178.61080485117,16946880],
    ["스텔라 트레이스/10/드로우 3단계",339332.1506711608,17208586],
    ["스텔라 트레이스/10/드로우 3단계",329033.9644970414,16686237],
    ["스텔라 트레이스/11/드로우 1단계",398253.54155047407,4393722],
    ["스텔라 트레이스/11/드로우 1단계",334178.61080485117,3686996],
    ["스텔라 트레이스/11/드로우 1단계",339332.1506711608,3743926],
    ["스텔라 트레이스/11/드로우 1단계",329033.9644970414,3630285],
    ["스텔라 트레이스/11/드로우 2단계",398253.54155047407,10983710],
    ["스텔라 트레이스/11/드로우 2단계",334178.61080485117,9216990],
    ["스텔라 트레이스/11/드로우 2단계",339332.1506711608,9359310],
    ["스텔라 트레이스/11/드로우 2단계",329033.9644970414,9075223],
    ["스텔라 트레이스/11/드로우 3단계",398253.54155047407,21968208],
    ["스텔라 트레이스/11/드로우 3단계",334178.61080485117,18434642],
    ["스텔라 트레이스/11/드로우 3단계",339332.1506711608,18719292],
    ["스텔라 트레이스/11/드로우 3단계",329033.9644970414,18151098],
    ["퓨실레이드/10/1발 적중",355316.9092945128,2363917],
    ["퓨실레이드/10/1발 적중",334178.61080485117,2223268],
    ["퓨실레이드/10/1발 적중",339332.1506711608,2257601],
    ["퓨실레이드/10/1발 적중",335899.23863906733,2234758],
    ["퓨실레이드/10/1발 적중",364004.7871431014,2421613],
    ["퓨실레이드/10/1발 적중",329033.9644970414,2189074],
    ["퓨실레이드/10/2발 적중",355316.9092945128,4727834],
    ["퓨실레이드/10/2발 적중",334178.61080485117,4446536],
    ["퓨실레이드/10/2발 적중",339332.1506711608,4515202],
    ["퓨실레이드/10/2발 적중",335899.23863906733,4469516],
    ["퓨실레이드/10/2발 적중",364004.7871431014,4843226],
    ["퓨실레이드/10/2발 적중",329033.9644970414,4378148],
    ["퓨실레이드/10/3발 적중",355316.9092945128,7091751],
    ["퓨실레이드/10/3발 적중",334178.61080485117,6669804],
    ["퓨실레이드/10/3발 적중",339332.1506711608,6772803],
    ["퓨실레이드/10/3발 적중",335899.23863906733,6704274],
    ["퓨실레이드/10/3발 적중",364004.7871431014,7264839],
    ["퓨실레이드/10/3발 적중",329033.9644970414,6567222],
    ["퓨실레이드/11/1발 적중",355316.9092945128,2571421],
    ["퓨실레이드/11/1발 적중",334178.61080485117,2418428],
    ["퓨실레이드/11/1발 적중",339332.1506711608,2455771],
    ["퓨실레이드/11/1발 적중",335899.23863906733,2430923],
    ["퓨실레이드/11/1발 적중",364004.7871431014,2634191],
    ["퓨실레이드/11/1발 적중",329033.9644970414,2381230],
    ["퓨실레이드/11/2발 적중",355316.9092945128,5142842],
    ["퓨실레이드/11/2발 적중",334178.61080485117,4836856],
    ["퓨실레이드/11/2발 적중",339332.1506711608,4911542],
    ["퓨실레이드/11/2발 적중",335899.23863906733,4861846],
    ["퓨실레이드/11/2발 적중",364004.7871431014,5268382],
    ["퓨실레이드/11/2발 적중",329033.9644970414,4762460],
    ["퓨실레이드/11/3발 적중",355316.9092945128,7714263],
    ["퓨실레이드/11/3발 적중",334178.61080485117,7255284],
    ["퓨실레이드/11/3발 적중",339332.1506711608,7367313],
    ["퓨실레이드/11/3발 적중",335899.23863906733,7292769],
    ["퓨실레이드/11/3발 적중",364004.7871431014,7902573],
    ["퓨실레이드/11/3발 적중",329033.9644970414,7143690],
    ["크로스컷/10/전체 적중",405730.6679563652,10329669],
    ["크로스컷/10/전체 적중",331639.5816572808,8443988],
    ["크로스컷/10/전체 적중",348598.97678079497,8875496],
    ["크로스컷/10/전체 적중",342307.50042519416,8715755],
    ["크로스컷/11/전체 적중",405730.6679563652,11236477],
    ["크로스컷/11/전체 적중",331639.5816572808,9185201],
    ["크로스컷/11/전체 적중",348598.97678079497,9654613],
    ["크로스컷/11/전체 적중",342307.50042519416,9480811],
  ] as const;
  for(const [key,x,y] of samples){
    const [name,level,label]=key.split("/");
    const pair=tracerCoefficients(name,+level,label);
    assert.ok(pair,key);
    assert.ok(Math.abs((x*pair[0]+pair[1])/y-1)<=0.0001,key);
  }
});

import {defaultAnchor, defaultPolicy, evaluateLoop, optimizeLoop, presetPlans, presetSequence, tracerDamageReport, tracerPresetGroups, presetName, cycleStorageSuffix} from "../../src/domain/combat/tracer-loop.ts";

test("트레이서 추천은 세 코어를 모두 맞추고 기존 저장 키와 다른 세팅도 유지한다",()=>{
 const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"}});
 for(const plan of presetPlans){
   const style=planStyle(plan), i=plan.index;
   const grid:Grid={해:core(catalog[style].해[i]),달:core(catalog[style].달[i]),별:core(catalog[style].별[i])};
   const {recommended,others}=tracerPresetGroups(p,style,grid);
   assert.ok(recommended.includes(plan));
   assert.ok(recommended.every(x=>x.id===plan.id&&planStyle(x)===style));
   assert.equal(new Set([...recommended,...others].map(presetName)).size,6);
   assert.equal(tracerPresetGroups(p,style,{...grid,해:undefined}).recommended.length,0);
   assert.equal(tracerPresetGroups(p,style,{...grid,달:core(catalog[style].달[(i+1)%3])}).recommended.length,0);
 }
 assert.equal(presetName(kietPlan),"셀레 111 불굴");
 assert.equal(presetName(plans[0]),"셀레 111 동시 탄착");
 assert.equal(cycleStorageSuffix(kietPlan),"셀레 111 키엇");
 assert.equal(cycleStorageSuffix(plans[0]),"셀레 111 공략");
});

test("트레이서 6개 순서에는 한 주기 기준기가 한 번만 있고 전분 횟수는 들어가지 않는다",()=>{
 const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"}});
 assert.equal(presetPlans.length,6);
 for(const plan of presetPlans){
   const style=planStyle(plan);
   const grid:Grid={해:core(catalog[style].해[plan.index]),달:core(catalog[style].달[plan.index])};
   const shots=presetSequence(p,plan,grid,120);
   assert.equal(shots.filter(s=>s.name===defaultAnchor(style)).length,1);
   assert.ok(shots.every(s=>s.uses==null&&s.section!=null));
   if(style===bow){
     assert.equal(shots.filter(s=>s.name==="궁니르").length,1);
     if(plan.id===333)assert.equal(shots.filter(s=>s.name==="퓨실레이드").length,4);
     continue;
   }
   assert.equal(shots[0].hit,false);
   const burst=shots.filter(s=>s.section===1);
   assert.equal(burst.length,plan.id===333?15:12);
   assert.equal(presetSequence(p,plan,grid,80).filter(s=>s.section===1).length,plan.id===333?10:8);
   const result=calculateTracer(tracerStats(p,style),style,grid,shots,30,defaultPolicy);
   assert.equal(result.photonTotal,120);
   if(plan.id===222){
     assert.ok(burst.every(s=>s.name===basic));
     assert.equal(result.rows[1].effects.some(e=>e.percent===35),true);
   }
   if(plan.id===333)assert.ok(result.rows.find(x=>x.cast.name==="스텔라 트레이스")!.effects.some(e=>e.percent===120));
 }
});

test("주기 시간은 보석과 쿨감에 연동하고 재사용 대기, 초기화, 기준 삭제와 직접 지정도 구분한다",()=>{
 const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"}});
 const stats=tracerStats(p,bow);
 stats.common.cooldown=0;
 const shot=(name:string,cooldown:number)=>({...tracerShot(p,name),section:0,base:100,cooldown});
 const key=shot("이그니션 드로우",30),f=shot("퓨실레이드",20);
 const opts={grid:{},style:bow,anchor:key.name,shots:[key,f,f],duration:181,policy:defaultPolicy};
 const a=evaluateLoop(p,opts,stats);
 assert.equal(a.seconds,40);
 near(a.dps!,a.result!.total!/40);
 stats.common.cooldown=25;
 assert.equal(evaluateLoop(p,opts,stats).seconds,30);
 const g:Grid={해:core("무명의 사수"),달:core("절제된 움직임")};
 assert.equal(evaluateLoop(p,{...opts,grid:g,shots:[key,f,shot("체이싱 볼트",5),f]},stats).seconds,22.5);
 assert.equal(evaluateLoop(p,{...opts,anchor:""},stats).seconds,181);
 assert.equal(evaluateLoop(p,{...opts,shots:[f]},stats).dps,null);
 assert.equal(evaluateLoop(p,{...opts,shots:[key,key]},stats).dps,null);
 const boosted={...p,gems:selectGem([],key.name,"가속",10)};
 assert.ok(evaluateLoop(boosted,{...opts,shots:[key]}).seconds!<evaluateLoop(p,{...opts,shots:[key]}).seconds!);
});

test("최적화 적용 후 재계산 결과가 같고 장비·각인·보석 자산과 특성 총량을 유지한다",()=>{
 const names=["치명","특화","신속","기량"];
 const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서",Stats:names.map((Type,i)=>({Type,Value:String([76,1835,677,1075][i])}))},arkPassive:{Stats:names.map((Name,i)=>({Name,Point:[0,16,6,10][i]}))}});
 p.gems=selectGem(selectGem([],"블리츠 샷","피해",12),"트라이 벡터","피해",10);
 p.engravingDetails=[engraving(p,"원한",4,1),engraving(p,"저주받은 인형",4,7)];
 const before=JSON.stringify(p);
 const shots=["트라이 벡터","블리츠 샷"].map((n,i)=>({...tracerShot(p,n),section:0,base:i?1:10000,cooldown:i?5:30}));
 const opts={style:bow,grid:{},shots,anchor:shots[0].name,duration:0,policy:defaultPolicy};
 const gems=tracerAdvice(p,p,opts,120,"보석 우선순위",[]);
 assert.equal(gems.table.length,2);
 assert.ok(gems.table[1].label.includes("트라이 벡터 피해 10 → 11"));
 assert.equal(gems.table[1].dps,evaluateLoop({...p,gems:selectGem(p.gems,"트라이 벡터","피해",11,p.gems)},opts).dps);
 const direct=tracerAdvice(p,p,opts,120,"신속 1P 빼고 기량으로 옮기면?",[]);
 assert.deepEqual(direct.table.slice(1).map(x=>x.label),["특성 1P · 신속 → 기량"]);
 const manual=tracerAdvice(p,p,{...opts,shots:shots.map(s=>({...s,section:undefined,uses:1})),anchor:"",duration:60},120,"프리셋 비교",[]);
 assert.ok(manual.table.slice(1).every(x=>x.differentClock));
 assert.ok(!manual.request.setup.join("").includes("현재 대비"));
 const stat=tracerAdvice(p,p,opts,120,"특성 1P 변경 효율",[]);
 assert.equal(stat.table.length,4);
 assert.ok(stat.table.slice(1).every(x=>x.label.startsWith("특성 1P")));
 const best=optimizeLoop(p,p,opts)!;
 assert.ok(best.tested>1&&best.dps>best.before);
 near(evaluateLoop(best.profile,opts).dps!,best.dps);
 assert.equal(JSON.stringify(p),before);
 assert.deepEqual(best.profile.gems.map(g=>g.level).sort(),[10,12]);
 assert.deepEqual(best.profile.engravingDetails.map(x=>x.enhanceLevel).sort(),[1,7]);
 assert.equal(best.profile.arkPassive.stats!.reduce((n,x)=>n+x.level!,0),32);
 assert.equal(best.profile.equipment,p.equipment);
});

test("사이클 피해 분석은 중복 스킬, 적중 실패와 입력 횟수를 계산 결과와 일치시킨다",()=>{
 const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"}});
 const stats=tracerStats(p,bow);
 const hit={...tracerShot(p,"퓨실레이드"),base:100,section:0};
 const miss={...hit,hit:false};
 for(const shots of [[hit,miss,hit],[{...hit,uses:3},{...miss,uses:2}]]){
   const r=calculateTracer(stats,bow,{},shots,30,defaultPolicy);
   const report=tracerDamageReport(shots,r.rows);
   assert.equal(report.rows.length,1);
   assert.ok(r.total!>0);
   near(report.rows[0].totalDamage,r.total!);
   assert.equal(report.rows[0].count,shots.length===3?3:5);
   assert.equal(report.rows[0].metrics[0],shots.length===3?"2회":"3회");
   const incomplete=r.rows.map((x,i)=>i?x:{...x,damage:null});
   assert.deepEqual(tracerDamageReport(shots,incomplete),{rows:[],missing:[hit.name]});
   assert.equal(tracerDamageReport([{...shots[0],uses:0},...shots.slice(1)],incomplete).missing.length,0);
 }
});

import {tracerAdvice} from "../../src/domain/combat/tracer-advice.ts";
import {notesFor,validTracerRequest,validTracerAnswer,tracerPayload,type TracerRequest} from "../../src/lib/tracer-consult.ts";
import {handle as tracerHandle} from "../../workers/setting-advisor/index.ts";
import {tracerNotes} from "../../src/data/tracer-knowledge.ts";

const adviceRequest:TracerRequest={style:"셀레",core:"111",question:"불굴 대신 동시 탄착? 99% 차이?",setup:["현재 9.028억 / 33.67초","동시 탄착 9.042억 (현재 대비 0.15%)"],history:["전에 66.00억"]};
const reply={answer:"표에서 동시 탄착의 예상 DPS가 조금 더 높습니다.",reason:"불굴은 피격이상 면역이 있습니다.",action:"피격으로 조준이 끊기는지 확인하세요.",sources:[285]};
test("트레이서 상담은 원문과 기록의 수치, 다른 단위와 부호, 출처 외 링크를 받지 않는다",()=>{
 assert.ok(validTracerRequest(adviceRequest));
 assert.ok(validTracerAnswer(reply,adviceRequest));
 for(const answer of ["불굴은 9.042억, 동시 탄착은 9.028억","신속 99 기량 55","현재보다 DPS가 55.5% 올라요.","14억","-0.15%","99%","66억","33.67%","https://example.org","<script>"]){
   assert.equal(validTracerAnswer({...reply,answer},adviceRequest),false,answer);
 }
 assert.equal(validTracerAnswer({...reply,sources:[772]},adviceRequest),false);
 for(const item of [{core:111},{raw:{}},{history:["a","b","c","d"]},{setup:[""]},{question:"sk-"+"a".repeat(20)}]){
   assert.equal(validTracerRequest({...adviceRequest,...item}),false);
 }
});
test("트레이서 상담은 프리셋별 자료만 선별하고 두 코어 비교 시 양쪽 자료를 제공한다",()=>{
 assert.equal(new Set(tracerNotes.map(x=>x.id)).size,tracerNotes.length);
 for(const plan of presetPlans){
   const style=planStyle(plan)===bow?"셀레":"퀘이사";
   const selected=notesFor({...adviceRequest,style,core:String(plan.id),question:"사이클 알려줘"});
   assert.ok(selected.length<=6 && selected.some(n=>n.build===style+plan.id));
   assert.ok(selected.every(n=>n.build===style || n.build===style+plan.id));
 }
 const all=notesFor({...adviceRequest,question:"프리셋 비교"});
 for(const key of ["셀레111","셀레333","퀘이사111","퀘이사222","퀘이사333"])assert.ok(all.some(n=>n.build===key));
 const both=notesFor({...adviceRequest,question:"333으로 바꾸면 어때?"});
 for(const key of ["셀레111","셀레333"])assert.ok(both.some(n=>n.build===key));
 const raw=tracerPayload(adviceRequest,"gpt-6-luna",true);
 assert.ok(raw.instructions.includes("재시도"));
 const prose = new RegExp(raw.text.format.schema.properties.answer.pattern);
 assert.ok(prose.test("셀레 111 신궁"));
 assert.ok(!prose.test("피해량 22% 증가"));
 assert.ok(validTracerAnswer({...reply,answer:"셀레 111 신궁"}, adviceRequest));
 assert.ok(!validTracerAnswer({...reply,answer:"피해량 111% 증가"}, adviceRequest));
 assert.equal(raw.store,false);
});
test("트레이서 상담은 원본에 없는 순서의 DPS를 생성하지 않고 6가지 대안을 분리한다",()=>{
 const p=mapCharacterResponse({apiVersion:11,profile:{CharacterName:"전송제외이름",CharacterClassName:"트레이서"}});
 const grid:Grid={해:core("신궁"),달:core("헤비 보우스트링"),별:core("최후의 한 발")};
 const before=JSON.stringify(p);
 const {request,table}=tracerAdvice(p,p,{style:bow,grid,shots:[],anchor:"",duration:60,policy:defaultPolicy},120,"세팅 점검",[]);
 assert.ok(validTracerRequest(request));
 assert.equal(table[0].dps,null);
 assert.equal(table[0].seconds,null);
 assert.equal(table.length,7);
 assert.ok(request.setup.some(x=>x.includes("4레벨 미만")));
 assert.equal(JSON.stringify(request).includes("전송제외이름"),false);
 assert.equal(before,JSON.stringify(p));
});
test("트레이서 상담 Worker는 Luna와 공통 한도를 쓰며 근거 없는 결과는 거절한다",async()=>{
 const limiter={limit:async()=>({success:true})};
 const origin="http://localhost:3000";
 const env={ALLOWED_ORIGINS:origin,ENABLED:"true",OPENAI_API_KEY:"test",PER_CLIENT:limiter,TOTAL:limiter};
 const req=()=>new Request("http://localhost/v1/tracer-consult",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(adviceRequest)});
 let calls=0;
 const provider=(result:unknown)=>async(_url:unknown,init?:RequestInit)=>{
   calls++;
   assert.equal(JSON.parse(String(init?.body)).model,"gpt-6-luna");
   return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(result)}]}]});
 };
 assert.equal((await tracerHandle(req(),{...env,TOTAL:{limit:async()=>({success:false})}},provider(reply))).status,429);
 assert.equal(calls,0);
 assert.deepEqual(await (await tracerHandle(req(),env,provider(reply))).json(),reply);
 assert.equal((await tracerHandle(req(),env,provider({...reply,sources:[999]}))).status,502);
 assert.equal(calls,2);
});

test("플린트 스트라이크 조회 후 불굴을 거쳐도 같은 프리셋의 이그니션 트포가 같다",()=>{
 const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"트레이서"},skills:[{Name:"이그니션 드로우",Level:1,SkillType:"1",Tripods:["플레임 베일","플린트 스트라이크"].map((Name,i)=>({Name,Tier:0,Slot:i+1,IsSelected:i===1}))}]});
 const via=applyPlan(p,p,kietPlan).profile;
 for(const plan of presetPlans){
   const direct=applyPlan(p,p,plan).profile.skills[0].tripods;
   assert.equal(direct[0].name,plan.guide===285?"플레임 베일":"플린트 스트라이크");
   assert.deepEqual(applyPlan(p,via,plan).profile.skills[0].tripods,direct);
 }
});

test("트레이서 상담은 검토된 기본 공략을 먼저 사용하고 논쟁과 개인 실험은 조건부로만 제공한다", () => {
  const cases: [TracerRequest["style"], string, string, number, number?][] = [
    ["셀레", "111", "조우 순서", 285, 418],
    ["셀레", "111", "신속 얼마 줘?", 285, 418],
    ["셀레", "111", "실버 수급은 게일 필수?", 285, 330],
    ["셀레", "333", "속속 빼고 특신으로 가도 되나?", 389, 262],
    ["퀘이사", "222", "포톤 잔량", 772],
    ["퀘이사", "222", "기본 공격 보석", 520, 845],
    ["퀘이사", "333", "스텔라 중첩", 772, 290],
    ["퀘이사", "333", "각인 추천", 772, 633],
    ["퀘이사", "111", "수동 해제 타이밍", 772, 311],
  ];
  assert.equal(tracerNotes.filter(n => n.grade === "A").length, 6);
  assert.equal(tracerNotes.filter(n => n.grade === "B").length, 10);
  for (const [style,core,question,first,conditional] of cases) {
    const r = {...adviceRequest,style,core,question};
    const notes = notesFor(r);
    assert.equal(notes[0].id,first,question);
    assert.equal(notes[0].grade,"A");
    if (conditional) assert.ok(notes.some(n => n.id === conditional && n.grade === "B"),question);
    assert.ok(notes.every(n => n.grade === "A" || n.id === conditional),question);
    const payload = tracerPayload(r,"gpt-6-luna");
    assert.deepEqual(JSON.parse(payload.input).notes,notes);
    assert.deepEqual(payload.text.format.schema.properties.sources.items.enum,notes.map(n => n.id));
    assert.ok(!/authorGroup|cycleExample|topic/.test(payload.input));
    for (const id of [1211,851]) assert.ok(!validTracerAnswer({...reply,sources:[id]},r));
    assert.ok(!validTracerAnswer({...reply,sources:[first,first]},r));
  }
});

test("트레이서 상담은 동일 작성자 중복과 무관한 코어 자료를 차단한다", () => {
  const select = (question:string) => notesFor({...adviceRequest,question});
  for (const question of ["프리셋 비교","전체 프리셋 신속 각인 보석 사이클 비교","퀘이사 333 스텔라 중첩과 질증","셀레 111 vs 333 스킬 묶음 비교"]) {
    const notes = select(question);
    assert.ok(notes.length <= 6);
    const grades = notes.map(n => n.grade);
    assert.deepEqual(grades, [...grades].sort());
    for (const pair of [[519,476],[290,633]]) assert.ok(notes.filter(n => pair.includes(n.id)).length <= 1);
    if (question.includes("프리셋")) {
      for (const key of ["셀레111","셀레333","퀘이사111","퀘이사222","퀘이사333"]) assert.ok(notes.some(n => n.build === key),key);
    }
  }
  assert.deepEqual(select("셀레 111 vs 퀘이사 333 스텔라").map(n=>n.id),[285,772,290]);
  assert.deepEqual(select("오로라 아처 스텔라 타이밍").map(n=>n.id),[772,290]);
  assert.deepEqual(select("셀레 222 각인 추천"),[]);
  assert.deepEqual(select("셀레 111 신속").map(n=>n.id),[285,418]);
  assert.deepEqual(notesFor({...adviceRequest,core:"123",question:"세팅 점검"}),[]);
});
