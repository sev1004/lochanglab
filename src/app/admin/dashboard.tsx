"use client";

import {useRef,useState} from "react";
import {koreanDay} from "../../lib/usage";

type Row={day:string;visitors:number;returningUsers:number;searches:number;chats:number;chatUsers:number;
  seconds:number;p222:number;p333:number;p113:number;p122:number};
type Report={now:number;rows:Row[];budget:{used:number;limit:number}|null};
const rate=(n:number,d:number)=>d?(100*n/d).toFixed(1)+"%":"—";
const fmt=(n:number)=>n.toLocaleString("ko-KR");
const dayMs=86400000;
const endpoint="https://lochanglab-setting-advisor.sev1004.workers.dev/internal/usage?dashboard=1";

export default function Dashboard(){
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
      if(res.status===403){
        key.current="";
        setReport(null);
        setError("관리자 인증키를 확인해 주세요.");
        return;
      }
      if(!res.ok)throw Error();
      const body=await res.json() as Report;
      key.current=token;
      setReport(body);
      select(koreanDay(body.now));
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
        <small>창술사 DPS 계산기</small>
        <h1>운영 통계</h1>
        <label htmlFor="admin-token">관리자 인증키</label>
        <input type="password" id="admin-token" autoComplete="current-password" required />
        <button disabled={busy}>{busy?"확인 중…":"통계 열기"}</button>
        <p role="alert">{error}</p>
      </form>
    </main>
  );
  const {rows,now,budget}=report;
  const today=koreanDay(now);
  const current=rows.find(r=>r.day===selected);
  const visitors=current?.visitors??0;
  const presets=[current?.p222??0,current?.p333??0,current?.p113??0,current?.p122??0];
  const total=presets.reduce((a,b)=>a+b,0);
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
          <small>창술사 DPS 계산기</small>
          <h1>운영 통계</h1>
        </div>
        <div>
          <button disabled={busy} onClick={()=>void load(key.current)}>{busy?"갱신 중":"새로고침"}</button>
          <button disabled={busy} onClick={()=>{key.current="";setReport(null);setError("");}}>로그아웃</button>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      <header>
        <select aria-label="집계 날짜" value={selected} onChange={e=>select(e.target.value)}>
          {[...new Set([today,...rows.map(r=>r.day)])].map(d=><option key={d} value={d}>{d===today?"오늘 · ":""}{d}</option>)}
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
        <section>
          <h2>프리셋 적용 · {fmt(total)}회</h2>
          {presets.map((n,i)=>(
            <div className="usage-bar" key={i}>
              <span>{["연격 222","창식이 333","적기 113","적기 122"][i]}</span>
              <meter min={0} max={total||1} value={n} aria-label="적용 횟수"/>
              <b>{fmt(n)}회 · {rate(n,total)}</b>
            </div>
          ))}
          <small>선택한 날짜의 실제 적용 횟수 기준</small>
        </section>
      </div>
    </main>
  );
}
