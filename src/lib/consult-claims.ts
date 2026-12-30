import { consultTableAt } from "./consult-table.ts";
import type { Consultation, Metrics } from "./glavier-consult.ts";

function displayed(req: Consultation, picks: string[]) {
  return [
    req.current,
    ...req.options.filter(
      (o, i) => i < (req.simulated ?? 0) || picks.includes(o.id),
    ),
  ];
}

const oneHundredMillion = 1e8;
const eok = (v: number) => (v / oneHundredMillion).toFixed(3) + "억";
export const formatConsultGain = (n: number) =>
  (n > 0 ? "+" : "") + n.toFixed(n !== 0 && Math.abs(n) < 0.005 ? 3 : 2) + "%";

// The model cites an ID and field. Only values on a visible card may be resolved.
// Do not expose raw model syntax to the UI, including after a failed resolution.
export function renderMetrics(text: string, req: Consultation, ids: string[]) {
  const [current, ...rows] = displayed(req, ids);
  const values = new Map<string, Metrics>([["current", current]]);
  for (const row of rows) if ("id" in row) values.set(String(row.id), row);
  const result = text.replace(/\{\{([^{}\n]+)\}\}/g, (token, key: string) => {
    const gap = key.match(/^(current|c\d+)-(current|c\d+)\.gap$/);
    if (gap) {
      const a = values.get(gap[1]),
        b = values.get(gap[2]);
      return a && b ? eok(Math.abs(a.dps - b.dps)) : token;
    }
    const match = key.match(
      /^(current|c\d+)\.(dps|gain|attackSpeed|moveSpeed|crit|seconds)$/,
    );
    if (!match) return token;
    const row = values.get(match[1]);
    if (!row) return token;
    switch (match[2]) {
      case "dps":
        return eok(row.dps);
      case "gain":
        return formatConsultGain((row.dps / current.dps - 1) * 100);
      case "seconds":
        return row.seconds.toFixed(2) + "초";
      case "attackSpeed":
        return row.attackSpeed + "%";
      case "moveSpeed":
        return row.moveSpeed + "%";
      case "crit":
        return row.crit + "%";
      default:
        return token;
    }
  });
  return /\{\{|\}\}|\d(?:억억|%%|초초)|[+−-][+−-]\d/.test(result)
    ? null
    : result;
}

const near = (raw: string, n: number) =>
  Math.abs(n - Number(raw.replace("−", "-"))) <=
  0.5 * 10 ** -(raw.split(".")[1]?.length ?? 0) + 1e-8;
const isDifference = (before: string, after: string) =>
  /(?:차이|격차|증감|증가량|감소량|상승폭|하락폭|대비|보다|손해|이득)(?:는|가|이|은|로)?\s*[:：]?\s*(?:약\s*)?[+−-]?\s*$/.test(
    before,
  ) ||
  /^\s*(?:의\s*)?(?:만큼\s*)?(?:차이|격차|증감|증가|감소|상승|하락|떨어|더\s*(?:높|낮|강|약)|높아|낮아|높습니다|낮습니다|높고|낮고|손해|이득)/.test(
    after,
  );
const currentLabel =
  /(?:현재|지금|기존)(?:\s*(?:세팅|셋팅|캐릭터|조건|수치|기준|레이드|예상|의|은|는|에서|으로|상|실제|[:：·]))*\s*$/;
const configuredLabel =
  /(?:설정값|현재\s*(?:설정|세팅)|레이드 가정 전|가정 적용 전|버프 적용 전)(?:의|은|는|에서|[:：])?\s*$/;
const rateLabel =
  /(공이속|공속\s*[·/]\s*이속|공격\s*속도|이동\s*속도|공속|이속|치적|치명타 적중률)\s*(?:은|는|이|가)?\s*[:：]?\s*(?:약\s*)?(\d+(?:\.\d+)?)\s*%(?![pP])/g;
type Speed = { attackSpeed: number; moveSpeed: number; crit?: number };
function matchesRate(row: Speed, label: string, raw: string) {
  if (label === "공이속" || /공속\s*[·/]\s*이속/.test(label))
    return near(raw, row.attackSpeed) && near(raw, row.moveSpeed);
  if (label.startsWith("치")) return row.crit != null && near(raw, row.crit);
  return near(raw, label.startsWith("공") ? row.attackSpeed : row.moveSpeed);
}

// A target, reference clip and actual character do not share a measurement basis.
// Keep this local to a single claim; a reference cannot exempt the rest of the line.
function referenceSpeed(
  label: string,
  raw: string,
  before: string,
  after: string,
  standards: Set<number>,
) {
  if (label.startsWith("치")) return false;
  const n = Number(raw);
  if (currentLabel.test(before)) return false;
  if (
    n === 140 &&
    /^(?:[을를]\s*)?(?:목표|기준|상한|세팅|셋팅|조건|맞추|채우|확보하려|달성하려)|^에(?:는)?\s*(?:조금\s*)?(?:필요|부족|미달|못 미|도달하|도달할|맞추)|^[을를]\s*(?:맞|넘|채|확보|달성|기준)|^까지\s*(?:올리|필요|맞추|채우)/.test(
      after,
    )
  )
    return true;
  if (n === 140 && /(?:목표|상한|목표치)(?:는|인|으로)?\s*$/.test(before))
    return true;
  if (!standards.has(n) || !/^(?:공속|공격\s*속도)$/.test(label)) return false;
  return (
    /(?:실측|참고|측정|영상|가이드|자료)(?:\s*(?:당시|의|상|에서|기준|조건|표본|[:：]))*\s*$/.test(
      before,
    ) ||
    /^(?:기준|에서|측정|실측|표본|영상|가정|조건)|^[·,/]\s*[^.。!?\n%]{1,36}(?:기준|측정|실측|표본|영상|가정|조건)/.test(
      after,
    )
  );
}

// An engraving's stack bonus is a change in percentage points. Require
// explicit bonus wording and a known relic stage, never exempt a total.
function adrenalineBonus(
  req: Consultation,
  ids: string[],
  before: string,
  after: string,
  raw: string,
) {
  if (
    !/^(?:의\s*)?(?:보너스|추가|증가|상승|증가분)/.test(after) ||
    !/(?:아드(?:레날린)?|(?:최대|6)\s*중첩)/.test(before) ||
    /(?:최종|총|전체|현재|실제|적용 후)\s*$/.test(before)
  )
    return false;
  const levels = [
    ...req.setup.filter((s) => s.startsWith("각인 ")),
    ...req.options
      .filter((o, i) => ids.includes(o.id) || i < (req.simulated ?? 0))
      .map((o) => o.change),
  ].flatMap((s) =>
    [
      ...s.matchAll(/아드레날린\s*(?:·\s*)?유물\s*([0-4])(?:단계|\s*슬롯)/g),
    ].map((m) => Number(m[1])),
  );
  // The relic tiers grant 14 / 15.5 / 17 / 18.5 / 20 points at full stacks.
  return levels.some((level) => Number(raw) === 14 + 1.5 * level);
}

// A vertical comparison must describe a single computed setup per column.
// The prose checks below cannot associate a label and values across pipes.
function matchesTables(answer: string, rows: Metrics[]) {
  if (!answer.includes("|")) return true;
  const lines = answer.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes("|")) continue;
    const table = consultTableAt(lines, i);
    if (!table) continue;
    i = table.end - 1;
    if (!/^(항목|구분|지표)$/.test(table.headers[0])) continue;
    for (let j = 1; j < table.headers.length; j++) {
      const candidates = /^현재(?: 세팅)?$/.test(table.headers[j]) ? rows.slice(0,1) : rows;
      const matches = candidates.some(row => table.rows.every(cells => {
        const label = cells[0], value = cells[j].match(/^(\d+(?:\.\d+)?)\s*(%|억|초)$/);
        if (!value) return true;
        if (label === "DPS" && value[2] === "억") return near(value[1], row.dps / oneHundredMillion);
        if (/^(사이클 시간|계산기 전체 구간)$/.test(label) && value[2] === "초")
          return near(value[1], row.seconds);
        if (/^(공이속|공속|이속|공격\s*속도|이동\s*속도|치적|치명타 적중률)$/.test(label) && value[2] === "%")
          return matchesRate(row, label, value[1]);
        return true;
      }));
      if (!matches) return false;
    }
  }
  return true;
}

export function matchesCards(
  text: string,
  req: Consultation,
  ids: string[],
  standards: Set<number>,
) {
  const answer = text.replaceAll("**", "");
  const rows = displayed(req, ids);
  if (!matchesTables(answer, rows)) return false;
  const gain = (r: Metrics) => (r.dps / req.current.dps - 1) * 100;
  const gaps = new Set<number>();
  for (const a of rows)
    for (const b of rows) if (a !== b) gaps.add(Math.abs(a.dps - b.dps));
  if (/\d[\d,.]*[,.]\s*[?？…]|[?？]\s*[,.\d]\d|(?:\d,){2,}\d/.test(answer))
    return false;
  const skills = new Map<string, number>();
  for (const line of req.setup) {
    const row = line.match(/^([가-힣]+) DPS (\d+) · 사용 /);
    if (row) skills.set(row[1], Number(row[2]));
  }
  const impacts = [...req.setup, ...(req.context?.candidates ?? [])].flatMap(
    (s) => {
      const id = s.match(/^(?:계산 도구 결과 )?(c\d+) .*스킬 DPS 증감/)?.[1];
      if (!id || !rows.some((o) => "id" in o && o.id === id)) return [];
      return [...s.matchAll(/([가-힣]+)\s+([+−-][\d,]+)/g)].map((m) => ({
        skill: m[1],
        delta: Number(m[2].replace("−", "-").replaceAll(",", "")),
      }));
    },
  );
  // A named skill's DPS and an option's signed skill delta are not total DPS.
  function skillMatches(before: string, raw: string, scale: number) {
    const label = before.match(
      /([가-힣]+)\s+(?:(DPS)(?:는|가|은)?\s*)?(?:[:：]\s*)?(?:약\s*)?([+−-])?$/i,
    );
    if (!label) return false;
    const [, name, metric, sign] = label;
    if (sign)
      return impacts.some(
        (x) => x.skill === name && near(sign + raw, x.delta / scale),
      );
    const total = skills.get(name);
    return !!metric && total != null && near(raw, total / scale);
  }
  // A DPS and percentage together must be from a single option. A difference
  // is only checked against a pair when the surrounding words identify a gap.
  for (const m of answer.matchAll(
    /(\d+(?:\.\d+)?)\s*억(?!\s*골드)(?:\s*\(\s*([+−-]?\d+(?:\.\d+)?)\s*%\s*\))?/g,
  )) {
    const before = answer.slice(Math.max(0, m.index - 60), m.index);
    const after = answer.slice(m.index + m[0].length);
    const current = currentLabel.test(
      before.replace(/DPS(?:는|가)?\s*[:：]?\s*(?:약\s*)?$/i, ""),
    );
    if (!m[2] && skillMatches(before, m[1], oneHundredMillion)) continue;
    const candidates = current ? [req.current] : rows;
    if (
      !current &&
      !m[2] &&
      isDifference(before, after) &&
      [...gaps].some((g) => near(m[1], g / oneHundredMillion))
    )
      continue;
    if (
      !candidates.some(
        (row) =>
          near(m[1], row.dps / oneHundredMillion) &&
          (!m[2] || near(m[2], gain(row))),
      )
    )
      return false;
  }
  for (const m of answer.matchAll(
    /(?:DPS(?:가|는|도|를)?|현재\s*대비|상승률|증감률)\s*[:：]?\s*(?:약\s*)?([+−-]?\d+(?:\.\d+)?)\s*%\s*(상승|증가|감소|하락|올라|내려)?/gi,
  )) {
    const n = m[1].replace("−", "-");
    const signed =
      /감소|하락|내려/.test(m[2] ?? "") && !n.startsWith("-")
        ? "-" + n.replace("+", "")
        : n;
    if (!rows.some((row) => near(signed, gain(row)))) return false;
  }
  for (const match of answer.matchAll(
    /(?<![\d,])(?:\d{1,3}(?:,\d{3}){2,}|\d{8,})(?![\d,])/g,
  )) {
    const raw = match[0];
    const before = answer.slice(Math.max(0, match.index - 60), match.index);
    if (skillMatches(before, raw.replaceAll(",", ""), 1)) continue;
    const n = Number(raw.replaceAll(",", ""));
    const current = currentLabel.test(
      before.replace(/DPS(?:는|가)?\s*[:：]?\s*$/i, ""),
    );
    if (
      current
        ? req.current.dps !== n
        : !rows.some((row) => row.dps === n) &&
          !(
            gaps.has(n) &&
            isDifference(before, answer.slice(match.index + raw.length))
          )
    )
      return false;
  }
  for (const m of answer.matchAll(rateLabel)) {
    const before = answer.slice(Math.max(0, m.index - 70), m.index);
    const after = answer.slice(m.index + m[0].length).trimStart();
    const paired = before.match(
      /(\d+(?:\.\d+)?)\s*억(?:\s*\([+−-]?[\d.]+%\))?\s*[,·/]\s*$/,
    );
    if (
      !paired &&
      m[1].startsWith("치") &&
      adrenalineBonus(
        req,
        ids,
        before.split(/[.!?\n]/).at(-1) ?? "",
        after,
        m[2],
      )
    )
      continue;
    if (!paired && referenceSpeed(m[1], m[2], before, after, standards))
      continue;
    const configured = req.context?.configured;
    const candidates: Speed[] = paired
      ? rows.filter((row) => near(paired[1], row.dps / oneHundredMillion))
      : configured && configuredLabel.test(before) && !m[1].startsWith("치")
        ? [configured]
        : currentLabel.test(before)
          ? [req.current]
          : rows;
    if (!candidates.some((row) => matchesRate(row, m[1], m[2]))) return false;
    const next = after.match(
      /^(?:→|->|에서)\s*(?:약\s*)?(\d+(?:\.\d+)?)\s*%(?![pP])/,
    );
    if (next && !rows.some((row) => matchesRate(row, m[1], next[1])))
      return false;
  }
  return true;
}
