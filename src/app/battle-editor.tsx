import { useMemo, useState } from "react";
import type { GlavierClassEngraving } from "@/data/ark-grid-order-core-catalog";
import { supportsStyleSkill } from "@/domain/combat/part-two-style";
import { ENGRAVING_NAMES } from "@/data/engraving-catalog";
import {
  mapCharacterResponse,
  type CharacterProfile,
} from "@/domain/character/character-mapper";
import {
  mapArkPassive,
  type SkillProfile,
  type GemProfile,
} from "@/domain/character/character-systems-parser";
import type { calculatePartTwo } from "@/domain/combat/part-two";
import type { SingleSkillCalculationResult } from "@/domain/combat/combat-engine";
import type { Cast } from "@/domain/combat/part-two-cycle";
import { hyperTripods } from "@/domain/skill/glavier-skill-catalog";
import {
  GLAVIER_SKILL_BY_NAME,
  GLAVIER_SKILL_TRIPODS,
} from "@/data/generated/glavier-skill-data";
import {
  gemChoices,
  gemLimit,
  replaceEngraving,
  selectGem,
  setEngravingStage,
  supportsEngraving,
} from "@/domain/combat/part-two-loadout";
import "./battle.css";
import "./rotation.css";
import { mapEquipment } from "@/domain/character/equipment-parser";
import { GrowthPanel, GearButton, sortGear } from "./growth-panel";
import { GridEditor } from "./grid-editor";
type Common = ReturnType<typeof calculatePartTwo>;
type Editor = {
  profile: CharacterProfile;
  change: (profile: CharacterProfile) => void;
};
const eok = (n?: number | null) =>
  n == null ? "—" : (n / 1e8).toFixed(2) + "억";
function Icon({ src }: { src?: string | null }) {
  return src ? <img width={28} height={28} alt="" src={src} /> : null;
}
const keys = {
  치명: "criticalStat",
  특화: "specialization",
  신속: "swiftness",
  기량: "prowess",
} as const;
export function BattleEditor({
  profile: p,
  change,
  common,
  skills,
  updateSkill,
  gems,
  setGems,
  selected,
  select,
  add,
  remove,
  style,
  switchStyle,
}: Editor & {
  common: Common;
  skills: SkillProfile[];
  updateSkill: (id: string, patch: Partial<SkillProfile>) => void;
  gems: GemProfile[];
  setGems: (gems: GemProfile[]) => void;
  selected: string;
  select: (name: string) => void;
  add: (id: string) => void;
  remove: (skill: SkillProfile) => void;
  style: GlavierClassEngraving | null;
  switchStyle: (style: GlavierClassEngraving) => void;
}) {
  const original = mapArkPassive(p.raw.arkPassive, true);
  const stats = p.arkPassive.stats ?? [];
  const remaining =
    (original.stats ?? []).reduce((a, x) => a + (x.level ?? 0), 0) -
    stats.reduce((a, x) => a + (x.level ?? 0), 0);
  const available = p.skills.filter(
    (x) =>
      GLAVIER_SKILL_BY_NAME[x.name] &&
      supportsStyleSkill(x.name, style) &&
      !skills.includes(x),
  );
  const pool = skills.filter((s) => GLAVIER_SKILL_BY_NAME[s.name]);
  const s = pool.find((x) => x.name === selected) ?? pool[0];
  const hyper = s && hyperTripods[s.name];
  const rawSkill = p.raw.skills?.find((x) => x.Name === s?.name);
  const count = !s
    ? 0
    : hyper
      ? 1
      : s.level >= 10
        ? 3
        : s.level >= 7
          ? 2
          : s.level >= 4
            ? 1
            : 0;
  const [engraving, setEngraving] = useState(0);
  const slots = p.engravingDetails.slice();
  if (slots.length < 5) {
    slots.push({
      name: "",
      grade: "유물",
      level: 4,
      enhanceLevel: 0,
      icon: null,
      abilityStoneLevel: 0,
    });
  }
  const item = slots[engraving] ?? slots[0];

  const originals = useMemo(
    () => mapCharacterResponse(p.raw).engravingDetails,
    [p.raw],
  );
  const names = [
    ...new Set([
      ...ENGRAVING_NAMES,
      ...p.engravingDetails.map((x) => x.name),
      ...originals.map((x) => x.name),
    ]),
  ];
  function swapEngraving(name: string) {
    const details = replaceEngraving(
      slots,
      slots.indexOf(item),
      name,
      originals,
    );
    change({
      ...p,
      engraving: details[0].name,
      engravingDetails: details,
      engravings: details.map((x) => x.name),
    });
  }
  const level = item?.apiLevel ?? item?.level ?? 0;
  const enhance = item?.enhanceLevel ?? 0;
  const text =
    (
      item?.description ||
      (item && setEngravingStage(item, level, enhance).description)
    )?.replace(/<[^>]*>/g, "") ?? "";
  function changeEngraving(nextLevel: number, nextSlot: number) {
    const api = originals.find(
      (x) =>
        x.name === item.name &&
        x.apiLevel === nextLevel &&
        (x.enhanceLevel ?? 0) === nextSlot,
    );
    const next = api?.description
      ? api
      : setEngravingStage(item, nextLevel, nextSlot);
    change({
      ...p,
      engravingDetails: p.engravingDetails.map((x) => (x === item ? next : x)),
    });
  }
  const total = (original.stats ?? []).reduce(
    (sum, x) => sum + (x.level ?? 0),
    0,
  );
  return (
    <div className="battle-body atelier">
      <section className="talents">
        <div className="passives">
          <div className="stance-switch" role="group" aria-label="전투 스타일">
            {(["절정", "절제"] as const).map((name) => (
              <button
                type="button"
                key={name}
                aria-pressed={style === name}
                onClick={() => switchStyle(name)}
              >
                {name}
              </button>
            ))}
          </div>
          {p.arkPassive.styles?.map((x) => (
            <span
              key={x.id}
              title={
                x.description
                  ?.split('"MultiTextBox","value":"')[1]
                  ?.split("||")[0] ??
                x.description ??
                undefined
              }
            >
              <Icon src={x.icon} />
              {x.name}
            </span>
          ))}
        </div>
        {p.simulatedStyle ? (
          <small className="sim-style-note">
            {p.simulatedStyle} 편집본 · 첫 전환 시 질서 코어는 보유 슬롯에 222
            조합을 적용합니다.
          </small>
        ) : null}
        <h2>
          전투 특성{" "}
          <small>
            <span className="unit-tip">1P당 특성 +100</span>남은 포인트{" "}
            <b>{remaining}</b> / {total} P
          </small>
        </h2>
        <div className="stat-grid">
          {stats.map((stat) => {
            const key = keys[stat.name as keyof typeof keys];
            const points = stat.level ?? 0;
            const initial =
              original.stats?.find((x) => x.id === stat.id)?.level ?? 0;
            function adjust(value: number) {
              const level = Math.max(
                0,
                Math.min(points + remaining, Math.trunc(value)),
              );
              const base = Number(
                p.stats
                  .find((x) => x[0] === stat.name)?.[1]
                  ?.replaceAll(",", "") ?? 0,
              );
              change({
                ...p,
                partTwo: {
                  ...p.partTwo,
                  [key]:
                    level === initial
                      ? undefined
                      : base + (level - initial) * 100,
                },
                arkPassive: {
                  ...p.arkPassive,
                  stats: stats.map((x) =>
                    x.id === stat.id ? { ...x, level } : x,
                  ),
                },
              });
            }
            return (
              <div
                key={stat.id}
                data-stat={stat.name}
                className="attribute"
                data-ui-width-group={stat.name}
              >
                <strong data-ui-width-row="">
                  <Icon src={stat.icon} />
                  {stat.name}
                  <b>
                    {common.attributes[stat.name]?.toLocaleString("ko-KR") ??
                      "—"}
                  </b>
                </strong>
                <div className="alloc" data-ui-width-row="">
                  <i
                    style={{ width: (points / Math.max(1, total)) * 100 + "%" }}
                  />
                </div>
                <div className="stepper" data-ui-width-row="">
                  <button
                    disabled={!points}
                    aria-label={stat.name + " 감소"}
                    onClick={() => adjust(points - 1)}
                  >
                    −
                  </button>
                  <label>
                    <input
                      aria-label={stat.name + " 투자"}
                      type="number"
                      min={0}
                      max={remaining + points}
                      value={points}
                      onChange={(e) => adjust(Number(e.target.value))}
                    />
                    P
                  </label>
                  <button
                    disabled={remaining <= 0}
                    aria-label={stat.name + " 증가"}
                    onClick={() => adjust(points + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      <section className="loadout">
        <div className="roster">
          <h2>
            스킬 <small>{pool.length}개</small>
            {available.length > 0 ? (
              <select
                aria-label="스킬 추가"
                value=""
                onChange={(e) => {
                  const next = available.find((x) => x.id === e.target.value);
                  if (next) {
                    add(next.id);
                    select(next.name);
                  }
                }}
              >
                <option value="">＋ 스킬 추가</option>
                {available.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            ) : null}
          </h2>
          <div className="gem-key">
            <span data-slot="피해">
              피해 {gems.filter((g) => g.slot === "피해").length}
            </span>
            <span data-slot="가속">
              가속 {gems.filter((g) => g.slot === "가속").length}
            </span>
          </div>
          <div className="skill-picks">
            {pool.map((x) => {
              const attached = gems.filter((g) => g.skill === x.name);
              return (
                <button
                  key={x.id}
                  aria-pressed={s === x}
                  onClick={(e) => {
                    select(x.name);
                    const editor = e.currentTarget
                      .closest(".loadout")
                      ?.querySelector(".forge");
                    if (
                      editor &&
                      editor.getBoundingClientRect().top >
                        window.innerHeight - 260
                    )
                      editor.scrollIntoView({ block: "start" });
                  }}
                >
                  <Icon src={x.icon} />
                  <span>
                    {x.name}
                    <small>
                      Lv. {x.level}
                      {attached.map((g) => (
                        <i
                          key={g.id}
                          data-slot={g.slot}
                          title={g.name + " · " + g.slot}
                          aria-label={g.slot + " 보석 " + g.level + "레벨"}
                        >
                          {g.level ?? "?"}
                        </i>
                      ))}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {s ? (
          <div className="forge" data-ui-width-group="선택 스킬">
            <div className="skill-title" data-ui-width-row="">
              <Icon src={s.icon} />
              <div>
                <strong>{s.name}</strong>
                <small>{hyper ? "초각성 스킬" : rawSkill?.Type}</small>
              </div>
              <select
                aria-label={s.name + " 레벨"}
                disabled={!!hyper || s.name === "연가비기"}
                value={s.level}
                onChange={(e) =>
                  updateSkill(s.id, { level: Number(e.target.value) })
                }
              >
                {Array.from({ length: 14 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Lv. {i + 1}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="remove-skill"
                aria-label={s.name + " 삭제"}
                title="스킬과 장착 보석을 빼고 현재 사이클에서 삭제합니다"
                onClick={() => remove(s)}
              >
                삭제
              </button>
            </div>
            {s.name !== "연가비기" ? (
              <>
                <h3 data-ui-width-row="">
                  트라이포드 <small>선택한 효과를 다시 누르면 해제</small>
                </h3>
                <div
                  className="tripods"
                  data-ui-width-row=""
                  data-ui-width-group="트라이포드"
                >
                  {Array.from({ length: hyper ? 1 : 3 }, (_, i) => {
                    const name = s.tripods[i]?.name ?? "없음";
                    const group =
                      hyper ?? GLAVIER_SKILL_TRIPODS[s.name]?.[i] ?? [];
                    const apiTier =
                      rawSkill?.Tripods?.filter(
                        (x) => x.Tier === i && x.Name && group.includes(x.Name),
                      )
                        .sort((a, b) => (a.Slot ?? 0) - (b.Slot ?? 0))
                        .map((x) => x.Name!) ?? [];
                    const options = [
                      ...new Set([...apiTier, ...group, name]),
                    ].filter((n) => n && n !== "없음");
                    return (
                      <div className="tier" data-ui-width-row="" key={i}>
                        <b>{["Ⅰ", "Ⅱ", "Ⅲ"][i]}</b>
                        {i >= count ? (
                          <small>스킬 Lv. {[4, 7, 10][i]}에 개방</small>
                        ) : options.length ? (
                          options.map((t) => {
                            const detail = rawSkill?.Tripods?.find(
                              (x) => x.Name === t,
                            );
                            return (
                              <button
                                key={t}
                                aria-pressed={name === t}
                                aria-label={
                                  s.name + " 트라이포드 " + (i + 1) + " " + t
                                }
                                onClick={() =>
                                  updateSkill(s.id, {
                                    tripods: Array.from(
                                      { length: 3 },
                                      (_, j) =>
                                        j === i
                                          ? {
                                              name: t === name ? "없음" : t,
                                              level: t === name ? null : 1,
                                            }
                                          : (s.tripods[j] ?? {
                                              name: "없음",
                                              level: null,
                                            }),
                                    ),
                                  })
                                }
                              >
                                <Icon src={detail?.Icon} />
                                {t}
                              </button>
                            );
                          })
                        ) : (
                          <small>선택 가능한 효과 없음</small>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : null}
            {hyper ? (
              <small>초각성 스킬에는 보석을 장착할 수 없습니다.</small>
            ) : (
              <>
                <h3 data-ui-width-row="">
                  보석{" "}
                  <small>
                    장착 {gems.length} / {gemLimit} · 기본 공격력 +
                    {common.contributions
                      .filter(
                        (x) =>
                          x.origin === "gem" &&
                          x.key === "baseAttack" &&
                          x.percent,
                      )
                      .reduce((n, x) => n + x.value, 0)
                      .toFixed(2)}
                    %
                  </small>
                </h3>
                <div className="jewels" data-ui-width-row="">
                  {(["피해", "가속"] as const).map((slot) => {
                    const gem = gems.find(
                      (g) => g.skill === s.name && g.slot === slot,
                    );
                    const bonus = common.skillGems[s.name];
                    const value =
                      slot === "피해" ? bonus?.damage : bonus?.cooldown;
                    const capped = !gem && gems.length >= gemLimit;
                    const choice = gemChoices.find(
                      (x) => x.level === gem?.level,
                    );
                    return (
                      <div className="jewel" data-slot={slot} key={slot}>
                        {gem ? (
                          <Icon src={gem.icon ?? choice?.icon} />
                        ) : (
                          <span className="empty-stone" aria-hidden="true">
                            ◇
                          </span>
                        )}
                        <div>
                          <strong>
                            {slot}{" "}
                            <b>
                              {gem && value != null
                                ? (slot === "피해" ? "+" : "−") + value + "%"
                                : ""}
                            </b>
                          </strong>
                          <select
                            aria-label={s.name + " " + slot + " 보석"}
                            disabled={capped}
                            value={gem ? (choice?.level ?? "api") : 0}
                            onChange={(e) =>
                              setGems(
                                selectGem(
                                  gems,
                                  s.name,
                                  slot,
                                  Number(e.target.value),
                                  p.gems,
                                ),
                              )
                            }
                          >
                            <option value={0}>
                              {capped ? "장착 한도 도달" : "미장착"}
                            </option>
                            {gem && !choice ? (
                              <option value="api">{gem.name}</option>
                            ) : null}
                            {gemChoices.map((x) => (
                              <option key={x.level} value={x.level}>
                                {x.name} Lv. {x.level}　
                                {slot === "피해"
                                  ? "+" + x.damage
                                  : "−" + x.cooldown}
                                %
                              </option>
                            ))}
                          </select>
                          <small>
                            {gem
                              ? slot === "피해"
                                ? "피해량 증가"
                                : "쿨감 · 시전 속도 +" +
                                  (bonus?.castSpeed ?? 0) +
                                  "%"
                              : "빈 슬롯"}
                          </small>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <small>
                  {gems.length >= gemLimit
                    ? "다른 스킬에 장착하려면 먼저 보석을 하나 해제하세요."
                    : "슬롯에 맞춰 보석 효과가 자동으로 적용됩니다."}
                </small>
              </>
            )}
          </div>
        ) : null}
      </section>
      <section className="seals">
        <h2>
          각인{" "}
          <small>
            슬롯 강화 합계{" "}
            <b>
              +
              {p.engravingDetails.reduce(
                (sum, x) => sum + (x.enhanceLevel ?? 0),
                0,
              )}
            </b>
          </small>
        </h2>
        <div className="inscriptions">
          {slots.map((x, i) => (
            <button
              key={i}
              aria-pressed={x === item}
              onClick={() => setEngraving(i)}
            >
              <Icon src={x.icon} />
              <span>
                {x.name || "＋ 각인 추가"}
                {x.name ? (
                  <small>
                    {x.apiGrade ?? x.grade} {x.apiLevel ?? x.level}단계 · 슬롯 +
                    {x.enhanceLevel ?? 0}
                  </small>
                ) : null}
              </span>
            </button>
          ))}
        </div>
        {item ? (
          <div className="effect-editor">
            <div className="seal-fields">
              <label>
                각인 선택
                <select
                  aria-label="각인 선택"
                  value={item.name}
                  onChange={(e) => swapEngraving(e.target.value)}
                >
                  {!item.name ? (
                    <option value="" disabled>
                      각인 선택
                    </option>
                  ) : null}
                  {names.map((name) => (
                    <option
                      key={name}
                      value={name}
                      disabled={p.engravingDetails.some(
                        (x) => x !== item && x.name === name,
                      )}
                    >
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {!item.name ? null : supportsEngraving(item.name) ? (
                <>
                  <label>
                    유물 단계
                    <select
                      aria-label={item.name + " 유물 단계"}
                      value={level}
                      onChange={(e) =>
                        changeEngraving(Number(e.target.value), enhance)
                      }
                    >
                      {level > 4 ? (
                        <option value={level}>조회 {level}단계</option>
                      ) : null}
                      {[0, 1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>
                          {n}단계
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    슬롯 강화
                    <select
                      aria-label={item.name + " 슬롯 강화"}
                      value={enhance}
                      disabled={level > 4}
                      onChange={(e) =>
                        changeEngraving(level, Number(e.target.value))
                      }
                    >
                      {Array.from({ length: 8 }, (_, n) => (
                        <option key={n} value={n}>
                          +{n}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <small>
                  {item.description
                    ? "단계별 효과 미확인 · 조회값 유지"
                    : "해당 슬롯의 효과 미확인"}
                </small>
              )}
            </div>
            <div className="engraving-summary">
              {text
                .split(/(\d+(?:\.\d+)?%)/)
                .map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t))}
            </div>
            {item.name === "아드레날린" ? (
              <small>기본 6중첩 · 일부 슬롯 수치는 추정값입니다.</small>
            ) : item.name === "예리한 둔기" ? (
              <small>
                기본 발동률 10% 가정 · 일부 슬롯 수치는 추정값입니다.
              </small>
            ) : ["돌격대장", "마나 효율 증가", "질량 증가"].includes(
                item.name,
              ) ? (
              <small>일부 단계는 조회값을 바탕으로 추정합니다.</small>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
export function ResultRail({
  common: c,
  dps,
  baseline,
  skills,
  selected,
  select,
  move,
  speed,
}: {
  common: Common;
  dps: number | null;
  baseline?: number | null;
  skills: Record<
    string,
    {
      calculation: SingleSkillCalculationResult;
      cooldown: { cooldownSeconds: number } | null;
    }
  >;
  selected: string;
  select: (name: string) => void;
  move: number;
  speed: number;
}) {
  const list = Object.values(skills);
  const skill =
    list.find((x) => x.calculation.skill.name === selected) ?? list[0];
  const [back, setBack] = useState(true);
  const [x, setX] = useState(false);
  const [azure, setAzure] = useState(false);
  const row = skill?.calculation.scenarios.find(
    (s) =>
      s.conditions.backAttack ===
        (back && skill.calculation.skill.tags.backAttack) &&
      s.conditions.yeongaSimGong ===
        (x && c.combatRules.yeonga && c.combatRules.gauge) &&
      s.conditions.azureDragonBuff === azure,
  );
  const delta = dps != null && baseline ? (dps / baseline - 1) * 100 : null;
  const range = (values?: number[]) => values?.map(eok).join(" – ") ?? "—";
  const [open, toggle] = useState(false);
  return (
    <aside className="rail" data-open={open}>
      <div className="score">
        <small>예상 DPS</small>
        <svg viewBox="0 0 140 112" aria-hidden="true">
          <path d="M8 110 97 30l6 4-94 80zm102-81-10 1 33-26-17 34-12-5-6 14-21 7 10-10 6-19 11-4-6 11z" />
          <path
            fill="none"
            stroke="currentColor"
            d="M31 111 Q73 47 130 54 Q101 51 91 21 M0 96 Q85 89 105 9 M62 111 Q68 60 141 18"
          />
        </svg>
        <strong>{eok(dps)}</strong>
        <span data-down={(delta ?? 0) < 0}>
          {delta == null
            ? "기준 없음"
            : (delta > 0 ? "+" : "") + delta.toFixed(2) + "%"}
        </span>
        <small>기준 {eok(baseline)}</small>
      </div>
      <h3 className="result-title">스킬별 기대 피해</h3>
      <div className="picked">
        <select
          aria-label="결과 스킬"
          value={skill?.calculation.skill.name ?? ""}
          onChange={(e) => select(e.target.value)}
        >
          {list.map((x) => (
            <option key={x.calculation.skill.name}>
              {x.calculation.skill.name}
            </option>
          ))}
        </select>
        <b>{eok(row?.averageDamage)}</b>
      </div>
      <button
        className="mobile-detail"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {open ? "접기" : "단타 조건과 피해 범위"}
      </button>
      <div className="rail-detail">
        <div className="styles">
          <button aria-pressed={back} onClick={() => setBack(!back)}>
            백어택
          </button>
          <button aria-pressed={azure} onClick={() => setAzure(!azure)}>
            청룡진
          </button>
          <button
            aria-pressed={x && c.combatRules.yeonga && c.combatRules.gauge}
            disabled={!c.combatRules.yeonga || !c.combatRules.gauge}
            onClick={() => setX(!x)}
          >
            연가 X
          </button>
        </div>
        <p>
          치명 기준 <b>{eok(row?.rolls?.reference)}</b>
        </p>
        <p>
          일반 <b>{range(row?.rolls?.normal)}</b>
        </p>
        <p>
          극대화 <b>{range(row?.rolls?.maximized)}</b>
        </p>
        <p>
          쿨타임 <b>{skill?.cooldown?.cooldownSeconds.toFixed(2)}초</b>
        </p>
        <hr />
        <h3>적용 능력치</h3>
        <p>
          {c.attackSource} <b>{c.attack?.toLocaleString("ko-KR")}</b>
        </p>
        <p>
          치적 / 치피{" "}
          <b>
            {c.crit.toFixed(2)} / {c.critDamage.toFixed(2)}%
          </b>
        </p>
        <p>
          공속 / 이속{" "}
          <b>
            {speed.toFixed(2)} / {move.toFixed(2)}%
          </b>
        </p>
        <p>
          스킬 피해 / 위력{" "}
          <b>
            {c.baseSkill.toFixed(2)} / {c.power.toFixed(2)}%
          </b>
        </p>
        <p>
          적용 스킬 피해 <b>{c.skill?.toFixed(2) ?? "—"}%</b>
        </p>
        <details>
          <summary>계산 기준</summary>
          <small>
            {c.combatRules.boss
              ? "보스 보정 " +
                ((c.combatRules.bossScale ?? 0.46) * 100).toFixed(2) +
                "%"
              : "일반 대상 · 기존 방어"}{" "}
            · 적룡포 퍼펙트 기준
          </small>
          <small>
            타격별 일반 {(c.combatRules.minimum * 100).toFixed(2)}~105% 균등,
            극대화 {(c.combatRules.probability * 100).toFixed(2)}% 시 최소
            +20·최대 +50%p 가정
          </small>
        </details>
      </div>
    </aside>
  );
}
export function CycleReport({
  skills,
  rows,
  seconds,
  log,
}: {
  skills: SkillProfile[];
  rows: Array<{ skillName: string; totalDamage: number; count: number }>;
  seconds: number;
  log: Array<Cast & { name: string; damage: number; time: number }>;
}) {
  const sum = rows.reduce((s, r) => s + r.totalDamage, 0);
  const ordered = [...rows].sort((a, b) => b.totalDamage - a.totalDamage);
  const count = rows.reduce((n, row) => n + row.count, 0);
  const conflicts = log.filter((cast) => cast.delay > 0).length;
  const formatCount = (value: number) =>
    Number(value.toFixed(2)).toLocaleString("ko-KR");
  return (
    <div className="battle-body cycle-report">
      <section>
        <h2>
          사이클 분석
          <small>{rows.length}개 스킬</small>
        </h2>
        <dl className="cycle-totals">
          <div>
            <dt>총 피해량</dt>
            <dd>{eok(sum)}</dd>
          </div>
          <div>
            <dt>사이클 시간</dt>
            <dd>{seconds.toFixed(2)}초</dd>
          </div>
          <div>
            <dt>스킬 사용</dt>
            <dd>{formatCount(count)}회</dd>
          </div>
        </dl>
        {ordered.length ? (
          <div className="damage-ranks">
            <div className="damage-line rank-heading">
              <span>스킬</span>
              <span>피해 기여도</span>
              <span>횟수</span>
              <span>피해량</span>
            </div>
            {ordered.map((r) => {
              const pct = sum ? (r.totalDamage / sum) * 100 : 0;
              const icon = skills.find((s) => s.name === r.skillName)?.icon;
              return (
                <div className="damage-line" key={r.skillName}>
                  <strong>
                    {icon ? <Icon src={icon} /> : null}
                    {r.skillName}
                  </strong>
                  <div className="share-meter">
                    <span>
                      <i style={{ width: pct + "%" }} />
                    </span>
                    <b>{pct.toFixed(1)}%</b>
                  </div>
                  <span>{formatCount(r.count)}회</span>
                  <b>{eok(r.totalDamage)}</b>
                </div>
              );
            })}
          </div>
        ) : (
          <p>
            아래에서 스킬과 사이클 시간을 설정하면 피해 기여도를 볼 수 있어요.
          </p>
        )}
        {log.length > 0 ? (
          <details className="cast-list">
            <summary>
              시전 순서와 버프
              <span>
                {log.length}회 · 쿨 부족 {conflicts}회
              </span>
            </summary>
            <small>
              시전 속도로 추정한 시각입니다. 쿨 부족은 경고만 표시합니다.
            </small>
            {log.map((x, i) => (
              <div className="cast-line" key={i}>
                <time>{x.time.toFixed(2)}초</time>
                <strong>{x.name}</strong>
                <div>
                  {x.active && <span>연가</span>}
                  {x.trigger && <span>운명 발동</span>}
                  {x.fate && <span>지정 +5%</span>}
                  {x.weakness && <span>약점 공략</span>}
                  {x.delay > 0 && <em>쿨 부족 {x.delay.toFixed(2)}초</em>}
                </div>
                <b>{eok(x.damage)}</b>
              </div>
            ))}
          </details>
        ) : null}
      </section>
    </div>
  );
}
export function GrowthEditor({ profile: p, change }: Editor) {
  const [group, setGroup] = useState("전투 장비");
  const [id, setId] = useState("");
  const grid = group === "아크 그리드";
  const originals = mapEquipment(p.raw.equipment ?? [], true);
  const gear = sortGear(
    p.equipment.filter(
      (x) =>
        ["목걸이", "귀걸이", "반지", "팔찌", "성물", "인장"].includes(
          x.slot,
        ) ===
        (group === "장신구·보구"),
    ),
  );
  const item = gear.find((x) => x.id === id) ?? gear[0];

  return (
    <div className="battle-body workshop">
      <section>
        <div className="styles">
          {["전투 장비", "장신구·보구", "아크 그리드"].map((name) => (
            <button
              key={name}
              aria-pressed={group === name}
              onClick={() => {
                setGroup(name);
                setId("");
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {grid ? (
          <GridEditor profile={p} change={change} />
        ) : (
          <div className="gear-layout">
            <div className="gear-menu">
              {gear.map((g, i) => (
                <GearButton
                  key={g.id}
                  item={g}
                  active={g === item}
                  number={
                    gear.filter((x) => x.slot === g.slot).length > 1
                      ? gear.slice(0, i + 1).filter((x) => x.slot === g.slot)
                          .length
                      : undefined
                  }
                  onSelect={() => setId(g.id)}
                />
              ))}
            </div>
            <div className="growth">
              {item ? (
                <GrowthPanel
                  key={item.id}
                  item={item}
                  original={originals.find((x) => x.id === item.id)}
                  apply={(next) =>
                    change({
                      ...p,
                      equipment: p.equipment.map((x) =>
                        x === item ? next : x,
                      ),
                    })
                  }
                  manual={
                    p.partTwo?.attack != null || p.partTwo?.baseAttack != null
                  }
                />
              ) : (
                <small>조회된 정보 없음</small>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
