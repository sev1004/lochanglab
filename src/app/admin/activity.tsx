import { useState } from "react";
import { breakdownSummary, pinnacle, type Breakdown } from "../../lib/usage-breakdown";
import { koreanDay } from "../../lib/usage";
import { consultSummary, type HealthRow } from "../../lib/consult-health";
import { lookupStages, type SearchRecord } from "../../lib/lostark-api/diagnostics";

type Daily = {day:string; searches:number; p222:number; p333:number; p113:number; p122:number};
type Count = {label:string; n:number};
const fmt=(n:number)=>n.toLocaleString("ko-KR");
const sum=(list:Count[])=>list.reduce((n,item)=>n+item.n,0);

function Ranking({title,items}:{title:string;items:Count[]}){
  const total=sum(items);
  return (
    <div className="usage-ranking">
      <h3>{title} <span>{fmt(total)}회</span></h3>
      {!total && <small>집계 기록 없음</small>}
      {items.map(({label,n})=>(
        <div className="usage-bar" key={label}>
          <span>{label}</span>
          <meter min={0} max={total} value={n} aria-label={label}/>
          <b>{fmt(n)}회 <small>{(100*n/total).toFixed(1)}%</small></b>
        </div>
      ))}
    </div>
  );
}

export function Activity({rows,activity,consult,searchErrors,selected,today}:{
  rows:Daily[]; activity:Breakdown[]; consult:HealthRow[]; searchErrors:SearchRecord[]; selected:string; today:string;
}){
  const [period,setPeriod]=useState(1);
  const from=koreanDay(Date.parse(selected+"T00:00:00+09:00")-(period-1)*86400000);
  const cutoff=koreanDay(Date.parse(today+"T00:00:00+09:00")-30*86400000);
  const start=selected<cutoff?selected:from<cutoff?cutoff:from;
  const includes=({day}:{day:string})=>day>=start && day<=selected;
  const days=rows.filter(includes);
  const details=activity.filter(includes);
  const stats=breakdownSummary(details,days.reduce((n,r)=>n+r.searches,0));
  const classified=stats.chats.reduce((n,c)=>n+c.answered+c.fallback+c.failed,0);
  const reported=days.reduce((n,r)=>n+consultSummary(consult.filter(c=>c.day===r.day)).reported,0);
  const presets=[
    ...(["222","333","113","122"] as const).map(code=>({
      label:pinnacle[code],n:days.reduce((n,r)=>n+r[`p${code}`],0),
    })),
    ...stats.presets,
  ].filter(p=>p.n).sort((a,b)=>b.n-a.n);
  const failures=sum(stats.failed)+sum(stats.supportFailed);
  const records=searchErrors.filter(includes);
  const recorded=records.reduce((n,r)=>n+r.n,0);
  return (
    <section className="consult-health usage-activity" data-ui-width-group="직업별 이용 통계">
      <header data-ui-width-row="">
        <h2>직업별 이용 통계</h2>
        <select aria-label="직업별 통계 기간" value={selected<cutoff?1:period} onChange={e=>setPeriod(Number(e.target.value))}>
          <option value={1}>선택일</option>
          <option value={7} disabled={selected<cutoff}>선택일까지 7일</option>
          <option value={30} disabled={selected<cutoff}>선택일까지 30일</option>
        </select>
      </header>
      <small data-ui-width-row="">
        {start===selected?selected:start+" ~ "+selected} · 한국 시간
        {start>from && " · 조회 가능한 기간만 표시"}
        {" · 같은 캐릭터를 다시 검색하면 매번 집계해요. 자동 복원은 제외해요."}
      </small>
      <div className="usage-split" data-ui-width-row="">
        <Ranking title="캐릭터 검색 성공" items={stats.main}/>
        <Ranking title="서포터 검색 성공" items={stats.support}/>
      </div>
      <div className="usage-errors" data-ui-width-row="">
        <b>검색 실패 {details.length?fmt(failures)+"회":"집계 기록 없음"}</b>
        {([["캐릭터",stats.failed],["서포터",stats.supportFailed]] as const).map(([title,items])=>
          items.map(item=>(
            <span key={title+":"+item.label}>{title} · {item.label} {fmt(item.n)}회</span>
          )))}
      </div>
      {failures>0 && (
        <details className="search-log" data-ui-width-row="">
          <summary>검색 오류 상세 · {fmt(recorded)}회 기록</summary>
          {failures>recorded && <small>상세 기록이 없는 {fmt(failures-recorded)}회는 위 합계에만 포함돼요.</small>}
          {records.length>0 && (
            <>
              <small>한국 시간 기준 최근 1,000개 기록 중 선택 기간을 표시해요. 같은 분에 발생한 동일 오류는 합쳐요. 응답 코드가 없으면 —로 표시해요.</small>
              <ol aria-label="검색 오류 상세 기록" tabIndex={0}>
                {records.map(r=>(
                  <li key={[r.day,r.minute,r.action,r.via,r.stage,r.http,r.upstream].join("|")}>
                    <time>{r.day.slice(5)} {r.minute}</time>
                    <b>{r.action.split(":")[1]} · {fmt(r.n)}회</b>
                    <span>{r.action.startsWith("support_")?"서포터":"캐릭터"} · {r.via==="operator"?"운영":"개인"} API · {lookupStages[r.stage]}</span>
                    <span>조회 서버 {r.http||"—"} · 로아 API {r.upstream||"—"}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </details>
      )}
      <div className="usage-split" data-ui-width-row="">
        <Ranking title="프리셋 적용" items={presets}/>
        <div className="usage-ranking">
          <h3>GPT 상담 결과 <small>질문 기준</small></h3>
          {classified===0 && reported===0 && <small>집계 기록 없음</small>}
          {classified>0 && stats.chats.map(({job,answered,recovered,fallback,failed})=>(
            <div key={job} className="usage-job">
              <b>{job}</b>
              <span>답변 {fmt(answered)}건</span>
              <small>답변 중 자동 복구 {fmt(recovered)} · 자료 대체 {fmt(fallback)} · 답변 없음 {fmt(failed)}</small>
            </div>
          ))}
          {reported>classified && <small>직업 미분류 {fmt(reported-classified)}건</small>}
        </div>
      </div>
      <details data-ui-width-row="">
        <summary>일별 캐릭터 검색 내역</summary>
        {days.map(day=>{
          const list=breakdownSummary(details.filter(v=>v.day===day.day),day.searches);
          return (
            <div className="usage-day" key={day.day}>
              <b>{day.day}</b>
              <span>{list.main.map(r=>r.label+" "+fmt(r.n)+"회").join(" · ")||"성공 없음"}</span>
              <small>성공 {fmt(day.searches)} · 실패 {details.some(r=>r.day===day.day)?fmt(sum(list.failed)):"—"}</small>
            </div>
          );
        })}
        {!days.length && <small>집계 기록 없음</small>}
      </details>
      <small data-ui-width-row="">
        기존 검색은 직업 미분류에 포함돼요. 서포터·실패·직업별 상담 및 추가 프리셋은 업데이트 이후 수집한 건만 표시해요.
      </small>
    </section>
  );
}
