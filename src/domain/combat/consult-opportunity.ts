import type { CharacterProfile } from "../character/character-mapper.ts";
import type { Plan } from "./free-optimizer.ts";
import {
  bookAliases,
  engravingSlot,
  namedBooks,
} from "./consult-allocation.ts";
import type { RaidSpeedPolicy } from "./consult-speed.ts";

const mana = "마나 효율 증가",
  adrenaline = "아드레날린";
const attributes = ["기량", "신속", "치명", "특화"];
type Transfer = { from: string; to: string; points?: number };
// A follow-up remembers the question, never the former result or an applicable plan.
export type ComparisonTopic = {
  grid: string;
  transfer?: Transfer;
  book: string;
  from: string;
  level?: number;
  raid: RaidSpeedPolicy;
};
export function readTopic(value: unknown): ComparisonTopic | undefined {
  if (!value || typeof value !== "object") return;
  const { grid, transfer, book, from, level, raid } = value as ComparisonTopic;
  if (
    typeof grid !== "string" ||
    !/^(?:절제|[0-9]{3}|미정)$/.test(grid) ||
    ![book, from].every((x) => Object.values(bookAliases).includes(x)) ||
    typeof raid?.meal !== "boolean" ||
    typeof raid.support !== "boolean" ||
    (level != null && (!Number.isInteger(level) || level < 0 || level > 4))
  )
    return;
  if (
    transfer &&
    (!attributes.includes(transfer.from) ||
      !attributes.includes(transfer.to) ||
      (transfer.points != null &&
        (!Number.isInteger(transfer.points) ||
          transfer.points < 1 ||
          transfer.points > 16)))
  )
    return;
  return {
    grid,
    book,
    from,
    level,
    raid: { meal: raid.meal, support: raid.support },
    transfer: transfer
      ? { from: transfer.from, to: transfer.to, points: transfer.points }
      : undefined,
  };
}

const compact = (s: string) => s.replace(/\s/g, "");
function readLevel(text: string) {
  text = text
    .replace(/한칸/g, "1칸")
    .replace(/두칸/g, "2칸")
    .replace(/세칸/g, "3칸")
    .replace(/네칸/g, "4칸");
  const stage = text.match(
    /^(?:유물각인서|유물각인|유각|유물|각인서)?(?:은|는|이|가|을|를)?(?:지금|현재)?\+?(\d{1,2})(칸|단계|장|(?!\d|\.\d))/,
  );
  if (!stage) return;
  const n = Number(stage[1]),
    unit = stage[2];
  const rest = text.slice(stage[0].length);
  if (
    /^(?:슬롯|[pP]|중첩|스택|포인트|씩|당|가격|에\d+골|더|남았|남아|(?:을|를|만|은|이)?(?:보유|구매|샀|사면|살까|살건|가지고|있어|있는데|미활성|안읽|안배|구입|필요|남|사야|부족))/.test(
      rest,
    )
  )
    return;
  if (unit === "장") return n <= 20 ? Math.floor(n / 5) : undefined;
  if (!unit && !/^(?:유각|유물|각인서)/.test(text)) return;
  return n <= 4 ? n : undefined;
}

export function bookLevels(question: string, previous?: ComparisonTopic) {
  const text = engravingSlot(question).text;
  const levels: Record<string, number> = {};
  const mentioned = namedBooks(text);
  for (const [short, name] of Object.entries(bookAliases)) {
    if (!mentioned.includes(name)) continue;
    const match = text.match(
      new RegExp(
        "(?:" +
          compact(name) +
          "|" +
          short +
          (short === "마효" ? "증?" : "") +
          ")(?:은|는|이|가|을|를)?(?:지금|현재|아직)?",
      ),
    );
    if (!match) continue;
    const stage = readLevel(
      text.slice(match.index! + match[0].length).replace(/^[,，·/]+/, ""),
    );
    if (stage != null) levels[name] = stage;
  }
  if (!mentioned.length && previous) {
    const rest = text.replace(
      /^(?:그러면|그럼|근데|나는|난|나|지금|아직|겨우|딱|고작)*/,
      "",
    );
    const n = readLevel(rest);
    if (n != null) levels[previous.book] = n;
  }
  return levels;
}

export function statTransfer(question: string): Transfer | undefined {
  const q = compact(question).replace(/(\d+)(?:포인트|포|p)(?![a-z])/gi, "$1P");
  if (
    /시너지|백어택|중첩|실전|보석|트포|슬롯|대신|각인도|동시|같이|프리셋|[~～]/.test(
      q,
    )
  )
    return;
  const names = [...q.matchAll(/기량|신속|치명(?!타)|특화/g)];
  if (
    names.length !== 2 ||
    names[0][0] === names[1][0] ||
    !/옮|빼|내리|줄이|바꾸|바꿔|이동|전환|주면|찍|넣|몰아|투자|돌리|돌려|보내|넘기|으로가|으로하|→|->/.test(
      q,
    )
  )
    return;
  const [a, b] = names;
  // Only particles and point verbs attached to an attribute carry direction.
  // Later clauses ("8.5 CPM에서", "레이드에서") describe the comparison.
  const between = q.slice(a.index + a[0].length, b.index);
  const tail = q.slice(b.index + b[0].length);
  const source =
    /^(?:에서|(?:은|는|이|가|을|를)?(?:\d+P?)?(?:을|를|만)?(?:빼|내리|줄이|줄여))/;
  const destination = /^(?:은|는|을|를)?(?:\d+P?)?(?:으로|로|에(?!서))/;
  const reverse =
    !source.test(between) && (destination.test(between) || source.test(tail));
  const points = [...q.matchAll(/(\d+)P(?![a-z])/gi)].map((m) => Number(m[1]));
  if (!points.length)
    for (const m of q.matchAll(
      /(?:기량|신속|치명|특화)(?:에서|으로|로)?(\d+)(?=빼|줄|옮|주|넣|찍|을|를)/g,
    ))
      points.push(Number(m[1]));
  if (new Set(points).size > 1 || points.some((n) => n < 1 || n > 16)) return;
  return {
    from: reverse ? b[0] : a[0],
    to: reverse ? a[0] : b[0],
    points: points[0],
  };
}

export function followup(question: string, prior?: ComparisonTopic) {
  if (!prior) return;
  const levels = bookLevels(question, prior);
  if (namedBooks(question).some((b) => b !== prior.book && b !== prior.from))
    return;
  if (
    Object.hasOwn(levels, prior.book) ||
    (prior.level != null && statTransfer(question))
  )
    return prior;
  if (
    /^(?:그럼|그러면|그래도|그런데|근데)?(?:그거|그게|아직도|그래도|그조건|그상태|둘중|둘중에|여전히|이래도|그러면)*(?:뭐가|뭐가더|어느게|더)?(?:이득|손해|유리|좋|쎄|세(?!팅)|나아|그래|맞아|얼마|몇퍼|차이)/.test(
      compact(question),
    )
  )
    return prior;
}

// All comparisons start at the same snapshot. Isolate a transfer from a single
// engraving replacement so the improvement is not attributed to the wrong edit.
export function compareOpportunity(
  question: string,
  profile: CharacterProfile,
  grid: string,
  raid: RaidSpeedPolicy,
  singles: Plan[],
  base: number,
  levels: Record<string, number>,
  prior?: ComparisonTopic,
  move?: Transfer,
) {
  const q = compact(question);
  const transfer = move ?? statTransfer(q) ?? prior?.transfer;
  const active = profile.engravingDetails.map((x) => x.name);
  const manual = Object.keys(levels);
  const named = namedBooks(q);
  const bookFixed =
    /(?:특성|스탯|스텟|이것|이거)만|각인(?:은|을)?(?:고정|유지|그대로|빼고|제외|건들지|건드리지|바꾸지)|(?:아드(?:레날린)?|마효증?)(?:은|는|를)?(?:고정|유지|제외|빼고|안써|안쓸|없어)/.test(
      q,
    );
  const focused =
    transfer ||
    prior ||
    (manual.length === 1 &&
      namedBooks(q).length <= 1 &&
      !/트포|시너지|중첩|슬롯|보석|같이|직접계산|전분|다른|교체해|배치/.test(
        q,
      ));
  if (
    !focused ||
    (transfer &&
      named.length &&
      !prior &&
      !bookFixed &&
      !manual.length &&
      !named.every((name) => active.includes(name)))
  )
    return;
  const choices: { plan: Plan; kind: string }[] = [];
  const moves = transfer
    ? singles.filter(
        ({ changes: [c] }) =>
          c.group === "특성" &&
          c.from === transfer.from &&
          c.to === transfer.to,
      )
    : [];
  const specific = moves.find(
    (p) => p.changes[0].points === (transfer?.points ?? 1),
  );
  const bestMove = transfer?.points ? specific : moves[0];
  if (specific)
    choices.push({
      plan: specific,
      kind: transfer?.points ? "요청한 특성 이동" : "특성 1P 비교",
    });
  if (
    bestMove &&
    bestMove !== specific &&
    Math.round(bestMove.dps) > Math.round(base)
  )
    choices.push({ plan: bestMove, kind: "같은 방향 최고 DPS" });
  const notes: string[] = [];
  if (transfer)
    notes.push(
      transfer.from +
        " → " +
        transfer.to +
        (transfer.points
          ? " " + transfer.points + "P 요청"
          : " 이동량 미지정 · 1P 기준과 같은 방향에서 가능한 이동량 비교") +
        (specific
          ? ""
          : " · 요청량을 옮길 수 없어 계산 불가. 다른 포인트를 요청값으로 쓰지 않는다."),
    );
  // Prefer the build's conventional pair. For other loadouts, compare the
  // best eligible one-slot replacement, never a reallocation or multi-edit.
  const preferred = grid === "333" ? "질량 증가" : mana;
  const target =
    prior?.book ??
    (manual.length === 1
      ? manual[0]
      : active.includes(adrenaline)
        ? preferred
        : adrenaline);
  const source =
    prior?.from ?? (target === adrenaline ? preferred : adrenaline);
  const swaps = bookFixed
    ? []
    : singles.filter(({ changes }) => {
        const c = changes[0];
        return (
          changes.length === 1 &&
          c.group === "각인" &&
          c.book &&
          c.slot != null &&
          Object.values(bookAliases).includes(c.book) &&
          Object.values(bookAliases).includes(c.from) &&
          !(grid === "333" && c.from === "질량 증가" && c.book === mana)
        );
      });
  const eligible = swaps.find(
    ({ changes: [c] }) => c.from === source && c.book === target,
  );
  // Explicit exclusions and the source slot of a prior turn are binding.
  const alternative =
    eligible ??
    (prior
      ? undefined
      : manual.length === 1
        ? swaps.find(({ changes: [c] }) => c.book === target)
        : !active.includes(source)
          ? swaps[0]
          : undefined);
  const from = alternative?.changes[0].from ?? source;
  const book = alternative?.changes[0].book ?? target;
  const level = levels[book] ?? prior?.level;
  const stronger =
    alternative &&
    Math.round(alternative.dps) >
      Math.round(Math.max(base, bestMove?.dps ?? 0));
  if (alternative && (stronger || prior || level != null)) {
    choices.push({
      plan: alternative,
      kind: stronger ? "각인 교체 대안" : "각인 조건 재계산",
    });
    notes.push(
      "같은 슬롯에서 " +
        from +
        " → " +
        book +
        " 단독 교체는 " +
        (stronger
          ? "현재 및 요청한 특성안보다 높다."
          : "현재와 특성안 중 가장 높은 값보다 우위가 없다.") +
        " 동시에 바꾼 결과로 해석하지 않는다.",
    );
  } else if (prior && !alternative)
    notes.push(
      "이전 각인 교체는 현재 조건으로 계산할 수 없다. 이전 수치를 재사용하지 않는다.",
    );
  if (!choices.length && !transfer && !prior) return;
  const topic =
    alternative && choices.some((x) => x.plan === alternative)
      ? { grid, book, from, transfer, level, raid }
      : undefined;
  return { choices, notes, topic };
}
