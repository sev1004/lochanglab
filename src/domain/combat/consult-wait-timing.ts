import { raidSpeedPolicy, type RaidSpeedPolicy } from "./consult-speed.ts";

export type WaitTopic = {
  raid: RaidSpeedPolicy;
  cooldown?: [number, number];
};
export type WaitInput = WaitTopic & {
  meteorLeft?: number;
  dragonLock?: number;
  finisherLock?: number;
  afterCpm?: number;
  brief?: boolean;
};

const otherTopic =
  /각인|프리셋|보석|특성|기량|치명|신속|특화|트포|바꿔|최적화|절제|창식|적기|113|122|333|백어택|세팅변경|다른스킬|연가(?:심공)?(?:은|을)?(?:없이|안쓰|안눌|안켠)|(?:x|엑스)(?:를)?(?:없이|안쓰|안눌|안켠)/i;
export function asksWait(q: string) {
  const text = q.replace(/\s/g, "");
  return (
    /적필|적룡필살/.test(text) &&
    /연가|심공|[xX]|엑스/.test(text) &&
    /기다|대기|밀리|갈등|[0-9]초|남으|남았|바로|늦|쿨남/.test(text) &&
    !otherTopic.test(text)
  );
}

export function readWaitTopic(v: unknown): WaitTopic | undefined {
  if (!v || typeof v !== "object") return;
  const { raid, cooldown } = v as WaitTopic;
  if (typeof raid?.support !== "boolean" || typeof raid.meal !== "boolean")
    return;
  if (
    cooldown != null &&
    (!Array.isArray(cooldown) ||
      cooldown.length !== 2 ||
      !cooldown.every((n) => Number.isFinite(n) && n >= 0 && n <= 60) ||
      cooldown[0] > cooldown[1])
  )
    return;
  return { raid: { support: raid.support, meal: raid.meal }, cooldown };
}

// Save the subject, not last turn's simulation, character timings or damage.
export function waitRequest(
  prompt: string,
  previous?: WaitTopic,
): WaitInput | undefined {
  const q = prompt.replace(/\s/g, "").toLowerCase();
  const initial = asksWait(q);
  const related =
    /기다|대기|즉시|바로써|적필.*쿨|적룡필살.*쿨/.test(q) ||
    /(?:유성(?:강천)?|적룡포|적포|적필|적룡필살).{0,4}(?:잔여|남은|시전|모션|후딜|다음스킬까지).{0,4}\d/.test(
      q,
    ) ||
    /^(?:그럼|그러면)?\d+(?:\.\d+)?초(?:면|는|일|라|만|[?]|$)/.test(q) ||
    /^(?:그럼|그러면)?(?:무버프|노버프|레이드|트리시온)(?:로|면|는|에선|에서|기준|[?]|$)/.test(
      q,
    ) ||
    /^(?:그럼|그러면)?(?:짧게|간단히|요약|결론만)/.test(q);
  if (!initial && (!previous || otherTopic.test(q) || !related)) return;
  const raid =
    previous &&
    !initial &&
    !/서폿|서포터|만찬|무버프|노버프|버프없이|레이드|트리시온|솔플|솔로|허수아비/.test(
      q,
    )
      ? previous.raid
      : raidSpeedPolicy(prompt);
  const input: WaitInput = { raid, brief: /짧게|간단히|요약|결론만/.test(q) };
  // Only explicit intervals until the next input are usable here. A guide's
  // time from one start to another can include idle time or a stance change.
  const fields = [
    [
      "meteorLeft",
      /유성(?:강천)?(?:의|이)?(?:남은모션|잔여모션|모션잔여|모션이?남은|잔여|후딜|남은시간)(?:이|은|는|:)?(\d+(?:\.\d+)?)초/,
    ],
    [
      "dragonLock",
      /(?:적룡포|적포)(?:의|는)?(?:시전시간|시전|모션|다음스킬까지)(?:이|은|는|:)?(\d+(?:\.\d+)?)초/,
    ],
    [
      "finisherLock",
      /(?:적룡필살|적필)(?:의|은)?(?:시전시간|시전|모션|다음스킬까지)(?:이|은|는|:)?(\d+(?:\.\d+)?)초/,
    ],
  ] as const;
  let rest = q;
  for (const [field, pattern] of fields) {
    const m = rest.match(pattern);
    if (!m) continue;
    const v = Number(m[1]);
    if (v <= 60 && (field === "meteorLeft" || v > 0)) input[field] = v;
    rest = rest.replace(m[0], " ");
  }
  if (
    input.meteorLeft == null &&
    /유성(?:강천)?(?:모션)?(?:이|은|을)?(?:이미|방금)?(?:끝났|끝나고|다끝|종료됐|완료했)/.test(
      q,
    )
  )
    input.meteorLeft = 0;
  const post = q.match(
    /(?:대기후|기다리면|기다렸을때)(?:적룡포|적포)?(?:가|는|은)?(\d+(?:\.\d+)?)cpm/,
  );
  if (post && +post[1] >= 1 && +post[1] <= 10) input.afterCpm = +post[1];
  const cd = rest.match(
    /(?:(?:적필|적룡필살)(?:이|은|의)?(?:남은)?(?:쿨타임|쿨)?(?:이|은|잔여|남은|:)?|^(?:그럼|그러면)?)(\d+(?:\.\d+)?)(?:초?[~～-](\d+(?:\.\d+)?))?초/,
  );
  const either = rest.match(
    /(\d+(?:\.\d+)?)초(?:면|는|일때)[^\d]{0,8}(\d+(?:\.\d+)?)초(?:면|는|일때)/,
  );
  if (either && +either[1] <= 60 && +either[2] <= 60) {
    input.cooldown = [
      Math.min(+either[1], +either[2]),
      Math.max(+either[1], +either[2]),
    ];
  } else if (cd) {
    const first = +cd[1],
      second = +(cd[2] ?? cd[1]);
    if (first <= second && second <= 60) input.cooldown = [first, second];
  } else if (!initial) input.cooldown = previous?.cooldown;
  return input;
}

export function waitTiming(input: WaitInput) {
  const { cooldown, meteorLeft, dragonLock, finisherLock } = input;
  if (!cooldown || meteorLeft == null) return;
  const waiting = cooldown.map((n) => Math.max(0, n - meteorLeft));
  // Immediate: max(remaining CD, dragon lock) + finisher lock.
  // Waiting: remaining CD + finisher lock + dragon lock.
  // Equal finisher locks cancel for the pair, but not for the next dragon CD.
  return {
    cooldown,
    waiting,
    pairDelay:
      dragonLock == null
        ? undefined
        : waiting.map((n) => Math.min(n, dragonLock)),
    dragonShift:
      finisherLock == null ? undefined : waiting.map((n) => n + finisherLock),
  };
}
