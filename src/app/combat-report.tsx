import {useEffect,useRef,useState} from "react";
import {GLAVIER_SKILL_TRIPODS} from "../data/generated/glavier-skill-data";
import {hyperTripods} from "../domain/skill/glavier-skill-catalog";
import {cpm,reportSeconds,validReport,type ReportData,type ReportLine} from "../lib/combat-report";

const names=[...new Set([...Object.keys(GLAVIER_SKILL_TRIPODS),...Object.keys(hyperTripods),"연가창식: 은하비섬창","연가창식: 은하유성탄","연가창식: 적룡질풍격","연가창식: 마룡합일섬"])];
export type ReportControl={
  data?:ReportData;
  attach:(data?:ReportData)=>void;
  apply?: (value:number)=>void;
  current?:number;
};
export function CombatReport({control,disabled}:{control:ReportControl;disabled:boolean}){
  const [rows,setRows]=useState<ReportLine[]>(control.data?.rows??[]);
  const [time,setTime]=useState(control.data?.seconds.toString()??"");
  const [status,note]=useState("");
  const [loading,load]=useState(false);
  const task=useRef<AbortController|null>(null);
  useEffect(()=>()=>task.current?.abort(),[]);
  const seconds=reportSeconds(time);
  const ok=seconds>0&&validReport(rows,names);
  const dragon=control.data?.rows.find(r=>r.name==="적룡포");
  const rate=dragon && control.data ? cpm(dragon.uses,control.data.seconds) : null;
  function change(next:ReportLine[]){
    setRows(next);
    control.attach();
  }
  async function scan(file:File){
    const job=new AbortController();
    task.current=job;
    load(true);
    control.attach();
    note("기기에서 표를 읽고 있어요. 처음에는 인식 자료를 내려받습니다.");
    try{
      const {readCombatTable}=await import("../lib/report-ocr");
      const result=await readCombatTable(file,names,job.signal);
      if(job.signal.aborted)return;
      setRows(result);
      setTime("");
      note(result.length?"누락된 스킬과 숫자를 확인하고 불필요한 행은 지워 주세요.":"표를 읽지 못했어요. 공격 정보 표의 좌우 끝이 모두 보이도록 캡처하거나 직접 입력해 주세요.");
    }catch{
      if(!job.signal.aborted)note("인식에 실패했어요. 15MB 이하 PNG·JPG·WebP를 사용하거나 직접 입력해 주세요.");
    }finally{if(!job.signal.aborted)load(false);}
  }
  return (
    <details className="report-import">
      <summary>전분 스크린샷 · 실전 CPM {control.data ? "("+control.data.rows.length+"개 스킬 첨부됨)" : ""}</summary>
      <p>전투 분석기 → 공격 정보 표만 좌우 끝까지 캡처해 주세요. 이미지는 기기에서 읽고, 확인한 숫자와 스킬명만 상담에 보냅니다.</p>
      <fieldset disabled={loading||disabled}>
        <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="전분 이미지" onChange={e=>{
          const file=e.target.files?.[0];e.target.value="";
          if(file)void scan(file);
        }}/>
        <small role="status">{status}</small>
        <label>전투 시간
          <input placeholder="분:초 또는 초" value={time} onChange={e=>{setTime(e.target.value);control.attach();}}/>
        </label>
        {rows.length>0 && (
          <div className="log-table">
            <div><span>스킬</span><span>횟수</span><span>백 %</span><span>쿨 %</span><span>CPM</span><span/></div>
            {rows.map((row,i)=>{
              function update(key:keyof ReportLine,value:string){
                change(rows.map((r,j)=>i===j?{...r,[key]:value}:r));
              }
              return (
                <div key={i}>
                  <select aria-label={i+1+"행 스킬"} value={row.name} onChange={e=>update("name",e.target.value)}>
                    <option value="">선택</option>
                    {names.map(n=><option key={n}>{n}</option>)}
                  </select>
                  {(["uses","back","cool"] as const).map((key,j)=>(
                    <input key={key} aria-label={i+1+"행 "+["사용 횟수","백어택","쿨타임 비율"][j]}
                      inputMode={j?"decimal":"numeric"} value={row[key]} placeholder="—"
                      onChange={e=>update(key,e.target.value)}/>
                  ))}
                  <b>{cpm(row.uses,seconds)??"—"}</b>
                  <button type="button" aria-label={i+1+"행 삭제"} onClick={()=>change(rows.filter((_,j)=>i!==j))}>×</button>
                </div>
              );
            })}
          </div>
        )}
        <div className="log-actions">
          <button type="button" disabled={rows.length>=30} onClick={()=>change([...rows,{name:"",uses:"",cool:"",back:""}])}>+ 스킬 추가</button>
          <button type="button" disabled={!ok} onClick={()=>control.attach(control.data?undefined:{seconds,rows})}>
            {control.data?"상담 첨부 해제":"확인 후 상담에 첨부"}
          </button>
          {!!rows.length && <button type="button" onClick={()=>{change([]);setTime("");note("");}}>초기화</button>}
        </div>
        {!ok && !!rows.length && <small>전투 시간, 중복 없는 스킬명, 사용 횟수가 필요해요. 백어택과 쿨타임 비율은 0~100 또는 빈칸으로 두세요.</small>}
        {control.data && <small>다음 질문부터 첨부됩니다. 첨부만으로 계산기 설정이 바뀌지 않습니다.</small>}
        {control.apply && rate!==null && (
          <div>
            <p>연격 222 · 적룡포 1회당 집중 1사이클로 환산합니다. 전투 중 쉬는 시간도 포함돼요.</p>
            <button type="button" disabled={rate<1||rate>10||control.current===rate} onClick={()=>control.apply?.(rate)}>
              {control.current===rate?"반영됨":rate<1||rate>10?"적용 범위 1~10 초과":"사이클에 반영"} · {rate} CPM
            </button>
          </div>
        )}
      </fieldset>
    </details>
  );
}
