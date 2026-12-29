import { cpm, type ReportData } from "../../lib/combat-report.ts";

// These are user-supplied scenarios for raid advice, never defaults for the calculator.
export type RaidCpmBasis = {
  source: "질문" | "전분" | "직접 설정" | "레이드 가정";
  rates: number[];
};

const inRange = (n: number | null | undefined): n is number =>
  n != null && Number.isFinite(n) && n >= 1 && n <= 10;

export function raidCpmBasis(
  report?: ReportData,
  manual?: number,
  requested?: number,
): RaidCpmBasis {
  if (inRange(requested)) return { source: "질문", rates: [requested] };
  const row = report?.build === "222" && report.rows.find(r => r.name === "적룡포");
  const observed = row && report ? cpm(row.uses, report.seconds) : null;
  if (inRange(observed)) return { source: "전분", rates: [observed] };
  if (inRange(manual)) return { source: "직접 설정", rates: [manual] };
  return { source: "레이드 가정", rates: [5.5, 6] };
}

export function describeBasis(basis: RaidCpmBasis) {
  return basis.source + " " + basis.rates.map(n => n.toFixed(2)).join(" / ") + " CPM" +
    (basis.source === "레이드 가정" ? " (레이드별 비교 예시, 실측 평균 아님)" : "");
}
