// Fixed cast counts do not price in the longer animation of these tripods.
const manualTripods = [
  { skill: "맹룡열파", name: "정교한 베기", alias: "정베" },
  { skill: "반월섬", name: "돌격 베기", alias: "돌베" },
];

export function allowTripodChange(skill: string, to: string, question = "") {
  const tripod = manualTripods.find(t => t.skill === skill && t.name === to);
  if (!tripod) return true;
  const q = question.replace(/\s/g, "");
  if (!q.includes(to.replace(/\s/g, "")) && !q.includes(tripod.alias)) return false;
  return /비교|계산|차이|얼마|바꾸|바꿔|교체|적용|찍으|쓰면|쓴다면|딜량|vs/i.test(q) &&
    !/추천|최적|점검|진단|제외|말고|빼고|안쓰|않고|하지마|빼줘/.test(q);
}

// Older browser tabs may still submit a catalogue with these changes.
export function allowTripodLabel(label: string, question: string) {
  const compact = label.replace(/\s/g, "");
  return manualTripods.every(t => !compact.includes("→" + t.name.replace(/\s/g, "")) ||
    allowTripodChange(t.skill, t.name, question));
}

export const tripodGuidance =
  "맹룡열파 정교한 베기와 반월섬 돌격 베기는 긴 모션에 비해 딜 지분이 낮아 단독·조합 모두 추천하지 않는다. 직접 지목한 비교만 손익과 시전 시간 부담을 설명한다.";
