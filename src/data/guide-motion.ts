import {
  cycleFrameLines,
  clipSample,
  frameRate,
  focusSummary,
  focusNotes,
  frameRows,
  guideSource,
  lumeCadence,
  lumePair,
  lumeOpening,
  motionSample,
  motionSpeed,
  motionTimeRatio,
  hasteEstimate,
  motionSeconds,
  sheetSource,
  type MotionSetup,
} from "./cycle-frames.ts";
export type { MotionSetup } from "./cycle-frames.ts";
export const frameSource = sheetSource;
export const spinSource =
  sheetSource.split("#")[0] + "#gid=1301105376&range=B21:F22";
const basicSpin =
  "10레벨 미만의 회선창은 기본 1회 회전이에요. 해당 모션의 실측 시간은 미확인이에요. 연속 회전 완주 시간을 절반으로 나눠 쓰지 않아요.";
export const spinScope =
  "회선창은 10레벨 미만이면 1회만 돌아요. 10레벨 이상에서 연속 회전을 선택하면 1회에서 멈추거나 2회까지 돌 수 있어요. 표의 1.350초는 2회 기준으로 보여요. 이동 시트의 완주 거리와 시전 시간 표의 이동 거리가 일치해요. 기본 1회와 연속 회전을 1회에서 끊은 시간은 미확인이에요.";
export const motionSource = guideSource;
export const guideMotion = frameRows.map(
  ([, skill, tags, base, fast140, fast130, base130]) =>
    [
      skill,
      tags,
      base == null ? null : base / 60,
      fast140,
      fast130,
      base130,
    ] as const,
);
export const motionScope =
  "절제 DB의 공속 140%·가속 보석 미장착과 가속 착용 표본을 구분해요. 가속 보석의 시전 속도 효과와 쿨감은 별개예요.";
const aliases: Record<string, string> = {
  맹룡열파: "맹룡",
  반월섬: "반월",
  선풍참혼: "선풍",
  철량추: "철량",
  적룡포: "적포",
  적룡필살: "적필",
  굉열파: "굉열",
  유성강천: "유성",
  사두룡격: "사두",
};
const focusNames = lumeOpening.slice(1).map((s) => s.skill);
function namedFocus(q: string) {
  return focusNames.filter(
    (name) => q.includes(name) || q.includes(aliases[name]),
  );
}
export function frameQuestion(q: string) {
  return /프레임|시전|모션|사이클|쿨타임|cpm|딜각|대기|기다|선딜|후딜|몇초|공속|공격속도|공이속|신속|질량증가|질증/i.test(
    q.replace(/\s/g, ""),
  );
}
export function consultFrames(
  question: string,
  setup: MotionSetup,
  raidSpeed = setup.attackSpeed,
) {
  if (!frameQuestion(question)) return [];
  return [
    "상담 기준 공속 " +
      Number(raidSpeed.toFixed(2)) +
      "% · 공속 140% 상한 · 환산은 상담 전용",
    ...cycleFrameLines({ ...setup, attackSpeed: raidSpeed }),
  ];
}

// Pure sensitivity to attack speed with identical gems and tripods. Do not
// scale cycle duration or count: a shorter animation can just mean more slack.
export function motionDelta(from: number, to: number) {
  const ratio = motionTimeRatio(from, to);
  if (!ratio || from === to) return;
  if (ratio === 1) return "공속 140% 상한으로 모션 시간 동일";
  return durationChange(ratio);
}
function durationChange(ratio: number) {
  const change = Math.abs(ratio - 1) * 100;
  return (
    "모션 시간 약 " +
    change.toFixed(2) +
    "% " +
    (ratio < 1 ? "단축" : "증가") +
    " · 트포·가속 동일 가정"
  );
}

export function durationAt(setup: MotionSetup, skill: string, speed: number) {
  const current = { ...setup, attackSpeed: speed };
  const video = clipSample(current, skill);
  if (video) {
    return {
      frames: video.frames,
      label: (video.converted ? "영상 환산 " : "영상 실측 ") +
        (video.frames / frameRate).toFixed(2) + "초",
    };
  }
  const sample = motionSample(current, skill);
  const frames = sample?.measured?.frames ?? sample?.estimate;
  if (frames)
    return {
      frames,
      label: (sample?.measured ? "실측 " : "환산 약 ") + motionSeconds(frames),
    };
}

function gemTimes(q: string, setup: MotionSetup, name: string, speed: number) {
  if (!/가속/.test(q)) return;
  const plain = setup.gems.filter((g) => g.skill !== name);
  const on = durationAt(
    { ...setup, gems: [...plain, { skill: name, level: null, castSpeed: 10 }] },
    name,
    speed,
  );
  const off = durationAt({ ...setup, gems: plain }, name, speed);
  if (on && off)
    return (
      "공속 " + speed + "% · 미장착 " + off.label + " / 가속 +10% " + on.label
    );
}

// Match only speed lookups. Gear comparisons stay on the normal advisor path.
function speedLookup(q: string, setup: MotionSetup) {
  if (
    !/공속|공격속도|공이속/.test(q) ||
    !/모션|시전|걸려|몇초|프레임/.test(q) ||
    /질증|아드|저받|각인|신속|기량|피해|이득|손해|룬|쿨|대기|심공|트포|[xX]|CPM|DPS/i.test(
      q,
    )
  )
    return;
  const speeds = q.match(
    /(?:공속|공격속도|공이속)(?:이|을|은|기준)?(\d{2,3}(?:\.\d+)?)%?(?:(?:에서|→|->|~|～|대|랑|과|vs|일때와)(?:공속|공격속도|공이속)?(\d{2,3}(?:\.\d+)?)%?)?/i,
  );
  if (!speeds) return;
  const start = Number(speeds[1]);
  const end = speeds[2] ? Number(speeds[2]) : start;
  if (!motionSpeed(start) || !motionSpeed(end) || start > 140 || end > 140)
    return;
  const names = [
    ...new Set([...guideMotion.map((r) => r[0]), ...focusNames]),
  ].filter((n) => q.includes(n) || (aliases[n] && q.includes(aliases[n])));
  if (names.length > 1 || q.includes("회선창")) return;
  const name = names[0];
  if (!name && /사이클|한턴|가속|보석/.test(q)) return;
  const lines: string[] = [];
  if (name) {
    lines.push(motionContext(setup, name));
    for (const speed of new Set([start, end])) {
      const duration = durationAt(setup, name, speed);
      const pair = gemTimes(q, setup, name, speed);
      lines.push(
        name +
          " · " +
          (pair ??
            "공속 " + speed + "% · " + (duration?.label ?? "단독 모션 미확인")),
      );
    }
  }
  const from = speeds[2] ? start : setup.attackSpeed;
  const a = name && durationAt(setup, name, from);
  const b = name && durationAt(setup, name, end);
  const delta =
    from !== end && a && b
      ? durationChange(b.frames / a.frames)
      : motionDelta(from, end);
  if (delta && !/가속/.test(q))
    lines.push(
      "공속 " + Number(from.toFixed(2)) + "% → " + end + "% · " + delta,
    );
  if (lines.length)
    return [
      ...lines,
      "공속에 따라 줄어드는 구간만 비교해요. 쿨과 사용 횟수는 그대로예요.",
    ].join("\n");
}
export function motionContext(setup: MotionSetup, skill?: string) {
  const equipped = setup.gems.filter((g) => !skill || g.skill === skill);
  const gems = equipped.map(
    (g) =>
      g.skill +
      (g.level != null ? " Lv." + g.level : "") +
      (g.castSpeed == null
        ? " (시전 속도 미확인)"
        : " (시전 속도 +" + g.castSpeed + "%)"),
  );
  const spin =
    setup.spin && (!skill || skill === "회선창")
      ? " · 회선창 " +
        setup.spin.level +
        "레벨 " +
        (setup.spin.combo ? "연속 회전 선택 (1~2회)" : "기본 1회")
      : "";
  return (
    "현재 세팅 공속 " +
    Number(setup.attackSpeed.toFixed(2)) +
    "% · 가속 보석 " +
    (gems.join(", ") || (skill ? skill + " 미장착" : "미장착")) +
    spin
  );
}

// Only direct lookups skip the model. Keep rotation, equipment and mixed questions in consultation.
export function directTiming(question: string, setup?: MotionSetup) {
  const q = question.replace(/\s/g, "");
  const speedAnswer = setup && speedLookup(q, setup);
  if (speedAnswer) return speedAnswer;
  const omitFinisher = /(?:적필|적룡필살)(?:은|을)?(?:제외|미포함|빼고|없이)/;
  const omit = omitFinisher.test(q);
  const normalized = q.replace(omitFinisher, "");
  if (setup && /^(?:현재|내)?집중(?:스킬|기)?(?:전체|총|합계)?(?:시전시간|모션시간|몇초|시간)(?:알려줘|보여줘|야|이야)?[?？]?$/.test(normalized)) {
    const total = focusSummary(setup, omit);
    if (total) return [motionContext(setup), total, focusNotes[0]].join("\n\n");
  }
  const rotation =
    /^(?:내|현재|연격|222|현재세팅)?(?:(?:공속|공격속도|공이속)(\d{3}(?:\.\d+)?)%?(?:에서|일때|기준)?)?(?:전체)?(?:사이클|한사이클|한턴|한바퀴)(?:당|별)?(?:전체|총)?(?:시전|모션)?(?:(?:몇)?프레임|몇초|시간)(?:값|표|알려줘|보여줘|이야|야|걸려|예요|자세히|상세|스킬별)?[?？]?$/.exec(
      normalized.replace(/^전체시전시간/, "전체사이클시전시간"),
    );
  if (rotation && setup && (!/연격|222/.test(q) || setup.cycle?.paired)) {
    const target = rotation[1] ? Number(rotation[1]) : undefined;
    if (target != null && (target < 100 || target > 140)) return;
    const brief = !/전체|스킬별|상세|자세히|표/.test(q);
    const cycle = setup.cycle;
    const timed = {
      ...setup,
      attackSpeed: target ?? setup.attackSpeed,
      cycle: omit && cycle ? {
        ...cycle,
        entries: cycle.entries.filter((e) => e.skillName !== "적룡필살"),
        uses: cycle.uses?.filter((e) => e.skillName !== "적룡필살"),
      } : cycle,
    };
    const lines = cycleFrameLines(timed, brief, omit);
    if (omit && lines.length) lines.unshift("적룡필살 제외 · 시전 시간만 비교");

    if (target != null && lines.length)
      lines.unshift("요청 공속 " + target + "% · 기존 횟수와 쿨 기준");
    if (brief && lines.length) return lines.join("\n");
    if (lines.length)
      return [
        motionContext(setup),
        ...lines,
        ...(setup.cycle?.paired && !omit ? [lumeCadence, lumePair, ...focusNotes] : []),
      ].join("\n");
  }
  const skill =
    guideMotion.find(([name]) => q.startsWith(name))?.[0] ??
    focusNames.find((n) => q.startsWith(n));
  const short = !skill && focusNames.find((n) => q.startsWith(aliases[n]));
  if (short) return directTiming(short + q.slice(aliases[short].length), setup);
  const rest = skill
    ? q
        .slice(skill.length)
        .replace(
          /^(?:가속(?:보석)?)(?:을|를)?(?:장착|착용|미착용|미장착|없으면|있으면|빼면|끼면)?(?=몇초|시전시간|모션시간|프레임)/,
          "",
        )
    : q.replace(/^(?:(?:난무|집중)(?:스킬)?|스킬별)/, "");
  const level =
    skill === "회선창" &&
    rest.match(
      /^(1[0-4]|[1-9])(?:렙|레벨)(?:몇바퀴|몇회|시전시간|모션시간|프레임|몇프레임|몇번돌아)[?？]?$/,
    );
  if (level) return Number(level[1]) < 10 ? basicSpin : spinScope;
  const spin =
    skill === "회선창" &&
    /^(?:연속회전)?(?:1|2|한|두)(?:번|회|타)(?:만|다)?(?:돌리면|돌릴때|기준|공격)?(?:시간|프레임|이야|인가요)?[?？]?$/.test(
      rest,
    );
  if (
    !spin &&
    !/^(?:별)?(?:\d{1,3}fps(?:기준)?)?(?:시전시간|모션시간|몇초(?:걸려|야|예요)?|(?:몇)?프레임)(?:표|알려줘|보여줘|몇이야|이야|인가요)?[?？]?$/i.test(
      rest,
    )
  )
    return;
  if (
    skill === "회선창" &&
    !/연속회전|^(2|두)/.test(rest) &&
    setup?.spin &&
    !setup.spin.combo
  )
    return (
      motionContext(setup, skill) +
      "\n\n" +
      (setup.spin.level < 10
        ? basicSpin
        : "연속 회전을 선택하지 않아 기본 1회만 돌아요. 이 조건의 실측 시간은 미확인이에요.")
    );
  const timing = guideTiming(question);
  if (!timing || !setup) return timing;
  const current = skill
    ? durationAt(setup, skill, setup.attackSpeed)
    : undefined;
  const pair = skill && gemTimes(q, setup, skill, setup.attackSpeed);
  const selection = pair
    ? "**" + pair + "**"
    : current
      ? "**현재 조건 " + current.label + "**"
      : skill && setup.skills && !focusNames.some((n) => n === skill)
        ? "현재 조건의 단독 모션은 미확인이에요."
        : "";
  return [motionContext(setup, skill), selection, timing]
    .filter(Boolean)
    .join("\n\n");
}

export function guideTiming(question: string) {
  const q = question.replace(/\s/g, "");
  const spin = /회선창.*(?:연속회전|[12한두](?:번|회|타)|몇바퀴|몇번돌)/.test(
    q,
  );
  if (
    /(?:회선창[1-9](?:렙|레벨)|(?:^|[^0-9])[1-9](?:렙|레벨)회선창)/.test(q) &&
    (spin || /시전시간|프레임|모션/.test(q))
  )
    return basicSpin;
  if (!spin && !/시전시간|시전속도|프레임|모션|선딜|후딜|몇초/.test(q)) return;
  const focus = namedFocus(q);
  if (
    (focus.length && !q.includes("난무스킬별")) ||
    /집중(?:스킬|기)?(?:별|전체|시전|모션|프레임|몇프레임|몇초)/.test(q)
  ) {
    const selected = focus.length
      ? focusNotes
          .slice(1, -1)
          .filter((_, i) => focus.includes(lumeOpening[i].skill))
      : focusNotes.slice(1);
    return [
      focusNotes[0],
      ...selected,
      "단독 시전 시간은 영상의 시작 간격으로 표시해요. 가속을 다시 적용하지 않아요.",
    ].join("\n");
  }
  const table =
    /난무(?:스킬)?(?:전체|별|시전|모션|프레임)|스킬별(?:시전|모션|프레임)/.test(
      q.replaceAll("맹룡난무", ""),
    );
  const named = new Set<string>(
    guideMotion
      .map(([name]) => name)
      .filter(
        (name) =>
          q.includes(name) ||
          (aliases[name] &&
            q.replaceAll("맹룡난무", "").includes(aliases[name])),
      ),
  );
  if (!named.size && !table) return;
  const all = !named.size;
  const rows = frameRows
    .filter(([, name]) => all || named.has(name))
    .map(([, ...row]) => row);
  const estimate = (
    skill: string,
    speed: number,
    base?: number | null,
    fast?: number | null,
  ) => {
    const value = hasteEstimate(base, fast);
    if (!value || skill === "회선창") return "";
    return (
      (fast ? "미장착" : "가속 착용") +
      " " +
      speed +
      "% 환산 약 " +
      motionSeconds(value)
    );
  };
  const lines = [
    ...(named.has("회선창") ? [spinScope] : []),
    ...(all ? [motionScope] : []),
    ...(all ? ["**난무 시전 시간**"] : []),
    ...rows.map(
      ([skill, tags, time, fast140, fast130, base130]) =>
        "- " +
        skill +
        " · " +
        tags +
        " · " +
        [
          time == null
            ? ""
            : "미장착 140% " +
              motionSeconds(time) +
              (base130 ? " / 130% " + motionSeconds(base130) : ""),
          fast140
            ? "가속 착용 공속 140% " +
              motionSeconds(fast140) +
              (fast130 ? " / 130% " + motionSeconds(fast130) : "")
            : "",
          estimate(skill, 140, time, fast140),
          estimate(skill, 130, base130, fast130),
        ]
          .filter(Boolean)
          .join(" · "),
    ),
    ...(rows.some(
      ([skill, , base, fast140, fast130, base130]) =>
        skill !== "회선창" &&
        (hasteEstimate(base, fast140) || hasteEstimate(base130, fast130)),
    )
      ? ["\n환산은 같은 공속에서 시전 속도 +10%를 가정한 참고치예요."]
      : []),
    ...(all || named.has("청룡진")
      ? [
          "청룡진은 공속 140%·가속 보석 미장착 실측이 없어 착용 기록에서 역산했어요.",
        ]
      : []),
    ...(named.has("회선창")
      ? [
          "탁월한 기동성도 기본 1.350초예요. 가속 착용과 1회 중단 시의 실측치는 없어요.",
        ]
      : []),
    ...(all || named.has("철량추")
      ? [
          "철량추 2타까지의 시간은 미확인이에요. 기본 시간을 2타에 대입하지 않아요.",
        ]
      : []),
    ...(all && q.includes("스킬별") && !q.includes("난무") ? focusNotes : []),
  ];
  return lines.join("\n");
}
