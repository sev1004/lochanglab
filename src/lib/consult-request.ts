import type { Consultation } from "./glavier-consult.ts";
import { secretText } from "./consult-session.ts";

export const CONSULT_BYTES = 512 * 1024;
export const replyFailures = [
  "metrics",
  "reference",
  "answer_size",
  "invalid",
] as const;
export type ReplyFailure = (typeof replyFailures)[number];

// The equipment, skills and cycle in setup are always the current calculation.
// Auxiliary material has its own bounds so saved history cannot push them out.
export type ConsultContext = {
  configured: { attackSpeed: number; moveSpeed: number } | null;
  raidAssumption: string;
  timing: string[];
  practice: string[];
  candidates: string[];
  preferences: string;
  earlier: string;
  retry?: ReplyFailure;
};

export function validContext(value: unknown): value is ConsultContext {
  if (!value || typeof value !== "object") return false;
  const x = value as ConsultContext;
  const fields = [
    "configured",
    "raidAssumption",
    "timing",
    "practice",
    "candidates",
    "preferences",
    "earlier",
    "retry",
  ];
  const line = (s: unknown, max: number) =>
    typeof s === "string" && s.length <= max && !secretText(s);
  const lines = (a: unknown, max: number) =>
    Array.isArray(a) && a.length <= max && a.every((s) => line(s, 1024));
  const speed = x.configured;
  return (
    Object.keys(x).every((k) => fields.includes(k)) &&
    (speed === null ||
      (!!speed &&
        typeof speed === "object" &&
        Object.keys(speed).length === 2 &&
        [speed.attackSpeed, speed.moveSpeed].every(
          (n) => Number.isFinite(n) && Math.abs(n) < 1000,
        ))) &&
    line(x.raidAssumption, 350) &&
    lines(x.timing, 32) &&
    lines(x.practice, 64) &&
    lines(x.candidates, 24) &&
    line(x.preferences, 1200) &&
    line(x.earlier, 6500) &&
    (x.retry === undefined || replyFailures.includes(x.retry))
  );
}

const byteLength = (x: unknown) =>
  new TextEncoder().encode(JSON.stringify(x)).byteLength;

// Never truncate a candidate/change index or lose current data on the second call.
// Prefer the latest complete turns, then short recaps of older turns.
export function fitConsultation(req: Consultation): Consultation {
  let size = byteLength(req);
  if (size <= CONSULT_BYTES) return req;
  const history = [...req.history];
  const fitted = { ...req, history };
  if (req.context?.earlier) {
    size -= byteLength(req.context.earlier) - byteLength("");
    fitted.context = { ...req.context, earlier: "" };
  }
  for (let i = 0; size > CONSULT_BYTES && i < history.length - 1; i++) {
    const line = history[i];
    if (line.length <= 400) continue;
    const short = line.slice(0, 390).trimEnd() + " …";
    history[i] = short;
    size -= byteLength(line) - byteLength(short);
  }
  while (size > CONSULT_BYTES && history.length > 1)
    size -= byteLength(history.shift()) + 1;
  if (byteLength(fitted) > CONSULT_BYTES)
    throw Error(
      "현재 세팅과 후보가 상담 용량을 초과했어요. 비교할 항목을 줄여 주세요.",
    );
  return fitted;
}

// A follow-up replaces the entire candidate set. No old c0/c1 or skill impacts may survive.
export function simulatedRequest(
  req: Consultation,
  options: Consultation["options"],
  reports: string[],
): Consultation {
  const { catalog, context, planning, analysis, ...rest } = req;
  const setup = req.setup.filter(
    (s) =>
      !/^(?:c\d+ 스킬 DPS|후보 진단 |세팅 진단 |사용자가 선택한 무료 추천)/.test(
        s,
      ),
  );
  return fitConsultation({
    ...rest,
    options,
    simulated: options.length,
    setup: context ? setup : [...setup, ...reports],
    ...(context ? { context: { ...context, candidates: reports } } : {}),
  });
}
