"use client";
import { useEffect, useRef, useState } from "react";
import { trackUsage } from "../lib/usage";
import type { CharacterProfile } from "../domain/character/character-mapper";
import {
  tracerAdvice,
  dpsLabel,
  type AnalysisRow,
} from "../domain/combat/tracer-advice";
import type { RunOptions } from "../domain/combat/tracer-loop";
import {
  notesFor,
  validTracerRequest,
  validTracerAnswer,
  type TracerAnswer,
} from "../lib/tracer-consult";
import { tracerNotes, tracerSource } from "../data/tracer-knowledge";
import {
  historyLimit,
  questionLimit,
  secretText,
} from "../lib/consult-session";
import { endpoint } from "./setting-advisor";
import "./glavier-consult.css";

export type TracerTurn = {
  question: string;
  table: AnalysisRow[];
  reply?: TracerAnswer;
  notice?: string;
  refs: number[];
};

export function TracerConsult({
  original,
  profile,
  options,
  photons,
  open,
  chat: [turns, save],
}: {
  original: CharacterProfile;
  profile: CharacterProfile;
  options: RunOptions;
  photons: number;
  chat: [TracerTurn[], React.Dispatch<React.SetStateAction<TracerTurn[]>>];
  open: (tool: string) => void;
}) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const task = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    const el = log.current;
    if (el?.lastElementChild)
      el.scrollTop =
        el.lastElementChild.getBoundingClientRect().top -
        el.getBoundingClientRect().top +
        el.scrollTop;
  }, [turns]);
  const quasar = options.style === "퀘이사 프로토콜";
  const samples = [
    [
      "세팅 점검",
      "지금 세팅에서 가장 먼저 점검할 것과 보유 장비로 가능한 최적화를 알려줘.",
    ],
    [
      "프리셋 비교",
      "내 장비 기준으로 프리셋을 비교해줘. 허수와 실전 차이도 알려줘.",
    ],
    [
      "사이클 점검",
      "현재 순서에서 운명이 언제 발동하고 어떤 연계를 놓치기 쉬워?",
    ],
    ["보석 우선순위", "지금 보석 배치에서 어떤 스킬을 먼저 챙길까?"],
    !options.shots.length
      ? [
          "DPS 확인",
          "현재 스킬 중 추천 순서와 다른 스킬을 짚고 DPS를 보려면 어떻게 해야 하는지 알려줘.",
        ]
      : options.grid.해?.name === "오로라 아처"
        ? ["스텔라 타이밍", "오로라 아처에서 스텔라를 언제 쓰는 게 좋아?"]
        : options.grid.해?.name === "무명의 사수"
          ? [
              "퓨실 초기화",
              "현재 순서에서 체이싱 볼트로 퓨실레이드가 초기화돼?",
            ]
          : quasar
            ? [
                "변신 타이밍",
                "현재 퀘이사 코어에서 포톤을 다 채우고 변신해야 해?",
              ]
            : [
                "불굴과 동시 탄착",
                "셀레 111 불굴과 동시 탄착을 비교해줘. 트라이에 더 좋은 쪽은?",
              ],
  ];
  function cancel() {
    task.current?.abort();
    task.current = null;
    setBusy(false);
  }
  async function ask(question: string) {
    if (busy || !question.trim()) return;
    if (secretText(question) || question.length > questionLimit) {
      setError(
        "인증 정보는 제외하고 " + questionLimit + "자 이내로 입력하세요.",
      );
      return;
    }
    const history = turns
      .filter((t) => t.reply)
      .slice(-3)
      .map(
        (t) => t.question.slice(0, 150) + " → " + t.reply!.answer.slice(0, 235),
      );
    const { request, table } = tracerAdvice(
      original,
      profile,
      options,
      photons,
      question.trim(),
      history,
    );
    if (!validTracerRequest(request)) {
      setError("질문과 현재 세팅을 확인해 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    setInput("");
    const controller = new AbortController();
    task.current = controller;
    const turn: TracerTurn = { question, table, refs: [] };
    let recovered = false;
    try {
      const host = endpoint();
      if (!host) throw Error("상담 서버 미설정");
      for (let i = 0; i < 2; i++) {
        const response = await fetch(
          host + "/v1/tracer-consult" + (i ? "?step=retry" : ""),
          {
            method: "POST",
            credentials: "omit",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(request),
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(65000),
            ]),
          },
        );
        const result = await response.json();
        if (response.ok && validTracerAnswer(result, request)) {
          turn.reply = result;
          recovered = i > 0;
          turn.refs = [...new Set(result.sources)];
          break;
        }
        if (
          i === 0 &&
          response.status === 502 &&
          ["invalid", "incomplete", "provider_500", "provider_503"].includes(
            result.error,
          )
        )
          continue;
        turn.notice =
          response.status === 429
            ? "상담 한도에 도달했어요."
            : "상담 답변을 확인하지 못했어요.";
        break;
      }
    } catch {
      if (controller.signal.aborted) return;
      turn.notice = "상담 서버에 연결할 수 없어요.";
    } finally {
      if (task.current === controller) {
        task.current = null;
        setBusy(false);
      }
    }
    if (!controller.signal.aborted) {
      if (!turn.reply)
        turn.refs = notesFor(request)
          .slice(0, 3)
          .map((n) => n.id);
      trackUsage(turn.reply ? recovered ? "chat_recovered" : "chat" : "chat_fallback", "트레이서");
      save((prev) => [...prev, turn].slice(-historyLimit));
    }
  }
  return (
    <section className="free-opt">
      <div className="consult">
        <header>
          <h2>AI 상담</h2>
          {!!turns.length && (
            <button
              type="button"
              onClick={() => {
                cancel();
                save([]);
                setInput("");
                setError("");
              }}
            >
              새 대화
            </button>
          )}
        </header>
        <p>
          현재 세팅의 계산 결과와 트레이서 공략을 함께 살펴봐요. 비교만으로
          세팅이 바뀌지 않아요.
        </p>
        <div className="consult-log" ref={log} aria-live="polite">
          {turns.map((turn, i) => (
            <article key={i}>
              <p className="consult-user">{turn.question}</p>
              <strong>
                {turn.reply ? "GPT 상담" : "계산기 참고 자료"} ·{" "}
                {turn.table[0].label} · {dpsLabel(turn.table[0].dps)}
              </strong>
              {turn.table[0].note && <p>{turn.table[0].note}</p>}
              {turn.reply ? (
                <div className="consult-answer">
                  <p>
                    <strong>{turn.reply.answer}</strong>
                  </p>
                  <p>{turn.reply.reason}</p>
                  <p>{turn.reply.action}</p>
                </div>
              ) : (
                <p role="alert">
                  {turn.notice} 아래에서 계산 결과와 관련 자료를 확인하세요.
                </p>
              )}
              {turn.table.length > 1 && (
                <>
                  <div
                    className="consult-table-wrap"
                    role="region"
                    tabIndex={0}
                    aria-label="상담 시점의 DPS 비교"
                  >
                    <table className="consult-table">
                      <thead>
                        <tr>
                          <th>세팅</th>
                          <th>주기</th>
                          <th>이론 DPS</th>
                          <th>증감</th>
                        </tr>
                      </thead>
                      <tbody>
                        {turn.table.map((r, k) => {
                          const base = turn.table[0].dps;
                          const delta =
                            !r.differentClock && base && r.dps != null && k
                              ? (r.dps / base - 1) * 100
                              : null;
                          return (
                            <tr key={r.label}>
                              <th scope="row">{r.label}</th>
                              <td>
                                {r.seconds ? r.seconds.toFixed(2) + "초" : "—"}
                              </td>
                              <td>{dpsLabel(r.dps)}</td>
                              <td
                                data-tone={
                                  !delta
                                    ? undefined
                                    : delta > 0
                                      ? "gain"
                                      : "loss"
                                }
                              >
                                {delta == null
                                  ? "—"
                                  : (delta > 0 ? "+" : "") +
                                    delta.toFixed(2) +
                                    "%"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <small>
                    {turn.table[0].dps &&
                    turn.table.some((r) => r.differentClock)
                      ? "시간 기준이 다른 프리셋은 증감을 생략했어요. "
                      : ""}
                    각 행은 독립적인 비교예요. 일부 피해는 툴팁 역산값이며 실제
                    게이지 수급과 시전 시간은 제외해요.
                  </small>
                  {turn.table
                    .slice(1)
                    .filter((r) => r.note)
                    .map((r) => (
                      <p key={r.label}>
                        {r.label} · {r.note}
                      </p>
                    ))}
                </>
              )}
              {turn.refs.map((id) => {
                const n = tracerNotes.find((n) => n.id === id);
                return (
                  n && (
                    <details key={id}>
                      <summary>
                        인벤 · {n.build} {n.title}
                      </summary>
                      <p>{n.note}</p>
                      <a
                        href={tracerSource(id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        공략 원문 보기 ↗
                      </a>
                    </details>
                  )
                );
              })}
            </article>
          ))}
        </div>
        <div className="consult-samples">
          {samples.map(([name, q]) => (
            <button
              type="button"
              key={name}
              disabled={busy}
              onClick={() => void ask(q)}
            >
              {name}
            </button>
          ))}
        </div>
        <textarea
          aria-label="트레이서 상담 질문"
          rows={3}
          value={input}
          placeholder={
            quasar
              ? "예) 변신 후 기본 공격과 스킬은 어떤 순서로 써?"
              : "예) 궁니르가 자꾸 빗나가는데 333으로 바꿀까?"
          }
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void ask(input);
            }
          }}
        />
        <div className="consult-send">
          <small>
            질문과 최근 대화 3회, 계산에 필요한 세팅을 전송해요. 개인정보는
            입력하지 마세요.
          </small>
          {busy ? (
            <button type="button" onClick={cancel}>
              중단
            </button>
          ) : (
            <button
              type="button"
              disabled={!input.trim()}
              onClick={() => void ask(input)}
            >
              상담 보내기
            </button>
          )}
        </div>
        {busy && <p role="status">세팅과 공략을 대조하고 있어요…</p>}
        {error && <p role="alert">{error}</p>}
        <div className="consult-samples">
          {["프리셋 비교", "자동 최적화"].map((name) => (
            <button type="button" key={name} onClick={() => open(name)}>
              현재 {name} 열기
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
