// Server attempts and browser outcomes have different denominators. Keep the
// two vocabularies separate so a public usage event cannot become a server error.
export const errorLabels = {
  metrics: "수치 불일치",
  reference: "후보·출처 오류",
  answer_size: "답변 길이 초과",
  invalid: "응답 형식 오류",
  output_limit: "출력 한도",
  context_length: "입력 한도",
  incomplete: "답변 미완성",
  refusal: "응답 거절",
  network: "연결 오류",
  timeout: "시간 초과",
  provider: "외부 서버 일시 오류",
  rejected: "외부 요청 거부",
  limit: "요청 제한",
  quota: "이용 한도 소진",
  auth: "인증 오류",
  disabled: "상담 비활성",
  input: "요청 형식 오류",
  unknown: "기타 오류",
} as const;
export type Failure = keyof typeof errorLabels;
export type Attempt = "reply" | "simulation" | Failure;
export const outcomes = [
  "chat",
  "chat_recovered",
  "chat_fallback",
  "chat_failed",
] as const;
export type Outcome = (typeof outcomes)[number];
export type HealthRow = { day: string; event: Attempt | Outcome; n: number };

export function isAttempt(event: unknown): event is Attempt {
  return (
    typeof event === "string" &&
    (event === "reply" ||
      event === "simulation" ||
      Object.hasOwn(errorLabels, event))
  );
}

export function failureCode(reason: unknown, status: number): Failure {
  if (status === 429) return reason === "quota" ? "quota" : "limit";
  if (status === 401 || status === 403) return "auth";
  if (status >= 400 && status < 500) return "input";
  if (typeof reason === "string" && Object.hasOwn(errorLabels, reason))
    return reason as Failure;
  if (typeof reason === "string" && /^provider_[1-4]\d\d$/.test(reason))
    return "rejected";
  if (status === 504) return "timeout";
  return status >= 500 ? "provider" : "unknown";
}

export function consultSummary(rows: HealthRow[]) {
  const counts = new Map(rows.map((row) => [row.event, row.n]));
  const count = (event: HealthRow["event"]) => counts.get(event) ?? 0;
  const errors = (Object.keys(errorLabels) as Failure[])
    .map((key) => ({ label: errorLabels[key], n: count(key) }))
    .filter((row) => row.n > 0)
    .sort((a, b) => b.n - a.n);
  const failed = errors.reduce((sum, row) => sum + row.n, 0);
  const recovered = count("chat_recovered");
  const answered = count("chat") + recovered;
  const fallback = count("chat_fallback");
  const missing = count("chat_failed");
  return {
    errors,
    failed,
    attempts: failed + count("reply") + count("simulation"),
    recovered,
    answered,
    fallback,
    missing,
    reported: answered + fallback + missing,
  };
}
