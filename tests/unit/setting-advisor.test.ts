import { consultCellDelta, consultDeltas, consultTableAt } from "../../src/lib/consult-table.ts";
import { controlPresetContext, requestedPreset } from "../../src/lib/consult-preset.ts";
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
    assert.equal(body.model,"gpt-6-luna");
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
    assert.equal(data.current.flurry[0].seconds,0.967);
    assert.match(data.current.flurry[0].condition,/140% · 가속 미장착/);
    assert.equal(data.plans[0].flurry[0].motionDeltaMs,1267);
    assert.equal(data.plans[0].flurry[0].gain,undefined);
    assert.equal(data.plans[0].flurry[1].motionDeltaMs,undefined);
    assert.equal(motionChanges([5],[2])[0].deltaMs,-1267);
    assert.equal(motionChanges([1],[2])[0].deltaMs,-800);
    assert.equal(motionChanges([1],[5])[0].deltaMs,467);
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
test("긴 모션 트포는 직접 비교만 허용하고 단독·복합 추천과 GPT 도구에서 제외한다",async()=>{
  const {rankFreeChanges}=await import("../../src/domain/combat/free-optimizer.ts");
  const {planningPayload,consultPayload}=await import("../../src/lib/glavier-consult.ts");
  const skills=[
    {Name:"맹룡열파",Level:10,Tripods:["빠른 준비","우회 베기","각성"].map((Name,Tier)=>({Name,Tier,IsSelected:true}))},
    {Name:"반월섬",Level:10,Tripods:["약점 포착","최후의 판단","강풍 베기"].map((Name,Tier)=>({Name,Tier,IsSelected:true}))},
  ];
  const p=mapCharacterResponse({skills});
  const active=new Set(skills.map(s=>s.Name));
  const target=["정교한 베기","돌격 베기"];
  const manual="맹룡열파 정교한 베기, 반월섬 돌격 베기 비교해줘";
  const changes=freeChanges(p,active,"절정",new Set(),{},"recommend",manual);
  const requested=changes.filter(c=>target.includes(c.to));
  assert.deepEqual(requested.map(c=>c.to).sort(),[...target].sort());
  const manualPlans=requestedPlans(p,changes,manual,()=>999);
  assert.equal(manualPlans[0].changes.length,2);
  const reverse=freeChanges(manualPlans[0].profile,active,"절정",new Set(),{});
  assert.ok(reverse.some(c=>c.from==="정교한 베기" && c.to==="우회 베기"));
  assert.ok(reverse.some(c=>c.from==="돌격 베기" && c.to==="강풍 베기"));
  for(const style of ["절정","절제"] as const){
    for(const question of ["","트포 최적화","정베 돌베 제외하고 추천"]){
      const auto=freeChanges(p,active,style,new Set(),{},"explicit",question);
      assert.ok(auto.some(c=>c.skill==="맹룡열파" && c.to==="급소 타격"));
      assert.ok(!auto.some(c=>target.includes(c.to)));
    }
  }
  const ranked=await rankFreeChanges(p,100,changes,profile=>{
    assert.ok(!profile.skills.some(s=>s.tripods.some(t=>target.includes(t.name))));
    return 101;
  },new AbortController().signal);
  assert.ok(ranked.plans.length);
  const old=[requested[0].text,"맹룡열파 · 빠른 준비 → 급소 타격",requested[1].text];
  const question="현재 세팅 점검하고 개선안 추천해줘";
  const plan=planningPayload({...consult,question,catalog:old,options:[],planning:true});
  assert.deepEqual(JSON.parse(plan.input).catalog,[{index:1,change:old[1]}]);
  const req={...consult,question,options:[{...metrics,id:"c0",change:old.join(" / ")}]};
  const answer=consultPayload(req);
  assert.deepEqual(JSON.parse(answer.input).options,[]);
  assert.match(answer.instructions,/정교한 베기.*돌격 베기.*추천하지/);
  assert.ok(!validReply({answer:"이 조합을 추천해요.",picks:["c0"],sources:[]},req));
});
test("상담은 세팅별 자료와 직전 질문을 참조하고 임의 후보와 출처를 거부한다",()=>{
  const docs=material({...consult,history:[consult.question],question:"장단점은?"});
  assert.ok(docs.some(x=>x.entry.note.includes("반월섬+청룡진 / 맹룡열파+회선창")));
  assert.ok(docs.some(x=>x.entry.url?.endsWith("/131415")));
  assert.ok(!material({...consult,style:"절제",question:"222"}).some(x=>x.entry.style==="절정"));
  assert.ok(validConsultation(consult));
  for(const bad of [{profile:{}},{history:Array(61).fill("질문")},{question:"sk-"+"x".repeat(30)}])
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
    const slots=q.engravingDetails.map(e=>e.enhanceLevel);
    assert.deepEqual(slots,[7,7,1,1,1]);
    assert.equal(q.engravingDetails.find(e=>e.name==="저주받은 인형")!.apiLevel,2);
    const top=q.engravingDetails.slice(0,2).map(e=>e.name);
    return 100-swift+(swift===6 && top.includes("돌격대장") && top.includes("아드레날린") ? 50 : 0);
  };
  const signal=new AbortController().signal;
  const result=await compareAllocations(p,changes,scope!,score,signal);
  assert.equal(result.checked,169);
  assert.equal(result.ranking.length,10);
  assert.deepEqual(result.best.map(x=>x?.dps),[100,95,144]);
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

import { relevantOptions, consultPayload, planningPayload } from "../../src/lib/glavier-consult.ts";

test("질문 해석과 최종 상담은 모두 GPT-6 Luna로 요청한다",()=>{
  const plan=planningPayload({...consult,planning:true,options:[],catalog:["신속 1P → 기량 1P"]});
  assert.equal(plan.model,"gpt-6-luna");
  assert.equal(consultPayload(consult).model,"gpt-6-luna");
});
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
        assert.equal(JSON.parse(String(init?.body)).model,"gpt-6-luna");
        assert.equal(JSON.parse(String(init?.body)).max_output_tokens,2048);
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
  const records=Array.from({length:62},(_,i)=>({question:String(i),answer:"요약",current:metrics,source:"원본",offline:false}));
  const saved=parseSession(JSON.stringify({records,memo:"공이속 138% 유지"}));
  assert.equal(saved.records.length,60);
  assert.equal(saved.records.at(-1)?.question,"61");
  assert.equal(parseSession(JSON.stringify({records:records.slice(0,30)})).records.length,30);
  const key="https://www.inven.co.kr/board/lostark/5434/131394";
  const restored=parseSession(JSON.stringify({records:[{...records[0],sourceKeys:[key,99,null]}]}));
  assert.deepEqual(restored.records[0].sourceKeys,[key]);
  assert.equal(saved.records[0].question,"2");
  assert.equal(saved.memo,"공이속 138% 유지");
  assert.ok(!JSON.stringify(saved).includes("원본"));
  assert.equal(parseSession(JSON.stringify({memo:"sk-"+"a".repeat(32)})).memo,"");
  assert.match(summarize("",records[0]),/0 → 요약/);
  const max={...consult,question:"가".repeat(3000),history:Array(60).fill("나".repeat(4000))};
  assert.ok(validConsultation(max));
  const fitted=fitConsultation(max);
  assert.equal(fitted.history.length,60);
  assert.equal(fitted.history.at(-1),max.history.at(-1));
  assert.ok(new TextEncoder().encode(JSON.stringify(fitted)).length<=CONSULT_BYTES);
  assert.ok(validConsultation(fitted));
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

test("직업별 검색은 성공마다 한 번 집계하고 서포터, 실패, 기존 미분류를 분리한다",async()=>{
  const {DatabaseSync}=await import("node:sqlite");
  const {UsageStats,usageRoute}=await import("../../workers/setting-advisor/usage.ts");
  const {koreanDay}=await import("../../src/lib/usage.ts");
  const {breakdownSummary,searchAction,failureAction,tracerPresets}=await import("../../src/lib/usage-breakdown.ts");
  const {presetPlans,presetName}=await import("../../src/domain/combat/tracer-loop.ts");
  assert.deepEqual(presetPlans.map(presetName),tracerPresets);
  const db=new DatabaseSync(":memory:");
  const stats=new UsageStats({storage:{
    sql:{exec:(s,...args)=>db.prepare(s).all(...args)},getAlarm:async()=>1,setAlarm:async()=>{}
  }});
  const env={USAGE:{get:()=>stats,idFromName:String},USAGE_TOKEN:"admin",USAGE_RATE:{limit:async()=>({success:true})}};
  const day=koreanDay(Date.now()),id=crypto.randomUUID();
  const add=(action:string,diagnostic?:unknown)=>{
    const body=JSON.stringify({action,day,id,returning:false,seconds:0,diagnostic});
    return usageRoute(new Request("https://host/v1/usage",{method:"POST",headers:{"Content-Length":String(Buffer.byteLength(body))},body}),env,false);
  };
  const read=(key:string)=>usageRoute(new Request("https://host/internal/usage?dashboard=1",{headers:{Authorization:"Bearer "+key}}),env,true);
  assert.equal((await read("x")).status,403);
  assert.equal(searchAction("임의의 입력"),"search:기타 직업");
  for(const action of ["search:닉네임","support:창술사","failed:원문","chat:unknown","preset:임의값"])
    assert.equal((await add(action)).status,400);
  for(const action of ["search",searchAction("창술사"),searchAction("창술사"),searchAction("트레이서"),
    searchAction("바드",true),failureAction({status:404}),failureAction({code:"RATE_LIMITED"},true),
    "chat_recovered:트레이서","chat:창술사","chat_fallback:창술사","222","preset:절제 222","preset:셀레 111 불굴"])
    assert.equal((await add(action)).status,204);
  const report=await (await read("admin")).json();
  assert.equal(JSON.stringify(report).includes(id),false);
  const row=report.rows[0];
  assert.deepEqual([row.visitors,row.searches,row.chats,row.chatUsers,row.p222],[1,4,2,1,1]);
  const data=breakdownSummary(report.activity,row.searches);
  assert.deepEqual(data.main,[{label:"창술사",n:2},{label:"트레이서",n:1},{label:"직업 미분류",n:1}]);
  assert.deepEqual(data.support,[{label:"바드",n:1}]);
  assert.deepEqual(data.failed,[{label:"캐릭터 없음",n:1}]);
  assert.deepEqual(data.supportFailed,[{label:"요청 제한",n:1}]);
  assert.deepEqual(data.chats.map(c=>[c.answered,c.recovered,c.fallback]),[[1,0,1],[1,1,0]]);
  assert.equal(data.presets.length,2);
  db.exec("INSERT INTO activity VALUES('2000-01-01','search:창술사',99)");
  await stats.alarm();
  assert.equal(db.prepare("SELECT * FROM activity WHERE day='2000-01-01'").get(),undefined);
  assert.deepEqual((await (await read("admin")).json()).activity,report.activity);
  const diag={stage:"armory",via:"operator",http:404,upstream:200};
  assert.equal((await add("search:창술사",diag)).status,400);
  for(const malformed of [{...diag,name:"leak"},{...diag,http:600},{...diag,stage:"secret"},{...diag,via:"key"}]){
    assert.equal((await add("failed:조회 결과 없음",malformed)).status,400);
  }
  for(let i=0;i<2;i++)assert.equal((await add("failed:조회 결과 없음",diag)).status,204);
  const recent=await (await read("admin")).json();
  assert.equal(recent.rows[0].searches,4);
  assert.equal(recent.searchErrors.reduce((n:number,r:{n:number})=>n+r.n,0),2);
  const {n,minute,...safe}=recent.searchErrors[0];
  assert.match(minute,/^\d\d:\d\d$/);
  assert.deepEqual(safe,{...diag,day,action:"failed:조회 결과 없음"});
  db.exec("UPDATE searchErrors SET day='2000-01-01'");
  await stats.alarm();
  assert.equal(db.prepare("SELECT * FROM searchErrors").get(),undefined);
  db.close();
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
    method:action?"POST":"GET",headers:{Origin:"https://loafit.pages.dev",Authorization:"Bearer "+token,"X-Pair-Code":code}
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
  for(const q of ["절제 222로 변경해줘","222 맹난최판 출수작열 절제 프리셋 적용해줘"]){
    assert.deepEqual(requestedPreset(q,"절정"),{code:"절제222",mode:"auto"});
  }
  assert.deepEqual(requestedPreset("222로 바꿔줘","절제"),{code:"절제222",mode:"auto"});
  assert.deepEqual(requestedPreset("연격 222로 바꿔줘","절제"),{code:"222",mode:"auto"});
  assert.deepEqual(requestedPreset("112 절제 적용해줘"),{code:"112",mode:"auto"});
  for(const q of ["절제 333으로 바꿔줘","333 절제 프리셋 적용해줘","절제 333으로 바꾸고 싶어"]){
    assert.deepEqual(requestedPreset(q,"절정"),{code:"절제333",mode:"auto"});
  }
  assert.deepEqual(requestedPreset("333으로 바꿔줘","절제"),{code:"절제333",mode:"auto"});
  assert.deepEqual(requestedPreset("창식이 333으로 바꿔줘","절제"),{code:"333",mode:"auto"});
  assert.deepEqual(requestedPreset("333으로 바꿔줘","절정"),{code:"333",mode:"auto"});
  assert.equal(requestedPreset("절제 333과 창식이 333 비교해줘"),undefined);
  assert.deepEqual(controlPresetContext("창식이 333으로 바꿔줘","절제","333"),[]);
  const [control333]=controlPresetContext("절제 333 설명해줘","절정");
  assert.match(control333,/절제 333.*맹룡오격.*연환 타격.*연격 난무/);
  assert.match(control333,/123초/);
  assert.equal(requestedPreset("절제 222랑 112 비교해줘"),undefined);
  assert.deepEqual(controlPresetContext("세팅 점검","절정","222"),[]);
  const refs=controlPresetContext("절제 222랑 112 비교해줘","절제","232");
  assert.equal(refs.length,2);
  assert.ok(refs.some(s=>s.includes("청룡출수 작열")));
  assert.ok(refs.some(s=>s.includes("탁월한 기동성")));
  assert.ok(refs.every(s=>s.length<=350));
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

import {settingCpmQuestion,settingAlternatives,settingThreshold,settingAnswer} from "../../src/domain/combat/consult-setting-cpm.ts";
import {compareDragonCpm,onlyCpmQuestion,wantsCpmCheck} from "../../src/domain/combat/consult-cpm.ts";

const simulatedRival = (dps:number)=>({dps,label:"95%",scenarios:[70,75,80].map(n=>n*dps/95)});
const comparison = {
  compare:(code:"333"|"113"|"122")=>simulatedRival(({333:582,113:543,122:537})[code]*1e6),
  simulate:(rate:number)=>({effective:rate,dps:Math.round(rate*100)*1e6}),
  fractional:true, target:8.5, signal:new AbortController().signal,
};
const record = (uses:string,seconds:number)=>({build:"222" as const,seconds,rows:[{name:"적룡포",uses,back:"",cool:""}]});

test("연격 비교는 실전 자료가 없으면 두 가정을 계산하고 기본 8.50과 구분한다",async()=>{
  const fallback=await compareDragonCpm(comparison);
  assert.match(fallback.answer,/5\.50 CPM.*미달/);
  assert.match(fallback.answer,/6\.00 CPM.*우위/);
  assert.match(fallback.answer,/계산기 이론 목표 8\.50 CPM/);
  const manual=await compareDragonCpm({...comparison,target:5.77,manual:true});
  assert.match(manual.answer,/직접 설정 기준/);
  assert.match(manual.answer,/5\.77 CPM/);
  assert.doesNotMatch(manual.answer,/레이드 가정/);
  const real=await compareDragonCpm({...comparison,report:record("29",300)});
  assert.match(real.answer,/5\.80 CPM/);
  assert.doesNotMatch(real.answer,/레이드 가정/);
});
test("연격은 세 대안 중 최고 DPS와 동률을 넘은 첫 0.01을 찾고 목표를 실측으로 보지 않는다",async()=>{
  const a=await compareDragonCpm(comparison);
  assert.match(a.answer,/창식이 333 .*5\.83 CPM/);
  assert.match(a.answer,/적기 113 .*5\.44 CPM/);
  assert.match(a.answer,/적기 122 .*5\.38 CPM/);
  assert.match(a.context,/미확인/);
  assert.equal(onlyCpmQuestion("최소 cpm 몇이야?"),true);
  assert.equal(onlyCpmQuestion("창식이 최소 cpm 얼마?"),false);
  assert.equal(onlyCpmQuestion("연격 최소 CPM과 각인 추천"),false);
  assert.equal(wantsCpmCheck("얘 어때?",true),true);
  assert.equal(wantsCpmCheck("아드 vs 예둔",false),false);
});

test("전분 반영 버튼과 같은 정밀도로 평가하고 한 번 덜 쓰면 뒤집히는 경우를 구분한다",async()=>{
  const a=await compareDragonCpm({...comparison,report:record("21",386),target:3.26});
  assert.match(a.answer,/3.26 CPM → 예상 3.260억 .*미달/);
  const b=await compareDragonCpm({...comparison,report:record("6",60)});
  assert.match(b.context,/우위 .*한 번 덜/);
  const c=await compareDragonCpm({...comparison,report:record("7",60)});
  assert.doesNotMatch(c.context,/우위 소멸/);
  const d=await compareDragonCpm({...comparison,report:record("582",6000)});
  assert.match(d.context,/동률/);
  const e=await compareDragonCpm({...comparison,report:record("11",60)});
  assert.match(e.context,/미확인/);
});

test("정수 반복과 비단조 구간을 그대로 재계산하며 비교 불가와 취소를 구분한다",async()=>{
  const a=await compareDragonCpm({...comparison,fractional:false,
    simulate:r=>({effective:Math.floor(r),dps:Math.floor(r)*1e8})});
  assert.match(a.context,/6\.00 CPM/);
  assert.match(a.answer,/목표 8.50 CPM · 계산 8.00 CPM/);
  const b=await compareDragonCpm({...comparison,
    simulate:r=>({effective:r,dps:r===2.33?1e9:1})});
  assert.match(b.context,/2\.33 CPM/);
  const c=await compareDragonCpm({...comparison,compare:()=>simulatedRival(1e10)});
  assert.match(c.context,/추월 불가/);
  const d=await compareDragonCpm({...comparison,compare:code=>code==="122"?null:simulatedRival(1)});
  assert.match(d.answer,/계산하지 못.*적기 122/);
  await assert.rejects(compareDragonCpm({...comparison,signal:AbortSignal.abort()}),{name:"AbortError"});
});

test("프리셋별 전분은 같은 세팅에만 빈칸을 제외하고 0%까지 적용한다",async()=>{
  const {cooldownSetting,cooldownValue,restoreCooldowns}=await import("../../src/domain/combat/preset-cooldown.ts");
  const legacy={allCycleCooldown:false,allCycleCooldownRate:"76",cycleSkillRatioSettings:{"적룡포":{cooldownRate:"71"}}};
  const saved=restoreCooldowns(legacy,"113");
  const report={build:"113" as const,seconds:600,rows:[
    {name:"적룡포",uses:"20",cool:"",back:""},{name:"적룡필살",uses:"0",cool:"0",back:""}]};
  const changed=cooldownSetting(saved,"113",report);
  assert.equal(cooldownValue(changed,"적룡필살"),0);
  assert.equal(cooldownValue(changed,"적룡포"),71);
  assert.equal(cooldownValue(changed,"굉열파"),76);
  assert.equal(cooldownValue(cooldownSetting(saved,"122",report),"적룡필살"),95);
  assert.deepEqual(saved,{"113":{base:"76",skills:{"적룡포":"71"}}});
  assert.deepEqual(restoreCooldowns({...legacy,presetCooldowns:saved},"333"),saved);
});

test("연격 전분만 실측 CPM으로 평가하며 쿨 활용률별 역전을 표시한다",async()=>{
  const a=await compareDragonCpm({...comparison,report:record("47",600)});
  assert.match(a.context,/75% 창식이 333 .*?우위.*?80% 창식이 333 .*?미달.*달라짐/);
  const b=await compareDragonCpm({...comparison,report:{...record("47",600),build:"333"}});
  assert.match(b.context,/미확인/);
  assert.doesNotMatch(b.answer,/전분 47회/);
});

test("레이드 기록은 보스, 관문과 세팅을 구분하고 113 자료를 122에 쓰지 않는다",async()=>{
  const {lookupKnowledge}=await import("../../src/data/glavier-knowledge.ts");
  const raids=(q:string)=>lookupKnowledge(q,"절정","222").filter(x=>x.entry.raid).map(x=>x.entry);
  assert.equal(raids("벨가르딘 2관 창식이 쿨 비율")[0]?.url?.endsWith("130157"),true);
  assert.equal(raids("벨가르딘 1관 에겐포 쿨 비율").length,0);
  assert.equal(raids("벨가르딘 2관 적기 122 쿨 활용률").length,0);
  assert.equal(raids("세르카 적기 쿨 비율").length,0);
  assert.equal(raids("벨가르딘 2관 에겐포 쿨 비율").length,2);
});

test("교차 청룡진 턴은 첫 공격만 X를 소비하고 두 발 적중과 타수 손실을 구분한다",async()=>{
  const {asksWait,waitCases,waitQuestion}=await import("../../src/domain/combat/consult-wait.ts");
  assert.ok(asksWait(waitQuestion));
  assert.ok(asksWait("교차 사이클 청룡진 턴 일때 유성박고 x 눌렀는데 적룡필살2~3초 면 갈등됨"));
  assert.ok(!asksWait("적필 쿨 보석 변경해줘"));
  assert.ok(!asksWait("창식이 x 적필 기다려?"));
  const rows=waitCases((n,a,x)=>(n==="적룡포"?40:80)*(a?1.1:1)*(x?1.75:1))!;
  assert.equal(rows.length,7);
  assert.ok(Math.abs(rows[3].now-165)<1e-6);
  assert.ok(Math.abs(rows[3].wait-194)<1e-6);
  assert.ok(Math.abs(rows[1].now-157)<1e-6);
  assert.ok(Math.abs(rows[1].wait-194)<1e-6);
  assert.ok(Math.abs(rows[2].wait-180)<1e-6);
  assert.ok(rows[4].now>rows[4].wait);
  assert.equal(rows[6].wait,0);
  assert.equal(waitCases(()=>NaN),null);
});

import { compareWaitWindow, reorderOpener } from "../../src/domain/combat/consult-wait-cycle.ts";
import { waitRequest, waitTiming, readWaitTopic } from "../../src/domain/combat/consult-wait-timing.ts";
import { describeWait, waitQuestion } from "../../src/domain/combat/consult-wait.ts";

test("적필 대기 후속 질문은 같은 레이드 조건만 이어가고 시간과 피해를 재계산한다",async()=>{
  const { parseSession }=await import("../../src/lib/consult-session.ts");
  const first=waitRequest("무버프 "+waitQuestion)!;
  assert.deepEqual(first.cooldown,[2,3]);
  assert.equal(waitTiming(first),undefined);
  const saved=parseSession(JSON.stringify({records:[{
    question:waitQuestion,answer:"저장",current:{dps:1},waitTopic:{...first,meteorLeft:1,afterCpm:8.1},
  }]})).records[0].waitTopic;
  assert.deepEqual(saved,{raid:{support:false,meal:false},cooldown:[2,3]});
  const q="그럼 2초면 기다리고 3초면 바로 써? 내 세팅에서 실전 기준으로 짧게 결론 내줘.";
  assert.equal(waitRequest(q),undefined);
  const next=waitRequest(q,saved)!;
  assert.equal(next.brief,true);
  assert.deepEqual(next.cooldown,[2,3]);
  assert.deepEqual(next.raid,saved!.raid);
  assert.deepEqual(waitRequest("그럼 레이드에서는?",saved)?.raid,{support:true,meal:true});
  assert.equal(readWaitTopic({raid:saved!.raid,cooldown:[2,-1]}),undefined);
  assert.equal(readWaitTopic({raid:{support:1,meal:false}}),undefined);
  for(const different of ["그럼 적필 기다리면 아드 각인은?", "창식이 333에서 바로 써?", "적룡포 시전시간 알려줘", "적기 113 적필 대기", "연가심공 없이 적필 3초 기다려?"])
    assert.equal(waitRequest(different,saved),undefined,different);
  const answer=describeWait((skill,_,x)=>(skill==="적룡포"?40:80)*1e8*(x?1.75:1),next,{attackSpeed:138.91},null)!;
  assert.ok(answer.length<200);
  assert.match(answer,/남은 쿨만으로/);
  assert.doesNotMatch(answer,/2초면|3초면|프레임/);
});

test("유성 잔여와 적룡포 모션에 겹치는 적필 쿨은 한 번만 빼고 다음 적룡포 시작은 따로 본다",()=>{
  const first=waitRequest(waitQuestion)!;
  const q=waitRequest("유성 잔여 0.5초, 적룡포 시전시간 1초, 적필 모션 1.4초, 대기 후 8.20 CPM",first)!;
  assert.equal(q.afterCpm,8.2);
  assert.equal(waitRequest("유성 끝났고 적필 쿨 2초야",first)?.meteorLeft,0);
  assert.deepEqual(waitTiming(q),{cooldown:[2,3],waiting:[1.5,2.5],pairDelay:[1,1],dragonShift:[2.9,3.9]});
  assert.deepEqual(waitTiming({...q,meteorLeft:2.5})?.pairDelay,[0,0.5]);
  assert.deepEqual(waitTiming({...q,meteorLeft:4})?.waiting,[0,0]);
  assert.equal(waitTiming({...q,dragonLock:undefined})?.pairDelay,undefined);
  assert.equal(waitTiming({...q,meteorLeft:undefined}),undefined);
  assert.equal(waitRequest("대기 후 0 CPM",first)?.afterCpm,undefined);
  assert.equal(waitRequest("대기 후 120 CPM",first)?.afterCpm,undefined);
});

test("상담은 읽기 전용 222 조우 순서만 복사한다. 반복 턴, 연가심공 횟수, 편집 원본을 보존한다",()=>{
  const original=Object.freeze(["청룡진","유성강천","적룡필살","적룡포","굉열파","적룡포"].map((skillName,i)=>
    Object.freeze({skillName,id:i,section:i===5?"repeat-focus":"encounter",useCount:i===5?0.3:1,
      yeongaSimGong:i===2||i===5,azureDragon:i<4})));
  const before=JSON.stringify(original);
  for(const order of ["now","wait"] as const) for(const blue of [0,1,2] as const){
    const rows=reorderOpener(original,order,blue)!;
    assert.equal(rows[2].skillName,order==="now"?"적룡포":"적룡필살");
    assert.deepEqual(rows.slice(2,4).map(r=>r.yeongaSimGong),[true,false]);
    assert.deepEqual(rows.slice(2,4).map(r=>r.azureDragon),[blue>=1,blue===2]);
    assert.deepEqual(rows.slice(4),original.slice(4));
    assert.ok(rows.every(row=>!original.includes(row)));
  }
  assert.equal(JSON.stringify(original),before);
  assert.equal(reorderOpener(original.slice(1),"now",1),null);
  assert.equal(reorderOpener([...original,original[2]],"now",1),null);
  assert.equal(reorderOpener(original.map((r,i)=>i===1?{...r,yeongaSimGong:true}:r),"now",1),null);
});

test("대기 유리 구간은 실제 사이클을 다시 계산하고 첫 역전에서 멈춘다. 전분 CPM에 임의 차감은 없다",async()=>{
  const seen:number[]=[];
  const result=await compareWaitWindow({target:8.5,afterCpm:8.2,signal:new AbortController().signal,fractional:true,
    simulate:(rate,order,blue)=>{
      seen.push(rate);
      const dps=order==="now"?100:rate===8.10?100:rate>8.27||blue===1?110:90;
      return {dps,count:rate*0.7,seconds:42};
    }});
  assert.deepEqual(result?.bands.map(b=>b.lowest),[8.11,8.28]);
  assert.deepEqual(result?.bands.map(b=>b.after?.dps),[110,90]);
  assert.equal(Math.min(...seen),8.1);
  assert.equal(Math.max(...seen),8.5);
  assert.equal(result?.now.dps,100);
});

test("정수 횟수에서는 CPM 소수점 경계를 제시하지 않고 손실, 무효 구간, 취소를 구분한다",async()=>{
  const base={target:8.5,signal:new AbortController().signal,fractional:false};
  const result=await compareWaitWindow({...base,simulate:(rate,order,blue)=>{
    const count=Math.floor(rate);
    return {dps:order==="now"?80:10*count+blue*5,count,seconds:60};
  }});
  assert.deepEqual(result?.bands.map(b=>b.minCount),[8,undefined]);
  const answer=describeWait(()=>1e9,{raid:{support:false,meal:false}},
    {attackSpeed:124.91,recorded:8.2},result)!;
  assert.match(answer,/적룡포 8회 유지/);
  assert.match(answer,/전분은 8.20 CPM/);
  assert.doesNotMatch(answer,/0.01 CPM|프레임|8.00~8.50/);
  assert.equal(await compareWaitWindow({...base,simulate:()=>null}),null);
  assert.equal(await compareWaitWindow({...base,simulate:(rate,order)=>({dps:1,seconds:order==="now"?42:45,count:rate})}),null);
  const controller=new AbortController();
  await assert.rejects(compareWaitWindow({...base,signal:controller.signal,simulate:(rate,order)=>{
    if(order==="wait") controller.abort();
    return {dps:order==="wait"?2:1,seconds:42,count:rate};
  }}),{name:"AbortError"});
});

import {addExposure, positionTrade, practiceHints, practiceAnswer, practiceComparison, practiceQuestion, practiceRequest, type ExposureMap} from "../../src/domain/combat/consult-practice.ts";

test("백어택은 스킬 범위를 유지하고 복합 세팅 질문을 대신 처리하지 않는다",()=>{
  const ask=(q:string,last="")=>practiceRequest(q,last,["적룡포","청룡진","적룡필살","맹룡열파"],"222");
  assert.deepEqual(ask("백어택 80%랑 90% 비교")?.rates,[80,90]);
  assert.equal(ask("그럼 70은?","적룡포 백 80%면?")?.skill,"적룡포");
  assert.equal(ask("그럼 70은?",practiceQuestion)?.skill,undefined);
  assert.equal(ask("백어택 80%면?", "적룡포 백 90%")?.skill,undefined);
  assert.equal(ask("그럼 백 80%면?", "적룡포 백어택")?.skill,"적룡포");
  assert.equal(ask("적필 한 번 놓치면?")?.skill,"적룡필살");
  assert.equal(ask("적룡포 청룡진 빠지면?")?.skill,"적룡포");
  assert.equal(ask("적룡포 백 한 번 놓치면?")?.once,true);
  assert.equal(ask("청룡진 턴에 연가심공 적필 3초 기다릴까?"),undefined);
  for(const q of ["기습 백어택 80%면 쓸까?","백 90퍼 적기 113","백어택 70%로 바꿔줘","백어택 105%","적필 맹룡 백 70%","백 90에 쿨 80","특화 16P 백 70%"])
    assert.equal(ask(q),undefined,q);
});

test("1회 손실은 실효 횟수로 평균하고 백어택 증감은 전체 시간과 스킬별 설정을 반영한다",()=>{
  const m:ExposureMap=new Map();
  addExposure(m,"적룡포",80,1,200,40,20,1);
  addExposure(m,"적룡포",80,.5,100,20,0,0);
  addExposure(m,"적룡필살",100,1,400,100,0,0);
  addExposure(m,"적룡포",80,0,0,0,0,0);
  const base={seconds:10,dps:70,exposure:[...m.values()]};
  const answer=(text:string)=>practiceAnswer(base,practiceRequest(text,"",[...m.keys()],"222")!,"222");
  assert.match(answer(practiceQuestion),/적룡포 · 200 손실/);
  assert.match(answer(practiceQuestion),/적룡포 · 20 손실/);
  assert.match(answer("적룡포 백 한번 놓치면?"),/적룡포 · 40 손실/);
  assert.match(answer("적룡포 백 0%"),/0% → 65 /);
  assert.match(answer("백어택 0%"),/0% → 55 /);
  assert.match(answer("백어택 100%"),/100% → 71 /);
});

test("전분은 강제 백어택을 중복 적용하지 않고 다른 프리셋·비어 있는 행·불가능한 적중률은 제외한다",()=>{
  const m:ExposureMap=new Map();
  addExposure(m,"적룡포",100,4,400,60,0,0,1);
  const base={seconds:10,dps:40,exposure:[...m.values()]};
  const analyze=(back:string,uses="4",build:"113"|"122"="113")=>practiceComparison(base,"113",{build,seconds:10,rows:[{name:"적룡포",uses,back,cool:""}]})!;
  assert.ok(Math.abs(analyze("50").delta+4)<1e-10);
  assert.equal(analyze("25").delta,-6);
  assert.equal(analyze("0").compared.length,0);
  assert.equal(analyze("50","4","122").compared.length,0);
  assert.equal(analyze("50","0").compared.length,0);
  assert.equal(analyze("").compared.length,0);
  m.get("적룡포")!.forcedUses=0;
  assert.equal(analyze("0").delta,-6);
});

test("GPT 복합 비교의 백어택 설정은 미리보기 전용이며 예전 상담 요청과도 호환된다",()=>{
  const scenario={indices:[],support:"current" as const,critSynergy:-1,stacks:-1};
  for(const v of [-1,0,77.25,100])assert.ok(validScenarios({scenarios:[{...scenario,backRate:v}]},0));
  for(const v of [-2,-.1,101,NaN,Infinity,"80",null])assert.ok(!validScenarios({scenarios:[{...scenario,backRate:v}]},0));
  assert.ok(validScenarios({scenarios:[scenario]},0));
  const result=simulationCandidate(allocationProfile(),[],{...scenario,backRate:0})!;
  assert.equal(result.back,0);
  assert.equal(result.previewOnly,true);
  const payload=(setup:string[])=>consultPayload({...consult,setup,catalog:[]}).tools![0].parameters.properties.scenarios.items.required;
  assert.ok(payload(["전체 백어택 비율 비교 지원"]).includes("backRate"));
  assert.ok(!payload([]).includes("backRate"));
});

test("백을 잡다가 빗나갈 손익분기는 강제 백 타격을 뺀 동일 조건의 기대 피해로 계산한다",()=>{
  const m:ExposureMap=new Map();
  addExposure(m,"적룡포",50,1,90,20,10,1,0,100);
  addExposure(m,"적룡포",50,1,300,0,0,0,1,0);
  const row=m.get("적룡포")!;
  assert.deepEqual(positionTrade(row),{back:100,side:80,risk:20});
  const base={seconds:10,dps:39,exposure:[row]};
  const req=practiceRequest("적룡포 백 잡으러 갈까 옆에서 칠까?","",["적룡포"],"113")!;
  assert.match(practiceAnswer(base,req,"113"),/백 100 .*옆 80 .*손익분기 20.00%/);
  assert.match(practiceHints(base)[0],/백 이동 실패 손익분기 20.00%/);
  assert.equal(positionTrade({...row,forcedUses:2}),undefined);
});

test("프레임 원표 확장과 가속 조건, 집중 영상 간격을 구분한다",async()=>{
  const {guideMotion,guideTiming,directTiming}=await import("../../src/data/guide-motion.ts");
  assert.equal(guideMotion.length,31);
  assert.equal(new Set(guideMotion.map(([n])=>n)).size,12);
  const all=directTiming("난무 스킬별 프레임 알려줘")!;
  assert.equal(all.split("\n- ").length-1,31);
  assert.match(all,/회선창.*1\.350초/);
  assert.doesNotMatch(all,/\d프레임/);
  const dragon=directTiming("맹룡열파 60fps 기준 몇 프레임이야?")!;
  assert.match(dragon,/0\.967초/);
  assert.match(dragon,/0\.867초/);
  assert.match(dragon,/환산/);
  assert.match(directTiming("철량추 시전 시간")!,/2타.*미확인/);
  for(const q of ["맹룡난무 프레임","적필 쿨 2초 기다릴까"]) assert.equal(guideTiming(q),undefined);
  assert.match(directTiming("적룡필살 프레임")!,/가속 없음.*적룡포.*1\.51초/);
  assert.match(directTiming("적룡포 시전시간")!,/가속 10.*굉열파.*0\.96초/);
  assert.match(directTiming("집중 스킬별 프레임")!,/6\.31초.*조우/);
  assert.equal(directTiming("반월섬 모션 때문에 교체할까?"),undefined);
  const note=JSON.parse(consultPayload({...consult,question:"반월섬 강풍베기 모션 시간 비교"}).input).notes[0];
  assert.match(note.note,/0\.683초/);
  assert.match(note.note,/0\.600초/);
  assert.doesNotMatch(note.note,/맹룡열파/);
});
test("가이드 운용은 연격 정정본과 절제 표식을 구분하고 인벤 중복 출처를 묶는다",async()=>{
  const {knowledge,guideWaitUrl}=await import("../../src/data/glavier-knowledge.ts");
  const notes=(question:string,grid="222",style="절정")=>material({...consult,question,grid,style}).map(x=>x.entry);
  const correction=notes("연격 교차 선풍 맹룡 난무 순서").find(x=>x.url?.includes("791s"));
  assert.match(correction!.note,/심공 → 맹룡열파 → 선풍참혼/);
  assert.equal(correction!.authorGroup,knowledge.find(x=>x.url?.endsWith("/125259"))!.authorGroup);
  assert.ok(notes("연격 적필 대기").some(x=>x.url===guideWaitUrl));
  assert.ok(!notes("창식이 적필 대기","333").some(x=>x.url===guideWaitUrl));
  assert.ok(notes("절제 232 표식 순환","232","절제").some(x=>x.url?.includes("QyrcDB9J2X4") && x.note.includes("연가비기")));
  assert.ok(!notes("연격 표식").some(x=>x.url?.endsWith("347s")));
  assert.ok(notes("운명 발동 남은 쿨").some(x=>x.url?.endsWith("318s")));
});

test("프레임 상담은 설정 공속과 스킬별 가속 보석 효과를 분리하고 제보 시간을 보정하지 않는다",async()=>{
  const {directTiming,motionContext}=await import("../../src/data/guide-motion.ts");
  const setup={attackSpeed:124.91,gems:[{skill:"청룡진",level:10,castSpeed:10},{skill:"반월섬",level:null}]};
  const equipped=directTiming("청룡진 60fps 기준 몇 프레임이야?",setup)!;
  assert.match(equipped,/공속 124\.91%.*가속 보석 청룡진 Lv\.10.*시전 속도 \+10%/);
  assert.doesNotMatch(equipped,/반월섬|138\.91|24%/);
  assert.match(equipped,/공속 140%·가속 보석 미장착/);
  assert.match(equipped,/0\.600초/);
  const absent=directTiming("청룡진 60fps 기준 몇 프레임이야?",{attackSpeed:140,gems:[]})!;
  assert.match(absent,/공속 140%.*청룡진 미장착/);
  assert.match(absent,/가속 착용 공속 140% 0\.600초/);
  assert.doesNotMatch(absent,/미장착 0\.600초/);
  assert.match(motionContext(setup,"반월섬"),/시전 속도 미확인/);
  const payload=consultPayload({...consult,question:"청룡진 가속 보석을 빼면 몇 프레임?",setup:[motionContext(setup)]});
  assert.match(payload.instructions,/측정 공속이나 가속 보석 조건/);
  assert.match(payload.input,/공속 124\.91%/);
});

test("회선창 연속 회전 완주와 1회 중단을 구분하고 가속 추정치를 차단한다",async()=>{
  const {directTiming,guideTiming}=await import("../../src/data/guide-motion.ts");
  const result=directTiming("회선창 연속 회전 2회 기준이야?")!;
  assert.match(result,/2회 기준/);
  assert.match(result,/1회에서 끊은 시간은 미확인/);
  assert.match(result,/10레벨 미만/);
  const setup={attackSpeed:140,gems:[{skill:"회선창",level:9}],spin:{level:7,combo:false}};
  const single=directTiming("회선창 프레임",setup)!;
  assert.match(single,/가속 보석 회선창 Lv.9.*7레벨 기본 1회/);
  assert.doesNotMatch(single,/81프레임|1\.350|0\.675/);
  assert.match(directTiming("회선창 7렙 몇바퀴?")!,/기본 1회/);
  assert.match(guideTiming("7레벨 회선창 가속 모션")!,/기본 1회/);
  assert.match(directTiming("회선창 프레임",{...setup,spin:{level:10,combo:true}})!,/2회 기준/);
  assert.match(result,/1\.350초/);
  assert.doesNotMatch(result,/0\.675|1\.200/);
  assert.match(guideTiming("회선창 1번만 돌릴 수 있잖아")!,/1회에서 끊은/);
  assert.match(guideTiming("반월섬 프레임")!,/공속 140% 0\.600초 \/ 130% 0\.667초/);
  assert.match(guideTiming("맹룡열파 프레임")!,/공속 140% 0\.867초 \/ 130% 0\.933초/);
});

test("연격 루메루스 4난무 영상은 기본 프리셋과 구분하고 회선창 연속 회전으로 해석하지 않는다",async()=>{
  const {skillCost}=await import("../../src/domain/combat/skill-budget.ts");
  const known=[14,14,14,14,10,10,10,7,4].reduce((n,level)=>n+skillCost({name:"일반 스킬",level}),0);
  assert.equal(known,456);
  assert.ok(known+skillCost({name:"회선창",level:7})<=480);
  assert.ok(known+skillCost({name:"회선창",level:8})>480);
  const sources=(question:string,grid="222")=>material({...consult,question,grid}).map(x=>x.entry);
  const example=sources("루메 연격 4난무 회선창 가속").find(x=>x.url?.includes("0czXd3Um_RY"));
  assert.match(example!.note,/회선창 가속 9.*최대 7레벨.*기본 1회 회전.*1회 중단/);
  assert.ok(sources("4난무").some(x=>x.note.includes("반월섬+청룡진 / 맹룡열파+회선창")));
  assert.ok(!sources("창식이 루메","333").some(x=>x.url===example!.url));
});

test("모션 표본은 실제 공속·트포·가속을 모두 확인하고 청룡진에 가속을 다시 곱하지 않는다",async()=>{
  const {matchFrames,frameRows,motionSample}=await import("../../src/data/cycle-frames.ts");
  const skills=[
    {name:"청룡진",level:10,tripods:[{name:"약점 공략"},{name:"집중 공략"},{name:"빠른 준비"}]},
    {name:"맹룡열파",level:10,tripods:[{name:"빠른 준비"},{name:"우회 베기"},{name:"각성"}]},
    {name:"반월섬",level:10,tripods:[{name:"약점 포착"},{name:"급소 타격"},{name:"강풍 베기"}]},
  ];
  const setup={attackSpeed:140,skills,gems:skills.map(({name})=>({skill:name,level:10,castSpeed:10}))};
  assert.equal(new Set(frameRows.map(r=>r[0])).size,frameRows.length);
  assert.deepEqual(skills.map(s=>matchFrames(setup,s.name)?.frames),[36,52,36]);
  assert.deepEqual(skills.map(s=>matchFrames({...setup,attackSpeed:130},s.name)?.frames),[undefined,56,40]);
  assert.deepEqual(skills.map(s=>matchFrames({...setup,gems:[]},s.name)?.frames),[undefined,58,41]);
  const critVariant = {...setup,skills:[{...skills[1],tripods:[{name:"급소 타격"},...skills[1].tripods.slice(1)]}]};
  assert.equal(matchFrames(critVariant,"맹룡열파"),undefined);
  assert.equal(motionSample(critVariant,"맹룡열파")?.estimate,52);
  assert.equal(motionSample({...critVariant, gems:[]},"맹룡열파")?.estimate,58);
  assert.equal(matchFrames({...setup,attackSpeed:139.9},"맹룡열파"),undefined);
  assert.equal(matchFrames({...setup,gems:[{skill:"청룡진",level:9}]},"청룡진"),undefined);
  assert.equal(matchFrames({...setup,skills:skills.map(s=>({...s,level:7}))},"반월섬"),undefined);
  assert.equal(matchFrames({...setup,skills:skills.map(s=>({...s,rune:"질풍"}))},"맹룡열파"),undefined);
});

test("집중 5개는 원본 시작 간격으로 합산하고 공격속도와 보석을 한 번만 적용한다", async () => {
  const {clipSample, focusTiming, cycleFrameData, frameRate, matchFrames}=await import("../../src/data/cycle-frames.ts");
  const {directTiming, durationAt}=await import("../../src/data/guide-motion.ts");
  const names=["유성강천","적룡필살","적룡포","굉열파","사두룡격"];
  const skills=names.map(name=>({name,level:name==="적룡필살"?1:14,tripods:[]}));
  const gems=["유성강천","적룡포","굉열파"].map(skill=>({skill,level:10,castSpeed:10}));
  const setup={attackSpeed:140,skills,gems,cycle:{
    seconds:60,paired:false,dragonCount:2,
    entries:names.map(skillName=>({skillName,section:"repeat-focus"})),
    uses:names.map(skillName=>({skillName,count:2})),
  }};
  const original=structuredClone(setup);
  const expected=46*223/1626;
  const regular=35*223/1626;
  assert.deepEqual(names.map(n=>durationAt(setup,n,140)!.label),
    ["1.78","1.51","0.96","1.23","0.82"].map(t=>"영상 실측 "+t+"초"));
  const total=focusTiming(setup);
  assert.ok(Math.abs(total.all! / frameRate-expected)<1e-10);
  assert.ok(Math.abs(total.regular! / frameRate-regular)<1e-10);
  assert.equal(total.converted,false);
  assert.equal(matchFrames(setup,"적룡포"),undefined);
  const data=cycleFrameData(setup)!;
  assert.equal(data.windowMotion?.total,null);
  assert.ok(Math.abs(data.projected!.subtotal/frameRate-expected*2)<1e-10);
  assert.ok(Math.abs(data.turns[0].projected!.subtotal/frameRate-expected)<1e-10);
  assert.match(directTiming("집중 스킬 시전 시간",setup)!,/6\.31초.*4\.80초/);
  assert.match(directTiming("전체 시전 시간",setup)!,/6\.31초.*4\.80초/);
  const omit=directTiming("적룡필살 제외 사이클 시전 시간",setup)!;
  assert.match(omit,/4\.80초/);
  assert.doesNotMatch(omit,/6\.31초|1\.51초/);
  const dragon=clipSample(setup,"적룡포")!.frames;
  assert.equal(clipSample({...setup,attackSpeed:148},"적룡포")!.frames,dragon);
  assert.equal(clipSample({...setup,gems:[]},"적룡포")!.frames,dragon*1.1);
  assert.equal(clipSample({...setup,attackSpeed:100},"적룡포")!.frames,dragon*1.4);
  assert.equal(clipSample({...setup,gems:[{skill:"적룡포",level:10}]},"적룡포"),undefined);
  assert.equal(clipSample({...setup,skills:[{name:"적룡필살",level:1,tripods:[{name:"내지르기"}]}]},"적룡필살"),undefined);
  assert.deepEqual(setup,original);
});

test("교차 전체는 조우를 빼고 집중기를 매 턴 합산하며 4난무 영상과 확인분을 구분한다", async () => {
  const { cycleFrameData, frameRate } = await import("../../src/data/cycle-frames.ts");
  const { createJeoljeong222SectionedEntries } = await import("../../src/domain/combat/flurry-cycle.ts");
  const { directTiming } = await import("../../src/data/guide-motion.ts");
  const skills = [
    { name:"반월섬", level:10, tripods:[{name:"강풍 베기"}] },
    { name:"청룡진", level:10, tripods:[{name:"빠른 준비"}] },
    { name:"맹룡열파", level:10, tripods:[{name:"빠른 준비"},{name:"우회 베기"},{name:"각성"}] },
    { name:"회선창", level:7, tripods:[] },
    ...["유성강천","적룡포","굉열파","사두룡격","적룡필살"].map(name => ({name,level:14,tripods:[]})),
  ];
  const entries = createJeoljeong222SectionedEntries(skills);
  const setup = {
    skills, attackSpeed:138.91,
    gems:skills.filter(s => !["사두룡격","적룡필살"].includes(s.name))
      .map(s => ({skill:s.name,level:10,castSpeed:10})),
    cycle:{entries,seconds:42,paired:true,dragonCount:6},
  };
  const before = cycleFrameData(setup)!.repeat!;
  const after = cycleFrameData({...setup,attackSpeed:133.75})!.repeat!;
  assert.deepEqual(before.missing,["회선창"]);
  assert.equal((before.reference! / frameRate).toFixed(3),"12.993");
  assert.equal((after.reference! / frameRate).toFixed(3),"13.494");
  assert.equal(((after.reference! - before.reference!) / frameRate).toFixed(3),"0.501");
  assert.match(directTiming("적필 제외 전체 사이클 시전 시간",setup)!,/전체 사이클.*12\.993초/);
  const withoutOpener = entries.filter(e => e.section !== "encounter");
  assert.deepEqual(cycleFrameData({...setup,cycle:{...setup.cycle,entries:withoutOpener}})!.repeat,before);
  const noSpin = withoutOpener.filter(e => e.skillName !== "회선창");
  const full = cycleFrameData({...setup,attackSpeed:140,cycle:{...setup.cycle,entries:noSpin}})!.repeat!;
  assert.equal(full.reference,undefined);
  assert.deepEqual(full.missing,[]);
  assert.ok(Math.abs(full.subtotal - (36 + 36 + 52 + 2 * 35 * 223 / 1626 * frameRate)) < 1e-8);
  const single = cycleFrameData({...setup,attackSpeed:140,cycle:{...setup.cycle,paired:false,entries:noSpin}})!.repeat!;
  assert.ok(Math.abs(single.subtotal - (36 + 36 + 35 * 223 / 1626 * frameRate)) < 1e-8);
  const custom = entries.filter(e => e.skillName !== "사두룡격");
  assert.equal(cycleFrameData({...setup,cycle:{...setup.cycle,entries:custom}})!.repeat!.reference,undefined);
});

test("연격 조우와 교차 두 턴, 소수 횟수 및 미확인 모션을 GPT 자료까지 추적",async()=>{
  const {cycleFrameData,lumeTurns,lumeFocus,lumePair,frameBudget}=await import("../../src/data/cycle-frames.ts");
  const {directTiming,consultFrames}=await import("../../src/data/guide-motion.ts");
  const {createJeoljeong222SectionedEntries}=await import("../../src/domain/combat/flurry-cycle.ts");
  const skills=[
    {name:"반월섬",level:10,tripods:[{name:"강풍 베기"}]},
    {name:"청룡진",level:10,tripods:[{name:"빠른 준비"}]},
    {name:"질풍참",level:10,tripods:[{name:"신속 강화"},{name:"빠른 준비"}]},
    {name:"선풍참혼",level:10,tripods:[{name:"통제"},{name:"신속 전진"},{name:"빠른 준비"}]},
  ];
  const entries=createJeoljeong222SectionedEntries(skills);
  const setup={attackSpeed:140,skills,gems:[{skill:"청룡진",level:10,castSpeed:10}],
    cycle:{entries,seconds:42,paired:true,target:8.5,dragonCount:5,
      uses:[{skillName:"청룡진",count:2.5},{skillName:"적룡포",count:5}]}};
  const result=cycleFrameData(setup)!;
  assert.equal(result.windowFrames,2520);
  assert.deepEqual(result.windowMotion,{missing:["적룡포"],subtotal:90,total:null});
  assert.deepEqual(result.turns.map(t=>[t.label,t.subtotal,t.total]),[["조우",77,null],["반복 2",80,null],["반복 1",77,null]]);
  assert.equal(result.turns.filter(t=>t.missing.includes("적룡필살")).length,1);
  assert.equal(frameBudget(0),undefined);
  assert.equal(frameBudget(result.effective!),"8.40초");
  assert.equal(lumeFocus.frames,379);
  assert.deepEqual(lumeTurns.map(t=>t.frames),[387,387,387]);
  assert.match(lumePair,/12\.89초/);
  const lines=consultFrames("연격 222 CPM이랑 한 사이클 시간 비교",setup);
  assert.match(lines.join(" "),/8\.5 CPM.*7\.06초.*8\.40초/);
  assert.deepEqual(consultFrames("각인 알려줘",setup),[]);
  const req={...consult,style:"절정",grid:"222",question:"연격 222 CPM이랑 한 사이클 시간 비교",setup:lines};
  assert.ok(validConsultation(req));
  const payload=consultPayload(req);
  assert.match(payload.input,/전체 미확정/);
  assert.match(payload.input,/9\.31 CPM/);
  assert.match(payload.input,/6\.31초/);
  assert.match(payload.instructions,/가속을 재적용/);
  assert.match(directTiming("한 사이클 몇 프레임이야?",setup)!,/반복 2.*1\.333초/);
  const regular={...setup,cycle:{...setup.cycle,paired:false,target:undefined}};
  assert.doesNotMatch(directTiming("사이클 프레임",regular)!,/CPM|반복 2|루메루스/);
  assert.equal(directTiming("연격 사이클 프레임",regular),undefined);
  assert.equal(cycleFrameData({...setup,cycle:{...setup.cycle,seconds:0}}),undefined);
});

test("전분 적룡포 간격은 반올림 전 기록, 첫 추월은 정수 횟수를 반영한 결과를 쓴다",async()=>{
  const a=await compareDragonCpm({...comparison,report:record("21",386),fractional:false,
    simulate:r=>({effective:Math.floor(r),dps:Math.floor(r)*1e8})});
  assert.match(a.budget!,/7\.50초.*10\.00초.*18\.38초/);
  assert.match(a.answer,/8\.38초 길어요/);
  assert.doesNotMatch((await compareDragonCpm({...comparison,report:record("0",300)})).answer,/Infinity|undefined|NaN/);
});

test("상담 결과와 저장 답변의 모션 시간은 초 단위로만 표시한다",async()=>{
  const {secondsOnly}=await import("../../src/lib/consult-time.ts");
  const {normalizeReply}=await import("../../src/lib/glavier-consult.ts");
  assert.equal(secondsOnly("60fps 기준 36F, 1.51초 (약 91프레임), 58F (약 0.96초)"),"0.600초, 1.51초, 약 0.96초");
  assert.equal(secondsOnly("120~180프레임, 8.50 CPM, 140%, F1"),"2.000초~3.000초, 8.50 CPM, 140%, F1");
  assert.equal(secondsOnly("30fps 기준 30F"),"1.000초");
  assert.equal(normalizeReply({answer:"36프레임이에요.",picks:[],sources:[]},consult)?.answer,"0.600초예요.");
  assert.match(consultPayload(consult).instructions,/초 단위로만/);
});
test("공속과 가속을 각각 환산하고 실측이나 CPM 합계로 사용하지 않는다",async()=>{
  const {directTiming}=await import("../../src/data/guide-motion.ts");
  const {motionSample,cycleFrameData,cycleFrameLines}=await import("../../src/data/cycle-frames.ts");
  const setup={attackSpeed:140,gems:[],skills:[
    {name:"청룡진",level:10,tripods:[{name:"빠른 준비"}]},
    {name:"반월섬",level:10,tripods:[{name:"강풍 베기"}]},
    {name:"질풍참",level:10,tripods:[{name:"신속 강화"},{name:"빠른 준비"}]},
  ],cycle:{entries:[{skillName:"청룡진",section:"repeat-flurry"}],seconds:60,dragonCount:0,paired:false}};
  const answer=directTiming("청룡진 가속 보석을 빼면 몇 초야?",setup)!;
  assert.match(answer,/가속 착용 공속 140% 0\.600초.*미장착 140% 환산 약 0\.660초/);
  assert.doesNotMatch(answer,/\d\s*(?:F|프레임|fps)/i);
  assert.equal(cycleFrameData(setup)!.turns[0].total,null);
  assert.match(cycleFrameLines(setup).join(" "),/환산 참고.*청룡진 약 0\.660초/);
  const fast={...setup,gems:["질풍참","반월섬"].map(skill=>({skill,level:10,castSpeed:10}))};
  assert.equal(motionSample(fast,"반월섬")!.estimate,undefined);
  assert.equal(motionSample(fast,"반월섬")!.measured?.frames,36);
  assert.equal(motionSample(fast,"질풍참")!.estimate,27/1.1);
  const middle=motionSample({...fast,attackSpeed:138.91},"질풍참")!;
  assert.equal(middle.measured,undefined);
  assert.ok(Math.abs(middle.estimate!-27*140/138.91/1.1)<1e-9);
  assert.equal(motionSample({...fast,gems:[{skill:"질풍참",level:10}]},"질풍참"),undefined);
  assert.doesNotMatch(directTiming("적필 몇 초")!,/환산 약|미장착 140%|\dF/);
});
test("상담의 공속 100~140% 환산은 동일 조건 실측을 우선하고 시전속도 보석을 한 번만 사용한다",async()=>{
  const {motionSample,motionTimeRatio,matchFrames}=await import("../../src/data/cycle-frames.ts");
  const {directTiming,motionDelta}=await import("../../src/data/guide-motion.ts");
  const skills=[
    {name:"청룡진",level:10,tripods:[{name:"약점 공략"},{name:"집중 공략"},{name:"빠른 준비"}]},
    {name:"반월섬",level:10,tripods:[{name:"약점 포착"},{name:"급소 타격"},{name:"강풍 베기"}]},
  ];
  const setup={attackSpeed:124.91,skills,gems:skills.map(s=>({skill:s.name,level:10,castSpeed:10}))};
  const before=JSON.stringify(setup);
  const sample=(attackSpeed:number,name="청룡진")=>motionSample({...setup,attackSpeed},name);
  assert.equal(sample(140)?.measured?.frames,36);
  assert.equal(sample(130,"반월섬")?.measured?.frames,40);
  assert.equal(sample(140,"반월섬")?.measured?.frames,36);
  assert.equal(sample(140,"반월섬")?.estimate,undefined);
  assert.equal(sample(142)?.measured?.frames,36);
  assert.equal(sample(99),undefined);
  assert.equal(sample(NaN),undefined);
  assert.equal(sample(125,"적룡포"),undefined);
  assert.equal(matchFrames(setup,"청룡진"),undefined);
  for (let i=100;i<140;i++){
    assert.ok(Math.abs(sample(i)!.estimate!-36*140/i)<1e-8);
    const value=(n:number)=>{const s=sample(n,"반월섬")!;return s.measured?.frames??s.estimate!;};
    assert.ok(value(i)>value(i+1));
  }
  assert.equal(motionTimeRatio(100,140),1/1.4);
  assert.equal(motionTimeRatio(140,100),1.4);
  assert.equal(motionTimeRatio(140,150),1);
  assert.equal(motionTimeRatio(0,100),undefined);
  assert.match(motionDelta(138.91,128.91)!,/7\.76% 증가/);
  assert.equal(motionDelta(138.91,138.91),undefined);
  assert.match(directTiming("공속 100에서 140일 때 청룡진 모션",setup)!,/환산 약 0\.840초[\s\S]*실측 0\.600초[\s\S]*28\.57% 단축/);
  assert.match(directTiming("청룡진 가속 보석을 빼면 몇 초야?",setup)!,/미장착 환산 약 0\.740초 .*가속 \+10% 환산 약 0\.672초/);
  assert.match(directTiming("공속 130%에서 140%로 가면 반월섬 시전 시간은?",setup)!,/실측 0\.667초[\s\S]*실측 0\.600초[\s\S]*10\.00% 단축/);
  assert.equal(directTiming("질증을 끼고 공속 130일 때 모션이랑 딜은?",setup),undefined);
  assert.equal(JSON.stringify(setup),before);
});
test("상담용 환산 합계는 단독 모션 미확인 스킬을 표시하고 원래 사이클, CPM, 실측 합계를 보존한다",async()=>{
  const {cycleFrameData,cycleFrameLines}=await import("../../src/data/cycle-frames.ts");
  const {consultFrames}=await import("../../src/data/guide-motion.ts");
  const setup={attackSpeed:100,gems:[{skill:"청룡진",level:10,castSpeed:10}],skills:[
    {name:"청룡진",level:10,tripods:[{name:"빠른 준비"}]},
  ],cycle:{entries:[{skillName:"청룡진",section:"repeat-flurry"},{skillName:"적룡포",section:"repeat-focus"}],
    seconds:60,dragonCount:8.5,target:8.5,paired:true,
    uses:[{skillName:"청룡진",count:2.5},{skillName:"적룡포",count:8.5}]}};
  const before=structuredClone(setup);
  const data=cycleFrameData(setup)!;
  assert.deepEqual(data.windowMotion,{missing:["청룡진","적룡포"],subtotal:0,total:null});
  assert.deepEqual(data.projected,{subtotal:126,missing:["적룡포"]});
  assert.equal(data.effective,8.5);
  assert.equal(data.windowFrames,3600);
  assert.match(cycleFrameLines(setup).join("\n"),/일부 소계 약 2\.100초 · 미확인 적룡포/);
  const raid=consultFrames("저받을 질량 증가로 바꾸면?",setup,138.91).join("\n");
  assert.match(raid,/상담 기준 공속 138\.91%/);
  assert.match(raid,/청룡진 약 0\.605초/);
  assert.match(raid,/8\.50 CPM/);
  const {directTiming}=await import("../../src/data/guide-motion.ts");
  assert.match(directTiming("한 사이클 몇 초야?",setup)!,/환산 포함 일부 소계 약 2\.100초/);
  assert.match(directTiming("공속 140%에서 한 사이클 시전 시간",setup)!,/요청 공속 140%[\s\S]*확인분 1\.500초/);
  assert.deepEqual(setup,before);
});

test("세팅 점검 질문은 현재 빌드에서 특성·각인·트포·코어를 함께 검토한다",async()=>{
  const {adviceBuild,consultChanges,setupCheckQuestion}=await import("../../src/domain/combat/consult-build.ts");
  for(const code of ["222","333","113","122"]) {
    assert.equal(adviceBuild("절정",code,setupCheckQuestion),code);
  }
  assert.equal(adviceBuild("절제",null,setupCheckQuestion),"절제");
  const profile=mapCharacterResponse({apiVersion:11});
  const changes=(["특성","각인","트포","코어"] as const).map(group=>({
    group,slot:0,from:"기존",to:"후보",text:group,apply:()=>profile,
  }));
  const checked=consultChanges(changes,profile,"222",setupCheckQuestion);
  assert.deepEqual(checked,changes);
});

test("세팅 진단은 특화 16P를 지키고 222와 333의 속도 목표 및 각인 대안을 분리한다",async()=>{
  const {adviceBuild,consultChanges,buildShortlist}=await import("../../src/domain/combat/consult-build.ts");
  const {rankFreeChanges}=await import("../../src/domain/combat/free-optimizer.ts");
  assert.equal(adviceBuild("절정","222","연격 지금 셋팅에서 최적화 해줄수있어?"),"222");
  assert.equal(adviceBuild("절정","222","창식이 세팅 추천"),undefined);
  assert.equal(adviceBuild("절정","222","신속 고정 추천"),undefined);
  assert.equal(adviceBuild("절정","222","보석 추천"),undefined);
  for (const grid of ["222","333","113","122"]) {
    const instruction=consultPayload({...consult,grid,question:"내 세팅 최적화"}).instructions;
    assert.match(instruction,grid==="222"?/최소 신속/:grid==="333"?/청맹적/:grid==="113"?/우회 베기/:/추가 베기/);
  }
  const profile=mapCharacterResponse({apiVersion:11,
    profile:{Stats:[{Type:"특화",Value:"1835"},{Type:"신속",Value:"577"},{Type:"기량",Value:"1179"}]},
    arkPassive:{Stats:[{Name:"특화",Point:16},{Name:"신속",Point:5},{Name:"기량",Point:11}]},
    engravings:{Effects:[{Name:"마나 효율 증가",Grade:"유물",Level:4,EnhanceLevel:1}]}});
  const all=freeChanges(profile,new Set(),"절정",new Set(),{아드레날린:4});
  assert.ok(all.some(c=>c.from==="특화"));
  const changes=consultChanges(all,profile,"222","세팅 최적화");
  assert.ok(!changes.some(c=>c.from==="특화"));
  const inspect=(p:typeof profile)=>{
    const swift=p.arkPassive.stats!.find(x=>x.name==="신속")!.level!;
    const ad=p.engravingDetails.some(e=>e.name==="아드레날린");
    return {attackSpeed:134+swift,moveSpeed:135+swift,dps:1000+(ad?50:0)-10*Math.abs(swift-5)};
  };
  const signal=new AbortController().signal;
  const ranked=await rankFreeChanges(profile,1000,changes,p=>inspect(p).dps,signal);
  const out=await buildShortlist("222",profile,inspect(profile),ranked.plans,ranked.singles,inspect,signal);
  assert.equal(out.best?.dps,1050);
  assert.equal(out.speed?.dps,1040);
  assert.equal(out.speed?.changes.length,2);
  assert.equal(out.book?.profile.engravingDetails[0].enhanceLevel,1);
  assert.equal(out.hasSpeed,false);
  assert.equal((await buildShortlist("333",profile,inspect(profile),[],[],inspect,signal)).hasSpeed,true);
  assert.equal((await buildShortlist("122",profile,inspect(profile),[],ranked.singles,inspect,signal)).book,undefined);
});

import { checkReply } from "../../src/lib/glavier-consult.ts";
import { fitConsultation, simulatedRequest } from "../../src/lib/consult-request.ts";
import { fixedBookComparison } from "../../src/domain/combat/consult-allocation.ts";
import { bookLevels, compareOpportunity, followup, statTransfer } from "../../src/domain/combat/consult-opportunity.ts";

const context={
  configured:{attackSpeed:124.91,moveSpeed:124.91},raidAssumption:"서폿 9% + 만찬 5%",
  timing:["청룡진 가속 착용"],practice:[],candidates:["c0 속도 목표 충족"],preferences:"특화 유지",earlier:"예전 공속 120%",
};
const exchange={
  ...consult,context,question:"공이속 140%를 채운 안의 딜 차이와 청룡진 가속 보석을 빼면 시전 시간은 얼마나 달라져?",
  current:{...metrics,dps:2647771376,attackSpeed:138.91,moveSpeed:138.91,crit:2.72},
  options:[
    {...metrics,id:"c0",change:"아드 교체 + 신속 1P",dps:2677505494,attackSpeed:140.63,moveSpeed:140.63,crit:22.72},
    {...metrics,id:"c1",change:"아드 교체",dps:2715679256,attackSpeed:138.91,moveSpeed:138.91,crit:22.72},
  ],
};
test("상담 수치는 레이드, 실제 설정, 속도 목표, 영상 조건과 후보별 손익을 구분한다",()=>{
  const check=(answer:string,picks=["c0","c1"])=>checkReply({answer,picks,sources:[]},exchange);
  for(const s of [
    "공속 140%·빠른 준비 트포 기준입니다.", "공이속 140% 세팅과 비교해요.",
    "설정값 공속 124.91%, 현재 공이속 138.91%", "두 안의 차이는 0.382억입니다.",
    "기존 대비 0.297억 더 높습니다.", "현재 치적 2.72% → 22.72%",
  ])assert.ok(check(s).reply,s);
  const result=check("현재 DPS {{current.dps}}, {{c0.dps}} ({{c0.gain}}), 공속 {{c0.attackSpeed}}. 두 안의 차이는 {{c0-c1.gap}}입니다.").reply;
  assert.equal(result?.answer,"현재 DPS 26.478억, 26.775억 (+1.12%), 공속 140.63%. 두 안의 차이는 0.382억입니다.");
  assert.ok(validReply(result,exchange));
  for(const s of ["현재 공속 140%입니다.","현재 공이속 140% 세팅입니다.", "현재 치적 22.72%", "공속 140%·빠른 준비 트포 기준입니다. 현재 공속 140%입니다.",
    "현재 DPS {{c0.dps}}","차이는 0.381억","공속 120%","현재 공속 124.91%","공속 138.91% → 147%","치적 2.72% → 99.99%",
    "26.775억 (+2.56%)","26.775억, 공속 138.91%","DPS 0.297억"])
    assert.equal(check(s).error,"metrics",s);
  for(const s of ["{{c1.dps}}","{{c0-c1.gap}}","{{c0.other}}","{{current.dps}}억"])
    assert.equal(check(s,["c0"]).error,"reference",s);
  assert.equal(check("두 안의 차이는 0.382억",["c0"]).error,"metrics");
  assert.equal(check("현재 DPS 26.478억").reply?.answer,"현재 DPS 26.478억");
});

test("긴 상담은 이전 기록만 줄이고 계산 재요청 시 새 후보와 근거로 교체한다",()=>{
  const history=Array.from({length:60},(_,i)=>(i+"번")+"가".repeat(3900));
  const setup=Array.from({length:77},(_,i)=>i+" 보석 및 스킬 DPS");
  const req={...exchange,history,setup,catalog:Array(240).fill("목".repeat(300)),
    context:{...context,earlier:"예전 대화".repeat(1100)}};
  assert.ok(Buffer.byteLength(JSON.stringify(req))>CONSULT_BYTES);
  const fitted=fitConsultation(req);
  assert.ok(validConsultation(fitted));
  assert.ok(Buffer.byteLength(JSON.stringify(fitted))<=CONSULT_BYTES);
  assert.equal(fitted.history.length,60);
  assert.match(fitted.history[0],/^0번/);
  assert.equal(fitted.setup.at(-1),setup.at(-1));
  assert.deepEqual(fitted.options,req.options);
  assert.equal(fitted.history.at(-1),history.at(-1));
  assert.equal(req.history[0].length,3902);
  assert.equal(req.context.earlier.length,5500);
  const again=simulatedRequest(fitted,[exchange.options[0]],["계산 도구 결과 c0"]);
  assert.ok(validConsultation(again));
  assert.equal(again.catalog,undefined);
  assert.deepEqual(again.context?.candidates,["계산 도구 결과 c0"]);
  assert.deepEqual(again.context?.timing,context.timing);
  assert.equal(again.context?.preferences,context.preferences);
  assert.equal(again.simulated,1);
  for(const x of [{other:"x"},{preferences:"Bearer "+"x".repeat(25)},{retry:"other"},{configured:{attackSpeed:NaN,moveSpeed:5}}])
    assert.ok(!validConsultation({...exchange,context:{...context,...x}}));
});

test("서버는 검증 실패 원인을 분리하고 계산기에서 문장에 넣은 수치를 다시 검증한다",async()=>{
  const send=(answer:string,turns=60)=>handle(new Request("http://localhost/v1/glavier-consult",{
    headers,method:"POST",body:JSON.stringify({...exchange,history:Array(turns).fill("지난 대화")})}),env,async(_,init)=>{
      const payload=JSON.parse(String(init?.body));
      assert.deepEqual(JSON.parse(payload.input).context,context);
      assert.equal(JSON.parse(payload.input).history.length,5);
      const text=JSON.stringify({answer,picks:["c0"],sources:[]});
      return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text}]}]});
    });
  assert.equal((await send("한도 초과",61)).status,400);
  const r=await send("현재 DPS {{current.dps}} · 변경 후 {{c0.dps}}");
  assert.equal(r.status,200);
  assert.equal((await r.json()).answer,"현재 DPS 26.478억 · 변경 후 26.775억");
  for(const [s,error] of [["현재 DPS 1억","metrics"],["{{c8.dps}}","reference"],["가".repeat(15001),"answer_size"]]){
    const bad=await send(s);
    assert.equal(bad.status,502);
    assert.equal((await bad.json()).error,error);
  }
  assert.match(consultPayload({...exchange,context:{...context,retry:"metrics"}}).instructions,/앞 답변의 계산 수치/);
});

const manaProfile=mapCharacterResponse({apiVersion:11,
  profile:{Stats:[{Type:"기량",Value:"1179"},{Type:"치명",Value:"76"}]},
  arkPassive:{Stats:[{Name:"기량",Point:11},{Name:"치명",Point:0}]},
  engravings:{Effects:[{Name:"마나 효율 증가",Grade:"유물",Level:4,EnhanceLevel:7},
    {Name:"원한",Grade:"유물",Level:4,EnhanceLevel:1}]}});
const getChoices=(level:number)=>freeChanges(manaProfile,new Set(),"절정",new Set(),{아드레날린:level});
test("같은 슬롯의 마효증과 아드는 장착 각인의 배치 탐색과 분리한다",()=>{
  const q="마효증과 아드를 같은 슬롯으로 비교해 줘";
  assert.equal(allocationScope(q),null);
  assert.equal(allocationScope("아드랑 마효증 슬롯 비교",["마나 효율 증가","원한"]),null);
  assert.deepEqual(allocationScope("슬롯 배치 추천",["마나 효율 증가","원한"]),[]);
  const changes=getChoices(1);
  const swap=fixedBookComparison(q,manaProfile,changes)!;
  assert.equal(swap.changes.length,1);
  assert.match(swap.changes[0].text,/마나 효율 증가 → 아드레날린 · 유물 1단계 \/ 슬롯 \+7/);
  const edited=swap.changes[0].apply(manaProfile);
  assert.equal(edited.engravingDetails[0].enhanceLevel,7);
  assert.equal(edited.engravingDetails[1],manaProfile.engravingDetails[1]);
  assert.equal(fixedBookComparison(q+" 슬롯 +1",manaProfile,changes)?.changes.length,0);
  assert.equal(manaProfile.engravingDetails[0].name,"마나 효율 증가");
});

test("상담은 요청한 특성 이동을 먼저 계산하고 아드 5장 후속 질문에는 같은 슬롯을 재계산한다",()=>{
  const q="원돌기저마 기량 1P를 치명으로 옮기면 얼마나 올라?";
  const raid={meal:false,support:false};
  const plans=(level:number,dps:number)=>getChoices(level)
    .filter(c=>c.group==="특성" || c.book)
    .map(c=>({changes:[c],profile:c.apply(manaProfile),dps:c.book?dps:c.points===1?101:100}))
    .sort((a,b)=>b.dps-a.dps);
  const result=compareOpportunity(q,manaProfile,"222",raid,plans(4,103),100,{})!;
  assert.deepEqual(result.choices.map(c=>c.plan.dps),[101,103]);
  assert.equal(result.choices[1].plan.changes[0].from,"마나 효율 증가");
  const saved=parseSession(JSON.stringify({records:[{question:q,answer:"유물 4단계 가정",offline:false,current:metrics,comparison:result.topic}]}));
  const topic=saved.records[0].comparison;
  assert.deepEqual(topic?.raid,raid);
  assert.equal(followup("이번엔 보석 추천해줘",topic),undefined);
  for(const next of ["나 아드 유각 1칸 활성화인데도 그래?", "아드 5장 읽었는데?", "아드레날린 유물 1단계야", "그럼 5장 활성화인데도?", "아드 유각 한 칸이야"]){
    const prior=followup(next,topic);
    assert.deepEqual(prior,topic,next);
    const levels=bookLevels(next,prior);
    assert.deepEqual(levels,{아드레날린:1},next);
    const again=compareOpportunity(next,manaProfile,"222",raid,plans(levels.아드레날린,99),100,levels,prior)!;
    assert.deepEqual(again.choices.map(c=>c.plan.dps),[101,99]);
    assert.equal(again.topic?.level,1);
    assert.match(again.choices[1].plan.changes[0].text,/유물 1단계 \/ 슬롯 \+7/);
    assert.match(again.notes.join(" "),/우위가 없다/);
  }
  assert.deepEqual(bookLevels("마효증 유물 4단계, 아드 10장 읽었어"),{"마나 효율 증가":4,아드레날린:2});
  for(const next of ["아드 슬롯 +1","아드 1중첩","아드 5장 살까","아드 유각 5장 구매","아드 5장 가지고 있어","아드 5장 더 읽으면?","아드 유각 5장당 얼마야?"])
    assert.deepEqual(bookLevels(next,topic),{},next);
  for(const [question,value] of [[q+" 각인은 고정",103],[q+" 특성만",103],[q,100],[q,101]] as const){
    const answer=compareOpportunity(question,manaProfile,"222",raid,plans(4,value),100,{});
    assert.equal(answer?.choices.length,1,question);
  }
  assert.deepEqual(statTransfer("기량 2포 빼서 치명에 주면?"),{from:"기량",to:"치명",points:2});
  assert.deepEqual(statTransfer("치명으로 기량 1P 옮기면?"),{from:"기량",to:"치명",points:1});
  assert.equal(statTransfer("기량을 치명으로 1~3P 옮기면?"),undefined);
  assert.equal(manaProfile.engravingDetails[0].name,"마나 효율 증가");
});

test("스킬별 DPS와 후보별 증감은 해당 스킬 이름과 부호로 검증한다",()=>{
  const req={...exchange,setup:["적룡포 DPS 1159234567 · 사용 6.08회 · 백어택 설정 100%"],
    context:{...context,candidates:["c1 스킬 DPS 증감 상위 2개 유성강천 +49,000,555 · 적룡포 -19,893,541"]}};
  const check=(answer:string,picks=["c1"])=>validReply({answer,picks,sources:[]},req);
  for (const text of ["적룡포 DPS는 11.592억","적룡포 DPS 1,159,234,567","유성강천 +0.490억","적룡포 -19,893,541"])
    assert.ok(check(text),text);
  for (const text of ["현재 DPS 11.592억","유성강천 DPS 1,159,234,567","적룡포 +0.490억","적룡포 +19,893,541"])
    assert.ok(!check(text),text);
  assert.ok(!check("유성강천 +49,000,555",["c0"]));
});

test("각인 및 특성의 CPM 질문은 타 프리셋 추월표와 구분하고 짧은 후속 질문도 이어간다",()=>{
  const first="저받 대신 질증이면 최소 CPM이 몇부터야?";
  assert.equal(onlyCpmQuestion(first),false);
  assert.equal(wantsCpmCheck(first,true),false);
  assert.equal(wantsCpmCheck("기량 대신 신속, 실전에서는 어때?",false),false);
  assert.equal(wantsCpmCheck("창식이와 적기 대비 최소 CPM",false),true);
  assert.equal(settingCpmQuestion("창식이와 적기를 넘는 최소 CPM?",first),undefined);
  assert.equal(settingCpmQuestion("저받이랑 질증 딜 차이"),undefined);
  assert.equal(settingCpmQuestion("그럼 8.3이면?"),undefined);
  assert.equal(settingCpmQuestion("그럼 8.3이면?",first)?.after,8.3);
  assert.equal(settingCpmQuestion("그럼 8.3이면?",first)?.context,first);
  assert.equal(settingCpmQuestion("저받 대신 질증 11 CPM")?.invalid,true);
  assert.equal(settingCpmQuestion("저받 대신 질증 -1 CPM")?.invalid,true);
  assert.equal(settingCpmQuestion("저받 대신 질증 CPM 8.355")?.invalid,true);
  assert.equal(settingCpmQuestion("저받 대신 질증 CPM 8.35")?.after,8.35);
  assert.equal(settingCpmQuestion("마효증 대신 아드 유물 1단계면 최소 CPM?")?.after,undefined);
  assert.equal(settingCpmQuestion("저받 대신 질증, 아드 3중첩일 때 최소 CPM?"),undefined);
  const stat=settingCpmQuestion("기량 1P를 신속으로 옮기면 CPM이 8.5에서 8.7로 올라도 손해야?")!;
  assert.deepEqual(stat.transfer,{from:"기량",to:"신속",points:1});
  assert.deepEqual([stat.before,stat.after],[8.5,8.7]);
  const restored=parseSession(JSON.stringify({records:[{question:"그럼 8.3이면?",cpmQuestion:first,answer:"기존 유지",current:metrics}]}));
  assert.equal(restored.records[0].cpmQuestion,first);
});
test("유각·슬롯 숫자는 CPM에서 제외하고 후속 비교에서도 명시한 기존 CPM을 유지한다",()=>{
  const changes=getChoices(1);
  const book="마효증 대신 아드 유각 1이면 최소 CPM?";
  assert.equal(settingCpmQuestion(book)?.after,undefined);
  const slot=settingCpmQuestion("마효증 대신 아드 슬롯 +7이면 CPM 손익분기?")!;
  assert.equal(slot.after,undefined);
  assert.equal(settingAlternatives(slot,changes,manaProfile).length,1);
  assert.equal(settingAlternatives({...slot,slotLevel:1},changes,manaProfile).length,0);
  const previous="저받 대신 질증, 적룡포 CPM이 8.2에서 8.0으로 떨어지면?";
  const next=settingCpmQuestion("그럼 8.3이면?",previous)!;
  assert.deepEqual([next.before,next.after],[8.2,8.3]);
  assert.equal(settingCpmQuestion("그럼 8.3이면?","저받 대신 질증 아드 3중첩일 때 최소 CPM?"),undefined);
});
test("CPM 변경안은 기존 슬롯과 각인서 단계를 보존하고 다른 교체를 끼워 넣지 않는다",()=>{
  const changes=getChoices(1);
  const swap=settingCpmQuestion("마효증 대신 아드 유물 1단계면 최소 CPM?")!;
  const [steps]=settingAlternatives(swap,changes);
  assert.equal(steps.length,1);
  assert.equal(steps[0].from,"마나 효율 증가");
  assert.match(steps[0].text,/유물 1단계 \/ 슬롯 \+7/);
  assert.equal(settingAlternatives(swap,changes.filter(c=>c.from!=="마나 효율 증가")).length,0);
  const both=settingCpmQuestion("마효증 대신 아드로 바꾸고 기량 1P 치명으로 옮기면 몇 CPM부터 이득?")!;
  const plans=settingAlternatives(both,changes);
  assert.deepEqual(plans.map(items=>items.map(c=>c.group)),[["특성","각인"]]);
  assert.equal(settingAlternatives(both,changes.filter(c=>!c.book)).length,0);
  const stat=settingCpmQuestion("기량 2P 치명으로 옮기면 최소 CPM?")!;
  assert.equal(settingAlternatives(stat,changes)[0][0].points,2);
});
test("변경안의 첫 추월은 동률을 넘긴 0.01 CPM 단위로 찾고, 질증 8.30은 별도로 다시 계산한다",async()=>{
  const signal=new AbortController().signal;
  const base={target:8.5,fractional:true,simulate:(rate:number)=>({effective:rate,dps:rate===8.5?2715679256:1})};
  const run={...base,simulate:(rate:number)=>({effective:rate,dps:rate===8.3?2702600000:rate<=8.34?2715679256:2716000000})};
  const query=settingCpmQuestion("저받 대신 질증, 8.5에서 8.3 CPM이면?")!;
  const output=await settingAnswer(query,base,[{label:"질증",run}],signal);
  assert.match(output,/8\.30 CPM.*기존 세팅이 유리/);
  assert.match(output,/27\.026억 \(-0\.48%\).*첫 추월 8\.35 CPM/);
  assert.match(output,/8\.50 CPM → 27\.157억/);
  assert.doesNotMatch(output,/창식이|적기 113/);
  assert.equal(base.target,8.5);
  const jump={...base,simulate:(rate:number)=>({effective:rate,dps:rate===4.32?101:99})};
  assert.deepEqual(await settingThreshold(jump,100,signal),{first:4.32,effective:4.32,dip:true,label:"첫 추월 4.32 CPM · 이후 다시 동률 또는 하락하는 구간 있음"});
  assert.equal((await settingThreshold(jump,102,signal))?.first,undefined);
  assert.equal(await settingThreshold({...jump,simulate:()=>null},100,signal),undefined);
  await assert.rejects(settingThreshold(run,100,AbortSignal.abort()),{name:"AbortError"});
});
test("정수 횟수 모드에서 변경안별 쿨타임을 반영한 실제 CPM을 목표와 함께 표시한다",async()=>{
  const signal=new AbortController().signal;
  const run={target:8.5,fractional:false,simulate:(rate:number)=>({effective:Math.floor(rate/2)*2,dps:Math.floor(rate/2)*1e8})};
  const original={...run,simulate:(rate:number)=>({effective:rate,dps:3.99e8})};
  const query=settingCpmQuestion("저받 대신 질증 8.3 CPM이면?")!;
  const text=await settingAnswer(query,original,[{label:"질량 증가",run:{...run,simulate:(rate)=>rate<2 ? {effective:2,dps:1e8}:run.simulate(rate)}}],signal);
  assert.match(text,/8\.30 CPM \(적용 8\.00\)/);
  assert.match(text,/첫 추월 8\.00 CPM/);
  assert.match(text,/완료한 반복만/);
});
test("아드 보너스와 최종 치적을 구분하고 극소 손익의 자릿수를 카드와 맞춘다",()=>{
  const input={...exchange,current:{...exchange.options[1]},setup:["각인 저주받은 인형 유물4 슬롯+7, 아드레날린 유물4 슬롯+1"],
    options:[{...exchange.options[0],id:"c0",dps:2715808328,crit:2.72,change:"아드레날린 → 질량 증가"}]};
  const check=(answer:string)=>checkReply({answer,picks:["c0"],sources:[]},input);
  assert.ok(check("아드는 6중첩에 도달해야 치적 20% 보너스가 활성화돼요.").reply);
  assert.equal(check("아드 6중첩 치적 19% 보너스").error,"metrics");
  assert.equal(check("현재 치적 20%").error,"metrics");
  assert.equal(check("아드 6중첩 최종 치적 20%").error,"metrics");
  assert.equal(check("치적 20% 보너스").error,"metrics");
  assert.equal(check("질증 교체 {{c0.gain}}").reply?.answer,"질증 교체 +0.005%");
  const level1={...input,setup:["각인 아드레날린 유물1 슬롯+1"]};
  assert.equal(checkReply({answer:"아드 최대 중첩 치적 20% 보너스",picks:[],sources:[]},level1).error,"metrics");
  assert.ok(checkReply({answer:"아드 최대 중첩 치적 15.5% 보너스",picks:[],sources:[]},level1).reply);
});
test("한 사이클 질문은 현재 조건의 초 단위 결론을 먼저 제시하고 다른 영상과 분리한다", async()=>{
  const {directTiming}=await import("../../src/data/guide-motion.ts");
  const setup={attackSpeed:124.91,gems:[],cycle:{seconds:42.93,target:8.5,dragonCount:6.08175,paired:true,
    uses:[{skillName:"적룡포",count:6.08175}],entries:[{skillName:"적룡포",section:"repeat-focus"}]}};
  const answer=directTiming("한 사이클 몇 초야?",setup)!;
  assert.match(answer,/^\*\*적룡포 한 턴 평균 7\.06초/);
  assert.match(answer,/전체 구간 42\.93초/);
  assert.doesNotMatch(answer,/루메루스|프레임|9\.31 CPM/);
  assert.match(directTiming("한 사이클 시간 자세히",setup)!,/루메루스/);
});

test("연격 기본 추천에서 질증 제안을 거르고 직접 비교와 창식이는 유지한다",()=>{
  const q={...exchange,question:"각인 이게 최선이야? 배치도 알려줘",style:"절정",grid:"222",
    options:[{...exchange.options[0],change:"돌격대장 → 질량 증가 · 유물 4단계 / 슬롯 +1"}]};
  const reply={answer:"돌대에서 질증으로 바꿔 보세요.",picks:["c0"],sources:[]};
  assert.equal(checkReply(reply,q).error,"reference");
  assert.equal(checkReply(reply,{...q,question:"질증 없이 세팅해줘"}).error,"reference");
  assert.ok(checkReply(reply,{...q,question:"돌대 대신 질증 비교"}).reply);
  assert.ok(checkReply(reply,{...q,grid:"333"}).reply);
  assert.match(consultPayload(q).instructions,/질량 증가 신규 채용을 추천하지 않는다/);
  assert.doesNotMatch(consultPayload({...q,grid:"333"}).instructions,/질량 증가 신규 채용을 추천하지 않는다/);
});

test("상담 비교표는 열 개수와 구분 행을 확인하고 일반 문장을 보존한다",()=>{
  const lines=["설명","| 항목 | 현재 | 변경 후 |","| :--- | ---: | ---: |","| 공이속 | 137.45% | **140.88%** |","| DPS | 27.014억 | 26.174억 |","다음 문장"];
  assert.deepEqual(consultTableAt(lines,1), {
    headers:["항목","현재","변경 후"],
    rows:[["공이속","137.45%","**140.88%**"],["DPS","27.014억","26.174억"]],end:5,
  });
  assert.equal(consultTableAt(["현재 | 변경","조건 | 설명","1 | 2"],0),undefined);
  assert.equal(consultTableAt(["현재 | 변경","--- | ---","1 | 2","3 | 4 | 5"],0),undefined);
  assert.equal(consultTableAt(["현재 | 변경","--- | ---"],0),undefined);
});
test("상담 비교표는 DPS 상대 변화와 %p 차이를 구분하고 시간 단축을 이득으로 표시한다",()=>{
  const headers=["항목","현재","변경 후"];
  const rows=[
    ["DPS","26.937억","**26.246억**"],["치명타 적중률","21.14%","1.14%"],
    ["공이속","139.17%","139.17%"],["사이클 시간","43.83초","41.72초"],
    ["쿨타임","8초","9초"],["신속","3P","5P"],["공격 속도","120%","130%"],
    ["각인","아드","마효증"],["치적","10%","5P"],
  ];
  assert.deepEqual(consultDeltas(headers,rows),{header:"증감",cells:[
    {text:"−2.57%",tone:"loss"},{text:"−20.00%p",tone:"loss"},
    {text:"—",tone:"same"},{text:"−2.11초",tone:"gain"},
    {text:"+1.00초",tone:"loss"},{text:"+2P",tone:"neutral"},{text:"+10.00%p",tone:"gain"},
    undefined,undefined,
  ]});
  assert.equal(consultDeltas(headers,[["DPS","0억","1억"]]),undefined);
  assert.equal(consultDeltas(["항목","A안","B안"],rows),undefined);
  assert.equal(consultDeltas([...headers,"증감"],rows),undefined);
  assert.equal(consultDeltas(headers,[["DPS","1.000억","1.100억"]],{
    current:100000000,options:[110040000],
  })?.cells[0]?.text,"+10.04%");
});
test("CPM 추월 기준에는 추가 필요량을 표시하고 일반 수치표에는 증감을 추가하지 않는다",()=>{
  const rows=[["5.50","5.67"],["6.00","6.17"]];
  assert.deepEqual(consultDeltas(["현재 CPM","마효증 첫 추월 CPM"],rows),{
    header:"추가 필요",cells:[{text:"+0.17 CPM",tone:"needed"},{text:"+0.17 CPM",tone:"needed"}],
  });
  assert.equal(consultDeltas(["현재 CPM","관측 CPM"],rows),undefined);
});
test("이전 상담에서 동일한 지표의 쌍을 이동량 추정 없이 표로 읽는다",()=>{
  const lines=[
    "- **현재:** 신속 3P / 기량 8P, 공이속 137.45%, DPS 27.014억",
    "- 변경: 신속 5P / 기량 6P, 공이속 140.88%, DPS 26.174억",
    "- 계산기 전체 구간: 43.83초 → 41.72초",
    "다른 지표",
    "- 현재 5.50 CPM이라면 → 5.69 CPM",
    "- 현재 6.00 CPM → 6.22 CPM",
  ];
  assert.deepEqual(consultTableAt(lines,0)?.rows,[
    ["신속","3P","5P"],["기량","8P","6P"],["공이속","137.45%","140.88%"],
    ["DPS","27.014억","26.174억"],["계산기 전체 구간","43.83초","41.72초"],
  ]);
  assert.deepEqual(consultTableAt(lines,4)?.rows,[["5.50 CPM","5.69 CPM"],["6.00 CPM","6.22 CPM"]]);
  assert.equal(consultTableAt([lines[0],lines[1].replace("신속","치명")],0),undefined);
  assert.equal(consultTableAt([lines[0],lines[1]+" (추정)"],0),undefined);
});

test("요리 비교표는 기존 증감 열만 강조하고 일반 능력치와 수치 원문은 유지한다",()=>{
  for (const [cell,tone] of [["+0.59%","gain"],["-0.61%","loss"],["−0.61%","loss"],
    ["—","same"],["-0.00%","same"],["0%","same"],["**+1.76%**","gain"]]) {
    assert.deepEqual(consultCellDelta("증감",cell),{text:cell,suffix:"",tone});
  }
  assert.equal(consultCellDelta("공속","+3%"),undefined);
  assert.equal(consultCellDelta("DPS","66.118억"),undefined);
  assert.equal(consultCellDelta("증감","미확인"),undefined);
  assert.equal(consultCellDelta("증감","+0.034초")?.tone,"loss");
  assert.equal(consultCellDelta("증감","−0.034초")?.tone,"gain");
});

test("CPM 표는 DPS 증감과 모션 단축을 구분하고 목표 CPM은 기본색으로 둔다",()=>{
  assert.deepEqual(consultCellDelta("5.50 CPM","-0.02% / 5.51"),{text:"-0.02%",suffix:" / 5.51",tone:"loss"});
  assert.deepEqual(consultCellDelta("6.00 CPM","+0.18% / 5.99"),{text:"+0.18%",suffix:" / 5.99",tone:"gain"});
  assert.equal(consultCellDelta("6 CPM","−0.10% / 추월 없음")?.tone,"loss");
  assert.equal(consultCellDelta("모션 시간","-0.78%")?.tone,"gain");
  assert.equal(consultCellDelta("모션 시간","+0.32%")?.tone,"loss");
  assert.equal(consultCellDelta("6.00 CPM","5.99"),undefined);
  assert.equal(consultCellDelta("현재 CPM","5.50"),undefined);
});

test("상담 표의 현재값과 변경값은 각 열에서 동일한 계산 결과만 인용한다",async()=>{
  const {normalizeReply}=await import("../../src/lib/glavier-consult.ts");
  const req={...consult,current:{...metrics,dps:2701400000},options:[
    {...consult.options[0],dps:2617400000,attackSpeed:140,moveSpeed:140},
    {...consult.options[0],id:"c1",dps:2600000000,attackSpeed:129,moveSpeed:129},
  ]};
  const answer="| 항목 | 현재 | 변경 후 |\n|---|---|---|\n|DPS|{{current.dps}}|{{c0.dps}}|\n|공이속|{{current.attackSpeed}}|{{c0.attackSpeed}}|";
  const check=(s:string)=>normalizeReply({answer:s,picks:["c0","c1"],sources:[]},req);
  assert.ok(check(answer));
  assert.equal(check(answer.replace("c0.attackSpeed","c1.attackSpeed")),null);
  assert.equal(check(answer.replace("{{current.attackSpeed}}","140%")),null);
});

import { statOptions, compareStatOptions } from "../../src/domain/combat/consult-stat-options.ts";

test("두 특성 대안은 원본에서 독립적으로 계산하고 자동 추천 조건을 섞지 않는다", async()=>{
  const q="그럼 신속 3을 빼고 기량 3 혹은 치명3 주는거 어떤게 더쌔? 적룡필살 미포함 사이클 몇초인지 궁금해";
  const request=statOptions(q)!;
  assert.deepEqual(request,{from:"신속",points:3,targets:["기량","치명"]});
  assert.deepEqual(statOptions("신속 3P 빼서 치명 또는 기량? cpm적으로는 어느정도 차이 나고?")?.targets,["치명","기량"]);
  for(const ambiguous of ["신속 3P 빼고 기량 1 치명 2", "신속 3P 빼고 기량1 혹은 치명2",q+" 각인도 바꿔줘",q+" 공속 음식으로 바꿀 때"])assert.equal(statOptions(ambiguous),undefined);
  const p=mapCharacterResponse({
    apiVersion:11,
    profile:{Stats:[{Type:"신속",Value:"577"},{Type:"기량",Value:"1179"},{Type:"치명",Value:"76"}]},
    arkPassive:{Stats:[{Name:"신속",Point:5},{Name:"기량",Point:11},{Name:"치명",Point:0}]},
  });
  const original=JSON.stringify(p);
  const points=(v:typeof p)=>["신속","기량","치명"].map(n=>v.arkPassive.stats!.find(s=>s.name===n)?.level??0);
  const read=(v:typeof p)=>{
    const [swift,prowess,crit]=points(v);
    const speed=swift===5?138.91:133.75;
    return {attackSpeed:speed,moveSpeed:speed,dps:(100+prowess*2+crit)*1e8,seconds:42,crit,critDamage:270,skills:[],grid:"222",
      motion:{attackSpeed:speed,gems:[],skills:[
        {name:"반월섬",level:10,tripods:[{name:"강풍 베기"}]},
      ],cycle:{seconds:42,paired:true,dragonCount:6,entries:[
        {skillName:"반월섬",section:"repeat-flurry"},
        {skillName:"적룡필살",section:"encounter"},{skillName:"적룡필살",section:"repeat-focus"},{skillName:"유성강천",section:"repeat-focus"},
      ]}}};
  };
  const result=await compareStatOptions(request,q,p,read(p),read,{meal:true,support:true},
    v=>({fractional:true,target:8.5,simulate:n=>({dps:read(v).dps*n/6,effective:n})}),new AbortController().signal);
  assert.equal(JSON.stringify(p),original);
  assert.deepEqual(result.choices.map(c=>points(c.profile)),[[2,14,0],[2,11,3]]);
  assert.match(result.answer,/기량 \+3P 쪽이 치명 \+3P/);
  assert.match(result.answer,/3\.86%/);
  assert.match(result.answer,/5\.50 CPM/);
  assert.match(result.answer,/6\.00 CPM/);
  assert.match(result.answer,/유성강천 미확인/);
  assert.match(result.answer,/스킬 시전 시간/);
  assert.match(result.answer,/공속 138\.91% \| 공속 133\.75% \| 증감/);
  assert.match(result.answer,/반월섬 \| 약 0\.689초 \| 약 0\.715초 \| \+0\.027초/);
  assert.match(result.answer,/반복 1 확인분/);
  assert.doesNotMatch(result.answer,/반복 1 합계/);
  assert.doesNotMatch(result.answer,/적룡필살 미확인|6\.31초|목표 충족|트포/);
  const fourQuestion = "지금 세팅에서 신속 3을 빼고 기량이나 치명에서 3 포인트 주는거 어떤게 더쌔? 그리고 이때 스킬 시전 속도 얼마나 늘어나? 적룡필살 미포함 사이클 몇초인지 궁금해";
  const {createJeoljeong222SectionedEntries} = await import("../../src/domain/combat/flurry-cycle.ts");
  const four = read(p);
  four.motion.skills.push(
    {name:"청룡진",level:10,tripods:[{name:"빠른 준비"}]},
    {name:"맹룡열파",level:10,tripods:[{name:"빠른 준비"},{name:"우회 베기"},{name:"각성"}]},
    {name:"회선창",level:7,tripods:[]},
    ...["유성강천","적룡포","굉열파","사두룡격"].map(name=>({name,level:14,tripods:[]})),
  );
  four.motion.cycle.entries = createJeoljeong222SectionedEntries(four.motion.skills);
  const pair = await compareStatOptions(statOptions(fourQuestion)!,fourQuestion,p,four,read,
    {meal:true,support:true},undefined,new AbortController().signal);
  assert.match(pair.answer,/전체 사이클 .*교차 2턴.*12\.993초.*13\.494초.*\+0\.501초/);
  assert.match(pair.answer,/교차 2턴 \(회선창 제외\)/);
  assert.ok(pair.answer.indexOf("전체 사이클") < pair.answer.indexOf("맹룡열파"));
  assert.doesNotMatch(pair.answer,/집중 5개 합계/);
  const partial=await compareStatOptions({...request,points:6},q,p,read(p),read,{meal:true,support:true},undefined,new AbortController().signal);
  assert.ok(!partial.complete && !partial.choices.length);
  assert.doesNotMatch(partial.answer,/높아요|첫 추월/);
});
