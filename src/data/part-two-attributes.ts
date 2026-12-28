// 전투정보실과 인게임 표시값(2026-12-28). 각 표의 키는 배분 포인트가 아닌 최종 특성값이다.
// 타격 시 듀얼 게이지 회복량은 표본 사이를 보간하지 않는다.
export const observedGaugeBonus: Readonly<Record<number, number>> = {
  0: 0, 75: 3.75, 1275: 63.84, 1435: 71.85, 1835: 91.88,
};
export const observedAttributes: Record<
  string,
  Readonly<Record<number, number>>
> = {
  crit: {
    24: 0.85,
    76: 2.72,
    876: 31.35,
    1132: 40.51,
    1176: 42.09,
    1276: 45.66,
    1376: 49.24,
    1476: 52.82,
    1576: 56.4,
    1676: 59.98,
    1792: 64.13,
    1836: 65.71,
    1840: 65.85,
  },
  focus: {
    75: 4.5,
    235: 14.12,
    1275: 76.6,
    1435: 86.22,
    1790: 107.55,
    1835: 110.25,
  },
  speed: {
    77: 1.32,
    237: 4.07,
    477: 8.19,
    577: 9.91,
    832: 14.29,
    1237: 21.25,
    1624: 27.89,
    1637: 28.12,
    1677: 28.8,
    1681: 28.87,
    1737: 29.84,
    1792: 30.78,
    1837: 31.55,
  },
  cooldown: {
    77: 1.65,
    237: 5.08,
    477: 10.24,
    577: 12.39,
    832: 17.86,
    1237: 26.56,
    1624: 34.87,
    1637: 35.15,
    1677: 36.01,
    1681: 36.09,
    1737: 37.3,
    1792: 38.48,
    1837: 39.44,
  },
  damage: {
    12: 0.34,
    71: 2.03,
    75: 2.14,
    79: 2.26,
    83: 2.37,
    271: 7.75,
    279: 7.98,
    536: 15.34,
    579: 16.57,
    836: 23.93,
    879: 25.16,
    979: 28.03,
    1079: 30.89,
    1179: 33.75,
  },
  ally: {
    12: 0.3,
    71: 1.77,
    75: 1.87,
    79: 1.97,
    83: 2.07,
    271: 6.78,
    279: 6.98,
    536: 13.42,
    579: 14.5,
    836: 20.94,
    879: 22.02,
    979: 24.52,
    1079: 27.03,
    1179: 29.53,
  },
};

// 2부 툴팁 재현식. 분자는 표시 단위(0.01%p) 기준이다.
// 전체 스탯에 한 번만 적용한다. 1P당 반올림한 효과를 누적하면 오차가 난다.
// 게임 내부 상수와 표시 전 연산 정밀도는 미확인. docs/attribute-conversion.md 참조.
const displayRatios = {
  crit: [10000, 2794],
  focus: [16788, 2794],
  speed: [171791, 100000],
  cooldown: [214739, 100000],
  damage: [8000, 2794],
  ally: [7000, 2794],
} as const;
export type AttributeEffect = keyof typeof displayRatios;

export function attributeDisplayPercent(key: AttributeEffect, points: number) {
  const [numerator, denominator] = displayRatios[key];
  return Math.floor(Math.max(0, points) * numerator / denominator) / 100;
}

// For a displayed value u (hundredths) at p points, the unrounded rate
// must be in [u/p, (u+1)/p). Keep bounds as fractions for exact endpoints.
const bounds = Object.fromEntries(Object.entries(observedAttributes).map(([key, rows]) => {
  let lower = [0,1], upper = [Infinity,1];
  for (const [points, percent] of Object.entries(rows)) {
    const p = Number(points), u = Math.round(percent * 100);
    if (p <= 0) continue;
    if (u * lower[1] > lower[0] * p) lower = [u,p];
    if ((u+1) * upper[1] < upper[0] * p) upper = [u+1,p];
  }
  return [key,{lower,upper}];
})) as Record<AttributeEffect,{lower:number[];upper:number[]}>;

export function attributeRange(key: AttributeEffect, points: number) {
  const {lower,upper} = bounds[key];
  const p = Math.max(0,points);
  const min = Math.floor(p * lower[0] / lower[1]) / 100;
  const max = p ? (Math.ceil(p * upper[0] / upper[1])-1) / 100 : 0;
  return {min,max};
}

export function convertedAttribute(key: AttributeEffect, points: number) {
  if (key === "ally" && points === 100) return 2.51;
  return observedAttributes[key][points] ?? attributeDisplayPercent(key,points);
}
