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
  if (rows.length >= 2) return {headers:["현재","변경 후"],rows,end};
}
