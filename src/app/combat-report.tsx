import {useEffect,useRef,useState} from "react";
import {GLAVIER_SKILL_TRIPODS} from "../data/generated/glavier-skill-data";
import {hyperTripods} from "../domain/skill/glavier-skill-catalog";
import {cooldownKey,reportCooldowns,type Rival} from "../domain/combat/preset-cooldown";
import {presetNames} from "../lib/consult-preset";
import {cpm,reportSeconds,validReport,type ReportBuild,type ReportData,type ReportLine} from "../lib/combat-report";

const names=[...new Set([...Object.keys(GLAVIER_SKILL_TRIPODS),...Object.keys(hyperTripods),"연가창식: 은하비섬창","연가창식: 은하유성탄","연가창식: 적룡질풍격","연가창식: 마룡합일섬"])];
export type ConsultDraft={
  question?:string;
  report?:{build:ReportBuild;rows:ReportLine[];time:string;review:number[];open:boolean;status:string};
};
export type ReportControl={
  draft:ConsultDraft;
  build:ReportBuild;
  applyCooldowns:(code:Rival,skills:Record<string,string>)=>void;
  checkTurn?:import("../domain/combat/consult-wait").TurnCheck;
  sampleSettingCpm?:import("../domain/combat/consult-setting-cpm").SettingSampler;
  checkDragonCpm?:import("../domain/combat/consult-cpm").CpmCheck;
  effective?:number;
  data?:ReportData;
  attach:(data?:ReportData)=>void;
  apply?: (value:number)=>void;
  current?:number;
};
export function CombatReport({control,disabled}:{control:ReportControl;disabled:boolean}){
  const draft=control.draft;
  const [form,setForm]=useState(()=>draft.report??{
    build:control.data?.build??control.build,rows:control.data?.rows??[],time:control.data?.seconds.toString()??"",review:[] as number[],open:false,status:"",
  });
  const {build,rows,time,review,status}=form;
  const [loading,load]=useState(false);
  const task=useRef<AbortController|null>(null);
  useEffect(()=>()=>task.current?.abort(),[]);
  const seconds=reportSeconds(time);
  const valid=seconds>0&&validReport(rows,names);
  const ok=valid&&!review.length;
  const dragon=rows.find(r=>r.name==="적룡포");
  const canApply=!!dragon && validReport([dragon],names) &&
    rows.filter(row=>row.name==="적룡포").length===1 && !review.includes(rows.indexOf(dragon));
  const rate=dragon && build==="222" ? cpm(dragon.uses,seconds) : null;
  const code=cooldownKey(build);
  const rates=reportCooldowns({seconds,rows,build},code);
  const size=Object.keys(rates).length;
  function updateForm(patch:Partial<typeof form>){
    const next={...(draft.report??form),...patch};
    draft.report=next;
    setForm(next);
  }
  function change(patch:Partial<typeof form>){
    updateForm({status:control.data?"수정한 기록은 다시 첨부해야 상담에 전달돼요.":status,...patch});
    if(control.data)control.attach();
  }
  async function scan(file:File){
    const job=new AbortController();
    task.current=job;
    load(true);
    change({rows:[],time:"",review:[],status:""});
    try{
      const {readCombatTable}=await import("../lib/report-ocr");
      const result=await readCombatTable(file,names,job.signal);
      if(job.signal.aborted)return;
      updateForm({...result,time:"",status:result.rows.length
        ?"스킬과 수치를 원본과 대조하고 전투 시간을 입력하세요."
        :"표를 읽지 못했어요. 공격 정보 표의 양쪽 끝이 보이도록 캡처하거나 직접 입력하세요."});
    }catch{
      if(!job.signal.aborted)updateForm({status:"인식에 실패했어요. 15MB 이하 PNG·JPG·WebP를 사용하거나 직접 입력하세요."});
    }finally{if(!job.signal.aborted)load(false);}
  }
  return (
    <details className="report-import" open={form.open}
      onToggle={e=>{if(e.currentTarget.open!==form.open)updateForm({open:e.currentTarget.open});}}>
      <summary>전분 스크린샷 · 실전 CPM {control.data ? "("+control.data.rows.length+"개 스킬 첨부됨)" : ""}</summary>
      <p>전투 분석기 → 공격 정보 표만 좌우 끝까지 캡처하세요. 이미지는 기기에서 읽고, 상담에 첨부한 숫자와 스킬명만 전송해요.</p>
      <fieldset disabled={loading||disabled}>
        <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="전분 이미지" onChange={e=>{
          const file=e.target.files?.[0];e.target.value="";
          if(file)void scan(file);
        }}/>
        <small role="status">{loading?"기기에서 표를 읽고 있어요. 처음에는 인식 자료를 내려받습니다.":status}</small>
        <label>전분 세팅
          <select aria-label="전분 세팅" value={build} onChange={e=>change({build:e.target.value as ReportBuild})}>
            {(["222","333","113","122","절제","기타"] as const).map(key=>(
              <option key={key} value={key}>{key==="절제"||key==="기타"?key:presetNames[key]}</option>
            ))}
          </select>
        </label>
        {build!==control.build && <small>현재 세팅과 다른 기록이에요. 선택한 세팅에만 연결돼요.</small>}
        <label>전투 시간
          <input placeholder="분:초 또는 초" value={time} onChange={e=>change({time:e.target.value})}/>
        </label>
        {rows.length>0 && (
          <div className="log-table" data-ui-width-group={rows.length>1 ? "전분 기록" : undefined}>
            <div className="log-head"><span>스킬</span><span>횟수</span><span>백 %</span><span>쿨 %</span><span>CPM</span><span/></div>
            {rows.map((row,i)=>{
              function update(key:keyof ReportLine,value:string){
                change({rows:rows.map((r,j)=>i===j?{...r,[key]:value}:r)});
              }
              return (
                <div key={i} data-ui-width-row="" className="log-row" data-review={review.includes(i)}>
                  <select aria-label={i+1+"행 스킬"} value={row.name} onChange={e=>update("name",e.target.value)}>
                    <option value="">선택</option>
                    {names.map(n=><option key={n}>{n}</option>)}
                  </select>
                  {(["uses","back","cool"] as const).map((key,j)=>(
                    <label key={key}>
                      <span>{["횟수","백 %","쿨 %"][j]}</span>
                      <input aria-label={i+1+"행 "+["사용 횟수","백어택","쿨타임 비율"][j]}
                        inputMode={j?"decimal":"numeric"} value={row[key]} placeholder="—"
                        onChange={e=>update(key,e.target.value)}/>
                    </label>
                  ))}
                  <b>{cpm(row.uses,seconds)??"—"}</b>
                  <button type="button" aria-label={i+1+"행 삭제"} onClick={()=>change({
                    rows:rows.filter((_,j)=>i!==j),
                    review:review.filter(j=>j!==i).map(j=>j>i?j-1:j),
                  })}>×</button>
                </div>
              );
            })}
          </div>
        )}
        {!!review.length && (
          <div className="log-review" role="status">
            <p>인식값 확인 필요 · {review.map(i=>i+1).join(", ")}행</p>
            <small>강조한 행을 원본과 대조하세요. 판독이 엇갈린 값은 비워 두었어요.</small>
            <button type="button" disabled={review.some(i=>!rows[i].name||!rows[i].uses)}
              onClick={()=>change({review:[]})}>강조한 행 확인 완료</button>
          </div>
        )}
        <div className="log-actions">
          <button type="button" disabled={rows.length>=30} onClick={()=>change({rows:[...rows,{name:"",uses:"",cool:"",back:""}]})}>+ 스킬 추가</button>
          {!!rows.length && <button type="button" onClick={()=>change({rows:[],time:"",review:[],status:""})}>초기화</button>}
        </div>
        {!valid && !!rows.length && <small>전투 시간, 중복 없는 스킬명, 사용 횟수가 필요해요. 백어택과 쿨타임 비율은 0~100 또는 빈칸으로 두세요.</small>}
        {control.apply && rate!==null && (
          <div className="log-summary">
            <strong>적룡포 실전 {rate.toFixed(2)} CPM</strong>
            {control.effective!=null && <span>현재 계산 {control.effective.toFixed(2)} CPM</span>}
            <small>연격 222 · 적룡포 1회당 집중 1사이클로 계산해요. 백어택과 다른 스킬의 비율은 유지돼요.</small>
          </div>
        )}
        <div className="log-actions">
          {control.apply && rate!==null && (
            <button type="button" disabled={!canApply||rate<1||rate>10||control.current===rate} onClick={()=>control.apply?.(rate)}>
              {control.current===rate?"현재 목표":rate<1||rate>10?"적용 범위 1~10 초과":"사이클에 반영"} · {rate} CPM
            </button>
          )}
          {code!=="other" && size>0 && (
            <button type="button" disabled={!ok} onClick={()=>{
              updateForm({status:presetNames[code]+"에 "+size+"개 스킬 쿨 활용률을 적용했어요."});
              control.applyCooldowns(code,rates);
            }}>
              {presetNames[code]} 쿨 적용 · {size}개
            </button>
          )}
          <button type="button" disabled={!ok} onClick={()=>{
            updateForm({status:""});
            control.attach(control.data?undefined:{build,seconds,rows});
          }}>
            {control.data?"상담 첨부 해제":"확인 후 상담에 첨부"}
          </button>
        </div>
        {code!=="other" && (
          <small>상담에 첨부하면 해당 세팅의 쿨 %를 우선 사용해요. 빈칸은 기존 값을 유지해요. 쿨 적용을 누르면 계산기에도 저장돼요.</small>
        )}
        {control.data && <small>다음 질문부터 첨부됩니다. 첨부만으로 계산기 설정이 바뀌지 않습니다.</small>}
      </fieldset>
    </details>
  );
}
