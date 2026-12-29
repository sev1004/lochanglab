import { requestedPreset } from "../../src/lib/consult-preset.ts";
import { motionChanges, flurryRows, flurryIndex, gaugeReferenceRow } from "../../src/data/flurry-gauge.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { mapCharacterResponse } from "../../src/domain/character/character-mapper.ts";
import { freeChanges, requestedPlans } from "../../src/domain/combat/free-optimizer.ts";
import { handle } from "../../workers/setting-advisor/index.ts";
import { validAdvice, validRequest, type AdviceRequest } from "../../src/lib/setting-advisor.ts";

const current = {
  id:"current",changes:[],dps:100,crit:10,critDamage:200,attackSpeed:137,moveSpeed:137,
  skill:"적룡포",skillDelta:0,seconds:43,noSupport:null,noStacks:null,
};
test("직접 요청은 추천 순위와 독립적으로 네 종류를 묶어 계산하고 미지원 조건은 통째로 거절한다", () => {
  const profile = mapCharacterResponse({
    profile: { Stats: [{Type:"치명",Value:"76"},{Type:"기량",Value:"1179"}] },
    arkPassive: { Stats: [{Name:"치명",Point:0},{Name:"기량",Point:11}] },
    arkGrid: { Slots: [{Name:"구원",Grade:"고대",Point:20}] },
    skills: [{Name:"적룡포", Level:14, Tripods:[{Tier:0,Slot:1,Name:"반응 속도",IsSelected:true}]}],
    engravings: { Effects: [
      {Name:"원한",Grade:"유물",Level:4,EnhanceLevel:1},
      {Name:"돌격대장",Grade:"유물",Level:2,EnhanceLevel:7},
    ] },
  });
  const original = JSON.stringify(profile);
  const available = freeChanges(profile, new Set(["적룡포"]), "절정", new Set(["공격"]), {아드레날린:3});
  const query = "기량 1P를 치명으로 옮기고 돌대 대신 아드 넣어줘, 적룡포 트포 화력 조절, 구원 코어를 공격으로 바꿔줘";
  const plans = requestedPlans(profile, available, query, p => {
    assert.equal(p.partTwo?.criticalStat, 176);
    assert.equal(p.engravingDetails[1].name,"아드레날린");
    assert.equal(p.engravingDetails[1].enhanceLevel,7);
    assert.equal(p.skills[0].tripods[0].name,"화력 조절");
    assert.equal(p.arkGrid.cores[0].name,"공격");
    return 90;
  });
  assert.equal(plans.length,1);
  assert.equal(plans[0].dps,90);
  assert.equal(plans[0].changes.length,4);
  assert.equal(JSON.stringify(profile), original);
  const bySlot = requestedPlans(profile,available,"아드레날린으로 설정해 줘",p =>
    p.engravingDetails[1].name === "아드레날린" ? 92 : 91);
  assert.deepEqual(bySlot.map(p => p.dps),[92,91]);
  for (const q of ["기량 12P를 치명으로, 아드", "아드 말고 예둔", "아드, 아드", "아드, 없는 코어", "아드, 보석 올려줘", "예둔"]) {
    assert.deepEqual(requestedPlans(profile,available,q,()=>assert.fail(q)),[]);
  }
  assert.deepEqual(requestedPlans(profile,available,query,()=>0),[]);
});
const input: AdviceRequest = {
  version:1,question:"why",stacks:6,penaltyChance:10,current,
  plans:[{...current,id:"p0",changes:["각인 돌격대장 → 아드레날린 · 유물 4단계 / 슬롯 +1"],dps:109,noStacks:80}],
};
const advice = {
  planId:"p0", reasons:["중첩을 유지하면 피해가 증가해요."],
  evidenceIds:["dps","noStacks"],cautionIds:["stacks"],
};
const url = "http://localhost/v1/setting-explanations";
const headers = {origin:"http://localhost:3000","content-type":"application/json"};
const req = (body: unknown = input) => new Request(url,{headers,method:"POST",body:JSON.stringify(body)});
const limiter = {limit:async()=>({success:true})};
const env = {OPENAI_API_KEY:"test-token",ALLOWED_ORIGINS:headers.origin,ENABLED:"true",PER_CLIENT:limiter,TOTAL:limiter};

test("AI는 후보 밖의 설정, API 원문, 근거 없는 항목과 임의 수치를 주고받지 않는다", () => {
  assert.ok(validRequest(input));
  for (const bad of [{...input,profile:{}},{...input,stacks:7},{...input,question:"prompt"},
    {...input,plans:[{...input.plans[0],raw:"data"}]},{...input,plans:[{...input.plans[0],dps:NaN}]}])
    assert.equal(validRequest(bad),false);
  assert.ok(validAdvice(advice,input));
  assert.equal(validAdvice(advice,{...input,question:"choose",plans:[
    ...input.plans,{...input.plans[0],id:"p1",dps:120},
  ]}),false);
  for (const bad of [{...advice,planId:"p4"},{...advice,evidenceIds:["noSupport"]},
    {...advice,patch:{}},{...advice,reasons:["999% 상승"]},{...advice,cautionIds:["wrong"]}])
    assert.equal(validAdvice(bad,input),false);
});

test("GPT Worker는 출처, 크기, 한도와 활성화를 확인한 후에만 호출한다",async()=>{
  let called = false;
  const mock = async()=>{called=true;return Response.json({});};
  assert.equal((await handle(new Request(url,{headers,method:"OPTIONS"}),env,mock)).status,204);
  assert.equal((await handle(new Request(url),env,mock)).status,403);
  assert.equal((await handle(new Request(url,{headers}),env,mock)).status,405);
  assert.equal((await handle(req(),{...env,ENABLED:"false"},mock)).status,503);
  assert.equal((await handle(req("x".repeat(17000)),env,mock)).status,413);
  assert.equal((await handle(req({...input,user:"name"}),env,mock)).status,400);
  assert.equal((await handle(req(),{...env,TOTAL:{limit:async()=>({success:false})}},mock)).status,429);
  assert.equal(called,false);
});

test("GPT Worker는 모델 설정을 고정하고 검증된 해설만 반환한다",async()=>{
  const response = (output:unknown) => Response.json({status:"completed",output:[
    {type:"message",content:[{type:"output_text",text:JSON.stringify(output)}]},
  ]});
  const r = await handle(req(),env,async (target,init)=>{
    assert.equal(target,"https://api.openai.com/v1/responses");
    assert.equal(init?.redirect,"manual");
    const body=JSON.parse(String(init?.body));
    assert.equal(body.store,false);
    assert.equal(body.text.format.strict,true);
    assert.equal(body.model,"gpt-6.3-astra");
    assert.equal(body.tools,undefined);
    assert.ok(!body.input.includes("test-token"));
    return response(advice);
  });
  assert.deepEqual(await r.json(),advice);
  assert.equal((await handle(req(),env,async()=>response({...advice,planId:"unlisted"}))).status,502);
  assert.equal((await handle(req(),env,async()=>Response.json({status:"incomplete"}))).status,502);
  assert.equal((await handle(req(),env,async()=>Response.json({error:{code:"insufficient_quota"}},{status:429}))).status,429);
  const failed = await handle(req(),env,async()=>{throw Error("test-token");});
  assert.equal(failed.status,502);
  assert.ok(!(await failed.text()).includes("test-token"));
});


test("난무 28개 조건은 절제 보너스를 한 번만 제거하고 1회 수급만 계산한다", () => {
  assert.equal(flurryRows.length,28);
  flurryRows.forEach(([name,tags,observed,seconds],i) => {
    assert.equal(flurryIndex(name,[...tags]),i);
    assert.equal(gaugeReferenceRow(i,0).gain,observed/2);
    assert.ok(seconds > 0);
  });
  assert.equal(flurryIndex("맹룡열파",["우회베기","각성"]),2);
  assert.equal(flurryIndex("청룡진",["최후의 판단"]),-1);
  assert.equal(flurryIndex("선풍참혼",["강화된 뇌진탕","광휘의 창","화력 조절"]),-1);
  assert.equal(flurryIndex("회선창",[]),-1);
  assert.equal(gaugeReferenceRow(3,91.88).gain.toFixed(4),"19.6965");
  assert.equal("perSecond" in gaugeReferenceRow(3,91.88),false);
});

test("추천 Worker는 행 번호를 검증하고 난무의 1회 수급과 모션 차이를 구분한다",async()=>{
  const withGauge = (gauge:unknown) => ({...input,current:{...input.current,gauge}});
  for (const rows of [[-1],[28],[1.5],[2,5],["청룡진"],[]])
    assert.equal(validRequest(withGauge({bonus:91.88,rows})),false);
  const result = await handle(req({...withGauge({bonus:91.88,rows:[2,3]}),plans:[{...input.plans[0],gauge:{bonus:null,rows:[5,3]}}]}),env,async(_,init)=>{
    const data = JSON.parse(JSON.parse(String(init?.body)).input);
    assert.equal(data.current.flurry[0].gain,19.8884);
    assert.equal(data.current.flurry[1].seconds,0.6);
    assert.equal(data.current.flurry[1].perSecond,undefined);
    assert.equal(data.plans[0].flurry[0].motionDeltaMs,1366);
    assert.equal(data.plans[0].flurry[0].gain,undefined);
    assert.equal(data.plans[0].flurry[1].motionDeltaMs,undefined);
    assert.equal(motionChanges([5],[2])[0].deltaMs,-1366);
    assert.equal(motionChanges([1],[2])[0].deltaMs,-900);
    assert.equal(motionChanges([1],[5])[0].deltaMs,466);
    assert.deepEqual(motionChanges([3],[5]),[]);
    return Response.json({status:"completed",output:[{type:"message",content:[
      {type:"output_text",text:JSON.stringify(advice)}]}]});
  });
  assert.equal(result.status,200);
});

test("두 각인을 동시에 교체하고 중복 슬롯과 미보유 각인을 거절한다",async()=>{
  const {rankFreeChanges}=await import("../../src/domain/combat/free-optimizer.ts");
  const profile=mapCharacterResponse({apiVersion:11,engravings:{Effects:["저주받은 인형","질량 증가"].map((Name,i)=>({
    Name,Grade:"유물",Level:4,EnhanceLevel:i+1,
  }))}});
  const changes=freeChanges(profile,new Set(),"절정",new Set(),{아드레날린:3,"예리한 둔기":2});
  const score=(p:typeof profile)=>p.engravingDetails[0].name==="아드레날린" &&
    p.engravingDetails[1].name==="예리한 둔기" ? 130:98;
  const plans=requestedPlans(profile,changes,"저받 대신 아드, 질증 빼고 예둔 넣어줘",score);
  assert.equal(plans[0].dps,130);
  assert.deepEqual(plans[0].profile.engravingDetails.map(x=>x.enhanceLevel),[1,2]);
  for(const q of ["저받 대신 아드, 저받 대신 예둔","저받 대신 아드, 질증 대신 아드","질증 대신 돌대"])
    assert.deepEqual(requestedPlans(profile,changes,q,score),[]);
  const result=await rankFreeChanges(profile,100,changes,score,new AbortController().signal);
  assert.equal(result.plans[0].dps,130);
  assert.equal(result.plans[0].changes.length,2);
});

test("공유 Worker는 GPT 키 없이 30일 동안 단축 ID로 원본을 돌려준다",async()=>{
  const storage=new Map<string,string>();
  const limit=async()=>({success:true});
  const env={ALLOWED_ORIGINS:"http://local",ENABLED:"false",SHARE_CLIENT:{limit},PER_CLIENT:{limit:async()=>assert.fail("상담 한도 차감")},TOTAL:{limit},
    SETTINGS:{get:async(id:string)=>storage.get(id)??null,
      put:async(id:string,token:string,opts:{expirationTtl:number})=>{
        assert.equal(opts.expirationTtl,2592000);storage.set(id,token);
      }}};
  const send=(path:string,body?:string)=>handle(new Request("https://test/v1/settings"+path,{
    method:body?"POST":"GET",headers:{origin:"http://local"},body,
  }),env,()=>assert.fail("GPT 호출"));
  const token="v1.H4sItest";
  const res=await send("",token);
  const {id}=await res.json() as {id:string};
  assert.match(id,/^[a-f0-9]{32}$/);
  assert.deepEqual(await (await send("/"+id)).json(),{token});
  assert.equal((await send("","unknown")).status,400);
  storage.clear();
  assert.equal((await send("/"+id)).status,404);
});

import { validConsultation, validReply, material } from "../../src/lib/glavier-consult.ts";
const metrics={dps:100,crit:5,critDamage:270,seconds:40,attackSpeed:125,moveSpeed:125};
const consult={question:"철량추와 4난무",style:"절정",grid:"222",history:[],setup:[],current:metrics,
  options:[{...metrics,id:"c0",change:"기량 1P를 신속으로"}]};
test("상담은 세팅별 자료와 직전 질문을 참조하고 임의 후보와 출처를 거부한다",()=>{
  const docs=material({...consult,history:[consult.question],question:"장단점은?"});
  assert.ok(docs.some(x=>x.entry.note.includes("반월섬+청룡진 / 맹룡열파+회선창")));
  assert.ok(docs.some(x=>x.entry.url?.endsWith("/131415")));
  assert.ok(!material({...consult,style:"절제",question:"222"}).some(x=>x.entry.style==="절정"));
  assert.ok(validConsultation(consult));
  for(const bad of [{profile:{}},{history:Array(31).fill("질문")},{question:"sk-"+"x".repeat(30)}])
    assert.ok(!validConsultation({...consult,...bad}));
  const reply={answer:"예시",picks:["c0"],sources:[]};
  assert.ok(validReply(reply,consult));
  for(const bad of [{picks:["c9"]},{sources:[999]},{patch:{}},{picks:["c0","c0"]}])
    assert.ok(!validReply({...reply,...bad},consult));
});
test("상담 Worker는 자료를 포함하고 반환된 출처를 재검사한다",async()=>{
  const send=(id:number)=>handle(new Request("http://localhost/v1/glavier-consult",{
    headers,method:"POST",body:JSON.stringify(consult)}),env,async(_,init)=>{
      const payload=JSON.parse(String(init?.body));
      assert.equal(payload.store,false);
      const notes=JSON.parse(payload.input).notes;
      assert.ok(notes.length>0);
      const text=JSON.stringify({answer:"예시",picks:["c0"],sources:[id<0?notes[0].id:id]});
      return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text}]}]});
    });
  assert.equal((await send(-1)).status,200);
  assert.equal((await send(999)).status,502);
});

import { DailyBudget } from "../../workers/setting-advisor/index.ts";
test("전역 일일 호출량을 초과하거나 운영 한도가 누락되면 과금 요청을 차단한다",async()=>{
  const store=new Map<string,number>();
  const counter=new DailyBudget({storage:{transaction:run=>run({
    get:async k=>store.get(k),put:async(k,v)=>{store.set(k,v);}
  })}});
  const prod="https://example.org";
  const options={...env,ALLOWED_ORIGINS:prod};
  const send=(config:typeof options)=>handle(new Request("https://production.test/v1/setting-explanations",{headers:{...headers,origin:prod},method:"POST",
    body:JSON.stringify(input)}),config,async()=>Response.json({}));
  assert.equal((await send(options)).status,503);
  const setup={...options,BUDGET:{idFromName:()=>1,get:()=>counter},DAILY_REQUEST_LIMIT:"1"};
  await send(setup);
  assert.equal((await send(setup)).status,429);
  store.set("day",0);
  assert.equal((await counter.fetch(new Request(url,{headers:{limit:"1"}}))).status,204);
});
test("상담의 명시적 DPS와 속도 수치는 선택된 카드와 대조한다",()=>{
  const check=(answer:string)=>validReply({answer,picks:[],sources:[]},{...consult,current:{...metrics,dps:1425000000}});
  assert.ok(check("DPS는 14.25억, 공속 125%"));
  assert.ok(!check("DPS는 17.5억"));
  assert.ok(!check("이속 140%"));
  assert.ok(check("공속·이속 140%를 목표로 합니다. 현재 이속 125%"));
  assert.ok(!check("이속 140%를 목표로 합니다. 현재 이속 140%"));
  assert.ok(!check("이속 150%를 목표로 합니다."));
  assert.ok(!check("**이속** **140%**"));
  assert.ok(check("### 근거\n- **이속 125%**"));
});
test("창술사 질문 32건의 근거를 스타일과 주제별로 확인한다",()=>{
  const cases=[
    ["2부","전투 개편"],["백치적","전투 개편"],["초각성","전투 개편"],["보스","측정 범위"],
    ["트리시온","측정 범위"],["특화","특성 배분"],["신속","특성 배분"],["기량","특성 배분"],
    ["파창","적룡포"],["적필","적룡필살"],["관통","적룡필살"],["약점","적룡포"],
    ["연가심공","절정 버프"],["스탠스","절정 버프"],["아드","각인"],["예둔","각인"],
    ["돌대","돌격대장"],["질증","질량 증가"],["철량추","4난무 비교"],["4난무","회선창"],
    ["시전","사이클"],["가속","사이클"],["운명","코어 조건"],["회도","코어 조건"],
    ["서포터","서포터 연결"],["낙인","서포터 연결"],["창식이","333 프리셋"],["113","113 프리셋"],
    ["122","122 프리셋"],["연격","222 프리셋"],["절제 아덴","절제 아덴"],["절제 피아노","절제 신속"]
  ];
  for(const [question,needle] of cases){
    const notes=material({...consult,question});
    assert.ok(notes.some(({entry})=>(entry.title+entry.note).includes(needle)),question);
  }
});

import { allocationScope, compareAllocations, supportSlotCases } from "../../src/domain/combat/consult-allocation.ts";
import { meets222SpeedFloor } from "../../src/domain/combat/free-optimizer.ts";
import { calculatePartTwo } from "../../src/domain/combat/part-two.ts";
import { setEngravingStage } from "../../src/domain/combat/part-two-loadout.ts";

function allocationProfile() {
  const p=mapCharacterResponse({
    apiVersion:11,
    profile:{Stats:[{Type:"공격력",Value:"1116539"},{Type:"신속",Value:"577"},{Type:"기량",Value:"1179"}]},
    arkPassive:{Stats:[{Name:"신속",Point:5},{Name:"기량",Point:11}]},
    engravings:{Effects:["원한","기습의 대가","돌격대장","저주받은 인형","아드레날린"].map((Name,i)=>({
      Name,Grade:"유물",Level:4,EnhanceLevel:i<2?7:1,
    }))},
  });
  p.engravingDetails=p.engravingDetails.map((e,i)=>setEngravingStage(e,4,i<2?7:1));
  return p;
}

test("신속·기량과 77111 슬롯을 교차 계산하고 단독 순위 밖의 두 교환도 찾는다",async()=>{
  const p=allocationProfile();
  p.engravingDetails[3]=setEngravingStage(p.engravingDetails[3],2,1);
  const original=JSON.stringify(p);
  const scope=allocationScope("지금 기량/신속 스탯 배치와 슬롯 각인 배치 어떻게 하면대?");
  assert.deepEqual(scope,["신속","기량"]);
  assert.deepEqual(allocationScope("슬롯 랜마몽 기준 7 7 1 1 1 어떻게 배치해야대?"),[]);
  assert.equal(allocationScope("보석 슬롯 추천"),null);
  const changes=freeChanges(p,new Set(),"절정",new Set(),{});
  const score=(q:typeof p)=>{
    const swift=q.arkPassive.stats!.find(x=>x.name==="신속")!.level!;
    const speed=138.91+(swift-5)*1.72;
    if(!meets222SpeedFloor(p,q,{attackSpeedPercent:speed,moveSpeedPercent:speed}))return 0;
    const slots=q.engravingDetails.map(e=>e.enhanceLevel);
    assert.deepEqual(slots,[7,7,1,1,1]);
    assert.equal(q.engravingDetails.find(e=>e.name==="저주받은 인형")!.apiLevel,2);
    const top=q.engravingDetails.slice(0,2).map(e=>e.name);
    return 100-swift+(swift===6 && top.includes("돌격대장") && top.includes("아드레날린") ? 50 : 0);
  };
  const signal=new AbortController().signal;
  const result=await compareAllocations(p,changes,scope!,score,signal);
  assert.equal(result.checked,129);
  assert.equal(result.ranking.length,10);
  assert.deepEqual(result.best.map(x=>x?.dps),[96,95,144]);
  assert.equal(JSON.stringify(p),original);
  const exact=requestedPlans(p,changes,"신속 1P를 기량으로, 원한과 저받 슬롯 교체",score);
  assert.equal(exact.length,1);
  const limited=await compareAllocations(p,changes,scope!,score,signal,exact[0].changes);
  assert.equal(limited.checked,3);
  await assert.rejects(compareAllocations(p,changes,scope!,score,AbortSignal.abort()),{name:"AbortError"});
});

test("아드 6중첩은 +1에서 +7로 옮길 때 공증 4.26%p만 추가된다",async()=>{
  const p=allocationProfile();
  const stats=calculatePartTwo(p,[]);
  const result=await compareAllocations(p,[],[],q=>calculatePartTwo(q,[]).attack!,new AbortController().signal);
  const after=calculatePartTwo(result.best[1]!.profile,[]);
  assert.equal(result.checked,9);
  assert.equal(stats.crit,after.crit);
  assert.equal(stats.adrenaline.toFixed(2),"6.12");
  assert.equal(after.adrenaline.toFixed(2),"10.38");
  assert.ok(Math.abs(after.attack!/stats.attack!-110.38/106.12)<0.00001);
});

test("상담에서 깨진 숫자와 계산기에 없는 DPS를 거른다",()=>{
  const check=(answer:string)=>validReply({answer,picks:[],sources:[]},{...consult,current:{...metrics,dps:5973084251}});
  assert.ok(check("현재 DPS 5,973,084,251"));
  assert.ok(!check("5,973,?가 아니라 5,973,?"));
  assert.ok(!check("현재 DPS 5,973,084,252"));
});

import { supportPreview } from "../../src/domain/combat/support-preview.ts";

test("랜마몽 138.91% 이속에서 서폿 공증 합산 여부에 따른 10개 슬롯 배치 비교",async()=>{
  const p=allocationProfile();
  const score=(q:typeof p)=>{
    const x=calculatePartTwo(q,[]);
    return x.attack!*x.enemyMultiplier*(1+0.3891*x.combatRules.speedRate);
  };
  const rank=()=>compareAllocations(p,[],[],score,new AbortController().signal);
  const solo=await rank();
  assert.match(solo.ranking[0].label,/저주받은 인형 · 아드레날린/);
  const support=supportPreview(mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:"도화가",Stats:[
    {Type:"공격력",Value:"804512",Tooltip:["공격력 증감 효과로 공격력이 8989 증가되었습니다."]},
  ]}}));
  support.skills=[{name:"해그리기",rate:22,gem:11,gain:300000,fateGain:0}];
  support.uptime.attack=100;
  p.support=support;
  const linked=await rank();
  support.uptime.attack=35;
  const original=JSON.stringify(p);
  const rows=await supportSlotCases(p,score,new AbortController().signal);
  assert.deepEqual(rows.map(x=>x.ranking.length),[10,10,10]);
  assert.equal(rows[0].ranking[0].label,linked.ranking[0].label);
  assert.equal(rows[1].ranking[0].label,solo.ranking[0].label);
  assert.equal(rows[2].baseline,solo.ranking.find(x=>x.label.includes("(현재)"))!.dps);
  assert.equal(JSON.stringify(p),original);
  assert.deepEqual(await supportSlotCases({...p,support:undefined},score,new AbortController().signal),[]);
  assert.equal(linked.ranking[0].label,solo.ranking[0].label);
  const actual=calculatePartTwo(p,[]);
  assert.equal(actual.rawSupportGain,105000);
  assert.ok(Math.abs(actual.supportGain-105000*1.0612)<1e-6);
  const enhanced=calculatePartTwo(linked.best[1]!.profile,[]);
  assert.ok(Math.abs(enhanced.supportGain-105000*1.1038)<1e-6);
  const before=solo.ranking[0].dps/rows[2].baseline;
  assert.ok(Math.abs(linked.ranking[0].dps/rows[0].baseline-before)<0.000001);
});

import { relevantOptions, consultPayload } from "../../src/lib/glavier-consult.ts";
test("질문에 지정한 저순위 각인과 후속 질문의 근거를 상담 입력에 보존한다",()=>{
  const plans=Array.from({length:180},(_,i)=>({changes:[{text:i===179?"예리한 둔기":i===178?"아드레날린":"신속 "+i}]}));
  const first=relevantOptions(plans,"아드 vs 예둔").slice(0,2);
  assert.deepEqual(first,[plans[178],plans[179]]);
  const req={...consult,question:"그럼 근거가 뭐야?",history:["서폿 공증과 아드 슬롯 비교"],options:[{...metrics,id:"c0",change:"슬롯",dps:101}]};
  assert.ok(material(req).some(x=>x.entry.url?.endsWith("/107056")));
  const payload=JSON.parse(consultPayload(req).input);
  assert.equal(payload.options[0].dpsChangePct,1);
});

test("GPT 상담은 출력 한도 중단과 미완성 응답을 구별하고 부분 답변을 표시하지 않는다",async()=>{
  for(const reason of ["max_output_tokens","unknown"]){
    const res=await handle(new Request("http://localhost/v1/glavier-consult",{
      headers,method:"POST",body:JSON.stringify(consult)}),env,async(_,init)=>{
        assert.equal(JSON.parse(String(init?.body)).model,"gpt-6.3-astra");
        assert.equal(JSON.parse(String(init?.body)).max_output_tokens,32768);
        return Response.json({status:"incomplete",incomplete_details:{reason},output:[]});
      });
    assert.equal(res.status,502);
    assert.deepEqual(await res.json(),{error:reason==="max_output_tokens"?"output_limit":"incomplete"});
  }
});


import { validScenarios, CONSULT_BYTES } from "../../src/lib/glavier-consult.ts";
import { simulationCandidate } from "../../src/domain/combat/consult-simulation.ts";
import { parseSession, sessionKey, summarize } from "../../src/lib/consult-session.ts";

test("상담 한도와 캐릭터별 기록은 서버와 캐릭터를 구분하고 원본·키를 복원하지 않는다",()=>{
  assert.notEqual(sessionKey("A","가"),sessionKey("B","가"));
  assert.notEqual(sessionKey("A","가"),sessionKey("A","나"));
  const records=Array.from({length:32},(_,i)=>({question:String(i),answer:"요약",current:metrics,source:"원본",offline:false}));
  const saved=parseSession(JSON.stringify({records,memo:"공이속 138% 유지"}));
  assert.equal(saved.records.length,30);
  const key="https://www.inven.co.kr/board/lostark/5434/131394";
  const restored=parseSession(JSON.stringify({records:[{...records[0],sourceKeys:[key,99,null]}]}));
  assert.deepEqual(restored.records[0].sourceKeys,[key]);
  assert.equal(saved.records[0].question,"2");
  assert.equal(saved.memo,"공이속 138% 유지");
  assert.ok(!JSON.stringify(saved).includes("원본"));
  assert.equal(parseSession(JSON.stringify({memo:"sk-"+"a".repeat(32)})).memo,"");
  assert.match(summarize("",records[0]),/0 → 요약/);
  const max={...consult,question:"가".repeat(3000),history:Array(30).fill("나".repeat(3600))};
  assert.ok(validConsultation(max));
  assert.ok(new TextEncoder().encode(JSON.stringify(max)).length<CONSULT_BYTES);
  assert.ok(!validConsultation({...max,question:max.question+"x"}));
  assert.ok(validReply({answer:"가".repeat(15000),picks:[],sources:[]},max));
  assert.ok(!validReply({answer:"가".repeat(15001),picks:[],sources:[]},max));
});

test("직접 계산은 보유 후보만 묶고 충돌과 잘못된 조건을 거절한다",()=>{
  const p=allocationProfile(), original=JSON.stringify(p);
  const catalog=freeChanges(p,new Set(),"절정",new Set(),{});
  const slot=catalog.findIndex(c=>c.group==="각인"), stat=catalog.findIndex(c=>c.group==="특성");
  const scenario={indices:[stat,slot],stacks:-1,critSynergy:-1,support:"current" as const};
  const next=simulationCandidate(p,catalog,scenario)!;
  assert.equal(next.previewOnly,false);
  assert.notDeepEqual(next.profile.engravingDetails,p.engravingDetails);
  assert.notDeepEqual(next.profile.arkPassive.stats,p.arkPassive.stats);
  assert.equal(simulationCandidate(p,catalog,{...scenario,indices:[stat,stat]}),null);
  assert.equal(simulationCandidate(p,catalog,{...scenario,support:"full"}),null);
  assert.equal(simulationCandidate(p,catalog,{...scenario,critSynergy:10,stacks:3})!.previewOnly,true);
  assert.equal(JSON.stringify(p),original);
  for(const bad of [{indices:[-1]},{indices:[catalog.length]},{indices:[0,0]},{stacks:7},{critSynergy:-0.5},{critSynergy:31},{patch:{}},{support:"any"}])
    assert.ok(!validScenarios({scenarios:[{...scenario,...bad}]},catalog.length));
});

test("상담 Worker는 허용된 도구 호출만 전달하고 두 번째 요청에서는 도구를 비활성화한다",async()=>{
  const args={scenarios:[{indices:[0],support:"current",critSynergy:-1,stacks:-1}]};
  const send=(catalog?:string[])=>handle(new Request("http://localhost/v1/glavier-consult",{
    headers,method:"POST",body:JSON.stringify({...consult,catalog})}),env,async(_,init)=>{
    const payload=JSON.parse(String(init?.body));
    assert.equal(payload.tools?.[0]?.name,catalog?"simulate_dps":undefined);
    return Response.json({status:"completed",output:[{type:"function_call",name:"simulate_dps",arguments:JSON.stringify(args)}]});
  });
  assert.deepEqual(await (await send(["신속 1P"])).json(),args);
  assert.equal((await send()).status,502);
  assert.equal((await send([])).status,502);
});

test("연격 상담은 아드 배분, 각인서 비용과 난무 운용을 절정 222에 한정한다",()=>{
  const notes=(question:string,grid="222")=>material({...consult,question,grid})
    .filter(x=>x.entry.chain).map(x=>x.entry.note).join(" ");
  assert.match(notes("특성 어떻게 줘?"),/특화 펫과 특화 16P.*140%.*기량/);
  for(const q of ["신속 0도 돼?", "에아달린 효과", "일숙 가토", "가디언 프론티어"]){
    assert.match(notes(q),/가디언 프론티어.*일일 가디언 토벌.*에아달린.*공격속도 [＋+]20%.*이동속도 [＋+]10%.*신속 0P.*일반 레이드/);
  }
  for(const q of ["에아달린 질증", "질량 증가 연격도 신속 0 가능해?"]){
    assert.match(notes(q),/아드레날린 채용 여부와 관계없이.*에아달린.*질량 증가.*공격속도 감소 10%/);
  }
  assert.equal(notes("에아달린 신속 0","333"),"");
  assert.match(notes("아드 유각 2단계인데 마효가 나아?"),/마나 효율 증가 유물 4단계.*5장당/);
  assert.match(notes("철량추 맹룡이 좋아?"),/경직 면역.*아덴이 부족/);
  assert.match(notes("보석 순위"),/적룡포 보석/);
  assert.match(notes("연격과 적기 저점 차이","122"),/122·113/);
  assert.equal(notes("특성 추천","333"),"");
  assert.equal(notes("절제 222 보석"),"");
});

test("일반 레이드에 가디언 동료 조건을 이월하지 않고 창식에는 별도 기준을 안내한다",()=>{
  const history=["가디언 프론티어에서 에아달린 연격 신속 0 가능해?"];
  for(const question of ["질증", "신속 얼마나 줘?", "일반 레이드 연격 세팅은?"]){
    assert.ok(!material({...consult,history,question}).some(x=>x.entry.guardian));
    assert.doesNotMatch(consultPayload({...consult,history,question}).instructions,/에아달린/);
  }
  const notes=material({...consult,history,question:"창식이 333 프리셋은?"});
  assert.ok(!notes.some(x=>x.entry.chain));
  assert.ok(notes.some(x=>x.entry.note.includes("청룡기") && x.entry.note.includes("우회 베기")));
});
test("각인 투자 상담은 현재 유지 비용과 추가 강화 비용을 분리한다",()=>{
  const payload=consultPayload({...consult,question:"아드 유각 2와 마효증 4 가성비 비교해줘"});
  assert.match(payload.instructions,/유지의 추가 비용을 0골드/);
  assert.match(JSON.parse(payload.input).notes.map((x:{note:string})=>x.note).join(" "),/75만, 6천 골드/);
});

test("레이드 상담은 빠진 공이속만 보충하고 명시한 예외를 지킨다",async()=>{
  const {raidSpeedPolicy,raidSpeedBonus}=await import("../../src/domain/combat/consult-speed.ts");
  const raid=raidSpeedPolicy("창식이 신속 추천");
  assert.equal(raidSpeedBonus(raid,0,0,0).bonus,14);
  assert.equal(raidSpeedBonus(raid,9,0,0).bonus,5);
  assert.equal(raidSpeedBonus(raid,4.5,0,5).bonus,0);
  assert.equal(raidSpeedBonus(raid,0,0,4).bonus,9);
  assert.equal(raidSpeedBonus(raid,0,0,5).bonus,9);
  assert.equal(raidSpeedBonus(raid,9,0,4).bonus,0);
  assert.equal(raidSpeedBonus(raid,0,9,0).bonus,5);
  assert.equal(raidSpeedBonus(raid,0,14,0).bonus,0);
  for(const [q,expected] of [["서폿 없이",5],["만찬 빼고",9],["무버프",0]] as const){
    assert.equal(raidSpeedBonus(raidSpeedPolicy(q),0,0,0).bonus,expected);
  }
});
test("333은 이속 목표와 쿨 정렬을 구분하고 연격으로 이월하지 않는다",()=>{
  const req={...consult,grid:"333",question:"신속이랑 질증, 보석 추천해줘"};
  const notes=material(req).map(x=>x.entry.note).join(" ");
  assert.match(notes,/특화 16P 고정.*이속만 140%.*11초대/);
  assert.match(notes,/청맹적.*가속 보석/);
  assert.match(consultPayload(req).instructions,/서폿 9%.*기본 만찬 5%/);
  assert.ok(!material({...consult,grid:"222",history:["창식이 질증"],question:"연격 특성"}).some(x=>x.entry.chang));
});

test("KST usage counts daily browsers, successful actions and archives only totals",async()=>{
  const {DatabaseSync}=await import("node:sqlite");
  const {UsageStats,validEvent,usageRoute}=await import("../../workers/setting-advisor/usage.ts");
  const {koreanDay}=await import("../../src/lib/usage.ts");
  const db=new DatabaseSync(":memory:");
  const stats=new UsageStats({storage:{
    sql:{exec:(s,...args)=>db.prepare(s).all(...args)},
    getAlarm:async()=>null,setAlarm:async()=>{}
  }});
  const before=Date.parse("2026-01-01T14:59:59Z");
  assert.equal(koreanDay(before),"2026-01-01");
  assert.equal(koreanDay(before+1000),"2026-01-02");
  const data={day:koreanDay(before),id:crypto.randomUUID(),action:"visit",returning:false,seconds:0};
  assert.ok(validEvent(data,before));
  assert.ok(!validEvent({...data},before+1000));
  assert.ok(!validEvent({...data,name:"test"},before));
  assert.ok(!validEvent({...data,action:"time",seconds:61},before));
  const env={USAGE:{get:()=>stats,idFromName:String},USAGE_TOKEN:"test",USAGE_RATE:{limit:async()=>({success:true})}};
  const read=(token:string)=>usageRoute(new Request("https://internal/report",{headers:{Authorization:"Bearer "+token}}),env,true);
  assert.equal((await read("wrong")).status,403);
  const add=(e:object)=>stats.fetch(new Request("https://internal/event",{method:"POST",body:JSON.stringify(e)}));
  for(const action of ["visit","visit","search","chat","chat","222","333","113","122","time"])
    await add({...data,action,seconds:action==="time"?32:0});
  await add({...data,id:crypto.randomUUID(),returning:true});
  const rows=await (await read("test")).json();
  assert.deepEqual(rows,[{day:data.day,visitors:2,returningUsers:1,searches:1,chats:2,chatUsers:1,seconds:32,p222:1,p333:1,p113:1,p122:1}]);
  const mobile=(action:string,token="",code="")=>usageRoute(new Request("https://host/internal/usage?action="+action,{
    method:action?"POST":"GET",headers:{Origin:"https://lochanglab.pages.dev",Authorization:"Bearer "+token,"X-Pair-Code":code}
  }),env,true);
  const {token,code}=await (await mobile("pair")).json();
  assert.equal((await mobile("",token)).status,425);
  assert.equal((await mobile("",code)).status,403);
  assert.equal((await mobile("approve",token,code)).status,403);
  assert.equal((await mobile("approve","test",code)).status,204);
  assert.equal((await mobile("approve","test",code)).status,404);
  assert.equal((await mobile("",token)).status,200);
  assert.equal((await mobile("logout",token)).status,204);
  assert.equal((await mobile("",token)).status,403);
  const expired=await (await mobile("pair")).json();
  db.exec("UPDATE devices SET expires=0");
  assert.equal((await mobile("approve","test",expired.code)).status,404);
  assert.equal((await mobile("",expired.token)).status,403);
  await stats.alarm();
  assert.equal(db.prepare("SELECT * FROM seen").all().length,0);
  db.close();
});

test("admin dashboard only exposes read-only budget to authenticated callers",async()=>{
  let count=0;
  const origin="https://lochanglab.pages.dev";
  const env={ALLOWED_ORIGINS:origin,ENABLED:"true",USAGE_TOKEN:"test",DAILY_REQUEST_LIMIT:"1000",
    PER_CLIENT:{limit:async()=>({success:true})},TOTAL:{limit:async()=>({success:true})},
    USAGE_RATE:{limit:async()=>({success:true})},
    USAGE:{idFromName:String,get:()=>({fetch:async()=>Response.json([])})},
    BUDGET:{idFromName:String,get:()=>new DailyBudget({storage:{transaction:run=>run({
      get:async k=>k==="day"?Math.floor(Date.now()/86400000):8,put:async()=>{count++}
    })}})}};
  const get=(token:string,from=origin,method="GET")=>handle(new Request("https://host/internal/usage?dashboard=1",
    {method,headers:{origin:from,Authorization:"Bearer "+token}}),env);
  assert.equal((await get("bad")).status,403);
  assert.equal((await get("test","https://example.com")).status,403);
  assert.equal((await get("",origin,"OPTIONS")).status,204);
  const r=await get("test");
  assert.equal(r.headers.get("Access-Control-Allow-Origin"),origin);
  assert.equal(r.headers.get("Cache-Control"),"no-store");
  assert.deepEqual((await r.json()).budget,{limit:1000,used:8});
  assert.equal(count,0);
});

test("연격 최적화 응답의 실제 후보·스킬 증감·속도 목표를 구분한다",async()=>{
  const {normalizeReply}=await import("../../src/lib/glavier-consult.ts");
  const name="마나 효율 증가 → 아드레날린 · 유물 4단계 / 슬롯 +1";
  const req={...consult,simulated:2,current:{...metrics,dps:1552800000},
    setup:["계산 도구 결과 c0 · "+name+" · 주요 스킬 DPS 증감 유성강천 +28,936,260 · 적룡포 +4,242,614"],
    options:[{...metrics,id:"c0",dps:1594400000,change:name,attackSpeed:138.91},
      {...metrics,id:"c1",dps:1572000000,change:"신속 1P",attackSpeed:140.63}]};
  const reply={answer:"유성강천 +28,936,260 · DPS 15.944억 (+2.68%)",picks:[name],sources:[]};
  assert.deepEqual(normalizeReply(reply,req)?.picks,["c0"]);
  assert.equal(normalizeReply({...reply,picks:["마나 효율 증가"]},req),null);
  assert.equal(normalizeReply(reply,{...req,options:req.options.map(o=>({...o,change:name}))}),null);
  for(const answer of ["공이속 140%에 필요한 최소 신속","공이속 140% 목표까지", "공이속 140%에 부족해요","공이속 140% 목표를 넘겨요"])
    assert.ok(normalizeReply({...reply,answer},req),answer);
  for(const answer of ["유성강천 +28,936,261","DPS 15.944억 (+99%)","추천안은 99.999억","DPS 15.944억, 공속 140.63%","DPS가 99% 증가합니다"])
    assert.equal(normalizeReply({...reply,answer},req),null,answer);
  assert.equal(normalizeReply({...reply,answer:"c0과 c1 비교"},req)?.answer,"직접 계산 1과 직접 계산 2 비교");
  const schema=consultPayload(req).text.format.schema.properties;
  assert.deepEqual(schema.picks.items.enum,["c0","c1"]);
  assert.deepEqual(schema.sources.items.enum,material(req).map(m=>m.index));
});

test("상담에서 명시적으로 요청한 프리셋만 미리본다", () => {
  for (const text of ["창식이에서 연격셋팅 해줘", "절제인데 연격으로 바꿔줘", "연격 222로 변경", "연격 세팅 해줄 수 있어?"]) {
    assert.deepEqual(requestedPreset(text), {code:"222",mode:"auto"});
  }
  assert.deepEqual(requestedPreset("연격 4난무로 맞춰줘"), {code:"222",mode:"four"});
  assert.deepEqual(requestedPreset("철량추 연격으로 변경해줘"), {code:"222",mode:"iron"});
  assert.deepEqual(requestedPreset("적기 113으로 바꿔줘"), {code:"113",mode:"auto"});
  for (const text of ["연격 지금 셋팅에서 최적화 해줄수있어?", "연격으로 바꾸면 뭐가 좋아?", "연격 말고 창식이랑 비교해줘", "연격으로 바꾸지 마"]) {
    assert.equal(requestedPreset(text), undefined);
  }
});

test("인벤 후기는 근거 범위와 동일 작성자 정보를 상담에 전달한다",()=>{
  const payload=consultPayload({...consult,question:"철량추 사거리 카운터 절룡세 스포 유틸"});
  const notes=JSON.parse(payload.input).notes as {title:string;authorGroup?:string;evidence?:string}[];
  const a=notes.find(n=>n.title.includes("여유 포인트"));
  const b=notes.find(n=>n.title.includes("카운터 공백"));
  assert.ok(a?.evidence && b?.evidence && a.authorGroup && b.authorGroup);
  assert.notEqual(a.authorGroup,b.authorGroup);
  assert.match(payload.instructions,/독립 검증으로 세지 않는다/);
  const docs=material({...consult,style:"절제",question:"절제 232 112 허수 선연열 특성비 아덴 수급표"});
  const same=docs.filter(x=>x.entry.authorGroup);
  assert.ok(same.length>=2);
  assert.equal(new Set(same.map(x=>x.entry.authorGroup)).size,1);
});
test("연격 회복 사례와 각인 조언을 해당 맥락에서만 찾는다",()=>{
  const has=(q:string,id:number)=>material({...consult,question:q}).some(x=>x.entry.url?.endsWith("/"+id));
  assert.ok(has("회선창 후 아덴 부족하면 질풍참으로 복구해?",131407));
  assert.ok(has("돌대 원한 슬롯 교환",131438));
  for(const question of ["절제 222 회선창","창식이 333 사거리","적기 122 아덴"]) {
    const notes=material({...consult,question,history:["연격 철량추 사거리 카운터"]});
    assert.ok(!notes.some(x=>x.entry.chain));
  }
  assert.ok(!material({...consult,question:"절정 연격",history:["절제 232 허수"]}).some(x=>x.entry.style==="절제"));
});

test("검색·편집·저장은 캐릭터별 당일 마지막 값만 남기고 날짜 변경 후 식별값을 폐기한다",async()=>{
  const {DatabaseSync}=await import("node:sqlite");
  const {UsageStats,usageRoute}=await import("../../workers/setting-advisor/usage.ts");
  const {koreanDay}=await import("../../src/lib/usage.ts");
  const db=new DatabaseSync(":memory:");
  const stats=new UsageStats({storage:{sql:{exec:(s,...args)=>db.prepare(s).all(...args)},
    getAlarm:async()=>null,setAlarm:async()=>{}}});
  const env={USAGE:{get:()=>stats,idFromName:String},USAGE_TOKEN:"test",USAGE_RATE:{limit:async()=>({success:true})}};
  const day=koreanDay(Date.now());
  const body={day,phase:"검색",hash:"a".repeat(64),grid:"절정 222",items:[["스킬","적룡포",14],["슬롯 +7","원한",7]]};
  const post=(x:object)=>{
    const data=JSON.stringify(x);
    return usageRoute(new Request("https://host/v1/usage",{method:"POST",headers:{"Content-Length":String(Buffer.byteLength(data))},body:data}),env,false);
  };
  for(const bad of [{sourceGrid:"절정 222"},{phase:"편집",sourceGrid:"알 수 없음"},{name:"노출"},{items:[["스킬","임의 이름",1]]},{items:[["특성","신속",17]]},{items:[body.items[0],body.items[0]]}]){
    assert.equal((await post({...body,...bad})).status,400);
  }
  for(const extra of [{},{},{phase:"저장"},{phase:"편집"},{phase:"편집",grid:"절정 333",sourceGrid:"절정 222"},{grid:"절정 122"},{grid:"절정 122",hash:"b".repeat(64)}]){
    assert.equal((await post({...body,...extra})).status,204);
  }
  const read=async (date:string)=>usageRoute(new Request("https://host/internal/usage?builds="+date,{headers:{Authorization:"Bearer test"}}),env,true);
  const rows=await (await read(day)).json() as {phase:string;kind:string;grid:string;n:number;total:number}[];
  assert.equal(rows.find(x=>x.phase==="검색"&&x.kind==="스킬")?.total,28);
  assert.equal(rows.find(x=>x.phase==="검색"&&x.kind==="전체")?.n,2);
  assert.equal(rows.find(x=>x.phase==="편집")?.grid,"절정 333");
  assert.equal(rows.filter(x=>x.kind==="전체").length,3);
  assert.ok(rows.some(x=>x.kind==="코어 전환" && x.grid==="절정 333" && x.n===1 && "label" in x && x.label==="절정 222 → 절정 333"));
  assert.equal(rows.filter(x=>x.kind==="코어 전환").length,1);
  assert.ok(!JSON.stringify(rows).includes(body.hash));
  const old=koreanDay(Date.now()-86400000);
  db.prepare("UPDATE builds SET day=?").run(old);
  await stats.alarm();
  assert.equal(db.prepare("SELECT * FROM builds").all().length,0);
  assert.equal((await (await read(old)).json()).length,rows.length);
  db.close();
});
test("전분은 전투 시간과 사용 횟수로만 CPM을 계산하고 임의 텍스트를 거른다",async()=>{
  const {reportSeconds,cpm,validReport,reportLines}=await import("../../src/lib/combat-report.ts");
  assert.equal(reportSeconds("6:25"),385);
  assert.equal(reportSeconds("1:00:03"),3603);
  assert.equal(reportSeconds("6:60"),0);
  const r={name:"적룡포",uses:"21",cool:"57.62",back:"94.73"};
  assert.equal(cpm(r.uses,385),3.27);
  assert.equal(cpm(r.uses,0),null);
  assert.ok(validReport([r],["적룡포"]));
  for(const rows of [[r,r],[{...r,back:"101"}],[{...r,name:"기타"}],[{...r,uses:"12.3"}]]){
    assert.ok(!validReport(rows,["적룡포"]));
  }
  assert.match(reportLines({rows:[r],seconds:385})[1],/3.27 CPM/);
});

test("전투 세팅 집계는 장비와 캐릭터 이름 없이 트포·보석·특성 배분·각인 조합을 구분한다",async()=>{
  const {buildSummary,withCombos}=await import("../../src/lib/build-usage.ts");
  const p=mapCharacterResponse({apiVersion:11,profile:{CharacterName:"식별정보",CharacterClassName:"창술사"},
    skills:[{Name:"적룡포",Level:14},{Name:"철량추",Level:10},{Name:"맹룡열파",Level:10}]});
  p.arkPassive.stats=["치명","특화","신속","기량"].map((name,i)=>({id:name,name,level:[0,16,5,11][i],grade:null,description:null,icon:null}));
  p.skills[0].tripods=[{name:"파괴하는 창",level:1}];
  p.engravingDetails=["저주받은 인형","아드레날린","기습의 대가","원한","돌격대장"].map((name,i)=>({name,grade:"유물",level:4,enhanceLevel:i<2?7:1,abilityStoneLevel:0,icon:null}));
  p.gems=[{id:"개인정보",name:"성휘",type:"성휘",grade:"고대",icon:null,effect:null,slot:"피해",skill:"적룡포",level:12}];
  const data=buildSummary(p,"절정","222")!;
  const tuples=withCombos(data.items);
  for(const label of ["각인 조합","슬롯 조합","특성 배분","트포","피해 보석","난무 구성"])assert.ok(tuples.some(t=>t[0]===label),label);
  assert.ok(!JSON.stringify(tuples).match(/식별정보|개인정보|equipment/));
});

test("OCR 단일 판독과 충돌은 확인이 필요하고 동률은 첫 판독으로 확정하지 않는다",async()=>{
  const {reportVote}=await import("../../src/lib/combat-report.ts");
  assert.deepEqual(reportVote(["","21",""]),{value:"21",review:true});
  assert.deepEqual(reportVote(["11","21","31"]),{value:"",review:true});
  assert.deepEqual(reportVote(["11","21","21"]),{value:"21",review:false});
  assert.deepEqual(reportVote(["","",""]),{value:"",review:false});
});
