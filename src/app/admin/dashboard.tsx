"use client";
import {legacyOrigin,siteName,siteUrl} from "../../lib/site";

import {useEffect,useRef,useState} from "react";
import {phases,comboKinds,buildKinds,type BuildRow,type Phase} from "../../lib/build-usage";
import {consultSummary,type HealthRow} from "../../lib/consult-health";
import {monthlyCost,type CostDay} from "../../lib/consult-cost";
import {koreanDay} from "../../lib/usage";
import {Activity} from "./activity";
import type {Breakdown} from "../../lib/usage-breakdown";
import type {SearchRecord} from "../../lib/lostark-api/diagnostics";

type Row={day:string;visitors:number;returningUsers:number;searches:number;chats:number;chatUsers:number;
  seconds:number;p222:number;p333:number;p113:number;p122:number};
type Report={now:number;rows:Row[];activity?:Breakdown[];searchErrors?:SearchRecord[];consult?:HealthRow[];costs?:CostDay[];budget:{used:number;limit:number}|null};
const rate=(n:number,d:number)=>d?(100*n/d).toFixed(1)+"%":"—";
const fmt=(n:number)=>n.toLocaleString("ko-KR");
const dayMs=86400000;
const endpoint="https://lochanglab-setting-advisor.sev1004.workers.dev/internal/usage?dashboard=1";

const storageKey="lochanglab:admin-device";
type Device={token:string;code?:string;expires?:number};
function deviceAction(action:"pair"|"logout",token?:string){
  return fetch(endpoint.split("?")[0]+"?action="+action,{
    method:"POST",headers:token?{Authorization:"Bearer "+token}:{},
    cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"
  });
}

export default function Dashboard(){
  const [mobile,enableMobile]=useState(false);
  const [device,setDevice]=useState<Device|null>(null);
  useEffect(()=>{
    if(![new URL(siteUrl).origin,legacyOrigin].includes(location.origin))return;
    enableMobile(true);
    try{
      const saved=JSON.parse(localStorage.getItem(storageKey)??"null");
      if(saved?.token?.startsWith("mobile.")){
        setDevice(saved);
        void load(saved.token);
      }
    }catch{enableMobile(false);}
  },[]);
  async function pair(){
    setBusy(true);
    setError("");
    try{
      const res=await deviceAction("pair");
      if(!res.ok)throw Error();
      const data:Device=await res.json();
      localStorage.setItem(storageKey,JSON.stringify(data));
      setDevice(data);
    }catch{setError("인증번호를 만들 수 없어요. 브라우저 저장 설정과 연결을 확인해 주세요.");}
    finally{setBusy(false);}
  }
  async function logout(){
    setBusy(true);
    try{
      if(key.current.startsWith("mobile.")){
        const res=await deviceAction("logout",key.current);
        if(!res.ok)throw Error();
        localStorage.removeItem(storageKey);
        setDevice(null);
      }
      key.current="";
      setReport(null);
      setError("");
    }catch{setError("기기 연결 해제에 실패했어요. 다시 시도해 주세요.");}
    finally{setBusy(false);}
  }
  const key=useRef("");
  const [report,setReport]=useState<Report|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [weekly,setWeekly]=useState(false);
  const [selected,select]=useState("");
  async function load(token:string){
    setBusy(true);
    setError("");
    try{
      const res=await fetch(endpoint,{headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
      if(res.status===425){
        setError("아직 승인 대기 중이에요. 승인 후 다시 확인해 주세요.");
        return;
      }
      if(res.status===403){
        key.current="";
        setReport(null);
        if(token.startsWith("mobile.")){
          setDevice(null);
          localStorage.removeItem(storageKey);
          setError("기기 인증이 만료됐어요. 새 번호를 발급받으세요.");
          return;
        }
        setError("관리자 인증키를 확인해 주세요.");
        return;
      }
      if(!res.ok)throw Error();
      const body=await res.json() as Report;
      if(token.startsWith("mobile.")){
        localStorage.setItem(storageKey,JSON.stringify({token}));
        setDevice({token});
      }
      key.current=token;
      setReport(body);
      select(date=>date && date!==koreanDay(report?.now??body.now) &&
        [...body.rows,...(body.consult??[]),...(body.costs??[])].some(r=>r.day===date) ? date : koreanDay(body.now));
    }catch{setError("통계를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");}
    finally{setBusy(false);}
  }
  if(!report)return (
    <main className="usage-admin login">
      <form method="post" onSubmit={e=>{
        e.preventDefault();
        const form=e.currentTarget;
        const token=form.querySelector("input")!.value.trim();
        form.reset();
        void load(token);
      }}>
        <small>{siteName}</small>
        <h1>운영 통계</h1>
        {mobile && (
          <section className="pair-device">
            <h2>이 기기로 간편 로그인</h2>
            {device?.code ? (
              <>
                <strong>{device.code}</strong>
                <small>이 번호를 계산봇 대화에 보내세요. 본인이 발급한 번호만 승인하세요.</small>
                <p>{new Date(device.expires!).toLocaleTimeString("ko-KR")}까지 유효</p>
                <button type="button" disabled={busy} onClick={()=>void load(device.token)}>승인 확인</button>
              </>
            ) : device ? (
              <button type="button" disabled={busy} onClick={()=>void load(device.token)}>다시 연결</button>
            ) : (
              <>
                <small>승인 후 30일 동안 로그인 상태를 유지해요. 개인 기기에서만 사용하세요.</small>
                <button type="button" disabled={busy} onClick={()=>void pair()}>인증번호 받기</button>
              </>
            )}
          </section>
        )}
        <label htmlFor="admin-token">관리자 인증키</label>
        <input type="password" id="admin-token" autoComplete="current-password" required />
        <button disabled={busy}>{busy?"확인 중…":"통계 열기"}</button>
        <p role="alert">{error}</p>
      </form>
    </main>
  );
  const {rows,now,budget}=report;
  const today=koreanDay(now);
  const dates=[...new Set([today,...rows.map(r=>r.day),...(report.consult??[]).map(r=>r.day),...(report.costs??[]).map(r=>r.day)])].sort().reverse();
  const current=rows.find(r=>r.day===selected);
  const visitors=current?.visitors??0;
  const bars=Array.from({length:weekly?4:7},(_,i)=>{
    const end=now-((weekly?3:6)-i)*(weekly?7:1)*dayMs;
    const start=koreanDay(end-(weekly?6:0)*dayMs);
    const values=rows.filter(r=>r.day>=start && r.day<=koreanDay(end));
    return {label:start.slice(5)+(weekly?" ~ "+koreanDay(end).slice(5):""),value:values.length?values.reduce((a,r)=>a+r.visitors,0):null};
  });
  const peak=Math.max(1,...bars.map(b=>b.value??0));
  return (
    <main className="usage-admin">
      <header>
        <div>
          <small>{siteName}</small>
          <h1>운영 통계</h1>
        </div>
        <div>
          <button disabled={busy} onClick={()=>void load(key.current)}>{busy?"갱신 중":"새로고침"}</button>
          <button disabled={busy} onClick={()=>void logout()}>로그아웃</button>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      <header>
        <select aria-label="집계 날짜" value={selected} onChange={e=>select(e.target.value)}>
          {dates.map(d=><option key={d} value={d}>{d===today?"오늘 · ":""}{d}</option>)}
        </select>
        <small>{new Date(now).toLocaleTimeString("ko-KR",{timeZone:"Asia/Seoul"})} 갱신 · 한국 시간</small>
      </header>
      {!current && <p>이 날짜에는 아직 집계된 방문 기록이 없어요.</p>}
      <div className="usage-metrics">
        {[
          ["순방문",fmt(visitors)+"명","브라우저 기준"],
          ["재방문율",rate(current?.returningUsers??0,visitors),(current?.returningUsers??0)+"명 재방문"],
          ["캐릭터 검색",fmt(current?.searches??0)+"회","조회 성공 기준"],
          ["평균 표시 시간",visitors?fmt(Math.round(current!.seconds/visitors))+"초":"—","순방문자당"],
          ["GPT 상담 이용률",rate(current?.chatUsers??0,visitors),(current?.chatUsers??0)+"명 · "+(current?.chats??0)+"건 응답"],
          ["현재 AI 잔여 한도",budget?fmt(Math.max(0,budget.limit-budget.used))+"회":"—",budget?fmt(budget.limit)+"회 중 · 오전 9시 초기화":"확인 불가"]
        ].map(([label,value,hint])=>(
          <section key={label}>
            {label}
            <strong>{value}</strong>
            <small>{hint}</small>
          </section>
        ))}
      </div>
      <Activity rows={rows} activity={report.activity??[]} consult={report.consult??[]}
        searchErrors={report.searchErrors??[]} selected={selected} today={today} />
      <ConsultHealth rows={report.consult?.filter(row=>row.day===selected)} />
      <ConsultCosts days={report.costs??[]} selected={selected} today={today} />
      <div className="usage-charts">
        <section>
          <header>
            <h2>방문 추이</h2>
            <div>
              <button aria-pressed={!weekly} onClick={()=>setWeekly(false)}>일별</button>
              <button aria-pressed={weekly} onClick={()=>setWeekly(true)}>주별</button>
            </div>
          </header>
          {bars.map(b=>(
            <div className="usage-bar" key={b.label}>
              <span>{b.label}</span>
              <meter min={0} max={peak} value={b.value??0} aria-label={b.label}/>
              <b>{b.value==null?"—":fmt(b.value)}</b>
            </div>
          ))}
          <small>{weekly?"오늘부터 7일씩 묶은 일별 순방문 합계":"오늘까지 7일간 순방문"} · — 집계 없음</small>
        </section>
      </div>
      <BuildStats key={selected+now} date={selected} token={key.current} />
    </main>
  );
}

function ConsultCosts({days,selected,today}:{days:CostDay[];selected:string;today:string}){
  const row=days.find(d=>d.day===selected);
  const month=monthlyCost(days,today);
  const usd=(nano:number)=>"$"+(nano/1e9).toFixed(nano<1e7?6:4);
  return (
    <section className="consult-health consult-cost" data-ui-width-group="상담 토큰 및 비용">
      <header data-ui-width-row="">
        <h2>상담 토큰과 비용</h2>
        <small>한국 시간 · Luna 표준 요금 기준 추산</small>
      </header>
      {!row && <small data-ui-width-row="">선택한 날짜에는 토큰 집계 기록이 없어요.</small>}
      <div className="consult-health-grid" data-ui-width-row="">
        {row && [
          ["입력 토큰",fmt(row.input),"캐시 포함 · "+fmt(row.cached)+" 캐시 적중"],
          ["출력 토큰",fmt(row.output),"추론 토큰 포함"],
          ["질문 수",fmt(row.questions)+"건","API 호출 "+fmt(row.requests)+"회"],
          ["선택일 비용",usd(row.costNano),"재시도 포함"],
          ["질문당 평균",row.questions && !row.missing ? usd(row.costNano/row.questions) : "—","분석과 답변 합산"],
          ["재시도 비용",usd(row.retryNano),fmt(row.retries)+"회"],
        ].map(([label,value,note])=>(
          <div key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
            <small>{note}</small>
          </div>
        ))}
        <div>
          <small>이번 달 누적</small>
          <strong>{month.start?usd(month.total):"—"}</strong>
          <small>{month.start?month.start+"부터":"집계 전"}</small>
        </div>
        <div>
          <small>이번 달 말 예상</small>
          <strong>{month.projection===null?"집계 중":usd(month.projection)}</strong>
          <small>첫 집계일과 오늘을 뺀 일평균 기준</small>
        </div>
      </div>
      <small data-ui-width-row="">
        {row?.missing ? "선택일 "+fmt(row.missing)+"회는 사용량을 받지 못해 합계에서 빠졌어요. " : ""}
        사용량이 확인된 호출만 합산해요. 실제 청구액과 다를 수 있어요.
      </small>
    </section>
  );
}

function ConsultHealth({rows}:{rows?:HealthRow[]}){
  const {errors,failed,attempts,answered,recovered,fallback,missing,reported}=consultSummary(rows??[]);
  const simulations=rows?.find(r=>r.event==="simulation")?.n??0;
  return (
    <section className="consult-health" data-ui-width-group="상담 응답 통계">
      <header data-ui-width-row="">
        <h2>상담 응답</h2>
        <small>한국 시간 · 선택 날짜</small>
      </header>
      {!rows?.length ? (
        <small data-ui-width-row="">{rows?"이 날짜에는 상담 응답 기록이 없어요.":"아직 응답 결과를 집계하지 않는 서버예요."}</small>
      ):(
        <>
          <div className="consult-health-grid" data-ui-width-row="">
            {[
              ["GPT 답변",answered],
              ["그중 자동 복구",recovered],
              ["계산·자료로 대체",fallback],
              ["답변 없음",missing],
            ].map(([label,n])=>(
              <div key={label}>
                <small>{label}</small>
                <strong>{reported?fmt(Number(n))+"건":"—"}</strong>
              </div>
            ))}
          </div>
          <small data-ui-width-row="">
            {reported?"브라우저가 보고한 상담 "+fmt(reported)+"건 기준입니다.":"브라우저에서 수신한 결과가 없어요."} 직접 계산만 한 질문과 취소는 제외해요.
          </small>
          <div className="consult-attempts" data-ui-width-row="">
            <b>{attempts?"서버 요청 "+fmt(attempts)+"회 중 실패 "+fmt(failed)+"회":"서버 요청 집계 없음"}</b>
            {attempts>0 && <small>최종 답변 {fmt(attempts-failed-simulations)}회 · 추가 계산 요청 {fmt(simulations)}회</small>}
            {errors.length>0 && (
              <ul>
                {errors.map(({label,n})=>(
                  <li key={label}>{label} <b>{fmt(n)}회</b></li>
                ))}
              </ul>
            )}
            <small>서버는 재시도와 추가 계산 요청도 각각 집계해요. 한 번 실패한 뒤 복구된 상담도 실패 횟수에 포함돼요.</small>
          </div>
        </>
      )}
    </section>
  );
}

function BuildStats({date,token}:{date:string;token:string}){
  const [rows,setRows]=useState<BuildRow[]>();
  const [error,fail]=useState(false);
  const [phase,setPhase]=useState<Phase>("검색");
  const [grid,setGrid]=useState("");
  const [kind,setKind]=useState("아크그리드");
  useEffect(()=>{
    const controller=new AbortController();
    fetch(endpoint.split("?")[0]+"?builds="+encodeURIComponent(date),{
      signal:controller.signal,headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error"
    }).then(async r=>{
      if(!r.ok)throw Error();
      const data=await r.json();
      if(!Array.isArray(data))throw Error();
      setRows(data.filter(row=>row.phase));
    }).catch(()=>{if(!controller.signal.aborted)fail(true);});
    return ()=>controller.abort();
  },[date,token]);
  const filtered=(rows??[]).filter(r=>r.phase===phase);
  const all=filtered.filter(r=>r.kind==="전체");
  const groups=new Map<string,{n:number;total:number}>();
  const overall=kind==="아크그리드";
  const include=(r:BuildRow)=>overall||!grid||r.grid===grid;
  const complete=comboKinds.includes(kind)||kind==="난무 구성";
  const count=(complete?filtered.filter(r=>r.kind===kind):all).filter(include).reduce((v,r)=>v+r.n,0);
  for(const r of filtered.filter(r=>include(r)&&r.kind===(overall?"전체":kind))){
    const label=overall?r.grid:r.label;
    const v=groups.get(label)??{n:0,total:0};
    groups.set(label,{n:v.n+r.n,total:v.total+r.total});
  }
  return (
    <section className="build-stats">
      <h2>창술사 세팅 분포 · {count} 캐릭터</h2>
      <header>
        <select aria-label="세팅 시점" value={phase} onChange={e=>{setPhase(e.target.value as Phase);setGrid("");if(kind==="코어 전환")setKind("아크그리드");}}>
          {phases.map(v=><option key={v}>{v}</option>)}
        </select>
        <select aria-label="세팅 항목" value={kind} onChange={e=>setKind(e.target.value)}>
          {["아크그리드",...buildKinds].filter(k=>k!=="코어 전환"||phase!=="검색").map(v=><option key={v}>{v}</option>)}
        </select>
        {!overall && <select aria-label="코어 조합" value={grid} onChange={e=>setGrid(e.target.value)}>
          <option value="">전체 조합</option>
          {all.map(r=><option key={r.grid}>{r.grid}</option>)}
        </select>}
      </header>
      {kind==="코어 전환" && <p>직접 검색한 원본과 이 화면에서 {phase}한 조합을 비교합니다. 같은 날 원본을 확인한 경우만 집계합니다.</p>}
      {kind==="슬롯 조합" && <p>+7 슬롯 두 개에 채용한 각인 조합입니다.</p>}
      {kind==="난무 구성" && <p>절정 222의 스킬 레벨로 분류한 구성입니다. 철량추가 있으면 반월섬·맹룡열파·선풍참혼·회선창 순으로 짝을 판정합니다.</p>}
      <small>한국 시간 하루에 캐릭터별로 각 시점의 마지막 구성만 집계합니다. {complete?"비율은 해당 구성을 확인한 캐릭터 기준입니다.":"여러 항목을 함께 채용할 수 있습니다."}</small>
      {!count && <p>{error?"세팅 통계를 불러오지 못했습니다.":rows?"해당 기록이 없습니다.":"집계 중…"}</p>}
      {[...groups].sort((a,b)=>b[1].n-a[1].n).map(([label,v])=>(
        <div className="usage-bar" key={label}>
          <span>{label}</span>
          <meter min={0} max={count||1} value={v.n} aria-label={label}/>
          <b>{v.n}명 · {rate(v.n,count)}
            {!overall && ![...comboKinds,"트포","슬롯 +7","난무 구성"].includes(kind) && <small> 평균 {(v.total/v.n).toFixed(2)}{kind==="각인"?" 슬롯":kind==="코어"||kind==="특성"?"P":"레벨"}</small>}
          </b>
        </div>
      ))}
    </section>
  );
}
