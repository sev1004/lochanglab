import { flurryRows, type GaugeReference } from "../data/flurry-gauge.ts";

// Both sides validate a small, closed set of simulator facts. Raw profiles,
// user prompts, saved labels, and provider credentials never enter this contract.
export const questions = {
  why: "왜 이 세팅인가요?",
  books: "각인 효율 비교",
  diagnose: "세팅 진단",
  buffs: "버프 의존도",
  choose: "조건에 맞는 세팅",
} as const;
export type Question = keyof typeof questions;
export type AdvisorPlan = {
  gauge?: GaugeReference;
  id: string;
  changes: string[];
  dps: number;
  attackSpeed: number;
  moveSpeed: number;
  crit: number;
  critDamage: number;
  seconds: number;
  skill: string;
  skillDelta: number;
  noSupport: number | null;
  noStacks: number | null;
};
export type AdviceRequest = {
  version: 1;
  question: Question;
  stacks: number;
  penaltyChance: number;
  current: AdvisorPlan;
  plans: AdvisorPlan[];
};
export type Advice = {
  planId: string;
  reasons: string[];
  evidenceIds: string[];
  cautionIds: string[];
};
export const evidence = ["dps", "crit", "critDamage", "attackSpeed", "moveSpeed", "seconds", "skillDelta", "noSupport", "noStacks"] as const;
export const cautions = {
  cycle: "현재 사이클과 백어택 설정 기준이에요.",
  stats: "일부 특성 환산에는 추정값이 포함돼요.",
  support: "서포터 유효율에 따라 결과가 달라져요.",
  stacks: "아드레날린 중첩 유지 여부에 따라 결과가 달라져요.",
  penalty: "예리한 둔기 피해 감소 확률은 설정값을 사용해요.",
  slots: "각인별 최적 교체 슬롯이 다를 수 있어요.",
};

function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
}
function number(n: unknown, max = 1e15) {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
}
function plan(p: unknown, i: number) {
  const hasGauge = p != null && typeof p === "object" && Object.hasOwn(p, "gauge");
  if (!record(p, ["id", "changes", "skill", ...evidence, ...(hasGauge ? ["gauge"] : [])])) return false;
  if (hasGauge) {
    const g = p.gauge;
    if (!record(g, ["bonus","rows"]) || (g.bonus !== null && !number(g.bonus, 1000)) ||
        !Array.isArray(g.rows) || !g.rows.length || g.rows.length > 14 ||
        !g.rows.every(i => Number.isInteger(i) && i >= 0 && i < flurryRows.length) ||
        new Set(g.rows.map(i => flurryRows[i][0])).size !== g.rows.length) return false;
  }
  return p.id === (i < 0 ? "current" : "p" + i) &&
    Array.isArray(p.changes) && p.changes.length <= 4 && (i < 0 ? p.changes.length === 0 : p.changes.length > 0) &&
    p.changes.every(s => typeof s === "string" && /^(특성|각인|트포|코어) [가-힣0-9 P+·→↔−/().%:-]{1,90}$/u.test(s)) &&
    typeof p.skill === "string" && /^[가-힣 ()]{1,18}$/u.test(p.skill) &&
    evidence.every(k => ((k === "noStacks" || k === "noSupport") && p[k] === null) ||
      (k === "skillDelta" && typeof p[k] === "number" && number(Math.abs(p[k]))) || number(p[k])) &&
    Number(p.dps) > 0;
}
export function validRequest(x: unknown): x is AdviceRequest {
  return record(x, ["version","question","stacks","penaltyChance","current","plans"]) &&
    x.version === 1 && typeof x.question === "string" && Object.hasOwn(questions, x.question) &&
    number(x.stacks, 6) && Number.isInteger(x.stacks) && number(x.penaltyChance, 100) &&
    plan(x.current, -1) && Array.isArray(x.plans) && x.plans.length > 0 && x.plans.length <= 12 &&
    x.plans.every(plan);
}
export function validAdvice(value: unknown, req: AdviceRequest): value is Advice {
  if (!record(value, ["planId","reasons","evidenceIds","cautionIds"])) return false;
  const p = req.plans.find(item => item.id === value.planId);
  if (!p) return false;
  if (req.question === "choose" && req.plans.some(other => other.dps > p.dps)) return false;
  const list = (items: unknown, min: number, max: number, accept: (v: string) => boolean) =>
    Array.isArray(items) && items.length >= min && items.length <= max &&
    new Set(items).size === items.length && items.every(s => typeof s === "string" && accept(s));
  return list(value.reasons, 1, 2, s => /^[가-힣 a-zA-Z.,·()]+$/u.test(s) && /[가-힣]/.test(s) && s.length <= 125) &&
    list(value.evidenceIds, 1, 4, id => evidence.some(k => k === id && p[k] != null)) &&
    list(value.cautionIds, 0, 2, id => Object.hasOwn(cautions, id));
}
