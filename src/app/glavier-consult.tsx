import {CombatReport,type ReportControl} from "./combat-report";
import {reportLines} from "../lib/combat-report";
import {requestedPreset,presetNames} from "../lib/consult-preset";
import {flurryLabels,type FlurryMode} from "../domain/combat/flurry-cycle";
import type {StarterCode} from "../domain/combat/pinnacle-apply";
import { trackUsage } from "../lib/usage";
import { useEffect, useRef, useState } from "react";
import type { CharacterProfile } from "../domain/character/character-mapper";
import { rankFreeChanges, requestedPlans, type Change, type Plan } from "../domain/combat/free-optimizer";
import { allocationNames, allocationScope, compareAllocations, supportSlotCases } from "../domain/combat/consult-allocation";
import { knowledge } from "../data/glavier-knowledge";
import { raidSpeedPolicy } from "../domain/combat/consult-speed";
import { simulationCandidate } from "../domain/combat/consult-simulation";
import { historyLimit, parseSession, sessionKey, summarize, secretText, type RecordTurn } from "../lib/consult-session";
import { CONSULT_BYTES, validScenarios, relevantOptions, material, validConsultation, validReply, type Consultation, type Metrics } from "../lib/glavier-consult";
import { endpoint, type Inspect } from "./setting-advisor";
import "./glavier-consult.css";

type Ranked = Awaited<ReturnType<typeof rankFreeChanges>>;
type Card = { impact?:string; previewOnly?:boolean; plan?:Plan; stats:Metrics; label:string; kind?:string };
type Turn = {
  question:string; answer:string; sources:number[]; cards:Card[]; current:Metrics;
  recap?:string; source?:CharacterProfile; constraints?:string; offline:boolean; calculated?:boolean; comparisons?:Awaited<ReturnType<typeof supportSlotCases>>;
};
const examples = ["기량을 신속으로 1~3P 옮기면 딜과 공이속이 얼마나 바뀌어?", "아드와 예둔 중 내 세팅에 맞는 건?", "내 사이클에서 주의할 점은?"];
const dps = (n:number) => (n/1e8).toFixed(3)+"억";
const rounded = (n:number) => +n.toFixed(3);
function metrics(x:NonNullable<ReturnType<Inspect>>):Metrics {
  return {dps:Math.round(x.dps), crit:rounded(x.crit), critDamage:rounded(x.critDamage),
    attackSpeed:rounded(x.attackSpeed),moveSpeed:rounded(x.moveSpeed),seconds:rounded(x.seconds)};
}
function skillImpact(base:NonNullable<ReturnType<Inspect>>, next:NonNullable<ReturnType<Inspect>>) {
  const delta=new Map<string,number>();
  for(const [rows,sign] of [[base.skills,-1],[next.skills,1]] as const) {
    for(const {name,dps} of rows) delta.set(name,(delta.get(name)??0)+sign*dps);
  }
  return [...delta].filter(([,v])=>Math.abs(v)>=1).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))
    .slice(0,2).map(([name,v])=>name+" "+Math.round(v).toLocaleString("ko-KR",{signDisplay:"always"})).join(" · ");
}
function description(turn:Turn) {
  if(turn.recap) return turn.recap;
  return [turn.question,...(turn.comparisons??[]).map(c=>c.label+" "+c.ranking[0].label+" DPS "+Math.round(c.ranking[0].dps)),turn.answer.slice(0,760),...turn.cards.map((c,i)=>
    (i+1)+"안 "+c.label+" DPS "+c.stats.dps+" 공속 "+c.stats.attackSpeed+" 이속 "+c.stats.moveSpeed)].join("\n").slice(0,3600);
}

export type StarterPreview=(code:StarterCode,mode:FlurryMode)=>
  {error:string}|{skills:string;gems:number;notes:string[];apply:()=>void};

export function GlavierConsult({report,initialPlan,starterPreview,bookPreferences,profile,style,activeNames,inspect,ranking,constraints,candidates,apply,undo}:{
  report:ReportControl;
  initialPlan?:Plan; starterPreview:StarterPreview;
  bookPreferences:Record<string,number|null>;
  profile:CharacterProfile; style:"절정"|"절제"|null; activeNames:Set<string>;
  inspect:Inspect; ranking?:Ranked; constraints:string; candidates:()=>Change[];
  apply:(p:CharacterProfile)=>void; undo?:()=>void;
}) {
  const planText=initialPlan?.changes.map(c=>c.text).join(" / ");
  const [question,setQuestion] = useState(()=>report.draft.question || (planText?"무료 추천안 "+planText+"의 DPS가 오르는 이유와 실전 단점을 알려줘.":""));
  function edit(value:string){
    report.draft.question=value;
    setQuestion(value);
  }
  const [starter,offer]=useState<{title:string;preview:ReturnType<StarterPreview>;source:CharacterProfile}>();
  const starterBox=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(starter)starterBox.current?.scrollIntoView({block:"center"});},[starter]);
  const [turns,update] = useState<Turn[]>([]);
  const key=sessionKey(profile.server,profile.name);
  const [ready,loaded]=useState(false);
  const [memo,setMemo]=useState("");
  const [summary,setSummary]=useState("");
  const [storageError,storageFailed]=useState(false);
  const [showOld,expand]=useState(false);
  const scrollNext=useRef(false);
  useEffect(()=>{
    try {
      const saved=parseSession(localStorage.getItem(key));
      setMemo(saved.memo); setSummary(saved.summary);
      update(saved.records.map(t=>({...t,cards:[],sources:knowledge.flatMap((entry,i)=>
        t.sourceKeys?.includes(entry.url ?? entry.title) ? [i] : [])})));
    } catch {storageFailed(true);}
    loaded(true);
  },[key]);
  useEffect(()=>{
    if(!ready)return;
    const records:RecordTurn[]=turns.map(t=>({
      question:t.question,answer:t.answer,offline:t.offline,calculated:t.calculated,current:t.current,
      sourceKeys:t.sources.map(i=>knowledge[i].url ?? knowledge[i].title),
      recap:description(t),
    }));
    try {
      if(!records.length&&!memo&&!summary) localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify({records,memo,summary}));
      storageFailed(false);
    } catch {storageFailed(true);}
  },[turns,key,memo,summary,ready]);
  function remember(t:Turn){
    if(turns.length>=historyLimit)setSummary(s=>summarize(s,turns[0]));
    scrollNext.current=true;
    update(prev=>[...prev.slice(1-historyLimit).map(x=>({...x,source:undefined,
      cards:x.cards.map(({plan,...card})=>card)})),t]);
    edit("");
  }
  const [busy,status] = useState("");
  const [error,fail] = useState("");
  const task = useRef<AbortController|null>(null);
  const bottom=useRef<HTMLDivElement>(null);
  const latest=turns.at(-1);
  useEffect(()=>{
    status(""); fail("");
    return ()=>{ task.current?.abort(); task.current=null; };
  },[profile,constraints]);
  useEffect(()=>{
    if(latest && scrollNext.current) bottom.current?.previousElementSibling?.scrollIntoView({block:"start"});
    scrollNext.current=false;
  },[latest]);
  function cancel() {task.current?.abort();task.current=null;status("");}
  async function ask(prompt=question) {
    if(!ready || task.current || !prompt.trim()) return;
    const preset=requestedPreset(prompt);
    if(preset){
      const {code,mode}=preset;
      fail("");
      offer({title:presetNames[code]+(mode==="auto"?"":" · "+flurryLabels[mode]),
        preview:starterPreview(code,mode),source:profile});
      edit("");
      return;
    }
    offer(undefined);
    const raid=raidSpeedPolicy(prompt);
    const evaluate:Inspect=(p,crit)=>inspect(p,crit,p!==profile && profile.support && !p.support ? {...raid,support:false} : raid);
    const base=evaluate(profile);
    if(!style || !base?.dps) { fail("먼저 스킬과 사이클을 설정해 현재 DPS를 확인하세요.");return; }
    const text=prompt.trim();
    if(secretText(text)) {
      fail("질문에서 API 키를 지워 주세요.");return;
    }
    const controller=new AbortController();
    const signal=controller.signal;
    task.current=controller;
    status("현재 세팅과 변경안을 계산하고 있어요…");fail("");
    try {
      const keepSpec=base.grid==="333" && profile.arkPassive.stats?.some(s=>s.name==="특화" && s.level===16)
        && !/특화/.test(text);
      const changes=candidates().filter(c=>!keepSpec || c.group!=="특성" || c.from!=="특화");
      const cache=new WeakMap<CharacterProfile,ReturnType<Inspect>>();
      const score=(p:CharacterProfile)=>{
        const x=evaluate(p);cache.set(p,x);return x?.dps ?? 0;
      };
      const scope=allocationScope(text);
      const focusPlan=initialPlan && planText && text.includes(planText)?initialPlan:undefined;
      const direct=focusPlan?[{...focusPlan,dps:score(focusPlan.profile)}]:requestedPlans(profile,changes,text,score);
      const pair=direct.length===1 && direct[0].changes.length===2 &&
        direct[0].changes.some(c=>c.group==="특성") && direct[0].changes.some(c=>c.group==="각인" && !c.book);
      const needsSimulation=/직접\s*계산|시너지|[0-6]\s*중첩/.test(text);
      if(!report.data && !focusPlan && !needsSimulation && (pair || (scope && !direct.length))){
        status("장착 각인의 슬롯 배치와 특성별 사이클 DPS를 계산하고 있어요…");
        const {best,checked,fixed,ranking:slots}=await compareAllocations(profile,changes,scope??[],score,signal,pair?direct[0].changes:undefined);
        signal.throwIfAborted();
        const comparisons=slots.length && !pair ? await supportSlotCases(profile,score,signal) : [];
        signal.throwIfAborted();
        const support=profile.support;
        const uptime=support?.enabled.attack ? support.uptime.attack??100 : 0;
        const currentLabel=support ? "현재 유효율 "+uptime+"%" : "현재 설정";
        if(slots.length) comparisons.unshift({label:pair?"요청한 교환 비교":currentLabel,baseline:base.dps,ranking:slots});
        const cards:Card[]=best.flatMap((plan,i)=>{
          if(!plan) return [];
          const evaluation=cache.get(plan.profile)!;
          const stats=metrics(evaluation);
          const label=plan.changes.map(c=>c.group==="특성"
            ? [c.from,c.to].map(k=>k+" "+profile.arkPassive.stats?.find(x=>x.name===k)?.level+"→"+plan.profile.arkPassive.stats?.find(x=>x.name===k)?.level+"P").join(" · ")
            : c.text).join(" / ");
          return [{plan,stats,label,impact:skillImpact(base,evaluation),kind:allocationNames[i]}];
        });
        if(!pair && !scope?.length && cards[0]?.stats.dps<=Math.round(base.dps)) cards.length=0;
        const winner=cards.reduce<Card|undefined>((prev,c)=>!prev||c.stats.dps>prev.stats.dps?c:prev,undefined);
        const current=metrics(base);
        const note=!pair && !scope?.length && slots.length
          ? slots[0].dps<=base.dps ? "현재 슬롯을 유지하세요. 더 높은 DPS가 나오는 배치가 없어요."
            : "현재 설정 추천 · "+slots[0].label+" ("+difference(slots[0].dps,base.dps)+")"
          : winner && winner.stats.dps>current.dps
          ? "가장 높은 DPS는 ‘"+winner.kind+"’이에요. 현재보다 "+((winner.stats.dps/current.dps-1)*100).toFixed(2)+"% 상승합니다."
          : checked ? "현재 배치보다 높은 DPS가 나오는 안이 없어요." : "현재 조건에서 바꿀 수 있는 배치가 없어요.";
        const summary=[
          "**"+note+"**",
          pair ? "요청한 변경을 개별로 적용한 뒤 두 변경을 함께 적용해 다시 계산했어요." :
            (scope?.length ? scope.join("·")+" 간 포인트 이동과 " : "")+"장착 각인 슬롯 재배치를 비교했어요. 현재 포함 총 "+(checked+1)+"가지예요.",
          "현재 공속 "+current.attackSpeed+"% · 이속 "+current.moveSpeed+"%"+
            (base.supportGain ? " · 서폿 공증 +"+Math.round(base.supportGain).toLocaleString("ko-KR") : ""),
          !pair && slots.length && !profile.support ? "서포터를 연결하면 공증 유무에 따른 순위도 비교할 수 있어요." : "",
          !pair && slots.length && profile.support && comparisons.length<4 ? "서폿 공증 수치를 확인할 수 없어 공증 비교는 생략했어요." : "",
          profile.engravingDetails.some(e=>e.name==="아드레날린") && profile.support && slots.length
            ? "서폿 고정 공증에도 아드·코어·젬 공증이 적용돼요. 고정 공증만으로 아드 효율이 떨어지지 않아요." : "",
          fixed ? "등급·효과를 확인할 수 없는 각인 "+fixed+"개는 고정했어요." : "",
          (pair || scope?.length) && !best[2] ? "조건을 만족하는 동시 변경안이 없어요." : "",
        ].filter(Boolean).join("\n");
        const sources=slots.length && support && profile.engravingDetails.some(e=>e.name==="아드레날린")
          ? knowledge.flatMap((entry,i)=>entry.url?.endsWith("/107056") ? [i] : []) : [];
        const next:Turn={question:text,answer:summary,sources,current,source:profile,constraints,
          cards,offline:false,calculated:true,comparisons};
        if(base.raidNote) next.answer=base.raidNote+"\n\n"+next.answer;
        remember(next);
        return;
      }
      const ranked=(base.raidNote || keepSpec ? undefined : ranking) ?? await rankFreeChanges(profile,base.dps,changes,score,signal);
      signal.throwIfAborted();
      const pool=new Map<string,Card>();
      for(const plan of [...direct,...relevantOptions([...ranked.plans,...ranked.singles],text)]){
        const label=plan.changes.map(c=>c.text).join(" / ");
        if(pool.has(label)) continue;
        const x=cache.get(plan.profile) ?? evaluate(plan.profile);
        if(x && Math.round(x.dps)===Math.round(plan.dps)) pool.set(label,{plan,label,stats:metrics(x),impact:skillImpact(base,x)});
        if(pool.size>=160) break;
      }
      const list=[...pool.values()];
      const stats=profile.arkPassive.stats ?? [];
      const support=profile.support;
      const setup=[
        ...(report.current!=null?["계산기 연격 목표 "+report.current+" CPM · 횟수 처리 후 적룡포 "+(report.effective==null?"계산 불가":report.effective+" CPM")]:[]),
        ...(report.data?reportLines(report.data):[]),
        ...(focusPlan && list[0]?.label===planText ? ["사용자가 선택한 무료 추천은 c0이다. 이 안을 우선 설명하고 picks에 포함한다."] : []),
        ...(base.raidNote ? [base.raidNote+" · current와 options 모두 반영 완료. 만찬 주스탯과 서폿 공증은 설정값 그대로."] : []),
        ...(memo?"캐릭터 선호 조건 "+memo:"").match(/[\s\S]{1,320}/g)??[],
        ...(summary?"과거 대화 발췌 (현재 수치 아님) "+summary:"").match(/[\s\S]{1,320}/g)??[],
        ...list.slice(0,6).flatMap((c,i)=>c.impact ? ["c"+i+" 스킬 DPS 증감 상위 2개 "+c.impact] : []),
        "특성 포인트 "+stats.map(x=>x.name+" "+x.level).join(", "),
        "미장착 각인서 사용자 설정 "+(Object.entries(bookPreferences).filter(([name])=>!profile.engravingDetails.some(e=>e.name===name))
          .map(([name,level])=>name+(level==null?" 미보유":" 유물 "+level+"단계")).join(", ")||"없음")+" · 미지정 유물 4단계는 가정이며 보유 미확인",
        "각인 "+profile.engravingDetails.map(x=>x.name+" "+(x.apiGrade??x.grade)+(x.apiLevel??x.level)+" 슬롯+"+x.enhanceLevel).join(", "),
        "코어 "+profile.arkGrid.cores.map(x=>x.name+" "+x.grade+" "+x.point+"P").join(", "),
        "아드 중첩 "+(profile.partTwo?.adrenalineStacks??6)+" 예둔 페널티 확률 "+(profile.partTwo?.keenChance??10)+"%",
        support ? "연결 "+support.job+" "+Object.entries(support.enabled).filter(([,on])=>on).map(([key])=>
          key+" "+(support.uptime?.[key as keyof typeof support.enabled]??100)+"%").join(", ") : "서포터 미연결",
        ...profile.skills.filter(s=>activeNames.has(s.name)).map(s=>s.name+" Lv."+s.level+" "+s.tripods.map(t=>t.name).join(" / ")),
        ...(base.context??[]),
      ].slice(0,65).map(s=>s.trim().slice(0,350)).filter(Boolean);
      const redact=(s:string)=>[profile.name,support?.name].reduce<string>((v,n)=>n && n.length>=2?v.replaceAll(n,"캐릭터"):v,s);
      const req:Consultation={
        question:redact(text),history:turns.slice(-historyLimit).map(t=>redact(description(t)).slice(0,4000)),
        catalog:changes.slice(0,512).map(c=>c.text),
        style,grid:base.grid===null?"미정":base.grid??profile.arkGrid.shorthand??"미정",setup:setup.map(redact),current:metrics(base),
        options:list.map((c,i)=>({...c.stats,id:"c"+i,change:c.label})),
      };
      if(!validConsultation(req)) throw Error("세팅 정보 형식을 확인할 수 없어 전송을 중단했어요.");
      const notes=material(req);
      const toolCards:Card[]=[];
      let body=JSON.stringify(req);
      while(new Blob([body]).size>CONSULT_BYTES && req.options.length>3){
        req.options.length=Math.max(3,req.options.length-10);
        body=JSON.stringify(req);
      }
      while(new Blob([body]).size>CONSULT_BYTES && req.history.some(h=>h.length>900)){
        req.history=req.history.map(h=>h.slice(0,Math.max(900,Math.floor(h.length*0.75))));
        body=JSON.stringify(req);
      }
      if(new Blob([body]).size>CONSULT_BYTES) throw Error("상담 내용이 너무 깁니다. 새 대화로 다시 시도하세요.");
      let next:Turn;
      const timer=setTimeout(()=>controller.abort("timeout"),125000);
      try{
        status("창술사 자료와 계산 결과를 바탕으로 답변을 작성하고 있어요…");
        const host=endpoint();
        if(!host) throw Error("disabled");
        let retried=false;
        async function request(payload:string):Promise<unknown>{
          const response=await fetch(host+"/v1/glavier-consult",{
            method:"POST",headers:{"Content-Type":"application/json"},body:payload,signal,credentials:"omit",redirect:"error",
          });
          const result=await response.json();
          const invalid=response.ok ? !(validReply(result,req) ||
            (req.catalog && validScenarios(result,req.catalog.length))) : result.error==="invalid";
          if(invalid && !retried && !signal.aborted){
            retried=true;
            status("계산 결과와 답변을 다시 대조하고 있어요…");
            const retry=JSON.parse(payload);
            retry.setup.unshift("검증 재시도 · 숫자와 수치는 카드에 맡기고 변경 이유만 간단히 설명한다. picks에는 실제 옵션 id만 쓴다.");
            const next=JSON.stringify(retry);
            return request(new Blob([next]).size<=CONSULT_BYTES?next:payload);
          }
          if(!response.ok) throw Error(result.error);
          return result;
        }
        let result=await request(body);
        if(validScenarios(result,req.catalog!.length)){
          status("GPT가 요청한 "+result.scenarios.length+"가지 조건을 사이클 계산기로 비교하고 있어요…");
          const reports:string[]=[];
          for(const [i,scenario] of result.scenarios.entries()){
            signal.throwIfAborted();
            const candidate=simulationCandidate(profile,changes,scenario);
            const data=candidate && inspect(candidate.profile,candidate.crit,scenario.support==="off"?{...raid,support:false}:raid);
            if(!candidate || !data || !Number.isFinite(data.dps) || data.dps<=0){
              reports.push("계산 불가 "+(i+1)+" · "+scenario.indices.map(n=>changes[n].text).join(" / ")+" · 충돌 또는 조건 미충족");
              continue;
            }
            const {changes:steps,profile:changed,label,previewOnly}=candidate;
            if(toolCards.some(c=>c.label===label))continue;
            const impact=skillImpact(base,data);
            reports.push("계산 도구 결과 c"+toolCards.length+" · "+label+(impact?" · 주요 스킬 DPS 증감 "+impact:""));
            toolCards.push({label,stats:metrics(data),previewOnly,impact,kind:"직접 계산 "+(toolCards.length+1),
              plan:{profile:changed,changes:steps,dps:data.dps}});
          }
          delete req.catalog;
          req.simulated=toolCards.length;
          req.setup=req.setup.filter(s=>!/^c\d+ 스킬 DPS/.test(s)).concat(reports.map(x=>redact(x).slice(0,350)));
          list.splice(0,list.length,...toolCards);
          req.options=list.map((c,i)=>({...c.stats,id:"c"+i,change:c.label}));
          if(!validConsultation(req)||new Blob([JSON.stringify(req)]).size>CONSULT_BYTES)throw Error("input");
          status("실제 계산 결과를 바탕으로 GPT가 차이를 설명하고 있어요…");
          result=await request(JSON.stringify(req));
        }
        if(!validReply(result,req)) throw Error("invalid");
        trackUsage("chat");
        next={question:text,answer:result.answer,sources:result.sources,current:req.current,source:profile,
          constraints,cards:[...new Set([...result.picks.map(id=>list[Number(id.slice(1))]),...toolCards])],offline:false};
      }catch(e){
        if(signal.aborted && signal.reason!=="timeout") return;
        const reason=e instanceof Error?e.message:"";
        const detail=reason==="output_limit"?"GPT 답변이 출력 한도에서 잘렸어요. 질문을 한 가지씩 나눠 보세요.":
          reason==="incomplete"?"GPT가 답변을 끝까지 생성하지 못했어요.":
          reason==="invalid"?"상담 답변의 형식이나 수치를 검증하지 못했어요.":
          reason==="timeout"?"상담 응답 시간이 초과됐어요.":
          reason==="quota"?"GPT 사용 한도를 확인하세요.":reason==="limit"?"잠시 후 다시 질문해 주세요.":
          reason==="disabled"?(notes.some(x=>x.hits)?"관련 자료를 찾았어요.":"해당 키워드의 자료가 없어요. 다른 스킬명이나 코어명으로 검색하세요."):"GPT 답변을 받지 못했습니다.";
        const local=notes.filter(x=>x.hits>0).slice(0,3);
        const rankedTools=[...toolCards].sort((a,b)=>b.stats.dps-a.stats.dps);
        const best=rankedTools.find(c=>!c.previewOnly && c.stats.dps>base.dps);
        const speed=base.grid==="222" && best && Math.min(best.stats.attackSpeed,best.stats.moveSpeed)<140
          ? rankedTools.find(c=>!c.previewOnly && Math.min(c.stats.attackSpeed,c.stats.moveSpeed)>=140) : undefined;
        const fallback=best && /최적|추천|세팅|셋팅/.test(text)
          ? ["**계산기 비교**", "확인한 변경안 중 DPS가 가장 높은 건 "+best.label+"입니다.",
            speed?"공이속 140%를 우선한다면 "+speed.label+"도 비교해 보세요.":"",detail].filter(Boolean).join("\n")
          : "";
        const report=rankedTools.length
          ? "**직접 계산 결과**\n"+rankedTools.map(c=>"- "+c.label+" · "+dps(c.stats.dps)).join("\n")+
            (rankedTools.length===2?"\n두 조건의 DPS 차이는 "+dps(rankedTools[0].stats.dps-rankedTools[1].stats.dps)+"입니다.":"")+"\n"+detail
          : "";
        next={question:text,answer:fallback||report||[detail,...local.map(n=>n.entry.kind+" · "+n.entry.note)].join("\n\n"),
          sources:local.map(n=>n.index),current:req.current,source:profile,constraints,
          cards:toolCards.length?toolCards:list.slice(0,Math.min(3,direct.length)),offline:true};
      }finally{clearTimeout(timer);}
      if(task.current===controller){
        if(base.raidNote) next.answer=base.raidNote+"\n\n"+next.answer;
        remember(next);
      }
    }catch(e){
      if(!signal.aborted) fail(e instanceof Error?e.message:"계산을 완료하지 못했어요.");
    }finally{
      if(task.current===controller){task.current=null;status("");}
    }
  }
  return (
    <div className="consult" data-ui-width-row="">
      <header>
        <h2>AI 상담</h2>
        {turns.length>0 && <button type="button" onClick={()=>{cancel();report.attach();update([]);setSummary("");edit("");fail("");expand(false);}}>새 대화</button>}
      </header>
      <p>{endpoint() ? "GPT가 현재 계산값과 창술사 자료를 참고해 설명해요. 변경안은 직접 선택할 때만 적용됩니다." : "현재 계산기 자료 검색 모드입니다. 스킬이나 프리셋 이름으로 찾아보세요."}</p>
      <details className="consult-memory">
        <summary>이 캐릭터의 상담 기록 {turns.length}/{historyLimit} · 선호 조건</summary>
        <p>이 브라우저에 최근 30회와 이전 대화 발췌·적용 이력 20건을 저장해요. 새 대화는 기록을 지우고 선호 조건을 남겨요.</p>
        <textarea aria-label="캐릭터 선호 조건" maxLength={1200} rows={2} disabled={!ready||!!busy}
          value={memo} placeholder="예) 공이속 138% 이상 선호, 우회 베기 유지"
          onChange={e=>{
            if(secretText(e.target.value)){fail("선호 조건에 API 키를 입력하지 마세요.");return;}
            setMemo(e.target.value);
          }} />
        <small>선호 조건은 GPT 상담에 참고합니다. 직접 계산 순위는 DPS 기준입니다.</small>
        {summary && <p>{summary}</p>}
        <button type="button" onClick={()=>{
          cancel();setMemo("");setSummary("");update([]);edit("");fail("");expand(false);
        }}>기록·선호 조건 모두 지우기</button>
      </details>
      {storageError && <p role="alert">브라우저 저장 공간을 확인하세요. 기록이 저장되지 않았어요.</p>}
      {turns.length>0 && (
        <div className="consult-log" aria-live="polite">
          {turns.length>3 && (
            <button type="button" onClick={()=>expand(!showOld)}>
              {showOld?"최근 3개만 보기":"이전 대화 "+(turns.length-3)+"개 보기"}
            </button>
          )}
          {(showOld?turns:turns.slice(-3)).map((turn,i)=>(
            <article key={i}>
              <p className="consult-user">{turn.question}</p>
              <strong>{turn.calculated?"세팅 계산 결과":turn.offline?"계산기 참고 자료":"GPT 상담"} · 당시 DPS {dps(turn.current.dps)}</strong>
              <ConsultAnswer text={turn.answer} />
              {!!turn.comparisons?.length && (
                <section className="slot-cases">
                  <h3>현재 특성 기준 · 각인 슬롯 비교</h3>
                  {turn.comparisons.map(({label,baseline,ranking})=>(
                    <details key={label}>
                      <summary>
                        <span>{label}</span>
                        <strong>{ranking[0].label}</strong>
                        <b>{difference(ranking[0].dps,baseline)}</b>
                      </summary>
                      {ranking.map((row,index)=>(
                        <div className="slot-rank" key={row.label}>
                          <span>{index+1}. {row.label}</span>
                          <span>{dps(row.dps)} · {difference(row.dps,baseline)}</span>
                        </div>
                      ))}
                    </details>
                  ))}
                  <small>각 조건에서 현재 슬롯 대비 상승률입니다. 펼치면 전체 순위가 보여요.</small>
                  {turn.comparisons.length>1 && (
                    <small>수동 시너지는 유지합니다. 공증만 바꿀 때는 다른 서폿 버프도 유지합니다.</small>
                  )}
                </section>
              )}
              {turn.sources.map(id=>{
                const note=knowledge[id];
                return (
                  <details key={id}>
                    <summary>{note.kind} · {note.title}</summary>
                    {note.evidence && <small>근거 · {note.evidence} · 작성자 그룹 {note.authorGroup}</small>}
                    <p>{note.note}</p>
                    {note.url && <a target="_blank" rel="noopener noreferrer" href={note.url}>원문 확인 ↗</a>}
                  </details>
                );
              })}
              {turn.recap && (
                <details>
                  <summary>당시 비교 결과 · 읽기 전용</summary>
                  <p>{turn.recap}</p>
                </details>
              )}
              {turn.cards.map(({label,stats,plan,kind,impact,previewOnly},n)=>{
                const delta=(stats.dps/turn.current.dps-1)*100;
                const active=latest===turn && turn.source===profile && turn.constraints===constraints;
                return (
                  <div className="consult-card" key={kind??label}>
                    <strong>{kind??(n+1)+"안"} · {label}</strong>
                    <span>{dps(stats.dps)} ({delta>0?"+":""}{delta.toFixed(2)}%)</span>
                    <span>공속 {stats.attackSpeed}% · 이속 {stats.moveSpeed}% · 치적 {stats.crit}%</span>
                    {impact && <small>주요 스킬 DPS 증감 · {impact}</small>}
                    {active && plan && !previewOnly && <button type="button" disabled={!!busy} onClick={()=>{
                      const checked=inspect(plan.profile,undefined,raidSpeedPolicy(turn.question));
                      if(!checked || JSON.stringify(metrics(checked))!==JSON.stringify(stats)){
                        fail("조건이 달라졌어요. 다시 질문해 주세요.");return;
                      }
                      setSummary(s=>[...s.split("\n").filter(Boolean),"적용 선택 · "+label].slice(-20).join("\n"));
                      apply(plan.profile);
                    }}>{kind??(n+1)+"안"} 적용</button>}
                    {active && plan && !previewOnly && (
                      <button type="button" disabled={!!busy} onClick={()=>{
                        const entry="비선호 · "+label;
                        const lines=memo.split("\n");
                        if(!lines.includes(entry) && memo.length+entry.length+1>1200){
                          fail("선호 조건을 정리한 뒤 다시 시도하세요.");return;
                        }
                        setMemo(lines.includes(entry)?lines.filter(s=>s!==entry).join("\n"):[...lines,entry].filter(Boolean).join("\n"));
                      }}>
                        {memo.split("\n").includes("비선호 · "+label)?"비선호 취소":"비선호로 기억"}
                      </button>
                    )}
                  </div>
                );
              })}
            </article>
          ))}
          <div ref={bottom} />
        </div>
      )}
      {undo && <button type="button" onClick={()=>{
        setSummary(s=>[...s.split("\n").filter(Boolean),"직전 변경을 되돌림"].slice(-20).join("\n"));
        undo();
      }}>적용 전으로 되돌리기</button>}
      <CombatReport control={report} disabled={!!busy}/>
      {report.data && (
        <button type="button" disabled={!!busy} onClick={()=>edit("전분의 실전 CPM과 백어택을 기준으로 현재 세팅에서 개선할 부분을 알려줘.")}>
          실전 기록으로 질문 작성
        </button>
      )}
      <div className="consult-samples">
        <button type="button" disabled={!!busy} onClick={()=>void ask("연격 세팅해줘")}>연격 222로 변경</button>
        <button type="button" disabled={!!busy} onClick={()=>void ask("기량·신속과 각인 슬롯 동시 비교")}>
          기량·신속 + 각인 슬롯 비교
        </button>
        <button type="button" disabled={!!busy} onClick={()=>void ask("각인 슬롯 서폿 공증 비교")}>
          서폿 유무별 슬롯 비교
        </button>
        <button type="button" disabled={!!busy} onClick={()=>edit("치적 시너지 10%에서 아드 6중첩과 3중첩을 직접 계산해서 비교해줘")}>
          직접 계산 예시
        </button>
        {examples.map((q,i)=>(
          <button key={q} type="button" disabled={!!busy} onClick={()=>edit(q)}>{["공이속 조정","아드 vs 예둔","사이클 진단"][i]}</button>
        ))}
      </div>
      {starter && starter.source===profile && (
        <div className="consult-card" ref={starterBox} aria-live="polite">
          <strong>{starter.title} · 적용 미리보기</strong>
          {"error" in starter.preview ? <p>{starter.preview.error}</p> : (
            <>
              <span>{style==="절제"?"절제 → 절정 · ":""}장비 유지 · 보유 보석 {starter.preview.gems}개 배치</span>
              <span>{starter.preview.skills}</span>
              {starter.preview.notes.map(note=><small key={note}>{note}</small>)}
              <button type="button" onClick={starter.preview.apply}>{starter.title} 적용</button>
            </>
          )}
          <button type="button" onClick={()=>offer(undefined)}>취소</button>
        </div>
      )}
      <textarea id="consult-question" aria-label="창술사 상담 질문" value={question} disabled={!!busy}
        placeholder="예) 기량 2P를 신속으로 옮기면 딜이 얼마나 떨어져?" rows={3} maxLength={3000}
        onChange={e=>edit(e.target.value)} />
      <div className="consult-send">
        {endpoint() && <small>상담 시 최근 30회 대화 요약·이전 발췌·선호 조건과 세팅을 전송합니다. 직접 계산은 최대 2회, 답변 검증 실패 시 1회 더 호출합니다. API 키나 개인정보를 입력하지 마세요.</small>}
        {busy ? <button type="button" onClick={cancel}>중단</button> :
          <button type="button" disabled={!question.trim()} onClick={()=>void ask()}>{endpoint() ? "상담 보내기" : "자료 검색"}</button>}
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function difference(value:number,base:number) {
  return ((value/base-1)*100).toLocaleString("ko-KR",{
    signDisplay:"exceptZero",minimumFractionDigits:3,maximumFractionDigits:3,
  })+"%";
}

// Only render the supported text formatting. Model output cannot create links or HTML.
function emphasis(text:string) {
  return text.split(/\*\*([^*\n]+)\*\*/g).map((part,i)=>
    i%2 ? <strong key={i}>{part}</strong> : part
  );
}

function ConsultAnswer({text}:{text:string}) {
  const lines=text.trim().split(/\r?\n/);
  const nodes=[];
  for(let i=0;i<lines.length;i++) {
    const line=lines[i].trim();
    if(!line) continue;
    const heading=line.match(/^#{1,4}\s+(.+)/);
    const bullet=/^[-*•]\s+/;
    const number=/^\d+[.)]\s+/;
    const marker=bullet.test(line)?bullet:number.test(line)?number:null;
    if(heading) {
      nodes.push(<h3 key={i}>{emphasis(heading[1])}</h3>);
    } else if(marker) {
      const List=marker===bullet?"ul":"ol";
      const start=i;
      const items=[];
      while(i<lines.length && marker.test(lines[i].trim())) {
        items.push(<li key={i}>{emphasis(lines[i].trim().replace(marker,""))}</li>);
        i++;
      }
      nodes.push(<List key={start}>{items}</List>);
      i--;
    } else {
      nodes.push(<p key={i}>{emphasis(line)}</p>);
    }
  }
  return <div className="consult-answer">{nodes}</div>;
}
