import {
  bookAliases,
  compactSetting as compact,
  engravingSlot,
  namedBooks,
} from "./consult-allocation.ts";
import { bookLevels, statTransfer } from "./consult-opportunity.ts";
import { raidSpeedPolicy, type RaidSpeedPolicy } from "./consult-speed.ts";

const explicitRival = /창식|적기|333|113|122|다른프리셋|프리셋비교/;
export const mentionsRival = (s: string) => explicitRival.test(compact(s));
export function mentionsSetting(s: string) {
  return (
    namedBooks(s).length > 0 ||
    /각인|기량|신속|특화|치명(?!타)|특성|스탯|스텟/.test(s)
  );
}
const hasCpm = /cpm|분당|손익분기|몇회부터|몇회이상/i;
const extraConditions =
  /트포|보석|중첩|스택|시너지|프리셋|슬롯(?:강화|배치|재배치)|전분|질풍룬/;
// Store the resolved inputs of the last successful comparison, never a score,
// a character, or an executable change. Rebuild the plan against today's edit.
export type SettingCpmTopic = {
  context: string;
  before?: number;
  after?: number;
  slotLevel?: number;
  levels: Record<string, number>;
  replacement?: string;
  raid: RaidSpeedPolicy;
};
function validRate(rate: number) {
  return (
    Number.isFinite(rate) &&
    rate >= 1 &&
    rate <= 10 &&
    +rate.toFixed(2) === rate
  );
}
export function readCpmTopic(value: unknown): SettingCpmTopic | undefined {
  if (!value || typeof value !== "object") return;
  const { context, before, after, slotLevel, raid, levels, replacement } =
    value as SettingCpmTopic;
  if (
    typeof context !== "string" ||
    !context ||
    context.length > 3000 ||
    (before != null && !validRate(before)) ||
    (after != null && !validRate(after)) ||
    (slotLevel != null &&
      (!Number.isInteger(slotLevel) || slotLevel < 0 || slotLevel > 7)) ||
    (replacement != null && !namedBooks(context).includes(replacement)) ||
    typeof raid?.support !== "boolean" ||
    typeof raid.meal !== "boolean" ||
    !levels ||
    typeof levels !== "object" ||
    Array.isArray(levels) ||
    Object.entries(levels).some(
      ([name, n]) =>
        !Object.values(bookAliases).includes(name) ||
        !Number.isInteger(n) ||
        n < 0 ||
        n > 4,
    )
  )
    return;
  return {
    context,
    before,
    after,
    slotLevel,
    levels,
    replacement,
    raid: { support: raid.support, meal: raid.meal },
  };
}

function previousInputs(
  previous: string | SettingCpmTopic | undefined,
): SettingCpmTopic | undefined {
  if (!previous) return;
  if (typeof previous !== "string") return previous;
  // Older saved turns contain only the original question.
  const q = compact(previous);
  const slot = engravingSlot(q);
  const rates = hasCpm.test(q) ? parseCpmRates(slot.text) : undefined;
  if (rates?.invalid || slot.invalid) return;
  return {
    context: previous,
    slotLevel: slot.level,
    before: rates?.before,
    after: rates?.after,
    levels: bookLevels(q),
    raid: raidSpeedPolicy(q),
  };
}

function continuation(q: string, prior?: SettingCpmTopic) {
  if (
    !prior ||
    mentionsRival(prior.context) ||
    extraConditions.test(compact(prior.context)) ||
    !mentionsSetting(prior.context)
  )
    return;
  const next = q.replace(
    /^(?:그럼|그러면|근데|그때|거기서|그거|대신|만약|다시)/,
    "",
  );
  const named = namedBooks(q);
  if (
    named.length === 1 &&
    namedBooks(prior.context).includes(named[0]) &&
    !/기량|신속|특화|치명|대신|교체/.test(q) &&
    bookLevels(q)[named[0]] != null
  )
    return prior;
  if (mentionsSetting(q)) return;
  if (
    !/^(?:적룡포|적포)?(?:cpm|최소(?:cpm|분당)|분당|손익분기|\d{1,2}(?:\.\d+)?(?:에서|까지|로|이면|이라면|라면|회|면|은|일|cpm|[?？]|$))/i.test(
      next,
    ) &&
    !/^(?:서폿|서포터|폿|만찬|노만찬|노버프|무버프|솔플|트리시온|일반레이드|레이드기준|둘다|슬롯|유각|유물|각인서|\d+장)/.test(
      next,
    )
  )
    return;
  if (
    /다른|비교해|추천|설명|어떤|뭐야|쿨타임|모션|사이클|백어택|스킬|적필|적룡필살|가격|골드|살까/.test(
      next,
    )
  )
    return;
  return prior;
}

export function settingCpmQuestion(
  text: string,
  previous?: string | SettingCpmTopic,
) {
  const q = compact(text);
  if (mentionsRival(q) || extraConditions.test(q)) return;
  const resume =
    typeof previous !== "string" ||
    hasCpm.test(compact(previous)) ||
    hasCpm.test(q) ||
    /^(?:그럼|그러면|근데)?\d+\.\d+/.test(q);
  const prior = resume ? continuation(q, previousInputs(previous)) : undefined;
  if (!hasCpm.test(q) && !prior) return;
  const request = changeQuestion(text, prior);
  // A concern about speed/CPM with just one book is a conversation, not
  // an exact swap. Leave incomplete natural questions for the advisor.
  if (request && !request.invalid && !request.problem &&
      !request.transfer && request.swapNames.length < 2) return;
  return request;
}

// The GPT path shares the same interpretation when the user fixes a slot.
// Keep allocation searches, stack simulations and preset comparisons separate.
export function fixedSlotQuestion(text: string, equipped: string[]) {
  const q = compact(text);
  if (
    hasCpm.test(q) ||
    extraConditions.test(q) ||
    /무료추천안|배치|공증|전투조건|직접계산|코어|백어택/.test(q)
  )
    return;
  if (engravingSlot(q).level == null) return;
  const names = namedBooks(q);
  if (
    names.length !== 2 ||
    names.filter((n) => equipped.includes(n)).length !== 1
  )
    return;
  return changeQuestion(text);
}

function changeQuestion(text: string, prior?: SettingCpmTopic) {
  const q = compact(text);
  const context = prior?.context ?? text;
  if (!mentionsSetting(context)) return;
  const swapNames = namedBooks(context);
  const transfer = statTransfer(
    engravingSlot(context).text.replace(/실전|동시|같이|대신|슬롯/g, ""),
  );
  if (
    !transfer &&
    swapNames.length < 2 &&
    !/교체|바꾸|바꿔|끼면|쓰면|대신|넣으면|일때|채용|이면/.test(q)
  )
    return;
  const slot = engravingSlot(q);
  const rates = parseCpmRates(slot.text);
  const before = rates.before ?? prior?.before;
  const after = rates.after ?? (hasCpm.test(q) ? undefined : prior?.after);
  const slotLevel = slot.level ?? prior?.slotLevel;
  const raid = raidSpeedPolicy(q, prior?.raid);
  const requested = bookLevels(text);
  // An unqualified "그럼 유각 1단계면?" can refer to the replacement only
  // when the previous question specified a unique direction.
  if (
    prior &&
    !namedBooks(q).length &&
    /^(?:그럼|그러면|근데)?(?:유각|유물|각인서|\d+장)/.test(q)
  ) {
    const target = prior.replacement;
    if (target)
      Object.assign(
        requested,
        bookLevels(target + q.replace(/^(?:그럼|그러면|근데)/, "")),
      );
    if (!target || requested[target] == null) return;
  }
  const levels = { ...prior?.levels, ...requested };
  const topic: SettingCpmTopic = {
    context,
    before,
    after,
    raid,
    levels,
    slotLevel,
  };
  const invalid = rates.invalid;
  const incompleteMove =
    /기량|신속|특화|치명(?!타)/.test(context) &&
    !transfer &&
    /옮|빼서|포인트|[0-9]\s*[pP](?![a-z])|이동/.test(context);
  const missedStage =
    /(?:유각|유물(?:각인서)?|각인서)\+?(?:\d+|한|두|세|네)(?:단계|칸|장)?/.test(
      slot.text,
    ) && Object.keys(requested).length === 0;
  const problem = slot.invalid
    ? "슬롯 강화는 0~7 중 한 가지로 지정해 주세요."
    : /(?:유각|유물|각인서)\+?(?:[5-9]|\d{2,})(?:단계|칸|(?=[이인면일?]|$))/.test(
          q,
        )
      ? "유물 각인서 단계는 0~4 사이로 지정해 주세요."
      : missedStage
        ? "어느 각인의 유물 단계인지 확인하지 못했어요. 각인 이름과 활성화한 단계를 같이 적어 주세요."
        : incompleteMove
          ? "특성 이동 방향과 포인트를 한 가지로 지정해 주세요."
          : undefined;
  return {
    context,
    transfer,
    swapNames,
    slotLevel,
    before,
    after,
    invalid,
    problem,
    topic,
  };
}

// Only numeric CPM inputs are accepted. Never reinterpret a level, speed or point count as CPM.
function parseCpmRates(q: string) {
  const clean = q
    .toLowerCase()
    .replace(
      /(?:유물각인서|유물각인|유각|유물|각인서|슬롯)(?:은|는|이|가)?\+?\d+(?![\d.])/g,
      " ",
    )
    .replace(/(?:^|[^\d.])\+\d+(?=이면|라면|슬롯|강)/g, " ")
    .replace(/(?<![\d.])222(?![.\d])/g, " ")
    .replace(/\.$/, "");
  const pair = clean.match(
    /(?<![\d.])(\d+(?:\.\d+)?)(?:cpm|회)?(?:에서|→|->|대비)(?:cpm)?(\d+(?:\.\d+)?)(?![.\d%p장단중초])/,
  ) ?? clean.match(
    // A gear change can sit between the current CPM and the projected one.
    /(?<![\d.])(\d+(?:\.\d+)?)cpm(?:인데|이고|에서|이라|나오는데|정도인데).{0,80}?(?<![\d.+\-−])(\d+(?:\.\d+)?)(?=(?:cpm|회)?(?:까지|으로|로)(?:내려|떨어|밀|줄|낮|오르|올라|늘))/,
  );
  const single =
    clean.match(/^(?:그럼|그러면|근데)?(\d+(?:\.\d+)?)[?？]?$/) ??
    clean.match(
      /(?<![\d.])(\d+(?:\.\d+)?)(?=cpm|회(?:면|로|까지|라|일|$)|까지(?:내려|떨어|밀)|(?:이면|이라면|라면|으로내려|으로떨어|으로밀))/,
    ) ??
    clean.match(
      /(?:cpm|분당)(?:이|은|을|가|를|는|약|:)?(\d+(?:\.\d+)?)(?![\d.%p장단중초])/,
    ) ??
    clean.match(/(?<![\d.])(\d+\.\d+)(?=로|은|면|까|일|에서|[?？]|$)/);
  const current = !pair && (
    clean.match(/(?:cpm(?:이|은|을|:)?|분당)(\d+(?:\.\d+)?)(?:회)?(?:를|을)?기준/) ??
    clean.match(/(?:현재|지금|기존|내|평소|실전)(?:적룡포|적포)?(?:가|는|은|이)?(?:cpm(?:이|은|:)?|분당)(\d+(?:\.\d+)?)(?![\d.%p장단초])/) ??
    clean.match(/(?:현재|지금|기존|내|평소|실전)(?:적룡포|적포)?(?:가|는|은|이)?(\d+(?:\.\d+)?)(?=cpm|회)/) ??
    clean.match(/(?<![\d.])(\d+(?:\.\d+)?)cpm(?:기준|에서시작|나오는데|(?:인데|이고)(?=.{0,35}(?:대신|교체|바꿔|바꾸|옮기|각인|질증|질량증가|추천)))/)
  );
  const before = pair ? Number(pair[1]) : current ? Number(current[1]) : undefined;
  const after = pair ? Number(pair[2]) : single && !current ? Number(single[1]) : undefined;
  const invalid =
    /(?:^|[^0-9])[-−]\d+(?:\.\d+)?(?:cpm|회)|cpm(?:이|은|을|:)?[-−]\d/.test(
      clean,
    ) || [before, after].some((rate) => rate != null && !validRate(rate));
  return { before, after, invalid };
}
// Standalone context such as "지금 6 CPM인데 각인 추천" is not a swap command.
export function statedCpm(text: string) {
  const q = compact(text);
  if (!hasCpm.test(q)) return;
  // Only a named red-dragon baseline can accompany a comparison with another build.
  if (mentionsRival(q) && !/연격|적룡포|적포|222/.test(q)) return;
  const rates = parseCpmRates(engravingSlot(q).text);
  if (!rates.invalid) return rates.before;
}

export type SettingCpmQuery = NonNullable<
  ReturnType<typeof settingCpmQuestion>
>;
