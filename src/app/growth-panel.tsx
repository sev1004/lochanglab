import { useState } from "react";
import type { EquipmentProfile } from "@/domain/character/equipment-parser";
import {
  adjustedBase,
  gradeStarts,
  canPolish,
  ella,
  starBonuses,
  editGrowth,
  equipmentLevels,
  observedStage,
  magicObservation,
  grades,
  isAccessory,
  magicRank,
  magicTable,
  magicValue,
  polishTable,
  primary,
  readGrowth,
  weaponSlots,
  type GrowthChange,
  type GrowthRow,
} from "@/domain/character/part-two-growth";
import "./growth.css";

const positions = [
  "무기",
  "완갑",
  "투구",
  "어깨",
  "견갑",
  "상의",
  "하의",
  "장갑",
  "허리띠",
  "목걸이",
  "귀걸이",
  "반지",
  "팔찌",
  "인장",
  "성물",
];
export function sortGear(items: EquipmentProfile[]) {
  return [...items].sort(
    (a, b) => positions.indexOf(a.slot) - positions.indexOf(b.slot),
  );
}
// Slot silhouettes remain legible when the equipment CDN is unavailable.
const slotArt: Record<string, string> = {
  무기: "M3 21 17 7M14 6 21 3 18 10ZM10 9 15 14M4 17 7 20",
  완갑: "M4 8 13 3 21 16 13 21ZM6 11 15 6M11 18 19 13M11 10 15 14",
  투구: "M5 19V10A7 7 0 0 1 19 10V19L15 21V12H9V21ZM4 10H20M12 3V9",
  견갑: "M3 11Q10 -2 21 8L19 17 9 21ZM4 11 13 8 20 9M6 15 13 12 20 13",
  어깨: "M3 11Q10 -2 21 8L19 17 9 21ZM4 11 13 8 20 9M6 15 13 12 20 13",
  상의: "M3 9 5 4 9 3Q12 10 15 3L19 4 21 9 17 11 17 21H7V11ZM7 12 12 15 17 12",
  하의: "M6 3H18L20 21H14L12 10 10 21H4ZM6 6H18",
  장갑: "M7 21 3 13Q2 10 5 11L7 13V5Q8 3 10 5V11 3Q12 1 13 3V10 5Q15 3 16 5V11 7Q19 5 19 8V15L16 21ZM6 18H17",
  허리띠: "M2 7H22V17H2ZM8 6H16V18H8ZM11 12H15",
  목걸이: "M3 4Q6 13 12 14 18 13 21 4M12 13 16 17 12 22 8 17ZM7 4Q12 17 17 4",
  귀걸이: "M8 7A4 4 0 1 1 12 10V12L16 17 12 22 8 17 12 12M16 4 20 8",
  반지: "M9 8A7 7 0 1 0 15 8M8 5 10 2H14L16 5 12 10ZM8 5H16",
  팔찌: "M3 12A9 7 0 1 0 21 12 9 7 0 1 0 3 12ZM4 15Q12 3 20 15M9 15 12 12 15 15 12 19Z",
  인장: "M12 2 21 7V17L12 22 3 17V7ZM12 6 17 12 12 18 7 12Z",
  성물: "M12 2 20 10 12 22 4 10ZM12 2V22M4 10H20",
};
function Icon({ item }: { item: EquipmentProfile }) {
  const [failed, setFailed] = useState<string | null>(null);
  const bonus = readGrowth(item).star;
  const stars = starBonuses.findIndex((x) => x === bonus);
  return (
    <span className="gear-art" data-gear-grade={item.grade} title={item.grade + " · " + item.slot}>
      {item.icon && item.icon !== failed ? (
        <img src={item.icon} alt="" onError={() => setFailed(item.icon ?? null)} />
      ) : (
        <span className="item-placeholder">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d={slotArt[item.slot] ?? slotArt.성물} />
          </svg>
        </span>
      )}
      {stars > 0 && (
        <svg
          viewBox="0 0 32 32"
          role="img"
          aria-label={stars + "성 기본 효과 +" + bonus + "%"}
        >
          <title>
            {stars}성 · 기본 효과 +{bonus}%
          </title>
          <path
            fill="#733ea0"
            stroke="#281342"
            strokeWidth="2.5"
            d="M16 1 20 7 27 5 25 12 31 16 25 20 27 27 20 25 16 31 12 25 5 27 7 20 1 16 7 12 5 5 12 7Z"
          />
          <path
            fill="#ae71ee"
            stroke="#f0d7ff"
            strokeWidth="1.6"
            d="M16 3 19 9 25 7 23 13 29 16 23 19 25 25 19 23 16 29 13 23 7 25 9 19 3 16 9 13 7 7 13 9Z"
          />
          <path
            fill="white"
            stroke="#623789"
            strokeWidth="1.5"
            d="M16 8 18 14 24 16 18 18 16 24 14 18 8 16 14 14Z"
          />
        </svg>
      )}
    </span>
  );
}
export function GearButton({
  item,
  number,
  active,
  onSelect,
}: {
  item: EquipmentProfile;
  number?: number;
  active: boolean;
  onSelect: () => void;
}) {
  const info = readGrowth(item);
  return (
    <button
      type="button"
      aria-label={item.slot + (number ?? "") + " 선택"}
      aria-pressed={active}
      onClick={(e) => {
        const box = e.currentTarget
          .closest(".gear-layout")
          ?.querySelector(".growth");
        onSelect();
        if (box && box.getBoundingClientRect().top > window.innerHeight - 230)
          box.scrollIntoView({ block: "start" });
      }}
    >
      <Icon item={item} />
      <span>
        <strong>
          {item.slot}
          {number ?? ""}
        </strong>
        <small>Lv. {info.level || "—"}</small>
      </span>
      <span className="gear-badge">
        {isAccessory(item.slot) ? "위상 " + info.phase : "+" + info.honing}
        <span className="dots" aria-label={"연마 " + info.polishing + "단계"}>
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} data-lit={i < info.polishing} />
          ))}
        </span>
      </span>
    </button>
  );
}
const display = (v: number, percent = false) =>
  "+" + (percent ? v.toFixed(2) + "%" : v.toLocaleString("ko-KR"));
function Options({
  item,
  original,
  enterMagic,
  magic,
  rows,
  update,
}: {
  item: EquipmentProfile;
  original?: EquipmentProfile;
  enterMagic?: (index: number, name: string) => void;
  magic: boolean;
  rows: GrowthRow[];
  update: (c: GrowthChange) => void;
}) {
  const { slot } = item;
  const phase = item.growth?.phase ?? 0;
  const title = magic ? "마력 주입" : "연마";
  const source = original && magic ? readGrowth(original) : null;
  const max = magic ? 3 : 5;
  const { polishing } = readGrowth(item);
  return (
    <div className="growth-effects" data-magic={magic} data-ui-width-group={title}>
      <h3 data-ui-width-row="">
        <span>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path fill="currentColor" fillRule="evenodd" d={magic
              ? "M12 0 22 12 12 24 2 12ZM12 4 5 12 12 20 19 12ZM12 7 15 12 12 17 9 12Z"
              : "M10 1C19 5 15 10 19 8 26 21 12 25 6 21 1 18 4 10 7 8L8 13C12 10 13 6 10 1ZM12 13Q7 21 12 21Q17 21 12 13Z"} />
          </svg>
          {title}
        </span>
        <small>
          {magic
            ? "위상에 따라 자동 환산"
            : rows.length + "줄 선택 · " + polishing + "단계"}
        </small>
      </h3>
      {Array.from({ length: max }, (_, index) => {
        const row = magic
          ? rows[index]
          : rows.find((r) => r.position === index);
        const table = magic ? magicTable(slot) : polishTable(slot, index);
        const values = row ? table[row.name] : undefined;
        const rank = !row
          ? -1
          : magic
            ? magicRank(slot, row, phase)
            : (values?.indexOf(row.value) ?? -1);
        const type = magic ? "magic" : "polish";
        const label = title + " " + (index + 1) + "줄";
        const select = (name: string, n: number) =>
          update({ type, index, name, rank: n });
        const names = Object.keys(table);
        const locked = magic && index > rows.length;
        const api = source?.magic[index];
        const origin =
          !magic || !row
            ? ""
            : item.growth?.manualMagic?.includes(index)
              ? "직접"
              : source?.phase === phase &&
                  api?.name === row.name &&
                  api?.value === row.value
                ? "조회"
                : magicObservation(slot, row.name, rank, phase) === row.value
                  ? "확인"
                  : "환산";
        return (
          <div
            className="growth-row"
            key={index}
            data-ui-width-row=""
            data-quality={magic ? rank : [0, 0, 1, 2, 2, 3, 5][rank]}
            data-empty={!row}
          >
            <span>{index + 1}</span>
            {locked ? (
              <small>이전 줄 개방 후 선택</small>
            ) : (
              <>
                <select
                  aria-label={label + " 효과"}
                  value={row?.name ?? ""}
                  onChange={(e) => {
                    const name = e.target.value;
                    const next = table[name];
                    const pos = rank < 0 ? (magic ? 2 : 0) : rank;
                    select(
                      name,
                      next && next[pos] == null
                        ? next.findIndex((x) => x != null)
                        : pos,
                    );
                  }}
                >
                  {!row ? (
                    <option value="">
                      {!magic && index >= polishing
                        ? "＋ 연마 개방"
                        : "＋ 효과 선택"}
                    </option>
                  ) : null}
                  {row && (!magic || index === rows.length - 1) ? (
                    <option value="">
                      {magic
                        ? "마지막 줄 삭제"
                        : index === polishing - 1
                          ? "마지막 줄 닫기"
                          : "효과 비우기"}
                    </option>
                  ) : null}
                  {row && !values ? (
                    <option value={row.name}>{row.name}</option>
                  ) : null}
                  {names.map((n) => (
                    <option key={n} value={n}>
                      {n === primary ? "힘 / 민첩 / 지능" : n}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={label + " " + (magic ? "등급" : "수치")}
                  disabled={!row || !values}
                  value={rank}
                  data-rank={magic ? rank : rank === 6 ? 4 : ""}
                  onChange={(e) =>
                    row &&
                    (e.target.value === "manual"
                      ? enterMagic?.(index, row.name)
                      : select(row.name, Number(e.target.value)))
                  }
                >
                  {rank < 0 ? (
                    <option value={-1}>{row ? origin || "조회값" : "—"}</option>
                  ) : null}
                  {magic && row && (
                    <option value="manual">수치 직접 입력</option>
                  )}
                  {row &&
                    values?.map((v, i) => {
                      const amount = magic
                        ? magicValue(slot, row.name, i, phase)
                        : v;
                      const pct = magic
                        ? row.name.startsWith("스킬")
                        : ["무기 공격력", "무력화 피해"].includes(row.name);
                      return (
                        <option key={i} disabled={v == null} value={i}>
                          {magic
                            ? grades[i]
                            : i === 6
                              ? "번뜩임"
                              : i + 1 + "단계"}{" "}
                          {amount == null
                            ? "미확인"
                            : i === rank
                              ? ""
                              : display(amount, pct)}
                        </option>
                      );
                    })}
                </select>
                <b>
                  {origin && <small data-source={origin}>{origin}</small>}
                  {row ? display(row.value, row.percent) : "—"}
                </b>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
export function GrowthPanel({
  item,
  apply,
  original,
  manual,
}: {
  item: EquipmentProfile;
  apply: (x: EquipmentProfile) => void;
  original?: EquipmentProfile;
  manual: boolean;
}) {
  const info = readGrowth(item);
  const { slot } = item;
  const accessory = isAccessory(slot);
  const isWeapon = weaponSlots.includes(slot);
  const value =
    info.base.find((b) => b.name === (isWeapon ? "무기 공격력" : "힘")) ??
    info.base[0];
  const stage = accessory ? info.phase : info.honing;
  const stageName = accessory ? "위상" : "재련";
  const [pending, setPending] = useState<
    | { type: "honing"; level: number }
    | { type: "magic"; index: number; name: string; rank: number }
    | null
  >(null);
  const percentage =
    pending?.type === "magic" && pending.name.startsWith("스킬");
  const gearLevels = equipmentLevels(item);
  const source = original ? readGrowth(original) : null;
  const fromApi = (type: "level" | "honing", level: number) =>
    type === "level"
      ? original?.grade === item.grade && source?.level === level
        ? source.base.find((r) => r.name === value?.name)?.value
        : undefined
      : source?.honing === level
        ? source.amp?.value
        : undefined;
  const lookup = (type: "level" | "honing", level: number) =>
    fromApi(type, level) ?? observedStage(item, type, level);
  const selectStage = (type: "honing", level: number) => {
    const amount = lookup(type, level);
    if (amount == null) {
      setPending({ type, level });
      return;
    }
    update({ type, level, amount: fromApi(type, level) });
  };
  const stages = Array.from({ length: accessory ? 12 : 26 }, (_, i) => i);
  const update = (action: GrowthChange) => {
    setPending(null);
    const next = editGrowth(item, action);
    if (next !== item) apply(next);
  };
  const ready =
    !!item.growth && gearLevels.length > 0 && (!item.tier || item.tier === 4);
  const gradeOk = ready && !!value && gearLevels.length > 0;
  const phaseOk = info.magic.every(
    (row) => magicRank(slot, row, info.phase) >= 0,
  );
  const autoStage = ready && (!accessory || phaseOk);
  const starred = canPolish(item);
  const total = value && adjustedBase(value.value, info.star);
  const power = accessory
    ? (info.phaseBonus?.value ?? (stage === 1 ? 0 : undefined))
    : (info.amp?.value ?? (stage === 0 ? 0 : undefined));
  const stageSource = (
    type: "level" | "honing",
    level: number,
    amount?: number,
  ) =>
    amount == null
      ? ""
      : fromApi(type, level) === amount
        ? "조회"
        : observedStage(item, type, level) === amount
          ? "환산"
          : (
                type === "honing"
                  ? item.growth?.manualHoning
                  : item.growth?.manualBase
              )
            ? "직접"
            : "미확인";
  return (
    <>
      <div className="growth-title">
        <Icon item={item} />
        <div>
          {gradeOk ? (
            <select
              className="growth-grade"
              aria-label="장비 등급"
              value={item.grade === "에스더" ? "에스더-" + ella(info.level) : item.grade}
              onChange={(event) => {
                const [grade, stage] = event.target.value.split("-");
                update({ type: "grade", grade, ella: stage ? Number(stage) as 2 | 3 | 4 : undefined });
              }}
            >
              {slot === "무기" && [4, 3, 2].map(n => (
                <option key={n} value={"에스더-" + n}>에스더 · 엘라 {n}단계</option>
              ))}
              {Object.keys(gradeStarts)
                .filter(grade => grade !== "에스더")
                .reverse()
                .map((grade) => (
                  <option key={grade} value={grade}>
                    {grade} · {slot}
                  </option>
                ))}
            </select>
          ) : (
            <small>
              {item.grade} · {slot}
            </small>
          )}
          <h2>{item.name}</h2>
        </div>
        <button
          type="button"
          disabled={!original || (!item.growth?.simulated && !pending)}
          onClick={() => {
            setPending(null);
            if (original) apply(original);
          }}
        >
          부위 복원
        </button>
      </div>
      <div className="growth-stages" data-ui-width-group="장비 성장">
        <div className="stage-fields" data-ui-width-row="">
          <label>
            <span>
              아이템 레벨
              <span className="stage-mobile-source">
                {" "}
                · {stageSource("level", info.level, value?.value)}
              </span>
            </span>
            <output className="auto-gear-level" aria-label="아이템 레벨">
              {info.level || "—"}
            </output>
            <small>
              <span>
                {value?.name ?? "기본 효과"}
                <span className="stage-source">
                  {" "}
                  · {stageSource("level", info.level, value?.value)}
                </span>
              </span>
              <b>{value ? display(value.value) : "—"}</b>
            </small>
          </label>
          <label>
            <span>
              {accessory ? "위상 단계" : "슬롯 재련"}
              {!accessory && (
                <span className="stage-mobile-source">
                  {" "}
                  · {stageSource("honing", stage, power)}
                </span>
              )}
            </span>
            <select
              aria-label={stageName + " 단계"}
              value={stage}
              disabled={!autoStage}
              onChange={(e) =>
                e.target.value === "manual"
                  ? setPending({ type: "honing", level: stage })
                  : accessory
                    ? update({ type: "phase", level: Number(e.target.value) })
                    : selectStage("honing", Number(e.target.value))
              }
            >
              {!stages.includes(stage) ? (
                <option value={stage}>{stage || "미확인"}</option>
              ) : null}
              {!accessory && stage > 0 && (
                <option value="manual">직접 입력</option>
              )}
              {stages.map((n) => (
                <option key={n} value={n}>
                  {n}단계
                  {!accessory && lookup("honing", n) == null ? " · 직접" : ""}
                </option>
              ))}
            </select>
            <small>
              {accessory ? (
                "기본 공격력"
              ) : (
                <span>
                  공격 증폭력
                  <span className="stage-source">
                    {" "}
                    · {stageSource("honing", stage, power)}
                  </span>
                </span>
              )}{" "}
              <b>{power == null ? "—" : display(power, accessory)}</b>
            </small>
          </label>
        </div>
        <div className="stage-fields" data-ui-width-row="">
          <label>
            <span>연마 단계</span>
            <select
              aria-label="연마 단계"
              value={info.polishing}
              disabled={!gradeOk}
              onChange={(e) =>
                update({ type: "polishing", level: Number(e.target.value) })
              }
            >
              {gearLevels.map((level, i) => (
                <option key={level} value={i}>
                  {i}단계
                </option>
              ))}
            </select>
            <small>
              <span>{starred ? "연마 옵션" : "아이템 레벨"}</span>
              <b>
                {starred
                  ? info.polish.length + " / " + info.polishing + "줄"
                  : info.level || "—"}
              </b>
            </small>
          </label>
          <label>
            <span>{item.grade === "에스더" ? "기본 효과" : "별 장비"}</span>
            <span className="star-choice" data-empty={!info.star}>
              <span aria-hidden="true">
                {[1, 2, 3].map((n) => (
                  <i key={n} data-active={info.star >= starBonuses[n]}>
                    ★
                  </i>
                ))}
              </span>
              <strong>{info.star ? "+" + info.star + "%" : "없음"}</strong>
              <select
                aria-label="별 장비"
                disabled={item.grade === "에스더" || !starred || !gradeOk}
                value={info.star}
                onChange={(e) =>
                  update({ type: "star", level: Number(e.target.value) })
                }
              >
                {starBonuses.map((pct, i) => (
                  <option value={pct} key={pct}>
                    {i ? "★".repeat(i) + " +" + pct + "%" : "없음"}
                  </option>
                ))}
              </select>
            </span>
            <small>
              <span>{starred ? "적용 후" : "고대 전용"}</span>
              <b>{total != null ? display(total) : "—"}</b>
            </small>
          </label>
        </div>
      </div>
      {pending && (
        <form
          className="growth-entry"
          key={
            pending.type === "magic"
              ? pending.name + pending.index
              : pending.type + pending.level
          }
          onSubmit={(e) => {
            e.preventDefault();
            const amount = Number(new FormData(e.currentTarget).get("amount"));
            if (!Number.isFinite(amount) || amount <= 0) return;
            update({ ...pending, amount });
          }}
        >
          <label htmlFor="stage-amount">
            {pending.type === "magic"
              ? "마력 " +
                (pending.index + 1) +
                "줄 " +
                pending.name +
                (percentage ? " (%)" : "")
              : "재련 " + pending.level + "단계 공격 증폭력"}{" "}
            · 툴팁 수치 입력
          </label>
          <div>
            <input
              id="stage-amount"
              name="amount"
              type="number"
              min={percentage ? 0.01 : 1}
              max={99999999}
              step={percentage ? 0.01 : 1}
              required
              placeholder="현재 수치 유지 중"
            />
            <button type="submit">적용</button>
            <button type="button" onClick={() => setPending(null)}>
              취소
            </button>
          </div>
        </form>
      )}
      {ready ? (
        <>
          {accessory && info.phase > 0 ? (
            <Options
              item={item}
              original={original}
              enterMagic={(index, name) =>
                setPending({ type: "magic", name, index, rank: -1 })
              }
              rows={info.magic}
              magic
              update={update}
            />
          ) : null}
          {starred && (
            <Options
              item={item}
              rows={info.polish}
              magic={false}
              update={update}
            />
          )}
        </>
      ) : null}
      <div className="growth-note">
        {item.grade === "에스더" && (
          <small>엘라 {ella(info.level)}단계 · {starred ? "기본 효과 +10%" : "연마 옵션 없음"} · 결속 피해 제외</small>
        )}
        {!gradeOk && (
          <small>기본 효과를 확인할 수 없어 조회값을 유지합니다.</small>
        )}
        {accessory && !phaseOk && (
          <small>마력 옵션 등급을 선택하면 위상을 바꿀 수 있습니다.</small>
        )}
        {gradeOk && (
          <small>
            등급과 연마 단계에 따라 아이템 레벨이 결정됩니다. 슬롯 재련과 위상은
            유지됩니다.
          </small>
        )}
        {starred && (
          <small>
            {accessory ? "숙련도" : "극대화"}는 3·5번 줄에서만 선택할 수
            있습니다.
          </small>
        )}
        {starred && (
          <small>
            별 효과는 이 부위의 기본 능력치에만 적용됩니다. 새로 열린 줄은 옵션
            선택 후 계산됩니다.
          </small>
        )}
        {accessory && (
          <small>마력 옵션 등급에서 수치를 직접 입력할 수 있습니다.</small>
        )}
        {manual && (
          <small>
            수동 공격력이 우선 적용 중입니다. 전투 조건에서 수동값을 비우면
            공격력도 함께 바뀝니다.
          </small>
        )}
      </div>
    </>
  );
}
