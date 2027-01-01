import { useState, useRef } from "react";
import {failureLabels,lookupDiagnostic,type Stage} from "@/lib/lostark-api/diagnostics";
import { fetchCharacter, OPERATOR_API_ENABLED } from "@/lib/lostark-api/client";
import { mapCharacterResponse } from "@/domain/character/character-mapper";
import { supportPreview, supportNames, identityDefault } from "@/domain/combat/support-preview";
import { lookupCharacter } from "@/lib/character-storage";
import { trackSearch, trackSearchFailure } from "@/lib/usage";
type Result = ReturnType<typeof supportPreview>;
export type SupportBinding = {
  attack: number | null | undefined;
  attackMultiplier: number;
  select: (support: Result | null) => void;
};
export function SupportLink({
  apiKey,
  attack,
  attackMultiplier,
  selected,
  select,
}: SupportBinding & {
  selected: Result | null;
  apiKey: string;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const token = useRef(0);

  const [result, set] = useState<Result | null>(null);
  const [message, tell] = useState("");
  const [busy, wait] = useState(false);
  const [name, edit] = useState("");
  async function search() {
    const query = name.trim();
    if (!query || busy) return;
    const id = ++token.current;
    set(null);
    wait(true);
    tell("조회 중…");
    let stage:Stage="config";
    try {
      const lookup = await lookupCharacter(query, async () => {
        if (!apiKey.trim() && !OPERATOR_API_ENABLED)
          throw new Error("API 설정에서 키를 등록해 주세요.");
        stage="client";
        const raw=await fetchCharacter(query, apiKey.trim() || undefined);
        stage="mapping";
        const mapped=mapCharacterResponse(raw);
        stage="profile";
        return mapped;
      }, {refresh:true, main:false});
      if (id !== token.current) return;
      try {
        set(supportPreview(lookup.profile));
        trackSearch(lookup.profile.className,true);
        tell((lookup.cached ? "저장본" : "API 조회") + " · " + new Date(lookup.savedAt).toLocaleString("ko-KR") +
          (lookup.persistent ? "" : " · 현재 탭에서만 유지"));
      } catch (error) {
        const wrongJob=error instanceof Error && error.message==="support";
        trackSearchFailure({code:wrongJob?"NOT_SUPPORT":"MAPPING"},true,!!apiKey.trim(),"support");
        tell(wrongJob?"서포터 캐릭터를 입력해 주세요.":"서포터 정보를 확인할 수 없어요.");
      }
    } catch (error) {
      if (id !== token.current) return;
      trackSearchFailure(!apiKey.trim() && !OPERATOR_API_ENABLED ? {code:"OPERATOR_DISABLED"} : error,true,!!apiKey.trim(),stage);
      const {code}=lookupDiagnostic(error,!!apiKey.trim(),stage);
      tell(!apiKey.trim() && !OPERATOR_API_ENABLED ? "API 설정에서 키를 등록해 주세요." :
        "조회 실패 · "+failureLabels[code]);
    } finally {
      if (id === token.current) wait(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="support-trigger"
        onClick={() => {
          set(selected);
          edit(selected?.name ?? "");
          tell("");
          modal.current?.showModal();
        }}
      >
        {selected ? selected.name + " · 연결됨" : "＋ 서포터 연결"}
      </button>
      <dialog
        className="support-search"
        ref={modal}
        aria-label="서포터 연결"
        onClose={() => {
          token.current++;
          wait(false);
        }}
      >
        <header>
          <strong>서포터 연결</strong>
          <button type="button" onClick={() => modal.current?.close()}>
            닫기
          </button>
        </header>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            search();
          }}
        >
          <input
            autoFocus
            aria-label="서포터 닉네임"
            placeholder="서포터 닉네임"
            value={name}
            onChange={(e) => {
              edit(e.target.value);
              set(null);
              tell("");
              token.current++;
              wait(false);
            }}
          />
          <button disabled={busy || !name.trim()}>검색</button>
        </form>
        <div role="status">{message}</div>
        {result && (
          <article>
            <h3>
              {result.name} · {result.job}
            </h3>
            <small>
              {result.server}　기본 공격력{" "}
              {result.base?.toLocaleString() ?? "미확인"}
            </small>
            <p>
              아군 공격 강화 합계　
              <b>
                {result.parts.length
                  ? "+" + result.amount.toFixed(2) + "%"
                  : "미확인"}
              </b>
            </p>
            {result.parts.map((part, i) => (
              <div key={i}>
                {part.name}　+{part.value}%
              </div>
            ))}
            {result.skills.map((s) => (
              <p key={s.name}>
                {s.name} · {s.rate}% / 지원 보석 {s.gem}%<br />
                딜러 공증 반영 시 공격력 증가　
                <b>
                  {s.gain
                    ? "+" +
                      Math.round(s.gain*attackMultiplier).toLocaleString() +
                      (attack
                        ? " (+" + ((100 * s.gain * attackMultiplier) / attack).toFixed(2) + "%)"
                        : "")
                    : "미확인"}
                </b>
              </p>
            ))}
            {!result.skills.length && <p>공증 스킬 계수를 확인할 수 없어요.</p>}
            <fieldset className="buff-picks">
              <legend>DPS 적용 조건 · 유효율</legend>
              {([
                { name: "기본 적용", keys: ["attack", "ink", "brand", "assistance"] },
                { name: "구간 버프", keys: ["haste", "moon", "secondary", "bright", "mir", "fate"] },
              ] as const).map(group => {
                const rows = group.keys.map(key => {
                  if (result.job === "바드" && key === "haste") return null;
                  const b = result.buffs;
                  const [ink, moon, mir] = supportNames[result.job];
                  const title = { haste: "공격속도", fate: "운명", attack: "공증", ink, brand: "낙인", assistance: "스킬 지원", moon, secondary: b.secondaryName, bright: "추가 강화", mir }[key];
                  const pct = (v: number) => "+" + Number(v.toFixed(3)) + "%";
                  const descriptions = {
                    haste: "공격속도 " + pct(b.haste ?? 0),
                    fate: "운명 · " + [
                      b.fateIdentity && moon + " 강화 " + pct(b.fateIdentity),
                      b.fateAttack && "공증 +" + b.fateAttack.toLocaleString(),
                      b.fateSpecial && mir + " 추가 " + pct(b.fateSpecial),
                    ].filter(Boolean).join(" · "),
                    attack:
                      "고정 공증 " +
                      Math.max(
                        0,
                        ...result.skills.map((s) => s.gain ?? 0),
                      ).toLocaleString() +
                      " (최대 1종)",
                    ink: ink + " " + pct(b.ink) + " · 공이속 " + pct(b.speed),
                    brand: "낙인 " + pct(b.brand),
                    assistance:
                      "스킬 피해 " + pct(b.skill) + " · 위력 " + pct(b.power),
                    moon: moon + (result.job === "바드" ? " 3버블 " : " ") + pct(b.moon) +
                      (b.move ? " · 이속 " + pct(b.move) : ""),
                    secondary: b.secondaryName + " " + pct(b.secondary ?? 0) +
                      (b.secondaryMove ? " · 이속 " + pct(b.secondaryMove) : ""),
                    bright: moon + " 추가 강화 " + pct(b.bright),
                    mir: mir + " " + pct(b.mir),
                  };
                  const available = {
                    haste: b.haste,
                    fate: b.fateAttack || b.fateSpecial || b.fateIdentity,
                    attack: result.skills.some((s) => s.gain),
                    ink: b.ink || b.speed,
                    brand: b.brand,
                    assistance: b.skill || b.power,
                    moon: b.moon,
                    secondary: b.secondary,
                    bright: b.bright,
                    mir: b.mir,
                  };
                  if (!available[key]) return null;
                  return (
                    <div className="buff-row" key={key}>
                      <label>
                      <input
                        type="checkbox"
                        checked={!!result.enabled[key]}
                        disabled={key === "bright" && !result.enabled.moon && !result.enabled.secondary}
                        onChange={(e) =>
                          set({
                            ...result,
                            enabled: {
                              ...result.enabled,
                              [key]: e.target.checked,
                            },
                          })
                        }
                      />
                        <span>
                          {descriptions[key]}
                          {key === "moon" && (
                            <small className="haste-detail">
                              아덴 기본값 {identityDefault[result.job].toFixed(2)}%
                            </small>
                          )}
                          {key === "secondary" && (
                            <small className="haste-detail">{moon} 기준 {b.secondaryRate}% · {result.job === "바드" ? "3버블 16초" : "60초"}</small>
                          )}
                          {key === "mir" && b.specialBoost > 0 && (
                            <small className="haste-detail">전용 코어 강화 {pct(b.specialBoost)} 포함 · 운명 별도</small>
                          )}
                          {key === "haste" && b.hasteDetail && (
                            <small className="haste-detail">{b.hasteDetail}</small>
                          )}
                        </span>
                      </label>
                      <input
                        type="number"
                        aria-label={title + " 유효율"}
                        min={0}
                        max={100}
                        step="any"
                        value={result.uptime?.[key] ?? 100}
                        onChange={event => set({
                          ...result,
                          uptime: {
                            ...result.uptime,
                            [key]: Math.max(0, Math.min(100, Number(event.target.value))),
                          },
                        })}
                        onFocus={event => event.target.select()}
                      />
                      <span>%</span>
                    </div>
                  );
                });
                if (!rows.some(Boolean)) return null;
                return (
                  <div className="buff-group" key={group.name}>
                    <h4>{group.name}</h4>
                    {rows}
                  </div>
                );
              })}
            </fieldset>
            <small>
              체크한 항목만 유효율로 가중합니다. 미체크 항목도 미리 입력할 수 있습니다.
              공증은 최대 1종, 추가 강화는 해당 버프 활성 구간 기준입니다.
              {(result.job === "바드" || result.job === "발키리") &&
                " 아덴·추가 버프·초각성 피해 증가 합산은 실측 전 가정입니다."}
            </small>
            <button
              type="button"
              onClick={() => {
                select(result);
                modal.current?.close();
              }}
            >
              {selected?.name === result.name ? "버프 적용" : "이 서포터 연결"}
            </button>
          </article>
        )}
        {selected && (
          <button
            type="button"
            onClick={() => {
              select(null);
              modal.current?.close();
            }}
          >
            연결 해제
          </button>
        )}
      </dialog>
    </>
  );
}
