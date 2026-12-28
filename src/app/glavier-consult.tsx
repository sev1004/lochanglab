import { useEffect, useRef, useState } from "react";
import type { CharacterProfile } from "../domain/character/character-mapper";
import { rankFreeChanges, requestedPlans, type Change, type Plan } from "../domain/combat/free-optimizer";
import { allocationNames, allocationScope, compareAllocations } from "../domain/combat/consult-allocation";
import { knowledge } from "../data/glavier-knowledge";
import { material, validConsultation, validReply, type Consultation, type Metrics } from "../lib/glavier-consult";
import { endpoint, type Inspect } from "./setting-advisor";
import "./glavier-consult.css";

type Ranked = Awaited<ReturnType<typeof rankFreeChanges>>;
type Card = { plan:Plan; stats:Metrics; label:string; kind?:string };
type Turn = {
  question:string; answer:string; sources:number[]; cards:Card[]; current:Metrics;
  source:CharacterProfile; constraints:string; offline:boolean; calculated?:boolean; ranking?:{label:string;dps:number}[];
};
const examples = ["기량을 신속으로 1~3P 옮기면 딜과 공이속이 얼마나 바뀌어?", "아드와 예둔 중 내 세팅에 맞는 건?", "내 사이클에서 주의할 점은?"];
const dps = (n:number) => (n/1e8).toFixed(3)+"억";
const rounded = (n:number) => +n.toFixed(3);
function metrics(x:NonNullable<ReturnType<Inspect>>):Metrics {
  return {dps:Math.round(x.dps), crit:rounded(x.crit), critDamage:rounded(x.critDamage),
    attackSpeed:rounded(x.attackSpeed),moveSpeed:rounded(x.moveSpeed),seconds:rounded(x.seconds)};
}
function description(turn:Turn) {
  return [turn.question,turn.answer.slice(0,760),...turn.cards.map((c,i)=>
    (i+1)+"안 "+c.label+" DPS "+c.stats.dps+" 공속 "+c.stats.attackSpeed+" 이속 "+c.stats.moveSpeed)].join("\n").slice(0,1800);
}

export function GlavierConsult({profile,style,activeNames,inspect,ranking,constraints,candidates,apply,undo}:{
  profile:CharacterProfile; style:"절정"|"절제"|null; activeNames:Set<string>;
  inspect:Inspect; ranking?:Ranked; constraints:string; candidates:()=>Change[];
  apply:(p:CharacterProfile)=>void; undo?:()=>void;
}) {
  const [question,edit] = useState("");
  const [turns,update] = useState<Turn[]>([]);
  const [busy,status] = useState("");
  const [error,fail] = useState("");
  const task = useRef<AbortController|null>(null);
  const bottom=useRef<HTMLDivElement>(null);
  const latest=turns.at(-1);
  useEffect(()=>{
    status(""); fail("");
    return ()=>{ task.current?.abort(); task.current=null; };
  },[profile,constraints]);
  useEffect(()=>{if(latest?.calculated) bottom.current?.previousElementSibling?.scrollIntoView({block:"start"});
    else if(latest) bottom.current?.scrollIntoView({block:"nearest"});},[latest]);
  function cancel() {task.current?.abort();task.current=null;status("");}
  async function ask(prompt=question) {
    if(task.current || !prompt.trim()) return;
    const base=inspect(profile);
    if(!style || !base?.dps) { fail("먼저 스킬과 사이클을 설정해 현재 DPS를 확인하세요.");return; }
    const text=prompt.trim();
    if(/sk-[\w-]{12,}|eyJ[\w-]{15,}\.|Bearer\s+\S{10,}/i.test(text)) {
      fail("질문에서 API 키를 지워 주세요.");return;
    }
    const controller=new AbortController();
    const signal=controller.signal;
    task.current=controller;
    status("현재 세팅과 변경안을 계산하고 있어요…");fail("");
    try {
      const changes=candidates();
      const cache=new WeakMap<CharacterProfile,ReturnType<Inspect>>();
      const score=(p:CharacterProfile)=>{
        const x=inspect(p);cache.set(p,x);return x?.dps ?? 0;
      };
      const scope=allocationScope(text);
      const direct=requestedPlans(profile,changes,text,score);
      const pair=direct.length===1 && direct[0].changes.length===2 &&
        direct[0].changes.some(c=>c.group==="특성") && direct[0].changes.some(c=>c.group==="각인" && !c.book);
      if(pair || (scope && !direct.length)){
        status("장착 각인의 슬롯 배치와 특성별 사이클 DPS를 계산하고 있어요…");
        const {best,checked,fixed,ranking:slots}=await compareAllocations(profile,changes,scope??[],score,signal,pair?direct[0].changes:undefined);
        signal.throwIfAborted();
        const cards:Card[]=best.flatMap((plan,i)=>{
          if(!plan) return [];
          const stats=metrics(cache.get(plan.profile)!);
          const label=plan.changes.map(c=>c.group==="특성"
            ? [c.from,c.to].map(k=>k+" "+profile.arkPassive.stats?.find(x=>x.name===k)?.level+"→"+plan.profile.arkPassive.stats?.find(x=>x.name===k)?.level+"P").join(" · ")
            : c.text).join(" / ");
          return [{plan,stats,label,kind:allocationNames[i]}];
        });
        const winner=cards.reduce<Card|undefined>((prev,c)=>!prev||c.stats.dps>prev.stats.dps?c:prev,undefined);
        const current=metrics(base);
        const note=winner && winner.stats.dps>current.dps
          ? "가장 높은 DPS는 ‘"+winner.kind+"’이에요. 현재보다 "+((winner.stats.dps/current.dps-1)*100).toFixed(2)+"% 상승합니다."
          : checked ? "현재 배치보다 높은 DPS가 나오는 안이 없어요." : "현재 조건에서 바꿀 수 있는 배치가 없어요.";
        const summary=[
          note,
          !pair && slots[0]?.label.includes("(현재)") ? "현재 특성에서는 "+slots[0].label+" 배치가 가장 높아요." : "",
          pair ? "요청한 변경을 개별로 적용한 뒤 두 변경을 함께 적용해 다시 계산했어요." :
            (scope?.length ? scope.join("·")+" 간 포인트 이동과 " : "")+"장착 각인 슬롯 재배치를 비교했어요. 현재 포함 총 "+(checked+1)+"가지예요.",
          "현재 공속 "+current.attackSpeed+"% · 이속 "+current.moveSpeed+"%",
          profile.engravingDetails.some(e=>e.name==="아드레날린") && base.supportGain
            ? "서폿 공증 +"+Math.round(base.supportGain).toLocaleString("ko-KR")+"은 아드 공증 계산 후 더해요. 이 가정에서는 아드 슬롯 효율이 낮아져요." : "",
          fixed ? "등급·효과를 확인할 수 없는 각인 "+fixed+"개는 고정했어요." : "",
          (pair || scope?.length) && !best[2] ? "조건을 만족하는 동시 변경안이 없어요." : "",
        ].filter(Boolean).join("\n");
        const next:Turn={question:text,answer:summary,sources:[],current,source:profile,constraints,
          cards,offline:false,calculated:true,ranking:slots};
        update(prev=>[...prev.slice(-5),next]);edit("");
        return;
      }
      const ranked=ranking ?? await rankFreeChanges(profile,base.dps,changes,score,signal);
      signal.throwIfAborted();
      const pool=new Map<string,Card>();
      for(const plan of [...direct,...ranked.plans,...ranked.singles]){
        const label=plan.changes.map(c=>c.text).join(" / ");
        if(pool.has(label)) continue;
        const x=cache.get(plan.profile) ?? inspect(plan.profile);
        if(x && Math.round(x.dps)===Math.round(plan.dps)) pool.set(label,{plan,label,stats:metrics(x)});
        if(pool.size>=160) break;
      }
      const list=[...pool.values()];
      const stats=profile.arkPassive.stats ?? [];
      const support=profile.support;
      const setup=[
        "특성 포인트 "+stats.map(x=>x.name+" "+x.level).join(", "),
        "각인 "+profile.engravingDetails.map(x=>x.name+" "+(x.apiGrade??x.grade)+(x.apiLevel??x.level)+" 슬롯+"+x.enhanceLevel).join(", "),
        "코어 "+profile.arkGrid.cores.map(x=>x.name+" "+x.grade+" "+x.point+"P").join(", "),
        "아드 중첩 "+(profile.partTwo?.adrenalineStacks??6)+" 예둔 페널티 확률 "+(profile.partTwo?.keenChance??10)+"%",
        support ? "연결 "+support.job+" "+Object.entries(support.enabled).filter(([,on])=>on).map(([key])=>
          key+" "+(support.uptime?.[key as keyof typeof support.enabled]??100)+"%").join(", ") : "서포터 미연결",
        ...profile.skills.filter(s=>activeNames.has(s.name)).map(s=>s.name+" Lv."+s.level+" "+s.tripods.map(t=>t.name).join(" / ")),
        ...(base.context??[]),
      ].slice(0,50).map(s=>s.slice(0,350));
      const redact=(s:string)=>[profile.name,support?.name].reduce<string>((v,n)=>n && n.length>=2?v.replaceAll(n,"캐릭터"):v,s);
      const req:Consultation={
        question:redact(text),history:turns.slice(-6).map(t=>redact(description(t))),
        style,grid:profile.arkGrid.shorthand??"미정",setup,current:metrics(base),
        options:list.map((c,i)=>({...c.stats,id:"c"+i,change:c.label})),
      };
      if(!validConsultation(req)) throw Error("세팅 정보 형식을 확인할 수 없어 전송을 중단했어요.");
      const notes=material(req);
      let body=JSON.stringify(req);
      while(new Blob([body]).size>65536 && req.options.length>3){
        req.options.length=Math.max(3,req.options.length-10);
        body=JSON.stringify(req);
      }
      if(new Blob([body]).size>65536) throw Error("상담 내용이 너무 깁니다. 새 대화로 다시 시도하세요.");
      let next:Turn;
      const timer=setTimeout(()=>controller.abort("timeout"),40000);
      try{
        status("창술사 자료와 계산 결과를 바탕으로 답변을 작성하고 있어요…");
        const host=endpoint();
        if(!host) throw Error("disabled");
        const response=await fetch(host+"/v1/glavier-consult",{
          method:"POST",headers:{"Content-Type":"application/json"},body,signal,credentials:"omit",redirect:"error",
        });
        const result=await response.json();
        if(!response.ok) throw Error(result.error);
        if(!validReply(result,req)) throw Error("invalid");
        next={question:text,answer:result.answer.replaceAll("**",""),sources:result.sources,current:req.current,source:profile,
          constraints,cards:result.picks.map(id=>list[Number(id.slice(1))]),offline:false};
      }catch(e){
        if(signal.aborted && signal.reason!=="timeout") return;
        const reason=e instanceof Error?e.message:"";
        const detail=reason==="quota"?"GPT 사용 한도를 확인하세요.":reason==="limit"?"잠시 후 다시 질문해 주세요.":
          reason==="disabled"?(notes.some(x=>x.hits)?"관련 자료를 찾았어요.":"해당 키워드의 자료가 없어요. 다른 스킬명이나 코어명으로 검색하세요."):"GPT 답변을 받지 못했습니다.";
        const local=notes.filter(x=>x.hits>0).slice(0,3);
        next={question:text,answer:[detail,...local.map(n=>n.entry.kind+" · "+n.entry.note)].join("\n\n"),
          sources:local.map(n=>n.index),current:req.current,source:profile,constraints,
          cards:list.slice(0,Math.min(3,direct.length)),offline:true};
      }finally{clearTimeout(timer);}
      if(task.current===controller){
        update(prev=>[...prev.slice(-5),next]);edit("");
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
        <h2>창술사 상담</h2>
        {turns.length>0 && <button type="button" onClick={()=>{cancel();update([]);edit("");fail("");}}>새 대화</button>}
      </header>
      <p>{endpoint() ? "GPT가 현재 계산값과 창술사 자료를 참고해 설명해요. 변경안은 직접 선택할 때만 적용됩니다." : "현재 계산기 자료 검색 모드입니다. 스킬이나 프리셋 이름으로 찾아보세요."}</p>
      {turns.length>0 && (
        <div className="consult-log" aria-live="polite">
          {turns.map((turn,i)=>(
            <article key={i}>
              <p className="consult-user">{turn.question}</p>
              <strong>{turn.calculated?"세팅 계산 결과":turn.offline?"계산기 참고 자료":"GPT 상담"} · 당시 DPS {dps(turn.current.dps)}</strong>
              <p className="consult-answer">{turn.answer}</p>
              {!!turn.ranking?.length && (
                <details>
                  <summary>현재 특성 기준 슬롯 배치 {turn.ranking.length}개 비교</summary>
                  {turn.ranking.map((row,index)=>(
                    <div key={row.label}>{index+1}. {row.label} · {dps(row.dps)} ({((row.dps/turn.current.dps-1)*100).toFixed(3)}%)</div>
                  ))}
                </details>
              )}
              {turn.sources.map(id=>{
                const note=knowledge[id];
                return (
                  <details key={id}>
                    <summary>{note.kind} · {note.title}</summary>
                    <p>{note.note}</p>
                    {note.url && <a target="_blank" rel="noopener noreferrer" href={note.url}>원문 확인 ↗</a>}
                  </details>
                );
              })}
              {turn.cards.map(({label,stats,plan,kind},n)=>{
                const delta=(stats.dps/turn.current.dps-1)*100;
                const active=latest===turn && turn.source===profile && turn.constraints===constraints;
                return (
                  <div className="consult-card" key={kind??label}>
                    <strong>{kind??(n+1)+"안"} · {label}</strong>
                    <span>{dps(stats.dps)} ({delta>0?"+":""}{delta.toFixed(2)}%)</span>
                    <span>공속 {stats.attackSpeed}% · 이속 {stats.moveSpeed}% · 치적 {stats.crit}%</span>
                    {active && <button type="button" disabled={!!busy} onClick={()=>{
                      const checked=inspect(plan.profile);
                      if(!checked || JSON.stringify(metrics(checked))!==JSON.stringify(stats)){
                        fail("조건이 달라졌어요. 다시 질문해 주세요.");return;
                      }
                      apply(plan.profile);
                    }}>{kind??(n+1)+"안"} 적용</button>}
                  </div>
                );
              })}
            </article>
          ))}
          <div ref={bottom} />
        </div>
      )}
      {undo && <button type="button" onClick={undo}>적용 전으로 되돌리기</button>}
      <div className="consult-samples">
        <button type="button" disabled={!!busy} onClick={()=>void ask("기량·신속과 각인 슬롯 동시 비교")}>
          기량·신속 + 각인 슬롯 비교
        </button>
        {examples.map((q,i)=>(
          <button key={q} type="button" disabled={!!busy} onClick={()=>edit(q)}>{["공이속 조정","아드 vs 예둔","사이클 진단"][i]}</button>
        ))}
      </div>
      <textarea id="consult-question" aria-label="창술사 상담 질문" value={question} disabled={!!busy}
        placeholder="예) 기량 2P를 신속으로 옮기면 딜이 얼마나 떨어져?" rows={3} maxLength={600}
        onChange={e=>edit(e.target.value)} />
      <div className="consult-send">
        {endpoint() && <small>슬롯 비교는 기기에서 계산합니다. GPT 질문은 최근 대화 6회·세팅과 계산값을 전송합니다. API 키와 개인정보는 쓰지 마세요. 탭을 떠나면 대화가 초기화됩니다.</small>}
        {busy ? <button type="button" onClick={cancel}>중단</button> :
          <button type="button" disabled={!question.trim()} onClick={()=>void ask()}>{endpoint() ? "상담 보내기" : "자료 검색"}</button>}
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
