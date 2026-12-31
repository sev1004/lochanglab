"use client";

import { useMemo, useState } from "react";
import { trackTracerPreset } from "../lib/usage";
import type { CharacterProfile } from "../domain/character/character-mapper";
import {
  calculateTracer,
  kietCycle,
  orderedShot,
  tracerShot,
  tracerStats,
  tracerStyle,
  type Shot,
} from "../domain/combat/tracer";
import {
  basic,
  catalog,
  slots,
  styles,
  readGrid,
  type Grid,
  type Interpretation,
  type TracerStyle,
} from "../domain/combat/tracer-grid";
import {
  CycleTile,
  CycleModeControls,
  CycleHeading,
  CycleGroup,
} from "./cycle-editor";
import { TracerConsult, type TracerTurn } from "./tracer-consult";
import { GridEditor } from "./grid-editor";
import {
  CycleSummary,
  CycleReport,
  GrowthEditor,
  BattleEditor,
  ResultRail,
} from "./battle-editor";
import { editSkill } from "../domain/combat/tracer-build";
import {
  plans,
  kietPlan,
  planStyle,
  applyPlan,
  type Plan,
} from "../domain/combat/tracer-build";
import {
  comparePlans,
  comparablePresetClock,
  detectRotation,
  rotationGaps,
  defaultAnchor,
  defaultPolicy,
  evaluateLoop,
  loopClock,
  tracerDamageReport,
  tracerUpgrades,
  optimizeLoop,
  presetName,
  cycleStorageSuffix,
  tracerPresetGroups,
  presetPlans,
  presetSequence,
  sectionNames,
} from "../domain/combat/tracer-loop";
import codes from "../data/tracer-codes.json";
import type { SupportBinding } from "./support-link";
import { attackFoods } from "../domain/combat/part-two-attack";
import { SettingComparison } from "./setting-comparison";
import type { SavedSettingSnapshot } from "./setting-types";
import { useRef } from "react";
import "./tracer.css";

const num = (v: string) => (v === "" ? undefined : Number(v));
const fmt = (v: number | null) =>
  v == null ? "—" : Math.round(v).toLocaleString("ko-KR");
const extra = [
  "애로우 슬램",
  "궁니르",
  "볼트 스톰",
  "체이싱 볼트",
  "퓨실레이드",
  "이그니션 드로우",
  "스텔라 트레이스",
  "트라이 벡터",
  "퀘이사 시프트",
  basic,
  "크로스컷",
  "피어싱 게일",
  "레조넌스 볼트",
  "블리츠 샷",
  "퀘이사 : 체이싱 글로우",
];
const options = (names: readonly string[]) =>
  names.map((n) => <option key={n}>{n}</option>);
type Layout = {
  frame: (
    character: CharacterProfile,
    support: SupportBinding,
    a: React.ReactNode,
    b: React.ReactNode,
    c: React.ReactNode,
  ) => React.ReactNode;
  screen: string;
  setScreen: (s: string) => void;
};
type LoopSettings = { anchor: string; photons: number; plan?: Plan };
type Snapshot = {
  loop?: LoopSettings;
  rows?: { damage: number | null }[];
  p: CharacterProfile;
  style: TracerStyle;
  grid: Grid;
  shots: Shot[];
  cycleKind?: "loop" | "record" | "manual";
  duration: number;
  attack?: number;
  policy: Interpretation & { estimateBoss?: boolean };
  dps: number | null;
  active: string[];
};
function comparison(
  x: Snapshot,
  common = tracerStats(x.p, x.style).common,
  rows: { damage: number | null }[] = [],
): SavedSettingSnapshot {
  const total = rows.reduce(
    (a, r, i) => a + (r.damage ?? 0) * (x.shots[i].uses ?? 1),
    0,
  );
  const cores = x.p.arkGrid.cores.map((c) => {
    const slot = slots.find((s) => c.name.includes("질서의 " + s));
    return slot
      ? { ...c, ...x.grid[slot], name: x.grid[slot]?.name ?? "미장착" }
      : c;
  });
  return {
    character: { ...x.p, arkGrid: { ...x.p.arkGrid, cores } },
    gems: x.p.gems,
    stoneEffects: [],
    avatarGrades: {},
    visibleSkillIds: x.active,
    cycle: x.shots.map((s, i) => ({
      id: String(i),
      skillName: s.name,
      azureDragon: false,
      yeongaSimGong: false,
      useCount: s.uses ?? 1,
    })),
    cycleBuilderMode: x.shots[0]?.uses != null ? "count" : "sequence",
    cyclePresetId: x.style,
    cycleDurationMode: "manual",
    manualCycleSeconds: String(x.duration),
    cycleSkillRatioSettings: {},
    allCycleBackAttack: false,
    allCycleCooldown: false,
    allCycleBackAttackRate: "",
    allCycleCooldownRate: "",
    selectedFood: common.food,
    mealPercent: common.selectedBanquet,
    banquetBuff: !!common.selectedBanquet,
    blessingFood: common.food === "blessing",
    wineFood: common.food === "wine",
    azenaBuff: common.food === "azena",
    vulnerableAttribute: false,
    criticalRateSynergyEnabled: false,
    criticalRateSynergyValue: "",
    attackMoveSpeedSynergyEnabled: false,
    attackMoveSpeedSynergyValue: "",
    flashOrbEnabled: false,
    flashOrbStage: "",
    flashOrbUptime: "",
    comparisonSummary: {
      classLabel: x.style,
      coreLabel: x.grid.해?.name ?? null,
      expectedDps: x.dps,
      cycleSeconds: x.duration,
      skills: rows.map((r, i) => ({
        skillName: x.shots[i].name,
        damageShare: total
          ? ((r.damage ?? 0) * (x.shots[i].uses ?? 1) * 100) / total
          : 0,
        averageDamage: r.damage ?? 0,
        usesPerMinute: ((x.shots[i].uses ?? 1) * 60) / (x.duration || Infinity),
      })),
      finalAttackPower: x.attack ?? common.attack ?? 0,
      baseCriticalRate: common.crit,
      attackSpeedPercent: common.attackSpeed,
      moveSpeedPercent: common.moveSpeed,
      criticalDamagePercent: common.critDamage,
      braceletEfficiency: null,
      averageBackAttackRate: 0,
      averageCooldownRate: 0,
    },
  };
}
// The official Long Bow Mastery icon URL currently responds with HTML (404).
function PassiveIcon({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src || src.endsWith("/ark_passive_01_39.png"))
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <rect width="28" height="28" rx="6" fill="#352950" />
        <path
          d="M5 5Q22 6 23 23L5 5ZM5 23L22 6M16 6H22V12"
          fill="none"
          stroke="#ffdb93"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    );
  return (
    <img
      src={src}
      width={28}
      height={28}
      alt=""
      onError={() => setFailed(src)}
    />
  );
}
export function TracerPanel({
  frame,
  screen,
  setScreen,
  profile: p,
}: Layout & {
  profile: CharacterProfile;
}) {
  const chat = useState<TracerTurn[]>([]);
  const [saved, save] = useState<Snapshot[]>([]);
  const [load, setLoad] = useState<Snapshot>();
  const detected = tracerStyle(p);
  const [style, selectStyle] = useState<TracerStyle | null>(detected);
  const [edited, edit] = useState(p);
  const [source, setSource] = useState(p);
  const [code, setCode] = useState("");
  const [plan, pick] = useState<Plan>();
  const [carry, carryGrid] = useState<Grid>();
  const [version, reset] = useState(0);
  if (source !== p) {
    save([]);
    chat[1]([]);
    setSource(p);
    edit(p);
    choose(detected);
    setCode("");
  }
  const match = plans[codes.indexOf(code.trim().toUpperCase())];
  function choose(s: TracerStyle | null, selected?: Plan) {
    setLoad(undefined);
    if (selected) {
      const applied = applyPlan(p, edited, selected, carry);
      edit(applied.profile);
      carryGrid(applied.grid);
    } else carryGrid(undefined);
    selectStyle(s);
    pick(selected);
    reset((v) => v + 1);
  }
  const otherPassives =
    style === styles[0]
      ? ([
          ["셀레스티얼 보우", 1],
          ["퍼펙트 릴리즈", 2],
          ["리포지셔닝", 3],
          ["롱 보우 마스터리", 39],
          ["오버 드로우", 4],
          ["표적을 향한 집념", 19],
        ] as const)
      : ([
          ["퀘이사 프로토콜", 5],
          ["솔라 인퓨전", 6],
          ["크로스 체인", 7],
          ["날카로운 움직임", 8],
          ["리미트 해제", 9],
          ["잔상의 사수", 25],
        ] as const);
  const switcher = (
    <>
      <div className="stance-switch" role="group" aria-label="전투 스타일">
        {styles.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={style === s}
            onClick={() => s !== style && choose(s)}
          >
            {s}
          </button>
        ))}
      </div>
      {style === detected
        ? p.arkPassive.styles?.map((x) => (
            <span key={x.id}>
              <PassiveIcon src={x.icon} />
              {x.name}
            </span>
          ))
        : otherPassives.map(([name, id]) => (
            <span key={name}>
              <PassiveIcon
                src={
                  "https://cdn-lostark.game.onstove.com/efui_iconatlas/" +
                  (id < 10
                    ? "ark_passive_hef/ark_passive_hef_"
                    : "ark_passive_01/ark_passive_01_") +
                  id +
                  ".png"
                }
              />
              {name}
            </span>
          ))}
    </>
  );
  const presets = (
    apply: (plan: Plan) => void,
    groups: ReturnType<typeof tracerPresetGroups>,
    currentPlan?: Plan,
  ) => (
    <section className="pinnacle-start" aria-label="전투 프리셋">
      <header>
        <strong>전투 프리셋</strong>
        <button
          type="button"
          onClick={() => {
            edit(p);
            choose(detected);
            setCode("");
          }}
        >
          조회 원본 복원
        </button>
      </header>
      <div className="tracer-preset-list">
        <small>
          {groups.recommended.length
            ? "현재 코어 추천"
            : "현재 코어와 일치하는 프리셋 없음"}
        </small>
        {([groups.recommended, groups.others] as const).map(
          (items, index) =>
            items.length > 0 && (
              <div
                key={index}
                className="preset-actions"
                role="group"
                aria-label={index ? "다른 프리셋" : "현재 코어 추천"}
              >
                {items.map((item) => (
                  <button
                    key={presetName(item)}
                    type="button"
                    title={
                      item.guide === 285
                        ? "애로우 슬램 · " +
                          (item === kietPlan ? "불굴의 사격" : "동시 탄착 사격")
                        : presetName(item)
                    }
                    aria-pressed={!index && item === currentPlan}
                    onClick={() => apply(item)}
                  >
                    {presetName(item)}
                  </button>
                ))}
              </div>
            ),
        )}
      </div>
      <details>
        <summary>스킬 코드 · 공략 보기</summary>
        <div className="tr-code">
          <input
            aria-label="스킬 코드"
            placeholder="공략의 스킬 코드 붙여넣기"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="button" disabled={!match} onClick={() => apply(match)}>
            코드 적용
          </button>
        </div>
        <small>
          {code && !match ? "등록되지 않은 코드입니다. " : ""}등록한 공략 5종만
          지원해요. 프리셋과 스타일 전환 시 시전 기록이 초기화됩니다.
        </small>
        <p>
          셀레 111은 애로우 슬램의 불굴의 사격과 동시 탄착 사격으로 구분해요.
        </p>
        {currentPlan && (
          <p>
            <a
              href={
                "https://www.inven.co.kr/board/lostark/6591/" +
                currentPlan.guide
              }
              target="_blank"
              rel="noreferrer"
            >
              {presetName(currentPlan)} 공략 ↗
            </a>{" "}
            기준 ·{" "}
            {currentPlan === kietPlan
              ? "궁니르 1회 반복. "
              : currentPlan.guide !== 772
                ? "세부 레벨과 트포는 전투정보실 사례로 보완했어요. "
                : ""}
            보석은 종류와 레벨을 유지하고 남는 보석은 다른 사용 스킬에 배치해요.
            미보유 각인은 유물 0단계로 시작해요. 초각성 트포와 펫은 유지해요.
          </p>
        )}
      </details>
    </section>
  );
  return style ? (
    <TracerBuild
      chat={chat}
      frame={frame}
      screen={screen}
      setScreen={setScreen}
      saved={saved}
      save={(x) => save([...saved, x])}
      load={load}
      restore={(x) => {
        selectStyle(x.style);
        edit(x.p);
        carryGrid(x.grid);
        setLoad(x);
        pick(x.loop?.plan);
        reset((v) => v + 1);
      }}
      switcher={switcher}
      presets={presets}
      carry={carry}
      carryGrid={carryGrid}
      key={version}
      profile={p}
      current={edited}
      edit={edit}
      plan={plan}
      style={style}
    />
  ) : (
    switcher
  );
}
function TracerBuild({
  chat,
  frame,
  screen,
  setScreen,
  switcher,
  presets,
  saved,
  save,
  restore,
  load,
  profile: original,
  current: p,
  edit,
  plan: chosenPlan,
  style,
  carry,
  carryGrid,
}: Layout & {
  chat: React.ComponentProps<typeof TracerConsult>["chat"];
  switcher: React.ReactNode;
  presets: (
    apply: (plan: Plan) => void,
    groups: ReturnType<typeof tracerPresetGroups>,
    currentPlan?: Plan,
  ) => React.ReactNode;
  saved: Snapshot[];
  save: (x: Snapshot) => void;
  restore: (x: Snapshot) => void;
  load?: Snapshot;
  carry?: Grid;
  carryGrid: (g: Grid) => void;
  profile: CharacterProfile;
  current: CharacterProfile;
  edit: (p: CharacterProfile) => void;
  plan?: Plan;
  style: TracerStyle;
}) {
  function update(next: CharacterProfile) {
    edit(next);
    change((rows) =>
      rows.map((row) => {
        const skill = tracerShot(next, row.name, row.at);
        if (
          row.level === skill.level &&
          row.tripods.join() === skill.tripods.join()
        )
          return row;
        return {
          ...row,
          ...(row.name === "퓨실레이드"
            ? { reference: skill.reference, variant: skill.variant }
            : {}),
          tripods: skill.tripods,
          level: skill.level,
          base: undefined,
          coefficient: undefined,
          constant: undefined,
        };
      }),
    );
  }

  const stats = useMemo(() => tracerStats(p, style), [p, style]);
  const initial = readGrid(p.arkGrid.cores, style);
  const grid = carry ?? initial.grid;
  // Suggestions follow live cores. Keep the active plan with its shots until explicit selection.
  const groups = tracerPresetGroups(p, style, grid);
  const [plan] = useState(
    () => chosenPlan ?? (!load ? detectRotation(p, style, grid) : undefined),
  );
  const matchingPlan =
    plan && groups.recommended.includes(plan) ? plan : undefined;
  const setGrid = (g: Grid) => {
    // Recompute only the automatic transformation block when its per-cast cost changes.
    if (plan?.guide === 772 && ordered && shots.length && g.달 !== grid.달) {
      const before = presetSequence(p, plan, grid, photons).filter(
        (s) => s.section === 1,
      );
      if (
        JSON.stringify(shots.filter((s) => s.section === 1)) ===
        JSON.stringify(before)
      ) {
        setDetail(-1);
        change([
          ...shots.filter((s) => s.section === 0),
          ...presetSequence(p, plan, g, photons).filter((s) => s.section === 1),
          ...shots.filter((s) => s.section !== 0 && s.section !== 1),
        ]);
      }
    }
    carryGrid(g);
  };
  const [policy, setPolicy] = useState<
    Interpretation & { estimateBoss?: boolean }
  >(load?.policy ?? defaultPolicy);
  const [photons, setPhotons] = useState(load?.loop?.photons ?? 120);
  const [anchor, setAnchor] = useState(
    load?.loop?.anchor ?? (plan ? defaultAnchor(style) : ""),
  );
  const [manualDuration, time] = useState(load?.duration ?? 60);
  const [shots, change] = useState<Shot[]>(
    () => load?.shots ?? (plan ? presetSequence(p, plan, grid, photons) : []),
  );
  const [cycleKind, setCycleKind] = useState<"loop" | "record" | "manual">(
    load?.shots.length
      ? load.shots[0].uses != null
        ? "record"
        : load.shots[0].section != null
          ? "loop"
          : "manual"
      : (load?.cycleKind ?? "loop"),
  );
  const counted = cycleKind === "record";
  const ordered = cycleKind === "loop";
  const [detail, setDetail] = useState(-1);
  const [section, setSection] = useState(0);
  const drag = useRef<number | null>(null);
  function moveShot(from: number, to: number) {
    if (
      from < 0 ||
      to < 0 ||
      from >= shots.length ||
      to >= shots.length ||
      from === to
    )
      return;
    const next = shots.slice();
    const slots = shots.map((s) => s.section);
    next.splice(to, 0, ...next.splice(from, 1));
    change(next.map((s, i) => ({ ...s, section: slots[i] })));
    setDetail(-1);
  }
  const [previous, setPrevious] = useState<{
    shots: Shot[];
    duration: number;
    policy: typeof policy;
    cycleKind: typeof cycleKind;
    anchor: string;
    photons: number;
  }>();
  const drafts = useRef<
    Partial<Record<typeof cycleKind, NonNullable<typeof previous>>>
  >({});
  function rememberCycle() {
    const draft = { shots, duration, policy, cycleKind, anchor, photons };
    drafts.current[cycleKind] = draft;
    setPrevious(draft);
  }
  function editRow(i: number) {
    setDetail(detail === i ? -1 : i);
    if (detail !== i)
      requestAnimationFrame(() =>
        document
          .querySelector(".tracer-shot")
          ?.scrollIntoView({ block: "nearest" }),
      );
  }
  function applyCycle(kind: "loop" | "record" | "manual") {
    rememberCycle();
    drafts.current = {};
    setCycleKind(kind);
    setDetail(-1);
    setSection(0);
    const preset = plan ?? kietPlan;
    change(
      kind === "loop" ? presetSequence(p, preset, grid, photons) : kietCycle(p),
    );
    setAnchor(kind === "loop" ? defaultAnchor(style) : "");
    if (kind === "record") time(181);
    setPolicy({
      ...policy,
      estimateBoss: true,
      gungnir: policy.gungnir || "product",
    });
  }
  const [attack, setAttack] = useState<number | undefined>(load?.attack);
  const catalogShots = useMemo(
    () => p.skills.map((skill) => ({ skill, shot: tracerShot(p, skill.name) })),
    [p],
  );
  const quasar = style === "퀘이사 프로토콜" ? stats.effects.quasar : null;
  const visible = catalogShots.filter(
    ({ skill, shot }) =>
      skill.level > 1 ||
      p.gems.some((g) => g.skill === skill.name) ||
      shot.tripods.length > 0 ||
      (quasar ? shot.bow === "퀘이사 보우" : skill.name === "궁니르"),
  );
  const names = [...new Set([...p.skills.map((x) => x.name), ...extra])];
  const make = (name: string, at: number) => {
    const shot = tracerShot(p, name, at);
    if (name === "퀘이사 시프트") shot.hit = false;
    return shot;
  };
  const patch = (i: number, v: Partial<Shot>) =>
    change((prev) => prev.map((s, j) => (j === i ? { ...s, ...v } : s)));
  function append(name: string) {
    setDetail(-1);
    if (ordered) {
      change(
        [...shots, orderedShot(p, name, section)].sort(
          (a, b) => (a.section ?? 0) - (b.section ?? 0),
        ),
      );
      return;
    }
    const index = shots.findIndex((s) => s.name === name);
    if (counted && index >= 0) {
      patch(index, { uses: (shots[index].uses ?? 0) + 1 });
      return;
    }
    change([
      ...shots,
      counted
        ? {
            ...orderedShot(p, name),
            section: undefined,
            uses: 1,
            focusBefore: 5,
          }
        : make(name, (shots.at(-1)?.at ?? -1) + 1),
    ]);
  }
  function switchMode(mode: typeof cycleKind) {
    if (mode === cycleKind) return;
    rememberCycle();
    setCycleKind(mode);
    setPresetId("");
    setDetail(-1);
    setSection(0);
    const draft = drafts.current[mode];
    if (draft) {
      change(draft.shots);
      time(draft.duration);
      setAnchor(draft.anchor);
      setPhotons(draft.photons);
      setPolicy(draft.policy);
      return;
    }
    setAnchor("");
    time(duration || 60);
    if (mode === "manual") {
      change([]);
      return;
    }
    if (mode === "record") {
      const rows: Shot[] = [];
      for (const shot of shots) {
        const existing = rows.find(
          (x) =>
            x.name === shot.name &&
            x.variant === shot.variant &&
            x.overdraw === shot.overdraw &&
            x.hit === shot.hit &&
            x.base === shot.base &&
            x.coefficient === shot.coefficient &&
            x.constant === shot.constant &&
            x.bonus === shot.bonus &&
            x.focusBefore === (shot.focusBefore ?? 5),
        );
        if (existing) existing.uses = (existing.uses ?? 0) + 1;
        else
          rows.push({
            ...shot,
            at: 0,
            section: undefined,
            uses: 1,
            focusBefore: shot.focusBefore ?? 5,
          });
      }
      change(rows);
    } else
      change(counted ? [] : shots.map((s) => ({ ...s, at: 0, section: 0 })));
    setPolicy({
      ...policy,
      estimateBoss: true,
      gungnir: policy.gungnir || "product",
    });
  }
  const runOptions = {
    style,
    grid,
    shots,
    anchor: ordered ? anchor : "",
    duration: manualDuration,
    policy,
    attack,
  };
  const { result, clock, seconds } = evaluateLoop(p, runOptions, stats);
  const duration = seconds ?? 0;
  const valid = !!result && duration > 0;
  const [active, setActive] = useState(
    () => load?.active ?? visible.map((x) => x.skill.id),
  );
  const skills = active.flatMap((id) => p.skills.filter((x) => x.id === id));
  const [selected, select] = useState(
    plan === kietPlan ? "궁니르" : (skills[0]?.name ?? ""),
  );
  const [ref, chooseRef] = useState("");
  const baseline = saved[Number(ref) - 1];
  const originalStyle = tracerStyle(original);
  const originalResult = useMemo(() => {
    if (!valid || !shots.length || !originalStyle || originalStyle !== style)
      return null;
    // A newly applied rotation cannot be used as the searched character's
    // reference if that character did not have its skills equipped.
    const originalGrid = readGrid(original.arkGrid.cores, style).grid;
    if (
      plan &&
      ordered &&
      (!detectRotation(original, style, originalGrid) ||
        rotationGaps(original, plan, originalGrid).length)
    )
      return null;
    const before = shots.map((s) => ({
      ...tracerShot(original, s.name, s.at),
      section: s.section,
      uses: s.uses,
      variant:
        s.name === "퓨실레이드" &&
        s.tripods.join() !== tracerShot(original, s.name).tripods.join()
          ? tracerShot(original, s.name).variant
          : s.variant,
      hit: s.hit,
      overdraw: s.overdraw,
      focusBefore: s.focusBefore,
    }));
    return evaluateLoop(original, {
      style,
      grid: originalGrid,
      shots: before,
      anchor: ordered ? anchor : "",
      duration,
      policy,
    }).result;
  }, [
    valid,
    shots,
    original,
    originalStyle,
    style,
    duration,
    policy,
    anchor,
    plan,
    ordered,
  ]);
  const originalDps = originalResult?.dps ?? null;
  const dps = shots.length ? (result?.dps ?? null) : null;
  const current = {
    loop: { plan, anchor, photons },
    p,
    style,
    grid,
    shots,
    duration,
    attack,
    policy,
    dps,
    active,
    cycleKind,
    rows: result?.rows,
  };
  const saveCurrent = () => save(current);
  const toolRef = useRef<HTMLDialogElement>(null);
  const [tool, setTool] = useState("");
  const candidates = useMemo(() => {
    if ((tool !== "특성 1P" && tool !== "보석 효율") || !dps) return [];
    return tracerUpgrades(original, p, runOptions, tool);
  }, [
    tool,
    dps,
    original,
    p,
    style,
    grid,
    shots,
    duration,
    policy,
    attack,
    anchor,
  ]);
  const [undo, setUndo] = useState<{
    prior: CharacterProfile;
    applied: CharacterProfile;
  }>();
  const comparisons = useMemo(
    () =>
      tool === "프리셋 비교"
        ? comparePlans(original, p, grid, policy, photons, attack)
        : [],
    [tool, original, p, grid, policy, photons, attack],
  );
  const optimum = useMemo(
    () =>
      tool === "자동 최적화" ? optimizeLoop(original, p, runOptions) : null,
    [
      tool,
      original,
      p,
      style,
      grid,
      shots,
      manualDuration,
      anchor,
      policy,
      attack,
      ordered,
    ],
  );
  function applyPreset(next: Plan) {
    const built = applyPlan(original, p, next, grid);
    const style = planStyle(next);
    const shots = presetSequence(built.profile, next, built.grid, photons);
    const anchor = defaultAnchor(style);
    const run = evaluateLoop(built.profile, {
      style,
      shots,
      anchor,
      duration: 0,
      policy,
      grid: built.grid,
      attack,
    });
    restore({
      p: built.profile,
      style,
      grid: built.grid,
      shots,
      cycleKind: "loop",
      loop: { plan: next, anchor, photons },
      attack,
      policy,
      duration: run.seconds ?? 0,
      dps: run.dps,
      active: built.profile.skills
        .filter(
          (s) =>
            s.level > 1 ||
            s.tripods.length ||
            s.gems.length ||
            shots.some((x) => x.name === s.name),
        )
        .map((s) => s.id),
    });
    trackTracerPreset(presetName(next));
  }
  function openAnalysis(title: string) {
    setTool(title);
    toolRef.current?.showModal();
  }

  const actions = (
    <>
      {screen === "전투 세팅" && (
        <button
          type="button"
          className="profile-save-setting-button"
          onClick={() => openAnalysis("프리셋 비교")}
        >
          프리셋 비교
        </button>
      )}
      {saved.length > 0 && (
        <select
          aria-label="저장 세팅 불러오기"
          value=""
          onChange={(e) => restore(saved[Number(e.target.value)])}
        >
          <option value="" disabled>
            세팅 불러오기
          </option>
          {saved.map((x, i) => (
            <option key={i} value={i}>
              {x.style} {i + 1}안
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        className="profile-save-setting-button"
        title="이 화면을 유지하는 동안 보관합니다"
        onClick={saveCurrent}
      >
        현재 세팅 저장
      </button>
    </>
  );
  const conditions = (
    <>
      <div className="meal-picker">
        <div className="meal-choice">
          <i aria-hidden="true" data-meal={stats.common.selectedBanquet} />{" "}
          <select
            aria-label="만찬 선택"
            value={stats.common.selectedBanquet}
            onChange={(e) =>
              update({
                ...p,
                partTwo: {
                  ...p.partTwo,
                  banquetPercent: Number(e.target.value),
                },
              })
            }
          >
            <option value="0">만찬 없음</option>
            <option value="4">기본 만찬</option>
            <option value="5">VIP 만찬</option>
          </select>
        </div>
        <select
          aria-label="요리 선택"
          value={stats.common.food}
          onChange={(e) =>
            update({
              ...p,
              partTwo: {
                ...p.partTwo,
                food: e.target.value as typeof stats.common.food,
                azenaMode: "auto",
              },
            })
          }
        >
          <option value="none">요리 없음</option>
          <option value="blessing">축복 · 공속 +3%</option>
          <option value="azena">아제나 · +6,000</option>
          <option value="wine">와인 · 이속 +3%</option>
          {Object.entries(attackFoods).map(([key, item]) => (
            <option key={key} value={key}>
              {item.effect} · {item.name}
            </option>
          ))}
        </select>
      </div>
      <details className="ratio-settings tracer-conditions">
        <summary>전투 조건</summary>
        {quasar && (
          <div className="tracer-fields">
            {quasar.learned ? (
              <p>
                포톤 최대 {quasar.max || "—"}개 · 기록한 소모량{" "}
                {result?.photonTotal ?? "—"}개<br />
                솔라 인퓨전 공이속 +{quasar.speed}% · 치명타 시 피해 +
                {quasar.critical}%
              </p>
            ) : (
              <p>
                퀘이사 프로토콜 습득 정보가 없습니다. 포톤 소모량은
                미확인입니다.
              </p>
            )}
            {quasar.chain > 0 && (
              <label>
                크로스 체인 · 추가 볼트 {quasar.bolts}발
                <select
                  value={policy.chain ?? ""}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      chain: e.target.value as Interpretation["chain"],
                    })
                  }
                >
                  <option value="">미확인 · 계산 보류</option>
                  <option value="total">전체 +{quasar.chain}%</option>
                  <option value="each">발당 +{quasar.chain}%</option>
                  <option value="miss">추가 볼트 미적중</option>
                </select>
              </label>
            )}
          </div>
        )}
        {style === "셀레스티얼 보우" && stats.effects.specDraw > 0 && (
          <div className="tracer-fields">
            <label>
              궁니르 특화 적용 (미확인 시 단타만 별도 곱)
              <select
                value={policy.gungnir ?? ""}
                onChange={(e) =>
                  setPolicy({
                    ...policy,
                    gungnir: e.target.value as Interpretation["gungnir"],
                  })
                }
              >
                <option value="">미확인</option>
                <option value="only">
                  궁니르만 +{stats.effects.specGungnir}%
                </option>
                <option value="product">
                  드로우 +{stats.effects.specDraw}% 별도 곱
                </option>
                <option value="sum">
                  드로우 +{stats.effects.specDraw}% 합산
                </option>
              </select>
            </label>
          </div>
        )}
        {grid.해?.name === "무명의 사수" &&
          grid.해.grade === "고대" &&
          grid.해.point >= 17 && (
            <details>
              <summary>미확정 코어 연산 · 선택한 조건으로만 계산</summary>
              <div className="tracer-fields">
                <label>
                  무명의 사수 고대 1% (적용 범위 가정)
                  <select
                    value={policy.shooter ?? ""}
                    onChange={(e) =>
                      setPolicy({
                        ...policy,
                        shooter: e.target.value as Interpretation["shooter"],
                      })
                    }
                  >
                    <option value="">미확인</option>
                    <option value="all">전체</option>
                    <option value="skill">퓨실레이드</option>
                  </select>
                </label>
              </div>
            </details>
          )}
      </details>
    </>
  );
  const chosen = skills.find((x) => x.name === selected) ?? skills[0];
  const sample = chosen ? tracerShot(p, chosen.name) : null;
  const [variant, setVariant] = useState<Record<string, number>>({});
  const variants = sample?.reference?.variants ?? [];
  if (sample && variants.length) {
    const index = variant[sample.name + "|" + variants.length];
    sample.variant = variants[index]
      ? index
      : (sample.variant ??
        Math.max(
          0,
          variants.findIndex((v) => v.draw === 3),
        ));
  }
  if (
    sample &&
    style === "셀레스티얼 보우" &&
    sample.name !== "궁니르" &&
    kietCycle(p).some((x) => x.name === sample.name)
  ) {
    sample.uses = 1;
    sample.focusBefore = 5;
  }
  const originalDamage = variants[sample?.variant ?? -1]?.damage;
  const showOriginal =
    originalDamage != null && sample?.referenceLevel === sample?.level;
  const [buffs, setBuffs] = useState({
    overdraw: true,
    focus: true,
    fate: true,
    synergy: true,
  });
  const gungnir = sample?.name === "궁니르" && style === "셀레스티얼 보우";
  const third = variants[sample?.variant ?? -1]?.draw === 3;
  const canFate =
    grid.해?.name === "신궁" &&
    grid.해.point >= 14 &&
    !stats.effects.gridRequires[style];
  if (sample && gungnir) {
    sample.overdraw = third && buffs.overdraw;
    sample.focusBefore = buffs.focus ? 5 : 0;
  }
  const one = sample
    ? calculateTracer(
        {
          ...stats,
          common: { ...stats.common, attack: attack ?? stats.common.attack },
        },
        style,
        grid,
        [sample],
        60,
        {
          ...policy,
          gungnir: gungnir ? policy.gungnir || "product" : policy.gungnir,
          estimateBoss: true,
        },
        gungnir ? buffs : undefined,
      ).rows[0]
    : null;
  const mainHits =
    style === "셀레스티얼 보우"
      ? kietCycle(p)
      : skills
          .filter((skill) =>
            p.gems.some((g) => g.skill === skill.name && g.slot === "피해"),
          )
          .map((skill) => tracerShot(p, skill.name));
  const gaps =
    !shots.length && groups.recommended[0]
      ? rotationGaps(p, groups.recommended[0], grid)
      : [];
  const report = (
    <>
      <div className="picked">
        <select
          aria-label="결과 스킬"
          value={chosen?.name ?? ""}
          onChange={(e) => select(e.target.value)}
        >
          {options(skills.map((s) => s.name))}
        </select>
        <b>{fmt(one?.damage ?? (showOriginal ? originalDamage : null))}</b>
      </div>
      <small>
        {one?.damage != null
          ? "보스 예상 피해 · 1회 시전 · 역산"
          : showOriginal
            ? "조회 툴팁 피해 · 보스 보정 전"
            : "보스 예상 피해 미확인"}
      </small>
      {sample && sample.reference && sample.reference.variants.length > 1 && (
        <select
          aria-label="타격 조건"
          value={sample.variant ?? ""}
          onChange={(e) =>
            setVariant({
              ...variant,
              [sample.name + "|" + variants.length]: Number(e.target.value),
            })
          }
        >
          <option disabled value="">
            조건 선택
          </option>
          {sample.reference.variants.map((v, i) => (
            <option key={i} value={i}>
              {v.label}
            </option>
          ))}
        </select>
      )}
      {originalDamage != null && (!showOriginal || one?.damage != null) && (
        <p>
          조회 툴팁 Lv.{sample?.referenceLevel} <b>{fmt(originalDamage)}</b>
        </p>
      )}
      {gungnir && (
        <div className="gungnir-preview">
          <small>단타 조건{buffs.focus ? " · 집중 5중첩 중 3소모" : ""}</small>
          {(["overdraw", "focus", "fate", "synergy"] as const).map((key) => {
            const enabled =
              key === "overdraw" ? third : key === "fate" ? canFate : true;
            return (
              <label key={key}>
                <input
                  type="checkbox"
                  disabled={!enabled}
                  checked={enabled && buffs[key]}
                  onChange={(e) =>
                    setBuffs({ ...buffs, [key]: e.target.checked })
                  }
                />
                {
                  {
                    overdraw: "오버 드로우",
                    focus: "집중 5중첩",
                    fate: "신궁 운명",
                    synergy: "치피 시너지",
                  }[key]
                }
              </label>
            );
          })}
          <small>
            특화 ·{" "}
            {policy.gungnir === "only"
              ? "궁니르만"
              : policy.gungnir === "sum"
                ? "합산"
                : "드로우 별도 곱 (가정)"}
          </small>
        </div>
      )}
      {!!one?.pending.length && (
        <small>보스 피해 계산에 필요 · {one.pending.join(" · ")}</small>
      )}
      {mainHits.length > 0 && (
        <div className="tr-main-hits">
          <small>
            {counted
              ? "횟수 기준 DPS · 등록 스킬만 합산"
              : "주력기 1회 예상 피해"}{" "}
            {quasar ? "· 단독 시전" : "· 1회 풀버프 가정"}
          </small>
          {mainHits.map((hit) => {
            const row = calculateTracer(
              {
                ...stats,
                common: {
                  ...stats.common,
                  attack: attack ?? stats.common.attack,
                },
              },
              style,
              grid,
              [hit],
              60,
              {
                ...policy,
                estimateBoss: true,
                gungnir: policy.gungnir || "product",
              },
            ).rows[0];
            return (
              <button
                key={hit.name}
                onClick={() => {
                  select(hit.name);
                  if (hit.name === "궁니르")
                    setBuffs({
                      overdraw: true,
                      focus: true,
                      fate: true,
                      synergy: true,
                    });
                  setVariant({
                    ...variant,
                    [hit.name + "|" + (hit.reference?.variants.length ?? 0)]:
                      hit.variant ?? 0,
                  });
                }}
                disabled={!skills.some((x) => x.name === hit.name)}
              >
                <span>{hit.name}</span>
                <b>
                  {row.damage == null
                    ? "미확인"
                    : (row.damage / 1e8).toFixed(2) + "억"}
                </b>
              </button>
            );
          })}
        </div>
      )}
      {!shots.length && (
        <small>
          {gaps.length > 0 && (
            <>추천 순서에 필요한 {gaps.join("·")} 스킬이 4레벨 미만이에요. </>
          )}
          프리셋 비교에서 세팅을 적용하거나 사이클 분석에서 스킬을 추가하세요.
        </small>
      )}
      {one?.cooldown != null && (
        <p>
          쿨타임 <b>{one.cooldown.toFixed(2)}초</b>
        </p>
      )}
    </>
  );
  const presetKey =
    "loafit.tracer.cycle.v1." + style + "." + cycleStorageSuffix(plan);
  type CyclePreset = {
    id: string;
    label: string;
    shots: Pick<
      Shot,
      | "name"
      | "section"
      | "uses"
      | "at"
      | "variant"
      | "overdraw"
      | "stage3"
      | "hit"
      | "focusBefore"
      | "solar"
      | "operation"
      | "direction"
      | "bow"
      | "bonus"
      | "awakening"
      | "mana"
    >[];
    cycleKind: typeof cycleKind;
    anchor: string;
    duration: number;
    photons: number;
  };
  const [cyclePresets, setCyclePresets] = useState<CyclePreset[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(presetKey) ?? "[]");
      return Array.isArray(stored)
        ? stored.filter(
            (x) =>
              typeof x?.id === "string" &&
              typeof x.label === "string" &&
              Array.isArray(x.shots),
          )
        : [];
    } catch {
      return [];
    }
  });
  const [presetId, setPresetId] = useState("");
  function storeCycles(next: CyclePreset[], id: string) {
    try {
      localStorage.setItem(presetKey, JSON.stringify(next));
      setCyclePresets(next);
      setPresetId(id);
    } catch {
      window.alert("브라우저 저장 공간을 확인하세요.");
    }
  }
  function saveCycle() {
    const label = window
      .prompt(
        "스킬 프리셋 이름을 입력하세요. 스킬 레벨과 피해 계수는 불러올 때 현재 세팅을 사용해요.",
      )
      ?.trim();
    if (!label || !shots.length) return;
    const id = crypto.randomUUID();
    const entries = shots.map(
      ({
        name,
        section,
        uses,
        at,
        variant,
        overdraw,
        stage3,
        hit,
        focusBefore,
        solar,
        operation,
        direction,
        bow,
        bonus,
        awakening,
        mana,
      }) => ({
        name,
        section,
        uses,
        at,
        variant,
        overdraw,
        stage3,
        hit,
        focusBefore,
        solar,
        operation,
        direction,
        bow,
        bonus,
        awakening,
        mana,
      }),
    );
    storeCycles(
      [
        ...cyclePresets,
        { id, label, shots: entries, cycleKind, anchor, duration, photons },
      ],
      id,
    );
  }
  function loadCycle(id: string) {
    const next = presetPlans.find((item) => id === "build:" + presetName(item));
    if (next) {
      applyPreset(next);
      return;
    }
    setPresetId(id === "loop" || id === "record" ? "" : id);
    if (!id) return;
    if (id === "loop" || id === "record") {
      applyCycle(id);
      return;
    }
    const saved = cyclePresets.find((x) => x.id === id);
    if (!saved) return;
    rememberCycle();
    drafts.current = {};
    setSection(0);
    setDetail(-1);
    change(saved.shots.map((s) => ({ ...make(s.name, s.at), ...s })));
    setAnchor(saved.anchor);
    time(saved.duration);
    setPhotons(saved.photons);
    setCycleKind(saved.cycleKind);
  }
  const mode = ordered ? "sequence" : counted ? "count" : null;
  const sections = sectionNames(plan, style);
  const damageReport = result
    ? tracerDamageReport(shots, result.rows)
    : { rows: [], missing: [] };
  const preferred = defaultAnchor(style);
  const autoAnchor =
    anchor ||
    (clock.choices.some((x) => x.cast.name === preferred)
      ? preferred
      : clock.choices[0]?.cast.name);
  const autoClock = anchor
    ? clock
    : loopClock(result?.rows ?? [], autoAnchor ?? "");
  const [showSettings, setShowSettings] = useState(false);
  function renderTiles(entries: number[]) {
    return entries.map((i, order) => {
      const shot = shots[i];
      const icon = p.skills.find((x) => x.name === shot.name)?.icon;
      const shift = shot.name === "퀘이사 시프트";
      return (
        <CycleTile
          key={i}
          id={"tracer-" + i}
          skillName={shot.name}
          icon={icon ?? null}
          stance={
            shot.bow === "롱 보우"
              ? "focus"
              : shot.bow === "크로스 보우"
                ? "flurry"
                : shot.bow === "퀘이사 보우"
                  ? "quasar"
                  : undefined
          }
          sequence={ordered}
          order={order}
          sectionLength={entries.length}
          useCount={shot.uses ?? 1}
          onMove={(direction) => moveShot(i, entries[order + direction])}
          onRemove={() => {
            change(shots.filter((_, j) => j !== i));
            setDetail(-1);
          }}
          onCount={(uses) => patch(i, { uses })}
          onDragStart={() => {
            drag.current = i;
          }}
          onDragEnd={() => {
            drag.current = null;
          }}
          onDrop={() => {
            const from = drag.current;
            if (from != null && entries.includes(from)) moveShot(from, i);
            drag.current = null;
          }}
        >
          <div className="cycle-skill-buffs">
            <button
              type="button"
              aria-label={shot.name + " 상세"}
              aria-pressed={detail === i}
              className={detail === i ? "active" : ""}
              onClick={() => editRow(i)}
            >
              <span>상세</span>
            </button>
            {!shift && (
              <button
                type="button"
                aria-label={shot.name + " 피해 적중"}
                aria-pressed={shot.hit !== false}
                className={shot.hit !== false ? "active" : ""}
                onClick={() => patch(i, { hit: shot.hit === false })}
              >
                <span>{shot.hit === false ? "빗남" : "적중"}</span>
              </button>
            )}
          </div>
        </CycleTile>
      );
    });
  }
  const analysisButtons = (
    <div className="tr-analysis-actions">
      <button type="button" onClick={() => openAnalysis("프리셋 비교")}>
        프리셋 비교
      </button>
      <button type="button" onClick={() => openAnalysis("자동 최적화")}>
        자동 최적화
      </button>
      {undo?.applied === p && (
        <button
          type="button"
          onClick={() => {
            update(undo.prior);
            setUndo(undefined);
          }}
        >
          최적화 전으로 복원
        </button>
      )}
    </div>
  );
  const body = (
    <>
      <div className="dps-tools" style={{ display: "contents" }}>
        <dialog ref={toolRef} onClose={() => setTool("")}>
          <header>
            <h2>{tool}</h2>
            <button onClick={() => toolRef.current?.close()}>닫기</button>
          </header>
          {tool === "프리셋 비교" ? (
            <div className="tr-ranking">
              <p>
                현재 장비·각인서·보석으로 계산한 한 주기 이론 DPS예요. 각
                프리셋의 기본 순서와 쿨타임을 사용해요.
              </p>
              <small>
                셀레는 이그니션 드로우 1회, 퀘이사는 스텔라 트레이스 1회와 포톤{" "}
                {photons}개 기준이에요. 퀘이사 초각성기는 제외해요.
              </small>
              {!!dps && !comparablePresetClock(runOptions) && (
                <small>
                  현재 입력과 프리셋의 시간 기준이 달라 증감은 생략했어요.
                </small>
              )}
              {comparisons.map((item) => (
                <article key={presetName(item.plan)}>
                  <div>
                    <strong>{presetName(item.plan)}</strong>
                    <small>
                      {item.seconds?.toFixed(2) ?? "—"}초 ·{" "}
                      {item.clock.limiter || "기준 미확인"}
                    </small>
                    {!!item.missing.length && (
                      <small>{item.missing.join(" · ")} 유물 0단계</small>
                    )}
                    {!!item.unused.length && (
                      <small>순서에 없는 보석 · {item.unused.join(", ")}</small>
                    )}
                    {!item.dps && (
                      <small>
                        {item.pending.join(" · ") || "피해 조건을 확인하세요"}
                      </small>
                    )}
                  </div>
                  <div>
                    <b>
                      {item.dps == null
                        ? "미확인"
                        : (item.dps / 1e8).toFixed(3) + "억"}
                    </b>
                    {comparablePresetClock(runOptions) &&
                      !!dps &&
                      !!item.dps && (
                        <small data-sign={Math.sign(item.dps - dps)}>
                          {item.dps > dps ? "+" : ""}
                          {((item.dps / dps - 1) * 100).toFixed(2)}%
                        </small>
                      )}
                  </div>
                  <button
                    type="button"
                    aria-label={presetName(item.plan) + " 적용"}
                    onClick={() => applyPreset(item.plan)}
                  >
                    적용
                  </button>
                </article>
              ))}
              <small>
                증감은 현재 편집 중인 DPS 대비예요. 게이지 수급과 모션은
                제외해요. 무명의 사수 1%와 크로스 체인은 전투 조건에서 조절할 수
                있어요.
              </small>
            </div>
          ) : tool === "자동 최적화" ? (
            <div className="tr-ranking">
              <p>
                장비와 스킬 순서를 유지하고 신속·기량 배분, 보유 각인 슬롯 순열,
                같은 종류의 보석 레벨 교환을 차례로 비교해요.
              </p>
              {optimum ? (
                <>
                  <strong>
                    현재 {(optimum.before / 1e8).toFixed(3)}억 →{" "}
                    {(optimum.dps / 1e8).toFixed(3)}억
                  </strong>
                  <p>
                    {optimum.tested}개 후보 · 한 주기 {duration.toFixed(2)}초 →{" "}
                    {optimum.seconds.toFixed(2)}초
                  </p>
                  {anchor && optimum.seconds < duration && (
                    <p>
                      현재 주기 {duration.toFixed(2)}초를 유지하면 변경 후{" "}
                      {(
                        (optimum.dps * optimum.seconds) /
                        duration /
                        1e8
                      ).toFixed(3)}
                      억 (
                      {optimum.dps * optimum.seconds >=
                      optimum.before * duration
                        ? "+"
                        : ""}
                      {(
                        ((optimum.dps * optimum.seconds) /
                          (optimum.before * duration) -
                          1) *
                        100
                      ).toFixed(2)}
                      %). 현재 DPS를 넘으려면 한 주기를{" "}
                      {(
                        (optimum.dps * optimum.seconds) /
                        optimum.before
                      ).toFixed(2)}
                      초보다 짧게 돌려야 해요.
                    </p>
                  )}
                  {optimum.changes.length ? (
                    <>
                      <ul>
                        {optimum.changes.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => {
                          setUndo({ prior: p, applied: optimum.profile });
                          update(optimum.profile);
                          toolRef.current?.close();
                        }}
                      >
                        변경안 적용 (+
                        {((optimum.dps / optimum.before - 1) * 100).toFixed(2)}
                        %)
                      </button>
                    </>
                  ) : (
                    <p>비교한 조합에서 더 높은 DPS가 나오지 않았어요.</p>
                  )}
                  <p>
                    {anchor
                      ? "쿨타임 기준 이론값이에요. 공속·모션과 실제 게이지 수급에 따라 실전 결과는 달라질 수 있어요."
                      : "직접 설정한 시간을 고정해 비교했어요."}{" "}
                    비교한 후보 중 가장 높은 결과예요.
                  </p>
                </>
              ) : (
                <button onClick={() => setTool("프리셋 비교")}>
                  먼저 프리셋 선택하기
                </button>
              )}
            </div>
          ) : !dps ? (
            <p>사이클 분석에서 시전 기록과 피해 조건을 입력해 주세요.</p>
          ) : !candidates.length ? (
            <p>비교할 수 있는 변경안이 없어요.</p>
          ) : (
            candidates.map((item) => (
              <div className="dps-option" key={item.label}>
                <span>{item.label}</span>
                <strong>{((item.score / dps - 1) * 100).toFixed(2)}%</strong>
                <button
                  onClick={() => {
                    update(item.profile);
                    toolRef.current?.close();
                  }}
                >
                  적용
                </button>
              </div>
            ))
          )}
        </dialog>
      </div>
      <ResultRail
        tracerResult={report}
        dpsTitle={counted ? "등록 스킬 DPS" : anchor ? "이론 DPS" : undefined}
        motionSkills={skills}
        motionGems={[]}
        common={stats.common}
        dps={dps}
        baseline={ref === "original" ? originalDps : baseline?.dps}
        originalDps={originalDps}
        originalLabel="조회 원본"
        referenceLabel="저장 세팅"
        referenceId={ref}
        choices={saved.map((_, i) => ({
          id: String(i + 1),
          name: i + 1 + "안",
        }))}
        ready={true}
        chooseReference={chooseRef}
        saveCurrent={saveCurrent}
        loadReference={() =>
          ref === "original"
            ? restore({
                p: original,
                style: originalStyle ?? style,
                grid: readGrid(original.arkGrid.cores, originalStyle ?? style)
                  .grid,
                shots: [],
                duration,
                policy,
                dps: null,
                active: original.skills
                  .filter(
                    (s) => s.level > 1 || s.tripods.length || s.gems.length,
                  )
                  .map((s) => s.id),
              })
            : baseline && restore(baseline)
        }
        skills={{}}
        selected={selected}
        select={select}
        move={stats.common.moveSpeed}
        speed={stats.common.attackSpeed}
      >
        {presets(applyPreset, groups, matchingPlan)}
        {plan && ordered && (
          <small>
            {matchingPlan ? presetName(plan) : "기존 순서 유지"} ·{" "}
            {duration ? duration.toFixed(2) + "초" : "시간 확인"} ·{" "}
            {anchor ? "쿨타임 기준" : "직접 지정"}
            {quasar ? " · 포톤 " + photons + " 가정" : ""}
          </small>
        )}
        {analysisButtons}
      </ResultRail>
      {screen === "전투 세팅" ? (
        <BattleEditor
          openTool={(t) => {
            setTool(t);
            toolRef.current?.showModal();
          }}
          profile={p}
          change={update}
          common={stats.common}
          skills={skills}
          gems={p.gems}
          setGems={(gems) => update({ ...p, gems })}
          selected={selected}
          select={select}
          style={null}
          switchStyle={() => {}}
          add={(id) => setActive([...active, id])}
          remove={(s) => {
            setActive(active.filter((id) => id !== s.id));
            update({
              ...editSkill(p, s.name, 1),
              gems: p.gems.filter((g) => g.skill !== s.name),
            });
            change(shots.filter((x) => x.name !== s.name));
          }}
          updateSkill={(id, patch) => {
            const skill = p.skills.find((x) => x.id === id);
            if (!skill) return;
            const choices: Record<number, number> = {};
            const raw = p.raw.skills?.find((x) => x.Name === skill.name);
            patch.tripods?.forEach((t, i) => {
              choices[i] =
                raw?.Tripods?.find((x) => x.Tier === i && x.Name === t.name)
                  ?.Slot ?? 0;
            });
            update(
              editSkill(p, skill.name, patch.level ?? skill.level, choices),
            );
          }}
          tracer={{
            switcher,
            original,
            append: (name) => {
              append(name);
              setScreen("사이클 분석");
            },
            grid: (
              <GridEditor
                profile={p}
                change={update}
                tracer={{ style, grid, update: setGrid, initial: initial.grid }}
              />
            ),
          }}
        />
      ) : screen === "장비·성장" ? (
        <GrowthEditor profile={p} change={update} common={stats.common} />
      ) : screen === "세팅 비교" ? (
        <SettingComparison
          current={comparison(current, stats.common, result?.rows)}
          original={comparison(
            {
              ...current,
              p: original,
              style: originalStyle ?? style,
              grid: readGrid(original.arkGrid.cores, originalStyle ?? style)
                .grid,
              dps: originalDps,
              attack: undefined,
              active: original.skills
                .filter((s) => s.level > 1 || s.tripods.length || s.gems.length)
                .map((s) => s.id),
            },
            undefined,
            originalResult?.rows,
          )}
          reference={
            baseline
              ? comparison(baseline, undefined, baseline.rows)
              : ref === "original"
                ? comparison(
                    {
                      ...current,
                      p: original,
                      style: originalStyle ?? style,
                      grid: readGrid(
                        original.arkGrid.cores,
                        originalStyle ?? style,
                      ).grid,
                      dps: originalDps,
                      attack: undefined,
                      active: original.skills
                        .filter(
                          (s) =>
                            s.level > 1 || s.tripods.length || s.gems.length,
                        )
                        .map((s) => s.id),
                    },
                    undefined,
                    originalResult?.rows,
                  )
                : null
          }
          choices={saved.map((x, i) => ({
            id: String(i + 1),
            name: i + 1 + "안",
            savedAt: "",
            itemLevel: "",
            attackPower: "",
            cycle: x.shots.map((s) => s.name),
            snapshot: comparison(x, undefined, x.rows),
          }))}
          selectedId={ref}
          select={chooseRef}
          ready={true}
          save={saveCurrent}
          openCycle={() => setScreen("사이클 분석")}
        >
          <small>이 화면에서 저장한 세팅만 비교해요.</small>
        </SettingComparison>
      ) : screen === "AI 상담" ? (
        <div className="comparison">
          <TracerConsult
            chat={chat}
            original={original}
            profile={p}
            options={runOptions}
            photons={photons}
            open={openAnalysis}
          />
        </div>
      ) : (
        <>
          <CycleSummary
            dps={dps}
            seconds={duration}
            damage={result?.total ?? null}
          />
          <section
            id="cycle-editor"
            tabIndex={-1}
            className="cycle-builder cycle-panel"
          >
            {mode ? (
              <CycleHeading mode={mode} />
            ) : (
              <div className="section-heading">
                <h2>시전 시각 직접 입력</h2>
              </div>
            )}
            <div className="cycle-add">
              <div className="cycle-selection-controls">
                <select
                  aria-label="스킬 프리셋 선택"
                  value={presetId}
                  onChange={(e) => loadCycle(e.target.value)}
                >
                  <option value="">
                    {groups.recommended.length
                      ? "프리셋 불러오기"
                      : "프리셋 불러오기 · 일치 없음"}
                  </option>
                  {[groups.recommended, groups.others].map(
                    (items, index) =>
                      items.length > 0 && (
                        <optgroup
                          key={index}
                          label={
                            index
                              ? "다른 프리셋 · 코어 포함 전체 적용"
                              : "현재 코어 추천 · 전투 세팅 적용"
                          }
                        >
                          {items.map((item) => (
                            <option
                              key={presetName(item)}
                              value={"build:" + presetName(item)}
                            >
                              {presetName(item)}
                            </option>
                          ))}
                        </optgroup>
                      ),
                  )}
                  {(plan || !quasar) && (
                    <optgroup label="사이클만 변경">
                      {plan && (
                        <option value="loop">
                          {presetName(plan)} · 순서 복원
                        </option>
                      )}
                      {!quasar && (
                        <option value="record">
                          셀레 111 전투 기록 · 181초
                        </option>
                      )}
                    </optgroup>
                  )}
                  {!!cyclePresets.length && (
                    <optgroup label="내 스킬 프리셋">
                      {cyclePresets.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <div className="cycle-preset-actions">
                  <button
                    type="button"
                    onClick={saveCycle}
                    disabled={!shots.length}
                  >
                    스킬 프리셋 저장
                  </button>
                  <button
                    type="button"
                    disabled={!cyclePresets.some((x) => x.id === presetId)}
                    onClick={() => {
                      if (window.confirm("선택한 스킬 프리셋을 삭제할까요?"))
                        storeCycles(
                          cyclePresets.filter((x) => x.id !== presetId),
                          "",
                        );
                    }}
                  >
                    프리셋 삭제
                  </button>
                </div>
                <div className="cycle-section-skill-row">
                  <select
                    aria-label="사이클 구간"
                    value={section}
                    disabled={!ordered}
                    onChange={(e) => setSection(+e.target.value)}
                  >
                    {ordered ? (
                      sections.map((name, k) => (
                        <option key={name} value={k}>
                          {name}
                        </option>
                      ))
                    ) : (
                      <option value={0}>
                        {counted ? "전체 스킬" : "시전 기록"}
                      </option>
                    )}
                  </select>
                  <select
                    aria-label="사이클 스킬 추가"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) append(e.target.value);
                    }}
                  >
                    <option value="">스킬 선택</option>
                    <optgroup label="장착 스킬">
                      {options(skills.map((x) => x.name))}
                    </optgroup>
                    <optgroup label="다른 스킬">
                      {options(
                        names.filter(
                          (name) => !skills.some((x) => x.name === name),
                        ),
                      )}
                    </optgroup>
                  </select>
                </div>
              </div>
              <div className="cycle-duration-controls">
                <label className="cycle-duration-option">
                  <input
                    type="checkbox"
                    checked={ordered && !!anchor}
                    disabled={!ordered || !autoAnchor}
                    onChange={() => {
                      if (autoAnchor) setAnchor(autoAnchor);
                    }}
                  />
                  <span>예상 사이클 시간</span>
                  <strong>
                    {ordered && autoClock.seconds
                      ? autoClock.seconds.toFixed(2) + "초"
                      : "—"}
                  </strong>
                </label>
                <label className="cycle-duration-option">
                  <input
                    type="checkbox"
                    checked={!ordered || !anchor}
                    disabled={!ordered}
                    onChange={() => {
                      if (anchor) {
                        time(duration || manualDuration);
                        setAnchor("");
                      }
                    }}
                  />
                  <span>선택 사이클 시간</span>
                  <input
                    aria-label="선택 사이클 시간(초)"
                    type="number"
                    min="0"
                    step="any"
                    disabled={ordered && !!anchor}
                    value={ordered && anchor ? "" : manualDuration || ""}
                    onChange={(e) => time(Math.max(0, +e.target.value))}
                  />
                  <em>초</em>
                </label>
                <CycleModeControls
                  mode={mode}
                  empty={!shots.length}
                  onMode={(m) =>
                    switchMode(m === "sequence" ? "loop" : "record")
                  }
                  onClear={() => {
                    rememberCycle();
                    setPresetId("");
                    change([]);
                    setDetail(-1);
                  }}
                />
              </div>
            </div>
            <div className="cycle-precision tr-cycle-controls">
              {ordered && (
                <label>
                  주기 기준
                  <select
                    aria-label="주기 기준"
                    value={anchor}
                    onChange={(e) => {
                      time(duration || manualDuration);
                      setAnchor(e.target.value);
                    }}
                  >
                    <option value="">시간 직접 지정</option>
                    {anchor && clock.base == null && (
                      <option value={anchor}>기준 다시 선택</option>
                    )}
                    {clock.choices.map((r) => (
                      <option key={r.cast.name} value={r.cast.name}>
                        {r.cast.name} 1회
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {ordered && quasar && plan && (
                <label>
                  변신 포톤 가정
                  <select
                    aria-label="변신 포톤 가정"
                    value={photons}
                    onChange={(e) => {
                      rememberCycle();
                      const value = Number(e.target.value);
                      setPhotons(value);
                      setDetail(-1);
                      const burst = presetSequence(p, plan, grid, value).filter(
                        (s) => s.section === 1,
                      );
                      change([
                        ...shots.filter((s) => s.section === 0),
                        ...burst,
                        ...shots.filter(
                          (s) => s.section !== 0 && s.section !== 1,
                        ),
                      ]);
                    }}
                  >
                    {[80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180].map(
                      (n) => (
                        <option key={n} value={n}>
                          {n}개
                        </option>
                      ),
                    )}
                  </select>
                </label>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={!mode}
                  onChange={() => switchMode(mode ? "manual" : "loop")}
                />
                시각 직접 입력
              </label>
              {previous && (
                <button
                  onClick={() => {
                    setSection(0);
                    setPresetId("");
                    drafts.current = {};
                    change(previous.shots);
                    time(previous.duration);
                    setAnchor(previous.anchor);
                    setPhotons(previous.photons);
                    setCycleKind(previous.cycleKind);
                    setPolicy(previous.policy);
                    setDetail(-1);
                    setPrevious(undefined);
                  }}
                >
                  적용 전 복원
                </button>
              )}
            </div>
            <p className="cycle-note">
              {ordered
                ? anchor
                  ? clock.base == null
                    ? "한 주기에 한 번 쓰는 쿨타임 스킬을 선택하세요."
                    : "기준 쿨 " +
                      clock.base.toFixed(2) +
                      "초" +
                      (anchor !== clock.limiter
                        ? " · " + clock.limiter + " 재사용 대기 반영"
                        : "") +
                      " · 시전 모션과 버프 만료를 제외한 최소 시간이에요."
                  : "직접 입력한 한 바퀴 시간으로 계산해요."
                : counted
                  ? "스킬별 횟수 합산 · " +
                    (quasar
                      ? "변신 및 자원 연계 미반영"
                      : "기본 집중 5중첩 · 신궁 운명 · 치피 시너지 가정")
                  : "아래에서 스킬별 시전 시각을 입력하세요."}
              {ordered &&
                quasar &&
                " 포톤을 변경하면 변신 구간만 다시 구성해요. 실제 수급량은 계산하지 않아요."}
            </p>
            {ordered ? (
              <div className="cycle-section-panels" data-cycle-section-panels>
                <div className="cycle-key">
                  <span data-stance="flurry">크로스 보우</span>
                  <span data-stance="focus">롱 보우</span>
                  {quasar && <span data-stance="quasar">퀘이사 보우</span>}
                  <span>상세에서 시전 조건을 변경할 수 있어요.</span>
                </div>
                {sections.map((label, index) => {
                  const entries = shots.flatMap((s, i) =>
                    s.section === index ? [i] : [],
                  );
                  return (
                    <CycleGroup
                      key={label}
                      section={"tracer-" + index}
                      label={label}
                      count={entries.length}
                      required
                    >
                      {renderTiles(entries)}
                    </CycleGroup>
                  );
                })}
              </div>
            ) : counted && shots.length ? (
              <div className="cycle-list count-mode">
                {renderTiles(shots.map((_, i) => i))}
              </div>
            ) : (
              !shots.length && (
                <p className="empty-copy">
                  전투 사이클에 사용할 스킬을 추가하세요.
                </p>
              )
            )}
            {shots.length > 0 &&
              (!valid || damageReport.missing.length > 0) && (
                <p role="alert" className="cycle-note">
                  {damageReport.missing.length
                    ? "상세에서 피해 조건을 확인하세요 · " +
                      damageReport.missing.join(", ")
                    : mode
                      ? "사이클 시간이나 주기 기준을 확인하세요."
                      : "시전 시각은 0초부터 전투 종료 전까지 순서대로 입력하세요."}
                </p>
              )}
          </section>
          <CycleReport
            rows={damageReport.rows}
            skills={p.skills}
            columns={{
              labels: ["적중", "약점 공략", "운명 발동"],
              note: "적중과 약점 공략은 스킬 사용 기준이며 운명은 발동 횟수예요.",
              empty: damageReport.missing.length
                ? "피해 조건 확인 필요 · " + damageReport.missing.join(", ")
                : undefined,
            }}
          >
            {!counted && !!result?.rows.length && (
              <details className="cast-list">
                <summary>
                  시전 순서와 버프<span>{shots.length}회</span>
                </summary>
                {result.rows.map((r, i) => (
                  <div className="cast-line" key={i}>
                    <time>
                      {ordered ? i + 1 + "번" : shots[i].at.toFixed(2) + "초"}
                    </time>
                    <strong>{r.cast.name}</strong>
                    <div>
                      {r.fate && <span>운명 발동</span>}
                      {r.changes.incomingCrit > 1 && <span>약점 공략</span>}
                      {quasar ? (
                        <span>
                          {r.photons != null
                            ? "포톤 " + r.photons + "개 소모"
                            : "스텔라 " + r.charge}
                        </span>
                      ) : (
                        <span>집중 {r.focus}</span>
                      )}
                      {r.wait > 0 && <em>쿨 부족 {r.wait.toFixed(2)}초</em>}
                    </div>
                    <b>
                      {r.damage == null
                        ? "조건 확인"
                        : (r.damage / 1e8).toFixed(2) + "억"}
                    </b>
                  </div>
                ))}
              </details>
            )}
          </CycleReport>
          <details
            className="tracer-cycle"
            open={showSettings || detail !== -1 || !mode}
            onToggle={(e) => {
              if (!e.currentTarget.open) {
                setDetail(-1);
                setShowSettings(false);
              } else if (detail === -1 && mode) setShowSettings(true);
            }}
          >
            <summary>
              {!mode
                ? "스킬별 시전 기록"
                : detail >= 0
                  ? shots[detail]?.name + " · 시전 조건"
                  : "계산 조건 및 상세 설정"}
            </summary>
            <article>
              <header>
                <h2>
                  {cycleKind === "manual" ? "스킬별 시전 기록" : "계산 조건"}
                </h2>
                {shots.length > 0 && (
                  <span>
                    툴팁 피해 합계{" "}
                    <strong>{fmt(result?.referenceTotal ?? null)}</strong>
                  </span>
                )}
              </header>
              <label>
                <input
                  type="checkbox"
                  checked={!!policy.estimateBoss}
                  onChange={(e) =>
                    setPolicy({ ...policy, estimateBoss: e.target.checked })
                  }
                />
                역산 계수로 보스 DPS 추정
              </label>
              <p>
                조회 툴팁에서 검증한 계수를 최종 공격력에 적용합니다. 보스 실측
                전이며 직접 입력한 기준 피해 또는 배율·상수가 우선해요. 계수가
                없는 조건은 직접 입력하세요.
              </p>
              <div className="tracer-fields">
                <label>
                  공격력 직접 지정
                  <input
                    type="number"
                    min="1"
                    value={attack ?? ""}
                    placeholder={String(stats.common.attack ?? "")}
                    onChange={(e) => setAttack(num(e.target.value))}
                  />
                </label>
              </div>
              {shots.map((s, i) => {
                if (cycleKind !== "manual" && detail !== i) return null;
                const row = result?.rows[i];
                const c = row?.changes;
                const variants = s.reference?.variants ?? [];
                const selected = variants[s.variant ?? -1];
                return (
                  <section
                    className="tracer-shot"
                    key={i}
                    data-ui-width-group={
                      variants.length ? "tracer-shot" : undefined
                    }
                  >
                    <header>
                      <b>
                        {i + 1}. {s.name}
                      </b>
                      <strong>
                        {row?.pending.length
                          ? "확인 필요"
                          : fmt(row?.damage ?? null)}
                      </strong>
                      <button
                        type="button"
                        onClick={() => {
                          setDetail(-1);
                          change(shots.filter((_, j) => i !== j));
                        }}
                      >
                        삭제
                      </button>
                    </header>
                    {variants.length > 0 && (
                      <div
                        className="tracer-fields tracer-reference"
                        data-ui-width-row=""
                      >
                        {variants.length > 1 && (
                          <label>
                            조회 원문 조건
                            <select
                              value={s.variant ?? ""}
                              onChange={(e) => {
                                const variant = num(e.target.value);
                                patch(i, {
                                  variant,
                                  overdraw:
                                    variants[variant ?? -1]?.draw === 3 &&
                                    s.overdraw,
                                });
                              }}
                            >
                              <option value="">조건 선택</option>
                              {variants.map((v, k) => (
                                <option key={v.label} value={k}>
                                  {v.label}
                                  {s.level === s.referenceLevel
                                    ? " · " + fmt(v.damage)
                                    : ""}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <div>
                          <small>
                            조회 툴팁 Lv.{s.referenceLevel}{" "}
                            {s.level === s.referenceLevel &&
                              selected &&
                              selected.hits.length > 1 &&
                              " · " +
                                selected.hits.map((n) => fmt(n)).join(" + ")}
                          </small>
                          <strong>{fmt(row?.referenceDamage ?? null)}</strong>
                          {selected && s.hit !== false && row && (
                            <small>
                              {row.fit
                                ? "역산 툴팁 " +
                                  fmt(row.tooltipEstimate) +
                                  " · 배율 " +
                                  row.fit[0].toFixed(5) +
                                  " · 상수 " +
                                  fmt(row.fit[1])
                                : "해당 조건은 표본 부족"}
                            </small>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="tracer-fields" data-ui-width-row="">
                      {!ordered && (
                        <label>
                          {counted ? "사용 횟수" : "시전 시각 (초)"}
                          <input
                            type="number"
                            step={counted ? 1 : 0.1}
                            min={0}
                            value={s.uses ?? s.at}
                            onChange={(e) =>
                              patch(
                                i,
                                counted
                                  ? {
                                      uses: Math.max(
                                        0,
                                        Math.floor(+e.target.value),
                                      ),
                                    }
                                  : { at: +e.target.value },
                              )
                            }
                          />
                        </label>
                      )}
                      <label>
                        기준 피해
                        <input
                          type="number"
                          min="1"
                          value={s.base ?? ""}
                          onChange={(e) =>
                            patch(i, { base: num(e.target.value) })
                          }
                        />
                      </label>
                      <label>
                        활 분류
                        <select
                          value={s.bow}
                          onChange={(e) =>
                            patch(i, { bow: e.target.value as CastBow })
                          }
                        >
                          {options([
                            "롱 보우",
                            "크로스 보우",
                            "퀘이사 보우",
                            "기타",
                          ])}
                        </select>
                      </label>
                      <label>
                        조작
                        <select
                          value={s.operation}
                          onChange={(e) =>
                            patch(i, {
                              operation: e.target.value as Shot["operation"],
                            })
                          }
                        >
                          {options(["일반", "드로우", "홀딩", "캐스팅"])}
                        </select>
                      </label>
                      <label>
                        방향 판정
                        <select
                          value={s.direction}
                          onChange={(e) =>
                            patch(i, {
                              direction: e.target.value as Shot["direction"],
                            })
                          }
                        >
                          {options(["미확인", "비방향", "방향"])}
                        </select>
                      </label>
                    </div>
                    <div className="tracer-actions">
                      {(
                        [
                          ["hit", "피해 적중"],
                          ["overdraw", "오버 드로우"],
                          ["stage3", "드로우 3단계"],
                          ["mana", "마나 사용"],
                          ["awakening", "각성기"],
                        ] as const
                      ).map(([k, label]) =>
                        (k === "overdraw" && s.name !== "궁니르") ||
                        (k === "stage3" &&
                          (s.name !== "궁니르" ||
                            variants.length > 0)) ? null : (
                          <label key={k}>
                            <input
                              type="checkbox"
                              checked={s[k] ?? k === "hit"}
                              onChange={(e) =>
                                patch(
                                  i,
                                  k === "overdraw" && e.target.checked
                                    ? {
                                        overdraw: true,
                                        variant: variants.length
                                          ? variants.findIndex(
                                              (v) => v.draw === 3,
                                            )
                                          : undefined,
                                      }
                                    : { [k]: e.target.checked },
                                )
                              }
                            />
                            {label}
                          </label>
                        ),
                      )}
                      {quasar && s.bow === "퀘이사 보우" && (
                        <label>
                          솔라 인퓨전
                          <select
                            value={s.solar == null ? "" : String(s.solar)}
                            onChange={(e) =>
                              patch(i, {
                                solar:
                                  e.target.value === ""
                                    ? undefined
                                    : e.target.value === "true",
                              })
                            }
                          >
                            <option value="">자동</option>
                            <option value="true">소모</option>
                            <option value="false">미소모</option>
                          </select>
                        </label>
                      )}
                    </div>
                    <details>
                      <summary>
                        피해 계수와 트포 · {s.tripods.join(" / ") || "미선택"}
                      </summary>
                      <div className="tracer-fields">
                        {(
                          [
                            ["coefficient", "공격력 배율"],
                            ["constant", "상수"],
                            ["bonus", "미반영 추가 피해 (%)"],
                            ["cooldown", "기본 쿨 (초)"],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key}>
                            {label}
                            <input
                              type="number"
                              disabled={
                                s.base != null &&
                                (key === "coefficient" || key === "constant")
                              }
                              value={s[key] ?? ""}
                              onChange={(e) =>
                                patch(i, { [key]: num(e.target.value) })
                              }
                            />
                          </label>
                        ))}
                        {style === "셀레스티얼 보우" && (
                          <label>
                            시전 직전 집중
                            <select
                              value={s.focusBefore ?? ""}
                              onChange={(e) =>
                                patch(i, { focusBefore: num(e.target.value) })
                              }
                            >
                              <option value="">이전 시전에서 계승</option>
                              {[0, 1, 2, 3, 4, 5].map((n) => (
                                <option key={n} value={n}>
                                  {n}중첩
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    </details>
                    {row && c && (
                      <p>
                        {row.fate ? "운명 발동 · " : ""}
                        {row.pending.length
                          ? "확인 필요 · " + row.pending.join(", ") + " · "
                          : ""}
                        코어 {row.multiplier.toFixed(4)}배 · 치적{" "}
                        {(row.crit * 100).toFixed(2)}% ·{" "}
                        {style === "셀레스티얼 보우"
                          ? "시전 후 집중 " + row.focus
                          : "스텔라 " + row.charge}
                        중첩
                        {" · 직업 " +
                          row.passive.toFixed(4) +
                          "배 · 트포 " +
                          row.tripod.toFixed(4) +
                          "배"}
                        {s.operation !== row.cast.operation &&
                          " · 일반 조작 전환"}
                        {c.reset && " · " + c.reset + " 초기화"}
                        {row.photons != null
                          ? " · 포톤 " + row.photons + "개 소모"
                          : c.arrows > 0 &&
                            " · 포톤 추가 소모 " + c.arrows + "개"}
                        {row.chain && " · 크로스 체인 소모"}
                        {row.infusion && " · 솔라 인퓨전 소모"}
                        {row.cooldown != null &&
                          " · 쿨 " + row.cooldown.toFixed(2) + "초"}
                        {row.wait > 0 &&
                          " · 쿨 부족 " + row.wait.toFixed(2) + "초"}
                        {c.incomingCrit > 1 && " · 약점 공략"}
                        {c.attackSpeed > 0 && " · 공속 +" + c.attackSpeed + "%"}
                        {c.quasarReduction > 0 &&
                          " · 퀘이사 쿨 −" + c.quasarReduction + "초"}
                        {c.focus > 0 && " · 집중 +" + c.focus}
                        {c.silverFlat > 0 && " · 실버 +" + c.silverFlat}
                        {c.silver !== 1 &&
                          " · 실버 수급 ×" + c.silver.toFixed(3)}
                        {c.mana !== 1 && " · 마나 소모 ×" + c.mana.toFixed(2)}
                        {c.solarEnergy !== 1 &&
                          " · 솔라 수급 ×" + c.solarEnergy}
                        {row.castSpeed > 0 &&
                          " · 시전속도 +" + row.castSpeed + "%"}
                      </p>
                    )}
                  </section>
                );
              })}
              <details>
                <summary>적용 범위와 확인할 항목</summary>
                <p>
                  스택 스킬은 최대 충전 상태에서 시작하고 순차 충전으로
                  계산해요. 두 번째 충전 시점은 실측 전입니다. 포톤 소모량은
                  여러 번 변신한 기록도 합산해요.
                </p>
                <p>
                  시전 단위로 운명과 중첩을 계산합니다. 자원 부족과 시전 간격은
                  자동 보정하지 않습니다. 공격력 직접 지정은 계수 방식에만
                  적용됩니다. 공격력 외 수치는 현재 조회본 기준입니다.
                </p>
                {stats.common.warnings
                  .filter(
                    (x) =>
                      !/습득 패시브 정보 없음|집중 피해|절정|절제|듀얼 게이지/.test(
                        x,
                      ),
                  )
                  .map((w) => (
                    <p key={w}>{w}</p>
                  ))}
              </details>
            </article>
          </details>
        </>
      )}
    </>
  );
  return frame(
    p,
    {
      attack: stats.common.soloAttack,
      attackMultiplier: stats.common.supportAttackMultiplier ?? 1,
      select: (support) => update({ ...p, support: support ?? undefined }),
    },
    actions,
    conditions,
    body,
  );
}
type CastBow = Shot["bow"];
