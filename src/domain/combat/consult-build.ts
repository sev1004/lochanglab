import type { CharacterProfile } from "../character/character-mapper.ts";
import type { Change, Plan } from "./free-optimizer.ts";
import { compareAllocations } from "./consult-allocation.ts";

type Score = { attackSpeed: number; moveSpeed: number; dps: number };
export type Build = "222" | "333" | "113" | "122" | "절제";
export const setupCheckQuestion =
  "현재 세팅을 점검해 줘. 특성·각인·트포·아크그리드 코어 중 잘 맞는 부분과 먼저 손볼 부분을 짚어 줘. " +
  "계산한 개선안이 있으면 우선순위대로 최대 3개까지 현재 대비 DPS 증감과 실전 단점을 알려 줘. 지금 세팅이 더 좋으면 유지할 이유를 알려 줘.";

export function currentBuild(style: string, grid?: string | null): Build | undefined {
  if (style === "절제") return "절제";
  if (style === "절정" && (grid === "222" || grid === "333" || grid === "113" || grid === "122")) return grid;
}
export function adviceBuild(
  style: string,
  grid: string | null | undefined,
  question: string,
): Build | undefined {
  const q = question.replace(/\s/g, "");
  if (
    !/최선|각인.*배치|최적|세팅|셋팅|세팅법|특성|스탯|스텟|배분|분배|포인트|신속|기량|진단|추천|강해|더세게/.test(
      q,
    )
  )
    return;
  if (
    /에아달린|가디언프론티어|가토|일숙|대신|제외|바꿔|교체|안쓸|고정|변경하지|만추천|만비교/.test(
      grid === "222" ? q.replace(/(?:질증|질량증가)(?:은|는|을|를)?(?:제외|안쓸)/g, "") : q,
    )
  )
    return;
  if (
    /보석|장비|트포|트라이포드|코어|펫|룬|사이클/.test(q) &&
    !/최적|특성|스탯|스텟|배분|분배/.test(q)
  )
    return;
  if (style === "절제")
    return /절정|연격|적기|창식/.test(q) ? undefined : "절제";
  if (style !== "절정" || /절제/.test(q)) return;
  const named = [/연격|222/, /창식|333/, /113/, /122/];
  const codes = ["222", "333", "113", "122"] as const;
  if (
    named.some((re, i) => re.test(q) && codes[i] !== grid) ||
    (/적기/.test(q) && grid !== "113" && grid !== "122")
  )
    return;
  return codes.find((c) => c === grid);
}

export const buildRules: Record<Build, string> = {
  "222":
    "연격은 적룡포 사용 횟수를 지키는 게 중요하다. 고정 CPM에서만 유리한 저공속 세팅을 우선 추천하지 않는다. 특화 16P와 특화 펫을 먼저 점검한다. 아드 사용 시 공속과 이속 모두 140%를 채우는 최소 신속과 나머지 기량이 운용 기준이다. 공이속은 비교 기준이며 낮은 속도도 계산한다. 아드가 유물 4단계 미만이면 마효증 4와 같은 슬롯에서 비교한다. 끊김이 잦으면 적기와 실전 기록을 비교한다.",
  "333":
    "창식이는 특화 16P와 질증 기준 이속 140%를 우선하고 신속 쿨감과 기량·치명 효율을 비교한다. 청맹적과 적룡포·유성강천·굉열파·맹룡열파의 쿨 정렬을 살핀다. 질증을 마효증으로 대체하지 않는다.",
  "113":
    "적기 113은 청맹적·맹룡 우회 베기와 맹룡 피해 보석 우선순위를 점검한다. 강제 백어택은 운명 발동 후 한 번이다. 전분 쿨 활용률과 백어택을 본다.",
  "122":
    "적기 122는 맹룡 추가 베기와 적룡포·굉열파·유성강천 위주 피해 보석을 점검한다. 강제 백어택은 운명 발동 후 한 번이다. 전분 쿨 활용률과 백어택을 본다.",
  절제: "절제는 스킬별 실전 사용 횟수와 쿨 활용률을 보고 신속과 기량을 비교한다. 연격의 적룡포 기준이나 절정의 스탠스 조건을 가져오지 않는다.",
};

// Only a deliberate comparison can introduce Mass Increase into a 222 consultation.
// A bare mention in a negative constraint must not unlock the book.
export function massIntent(question: string) {
  const q = question.replace(/\s/g, "");
  if (!/질증|질량증가/.test(q)) return "default";
  if (/(?:질증|질량증가)(?:은|는|을|를|이|가|도)?(?:안쓰|안써|안쓸|안낄|안끼|쓰지|제외|없이|빼|빼고|말고|미채용|금지|싫|대신|없어)/.test(q))
    return "exclude";
  return "compare";
}

export function chainSpeedConcern(question: string) {
  return massIntent(question) === "compare" &&
    /공속|공격\s*속도|느려|느리|밀리|밀려|cpm|분당|손익분기|사이클/i.test(question);
}

export function consultChanges(
  changes: Change[],
  profile: CharacterProfile,
  build: Build | undefined,
  question: string,
  grid: string | null | undefined = build ?? profile.arkGrid?.shorthand,
  intent?: { mass: ReturnType<typeof massIntent>; includeSlots: boolean },
) {
  const mass = intent?.mass ?? massIntent(question);
  const chain = grid === "222";
  const booksAndStats = chain && (intent?.includeSlots || /각인|배치/.test(question) || mass === "exclude") &&
    !/트포|트라이포드|코어|아크그리드/.test(question);
  const fixedSpec =
    (build === "222" || build === "333") &&
    profile.arkPassive.stats?.some(
      (s) => s.name === "특화" && s.level === 16,
    ) &&
    !/특화.{0,8}(?:빼|낮|줄|감소|내려|옮|→|-|−)/.test(question);
  return changes.filter(
    (c) =>
      !(chain && mass !== "compare" && c.book === "질량 증가") &&
      !(booksAndStats && c.group !== "각인" && c.group !== "특성") &&
      !(
        build &&
        build !== "절제" &&
        c.group === "코어" &&
        (c.slot ?? 3) < 3 &&
        !/코어|아크그리드/.test(question)
      ) &&
      !(fixedSpec && c.group === "특성" && c.from === "특화") &&
      !(
        build === "333" &&
        c.from === "질량 증가" &&
        c.book === "마나 효율 증가" &&
        !/마효|마나 효율 증가/.test(question)
      ),
  );
}

// Rank among current inventory and already validated edits. Keep a speed choice even
// when the stat move alone loses DPS and was pruned by the general search.
export async function buildShortlist(
  build: Build,
  profile: CharacterProfile,
  base: Score,
  plans: Plan[],
  singles: Plan[],
  inspect: (p: CharacterProfile) => Score | null,
  signal: AbortSignal,
) {
  const pool = [...plans, ...singles];
  const tuned = build === "222" || build === "333";
  const stat = singles.filter((p) => p.changes[0].group === "특성");
  const swap = singles.filter((p) => {
    const c = p.changes[0];
    const names =
      build === "222"
        ? ["아드레날린", "마나 효율 증가"]
        : ["질량 증가", "아드레날린"];
    return c.book && names.includes(c.book) && names.includes(c.from);
  });
  if (tuned)
    for (const book of swap) {
      let start = performance.now();
      for (const p of stat) {
        if (performance.now() - start > 24) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          start = performance.now();
        }
        signal.throwIfAborted();
        const candidate = book.changes[0].apply(p.profile);
        const value = inspect(candidate);
        if (value && Number.isFinite(value.dps) && value.dps > 0)
          pool.push({
            changes: [...book.changes, ...p.changes],
            profile: candidate,
            dps: value.dps,
          });
      }
    }
  const sorted = pool.sort((a, b) => b.dps - a.dps);
  const best = sorted.find((p) => Math.round(p.dps) > Math.round(base.dps));
  const speedOk = (p: CharacterProfile, s: Score) => {
    if (!p.arkPassive.stats?.some((x) => x.name === "특화" && x.level === 16))
      return false;
    return s.moveSpeed >= 140 && (build === "333" || s.attackSpeed >= 140);
  };
  const hasSpeed = tuned && speedOk(profile, base);
  const speedChoices = tuned
    ? sorted.filter((p) => {
        if (hasSpeed && p.dps <= base.dps) return false;
        if (p.changes.some((c) => c.group === "코어")) return false;
        const result = inspect(p.profile);
        return result && speedOk(p.profile, result);
      })
    : [];
  const points = (p: Plan, name: string) =>
    p.profile.arkPassive.stats?.find((x) => x.name === name)?.level ?? 0;
  const preferred =
    build === "222"
      ? speedChoices
          .filter((p) =>
            p.profile.engravingDetails.some((e) => e.name === "아드레날린"),
          )
          .sort(
            (a, b) =>
              points(a, "신속") - points(b, "신속") ||
              points(b, "기량") - points(a, "기량"),
          )
      : [];
  const speed = preferred[0] ?? speedChoices[0];
  const book = tuned ? swap.sort((a, b) => b.dps - a.dps)[0] : undefined;
  return { best, speed, book, hasSpeed };
}

// Re-evaluate the actual slot permutations for a shortlisted replacement.
// Slot enhancements belong to positions, relic levels travel with the books.
export async function optimizeBookSlots(
  plan: Plan, score: (p: CharacterProfile) => number, signal: AbortSignal,
) {
  if (!plan.changes.some(c => c.book) || plan.changes.some(c => c.group === "각인" && !c.book))
    return plan;
  const {best} = await compareAllocations(plan.profile, [], [], score, signal);
  const slot = best[1];
  if (!slot || Math.round(slot.dps) <= Math.round(plan.dps)) return plan;
  const beforeSlot = plan.changes.map(c => c.book
    ? {...c, text: c.text.replace(/\s*\/\s*슬롯\s*\+\d+$/, "")}
    : c);
  const batch = [...beforeSlot, ...slot.changes];
  return { ...slot, changes: batch };
}
