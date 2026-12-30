// 60 fps reference units. Never use a reference row to modify cooldown or cast counts.
export const frameRate = 60;
export const lumeSource = "https://www.youtube.com/watch?v=0czXd3Um_RY&t=32s";
export const sheetSource =
  "https://docs.google.com/spreadsheets/d/1FbnpA6d0Kea6rlkJASrRfLcpkaUikkrZ8PfWxV2YOEs/edit#gid=625865487";
export const guideSource = "https://www.youtube.com/watch?v=5ixj-r0_524&t=394s";

// Sheet row, skill, motion conditions, unaccelerated 140, accelerated 140/130, unaccelerated 130.
// The guide's 청룡진 row is classified separately by the player. E190 only states 140.
export const frameRows = [
  [190, "청룡진", "빠른 준비", null, 36],
  [170, "질풍참", "신속 강화 · 빠른 준비", 27],
  [28, "반월섬", "강풍 베기", 41, 36, 40],
  [90, "맹룡열파", "각성 · 우회 베기 · 빠른 준비", 58, 52, 56],
  [66, "열공참", "초극회전 · 약점 포착", 33, 29, 31],
  [106, "선풍참혼", "강화된 뇌진탕 · 협력 강화 · 빠른 준비", 43, 38, 41],
  [40, "연환섬", "광휘의 창 · 환영섬", 34, 30, 32],
  [52, "청룡출수", "환영 출수 · 빠른 준비", 38, null, null, 41],
  [96, "선풍참혼", "강화된 뇌진탕 · 신속 전진 · 빠른 준비", 63],
  [166, "풍진격", "내려치기 · 약점 포착", 41],
  [162, "풍진격", "대회전 · 약점 포착", 63],
  [154, "회선창", "연속 회전 · 뇌진탕", 81],
  [128, "철량추", "기본", 37],
  [142, "일섬각", "공중 강습", 41],
  [34, "반월섬", "돌격 베기", 97],
  [80, "맹룡열파", "각성 · 추가 베기 · 빠른 준비", 106],
  [84, "맹룡열파", "각성 · 정교한 베기 · 빠른 준비", 134],
  [100, "선풍참혼", "강화된 뇌진탕 · 광휘의 창 · 빠른 준비", 86],
  [112, "선풍참혼", "통제 · 신속 전진 · 빠른 준비", 53],
  [116, "선풍참혼", "통제 · 광휘의 창 · 빠른 준비", 72],
  [120, "선풍참혼", "통제 · 협력 강화 · 빠른 준비", 36],
  [174, "질풍참", "용맹한 행동 · 빠른 준비", 131],
  [178, "질풍참", "전장의 동료 · 빠른 준비", 40],
  [158, "회선창", "연속 회전 · 탁월한 기동성", 81],
  [46, "연환섬", "광휘의 창 · 치명적인 공격", 63],
  [56, "청룡출수", "번개 회전 · 빠른 준비", 156],
  [60, "청룡출수", "강화된 일격 · 빠른 준비", 118],
  [72, "열공참", "단극회전 · 약점 포착", 53],
  [76, "열공참", "단극회전 · 재빠른 손놀림", 42],
  [134, "일섬각", "빠른 준비", 33, null, null, 35],
  [138, "일섬각", "강회전", 36],
] as const;

export type FrameSkill = {
  name: string;
  level: number;
  tripods: readonly { name: string }[];
  rune?: string | null;
};
export type FrameEntry = { skillName: string; section?: string };
export type MotionSetup = {
  attackSpeed: number;
  spin?: { level: number; combo: boolean };
  gems: { skill: string; level: number | null; castSpeed?: number }[];
  skills?: readonly FrameSkill[];
  cycle?: {
    uses?: readonly { skillName: string; count: number }[];
    seconds: number;
    entries: readonly FrameEntry[];
    paired: boolean;
    target?: number;
    dragonCount: number;
  };
};

// Public player's elapsed scale (one seek step ≈ 0.137 s). The source FPS is unknown.
// Store the start markers together so rounding never accumulates across a turn.
const secondsPerStep = 223 / 1626;
const opening = [
  ["청룡진", 10, 460],
  ["유성강천", 10, 466],
  ["적룡필살", null, 479],
  ["적룡포", 10, 490],
  ["굉열파", 10, 497],
  ["사두룡격", null, 506],
  ["반월섬", 10, 512],
] as const;
const dragonStarts = [opening[3][2], 537, 584, 631];
function span(from: number, to: number) {
  const seconds = (to - from) * secondsPerStep;
  return { seconds, frames: Math.round(seconds * frameRate) };
}
export const lumeOpening = opening
  .slice(0, -1)
  .map(([skill, gem, start], i) => ({
    skill,
    gem,
    next: opening[i + 1][0],
    ...span(start, opening[i + 1][2]),
  }));
export const lumeFocus = span(opening[1][2], opening[6][2]);
export const lumeTurns = dragonStarts
  .slice(1)
  .map((end, i) => span(dragonStarts[i], end));
const pair = span(dragonStarts[0], dragonStarts[2]);
const elapsed = span(dragonStarts[0], dragonStarts.at(-1)!);
const average = elapsed.seconds / lumeTurns.length;
export const lumeCadence =
  "연격 222 루메루스 4난무 · 공속 140% · 적룡포 가속 10. 홀딩 시작 4회 사이 3구간 합계 약 " +
  elapsed.seconds.toFixed(2) +
  "초, 한 턴 평균 약 " +
  average.toFixed(2) +
  "초, 구간 환산 " +
  (60 / average).toFixed(2) +
  " CPM. 허수 초반 표본이라 실전 목표로 고정하지 않아요.";
export const lumePair =
  "적룡포를 한 번씩 쓴 첫 교차 두 턴은 약 " +
  pair.seconds.toFixed(2) +
  "초예요. 반월섬·맹룡열파와 회선창·청룡진을 번갈아 쓴 사례예요.";
// For display only. Preserve the original start markers, including transition
// and input time. Do not promote them to isolated animation or lock frames.
export const focusClips = lumeOpening.slice(1);
export const focusWithoutFinisher = focusClips.reduce(
  (sum, clip) => sum + (clip.skill === "적룡필살" ? 0 : clip.seconds), 0,
);
export const videoScope = "집중기는 루메루스 영상의 다음 스킬 시작까지 잰 간격으로, 대기와 전환이 포함돼요.";
export const videoPair = {
  turn: average,
  pair: pair.seconds,
};

export function clipSample(setup: MotionSetup, name: string) {
  const clip = focusClips.find((c) => c.skill === name);
  const skill = setup.skills?.find((s) => s.name === name);
  const speed = motionSpeed(setup.attackSpeed);
  if (!clip || !skill || !speed || skill.rune?.includes("질풍") ||
      (name === "적룡필살" && skill.tripods.some((t) => t.name === "내지르기"))) return;
  const gem = setup.gems.find((g) => g.skill === name);
  if (gem && gem.castSpeed !== 10) return;
  const reference = clip.gem ? 1.1 : 1;
  const equipped = gem ? 1.1 : 1;
  const factor = (140 / speed) * (reference / equipped);
  return {
    clip,
    frames: clip.seconds * frameRate * factor,
    converted: factor !== 1 || (gem?.level ?? null) !== clip.gem,
  };
}

export function focusTiming(setup: MotionSetup) {
  const samples = focusClips.map((clip) => clipSample(setup, clip.skill));
  let all = 0, regular = 0;
  let complete = true, completeRegular = true;
  samples.forEach((sample, i) => {
    const finisher = focusClips[i].skill === "적룡필살";
    if (!sample) {
      complete = false;
      if (!finisher) completeRegular = false;
      return;
    }
    all += sample.frames;
    if (!finisher) regular += sample.frames;
  });
  return {
    all: complete ? all : undefined,
    regular: completeRegular ? regular : undefined,
    converted: samples.some((s) => s?.converted),
  };
}

export function focusSummary(setup: MotionSetup, omit = false) {
  const { all, regular, converted } = focusTiming(setup);
  if (!regular) return;
  return "집중 시전 시간 · " + (converted ? "영상 환산" : "영상 실측") +
    (!omit && all ? " · 5개 " + (all / frameRate).toFixed(2) + "초" : "") +
    " · 적룡필살 제외 " + (regular / frameRate).toFixed(2) + "초";
}

function isFourFlurry(setup: MotionSetup) {
  if (!setup.cycle?.paired) return false;
  const flurry = setup.cycle.entries.filter((e) => e.section?.startsWith("repeat-flurry"));
  return flurry.length === 4 && ["반월섬", "청룡진", "맹룡열파", "회선창"]
    .every((name) => flurry.some((e) => e.skillName === name));
}

export function fourFlurryReference(setup: MotionSetup) {
  if (!isFourFlurry(setup)) return;
  return "4난무 영상 실측 · 공속 140% · 적룡포 가속 10 · 한 턴 " +
    videoPair.turn.toFixed(2) + "초 · 교차 두 턴 " + videoPair.pair.toFixed(2) + "초 (적룡포 시작 간격)";
}

export const focusNotes = [
  "공속 140% 루메루스 조우 · 다음 스킬 시작까지의 영상 간격이에요. 전환과 입력 대기가 포함돼요. 영상 탐색 간격은 약 " +
    secondsPerStep.toFixed(2) +
    "초예요.",
  ...lumeOpening.map(
    (s) =>
      "- " +
      s.skill +
      " (" +
      (s.gem ? "가속 " + s.gem : "가속 없음") +
      ") → " +
      s.next +
      " 약 " +
      s.seconds.toFixed(2) +
      "초",
  ),
  "유성강천 시작부터 반월섬 시작까지 집중 5개는 약 " +
    lumeFocus.seconds.toFixed(2) +
    "초예요. 적룡필살이 포함된 조우 구간이에요. 적룡필살 구간을 빼면 " + focusWithoutFinisher.toFixed(2) + "초예요.",
];

export const motionSeconds = (frames: number) =>
  (frames / frameRate).toFixed(3) + "초";
export function frameBudget(cpm: number) {
  if (!(cpm > 0) || !Number.isFinite(cpm)) return;
  return (60 / cpm).toFixed(2) + "초";
}

const clean = (name: string) => name.replaceAll(/\s/g, "");
// Nominal cast-speed conversion only. Never substitute it for a measured duration.
export function hasteEstimate(
  base: number | null | undefined,
  fast: number | null | undefined,
) {
  if (base && !fast) return base / 1.1;
  if (!base && fast) return fast * 1.1;
}

// Display and consultation only. Attack speed affects the scalable part of a motion,
// never cooldowns, measured CPM, hit counts or the calculator's timeline.
export function motionSpeed(speed: number) {
  return Number.isFinite(speed) && speed >= 100
    ? Math.min(140, speed)
    : undefined;
}

export function motionTimeRatio(from: number, to: number) {
  const before = motionSpeed(from),
    after = motionSpeed(to);
  return before && after ? before / after : undefined;
}

// Interpolate in inverse attack speed between two observed endpoints.
// Outside that interval use the nearer same-gem observation as the anchor.
function projectMotion(
  speed: number,
  at130?: number | null,
  at140?: number | null,
) {
  if (at130 && at140 && speed > 130) {
    const weight = (1 / speed - 1 / 140) / (1 / 130 - 1 / 140);
    return at140 + weight * (at130 - at140);
  }
  if (at130) return (at130 * 130) / speed;
  if (at140) return (at140 * 140) / speed;
}

export function motionSample(setup: MotionSetup, name: string) {
  const skill = setup.skills?.find((s) => s.name === name);
  if (!skill || skill.rune?.includes("질풍") || name === "회선창") return;
  const tags = skill.tripods
    .filter((_, i) => skill.level >= [4, 7, 10][i])
    .map((t) => clean(t.name));
  if (tags.some((t) => ["연환타격", "최후의판단"].includes(t))) return;
  // 맹룡열파 tier 1 changes crit or cooldown only. Keep this proxy out of measured totals.
  const equivalent = name === "맹룡열파" && tags[0] === "급소타격";
  const motionTags = equivalent ? ["빠른준비", ...tags.slice(1)] : tags;
  const matches = frameRows.filter(
    ([, n, condition]) =>
      n === name &&
      (condition === "기본"
        ? skill.level < 4
        : condition.split(" · ").every((t) => motionTags.includes(clean(t)))),
  );
  if (matches.length !== 1) return;
  const row = matches[0];
  const speed = motionSpeed(setup.attackSpeed);
  const gem = setup.gems.find((g) => g.skill === name);
  if (!speed || (gem && gem.castSpeed !== 10)) return;
  const [, , , base140, fast140, fast130, base130] = row;
  const at130 = gem ? fast130 : base130;
  const at140 = gem ? fast140 : base140;
  const frames = speed === 140 ? at140 : speed === 130 ? at130 : undefined;
  if (frames && equivalent) return { measured: undefined, estimate: frames };
  if (frames)
    return {
      measured: { frames, row: row[0], accelerated: !!gem },
      estimate: undefined,
    };
  // An accelerated sample already contains the gem effect. Only cross the
  // gem boundary when no observation exists for the requested gem status.
  const same = projectMotion(speed, at130, at140);
  const estimate =
    same ??
    hasteEstimate(
      projectMotion(speed, base130, base140),
      projectMotion(speed, fast130, fast140),
    );
  if (estimate) return { measured: undefined, estimate };
}

export function matchFrames(setup: MotionSetup, name: string) {
  return motionSample(setup, name)?.measured;
}

// Repeat the shared focus row for each flurry turn. Never include the opener
// or multiply by the number of turns in the DPS window.
function repeatTiming(
  setup: MotionSetup,
  turns: readonly {
    label: string;
    skills: readonly { name: string; frames?: number; estimate?: number; videoMeasured: boolean }[];
  }[],
) {
  const repeating = turns.filter((t) => t.label.startsWith("반복"));
  if (!repeating.length) return;
  const skills = repeating.flatMap((t) => t.skills);
  const missing = [...new Set(skills
    .filter((s) => s.frames == null && s.estimate == null)
    .map((s) => s.name))];
  const subtotal = skills.reduce((sum, s) => sum + (s.frames ?? s.estimate ?? 0), 0);
  if (!subtotal) return;
  const estimated = skills.some((s) => s.estimate != null && !s.videoMeasured);
  const paired = repeating.length === 2;
  const speed = motionSpeed(setup.attackSpeed);
  // The video measures a whole pair including the spin. Never invent a spin
  // duration by subtracting the other skills, or add the pair to the subtotal.
  const reference = paired && speed && missing.length === 1 && missing[0] === "회선창" &&
    isFourFlurry(setup) && repeating.every((turn) =>
      turn.skills.length === 6 &&
      ["유성강천", "적룡포", "굉열파", "사두룡격"].every((name) => turn.skills.some((s) => s.name === name))
    )
    ? videoPair.pair * frameRate * (140 / speed)
    : undefined;
  return { paired, subtotal, estimated, missing, reference };
}

export const pairScope = "회선창 포함 전체 시간은 4난무 영상의 보석과 순서를 고정하고, 대기·전환까지 공속에 따라 변한다고 가정한 값이에요.";

export function repeatSummary(repeat: ReturnType<typeof repeatTiming>) {
  if (!repeat) return;
  const label = repeat.paired ? "교차 2턴" : "반복 1턴";
  if (repeat.reference != null)
    return "전체 사이클 · " + label + " 영상 기준 약 " + motionSeconds(repeat.reference) + " · " + pairScope;
  if (repeat.missing.length) return label + " 확인분 " + motionSeconds(repeat.subtotal) +
    " · " + repeat.missing.join("·") + " 제외";
  return "전체 사이클 · " + label + " " + (repeat.estimated ? "약 " : "") + motionSeconds(repeat.subtotal);
}

export function cycleFrameData(setup: MotionSetup) {
  const cycle = setup.cycle;
  if (!cycle || !(cycle.seconds > 0) || !Number.isFinite(cycle.seconds)) return;
  const section = (id: string) =>
    cycle.entries.filter((e) => e.section === id).map((e) => e.skillName);
  const focus = section("repeat-focus");
  const uses = cycle.uses?.filter((row) => row.count > 0) ?? [];
  const names = new Set([...cycle.entries, ...uses].map((e) => e.skillName));
  const samples = new Map(
    [...names].map((name) => [name, motionSample(setup, name)]),
  );
  const cache = new Map(
    [...samples].map(([name, sample]) => [name, sample?.measured?.frames]),
  );
  const clips = new Map([...names].flatMap((name) => {
    const sample = clipSample(setup, name);
    return sample ? [[name, sample] as const] : [];
  }));
  const estimate = (name: string) => samples.get(name)?.estimate ?? clips.get(name)?.frames;
  const estimates = [...samples].flatMap(([name, sample]) =>
    sample?.estimate ? [name + " 약 " + motionSeconds(sample.estimate)] : [],
  );
  const missing = uses
    .filter((row) => cache.get(row.skillName) == null)
    .map((row) => row.skillName);
  // Keep the measured audit intact. A projected subtotal has separate
  // coverage and can only be called complete if every used skill is known.
  const projection = (name: string) =>
    cache.get(name) ?? estimate(name);
  const projected = (rows: readonly { skillName: string; count: number }[]) => {
    let sum = 0;
    const unknown: string[] = [];
    let converted = false;
    for (const row of rows) {
      const frames = projection(row.skillName);
      if (frames == null) unknown.push(row.skillName);
      else {
        sum += frames * row.count;
        if (estimate(row.skillName) != null) converted = true;
      }
    }
    return converted ? { subtotal: sum, missing: unknown } : undefined;
  };
  const weighted = uses.reduce(
    (sum, row) => sum + row.count * (cache.get(row.skillName) ?? 0),
    0,
  );
  const windowMotion = uses.length
    ? { missing, subtotal: weighted, total: missing.length ? null : weighted }
    : null;
  const flurry = (id: string) =>
    cycle.paired
      ? [...section(id), ...focus]
      : cycle.entries
          .filter((e) => e.section === id || e.section === "repeat-focus")
          .map((e) => e.skillName);
  const turns = [
    { label: "조우", names: section("encounter") },
    ...(cycle.paired
      ? [{ label: "반복 2", names: flurry("repeat-flurry-2") }]
      : []),
    { label: cycle.paired ? "반복 1" : "반복", names: flurry("repeat-flurry") },
  ]
    .filter((t) => t.names.length)
    .map(({ label, names }) => {
      const skills = names.map((name) => ({
        name,
        frames: cache.get(name),
        estimate: estimate(name),
        videoMeasured: clips.get(name)?.converted === false,
      }));
      const missing = skills
        .filter((s) => s.frames === undefined)
        .map((s) => s.name);
      const subtotal = skills.reduce((n, s) => n + (s.frames ?? 0), 0);
      return {
        label,
        skills,
        missing,
        subtotal,
        total: missing.length ? null : subtotal,
        projected: projected(
          names.map((skillName) => ({ skillName, count: 1 })),
        ),
      };
    });
  const effective = (cycle.dragonCount * 60) / cycle.seconds;
  return {
    repeat: repeatTiming(setup, turns),
    hasClips: clips.size > 0,
    windowFrames: Math.round(cycle.seconds * frameRate),
    turns,
    windowMotion,
    projected: projected(uses),
    estimates,
    effective: cycle.paired && effective > 0 ? effective : undefined,
  };
}

export function cycleFrameLines(setup: MotionSetup, brief = false, omitFinisher = false) {
  const data = cycleFrameData(setup);
  const cycle = setup.cycle;
  if (!data || !cycle) return [];
  const timing = data.hasClips ? [focusSummary(setup, omitFinisher), fourFlurryReference(setup), videoScope]
    .filter((s): s is string => !!s) : [];
  const repeat = repeatSummary(data.repeat);
  if (repeat) timing.unshift(repeat);
  if (brief) {
    const span = cycle.seconds.toFixed(2) + "초";
    const lines = [
      data.effective
        ? "**적룡포 한 턴 평균 " +
          frameBudget(data.effective) +
          "** · 계산 " +
          data.effective.toFixed(2) +
          " CPM"
        : "**계산기 전체 구간 " + span + "**",
      "공속 " +
        Number(setup.attackSpeed.toFixed(2)) +
        "% · 현재 보석 기준" +
        (data.effective ? " · 전체 구간 " + span : ""),
    ];
    if (data.windowMotion) {
      const { subtotal, missing } = data.projected ?? data.windowMotion;
      const prefix = data.projected ? "환산 포함 " : "";
      lines.push(
        "구간 내 모션 · " +
          (missing.length
            ? (subtotal
                ? prefix +
                  (data.projected ? "일부 소계 약 " : "확인분 ") +
                  motionSeconds(subtotal) +
                  " · "
                : "") +
              "미확인 " +
              missing.join("·")
            : prefix + "합계 " + motionSeconds(subtotal)),
      );
    }
    for (const turn of data.turns) {
      const { subtotal, missing } = turn.projected ?? turn;
      if (subtotal)
        lines.push(
          "- " +
            turn.label +
            " · " +
            (missing.length ? "확인분 " : "") +
            (turn.projected ? "환산 약 " : "") +
            motionSeconds(subtotal),
        );
    }
    if (
      data.turns.some((t) => (t.projected ?? t).missing.length) ||
      (data.projected ?? data.windowMotion)?.missing.length
    )
      lines.push("시간 자료가 없는 스킬은 합계에서 제외했어요.");
    return [...lines, ...timing];
  }
  const lines = [
    "계산기 전체 구간 " + cycle.seconds.toFixed(2) + "초 · 쿨과 횟수 기준",
  ];
  if (data.effective) {
    if (cycle.target && frameBudget(cycle.target))
      lines.push(
        "적룡포 목표 " +
          cycle.target +
          " CPM · 1회당 평균 " +
          frameBudget(cycle.target),
      );
    lines.push(
      "횟수 처리 후 적룡포 " +
        Number(cycle.dragonCount.toFixed(3)) +
        "회 · " +
        data.effective.toFixed(2) +
        " CPM · 1회당 평균 " +
        frameBudget(data.effective),
    );
  }
  lines.push(...timing);
  if (data.windowMotion && !data.hasClips) {
    const { total, subtotal, missing } = data.windowMotion;
    lines.push(
      "사용 횟수 반영 모션 " +
        (total == null
          ? (subtotal ? "확인분 " + motionSeconds(subtotal) + " · " : "") +
            "전체 미확정 (" +
            missing.join("·") +
            ")"
          : "합계 " + motionSeconds(total)) +
        " · 대기·전환 제외",
    );
  }
  if (data.estimates.length)
    lines.push(
      "공속·가속 환산 참고 · " +
        data.estimates.join(" · ") +
        " (실측 합계 제외)",
    );
  if (data.projected) {
    const { subtotal, missing } = data.projected;
    lines.push(
      (data.hasClips ? "사용 횟수 반영 · 영상 기준 " : "사용 횟수 반영 · 환산 포함 ") +
        (missing.length ? "일부 소계 약 " : "모션 합계 약 ") +
        motionSeconds(subtotal) +
        (missing.length ? " · 미확인 " + missing.join("·") : "") +
        (data.hasClips ? " · 집중 영상 간격 포함" : " · 대기와 전환 제외"),
    );
  }
  if (!data.turns.length) lines.push("횟수 방식에는 턴별 스킬 순서가 없어요.");
  if (data.turns.length) {
    if (cycle.paired) lines.push("조우 후 반복 2 → 반복 1 순으로 교대해요.");
    lines.push(
      "같은 트포의 실측 우선 · 공속 100~140% 환산 · 가속 보석 시전 속도 +10% 별도. 환산 시간은 DPS와 사용 횟수에 반영하지 않아요.",
    );
    for (const t of data.turns) {
      const total = t.projected
        ? (data.hasClips ? "영상 포함 " : "환산 포함 ") +
          (t.projected.missing.length ? "일부 소계 약 " : "합계 약 ") +
          motionSeconds(t.projected.subtotal)
        : t.total != null
          ? "모션 합 " + motionSeconds(t.total)
          : t.subtotal
            ? "확인분 " + motionSeconds(t.subtotal) + " · 합계 미확정"
            : "합계 미확정";
      lines.push(
        t.label +
          " · " +
          total +
          " · " +
          t.skills
            .map(
              (s) =>
                s.name +
                " " +
                (s.frames
                  ? motionSeconds(s.frames)
                  : s.estimate
                    ? (s.videoMeasured ? "영상 실측 " : "약 ") + motionSeconds(s.estimate)
                    : "미확인"),
            )
            .join(" → "),
      );
    }
  }
  return lines;
}
