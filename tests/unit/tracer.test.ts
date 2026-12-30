import test from 'node:test';
import assert from 'node:assert/strict';
import {mapCharacterResponse} from '../../src/domain/character/character-mapper.ts';
import {styles,basic,readGrid,catalog,slots,timeline,type Core,type Grid,type Cast} from '../../src/domain/combat/tracer-grid.ts';
import {tracerShot,tracerStats,tracerStyle,calculateTracer} from '../../src/domain/combat/tracer.ts';

const [bow,quasar]=styles;
const core=(name:string,point=17,grade:Core["grade"]="고대")=>({name,point,grade});
const cast=(name:string,at=0,opts:Partial<Cast>={}):Cast=>({name,at,bow:"기타",operation:"일반",tripods:[],...opts});
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8*Math.max(1,b),a+" != "+b);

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
  const star=calculateTracer(stats,bow,{},[{...tracerShot(p,"스텔라 트레이스"),base:1000}],10);
  near(star.rows[0].passive,1);
});
