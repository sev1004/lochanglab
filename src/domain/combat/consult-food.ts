import type { CharacterProfile } from "../character/character-mapper.ts";
import type { Inspect } from "../../app/setting-advisor.tsx";
import type { Analysis } from "../../lib/consult-analysis.ts";
import { motionTimeRatio } from "../../data/cycle-frames.ts";
import { attackFoods } from "./part-two-attack.ts";
import { statTransfer } from "./consult-opportunity.ts";
import { namedBooks } from "./consult-allocation.ts";
import { meets222SpeedFloor, type Change } from "./free-optimizer.ts";
import {
  effectiveAttackSpeedChanged,
  type RaidSpeedPolicy,
} from "./consult-speed.ts";
import {
  comparisonRows,
  settingBasis,
  type SettingSampler,
} from "./consult-setting-cpm.ts";

type Food = NonNullable<Analysis["food"]>;
type Reading = NonNullable<ReturnType<Inspect>>;
const labels: Record<Food, string> = {
  none: "요리 없음",
  blessing: "축복(공속 +3%)",
  wine: "와인(이속 +3%)",
  azena: "아제나",
  skewer: attackFoods.skewer.effect,
  specialSkewer: attackFoods.specialSkewer.effect,
  steak: attackFoods.steak.effect,
};
const banquets = { none: 0, basic: 4, vip: 5 } as const;

// Explicit destinations also work when the planner is unavailable. Do not use
// the food mentioned before '대신' as the new food.
export function foodRequest(question: string, analysis?: Analysis) {
  const q = question.replace(/\s/g, "");
  const target = q.split(/대신(?:에)?|→|->/).at(-1)!;
  const named: Food | undefined =
    /(?:요리|음식)(?:를|을)?(?:없이|빼|제외|해제)/.test(target)
      ? "none"
      : /(?:공속|공격속도)(?:3%)?(?:음식|요리)|축복(?:요리|음식|으로)/.test(
            target,
          )
        ? "blessing"
        : /(?:이속|이동속도)(?:3%)?(?:음식|요리)|와인(?:으로|먹)/.test(target)
          ? "wine"
          : /(?:무공|무기공격력)(?:요리|음식)?2%|특선.*꼬치/.test(target)
            ? "specialSkewer"
            : /(?:무공|무기공격력)(?:요리|음식)?1%|진미.*꼬치/.test(target)
              ? "skewer"
              : /채끝.*(?:정식|스테이크)/.test(target)
                ? "steak"
                : undefined;
  const swap =
    /대신|교체|바꾸|바꿔|변경|먹으|먹고|먹으면|빼|제외|없이|해제|→|->/.test(q);
  const explicit = /대신|→|->/.test(q) && !!named;
  const food = explicit
    ? named
    : (analysis?.food ?? (!analysis && swap ? named : undefined));
  const banquet =
    analysis?.banquet ??
    (!analysis && swap && /VIP만찬/i.test(target)
      ? "vip"
      : !analysis && swap && /기본만찬/.test(target)
        ? "basic"
        : undefined);
  if (
    !food &&
    !banquet &&
    !/(?:음식|요리)(?:를|을|으로|로)?(?:교체|바꾸|바꿔|변경|먹으|먹고|먹으면|빼|제외|없이|해제)/.test(
      q,
    )
  )
    return;
  const move = statTransfer(
    q.replace(/대신|같이|동시|실전/g, "").replace(/낮추|낮춰/g, "줄이"),
  );
  const from = move?.from ?? analysis?.fromStat;
  const to = move?.to ?? analysis?.toStat;
  const points =
    move?.points ??
    (/최적|조율|어느정도|몇[포pP]|얼마나빼/.test(q) &&
    !/\d+(?:[pP]|포인트)/.test(q)
      ? undefined
      : (analysis?.points ?? undefined));
  return { food, banquet, from, to, points };
}

const speed = (n: number) => Math.min(140, n).toFixed(2) + "%";
const signed = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2) + "%";
const dps = (n: number) => (n / 1e8).toFixed(3) + "억";
const point = (p: CharacterProfile, name: string) =>
  p.arkPassive.stats?.find((s) => s.name === name)?.level;
function motion(a: number, b: number) {
  const ratio = motionTimeRatio(a, b);
  return ratio == null ? "—" : signed((ratio - 1) * 100);
}
type Request = NonNullable<ReturnType<typeof foodRequest>>;
type Row = {
  profile: CharacterProfile;
  reading: Reading;
  label: string;
  eligible: boolean;
};

export async function foodComparison(input: {
  request: Request;
  question: string;
  analysis?: Analysis;
  profile: CharacterProfile;
  base: Reading;
  changes: Change[];
  inspect: Inspect;
  raid: RaidSpeedPolicy;
  sample?: SettingSampler;
  signal: AbortSignal;
}) {
  const {
    request,
    question,
    analysis,
    profile,
    base,
    changes,
    inspect,
    raid,
    sample,
    signal,
  } = input;
  const { food, banquet, from, to, points } = request;
  const q = question.replace(/\s/g, "");
  const stop = (reason: string) => ({
    error: reason + " 일부 조건만 계산해서 최적안으로 추천하지 않았어요.",
  });
  if (!profile.partTwo || base.food == null || (!food && !banquet))
    return stop("교체할 요리나 만찬을 확인하지 못했어요.");
  if (
    (from ||
      to ||
      /(?:신속|특화|기량|치명(?!타)).{0,8}(?:낮|줄|옮|올|빼|내리|배분|조율)/.test(
        q,
      )) &&
    !(from && to)
  )
    return stop("옮길 특성 두 가지를 확인하지 못했어요.");
  if (
    /(?:공속|공격속도)(?!3%)\d+%(?:음식|요리)/.test(q) ||
    /(?:보석|트포|코어|백어택).{0,10}(?:교체|바꾸|바꿔|변경)/.test(q)
  )
    return stop("해당 음식 수치나 추가 변경 조건은 비교할 수 없어요.");
  const edited = { ...profile.partTwo };
  if (food) edited.food = food;
  if (banquet) edited.banquetPercent = banquets[banquet];
  if (
    (edited.attackSpeed != null &&
      (food === "blessing" || base.food === "blessing" || banquet)) ||
    (edited.moveSpeed != null &&
      (food === "wine" || base.food === "wine" || banquet))
  )
    return stop(
      "속도 직접 입력값이 고정돼 있어 음식의 속도 변화를 반영할 수 없어요.",
    );
  const attackEdit =
    (banquet != null && banquets[banquet] !== base.banquet) ||
    (food &&
      food !== base.food &&
      [food, base.food].some(
        (f) => f === "azena" || Object.hasOwn(attackFoods, f),
      ));
  if (attackEdit && (edited.attack != null || edited.baseAttack != null))
    return stop(
      "공격력 직접 입력값이 고정돼 있어 음식 교체를 반영할 수 없어요.",
    );
  const policy = { ...raid, meal: banquet ? banquet !== "none" : raid.meal };
  let candidate: CharacterProfile = {
    ...profile,
    partTwo: edited,
    support: policy.support ? profile.support : undefined,
  };
  const notes = [
    food && food !== base.food
      ? labels[base.food] + " → " + labels[food]
      : labels[base.food] + " 유지",
  ];
  if (banquet)
    notes.push(
      banquet === "vip"
        ? "VIP 만찬"
        : banquet === "basic"
          ? "기본 만찬"
          : "만찬 제외",
    );
  if (!policy.support) notes.push("서폿 제외");
  if (!policy.meal) edited.banquetPercent = 0;
  const worn = profile.engravingDetails.map((e) => e.name);
  const books = namedBooks(q);
  const oldBook = analysis?.fromBook ?? books.find((b) => worn.includes(b));
  const newBook = analysis?.toBook ?? books.find((b) => !worn.includes(b));
  if (analysis?.includeSlots && !analysis.toBook)
    return stop("요리와 전체 각인 슬롯 재배치를 함께 비교할 수 없어요.");
  if (
    newBook ||
    analysis?.fromBook ||
    /각인.{0,6}(?:교체|변경|바꾸|바꿔)/.test(q)
  ) {
    const swap = changes.find(
      (c) =>
        c.book === newBook &&
        c.group === "각인" &&
        c.from === oldBook &&
        c.slot != null &&
        (analysis?.slot == null ||
          profile.engravingDetails[c.slot]?.enhanceLevel === analysis.slot),
    );
    if (!swap || !newBook)
      return stop("요청한 각인 교체와 슬롯 조건을 적용할 수 없어요.");
    candidate = swap.apply(candidate);
    if (
      !candidate.engravingDetails.some(
        (e) =>
          e.name === newBook &&
          (analysis?.level == null ||
            (e.apiLevel ?? e.level) === analysis.level),
      )
    )
      return stop("각인서 단계를 확인할 수 없어요.");
    notes.push(swap.text);
  }
  const steps: (Change | undefined)[] = [];
  const allocation = (p: CharacterProfile) =>
    from && to ? point(p, from) + " / " + point(p, to) : "유지";
  if (!points) steps.push(undefined);
  if (from && to) {
    const start = point(profile, from),
      end = point(profile, to);
    if (start == null || end == null || from === to)
      return stop("현재 특성 배분을 확인할 수 없어요.");
    const max = Math.min(start, 16 - end);
    if (points != null && (points < 1 || points > max))
      return stop("요청한 포인트가 보유량 또는 16P 한도를 벗어나요.");
    for (let n = points ?? 1; n <= (points ?? max); n++) {
      const change = changes.find(
        (c) =>
          c.group === "특성" &&
          c.from === from &&
          c.to === to &&
          c.points === n,
      );
      if (!change) return stop("이 특성 이동에 필요한 후보가 누락됐어요.");
      steps.push(change);
    }
  }
  const rows: Row[] = [];
  for (const step of steps) {
    const p = step ? step.apply(candidate) : candidate;
    const reading = inspect(p, undefined, policy, undefined, true);
    if (
      !reading ||
      !Number.isFinite(reading.dps) ||
      reading.dps <= 0 ||
      reading.food !== (food ?? base.food) ||
      (banquet && reading.banquet !== banquets[banquet])
    )
      return stop("요리와 특성을 함께 반영한 결과를 확인할 수 없어요.");
    if (
      attackEdit &&
      (base.attack == null ||
        reading.attack == null ||
        (base.attack === reading.attack && !newBook))
    )
      return stop("공격력 변화가 확인되지 않아 무공 손익을 계산할 수 없어요.");
    const eligible =
      base.grid !== "222" ||
      meets222SpeedFloor(profile, p, {
        attackSpeedPercent: reading.attackSpeed,
        moveSpeedPercent: reading.moveSpeed,
      });
    rows.push({ profile: p, reading, label: allocation(p), eligible });
  }
  const rank = [...rows].sort((a, b) => b.reading.dps - a.reading.dps);
  const best = rank.find((r) => r.eligible);
  const cap = rank.find((r) => r.eligible && r.reading.attackSpeed >= 140);
  const delta = (r: Pick<Row, "reading">) =>
    signed(100 * (r.reading.dps / base.dps - 1));
  const title = from && to ? from + " / " + to + " (P)" : "특성";
  const output = [
    notes.join(" · "),
    rows[0].reading.raidNote,
    best
      ? "**" +
        (best.reading.dps > base.dps
          ? "추천 조건 내 최고 DPS"
          : "현재 유지 권장") +
        "** · " +
        title +
        " " +
        best.label +
        " 기준 " +
        dps(best.reading.dps) +
        " (" +
        delta(best) +
        ")"
      : "변경안이 모두 연격 속도 기준에 미달해 현재 세팅을 권장해요.",
    !rank[0].eligible
      ? "속도 제한 없이 계산한 최고 DPS는 " +
        rank[0].label +
        " (" +
        delta(rank[0]) +
        ")예요."
      : "",
    cap && cap !== best
      ? "공속 140%를 유지하는 변경안 중 최고 DPS는 " +
        cap.label +
        " (" +
        delta(cap) +
        ")예요."
      : "",
    "| " +
      title +
      " | 공속 | 이속 | 공통 쿨감 | DPS | 증감 |\n|---|---|---|---|---|---|\n" +
      [
        { label: "현재 " + allocation(profile), reading: base, eligible: true },
        ...rows,
      ]
        .map((r, i) => {
          const s = r.reading;
          return (
            "| " +
            r.label +
            (r.eligible ? "" : " ※") +
            " | " +
            speed(s.attackSpeed) +
            " | " +
            speed(s.moveSpeed) +
            " | " +
            (s.cooldown == null ? "—" : s.cooldown.toFixed(2) + "%") +
            " | " +
            dps(s.dps) +
            " | " +
            (i ? delta(r) : "—") +
            " |"
          );
        })
        .join("\n"),
    rows.some((r) => !r.eligible)
      ? "※ 신속 감소 후 공속 또는 이속 136% 미만으로 비교에만 포함했어요."
      : "",
    food === "blessing"
      ? "축복은 공속만 올려요. 이속과 신속 쿨감은 회복되지 않아요."
      : "",
    best &&
    effectiveAttackSpeedChanged(base.attackSpeed, best.reading.attackSpeed)
      ? best.label +
        " 기준 공속 영향 모션 시간 " +
        motion(base.attackSpeed, best.reading.attackSpeed) +
        " · DPS와 사용 횟수에 가산하지 않았어요."
      : "",
  ];
  const original = base.grid === "222" && sample?.(profile, raid);
  if (original && sample) {
    const basis = settingBasis(original, analysis?.before ?? undefined);
    const lines: string[] = [];
    let dip = false;
    for (const r of rows) {
      if (!effectiveAttackSpeedChanged(base.attackSpeed, r.reading.attackSpeed))
        continue;
      signal.throwIfAborted();
      const run = sample(r.profile, policy);
      const checks =
        run && (await comparisonRows(original, run, basis, signal));
      if (!checks?.length) continue;
      dip ||= checks.some((c) => c.threshold.dip);
      const cells = checks.map(
        ({ pct, threshold }) =>
          signed(pct) + " / " + (threshold.first?.toFixed(2) ?? "추월 없음"),
      );
      lines.push(
        "| " +
          [
            r.label,
            motion(base.attackSpeed, r.reading.attackSpeed),
            ...cells,
          ].join(" | ") +
          " |",
      );
    }
    if (lines.length) {
      const columns = [
        title,
        "모션 시간",
        ...basis.rates.map((rate) => rate.toFixed(2) + " CPM"),
      ];
      output.push(
        "**적룡포 CPM 비교 · " +
          basis.source +
          "**\n각 칸은 같은 CPM에서 DPS 증감 / 현재 DPS를 처음 넘는 목표 CPM이에요.",
        "| " +
          columns.join(" | ") +
          " |\n|" +
          columns.map(() => "---").join("|") +
          "|\n" +
          lines.join("\n"),
      );
      if (dip)
        output.push("첫 추월 이후 다시 동률이 되거나 뒤처지는 구간이 있어요.");
      if (basis.source === "레이드 가정")
        output.push("레이드 가정은 실측 기록이 아니에요.");
    }
  }
  return { answer: output.filter(Boolean).join("\n\n"), rows };
}
