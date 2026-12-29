import type { CharacterProfile } from "../character/character-mapper.ts";
import type { Change } from "./free-optimizer.ts";
import type { compareOpportunity } from "./consult-opportunity.ts";
import { compactSetting as compact, namedBooks } from "./consult-allocation.ts";
import type { RaidSpeedPolicy } from "./consult-speed.ts";
import type {
  SettingCpmTopic,
  SettingCpmQuery as Query,
} from "./consult-setting-question.ts";
export { settingCpmQuestion } from "./consult-setting-question.ts";
import { formatConsultGain } from "../../lib/consult-claims.ts";

import { describeBasis, raidCpmBasis, type RaidCpmBasis } from "./consult-raid-cpm.ts";

type Sample = { dps: number; effective: number };
export type SettingRun = {
  target: number;
  basis?: RaidCpmBasis;
  manual?: boolean;
  fractional: boolean;
  simulate: (target: number) => Sample | null;
};
export type SettingSampler = (
  profile: CharacterProfile,
  raid: RaidSpeedPolicy,
) => SettingRun | undefined;
export function settingAlternatives(
  query: Query,
  changes: Change[],
  profile?: Pick<CharacterProfile, "engravingDetails">,
): Change[][] {
  if (query.invalid || query.problem) return [];
  const { transfer, swapNames, context } = query;
  const move =
    transfer &&
    changes.find(
      (c) =>
        c.group === "특성" &&
        c.from === transfer.from &&
        c.to === transfer.to &&
        c.points === (transfer.points ?? 1),
    );
  if (transfer && !move) return [];
  const [left, right] = context.split(/대신|말고|빼고|→|->/, 2);
  const sources = right && namedBooks(right).length ? namedBooks(left) : [];
  const swaps = changes.filter(
    (c) =>
      c.book &&
      (!sources.length || sources.includes(c.from)) &&
      swapNames.includes(c.to) &&
      swapNames.includes(c.from) &&
      (query.slotLevel == null ||
        (c.slot != null &&
          profile?.engravingDetails[c.slot]?.enhanceLevel === query.slotLevel)),
  );
  // If the user named multiple alternatives, do not silently drop one of them.
  if (
    swapNames.length >= 2 &&
    swapNames.some(
      (name) => !swaps.some((c) => c.from === name || c.to === name),
    )
  )
    return [];
  if (
    move &&
    swapNames.length >= 2 &&
    /동시|함께|같이|바꾸고|바꿔서|바꾼뒤|옮기고|옮겨서|교체하고|변경하고|끼고|넣고/.test(
      compact(context),
    )
  )
    return swaps.map((c) => [move, c]);
  return [...(move ? [[move]] : []), ...swaps.map((c) => [c])];
}

// Both sides of an explicit comparison use the same temporary raid conditions.
// Do not disable the real linked supporter or overwrite the equipped meal.
export function cpmProfile(
  profile: CharacterProfile,
  raid: RaidSpeedPolicy,
): CharacterProfile {
  if (raid.meal && (raid.support || !profile.support)) return profile;
  return {
    ...profile,
    support: raid.support ? profile.support : undefined,
    partTwo: raid.meal
      ? profile.partTwo
      : { ...profile.partTwo, banquetPercent: 0 },
  };
}

// Verify the actual generated profile rather than relying on the plan's display text.
export function checkedSettingEdit(
  query: Query,
  base: CharacterProfile,
  steps: Change[],
  preferences: Record<string, number | null>,
) {
  if (!steps.length || query.invalid || query.problem) return;
  const result = steps.reduce((p, c) => c.apply(p), base);
  const labels: string[] = [];
  for (const step of steps) {
    if (step.group === "특성") {
      const t = query.transfer;
      if (
        !t ||
        t.from !== step.from ||
        t.to !== step.to ||
        (t.points ?? 1) !== step.points
      )
        return;
      const points = step.points;
      const keys = {
        기량: "prowess",
        신속: "swiftness",
        특화: "specialization",
        치명: "criticalStat",
      } as const;
      for (const name of [t.from, t.to]) {
        const delta = name === t.from ? -points : points;
        const prev = base.arkPassive.stats?.find((x) => x.name === name)?.level;
        const next = result.arkPassive.stats?.find(
          (x) => x.name === name,
        )?.level;
        const key = keys[name as keyof typeof keys];
        const value =
          base.partTwo?.[key] ??
          Number(base.stats.find(([k]) => k === name)?.[1].replaceAll(",", ""));
        if (
          prev == null ||
          next !== prev + delta ||
          !Number.isFinite(value) ||
          result.partTwo?.[key] !== value + 100 * delta
        )
          return;
      }
      labels.push(t.from + " −" + points + "P → " + t.to + " +" + points + "P");
    } else if (step.group === "각인" && step.book && step.slot != null) {
      const before = base.engravingDetails[step.slot],
        after = result.engravingDetails[step.slot];
      const slot = query.slotLevel ?? before?.enhanceLevel;
      const originalLevel = query.topic.levels[step.from];
      const level =
        query.topic.levels[step.book] ?? preferences[step.book] ?? 4;
      if (
        !before ||
        !after ||
        before.name !== step.from ||
        (originalLevel != null &&
          (before.apiLevel ?? before.level) !== originalLevel) ||
        after.name !== step.book ||
        !query.swapNames.includes(before.name) ||
        !query.swapNames.includes(after.name) ||
        slot == null ||
        before.enhanceLevel !== slot ||
        after.enhanceLevel !== slot ||
        (after.apiGrade ?? after.grade) !== "유물" ||
        (after.apiLevel ?? after.level) !== level ||
        after.level !== level
      )
        return;
      labels.push(
        before.name +
          " → " +
          after.name +
          " · 유물 " +
          level +
          "단계 / 슬롯 +" +
          slot,
      );
    } else return;
  }
  return { profile: result, label: labels.join(" / ") };
}

// Only send plans that match the requested slot, level and stat transfer.
// No unrestricted ranking or alternative catalogue is exposed for this turn.
export function checkedSlotComparison(
  query: Query,
  profile: CharacterProfile,
  changes: Change[],
  preferences: Record<string, number | null>,
  grid: string,
  raid: RaidSpeedPolicy,
  score: (candidate: CharacterProfile) => number,
): ReturnType<typeof compareOpportunity> {
  const variants = settingAlternatives(query, changes, profile);
  if (!variants.length) return;
  const choices = [];
  const notes = [
    query.slotLevel == null
      ? "요청한 동시 변경을 한 번에 계산했다. 단독 변경의 효과로 설명하지 않는다."
      : "각인 슬롯 +" + query.slotLevel + " 고정. 아래에서 확인된 변경안만 비교한다.",
  ];
  for (const steps of variants) {
    const checked = checkedSettingEdit(query, profile, steps, preferences);
    if (!checked) return;
    const dps = score(checked.profile);
    if (!Number.isFinite(dps) || dps <= 0) return;
    choices.push({
      plan: { profile: checked.profile, dps, changes: steps },
      kind: steps.length > 1 ? "요청한 동시 변경" : "요청한 조건",
    });
    notes.push(checked.label);
  }
  const swapped = variants.flat().find((c) => c.book);
  const topic = swapped?.book
    ? {
        grid,
        raid,
        book: swapped.book,
        from: swapped.from,
        level: query.topic.levels[swapped.book],
        transfer: query.transfer,
      }
    : undefined;
  return { choices, notes, topic };
}

function validSample(row: Sample | null): row is Sample {
  return (
    !!row &&
    Number.isFinite(row.dps) &&
    row.dps > 0 &&
    Number.isFinite(row.effective) &&
    row.effective > 0
  );
}

const amount = (v: number) => (v / 1e8).toFixed(3) + "억";
function rateText(rate: number, effective: number) {
  return (
    rate.toFixed(2) +
    " CPM" +
    (effective.toFixed(2) === rate.toFixed(2)
      ? ""
      : " (적용 " + effective.toFixed(2) + ")")
  );
}
// Each run has its own finisher cooldown, cast counts, tripod multipliers and rotation.
// The first win need not be a permanent win, especially with discrete turns.
async function thresholds(
  run: SettingRun,
  baselines: number[],
  signal: AbortSignal,
) {
  if (!baselines.length || baselines.some(v => !Number.isFinite(v) || v <= 0)) return;
  const states = baselines.map(baseline => ({
    baseline: Math.round(baseline), first: undefined as number | undefined, effective: 0, dip: false,
  }));
  let start = performance.now();
  // Evaluate each target once even when comparing several raid assumptions.
  for (let i = 100; i <= 1000; i++) {
    if (performance.now() - start > 16) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      start = performance.now();
    }
    signal.throwIfAborted();
    const sample = run.simulate(i / 100);
    if (!validSample(sample)) return;
    for (const row of states) {
      if (row.dip) continue;
      if (Math.round(sample.dps) > row.baseline) {
        if (row.first == null) {
          row.first = i / 100;
          row.effective = sample.effective;
        }
      } else if (row.first != null) row.dip = true;
    }
    if (states.every(row => row.dip)) break;
  }
  return states.map(({first,effective,dip}) => ({
    first, effective, dip,
    label: first == null ? "1~10 CPM에서 기존 DPS를 넘지 못해요" :
      "첫 추월 " + rateText(first, effective) +
      (dip ? " · 이후 다시 동률 또는 하락하는 구간 있음" : ""),
  }));
}

export async function settingThreshold(run: SettingRun, baseline: number, signal: AbortSignal) {
  return (await thresholds(run, [baseline], signal))?.[0];
}

export function settingBasis(run: SettingRun, before?: number): RaidCpmBasis {
  return before == null ? run.basis ?? raidCpmBasis(undefined, run.manual ? run.target : undefined)
    : raidCpmBasis(undefined, undefined, before);
}

export async function comparisonRows(
  original: SettingRun,
  run: SettingRun,
  basis: RaidCpmBasis,
  signal: AbortSignal,
  after?: number,
) {
  if (original.fractional !== run.fractional) return;
  const rows = [];
  for (const before of basis.rates) {
    const reference = original.simulate(before);
    const rate = after ?? before;
    const sample = run.simulate(rate);
    if (!validSample(reference) || !validSample(sample)) return;
    const pct = (Math.round(sample.dps) / Math.round(reference.dps) - 1) * 100;
    rows.push({before, rate, reference, sample, pct});
  }
  const crossing = await thresholds(run, rows.map(x => x.reference.dps), signal);
  if (!crossing) return;
  return rows.map((row, i) => ({ ...row, threshold: crossing[i] }));
}

export async function settingCpmNote(
  original: SettingRun, run: SettingRun, signal: AbortSignal, before?: number,
) {
  const basis = settingBasis(original, before);
  const rows = await comparisonRows(original, run, basis, signal);
  if (!rows?.length) return;
  return basis.source + " · " + rows.map(({ before, reference, threshold }) =>
    "현재 " + rateText(before, reference.effective) + " → 변경 후 " + threshold.label
  ).join(" / ") + (run.fractional ? "" : " · 정수 반복");
}

export async function settingAnswer(
  query: Query,
  original: SettingRun,
  choices: { label: string; run: SettingRun }[],
  signal: AbortSignal,
) {
  if (query.invalid)
    return "적룡포 CPM은 1~10 사이에서 소수 둘째 자리까지 비교할 수 있어요.";
  const basis = settingBasis(original, query.before);
  const results: string[] = [];
  for (const { label, run } of choices) {
    const rows = await comparisonRows(original, run, basis, signal, query.after);
    if (!rows?.length) return "";
    const lines = ["**" + label + "**"];
    for (const {before, reference, rate, sample, pct, threshold} of rows) {
      const verdict = Math.abs(pct) < 0.01 ? "사실상 동률" :
        pct > 0 ? "변경안이 유리해요" : "기존 세팅이 유리해요";
      lines.push(
        "- 현재 " + rateText(before, reference.effective) + " → " + amount(reference.dps),
        "  변경 후 **" + rateText(rate, sample.effective) + "이면 " + verdict + "**",
        "  " + amount(sample.dps) + " (" + formatConsultGain(pct) + ") · " + threshold.label,
      );
    }
    results.push(lines.join("\n"));
  }
  if (!results.length)
    return "이 조건에서는 변경안의 CPM을 확인할 수 없어요. 현재 각인과 옮길 특성 포인트를 확인해 주세요.";
  return [
    "적룡포 기준 · " + describeBasis(basis),
    ...results,
    query.swapNames.includes("질량 증가") ?
      "공속이 줄면 적룡포 횟수도 줄 수 있어요. 공속 변화만으로 실제 CPM을 정하지 않으니, 같은 레이드에서 변경 후 기록과 비교하세요." : "",
    "적룡포 목표 1~10 CPM · 0.01 단위 · " +
      (original.fractional ? "소수점 횟수를 반영했어요." : "완료한 반복만 반영했어요."),
  ].filter(Boolean).join("\n\n");
}

export async function compareSettingCpm(
  query: Query,
  base: CharacterProfile,
  available: Change[],
  preferences: Record<string, number | null>,
  sample: SettingSampler,
  signal: AbortSignal,
): Promise<{ answer: string; topic?: SettingCpmTopic; dps?: number }> {
  if (query.problem) return { answer: query.problem };
  if (query.invalid)
    return {
      answer: "적룡포 CPM은 1~10 사이에서 소수 둘째 자리까지 비교할 수 있어요.",
    };
  const { raid, levels } = query.topic;
  const plans = settingAlternatives(query, available, base);
  if (!plans.length)
    return {
      answer:
        query.slotLevel != null
          ? "현재 장착한 각인의 슬롯 강화와 요청한 +" +
            query.slotLevel +
            " 조건으로 교체할 수 없어요. 슬롯을 바꿔서 계산하지 않았어요."
          : "현재 세팅에서 요청한 변경을 모두 적용할 수 없어요. 교체할 두 각인 이름과 옮길 수 있는 특성 포인트를 확인해 주세요.",
    };
  const original = sample(base, raid);
  const rates = original && settingBasis(original, query.before).rates;
  const reference = original?.simulate(rates?.[0] ?? original.target);
  if (!original || !reference || !validSample(reference))
    return { answer: "조우와 집중 반복에 적룡포를 한 번씩 넣어 주세요." };
  const choices = [];
  const replacements = new Set<string>();
  for (const steps of plans) {
    const edit = checkedSettingEdit(query, base, steps, preferences);
    const run = edit && sample(edit.profile, raid);
    if (!edit || !run || run.fractional !== original.fractional)
      return {
        answer:
          "요청한 조건과 계산에 적용된 값이 달라서 비교를 중단했어요. 특성 포인트, 각인서 단계와 슬롯 강화를 확인해 주세요.",
      };
    choices.push({ label: edit.label, run });
    for (const step of steps) if (step.book) replacements.add(step.book);
  }
  const answer = await settingAnswer(query, original, choices, signal);
  if (!answer)
    return {
      answer: "변경안의 전체 사이클을 계산할 수 없어서 비교를 중단했어요.",
    };
  const names = [...replacements];
  const assumed = names.filter(
    (n) => levels[n] == null && preferences[n] === undefined,
  );
  return {
    answer: [
      answer,
      assumed.length &&
        assumed.join("·") + " 각인서는 유물 4단계로 가정했어요.",
      [!raid.support && "서폿 제외", !raid.meal && "만찬 제외"]
        .filter(Boolean)
        .join(" · "),
    ]
      .filter(Boolean)
      .join("\n\n"),
    dps: rates?.length === 1 ? reference.dps : undefined,
    topic: {
      ...query.topic,
      replacement: names.length === 1 ? names[0] : undefined,
    },
  };
}
