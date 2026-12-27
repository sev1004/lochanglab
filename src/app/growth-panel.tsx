import type { EquipmentProfile } from "@/domain/character/equipment-parser";
import {
  amplification,
  editGrowth,
  gearBase,
  gearLevels,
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
function Icon({ item }: { item: EquipmentProfile }) {
  return item.icon ? (
    <img src={item.icon} alt="" />
  ) : (
    <span className="item-placeholder">◇</span>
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
        {isAccessory(item.slot)
          ? "위상 " + (info.phase || "—")
          : "+" + info.honing}
        <span
          className="dots"
          aria-label={"연마 " + info.polish.length + "단계"}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} data-lit={i < info.polish.length} />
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
  magic,
  rows,
  update,
}: {
  item: EquipmentProfile;
  magic: boolean;
  rows: GrowthRow[];
  update: (c: GrowthChange) => void;
}) {
  const { slot } = item;
  const phase = item.growth?.phase ?? 0;
  const title = magic ? "마력 주입" : "연마";
  const max = magic ? 3 : 5;
  return (
    <div className="growth-effects" data-ui-width-group={title}>
      <h3 data-ui-width-row="">
        {title}
        <small>
          {magic ? "위상에 따라 자동 환산" : rows.length + " / 5 개방"}
        </small>
      </h3>
      {Array.from({ length: max }, (_, index) => {
        const row = rows[index];
        const table = magic ? magicTable(slot) : polishTable(slot, index);
        const values = row && table[row.name];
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
        const locked = index > rows.length || (magic && !row);
        return (
          <div
            className="growth-row"
            key={index}
            data-ui-width-row=""
            data-empty={!row}
          >
            <span>{index + 1}</span>
            {locked ? (
              <small>
                {magic ? "조회된 옵션 없음" : "이전 줄 개방 후 선택"}
              </small>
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
                  {!row ? <option value="">＋ 효과 선택</option> : null}
                  {row && !magic && index === rows.length - 1 ? (
                    <option value="">마지막 줄 닫기</option>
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
                  onChange={(e) => select(row.name, Number(e.target.value))}
                >
                  {rank < 0 ? (
                    <option value={-1}>{row ? "조회값" : "—"}</option>
                  ) : null}
                  {values?.map((v, i) => {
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
                <b>{row ? display(row.value, row.percent) : "—"}</b>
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
  const stages = Array.from(
    { length: accessory ? 11 : 25 },
    (_, i) => i + 1,
  ).filter((n) => accessory || amplification(slot, n));
  const update = (action: GrowthChange) => {
    const next = editGrowth(item, action);
    if (next !== item) apply(next);
  };
  const ready =
    !!item.growth && item.grade === "고대" && (!item.tier || item.tier === 4);
  const gradeOk = ready && !!value && gearLevels.includes(info.level);
  const phaseOk =
    info.phaseHeader >= 0 &&
    !!info.phase &&
    info.magic.every((row) => {
      const factor = 100 + 15 * (info.phase - 1),
        units = Math.round(row.value * (row.percent ? 100 : 1));
      return (
        Math.floor((Math.ceil((units * 100) / factor) * factor) / 100) === units
      );
    });
  const autoStage = ready && (accessory ? phaseOk : !!info.amp);
  const power = accessory
    ? (info.phaseBonus?.value ?? (stage === 1 ? 0 : undefined))
    : info.amp?.value;
  const estimated =
    gearBase(slot, info.level)?.estimated ||
    (!accessory && amplification(slot, stage)?.estimated);
  return (
    <>
      <div className="growth-title">
        <Icon item={item} />
        <div>
          <small>
            {item.grade} · {slot}
          </small>
          <h2>{item.name}</h2>
        </div>
        <button
          type="button"
          disabled={!original || !item.growth?.simulated}
          onClick={() => original && apply(original)}
        >
          부위 복원
        </button>
      </div>
      <div className="stage-fields">
        <label>
          아이템 레벨
          <select
            disabled={!gradeOk}
            aria-label="아이템 레벨"
            value={info.level}
            onChange={(e) =>
              update({ type: "level", level: Number(e.target.value) })
            }
          >
            {!gearLevels.includes(info.level) ? (
              <option value={info.level}>{info.level || "미확인"}</option>
            ) : null}
            {gearLevels.map((n) => (
              <option key={n} value={n}>
                {n}
                {gearBase(slot, n)?.estimated ? " · 추정" : ""}
              </option>
            ))}
          </select>
          <small>
            {value?.name ?? "기본 효과"}{" "}
            <b>{value ? display(value.value) : "—"}</b>
          </small>
        </label>
        <label>
          {stageName} 단계
          <select
            aria-label={stageName + " 단계"}
            value={stage}
            disabled={!autoStage}
            onChange={(e) =>
              update({
                type: accessory ? "phase" : "honing",
                level: Number(e.target.value),
              })
            }
          >
            {!stages.includes(stage) ? (
              <option value={stage}>{stage || "미확인"}</option>
            ) : null}
            {stages.map((n) => (
              <option key={n} value={n}>
                {n}단계
                {!accessory && amplification(slot, n)?.estimated
                  ? " · 추정"
                  : ""}
              </option>
            ))}
          </select>
          <small>
            {accessory ? "기본 공격력" : "공격 증폭력"}{" "}
            <b>{power == null ? "—" : display(power, accessory)}</b>
          </small>
        </label>
      </div>
      {ready ? (
        <>
          {accessory && info.magicHeader >= 0 && info.phase > 0 ? (
            <Options item={item} rows={info.magic} magic update={update} />
          ) : null}
          <Options
            item={item}
            rows={info.polish}
            magic={false}
            update={update}
          />
        </>
      ) : null}
      <div className="growth-note">
        {(!gradeOk || !autoStage) && (
          <small>
            고대 장비와 확인된 단계만 자동 환산합니다. 읽을 수 없는 항목은
            조회값을 유지합니다.
          </small>
        )}
        {estimated && (
          <small>추정 단계는 인접한 장비 수치를 바탕으로 계산합니다.</small>
        )}
        {accessory && (
          <small>
            마력은 위상마다 1단계 수치의 15%씩 더해 추정합니다. 미확인 등급은
            선택할 수 없습니다.
          </small>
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
