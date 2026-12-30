import { isAnalysisResult } from "./consult-analysis.ts";
import { failureCode, type Failure } from "./consult-health.ts";
import {
  fitConsultation,
  replyFailures,
  type ReplyFailure,
} from "./consult-request.ts";
import {
  checkReply,
  validScenarios,
  type Consultation,
} from "./glavier-consult.ts";

function pause(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

function recent(data: Consultation): Consultation {
  return {
    ...data,
    history: data.history.slice(-1),
    ...(data.context ? { context: { ...data.context, earlier: "" } } : {}),
  };
}

function repair(data: Consultation, reason: Failure) {
  if (reason === "provider" || reason === "network" || reason === "timeout") return data;
  if (reason === "context_length") {
    if (data.history.length <= 1 && !data.context?.earlier) return;
    return recent(data);
  }
  const retry =
    reason === "output_limit"
      ? "answer_size"
      : reason === "incomplete"
        ? "invalid"
        : reason;
  if (!data.context || !replyFailures.some((x) => x === retry)) return;
  return fitConsultation({
    ...data,
    context: { ...data.context, retry: retry as ReplyFailure },
  });
}

// The planning and explanation calls each get one retry within the shared deadline.
export function consultTransport(
  host: string,
  signal: AbortSignal,
  status: (text: string) => void,
  call: typeof fetch = fetch,
  wait = pause,
  deadline = Date.now() + 125000,
) {
  let retried = false;
  let reduced = false;
  let started = false;
  async function request(data: Consultation): Promise<unknown> {
    let attemptedRepair = false;
    let payload = reduced ? recent(data) : data;
    for (;;) {
      signal.throwIfAborted();
      let reason: Failure;
      let delay = 0;
      try {
        const phase = attemptedRepair ? "?step=retry" : started ? "?step=continue" : "";
        started = true;
        const response = await call(host + "/v1/glavier-consult" + phase, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
          credentials: "omit",
          redirect: "error",
        });
        const result = await response.json().catch(() => null);
        signal.throwIfAborted();
        if (response.ok) {
          if (payload.catalog && validScenarios(result, payload.catalog.length))
            return result;
          if (payload.planning) {
            if (isAnalysisResult(result)) return result;
            reason = "invalid";
          } else {
            const checked = checkReply(result, payload, false);
            if (checked.reply) return checked.reply;
            reason = checked.error;
          }
        } else {
          reason = failureCode(result?.error, response.status);
          const after = response.headers.get("Retry-After");
          if (after)
            delay = /^\d+$/.test(after)
              ? Number(after) * 1000
              : Date.parse(after) - Date.now();
        }
      } catch (e) {
        signal.throwIfAborted();
        if (!(e instanceof TypeError)) throw e;
        reason = "network";
      }
      if (attemptedRepair || !Number.isFinite(delay) || delay > 5000)
        throw Error(reason);
      const next = repair(payload, reason);
      const transient = reason === "provider" || reason === "network" || reason === "timeout";
      if (transient) delay = Math.max(delay, 600 + Math.random() * 400);
      if (!next || deadline - Date.now() < 10000 + delay) throw Error(reason);
      status(
        transient
          ? "연결이 불안정해 한 번 더 요청하고 있어요…"
          : reason === "context_length"
            ? "이전 대화만 줄여서 다시 요청하고 있어요…"
            : "계산 결과와 답변을 다시 대조하고 있어요…",
      );
      if (delay > 0) await wait(delay, signal);
      signal.throwIfAborted();
      if (deadline - Date.now() < 10000) throw Error(reason);
      attemptedRepair = retried = true;
      reduced ||= reason === "context_length";
      payload = next;
    }
  }
  return {
    request,
    get retried() {
      return retried;
    },
  };
}
