import type { ReactNode } from "react";
import type { CycleBuilderMode } from "./setting-types";

export function Artwork({
  icon,
  label,
  title,
  className,
  dataArkGrade,
}: {
  icon: string | null;
  label: string;
  title?: string;
  className?: string;
  dataArkGrade?: string;
}) {
  return (
    <span
      className={`compact-art${icon ? "" : " compact-art-empty"}${className ? ` ${className}` : ""}`}
      aria-label={title}
      data-tooltip={title}
      data-ark-grade={dataArkGrade}
    >
      {icon ? <img src={icon} alt="" /> : <span>{label}</span>}
    </span>
  );
}

export function CycleTile({
  id,
  skillName,
  icon,
  stance,
  sequence,
  order,
  sectionLength,
  useCount,
  onMove,
  onRemove,
  onCount,
  onDragStart,
  onDrop,
  onDragEnd,
  before,
  children,
}: {
  id: string;
  skillName: string;
  icon: string | null;
  stance: "focus" | "flurry" | "quasar" | undefined;
  sequence: boolean;
  order: number;
  sectionLength: number;
  useCount: number;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onCount: (count: number) => void;
  onDragStart: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
  before?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className="cycle-skill-tile"
      data-cycle-card-id={id}
      data-stance={stance}
      draggable={sequence}
      onDragStart={sequence ? onDragStart : undefined}
      onDragOver={sequence ? (event) => event.preventDefault() : undefined}
      onDrop={
        sequence
          ? (event) => {
              event.preventDefault();
              onDrop();
            }
          : undefined
      }
      onDragEnd={onDragEnd}
    >
      {before}
      <b className="cycle-skill-order">{order + 1}</b>
      <Artwork icon={icon} label={skillName.slice(0, 1)} title={skillName} />
      <span className="cycle-skill-name" title={skillName}>
        {skillName}
      </span>
      {children}
      {sequence ? (
        <div className="cycle-skill-actions">
          <button
            type="button"
            aria-label={skillName + " 한 칸 왼쪽 이동"}
            disabled={order === 0}
            onClick={() => onMove(-1)}
          >
            ←
          </button>
          <button
            type="button"
            aria-label={skillName + " 한 칸 오른쪽 이동"}
            disabled={order === sectionLength - 1}
            onClick={() => onMove(1)}
          >
            →
          </button>
        </div>
      ) : (
        <label className="cycle-use-count">
          <span>횟수</span>
          <input
            type="number"
            aria-label={skillName + " 사용 횟수"}
            min="0"
            step="1"
            value={useCount}
            onChange={(event) =>
              onCount(Math.max(0, Math.floor(Number(event.target.value) || 0)))
            }
          />
        </label>
      )}
      <button
        className="cycle-skill-remove"
        type="button"
        aria-label={skillName + " 삭제"}
        onClick={onRemove}
      >
        ×
      </button>
    </div>
  );
}
export function CycleHeading({ mode }: { mode: CycleBuilderMode }) {
  return (
    <div className="section-heading">
      <div>
        <h2>{mode === "count" ? "스킬 사용 횟수" : "스킬 사용 순서"}</h2>
        <small>
          {mode === "count"
            ? "스킬별 사용 횟수를 입력하세요."
            : "같은 구간에서 스킬을 끌거나 화살표로 순서를 바꾸세요."}
        </small>
      </div>
    </div>
  );
}
export function CycleModeControls({
  mode,
  onMode,
  onClear,
  empty,
  disableSequence = false,
}: {
  mode: CycleBuilderMode | null;
  onMode: (mode: CycleBuilderMode) => void;
  onClear: () => void;
  empty: boolean;
  disableSequence?: boolean;
}) {
  return (
    <>
      {" "}
      <fieldset
        className="cycle-builder-mode-options"
        aria-label="사이클 구성 방식"
      >
        <label
          className="cycle-builder-mode-option"
          data-tooltip="스킬을 실제 사용 순서대로 배치하고 이동할 수 있는 방식입니다."
        >
          <input
            type="radio"
            name="cycle-builder-mode"
            value="sequence"
            checked={mode === "sequence"}
            disabled={disableSequence}
            onChange={() => onMode("sequence")}
          />
          <span>사이클 방식</span>
        </label>
        <label
          className="cycle-builder-mode-option"
          data-tooltip="동일한 스킬과 버프 조합을 묶어 사용 횟수로 계산하는 방식입니다."
        >
          <input
            type="radio"
            name="cycle-builder-mode"
            value="count"
            checked={mode === "count"}
            onChange={() => onMode("count")}
          />
          <span>횟수 방식</span>
        </label>
      </fieldset>
      <button
        type="button"
        className="cycle-clear-button"
        onClick={onClear}
        disabled={empty}
      >
        전체 스킬 제거
      </button>
    </>
  );
}
export function CycleGroup({
  section,
  label,
  count,
  required,
  children,
}: {
  section: string;
  label: string;
  count: number;
  required: boolean;
  children: ReactNode;
}) {
  return (
    <section className="cycle-section-panel" data-cycle-section={section}>
      <div className="cycle-section-panel-heading">
        <strong>
          {label}
          <small>{count}회</small>
        </strong>
        {count === 0 ? (
          <span>{required ? "이 구간에 스킬을 추가하세요." : "선택 구간"}</span>
        ) : null}
      </div>
      <div className="cycle-list sequence-mode">{children}</div>
    </section>
  );
}
