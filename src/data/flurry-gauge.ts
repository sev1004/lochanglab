// 사용자 제공 절제 표, 2026-12-28. 1회 수급량(%)과 시전 시간(초)만 기록한다.
// 측정 조건과 적용 한계는 docs/flurry-gauge.md 참고. 행 순서는 추천 요청의 식별자이므로 유지한다.
export const flurryRows = [
  ["선풍참혼", ["강화된 뇌진탕","신속 전진","화력 조절"], 25.03, 1.050],
  ["맹룡열파", ["추가 베기"], 24.55, 1.767],
  ["맹룡열파", ["우회 베기"], 20.73, 0.867],
  ["청룡진", [], 20.53, 0.600],
  ["맹룡난무", ["강인한 타격"], 20, 1.367],
  ["맹룡열파", ["정교한 베기"], 18, 2.233],
  ["선풍참혼", ["강화된 뇌진탕","신속 전진"], 17.70, 1.050],
  ["반월섬", ["강풍 베기"], 16.92, 0.600],
  ["선풍참혼", ["강화된 뇌진탕","광휘의 창"], 16.70, 1.433],
  ["반월섬", ["돌격 베기"], 15.90, 1.617],
  ["선풍참혼", ["강화된 뇌진탕","협력 강화"], 14.70, 0.717],
  ["청룡출수", ["환영 출수"], 12.30, 0.633],
  ["열공참", ["초극회전","약점 포착"], 11.30, 0.550],
  ["연환섬", ["광휘의 창","환영섬"], 11.05, 0.567],
  ["공의연무", ["신속한 대응","완벽한 착지"], 10, 1.067],
  ["열공참", ["단극회전","약점 포착"], 9.10, 0.883],
  ["공의연무", ["날이 선 일격","완벽한 착지"], 9.10, 1.550],
  ["철량추", ["화력 조절"], 7.20, 0.617],
  ["일섬각", ["강회전"], 5.90, 0.600],
  ["일섬각", [], 5.80, 0.550],
  ["이연격", ["속성 강타","화염 베기"], 5.64, 1.300],
  ["철량추", [], 5.30, 0.617],
  ["평타(1세트)", [], 0.70, 1.417],
  ["연가창식 은하유성탄", [], 0, 2.300],
  ["연가창식 은하비섬창", [], 0, 3.883],
  ["연가창식 적룡질풍격", [], 0, 3.233],
  ["연가창식 마룡합일섬", [], 0, 5.300],
  ["연가비기", [], 0, 0.883],
] as const;

export type GaugeReference = { bonus: number | null; rows: number[] };

// 원표의 조건에 등장한 트포는 모두 대조한다. 화력 조절을 기본형과 혼용하지 않는다.
export function flurryIndex(skill: string, selected: string[]) {
  const names = new Set(selected.map(s => s.replaceAll(/\s/g, "")));
  if (names.has("최후의판단")) return -1;
  const keys = new Set(flurryRows.filter(row => row[0] === skill).flatMap(row =>
    row[1].map(t => t.replaceAll(/\s/g, ""))));
  const active = [...keys].filter(t => names.has(t));
  return flurryRows.findIndex(([name, tags]) => name === skill && tags.length === active.length &&
    tags.every(t => names.has(t.replaceAll(/\s/g, ""))));
}

export function gaugeReferenceRow(index: number, bonus: number) {
  const [skill, tripods, observed, seconds] = flurryRows[index];
  const base = observed / 2;
  const gain = base * (1 + bonus / 100);
  return { skill, tripods, observed, seconds, base, gain };
}


export function matchedFlurryRows(skills: readonly {
  name: string; level: number; tripods: readonly {name:string}[];
}[]) {
  return [...new Set(skills.flatMap(s => {
    const tags = s.tripods.filter((_,i) => s.level >= [4,7,10][i]).map(t => t.name);
    const index = flurryIndex(s.name, tags);
    return index < 0 ? [] : [index];
  }))];
}

// Preserve the reported gauge rows. For a tripod comparison, use the same 140% / no acceleration
// observations in 절제 DB 프레임, rather than mixing the accelerated 52F and 36F rows with base casts.
const baseFrames:Partial<Record<typeof flurryRows[number][0],Record<string,number>>> = {
  맹룡열파:{"우회 베기":58,"추가 베기":106,"정교한 베기":134},
  반월섬:{"강풍 베기":41,"돌격 베기":97},
};
export function motionReference(index:number) {
  const [skill,tags,,seconds]=flurryRows[index];
  const frames=baseFrames[skill]?.[tags.join(" ")];
  return frames==null ? {seconds,condition:"제보표 · 공속과 가속 보석 미확인"} :
    {seconds:frames/60,condition:"절제 DB · 공속 140% · 가속 미장착"};
}

// Compare motion occupancy once per cast. Never substitute it for cooldown.
export function motionChanges(before: readonly number[], after: readonly number[]) {
  return after.flatMap(index => {
    const [skill] = flurryRows[index];
    const {seconds,condition}=motionReference(index);
    const prior = before.find(i => flurryRows[i][0] === skill);
    if (prior == null) return [];
    const {seconds:previous,condition:beforeCondition}=motionReference(prior);
    if(condition!==beforeCondition) return [];
    const deltaMs = Math.round((seconds - previous) * 1000);
    if (!deltaMs) return [];
    const amount = (Math.abs(deltaMs) / 1000).toFixed(3);
    const note = deltaMs > 0
      ? "보스가 자주 움직이면 끝까지 맞히기 어려워 추천하지 않아요."
      : "모션이 간결해 움직이는 보스에게 맞히고 다음 행동으로 이어가기 좋아요.";
    return [{ skill, deltaMs, text: skill + " (" + condition + ") 1회 모션 " + previous.toFixed(3) + "초 → " +
      seconds.toFixed(3) + "초 (" + amount + "초 " + (deltaMs > 0 ? "증가" : "단축") + "). " + note }];
  });
}
