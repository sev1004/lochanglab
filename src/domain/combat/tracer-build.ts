import type { CharacterProfile as Profile } from "../character/character-mapper.ts";
import { engravingIcon } from "../../data/engraving-catalog.ts";
import { selectGem, setEngravingStage } from "./part-two-loadout.ts";
import { changePoints } from "./upgrade-options.ts";
import { catalog, readGrid, styles, slots, type Grid } from "./tracer-grid.ts";

export function engraving(
  original: Profile,
  name: string,
  level: number,
  slot: number,
) {
  const source = original.engravingDetails.find((x) => x.name === name);
  if (
    source &&
    (source.apiLevel ?? source.level) === level &&
    (source.enhanceLevel ?? 0) === slot
  )
    return source;
  return setEngravingStage(
    {
      name,
      level,
      grade: "유물",
      abilityStoneLevel: 0,
      icon: engravingIcon(name),
    },
    level,
    slot,
  );
}

export function editSkill(
  p: Profile,
  name: string,
  level: number,
  choices: Record<number, number> = {},
): Profile {
  const source = p.raw.skills?.find((x) => x.Name === name);
  if (!source) return p;
  const Tripods = (source.Tripods ?? []).map((t) => {
    const tier = t.Tier ?? 0;
    const open = Number(source.SkillType) === 1 || level >= [4, 7, 10][tier];
    return {
      ...t,
      IsSelected:
        open && (tier in choices ? t.Slot === choices[tier] : !!t.IsSelected),
    };
  });
  const tripods = Tripods.filter((t) => t.IsSelected).map((t) => ({
    name: t.Name!,
    level: t.Level ?? null,
  }));
  return {
    ...p,
    skills: p.skills.map((s) =>
      s.name === name ? { ...s, level, tripods } : s,
    ),
    raw: {
      ...p.raw,
      skills: p.raw.skills?.map((s) => (s === source ? { ...s, Tripods } : s)),
    },
  };
}

// Positions in this local list only. Never rely on API array order.
const names = [
  "블리츠 샷",
  "멀티 샷",
  "애로우 레인",
  "피어싱 게일",
  "퓨실레이드",
  "백스텝 스캐터",
  "애로우 슬램",
  "크로스컷",
  "트라이 벡터",
  "스텔라 트레이스",
  "레조넌스 볼트",
  "볼트 스톰",
  "롤링 스파이럴",
  "체이싱 볼트",
  "궁니르",
  "퀘이사 : 기본 공격",
  "퀘이사 : 레조넌스 홀",
  "퀘이사 : 디바이드 스톰",
  "퀘이사 : 임팩트 스파이럴",
  "퀘이사 : 체이싱 글로우",
];
const quasar = {
  13: "10/132",
  10: "10/121",
  11: "14/231",
  12: "10/131",
  1: "10/332",
  3: "14/232",
};
const core = ["원한", "예리한 둔기", "아드레날린"];
export type Plan = {
  id: number;
  guide: number;
  index: number;
  points: number[];
  books: string[];
  skills: Record<number, string>;
  damage: number[];
  haste: number[];
};
// Celestial unspecified levels and tripods supplemented from armory ILEI and 일점사격.
// Quasar levels, tripods and gems transcribed from 6591/772 section IV.
export const plans: Plan[] = [
  {
    id: 111,
    guide: 285,
    index: 0,
    points: [0, 16, 6, 10],
    books: [...core, "속전속결", "타격의 대가"],
    skills: {
      4: "14/112",
      6: "14/132",
      7: "14/121",
      8: "14/232",
      9: "14/122",
      3: "11/221",
      12: "10/111",
      0: "7/130",
    },
    damage: [14, 8, 9],
    haste: [8, 9, 6, 7, 0, 4, 3, 12],
  },
  {
    id: 333,
    guide: 313,
    index: 2,
    points: [0, 16, 0, 16],
    books: [...core, "돌격대장", "저주받은 인형"],
    skills: {
      4: "14/312",
      6: "14/132",
      7: "14/121",
      8: "14/132",
      9: "14/222",
      13: "11/321",
      12: "10/111",
      0: "7/130",
    },
    damage: [14, 4, 8, 9],
    haste: [13, 4, 8, 9, 0, 6, 7],
  },
  {
    id: 111,
    guide: 772,
    index: 0,
    points: [16, 0, 6, 10],
    books: [...core, "돌격대장", "타격의 대가"],
    skills: { ...quasar, 9: "14/231", 0: "14/112" },
    damage: [19, 16, 17, 11, 9],
    haste: [11, 1, 9, 3, 0, 19],
  },
  {
    id: 222,
    guide: 772,
    index: 1,
    points: [16, 0, 0, 16],
    books: [...core, "저주받은 인형", "타격의 대가"],
    skills: { ...quasar, 7: "14/231", 9: "14/231" },
    damage: [15, 11, 7, 9],
    haste: [7, 3, 9, 13, 11, 1, 15],
  },
  {
    id: 333,
    guide: 772,
    index: 2,
    points: [16, 0, 7, 9],
    books: [...core, "돌격대장", "질량 증가"],
    skills: { ...quasar, 9: "14/232", 0: "14/112" },
    damage: [9, 15, 19, 16, 11, 17],
    haste: [11, 1, 9, 3, 0],
  },
];
// 2026-12-30 키엇 v11. Keep the published import code tied to the original guide.
export const kietPlan: Plan = {
  ...plans[0],
  skills: { ...plans[0].skills, 6: "14/112", 12: "10/211" },
};
export const planStyle = (plan: Plan) => styles[plan.guide === 772 ? 1 : 0];
export function applyPlan(
  original: Profile,
  p: Profile,
  plan: Plan,
  carry?: Grid,
) {
  const style = planStyle(plan);
  const grid: Grid = {};
  for (const prev of carry
    ? [carry]
    : styles.map((s) => readGrid(p.arkGrid.cores, s).grid)) {
    for (const slot of slots)
      if (prev[slot])
        grid[slot] = { ...prev[slot], name: catalog[style][slot][plan.index] };
  }
  let next = p;
  const budget =
    original.arkPassive.stats?.reduce((n, s) => n + (s.level ?? 0), 0) ?? 0;
  if (budget >= 32)
    for (const stat of p.arkPassive.stats ?? []) {
      const i = ["치명", "특화", "신속", "기량"].indexOf(stat.name);
      if (i >= 0) next = changePoints(next, stat.id, plan.points[i]);
    }
  for (const [i, name] of names.slice(0, 14).entries()) {
    const [level, t] = (plan.skills[i] ?? "1/000").split("/");
    next = editSkill(next, name, +level, { 0: +t[0], 1: +t[1], 2: +t[2] });
  }
  // Keep both Slam variants on the same ignition tripod. For other builds
  // restore the searched choice instead of inheriting the previous preset.
  const ignition = original.raw.skills
    ?.find((s) => s.Name === "이그니션 드로우")
    ?.Tripods?.find((t) => t.IsSelected)?.Slot;
  next = editSkill(next, "이그니션 드로우", 1, {
    0: plan.guide === 285 ? 1 : (ignition ?? 0),
  });
  const books = p.engravingDetails.map((x) => x.name);
  const rest = plan.books.filter((n) => !books.includes(n));
  const engravingDetails = plan.books.map((_, i) => {
    const current = p.engravingDetails[i];
    const name = plan.books.includes(books[i]) ? books[i] : rest.shift()!;
    const book =
      p.engravingDetails.find((x) => x.name === name) ??
      original.engravingDetails.find((x) => x.name === name);
    return engraving(
      original,
      name,
      book?.apiLevel ?? book?.level ?? 0,
      current?.enhanceLevel ?? 0,
    );
  });
  let gems: Profile["gems"] = [];
  for (const slot of ["피해", "가속"] as const) {
    const levels = p.gems
      .filter((g) => g.slot === slot)
      .map((g) => g.level ?? 0)
      .sort((a, b) => b - a);
    const targets = slot === "피해" ? plan.damage : plan.haste;
    const priority = [
      ...new Set([...targets, ...Object.keys(plan.skills).map(Number)]),
    ].filter((i) => p.skills.some((s) => s.name === names[i]));
    for (const [i, level] of levels.entries()) {
      const name = names[priority[i]];
      if (name && p.skills.some((s) => s.name === name))
        gems = selectGem(gems, name, slot, level, original.gems);
    }
  }
  const skills = next.skills.map((skill) => ({
    ...skill,
    gems: gems.filter((g) => g.skill === skill.name),
  }));
  return { profile: { ...next, skills, gems, engravingDetails }, grid };
}
