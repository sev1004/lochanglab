import type { WaitWindow } from "./consult-wait-cycle.ts";
import { waitTiming, type WaitInput } from "./consult-wait-timing.ts";
export {
  asksWait,
  waitRequest,
  type WaitTopic,
} from "./consult-wait-timing.ts";

export type TurnCheck = (
  input: WaitInput,
  signal: AbortSignal,
  requested?: number,
) => Promise<string | null>;
export const waitQuestion =
  "청룡진 턴에 유성 후 X를 눌렀는데 적필 쿨이 2~3초 남으면 기다릴까?";
export type TurnHit = (
  skill: "적룡포" | "적룡필살",
  blue: boolean,
  x: boolean,
) => number;
export function waitCases(hit: TurnHit) {
  const now = hit("적룡포", true, true);
  const late = hit("적룡필살", false, false);
  const boosted = hit("적룡필살", true, true);
  const after = hit("적룡포", false, false);
  const expired = hit("적룡필살", false, true);
  const buffed = hit("적룡포", true, false);
  const filler = hit("적룡필살", true, false);
  if (
    ![now, late, boosted, after, expired, buffed, filler].every(
      (n) => Number.isFinite(n) && n > 0,
    )
  )
    return null;
  // Only the first hit consumes the already-armed X. Do not grant a second X on the next skill.
  return [
    {
      label: "두 발 모두 청룡진 안에 적중",
      now: now + filler,
      wait: boosted + buffed,
    },
    {
      label: "첫 타까지만 청룡진 유지",
      now: now + late,
      wait: boosted + after,
    },
    {
      label: "즉시 쓰면 첫 타만 청룡진, 기다리면 두 발 모두 버프 종료 후 적중",
      now: now + late,
      wait: expired + after,
    },
    {
      label: "즉시 쓰면 두 발 모두 청룡진, 기다리면 적필만 청룡진",
      now: now + filler,
      wait: boosted + after,
    },
    { label: "기다리다 적룡포 1회 손실", now: now + late, wait: boosted },
    {
      label: "바로 쓰면 적필을 놓치고, 기다리면 적필만 적중",
      now,
      wait: boosted,
    },
    { label: "기다리다 보스가 사라져 둘 다 놓침", now, wait: 0 },
  ];
}
type TimingContext = {
  attackSpeed: number;
  dragonGem?: number | null;
  meteorGem?: number | null;
  recorded?: number | null;
};
const duration = (values: number[]) =>
  [...new Set(values.map((v) => +v.toFixed(3)))].join("~") + "초";
const fmt = (v: number, digits = 2) =>
  (Math.abs(v) / 1e8).toFixed(digits) + "억";
const winner = (v: number, digits = 2) =>
  fmt(v, digits) === fmt(0, digits)
    ? "거의 동률"
    : (v > 0 ? "적필 대기" : "즉시 적룡포") + " +" + fmt(v, digits);

function timingLines(input: WaitInput, context: TimingContext) {
  const sample = waitTiming(input);
  const gem = (level?: number | null) =>
    level === null ? "레벨 미확인" : level == null ? "없음" : level + "레벨";
  const lines = [
    `**대기 시간** · 공속 ${context.attackSpeed.toFixed(2)}% · 가속 보석 유성 ${gem(context.meteorGem)} / 적룡포 ${gem(context.dragonGem)}`,
  ];
  if (!sample) {
    const cd = input.cooldown
      ? `표시된 ${duration(input.cooldown)}를`
      : "남은 쿨을";
    lines.push(
      `유성이나 적룡포를 쓰는 동안에도 적필 쿨이 줄어요. ${cd} 전부 손실로 보지 마세요. 유성 잔여 시간과 적룡포 모션을 초로 입력하면 두 스킬을 마치는 시점도 비교할 수 있어요.`,
    );
  } else {
    lines.push(
      `입력한 적필 쿨 ${duration(sample.cooldown)}에서 유성 잔여 ${input.meteorLeft}초를 빼면 대기는 **${duration(sample.waiting)}**예요.`,
    );
    if (sample.pairDelay)
      lines.push(
        `적룡포 모션 ${input.dragonLock}초 동안에도 적필 쿨이 돌아요. 두 스킬을 마치는 시점의 차이는 **${duration(sample.pairDelay)}**예요.`,
      );
    if (sample.dragonShift)
      lines.push(
        `적필 모션 ${input.finisherLock}초를 포함하면 적룡포는 **${duration(sample.dragonShift)}** 늦게 시작해요.`,
      );
  }
  return lines;
}

function windowLines(
  window: WaitWindow,
  input: WaitInput,
  recorded?: number | null,
  comparison?: WaitWindow,
  basis?: string,
) {
  const { target, fractional, now } = window;
  const rate = (v: number) => v.toFixed(2) + " CPM";
  const reference = fractional
    ? rate(target)
    : `목표 ${rate(target)} · 적룡포 ${now.count}회`;
  const lines = [
    "**다음 턴까지 고려하면**" + (basis ? " · " + basis : ""),
    `즉시 적룡포만 청룡진을 받는 경우${comparison ? "" : "("+reference+")"}와 비교했어요. 적필 쿨 ${now.seconds.toFixed(2)}초 동안 조우 순서를 한 번 바꿨어요.`,
  ];
  for (const group of [window, ...(comparison ? [comparison] : [])]) {
    const {target, now, bands} = group;
    if (comparison) lines.push("기준 " + rate(target) + (fractional ? "" : " · 적룡포 " + now.count + "회"));
    for (const band of bands) {
      const label =
        band.blue === 1 ? "대기 후 적필만 청룡진" : "대기 중 청룡진 종료";
      let result = "같은 횟수에서 " + winner(band.sameRate.dps - now.dps, 3);
      if (band.lowest != null && band.minCount != null) {
        const cpmRange =
          band.lowest === target
            ? rate(target)
            : band.lowest.toFixed(2) + "~" + rate(target);
        const uses =
          band.minCount === now.count
            ? now.count
            : band.minCount + "~" + now.count;
        result =
          (fractional ? cpmRange : `적룡포 ${uses}회`) + " 유지 시 대기 우위";
      }
      const observed =
        band.after && input.afterCpm != null
          ? ` · ${rate(input.afterCpm)}일 때 ${winner(band.after.dps - now.dps, 3)} DPS`
          : "";
      lines.push(`- ${label} → **${result}**${observed}`);
    }
  }
  if (recorded != null)
    lines.push(
      `전분은 ${rate(recorded)}이에요. 기록만으로 두 순서의 사용 횟수를 구분할 수 없어요.`,
    );
  lines.push(
    (fractional
      ? "0.01 CPM씩 낮추며 반복 턴 전체를 다시 계산했어요. "
      : "정수 횟수 기준이에요. ") +
      "모션이나 대기 시간을 CPM에서 다시 빼지 않았어요.",
  );
  return lines;
}

export function describeWait(
  hit: TurnHit,
  input: WaitInput,
  context: TimingContext,
  window: WaitWindow | null,
  reason?: string,
  comparison?: WaitWindow,
  basis?: string,
) {
  const cases = waitCases(hit);
  if (!cases) return null;
  const firstOnly = cases[1],
    lostDragon = cases[4];
  const verdict = `첫 스킬에만 청룡진이 남는 조건이에요. 양쪽 모두 두 발을 맞히면 **${winner(firstOnly.wait - firstOnly.now)}**, 대기할 때만 적룡포 한 발을 놓치면 **${winner(lostDragon.wait - lostDragon.now)}**이에요.`;
  const whenUnsafe =
    "기다리는 사이 보스가 사라질 것 같으면 지금 적룡포를 쓰세요.";
  if (input.brief && input.afterCpm == null) {
    return [
      "남은 쿨만으로 결정을 나누긴 어려워요. " + whenUnsafe,
      verdict,
    ].join("\n");
  }
  return [
    "**청룡진 턴 · 유성 직후 연가심공**",
    verdict,
    whenUnsafe + " 연가심공은 다음 스킬 한 번만 적용돼요.",
    "",
    "**이번 두 스킬의 합산 피해**",
    `- 첫 스킬만 청룡진 → 즉시 ${fmt(firstOnly.now)} / 대기 ${fmt(firstOnly.wait)}`,
    "- 두 발 모두 청룡진 → " + winner(cases[0].wait - cases[0].now),
    "- 기다리는 사이 청룡진 종료 → " +
      winner(cases[2].wait - cases[2].now) +
      " (즉시 사용 시 첫 발만 적용)",
    "",
    ...timingLines(input, context),
    "",
    ...(window
      ? windowLines(window, input, context.recorded, comparison, basis)
      : [
          reason ??
            "현재 사이클에서는 두 순서의 횟수를 검증할 수 없어 이번 두 스킬만 비교했어요.",
        ]),
  ].join("\n");
}
