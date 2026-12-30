"use client";

import { useMemo, useState } from "react";
import type { CharacterProfile } from "../domain/character/character-mapper";
import { calculateTracer, tracerShot, tracerStats, tracerStyle, type Shot } from "../domain/combat/tracer";
import { basic,catalog,slots,styles,readGrid,type Grid,type Interpretation,type TracerStyle } from "../domain/combat/tracer-grid";
import "./tracer.css";

const num=(v:string)=>v===""?undefined:Number(v);
const fmt=(v:number|null)=>v==null?"—":Math.round(v).toLocaleString("ko-KR");
const extra=["애로우 슬램","궁니르","볼트 스톰","체이싱 볼트","퓨실레이드","이그니션 드로우","스텔라 트레이스","트라이 벡터",
  "퀘이사 시프트",basic,"크로스컷","피어싱 게일","레조넌스 볼트","블리츠 샷","퀘이사 : 체이싱 글로우"];
const options=(names:readonly string[])=>names.map(n=><option key={n}>{n}</option>);
export function TracerPanel({profile:p}:{profile:CharacterProfile}){
  const detected=tracerStyle(p);
  const [style,selectStyle]=useState<TracerStyle|null>(detected);
  return (
    <section className="tracer-shell">
      <header>
        <div>
          <small>트레이서 · 계산 검증판</small>
          <h1>{p.name} <small>{p.server}</small></h1>
        </div>
        <div className="tracer-actions">
          {styles.map(s=>(
            <button key={s} type="button" aria-pressed={style===s} onClick={()=>selectStyle(s)}>{s}</button>
          ))}
        </div>
      </header>
      {style ? <TracerBuild key={style} profile={p} style={style} /> : <p>조회된 스타일을 구분할 수 없어요. 전투 스타일을 직접 선택하세요.</p>}
    </section>
  );
}
function TracerBuild({profile:p,style}:{profile:CharacterProfile;style:TracerStyle}){
  const stats=useMemo(()=>tracerStats(p),[p]);
  const initial=readGrid(p.arkGrid.cores,style);
  const [grid,setGrid]=useState<Grid>(initial.grid);
  const [policy,setPolicy]=useState<Interpretation>({});
  const [duration,time]=useState(60);
  const [shots,change]=useState<Shot[]>([]);
  const [attack,setAttack]=useState<number>();
  const names=[...new Set([...p.skills.map(x=>x.name),...extra])];
  const make=(name:string,at:number)=>{
    const shot=tracerShot(p,name,at);
    if(name==="퀘이사 시프트")shot.hit=false;
    return shot;
  };
  const patch=(i:number,v:Partial<Shot>)=>change(prev=>prev.map((s,j)=>j===i?{...s,...v}:s));
  const valid=duration>0&&shots.every((s,i)=>s.at>=0&&s.at<duration&&(!i||s.at>=shots[i-1].at));
  const result=valid?calculateTracer({...stats,common:{...stats.common,attack:attack??stats.common.attack}},style,grid,shots,duration,policy):null;
  return (
    <>
      <div className="tracer-summary">
        <div><small>공격력 · {stats.common.attackSource}</small><strong>{fmt(attack??stats.common.attack)}</strong></div>
        <div><small>치명타 적중률</small><strong>{stats.common.crit.toFixed(2)}%</strong></div>
        <div><small>기록한 시전</small><strong>{shots.length}회</strong></div>
        <div aria-live="polite"><small>입력 기준 보스 DPS</small><strong>{fmt(result?.dps??null)}</strong></div>
      </div>
      <p>보스 배율 46% · 인벤 코어 자료로 검증 중입니다. 조회된 셀레스티얼 특화·패시브 및 확인된 트포만 반영해요. 퀘이사 전용 패시브는 미반영입니다. 스타일 변경 시 아래 입력을 초기화합니다.</p>
      <article>
        <h2>질서 코어</h2>
        {initial.unknown.length>0&&<p>등급·포인트 확인 필요 · {initial.unknown.join(", ")}</p>}
        <div className="tracer-grid">
          {slots.map(slot=>{
            const c=grid[slot];
            return (
              <div className="tracer-core" key={slot}>
                <b>{slot}</b>
                <select aria-label={slot+" 코어"} value={c?.name??""} onChange={e=>setGrid({...grid,[slot]:e.target.value?{name:e.target.value,point:c?.point??0,grade:c?.grade??"유물"}:undefined})}>
                  <option value="">미장착</option>
                  {options(catalog[style][slot])}
                </select>
                <select aria-label={slot+" 등급"} disabled={!c} value={c?.grade??""} onChange={e=>c&&setGrid({...grid,[slot]:{...c,grade:e.target.value as "고대"|"유물"}})}>
                  {!c&&<option value="">—</option>}
                  {options(["유물","고대"])}
                </select>
                <select aria-label={slot+" 포인트"} disabled={!c} value={c?.point??0} onChange={e=>c&&setGrid({...grid,[slot]:{...c,point:+e.target.value}})}>
                  {Array.from({length:21},(_,i)=><option key={i} value={i}>{i}P</option>)}
                </select>
              </div>
            );
          })}
        </div>
        {style==="셀레스티얼 보우" && stats.effects.specDraw>0 && (
          <div className="tracer-fields">
            <label>궁니르 특화 적용
              <select value={policy.gungnir??""} onChange={e=>setPolicy({...policy,gungnir:e.target.value as Interpretation["gungnir"]})}>
                <option value="">미확인</option>
                <option value="only">궁니르만 +{stats.effects.specGungnir}%</option>
                <option value="product">드로우 +{stats.effects.specDraw}% 별도 곱</option>
                <option value="sum">드로우 +{stats.effects.specDraw}% 합산</option>
              </select>
            </label>
          </div>
        )}
        {grid.해?.name==="무명의 사수" && grid.해.grade==="고대" && grid.해.point>=17 && (
        <details>
          <summary>미확정 코어 연산 · 선택한 조건으로만 계산</summary>
          <div className="tracer-fields">
            <label>무명의 사수 고대 1%
              <select value={policy.shooter??""} onChange={e=>setPolicy({...policy,shooter:e.target.value as Interpretation["shooter"]})}>
                <option value="">미확인</option><option value="all">전체</option><option value="skill">퓨실레이드</option>
              </select>
            </label>
          </div>
        </details>
        )}
      </article>
      <article>
        <h2>스킬별 시전 기록</h2>
        <p>기준 피해에 공격력과 스킬 계수만 반영한 비치명 피해를 입력하세요. 또는 계수와 상수를 모두 넣으세요. 각인·보석·공통 피해·코어·치명·방어력은 이후에 반영합니다.</p>
        <div className="tracer-fields">
          <label>전투 시간 (초)<input type="number" min="1" value={duration||""} onChange={e=>time(+e.target.value)}/></label>
          <label>공격력 직접 지정<input type="number" min="1" value={attack??""} placeholder={String(stats.common.attack??"")} onChange={e=>setAttack(num(e.target.value))}/></label>
          <label>스킬 추가
            <select aria-label="스킬 추가" value="" onChange={e=>change([...shots,make(e.target.value,(shots.at(-1)?.at??-1)+1)])}>
              <option value="" disabled>스킬 선택</option>
              {options(names)}
            </select>
          </label>
        </div>
        {!valid&&<p role="alert">시전 시각은 0초부터 전투 종료 전까지 순서대로 입력하세요.</p>}
        {shots.map((s,i)=>{
          const row=result?.rows[i];
          const c=row?.changes;
          return (
            <section className="tracer-shot" key={i}>
              <header>
                <b>{i+1}. {s.name}</b>
                <strong>{row?.pending.length?"확인 필요":fmt(row?.damage??null)}</strong>
                <button type="button" onClick={()=>change(shots.filter((_,j)=>i!==j))}>삭제</button>
              </header>
              <div className="tracer-fields">
                <label>시전 시각 (초)<input type="number" step="0.1" value={s.at} onChange={e=>patch(i,{at:+e.target.value})}/></label>
                <label>기준 피해<input type="number" min="1" value={s.base??""} onChange={e=>patch(i,{base:num(e.target.value)})}/></label>
                <label>활 분류<select value={s.bow} onChange={e=>patch(i,{bow:e.target.value as CastBow})}>{options(["롱 보우","크로스 보우","퀘이사 보우","기타"])}</select></label>
                <label>조작<select value={s.operation} onChange={e=>patch(i,{operation:e.target.value as Shot["operation"]})}>{options(["일반","드로우","홀딩","캐스팅"])}</select></label>
                <label>방향 판정<select value={s.direction} onChange={e=>patch(i,{direction:e.target.value as Shot["direction"]})}>{options(["미확인","비방향","방향"])}</select></label>
              </div>
              <div className="tracer-actions">
                {([["hit","피해 적중"],["overdraw","오버 드로우"],["stage3","드로우 3단계"],["solar","솔라 인퓨전 소모"],["mana","마나 사용"],["awakening","각성기"]] as const).map(([k,label])=>(
                  <label key={k}><input type="checkbox" checked={s[k]??(k==="hit")} onChange={e=>patch(i,{[k]:e.target.checked})}/>{label}</label>
                ))}
              </div>
              <details>
                <summary>피해 계수와 트포 · {s.tripods.join(" / ")||"미선택"}</summary>
                <div className="tracer-fields">
                  {([["coefficient","공격력 배율"],["constant","상수"],["bonus","미반영 추가 피해 (%)"],["cooldown","기본 쿨 (초)"]] as const).map(([key,label])=>(
                    <label key={key}>{label}<input type="number" disabled={s.base!=null&&(key==="coefficient"||key==="constant")} value={s[key]??""} onChange={e=>patch(i,{[key]:num(e.target.value)})}/></label>
                  ))}
                  {style==="셀레스티얼 보우" && (
                    <label>시전 직전 집중
                      <select value={s.focusBefore??""} onChange={e=>patch(i,{focusBefore:num(e.target.value)})}>
                        <option value="">이전 시전에서 계승</option>
                        {[0,1,2,3,4,5].map(n=><option key={n} value={n}>{n}중첩</option>)}
                      </select>
                    </label>
                  )}
                  <label>트포 (쉼표 구분)<input value={s.tripods.join(",")} onChange={e=>patch(i,{tripods:e.target.value.split(",")})}/></label>
                </div>
              </details>
              {row&&c&&(
                <p>
                  {row.fate?"운명 발동 · ":""}{row.pending.length?"확인 필요 · "+row.pending.join(", ")+" · ":""}
                  코어 {row.multiplier.toFixed(4)}배 · 치적 {(row.crit*100).toFixed(2)}% · {style==="셀레스티얼 보우"?"시전 후 집중 "+row.focus:"스텔라 "+row.charge}중첩
                  {" · 직업 "+row.passive.toFixed(4)+"배 · 트포 "+row.tripod.toFixed(4)+"배"}
                  {s.operation!==row.cast.operation&&" · 일반 조작 전환"}
                  {c.reset&&" · "+c.reset+" 초기화"}{c.arrows>0&&" · 포톤 +"+c.arrows+"개 소모"}
                  {row.cooldown!=null&&" · 쿨 "+row.cooldown.toFixed(2)+"초"}
                  {row.wait>0&&" · 쿨 부족 "+row.wait.toFixed(2)+"초"}
                  {c.incomingCrit>1&&" · 약점 공략"}
                  {c.attackSpeed>0&&" · 공속 +"+c.attackSpeed+"%"}
                  {c.quasarReduction>0&&" · 퀘이사 쿨 −2초"}
                  {c.focus>0&&" · 집중 +"+c.focus}
                  {c.silverFlat>0&&" · 실버 +"+c.silverFlat}
                  {c.silver!==1&&" · 실버 수급 ×"+c.silver.toFixed(3)}
                  {c.mana!==1&&" · 마나 소모 ×"+c.mana.toFixed(2)}
                  {c.solarEnergy!==1&&" · 솔라 수급 ×"+c.solarEnergy}
                  {row.castSpeed>0&&" · 시전속도 +"+row.castSpeed+"%"}
                </p>
              )}
            </section>
          );
        })}
        <details>
          <summary>적용 범위와 확인할 항목</summary>
          <p>시전 단위로 운명과 중첩을 계산합니다. 자원 부족과 시전 간격은 자동 보정하지 않습니다. 공격력 직접 지정은 계수 방식에만 적용됩니다. 공격력 외 수치는 현재 조회본 기준입니다.</p>
          {stats.common.warnings.filter(x=>!/습득 패시브 정보 없음|집중 피해|절정|절제|듀얼 게이지/.test(x)).map(w=><p key={w}>{w}</p>)}
        </details>
      </article>
    </>
  );
}
type CastBow=Shot["bow"];
