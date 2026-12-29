import {mentionsRival,mentionsSetting} from "./consult-setting-question.ts";
import { raidCpmBasis, type RaidCpmBasis } from "./consult-raid-cpm.ts";
import {frameBudget} from "../../data/cycle-frames.ts";
import type { RaidSpeedPolicy } from "./consult-speed.ts";
import { cpm, type ReportData } from "../../lib/combat-report.ts";
import { presetNames } from "../../lib/consult-preset.ts";

import {rivals,scenarioRates,type Rival} from "./preset-cooldown.ts";

type Comparison = { dps:number; label:string; scenarios?:number[] };
type Benchmark = {name:string; dps:number; first?:number; crossingRate?:number; label:string};
type Sample = { dps: number; effective: number };
type Input = {
  compare: (code: Rival) => Comparison | null;
  simulate: (target: number) => Sample | null;
  fractional: boolean;
  target: number;
  manual?: boolean;
  basis?: RaidCpmBasis;
  report?: ReportData;
  signal: AbortSignal;
};
type Advice = { answer: string; context: string; budget?:string };
export type CpmCheck = (raid: RaidSpeedPolicy, signal: AbortSignal, requested?: number) => Promise<Advice>;
export const cpmQuestion = "연격이 창식이와 적기를 모두 넘으려면 적룡포 최소 CPM이 얼마야?";

export function onlyCpmQuestion(question: string) {
  const q = question.replace(/\s/g, "");
  if(mentionsSetting(q)) return false;
  return question === cpmQuestion || /cpm/i.test(q) && /손익|분기점|최소|몇부터|얼마부터/.test(q)
    && !/추천|분석|이유|왜|설명|각인|신속|기량|보석|트포|바꾸|절제|다른|백어택|전분|최적|시너지|쿨타임/.test(q)
    && !/\d[.]\d/.test(q)
    && (!/창식|적기|333|113|122|굉열|유성|적룡필살|적필/.test(q) || /연격|222/.test(q));
}

export function wantsCpmCheck(question: string, attached: boolean) {
  if(mentionsRival(question))return true;
  if(mentionsSetting(question))return false;
  return /cpm|전분|손익분기|분기점|분당|몇\s*회/i.test(question) ||
    (attached && /실전|진단|어때|분석|기록|활용률/.test(question));
}

export function unavailable(reason: string): Advice {
  return { answer: "연격 손익분기 CPM을 계산하지 못했어요. " + reason, context: "연격 손익분기 미확인. 최소 CPM과 우열을 추측하지 않는다." };
}

const dps = (v: number) => (v / 1e8).toFixed(3) + "억";
const pause = () => new Promise<void>(resolve => setTimeout(resolve, 0));

export async function compareDragonCpm(input: Input): Promise<Advice> {
  const { compare, simulate, fractional, target, report, signal } = input;
  const results: Benchmark[] = [];
  const scenarios = scenarioRates.map(rate=>({rate,rows:[] as Benchmark[]}));
  for (const code of rivals) {
    await pause();
    signal.throwIfAborted();
    const value = compare(code);
    const name = presetNames[code];
    if (!value || !Number.isFinite(value.dps) || value.dps < 0 || !value.scenarios ||
        value.scenarios.length!==scenarios.length || value.scenarios.some(d=>!Number.isFinite(d)||d<=0))
      return unavailable(name + "의 코어, 스킬 포인트와 사이클을 확인해 주세요.");
    results.push({name,dps:value.dps,label:value.label});
    value.scenarios.forEach((dps,i)=>scenarios[i].rows.push({name,dps,label:scenarios[i].rate+"%"}));
  }
  const descending = (a:Benchmark,b:Benchmark)=>b.dps-a.dps;
  const best = results.sort(descending)[0];
  const leaders = scenarios.map(({rows})=>rows.sort(descending)[0]);
  const thresholds = [...results,...leaders];
  const ceiling = [...thresholds].sort(descending)[0];
  const invalid = () => unavailable("연격 조우와 집중 반복에 적룡포가 한 번씩 있는지 확인해 주세요.");
  if (!Number.isFinite(target) || target < 1 || target > 10) return invalid();
  const current = simulate(target);
  if (!current || !Number.isFinite(current.dps)) return invalid();

  // Alternating buffs and timed effects can change at a round boundary.
  // Search the input grid in order, without assuming proportional or monotone DPS.
  let start = performance.now();
  for (let n = 100; n <= 1000; n++) {
    if (performance.now() - start > 16) {
      await pause();
      start = performance.now();
    }
    signal.throwIfAborted();
    const sample = simulate(n / 100);
    if (!sample || !Number.isFinite(sample.dps)) return invalid();
    for (const row of thresholds) {
      if (row.first == null && sample.dps > row.dps) {
        row.first=n/100;
        row.crossingRate=sample.effective;
      }
    }
    if (ceiling.first != null) break;
  }
  const dragon = report?.build==="222" && report.rows.find(row => row.name === "적룡포");
  // Match the two-decimal target the report's apply button actually writes.
  const rate = dragon && report ? cpm(dragon.uses,report.seconds) : null;
  const measured = rate != null && rate >= 1 && rate <= 10 ? simulate(rate) : null;
  const verdict = (row:Benchmark) => measured ? measured.dps > row.dps ? "우위" : measured.dps === row.dps ? "동률" : "미달" : "미확인";
  const outcome = verdict(best);
  const varies = measured && leaders.some(row=>verdict(row)!==outcome);
  const cutoff = (row:Benchmark) => row.first == null ? "범위 내 추월 불가" : row.first.toFixed(2)+" CPM";
  const lowerRate = dragon && report && Number(dragon.uses) > 0
    ? cpm(String(Number(dragon.uses)-1),report.seconds) : null;
  const lower = outcome === "우위" && lowerRate != null && lowerRate >= 1 ? simulate(lowerRate) : null;
  const fragile = lower != null && lower.dps <= best.dps;
  const effective = (s: Sample, input:number) => fractional && s.effective.toFixed(2) === input.toFixed(2) ? "" : " · 계산 " + s.effective.toFixed(2) + " CPM";
  const threshold = best.first == null ? "1~10 CPM에서 세 프리셋을 모두 넘지 못했어요." :
    "세 프리셋을 모두 앞서는 첫 입력은 **" + best.first.toFixed(2) + " CPM**이에요.";
  const observedRate = dragon && report && rate && rate>0 ? 60*Number(dragon.uses)/report.seconds : undefined;
  const basis = input.basis ?? raidCpmBasis(report, input.manual ? target : undefined);
  const examples = basis.source !== "전분" ? basis.rates.flatMap(rate => {
    const row = simulate(rate);
    if (!row || !Number.isFinite(row.dps)) return [];
    const result = row.dps > best.dps ? "우위" : row.dps === best.dps ? "동률" : "미달";
    return [rate.toFixed(2) + " CPM" + effective(row, rate) + " · " + dps(row.dps) + " · " + best.name + " 대비 " + result];
  }) : [];
  const intervalChange = observedRate && best.crossingRate ? 60/observedRate-60/best.crossingRate : null;
  const budget = "적룡포 1회당 평균 시간 · 설정 반영 후 "+(frameBudget(current.effective)??"횟수 없음")+
    (best.crossingRate ? " · 첫 추월 시 "+frameBudget(best.crossingRate) : "")+
    (observedRate ? " · 전분 "+frameBudget(observedRate):"")+
    (measured && intervalChange!=null && Math.abs(intervalChange)>=1/60 ?
      " · 전분의 평균 간격이 첫 추월 조건보다 "+Math.abs(intervalChange).toFixed(2)+"초 "+(intervalChange>0?"길어요.":"짧아요.") : "");
  const lines = [
    "**연격 222 · 적룡포 손익분기**",
    "현재 설정에서 " + threshold,
    budget,
    ...results.map(r => "- " + r.name + " ("+r.label+") " + dps(r.dps) + " → " + cutoff(r)),
    "**쿨 활용률별 비교**",
    "창식이와 적기 전 스킬에 같은 비율을 가정했을 때 가장 높은 세팅과 연격의 첫 추월 지점이에요.",
    ...leaders.map(r=>"- "+r.label+" · "+r.name+" "+dps(r.dps)+" → "+cutoff(r)+(measured?" · 전분 대입 "+verdict(r):"")),
    ...(examples.length ? [basis.source === "레이드 가정" ? "**레이드 가정 · 비교 예시**" : "**"+basis.source+" 기준**", ...examples.map(x => "- " + x)] : []),
    ...(!input.manual || basis.source!=="직접 설정" ?
      [(input.manual ? "직접 설정 목표 " : "계산기 이론 목표 ") + target.toFixed(2) + " CPM" + effective(current,target) + " · 연격 " + dps(current.dps)] : []),
  ];
  if (dragon && report && rate != null && measured) {
    lines.push("전분 " + dragon.uses + "회 / " + report.seconds + "초 · " + rate.toFixed(2) +
      " CPM" + effective(measured,rate) + " → 예상 " + dps(measured.dps) + " · " + best.name + " 대비 " + outcome);
    if (varies) lines.push("비교 세팅의 쿨 활용률에 따라 결과가 달라져요. 같은 보스와 관문의 기록으로 비교해 보세요.");
    if (!varies || fragile) lines.push(fragile
      ? "같은 시간에 적룡포를 한 번만 덜 쓰면 우위가 사라져요. 패턴이 잦은 보스라면 창식이와 적기도 비교해 보세요."
      : outcome === "우위"
      ? "같은 보스에서 패턴이 꼬인 판에도 이 우위를 유지하면 연격을 추천해요."
      : "이번 기록으로는 연격의 운용 부담을 감수할 이점이 없어요. 창식이와 적기를 먼저 비교해 보세요.");
  } else {
    lines.push(rate == null ? "연격 222 전분에 적룡포 횟수와 전투 시간을 넣으면 실전 기록도 비교해요." :
      "전분 CPM이 입력 범위(1~10)를 벗어나 실전 우열은 판단하지 않았어요.");
  }
  lines.push("0.01 CPM 단위 · " + (fractional ? "소수점 횟수 반영" : "완료한 반복만 반영") +
    " · 창식이와 적기는 프리셋 사이클 기준이에요. 실제 보스 패턴에 따라 달라질 수 있어요.");
  return { answer: lines.join("\n"), budget,
    context: "계산기 연격 222 손익분기 · 최고 비교 대상 " + best.name +
      (best.first == null ? " · 1~10 CPM 내 추월 불가" : " · 첫 추월 입력 " + best.first.toFixed(2) + " CPM") +
      (examples.length ? " · "+basis.source+" " + examples.join(" / ") : "") +
      " · 전분 적룡포 빈도 대입 결과 " + outcome +
      " · 공통 쿨 가정별 첫 추월 "+leaders.map(r=>r.label+" "+r.name+" "+cutoff(r)+" "+verdict(r)).join(" / ")+
      (varies?" · 조건에 따라 결과가 달라짐":"") + (fragile ? " (한 번 덜 쓰면 우위 소멸)" : "") + " · " + (fractional ? "소수점 반영" : "정수 반복") };
}
