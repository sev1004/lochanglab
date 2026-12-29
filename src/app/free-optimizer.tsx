import { matchedFlurryRows, motionChanges } from "../data/flurry-gauge";
import { useEffect, useRef, useState } from "react";
import {
  freeChanges, ownedCoreChoices, rankFreeChanges, recommendationBooks, type BookPreferences,
} from "../domain/combat/free-optimizer";
import type { GlavierClassEngraving } from "../data/ark-grid-order-core-catalog";
import type { CharacterProfile } from "../domain/character/character-mapper";

import { GlavierConsult, type StarterPreview } from "./glavier-consult";
import type { Inspect } from "./setting-advisor";
import { ENGRAVING_CATALOG } from "../data/engraving-catalog";

export function readBooks(key: string): BookPreferences {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "{}");
    return Object.fromEntries(ENGRAVING_CATALOG.flatMap(({name}) => {
      const level = data?.[name];
      return level === null || (Number.isInteger(level) && level >= 0 && level <= 4) ? [[name, level]] : [];
    }));
  } catch { return {}; }
}
const relative = (value: number, base: number) =>
  ((value / base - 1) * 100).toLocaleString("ko-KR", { signDisplay: "exceptZero", minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%";
const billions = (n: number) => (n / 1e8).toFixed(3) + "억";
type Ranking = Awaited<ReturnType<typeof rankFreeChanges>>;

export function FreeOptimizer({ report,consultOnly,openConsult,starterPreview,profile, base, style, activeNames, score, inspect, apply, limitSwiftness }: {
  report:import("./combat-report").ReportControl;
  consultOnly:boolean;
  openConsult:()=>void;
  starterPreview:StarterPreview;
  profile: CharacterProfile;
  limitSwiftness: boolean;
  base: number | null;
  style: GlavierClassEngraving | null;
  activeNames: Set<string>;
  score: (p: CharacterProfile) => number;
  inspect: Inspect;
  apply: (p: CharacterProfile) => void;
}) {
  const bookKey = "glavier:books:v1:" + profile.name;
  const [preferences, setPreferences] = useState(() => readBooks(bookKey));
  const books = recommendationBooks(preferences);
  const [storageWarning, warn] = useState(false);
  const [last, setLast] = useState<{ before: CharacterProfile; after: CharacterProfile }>();
  function choose(name: string, value: string) {
    const next = { ...preferences, [name]: value === "" ? null : Number(value) };
    setPreferences(next);
    try {
      localStorage.setItem(bookKey, JSON.stringify(next));
      warn(false);
    } catch { warn(true); }
  }
  function preview(next: CharacterProfile) {
    setLast({ before: profile, after: next });
    apply(next);
  }
  const available = ENGRAVING_CATALOG.filter(x => !profile.engravingDetails.some(e => e.name === x.name));
  const selected = available.filter(x => books[x.name] != null);
  const currentMotions = matchedFlurryRows(profile.skills);
  const [owned, setOwned] = useState(new Set<string>());
  const [discussion, discuss]=useState<number>();
  useEffect(() => { if (!consultOnly) discuss(undefined); }, [consultOnly]);
  const [ranking, setRanking] = useState<Ranking>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const task = useRef<AbortController | null>(null);
  useEffect(() => {
    discuss(undefined);
    setRanking(undefined);
    setRunning(false);
    setError("");
    return () => task.current?.abort();
  }, [profile, base, owned, limitSwiftness, preferences]);
  async function compare() {
    if (!base || running) return;
    const controller = new AbortController();
    task.current = controller;
    setError("");
    setRunning(true);
    discuss(undefined);
    setRanking(undefined);
    try {
      const candidates = freeChanges(profile, activeNames, style, owned, books);
      const result = await rankFreeChanges(profile, base, candidates, score, controller.signal);
      if (!controller.signal.aborted) setRanking(result);
    } catch {
      if (!controller.signal.aborted) setError("계산을 완료하지 못했습니다. 현재 세팅은 유지됩니다.");
    } finally {
      if (!controller.signal.aborted) setRunning(false);
    }
  }
  const choices = ownedCoreChoices(profile, style);
  return (
    <section className="free-opt" data-ui-width-group={consultOnly ? undefined : "무료 최적화"}>
      {consultOnly ? <GlavierConsult
        report={report}
        starterPreview={starterPreview}
        initialPlan={discussion==null?undefined:ranking?.plans[discussion]}

        bookPreferences={preferences}
        key={JSON.stringify([profile.server,profile.name])}
        profile={profile}
        style={style}
        activeNames={activeNames}
        inspect={inspect}
        ranking={ranking}
        constraints={JSON.stringify([books,[...owned],limitSwiftness,base])}
        candidates={levels => freeChanges(profile,activeNames,style,owned,{...books,...levels})}
        apply={preview}
        undo={last?.after === profile ? () => {apply(last.before);setLast(undefined);} : undefined}
      /> : <>
      <div className="opt-head" data-ui-width-row="">
        <div>
          <h2>무료 세팅 추천</h2>
          <small>
            {limitSwiftness ? "222 신속 감소 시 공속·이속 각각 136% 이상 · " : ""}현재 사이클·전투 조건 유지 · 특성 환산 추정 포함 · 트포별 시전 시간과 아덴 수급 미검증
          </small>
        </div>
        <button type="button" disabled={!base || running} onClick={compare}>
          {running ? "비교 중…" : "변경안 비교"}
        </button>
      </div>
      {last?.after === profile && (
        <div className="opt-undo">
          추천을 적용했어요.
          <button type="button" disabled={running} onClick={() => { apply(last.before); setLast(undefined); }}>
            적용 취소
          </button>
        </div>
      )}
      {available.length > 0 && (
        <div className="opt-books" data-ui-width-row="">
          <h3>미장착 각인서 <small>{selected.length}개 선택</small></h3>
          <p>기본은 유물 4단계예요. 실제 보유 단계로 바꾸거나 미보유를 선택하세요. 슬롯 강화는 유지해요.</p>
          <div className="book-grid">
            {available.map(({name, icon}) => (
              <label key={name} data-picked={books[name] != null}>
                <span>
                  <img src={icon} alt="" width={22} height={22} onError={e => {e.currentTarget.hidden = true;}} />
                  {name}
                </span>
                <select
                  aria-label={name + " 보유 각인서 단계"}
                  value={books[name] ?? ""}
                  disabled={running}
                  onChange={e => choose(name, e.target.value)}
                >
                  <option value="">미보유</option>
                  {[0,1,2,3,4].map(level => (
                    <option key={level} value={level}>유물 {level}단계</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {storageWarning && <small>이 브라우저에 각인서 단계를 저장할 수 없어요.</small>}
        </div>
      )}
      <details data-ui-width-row="">
        <summary>보유 코어 {owned.size}개 · 비교 범위 설정</summary>
        <p>특성 이동, 각인 교체 또는 슬롯 교환, 트포 변경, 보유 코어 교체를 비교해요. 종류별 상위 5개 후보에서 최대 4가지 변경을 묶어 다시 계산해요. 일부 조합만 탐색합니다.</p>
        <p>신속 ↔ 치명 직접 이동과 유성강천 지면 폭발 ↔ 강력한 마무리 교체는 제외해요.</p>
        <p>현재 등급과 포인트로 교체 가능한 보유 코어만 선택하세요. 222 CPM 방식을 바꾸는 조합은 제외합니다.</p>
        {choices.map(({core,slot,names}) => (
          <div className="opt-cores" key={slot}>
            <strong>{core.name} · {core.grade} {core.point}P</strong>
            {names.map(name => (
              <label key={name}>
                <input type="checkbox" checked={owned.has(name)} disabled={running}
                  onChange={e => {
                    const next = new Set(owned);
                    if (e.target.checked) next.add(name);
                    else next.delete(name);
                    setOwned(next);
                  }} />
                {name}
              </label>
            ))}
          </div>
        ))}
      </details>
      <div aria-live="polite" data-ui-width-row="">
        {error || (!base && "사이클에서 DPS를 먼저 계산하세요.")}
        {ranking && base ? (
          <>
            <small>{ranking.checked}개 비교 · {ranking.plans.length ? "DPS 상승 상위 " + ranking.plans.length + "개" : "상승하는 변경안이 없습니다."}
            </small>
            {ranking.plans.map(({dps,changes,profile:next},i) => (
              <div key={i} className="opt-plan" data-ui-width-row="">
                <span className="opt-rank">{i + 1}</span>
                <div>
                  {changes.map(c => (
                    <div key={[c.group, c.slot, c.skill, c.tier, c.from, c.to, c.points].join("|")}>
                      <b>{c.group}</b> {c.text}
                    </div>
                  ))}
                  {motionChanges(currentMotions, matchedFlurryRows(next.skills)).map(motion => (
                    <small key={motion.skill} className="opt-tradeoff">{motion.text}</small>
                  ))}
                  {changes.some(c => c.skill === "맹룡열파" && c.from === "우회 베기") &&
                    profile.arkGrid.cores.some(c => c.name === "맹룡 회도" && (c.point ?? 0) >= 14) && (
                      <small className="opt-tradeoff">맹룡 회도 · 우회 베기 30% 해제</small>
                    )}
                </div>
                <button type="button" onClick={()=>{discuss(i);openConsult();}}>
                  이 세팅 질문하기
                </button>
                <strong>{billions(dps)} <em>+{((dps / base - 1) * 100).toFixed(2)}%</em></strong>
                <button type="button" aria-label={(i + 1) + "위 변경안 적용"} onClick={() => preview(next)}>
                  적용
                </button>
              </div>
            ))}
            {selected.length > 0 && (
              <div className="book-result">
                <h3>각인서별 단독 교체 결과</h3>
                {selected.map(({name}) => {
                  const plan = ranking.bookResults.get(name);
                  return (
                    <div key={name}>
                      <span>{plan ? plan.changes[0].text : name + " · 비교할 슬롯 없음"}</span>
                      {plan && (
                        <strong data-direction={plan.dps > base ? "up" : plan.dps < base ? "down" : "same"}>
                          {billions(plan.dps)} · {relative(plan.dps, base)}
                        </strong>
                      )}
                    </div>
                  );
                })}
                <small>
                  각인서별로 가장 유리한 슬롯을 표시해요.
                  {selected.some(x => x.name === "아드레날린") && " 아드레날린 " + (profile.partTwo?.adrenalineStacks ?? 6) + "중첩 기준."}
                  {selected.some(x => x.name === "예리한 둔기") && " 예리한 둔기 피해 감소 발동률 " + (profile.partTwo?.keenChance ?? 10) + "% 가정."}
                </small>
              </div>
            )}
          </>
        ) : null}
      </div>
      </>}
    </section>
  );
}
