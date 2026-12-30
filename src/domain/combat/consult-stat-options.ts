import type { Inspect } from "../../app/setting-advisor.tsx";
import type { CharacterProfile } from "../character/character-mapper.ts";
import {
  cycleFrameData,
  focusTiming,
  fourFlurryReference,
  pairScope,
  videoScope,
  motionSeconds,
  motionTimeRatio,
} from "../../data/cycle-frames.ts";
import { formatConsultGain } from "../../lib/consult-claims.ts";
import { freeChanges } from "./free-optimizer.ts";
import {
  comparisonRows,
  settingBasis,
  type SettingSampler,
} from "./consult-setting-cpm.ts";
import {
  effectiveAttackSpeedChanged,
  type RaidSpeedPolicy,
} from "./consult-speed.ts";
import { describeBasis } from "./consult-raid-cpm.ts";
import { statedCpm } from "./consult-setting-question.ts";

// Only a clearly specified split into alternatives can bypass planning.
// Multiple simultaneous edits and unconstrained optimization still need a plan.
export function statOptions(question: string) {
  const q = question.replace(/\s/g, "").toLowerCase();
  if (
    /각인|슬롯|트포|보석|요리|음식|만찬|축복|코어|시너지|백어택|질증|아드|저받|마효|프리셋|대신|[~～]/.test(
      q,
    )
  )
    return;
  const matches = [
    ...q.matchAll(
      /(신속|치명(?!타)|기량|특화)(?:을|를|에서)?[−-]?(\d+)?(?:p|포인트|포)?/g,
    ),
  ];
  if (matches.length !== 3 || new Set(matches.map((m) => m[1])).size !== 3)
    return;
  const [source, a, b] = matches;
  const between = (left: RegExpMatchArray, right: RegExpMatchArray) =>
    q.slice(left.index! + left[0].length, right.index);
  if (
    !/^(?:을|를)?(?:빼|빼서|줄이|줄여|내리|내려|낮추|옮기|→|->)/.test(
      between(source, a),
    ) &&
    !/에서/.test(source[0]) &&
    !/[−-]\d/.test(source[0])
  )
    return;
  if (
    !/혹은|또는|아니면|이랑|이냐|랑|하고|대비|vs|\/|중|이나|나,?/.test(
      between(a, b),
    )
  )
    return;
  const points = Number(source[2]);
  if (
    !Number.isInteger(points) ||
    points <= 0 ||
    [a, b].some((m) => m[2] && Number(m[2]) !== points)
  )
    return;
  return { from: source[1], points, targets: [a[1], b[1]] };
}

type Reading = NonNullable<ReturnType<Inspect>>;
const amount = (dps: number) => (dps / 1e8).toFixed(3) + "억";
const capped = (speed: number) => Math.min(140, speed).toFixed(2) + "%";

function repeatTimes(base: Reading, speeds: number[], omitFinisher: boolean) {
  const setup = base.motion;
  if (!setup?.cycle) return "반복 순서 미확인";
  // A stat swap keeps skills, tripods, gems and the order of casts unchanged.
  const cycle = setup.cycle;
  const entries = cycle.entries.filter(
    (e) => !omitFinisher || e.skillName !== "적룡필살",
  );
  const focus = speeds.map((attackSpeed) => focusTiming({ ...setup, attackSpeed }));
  const readings = speeds.map((attackSpeed) => cycleFrameData({
    ...setup,
    attackSpeed,
    cycle: { ...cycle, entries },
  }));
  const video = readings.some((data) => data?.hasClips);
  const columns = readings.map((data) =>
    data?.turns.filter((t) => t.label.startsWith("반복")) ?? [],
  );
  const turns = columns[0];
  if (!turns?.length) return "반복 순서 미확인";
  const tableRow = (values: string[]) => "| " + values.join(" | ") + " |";
  const lines = [
    "**스킬 시전 시간** · " + (omitFinisher ? "적룡필살 제외 · " : "") + (video ? "집중 영상 간격 포함" : "대기와 전환 제외"),
    "",
    tableRow(["반복 스킬", ...speeds.map((s) => "공속 " + capped(s)),
      ...(speeds.length === 2 ? ["증감"] : [])]),
    tableRow(["---", ...speeds.map(() => "---:"), ...(speeds.length === 2 ? ["---:"] : [])]),
  ];
  type Sample = { frames: number; estimated: boolean };
  function add(name: string, samples: (Sample | undefined)[]) {
    const cells = samples.map((s) => s ? (s.estimated ? "약 " : "") + motionSeconds(s.frames) : "—");
    if (samples.length === 2) {
      const [from, to] = samples;
      const diff = from && to ? to.frames - from.frames : 0;
      cells.push(diff ? (diff > 0 ? "+" : "−") + motionSeconds(Math.abs(diff)) : "—");
    }
    lines.push(tableRow([name, ...cells]));
  }
  const repeats = readings.map((data) => data?.repeat);
  const references = repeats.map((r) => r?.reference == null ? undefined : { frames: r.reference, estimated: true });
  const hasReference = references.every(Boolean);
  const complete = repeats.every((r) => r && !r.missing.length);
  const paired = repeats[0]?.paired;
  const sums = repeats.map((r) => r && ({ frames: r.subtotal, estimated: r.estimated }));
  if (complete) {
    add(paired ? "전체 사이클 (교차 2턴)" : "전체 사이클 (1턴)", sums);
  } else if (hasReference) {
    add("전체 사이클 (교차 2턴 · 영상)", references);
  }
  const seen = new Set<string>();
  const unknown: string[] = [];
  turns.forEach((turn, i) => {
    turn.skills.forEach(({ name }, j) => {
      if (seen.has(name)) return;
      seen.add(name);
      const samples = columns.map((col) => {
        const skill = col[i].skills[j];
        const frames = skill.frames ?? skill.estimate;
        return frames == null ? undefined : { frames, estimated: skill.estimate != null && !skill.videoMeasured };
      });
      if (samples.every((s) => !s)) unknown.push(name);
      else add(name, samples);
    });
  });
  if (unknown.length < seen.size) {
    if (video) {
      for (const key of omitFinisher ? ["regular"] as const : ["regular", "all"] as const) {
        if (focus.every((f) => f[key] != null)) {
          add(key === "all" ? "집중 5개 합계" : "집중 4개 (적필 제외)",
            focus.map((f) => ({ frames: f[key]!, estimated: f.converted })));
        }
      }
    }
    if (paired && !complete) add(hasReference ? "교차 2턴 (회선창 제외)" : "교차 2턴 확인분", sums);
    if (paired || !complete) turns.forEach((turn, i) => {
      const samples = columns.map((col) => {
        const t = col[i];
        const frames = t.projected?.subtotal ?? t.subtotal;
        const estimated = t.skills.some((s) => s.estimate != null && !s.videoMeasured);
        return frames ? { frames, estimated } : undefined;
      });
      if (!samples.some(Boolean)) return;
      const partial = columns.some((col) => (col[i].projected ?? col[i]).missing.length);
      add(turn.label + (partial ? " 확인분" : " 합계"), samples);
    });
    lines.push("", "‘약’은 환산값이에요. 증감은 반올림 전에 계산해요.");
  } else {
    lines.splice(1);
  }
  if (hasReference) lines.push("", pairScope);
  if (video) lines.push("", videoScope);
  const reference = fourFlurryReference(setup);
  if (reference) lines.push("", reference);
  if (unknown.length) {
    lines.push("", unknown.join("·") + " 미확인 · 개별 시전 시간 합계에서만 제외했어요.");
  }
  return lines.join("\n");
}

export async function compareStatOptions(
  request: NonNullable<ReturnType<typeof statOptions>>,
  question: string,
  profile: CharacterProfile,
  base: Reading,
  inspect: Inspect,
  raid: RaidSpeedPolicy,
  sample: SettingSampler | undefined,
  signal: AbortSignal,
) {
  const { from, points, targets } = request;
  const changes = freeChanges(
    profile,
    new Set(),
    null,
    new Set(),
    {},
    "explicit",
  );
  const errors: string[] = [];
  const choices = targets.flatMap((to) => {
    const change = changes.find(
      (c) =>
        c.group === "특성" &&
        c.from === from &&
        c.to === to &&
        c.points === points,
    );
    const label = to + " +" + points + "P";
    if (!change) {
      errors.push(
        label +
          " 배분 불가 · " +
          from +
          " 잔여 포인트와 " +
          to +
          " 16P 상한을 확인해 주세요.",
      );
      return [];
    }
    // Both edits start at the original profile. Never chain through another stat.
    const next = change.apply(profile);
    const reading = inspect(next, undefined, raid);
    if (!reading || !Number.isFinite(reading.dps) || reading.dps <= 0) {
      errors.push(label + "의 사이클을 계산할 수 없어요.");
      return [];
    }
    return [{ change, profile: next, reading, label }];
  });
  const rows = [{ label: "현재", reading: base }, ...choices];
  const lines: string[] = [];
  if (choices.length === 2) {
    const [first, second] = [...choices].sort(
      (a, b) => b.reading.dps - a.reading.dps,
    );
    const gap = (first.reading.dps / second.reading.dps - 1) * 100;
    lines.push(
      "**" +
        from +
        " " +
        points +
        "P를 빼면 " +
        (gap < 0.005
          ? "두 안의 DPS가 사실상 같아요."
          : first.label +
            " 쪽이 " +
            second.label +
            "보다 DPS가 " +
            gap.toFixed(2) +
            "% 높아요.") +
        "**" +
        (first.reading.dps <= base.dps ? " 현재 세팅을 넘지는 못해요." : ""),
    );
  }
  lines.push(...errors);
  if (base.raidNote) lines.push(base.raidNote);
  lines.push(
    [
      "| 배분 | 공속 | 이속 | 치적 | 예상 DPS | 증감 |",
      "|---|---|---|---|---|---|",
      ...rows.map(
        ({ label, reading: r }, i) =>
          "| " +
          [
            label,
            capped(r.attackSpeed),
            capped(r.moveSpeed),
            r.crit.toFixed(2) + "%",
            amount(r.dps),
            i ? formatConsultGain(100 * (r.dps / base.dps - 1)) : "—",
          ].join(" | ") +
          " |",
      ),
    ].join("\n"),
  );
  const speeds = new Set(choices.map((c) => c.reading.attackSpeed));
  for (const speed of speeds) {
    const ratio = motionTimeRatio(base.attackSpeed, speed);
    const names = choices
      .filter((c) => c.reading.attackSpeed === speed)
      .map((c) => c.label)
      .join("·");
    if (ratio)
      lines.push(
        names +
          " 기준 공속에 비례하는 구간의 시전 시간은 " +
          (ratio === 1
            ? "동일해요."
            : Math.abs(100 * (ratio - 1)).toFixed(2) +
              "% " +
              (ratio > 1 ? "늘어나요." : "줄어들어요.")),
      );
  }
  if (/사이클|시전|모션|몇\s*초|적필|적룡필살/.test(question)) {
    const omit = /(?:적필|적룡필살).{0,6}(?:미포함|제외|빼|없이)/.test(
      question,
    );
    const distinct = [...new Set(rows.map(({ reading }) => Math.min(140, reading.attackSpeed)))];
    lines.push(repeatTimes(base, distinct, omit));
  }
  const original = base.grid === "222" && sample?.(profile, raid);
  if (original && sample && choices.length) {
    const basis = settingBasis(original, statedCpm(question));
    const byRate = await Promise.all(
      choices.map(async (c) => {
        const run = sample(c.profile, raid);
        if (!run) return;
        if (
          effectiveAttackSpeedChanged(base.attackSpeed, c.reading.attackSpeed)
        )
          return comparisonRows(original, run, basis, signal);
        return basis.rates.map((rate) => ({
          sample: run.simulate(rate),
          threshold: undefined,
        }));
      }),
    );
    const headers = ["적룡포", "현재", ...choices.map((c) => c.label)];
    const table = basis.rates.map((rate, i) => {
      const current = original.simulate(rate);
      const values = byRate.map((set) => {
        const row = set?.[i];
        if (!row?.sample) return "미확인";
        const t = row.threshold;
        return (
          amount(row.sample.dps) +
          (t
            ? " / " +
              (t.first != null && !t.dip && original.fractional
                ? t.first.toFixed(2)
                : t.label)
            : "")
        );
      });
      return (
        "| " +
        [
          rate.toFixed(2) + " CPM",
          current ? amount(current.dps) : "미확인",
          ...values,
        ].join(" | ") +
        " |"
      );
    });
    lines.push(
      "**적룡포 CPM 비교** · " + describeBasis(basis),
      [
        "| " + headers.join(" | ") + " |",
        "|" + "---|".repeat(headers.length),
        ...table,
      ].join("\n"),
    );
    if (byRate.some((set) => set?.some((r) => r.threshold)))
      lines.push(
        "변경안의 DPS 뒤 숫자는 현재 DPS를 처음 넘는 목표 CPM이에요. 모션 변화만으로 실제 CPM을 예측할 수는 없어요.",
      );
    if (/사이클|몇\s*초/.test(question) && base.motion?.cycle?.paired)
      lines.push(
        "적룡포를 턴마다 한 번 쓰면 " +
          basis.rates
            .map(
              (rate) =>
                rate.toFixed(2) +
                " CPM에서 평균 " +
                (60 / rate).toFixed(2) +
                "초",
            )
            .join(", ") +
          " 간격이에요. 대기와 이동을 포함한 가정이에요.",
      );
  }
  return { answer: lines.join("\n\n"), choices, complete: !errors.length };
}
