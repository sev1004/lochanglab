export type ConsultTable = { headers: string[]; rows: string[][]; end: number };

function cells(line: string) {
  return line.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim());
}

// Only turn complete, rectangular tables into markup. Leave unsupported text intact.
function markdown(lines: string[], start: number): ConsultTable | undefined {
  if (!lines[start].includes("|") || !lines[start+1]?.includes("|")) return;
  const headers = cells(lines[start]);
  const separator = cells(lines[start+1]);
  if (headers.length < 2 || headers.length > 6 || headers.some(h => !h) ||
      separator.length !== headers.length || !separator.every(s => /^:?-{2,}:?$/.test(s))) return;
  const rows: string[][] = [];
  let end = start+2;
  while (lines[end]?.includes("|")) {
    const row = cells(lines[end]);
    if (row.length !== headers.length) return;
    rows.push(row);
    end++;
  }
  if (rows.length) return { headers, rows, end };
}

// Older answers are stored as text. Only reflow exact pairs with matching
// labels and units; never infer a missing stat or recalculate an old result.
const plain = (s: string) => s.trim().replace(/^[-*•]\s+/, "").replace(/\*\*/g, "");
function setting(line: string, label: RegExp) {
  const text = plain(line);
  if (!label.test(text)) return;
  const parts = text.replace(label, "").split(/\s*[,/·]\s*/);
  const fields: string[][] = [];
  for (const part of parts) {
    const match = part.match(/^(신속|기량|특화|치명|공이속|공속|이속|치적|DPS)\s*(\d+(?:\.\d+)?)(P|%|억)$/);
    if (!match || fields.some(([name])=>name===match[1])) return;
    fields.push(match.slice(1));
  }
  if (fields.length >= 2) return fields;
}

export function consultTableAt(lines: string[], start: number): ConsultTable | undefined {
  const table = markdown(lines, start);
  if (table) return table;
  const from = setting(lines[start], /^현재(?: 세팅)?\s*[:：]\s*/);
  const to = from && setting(lines[start+1] ?? "", /^변경(?: 후| 세팅)?\s*[:：]\s*/);
  if (from && to && from.length === to.length &&
      from.every(([name,,unit],i) => name === to[i][0] && unit === to[i][2])) {
    const rows = from.map(([name,v,unit],i)=>[name, v+unit, to[i][1]+unit]);
    const cycle = plain(lines[start+2] ?? "").match(/^(계산기 전체 구간|사이클 시간)\s*[:：]\s*(\d+(?:\.\d+)?초)\s*→\s*(\d+(?:\.\d+)?초)$/);
    if (cycle) rows.push(cycle.slice(1));
    return {headers:["항목","현재","변경 후"],rows,end:start+(cycle?3:2)};
  }
  const rows: string[][] = [];
  let end = start;
  while (end < lines.length) {
    const pair = plain(lines[end]).match(/^현재\s*(\d+(?:\.\d+)?)\s*CPM(?:이라면|이면|일 때)?\s*→\s*(\d+(?:\.\d+)?)\s*CPM$/i);
    if (!pair) break;
    rows.push([pair[1]+" CPM",pair[2]+" CPM"]);
    end++;
  }
  if (rows.length >= 2) return {headers:["현재 CPM","첫 추월 CPM"],rows,end};
}

type Delta = { text: string; tone: "gain" | "loss" | "same" | "needed" | "neutral" };
type DpsSource = { current: number; options: number[] };

// Keep parsing and validation of the original answer separate from presentation.
const clean = (s: string) => s.replace(/\*\*|\s/g, "");

// These cells already contain the calculator's signed change. Leave any CPM
// target after the slash uncolored and never recompute from rounded numbers.
export function consultCellDelta(header: string, cell: string) {
  const key = clean(header);
  const cpm = /^\d+(?:\.\d+)?CPM$/i.test(key);
  const duration = key === "모션시간";
  if (!cpm && !duration && !/^(?:DPS)?증감(?:률)?$/i.test(key)) return;
  const slash = cell.indexOf("/");
  if (cpm !== (slash >= 0)) return;
  const value = cpm ? cell.slice(0, slash).trimEnd() : cell;
  const suffix = cell.slice(value.length);
  if (cpm && !/^\s*\/\s*(?:\d+(?:\.\d+)?|추월 없음)$/.test(suffix)) return;
  const n = clean(value).replace("−", "-");
  if (n === "—" || n === "-" || /^0(?:\.0+)?%$/.test(n))
    return { text: value, suffix, tone: "same" };
  if (key === "증감" && /^[+-]\d+(?:\.\d+)?초$/.test(n)) {
    const seconds = Number(n.slice(0, -1));
    return { text: value, suffix, tone: seconds === 0 ? "same" : seconds < 0 ? "gain" : "loss" };
  }
  if (!/^[+-]\d+(?:\.\d+)?%$/.test(n)) return;
  const change = Number(n.slice(0, -1)) * (duration ? -1 : 1);
  return { text: value, suffix, tone: change === 0 ? "same" : change > 0 ? "gain" : "loss" };
}

function quantity(cell: string) {
  const m = clean(cell).match(/^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(억|만|%|초|P|CPM|회)?$/i);
  if (!m) return;
  const value = Number(m[1].replaceAll(",", ""));
  if (Number.isFinite(value) && value <= Number.MAX_SAFE_INTEGER)
    return { value, unit: m[2]?.toUpperCase() ?? "" };
}

function delta(label: string, from: string, to: string, threshold: boolean, source?: DpsSource): Delta | undefined {
  const a = quantity(from), b = quantity(to);
  if (!a || !b || a.unit !== b.unit) return;
  const name = clean(label);
  let diff = b.value - a.value;
  let unit = a.unit;
  let tone: Delta["tone"] = diff > 0 ? "gain" : "loss";
  if (threshold) {
    if (unit && unit !== "CPM") return;
    unit = " CPM";
    tone = "needed";
  } else if (/DPS/i.test(name) && ["억","만",""].includes(unit)) {
    if (!a.value) return;
    // Prefer the original calculation over subtracting rounded display numbers.
    const matches = source && unit === "억" && (source.current / 1e8).toFixed(3) === a.value.toFixed(3)
      ? source.options.filter(n => (n / 1e8).toFixed(3) === b.value.toFixed(3)) : [];
    diff = ((source && source.current > 0 && matches.length === 1
      ? matches[0] / source.current : b.value / a.value) - 1) * 100;
    unit = "%";
    tone = diff > 0 ? "gain" : "loss";
  } else if (unit === "%") {
    unit = "%p";
    if (/피해감소율|감소페널티/.test(name)) tone = "neutral";
  } else if (unit === "초") {
    if (/쿨타임|재사용|대기시간|사이클|전체구간|모션|시전|소요/.test(name))
      tone = diff < 0 ? "gain" : "loss";
    else tone = "neutral";
  } else if (unit === "P") tone = "neutral";
  else if (!unit && !/공격력|특화|기량|신속|치명/.test(name)) return;
  if (!Number.isFinite(diff)) return;
  if (diff === 0) return { text: "—", tone: "same" };
  const abs = Math.abs(diff);
  const digits = unit === "P" || (!unit && Number.isInteger(abs)) ? 0 :
    abs < 0.005 || Math.abs(abs - Number(abs.toFixed(2))) > 1e-8 && unit !== "%" ? 3 : 2;
  const value = abs < 0.001 ? "<0.001" : abs.toLocaleString("ko-KR", {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
  return {text: (diff > 0 ? "+" : "−") + value + unit, tone};
}

export function consultDeltas(headers: string[], rows: string[][], source?: DpsSource) {
  const h = headers.map(clean);
  const threshold = h.length === 2 && /^현재CPM$/i.test(h[0]) && /(?:추월|역전|손익분기|필요).*CPM/i.test(h[1]);
  if (!threshold && !(h.length === 3 && /^(항목|구분|지표)$/.test(h[0]) &&
    /^(현재|기존|변경전)(세팅)?$/.test(h[1]) && /^변경(후|세팅)?$/.test(h[2]))) return;
  const cells = rows.map(row => threshold
    ? delta("", row[0], row[1], true)
    : delta(row[0], row[1], row[2], false, source));
  if (cells.some(Boolean)) return {header: threshold ? "추가 필요" : "증감", cells};
}
