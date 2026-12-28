import { matchedFlurryRows, motionChanges } from "../data/flurry-gauge";
import { useEffect, useRef, useState } from "react";
import type { CharacterProfile } from "../domain/character/character-mapper";
import { requestedPlans, type Change, type Plan, type rankFreeChanges } from "../domain/combat/free-optimizer";
import {
  cautions, questions, validAdvice, validRequest,
  type Advice, type AdviceRequest, type AdvisorPlan, type Question,
} from "../lib/setting-advisor";

export type Inspect = (profile: CharacterProfile, critSynergy?:number, raid?:import("../domain/combat/consult-speed").RaidSpeedPolicy) => {
  raidNote?:string;
  grid?: string | null;
  supportGain?: number;
  gaugeBonus?: number | null;
  context?:string[];
  dps: number; seconds: number; attackSpeed: number; moveSpeed: number;
  crit: number; critDamage: number; skills: {name:string; dps:number}[];
} | null;
type Ranking = Awaited<ReturnType<typeof rankFreeChanges>>;
type Result = { plan: Plan; data: AdviceRequest; answer?: Advice; message?: string };

const percent = (value: number) => value.toFixed(2) + "%";
const amount = (value: number) => (value / 1e8).toFixed(3) + "억";
const round = (value: number) => Math.round(value * 10000) / 10000;
export const endpoint = () => {
  const configured = process.env.NEXT_PUBLIC_SETTING_ADVISOR_URL;
  if (typeof location === "undefined") return "";
  if (configured) return configured.replace(/\/$/, "");
  return ["localhost", "127.0.0.1"].includes(location.hostname) ? "http://127.0.0.1:8788" : "";
};

// Resolve names locally. A typed sentence never leaves this browser.
function matches(ranking: Ranking | undefined, query: string, direct: () => Plan[]) {
  const text = query.replaceAll(/\s/g, "");
  const rank = text.match(/^([123])(?:위|번)(?:로|으로)?(?:설정|변경|적용)?(?:해줘)?$/);
  if (rank) return ranking?.plans.slice(Number(rank[1])-1, Number(rank[1])) ?? [];
  if (/^(최고|추천|최대|가장강한|가장센)(세팅|DPS)?(추천)?(해줘)?$/i.test(text)) return ranking?.plans ?? [];
  return direct();
}

function facts(profile: CharacterProfile, plans: Plan[], inspect: Inspect, question: Question) {
  const base = inspect(profile);
  if (!base) throw Error("stale");
  function snapshot(p: CharacterProfile, index: number, plan?: Plan): AdvisorPlan {
    const stats = plan ? inspect(p) : base;
    if (!stats || (plan && Math.round(stats.dps) !== Math.round(plan.dps))) throw Error("stale");
    const skills = stats.skills.map(s => ({
      ...s, delta: s.dps - (base?.skills.find(x => x.name === s.name)?.dps ?? 0),
    }));
    const first = skills.sort((a,b) => plan ? Math.abs(b.delta)-Math.abs(a.delta) : b.dps-a.dps)[0];
    const gaugeRows = matchedFlurryRows(p.skills.filter(s =>
      skills.some(row => row.name === s.name && row.dps > 0)));
    const withoutSupport = p.support && inspect({...p, support: undefined});
    const withoutStacks = p.engravingDetails.some(e=>e.name==="아드레날린") &&
      inspect({...p, partTwo:{...p.partTwo, adrenalineStacks:0}});
    return {
      ...(gaugeRows.length ?
        { gauge: { bonus: stats.gaugeBonus ?? null, rows: gaugeRows } } : {}),
      id: index < 0 ? "current" : "p"+index,
      changes: plan?.changes.map(c=>c.group+" "+c.text) ?? [],
      dps: Math.round(stats.dps), seconds: round(stats.seconds),
      attackSpeed: round(stats.attackSpeed), moveSpeed: round(stats.moveSpeed),
      crit: round(stats.crit), critDamage: round(stats.critDamage),
      skill: first?.name ?? "없음", skillDelta: Math.round(first?.delta ?? 0),
      noSupport: withoutSupport ? Math.round(withoutSupport.dps) : null,
      noStacks: withoutStacks ? Math.round(withoutStacks.dps) : null,
    };
  }
  return {
    version: 1, question,
    stacks: profile.partTwo?.adrenalineStacks ?? 6, penaltyChance: profile.partTwo?.keenChance ?? 10,
    current: snapshot(profile,-1),
    plans: plans.map((plan,i)=>snapshot(plan.profile,i,plan)),
  } satisfies AdviceRequest;
}

export function SettingAdvisor({profile, ranking, candidates, score, inspect, apply}: {
  profile: CharacterProfile;
  ranking?: Ranking;
  candidates: () => Change[];
  score: (p: CharacterProfile) => number;
  inspect: Inspect;
  apply: (p:CharacterProfile)=>void;
}) {
  const [question, setQuestion] = useState<Question>(ranking?.plans.length || ranking?.bookResults.size ? "why" : "choose");
  const [target, setTarget] = useState("0");
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const cache = useRef(new Map<string, Advice>());
  const options = ranking ? [...new Set([...ranking.plans,...ranking.bookResults.values()])] : [];
  const focus = options[Number(target)];
  const slot = focus?.changes[0].slot;
  const books = !ranking ? [] : slot == null ? [...ranking.bookResults.values()] :
    [...ranking.bookSlots.values()].filter(p => p.changes[0].slot === slot);
  useEffect(() => {
    setResult(undefined);
    setBusy(false);
    return () => pending.current?.abort();
  }, [ranking, profile]);
  function reset() {
    pending.current?.abort();
    setResult(undefined);
    setBusy(false);
    setError("");
  }
  async function ask() {
    if (busy) return;
    reset();
    const plans = question === "choose" ? matches(ranking,query,() => requestedPlans(profile,candidates(),query,score)) :
      question === "books" ? books : focus ? [focus] : [];
    if (!plans.length) {
      setError("요청 전체를 적용할 수 없어요. 특성 포인트, 각인서·코어 보유 여부와 스킬 이름을 확인하세요. 순위는 변경안 비교 후 선택할 수 있어요.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    const timer = setTimeout(()=>controller.abort("timeout"), 125000);
    let data: AdviceRequest | undefined;
    try {
      data = facts(profile, plans, inspect, question);
      if (!validRequest(data)) throw Error("invalid");
      const body = JSON.stringify(data);
      let answer = cache.current.get(body);
      if (!answer) {
        const url = endpoint();
        if (!url) throw Error("disabled");
        const response = await fetch(url+"/v1/setting-explanations", {
          method:"POST", credentials:"omit", redirect:"error", signal:controller.signal,
          headers:{"Content-Type":"application/json"}, body,
        });
        const output = await response.json();
        if (!response.ok) throw Error(output.error);
        if (!validAdvice(output,data)) throw Error("invalid");
        answer = output;
        cache.current.set(body,answer);
      }
      const selected = plans[data.plans.findIndex(x=>x.id===answer.planId)];
      if (!controller.signal.aborted) setResult({plan:selected,data,answer});
    } catch (e) {
      if (controller.signal.aborted && controller.signal.reason !== "timeout") return;
      const reason = e instanceof Error ? e.message : "";
      const message = reason === "limit" ? "호출 한도에 도달했어요. 잠시 후 다시 시도하세요." :
        reason === "quota" ? "OpenAI API 잔액 또는 사용 한도를 확인하세요." :
        reason === "disabled" ? "GPT 연결이 설정되지 않았어요." :
        reason === "invalid" ? "답변과 계산 근거를 확인할 수 없어요." :
        "GPT에 연결하지 못했어요.";
      if (data && validRequest(data)) setResult({plan:plans[0],data,message});
      else setError("세팅을 다시 비교한 뒤 시도해 주세요.");
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) setBusy(false);
    }
  }
  const answer = result?.answer;
  const info = result?.data.plans.find(p=>p.id===(answer?.planId ?? "p0"));
  return (
    <div className="setting-advisor">
      <h3>{endpoint() ? "GPT 세팅 도우미" : "세팅 미리보기"}</h3>
      <p>{endpoint() ? "요청할 때만 변경안과 계산 수치를 전송해요. 닉네임과 입력 문장은 보내지 않아요." : "GPT 연결 전에는 계산기에서 변경안을 미리 볼 수 있어요."}</p>
      <div className="advisor-query">
        <select aria-label="GPT 질문" value={question} onChange={e=>{
          reset();
          setQuestion(e.target.value as Question);
        }}>
          {Object.entries(questions).map(([key,label])=>(
            <option key={key} value={key} disabled={!options.length && key !== "choose"}>{label}</option>
          ))}
        </select>
        {question === "choose" ? (
          <input
            aria-label="원하는 세팅" placeholder="예) 아드레날린으로 설정해 줘"
            value={query} maxLength={100}
            onChange={e=>{ reset(); setQuery(e.target.value); }}
            onKeyDown={e=>{ if(e.key==="Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(); } }}
          />
        ) : (
          <select aria-label="설명 대상" value={target} onChange={e=>{ reset(); setTarget(e.target.value); }}>
            {options.map((plan,i)=>(
              <option key={i} value={i}>
                {i < (ranking?.plans.length ?? 0) ? (i+1)+"위 · " : ""}{plan.changes.map(c=>c.text).join(" / ")}
              </option>
            ))}
          </select>
        )}
        <button type="button" disabled={busy || (question==="choose" && !query.trim())} onClick={ask}>
          {busy ? "분석 중…" : !endpoint() ? "미리보기" : question==="why" ? questions.why : "GPT에 묻기"}
        </button>
      </div>
      {question==="choose" && (
        <small>
          각인 두 개 교체처럼 서로 겹치지 않는 변경을 최대 4개까지 함께 시험해요. 예) 저받 대신 아드, 질증 대신 예둔, 맹룡 2트포 우베
        </small>
      )}
      {question==="books" && <small>{slot == null ? "각 각인의 최적 슬롯 기준" : "선택한 각인과 같은 슬롯 기준"}</small>}
      {error && <p role="alert">{error}</p>}
      {result && info && (
        <div className="advisor-answer">
          <strong>{answer ? "GPT 해설" : "계산기 미리보기"}</strong>
          {result.message && <p>{result.message} 첫 번째 후보의 계산 결과만 표시해요.</p>}
          {answer?.reasons.map(line=><p key={line}>{line}</p>)}
          {motionChanges(result.data.current.gauge?.rows ?? [], info.gauge?.rows ?? []).map(motion => (
            <p key={motion.skill}>{motion.text}</p>
          ))}
          {info.changes.map(text=><div key={text}>{text}</div>)}
          <b>예상 DPS {amount(result.data.current.dps)} → {amount(info.dps)} ({percent((info.dps/result.data.current.dps-1)*100)})</b>
          <div className="advisor-stats">
            <span>치적 {percent(result.data.current.crit)} → {percent(info.crit)}</span>
            <span>치피 {percent(result.data.current.critDamage)} → {percent(info.critDamage)}</span>
            <span>공속 {percent(info.attackSpeed)} · 이속 {percent(info.moveSpeed)}</span>
            <span>주기 {info.seconds.toFixed(2)}초</span>
            <span>{info.skill} DPS 증감 {amount(info.skillDelta)}</span>
            {info.noSupport != null && <span>서포터 없이 {amount(info.noSupport)}</span>}
            {info.noStacks != null && <span>아드레날린 0중첩 {amount(info.noStacks)}</span>}
          </div>
          {result.data.plans.length>1 && <details>
            <summary>비교한 후보 {result.data.plans.length}개</summary>
            {result.data.plans.map(plan=><p key={plan.id}>{plan.changes.join(" / ")} · {amount(plan.dps)}</p>)}
          </details>}
          {answer?.cautionIds.map(key=><small key={key}>{cautions[key as keyof typeof cautions]}</small>)}
          <button type="button" onClick={()=>{
            const fresh = inspect(result.plan.profile);
            if (!fresh || Math.round(fresh.dps)!==info.dps) {
              reset();
              setError("계산 결과가 바뀌었어요. 변경안을 다시 비교하세요.");
            } else apply(result.plan.profile);
          }}>
            이 변경안 적용
          </button>
        </div>
      )}
    </div>
  );
}
