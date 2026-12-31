import type { CharacterProfile } from "../character/character-mapper.ts";
import { catalog, slots } from "./tracer-grid.ts";
import {
  comparePlans,
  comparablePresetClock,
  evaluateLoop,
  optimizeLoop,
  presetName,
  rotationGaps,
  tracerPresetGroups,
  tracerDamageReport,
  tracerUpgrades,
  type RunOptions,
} from "./tracer-loop.ts";
import type { TracerRequest } from "../../lib/tracer-consult.ts";

export type AnalysisRow = {
  label: string;
  dps: number | null;
  seconds: number | null;
  note: string;
  differentClock?: boolean;
};
export const dpsLabel = (v: number | null) =>
  v == null ? "계산 보류" : (v / 1e8).toFixed(3) + "억";

export function tracerAdvice(
  original: CharacterProfile,
  p: CharacterProfile,
  options: RunOptions,
  photons: number,
  question: string,
  history: string[],
) {
  const { grid, style, shots, anchor, policy, attack } = options;
  const current = evaluateLoop(p, options);
  const rows = current.result?.rows ?? [];
  const report = tracerDamageReport(shots, rows);
  const core = slots
    .map(
      (k) => catalog[style][k].findIndex((n) => n === grid[k]?.name) + 1 || "-",
    )
    .join("");
  const currentStyle = style === "셀레스티얼 보우" ? "셀레" : "퀘이사";
  const counted = shots.some((s) => s.uses != null);
  const ordered = shots.length > 0 && shots.every((s) => s.section != null);
  const q = question.replace(/\s/g, "");
  const gems = /보석|겁화|작열|가속|멸화|홍염|피해(?:량)?\d/.test(q);
  const statNames = [...new Set(q.match(/신속|기량|치명|특화/g) ?? [])];
  const targetSkills = p.gems.flatMap((g) =>
    g.skill && q.includes(g.skill.replace(/\s/g, "")) ? [g.skill] : [],
  );
  const targetType = /가속|작열|홍염/.test(q)
    ? "가속"
    : /피해|겁화|멸화/.test(q)
      ? "피해"
      : null;
  const points = /특성|치명|특화|신속|기량|1[피pP]|1포인트/.test(q);
  const comparison =
    !shots.length ||
    /프리셋|세팅점검|불굴|동시탄착|코어별|전환|갈아|111.*333|333.*111/.test(
      q,
    ) ||
    (((!gems && !points) || /셀레|퀘이사|111|222|333/.test(q)) &&
      /비교|바꾸|바꿔|바뀌|바꿀|뭐가|추천|더세|대신|vs/i.test(q));
  const optimize = /최적|세팅점검|각인|슬롯|스펙|재배치|교환/.test(q);
  const active = p.skills.filter((s) =>
    shots.length ? shots.some((x) => x.name === s.name) : s.level > 1,
  );
  const setup = [
    "코어 해·달·별 " +
      slots
        .map((k) =>
          grid[k]
            ? k +
              " " +
              grid[k]!.name +
              " " +
              grid[k]!.grade +
              grid[k]!.point +
              "P"
            : "없음",
        )
        .join(" / "),
    "현재 " +
      (!shots.length
        ? "사이클 미등록"
        : counted
          ? "횟수 합산"
          : ordered
            ? "순서 반복"
            : "시각 입력") +
      " · " +
      (anchor ? anchor + " 쿨 기준" : "시간 직접 지정") +
      (currentStyle === "퀘이사" && ordered
        ? " · 설정 포톤 " +
          photons +
          " / 계산 소모 " +
          (current.result?.photonTotal ?? "미확인")
        : "") +
      " · 서포터 " +
      (p.support ? "연결" : "없음") +
      (attack != null ? " · 직접 공격력 " + attack : "") +
      " · 보스 계수 역산 " +
      (policy.estimateBoss ? "켬" : "끔"),
    "특성 " +
      (p.arkPassive.stats ?? [])
        .map((x) => x.name + (x.level ?? "?") + "P")
        .join(" ") +
      " · 각인(단계/슬롯) " +
      p.engravingDetails
        .map(
          (x) =>
            x.name +
            (x.apiLevel ?? x.level ?? "?") +
            "/+" +
            (x.enhanceLevel ?? 0),
        )
        .join(", "),
    "보석 " +
      p.gems
        .filter((x) => x.skill)
        .map((x) => x.skill + " " + x.slot + x.level + "레벨")
        .join(", "),
    "스킬 " +
      active
        .map(
          (s) =>
            s.name +
            " " +
            s.level +
            "레벨 " +
            s.tripods.map((t) => t.name).join("/"),
        )
        .join(", "),
    (counted ? "횟수 " : "순서 ") +
      shots
        .map(
          (x) =>
            x.name +
            (x.uses != null ? "×" + x.uses : "") +
            (x.hit === false && x.name !== "퀘이사 시프트" ? "(빗나감)" : "") +
            (x.overdraw ? "(오버)" : ""),
        )
        .join(counted ? ", " : "→"),
    "운명 발동 " +
      (counted
        ? "횟수 모드로 시점 미계산"
        : rows
            .flatMap((r, i) => (r.fate ? [i + 1 + "번째 " + r.cast.name] : []))
            .join(", ") || "등록 순서에 없음") +
      " · 쿨 초기화 " +
      ([
        ...new Set(
          rows.flatMap((r) =>
            r.changes.reset ? [r.cast.name + "→" + r.changes.reset] : [],
          ),
        ),
      ].join(", ") || "없음"),
  ];
  if (ordered)
    setup.push(
      "순서 기준은 버프 만료·시전 모션·실제 게이지 수급을 제외한 이론값이다.",
    );
  const pending = [...new Set(rows.flatMap((r) => r.pending))];
  if (pending.length) setup.push("피해 계산 보류 사유 " + pending.join(", "));
  if (current.clock.limiter)
    setup[1] += " · 주기 제한 스킬 " + current.clock.limiter;
  let currentNote = "";
  if (!shots.length) {
    const plan = tracerPresetGroups(p, style, grid).recommended[0];
    const missing = plan ? rotationGaps(p, plan, grid) : [];
    currentNote = missing.length
      ? "추천 순서에 필요한 스킬 중 4레벨 미만 · " + missing.join(", ")
      : "프리셋을 적용하거나 사이클에 스킬을 등록하세요.";
    setup.push(
      "현재 스킬은 조회 또는 편집 상태다. 프리셋을 적용하거나 직접 순서를 등록해야 DPS를 계산한다." +
        (missing.length
          ? " 추천 순서의 4레벨 미만 스킬은 " + missing.join(", ")
          : ""),
    );
  }
  if (
    ordered &&
    currentStyle === "셀레" &&
    core === "111" &&
    rows.some((r) => r.fate)
  )
    setup.push(
      "조우와 달리 반복 구간은 직전 주기에서 유지된 운명과 집중을 반영한다.",
    );
  if (
    ordered &&
    currentStyle === "퀘이사" &&
    core === "333" &&
    rows.some((r) => r.fate)
  )
    setup.push(
      "변신 중 기본 공격과 퀘이사 스킬로 오로라 중첩을 쌓고 스텔라 트레이스로 소모한다. 최대 23중첩이며 매번 최대로 가정하지 않는다.",
    );
  if (rows.some((r) => r.estimated))
    setup.push("피해에 툴팁 역산·환산 계수가 포함된다. 실측과 구분한다.");
  if (current.result?.total && report.rows.length)
    setup.push(
      "현재 피해 비중 " +
        report.rows
          .sort((a, b) => b.totalDamage - a.totalDamage)
          .slice(0, 6)
          .map(
            (x) =>
              x.skillName +
              " " +
              x.count +
              "회 " +
              ((x.totalDamage / current.result!.total!) * 100).toFixed(1) +
              "%",
          )
          .join(", "),
    );
  if (!current.dps && shots.length)
    setup.push(
      "현재 DPS 미산출 · " +
        (report.missing.join(", ") || "시간·기준기·스킬 등록 확인"),
    );
  const table: AnalysisRow[] = [
    {
      label: "현재 " + currentStyle + " " + core,
      dps: current.dps,
      seconds: shots.length ? current.seconds : null,
      note: currentNote,
    },
  ];
  if (comparison) {
    const differentClock = !comparablePresetClock(options);
    if (differentClock && shots.length)
      setup.push(
        "현재 입력과 프리셋은 시간 기준이 달라 직접 비교 불가. 증감과 우열을 제시하지 않는다.",
      );
    for (const r of comparePlans(original, p, grid, policy, photons, attack)) {
      if (
        /불굴|동시탄착/.test(q) &&
        !/전체|333|222|퀘이사/.test(q) &&
        !presetName(r.plan).startsWith("셀레 111")
      )
        continue;
      table.push({
        label: presetName(r.plan),
        dps: r.dps,
        seconds: r.seconds,
        differentClock,
        note: [
          r.missing.length ? "유물 0단계 " + r.missing.join(", ") : "",
          r.unused.length ? "순서에 없는 보석 " + r.unused.join(", ") : "",
          !r.dps ? "조건 확인" : "",
        ]
          .filter(Boolean)
          .join(" / "),
      });
    }
    setup.push(
      "퀘이사 프리셋 포톤 " +
        photons +
        "개 가정. 셀레는 이그니션 드로우, 퀘이사는 스텔라 트레이스 각 1회 기준. 유물 0단계 표시는 보유 미확인이라 보수적으로 계산한 경우다. 전투 프리셋은 코어·스킬·특성·각인·보석 배치와 기본 순서를 함께 변경한 이론 비교다. 현재의 직접 지정 시간·횟수와 동일 조건이 아닐 수 있다.",
    );
  }
  const samePeriod = (dps: number, seconds: number | null) =>
    options.anchor && current.seconds && seconds && seconds < current.seconds
      ? "기존 주기 유지 시 " + dpsLabel((dps * seconds) / current.seconds)
      : "";
  if (current.dps) {
    for (const tool of ["보석 효율", "특성 1P"] as const) {
      if (tool === "보석 효율" ? !gems : !points) continue;
      let choices = tracerUpgrades(original, p, options, tool);
      if (tool === "특성 1P" && statNames.length === 2) {
        const [a, b] = statNames;
        const reverse = new RegExp(
          a +
            "(?:에|을|를|으로|로)?(?:\\d+[pP]?)?(?:주|올|찍|늘)|" +
            b +
            "(?:을|를|에서)?(?:\\d+[pP]?)?(?:빼|줄|내)",
        ).test(q);
        const target = reverse ? b + " → " + a : a + " → " + b;
        choices = choices.filter((c) => c.label === target);
        if (!choices.length)
          currentNote =
            target +
            " 1P 이동값 미산출 · 포인트 범위 또는 특화 등 계수 확인 필요";
      }
      if (tool === "보석 효율" && (targetSkills.length || targetType)) {
        choices = choices.filter(
          (c) =>
            (!targetSkills.length ||
              targetSkills.some((s) => c.label.startsWith(s + " "))) &&
            (!targetType || c.label.includes(" " + targetType + " ")),
        );
        if (!choices.length)
          currentNote =
            "지정한 보석의 다음 레벨을 계산할 수 없어요. 장착 상태와 레벨을 확인하세요.";
      }
      const limit = comparison || (gems && points) ? 1 : 3;
      for (const c of choices.slice(0, limit))
        table.push({
          label:
            (tool === "보석 효율" ? "보석 강화 · " : "특성 1P · ") + c.label,
          dps: c.score,
          seconds: c.seconds,
          note: samePeriod(c.score, c.seconds),
        });
      if (!choices.length) {
        table[0].note = currentNote || tool + " 비교 가능 후보 없음";
        setup.push(table[0].note);
      }
    }
  }
  if (optimize && current.dps) {
    const result = optimizeLoop(original, p, options);
    if (result?.changes.length)
      table.push({
        label: "보유 세팅 조정",
        dps: result.dps,
        seconds: result.seconds,
        note: [...result.changes, samePeriod(result.dps, result.seconds)]
          .filter(Boolean)
          .join(" / "),
      });
    else setup.push("보유 세팅 순차 탐색에서 추가 상승안 없음");
    setup.push(
      "보유 세팅 조정은 신속·기량, 보유 각인 슬롯과 동일 종류 보석 레벨 교환의 순차 탐색. 다른 변경과 합산 불가.",
    );
  }
  setup.push(
    ...table.map(
      (r, i) =>
        (r.label.startsWith("보석 강화")
          ? r.label.replace(/(\d+) → (\d+)$/, "$1레벨 → $2레벨")
          : r.label) +
        " · " +
        dpsLabel(r.dps) +
        (i && !r.differentClock && r.dps && current.dps
          ? " (현재 대비 " + ((r.dps / current.dps - 1) * 100).toFixed(2) + "%)"
          : "") +
        (r.seconds ? " / " + r.seconds.toFixed(2) + "초" : "") +
        (r.note ? " / " + r.note : ""),
    ),
  );
  const request: TracerRequest = {
    style: currentStyle,
    core,
    question,
    history,
    setup: setup.map((s) => (s.length > 550 ? s.slice(0, 544) + "…생략" : s)),
  };
  return { request, table };
}
