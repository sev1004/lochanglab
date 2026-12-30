import {bookLevels, compareOpportunity, followup, type ComparisonTopic} from "../domain/combat/consult-opportunity";
import {adviceBuild, currentBuild, buildShortlist, chainSpeedConcern, consultChanges, massIntent, optimizeBookSlots, setupCheckQuestion} from "../domain/combat/consult-build";
import {consultCellDelta, consultDeltas, consultTableAt} from "../lib/consult-table";
import {secondsOnly} from "../lib/consult-time";
import {CombatReport,type ReportControl} from "./combat-report";
import {reportLines} from "../lib/combat-report";
import {isControlPreset} from "../domain/combat/part-two-grid";
import {controlPresetContext,requestedPreset,presetNames} from "../lib/consult-preset";
import {flurryLabels,type FlurryMode} from "../domain/combat/flurry-cycle";
import type {StarterCode} from "../domain/combat/pinnacle-apply";
import { trackUsage } from "../lib/usage";
import { useEffect, useRef, useState } from "react";
import type { CharacterProfile } from "../domain/character/character-mapper";
import { rankFreeChanges, requestedPlans, type Change, type Plan } from "../domain/combat/free-optimizer";
import { allocationNames, allocationScope, fixedBookComparison, compareAllocations, supportSlotCases, namedBooks } from "../domain/combat/consult-allocation";
import { guideWaitUrl, knowledge } from "../data/glavier-knowledge";
import { lumeSource } from "../data/cycle-frames";
import { consultFrames, directTiming, motionContext, motionDelta, motionSource, frameSource, spinSource } from "../data/guide-motion";
import {cooldownKey,reportCooldowns} from "../domain/combat/preset-cooldown";
import { practiceAnswer, practiceComparison, practiceHints, practiceQuestion, practiceRequest } from "../domain/combat/consult-practice";
import { waitRequest,waitQuestion,type WaitTopic } from "../domain/combat/consult-wait";
import { formatConsultGain } from "../lib/consult-claims";
import { fixedSlotQuestion, settingCpmQuestion, statedCpm, type SettingCpmTopic } from "../domain/combat/consult-setting-question";
import { checkedSlotComparison, compareSettingCpm, cpmProfile, settingBasis, settingCpmNote } from "../domain/combat/consult-setting-cpm";
import { describeBasis } from "../domain/combat/consult-raid-cpm";
import { cpmQuestion, onlyCpmQuestion, wantsCpmCheck } from "../domain/combat/consult-cpm";
import { effectiveAttackSpeedChanged, raidSpeedPolicy } from "../domain/combat/consult-speed";
import { simulationCandidate } from "../domain/combat/consult-simulation";
import { compareStatOptions, statOptions } from "../domain/combat/consult-stat-options";
import { foodComparison, foodRequest } from "../domain/combat/consult-food";
import { describeTurn, historyLimit, questionLimit, parseSession, sessionKey, summarize, secretText, type RecordTurn } from "../lib/consult-session";
import { consultMemory } from "../lib/consult-focus";
import { fitConsultation, simulatedRequest } from "../lib/consult-request";
import { groundedRates, isAnalysisResult, plannedChange, plannedCpm, type Analysis } from "../lib/consult-analysis";
import { consultTransport } from "../lib/consult-recovery";
import { statReportMarker, validScenarios, relevantOptions, material, validConsultation, validReply, type Consultation, type Metrics, type Scenario } from "../lib/glavier-consult";
import { endpoint, type Inspect } from "./setting-advisor";
import "./glavier-consult.css";

type Ranked = Awaited<ReturnType<typeof rankFreeChanges>>;
type Card = { cpmNote?:string; impact?:string; previewOnly?:boolean; plan?:Plan; stats:Metrics; label:string; kind?:string };
type Turn = {
  question:string; answer:string; sources:number[]; cards:Card[]; current:Metrics;
  comparison?:ComparisonTopic;
  cpmQuestion?:string;
  cpmTopic?:SettingCpmTopic;
  waitTopic?:WaitTopic;
  practiceBuild?:string; practiceTopic?:string; recap?:string; source?:CharacterProfile; constraints?:string; offline:boolean; recovered?:boolean; calculated?:boolean; comparisons?:Awaited<ReturnType<typeof supportSlotCases>>;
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
export type StarterPreview=(code:StarterCode,mode:FlurryMode)=>
  {error:string}|{skills:string;gems:number;notes:string[];apply:()=>void};

export function GlavierConsult({report,initialPlan,starterPreview,bookPreferences,profile,style,activeNames,inspect,ranking,constraints,candidates,apply,undo}:{
  report:ReportControl;
  initialPlan?:Plan; starterPreview:StarterPreview;
  bookPreferences:Record<string,number|null>;
  profile:CharacterProfile; style:"절정"|"절제"|null; activeNames:Set<string>;
  inspect:Inspect; ranking?:Ranked; constraints:string; candidates:(levels:Record<string,number>,scope?:"explicit",question?:string)=>Change[];
  apply:(p:CharacterProfile)=>void; undo?:()=>void;
}) {
  const planText=initialPlan?.changes.map(c=>c.text).join(" / ");
  const [question,setQuestion] = useState(()=>report.draft.question || (planText?"무료 추천안 "+planText+"의 DPS가 오르는 이유와 실전 단점을 알려줘.":""));
  function edit(value:string){
    report.draft.question=value;
    setQuestion(value);
  }
  const [starter,offer]=useState<{title:string;target:"절정"|"절제";preview:ReturnType<StarterPreview>;source:CharacterProfile}>();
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
      question:t.question,answer:t.answer,offline:t.offline,recovered:t.recovered,calculated:t.calculated,current:t.current,
      comparison:t.comparison,waitTopic:t.waitTopic,cpmQuestion:t.cpmQuestion,cpmTopic:t.cpmTopic,
      practiceBuild:t.practiceBuild,practiceTopic:t.practiceTopic,
      sourceKeys:t.sources.map(i=>knowledge[i].url ?? knowledge[i].title),
      recap:describeTurn(t),
    }));
    try {
      if(!records.length&&!memo&&!summary) localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify({records,memo,summary}));
      storageFailed(false);
    } catch {storageFailed(true);}
  },[turns,key,memo,summary,ready]);
  function remember(t:Turn){
    if(turns.length>=historyLimit)setSummary(s=>summarize(s,turns[0]));
    t.answer=secondsOnly(t.answer);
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
  const tooLong=question.trim().length>questionLimit;
  async function ask(shortcut?:string) {
    const prompt=shortcut??question;
    const text=prompt.trim();
    if(!ready || task.current || !text || text.length>questionLimit) return;
    if(secretText(text)) {
      fail("질문에서 API 키를 지워 주세요.");return;
    }
    offer(undefined);
    fail("");
    const controller=new AbortController();
    const signal=controller.signal;
    task.current=controller;
    const host=endpoint();
    const transport=consultTransport(host,signal,status);
    const timer=setTimeout(()=>controller.abort("timeout"),125000);
    const redact=(s:string)=>[profile.name,profile.support?.name].reduce<string>((v,n)=>n && n.length>=2?v.replaceAll(n,"캐릭터"):v,s);
    const {history,earlier}=consultMemory(text,turns.slice(-historyLimit).map(t=>redact(describeTurn(t)).slice(0,4000)),redact(summary).slice(-6500));
    const preferences=redact(memo).slice(0,1200);
    function describeSetup(base:NonNullable<ReturnType<Inspect>>,levels:Record<string,number>){
      const stats=profile.arkPassive.stats ?? [];
      const support=profile.support;
      const setup=[
        "전체 백어택 비율 비교 지원",
        "특성 포인트 "+stats.map(x=>x.name+" "+x.level).join(", "),
        ...Object.entries(levels).map(([name,stage])=>
          "상담 요청 "+name+" 유물 "+stage+"단계 · 미장착 교체안에만 반영, 슬롯 강화 유지. 기존 세팅은 그대로."),
        "미장착 각인서 사용자 설정 "+(Object.entries({...bookPreferences,...levels}).filter(([name])=>!profile.engravingDetails.some(e=>e.name===name))
          .map(([name,level])=>name+(level==null?" 미보유":" 유물 "+level+"단계")).join(", ")||"없음")+" · 미지정 유물 4단계는 가정이며 보유 미확인",
        "각인 "+profile.engravingDetails.map(x=>x.name+" "+(x.apiGrade??x.grade)+(x.apiLevel??x.level)+" 슬롯+"+x.enhanceLevel).join(", "),
        "코어 "+profile.arkGrid.cores.map(x=>x.name+" "+x.grade+" "+x.point+"P").join(", "),
        "아드 중첩 "+(profile.partTwo?.adrenalineStacks??6)+" 예둔 페널티 확률 "+(profile.partTwo?.keenChance??10)+"%",
        support ? "연결 "+support.job+" "+Object.entries(support.enabled).filter(([,on])=>on).map(([key])=>
          key+" "+(support.uptime?.[key as keyof typeof support.enabled]??100)+"%").join(", ") : "서포터 미연결",
        ...profile.skills.filter(s=>activeNames.has(s.name)).map(s=>s.name+" Lv."+s.level+" "+s.tripods.map(t=>t.name).join(" / ")),
        ...controlPresetContext(text,style,base.grid),
        ...(base.context??[]),
      ];
      return setup.flatMap(s=>redact(s.trim()).match(/[\s\S]{1,350}/gu)??[]);
    }
    let analysis:Analysis|undefined;
    let scenarios:{scenarios:Scenario[]}|undefined;
    let catalogue:Change[]=[];
    let planningFailure:unknown;
    try {
      // An explicit comparison has two independent destinations. A single
      // planner edit cannot encode that split. Keep the question for the explanation.
      const split=statOptions(text);
      const transferScope=/신속/.test(text) && /치명(?!타)/.test(text) ? "explicit" : undefined;
      const explicitPreset=requestedPreset(prompt,style);
      if(!split && shortcut===undefined && !(explicitPreset && isControlPreset(explicitPreset.code)) && host && style){
        status("질문과 앞선 대화를 읽고 필요한 계산을 확인하고 있어요…");
        const seed=inspect(profile);
        if(seed?.dps){
          catalogue=candidates({},transferScope,text).slice(0,512);
          const request=fitConsultation({
            planning:true,question:redact(text),history,style,grid:seed.grid??"미정",
            current:metrics(seed),setup:describeSetup(seed,{}),options:[],
            catalog:catalogue.map(c=>c.text),
            context:{preferences,earlier,configured:null,raidAssumption:"",timing:[],
              practice:report.data?.build===report.build?reportLines(report.data).map(redact):[],candidates:[]},
          });
          if(!validConsultation(request))throw Error("질문과 세팅 정보를 확인할 수 없어 전송을 중단했어요.");
          try {
            const result=await transport.request(request);
            signal.throwIfAborted();
            if(isAnalysisResult(result))analysis=groundedRates(result.analysis,text,latest?.cpmTopic);
            else if(validScenarios(result,catalogue.length))scenarios=result;
            else throw Error("invalid");
          } catch(e){
            signal.throwIfAborted();
            planningFailure=e;
          }
        }
      }
      const consumables=split ? undefined : foodRequest(text,analysis);
      const local=!analysis && !scenarios;
      const action=analysis?.action;
      // The server's numbered preset actions currently describe 절정 builds only.
      const pinnacleAction=(!text.includes("절제") && style!=="절제") || /연격|창식|절정|적기/.test(text);
      const preset=pinnacleAction && analysis?.preset ? {
        code:analysis.preset.slice(0,3) as StarterCode,
        mode:(analysis.preset.split("-")[1]??"auto") as FlurryMode,
      }:local?explicitPreset:undefined;
      if(!split && preset && !consumables){
        const {code,mode}=preset;
        offer({title:presetNames[code]+(mode==="auto"?"":" · "+flurryLabels[mode]),target:isControlPreset(code)?"절제":"절정",
          preview:starterPreview(code,mode),source:profile});
        edit("");
        return;
      }
      const last=followup(prompt,latest?.comparison);
      const wait=!split && (local || action==="wait") && report.checkTurn && style==="절정"
        ? waitRequest(prompt,latest?.waitTopic) : undefined;
      const parsedQuery=!split && (local || action==="cpm") && style==="절정" && report.sampleSettingCpm
        ? settingCpmQuestion(prompt,latest?.cpmTopic??latest?.cpmQuestion??latest?.question) : undefined;
      const priorRaid=wait?.raid ?? parsedQuery?.topic.raid ?? raidSpeedPolicy(prompt,last?.raid);
      const raid={support:analysis?.support??priorRaid.support,meal:analysis?.meal??priorRaid.meal};
      const bookInput=bookLevels(text,last);
      if(analysis?.toBook && analysis.level!=null)bookInput[analysis.toBook]??=analysis.level;
      const resolved=analysis && style==="절정" && report.sampleSettingCpm
        ? plannedCpm(analysis,raid,{...parsedQuery?.topic.levels,...bookInput}) : undefined;
      const ambiguousOffline=local && parsedQuery && chainSpeedConcern(text) &&
        parsedQuery.before==null && parsedQuery.after==null && !parsedQuery.problem && !parsedQuery.invalid;
      const query=ambiguousOffline ? undefined : parsedQuery?.invalid || parsedQuery?.problem ? parsedQuery : resolved??parsedQuery;
      const evaluate:Inspect=(p,crit)=>inspect(p,crit,p!==profile && profile.support && !p.support ? {...raid,support:false} : raid);
      const comparisonBase=split || consumables || (query && !wait)?cpmProfile(profile,raid):profile;
      const base=evaluate(comparisonBase);
      if(!style || !base?.dps) { fail("먼저 스킬과 사이클을 설정해 현재 DPS를 확인하세요.");return; }
      status("현재 세팅과 변경안을 계산하고 있어요…");
      // For specialist reports, retain the exact local table even when the
      // interpretation is unavailable. The model cannot change those values.
      const finishReport=async (turn:Turn)=>{
        if((analysis || split) && host && !signal.aborted){
          try {
            const request=fitConsultation({
              question:redact(text),history,style,grid:base.grid??"미정",...(analysis?{analysis}:{}),
              current:turn.current,setup:describeSetup(base,bookInput),options:turn.cards.map((c,i)=>({...c.stats,id:"c"+i,change:c.label})),
              context:{preferences,earlier,configured:null,raidAssumption:base.raidNote??"",
                timing:[],candidates:[],practice:[split?statReportMarker:"아래에 계산 결과 원문이 이어짐",
                  ...redact(turn.answer).match(/[\s\S]{1,950}/gu)??[]]},
            });
            if(validConsultation(request)){
              status("계산 결과를 바탕으로 실전 판단을 정리하고 있어요…");
              const reply=await transport.request(request);
              if(validReply(reply,request)){
                turn.answer=split ? turn.answer+"\n\n"+reply.answer : reply.answer+"\n\n"+turn.answer;
                turn.sources=[...new Set([...reply.sources,...turn.sources])];
                turn.offline=false;
                turn.recovered=transport.retried;
                turn.calculated=false;
              }
            }
          } catch {
            // The independent calculation survives an unavailable explanation.
            turn.calculated=true;
          }
        }
        if(task.current!==controller)return;
        remember(turn);
        if(analysis || planningFailure || (split && host))trackUsage(turn.calculated || turn.offline?"chat_fallback":turn.recovered?"chat_recovered":"chat");
      };
      if(split) {
        const result=await compareStatOptions(split,text,comparisonBase,base,inspect,raid,report.sampleSettingCpm,signal);
        if(signal.aborted)return;
        const cards=result.choices.map(({reading,change,profile:changed})=>({
          label:change.text,stats:metrics(reading),previewOnly:comparisonBase!==profile,
          plan:{profile:changed,changes:[change],dps:reading.dps},
        }));
        const turn={question:text,answer:result.answer,sources:[],current:metrics(base),
          source:profile,constraints,cards,offline:false,calculated:true};
        if(result.complete)await finishReport(turn);
        else remember(turn);
        return;
      }
      if(consumables) {
        const result=await foodComparison({request:consumables,question:text,analysis,profile:comparisonBase,base,
          changes:candidates(bookInput,transferScope),inspect,raid,sample:report.sampleSettingCpm,signal});
        if(signal.aborted)return;
        const turn={question:text,answer:"error" in result?result.error:result.answer,sources:[],current:metrics(base),
          source:profile,constraints,cards:[],offline:false,calculated:true};
        if("error" in result)remember(turn);
        else await finishReport(turn);
        return;
      }
      if(report.checkTurn && wait && base.grid==="222") {
        const turn=await report.checkTurn(wait,signal,statedCpm(text));
        if(signal.aborted)return;
        await finishReport({question:text,answer:[base.raidNote,turn??"적룡포·적룡필살과 연가심공이 모두 활성화되어야 비교할 수 있어요."].filter(Boolean).join("\n\n"),
          waitTopic:turn ? {raid:wait.raid,cooldown:wait.cooldown} : undefined,
          sources:turn?knowledge.flatMap((e,i)=>e.url===guideWaitUrl?[i]:[]):[],current:metrics(base),source:profile,constraints,cards:[],offline:false,calculated:true});
        return;
      }
      const timing=(local || action==="timing") && directTiming(text,base.motion);
      if(timing) {
        await finishReport({question:text,answer:timing,sources:knowledge.flatMap((e,i)=>((e.url===motionSource || e.url===frameSource) && !timing.includes("단독 시전 시간은") ||
            e.url===lumeSource && timing.includes("루메루스") || e.url===spinSource && timing.includes("회선창"))?[i]:[]),
          current:metrics(base),source:profile,constraints,cards:[],offline:true});
        return;
      }
      const practice = (local || action==="practice") && base.exposure && practiceRequest(text,latest?.practiceBuild===report.build?latest.practiceTopic??"":"",
        profile.skills.map(s=>s.name),report.build);
      if(practice){
        const rates=reportCooldowns(report.data,cooldownKey(report.build));
        const rateNote=Object.keys(rates).length ? report.build+" 전분 쿨 활용률 반영 · "+Object.keys(rates).length+"개 스킬" : "";
        const answer=practiceAnswer(base,practice,report.build,report.data);
        await finishReport({question:text,practiceBuild:report.build,practiceTopic:practice.back?(practice.skill??"")+"백어택":undefined,answer:[base.raidNote,rateNote,answer].filter(Boolean).join("\n\n"),
          sources:[],current:metrics(base),source:profile,constraints,cards:[],offline:false,calculated:true});
        return;
      }
      const grid=style==="절제"?"절제":base.grid??"미정";
      const prior=last?.grid===grid?last:undefined;
      const levels=query?.topic.levels ?? {
        ...(prior?.level!=null?{[prior.book]:prior.level}:{}),...bookInput,
      };
      const hasLevels=Object.keys(levels).length>0;
      const available=scenarios?catalogue:candidates(levels,transferScope,text);
      const requestedRate=statedCpm(text)??analysis?.before??undefined;
      // Explicit target changes are local counterfactuals. Never send a
      // same-CPM option as though it had been evaluated at the requested rate.
      if(query && grid==="222" && report.sampleSettingCpm){
        status("기존 세팅과 변경안을 적룡포 CPM별로 비교하고 있어요…");
        const result=await compareSettingCpm(query,comparisonBase,available,bookPreferences,report.sampleSettingCpm,signal);
        signal.throwIfAborted();
        const current=metrics(base);
        if(result.dps!=null)current.dps=Math.round(result.dps);
        await finishReport({question:text,cpmTopic:result.topic,answer:[result.answer,base.raidNote].filter(Boolean).join("\n\n"),
          sources:[],current,source:profile,constraints,cards:[],offline:false,calculated:true});
        return;
      }
      const comparing=local || action==="compare";
      const exactChange=action==="compare" && analysis?.fromBook && analysis.toBook &&
        (analysis.slot!=null || analysis.points!=null) ? plannedChange(analysis,raid,levels):undefined;
      const fixedSlot=exactChange??(comparing?fixedSlotQuestion(text,profile.engravingDetails.map(e=>e.name)):undefined);
      const books=comparing && !fixedSlot?fixedBookComparison(text,profile,available):undefined;
      const chain=grid==="222";
      const intent=analysis?.mass??massIntent(text);
      const excludeMass=chain && intent==="exclude";
      const speedConcern=chain && (action==="tradeoff" || (local && chainSpeedConcern(text)));
      const build=books||fixedSlot?undefined:action==="recommend" || speedConcern
        ? currentBuild(style,grid) : local?adviceBuild(style,base.grid,text):undefined;
      const includeBenchmark=(!books && !build) || !!report.data || /쿨|전분|실전|cpm|사이클|손익|분기|분당|몇\s*회/i.test(text);
      const benchmark = includeBenchmark && style==="절정" && base.grid==="222" && report.checkDragonCpm && (action==="benchmark" || (local && wantsCpmCheck(text,!!report.data)))
        ? await report.checkDragonCpm(raid,signal,requestedRate) : undefined;
      signal.throwIfAborted();
      const recorded = reportCooldowns(report.data,cooldownKey(report.build));
      const note = Object.keys(recorded).length ? report.build+" 전분 쿨 활용률 우선 · "+
        Object.entries(recorded).map(([name,v])=>name+" "+v+"%").join(" · ") : "";
      const withBenchmark = (answer:string) => [answer,base.raidNote,note,benchmark?.answer].filter(Boolean).join("\n\n");
      if (benchmark && (action==="benchmark" || onlyCpmQuestion(text))) {
        await finishReport({question:text,answer:withBenchmark(""),sources:[],current:metrics(base),source:profile,
          constraints,cards:[],offline:false,calculated:true});
        return;
      }
      const changes=scenarios ? catalogue : fixedSlot || (!comparing && !build && action!=="slots" && action!=="tradeoff")
        ? [] : consultChanges(books?.changes??available,profile,build,text,grid,analysis);
      const cache=new WeakMap<CharacterProfile,ReturnType<Inspect>>();
      const inspected=(p:CharacterProfile)=>{
        if(!cache.has(p))cache.set(p,evaluate(p));
        return cache.get(p) ?? null;
      };
      const score=(p:CharacterProfile)=>{
        return inspected(p)?.dps ?? 0;
      };
      const confirmed=fixedSlot && checkedSlotComparison(fixedSlot,profile,available,bookPreferences,grid,raid,score);
      if(fixedSlot && !confirmed){
        const unavailable=fixedSlot.slotLevel==null
          ? "현재 세팅에서 요청한 각인 교체와 특성 이동을 동시에 적용할 수 없어요."
          : "현재 세팅에서 요청한 슬롯 +"+fixedSlot.slotLevel+" 조건으로 변경할 수 없어요. 교체할 각인과 슬롯 강화를 확인해 주세요.";
        await finishReport({question:text,answer:fixedSlot.problem??unavailable,
          sources:[],current:metrics(base),source:profile,constraints,cards:[],offline:false,calculated:true});
        return;
      }
      const scope=confirmed?null:action==="slots"?
        (analysis?.fromStat && analysis.toStat ? [analysis.fromStat,analysis.toStat] : allocationScope(text)??[])
        :local?allocationScope(text,profile.engravingDetails.map(e=>e.name)):null;
      const focusPlan=!hasLevels && initialPlan && planText && text.includes(planText)?initialPlan:undefined;
      const direct=focusPlan?[{...focusPlan,dps:score(focusPlan.profile)}]:comparing?requestedPlans(profile,changes,text,score):[];
      const pair=direct.length===1 && direct[0].changes.length===2 &&
        direct[0].changes.some(c=>c.group==="특성") && direct[0].changes.some(c=>c.group==="각인" && !c.book);
      const needsSimulation=!!scenarios || (local && /직접\s*계산|시너지|[0-6]\s*중첩/.test(text));
      if((action==="slots" || !report.data) && !focusPlan && !needsSimulation && (pair || (scope && !direct.length))){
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
        next.answer=withBenchmark(next.answer);
        await finishReport(next);
        return;
      }
      const ranked=(local && !hasLevels && !books && !base.raidNote && !note && !build && changes.length===available.length
        ? ranking : undefined) ?? await rankFreeChanges(profile,base.dps,scenarios?[]:changes,score,signal);
      signal.throwIfAborted();
      const move=analysis?.fromStat && analysis.toStat ?
        {from:analysis.fromStat,to:analysis.toStat,points:analysis.points??undefined}:undefined;
      const topic=action==="compare" && analysis?.fromBook && analysis.toBook
        ? {from:analysis.fromBook,book:analysis.toBook,transfer:move,grid,raid,level:analysis.level??undefined}
        : prior;
      const opportunity=confirmed ?? (!comparing || speedConcern || books || focusPlan || needsSimulation ||
        (direct.length && direct[0].changes.length>1) ? undefined :
        compareOpportunity(text,profile,grid,raid,ranked.singles,base.dps,levels,topic,move));
      const withoutMass=(p:Plan)=>!p.profile.engravingDetails.some(e=>e.name==="질량 증가");
      const alternatives=(plans:Plan[])=>speedConcern || excludeMass ? plans.filter(withoutMass) : plans;
      const shortlist=!opportunity && build && !direct.length && !focusPlan ?
        await buildShortlist(build,profile,base,alternatives(ranked.plans),alternatives(ranked.singles),inspected,signal):undefined;
      // Keep the requested loss as well as gains. A rebuttal need not specify
      // a source slot and should never turn into a command to change equipment.
      const names=namedBooks(text);
      const swaps=!books && !shortlist && !focusPlan && !opportunity && !needsSimulation &&
        names.length>=2 && names.length<=3 && !/슬롯|트포|코어|보석|중첩|동시|같이/.test(text)
        ? ranked.singles.filter(({changes:[c]})=>c.book && names.includes(c.from) && names.includes(c.to))
        : [];
      const concernedPlans:Plan[]=[];
      if(speedConcern && !excludeMass && !focusPlan){
        const previous=intent==="compare" && latest?.source===profile && latest.constraints===constraints && !hasLevels &&
          !analysis?.fromBook && analysis?.slot==null &&
          latest.cards.find(c=>!c.previewOnly && c.plan?.changes.some(step=>step.book==="질량 증가"))?.plan;
        if(previous)concernedPlans.push({...previous,dps:score(previous.profile)});
        for(const plan of ranked.singles) {
          const c=plan.changes[0];
          if(!c.book || (ambiguousOffline && !names.includes(c.from)) ||
             (analysis?.fromBook && c.from!==analysis.fromBook) ||
             (analysis?.toBook && c.book!==analysis.toBook) ||
             (analysis?.slot!=null && (c.slot==null || profile.engravingDetails[c.slot]?.enhanceLevel!==analysis.slot)))continue;
          if(intent==="compare" && (c.book==="질량 증가" || c.from==="질량 증가") ||
             intent!=="compare" && analysis?.toBook===c.book)concernedPlans.push(plan);
          if(concernedPlans.length===3)break;
        }
        if(move){
          const stat=ranked.singles.find(({changes:[c]})=>c.group==="특성" &&
            c.from===move.from && c.to===move.to && c.points===(move.points??1));
          if(stat)concernedPlans.unshift(stat);
        }
      }
      if(chain && shortlist && (analysis?.includeSlots || (local && /배치|슬롯/.test(text)) || excludeMass)){
        for(const key of ["best","speed","book"] as const){
          const plan=shortlist[key];
          if(plan)shortlist[key]=await optimizeBookSlots(plan,score,signal);
        }
      }
      const ordered=shortlist ? (chain
        ? [shortlist.speed,shortlist.book,shortlist.best]
        : [shortlist.best,shortlist.speed,shortlist.book]) : [];
      const priority=books?ranked.singles:shortlist?[...concernedPlans,...ordered.filter((p):p is Plan=>!!p)]:swaps;
      const pool=new Map<string,Card>();
      const options=opportunity?opportunity.choices.map(x=>x.plan):books||speedConcern||excludeMass?priority:[...direct,...priority,...relevantOptions([...ranked.plans,...ranked.singles],text)];
      for(const plan of options){
        if(excludeMass && plan.profile.engravingDetails.some(e=>e.name==="질량 증가"))continue;
        const label=plan.changes.map(c=>c.text).join(" / ");
        if(pool.has(label)) continue;
        const x=inspected(plan.profile);
        if(x && Math.round(x.dps)===Math.round(plan.dps)){
          const tags=[];
          const role=opportunity?.choices.find(x=>x.plan===plan)?.kind;
          if(role)tags.push(role);
          if(concernedPlans.includes(plan))tags.push("공속 손실 조건 비교");
          if(plan===shortlist?.best || (shortlist?.best && plan.profile===shortlist.best.profile))
            tags.push(chain?"계산기 목표 CPM 기준 딜 비교":"탐색 중 최고 DPS");
          if(plan===shortlist?.speed) tags.push(build==="333"?"이속 목표 충족":"공이속 목표 충족");
          if(plan===shortlist?.book) tags.push(plan.changes.length>1?"각인 교체와 슬롯 재배치":"같은 슬롯 각인 교체");
          pool.set(label,{plan,label,stats:metrics(x),impact:skillImpact(base,x),kind:tags.join(" · ")||undefined});
        }
        if(pool.size>=160) break;
      }
      const list=[...pool.values()];
      const swapCards=list.filter(c=>swaps.some(p=>p.changes[0].text===c.label));
      const original=chain?report.sampleSettingCpm?.(profile,raid):undefined;
      const stated=chain?requestedRate:undefined;
      const cpmNoteFor=async (plan:Plan,attackSpeed:number)=>{
        if(!original || !plan.changes.length || !plan.changes.every(c=>c.group==="특성" || c.group==="각인"))return;
        if(!effectiveAttackSpeedChanged(base.attackSpeed,attackSpeed))return;
        const run=report.sampleSettingCpm?.(plan.profile,raid);
        if(!run)return;
        // A scenario with changed support/crit/back assumptions must not borrow the normal comparison.
        const same=run.simulate(run.target);
        if(!same || Math.round(same.dps)!==Math.round(plan.dps))return;
        return settingCpmNote(original,run,signal,stated);
      };
      if(original){
        for(const card of list.slice(0,speedConcern?6:3)){
          if(card.plan && (card.kind || swapCards.includes(card) || books || direct.includes(card.plan) || speedConcern))
            card.cpmNote=await cpmNoteFor(card.plan,card.stats.attackSpeed);
        }
      }
      const cpmContext=(cards:Card[])=>original && cards.some(c=>c.cpmNote)
        ? ["적룡포 실전 비교 기준 · "+describeBasis(settingBasis(original,stated))] : [];
      const measured=practiceComparison(base,report.build,report.data);
      const candidateNotes=[
        ...cpmContext(list),
        ...(speedConcern?["공속과 실전 CPM 하락 우려다. 고정 CPM 수치는 조건부 비교다. 실제 하락량을 단정하거나 무조건 교체를 권하지 않는다."+
          (!concernedPlans.length?" 요청한 변경 자체의 유효한 비교안은 없다. 다른 후보를 요청안의 결과로 말하지 않는다.":"")]:[]),
        ...(books?[books.note]:[]),
        ...(opportunity ? [...opportunity.notes,...list.map((card,i)=>"c"+i+" "+card.kind)] : []),
        ...(shortlist ? [
          "세팅 진단 · "+build+" · "+(shortlist.best?"상승 후보 있음":"탐색 범위에서 현재 유지가 최고")+
            (build==="222"||build==="333" ? " · 현재 특화 16P와 속도 목표 "+(shortlist.hasSpeed?"충족":"미충족"):""),
          ...list.slice(0,3).flatMap((card,i)=>card.kind?["후보 진단 c"+i+" "+card.kind+" · 변경 후 "+
            (card.plan?.profile.arkPassive.stats??[]).map(x=>x.name+" "+x.level+"P").join(" ")+
            (chain?" · 최종 배치 "+(card.plan?.profile.engravingDetails??[]).map(e=>e.name+" +"+e.enhanceLevel).join(" / "):"")]:[]),
        ]:[]),
        ...(focusPlan && list[0]?.label===planText ? ["사용자가 선택한 무료 추천은 c0이다. 이 안을 우선 설명하고 picks에 포함한다."] : []),
        ...list.slice(0,6).flatMap((c,i)=>{
          const motion=motionDelta(base.attackSpeed,c.stats.attackSpeed);
          return [c.impact && "c"+i+" 스킬 DPS 증감 상위 2개 "+c.impact,
            c.cpmNote && "c"+i+" 적룡포 "+c.cpmNote,
            motion && "c"+i+" 공속만 비교 · "+motion].filter((v):v is string=>!!v);
        }),
      ];
      const practiceData=[
        ...(measured?.compared.length ? [
          "전분 백어택만 대입한 별도 비교 · 현재 대비 "+(measured.delta/base.dps*100).toFixed(2)+"% · "+measured.compared.length+"개 스킬. current와 options에는 미반영.",
          ...measured.compared.slice(0,3).map(r=>r.name+" 백어택 설정 "+r.from+"% → 전분 "+r.to+"% · 전체 DPS 영향 "+(r.delta/base.dps*100).toFixed(2)+"%"),
        ]:[]),
        ...(benchmark?[benchmark.context,...(benchmark.budget?[benchmark.budget]:[])]:[]),
        ...(/백|청룡진|실전|손실|놓치|전분|사이클|옆|운용|딜각|빗나/.test(text)?practiceHints(base):[]),
        ...(report.current!=null?[(original?.manual?"직접 설정한 계산기 목표 ":"계산기 이론 목표 ")+report.current+" CPM · 횟수 처리 후 적룡포 "+(report.effective==null?"계산 불가":report.effective+" CPM")+" · current와 options의 공통 조건이며 실전 기록이 아님"]:[]),
        ...(note?[note]:[]),
        ...(report.data?.build===report.build?reportLines(report.data):[]),
      ];
      let req:Consultation=fitConsultation({
        question:redact(text),history,
        context:{
          configured:base.configured?{attackSpeed:rounded(base.configured.attackSpeed),moveSpeed:rounded(base.configured.moveSpeed)}:null,
          raidAssumption:base.raidNote??"",
          timing:base.motion?[motionContext(base.motion),...consultFrames(text,base.motion,base.attackSpeed)].map(redact):[],
          practice:practiceData.map(redact),candidates:candidateNotes.map(redact),
          preferences,earlier,
        },
        ...(analysis ? {analysis} : scenarios || (!opportunity && !concernedPlans.length && !excludeMass)
          ? {catalog:changes.slice(0,512).map(c=>c.text)}:{}),
        style,grid:base.grid===null?"미정":base.grid??profile.arkGrid.shorthand??"미정",
        setup:describeSetup(base,levels),current:metrics(base),
        options:list.map((c,i)=>({...c.stats,id:"c"+i,change:c.label})),
      });
      if(!validConsultation(req)) throw Error("세팅 정보 형식을 확인할 수 없어 전송을 중단했어요.");
      const notes=material(req);
      const toolCards:Card[]=[];
      let next:Turn;

      try{
        status("창술사 자료와 계산 결과를 바탕으로 답변을 작성하고 있어요…");
        if(!host) throw Error("disabled");
        if(planningFailure)throw planningFailure;
        let result:unknown=scenarios??await transport.request(req);
        if(req.catalog && validScenarios(result,req.catalog.length)){
          status("GPT가 요청한 "+result.scenarios.length+"가지 조건을 사이클 계산기로 비교하고 있어요…");
          const reports:string[]=[];
          for(const [i,scenario] of result.scenarios.entries()){
            signal.throwIfAborted();
            const candidate=simulationCandidate(profile,changes,scenario);
            const data=candidate && inspect(candidate.profile,candidate.crit,scenario.support==="off"?{...raid,support:false}:raid,candidate.back);
            if(!candidate || !data || !Number.isFinite(data.dps) || data.dps<=0){
              reports.push("계산 불가 "+(i+1)+" · "+scenario.indices.map(n=>changes[n].text).join(" / ")+" · 충돌 또는 조건 미충족");
              continue;
            }
            const {changes:steps,profile:changed,label,previewOnly}=candidate;
            if(toolCards.some(c=>c.label===label))continue;
            const impact=skillImpact(base,data);
            const motion=motionDelta(base.attackSpeed,data.attackSpeed);
            const plan={profile:changed,changes:steps,dps:data.dps};
            const cpmNote=previewOnly ? undefined : await cpmNoteFor(plan,data.attackSpeed);
            reports.push("계산 도구 결과 c"+toolCards.length+" · "+label+(impact?" · 주요 스킬 DPS 증감 "+impact:"")+
              (motion?" · 공속만 비교 · "+motion:"")+(cpmNote?" · 적룡포 "+cpmNote:""));
            toolCards.push({label,stats:metrics(data),previewOnly,impact,cpmNote,kind:"직접 계산 "+(toolCards.length+1),plan});
          }
          list.splice(0,list.length,...toolCards);
          req=simulatedRequest(req,list.map((c,i)=>({...c.stats,id:"c"+i,change:c.label})),[...cpmContext(list),...reports].map(redact));
          if(!validConsultation(req))throw Error("input");
          status("실제 계산 결과를 바탕으로 GPT가 차이를 설명하고 있어요…");
          result=await transport.request(req);
        }
        if(!validReply(result,req)) throw Error("invalid");
        next={question:text,recovered:transport.retried,answer:result.answer,sources:result.sources,current:req.current,source:profile,
          constraints,cards:[...new Set([...result.picks.map(id=>list[Number(id.slice(1))]),...toolCards,...(opportunity ? list : toolCards.length ? [] : swapCards)])],offline:false};
      }catch(e){
        if(signal.aborted && signal.reason!=="timeout") return;
        const reason=signal.aborted?"timeout":e instanceof Error?e.message:"";
        const detail=reason==="output_limit"?"GPT 답변이 출력 한도에서 잘렸어요. 질문을 한 가지씩 나눠 보세요.":
          reason==="incomplete"?"GPT가 답변을 끝까지 생성하지 못했어요.":
          reason==="answer_size"?"상담 본문이 15,000자를 넘었어요.":
          reason==="metrics"?"상담에 나온 수치가 계산 결과와 일치하는지 확인할 수 없어요.":
          reason==="reference"?"상담에서 선택한 변경안이나 출처를 확인할 수 없어요.":
          reason==="input"?"세팅 정보를 전송할 수 없어요.":
          reason==="invalid"?"상담 답변 형식을 확인할 수 없어요.":
          reason==="timeout"?"상담 응답 시간이 초과됐어요.":
          reason==="network"||reason==="provider"?"상담 서버에 연결하지 못했어요.":
          reason==="quota"?"상담 서비스의 이용 한도가 소진됐어요.":
          reason==="limit"?"상담 요청 한도에 도달했어요. 잠시 후 다시 시도해 주세요.":
          reason==="context_length"?"이전 대화와 질문이 입력 한도를 넘었어요.":
          reason==="refusal"?"GPT가 이 질문에 답변하지 못했어요.":
          reason==="auth"||reason==="rejected"?"상담 서버가 요청을 처리하지 못했어요.":
          reason==="disabled"&&host?"GPT 상담을 현재 이용할 수 없어요.":
          reason==="disabled"?(notes.some(x=>x.hits)?"관련 자료를 찾았어요.":"해당 키워드의 자료가 없어요. 다른 스킬명이나 코어명으로 검색하세요."):"GPT 답변을 받지 못했습니다.";
        const local=notes.filter(x=>x.hits>0).slice(0,3);
        const localPlans=toolCards.length ? [] : books || opportunity || concernedPlans.length ? list.slice(0,3) :
          swapCards.length ? swapCards : shortlist ? list.filter(c=>c.kind) :
          list.filter(c=>c.plan && direct.includes(c.plan)).slice(0,3);
        const rankedTools=(toolCards.length?[...toolCards]:[...localPlans]).sort((a,b)=>b.stats.dps-a.stats.dps);
        const best=rankedTools.find(c=>!c.previewOnly && c.stats.dps>base.dps);
        const speed=rankedTools.find(c=>!c.previewOnly && c!==best && c.kind?.includes("목표 충족"));
        const fast=chain && localPlans.find(c=>c.kind?.includes("공이속 목표 충족"));
        const fallback=fast && !toolCards.length
          ? ["**연격 공이속 목표를 맞추는 안**\n"+fast.label,
             "현재 대비 "+difference(fast.stats.dps,base.dps)+" · 적룡포 횟수를 유지할 수 있는지도 함께 보세요.",
             best && best!==fast?"같은 CPM에서 딜을 우선하면 "+best.label+"도 비교할 수 있어요.":"",
             detail].filter(Boolean).join("\n\n")
          : shortlist && !toolCards.length && localPlans.length
          ? [best?"**계산상 가장 높은 변경안**\n"+best.label:"**현재 세팅 유지**\n확인한 변경안 중 지금보다 DPS가 높은 안은 없어요.",
            speed?"속도를 우선하면 "+speed.label+"도 비교해 보세요.":"",
            "현재 설정에서 계산한 결과예요. "+detail].filter(Boolean).join("\n\n")
          : "";
        const comparison=opportunity && localPlans.length ? [
          "**요청한 조건 비교**",
          ...localPlans.map(c=>{
            const pct=(c.stats.dps/req.current.dps-1)*100;
            return "- "+c.label+" · "+dps(c.stats.dps)+" ("+formatConsultGain(pct)+")";
          }),
          best ? "각 안을 따로 비교하면 **"+best.label+"**의 DPS가 가장 높아요." :
            "비교한 변경안 중 현재 DPS보다 높은 안은 없어 지금 세팅을 유지하는 편이 좋아요.",
          detail,
        ].join("\n") : "";
        const report=rankedTools.length
          ? "**직접 계산 결과**\n"+rankedTools.map(c=>"- "+c.label+" · "+dps(c.stats.dps)).join("\n")+
            (swaps.length && !toolCards.length && rankedTools.some(c=>effectiveAttackSpeedChanged(req.current.attackSpeed,c.stats.attackSpeed)) ? "\n모션 변화는 별도 환산했어요. 실전 이득은 변경 후에도 사용 횟수와 적중률을 유지할 수 있는지에 달려요." : "")+
            (rankedTools.length===2?"\n두 조건의 DPS 차이는 "+dps(rankedTools[0].stats.dps-rankedTools[1].stats.dps)+"입니다.":"")+"\n"+detail
          : "";
        const warning=speedConcern
          ? ["**연격은 공속과 적룡포 사용 횟수를 먼저 보세요.**",
            "동작이 길어지면 사이클이 밀릴 수 있어요. 공속만으로 실제 CPM 하락 폭을 확정할 수는 없어요.",
            localPlans.some(c=>c.cpmNote)?"변경 후 같은 레이드에서 아래 첫 추월 CPM을 유지할 수 있을 때만 고려하세요.":"변경 전후 적룡포 사용 횟수를 같은 레이드에서 비교하세요.",detail].join("\n\n") : "";
        next={question:text,answer:warning||comparison||fallback||report||[detail,...local.map(n=>n.entry.kind+" · "+n.entry.note)].join("\n\n"),
          sources:local.map(n=>n.index),current:req.current,source:profile,constraints,
          cards:toolCards.length?toolCards:localPlans,offline:true};
      }
      if(task.current===controller){
        const fixed=books?.changes.length===1 ? books.changes[0] : undefined;
        next.comparison=opportunity?.topic ?? (fixed?.book
          ? {grid,book:fixed.book,from:fixed.from,level:levels[fixed.book],raid}
          : undefined);
        next.answer=withBenchmark(next.answer);
        remember(next);
        if(host){
          const hasFallback=next.cards.length>0 || next.sources.length>0 || !!benchmark;
          trackUsage(next.offline ? (hasFallback?"chat_fallback":"chat_failed")
            : (next.recovered?"chat_recovered":"chat"));
        }
      }
    }catch(e){
      if(signal.reason==="timeout")fail("상담 응답 시간이 초과됐어요.");
      else if(!signal.aborted) fail(e instanceof Error?e.message:"계산을 완료하지 못했어요.");
    }finally{
      clearTimeout(timer);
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
        <p>이 브라우저에 최근 상담 {historyLimit}회와 이전 대화 발췌·적용 이력 20건을 저장해요. 새 대화는 기록을 지우고 선호 조건을 남겨요.</p>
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
              <strong>{turn.calculated?"세팅 계산 결과":turn.offline?"계산기 참고 자료":turn.recovered?"GPT 상담 · 자동 복구":"GPT 상담"} · 당시 DPS {dps(turn.current.dps)}</strong>
              <ConsultAnswer turn={turn} />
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
              {turn.cards.map(({label,stats,plan,kind,impact,previewOnly,cpmNote},n)=>{
                const delta=(stats.dps/turn.current.dps-1)*100;
                const motion=motionDelta(turn.current.attackSpeed,stats.attackSpeed);
                const active=latest===turn && turn.source===profile && turn.constraints===constraints;
                return (
                  <div className="consult-card" key={JSON.stringify([kind,label])}>
                    <strong>{kind??(n+1)+"안"} · {label}</strong>
                    <span>{dps(stats.dps)} ({formatConsultGain(delta)})</span>
                    <span>공속 {stats.attackSpeed}% · 이속 {stats.moveSpeed}% · 치적 {stats.crit}%</span>
                    {cpmNote && <small>적룡포 · {cpmNote}</small>}
                    {motion && (
                      <small>공속만 비교 · {motion} · 환산값은 DPS·CPM에 미반영</small>
                    )}
                    {impact && <small>주요 스킬 DPS 증감 · {impact}</small>}
                    {active && plan && !previewOnly && <button type="button" disabled={!!busy} onClick={()=>{
                      const checked=inspect(plan.profile,undefined,turn.comparison?.raid??raidSpeedPolicy(turn.question));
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
        <button type="button" disabled={!!busy} onClick={()=>void ask(setupCheckQuestion)}>
          세팅 점검
        </button>
        <button type="button" disabled={!!busy} onClick={()=>void ask(practiceQuestion)}>
          실전 손실 진단
        </button>
        {report.checkTurn && (
          <button type="button" disabled={!!busy} onClick={()=>void ask(waitQuestion)}>
            적필 대기 vs 즉시 적룡포
          </button>
        )}
        {report.checkDragonCpm && (
          <button type="button" disabled={!!busy} onClick={()=>void ask(cpmQuestion)}>
            연격 손익분기 CPM
          </button>
        )}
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
              <span>{style && style!==starter.target ? style+" → "+starter.target+" · " : ""}장비 유지 · 보유 보석 {starter.preview.gems}개 배치</span>
              <span>{starter.preview.skills}</span>
              {starter.preview.notes.map(note=><small key={note}>{note}</small>)}
              <button type="button" onClick={starter.preview.apply}>{starter.title} 적용</button>
            </>
          )}
          <button type="button" onClick={()=>offer(undefined)}>취소</button>
        </div>
      )}
      <textarea
        id="consult-question"
        aria-label="창술사 상담 질문"
        aria-invalid={tooLong}
        aria-describedby={tooLong ? "consult-question-limit" : undefined}
        value={question}
        disabled={!!busy}
        placeholder="예) 기량 2P를 신속으로 옮기면 딜이 얼마나 떨어져?"
        rows={3}
        onChange={e=>edit(e.target.value)}
      />
      {tooLong && (
        <p role="alert" id="consult-question-limit">
          질문은 {questionLimit.toLocaleString("ko-KR")}자까지 보낼 수 있어요. 입력한 글은 그대로 두었어요.
          {" "}{(question.trim().length-questionLimit).toLocaleString("ko-KR")}자만 줄여 주세요.
        </p>
      )}
      <div className="consult-send">
        {endpoint() && <small>기록은 최대 {historyLimit}회 보관해요. 상담에는 최근 5회와 관련 요약·선호 조건·세팅을 보내요. 질문 분석과 답변은 오류 시 각각 한 번 재시도해요. API 키나 개인정보를 입력하지 마세요.</small>}
        {busy ? <button type="button" onClick={cancel}>중단</button> :
          <button type="button" disabled={!question.trim() || tooLong} onClick={()=>void ask()}>{endpoint() ? "상담 보내기" : "자료 검색"}</button>}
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

function answerCell(header:string, cell:string) {
  const delta=consultCellDelta(header,cell);
  if(!delta)return emphasis(cell);
  return (
    <>
      <span data-tone={delta.tone}>{emphasis(delta.text)}</span>
      {delta.suffix}
    </>
  );
}

function AnswerTable({headers,rows,turn}:{headers:string[];rows:string[][];turn:Turn}) {
  const deltas=consultDeltas(headers,rows,{
    current:turn.current.dps,options:turn.cards.map(c=>c.stats.dps),
  });
  return (
    <div className="consult-table-wrap" role="region" aria-label={headers.join(" · ")} tabIndex={0}>
      <table className="consult-table">
        <thead>
          <tr>
            {headers.map((cell,i)=>(
              <th scope="col" key={i}>{emphasis(cell)}</th>
            ))}
            {deltas && <th scope="col" className="consult-delta-col">{deltas.header}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label,...values],i)=>{
            const change=deltas?.cells[i];
            return (
              <tr key={i}>
                <th scope="row">{emphasis(label)}</th>
                {values.map((cell,j)=>(
                  <td key={j} data-tone={j===values.length-1 ? change?.tone : undefined}>
                    {answerCell(headers[j+1],cell)}
                    {change && j===values.length-1 && (
                      <span className="consult-delta-inline" aria-label={deltas?.header}>
                        {change.text}
                      </span>
                    )}
                  </td>
                ))}
                {deltas && (
                  <td className="consult-delta-col" data-tone={change?.tone}>
                    {change?.text}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ConsultAnswer({turn}:{turn:Turn}) {
  const lines=secondsOnly(turn.answer).trim().split(/\r?\n/);
  let compared=false;
  const nodes=[];
  for(let i=0;i<lines.length;i++) {
    const line=lines[i].trim();
    if(!line) continue;
    const table=consultTableAt(lines,i);
    if(table){
      nodes.push(<AnswerTable key={i} headers={table.headers} rows={table.rows} turn={turn} />);
      compared ||= table.headers.length>=3;
      i=table.end-1;
      continue;
    }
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
      while(i<lines.length && marker.test(lines[i].trim()) && (i===start || !consultTableAt(lines,i))) {
        items.push(<li key={i}>{emphasis(lines[i].trim().replace(marker,""))}</li>);
        i++;
      }
      nodes.push(<List key={start}>{items}</List>);
      i--;
    } else {
      nodes.push(<p key={i}>{emphasis(line)}</p>);
    }
  }
  if(!compared && turn.cards.length===1){
    const a=turn.current,b=turn.cards[0].stats;
    const rows=[["DPS",dps(a.dps),dps(b.dps)]];
    const both=a.attackSpeed===a.moveSpeed && b.attackSpeed===b.moveSpeed;
    if(a.attackSpeed!==b.attackSpeed)rows.push([both?"공이속":"공속",a.attackSpeed+"%",b.attackSpeed+"%"]);
    if(!both && a.moveSpeed!==b.moveSpeed)rows.push(["이속",a.moveSpeed+"%",b.moveSpeed+"%"]);
    if(a.crit!==b.crit)rows.push(["치적",a.crit+"%",b.crit+"%"]);
    if(a.seconds!==b.seconds)rows.push(["사이클 시간",a.seconds+"초",b.seconds+"초"]);
    if(rows.length>1)nodes.push(
      <section className="consult-metrics" key="calculated">
        <h3>{turn.cards[0].label}</h3>
        <AnswerTable headers={["항목","현재","변경 후"]} rows={rows} turn={turn} />
      </section>
    );
  }
  return (
    <div className="consult-answer">
      {nodes}
    </div>
  );
}
