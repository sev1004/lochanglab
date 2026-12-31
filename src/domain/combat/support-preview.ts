import type { CharacterProfile } from "../character/character-mapper.ts";
import { parseTooltip } from "../character/equipment-parser.ts";
import { convertedAttribute } from "../../data/part-two-attributes.ts";
import { tooltipBaseAttack } from "./part-two.ts";

// 바드는 사용자 지정 기본값. 나머지는 2025-12-28 북미 아덴 중앙값.
// https://www.inven.co.kr/board/lostark/6271/3092752
export const identityDefault: Record<string, number> = {
  바드: 60, 도화가: 63.84, 홀리나이트: 60.64, 발키리: 60.30,
};
const jobs = new Set(["도화가", "바드", "홀리나이트", "발키리"]);
const lines = (v?: string | null) =>
  v ? parseTooltip(v, true).lines.join(" ") : "";
const percent = (s: string) => Number(s.match(/([\d.]+)\s*%/)?.[1] ?? 0);
const boost = (s: string) =>
  Number(
    s.match(
      /아군(?:의)?\s*공격력?\s*(?:증가|강화|버프)(?:\s*효과)?(?:가|이|량)?\s*(?:\+\s*)?([\d.]+)%/,
    )?.[1] ?? 0,
  );

export const supportNames: Record<string, [string, string, string, string, number]> = {
  도화가: ["먹물 지원", "저무는 달", "미르 새김", "음양 스킬", 0],
  바드: ["음표 지원", "용맹의 세레나데", "아리아", "세레나데 스킬", 15],
  발키리: ["빛의 지원", "빛의 해방", "신의 증명", "신앙 스킬", 10],
  홀리나이트: ["신성 지원", "신성의 오라", "신성한 정의", "신앙 스킬", 10],
};
const enhancements: Record<string, string> = {
  해그리기: "공격 강화", 해우물: "발산", "천상의 연주": "격렬한 연주",
  "음파 진동": "광휘의 음파", "숭고한 맹세": "깊어진 축복", "숭고한 도약": "깊어진 축복",
  "신의 분노": "분노 표출", "천상의 축복": "용맹",
};
export function supportPreview(p: CharacterProfile) {
  if (!jobs.has(p.className)) throw new Error("support");
  const [, identity, special, group, defaultRate] = supportNames[p.className];
  const base = tooltipBaseAttack(p);
  const stats = p.raw.profile?.Stats ?? [];
  const read = (key: string) => stats.find((x) => x.Type === key);
  const total = read("아군 공격력 강화") ?? read("아군 공격 강화");
  let fateAttack = 0, fateSpecial = 0;
  const parts: { name: string; value: number }[] = [];
  function add(name: string, value: number) {
    if (value > 0 && Number.isFinite(value)) parts.push({ name, value });
  }
  if (total?.Value) add("아군 공격 강화 합계", parseFloat(total.Value));
  else {
    const prowess = read("기량");
    const points = Number(prowess?.Value?.replaceAll(",",""));
    const bonus = boost(lines([prowess?.Tooltip ?? []].flat().join(" ")));
    if (bonus) add("기량",bonus);
    else if (Number.isSafeInteger(points) && points > 0)
      add("기량 환산",convertedAttribute("ally",points));
    for (const s of p.arkPassive.styles ?? [])
      add(s.name, boost(lines(s.tooltip || s.description)));
    for (const e of p.arkGrid.effects)
      if (/아군 공격(력)? 강화/.test(e.name))
        add("그리드 젬", percent(lines(e.description || e.tooltip)));
  }
  for (const c of p.arkGrid.cores) {
    const seen = new Set<number>();
    for (const row of lines(c.tooltip || c.description).split(
      /(?=\[\d+P\])/,
    )) {
      const point = Number(row.match(/^\[(\d+)P\]/)?.[1]);
      if (point && point <= (c.point ?? 0) && !seen.has(point)) {
        seen.add(point);
        if (row.includes("운명")) fateAttack += boost(row);
        else if (!total?.Value) add(c.name + " " + point + "P", boost(row));
      }
    }
  }
  const amount = parts.reduce((sum, x) => sum + x.value, 0);
  const skills = (p.raw.skills ?? []).flatMap((s) => {
    const tooltip = lines(s.Tooltip);
    const rate = Number(
      tooltip.match(/(?:시전자|자신)(?:의)?\s*기본 공격력의\s*([\d.]+)%/)?.[1],
    );
    if (!rate || !s.Name || !/(아군|파티원)/.test(tooltip)) return [];
    const skill = s.Name.split(/\s*[:：]\s*/).at(-1)!;
    const extra =
      enhancements[skill] &&
      s.Tripods?.some(t => t.IsSelected && (t.Name?.trim() === enhancements[skill] ||
        (p.className === "도화가" && ["발산", "공격 강화"].includes(t.Name?.trim() ?? "")))) &&
      s.Level === 14 &&
      rate === 12
        ? 10
        : 0;
    const gem = Math.max(
      Number(tooltip.match(/지원 효과(?:가)?\s*\+?\s*([\d.]+)%/)?.[1] ?? 0),
      ...[s.DamageGem, s.HasteGem].map((g) =>
        Number(
          lines(g?.Tooltip).match(/지원 효과(?:가)?\s*\+?\s*([\d.]+)%/)?.[1] ??
            0,
        ),
      ),
    );
    const gain = base
      ? Math.round(((base * (rate + extra)) / 100) * (1 + (amount + gem) / 100))
      : null;
    // Round the complete buff once, including the conditional bonus.
    const fateGain = base && gain != null && fateAttack
      ? Math.round(base * (rate + extra) / 100 * (1 + (amount + gem + fateAttack) / 100)) - gain
      : 0;
    return [{ name: s.Name, rate: rate + extra, gem, gain, ...(fateGain ? {fateGain} : {}) }];
  });
  const number = (text: string, pattern: RegExp) =>
    Number(text.match(pattern)?.[1] ?? 0);
  const passives = (p.arkPassive.styles ?? [])
    .map((s) => lines(s.tooltip || s.description))
    .join(" ");
  const spells = (p.raw.skills ?? []).map((s) => ({
    name: s.Name ?? "",
    text: lines(s.Tooltip),
    brands: (s.Tripods ?? []).filter(t => t.IsSelected && /낙인|빛의 흔적/.test(t.Name ?? "")),
    brandOption: s.Tripods?.some(t => /낙인|빛의 흔적/.test(t.Name ?? "")),
    gem: lines(s.DamageGem?.Tooltip),
  }));
  const effect = (pattern: RegExp) =>
    percent(
      lines(p.arkGrid.effects.find((e) => pattern.test(e.name))?.description),
    );
  let brandPower = effect(/낙인력/) + number(passives, /낙인력이\s*([\d.]+)%/);
  let extraBrand = 0,
    ally = effect(/아군 피해/),
    bright = 0, fateIdentity = 0, specialBoost = 0;
  for (const core of p.arkGrid.cores) {
    const active = new Set<number>();
    for (const row of lines(core.tooltip || core.description).split(
      /(?=\[\d+P\])/,
    )) {
      const pt = number(row, /^\[(\d+)P\]/);
      if (!pt || pt > (core.point ?? 0) || active.has(pt)) continue;
      active.add(pt);
      brandPower += number(row, /낙인력이\s*([\d.]+)%/);
      if (row.includes("낙인") || row.includes("빛의 흔적"))
        extraBrand += number(row, /받는 피해가\s*([\d.]+)%/);
      const boost = number(row, /아군 피해량 강화 효과가\s*([\d.]+)%/);
      if (row.includes(identity)) {
        if (row.includes("운명")) fateIdentity += boost;
        else bright += boost;
      }
      else if (row.includes(special)) {
        if (row.includes("운명")) fateSpecial += boost;
        else specialBoost += boost;
      }
      else if (/^\[\d+P\]\s*아군 피해량 강화/.test(row)) ally += boost;
    }
  }
  const equipment = p.equipment.flatMap((e) => e.growth?.lines ?? []);
  const sum = (re: RegExp) => equipment.reduce((v, t) => v + number(t, re), 0);
  // A skill tooltip may include the entire tripod tree. Only active brand
  // tripods can supply a brand, and overlapping sources do not stack.
  const brandPattern = /(?:받는|주는)\s*피해(?:량이|가)\s*([\d.]+)%/;
  const brandRate = Math.max(0, ...spells.flatMap(s => s.brandOption
    ? s.brands.map(t => number(lines(t.Tooltip),brandPattern) || 10)
    : [number(s.text, /(?:낙인|빛의 흔적)[^%]{0,100}?(?:받는|주는)\s*피해(?:량이|가)\s*([\d.]+)%/)]),
    number(passives, /(?:낙인|빛의 흔적)[^%]{0,100}?(?:받는|주는)\s*피해(?:량이|가)\s*([\d.]+)%/));
  const ink = number(
    passives,
    /(?:먹물|빛의|신성|음표) 지원\s*:\s*적에게 주는 피해량이\s*([\d.]+)%/,
  );
  const speed = number(
    passives,
    /(?:먹물|빛의|신성|음표) 지원\s*:[^:]{0,110}공격 및 이동 속도가\s*([\d.]+)%/,
  );
  const mir = number(
    spells.find((s) => s.name.endsWith(special))?.text ?? "",
    /적에게 주는 피해(?:량이|가)\s*([\d.]+)%/,
  );
  const spec = number(
    lines([read("특화")?.Tooltip ?? []].flat().join(" ")),
    /(?:저무는 달|용맹의 세레나데|빛의 해방|신성의 오라) 스킬(?:의 적에게 주는 피해 버프|의 버프| 적용) 효율이\s*([\d.]+)%/,
  );
  const yin = spells.find((s) => s.name.endsWith(group));
  const gem = number(
    (yin?.gem ?? "") + " " + (yin?.text ?? ""),
    /지원 효과(?:가)?\s*\+?\s*([\d.]+)%/,
  );
  const dance = number(passives, /저무는 달 효과가\s*([\d.]+)%/);
  const moonRate = number(
    passives,
    /구슬이\s*1\s*개만[^%]{0,80}주는 피해량을\s*([\d.]+)%/,
  );
  const identityBase = p.className === "도화가" ? moonRate :
    yin || spec || passives.includes(identity) ? defaultRate : 0;
  // Both are separate buffs and may last for a different interval than the identity.
  const secondaryName = p.className === "바드" ? "메이저 코드" :
    p.className === "발키리" ? "해방의 날개" : "";
  const secondaryRate = p.className === "바드"
    ? number(passives, /메이저\s*코드\s*[:：][^:：]{0,240}?용맹의\s*세레나데\s*기본\s*효과의\s*([\d.]+)%/)
    : p.className === "발키리"
      ? number(passives, /해방의\s*날개\s*[:：]\s*빛의\s*해방\s*기본\s*효과의\s*([\d.]+)%/)
      : 0;
  const secondaryMove = p.className === "발키리" && secondaryRate
    ? number(passives, /해방의\s*날개\s*[:：][^:：]{0,130}?이동\s*속도가\s*([\d.]+)%/) : 0;
  const moon = identityBase * (1 + spec / 100) * (1 + dance / 100) *
    (1 + (ally + gem) / 100);
  let haste = 0;
  let hasteDetail = "";
  for (const skill of p.raw.skills ?? []) {
    const has = (name: string) => skill.Tripods?.some(t => t.IsSelected && t.Name?.trim() === name);
    if (skill.Name?.endsWith("천상의 연주")) {
      const baseSpeed = number(lines(skill.Tooltip), /공격\s*속도(?:를|가)?\s*([\d.]+)%/);
      const bonus = has("강인한 연주") ? 8 : 0;
      if (baseSpeed + bonus > haste) {
        haste = baseSpeed + bonus;
        hasteDetail = "천상의 연주" + (baseSpeed ? " +" + baseSpeed + "%" : "") +
          (bonus ? " · 강인한 연주 +" + bonus + "%" : "");
      }
    } else if (skill.Name?.endsWith("천상의 축복") && has("완전한 축복") && haste < 8) {
      haste = 8;
      hasteDetail = "천상의 축복 · 완전한 축복 +8%";
    }
  }
  const buffs = {
    haste,
    hasteDetail,
    fateAttack: Math.max(0, ...skills.map(s => (s.gain ?? 0) + (s.fateGain ?? 0))) -
      Math.max(0, ...skills.map(s => s.gain ?? 0)),
    fateSpecial: mir * fateSpecial / 100,
    brand: brandRate ? brandRate * (1 + brandPower / 100) + extraBrand : 0,
    ink,
    speed,
    skill: sum(/^스킬 피해 지원\s*\+\s*([\d.]+)%/),
    power: sum(/^스킬 위력 지원\s*\+\s*([\d.]+)%/),
    moon,
    secondaryName, secondaryRate, secondaryMove, secondary: moon * secondaryRate / 100,
    fateIdentity, specialBoost, ally, gem, spec,
    bright: moon ? bright : 0,
    move: moon && p.className === "도화가" ? number(passives, /이동속도 증가\s*([\d.]+)%/) : 0,
    mir: mir * (1 + (ally + specialBoost) / 100),
  };
  return {
    buffs,
    uptime: { attack: 99, brand: 100, moon: identityDefault[p.className], ...(p.className === "바드" ? { mir: 40 } : {}) } as Partial<Record<"attack" | "ink" | "brand" | "assistance" | "moon" | "secondary" | "mir" | "bright" | "haste" | "fate", number>>,
    enabled: {
      haste: false,
      fate: false,
      attack: true,
      ink: true,
      brand: true,
      assistance: true,
      moon: false,
      secondary: false,
      mir: false,
      bright: false,
    },
    name: p.name,
    server: p.server,
    job: p.className,
    base,
    amount,
    parts,
    skills,
  };
}
