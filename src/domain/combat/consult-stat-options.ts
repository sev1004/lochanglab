import type { Inspect } from "../../app/setting-advisor.tsx";
import type { CharacterProfile } from "../character/character-mapper.ts";
import {
  cycleFrameData,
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

function repeatTimes(row: Reading, omitFinisher: boolean) {
  const setup = row.motion;
  if (!setup?.cycle) return "반복 순서 미확인";
  const cycle = setup.cycle;
  const entries = cycle.entries.filter(
    (e) => !omitFinisher || e.skillName !== "적룡필살",
  );
  const data = cycleFrameData({
    ...setup,
    attackSpeed: row.attackSpeed,
    cycle: { ...cycle, entries },
  });
  const times = data?.turns
    .filter((t) => t.label.startsWith("반복"))
    .map((t) => {
      const motion = t.projected ?? t;
      if (motion.missing.length)
        return (
          t.label +
          " " +
          (motion.subtotal
            ? "확인분 " + motionSeconds(motion.subtotal) + " · "
            : "") +
          motion.missing.join("·") +
          " 미확인"
        );
      return (
        t.label +
        " " +
        (t.projected ? "약 " : "") +
        motionSeconds(motion.subtotal)
      );
    });
  return times?.join(" / ") || "반복 순서 미확인";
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
          " 기준 공속 영향 모션 시간은 " +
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
    const distinct = rows.filter(
      ({ reading: r }, i) =>
        rows.findIndex((x) => x.reading.attackSpeed === r.attackSpeed) === i,
    );
    lines.push(
      "**" +
        (omit ? "적룡필살 제외 " : "") +
        "반복 모션** · 대기와 전환 제외\n" +
        distinct
          .map(
            ({ reading: r }) =>
              "- 공속 " +
              capped(r.attackSpeed) +
              " · " +
              repeatTimes({ ...r, motion: r.motion ?? base.motion }, omit),
          )
          .join("\n"),
    );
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
