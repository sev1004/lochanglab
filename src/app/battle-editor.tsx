import {tracerEngravings} from "../data/engraving-catalog";
import {engraving as tracerBook} from "../domain/combat/tracer-build";
import { MAX_SKILL_POINTS, skillCost, spentPoints } from "@/domain/combat/skill-budget";
import { ORIGINAL_REFERENCE } from "./setting-types";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
import { petCorrection, tooltipCompanion, type calculatePartTwo } from "@/domain/combat/part-two";
import { companionGrowth, maxCompanionPercent } from "@/domain/combat/part-two-attack";
import type { SingleSkillCalculationResult } from "@/domain/combat/combat-engine";
import { durationAt } from "@/data/guide-motion";
import {
  cycleFrameData,
  focusSummary,
  fourFlurryReference,
  repeatSummary,
  frameRate,
  lumeOpening,
  videoScope,
  type MotionSetup,
} from "@/data/cycle-frames";
import type { Cast } from "@/domain/combat/part-two-cycle";
import {
  currentTripodName,
  hyperTripods,
} from "@/domain/skill/glavier-skill-catalog";
import {
  GLAVIER_SKILL_BY_NAME,
  GLAVIER_SKILL_TRIPODS,
} from "@/data/generated/glavier-skill-data";
import {
  gemChoices,
  gemLimit,
  levelEquippedGems,
  replaceEngraving,
  selectGem,
  setEngravingStage,
  supportsEngraving,
} from "@/domain/combat/part-two-loadout";
import "./battle.css";
import "./rotation.css";
import { mapEquipment } from "@/domain/character/equipment-parser";
import { canMaximizeGear, maximizeOptions } from "@/domain/character/part-two-growth";
import { GrowthPanel, GearButton, sortGear } from "./growth-panel";
import {
  avatarBonus,
  avatarSlots,
  avatarGrade,
  changeAvatar,
} from "@/domain/character/avatar-settings";
import { mapAvatars } from "@/domain/character/character-systems-parser";
import { pinnacleSuggestions } from "@/data/pinnacle-suggestions";
import { gridSlots, gridGems, gridGem, combatPresets } from "@/domain/combat/part-two-grid";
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
import { changePoints, statKeys as keys } from "@/domain/combat/upgrade-options";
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
  openTool,tracer,
}: Editor & {
  tracer?:{switcher:React.ReactNode;grid:React.ReactNode;original:CharacterProfile;append:(name:string)=>void};
  openTool?: (tool: "보석 효율" | "특성 1P") => void;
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
  const pet = petCorrection(p);
  const orderSlots = gridSlots(p.arkGrid).slice(0, 3);
  const dragonStar = orderSlots[2];
  const remaining =
    (original.stats ?? []).reduce((a, x) => a + (x.level ?? 0), 0) -
    stats.reduce((a, x) => a + (x.level ?? 0), 0);
  const spent = spentPoints(skills);
  const available = p.skills.filter(
    (x) =>
      (tracer || (GLAVIER_SKILL_BY_NAME[x.name] && supportsStyleSkill(x.name, style))) &&
      !skills.includes(x),
  );
  const pool = tracer?skills:skills.filter((s) => GLAVIER_SKILL_BY_NAME[s.name]);
  const s = pool.find((x) => x.name === selected) ?? pool[0];
  const orderedGems = [...gems].sort(
    (a, b) => Number(a.slot === "가속") - Number(b.slot === "가속"),
  );
  const levels = gems.flatMap((g) => (g.level == null ? [] : [g.level]));
  const rawSkill = p.raw.skills?.find((x) => x.Name === s?.name);
  const tierChoice = (tier:number) => rawSkill?.Tripods?.find(t=>t.Tier===tier&&t.IsSelected)?.Name;
  const hyper = tracer&&Number(rawSkill?.SkillType)===1?rawSkill?.Tripods?.map(t=>t.Name!):s && hyperTripods[s.name];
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

  const originals = useMemo(
    () => mapCharacterResponse(p.raw).engravingDetails,
    [p.raw],
  );
  const names = [
    ...new Set([
      ...(tracer?tracerEngravings:ENGRAVING_NAMES),
      ...p.engravingDetails.map((x) => x.name),
      ...originals.map((x) => x.name),
    ]),
  ];
  function swapEngraving(index: number, name: string) {
    const details = tracer?slots.map((item,i)=>i===index?tracerBook(tracer.original,name,originals.find(o=>o.name===name)?.level??item.level,item.enhanceLevel??0):item):replaceEngraving(slots, index, name, originals);
    change({
      ...p,
      engraving: details[0].name,
      engravingDetails: details,
      engravings: details.map((x) => x.name),
    });
  }
  function changeEngraving(
    item: (typeof slots)[number],
    nextLevel: number,
    nextSlot: number,
  ) {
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
          {tracer?tracer.switcher:<><div className="stance-switch" role="group" aria-label="전투 스타일">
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
        </>}
        </div>
        {p.simulatedStyle ? (
          <small className="sim-style-note">
            {p.simulatedStyle} 편집본 · 첫 전환 시 질서 코어는 보유 슬롯에 222
            조합을 적용합니다.
          </small>
        ) : null}
        <h2>
          <span>전투 특성{" "}
            {openTool&&<button type="button" className="quick-dps" onClick={() => openTool("특성 1P")}>1P 비교</button>}
          </span>
          <small>
            <span className="unit-tip">1P당 특성 +100</span>남은 포인트{" "}
            <b>{remaining}</b> / {total} P
          </small>
        </h2>
        {pet?.needsCheck && (
          <p className="pet-notice">
            조회 특성 합계 {pet.sum.toLocaleString("ko-KR")} · 펫 효과 누락 시 한 특성에만 +160을 적용하세요.
          </p>
        )}
        <div className="stat-grid">
          {stats.map((stat) => {
            const name = stat.name as keyof typeof keys;
            const key = keys[name];
            const points = stat.level ?? 0;
            function adjust(value: number) {
              const level = Math.max(
                0,
                Math.min(16, points + remaining, Math.trunc(value)),
              );
              change(changePoints(p,stat.id,level));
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
                  {pet?.needsCheck && key && (
                    <label className="pet-correction" title={name + " 펫 효과 +160"}>
                      <input
                        type="checkbox"
                        aria-label={name + " 펫 효과 +160"}
                        checked={p.partTwo?.missingPet === name}
                        onChange={event => change({
                          ...p,
                          partTwo: { ...p.partTwo, missingPet: event.target.checked ? name : undefined },
                        })}
                      />
                      펫+
                    </label>
                  )}
                  <b>
                    {common.attributes[stat.name]?.toLocaleString("ko-KR") ??
                      "—"}
                  </b>
                </strong>
                <div className="alloc" data-ui-width-row="">
                  <i
                    style={{ width: Math.min(16, Math.max(0, points)) / 16 * 100 + "%" }}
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
                      max={Math.min(16, remaining + points)}
                      value={points}
                      onChange={(e) => adjust(Number(e.target.value))}
                    />
                    P
                  </label>
                  <button
                    disabled={points >= 16 || remaining <= 0}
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
      <section className="gem-overview">
        <header>
          <h2>보석{" "}
            {openTool&&<button type="button" className="quick-dps" onClick={() => openTool("보석 효율")}>보석 효율</button>}
          </h2>
          <label className="gem-bulk">
            <span>일괄 변경</span>
            <select
              aria-label="장착 보석 일괄 변경"
              value={[10, 11, 12].find(level => gems.length && gems.every(g => g.level === level)) ?? ""}
              disabled={!gems.length}
              onChange={event => setGems(levelEquippedGems(gems, Number(event.target.value) as 10 | 11 | 12, tracer?.original.gems??p.gems))}
            >
              <option disabled value="">레벨 선택</option>
              {[10, 11, 12].map(level => (
                <option key={level} value={level}>{level}레벨</option>
              ))}
            </select>
          </label>
          <span>
            피해 {gems.filter((g) => g.slot === "피해").length} · 가속{" "}
            {gems.filter((g) => g.slot === "가속").length}
          </span>
          <small>
            평균 Lv.{" "}
            {levels.length
              ? (levels.reduce((a, b) => a + b, 0) / levels.length).toFixed(1)
              : "—"}
          </small>
        </header>
        {gems.length ? (
          <div className="gem-strip">
            {orderedGems.map((g, i) => {
              const target = pool.find((x) => x.name === g.skill);
              const label =
                (g.skill ?? "스킬 미지정") +
                " · " +
                (g.level ?? "?") +
                "레벨 " +
                (g.slot ?? g.type);
              return (
                <button
                  key={g.id + i}
                  type="button"
                  disabled={!target}
                  title={label}
                  aria-label={label}
                  aria-pressed={!!target && target === s}
                  data-kind={g.slot}
                  onClick={(e) => {
                    if (!target) return;
                    select(target.name);
                    const forge = e.currentTarget
                      .closest(".atelier")
                      ?.querySelector(".forge");
                    if (
                      forge &&
                      forge.getBoundingClientRect().top >
                        window.innerHeight - 230
                    )
                      forge.scrollIntoView({ block: "start" });
                  }}
                >
                  <span>
                    <Icon
                      src={
                        g.icon ||
                        gemChoices.find((x) => x.level === g.level)?.icon
                      }
                    />
                    <Icon
                      src={
                        target?.icon ??
                        p.skills.find((x) => x.name === g.skill)?.icon
                      }
                    />
                  </span>
                  <b>
                    {g.level ?? "—"}
                    {g.slot === "가속" ? "쿨감" : (g.slot ?? "")}
                  </b>
                </button>
              );
            })}
          </div>
        ) : (
          <small>스킬을 선택해 보석을 장착하세요.</small>
        )}
      </section>
      <section className="loadout">
        <div className="roster">
          <h2>
            스킬 <small title="사용한 스킬 포인트">{spent} / {MAX_SKILL_POINTS} P</small>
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
                  <option key={x.id} value={x.id} disabled={spent + skillCost(x) > MAX_SKILL_POINTS}>
                    {x.name}
                  </option>
                ))}
              </select>
            ) : null}
          </h2>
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
                disabled={!!hyper || (!!tracer&&Number(rawSkill?.SkillType)!==0) || s.name === "연가비기"}
                value={s.level}
                onChange={(e) =>
                  updateSkill(s.id, { level: Number(e.target.value) })
                }
              >
                {Array.from({ length: 14 }, (_, i) => (
                  <option key={i} value={i + 1} disabled={i+1 > s.level && spent - skillCost(s) + skillCost(s,i+1) > MAX_SKILL_POINTS}>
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
            {tracer&&<button type="button" className="quick-dps" onClick={()=>tracer.append(s.name)}>＋ 시전 기록에 추가</button>}
            {s.name !== "연가비기" && (!tracer||!!rawSkill?.Tripods?.length) ? (
              <>
                <h3 data-ui-width-row="">
                  트라이포드 <small>{hyper ? s.defaultTripod ? "조회값 없음 · 기본 선택" : "2개 중 1개 선택" : "선택한 효과를 다시 누르면 해제"}</small>
                </h3>
                {s.name === "맹룡열파" && style === "절정" && dragonStar?.name === "맹룡 회도" &&
                  ["고대", "유물"].includes(dragonStar.grade ?? "") && (dragonStar.point ?? 0) >= 14 && (
                    <small className="dragon-status" data-ui-width-row="">
                      맹룡 회도 14P · 우회 베기 피해 +30% {count >= 2 && s.tripods[1]?.name === "우회 베기" ? "적용 중" : "미적용"}
                    </small>
                  )}
                <div
                  className="tripods"
                  data-ui-width-row=""
                  data-ui-width-group="트라이포드"
                >
                  {Array.from({ length: hyper ? 1 : 3 }, (_, i) => {
                    const name = tracer?tierChoice(i)??"없음":currentTripodName(
                      s.name,
                      s.tripods[i]?.name ?? "없음",
                    );
                    const group =
                      hyper ?? (tracer?rawSkill?.Tripods?.filter(t=>t.Tier===i).map(t=>t.Name!):GLAVIER_SKILL_TRIPODS[s.name]?.[i]) ?? [];
                    const apiTier =
                      rawSkill?.Tripods?.filter(
                        (x) => x.Tier === i && x.Name && group.includes(x.Name),
                      )
                        .sort((a, b) => (a.Slot ?? 0) - (b.Slot ?? 0))
                        .map((x) => x.Name!) ?? [];
                    const options = hyper ?? [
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
                                title={
                                  (tracer?detail?.Tooltip?.replace(/<[^>]*>/g,""):undefined) ?? GLAVIER_SKILL_BY_NAME[s.name]?.tripods.find(
                                    (effect) => effect.name === t,
                                  )?.description ?? undefined
                                }
                                aria-pressed={name === t}
                                aria-label={
                                  s.name + " 트라이포드 " + (i + 1) + " " + t
                                }
                                onClick={() =>
                                  updateSkill(s.id, hyper ? {
                                    tripods: [{name:t, level:1}], defaultTripod:false,
                                  } : {
                                    tripods: Array.from(
                                      { length: 3 },
                                      (_, j) =>
                                        j === i
                                          ? {
                                              name: t === name ? "없음" : t,
                                              level: t === name ? null : 1,
                                            }
                                          : (tracer?{name:tierChoice(j)??"없음",level:null}:s.tripods[j] ?? {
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
            {hyper || (tracer && Number(rawSkill?.SkillType)>=100 && Number(rawSkill?.SkillType)!==102) ? (
              <small>이 스킬에는 보석을 장착할 수 없습니다.</small>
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
                    if(tracer&&s.name==="궁니르"&&slot==="가속")return null;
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
                                  tracer?.original.gems??p.gems,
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
      <div className="build-pair">
        <details className="seals" open>
          <summary>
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
          </summary>
          <div className="seal-list">
            {slots.map((item, index) => {
              const level = item.apiLevel ?? item.level ?? 0;
              const enhance = item.enhanceLevel ?? 0;
              const enabled = supportsEngraving(item.name);
              return (
                <div key={index} className="seal-row">
                  {item.icon ? (
                    <Icon src={item.icon} />
                  ) : (
                    <span>{index + 1}</span>
                  )}
                  <label>
                    각인 {index + 1}
                    <select
                      aria-label={"각인 " + (index + 1) + " 선택"}
                      value={item.name}
                      onChange={(e) => swapEngraving(index, e.target.value)}
                    >
                      {!item.name && (
                        <option value="" disabled>
                          각인 추가
                        </option>
                      )}
                      {names.map((name) => (
                        <option
                          key={name}
                          disabled={slots.some(
                            (x) => x !== item && x.name === name,
                          )}
                          value={name}
                        >
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    유물 단계
                    <select
                      aria-label={(item.name || index + 1) + " 유물 단계"}
                      value={level}
                      disabled={!enabled}
                      onChange={(e) =>
                        changeEngraving(item, Number(e.target.value), enhance)
                      }
                    >
                      {level > 4 && <option value={level}>조회 {level}</option>}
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
                      aria-label={(item.name || index + 1) + " 슬롯 강화"}
                      value={enhance}
                      disabled={!enabled || level > 4}
                      onChange={(e) =>
                        changeEngraving(item, level, Number(e.target.value))
                      }
                    >
                      {Array.from({ length: 8 }, (_, n) => (
                        <option key={n} value={n}>
                          +{n}
                        </option>
                      ))}
                    </select>
                  </label>
                  {item.name === "안정된 상태" && (
                    <label className="stable-health">
                      <input
                        type="checkbox"
                        checked={!p.partTwo?.below65}
                        onChange={(e) =>
                          change({
                            ...p,
                            partTwo: {
                              ...p.partTwo,
                              below65: !e.target.checked,
                            },
                          })
                        }
                      />
                      생명력 65% 이상
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </details>
        <details className="workshop battle-grid quick-panel" open>
          <summary>
            <b>아크 그리드</b>
            <small>
              {gridSlots(p.arkGrid).filter(Boolean).length}코어 · 젬 합계{" "}
              <b>
                {gridGems.reduce(
                  (sum, kind) => sum + (gridGem(p.arkGrid, kind)?.level ?? 0),
                  0,
                )}
              </b>
            </small>
          </summary>
          {tracer?.grid??<GridEditor profile={p} change={change} />}
        </details>
      </div>
    </div>
  );
}
export function railKey(name: string, conditions: {
  backAttack: boolean; yeongaSimGong: boolean; azureDragonBuff: boolean;
}) {
  return [name, conditions.backAttack, conditions.yeongaSimGong, conditions.azureDragonBuff].join("|");
}

function SkillSourceTable({ common }: { common: Common }) {
  const amount = (n: number) => n ? (n > 0 ? "+" : "") + n.toFixed(2) + "%" : "—";
  return (
    <table className="skill-source-table">
      <caption>부위별 합계</caption>
      <thead>
        <tr>
          <th scope="col">부위</th>
          <th scope="col">스킬 피해</th>
          <th scope="col">스킬 위력</th>
        </tr>
      </thead>
      <tbody>
        {common.skillSources.map(row => (
          <tr key={row.name}>
            <th scope="row">{row.name}</th>
            <td>{amount(row.skill)}</td>
            <td>{amount(row.power)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">합계</th>
          <td>{common.baseSkill.toFixed(2)}%</td>
          <td>{common.power.toFixed(2)}%</td>
        </tr>
      </tfoot>
    </table>
  );
}

function StatHint({ label, value, lines, direction, skillStats, comparisonText }: {
  comparisonText?: string;
  skillStats?: Common;
  label: string;
  value: number;
  lines: [string, number][];
  direction?: string;
}) {
  const id = useId();
  const [position, show] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (!position) return;
    const dismiss = () => show(null);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [position]);
  const rows = lines.filter(([, amount]) => Math.abs(amount) >= 0.00001);
  function reveal(element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    const width = Math.min(268, window.innerWidth - 24);
    const height = (comparisonText ? 32 : 0) + (skillStats
      ? 120 + 28 * skillStats.skillSources.length
      : 74 + 27 * Math.max(1, rows.length));
    const left = rect.left > width + 24 ? rect.left - width - 10 :
      Math.max(12, Math.min(window.innerWidth - width - 12, rect.left));
    const top = rect.left > width + 24 ? rect.top :
      rect.top > height + 10 ? rect.top - height - 8 : rect.bottom + 8;
    show({ left, top: Math.max(8, Math.min(window.innerHeight - height - 8, top)) });
  }
  return (
    <div
      tabIndex={0}
      aria-describedby={position ? id : undefined}
      onMouseEnter={e => reveal(e.currentTarget)}
      onMouseLeave={() => show(null)}
      onFocus={e => reveal(e.currentTarget)}
      onBlur={() => show(null)}
      onClick={e => reveal(e.currentTarget)}
      onKeyDown={e => { if (e.key === "Escape") show(null); }}
    >
      <dt>{label}</dt>
      <dd data-trend={direction}>{value.toFixed(2)}%</dd>
      {position && createPortal(
        <div id={id} role="tooltip" className="stat-hint" style={position}>
          {comparisonText && <div className="stat-difference" data-trend={direction}>{comparisonText}</div>}
          {skillStats ? <SkillSourceTable common={skillStats} /> : (
            <>
              <header>{label}<b>{value.toFixed(2)}%</b></header>
              {rows.length ? rows.map(([name, amount], index) => (
                <div key={index}>
                  <span>{name}</span>
                  <b>{amount > 0 && !["기본", "직접 입력", "API 조회 합계"].includes(name) ? "+" : ""}{amount.toFixed(2)}%</b>
                </div>
              )) : <div>적용된 효과 없음</div>}
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

type PresetCode = typeof combatPresets[number]["code"];

import { flurryLabels, type FlurryMode } from "../domain/combat/flurry-cycle";
import { presetNames } from "../lib/consult-preset";
import { presetTradeoffs } from "../data/pinnacle-suggestions";
export function PinnaclePicker({profile, starter, applied, chooseStarter, compare}: {
  compare: () => void;
  profile: CharacterProfile;
  starter: string | null;
  applied?: { report: string; undo: () => void };
  chooseStarter: (code: PresetCode, mode?: FlurryMode) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview,setPreview] = useState<PresetCode>("222");
  const title = useId();
  const canStart = gridSlots(profile.arkGrid).slice(0,3).every(core => core?.grade && core.point != null);
  const suggested = pinnacleSuggestions[preview];
  const [mode,setMode] = useState<FlurryMode>("auto");
  return (
    <section className="pinnacle-start" aria-label="전투 프리셋">
      <header>
        <strong>전투 프리셋</strong>
        <button type="button" aria-haspopup="dialog" onClick={() => {
          setPreview(combatPresets.find(x => x.code === starter)?.code ?? "222");
          dialog.current?.showModal();
        }}>
          추천 구성 보기
        </button>
      </header>
      <div className="preset-actions">
        {combatPresets.map(({code,label,grid}) => (
          <button type="button" key={code} aria-pressed={starter === code}
            disabled={!canStart} onClick={() => chooseStarter(code)}>
            {label} <span>{grid}</span>
          </button>
        ))}
      </div>
      <div className="sub-preset">
        <select aria-label="연격 세부 프리셋" disabled={!canStart} value=""
          onChange={e => chooseStarter("222", e.target.value as FlurryMode)}>
          <option value="" disabled>연격 세부 적용</option>
          {Object.entries(flurryLabels).map(([key,name]) => (
            <option key={key} value={key}>{name}</option>
          ))}
        </select>
        <button type="button" onClick={compare}>프리셋 비교</button>
      </div>
      {!canStart && <small>질서 코어 3개의 등급과 포인트를 먼저 설정하세요.</small>}
      {applied && (
        <div className="preset-feedback">
          <span role="status" title={applied.report}>{applied.report.split(" · ")[0]}</span>
          <button type="button" onClick={applied.undo}>
            적용 전으로 복원
          </button>
        </div>
      )}
      <dialog className="build-hints" ref={dialog} aria-labelledby={title}
        onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
        <article>
          <header>
            <strong id={title}>전투 추천 구성</strong>
            <button type="button" aria-label="추천 구성 닫기" onClick={() => dialog.current?.close()}>×</button>
          </header>
          <div className="preset-actions">
            {combatPresets.map(({code,label,grid}) => (
              <button type="button" key={code} aria-pressed={preview === code}
                onClick={() => setPreview(code)}>
                {label} <span>{grid}</span>
              </button>
            ))}
          </div>
          {preview === "222" && (
            <label className="sub-preset">
              난무 구성
              <select aria-label="추천 연격 구성" value={mode} onChange={e=>setMode(e.target.value as FlurryMode)}>
                {Object.entries(flurryLabels).map(([key,name]) => (
                  <option key={key} value={key}>{name}</option>
                ))}
              </select>
            </label>
          )}
          <dl data-ui-width-group="전투 추천 구성">
            {[
              ["스킬",preview === "222" ? flurryLabels[mode] : suggested.skills],["트포",suggested.tripods],["특성",suggested.stats],
              ["보석",suggested.gems],["각인",suggested.engravings],
              ["강점",presetTradeoffs[preview][0]],["주의",presetTradeoffs[preview][1]],
            ].map(([key,value]) => (
              <div key={key} data-ui-width-row="">
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p>{suggested.note}</p>
          {applied && preview === starter && <p className="preset-report">{applied.report}</p>}
          <button type="button" className="preset-confirm" disabled={!canStart}
            onClick={() => { chooseStarter(preview, preview === "222" ? mode : undefined); dialog.current?.close(); }}>
            {presetNames[preview]} 프리셋 적용
          </button>
        </article>
      </dialog>
    </section>
  );
}

function signedDps(value: number) {
  const magnitude = Math.abs(value);
  if (magnitude < 0.5) return "0";
  const amount = magnitude >= 1e6 ? eok(magnitude)
    : magnitude >= 1e4 ? (magnitude / 1e4).toFixed(1) + "만"
    : Math.round(magnitude).toLocaleString("ko-KR");
  return (value > 0 ? "+" : "−") + amount;
}

function CastTime({ setup, name }: { setup: MotionSetup; name: string }) {
  const duration = durationAt(setup, name, setup.attackSpeed);
  if (duration) {
    const hint = duration.label.startsWith("영상")
      ? "루메루스 영상에서 다음 스킬 시작까지의 간격입니다. 대기와 전환을 포함하며 공속·가속 조건이 달라지면 환산합니다."
      : "현재 공속과 가속 보석 기준입니다. 쿨타임과 별개이며 DPS 계산에 사용하지 않습니다.";
    return (
      <p title={hint}>
        시전 시간 <b>{duration.label}</b>
      </p>
    );
  }
  const clip = lumeOpening.find((entry) => entry.skill === name);
  return (
    <>
      <p>시전 시간 <b>미확인</b></p>
      {clip && (
        <details className="cast-reference">
          <summary>영상 간격 약 {clip.seconds.toFixed(2)}초</summary>
          공속 140% · {clip.gem ? "가속 " + clip.gem : "가속 없음"} 기준.
          {" "}{name} 시작부터 {clip.next} 시작까지 대기와 전환을 포함한 시간입니다.
        </details>
      )}
    </>
  );
}

export function ResultRail({
  tracerResult, dpsTitle = '예상 DPS',
  motionSkills,
  motionGems,
  children,
  comparison,
  common: c,
  dps,
  baseline,
  referenceLabel,
  originalDps, originalLabel,
  referenceId, choices, ready, chooseReference, saveCurrent, loadReference,
  skills,
  selected,
  select,
  move,
  speed,
}: {
  tracerResult?:React.ReactNode;
  dpsTitle?:string;
  motionSkills: MotionSetup["skills"];
  motionGems: MotionSetup["gems"];
  children?: React.ReactNode;
  common: Common;
  dps: number | null;
  baseline?: number | null;
  comparison?: import("./setting-types").SavedSettingComparisonSummary | null;
  originalDps?: number | null;
  originalLabel: string;
  referenceLabel: string;
  referenceId: string;
  choices: {id: string; name: string}[];
  ready: boolean;
  chooseReference: (id: string) => void;
  saveCurrent: () => void;
  loadReference: () => void;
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
  const [showComparison, setShowComparison] = useState(false);
  const editDelta = !referenceId && ready && dps != null && originalDps != null &&
    Math.abs(dps - originalDps) >= 0.5 ? dps - originalDps : null;
  const editPercent = editDelta != null && originalDps && originalDps > 0
    ? (editDelta / originalDps).toLocaleString("ko-KR", {
        style: "percent", signDisplay: "always", minimumFractionDigits: 2, maximumFractionDigits: 2,
        maximumSignificantDigits: 2, roundingPriority: "morePrecision",
      }) : null;
  const difference = dps != null && baseline != null ? dps - baseline : null;
  const delta = dps != null && baseline ? (dps / baseline - 1) * 100 : null;
  const ref = comparison?.rail;
  const before = skill && row ? ref?.rows[railKey(skill.calculation.skill.name, row.conditions)] : undefined;
  const trend = (now?: number | null, old?: number | null, reverse = false) =>
    now == null || old == null || Math.abs(now - old) < 1e-6 ? undefined :
      (now > old) !== reverse ? "up" : "down";
  const comparedTo = referenceId ? referenceLabel : originalLabel;
  const stats: [keyof Common["statLines"], string, number, number | null | undefined][] = [
    ["attackSpeed", "공격속도", speed, comparison?.attackSpeedPercent],
    ["moveSpeed", "이동속도", move, comparison?.moveSpeedPercent],
    ["crit", "치명타 적중률", c.crit, ref?.crit],
    ["critDamage", "치명타 피해", c.critDamage, comparison?.criticalDamagePercent],
    ["baseSkill", "스킬 피해", c.baseSkill, ref?.baseSkill],
    ["power", "스킬 위력", c.power, ref?.power],
  ];
  const changes: {label: string; text: string; direction: string}[] = [];
  function change(label: string, now?: number | null, old?: number | null, unit = "") {
    const direction = trend(now, old, unit === "초");
    if (!direction || now == null || old == null) return;
    const format = (n: number) => unit ? n.toFixed(2) + unit : Math.round(n).toLocaleString("ko-KR");
    if (format(now) === format(old)) return;
    const shown = (n: number) => unit ? Number(n.toFixed(2)) : Math.round(n);
    const difference = (now > old ? "+" : "−") + format(Math.abs(shown(now) - shown(old))) + (unit === "%" ? "p" : "");
    changes.push({label, text: format(old) + " → " + format(now) + " (" + difference + ")", direction});
  }
  change("공격력", c.attack, comparison?.finalAttackPower);
  for (const [, label, value, prev] of stats) change(label, value, prev, "%");
  change("적용 스킬 피해", c.skill, ref?.skill, "%");
  change("기대 피해", row?.averageDamage, before?.damage);
  change("쿨타임", skill?.cooldown?.cooldownSeconds, before?.cooldown, "초");
  if (row?.criticalConversion && before) change("환산 전 치적", row.rawCriticalRate * 100, before.crit * 100, "%");
  change("치명 기준", row?.rolls?.reference, before?.reference);
  for (const key of ["normal", "maximized"] as const) {
    row?.rolls?.[key]?.forEach((value, index) =>
      change((key === "normal" ? "일반" : "극대화") + (index ? " 최대" : " 최소"), value, before?.[key]?.[index]));
  }
  const metric = ([key, label, v, prev]: typeof stats[number]) => (
    <StatHint key={key} label={label} lines={c.statLines[key]} value={v}
      direction={changes.find(item => item.label === label)?.direction}
      comparisonText={changes.find(item => item.label === label)?.text}
      skillStats={key === "baseSkill" || key === "power" ? c : undefined}
    />
  );
  const range = (values?: number[], prior?: number[]) => values?.map((v,i) => (
    <span key={i} data-trend={trend(v, prior?.[i])}>{i ? " – " : ""}{eok(v)}</span>
  )) ?? "—";
  const [open, toggle] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const changeValue = referenceId ? delta : editDelta;
  const summaryDelta = referenceId
    ? delta == null ? null : (delta > 0 ? "+" : "") + delta.toFixed(2) + "%"
    : editPercent;
  return (
    <aside className="rail" data-open={open} data-expanded={expanded}>
      <button
        type="button"
        className="mobile-dps-summary"
        aria-expanded={expanded}
        onClick={event => {
          event.currentTarget.closest("aside")?.scrollTo(0, 0);
          setExpanded(!expanded);
        }}
      >
        <span>{dpsTitle}</span>
        <strong>{eok(dps)}</strong>
        {summaryDelta && (
          <span data-trend={changeValue ? (changeValue > 0 ? "up" : "down") : undefined}>
            {summaryDelta}
          </span>
        )}
        <span>{expanded ? "접기 ⌄" : "상세 ⌃"}</span>
      </button>
      <div className="dps-card">
        <div className="score">
          <small>{dpsTitle}</small>
          <svg viewBox="0 0 140 112" aria-hidden="true">
            <path d="M8 110 97 30l6 4-94 80zm102-81-10 1 33-26-17 34-12-5-6 14-21 7 10-10 6-19 11-4-6 11z" />
            <path
              fill="none"
              stroke="currentColor"
              d="M31 111 Q73 47 130 54 Q101 51 91 21 M0 96 Q85 89 105 9 M62 111 Q68 60 141 18"
            />
          </svg>
          <strong data-trend={trend(dps, baseline)}>{eok(dps)}</strong>
          {referenceId && <span data-down={(delta ?? 0) < 0}>
            {delta == null
              ? "비교 대기"
              : (delta > 0 ? "+" : "") + delta.toFixed(2) + "%"}
          </span>}
        </div>
        <section className="rail-compare" aria-label="DPS 비교" data-expanded={showComparison}>
          {editDelta != null && (
            <div className="edit-dps-delta" role="status" aria-atomic="true"
              title={originalLabel + " DPS " + Math.round(originalDps!).toLocaleString("ko-KR")}>
              {originalLabel} 대비
              <b data-trend={editDelta > 0 ? "up" : "down"}>
                {signedDps(editDelta)}{editPercent && " (" + editPercent + ")"}
              </b>
            </div>
          )}
          {changes.length > 0 && (
            <details className="rail-differences">
              <summary>변경 수치 {changes.length}개</summary>
              <div>{comparedTo} 대비 · {skill?.calculation.skill.name}</div>
              {changes.map(item => (
                <div key={item.label}>{item.label}<b data-trend={item.direction}>{item.text}</b></div>
              ))}
            </details>
          )}
          <button type="button" className="compare-toggle" aria-expanded={showComparison}
            onClick={() => setShowComparison(value => !value)}>
            {showComparison ? "비교 설정 접기 ▴" : <>비교 대상 <strong title={referenceLabel}>{referenceLabel}</strong>▾</>}
          </button>
          <div className="compare-body" data-ui-width-group="DPS 비교">
            <label data-ui-width-row="">
              비교 대상
              <select value={referenceId} title={referenceLabel} disabled={!ready}
                onChange={event => chooseReference(event.target.value)}>
                <option value="">비교 안 함</option>
                <option value={ORIGINAL_REFERENCE}>조회 원본</option>
                {choices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            {referenceId && <dl data-ui-width-row="" aria-live="polite">
              <div><dt>기준 DPS</dt><dd>{eok(baseline)}</dd></div>
              <div><dt>DPS 차이</dt><dd data-trend={trend(dps, baseline)}>
                {difference == null ? "—" : signedDps(difference)}
              </dd></div>
            </dl>}
            <div className="compare-actions" data-ui-width-row="">
              <button type="button" disabled={!ready} onClick={saveCurrent}>현재 세팅 저장</button>
              {referenceId && <button type="button" disabled={!ready} onClick={loadReference}>비교 대상 불러오기</button>}
            </div>
          </div>
        </section>
        <h3 className="result-title">스킬별 기대 피해</h3>
        {tracerResult??<div className="picked">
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
          <b data-trend={trend(row?.averageDamage, before?.damage)}>{eok(row?.averageDamage)}</b>
        </div>}
        <button
          className="mobile-detail"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {open ? "접기" : "단타 조건 · 피해 범위 · 시전 시간"}
        </button>
        <div className="rail-detail">
          {!tracerResult&&<><div className="styles">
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
              연가심공
            </button>
          </div>
          {row?.criticalConversion && (
            <p title="확정 치명타 적용 전 치명타 확률 1%당 피해량이 0.6% 증가합니다.">
              {row.criticalConversion.slamOnly ? "내려찍기 치적" : "치적 환산"}
              <b data-trend={trend(row.rawCriticalRate, before?.crit)}>
                {(row.rawCriticalRate * 100).toFixed(2)}% → +
                {(row.criticalConversion.bonus * 100).toFixed(3)}%
              </b>
            </p>
          )}
          <p>
            치명 기준 <b data-trend={trend(row?.rolls?.reference, before?.reference)}>{eok(row?.rolls?.reference)}</b>
          </p>
          <p>
            일반 <b>{range(row?.rolls?.normal, before?.normal)}</b>
          </p>
          <p>
            극대화 <b>{range(row?.rolls?.maximized, before?.maximized)}</b>
          </p>
          <p>
            쿨타임 <b data-trend={trend(skill?.cooldown?.cooldownSeconds, before?.cooldown, true)}>{skill?.cooldown?.cooldownSeconds.toFixed(2)}초</b>
          </p>
          {skill && (
            <CastTime
              name={skill.calculation.skill.name}
              setup={{ skills: motionSkills, gems: motionGems, attackSpeed: speed }}
            />
          )}
          </>}
          <hr />
          <h3>적용 능력치</h3>
          <p>
            {c.attackSource} <b data-trend={trend(c.attack, comparison?.finalAttackPower)}>{c.attack?.toLocaleString("ko-KR")}</b>
          </p>
          <dl className="rail-stats">
            {stats.map(metric)}
          </dl>
          {c.skill == null ? <p>적용 스킬 피해 <b>—</b></p> : (
            <dl className="rail-effective">
              {metric(["skill", "적용 스킬 피해", c.skill, ref?.skill])}
            </dl>
          )}
          <details>
            <summary>계산 기준</summary>
            <small>
              {c.combatRules.boss
                ? "보스 보정 " +
                  ((c.combatRules.bossScale ?? 0.46) * 100).toFixed(2) +
                  "%"
                : "일반 대상 · 기존 방어"}{" "}
              {tracerResult?"· 트레이서 시전 기록 기준":"· 적룡포 퍼펙트 기준"}
            </small>
            <small>
              타격별 일반 {(c.combatRules.minimum * 100).toFixed(2)}~{(c.combatRules.maximum * 100).toFixed(2)}% 균등,
              극대화 {(c.combatRules.probability * 100).toFixed(2)}% 시 최소
              +20·최대 +50%p 가정
            </small>
          </details>
        </div>
      </div>
      {children}
    </aside>
  );
}
function CycleTimes({ setup }: { setup: MotionSetup }) {
  const data = cycleFrameData(setup);
  if (!data) return null;
  const repeat = repeatSummary(data.repeat);
  const focus = focusSummary(setup);
  const reference = fourFlurryReference(setup);
  const total = data.projected ?? data.windowMotion;
  const rows = data.turns.map((turn) => ({
    label: turn.label,
    ...(turn.projected ?? turn),
  }));
  if (total) rows.push({ label: "구간 전체", ...total });
  const missing = [...new Set(rows.flatMap((r) => r.missing))];
  if (!rows.some((r) => r.subtotal > 0)) return null;
  return (
    <div className="cycle-cast-times">
      <h3>스킬 시전 시간</h3>
      {repeat && <p>{repeat}</p>}
      {focus && <p>{focus}</p>}
      <dl>
        {rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}{row.missing.length ? " 확인분" : " 합계"}</dt>
            <dd>{row.subtotal > 0 ? (row.subtotal / frameRate).toFixed(2) + "초" : "—"}</dd>
          </div>
        ))}
      </dl>
      {reference && <p>{reference}</p>}
      <small>
        공속 {Math.min(140, setup.attackSpeed).toFixed(2)}% · 현재 가속 보석 기준.
        {total && " 구간 전체는 스킬별 사용 횟수를 반영한 합계예요."}
        {data.hasClips && " " + videoScope}
        {missing.length > 0 && " " + missing.join("·") + " 미확인분은 제외했어요."}
      </small>
    </div>
  );
}
export function CycleSummary({ dps, seconds, damage, motion }: {
  motion?: MotionSetup;
  dps: number | null;
  seconds: number;
  damage: number|null;
}) {
  return (
    <div className="battle-body cycle-overview">
      <section>
        <h2>
          사이클 요약
          <button type="button" className="jump-analysis" onClick={() => {
            const report = document.getElementById("cycle-damage");
            report?.focus({ preventScroll: true });
            report?.scrollIntoView({ block: "start" });
          }}>
            피해 분석 ↓
          </button>
        </h2>
        <dl className="cycle-totals">
          <div>
            <dt>예상 DPS</dt>
            <dd>{dps == null ? "—" : eok(dps)}</dd>
          </div>
          <div>
            <dt>사이클 시간</dt>
            <dd>{seconds.toFixed(2)}초</dd>
          </div>
          <div>
            <dt>총 피해량</dt>
            <dd>{eok(damage)}</dd>
          </div>
        </dl>
        {motion&&<CycleTimes setup={motion} />}
      </section>
    </div>
  );
}

type BuffKey = "azureCount" | "yeongaCount";
export function CycleReport({
  overrides = {},
  canYeonga = false,
  updateCount,
  skills,
  rows,
  log = [],
  columns,
  children,
}: {
  skills: SkillProfile[];
  rows: Array<{ skillName: string; totalDamage: number; count: number;
    azureCount?: number; yeongaCount?: number; backRate?: number;
    metrics?: [string, string, string] }>;
  children?: React.ReactNode;
} & ({
  columns: { labels: [string, string, string]; note: string; empty?: string };
  overrides?: never; canYeonga?: never; updateCount?: never; log?: never;
} | {
  columns?: never;
  overrides: import("./setting-types").CycleSkillRatioSettings;
  canYeonga: boolean;
  updateCount: (name: string, key: BuffKey, value?: number) => void;
  log: Array<Cast & { name: string; damage: number; time: number }>;
})) {
  const sum = rows.reduce((s, r) => s + r.totalDamage, 0);
  const ordered = [...rows].sort((a, b) => b.totalDamage - a.totalDamage);
  const count = rows.reduce((n, row) => n + row.count, 0);
  const edits = rows.filter(r => overrides[r.skillName]?.azureCount != null ||
    (canYeonga && overrides[r.skillName]?.yeongaCount != null)).length;
  const conflicts = log.filter((cast) => cast.delay > 0).length;
  const formatCount = (value: number) =>
    Number(value.toFixed(2)).toLocaleString("ko-KR");
  return (
    <div className="battle-body cycle-report">
      <section id="cycle-damage" tabIndex={-1}>
        <h2>
          스킬별 피해 분석
          <small>총 {formatCount(count)}회 사용</small>
        </h2>
        {ordered.length ? (
          <div className="damage-ranks" data-ui-width-group={ordered.length > 1 ? "cycle-damage" : undefined}>
            <p className="cycle-note">
              {columns?.note ?? "버프 횟수는 소수점까지 반영해요. 입력을 지우면 자동 계산으로 돌아가요."}
              {edits > 0 && <strong>직접 입력 {edits}개 스킬</strong>}
            </p>
            <div className="damage-line rank-heading">
              <span>스킬</span>
              <span className="share-title">피해 비중</span>
              <span>사용</span>
              <div className="cycle-effects">
                {(columns?.labels ?? ["청룡진", "연가심공", "백어택"]).map(label => <span key={label}>{label}</span>)}
              </div>
              <span>피해량</span>
            </div>
            {ordered.map((r, index) => {
              const pct = sum ? (r.totalDamage / sum) * 100 : 0;
              const countInput = (key: BuffKey, label: string) => {
                const auto = r[key];
                if (auto == null) return <span data-label={label}>—</span>;
                const value = overrides[r.skillName]?.[key];
                const max = Number(r.count.toFixed(2));
                const disabled = !r.count || (key === "yeongaCount" && !canYeonga);
                return (
                  <span data-label={label}>
                    <input
                      aria-label={r.skillName + " " + label + " 적용 횟수"}
                      inputMode="decimal"
                      type="number"
                      min={0}
                      max={max}
                      step="any"
                      disabled={disabled}
                      placeholder={formatCount(auto)}
                      title={"자동 " + formatCount(auto) + "회 · 입력을 지우면 복원"}
                      data-edited={!disabled && value != null}
                      value={disabled || value == null ? "" : Math.min(value, max)}
                      onFocus={e => e.target.select()}
                      onChange={e => updateCount?.(r.skillName, key, e.target.value === "" ? undefined :
                        Math.min(max, Math.max(0, Number(e.target.value))))}
                    />
                  </span>
                );
              };
              const icon = skills.find((s) => s.name === r.skillName)?.icon;
              return (
                <div className="damage-line" data-ui-width-row key={r.skillName} data-leader={index === 0}>
                  <strong>
                    {!icon && <span className="skill-rank">{index+1}</span>}
                    {icon ? <Icon src={icon} /> : null}
                    {r.skillName}
                  </strong>
                  <div className="share-meter">
                    <span>
                      <i style={{ width: pct + "%" }} />
                    </span>
                    <b>{pct.toFixed(1)}%</b>
                  </div>
                  <span>
                    {r.skillName === "화상 (실측)"
                      ? "지속 피해"
                      : formatCount(r.count) + "회"}
                  </span>
                  <div className="cycle-effects">
                    {columns ? columns.labels.map((label, i) => (
                      <span key={label} data-label={label}>{r.metrics?.[i] ?? "—"}</span>
                    )) : <>
                    {countInput("azureCount", "청룡진")}
                    {countInput("yeongaCount", "연가심공")}
                    <span data-label="백어택">{r.backRate == null || !r.count ? "—" : formatCount(r.backRate) + "%"}</span>
                    </>}
                  </div>
                  <b>{eok(r.totalDamage)}</b>
                </div>
              );
            })}
          </div>
        ) : (
          <p>
            {columns?.empty ?? "위에서 스킬과 사이클 시간을 설정하면 피해 기여도를 볼 수 있어요."}
          </p>
        )}
        {children}
        {log.length > 0 ? (
          <details className="cast-list">
            <summary>
              시전 순서와 버프
              <span>
                {log.length}회 · {conflicts ? "쿨타임 부족 " + conflicts + "회" : "쿨타임 부족 없음"}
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
                  {x.active && <span>연가심공</span>}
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
function GearSide({ profile: p, change, group }: Editor & { group: string }) {
  const [id, setId] = useState("");
  const originals = useMemo(() => mapCharacterResponse(p.raw).equipment, [p.raw]);
  const gear = sortGear(
    p.equipment.filter(
      (x) => x.slot !== "보주" &&
        ["목걸이", "귀걸이", "반지", "팔찌", "성물", "인장"].includes(
          x.slot,
        ) ===
        (group === "장신구·보구"),
    ),
  );
  const item = gear.find((x) => x.id === id) ?? gear[0];
  const withItem = (next: typeof item) => ({
    ...p, equipment: p.equipment.map(x => x === item ? next : x),
  });
  return (
    <div className="gear-side">
      <div className="gear-heading">
        <h3>{group}</h3>
        {canMaximizeGear(gear, group === "장신구·보구") && (
          <div className="gear-max">
            <button
              type="button"
              aria-describedby={"max-" + group}
              aria-label={group + " 최고 옵션 일괄 적용"}
              onClick={() => change({
                ...p,
                equipment: p.equipment.map(x => gear.includes(x) ? maximizeOptions(x) : x),
              })}
            >
              최고 옵션 일괄 적용
            </button>
            <span role="tooltip" id={"max-" + group}>
              연마 5단계 · 각 줄 최고 수치<br />
              1·2·4줄 무기 공격력 · 3·5줄 {group === "장신구·보구" ? "숙련도" : "극대화"}
              {group === "장신구·보구" && <><br />위상 개방 시 스킬 위력 최상 3줄</>}
              <br />재련·위상·별 등급은 유지됩니다.
            </span>
          </div>
        )}
      </div>
      <div className="gear-layout">
        <div className="gear-menu">
          {gear.map((g, i) => (
            <GearButton
              key={g.id}
              item={g}
              active={g === item}
              number={
                gear.filter((x) => x.slot === g.slot).length > 1
                  ? gear.slice(0, i + 1).filter((x) => x.slot === g.slot).length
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
              original={originals.find(x => x.id === item.id)}
              apply={next => change(withItem(next))}
              manual={
                p.partTwo?.attack != null || p.partTwo?.baseAttack != null
              }
            />
          ) : (
            <small>조회된 정보 없음</small>
          )}
        </div>
      </div>
    </div>
  );
}
export function GrowthEditor(props: Editor & {common: Common}) {
  const [group, setGroup] = useState(() =>
    typeof window !== "undefined" && window.innerWidth >= 1440
      ? "함께 보기"
      : "전투 장비",
  );
  const [width, setWidth] = useState(50);
  const { profile: p, change } = props;
  const { roster, missingPrimary, attackRange, detection } = props.common;
  const reset = () => mapAvatars(p.raw.avatars);
  const applyAvatars = (avatars: typeof p.avatars) =>
    change({
      ...p,
      avatars,
      partTwo: { ...p.partTwo, avatarPercent: undefined },
    });

  const both = group === "함께 보기";
  const observedCompanion = tooltipCompanion(p);
  const companion = p.partTwo?.companionPercent ?? observedCompanion ?? 0;
  const growth = companionGrowth(p.partTwo?.companionGrowthPercent, companion);
  const groups = ["전투 장비", "장신구·보구"];
  return (
    <div className="battle-body workshop">
      <section>
        <div className="styles">
          {["함께 보기", ...groups].map((name) => (
            <button
              key={name}
              aria-pressed={group === name}
              onClick={() => setGroup(name)}
            >
              {name}
            </button>
          ))}
        </div>

        <label className="gear-width" hidden={!both}>
          장비 {width}%
          <input
            aria-label="장비 영역 폭"
            type="range"
            min="44"
            max="56"
            value={width}
            onChange={(e) => setWidth(+e.target.value)}
          />
          장신구 {100 - width}%
        </label>
        <div
          className={both ? "gear-columns" : "gear-single"}
          style={
            both
              ? { gridTemplateColumns: width + "% minmax(0,1fr)" }
              : undefined
          }
        >
          {groups.map((name) => (
            <div key={name} hidden={!both && group !== name}>
              <GearSide {...props} group={name} />
            </div>
          ))}
        </div>
      </section>
      <div className="companion-setting" data-ui-width-group="companion">
        <strong>동료 기본 공격력</strong>
        <label data-ui-width-row>
          조회 당시 보정
          <input
            aria-label="동료 기본 공격력 증가율"
            type="number"
            inputMode="decimal"
            min="0"
            max={maxCompanionPercent}
            step="any"
            placeholder={String(observedCompanion ?? 0)}
            value={p.partTwo?.companionPercent ?? ""}
            onChange={event => {
              const input = event.currentTarget;
              if (!input.validity.valid) return;
              const value = input.value === "" ? undefined : input.valueAsNumber;
              change({ ...p, partTwo: {
                ...p.partTwo,
                companionPercent: value,
                companionGrowthPercent: companionGrowth(growth, value ?? observedCompanion ?? 0) || undefined,
              }});
            }}
          />
          <span>%</span>
        </label>
        <label data-ui-width-row>
          추가 성장
          <input
            aria-label="동료 추가 성장"
            type="number"
            inputMode="decimal"
            min="0"
            max={Number(Math.max(0, maxCompanionPercent - companion).toFixed(2))}
            step="0.01"
            placeholder="0.00"
            value={p.partTwo?.companionGrowthPercent == null ? "" : growth}
            onChange={event => {
              const input = event.currentTarget;
              if (!input.validity.valid) return;
              change({ ...p, partTwo: {
                ...p.partTwo,
                companionGrowthPercent: input.value === "" ? undefined : input.valueAsNumber,
              }});
            }}
          />
          <span>%p</span>
        </label>
        <small>
          {p.partTwo?.companionPercent == null && observedCompanion == null && "조회값 미확인 · 0% 가정 · "}
          적용 합계 <b>{(companion + growth).toFixed(2)}%</b> · 0.84%에서 0.94%로 올리려면 추가 성장에 0.10을 입력하세요.
        </small>
      </div>
      <details className="avatar-settings roster-settings">
        <summary>
          <b>주스탯 보정</b>
          <strong>
            {missingPrimary
              ? "미확인분 +" + missingPrimary.min.toLocaleString() + " ~ " + missingPrimary.max.toLocaleString()
              : roster.expedition != null && roster.cards != null
                ? "합계 +" + (roster.expedition + roster.cards).toLocaleString()
                : "원정대 · 카드"}
          </strong>
        </summary>
        <p>인게임 주스탯 툴팁의 두 수치를 각각 입력하세요. 비우면 조회값을 사용합니다.</p>
        {(["expedition", "cards"] as const).map(key => (
          <label key={key} className="companion-setting">
            {key === "expedition" ? "물약 및 원정대 레벨" : "카드 누적 도감"}
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              placeholder={String(roster[key] ?? "미확인")}
              value={p.partTwo?.[key] ?? ""}
              onChange={event => {
                const input = event.currentTarget;
                if (!input.validity.valid) return;
                change({...p, partTwo:{...p.partTwo, [key]:input.value === "" ? undefined : input.valueAsNumber}});
              }}
            />
          </label>
        ))}
        <p>
          조회 기본 공격력 {detection.observed?.toLocaleString() ?? "미확인"}
          {attackRange && (attackRange[0] === attackRange[1]
            ? " · 보정 공격력 " + attackRange[0].toLocaleString()
            : " · 보정 공격력 " + attackRange[0].toLocaleString() + " ~ " + attackRange[1].toLocaleString() + " (중간값 반올림)")}
        </p>
      </details>
      <details className="avatar-settings">
        <summary>
          <b>아바타</b>
          <strong>
            힘 +{p.partTwo?.avatarPercent ?? avatarBonus(p.avatars)}%
            {p.partTwo?.avatarPercent != null ? " · 직접 입력" : ""}
          </strong>
        </summary>
        <button type="button" onClick={() => applyAvatars(reset())}>
          조회값 복원
        </button>

        <div>
          {avatarSlots.map((slot) => (
            <label key={slot}>
              {slot}
              <select
                aria-label={slot + " 아바타"}
                value={avatarGrade(p.avatars, slot)}
                onChange={(e) =>
                  applyAvatars(changeAvatar(p.avatars, slot, e.target.value))
                }
              >
                <option value="없음">없음</option>
                <option value="영웅">영웅 +1%</option>
                <option value="전설">전설 +2%</option>
              </select>
            </label>
          ))}
        </div>
        {p.partTwo?.avatarPercent != null && (
          <small>부위를 바꾸면 직접 입력한 합계를 해제합니다.</small>
        )}
      </details>
    </div>
  );
}
