import { useState } from "react";
import { ORIGINAL_REFERENCE } from "./setting-types";
import type { SavedSetting, SavedSettingSnapshot } from "./setting-types";
import { settingDiff, skillDpsDiff } from "./setting-diff";
import "./setting-comparison.css";

const integer = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const signed = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0, signDisplay: "exceptZero" });
const percent = new Intl.NumberFormat("ko-KR", { style: "percent", signDisplay: "exceptZero", minimumFractionDigits: 2 });
const show = (x: number | null | undefined) => x == null ? "—" : integer.format(x);
const compact = (value: number | null | undefined) => {
  if (value == null) return "—";
  const n = Math.abs(value);
  if (n >= 1e8) return (value / 1e8).toFixed(2) + "억";
  if (n >= 1e4) return (value / 1e4).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "만";
  return show(value);
};
const metrics = [
  ["finalAttackPower", "공격력", ""],
  ["baseCriticalRate", "치명타 적중률", "%"],
  ["criticalDamagePercent", "치명타 피해", "%"],
  ["attackSpeedPercent", "공격 속도", "%"],
  ["moveSpeedPercent", "이동 속도", "%"],
  ["cycleSeconds", "사이클 시간", "초"],
  ["averageBackAttackRate", "평균 백어택", "%"],
  ["averageCooldownRate", "평균 쿨 활용률", "%"],
] as const;
const direction = (x: number) => x > 0 ? "up" : x < 0 ? "down" : "same";

export function SettingComparison({
  current: editor, original, save, ready, reference, choices, selectedId, select, openCycle, children, tools, consultOnly,
}: {
  consultOnly?:boolean;
  children: React.ReactNode;
  tools?: React.ReactNode;
  current: SavedSettingSnapshot;
  original: SavedSettingSnapshot | null;
  save: () => void;
  ready: boolean;
  reference: SavedSettingSnapshot | null;
  choices: SavedSetting[];
  selectedId: string;
  select: (id: string) => void;
  openCycle: () => void;
}) {
  const [detailId, setDetailId] = useState("editor");
  const plans = [
    { id: ORIGINAL_REFERENCE, name: "조회 원본", snapshot: original, savedAt: "" },
    ...choices,
  ];
  const target = plans.find(row => row.id === detailId && row.id !== selectedId);
  const current = target?.snapshot ?? editor;
  const targetLabel = target?.name ?? "현재 편집";
  const referenceLabel = plans.find(row => row.id === selectedId)?.name ?? "조회 원본";
  const rows = [...plans, { id: "editor", name: "현재 편집", snapshot: editor, savedAt: "" }];
  const before = reference?.comparisonSummary;
  const after = current.comparisonSummary;
  const left = before?.expectedDps;
  const right = after?.expectedDps;
  const delta = left != null && right != null ? right - left : null;
  const changes = reference ? settingDiff(reference, current) : [];
  const count = changes.reduce((sum, x) => sum + x.rows.length, 0);
  const skills = skillDpsDiff(before, after);
  const changedSkills = skills.filter(s => Math.round(s.delta) !== 0);
  const icons = new Map(current.character.skills.map(s => [s.name, s.icon]));
  const largest = Math.abs(skills[0]?.delta ?? 0);
  const conditionsChanged = changes.some(x => x.group === "전투 조건" || x.group === "사이클" || x.group === "직접 입력");
  return (
    <div className="battle-body comparison">
      {!consultOnly && <>
      {tools}
      <section aria-label="DPS 비교">
        <div className="compare-top">
          <h2>세팅 비교</h2>
          <button className="plan-save" type="button" disabled={!ready} onClick={save}>
            ＋ 현재 안 저장
          </button>
        </div>
        <p>{reference
          ? <>{referenceLabel} 대비 증감률을 표시하고 있어요. <button type="button" onClick={() => { setDetailId("editor"); select(""); }}>비교 해제</button></>
          : "조회 원본이나 저장한 안을 선택하면 편집 중인 세팅을 유지하면서 DPS 차이를 볼 수 있어요."}</p>
        <div className="plan-list" data-ui-width-group="세팅별 비교">
          <div className="plan-line plan-heading" data-ui-width-row="">
            <span>기준 선택</span><span>예상 DPS</span><span>기준 대비</span>
          </div>
          {rows.map(row => {
            const summary = row.snapshot?.comparisonSummary;
            const dps = summary?.expectedDps;
            const ratio = dps != null && left != null && left > 0 ? (dps - left) / left : null;
            const active = row.id === selectedId;
            return (
              <div className="plan-line" key={row.id} data-reference={active} data-ui-width-row="">
                <label title={row.savedAt || row.name}>
                  {row.id !== "editor" ? (
                    <input type="radio" name="compare-reference" checked={active}
                      aria-label={row.name + " 기준으로 선택"}
                      onChange={() => {
                        if (!selectedId || row.id === detailId) setDetailId(selectedId || "editor");
                        select(row.id);
                      }} />
                  ) : <span className="edit-mark" aria-hidden="true">✎</span>}
                  <span>{row.name}</span>
                  {summary?.coreLabel && <small>{summary.coreLabel}</small>}
                </label>
                <strong title={show(dps)}>{compact(dps)}</strong>
                <b data-direction={ratio == null ? "same" : direction(ratio)}>
                  {active ? "기준" : ratio == null ? "—" : percent.format(ratio)}
                </b>
              </div>
            );
          })}
        </div>
        {reference && <>
        <div className="compare-top plan-detail">
          <h2>상세 비교</h2>
          <label>
            비교 대상
            <select value={target?.id ?? "editor"} aria-label="비교 대상"
              onChange={e => setDetailId(e.target.value)}>
              {rows.filter(row => row.id !== selectedId).map(row => (
                <option value={row.id} key={row.id}>{row.name}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="compare-score">
          <div>
            <small>{referenceLabel} DPS</small>
            <strong>{compact(left)}</strong>
            <small>{show(left)}</small>
          </div>
          <div>
            <small>{targetLabel} DPS</small>
            <strong>{compact(right)}</strong>
            <small>{show(right)}</small>
          </div>
          <div aria-live="polite" data-direction={delta == null ? "same" : direction(delta)}>
            <small>{referenceLabel} 대비</small>
            <strong>{delta != null && left != null && left > 0 ? percent.format(delta / left) : "—"}</strong>
            <small>{delta == null ? "—" : signed.format(delta)}</small>
          </div>
        </div>
        <p>
          {delta == null ? "양쪽에 공격력과 사이클이 있어야 DPS를 비교할 수 있어요."
            : conditionsChanged ? "전투 조건, 직접 입력 또는 사이클 변경도 DPS 차이에 포함됩니다."
            : !count && !changedSkills.length && delta === 0 ? "두 세팅이 같아요."
            : changedSkills.length ? "DPS 변동이 가장 큰 스킬은 " + changedSkills[0].name + " (" + signed.format(changedSkills[0].delta) + ")입니다."
            : "저장 당시 계산 결과와 비교하고 있어요."}
          {!target && right == null && (
            <button type="button" onClick={openCycle}>사이클 설정</button>
          )}
        </p>
        {before && after && (
          <details>
            <summary>전투 지표 비교</summary>
            <div data-ui-width-group="전투 지표 비교">
              <div className="compare-row compare-header" data-ui-width-row="">
                <span>지표</span>
                <span>{referenceLabel}</span>
                <span>{targetLabel}</span>
              </div>
              {metrics.map(([key, label, unit]) => {
                const format = (value: number, dps?: number | null) => {
                  if (value == null || (dps == null && (key === "cycleSeconds" || key.startsWith("average")))) return "—";
                  return unit ? value.toFixed(2) + unit : show(value);
                };
                return (
                  <div className="compare-row" key={key} data-ui-width-row="">
                    <span>{label}</span>
                    <span>{format(before[key], left)}</span>
                    <span>{format(after[key], right)}</span>
                  </div>
                );
              })}
            </div>
          </details>
        )}
        </>}
      </section>
      {reference && count > 0 && (
        <section aria-label="변경 내역">
          <h2>
            변경 내역
            <small>{count}개 항목</small>
          </h2>
          {changes.map(({ group, rows }) => (
            <div key={group} className="compare-group" data-ui-width-group={group + " 비교"}>
              <div className="compare-row compare-header" data-ui-width-row="">
                <strong>{group}</strong>
                <span>{referenceLabel}</span>
                <span>{targetLabel}</span>
              </div>
              {rows.map(row => (
                <div key={row.name} className="compare-row" data-ui-width-row="">
                  <span>{row.name}</span>
                  <span>{row.before ?? "—"}</span>
                  <span>{row.after ?? "—"}</span>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}
      {reference && changedSkills.length > 0 && (
        <section aria-label="스킬별 DPS">
          <h2>
            스킬별 DPS
            <small>변경된 {changedSkills.length}개 · 변동폭 순</small>
          </h2>
          <div data-ui-width-group="스킬별 DPS 비교">
            <div className="compare-row compare-skill compare-header" data-ui-width-row="">
              <span>스킬</span>
              <span>{referenceLabel}</span>
              <span>{targetLabel}</span>
              <span>증감</span>
            </div>
            {changedSkills.map(skill => (
              <div key={skill.name} className="compare-row compare-skill" data-ui-width-row="">
                <span className="skill-label">
                  {icons.get(skill.name) && (
                    <img src={icons.get(skill.name) ?? undefined}
                      width={24} height={24} alt="" />
                  )}
                  {skill.name}
                </span>
                <span data-label={referenceLabel}>{show(skill.before)}</span>
                <span data-label={targetLabel}>{show(skill.after)}</span>
                <strong data-direction={direction(skill.delta)}>
                  {signed.format(skill.delta)}
                  <i aria-hidden="true" style={{ width: (largest ? Math.abs(skill.delta) / largest * 100 : 0) + "%" }} />
                </strong>
              </div>
            ))}
          </div>
          <p>스킬별 DPS는 전체 DPS에 해당 스킬의 피해 비중을 곱한 값입니다.</p>
        </section>
      )}
      </>}
      {children}
    </div>
  );
}
