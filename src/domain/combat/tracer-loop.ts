import type { CharacterProfile as Profile } from "../character/character-mapper.ts";
import {
  applyPlan,
  engraving,
  kietPlan,
  plans,
  planStyle,
  type Plan,
} from "./tracer-build.ts";
import {
  basic,
  catalog,
  slots,
  type Grid,
  type Interpretation,
  type TracerStyle,
} from "./tracer-grid.ts";
import {
  calculateTracer,
  kietSequence,
  kietSections,
  orderedShot,
  tracerStats,
  type Shot,
} from "./tracer.ts";
import { changePoints, gemUpgrades, pointMoves } from "./upgrade-options.ts";

export const presetPlans = [kietPlan, ...plans];
export const presetName = (plan: Plan) =>
  (planStyle(plan) === "퀘이사 프로토콜" ? "퀘이사 " : "셀레 ") +
  plan.id +
  (plan === kietPlan ? " 불굴" : plan === plans[0] ? " 동시 탄착" : "");

// Previously saved cycles use the old display names as storage suffixes.
export const cycleStorageSuffix = (plan?: Plan) =>
  !plan
    ? "custom"
    : plan === kietPlan
      ? "셀레 111 키엇"
      : plan === plans[0]
        ? "셀레 111 공략"
        : presetName(plan);

function hasSlamTripod(p: Profile, slot: number) {
  const name = p.raw.skills
    ?.find((s) => s.Name === "애로우 슬램")
    ?.Tripods?.find((t) => t.Tier === 1 && t.Slot === slot)?.Name;
  return (
    !!name &&
    !!p.skills
      .find((s) => s.name === "애로우 슬램")
      ?.tripods.some((t) => t.name === name)
  );
}

export function tracerPresetGroups(p: Profile, style: TracerStyle, grid: Grid) {
  const sameStyle = presetPlans.filter((plan) => planStyle(plan) === style);
  const recommended = sameStyle.filter((plan) =>
    slots.every((key) => grid[key]?.name === catalog[style][key][plan.index]),
  );
  if (recommended.length > 1 && hasSlamTripod(p, 3)) recommended.reverse();
  const others = [
    ...sameStyle.filter((plan) => !recommended.includes(plan)),
    ...presetPlans.filter((plan) => planStyle(plan) !== style),
  ];
  return { recommended, others };
}

export function rotationGaps(p: Profile, plan: Plan, grid: Grid) {
  return [
    ...new Set(
      presetSequence(p, plan, grid)
        .filter(
          (s) =>
            s.hit !== false &&
            s.name !== "궁니르" &&
            s.name !== "이그니션 드로우" &&
            s.bow !== "퀘이사 보우" &&
            (s.level ?? 0) < 4,
        )
        .map((s) => s.name),
    ),
  ];
}

// Detect only a fully matching core trio and equipped normal skills. Never reallocate a searched profile.
export function detectRotation(p: Profile, style: TracerStyle, grid: Grid) {
  return tracerPresetGroups(p, style, grid).recommended.find((plan) => {
    if (plan === kietPlan && !hasSlamTripod(p, 1)) return false;
    return !rotationGaps(p, plan, grid).length;
  });
}
export const defaultAnchor = (style: TracerStyle) =>
  style === "셀레스티얼 보우" ? "이그니션 드로우" : "스텔라 트레이스";
export const defaultPolicy = {
  estimateBoss: true,
  gungnir: "product",
  shooter: "skill",
  chain: "total",
} as const;
export type TracerPolicy = Interpretation & { estimateBoss?: boolean };
export const sectionNames = (plan: Plan | undefined, style: TracerStyle) =>
  style === "퀘이사 프로토콜"
    ? ["변신 진입", "퀘이사 보우", "일반 스킬"]
    : plan?.id === 333
      ? ["궁니르 · 첫 턴", "두 번째 턴", "다음 궁니르 준비"]
      : kietSections;

// Inven 6591/313 (12/25 revision), 6591/772. Keep the order in skill names,
// never depend on the player's actual bindings or the API array order.
export function presetSequence(
  p: Profile,
  plan: Plan,
  grid: Grid,
  photons = 120,
): Shot[] {
  const group = (section: number, names: string[]) =>
    names.map((name) => orderedShot(p, name, section));
  if (plan.guide === 285) return kietSequence(p);
  if (plan.guide === 313) {
    const turn = [
      "체이싱 볼트",
      "트라이 벡터",
      "퓨실레이드",
      "블리츠 샷",
      "스텔라 트레이스",
      "체이싱 볼트",
      "퓨실레이드",
    ];
    return [
      ...group(0, [
        "블리츠 샷",
        "궁니르",
        ...turn,
        "이그니션 드로우",
        "블리츠 샷",
        "애로우 슬램",
        "크로스컷",
      ]),
      ...group(1, turn),
      ...group(2, ["블리츠 샷", "애로우 슬램", "크로스컷"]),
    ];
  }
  const q = "퀘이사 : 체이싱 글로우",
    w = "퀘이사 : 레조넌스 홀",
    e = "퀘이사 : 디바이드 스톰";
  const pattern =
    plan.id === 222
      ? [basic]
      : plan.id === 333
        ? [basic, q, basic, w, basic, q, basic, e]
        : [q, w, q, e];
  const data = tracerStats(p, planStyle(plan)).effects.quasar;
  // Fixed, editable comparison budget. Never infer gauge gain from normal attacks.
  const moon = grid.달;
  const bow: string[] = [];
  let left = Math.min(data.max, Math.max(0, photons));
  while (left > 0) {
    const name = pattern[bow.length % pattern.length];
    const bonus =
      moon &&
      moon.point >= 17 &&
      moon.name ===
        (name === basic ? "애프터버너 - 알파" : "애프터버너 - 오메가")
        ? 2
        : 0;
    const cost =
      (name === basic ? data.basicCost + data.extraCost : data.skillCost) +
      bonus;
    if (!cost || cost > left) break;
    bow.push(name);
    left -= cost;
  }
  const normal =
    plan.id === 222
      ? [
          "멀티 샷",
          "체이싱 볼트",
          "크로스컷",
          "레조넌스 볼트",
          "피어싱 게일",
          "볼트 스톰",
          "크로스컷",
          "롤링 스파이럴",
          "멀티 샷",
          "볼트 스톰",
          "스텔라 트레이스",
          "체이싱 볼트",
          "멀티 샷",
          "레조넌스 볼트",
        ]
      : [
          "멀티 샷",
          "체이싱 볼트",
          "스텔라 트레이스",
          "레조넌스 볼트",
          "피어싱 게일",
          "볼트 스톰",
          "블리츠 샷",
          "롤링 스파이럴",
          "멀티 샷",
          "볼트 스톰",
          "멀티 샷",
          "체이싱 볼트",
        ];
  // Start in shifted form so Aurora stacks reach Stella within the same loop.
  return [
    ...group(0, ["퀘이사 시프트"]),
    ...group(1, bow),
    ...group(2, normal),
  ];
}

type Rows = ReturnType<typeof calculateTracer>["rows"];
// Keep the report on the same per-cast values as calculateTracer. A counted
// row stores damage for one cast, even when the user entered many uses.
export function tracerDamageReport(shots: Shot[], rows: Rows) {
  const totals = new Map<
    string,
    {
      count: number;
      totalDamage: number;
      hits: number;
      fate: number;
      weakness: number;
    }
  >();
  const missing = new Set<string>();
  shots.forEach((shot, i) => {
    const count = shot.uses ?? 1;
    if (!count) return;
    const row = rows[i];
    if (row?.damage == null) {
      missing.add(shot.name);
      return;
    }
    const entry = totals.get(shot.name) ?? {
      count: 0,
      totalDamage: 0,
      hits: 0,
      fate: 0,
      weakness: 0,
    };
    entry.count += count;
    entry.totalDamage += row.damage * count;
    if (shot.hit !== false) {
      entry.hits += count;
      if (row.changes.incomingCrit > 1) entry.weakness += count;
    }
    if (row.fate) entry.fate += count;
    totals.set(shot.name, entry);
  });
  return {
    missing: [...missing],
    rows: missing.size
      ? []
      : Array.from(totals, ([skillName, t]) => ({
          skillName,
          count: t.count,
          totalDamage: t.totalDamage,
          metrics: [t.hits + "회", t.weakness + "회", t.fate + "회"] as [
            string,
            string,
            string,
          ],
        })),
  };
}

export function loopClock(rows: Rows, anchor: string) {
  const counts = new Map<string, number>();
  const reset = new Set(rows.map((row) => row.changes.reset).filter(Boolean));
  for (const row of rows)
    counts.set(row.cast.name, (counts.get(row.cast.name) ?? 0) + 1);
  const choices = rows.filter(
    (r) =>
      counts.get(r.cast.name) === 1 &&
      r.cast.bow !== "퀘이사 보우" &&
      r.cooldown != null &&
      r.cooldown > 0 &&
      !reset.has(r.cast.name),
  );
  const target = choices.find((r) => r.cast.name === anchor);
  if (!target) return { choices, seconds: null, limiter: "", base: null };
  let limit = target.cooldown!,
    limiter = anchor;
  // In a repeating loop, even charged skills have to recover all spent charges.
  // A reset handles one extra use, not the base recharge of the skill.
  for (const r of rows) {
    if (!r.cooldown || r.cast.bow === "퀘이사 보우") continue;
    const name = r.cast.name;
    const resets = reset.has(name)
      ? rows.filter((x) => x.changes.reset === name).length
      : 0;
    const min = r.cooldown * Math.max(0, counts.get(name)! - resets);
    if (min > limit + 1e-6) {
      limit = min;
      limiter = name;
    }
  }
  return {
    choices,
    base: target.cooldown,
    seconds: Math.ceil(limit * 1000) / 1000,
    limiter,
  };
}

export type RunOptions = {
  style: TracerStyle;
  grid: Grid;
  shots: Shot[];
  anchor: string;
  duration: number;
  policy: TracerPolicy;
  attack?: number;
};
export function evaluateLoop(
  p: Profile,
  o: RunOptions,
  stats = tracerStats(p, o.style),
) {
  const { style, grid, shots, anchor, duration, policy, attack } = o;
  const manual = !anchor;
  const valid =
    shots.length > 0 &&
    (!manual || duration > 0) &&
    shots.every(
      (s, i) =>
        s.at >= 0 &&
        (!manual ? s.at === 0 : s.at < duration) &&
        (!i || s.at >= shots[i - 1].at),
    );
  const result = valid
    ? calculateTracer(
        attack == null
          ? stats
          : { ...stats, common: { ...stats.common, attack } },
        style,
        grid,
        shots,
        manual ? duration : 1,
        policy,
      )
    : null;
  const clock = loopClock(result?.rows ?? [], anchor);
  const seconds = manual ? duration : clock.seconds;
  const dps =
    result?.total != null && seconds && seconds > 0
      ? result.total / seconds
      : null;
  return { clock, seconds, dps, result: result ? { ...result, dps } : null };
}

export function comparablePresetClock(options: RunOptions) {
  return (
    options.anchor === defaultAnchor(options.style) &&
    options.shots.length > 0 &&
    options.shots.every((s) => s.uses == null && s.section != null)
  );
}

export function comparePlans(
  original: Profile,
  p: Profile,
  grid: Grid,
  policy: TracerPolicy,
  photons: number,
  attack?: number,
) {
  return presetPlans
    .map((plan) => {
      const { profile, grid: next } = applyPlan(original, p, plan, grid);
      const style = planStyle(plan);
      const shots = presetSequence(profile, plan, next, photons);
      const run = evaluateLoop(profile, {
        style,
        grid: next,
        shots,
        anchor: defaultAnchor(style),
        duration: 0,
        policy,
        attack,
      });
      const pending = [
        ...new Set(run.result?.rows.flatMap((x) => x.pending) ?? []),
      ];
      const missing = profile.engravingDetails
        .filter((x) => !x.level)
        .map((x) => x.name);
      const unused = profile.gems
        .filter((g) => g.skill && !shots.some((s) => s.name === g.skill))
        .map((g) => g.skill + " " + g.slot);
      return { plan, ...run, missing, pending, unused };
    })
    .sort((a, b) => (b.dps ?? -1) - (a.dps ?? -1));
}

export function tracerUpgrades(
  original: Profile,
  p: Profile,
  options: RunOptions,
  tool: "특성 1P" | "보석 효율",
) {
  const list =
    tool === "특성 1P"
      ? pointMoves(p)
      : gemUpgrades(original, p.gems, 0).map((g) => ({
          label: g.label,
          profile: { ...p, gems: g.inventory },
        }));
  return list
    .flatMap((item) => {
      const { dps, seconds } = evaluateLoop(item.profile, options);
      return dps == null ? [] : [{ ...item, score: dps, seconds }];
    })
    .sort((a, b) => b.score - a.score);
}

export function optimizeLoop(
  original: Profile,
  p: Profile,
  options: RunOptions,
) {
  // Coordinate search. Keep primary stats, equipment, books, skill choices and inventory.
  const start = evaluateLoop(p, options);
  if (!start.dps) return null;
  let best = {
    profile: p,
    dps: start.dps,
    seconds: start.seconds!,
    changes: [] as string[],
  };
  let tested = 0;
  function consider(profile: Profile, changes: string[]) {
    const scored = evaluateLoop(profile, options);
    tested++;
    if (scored.dps != null && scored.dps > best.dps + 1e-5)
      best = { profile, dps: scored.dps, seconds: scored.seconds!, changes };
  }
  const points = p.arkPassive.stats ?? [];
  const swift = points.find((x) => x.name === "신속"),
    power = points.find((x) => x.name === "기량");
  if (swift?.level != null && power?.level != null) {
    const total = swift.level + power.level;
    for (let n = Math.max(0, total - 16); n <= Math.min(16, total); n++) {
      if (n === swift.level) continue;
      consider(
        changePoints(changePoints(p, swift.id, n), power.id, total - n),
        ["신속 " + n + "P · 기량 " + (total - n) + "P"],
      );
    }
  }
  const statsBest = best;
  const books = statsBest.profile.engravingDetails;
  const slots = books.map((x) => x.enhanceLevel ?? 0);
  const seen = new Set<string>();
  // All distinct permutations, including duplicate upgrades.
  function assign(left: number[], order: number[]) {
    if (!left.length) {
      const key = order.join();
      if (key === slots.join() || seen.has(key)) return;
      seen.add(key);
      const rows = books.map((b, i) =>
        order[i] === slots[i]
          ? b
          : engraving(original, b.name, b.apiLevel ?? b.level ?? 0, order[i]),
      );
      if (rows.some((x) => !x.description)) return;
      consider({ ...statsBest.profile, engravingDetails: rows }, [
        ...statsBest.changes,
        rows
          .filter((_, i) => order[i] !== slots[i])
          .map((x) => x.name + " +" + x.enhanceLevel)
          .join(" · "),
      ]);
      return;
    }
    for (const n of new Set(left)) {
      const remaining = left.slice();
      remaining.splice(left.indexOf(n), 1);
      assign(remaining, [...order, n]);
    }
  }
  if (slots.length <= 5) assign(slots, []);
  for (const type of ["피해", "가속"]) {
    const prior = best;
    const inventory = prior.profile.gems;
    for (const [i, a] of inventory.entries()) {
      if (!a.skill || a.slot !== type || !a.level) continue;
      for (const [j, b] of inventory.entries()) {
        if (
          j <= i ||
          b.slot !== type ||
          !b.skill ||
          !b.level ||
          a.level === b.level
        )
          continue;
        const gems = inventory.map((g, k) =>
          k === i
            ? { ...b, skill: a.skill, id: a.id }
            : k === j
              ? { ...a, skill: b.skill, id: b.id }
              : g,
        );
        const skills = prior.profile.skills.map((s) => ({
          ...s,
          gems: gems.filter((g) => g.skill === s.name),
        }));
        consider({ ...prior.profile, gems, skills }, [
          ...prior.changes,
          type + " 보석 " + a.skill + " ↔ " + b.skill,
        ]);
      }
    }
  }
  return { ...best, tested, before: start.dps };
}
