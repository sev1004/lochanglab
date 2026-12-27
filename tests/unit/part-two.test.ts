import {
  gemChoices,
  selectGem,
  replaceEngraving,
  setEngravingStage,
} from "../../src/domain/combat/part-two-loadout.ts";
import {
  detectAzena,
  equipmentAttack,
} from "../../src/domain/combat/part-two-attack.ts";
import {
  loadAttackSettings,
  saveAttackSettings,
} from "../../src/lib/attack-settings.ts";

import {
  changeCombatStyle,
  fixedPassives,
  supportsStyleSkill,
} from "../../src/domain/combat/part-two-style.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { mapCharacterResponse } from "../../src/domain/character/character-mapper.ts";
import { calculatePartTwo } from "../../src/domain/combat/part-two.ts";
import { calculateSingleSkillDamage } from "../../src/domain/combat/combat-engine.ts";
import { fetchCharacterWithApiKey } from "../../src/lib/lostark-api/client.ts";
import type { CharacterApiResponse } from "../../src/types/lostark-api.ts";
import {
  clearLegacySettings,
  SIMULATOR_PREFIX,
} from "../../src/lib/simulator-storage.ts";

test("2부 초기화는 구 세팅만 제거하고 새 세팅과 인증 정보를 유지한다", () => {
  const prefix = "glavier-dps-simulator:";
  const keep = [
    "other",
    prefix + "lostark-api-key",
    SIMULATOR_PREFIX + "saved-settings",
    SIMULATOR_PREFIX + "attack:test",
  ];
  const keys = new Set([
    ...keep,
    ...[
      "latest-character",
      "saved-settings",
      "user-cycle-presets",
      "v15:attack:a",
      "v15:attack:b",
    ].map((key) => prefix + key),
  ]);
  const storage: Storage = {
    get length() {
      return keys.size;
    },
    key: (index) => [...keys][index] ?? null,
    removeItem: (key) => {
      keys.delete(key);
    },
    getItem: () => null,
    setItem: () => assert.fail(),
    clear: () => assert.fail(),
  };
  clearLegacySettings(storage);
  clearLegacySettings(storage);
  assert.deepEqual([...keys], keep);
});

const fixture: CharacterApiResponse = {
  profile: {
    Stats: [
      { Type: "공격력", Value: "123,456" },
      { Type: "기량", Value: "100" },
      {
        Type: "치명",
        Value: "400",
        Tooltip: ["치명타 적중률이 14.28% 증가합니다."],
      },
      { Type: "특화", Value: "1000" },
      { Type: "신속", Value: "200" },
    ],
  },
  equipment: [
    {
      Type: "허리띠",
      EnhanceLevel: 18,
      EnhanceTier: 4,
      EnchantLevel: 2,
      Tooltip: "재련 18단계<br>연마 2단계<br>공격력 +100",
    },
    {
      Type: "인장",
      Tooltip: JSON.stringify({
        a: "위상 3단계<br>스킬 피해 +0.14% (중급)",
        b: "스킬 피해 +0.14% (중급)",
      }),
    },
    { Type: "성물", Tooltip: "무기 공격력 +300" },
    { Type: "어빌리티 스톤", Tooltip: "공격력 +800" },
  ],
  skills: [
    {
      Name: "적룡포",
      Tripods: [{ Name: "신규", IsSelected: true }],
      Rune: { Name: "구 룬" },
      DamageGem: { Level: 2, Tooltip: "피해량 +6%<br>기본 공격력 +0.1%" },
      HasteGem: {
        Level: 3,
        Tooltip: "재사용 대기시간이 7% 감소한다.<br>스킬 시전 속도 +2%",
      },
    },
  ],
  engravings: {
    Effects: [
      {
        Name: "원한",
        Level: 5,
        EnhanceLevel: 7,
        Grade: "유물",
        Description: "보스 몬스터에게 주는 피해가 20% 증가한다.",
      },
    ],
    ArkPassiveEffects: [{ Name: "구 각인" }],
  },
  gems: [{ Name: "구 보석", Level: 10 }],
  arkPassive: {
    Title: "절정",
    Styles: [
      { Name: "절제", IsLearned: false },
      { Name: "절정", IsLearned: true },
    ],
    Stats: [{ Name: "기량", Point: 15, ToolTip: "기량 +100" }],
    Points: [{ Name: "진화" }],
  },
  arkGrid: {
    Slots: [{ Name: "코어", Point: 20, Tooltip: "추가 피해 +8%" }],
    Effects: [{ Name: "추가 피해", Level: 1, Tooltip: "추가 피해 +8%" }],
  },
};
test("v11 combined direct lookup uses embedded skills and optional fallback", async () => {
  const before = globalThis.fetch;
  const paths: string[] = [];
  try {
    globalThis.fetch = async (url) => {
      paths.push(new URL(String(url)).pathname);
      return paths.length === 1
        ? Response.json({
            ArmoryProfile: fixture.profile,
            ArmorySkills: fixture.skills,
            ArmoryEquipment: fixture.equipment,
            ArmoryEngraving: fixture.engravings,
            ArkPassive: fixture.arkPassive,
            ArkGrid: fixture.arkGrid,
            ArmoryGem: {},
            ArmoryCard: {},
          })
        : new Response(null, { status: 503 });
    };
    const data = await fetchCharacterWithApiKey("test", "fixture");
    assert.equal(data.apiVersion, 11);
    assert.deepEqual(data.skills, fixture.skills);
    assert.deepEqual(data.arkPassive, fixture.arkPassive);
    assert.deepEqual(data.arkGrid, fixture.arkGrid);
    assert.ok(!("gems" in data || "cards" in data));
    assert.equal(paths.length, 3);
    assert.ok(paths.every((path) => !/(cards|gems)/.test(path)));
  } finally {
    globalThis.fetch = before;
  }
});

test("v11 keeps low-level skill gems, tripods, engraving upgrades, growth and learned styles", () => {
  const p = mapCharacterResponse(fixture);
  assert.equal(p.gems.length, 2);
  assert.deepEqual(
    p.gems.map((g) => g.level),
    [2, 3],
  );
  assert.equal(p.skills[0].tripods[0].name, "신규");
  assert.equal(p.skills[0].rune, null);
  assert.deepEqual(p.engravings, ["원한"]);
  assert.equal(p.engravingDetails[0].level, 5);
  assert.equal(p.engravingDetails[0].enhanceLevel, 7);
  assert.equal(p.equipment.length, 3);
  const belt = p.equipment.find((e) => e.slot === "허리띠")!.growth!;
  assert.deepEqual(
    [
      belt.enhanceTier,
      belt.enhanceLevel,
      belt.enchantLevel,
      belt.honing,
      belt.polishing,
    ],
    [4, 18, 2, 18, 2],
  );
  assert.equal(p.equipment.find((e) => e.slot === "인장")!.growth!.phase, 3);
  assert.equal(p.buildName, "절정");
  assert.equal(p.arkPassive.stats![0].level, 15);
  assert.deepEqual(p.arkPassive.points, []);
});

test("one aggregate per source, no pet, point, stone, card, grid or legacy gem duplication", () => {
  const p = mapCharacterResponse(fixture);
  const stats = calculatePartTwo(p, [...p.gems, ...p.gems]);
  assert.equal(stats.attack, 123456);
  assert.equal(stats.attributes.기량, 100);
  assert.equal(stats.crit, 14.28);
  assert.equal(stats.prowessDamage, 2.86);
  assert.equal(stats.allyAttackBuff, 2.51);
  assert.equal(stats.card, null);
  assert.equal(stats.additional, 8);
  assert.equal(stats.skill, 0.14);
  assert.equal(stats.basePercent, 0.2);
  assert.equal(stats.weaponFlat, 300);
  assert.deepEqual(stats.skillGems.적룡포, {
    damage: 6,
    cooldown: 7,
    castSpeed: 2,
  });
  assert.ok(Math.abs(stats.enemyMultiplier - 1.0286 * 1.0014 * 1.2) < 1e-10);
  const updated = calculatePartTwo(
    { ...p, partTwo: { card: 15, prowess: 200, skill: 2, attack: 123556 } },
    p.gems,
  );
  assert.equal(updated.attack! - stats.attack!, 100);
  assert.equal(updated.card, 15);
  assert.ok(Math.abs(updated.enemyMultiplier - 1.0572 * 1.02 * 1.2) < 1e-10);
  const result = calculateSingleSkillDamage({
    base: { primaryStat: 6, weaponAttack: 100, criticalRate: 0 },
    effects: [],
    skill: {
      name: "적룡포",
      level: 10,
      selectedTripodNames: [],
      damageGemPercent: 6,
      gems: [{ type: "겁화", level: 10 }],
    },
  });
  assert.equal(result.gemDamageMultiplier, 1.06);
});
test("missing and conditional values stay unresolved and legacy payloads stay legacy", () => {
  const p = mapCharacterResponse({
    apiVersion: 11,
    engravings: {
      Effects: [{ Name: "조건", Description: "공격 시 추가 피해 +30%" }],
    },
    skills: [
      { Name: "적룡포", DamageGem: { Level: 10 } },
      { Name: "굉열파", DamageGem: { Level: 99 } },
    ],
  });
  const stats = calculatePartTwo(p, p.gems);
  assert.equal(stats.attack, null);
  assert.equal(stats.prowessDamage, null);
  assert.equal(stats.skill, null);
  assert.equal(stats.additional, 0);
  assert.equal(stats.skillGems.적룡포.damage, 44);
  assert.equal(stats.skillGems.굉열파, undefined);
  assert.ok(stats.warnings.some((w) => w.includes("기량")));
  const old = mapCharacterResponse({
    engravings: { ArkPassiveEffects: [{ Name: "구 각인" }] },
    gems: [{ Name: "겁화", Level: 9 }],
  });
  assert.equal(old.partTwo, undefined);
  assert.equal(old.gems.length, 1);
  assert.equal(old.engravingDetails[0].name, "구 각인");
});

function withStyles(...names: string[]) {
  return mapCharacterResponse({
    apiVersion: 11,
    arkPassive: {
      Styles: [
        { Name: "전환난무", IsLearned: false },
        { Name: "강력한 찌르기", IsLearned: false },
        ...names.map((Name) => ({
          Name,
          IsLearned: true,
          Tooltip: "적에게 주는 피해 +6%<br>치명타 적중률 +4%",
        })),
      ],
    },
  });
}

test("v11 learned styles apply common and stance damage once across all hit scenarios", () => {
  for (const [styles, focus, flurry] of [
    [[], 1, 1],
    [["강력한 찌르기"], 1.06 ** 2, 1.06],
    [["전환난무"], 1.06, 1.06 * 1.035],
    [
      ["전환 난무", "전환난무", "강력한 찌르기", "강력한찌르기"],
      1.06 ** 3,
      1.06 ** 2 * 1.035,
    ],
  ] as const) {
    const stats = calculatePartTwo(withStyles(...styles), []);
    for (const [name, ratio] of [
      ["적룡포", focus],
      ["적룡필살", focus],
      ["반월섬", flurry],
      ["맹룡난무", flurry],
    ] as const) {
      const hit = (s: typeof stats) =>
        calculateSingleSkillDamage({
          base: {
            primaryStat: 6,
            weaponAttack: 10000,
            criticalRate: s.crit / 100,
          },
          effects: [],
          snapshot: {
            commonEnemyDamageMultiplier: s.enemyMultiplier,
            ...s.skillModifiers,
          },
          skill: { name, level: 14 },
        }).scenarios;
      const baseline = hit(calculatePartTwo(withStyles(), []));
      hit(stats).forEach((scenario, i) => {
        assert.ok(
          Math.abs(scenario.averageDamage / baseline[i].averageDamage - ratio) <
            1e-10,
          name,
        );
      });
    }
  }
});

test("v11 switch crit is timed and total overrides do not double count styles", () => {
  const p = withStyles("전환 난무", "강력한 찌르기");
  assert.equal(calculatePartTwo(withStyles(), [], false, 2).crit, 0);
  assert.equal(calculatePartTwo(p, []).crit, 0);
  for (const seconds of [-1, 0, 9.99, 10]) {
    assert.equal(
      calculatePartTwo(p, [], false, seconds).crit,
      seconds >= 0 && seconds < 10 ? 4 : 0,
    );
  }
  p.partTwo = { crit: 6.72, outgoing: 12.36 };
  const total = calculatePartTwo(p, [], false, 5);
  assert.equal(total.crit, 6.72);
  assert.ok(Math.abs(total.enemyMultiplier - 1.06 ** 2) < 1e-10);
  assert.equal(total.skillModifiers.focusSkillDamageMultiplier, 1.06);
});

test("v11 perfect-zone forced crit converts only actual crit and retains back damage", () => {
  const p = withStyles("강력한 찌르기", "전환난무");
  p.partTwo = { crit: 6.72, critDamage: 270, specialization: 1835 };
  const stats = calculatePartTwo(p, []);
  const result = calculateSingleSkillDamage({
    base: {
      primaryStat: 6,
      weaponAttack: 1150725 ** 2,
      criticalRate: stats.crit / 100,
    },
    effects: [],
    snapshot: {
      ...stats.skillModifiers,
      commonEnemyDamageMultiplier: stats.enemyMultiplier,
      criticalDamageMultiplier: stats.critDamage / 100,
      backAttackSuccessDamageMultiplier: 1.05,
    },
    skill: {
      name: "적룡포",
      level: 14,
      damageGemPercent: 48,
      selectedTripodNames: ["반응 속도", "파괴하는 창", "약점 포착"],
    },
  });
  const back = result.scenarios.find(
    (s) =>
      s.conditions.backAttack &&
      !s.conditions.azureDragonBuff &&
      !s.conditions.yeongaSimGong,
  )!;
  assert.equal(back.criticalRate, 1);
  assert.equal(back.rawCriticalRate, 0.0672);
  const expected =
    result.skillBaseDamage *
    result.combat.stages.defenseMultiplier *
    2.102468 *
    1.06 ** 3 *
    1.04032 *
    3.3 *
    1.05;
  assert.ok(Math.abs(back.averageDamage / expected - 1) < 1e-10);
});

test("grid, allocated stats, active gems, and manual overrides replace only their own totals", () => {
  const p = mapCharacterResponse({
    ...fixture,
    arkGrid: {
      Slots: [
        {
          Index: 4,
          Point: 23,
          Name: "코어",
          Gems: [
            { Index: 0, IsActive: false },
            { Index: 1, IsActive: true, Tooltip: "추가 피해 +8%" },
          ],
        },
      ],
      Effects: [
        { Name: "추가 피해", Tooltip: "추가 피해 +8%" },
        { Name: "추가 피해", Tooltip: "추가 피해 +8%" },
      ],
    },
  });
  assert.deepEqual(
    p.arkGrid.cores[0].activeGems?.map((g) => g.index),
    [1],
  );
  assert.equal(p.arkGrid.cores[0].level, null);
  const stats = calculatePartTwo(
    p,
    p.gems.map((g) => ({ ...g, manualPercent: 0 })),
  );
  assert.equal(stats.additional, 8);
  assert.equal(stats.skillGems.적룡포.damage, 6);
  assert.equal(stats.skillGems.적룡포.cooldown, 7);
  const changed = calculatePartTwo(
    { ...p, partTwo: { additional: 5, crit: 25, swiftness: 300 } },
    p.gems,
  );
  assert.equal(changed.additional, 5);
  assert.equal(changed.crit, 25);
  assert.equal(changed.attributes.신속, 300);
  assert.equal(changed.attack, stats.attack);
  assert.equal(changed.skillGems.적룡포.damage, 6);
});

test("profile totals win over equipment and individual effects and absent attack stays missing", () => {
  const p = mapCharacterResponse({
    ...fixture,
    profile: {
      Stats: [
        { Type: "추가 피해", Value: "9%" },
        { Type: "스킬 피해", Value: "1.2%" },
        {
          Type: "신속",
          Value: "100",
          Tooltip: ["스킬 재사용 대기시간이 2.14% 감소합니다."],
        },
      ],
    },
  });
  const stats = calculatePartTwo(p, p.gems);
  assert.equal(stats.attack, null);
  assert.equal(stats.additional, 9);
  assert.equal(stats.skill, 1.2);
  assert.equal(stats.cooldown, 2.14);
  assert.equal(stats.attributes.기량, null);
});

function attackFixture(observed?: number) {
  return mapCharacterResponse({
    apiVersion: 11,
    profile: {
      Stats: [
        {
          Type: "공격력",
          Value: "999,999",
          Tooltip:
            observed == null
              ? undefined
              : [
                  "기본 공격력 : <FONT>" +
                    observed.toLocaleString("en-US") +
                    "</FONT>",
                ],
        },
        { Type: "힘", Value: "2,621,912" },
        { Type: "원정대 힘", Value: "100" },
        { Type: "카드 힘", Value: "200" },
        { Type: "만찬 주스탯 증가율", Value: "1%" },
      ],
    },
    equipment: [
      { Type: "무기", Tooltip: "무기 공격력 +500,000<br>무기 공격력 +10%" },
      {
        Type: "상의",
        Tooltip:
          "힘 +2,000,000<br>민첩 +2,000,000<br>지능 +2,000,000<br>연마 효과<br>힘 +100<br>힘 +100<br>마력 효과<br>힘 +100",
      },
      {
        Type: "팔찌",
        Tooltip:
          "힘, 민첩, 지능 +200<br>무기 공격력 +10,000<br>공격 증폭력 +10,472",
      },
      {
        Type: "성물",
        Tooltip:
          "특수 효과<br>힘 +100<br>기본 공격력 +14,197<br>마력 위상<br>기본 공격력 +5.13%",
      },
    ],
    avatars: [{ Type: "무기", Grade: "전설" }],
    skills: [
      {
        Name: "적룡포",
        DamageGem: { Level: 8, Tooltip: "기본 공격력 +13.8%<br>피해량 +20%" },
      },
    ],
    arkGrid: {
      Slots: [
        {
          Name: "코어",
          Tooltip: "공격력 +3600<br>공격력 +5%<br>조건 충족 시 공격력 +40%",
          Gems: [{ IsActive: true, Tooltip: "공격력 +0.93%" }],
        },
      ],
      Effects: [{ Name: "공격력", Tooltip: "공격력 +0.93%" }],
    },
  });
}

test("equipment attack stacks distinct slot options and keeps precision through final floor", () => {
  const p = attackFixture();
  const normal = calculatePartTwo(p, p.gems);
  assert.equal(normal.settings.azenaMode, "auto");
  assert.equal(normal.detection.detected, null);
  assert.equal(normal.azena, false);
  assert.equal(normal.inputs!.companionPercent, 0);
  assert.equal(normal.estimate!.primary, (477 + 300 + 2000600) * 1.03);
  assert.equal(normal.estimate!.increase, 19.93);
  assert.equal(normal.attack, normal.estimate!.final);
  assert.equal(normal.apiAttack, 999999);
  p.partTwo = { companionPercent: 0.84, azenaMode: "on" };
  const changed = calculatePartTwo(p, [...p.gems, ...p.gems], true);
  assert.equal(changed.estimate!.primary, (477 + 300 + 2000600 + 6000) * 1.04);
  assert.ok(Math.abs(changed.estimate!.weapon - 561000) < 1e-6);
  assert.ok(Math.abs(changed.estimate!.increase - 20.77) < 1e-6);
  const reference = equipmentAttack(
    {
      ...changed.inputs!,
      equipmentPrimary: 2621912 / 1.01 - 477,
      expedition: 0,
      cards: 0,
      avatarPercent: 0,
      banquetPercent: 0,
      weaponFlat: 569078,
      weaponPercent: 0,
    },
    false,
  );
  assert.equal(reference.primary, 2621912);
  assert.ok(Math.abs(reference.base - 1082707.5584170632) < 1e-6);
  assert.equal(reference.final, 1150725);
  p.partTwo.attack = 123;
  assert.equal(calculatePartTwo(p, p.gems).attack, 123);
  const fallback = mapCharacterResponse(fixture);
  fallback.partTwo = { companionPercent: 0.84, azenaMode: "on" };
  assert.equal(calculatePartTwo(fallback, fallback.gems).attack, 123456);
});

test("Azena detection uses original equipment and gems and re-evaluates companion only", () => {
  const source = attackFixture();
  const inputs = calculatePartTwo(source, source.gems, true).inputs!;
  for (const enabled of [true, false]) {
    const observed = Math.floor(
      equipmentAttack({ ...inputs, companionPercent: 0.84 }, enabled).base,
    );
    const p = attackFixture(observed);
    assert.equal(calculatePartTwo(p, p.gems).detection.detected, null);
    p.partTwo = { companionPercent: 0.84 };
    p.equipment.find((e) => e.slot === "상의")!.growth!.lines = ["힘 +1000"];
    const simulated = calculatePartTwo(p, []);
    assert.equal(simulated.detection.detected, enabled);
    assert.equal(simulated.azena, enabled);
    assert.equal(simulated.inputs!.equipmentPrimary, 1300);
    p.partTwo.azenaMode = enabled ? "off" : "on";
    assert.equal(calculatePartTwo(p, p.gems).azena, !enabled);
    p.partTwo.azenaMode = "auto";
    assert.equal(calculatePartTwo(p, p.gems).azena, enabled);
  }
  const ambiguous = { ...inputs, weaponFlat: 1, equipmentPrimary: 1e10 };
  assert.equal(
    detectAzena(Math.floor(equipmentAttack(ambiguous, true).base), ambiguous)
      .detected,
    null,
  );
});

test("per-character attack settings persist only companion and mode, old saves default to auto", (t) => {
  const records = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => records.set(key, value),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  saveAttackSettings(" Alpha ", { companionPercent: 0.84, azenaMode: "off" });
  assert.deepEqual(loadAttackSettings("alpha"), {
    companionPercent: 0.84,
    azenaMode: "off",
  });
  assert.deepEqual(loadAttackSettings("beta"), {
    companionPercent: undefined,
    azenaMode: "auto",
  });
  saveAttackSettings("beta", { azenaMode: "on" });
  assert.equal(loadAttackSettings("beta").azenaMode, "on");
  saveAttackSettings("Alpha", {});
  assert.equal(loadAttackSettings("alpha").azenaMode, "auto");
});

test("profile level and aggregate strength never substitute for component values", () => {
  const p = attackFixture();
  p.stats = [["힘", "2621912"]];
  p.raw.profile!.Stats = [
    {
      Type: "힘",
      Value: "2621912",
      Tooltip: ["원정대 레벨 300", "카드 도감 효과 : +300", "만찬 +2%"],
    },
  ];
  const inputs = calculatePartTwo(p, p.gems, true).inputs!;
  assert.equal(inputs.expedition, 0);
  assert.equal(inputs.cards, 300);
  assert.equal(inputs.banquetPercent, 2);
  assert.equal(calculatePartTwo(p, p.gems, false).inputs!.banquetPercent, 0);
});

import { createRotation } from "../../src/domain/combat/part-two-cycle.ts";
import { resolveGlavierSkillCooldown } from "../../src/domain/skill/glavier-skill-catalog.ts";

// Synthetic fixture, containing only mechanics and public/user-provided values.
function bossFixture() {
  const p = mapCharacterResponse({
    apiVersion: 11,
    profile: {
      Stats: [
        {
          Type: "기량",
          Value: "1179",
          Tooltip: ["적에게 주는 피해가 33.75% 증가합니다."],
        },
        {
          Type: "특화",
          Value: "1835",
          Tooltip: ["집중 스킬의 피해량이 110.25% 증가합니다."],
        },
        {
          Type: "치명",
          Value: "76",
          Tooltip: ["치명타 적중률이 2.72% 증가합니다."],
        },
        {
          Type: "신속",
          Value: "577",
          Tooltip: [
            "공격 속도가 9.91% 증가합니다.",
            "이동 속도가 9.91% 증가합니다.",
          ],
        },
        {
          Type: "공격력",
          Value: "1116539",
          Tooltip: ["힘 등을 기반으로 증가한 기본 공격력은 1081393 입니다."],
        },
      ],
    },
    equipment: [
      {
        Type: "반지",
        Tooltip: [
          "마력 주입 효과",
          "스킬 위력 +1.02%",
          "스킬 위력 +1.02%",
          "스킬 위력 +9.27%",
          "스킬 피해 +0.70%",
          "스킬 피해 +0.70%",
          "스킬 피해 +7.16%",
          "숙련도 +14",
          "극대화 +63",
        ].join("<br>"),
      },
    ],
    skills: [
      {
        Name: "적룡포",
        Level: 14,
        DamageGem: { Level: "Lv.11", Tooltip: "피해량 48% 증가" },
        HasteGem: {
          Level: "Lv.10",
          Tooltip: "재사용 대기시간 24% 감소<br>스킬 시전 속도 10% 증가",
        },
      },
      {
        Name: "적룡필살",
        Level: 1,
        Tripods: [{ Name: "관통 필살", IsSelected: true }],
      },
    ],
    engravings: {
      Effects: [
        {
          Name: "원한",
          Description:
            "보스 및 레이드 몬스터에게 주는 피해가 21.75% 증가하지만, 받는 피해가 20% 증가한다.",
        },
        {
          Name: "기습의 대가",
          Description:
            "적에게 주는 피해가 12.35% 증가하며, 백어택 성공 시 피해량이 추가로 15.00% 증가한다.",
        },
        {
          Name: "돌격대장",
          Description:
            "이동속도 증가량의 49.90% 만큼 적에게 주는 피해량이 증가한다.",
        },
        {
          Name: "마나 효율 증가",
          Description:
            "마나 회복 속도가 20% 증가하며, 마나를 사용하는 스킬이 적에게 주는 피해가 16.75% 증가한다.",
        },
        {
          Name: "저주받은 인형",
          Description: "적에게 주는 피해가 22.25% 증가한다.",
        },
      ].map((e) => ({ ...e, EnhanceLevel: 7 })),
    },
    arkPassive: {
      Styles: [
        "절정 I",
        "절정 II",
        "절정 III",
        "강력한 찌르기",
        "연가심공",
        "전환난무",
      ].map((Name) => ({ Name, IsLearned: true })),
    },
    arkGrid: {
      Slots: [
        "적룡연격",
        "집중 강화",
        "한 점 돌파",
        "현란한 공격",
        "불타는 일격",
        "구원",
      ].map((Name, i) => ({ Name, Point: i === 0 ? 18 : 20 })),
      Effects: [
        { Name: "추가 피해", Tooltip: "추가 피해 +4.68%" },
        { Name: "공격력", Tooltip: "공격력 +3.25%" },
        {
          Name: "보스 피해",
          Tooltip: "보스 등급 이상 몬스터에게 주는 피해 +6.82%",
        },
      ],
    },
  });
  p.partTwo = {
    baseAttack: 1082707,
    attackCore20: true,
    species: 7.17,
    switchSeconds: 0,
    moveSpeed: 124.91,
  };
  return p;
}
function v11Hit(
  name: string,
  tripods: string[],
  p = bossFixture(),
  level = 14,
) {
  const c = calculatePartTwo(p, p.gems);
  return calculateSingleSkillDamage({
    partTwo: c.combatRules,
    base: { primaryStat: 6, weaponAttack: 1, criticalRate: c.crit / 100 },
    effects: [],
    leapEffects: [
      { name: "풀려난 힘", level: 5 },
      { name: "내지르기", level: 3 },
    ],
    snapshot: {
      ...c.skillModifiers,
      finalAttackPower: c.attack!,
      criticalDamageMultiplier: c.critDamage / 100,
      commonEnemyDamageMultiplier: c.enemyMultiplier,
      additionalDamageMultiplier: 1 + c.additional / 100,
      specificTypeDamageMultiplier: 1 + (c.species ?? 0) / 100,
    },
    skill: {
      name,
      level: name === "적룡필살" || name === "맹룡난무" ? 1 : level,
      selectedTripodNames: tripods,
      damageGemPercent: c.skillGems[name]?.damage,
    },
  });
}
test("v11 API contributions, attack experiment and conditional boss damage", () => {
  const p = bossFixture(),
    c = calculatePartTwo(p, p.gems);
  assert.equal(c.attack, 1150725);
  assert.equal(c.apiAttack, 1116539);
  assert.equal(c.critDamage, 270);
  assert.equal(c.additional.toFixed(2), "30.85");
  assert.equal(c.skill, 23.82);
  assert.equal(p.gems[0].level, 11);
  assert.deepEqual(c.skillGems.적룡포, {
    damage: 48,
    cooldown: 24,
    castSpeed: 10,
  });
  const hit = v11Hit("적룡포", ["반응 속도", "파괴하는 창", "약점 포착"]);
  const back = hit.scenarios[2],
    roll = back.rolls!;
  assert.equal(hit.combat.stages.defenseMultiplier, 0.46);
  assert.equal((roll.reference / 1e8).toFixed(4), "41.8505");
  assert.ok(Math.abs(back.averageDamage / roll.reference - 1.0161) < 1e-10);
  assert.ok(
    Math.abs(roll.reference / hit.scenarios[0].rolls!.reference - 1.05 * 1.15) <
      1e-10,
  );
  assert.equal(roll.normal[0], roll.reference * 0.9577);
  assert.equal(roll.maximized[1], roll.reference * 1.55);
  p.partTwo = { ...p.partTwo, outgoing: 5 };
  const manual = calculatePartTwo(p, p.gems);
  p.partTwo.nonBoss = true;
  const non = calculatePartTwo(p, p.gems);
  assert.equal(non.skill, 19.87);
  assert.ok(
    Math.abs(
      manual.enemyMultiplier / non.enemyMultiplier -
        (1.2175 * 1.0682 * 1.0298 * 1.2382) / 1.1987,
    ) < 1e-9,
  );
  assert.notEqual(
    v11Hit("적룡포", ["약점 포착"], p).combat.stages.defenseMultiplier,
    0.46,
  );
});
test("v11 hyper tripods are independent of legacy leap and applied once", () => {
  const p = bossFixture();
  const hit = v11Hit(
    "적룡필살",
    p.skills[1].tripods.map((t) => t.name),
  );
  assert.equal(hit.scenarios[2].criticalRate, 1);
  assert.equal(hit.awakeningDamageMultiplier, 1.15 * 1.2);
  assert.equal((hit.scenarios[2].rolls!.reference / 1e8).toFixed(4), "83.4123");
  assert.equal(
    v11Hit("적룡필살", ["내지르기"]).awakeningDamageMultiplier,
    1.15 * 1.75,
  );
  const slam = v11Hit("맹룡난무", ["강인한 타격"]);
  assert.equal(slam.awakeningDamageMultiplier, 1.15 * 1.75);
  assert.equal(slam.scenarios[0].rolls!.hits.length, 3);
  assert.equal(
    v11Hit("맹룡난무", ["최후의 판단"]).awakeningDamageMultiplier,
    1.15 * 1.9,
  );
  for (const [skillName, cooldown] of [
    ["적룡필살", 49],
    ["맹룡난무", 45],
    ["선풍참혼", 10],
    ["철량추", 6],
  ] as const)
    assert.equal(
      resolveGlavierSkillCooldown({
        skillName,
        partTwo: true,
        selectedTripodNames: ["빠른 준비"],
      })?.cooldownSeconds,
      cooldown,
    );
});
test("rotation spends 3 marked uses, gates X by switch, shortens remaining focus cooldown only", () => {
  const rules = calculatePartTwo(bossFixture(), []).combatRules;
  const cast = createRotation(rules);
  cast("적룡포", false, [], 0, 20);
  cast("적룡필살", false, [], 0, 49);
  assert.equal(cast("반월섬", true, [], 5, 1).fate, true);
  assert.equal(cast("청룡진", true, [], 6, 1).active, false);
  assert.equal(cast("적룡포", false, [], 10, 20).delay, 1);
  const last = cast("적룡필살", false, [], 11, 49);
  assert.equal(last.delay, 38);
  assert.equal(last.fate, true);
  assert.equal(cast("굉열파", false, [], 12, 1).fate, false);
  assert.equal(cast("굉열파", false, [], 21, 1).weakness, false);
  assert.equal(cast("적룡포", true, [], 22, 20).trigger, true);
  const other = createRotation({ ...rules, focus: 13 });
  assert.equal(other("청룡진", true, ["약점 공략"], 0, 1).trigger, false);
  assert.equal(other("적룡포", false, [], 23, 1).weakness, true);
  assert.equal(other("적룡포", false, [], 24, 1).weakness, false);
});
test("core thresholds follow equipped tooltip and do not multiply a manual final attack", () => {
  const p = bossFixture();
  p.arkGrid.cores[5] = {
    ...p.arkGrid.cores[5],
    name: "공격",
    point: 17,
    tooltip:
      "[10P] 공격력이 900 증가한다.<br>[14P] 공격력이 0.55% 증가한다.<br>[17P] 공격력이 1.65% 증가하고, 추가로 2700 증가한다.<br>[18P] 공격력이 0.16% 증가한다.",
  };
  p.arkGrid.cores[3].tooltip =
    "[17P] 적에게 주는 피해가 1.50% 추가로 증가하고, 치명타 시 적에게 주는 피해가 1.10% 추가로 증가한다.";
  p.partTwo = { attack: 1150725 };
  const c = calculatePartTwo(p, []);
  assert.equal(c.attack, 1150725);
  assert.equal(c.attackModifiers.flat, 3600);
  assert.equal(c.attackModifiers.percent, 5.45);
  assert.equal(c.chaos.normalChaos.toFixed(2), "2.48");
});

test("v11 gem levels are slot specific and keep source profile unchanged", () => {
  const p = bossFixture();
  p.partTwo = {};
  for (const choice of gemChoices) {
    const gems = selectGem(
      selectGem([], "적룡포", "피해", choice.level),
      "적룡포",
      "가속",
      choice.level,
    );
    const c = calculatePartTwo(p, gems);
    assert.deepEqual(c.skillGems.적룡포, {
      damage: choice.damage,
      cooldown: choice.cooldown,
      castSpeed: 10,
    });
    assert.equal(c.gemPercent, choice.base * 2);
  }
  const gems = selectGem(p.gems, "적룡포", "피해", 12);
  assert.equal(gems.length, 2);
  assert.equal(p.gems[0].level, 11);
  const c = calculatePartTwo(p, gems);
  assert.equal(c.skillGems.적룡포.damage, 50);
  assert.equal(c.gemPercent, 2.8);
  assert.ok(c.attack! > 1116539);
  const restored = selectGem(gems, "적룡포", "피해", 11, p.gems);
  assert.equal(calculatePartTwo(p, restored).attack, 1116539);
  assert.equal(
    calculatePartTwo(p, selectGem(gems, "적룡포", "가속", 0)).skillGems.적룡포
      .cooldown,
    undefined,
  );
  let full: typeof gems = [];
  for (let i = 0; i < 11; i++) full = selectGem(full, String(i), "피해", 10);
  assert.equal(selectGem(full, "더", "가속", 12).length, 11);
  assert.equal(selectGem(full, "0", "피해", 12).at(-1)?.level, 12);
});
test("v11 stage and slot reproduce the five final engraving effects exactly once", () => {
  const p = bossFixture();
  const before = calculatePartTwo(p, p.gems);
  p.engravingDetails = p.engravingDetails.map((x) =>
    setEngravingStage(
      x,
      4,
      ["기습의 대가", "저주받은 인형"].includes(x.name) ? 7 : 1,
    ),
  );
  const after = calculatePartTwo(p, p.gems);
  assert.equal(after.enemyMultiplier, before.enemyMultiplier);
  assert.equal(after.combatRules.back, 1.15);
  assert.equal(after.combatRules.mana, 1.1675);
  assert.equal(after.combatRules.speedRate, 0.499);
  const grudge = p.engravingDetails.find((x) => x.name === "원한")!;
  assert.match(setEngravingStage(grudge, 0, 0).description!, /18\.00%/);
  assert.match(setEngravingStage(grudge, 4, 7).description!, /26\.25%/);
  const ambush = p.engravingDetails.find((x) => x.name === "기습의 대가")!;
  assert.match(setEngravingStage(ambush, 2, 2).description!, /7\.55%/);
  const raid = p.engravingDetails.find((x) => x.name === "돌격대장")!;
  assert.match(setEngravingStage(raid, 4, 7).description!, /61\.15%/);
  assert.equal(setEngravingStage(grudge, 4, 8), grudge);
});
test("v11 red dragon uses the selected level without a new API lookup", () => {
  const results = [11, 12, 13, 14].map((level) =>
    v11Hit(
      "적룡포",
      ["반응 속도", "파괴하는 창", "약점 포착"],
      bossFixture(),
      level,
    ),
  );
  assert.deepEqual(
    results.map((h) => h.motionConstant),
    [4777, 4779, 4780, 4781],
  );
  assert.deepEqual(
    results.map((h) => h.motionMultiplier),
    [28.21362483104819, 29.6243060726006, 30.72040539728682, 31.70345837],
  );
  const values = results.map((x) => x.scenarios[2].rolls!.reference);
  assert.ok(values.every((v, i) => !i || v > values[i - 1]));
  assert.deepEqual(
    values.map((n) => (n / 1e8).toFixed(2)),
    ["37.24", "39.11", "40.55", "41.85"],
  );
});

import {
  editGrowth,
  readGrowth,
  amplification,
  gearBase,
  phasePercent,
  magicValue,
  polishTable,
  primary,
} from "../../src/domain/character/part-two-growth.ts";
function growthFixture() {
  return mapCharacterResponse({
    apiVersion: 11,
    profile: {
      Stats: [
        {
          Type: "공격력",
          Value: "1116539",
          Tooltip: ["기본 공격력은 1081393 입니다."],
        },
      ],
    },
    equipment: [
      {
        Type: "무기",
        Grade: "고대",
        Tooltip:
          "아이템 레벨 1815 (티어 4)<br>기본 효과<br>무기 공격력 +141933<br>[재련] 25단계<br>공격 증폭력 +2679",
      },
      {
        Type: "상의",
        Grade: "고대",
        Tooltip:
          "아이템 레벨 1800 (티어 4)<br>기본 효과<br>힘 +145722<br>[재련] 23단계<br>공격 증폭력 +774",
      },
      {
        Type: "성물",
        Grade: "고대",
        Tooltip: [
          "아이템 레벨 1820 (티어 4)",
          "기본 효과",
          "무기 공격력 +140288",
          "[마력 주입] 위상 5단계",
          "위상 기본 효과",
          "기본 공격력 +0.93%",
          "마력 주입 효과",
          "스킬 위력 +1.77%",
          "힘 / 민첩 / 지능 +5440",
          "스킬 피해 +2.40%",
          "[연마] 3단계",
          ...Array(3).fill("기본 공격력 +960"),
        ].join("<br>"),
      },
      ...[1800, 1820].map((level) => ({
        Type: "귀걸이",
        Grade: "고대",
        Tooltip:
          "아이템 레벨 " +
          level +
          " (티어 4)<br>기본 효과<br>힘 +" +
          gearBase("귀걸이", level)!.value +
          "<br>[마력 주입] 위상 1단계<br>마력 주입 효과<br>스킬 피해 +0.50%",
      })),
    ],
  });
}
test("2부 보구 5→9위상 환산은 부위 기본 효과와 세 줄을 한 번씩 적용하고 원본을 유지한다", () => {
  const p = growthFixture(),
    i = p.equipment.findIndex((e) => e.slot === "성물"),
    item = p.equipment[i];
  const before = calculatePartTwo(p, []);
  assert.equal(before.inputs!.baseFlat, 2880);
  assert.equal(before.phasePercent, 0.93);
  assert.equal(readGrowth(item).polish.length, 3);
  const next = (p.equipment[i] = editGrowth(item, { type: "phase", level: 9 }));
  assert.deepEqual(
    readGrowth(next).magic.map((x) => x.value),
    [2.44, 7480, 3.3],
  );
  assert.equal(readGrowth(next).phaseBonus?.value, 1.86);
  const after = calculatePartTwo(p, []);
  assert.equal(after.phasePercent, 1.86);
  assert.equal(
    after.inputs!.equipmentPrimary - before.inputs!.equipmentPrimary,
    2040,
  );
  assert.equal(after.attackSource, "장비 변경 추정");
  assert.ok(after.attack! > before.attack! && after.skill! > before.skill!);
  assert.equal(readGrowth(item).phase, 5);
  p.equipment[i] = editGrowth(next, { type: "phase", level: 5 });
  assert.equal(calculatePartTwo(p, []).attack, before.attack);
  p.equipment[i] = next;
  p.partTwo = { attack: 123, skill: 20 };
  assert.equal(calculatePartTwo(p, []).attack, 123);
  assert.equal(calculatePartTwo(p, []).skill, 20);
});
test("2부 재련·아이템 레벨과 연마 줄 변경을 독립적으로 계산한다", () => {
  const p = growthFixture(),
    i = p.equipment.findIndex((e) => e.slot === "상의"),
    item = p.equipment[i];
  assert.equal(readGrowth(item).honing, 23);
  const before = calculatePartTwo(p, []);
  let next = editGrowth(item, { type: "honing", level: 24 });
  next = editGrowth(next, { type: "level", level: 1820 });
  for (let index = 0; index < 3; index++)
    next = editGrowth(next, {
      type: "polish",
      index,
      name: index === 2 ? "극대화" : "기본 공격력",
      rank: 6,
    });
  p.equipment[i] = next;
  const after = calculatePartTwo(p, []);
  assert.equal(after.inputs!.amplification, 2679 + 832);
  assert.equal(
    after.inputs!.equipmentPrimary - before.inputs!.equipmentPrimary,
    162961 - 145722,
  );
  assert.equal(after.inputs!.baseFlat - before.inputs!.baseFlat, 1200);
  assert.equal(after.rawStats.극대화, 15);
  assert.ok(after.attack! > before.attack!);
  assert.equal(next.growth?.polishing, 3);
  assert.equal(
    editGrowth(next, { type: "polish", index: 2, name: "", rank: 0 }).growth
      ?.polishing,
    2,
  );
  assert.equal(polishTable("성물", 2).숙련도?.[6], 45);
  assert.equal(polishTable("성물", 2)[primary], undefined);
  assert.equal(gearBase("성물", 1810)?.estimated, true);
  assert.equal(amplification("무기", 24)?.estimated, true);
  assert.equal(amplification("무기", 2), null);
});
test("2부 같은 종류의 장신구를 따로 변경하고 미확인 등급은 유지한다", () => {
  const p = growthFixture(),
    i = p.equipment.findIndex((e) => e.slot === "귀걸이"),
    item = p.equipment[i];
  assert.equal(phasePercent("귀걸이", 9), 0.62);
  assert.equal(phasePercent("인장", 9), 1.86);
  assert.equal(phasePercent("인장", 12), null);
  assert.equal(magicValue("귀걸이", "스킬 피해", 4, 11), 1.25);
  assert.equal(
    editGrowth(item, { type: "magic", index: 0, name: primary, rank: 4 }),
    item,
  );
  p.stats.push(["스킬 피해", "20%"]);
  const next = (p.equipment[i] = editGrowth(item, {
    type: "phase",
    level: 11,
  }));
  assert.equal(readGrowth(next).phaseBonus?.value, 0.78);
  assert.equal(readGrowth(p.equipment[i + 1]).phase, 1);
  assert.equal(calculatePartTwo(p, []).skill, 20.75);
  p.equipment[i] = editGrowth(next, {
    type: "magic",
    index: 0,
    name: "스킬 피해",
    rank: 2,
  });
  assert.equal(readGrowth(p.equipment[i]).magic[0].value, 0.35);
  assert.equal(calculatePartTwo(p, []).skill, 19.85);
});

import {
  gridGemPercent,
  gridGems,
  setGridGem,
  setGridCore,
  gridSlots,
} from "../../src/domain/combat/part-two-grid.ts";

test("2부 젬은 120레벨까지 계산하고 전투정보실 합산값의 소수점 절사를 재현한다", () => {
  const profiles = [
    [
      [58, 4.68],
      [60, 3.25],
      [63, 6.82],
    ],
    [
      [60, 4.85],
      [39, 2.11],
      [63, 6.82],
    ],
    [
      [16, 1.29],
      [21, 1.13],
      [5, 0.54],
    ],
    [
      [60, 4.85],
      [53, 2.87],
      [25, 2.7],
    ],
    [
      [1, 0.08],
      [21, 1.13],
      [1, 0.1],
    ],
    [
      [61, 4.93],
      [68, 3.68],
      [11, 1.19],
    ],
    [
      [30, 2.42],
      [53, 2.87],
      [85, 9.2],
    ],
  ];
  for (const rows of profiles)
    rows.forEach(([level, value], i) =>
      assert.equal(gridGemPercent(gridGems[i], level), value),
    );
  assert.deepEqual(
    gridGems.map((n) => gridGemPercent(n, 120)),
    [9.7, 6.5, 13],
  );
  assert.deepEqual(
    gridGems.map((n) => gridGemPercent(n, 0)),
    [0, 0, 0],
  );
});
function gridFixture() {
  const raw = structuredClone(bossFixture().raw);
  const grid = raw.arkGrid as {
    Effects: { Level?: number }[];
    Slots: { Grade?: string }[];
  };
  grid.Effects.forEach((x, i) => (x.Level = [58, 60, 63][i]));
  grid.Slots.forEach((x) => (x.Grade = "고대"));
  return mapCharacterResponse(raw);
}
test("2부 젬 합산 레벨은 API 공격력을 기준으로 바뀌고 원래 레벨에서는 조회값을 복구한다", () => {
  const p = gridFixture(),
    before = calculatePartTwo(p, p.gems);
  let next = setGridGem(p, "공격력", 120);
  const high = calculatePartTwo(next, p.gems);
  assert.equal(high.attackModifiers.percent, 6.5);
  assert.equal(high.attack, 1151684);
  assert.equal(high.attackSource, "그리드 변경 추정");
  assert.equal(next.partTwo?.useEstimate, p.partTwo?.useEstimate);
  next = setGridGem(next, "공격력", 60);
  assert.equal(calculatePartTwo(next, p.gems).attack, before.attack);
  assert.deepEqual(next.arkGrid, p.arkGrid);
  assert.equal(setGridGem(p, "공격력", 121), p);
  const boss = calculatePartTwo(setGridGem(p, "보스 피해", 120), p.gems);
  assert.ok(
    Math.abs(boss.enemyMultiplier / before.enemyMultiplier - 1.13 / 1.0682) <
      1e-10,
  );
  const add = calculatePartTwo(setGridGem(p, "추가 피해", 60), p.gems);
  assert.equal(add.additional.toFixed(4), "31.0625");
  p.partTwo = { attack: 123 };
  assert.equal(
    calculatePartTwo(setGridGem(p, "공격력", 0), p.gems).attack,
    123,
  );
});
test("2부 그리드 포인트·등급·종류를 변경해도 젬 합산은 독립이며 기존 코어 툴팁이 섞이지 않는다", () => {
  const p = gridFixture(),
    a = setGridCore(p, 5, { name: "공격" });
  assert.equal(calculatePartTwo(a, []).attackModifiers.flat, 3600);
  assert.equal(
    calculatePartTwo(a, []).attackModifiers.percent.toFixed(2),
    "5.93",
  );
  const rare = setGridCore(a, 5, { grade: "유물" });
  assert.equal(calculatePartTwo(rare, []).attackModifiers.flat, 2700);
  assert.equal(
    calculatePartTwo(setGridCore(a, 5, { point: 14 }), []).attackModifiers.flat,
    900,
  );
  assert.equal(
    calculatePartTwo(setGridCore(a, 5, { name: "구원" }), p.gems).attack,
    1116539,
  );
  assert.equal(
    calculatePartTwo(
      setGridCore(p, 3, { grade: "유물" }),
      [],
    ).chaos.normalChaos.toFixed(2),
    "2.18",
  );
  assert.equal(
    calculatePartTwo(setGridCore(p, 2, { grade: "유물" }), []).combatRules
      .strikeDamage,
    1.05,
  );
  const off = setGridCore(p, 0, { name: "" });
  assert.equal(gridSlots(off.arkGrid)[0], undefined);
  assert.equal(gridSlots(off.arkGrid)[1]?.name, "집중 강화");
  assert.equal(off.arkGrid.shorthand, null);
  assert.equal(
    setGridCore(off, 0, { name: "적룡연격" }).arkGrid.shorthand,
    "222",
  );
  assert.deepEqual(off.arkGrid.effects, p.arkGrid.effects);
  assert.equal(setGridCore(p, 2, { name: "공격" }), p);
});

test("2부 극대화는 스킬 타수와 관계없이 동일 확률의 평균만 한 번 적용한다", () => {
  for (const [name, tripods] of [
    ["적룡포", ["파괴하는 창", "약점 포착"]],
    ["굉열파", ["파괴하는 창", "공파섬"]],
    ["맹룡난무", ["강인한 타격"]],
  ] as const) {
    const p = gridFixture();
    const at = (maxChance: number) => {
      p.partTwo = { minRoll: 95.77, maxChance };
      return v11Hit(name, [...tripods], p).scenarios[0];
    };
    const low = at(0),
      high = at(100),
      average = at(3.5);
    assert.ok(average.averageDamage > 0);
    assert.ok(
      Math.abs(
        average.averageDamage /
          (0.965 * low.averageDamage + 0.035 * high.averageDamage) -
          1,
      ) < 1e-10,
    );
    const sum = average.rolls!.perHit.reduce((n, h) => n + h.expected, 0);
    assert.ok(Math.abs(sum / average.averageDamage - 1) < 1e-10);
  }
});
test("2부 질서 코어 교체는 기존 스킬별 배율과 공통 배율을 분리하고 222 효과를 중복하지 않는다", () => {
  const p = gridFixture();
  const red = (x: typeof p) =>
    v11Hit("적룡포", ["파괴하는 창", "약점 포착"], x);
  assert.deepEqual(red(p).arkGridOrder.appliedEffects, []);
  const start = setGridCore(setGridCore(p, 1, { name: "일점 집중" }), 1, {
    point: 16,
  });
  const full = setGridCore(start, 1, { point: 17 });
  const before = red(start),
    after = red(full);

  assert.ok(
    Math.abs(after.expectedDamage / before.expectedDamage - 1.23) < 1e-10,
  );
  assert.equal(after.arkGridOrder.appliedEffects.length, 2);
  assert.ok(
    Math.abs(
      v11Hit("굉열파", [], full).expectedDamage /
        v11Hit("굉열파", [], start).expectedDamage -
        1,
    ) < 1e-10,
  );
  const common = setGridCore(full, 1, { point: 18 });
  assert.ok(
    Math.abs(red(common).expectedDamage / after.expectedDamage - 1.002) < 1e-10,
  );
  const force = setGridCore(full, 0, { name: "적룡의 기운" });
  assert.equal(red(force).arkGridOrder.forceBackAttack, true);
  assert.equal(
    red(force).scenarios[0].averageDamage,
    red(force).scenarios[2].averageDamage,
  );
  const wrong = setGridCore(p, 2, { name: "연격 난무" });
  assert.equal(
    calculatePartTwo(wrong, []).skillModifiers.arkGridOrderSkillEffects.length,
    0,
  );
  const jeolje = {
    ...wrong,
    arkPassive: {
      ...wrong.arkPassive,
      title: "절제",
      styles: [{ ...p.arkPassive.styles![0], name: "절제 I" }],
    },
  };
  assert.equal(
    v11Hit("이연격", [], jeolje).arkGridOrder.cooldownFlatSeconds,
    10,
  );
});

test("2부 초각성 두 스킬의 API·수동·저장 보석을 무시한다", () => {
  const p = mapCharacterResponse({
    ...fixture,
    skills: ["적룡필살", "맹룡난무"].map((Name) => ({
      ...fixture.skills![0],
      Name,
    })),
  });
  assert.deepEqual(p.gems, []);
  const source = mapCharacterResponse(fixture);
  for (const name of ["적룡필살", "맹룡난무"]) {
    assert.deepEqual(selectGem([], name, "피해", 11), []);
    assert.deepEqual(selectGem([], name, "가속", 10), []);
    const stale = source.gems.map((g) => ({ ...g, skill: name }));
    const c = calculatePartTwo(p, stale);
    assert.equal(c.skillGems[name], undefined);
    assert.equal(c.gemPercent, 0);
  }
});
test("각인 교체는 슬롯을 유지하고 이전 효과와 중복을 제거한다", () => {
  const p = mapCharacterResponse(fixture);
  const first = setEngravingStage(p.engravingDetails[0], 4, 7);
  const old = [first];
  const swap = (name: string) => replaceEngraving(old, 0, name, old);
  const result = (name: string, manual = {}) =>
    calculatePartTwo(
      { ...p, engravingDetails: swap(name), partTwo: manual },
      p.gems,
    );
  const control = calculatePartTwo({ ...p, engravingDetails: [] }, p.gems);
  const mass = result("질량 증가");
  assert.equal(swap("질량 증가")[0].enhanceLevel, 7);
  assert.equal(mass.attackSpeed, control.attackSpeed - 10);
  assert.ok(
    Math.abs(mass.enemyMultiplier / control.enemyMultiplier - 1.2425) < 1e-10,
  );
  const ad = result("아드레날린");
  assert.equal(ad.crit, control.crit + 20);
  assert.equal(ad.attack, Math.round(control.attack! * 1.1038));
  assert.equal(
    result("아드레날린", { adrenalineStacks: 5 }).crit,
    control.crit,
  );
  assert.equal(
    result("아드레날린", { adrenalineStacks: 0 }).attack,
    control.attack,
  );
  const keen = result("예리한 둔기");
  assert.equal(keen.critDamage, control.critDamage + 65.15);
  assert.ok(
    Math.abs(keen.enemyMultiplier / control.enemyMultiplier - 0.98) < 1e-10,
  );
  assert.equal(
    result("예리한 둔기", { keenChance: 0 }).enemyMultiplier,
    control.enemyMultiplier,
  );
  assert.deepEqual(replaceEngraving(swap("아드레날린"), 0, "원한", old), old);
  const pair = [...old, ...swap("질량 증가")];
  assert.equal(replaceEngraving(pair, 0, "질량 증가", old), pair);
});
test("절제 전환은 코어와 고정 패시브를 교체하고 집중 스킬을 제외한다", () => {
  const p = bossFixture();
  const changed = changeCombatStyle(p, "절제");
  assert.equal(changed.arkGrid.cores[0].name, "연가일섬");
  assert.equal(changed.arkGrid.cores[0].point, p.arkGrid.cores[0].point);
  assert.equal(changed.arkGrid.cores[5].name, p.arkGrid.cores[5].name);
  assert.equal(p.arkGrid.cores[0].name, "적룡연격");
  assert.equal(fixedPassives(changed).length, 6);
  assert.equal(supportsStyleSkill("적룡필살", "절제"), false);
  assert.equal(supportsStyleSkill("연가비기", "절정"), false);
  assert.equal(supportsStyleSkill("맹룡난무", "절제"), true);
  const result = calculatePartTwo(changed, []);
  assert.equal(result.combatRules.yeonga, false);
  assert.equal(result.combatRules.yeongaSecret, 3);
  assert.equal(result.critDamage, 220);
  const off = calculatePartTwo(
    {
      ...changed,
      partTwo: { ...changed.partTwo, noMark: true, noYeongaBuff: true },
    },
    [],
  );
  assert.ok(
    Math.abs(result.enemyMultiplier / off.enemyMultiplier - 1.06) < 1e-10,
  );
  assert.equal(result.crit, off.crit + 20);
  const original = v11Hit("연가비기", [], changed, 1);
  changed.partTwo!.secretBonus = 0;
  const reduced = v11Hit("연가비기", [], changed, 1);
  assert.ok(
    Math.abs(
      original.scenarios[0].averageDamage / reduced.scenarios[0].averageDamage -
        3,
    ) < 1e-9,
  );
});
test("보스 보정과 장비 수동 합계는 기본값을 대체하고 영도 유효하다", () => {
  const p = bossFixture();
  const before = v11Hit("적룡포", [], p).scenarios[0].averageDamage;
  p.partTwo!.bossScale = 23;
  assert.equal(v11Hit("적룡포", [], p).scenarios[0].averageDamage, before / 2);
  p.partTwo = {
    bossScale: 0,
    equipmentPrimary: 100000,
    weaponFlat: 55555,
    amplification: 0,
    expedition: 1845,
    cards: 343,
    banquetPercent: 4,
    avatarPercent: 8,
    power: 12.5,
  };
  const c = calculatePartTwo(p, [], true);
  assert.equal(c.inputs?.cards, 343);
  assert.equal(c.inputs?.banquetPercent, 4);
  assert.equal(c.inputs?.amplification, 0);
  assert.equal(c.attack, c.estimate?.final);
  assert.equal(c.power, 12.5);
  assert.equal(v11Hit("적룡포", [], p).scenarios[0].averageDamage, 0);
});
