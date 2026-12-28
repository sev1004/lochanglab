import { useEffect, useRef, useState } from "react";
import type { CharacterProfile } from "../domain/character/character-mapper";
import { rankFreeChanges, requestedPlans, type Change, type Plan } from "../domain/combat/free-optimizer";
import { allocationNames, allocationScope, compareAllocations, supportSlotCases } from "../domain/combat/consult-allocation";
import { knowledge } from "../data/glavier-knowledge";
import { relevantOptions, material, validConsultation, validReply, type Consultation, type Metrics } from "../lib/glavier-consult";
import { endpoint, type Inspect } from "./setting-advisor";
import "./glavier-consult.css";

type Ranked = Awaited<ReturnType<typeof rankFreeChanges>>;
type Card = { impact?:string; plan:Plan; stats:Metrics; label:string; kind?:string };
type Turn = {
  question:string; answer:string; sources:number[]; cards:Card[]; current:Metrics;
  source:CharacterProfile; constraints:string; offline:boolean; calculated?:boolean; comparisons?:Awaited<ReturnType<typeof supportSlotCases>>;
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
  return [turn.question,...(turn.comparisons??[]).map(c=>c.label+" "+c.ranking[0].label+" DPS "+Math.round(c.ranking[0].dps)),turn.answer.slice(0,760),...turn.cards.map((c,i)=>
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
  useEffect(()=>{
    if(latest) bottom.current?.previousElementSibling?.scrollIntoView({block:"start"});
  },[latest]);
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
        update(prev=>[...prev.slice(-5),next]);edit("");
        return;
      }
      const ranked=ranking ?? await rankFreeChanges(profile,base.dps,changes,score,signal);
      signal.throwIfAborted();
      const pool=new Map<string,Card>();
      for(const plan of [...direct,...relevantOptions([...ranked.plans,...ranked.singles],text)]){
        const label=plan.changes.map(c=>c.text).join(" / ");
        if(pool.has(label)) continue;
        const x=cache.get(plan.profile) ?? inspect(plan.profile);
        if(x && Math.round(x.dps)===Math.round(plan.dps)) pool.set(label,{plan,label,stats:metrics(x),impact:skillImpact(base,x)});
        if(pool.size>=160) break;
      }
      const list=[...pool.values()];
      const stats=profile.arkPassive.stats ?? [];
      const support=profile.support;
      const setup=[
        ...list.slice(0,6).flatMap((c,i)=>c.impact ? ["c"+i+" 스킬 DPS 증감 상위 2개 "+c.impact] : []),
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
        style,grid:base.grid===null?"미정":base.grid??profile.arkGrid.shorthand??"미정",setup,current:metrics(base),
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
        next={question:text,answer:result.answer,sources:result.sources,current:req.current,source:profile,
          constraints,cards:result.picks.map(id=>list[Number(id.slice(1))]),offline:false};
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
                    <p>{note.note}</p>
                    {note.url && <a target="_blank" rel="noopener noreferrer" href={note.url}>원문 확인 ↗</a>}
                  </details>
                );
              })}
              {turn.cards.map(({label,stats,plan,kind,impact},n)=>{
                const delta=(stats.dps/turn.current.dps-1)*100;
                const active=latest===turn && turn.source===profile && turn.constraints===constraints;
                return (
                  <div className="consult-card" key={kind??label}>
                    <strong>{kind??(n+1)+"안"} · {label}</strong>
                    <span>{dps(stats.dps)} ({delta>0?"+":""}{delta.toFixed(2)}%)</span>
                    <span>공속 {stats.attackSpeed}% · 이속 {stats.moveSpeed}% · 치적 {stats.crit}%</span>
                    {impact && <small>주요 스킬 DPS 증감 · {impact}</small>}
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
        <button type="button" disabled={!!busy} onClick={()=>void ask("각인 슬롯 서폿 공증 비교")}>
          서폿 유무별 슬롯 비교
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
