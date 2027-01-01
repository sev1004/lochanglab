import { GLAVIER_SKILL_BY_NAME, GLAVIER_SKILL_TRIPODS } from "../../src/data/generated/glavier-skill-data.ts";
import { buffWeight, cycleRate } from "../../src/domain/combat/part-two-cycle.ts";
import { settingDiff, skillDpsDiff } from "../../src/app/setting-diff.ts";
import { formatCombatPower } from "../../src/app/format-combat-power.ts";
import { combatPowerReference, simulateCombatPower } from "../../src/domain/combat/combat-power.ts";
import type {
  SavedSettingSnapshot,
  SavedSettingComparisonSummary,
} from "../../src/app/setting-types.ts";
import {
  gemChoices,
  selectGem,
  levelEquippedGems,
  replaceEngraving,
  setEngravingStage,
} from "../../src/domain/combat/part-two-loadout.ts";
import {
  detectAzena,
  inferGrowthBuffs,
  missingPrimaryRange,
  equipmentAttack,
} from "../../src/domain/combat/part-two-attack.ts";
import {
  loadAttackSettings,
  saveAttackSettings,
} from "../../src/lib/attack-settings.ts";

import {
  changeCombatStyle,
  ensureStyleFinisher,
  fixedPassives,
  supportsStyleSkill,
} from "../../src/domain/combat/part-two-style.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { mapCharacterResponse } from "../../src/domain/character/character-mapper.ts";
import { calculatePartTwo, petCorrection } from "../../src/domain/combat/part-two.ts";
import { calculateSingleSkillDamage } from "../../src/domain/combat/combat-engine.ts";
import { foodComparison, foodRequest } from "../../src/domain/combat/consult-food.ts";
import { fetchCharacterWithApiKey } from "../../src/lib/lostark-api/client.ts";
import type { CharacterApiResponse } from "../../src/types/lostark-api.ts";
import {
  clearLegacySettings,
  SIMULATOR_PREFIX,
} from "../../src/lib/simulator-storage.ts";

test("조회 전투력은 API 문자열과 숫자를 같은 형식으로 표시하고 누락값은 숨긴다", () => {
  for (const [CharacterClassName, CombatPower] of [["트레이서", "7,253.70"], ["창술사", 7253.7]] as const) {
    const character = mapCharacterResponse({ ...fixture, profile: { CharacterClassName, CombatPower } });
    assert.equal(formatCombatPower(character.apiCombatPower), "7,253.70");
  }
  assert.equal(formatCombatPower(0), "0.00");
  for (const missing of [null, undefined, " ", "-", "1,23", NaN]) {
    assert.equal(formatCombatPower(missing), null);
  }
});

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
            ArmoryProfile: {...fixture.profile,CharacterName:"test"},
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
      const baseline = hit({ ...calculatePartTwo(withStyles(), []), crit: stats.crit });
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

test("v11 learned switch crit stays active across turns and total overrides win", () => {
  const p = withStyles("전환 난무", "전환난무", "강력한 찌르기");
  assert.equal(calculatePartTwo(withStyles(), []).crit, 0);
  assert.equal(calculatePartTwo(p, []).crit, 4);
  const fixture = bossFixture();
  const c = calculatePartTwo(fixture, fixture.gems);
  assert.equal(c.crit.toFixed(2), "6.72");
  for (const counts of [true, false]) {
    const cast = createRotation(c.combatRules, counts);
    const tp = ["파괴하는 창"];
    for (const t of [0, 12, 40]) {
      if (t === 12) cast("반월섬", false, [], 11, 0);
      const hit = v11Hit("적룡포", tp, fixture, 14, cast("적룡포", false, tp, t, 0), c);
      assert.equal(hit.scenarios[0].rawCriticalRate.toFixed(4), "0.0672");
    }
  }
  p.stats.push(["치명타 적중률", "6.72%"]);
  assert.equal(calculatePartTwo(p, []).crit, 6.72);
  p.stats.pop();
  p.partTwo = { crit: 6.72, outgoing: 12.36 };
  const total = calculatePartTwo(p, []);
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
    2.1025 * // 특화 1835 인게임 집중 피해 +110.25%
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

test("상담은 무공 음식 대신 축복을 적용하고 신속 유지부터 0P까지 계산하되 속도 하한은 추천에만 쓴다",async()=>{
  const {freeChanges}=await import("../../src/domain/combat/free-optimizer.ts");
  const question="지금 세팅에서 무공 요리 대신에 공속 음식 먹으면서 신속을 낮추고 기량을 올리면 어느정도로 조율하는게 가장 이득이야?";
  const request=foodRequest(question)!;
  assert.equal(request.food,"blessing");
  assert.equal(request.from,"신속");
  assert.equal(request.to,"기량");
  assert.equal(request.points,undefined);
  const raw=attackFixture().raw;
  const names=["특화","신속","기량"];
  raw.profile!.Stats!.push(...names.map((Type,i)=>({Type,Value:String([1835,577,1179][i])})));
  raw.arkPassive={Stats:names.map((Name,i)=>({Name,Point:[16,5,11][i]}))};
  raw.engravings={Effects:[{Name:"마나 효율 증가",Grade:"유물",Level:4,EnhanceLevel:1,Description:"마나를 사용하는 스킬의 피해량이 16.75% 증가한다."}]};
  const profile=mapCharacterResponse(raw);
  profile.partTwo={food:"specialSkewer"};
  const changes=freeChanges(profile,new Set(),"절정",new Set());
  const {raidSpeedBonus}=await import("../../src/domain/combat/consult-speed.ts");
  const read=(p:typeof profile,policy={support:true,meal:true})=>{
    const s=calculatePartTwo(p,p.gems);
    const external=15+raidSpeedBonus(policy,0,0,s.selectedBanquet).bonus;
    return {food:s.food,banquet:s.selectedBanquet,attack:s.attack!,cooldown:s.cooldown,grid:"222",
      attackSpeed:s.attackSpeed+external,moveSpeed:s.moveSpeed+external,crit:s.crit,critDamage:s.critDamage,seconds:42,skills:[],
      dps:s.attack!*(1+(s.attributes.기량??0)/5000)};
  };
  const base=read(profile);
  const args={request,profile,question,base,changes,raid:{support:true,meal:true},signal:new AbortController().signal,
    inspect:(p:typeof profile,_c?:number,r?:{support:boolean;meal:boolean})=>read(p,r)};
  const result=await foodComparison(args);
  assert.ok("rows" in result);
  assert.deepEqual(result.rows.map(r=>r.label),["5 / 11","4 / 12","3 / 13","2 / 14","1 / 15","0 / 16"]);
  assert.match(result.answer,/변경안 중 최고 DPS.*0 \/ 16/);
  assert.ok(result.rows.every(r=>r.reading.food==="blessing" && r.reading.attack!<base.attack));
  assert.equal(result.rows[1].reading.attackSpeed.toFixed(2),"140.19");
  assert.equal(result.rows[1].reading.moveSpeed.toFixed(2),"137.19");
  assert.equal(profile.partTwo.food,"specialSkewer");
  assert.equal(profile.arkPassive.stats?.find(s=>s.name==="신속")?.level,5);
  assert.ok("error" in await foodComparison({...args,changes:[]}));
  assert.ok("error" in await foodComparison({...args,inspect:()=>base}));
  const fixed=await foodComparison({...args,question:question+" 마효증 대신 아드로 바꾸고 VIP 만찬에 서폿은 제외",
    request:{...request,points:2,banquet:"vip"},raid:{support:false,meal:true}});
  assert.ok("rows" in fixed);
  assert.equal(fixed.rows.length,1);
  assert.equal(fixed.rows[0].reading.banquet,5);
  assert.equal(fixed.rows[0].label,"3 / 13");
  assert.equal(fixed.rows[0].profile.engravingDetails[0].name,"아드레날린");
  assert.equal(fixed.rows[0].profile.engravingDetails[0].enhanceLevel,1);
  assert.equal(fixed.rows[0].reading.moveSpeed.toFixed(2),"127.47");
  assert.doesNotMatch(fixed.answer,/136%|기준에 미달/);
  assert.equal(foodRequest("질증 대신 아드로 교체할까?"),undefined);
});

test("equipment attack combines slot options before truncating displayed stats", () => {
  const p = attackFixture();
  const normal = calculatePartTwo(p, p.gems);
  assert.equal(normal.settings.azenaMode, "auto");
  assert.equal(normal.detection.detected, null);
  assert.equal(normal.azena, false);
  assert.equal(normal.inputs!.companionPercent, 0);
  assert.equal(
    normal.estimate!.primary,
    Math.floor((477 + 300 + 2000600) * 1.03),
  );
  assert.equal(normal.estimate!.increase, 19.93);
  assert.equal(normal.attack, normal.estimate!.final);
  assert.equal(normal.apiAttack, 999999);
  p.partTwo = { companionPercent: 0.84, azenaMode: "on" };
  const changed = calculatePartTwo(p, [...p.gems, ...p.gems], true);
  assert.equal(
    changed.estimate!.primary,
    Math.floor((477 + 300 + 2000600 + 6000) * 1.04),
  );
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
    moveSpeed: 124.91,
  };
  return p;
}
function v11Hit(
  name: string,
  tripods: string[],
  p = bossFixture(),
  level = 14,
  cast?: ReturnType<ReturnType<typeof createRotation>>,
  c = calculatePartTwo(p, p.gems),
) {
  return calculateSingleSkillDamage({
    cast,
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
  canMaximizeGear,
  maximizeOptions,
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
function powerFixture() {
  const raw = growthFixture().raw;
  return mapCharacterResponse({
    ...raw,
    profile: { ...raw.profile, CombatPower: "10,000.00", CharacterClassName: "창술사",
      Stats: [...raw.profile!.Stats!, { Type: "신속", Value: "577" }, { Type: "기량", Value: "1,179" }] },
    skills: [{ Name: "적룡포", Level: 14, DamageGem: { Level: 10, Tooltip: "피해량 44% 증가" } }],
    engravings: { Effects: [{ Name: "원한", Grade: "유물", Level: 4, EnhanceLevel: 1 }] },
  });
}

test("전투력은 같은 단계 딜 각인 교체, 특성 재배분, 전투 도핑과 독립적이다", () => {
  const p = powerFixture();
  const ref = combatPowerReference(p);
  assert.equal(simulateCombatPower(p)?.projected, 10000);
  p.engravingDetails[0].name = "아드레날린";
  p.partTwo = { swiftness: 477, prowess: 1279, food: "specialSkewer", banquetPercent: 5, attack: 9999999 };
  assert.equal(simulateCombatPower(p)?.projected, 10000);
  p.engravingDetails[0] = setEngravingStage(p.engravingDetails[0], 4, 7);
  const expected = Math.round(1000000 * 1.2325 / 1.1875) / 100;
  assert.equal(simulateCombatPower(p, p.gems, ref)?.projected, expected);
  assert.equal(simulateCombatPower(p)?.projected, expected);
  p.partTwo.missingPet = "특화";
  assert.ok(simulateCombatPower(p)!.projected! > expected);
  p.apiCombatPower = null;
  assert.equal(simulateCombatPower(p), null);
});

test("보석 레벨은 보석 점수와 기본공에 각각 한 번 반영되고 원복된다", () => {
  const p = powerFixture();
  const upgraded = levelEquippedGems(p.gems, 12);
  const expected = 10000 * (1.0719 / 1.061) * (103.53 / 103.13);
  assert.equal(simulateCombatPower(p, upgraded)?.projected, Math.round(expected * 100) / 100);
  assert.equal(simulateCombatPower(p, levelEquippedGems(upgraded, 10))?.projected, 10000);
  assert.ok(simulateCombatPower(p, [])!.projected! < 10000);
});

test("전투력에 장비와 아크그리드를 곱하고 원본 점수에는 변경을 누적하지 않는다", () => {
  const p = powerFixture();
  const item = p.equipment.find(i => i.slot === "성물")!;
  const gear = {...p, equipment: p.equipment.map(i => i === item ? editGrowth(i, { type: "phase", level: 9 }) : i)};
  const power = simulateCombatPower(gear)!;
  assert.ok(power.projected !== null && power.projected > 10000);
  assert.deepEqual(power.changes.map(x => x.name), ["공격력", "연마·마력 주입"]);
  const grid = setGridGem(p, "보스 피해", 120);
  assert.equal(simulateCombatPower(grid)?.projected, 11300);
  const core = setGridCore(grid, 3, { name: "현란한 공격", grade: "고대", point: 20 });
  assert.equal(simulateCombatPower(core)?.projected, 11774.6);
  assert.equal(simulateCombatPower(p)?.projected, 10000);
});

test("전투력은 마력 주입의 위상과 등급 원값에 35%를 적용하고 한 줄씩 버린다", () => {
  const p = powerFixture();
  const slot = p.equipment.findIndex(i => i.slot === "성물");
  // 5위상 상급 111 × 1.60 × 1.35 → 239bp. 177 × 1.35 would give 238bp.
  const change = (index: number, name: string, rank: number) => {
    p.equipment[slot] = editGrowth(p.equipment[slot], { type: "magic", index, name, rank });
  };
  change(0, "스킬 피해", 3);
  assert.equal(simulateCombatPower(p)?.projected, Math.round(1e6 * 10517 / 10579) / 100);
  change(0, "스킬 위력", 3);
  assert.equal(simulateCombatPower(p)?.projected, 10000);
  change(2, "스킬 위력", 3);
  assert.equal(simulateCombatPower(p)?.projected, Math.round(1e6 * 10578 / 10579) / 100);
  p.equipment[slot] = editGrowth(p.equipment[slot], {
    type: "magic", index: 0, name: "스킬 위력", rank: 3, amount: 9.99,
  });
  assert.equal(simulateCombatPower(p)?.projected, null);
});

test("동료 조회 보정은 기준에 포함하고 추가 성장은 편집본의 기본공에만 합산한다", () => {
  const p = powerFixture();
  const lookup = calculatePartTwo(p, p.gems);
  p.partTwo = { companionPercent: 0.84 };
  const original = calculatePartTwo(p, p.gems);
  assert.equal(original.attack, lookup.attack);
  const ref = combatPowerReference(p);
  assert.equal(simulateCombatPower(p)?.projected, 10000);
  p.partTwo.companionGrowthPercent = 0.10;
  const edited = calculatePartTwo(p, p.gems);
  assert.ok(Math.abs(edited.inputs!.companionPercent - 0.94) < 1e-9);
  assert.ok(edited.attack! > original.attack!);
  assert.equal(edited.attack, original.attack! + Math.round(1081393 * 0.10 / 103.97));
  const power = simulateCombatPower(p, p.gems, ref);
  assert.equal(power?.projected, Math.round(1e6 * 104.07 / 103.97) / 100);
  assert.deepEqual(simulateCombatPower(p), power);
  const upgraded = levelEquippedGems(p.gems, 12);
  assert.equal(simulateCombatPower(p, upgraded)?.projected,
    Math.round(1e6 * (1.0719 / 1.061) * (104.47 / 103.97)) / 100);
  p.partTwo.companionGrowthPercent = 0;
  assert.equal(simulateCombatPower(p)?.projected, 10000);
  assert.equal(calculatePartTwo(p, p.gems).attack, original.attack);
});

test("보주 고정 점수는 효과 배율에서 빼고 미확인 보주는 계산을 보류한다", () => {
  const p = powerFixture();
  p.raw.equipment!.push({ Type: "보주", Name: "운율의 파도 보주", Tooltip: "최대 낙원력 : 1,000,000" });
  const grid = setGridGem(p, "보스 피해", 120);
  assert.equal(simulateCombatPower(grid)?.projected, 11298.13);
  grid.raw.equipment!.at(-1)!.Name = "미확인";
  assert.equal(simulateCombatPower(grid)?.projected, null);
});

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
test("2부 연마와 레벨을 연결하고 재련 단계는 별도로 유지한다", () => {
  const p = growthFixture(),
    i = p.equipment.findIndex((e) => e.slot === "상의"),
    item = p.equipment[i];
  assert.equal(readGrowth(item).honing, 23);
  const before = calculatePartTwo(p, []);
  let next = editGrowth(item, { type: "honing", level: 24 });
  next = editGrowth(next, { type: "polishing", level: 4 });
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
  assert.equal(next.growth?.polishing, 4);
  assert.equal(readGrowth(next).polish.length, 3);
  next = editGrowth(next, { type: "polishing", level: 3 });
  assert.equal(next.itemLevel, "1815");
  assert.equal(
    editGrowth(next, { type: "polish", index: 2, name: "", rank: 0 }).growth
      ?.polishing,
    2,
  );
  assert.equal(polishTable("성물", 2).숙련도?.[6], 45);
  assert.equal(polishTable("성물", 2)[primary], undefined);
  assert.equal(
    gearBase("성물", 1810)?.value,
    Math.floor(62370 * 1.15 ** (135 / 25)),
  );
  assert.equal(amplification("무기", 24)?.value, 2499);
  assert.equal(amplification("무기", 2)?.value, 141);
});
test("2부 같은 종류의 장신구를 따로 변경하고 기본 공격력 상 등급을 환산한다", () => {
  const p = growthFixture(),
    i = p.equipment.findIndex((e) => e.slot === "귀걸이"),
    item = p.equipment[i];
  assert.equal(phasePercent("귀걸이", 9), 0.62);
  assert.equal(phasePercent("인장", 9), 1.86);
  assert.equal(phasePercent("인장", 12), null);
  assert.equal(magicValue("귀걸이", "스킬 피해", 4, 11), 1.25);
  assert.equal(
    readGrowth(
      editGrowth(item, {
        type: "magic",
        index: 0,
        name: "기본 공격력",
        rank: 3,
      }),
    ).magic[0].value,
    570,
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
  pinnaclePreset,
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
  assert.equal(red(force).arkGridOrder.forceBackAttack, false);
  assert.notEqual(red(force).scenarios[0].averageDamage, red(force).scenarios[2].averageDamage);
  assert.equal(red(force).scenarios[1].averageDamage, red(force).scenarios[3].averageDamage);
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
test("2부 초각성 스킬은 절정 적룡필살, 절제 맹룡난무만 허용하고 API 트포를 보존한다", () => {
  const p = bossFixture();
  const names = ["적룡필살", "맹룡난무"];
  assert.deepEqual(
    names.filter((name) => supportsStyleSkill(name, "절정")),
    ["적룡필살"],
  );
  assert.deepEqual(
    names.filter((name) => supportsStyleSkill(name, "절제")),
    ["맹룡난무"],
  );
  assert.deepEqual(
    names.filter((name) => supportsStyleSkill(name, null)),
    [],
  );
  const empty = {
    ...p,
    skills: p.skills.filter((skill) => !names.includes(skill.name)),
  };
  for (const style of ["절정", "절제"] as const) {
    const expected = style === "절정" ? "적룡필살" : "맹룡난무";
    const filled = ensureStyleFinisher(empty, style);
    assert.deepEqual(
      filled.skills.filter((x) => names.includes(x.name)).map((x) => x.name),
      [expected],
    );
    assert.equal(ensureStyleFinisher(filled, style), filled);
    assert.equal(
      filled.skills.find((skill) => skill.name === expected)?.level,
      1,
    );
  }
  const source = mapCharacterResponse({
    ...fixture,
    skills: [
      {
        Name: "적룡필살",
        Level: 1,
        Tripods: [{ Name: "관통 필살", IsSelected: true }],
      },
      { Name: "맹룡난무", Level: 1 },
    ],
  });
  const restored = changeCombatStyle(changeCombatStyle(source, "절제"), "절정");
  assert.equal(
    restored.skills.find((x) => x.name === "적룡필살")?.tripods[0].name,
    "관통 필살",
  );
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

import { currentTripodName } from "../../src/domain/skill/glavier-skill-catalog.ts";
import {
  observedStage,
  magicObservation,
  equipmentLevels,
  grades,
} from "../../src/domain/character/part-two-growth.ts";
import {
  observedGrid,
  observedMagic,
  observedRelicGear,
} from "../../src/data/part-two-observed.ts";
import { measuredBurnRow } from "../../src/domain/combat/part-two-cycle.ts";
import { engravingSource } from "../../src/domain/combat/part-two-loadout.ts";

test("등급과 연마로 레벨을 결정하고 슬롯 재련만 직접 입력한다", () => {
  const p = growthFixture(),
    item = p.equipment.find((x) => x.slot === "상의")!;
  assert.equal(observedStage(item, "honing", 12), 312);
  assert.equal(observedStage(item, "honing", 16), 443);
  assert.equal(gearBase("반지", 1825)?.value, 170009);
  assert.equal(observedStage(item, "level", 1810), 154101);
  for (const amount of [0, -2, NaN, 1.9]) {
    assert.equal(editGrowth(item, { type: "honing", level: 9, amount }), item);
  }
  const changed = editGrowth(
    editGrowth(item, { type: "polishing", level: 2 }),
    { type: "honing", level: 9, amount: 233 },
  );
  assert.equal(readGrowth(changed).amp?.value, 233);
  assert.equal(readGrowth(changed).base[0].value, 154101);
  assert.equal(readGrowth(item).honing, 23);
  p.equipment[p.equipment.indexOf(item)] = changed;
  assert.equal(calculatePartTwo(p, []).inputs?.amplification, 2679 + 233);
  const relic = { ...item, grade: "유물" };
  assert.ok(equipmentLevels(relic).includes(1795));
  assert.equal(
    readGrowth(editGrowth(relic, { type: "polishing", level: 4 })).base[0]
      .value,
    141705,
  );
  assert.equal(editGrowth(relic, { type: "polishing", level: 6 }), relic);
  assert.equal(Object.keys(observedRelicGear).length, 36);
});

test("공개 마력 표본 및 젬 표본과 편집 수치를 대조한다", () => {
  assert.equal(Object.keys(observedMagic).length, 186);
  for (const [key, value] of Object.entries(observedMagic)) {
    const [family, name, grade, phase] = key.split(":");
    const slot = family === "장신구" ? "귀걸이" : "인장";
    assert.ok(grades[Number(grade)]);
    assert.equal(
      magicValue(slot, name, Number(grade), Number(phase)),
      value,
      key,
    );
  }
  assert.equal(magicObservation("반지", primary, 4, 4), 8221);
  assert.equal(magicValue("성물", "최대 마나", 2, 2), 23);
  assert.equal(magicValue("인장", "스킬 위력 지원", 3, 11), 0.92);
  assert.equal(Object.keys(observedGrid).length, 62);
  for (const [key, value] of Object.entries(observedGrid)) {
    const [kind, level] = key.split(":");
    assert.equal(
      gridGemPercent(kind as (typeof gridGems)[number], +level),
      value,
    );
  }
});
test("비어 있는 마력 3줄을 순서대로 추가하고 마지막 줄부터 제거한다", () => {
  const p = growthFixture(),
    origin = p.equipment.find((x) => x.slot === "귀걸이")!;
  const item = {
    ...origin,
    growth: {
      ...origin.growth!,
      lines: [
        "기본 효과",
        "힘 +179513",
        "[마력 주입] 위상 1단계",
        "[연마] 1단계",
        "기본 공격력 +200",
      ],
    },
  };
  const add = { type: "magic", name: "스킬 피해", rank: 4 } as const;
  assert.equal(editGrowth(item, { ...add, index: 1 }), item);
  let next = item;
  for (let index = 0; index < 3; index++)
    next = editGrowth(next, { ...add, index }) as typeof item;
  assert.deepEqual(
    readGrowth(next).magic.map((x) => x.value),
    [0.5, 0.5, 0.5],
  );
  assert.equal(readGrowth(next).polish[0].value, 200);
  const i = p.equipment.indexOf(origin);
  p.equipment[i] = item;
  const before = calculatePartTwo(p, []).baseSkill;
  p.equipment[i] = next;
  assert.equal(calculatePartTwo(p, []).baseSkill, before + 1.5);
  assert.equal(editGrowth(next, { ...add, index: 3 }), next);
  assert.equal(editGrowth(next, { ...add, name: "", index: 1 }), next);
  assert.equal(
    readGrowth(editGrowth(next, { ...add, name: "", index: 2 })).magic.length,
    2,
  );
});
test("확정 치명타 6종과 지면 강타 내려찍기의 치적 1%p 환산", () => {
  assert.equal(currentTripodName("사두룡격", "급소 타격"), "단단한 갑옷");
  assert.equal(currentTripodName("반월섬", "급소 타격"), "급소 타격");
  for (const [name, t] of Object.entries({
    적룡포: "파괴하는 창",
    굉열파: "파괴하는 창",
    유성강천: "강력한 마무리",
    사두룡격: "그림자 찌르기",
    절룡세: "급소 강타",
    적룡필살: "관통 필살",
    철량추: "지면 강타",
  })) {
    const p = bossFixture();
    const at = (crit: number, tripods = [t]) => {
      p.partTwo!.crit = crit;
      return v11Hit(name, tripods, p).scenarios[0];
    };
    const a = at(6.72),
      b = at(7.72);
    const slam = name === "철량추";
    assert.equal(a.criticalConversion?.slamOnly, slam);
    assert.equal(at(6.72, []).criticalConversion, undefined);
    const low = a.averageDamage - (slam ? at(6.72, []).averageDamage : 0);
    const high = b.averageDamage - (slam ? at(7.72, []).averageDamage : 0);
    assert.ok(
      Math.abs(
        high / low -
          (1 + b.rawCriticalRate * 0.6) / (1 + a.rawCriticalRate * 0.6),
      ) < 1e-10,
    );
  }
});
test("불타는 일격은 보스 10P 이상에서만 실측 DPS를 더하고 단타는 유지한다", () => {
  const p = bossFixture();
  const hit = () =>
    v11Hit("적룡포", ["파괴하는 창"], p).scenarios[0].averageDamage;
  const before = hit();
  assert.equal(calculatePartTwo(p, p.gems).burnDps, 0);
  p.partTwo!.burnDps = 12345;
  assert.equal(hit(), before);
  assert.equal(calculatePartTwo(p, p.gems).burnDps, 12345);
  assert.equal(measuredBurnRow(12345, 20)?.totalDamage, 246900);
  assert.equal(measuredBurnRow(12345, 0), null);
  const low = setGridCore(p, 4, { name: "불타는 일격", point: 9 });
  assert.equal(calculatePartTwo(low, p.gems).burnDps, 0);
  p.partTwo!.nonBoss = true;
  assert.equal(calculatePartTwo(p, p.gems).burnDps, 0);
});
test("각인 조회값과 확인된 단계표를 구분한다", () => {
  const raid = bossFixture().engravingDetails.find(
    (x) => x.name === "돌격대장",
  )!;
  const source = setEngravingStage(raid, 4, 1);
  assert.equal(engravingSource(source, [source]), "조회");
  assert.equal(
    engravingSource(setEngravingStage(source, 4, 3), [source]),
    "확인",
  );
  assert.equal(
    engravingSource(setEngravingStage(source, 4, 5), [source]),
    "확인",
  );
  const stacks = ["0.90", "1.02", "1.14", "1.26", "1.38", "1.49", "1.61", "1.73"];
  for (const [slot, attack] of stacks.entries()) {
    for (const [stage, crit] of ["14.00", "15.50", "17.00", "18.50", "20.00"].entries()) {
      const e = setEngravingStage({ ...source, name: "아드레날린" }, stage, slot);
      assert.equal(engravingSource(e, []), "확인");
      assert.ok(e.description?.includes("공격력이 " + attack + "%"));
      assert.ok(e.description?.includes("적중률이 " + crit + "%"));
    }
  }
});

test("특성 변경은 조회 당시의 다른 특성 툴팁을 재사용하지 않는다", () => {
  const p = bossFixture();
  for (const [specialization, focus] of [
    [75, 4.5],
    [1275, 76.6],
    [1435, 86.22],
    [1835, 110.25],
  ]) {
    p.partTwo = {
      ...p.partTwo,
      specialization,
      prowess: 1079,
      swiftness: 1792,
      criticalStat: 1576,
    };
    const c = calculatePartTwo(p, p.gems);
    assert.equal(c.focusPercent, focus);
    assert.equal(c.prowessDamage, 30.89);
    assert.equal(c.allyAttackBuff, 27.03);
    assert.equal(c.cooldown, 38.48);
    assert.equal(c.crit, 56.4 + 4);
  }
  const row = p.raw.profile!.Stats!.find((x) => x.Type === "특화")!;
  row.Tooltip = ["게이지 91.88% 집중 스킬의 피해량이 110.26% 증가합니다."];
  assert.equal(calculatePartTwo(p, p.gems).focusPercent, 110.26);
});

test("직접 입력한 마력 효과는 선택 등급을 대체하고 빈 값과 잘못된 단위는 무시한다", () => {
  const p = growthFixture();
  const e = p.equipment.find((x) => x.slot === "귀걸이")!;
  const manual = {
    type: "magic",
    index: 0,
    name: "스킬 피해",
    rank: -1,
    amount: 0.63,
  } as const;
  const result = editGrowth(e, manual);
  assert.equal(readGrowth(result).magic[0].value, 0.63);
  assert.deepEqual(result.growth?.manualMagic, [0]);
  const before = calculatePartTwo(p, []).baseSkill;
  p.equipment[p.equipment.indexOf(e)] = result;
  assert.equal(
    calculatePartTwo(p, []).baseSkill.toFixed(2),
    (before + 0.13).toFixed(2),
  );
  for (const amount of [0, NaN, 0.123, -1])
    assert.equal(editGrowth(e, { ...manual, amount }), e);
  assert.equal(editGrowth(e, { ...manual, name: primary }), e);
  assert.equal(editGrowth(e, { ...manual, name: "적에게 주는 피해" }), e);
  assert.deepEqual(
    editGrowth(result, { ...manual, rank: 4, amount: undefined }).growth
      ?.manualMagic,
    [],
  );
});

function testSetting(): SavedSettingSnapshot {
  const character = mapCharacterResponse(fixture);
  return {
    character,
    gems: character.gems,
    stoneEffects: [],
    avatarGrades: {},
    visibleSkillIds: character.skills.map((x) => x.id),
    cycle: [
      {
        id: "1",
        skillName: "적룡포",
        azureDragon: false,
        yeongaSimGong: false,
        useCount: 1,
      },
    ],
    cycleBuilderMode: "count",
    cycleDurationMode: "guideline",
    cyclePresetId: "",
    manualCycleSeconds: "30",
    cycleSkillRatioSettings: {},
    allCycleBackAttack: true,
    allCycleCooldown: true,
    allCycleBackAttackRate: "100",
    allCycleCooldownRate: "95",
    supportRageBuff: false,
    banquetBuff: false,
    blessingFood: false,
    wineFood: false,
    azenaBuff: false,
    vulnerableAttribute: false,
    criticalRateSynergyEnabled: false,
    criticalRateSynergyValue: "10",
    attackMoveSpeedSynergyEnabled: false,
    attackMoveSpeedSynergyValue: "10",
    flashOrbEnabled: false,
    flashOrbStage: "",
    flashOrbUptime: "",
  };
}

test("세팅 비교는 보석 순서, 사이클 식별자, 비활성 입력을 무시하고 적용한 변경만 구분한다", () => {
  const before = testSetting();
  const after = structuredClone(before);
  after.cycle[0].id = "fresh";
  after.supportRageBuff = true; // Retired legacy buff can still be present on disk.
  after.gems.reverse();
  after.criticalRateSynergyValue = "5";
  after.manualCycleSeconds = "55";
  assert.deepEqual(settingDiff(before, after), []);
  after.gems = selectGem(after.gems, "적룡포", "피해", 10);
  after.character.engravingDetails[0].enhanceLevel = 2;
  after.character.partTwo = { prowess: 0, burnDps: 0 };
  after.cycle[0].useCount = 3;
  after.criticalRateSynergyEnabled = true;
  const changes = settingDiff(before, after);
  const rows = changes.flatMap((g) => g.rows);
  assert.equal(rows.length, 6);
  assert.equal(rows.find((x) => x.name === "적룡포 피해")?.after, "Lv. 10");
  assert.equal(rows.find((x) => x.name === "기량")?.after, "15P · 0");
  assert.equal(rows.find((x) => x.name === "치적 시너지")?.after, "5%");
  assert.equal(rows.find((x) => x.name === "구성")?.after, "적룡포 ×3");
  assert.equal(before.gems.find((g) => g.slot === "피해")?.level, 2);
});

test("전체 비율과 다른 스킬만 비교하며 원래 값으로 복귀하면 변경 내역이 사라진다", () => {
  const before = testSetting();
  const after = structuredClone(before);
  after.allCycleBackAttack = false;
  after.cycleSkillRatioSettings["적룡포"] = {backAttackRate: "85", cooldownRate: "95"};
  assert.deepEqual(settingDiff(before, after), [
    {group: "사이클", rows: [{name: "적룡포 백어택", before: "100%", after: "85%"}]},
  ]);
  after.cycleSkillRatioSettings["적룡포"].backAttackRate = "100";
  assert.deepEqual(settingDiff(before, after), []);
});

test("동일한 두 번째 반지의 중복 연마도 한 줄씩 구분한다", () => {
  const before = testSetting();
  const ring = {
    Type: "반지",
    Tooltip: "[연마] 2단계<br>기본 공격력 +200<br>기본 공격력 +200",
  };
  before.character = mapCharacterResponse({
    ...fixture,
    equipment: [ring, ring],
  });
  const after = structuredClone(before);
  const lines = after.character.equipment[1].growth!.lines;
  lines[lines.lastIndexOf("기본 공격력 +200")] = "기본 공격력 +600";
  assert.deepEqual(settingDiff(before, after), [
    {
      group: "장비·성장",
      rows: [
        {
          name: "반지 2 연마 2",
          before: "기본 공격력 +200",
          after: "기본 공격력 +600",
        },
      ],
    },
  ]);
});

test("스킬별 DPS 증감 합은 스킬 교체·중복에도 전체 DPS 증감과 같고 미계산은 제외한다", () => {
  const summary = (
    expectedDps: number | null,
    shares: [string, number][],
  ): SavedSettingComparisonSummary => ({
    classLabel: "절정",
    coreLabel: null,
    expectedDps,
    cycleSeconds: 30,
    finalAttackPower: 100,
    baseCriticalRate: 10,
    attackSpeedPercent: 100,
    moveSpeedPercent: 100,
    criticalDamagePercent: 200,
    braceletEfficiency: null,
    averageBackAttackRate: 100,
    averageCooldownRate: 95,
    skills: shares.map(([skillName, damageShare]) => ({
      skillName,
      damageShare,
      averageDamage: 0,
      usesPerMinute: 0,
    })),
  });
  const before = summary(100, [
    ["적룡포", 60],
    ["굉열파", 40],
  ]);
  const after = summary(120, [
    ["적룡포", 25],
    ["반월섬", 50],
    ["적룡포", 25],
  ]);
  const changes = skillDpsDiff(before, after);
  assert.deepEqual(
    changes.map((x) => x.delta),
    [60, -40, 0],
  );
  assert.equal(
    changes.reduce((sum, x) => sum + x.delta, 0),
    20,
  );
  assert.deepEqual(skillDpsDiff(summary(null, []), after), []);
  assert.deepEqual(skillDpsDiff(before, undefined), []);
});

test("사이클 비율은 빈칸과 0을 구분하고 수치 범위를 지킨다", () => {
  assert.equal(cycleRate("", 100), 100);
  assert.equal(cycleRate("  ", 95), 95);
  assert.equal(cycleRate(undefined, 75), 75);
  assert.equal(cycleRate("0", 100), 0);
  assert.equal(cycleRate("88.25", 100), 88.25);
  assert.equal(cycleRate("105", 95), 100);
  assert.equal(cycleRate("-2", 95), 0);
});

test("연마 특수 옵션은 부위군과 실제 3·5번 줄을 모두 확인한다", () => {
  const p = growthFixture();
  const sample = p.equipment.find((e) => e.slot === "상의")!;
  for (const slot of [
    "무기",
    "완갑",
    "투구",
    "견갑",
    "어깨",
    "상의",
    "허리띠",
    "장갑",
    "하의",
    "목걸이",
    "귀걸이",
    "반지",
    "팔찌",
    "성물",
    "인장",
  ]) {
    const accessory = [
      "목걸이",
      "귀걸이",
      "반지",
      "팔찌",
      "성물",
      "인장",
    ].includes(slot);
    const item = { ...sample, slot };
    for (let index = 0; index < 5; index++)
      for (const name of ["극대화", "숙련도"]) {
        const allowed =
          (index === 2 || index === 4) &&
          name === (accessory ? "숙련도" : "극대화");
        assert.equal(!!polishTable(slot, index)[name], allowed);
        const updated = editGrowth(item, {
          type: "polish",
          index,
          name,
          rank: 6,
        });
        assert.equal(updated !== item, allowed, slot + index + name);
        if (allowed)
          assert.equal(readGrowth(updated).polish[0].position, index);
      }
  }
});

test("연마 빈 줄, 장비 등급 및 단계 변경 후 저장해도 원래 줄에서만 계산한다", () => {
  for (const [slot, name] of [
    ["상의", "극대화"],
    ["귀걸이", "숙련도"],
  ] as const) {
    const p = growthFixture();
    const i = p.equipment.findIndex((e) => e.slot === slot);
    let item = p.equipment[i];
    const set = (index: number, name: string) => {
      item = editGrowth(item, { type: "polish", index, name, rank: 6 });
    };
    const total = () => {
      p.equipment[i] = item;
      return calculatePartTwo(p, []).rawStats[name] ?? 0;
    };
    set(4, name);
    assert.equal(item.itemLevel, "1825");
    set(2, name);
    set(0, "기본 공격력");
    set(0, "");
    assert.deepEqual(
      readGrowth(item).polish.map((x) => x.position),
      [2, 4],
    );
    assert.equal(total(), 30);
    item = editGrowth(item, { type: "polishing", level: 2 });
    if (slot === "상의") assert.equal(readGrowth(item).base[0].value, 154101);
    assert.equal(total(), 0);
    item = editGrowth(JSON.parse(JSON.stringify(item)), {
      type: "polishing",
      level: 5,
    });
    assert.equal(total(), 30);
    item = editGrowth(item, { type: "grade", grade: "유물" });
    assert.equal(item.itemLevel, "1800");
    assert.equal(total(), 0);
    item = editGrowth(item, { type: "grade", grade: "고대" });
    assert.equal(total(), 30);
    set(4, "");
    assert.equal(item.itemLevel, "1820");
    item = editGrowth(item, { type: "polishing", level: 5 });
    assert.equal(total(), 15);
    assert.equal(readGrowth(item).polish[0].position, 2);
  }
});

test("별 효과는 장비 기본값에 한 번만 적용하고 슬롯 재련·위상·연마와 분리한다", () => {
  for (const base of [165323, 170282]) {
    const p = mapCharacterResponse({
      apiVersion: 11,
      profile: { Stats: [] },
      equipment: [
        {
          Type: "무기",
          Grade: "고대",
          Tooltip:
            "아이템 레벨 1815 (티어 4)<br>기본 효과<br>무기 공격력 +141933<br>[재련] 25단계<br>공격 증폭력 +2679",
        },
        {
          Type: "반지",
          Grade: "고대",
          Tooltip:
            "아이템 레벨 1820 (티어 4)<br>기본 효과<br>힘 +" +
            base +
            "<br>추가 효과<br>장비 기본 효과 +3.00%<br>[마력 주입] 위상 5단계<br>위상 기본 효과<br>기본 공격력 +0.31%<br>마력 주입 효과<br>기본 공격력 +200<br>[연마] 4단계<br>기본 공격력 +200<br>기본 공격력 +200<br>기본 공격력 +600<br>힘 / 민첩 / 지능 +3900",
        },
      ],
    });
    const i = p.equipment.findIndex((e) => e.slot === "반지"),
      j = p.equipment.findIndex((e) => e.slot === "무기");
    const original = p.equipment[i];
    const stats = () => calculatePartTwo(p, []).inputs!;
    assert.equal(stats().equipmentPrimary, 170282.69 + 3900);
    p.equipment[i] = editGrowth(original, { type: "star", level: 10 });
    p.equipment[j] = editGrowth(p.equipment[j], { type: "star", level: 10 });
    assert.equal(stats().equipmentPrimary, 181855.3 + 3900);
    assert.equal(stats().weaponFlat, 156126.3);
    assert.equal(stats().baseFlat, 1200);
    assert.equal(stats().phasePercent, 0.31);
    assert.equal(stats().amplification, 2679);
    p.equipment[i] = editGrowth(p.equipment[i], { type: "star", level: 0 });
    assert.equal(stats().equipmentPrimary, 165323 + 3900);
    assert.equal(readGrowth(original).star, 3);
  }
});

test("랜마몽 별 반지와 공격 20P 조건에서 힘·무공·공격력 및 아제나 판정을 재현한다", () => {
  const input = {
    equipmentPrimary: 2391800 + 165323 * 0.03,
    weaponFlat: 558852,
    weaponPercent: 1.83,
    baseFlat: 14197,
    amplification: 10472,
    phasePercent: 5.13,
    expedition: 1845,
    cards: 343,
    avatarPercent: 8,
    gemPercent: 13.8,
    companionPercent: 0.84,
    coreFlat: 3600,
    corePercent: 2.68,
    gridGemPercent: 3.25,
    banquetPercent: 0,
  };
  const incomplete = {...input, expedition:0, cards:0};
  assert.deepEqual(missingPrimaryRange(incomplete,1081393,1149333),{min:2185,max:2188});
  assert.deepEqual(missingPrimaryRange({...incomplete,expedition:1845},1081393,1149333),{min:340,max:343});
  assert.equal(missingPrimaryRange(incomplete,1082707,1150725),null);
  assert.equal(missingPrimaryRange(incomplete,1081393,1116539),null);
  const a = equipmentAttack(input, true);
  assert.deepEqual(
    [a.primary, a.weapon, Math.floor(a.base), a.final],
    [2621912, 569078, 1082707, 1150725],
  );
  assert.equal(detectAzena(1082707, input).detected, true);
  assert.deepEqual(inferGrowthBuffs(1082707, input), { azena: true, banquetPercent: 0 });
  assert.equal(inferGrowthBuffs(1082710, input), null);
  assert.deepEqual(inferGrowthBuffs(null, input, 1150725), { azena:true, banquetPercent:0 });
  assert.equal(inferGrowthBuffs(null, input, 1150726), null);
  assert.equal(inferGrowthBuffs(1082710, input, 1150725), null);
  for (const azena of [true, false]) {
    const observed = Math.floor(equipmentAttack({ ...input, banquetPercent: 4 }, azena).base);
    assert.deepEqual(inferGrowthBuffs(observed, input), { azena, banquetPercent: 4 });
  }
});

test("장착된 피해·가속 보석만 일괄 변경하고 원래 레벨에서 복원한다", () => {
  const original = selectGem(selectGem([], "적룡포", "피해", 10), "적룡포", "가속", 10);
  let gems = original;
  for (const level of [11, 12, 10] as const) {
    gems = levelEquippedGems(gems, level, original);
    assert.deepEqual(gems.map(g => g.level), [level, level]);
  }
  assert.deepEqual(gems, original);
});

import { supportPreview } from "../../src/domain/combat/support-preview.ts";
test("서포터 공증 미리보기는 활성 코어와 시전 스킬의 지원 보석만 합산한다", () => {
  const p = mapCharacterResponse({
    apiVersion: 11,
    profile: {
      CharacterName: "검증용",
      CharacterClassName: "도화가",
      Stats: [
        {
          Type: "공격력",
          Value: "804512",
          Tooltip: ["기본 공격력은 795523 입니다."],
        },
        {
          Type: "기량",
          Value: "1079",
          Tooltip: ["아군 공격력 강화 효과가 27.03% 증가합니다."],
        },
      ],
    },
    skills: [
      {
        Name: "묵법 : 해그리기",
        Level: 14,
        Tooltip:
          "자신 및 파티원의 공격력에 버프 시전자의 기본 공격력의 12.0% 만큼 더해진다. 지원 효과 11% 증가",
        Tripods: [{ Name: "공격 강화", IsSelected: true }],
        DamageGem: { Tooltip: "지원 효과 +11%" },
      },
    ],
  });
  const effect = {
    id: "1",
    level: null,
    grade: null,
    icon: null,
    name: "오누이",
    description: "아군 공격력 강화 효과가 44% 증가합니다.",
  };
  p.arkPassive.styles = [effect];
  p.arkGrid.effects = [
    { ...effect, name: "아군 공격 강화", description: "+0.91%" },
  ];
  p.arkGrid.cores = [
    {
      ...effect,
      name: "코어",
      point: 18,
      tooltip:
        "[10P] 아군 공격 강화 +1.30% [18P] 아군 공격 강화 +0.15% [19P] 아군 공격 강화 +32%",
    },
    {
      ...effect,
      name: "따뜻한 해",
      point: 18,
      tooltip: "[18P] 아군 공격 강화 +8.50%",
    },
  ];
  const result = supportPreview(p);
  assert.equal(result.skills[0].gain, 337587);
  assert.throws(() => supportPreview({ ...p, className: "창술사" }));
});

import {
  avatarBonus,
  changeAvatar,
  avatarSlots,
} from "../../src/domain/character/avatar-settings.ts";
test("아바타 부위별 등급을 바꾸면 조회 공격력에 증분만 적용한다", () => {
  const p = growthFixture();
  const initial = calculatePartTwo(p, []).attack!;
  for (const slot of avatarSlots)
    p.avatars = changeAvatar(p.avatars, slot, "전설");
  assert.equal(avatarBonus(p.avatars), 8);
  const full = calculatePartTwo(p, []).attack!;
  assert.ok(full > initial);
  assert.equal(calculatePartTwo(p, []).attackSource, "아바타 변경 추정");
  p.avatars = changeAvatar(p.avatars, "상의", "영웅");
  assert.equal(avatarBonus(p.avatars), 7);
  assert.ok(calculatePartTwo(p, []).attack! < full);
  for (const slot of avatarSlots)
    p.avatars = changeAvatar(p.avatars, slot, "없음");
  assert.equal(calculatePartTwo(p, []).attack, initial);
});

test("낙인·먹물·구간 버프를 각각 한 번 적용하고 공증은 높은 한 종만 적용한다", () => {
  const profile = mapCharacterResponse({
    apiVersion: 11,
    profile: { CharacterClassName: "도화가", Stats: [] },
    skills: [
      {
        Name: "묵법 : 미르 새김",
        Tooltip: "파티원에게 적에게 주는 피해가 10.0% 증가한다.",
      },
      {
        Name: "묵법 : 난치기",
        Tooltip: "먹물 낙인 대상이 파티원에게 받는 피해가 10.0% 증가한다.",
      },
    ],
  });
  const effect = {
    id: "s",
    level: null,
    grade: null,
    icon: null,
    name: "낙인 강화",
    description:
      "낙인력이 32.0% 증가한다. 먹물 지원 : 적에게 주는 피해량이 8.0% 증가하고, 공격 및 이동 속도가 9.0% 증가한다.",
  };
  profile.arkPassive.styles = [effect];
  profile.arkGrid.effects = [
    { ...effect, name: "낙인력", description: "+6.16%" },
  ];
  profile.arkGrid.cores = [
    {
      ...effect,
      name: "낙인의 흔적",
      point: 17,
      tooltip:
        "[10P] 낙인 효과 적용 시 받는 피해가 0.10% 증가한다. [14P] 낙인력이 1.2% 증가한다. [17P] 낙인력이 2.4% 증가하고 받는 피해가 0.2% 증가한다. [18P] 낙인력이 0.4% 증가한다.",
    },
  ];
  const support = supportPreview(profile);
  assert.equal(support.uptime.attack, 99);
  assert.equal(support.uptime.brand, 100);
  assert.equal(support.uptime.moon, 63.84);
  assert.ok(Math.abs(support.buffs.brand - 14.476) < 1e-8);
  const p = growthFixture();
  const solo = calculatePartTwo(p, []);
  support.skills = [100, 200].map((gain) => ({
    gain,
    name: "공증",
    rate: 22,
    gem: 0,
  }));
  p.support = support;
  const buff = calculatePartTwo(p, []);
  assert.equal(buff.attack, solo.attack! + 200 * 0.99);
  assert.equal(buff.supportSpeed, 9);
  assert.ok(
    Math.abs(buff.enemyMultiplier / solo.enemyMultiplier - 1.14476 * 1.08) <
      1e-8,
  );
  support.enabled.mir = true;
  assert.ok(
    Math.abs(
      calculatePartTwo(p, []).enemyMultiplier / buff.enemyMultiplier - 1.1,
    ) < 1e-8,
  );
  delete p.support;
  assert.equal(calculatePartTwo(p, []).attack, solo.attack);
});

test("인게임 각인 5종 최종 표시와 안정된 상태 조건", () => {
  const p = bossFixture();
  const seed = p.engravingDetails[0];
  for (const [name, level, slot, value] of [
    ["마나 효율 증가", 4, 1, "16.75"],
    ["안정된 상태", 4, 7, "22.25"],
    ["질량 증가", 4, 7, "24.25"],
    ["예리한 둔기", 1, 1, "47.90"],
    ["돌격대장", 4, 1, "49.90"],
  ] as const) {
    const e = setEngravingStage({ ...seed, name }, level, slot);
    assert.ok(e.description?.includes(value + "%"));
    for (let n = 0; n <= 7; n++)
      assert.equal(engravingSource(setEngravingStage(e, level, n), []), "확인");
  }
  p.engravingDetails = [
    setEngravingStage({ ...seed, name: "안정된 상태" }, 4, 7),
  ];
  const high = calculatePartTwo(p, p.gems).enemyMultiplier;
  p.partTwo = { ...p.partTwo, below65: true };
  assert.ok(
    Math.abs(high / calculatePartTwo(p, p.gems).enemyMultiplier - 1.2225) <
      1e-8,
  );
});

test("에스더 T4는 무기 전용이고 재련과 기존 별을 보존한다", () => {
  const gearBySlot = (slot: string) => growthFixture().equipment.find(g => g.slot === slot)!;
  const weapon = gearBySlot("무기"), armor = gearBySlot("상의"), relic = gearBySlot("성물");
  const star = editGrowth(weapon, { type: "star", level: 6 });
  const esther = editGrowth(star, { type: "grade", grade: "에스더" });
  assert.equal(readGrowth(esther).level, 1855);
  assert.equal(readGrowth(esther).star, 10);
  assert.equal(readGrowth(esther).honing, 25);
  assert.equal(editGrowth(armor, { type: "grade", grade: "에스더" }), armor);
  const max = maximizeOptions(esther);
  assert.equal(readGrowth(max).level, 1865);
  assert.equal(readGrowth(max).polish.length, 5);
  assert.equal(readGrowth(editGrowth(max, { type: "grade", grade: "고대" })).star, 6);
  assert.equal(readGrowth(maximizeOptions(armor)).polish[2].name, "극대화");
  const result = readGrowth(maximizeOptions(relic));
  assert.equal(result.phase, 5);
  assert.equal(result.polish[4].name, "숙련도");
  const p = growthFixture();
  p.equipment = p.equipment.map(maximizeOptions);
  const common = calculatePartTwo(p, []);
  assert.equal(common.statLines.power.length, 1);
  assert.equal(common.statLines.power[0][0], "장신구·보구 마력 주입");
  assert.ok(Math.abs(common.statLines.power[0][1] - common.power) < 1e-8);
  for (const [key, lines] of Object.entries(common.statLines)) {
    assert.ok(Math.abs(lines.reduce((sum, [, n]) => sum + n, 0) - (common[key as keyof typeof common.statLines] ?? 0)) < 1e-8);
  }
  assert.deepEqual(result.magic.map(x => [x.name, x.value]), Array(3).fill(["스킬 위력", 2.4]));
  assert.deepEqual(result.polish.map(x => x.name), ["무기 공격력", "무기 공격력", "숙련도", "무기 공격력", "숙련도"]);
  assert.deepEqual(readGrowth(max).polish.map(x => x.name), ["무기 공격력", "무기 공격력", "극대화", "무기 공격력", "극대화"]);
  for (const ella of [2, 3, 4] as const) {
    const changed = editGrowth(max, { type: "grade", grade: "에스더", ella });
    const shape = readGrowth(changed);
    assert.equal(shape.level, [0,0,1730,1785,1865][ella]);
    assert.equal(shape.polish.length, ella === 4 ? 5 : 0);
    assert.equal(shape.star, ella === 4 ? 10 : 0);
    assert.equal(readGrowth(editGrowth(changed, {type:"polishing", level:0})).level, [0,0,1625,1735,1840][ella]);
  }
  assert.equal(result.polish[0].value, 0.9);
  const gear = [esther, ...["투구","견갑","상의","하의","허리띠","장갑","완갑"].map(slot => ({ ...armor, slot }))];
  assert.equal(canMaximizeGear(gear, false), true);
  assert.equal(canMaximizeGear(gear.slice(1), false), false);
  assert.equal(canMaximizeGear([{ ...weapon, grade:"유물" }, ...gear.slice(1)], false), false);
});

test("펫 보정 안내는 원본 네 특성 합계와 조회 당시 포인트로만 판단한다", () => {
  const sample = (swift: number, points = 5) => mapCharacterResponse({
    ...fixture,
    profile: { Stats: ["치명","특화","신속","기량"].map((Type,i) => ({
      Type, Value: String([76,1835,swift,1179][i]),
    })) },
    arkPassive: { Stats: ["치명","특화","신속","기량"].map((Name,i) => ({
      Name, Point: [0,16,points,11][i],
    })) },
  });
  const low = sample(417);
  assert.deepEqual(petCorrection(low), {sum: 3507, needsCheck: true});
  low.partTwo = {missingPet: "신속", specialization: 1635};
  assert.equal(petCorrection(low)?.needsCheck, true);
  assert.equal(petCorrection(sample(577))?.needsCheck, false);
  assert.equal(petCorrection(sample(497))?.needsCheck, false);
  assert.equal(petCorrection(sample(496))?.needsCheck, true);
  assert.equal(petCorrection(sample(477,4))?.needsCheck, false);
  low.stats = low.stats.filter(([key]) => key !== "치명");
  assert.equal(petCorrection(low), null);
});

test("누락된 펫 특성은 한 번만 적용한다", () => {
  const p = growthFixture();
  p.partTwo = { swiftness: 1577, missingPet: "신속" };
  assert.equal(calculatePartTwo(p, []).attributes.신속, 1737);
  assert.equal(calculatePartTwo(p, []).attributes.신속, 1737);
  delete p.partTwo.missingPet;
  assert.equal(calculatePartTwo(p, []).attributes.신속, 1577);
});

test("서포터 3직업의 선택 트포, 낙인, 아이덴티티, 초각성 버프와 유효율을 분리한다", () => {
  for (const [job, skill, tripod, group, special, aura, rate] of [
    ["바드", "천상의 연주", "격렬한 연주", "세레나데 스킬", "아리아", "음표 지원", 15],
    ["발키리", "숭고한 맹세", "깊어진 축복", "신앙 스킬", "신의 증명", "빛의 지원", 10],
    ["홀리나이트", "천상의 축복", "용맹", "신앙 스킬", "신성한 정의", "신성 지원", 10],
  ] as const) {
    const profile = mapCharacterResponse({
      apiVersion: 11,
      profile: { CharacterClassName:job, Stats: [
        { Type:"공격력", Value:"100000", Tooltip:["기본 공격력은 100000 입니다."] },
      ] },
      skills: [
        { Name:skill, Level:14, Tooltip:"파티원의 공격력에 버프 시전자의 기본 공격력의 12.0% 만큼 더해진다.",
          Tripods:[{Name:tripod, IsSelected:true}] },
        { Name:group },
        { Name:special, Tooltip:"파티원에게 적에게 주는 피해량이 10.0% 증가한다." },
        { Name:"낙인기", Tripods:[{Name:job==="바드"?"음표 낙인":"빛의 흔적",IsSelected:true}] },
      ],
    });
    profile.arkPassive.styles = [{ id:"a", level:null, grade:null, icon:null, name:aura,
      description:aura+" : 적에게 주는 피해량이 8.0% 증가하고, 공격 및 이동 속도가 9.0% 증가한다." }];
    const support = supportPreview(profile);
    assert.equal(support.skills[0].rate, 22);
    assert.equal(support.buffs.moon, rate);
    assert.equal(support.uptime.attack, 99);
    assert.equal(support.uptime.brand, 100);
    assert.equal(support.uptime.mir, job === "바드" ? 40 : undefined);
    assert.equal(support.uptime.moon, job === "바드" ? 60 : job === "발키리" ? 60.30 : 60.64);
    assert.equal(support.buffs.mir, 10);
    assert.equal(support.buffs.brand, 10);
    const p = growthFixture();
    p.support = support;
    support.uptime = {attack:50, ink:50, brand:0, moon:60, mir:0};
    const off = calculatePartTwo(p, []);
    assert.equal(off.supportGain, 11000);
    assert.equal(off.supportSpeed, 4.5);
    assert.equal(off.supportMultiplier, 1.04);
    support.enabled.moon = true;
    assert.ok(Math.abs(calculatePartTwo(p, []).supportMultiplier - 1.04*(1+rate*0.006))<1e-8);
  }
});

test("청룡진·연가심공 수동 횟수는 소수 회차를 포함하고 자동 횟수를 보존한다", () => {
  for (const auto of [0, 3.08, 5.08, 6.08]) {
    for (const target of [undefined, -1, 0, 1.25, 4.3, 6.08, 7]) {
      const applied = auto * buffWeight(true, auto, 6.08, target)
        + (6.08 - auto) * buffWeight(false, auto, 6.08, target);
      assert.ok(Math.abs(applied - Math.min(6.08, Math.max(0, target ?? auto))) < 1e-8);
    }
  }
});

test("meal and Azena auto selection preserve the lookup, exclusive food and speed deltas", () => {
  for (const banquetPercent of [0, 4, 5]) {
    for (const azena of [true, false]) {
      const profile = attackFixture();
      const raw = profile.raw;
      raw.profile!.Stats = raw.profile!.Stats!.filter(x => x.Type !== "만찬 주스탯 증가율");
      const fresh = mapCharacterResponse(raw);
      const inputs = calculatePartTwo(fresh, fresh.gems).inputs!;
      const observed = Math.floor(equipmentAttack({ ...inputs, banquetPercent }, azena).base);
      raw.profile!.Stats!.find(x => x.Type === "공격력")!.Tooltip = ["기본 공격력 : " + observed];
      const p = mapCharacterResponse(raw);
      const auto = calculatePartTwo(p, p.gems);
      assert.deepEqual(auto.inferred, { banquetPercent, azena });
      assert.equal(auto.selectedBanquet, banquetPercent);
      assert.equal(auto.azena, azena);
      assert.equal(auto.attack, auto.apiAttack);
      p.partTwo = { food: auto.food, banquetPercent };
      assert.equal(calculatePartTwo(p, p.gems).attack, auto.attack);
      p.partTwo = { food: "wine", banquetPercent: 0 };
      const wine = calculatePartTwo(p, p.gems);
      assert.equal(wine.azena, false);
      const speed = banquetPercent === 5 ? 6 : banquetPercent === 4 ? 5 : 0;
      assert.ok(Math.abs(wine.moveSpeed - auto.moveSpeed + speed - 3) < 1e-7);
      if (azena || banquetPercent) assert.ok(wine.attack! < auto.attack!);
      p.partTwo.food = "blessing";
      const blessing = calculatePartTwo(p, p.gems);
      assert.equal(blessing.moveSpeed + 3, wine.moveSpeed);
      assert.equal(blessing.attackSpeed, wine.attackSpeed + 3);
    }
  }
});

test("무료 추천은 신속·치명 간 직접 이동과 유성강천의 게이지 관련 트포 교체만 양방향 제외한다", async () => {
  const { freeChanges } = await import("../../src/domain/combat/free-optimizer.ts");
  const p = mapCharacterResponse({
    ...fixture,
    profile: { Stats: ["치명", "신속", "기량"].map(Type => ({ Type, Value: "800" })) },
    arkPassive: { Stats: ["치명", "신속", "기량"].map(Name => ({ Name, Point: 7 })) },
    skills: [{ Name: "유성강천", Level: 14, Tripods: [
      { Tier: 0, Slot: 3, Name: "약점 포착", IsSelected: true },
      { Tier: 1, Slot: 3, Name: "화력 조절", IsSelected: true },
      { Tier: 2, Slot: 1, Name: "강력한 마무리", IsSelected: true },
    ] }],
  });
  for (const name of ["지면 폭발", "강력한 마무리"]) {
    p.skills[0].tripods[2] = { name, level: 1 };
    const candidates = freeChanges(p, new Set(["유성강천"]), "절정", new Set());
    const stats = candidates.filter(c => c.group === "특성");
    const tripods = candidates.filter(c => c.group === "트포");
    assert.ok(stats.some(c => c.text.includes("신속")));
    assert.ok(stats.some(c => c.text.includes("치명")));
    assert.ok(stats.every(c => c.text.includes("기량")));
    assert.ok(tripods.length > 0);
    assert.ok(tripods.every(c => c.apply(p).skills[0].tripods[2].name === name));
  }
});

test("222 추천은 속도 하한 없이 비교하고 신속과 치명의 직접 교환은 명시한 경우만 허용한다", async () => {
  const { freeChanges } = await import("../../src/domain/combat/free-optimizer.ts");
  const names = ["기량", "치명", "특화", "신속"];
  const p = mapCharacterResponse({
    ...fixture,
    profile: { Stats: names.map(Type => ({ Type, Value: "873" })) },
    arkPassive: { Stats: names.map(Name => ({ Name, Point: 8 })) },
    arkGrid: { Slots: ["적룡연격","집중 강화","한 점 돌파"].map(Name => ({ Name, Grade: "고대", Point: 20 })) },
  });
  assert.equal(p.arkGrid.shorthand, "222");
  const changes = freeChanges(p, new Set(), "절정", new Set()).filter(c => c.group === "특성");
  const direct=freeChanges(p,new Set(),"절정",new Set(),{},"explicit");
  assert.equal(changes.some(c=>c.from==="신속" && c.to==="치명"),false);
  assert.ok(direct.some(c=>c.from==="신속" && c.to==="치명" && c.points===3));
  assert.equal(changes.filter(c => !c.text.includes("신속")).length, 6 * 8);
  assert.ok(changes.some(c => c.text.startsWith("신속 −")));
  for (const c of changes) {
    const q = c.apply(p);
    assert.equal(q.arkPassive.stats!.reduce((n,x) => n + (x.level ?? 0), 0), 32);
  }
});

test("미장착 각인서는 기본 유물 4단계이며 미보유와 0단계를 구분한다", async () => {
  const { recommendationBooks, freeChanges } = await import("../../src/domain/combat/free-optimizer.ts");
  const p = mapCharacterResponse({
    ...fixture,
    engravings: { Effects: [{ Name: "원한", Grade: "유물", Level: 3, EnhanceLevel: 7 }] },
  });
  const defaults = freeChanges(p, new Set(), "절정", new Set()).filter(c => c.book);
  assert.ok(defaults.some(c => c.book === "아드레날린"));
  assert.ok(defaults.some(c => c.book === "예리한 둔기"));
  assert.ok(defaults.every(c => c.book !== "원한" && c.apply(p).engravingDetails[0].apiLevel === 4));
  const books = recommendationBooks({ "아드레날린": 2, "질량 증가": 3, "예리한 둔기": null, "돌격대장": 0 });
  assert.equal(books["아드레날린"], 2);
  assert.equal(books["질량 증가"], 3);
  assert.equal(books["돌격대장"], 0);
  assert.equal(books["예리한 둔기"], undefined);
  assert.equal(books["안정된 상태"], 4);
});

test("미장착 각인서만 선택한 단계로 각 슬롯에 넣고 단독 하락도 기록한다", async () => {
  const { freeChanges, rankFreeChanges } = await import("../../src/domain/combat/free-optimizer.ts");
  const p = mapCharacterResponse({
    ...fixture,
    engravings: { Effects: [
      { Name: "원한", Grade: "유물", Level: 4, EnhanceLevel: 1 },
      { Name: "저주받은 인형", Grade: "유물", Level: 2, EnhanceLevel: 7 },
    ] },
  });
  const initial = JSON.stringify(p);
  const candidates = (books: Record<string, number>) =>
    freeChanges(p, new Set(), "절정", new Set(), books).filter(c => c.book);
  assert.equal(candidates({}).length, 0);
  assert.equal(candidates({"원한": 3, "미지원": 4, "질량 증가": 5, "돌격대장": -1, "예리한 둔기": 1.5}).length, 0);
  const options = candidates({"아드레날린": 4, "예리한 둔기": 0});
  assert.equal(options.length, 4);
  for (const c of options) {
    const q = c.apply(p);
    assert.deepEqual(q.engravingDetails.map(e => e.enhanceLevel), [1,7]);
    assert.deepEqual(q.engravings, q.engravingDetails.map(e => e.name));
    assert.equal(q.engraving, q.engravings[0]);
    assert.equal(new Set(q.engravings).size, 2);
    const book = q.engravingDetails.find(e => e.name === c.book)!;
    assert.equal(book.apiLevel, c.book === "아드레날린" ? 4 : 0);
    assert.match(book.description!, c.book === "아드레날린" ? /20.00%/ : /치명타 피해량/);
  }
  const result = await rankFreeChanges(p, 100, options, q => {
    const ad = q.engravingDetails.find(e => e.name === "아드레날린");
    return ad ? 100 + ad.enhanceLevel! : 98;
  }, new AbortController().signal);
  assert.deepEqual(result.plans.map(x => x.dps), [107,101]);
  assert.equal(result.bookResults.get("아드레날린")?.dps,107);
  assert.equal(result.bookResults.get("예리한 둔기")?.dps,98);
  assert.equal(JSON.stringify(p), initial);
});

test("무료 변경안은 보유 포인트와 각인 단계, 코어 등급, 스킬 목록을 보존한다", async () => {
  const { freeChanges, rankFreeChanges } = await import("../../src/domain/combat/free-optimizer.ts");
  const p = mapCharacterResponse({
    ...fixture,
    profile: { Stats: [{Type:"치명",Value:"76"},{Type:"기량",Value:"1179"}] },
    arkPassive: { Stats: [{Name:"치명",Point:0},{Name:"기량",Point:11}] },
    arkGrid: { Slots: [{Name:"구원",Grade:"고대",Point:20}] },
    skills: [{Name:"적룡포", Level:14, Tripods:[{Tier:0, Slot:1,Name:"반응 속도",IsSelected:true}]}],
    engravings: { Effects: [
      {Name:"원한",Grade:"유물",Level:4,EnhanceLevel:1},
      {Name:"저주받은 인형",Grade:"유물",Level:2,EnhanceLevel:7},
    ] },
  });
  const serialized = JSON.stringify(p);
  const active = new Set(["적룡포"]);
  const empty = freeChanges(p, active, "절정", new Set());
  assert.ok(!empty.some(c => c.group === "코어"));
  const changes = freeChanges(p, active, "절정", new Set(["공격"]), {});
  assert.deepEqual(new Set(changes.map(c => c.group)),new Set(["각인","코어","특성","트포"]));
  for (const c of changes) {
    const q = c.apply(p);
    assert.equal(q.arkPassive.stats!.reduce((n,x)=>n+(x.level ?? 0),0),11);
    assert.deepEqual(q.engravingDetails.map(e=>e.enhanceLevel),[1,7]);
    assert.equal(q.engravingDetails.find(e=>e.name==="저주받은 인형")!.apiLevel,2);
    assert.deepEqual(q.skills.map(s=>[s.name,s.level]),[["적룡포",14]]);
    assert.equal(q.arkGrid.cores[0].point,20);
    assert.equal(q.arkGrid.cores[0].grade,"고대");
    assert.deepEqual(q.gems,p.gems);
  }
  const score = (q: typeof p) => 100 + (q.arkGrid.cores[0].name === "공격" ? 10 : 0) +
    (q.engravingDetails[0].name === "저주받은 인형" ? 5 : 0);
  const result = await rankFreeChanges(p,100,changes,score,new AbortController().signal);
  assert.deepEqual(result.plans.map(x=>x.dps),[115,110,105]);
  const redundant = await rankFreeChanges(p,100,changes,
    q => score(q) === 115 ? 109 : score(q), new AbortController().signal);
  assert.deepEqual(redundant.plans.map(x=>x.dps),[110,105]);
  assert.equal(JSON.stringify(p),serialized);
});

test("부위별 스킬 피해·위력은 같은 부위의 반복 옵션만 합산하고 반지와 귀걸이를 구분한다", () => {
  const p = mapCharacterResponse({
    apiVersion: 11,
    profile: { Stats: [] },
    equipment: ["반지", "귀걸이", "귀걸이", "반지", "성물"].map((Type, i) => ({
      Type,
      Tooltip: "[마력 주입] 위상 5단계<br>마력 주입 효과<br>스킬 피해 +0.70%<br>스킬 피해 +0.70%<br>스킬 위력 +" + (i+1) + "%",
    })),
  });
  const stats = calculatePartTwo(p, []);
  assert.deepEqual(stats.skillSources.map(({name,power}) => [name,power]), [
    ["귀걸이 1",2], ["귀걸이 2",3], ["반지 1",1], ["반지 2",4], ["성물",5],
  ]);
  assert.ok(stats.skillSources.every(row => row.skill === 1.4));
  assert.ok(Math.abs(stats.skillSources.reduce((n,row) => n + row.skill, 0) - stats.baseSkill) < 1e-9);
  assert.equal(stats.skillSources.reduce((n,row) => n + row.power, 0),stats.power);
  p.partTwo = {power:11.31};
  const manual = calculatePartTwo(p, []);
  assert.equal(manual.skillSources.reduce((n,row) => n + row.power, 0),11.31);
  assert.equal(manual.skillSources.at(-1)?.name,"직접 입력");
});

test("바드 천상의 연주는 선택한 강인한 연주만 합산하고 구간 유효율만 공속에 반영한다", () => {
  for (const selected of [false, true]) {
    const support = supportPreview(mapCharacterResponse({
      apiVersion: 11,
      profile: {CharacterClassName:"바드", Stats:[]},
      skills: [{Name:"천상의 연주", Level:14, Tooltip:"파티원의 공격속도를 8.0% 증가시킨다.",
        Tripods:[{Name:"강인한 연주",IsSelected:selected}]}],
    }));
    assert.equal(support.buffs.haste,selected ? 16 : 8);
    assert.equal(support.buffs.hasteDetail.includes("강인한 연주"),selected);
    const p = growthFixture();
    p.support = support;
    assert.equal(calculatePartTwo(p, []).supportSpeed,0);
    support.enabled.haste = true;
    support.uptime.haste = 50;
    const stats = calculatePartTwo(p, []);
    assert.equal(stats.supportSpeed,selected ? 8 : 4);
    assert.equal(stats.supportMove,0);
  }
});

test("청맹반·청맹적은 적룡포 횟수로 주기를 계산하고 연격과 분리한다", async () => {
  const { standardFocusCycle, usesFlurryPair } = await import("../../src/domain/combat/part-two-cycle.ts");
  const open = ["청룡진","적룡필살","적룡포"].map(skillName => ({skillName}));
  const repeat = ["청룡진","맹룡열파","적룡포","굉열파"].map(skillName => ({skillName}));
  const cool = (name: string) => name === "적룡필살" ? 42.93 : name === "적룡포" ? 15.98 : 21.03;
  for (const id of ["jeoljeong-mana","jeoljeong-blunt"]) {
    const result = standardFocusCycle(id, open, repeat, cool)!;
    assert.equal(result.repeats, 2);
    assert.equal(result.count, 3);
    assert.equal(result.seconds.toFixed(2), "47.94");
    assert.equal(standardFocusCycle(id, [], repeat, cool)?.repeats, 3);
    assert.equal(standardFocusCycle(id, open, [], cool), null);
    assert.equal(standardFocusCycle(id, open, repeat, n=>n==="적룡필살"?52:cool(n))?.seconds,52);
    assert.equal(usesFlurryPair(id,"222",false),false);
  }
  assert.equal(usesFlurryPair("jeoljeong-222","111",true),true);
  assert.equal(standardFocusCycle("user-cycle-custom", open, repeat, cool),null);
});

test("연격 CPM은 토글에 따라 마지막 부분 반복을 제외하고 조우를 유지한다", async () => {
  const { cpmRounds } = await import("../../src/domain/combat/part-two-cycle.ts");
  assert.equal(cpmRounds(8.5,42.93,true).toFixed(2),"6.08");
  assert.equal(cpmRounds(8.5,42.93,false),6);
  assert.equal(cpmRounds(6,60,false),6);
  assert.equal(cpmRounds(1,42.93,false),1);
  assert.equal(cpmRounds(0,42.93,true),0);
  assert.equal(cpmRounds(Number.NaN,42.93,false),0);
});

test("절제 232는 공유본의 스킬과 트포를 채우고 보유 자원만 재배치한다",async()=>{
  const {applyControlBuild}=await import("../../src/domain/combat/control-apply.ts");
  const {GLAVIER_SKILL_TRIPODS}=await import("../../src/data/generated/glavier-skill-data.ts");
  const {requestedPreset}=await import("../../src/lib/consult-preset.ts");
  assert.deepEqual(requestedPreset("절제 232 프리셋으로 해줘"),{code:"232",mode:"auto"});
  assert.equal(requestedPreset("절제 232랑 연격 비교해 줘"),undefined);
  const current=setGridCore(pinnacleFixture(),1,{grade:"유물",point:14});
  const api=mapCharacterResponse({
    apiVersion:11,
    arkPassive:{Stats:["치명","특화","신속","기량"].map((Name,i)=>({Name,Point:[0,16,5,11][i]}))},
    engravings:{Effects:["원한","기습의 대가","아드레날린","저주받은 인형","돌격대장"].map((Name,i)=>({
      Name,Grade:"유물",Level:[4,3,2,1,4][i],EnhanceLevel:[1,7,1,7,1][i],
    }))},
  });
  current.arkPassive.stats=api.arkPassive.stats;
  current.raw.arkPassive=api.raw.arkPassive;
  current.engravingDetails=api.engravingDetails;
  current.skills=[];
  let inventory=selectGem([], "유성강천","피해",10);
  inventory=selectGem(inventory,"적룡포","피해",12);
  inventory=selectGem(inventory,"유성강천","가속",11);
  const original=structuredClone({current,inventory});
  const plan=applyControlBuild(current,inventory)!;
  const p=plan.profile;
  assert.equal(p.simulatedStyle,"절제");
  assert.equal(p.arkGrid.shorthand,"232");
  const cores=gridSlots(p.arkGrid);
  assert.deepEqual(cores.slice(0,3).map(c=>c?.name),["연가일섬","연환 타격","환영"]);
  assert.equal(cores[1]?.point,14);
  assert.equal(cores[1]?.grade,"유물");
  assert.deepEqual(cores.slice(3),gridSlots(current.arkGrid).slice(3));
  assert.deepEqual(p.arkGrid.effects,current.arkGrid.effects);
  assert.deepEqual(p.equipment,current.equipment);
  assert.deepEqual(p.arkPassive.stats?.map(s=>s.level),[15,0,13,4]);
  assert.deepEqual(p.engravingDetails.map(e=>e.enhanceLevel),[1,7,1,7,1]);
  assert.deepEqual(p.engravingDetails.map(e=>[e.name,e.apiLevel]),[
    ["기습의 대가",3],["아드레날린",2],["돌격대장",4],["예리한 둔기",1],["원한",4],
  ]);
  const active=p.skills.filter(s=>plan.priority.includes(s.name));
  assert.equal(active.length,10);
  assert.equal(spentPoints(active),480);
  assert.equal(active.find(s=>s.name==="일섬각")?.level,8);
  assert.equal(active.find(s=>s.name==="철량추")?.level,7);
  for(const skill of active) {
    if(skill.name==="맹룡난무")assert.deepEqual(skill.tripods.map(t=>t.name),["강인한 타격"]);
    else skill.tripods.forEach((t,i)=>assert.ok(GLAVIER_SKILL_TRIPODS[skill.name][i].includes(t.name)));
  }
  assert.deepEqual(plan.gems.map(g=>[g.skill,g.slot,g.level]),[
    ["연환섬","피해",10],["반월섬","피해",12],["연환섬","가속",11],
  ]);
  assert.deepEqual({current,inventory},original);
  assert.equal(applyControlBuild({...current,arkGrid:{...current.arkGrid,cores:[]}},inventory),null);
});

test("절제 112와 맹난 최판·출수 작열 222는 절정 프리셋과 구분된다",async()=>{
  const {applyControlBuild}=await import("../../src/domain/combat/control-apply.ts");
  const {starterForGrid,controlPresets}=await import("../../src/domain/combat/part-two-grid.ts");
  assert.deepEqual(controlPresets.map(p=>p.grid).sort(),["112","222","232","333"]);
  assert.equal(starterForGrid("절제","333"),"절제333");
  assert.equal(starterForGrid("절정","333"),"333");
  assert.equal(starterForGrid("절정","222"),"222");
  assert.equal(starterForGrid("절제","222"),"절제222");
  const current=pinnacleFixture();
  current.skills=[];
  const inventory=["적룡포","굉열파","청룡진","유성강천","반월섬"]
    .reduce((gems,name)=>selectGem(gems,name,"가속",10),selectGem([],"적룡포","피해",11));
  for(const code of ["112","절제222"] as const){
    const plan=applyControlBuild(current,inventory,code)!;
    const p=plan.profile;
    const is112=code==="112";
    assert.equal(p.arkGrid.shorthand,is112?"112":"222");
    assert.deepEqual(gridSlots(p.arkGrid).slice(0,3).map(c=>c?.name),is112?
      ["질풍연격","맹룡의 기운","환영"]:["연가일섬","비기승화","환영"]);
    const active=p.skills.filter(s=>plan.priority.includes(s.name));
    assert.equal(spentPoints(active),480);
    const tripod=(name:string,tier:number)=>active.find(s=>s.name===name)?.tripods[tier-1]?.name;
    assert.equal(tripod("맹룡난무",1),is112?"강인한 타격":"최후의 판단");
    assert.equal(tripod("열공참",3),is112?"초극회전":"단극회전");
    assert.equal(tripod("철량추",1),is112?"탁월한 기동성":"화력 조절");
    assert.deepEqual(plan.gems.filter(g=>g.slot==="가속").map(g=>g.skill).sort(),
      ["연환섬","반월섬","선풍참혼","맹룡열파",is112?"열공참":"청룡출수"].sort());
    assert.equal(plan.gems.find(g=>g.level===11)?.skill,"반월섬");
  }
});

test("절제 333의 맹룡오격과 이연격·공의연무를 적용한다",async()=>{
  const {applyControlBuild}=await import("../../src/domain/combat/control-apply.ts");
  const current=pinnacleFixture();
  current.skills=[];
  const plan=applyControlBuild(current,selectGem([],"적룡포","피해",11),"절제333")!;
  assert.deepEqual(gridSlots(plan.profile.arkGrid).slice(0,3).map(c=>c?.name),["맹룡오격","연환 타격","연격 난무"]);
  const active=plan.profile.skills.filter(s=>plan.priority.includes(s.name));
  assert.equal(spentPoints(active),480);
  for(const name of ["공의연무","이연격"]) assert.equal(active.find(s=>s.name===name)?.level,14);
  assert.equal(active.find(s=>s.name==="맹룡열파")?.tripods[1]?.name,"추가 베기");
  assert.equal(plan.gems[0].skill,"반월섬");
});

function pinnacleFixture() {
  return [0, 1, 2].reduce((p, slot) => setGridCore(p, slot, {grade: "고대"}), bossFixture());
}

test("부분 조회한 맹룡열파 트포를 제자리에 넣고 회도 14P는 우회 베기에만 반영한다", () => {
  const p = mapCharacterResponse({
    apiVersion: 11, profile: { CharacterClassName: "창술사" },
    skills: [{ Name: "맹룡열파", Level: 14, Tripods: [
      { Name: "우회 베기", IsSelected: true, Tier: 1, Slot: 0 },
    ] }],
  });
  assert.deepEqual(p.skills[0].tripods.map(t => t.name), ["없음", "우회 베기"]);
  const profile = pinnaclePreset(pinnacleFixture(), "333")!;
  const hit = (point: number, name: string) => {
    const q = setGridCore(profile, 2, { point });
    gridSlots(q.arkGrid)[2]!.description = "공급 의지력 17";
    return v11Hit("맹룡열파", ["없음", name], q).expectedDamage;
  };
  assert.ok(Math.abs(hit(14, "우회 베기") / hit(13, "우회 베기") - 1.3) < 1e-9);
  assert.equal(hit(14, "정교한 베기"), hit(13, "정교한 베기"));
  assert.ok(Math.abs(hit(20, "정교한 베기") / hit(20, "우회 베기") - 2.2 / (1.464 * 1.3)) < 1e-9);
  assert.ok(Math.abs(hit(10, "우회 베기") / hit(0, "우회 베기") - 1.01) < 1e-9);
});

test("절정 네 조합은 슬롯별 등급과 포인트, 혼돈, 젬, 원본을 보존한다", () => {
  assert.equal(pinnaclePreset(bossFixture(), "333"), null);
  const p = pinnacleFixture();
  const original = structuredClone(p);
  for (const code of ["222", "333", "113", "122"] as const) {
    const next = pinnaclePreset(p, code)!;
    assert.equal(next.arkGrid.shorthand, code);
    assert.deepEqual(next.arkGrid.effects, p.arkGrid.effects);
    const slots = gridSlots(next.arkGrid);
    const before = gridSlots(p.arkGrid);
    assert.deepEqual(slots.slice(3), before.slice(3));
    for (let i = 0; i < 3; i++) {
      assert.equal(slots[i]?.grade, before[i]?.grade);
      assert.equal(slots[i]?.point, before[i]?.point);
    }
  }
  assert.deepEqual(p, original);
  const mixed = setGridCore(p, 1, { name: "일점 집중", point: 14 });
  const rotation = createRotation(calculatePartTwo(mixed, []).combatRules);
  assert.equal(rotation("맹룡열파", true, [], 0, 14).fate, true);
});

test("메이저 코드와 해방의 날개는 아덴과 별도로 유효율을 적용하고 운명 강화는 켰을 때만 더한다", () => {
  for (const job of ["바드", "발키리"]) {
    const bard = job === "바드";
    const name = bard ? "용맹의 세레나데" : "빛의 해방";
    const profile = mapCharacterResponse({
      apiVersion: 11, profile: { CharacterClassName: job },
      skills: [{ Name: bard ? "세레나데 스킬" : "신앙 스킬" }],
    });
    const entry = {id:"1", name, grade:null, level:null, icon:null, description: bard
      ? "메이저 코드 : 사용한 버블에 따라 8, 12, 16초간 자신 및 파티원에게 용맹의 세레나데 기본 효과의 20.0%에 해당하는 적에게 주는 피해량 증가 효과를 부여한다."
      : "해방의 날개 : 빛의 해방 기본 효과의 20.0%에 해당하는 적에게 주는 피해량 증가 효과를 부여하고, 이동속도가 8.0% 증가한다."};
    profile.arkPassive.styles = [entry];
    profile.arkGrid.cores = [{...entry, point:17, tooltip:"[17P] 운명 발동 시 " + name + "의 아군 피해량 강화 효과가 10.0% 증가한다."}];
    const support = supportPreview(profile);
    const p = growthFixture();
    p.support = support;
    const bonus = bard ? 3 : 2;
    assert.equal(support.buffs.secondary, bonus);
    assert.equal(support.buffs.bright, 0);
    assert.equal(support.buffs.fateIdentity, 10);
    assert.equal(calculatePartTwo(p, []).supportMultiplier, 1);
    support.enabled.secondary = true;
    support.uptime = {secondary: 50};
    const half = calculatePartTwo(p, []);
    assert.equal(half.supportMove, bard ? 0 : 4);
    assert.equal(half.supportMultiplier, 1 + bonus / 200);
    support.enabled.moon = true;
    support.enabled.fate = true;
    assert.ok(Math.abs(calculatePartTwo(p, []).supportMultiplier -
      (1 + (support.buffs.moon + bonus / 2) * 1.1 / 100)) < 1e-9);
  }
});

test("적룡의 기운은 달 14P 발동 후 적룡포와 필살 중 한 번만 강화한다", () => {
  for (const moon of ["일점 집중", "집중 강화", "청룡기"]) {
    const p = setGridCore(setGridCore(gridFixture(), 0, { name: "적룡의 기운" }), 1, { name: moon });
    const rules = calculatePartTwo(p, []).combatRules;
    for (const name of ["적룡포", "적룡필살"]) {
      const cast = createRotation(rules);
      assert.equal(cast("청룡진", true, [], 0, 0).trigger, true);
      assert.equal(cast("굉열파", false, [], 1, 0).fate, false);
      const hit = cast(name, false, [], 2, 0);
      const spent = cast(name === "적룡포" ? "적룡필살" : "적룡포", false, [], 3, 0);
      assert.equal(hit.fate, true);
      assert.equal(spent.fate, false);
      assert.equal(spent.windowMultiplier, 1.05);
      const first = v11Hit(name, [], p, 14, hit);
      const base = v11Hit(name, [], p, 14, { ...hit, fate: false, windowMultiplier: 1 });
      assert.equal(first.arkGridOrder.forceBackAttack, true);
      assert.ok(Math.abs(first.scenarios[0].averageDamage / base.scenarios[2].averageDamage - 1.05 * 1.12) < 1e-9);
      assert.equal(cast(name, false, [], 10, 0).windowMultiplier, 1);
    }
  }
});

test("절제 운명은 발동 스킬 이후 대상만 횟수를 소모한다", () => {
  const source = changeCombatStyle(gridFixture(), "절제");
  for (const [sun, name, limit] of [["질풍연격","반월섬",2], ["연가일섬","연가비기",1], ["맹룡오격","맹룡열파",4]] as const) {
    const p = setGridCore(setGridCore(source, 0, {name:sun}), 1, { name:"비기승화" });
    const cast = createRotation(calculatePartTwo(p, []).combatRules, true);
    assert.equal(cast("열공참", false, ["최후의 판단"], 0, 0).trigger, true);
    for (let i=0; i<=limit; i++)
      assert.equal(cast(name, false, ["추가 베기"], i+1, 0).fate, i<limit);
  }
});

test("연환 타격은 네 번째 이후, 맹룡의 기운은 연가비기 이후 운명을 갱신한다", () => {
  const source = setGridCore(changeCombatStyle(gridFixture(), "절제"), 0, { name: "질풍연격" });
  for (const moon of ["연환 타격", "맹룡의 기운"]) {
    const p = setGridCore(source, 1, { name: moon });
    const cast = createRotation(calculatePartTwo(p, []).combatRules, true);
    for (let i=0; i<3; i++) assert.equal(cast("반월섬", false, [], i, 0).trigger, false);
    const sourceHit = cast(moon === "연환 타격" ? "반월섬" : "연가비기", false, [], 3, 0);
    assert.equal(sourceHit.trigger, true);
    assert.equal(sourceHit.fate, false);
    assert.equal(cast("반월섬", false, [], 4, 0).fate, true);
    assert.equal(cast("맹룡열파", false, [], 5, 0).fate, true);
    assert.equal(cast("반월섬", false, [], 6, 0).fate, false);
  }
});

test("혼돈의 해 쿨감과 달 방깎, 치명 피해는 등급과 단계에 따라 한 번만 반영한다", () => {
  const profile = pinnacleFixture();
  const chaos = (name: string, point: number, grade: string) =>
    setGridCore(profile, name === "흐르는 마나" ? 3 : 4, { name, point, grade });
  for (const [points, grade, amount] of [[13,"유물",0],[17,"유물",1.2],[20,"고대",2.39]] as const) {
    assert.ok(Math.abs(calculatePartTwo(chaos("흐르는 마나", points, grade), []).manaCoreCooldown - amount) < 1e-9);
  }
  const damage = (name: string, point: number) =>
    v11Hit("적룡포", ["파괴하는 창"], chaos(name, point, "고대")).expectedDamage;
  assert.ok(Math.abs(damage("강철의 흔적", 17) / damage("강철의 흔적", 0) - 1/(1-0.54*0.01)) < 1e-9);
  assert.ok(Math.abs(damage("치명적인 흔적", 17) / damage("치명적인 흔적", 0) - 1.015) < 1e-9);
});


test("절정 프리셋은 현재 스킬과 보석을 재배치하고 장비와 각인 강화 단계를 유지한다", async () => {
  const { applyPinnacleBuild } = await import("../../src/domain/combat/pinnacle-apply.ts");
  const p = pinnacleFixture();
  const more = mapCharacterResponse({apiVersion: 11, skills: [
    {Name:"맹룡열파",Level:10, DamageGem:{Level:"Lv.12"}},
    {Name:"사두룡격",Level:14,Tripods:["화력 조절","그림자 찌르기","약점 포착"].map(Name=>({Name,IsSelected:true}))},
    {Name:"유성강천",Level:14,Tripods:["약점 포착","화력 조절","지면 폭발"].map(Name=>({Name,IsSelected:true}))},
    {Name:"질풍참",Level:7}, {Name:"굉열파",Level:4},
  ]});
  p.skills.push(...more.skills);
  p.gems.push(...more.gems);
  const names = ["치명","특화","신속","기량"];
  p.arkPassive.stats = mapCharacterResponse({apiVersion:11,arkPassive:{
    Stats:names.map((Name,i)=>({Name,Point:[0,12,9,11][i]})),
  }}).arkPassive.stats;
  p.partTwo = {...p.partTwo, criticalStat:76, specialization:1435, swiftness:977, prowess:1179};
  const original = structuredClone(p);
  for (const code of ["222","333","113","122"] as const) {
    const edited = pinnaclePreset(p,code)!;
    const { profile, gems } = applyPinnacleBuild(p,p.gems,code)!;
    assert.deepEqual(profile.skills.find(s=>s.name==="사두룡격")?.tripods.map(t=>t.name),
      [code==="222" ? "화력 조절" : "재빠른 손놀림","그림자 찌르기","약점 포착"]);
    assert.deepEqual(profile.engravingDetails.map(e=>[e.level,e.enhanceLevel]),
      p.engravingDetails.map(e=>[e.level,e.enhanceLevel]));
    if (code === "222") assert.deepEqual(profile.engravingDetails,p.engravingDetails);
    else {
      assert.deepEqual(new Set(profile.engravings),new Set(["질량 증가","저주받은 인형","돌격대장","기습의 대가","원한"]));
      assert.equal(profile.skills.find(s=>s.name==="맹룡열파")?.tripods[1]?.name,code === "122" ? "추가 베기" : "우회 베기");
    }
    assert.deepEqual(profile.arkGrid,edited.arkGrid);
    if (code === "222") {
      assert.deepEqual(profile.skills.map(s=>s.level).filter(n=>n>1).sort(),p.skills.map(s=>s.level).filter(n=>n>1).sort());
    } else {
      assert.equal(profile.skills.find(s=>s.name==="사두룡격")?.level,14);
      assert.equal(profile.skills.find(s=>s.name==="반월섬")?.level,12);
      assert.equal(profile.skills.find(s=>s.name==="유성강천")?.level,14);
    }
    assert.deepEqual(gems.map(g=>[g.slot,g.level]),p.gems.map(g=>[g.slot,g.level]));
    assert.equal(new Set(gems.map(g=>g.id)).size,p.gems.length);
    assert.equal(gems.find(g=>g.level===12)?.skill,"적룡포");
    assert.equal(profile.skills.find(s=>s.name==="적룡필살")?.level,1);
    assert.deepEqual(profile.skills.find(s=>s.name==="유성강천")?.tripods.map(t=>t.name),
      ["약점 포착","화력 조절",code==="222" ? "지면 폭발" : "강력한 마무리"]);
    assert.equal(profile.arkPassive.stats?.reduce((sum,x)=>sum+(x.level??0),0),32);
    assert.equal(profile.equipment,p.equipment);
    assert.equal(profile.raw,p.raw);
    assert.equal(profile.support,p.support);
    const again = applyPinnacleBuild(profile,gems,code)!;
    assert.deepEqual(again.gems,gems);
    assert.deepEqual(again.profile,profile);
    assert.deepEqual(p, original);
  }
});


test("난무 수급 특화는 동일 특화 툴팁 또는 확인한 표본만 사용한다", () => {
  const p = bossFixture();
  const row = p.raw.profile!.Stats!.find(x => x.Type === "특화")!;
  row.Tooltip = ["타격 시 듀얼 게이지 회복량이 91.89% 증가합니다. 집중 스킬의 피해량이 110.25% 증가합니다."];
  assert.equal(calculatePartTwo(p, p.gems).gaugeBonus, 91.89);
  for (const [specialization, expected] of [[75,3.75],[1275,63.84],[1435,71.85],[1735,null]] as const) {
    assert.equal(calculatePartTwo({...p,partTwo:{specialization}}, p.gems).gaugeBonus, expected);
  }
  row.Tooltip = [];
  assert.equal(calculatePartTwo(p,p.gems).gaugeBonus,91.88);
});


test("2부 특성 표시식은 전체 표본 73개를 테이블 조회 없이 재현한다", async () => {
  const { attributeDisplayPercent, observedAttributes } = await import("../../src/data/part-two-attributes.ts");
  let samples = 0;
  for (const key of ["crit","focus","speed","cooldown","damage","ally"] as const) {
    for (const [points, expected] of Object.entries(observedAttributes[key])) {
      assert.equal(attributeDisplayPercent(key, Number(points)), expected, key + " " + points);
      samples++;
    }
    assert.equal(attributeDisplayPercent(key,0),0);
  }
  assert.equal(samples,73);
});

test("특화 1P 단위 변경은 집중 단타에 한 번만 적용되고 난무는 유지된다", () => {
  const p = bossFixture();
  const hit = (name:string) => v11Hit(name,[],p).expectedDamage;
  const focus = hit("적룡포");
  const flurry = hit("반월섬");
  assert.ok(focus > 0 && flurry > 0);
  for (const [specialization,percent] of [[1735,104.24],[1635,98.24],[1535,92.23],[1435,86.22],[1835,110.25]]) {
    p.partTwo = {...p.partTwo,specialization};
    assert.equal(calculatePartTwo(p,p.gems).focusPercent,percent);
    assert.ok(Math.abs(hit("적룡포")/focus - (100+percent)/210.25)<1e-8);
    assert.equal(hit("반월섬"),flurry);
  }
});


test("몽몽릴리아와 랜마몽의 보스 위력은 일반 스킬 피해에 35% 추가분만 한 번 더한다", () => {
  for (const [power, normal, extra, boss] of [[11.01,12.38,3.85,16.23],[11.31,19.87,3.95,23.82]]) {
    const p = mapCharacterResponse({apiVersion:11,profile:{Stats:[
      {Type:"스킬 위력",Value:String(power)}, {Type:"스킬 피해",Value:String(normal)},
    ]}});
    const c = calculatePartTwo(p,[]);
    assert.equal(c.skill,boss);
    assert.equal(c.statLines.skill.find(([k])=>k.includes("보스 추가"))?.[1],extra);
    assert.equal(calculatePartTwo({...p,partTwo:{nonBoss:true}},[]).skill,normal);
    assert.equal(calculatePartTwo({...p,partTwo:{skill:20}},[]).skill,20);
    assert.ok(!c.warnings.some(w => w.includes("스킬 위력은")));
    assert.equal(calculatePartTwo({...p,partTwo:{power:0}},[]).skill,Math.round((normal-power)*100)/100);
  }
});


test("몽몽도아가 기본공을 증감 내역에서 역산하고 운명 공증은 같은 스킬에만 적용한다", () => {
  const supporter = mapCharacterResponse({apiVersion:11, profile:{CharacterClassName:"도화가",Stats:[
    {Type:"공격력", Value:"804,512", Tooltip:["공격력 증감 효과로 공격력이 8,989 증가되었습니다."]},
  ]}});
  const support = supportPreview(supporter);
  assert.equal(support.base,795523);
  support.skills = [
    {name:"해그리기",rate:22,gem:11,gain:10000,fateGain:100},
    {name:"해우물",rate:12,gem:0,gain:9800,fateGain:500},
  ];
  support.enabled.fate = true;
  support.uptime.fate = 50;
  const p = bossFixture();
  const solo = calculatePartTwo(p,p.gems);
  p.support = support;
  assert.equal(calculatePartTwo(p,p.gems).attack,solo.attack! + 10150*0.99*1.0593);
  support.uptime.attack = 50;
  assert.equal(calculatePartTwo(p,p.gems).supportGain,5075*1.0593);
  support.enabled.attack = false;
  assert.equal(calculatePartTwo(p,p.gems).supportGain,0);
});

test("동료 성장 효과만 분리하며 사용자 입력 0도 우선한다",()=>{
  const p = attackFixture();
  p.raw.profile!.Stats!.push({Type:"기본 공격력",Value:"20.77%",Tooltip:[
    "기본 공격력이 20.77% 증가합니다.", "동료 성장 효과로 0.84%만큼 영구적으로 증가했습니다.",
  ]});
  assert.equal(calculatePartTwo(p,p.gems).inputs?.companionPercent,0.84);
  p.partTwo = {companionPercent:0};
  assert.equal(calculatePartTwo(p,p.gems).inputs?.companionPercent,0);
});

test("숙련도 상한 초과분은 25%만 일반·극대화 상한과 기댓값에 들어간다", () => {
  const p = bossFixture();
  const fromGear = mapCharacterResponse({
    apiVersion: 11,
    profile: {Stats: []},
    equipment: [{Type:"반지",Tooltip:"연마 5단계<br>숙련도 +200"}],
  });
  assert.equal(calculatePartTwo(fromGear,fromGear.gems).combatRules.maximum,1.0525);
  for (const [minRoll, lower, upper] of [[95.77,0.9577,1.05],[105,1.05,1.05],[109,1.05,1.06]]) {
    for (const maxChance of [0,3.5,100]) {
      p.partTwo = {...p.partTwo, minRoll, maxChance};
      const hit = v11Hit("적룡포", ["파괴하는 창"], p).scenarios[2];
      const roll = hit.rolls!;
      assert.deepEqual(roll.normal,[roll.reference*lower,roll.reference*upper]);
      assert.deepEqual(roll.maximized,[roll.reference*(lower+0.2),roll.reference*(upper+0.5)]);
      assert.ok(Math.abs(hit.averageDamage/roll.reference-(lower+upper)/2-maxChance*0.0035)<1e-10);
      assert.equal(hit.maximumDamage, maxChance ? roll.maximized[1] : roll.normal[1]);
      const multi = v11Hit("맹룡난무", ["강인한 타격"], p).scenarios[2].rolls!;
      for (const t of multi.perHit) assert.equal(t.maximized[1],t.reference*(upper+0.5));
    }
  }
});

test("2부 보스 전 스킬 레벨·트포 조합과 툴팁 피해율 대조", () => {
  const p = bossFixture(), c = calculatePartTwo(p,p.gems);
  const repeats:Record<string,number[]> = {선풍참혼:[1,2,1,1,1,1],반월섬:[2,1,1],질풍참:[3,1],굉열파:[1,1,3,1],절룡세:[2]};
  let levels = 0, combinations = 0, direct = 0, picks = 0;
  for (const skill of Object.values(GLAVIER_SKILL_BY_NAME)) {
    const name = skill.name;
    const hit = (names:string[], level:number) => v11Hit(name,names,p,level,undefined,c);
    const fixed = ["연가비기","맹룡난무","적룡필살"].includes(name);
    const groups = GLAVIER_SKILL_TRIPODS[name];
    const base = hit([], fixed ? 1 : 14);
    const multipliers = new Map<string,number>();
    for (const effect of skill.tripods) {
      const single = hit([effect.name],fixed ? 1 : 14);
      if (effect.effectType === "치명타 확률 가산") {
        const increase = single.scenarios[0].rawCriticalRate-base.scenarios[0].rawCriticalRate;
        assert.ok(Math.abs(increase-effect.percentValue!) < 1e-10, name+effect.name);
      }
      if (effect.effectType === "치명타 피해 가산") {
        const increase = single.combat.stages.criticalDamageMultiplier-base.combat.stages.criticalDamageMultiplier;
        assert.ok(Math.abs(increase-effect.percentValue!) < 1e-10, name+effect.name);
      }
      if (effect.effectType.startsWith("스킬 쿨타임 정량")) {
        const cd = resolveGlavierSkillCooldown({skillName:name,partTwo:true,selectedTripodNames:[effect.name]})!;
        const seconds = ["선풍참혼","철량추"].includes(name) ? 2 : effect.flatValue!;
        assert.equal(cd.cooldownSeconds,cd.baseCooldownSeconds+(effect.name==="기절 효과"?seconds:-seconds));
      }
      if (effect.effectType !== "대미지 배율") continue;
      const rates = Array.from((effect.description ?? "").matchAll(/([0-9.]+)%/g),m=>Number(m[1]));
      const special:Record<string,number> = {
        "이연격/대지 베기":0, "이연격/속성 강타":94.8, "사두룡격/최후의 창":200*0.30,
        "질풍참/강화된 일격":60, "일섬각/강회전":80, "풍진격/내려치기":83,
      };
      const rate = special[name+"/"+effect.name] ?? rates.at(-1);
      assert.ok(rate !== undefined && Number.isFinite(rate),name+effect.name);
      multipliers.set(effect.name,1+rate/100);
      direct++;
    }
    const combinationsFor = (tierCount:number) => groups.slice(0,tierCount).reduce<string[][]>(
      (sets,tier)=>sets.flatMap(set=>["",...tier].map(t=>t?[...set,t]:set)),[[]]);
    picks+=groups.flat().length;
    for(let level=1;level<=(fixed?1:14);level++) {
      levels++;
      const constant = skill.damageCoefficientRows.reduce((sum,row,i)=>sum+row.values[level-1]*(repeats[name]?.[i]??1),0);
      for(const names of combinationsFor(level>=10?3:level>=7?2:level>=4?1:0)){
        const result = hit(names,level);
        assert.equal(result.motionConstant,constant);
        assert.equal(result.motionMultiplier,skill.motionMultiplier[level-1]);
        assert.ok(result.motionMultiplier>0 && constant>0);
        const product = names.reduce((n,t)=>n*(multipliers.get(t)??1),1);
        assert.ok(Math.abs(result.tripodDamageMultiplier-product)<1e-10,name+" "+names+" "+product+" vs "+result.tripodDamageMultiplier);
        for (const scenario of result.scenarios) assert.ok(Number.isFinite(scenario.averageDamage) && scenario.averageDamage>0,name);
        combinations++;
      }
    }
  }
  assert.deepEqual({levels,picks,direct,combinations},{levels:283,picks:160,direct:65,combinations:6063});
});

test("최후의 판단 게이지 부족, 보스 대상 조건과 일기당천 단일 대상 차감",()=>{
  const p = bossFixture();
  p.partTwo = {...p.partTwo, noGauge:true};
  for (const skill of Object.values(GLAVIER_SKILL_BY_NAME)) {
    for (const t of skill.tripods.filter(x=>x.name==="최후의 판단"))
      assert.equal(v11Hit(skill.name,[t.name],p).tripodDamageMultiplier,1);
  }
  assert.equal(v11Hit("맹룡난무",["최후의 판단"],p).awakeningDamageMultiplier,1.15);
  p.partTwo.nonBoss=true;
  for(const skill of Object.values(GLAVIER_SKILL_BY_NAME)){
    for(const t of skill.tripods.filter(x=>x.name==="약점 포착"))
      assert.equal(v11Hit(skill.name,[t.name],p).tripodDamageMultiplier,1);
  }
  for(const [names,value] of [[[],0],[["일기당천"],1],[["그림자 찌르기","일기당천"],1.8]] as const)
    assert.equal(resolveGlavierSkillCooldown({skillName:"사두룡격",partTwo:true,selectedTripodNames:names})?.onHitReductionSeconds,value);
});

test("원정대·카드 미제공 시 조회 공격력을 유지하고 장비 변경·복원 시 공격력과 단타를 재현한다",()=>{
  const source = growthFixture();
  const inputs = calculatePartTwo(source,[]).inputs!;
  const known = {...inputs, expedition:1845,cards:343,companionPercent:0.84};
  const observed = equipmentAttack(known,false);
  source.raw.profile!.Stats = [{Type:"공격력",Value:String(observed.final),
    Tooltip:["기본 공격력은 "+Math.floor(observed.base)+" 입니다."]}];
  const p = mapCharacterResponse(source.raw);
  p.partTwo = {companionPercent:0.84};
  const original = calculatePartTwo(p,[]);
  assert.equal(original.attack,observed.final);
  assert.ok(original.missingPrimary && original.missingPrimary.min<=2188 && original.missingPrimary.max>=2188);
  const hit = () => v11Hit("적룡포",["파괴하는 창","약점 포착"],p).scenarios[2].averageDamage;
  const before = hit();
  const pos = p.equipment.findIndex(x=>x.slot==="성물");
  p.equipment[pos]=editGrowth(p.equipment[pos],{type:"phase",level:9});
  const edited = calculatePartTwo(p,[]);
  const exact = equipmentAttack({...edited.inputs!,expedition:1845,cards:343},false);
  assert.ok(edited.attackRange && edited.attackRange[0]<=exact.final && edited.attackRange[1]>=exact.final);
  assert.ok(hit()>before);
  p.equipment[pos]=editGrowth(p.equipment[pos],{type:"phase",level:5});
  assert.equal(hit(),before);
  assert.equal(calculatePartTwo(p,[]).attack,observed.final);
  p.partTwo={...p.partTwo,expedition:1845,cards:343};
  assert.equal(calculatePartTwo(p,[]).missingPrimary,null);
  assert.equal(hit(),before);
});

test("동일 캐릭터의 중복 요청은 합치고 편집본과 갱신 실패가 저장본에 영향을 주지 않는다",async()=>{
  const {lookupCharacter} = await import("../../src/lib/character-storage.ts");
  let requests=0;
  const fetch = async () => ({...growthFixture(),name:"CacheTest",server:String(++requests)});
  const [first,second] = await Promise.all([lookupCharacter(" CacheTest ",fetch),lookupCharacter("cachetest",fetch)]);
  assert.equal(requests,1);
  first.profile.equipment.length=0;
  assert.ok(second.profile.equipment.length);
  const cached = await lookupCharacter("CacheTest",fetch,{main:false});
  assert.ok(cached.cached && cached.profile.equipment.length);
  assert.equal(requests,1);
  await assert.rejects(lookupCharacter("CacheTest",async()=>{throw new Error("offline")},{refresh:true}));
  assert.ok((await lookupCharacter("CacheTest",fetch)).cached);
  const refreshed = await lookupCharacter("CacheTest",fetch,{refresh:true});
  assert.equal(refreshed.cached,false);
  assert.equal(requests,2);
});

test("특성 0~16P와 펫 160의 환산치는 표시 표본으로 가능한 구간 안에 있다",async()=>{
  const {attributeRange,convertedAttribute,observedAttributes} = await import("../../src/data/part-two-attributes.ts");
  for(const [key,base] of Object.entries({crit:76,focus:75,speed:77,cooldown:77,damage:79,ally:79}) as [import("../../src/data/part-two-attributes.ts").AttributeEffect,number][]) {
    for(const [points,v] of Object.entries(observedAttributes[key])) {
      assert.deepEqual(attributeRange(key,Number(points)),{min:v,max:v});
    }
    for (const pet of [0,160]) for(let i=0;i<=16;i++) {
      const points=base+pet+100*i, range=attributeRange(key,points);
      const actual=convertedAttribute(key,points);
      assert.ok(range.min<=actual && range.max>=actual && range.max-range.min<0.010001);
    }
  }
  assert.deepEqual(attributeRange("focus",1635),{min:98.23,max:98.24});
});

test("절정 4세트 등급 및 10·14·17·20P에 따른 운명, 강제 백과 스킬 배율",async()=>{
  const {withPinnacleSkills}=await import("../../src/domain/combat/part-two-style.ts");
  for(const code of ["222","333","113","122"] as const)
    for(const grade of ["고대","유물"] as const)
      for(const point of [10,14,17,20]) {
        const origin=pinnacleFixture();
        let p=pinnaclePreset(origin,code)!;
        for(const index of [0,1,2]) p=setGridCore(p,index,{grade,point});
        const filled=withPinnacleSkills(p,["맹룡열파","적룡포","맹룡열파","맹룡난무"]);
        assert.equal(filled.skills.filter(s=>s.name==="맹룡열파").length,1);
        assert.equal(filled.skills.find(s=>s.name==="적룡포")?.level,14);
        assert.deepEqual(filled.raw,origin.raw);
        const c=calculatePartTwo(p,p.gems), cast=createRotation(c.combatRules);
        const blue=cast("청룡진",false,[],0,0);
        const red=cast("적룡포",true,[],1,16);
        const finish=cast("적룡필살",false,[],2,45);
        assert.equal(blue.trigger,code==="333" && point>=14);
        assert.equal(red.trigger,code!=="333" && point>=14);
        assert.equal(red.fate,code!=="333" && point>=17);
        assert.equal(finish.fate,code==="222" && point>=17);
        const hit=v11Hit("적룡포",["파괴하는 창"],p,14,red,c);
        assert.equal(hit.arkGridOrder.forceBackAttack,code.startsWith("1") && point>=17);
        assert.equal(c.combatRules.strikeDamage,code.endsWith("2") && point>=17 ? grade==="고대"?1.07:1.05:1);
        if(code==="333") {
          const expected=(point>=14?1.07:1)*(point>=17?(grade==="고대"?1.10:1.08):1);
          assert.ok(Math.abs(hit.arkGridOrder.damageMultiplier-expected)<1e-9);
        }
      }
});

test("연가심공 0회는 222 운명도 제거하며 자동 표시 횟수 재입력은 시점을 유지한다",async()=>{
  const {resolveBuffOverride,cycleYeongaRequest,cpmRounds}=await import("../../src/domain/combat/part-two-cycle.ts");
  assert.equal(cpmRounds(1,42.93,true),1);
  assert.equal(resolveBuffOverride(5.08,5.08175,6.08175),undefined);
  assert.equal(resolveBuffOverride(6.08,5.08175,6.08175),6.08175);
  assert.equal(resolveBuffOverride(0,5.08175,6.08175),0);
  const cast=createRotation(calculatePartTwo(gridFixture(),[]).combatRules);
  const hit=cast("적룡포",cycleYeongaRequest(true,0,0,1,6.08175),[],0,16);
  assert.equal(hit.trigger,false);
  assert.equal(hit.fate,false);
  assert.equal(hit.weakness,false);
  assert.equal(cycleYeongaRequest(true,undefined,1,1,3),true);
});

test("4직업 서포터 기량과 낙인은 선택된 효과만 한 번 사용하고 공증 합계를 우선한다",()=>{
  for(const job of ["도화가","바드","홀리나이트","발키리"]) {
    const p=mapCharacterResponse({apiVersion:11,profile:{CharacterClassName:job,Stats:[
      {Type:"기량",Value:"1,179"},{Type:"공격력",Value:"804512",Tooltip:["기본 공격력은 795523 입니다."]},
    ]},skills:[{Name:"낙인기",Tooltip:"낙인으로 받는 피해가 10% 증가한다.",
      Tripods:[{Name:"빛의 흔적",IsSelected:false,Tooltip:"받는 피해가 10.0% 증가한다."}]}]});
    assert.equal(supportPreview(p).amount,29.53);
    assert.equal(supportPreview(p).buffs.brand,0);
    p.raw.skills![0].Tripods![0].IsSelected=true;
    p.raw.profile!.Stats!.push({Type:"아군 공격력 강화",Value:"81.89%"});
    const s=supportPreview(p);
    assert.equal(s.amount,81.89);
    assert.equal(s.buffs.brand,10);
    const dealer=bossFixture();
    dealer.support=s;
    for(const rate of [0,50,100]) {
      s.uptime.brand=rate;
      assert.equal(calculatePartTwo(dealer,[]).supportMultiplier,1+rate/1000);
    }
  }
});

test("청맹적 보석 순위는 피해와 가속을 분리하고 극특 이속 상한에서 후보를 끊는다",async()=>{
  const {applyPinnacleBuild,bestChangStyle}=await import("../../src/domain/combat/pinnacle-apply.ts");
  const p=pinnacleFixture();
  const names=["치명","특화","신속","기량"];
  p.arkPassive.stats=mapCharacterResponse({apiVersion:11,arkPassive:{
    Stats:names.map((Name,i)=>({Name,Point:[0,12,9,11][i]})),
  }}).arkPassive.stats;
  p.partTwo={...p.partTwo,criticalStat:76,specialization:1435,swiftness:977,prowess:1179};
  const visited=new Set<number>();
  const best=bestChangStyle(p,q=>{
    const swift=q.arkPassive.stats![2].level!;
    visited.add(swift);
    assert.equal(q.arkPassive.stats![1].level,16);
    assert.equal(q.partTwo!.specialization,1835);
    assert.equal(q.partTwo!.swiftness,77+100*swift);
    return {move:129+2*swift,dps:100+swift*100-Math.abs(q.arkPassive.stats![0].level!-4)};
  });
  assert.equal(Math.max(...visited),6);
  assert.deepEqual(best?.profile.arkPassive.stats?.map(x=>x.level),[4,16,6,6]);
  const cooldown=bestChangStyle(p,q=>{
    const swift=q.arkPassive.stats![2].level!;
    return {move:129+2*swift,dps:swift<6 ? 999 : 100-Math.abs(8-swift)};
  },true);
  assert.equal(cooldown?.profile.arkPassive.stats?.[2].level,8);
  const inv=(["피해","가속"] as const).flatMap(slot=>Array.from({length:slot==="피해"?6:5},(_,i)=>({
    ...p.gems[0],id:slot+i,slot,skill:"test"+i,level:7+i,
  })));
  for(const code of ["333","113","122"] as const){
    const result=applyPinnacleBuild(p,inv,code)!;
    const byLevel=(slot:string)=>result.gems.filter(g=>g.slot===slot).sort((a,b)=>b.level!-a.level!).map(g=>g.skill);
    assert.deepEqual(byLevel("피해"),code==="122"
      ?["적룡포","굉열파","유성강천","사두룡격","맹룡열파","반월섬"]
      :["적룡포","맹룡열파","굉열파","유성강천","사두룡격","반월섬"]);
    assert.deepEqual(byLevel("가속"),["적룡포","맹룡열파","굉열파","유성강천","청룡진"]);
  }
});

import { createJeoljeong222SectionedEntries, specialFlurry } from "../../src/domain/combat/flurry-cycle.ts";
import { skillCost, spentPoints, requiredTripod, MAX_SKILL_POINTS } from "../../src/domain/combat/skill-budget.ts";
import { encodeSetting, decodeSetting } from "../../src/lib/share-setting.ts";
import { pointMoves, gemUpgrades } from "../../src/domain/combat/upgrade-options.ts";

test("연격 철량추는 양 구간에 들어가며 10레벨 이상 짝만 순서대로 고른다", () => {
  const iron = {name:"철량추",level:10};
  const names = ["반월섬","맹룡열파","선풍참혼","회선창"];
  for (let i=0;i<=4;i++) {
    const skills = [iron,{name:"청룡진",level:10},...names.map((name,j) => ({name,level:j<i ? 9 : 10})).reverse()];
    const entries = createJeoljeong222SectionedEntries(skills);
    const group = (section:string) => entries.filter(e=>e.section===section).map(e=>e.skillName);
    assert.deepEqual(group("repeat-flurry"),["철량추","청룡진"]);
    assert.deepEqual(group("repeat-flurry-2"), i===4 ? ["철량추"] : ["철량추", names[i]]);
    assert.deepEqual(group("encounter").slice(0,2),["철량추","청룡진"]);
  }
});

test("4난무는 맹룡열파 먼저, 회선창 7레벨 경계와 연격 기본 조합을 보존한다", () => {
  const skills = ["맹룡열파","반월섬","청룡진","회선창"].map((name,i)=>({name,level:i===3?7:10}));
  assert.deepEqual(specialFlurry(skills),[["반월섬","청룡진"],["맹룡열파","회선창"]]);
  for(const s of skills) assert.equal(specialFlurry(skills.map(x=>x===s?{...x,level:x.level-1}:x)),null);
  const orig = ["청룡진","반월섬","선풍참혼","질풍참"].map(name=>({name,level:10}));
  assert.deepEqual(createJeoljeong222SectionedEntries(orig).filter(e=>e.section.startsWith("repeat-flurry"))
    .map(e=>e.skillName),["반월섬","청룡진","선풍참혼","질풍참"]);
});

test("483P 한도와 초각성 트포 단일 선택", () => {
  const pool = [14,14,14,14,10,10,10,7,7,4,4].map(level=>({name:"일반",level}));
  const used = pool.reduce((sum,s)=>sum+skillCost(s),0);
  assert.equal(used,480);
  assert.ok(used + 6 > MAX_SKILL_POINTS);
  for (const name of ["적룡필살","맹룡난무"]) {
    const skill = requiredTripod({...testSetting().character.skills[0],name,level:1,tripods:[]});
    assert.equal(skill.tripods.length,1);
    assert.equal(spentPoints([skill]),0);
    assert.equal(requiredTripod({...skill,tripods:[...skill.tripods,...skill.tripods]}).tripods.length,1);
  }
});

test("공유 링크는 원본 보관 정보와 다른 안을 제외하고 현재 스냅샷만 복원한다",async()=>{
  const input=testSetting();
  input.alternateStyle=testSetting();
  input.character.raw.profile={...input.character.raw.profile,GuildName:"비공개"};
  const link=await encodeSetting(input);
  const restored=await decodeSetting(link);
  assert.equal(restored.character.raw.profile?.GuildName,undefined);
  assert.equal(restored.alternateStyle,undefined);
  assert.deepEqual(restored.cycle,input.cycle);
  await assert.rejects(decodeSetting("v2.test"));
  await assert.rejects(decodeSetting(link.slice(0,-12)));
});

test("보석 효율은 한 번에 한 보석만, 특성은 한 칸만 옮긴다",()=>{
  const p=testSetting().character;
  const inventory=selectGem([], "적룡포","피해",11,[]);
  assert.equal(gemUpgrades(p,inventory,0)[0].inventory[0].level,12);
  assert.equal(inventory[0].level,11);
  assert.equal(gemUpgrades(p,inventory,10).length,0);
  p.arkPassive.stats=["치명","특화","신속","기량"].map((name,i)=>({id:name,name,level:[0,16,5,11][i]})) as typeof p.arkPassive.stats;
  assert.equal(pointMoves(p).length,7);
  for(const move of pointMoves(p)) {
    assert.equal(move.profile.arkPassive.stats!.reduce((n,s)=>n+s.level!,0),32);
    assert.ok(move.profile.arkPassive.stats!.every(s=>s.level!<=16));
  }
});

test("창식이 7스킬 조회본에서 연격으로 바꾸면 질풍참까지 개방한다", async () => {
  const {applyPinnacleBuild} = await import("../../src/domain/combat/pinnacle-apply.ts");
  const p = pinnaclePreset(pinnacleFixture(),"333")!;
  p.skills = mapCharacterResponse({apiVersion:11,skills:
    ["적룡포","굉열파","사두룡격","유성강천","맹룡열파","반월섬","청룡진"]
      .map((Name,i)=>({Name,Level:[14,14,14,14,14,12,10][i]}))}).skills;
  const result = applyPinnacleBuild(p,p.gems,"222")!;
  const active=result.profile.skills.filter(s=>result.priority.includes(s.name));
  assert.equal(active.length,8);
  assert.equal(active.find(s=>s.name==="질풍참")?.level,7);
  assert.equal(active.find(s=>s.name==="선풍참혼")?.level,10);
  assert.ok(spentPoints(active)<=483);
});

test("절제에서 전환하며 생성한 222 코어는 기존 연격 스냅샷으로 취급하지 않는다", async () => {
  const {applyPinnacleBuild} = await import("../../src/domain/combat/pinnacle-apply.ts");
  const p = pinnaclePreset(pinnacleFixture(),"222")!;
  const result = applyPinnacleBuild(p,p.gems,"222",undefined,"auto",true)!;
  assert.ok(!result.preserveRoster);
  assert.deepEqual(result.profile.equipment,p.equipment);
  assert.deepEqual(result.gems.map(g=>g.level),p.gems.map(g=>g.level));
  assert.ok(result.priority.includes("적룡포"));
});

test("절제 조회본에 집중 스킬이 없어도 절정 프리셋의 레벨과 열린 트포를 모두 채운다",async()=>{
  const {applyPinnacleBuild}=await import("../../src/domain/combat/pinnacle-apply.ts");
  const {changeCombatStyle}=await import("../../src/domain/combat/part-two-style.ts");
  const {GLAVIER_SKILL_TRIPODS}=await import("../../src/data/generated/glavier-skill-data.ts");
  const p=pinnacleFixture();
  p.skills=mapCharacterResponse({apiVersion:11,skills:["반월섬","맹룡열파","청룡진","회선창","선풍참혼","철량추"]
    .map(Name=>({Name,Level:14}))}).skills;
  const input=changeCombatStyle(changeCombatStyle(p,"절제"),"절정");
  const before=structuredClone(input);
  for(const code of ["222","333","113","122"] as const) {
    for(const mode of (code==="222"?["auto","basic","four","iron"] as const:["auto"] as const)){
      const plan=applyPinnacleBuild(input,p.gems,code,undefined,mode,true)!;
      const active=plan.profile.skills.filter(s=>plan.priority.includes(s.name));
      assert.equal(active.length,plan.priority.length);
      assert.equal(spentPoints(active),code==="222"?(mode==="iron"?432:452):468);
      for(const skill of active){
        assert.equal(skill.level,code==="222"
          ? ["적룡포","사두룡격","유성강천","굉열파"].includes(skill.name)?14:["회선창","질풍참"].includes(skill.name)?7:10
          : skill.name==="반월섬"?12:skill.name==="청룡진"?10:14);
        GLAVIER_SKILL_TRIPODS[skill.name].forEach((tier,i)=>{
          const t=skill.tripods[i].name;
          if(skill.level>=[4,7,10][i])assert.ok(tier.includes(t),skill.name+" "+t);
          else assert.equal(t,"없음");
        });
      }
      assert.deepEqual(active.find(s=>s.name==="굉열파")?.tripods.map(t=>t.name),["재빠른 손놀림","파괴하는 창","공파섬"]);
      assert.deepEqual(plan.profile.skills.find(s=>s.name==="적룡필살")?.tripods.map(t=>t.name),["관통 필살"]);
      assert.deepEqual(input,before);
    }
  }
  const direct=applyPinnacleBuild(input,p.gems,"222")!;
  assert.equal(spentPoints(direct.profile.skills.filter(s=>direct.priority.includes(s.name))),452);
});

test("연격 세부 프리셋은 장비와 특성, 보석 수량을 유지하고 구성을 교체한다", async () => {
  const {applyPinnacleBuild} = await import("../../src/domain/combat/pinnacle-apply.ts");
  const original = pinnacleFixture();
  const p = pinnaclePreset(original,"222")!;
  for(const mode of ["basic","iron","four"] as const) {
    const result=applyPinnacleBuild(p,p.gems,"222",undefined,mode)!;
    const active=result.profile.skills.filter(s=>result.priority.includes(s.name));
    assert.deepEqual(result.profile.equipment,p.equipment);
    assert.deepEqual(result.profile.arkPassive.stats,p.arkPassive.stats);
    assert.deepEqual(result.gems.map(g=>g.level),p.gems.map(g=>g.level));
    assert.ok(spentPoints(active)<=483);
    const cycle=createJeoljeong222SectionedEntries(active);
    assert.deepEqual(cycle.filter(x=>x.section==="repeat-flurry-2").map(x=>x.skillName),
      mode==="basic"?["선풍참혼","질풍참"]:mode==="iron"?["철량추","반월섬"]:["맹룡열파","회선창"]);
  }
});

test("공유 자료에는 프리셋과 사이클만 남고 캐릭터 식별자와 API 원문은 제외된다", async () => {
  const {presetReference}=await import("../../src/lib/share-setting.ts");
  const data=testSetting();
  data.character.name="이름비공개";
  const ref=presetReference(data);
  assert.equal(ref.cycle[0].skillName,"적룡포");
  assert.equal(JSON.stringify(ref).includes("이름비공개"),false);
  assert.ok(!("raw" in ref));
  assert.ok(!("equipment" in ref));
});


test("직화 꼬치구이 1·2%와 채끝 정식 12000은 만찬과 공존하고 요리끼리는 교체된다",()=>{
  const raw=attackFixture().raw;
  raw.profile!.Stats=raw.profile!.Stats!.filter(x=>x.Type!=="만찬 주스탯 증가율");
  const p=mapCharacterResponse(raw);
  const api=p.raw.profile!.Stats!.find(x=>x.Type==="공격력")!;
  const base=calculatePartTwo(p,p.gems).inputs!;
  for(const [food,weapon,primary] of [["skewer",1,0],["specialSkewer",2,0],["steak",0,12000]] as const){
    const expected=equipmentAttack({...base,weaponPercent:base.weaponPercent+weapon,equipmentPrimary:base.equipmentPrimary+primary},false);
    api.Tooltip=["기본 공격력 : "+Math.floor(expected.base)];
    api.Value=String(expected.final);
    const fresh=mapCharacterResponse(p.raw);
    const auto=calculatePartTwo(fresh,fresh.gems);
    assert.equal(auto.food,food);
    assert.equal(auto.attack,expected.final);
    assert.equal(auto.estimate!.weapon,expected.weapon);
    assert.equal(auto.estimate!.primary,expected.primary);
    fresh.partTwo={food:"none"};
    const clear=calculatePartTwo(fresh,fresh.gems);
    assert.ok(clear.attack!<auto.attack!);
    assert.equal(clear.estimate!.weapon,equipmentAttack(base,false).weapon);
    fresh.partTwo={food:"azena"};
    assert.deepEqual(calculatePartTwo(fresh,fresh.gems).estimate,equipmentAttack(base,true));
    fresh.partTwo={food};
    assert.equal(calculatePartTwo(fresh,fresh.gems).attack,auto.attack);
    fresh.partTwo={food,banquetPercent:5};
    assert.equal(calculatePartTwo(fresh,fresh.gems).estimate!.primary,equipmentAttack({...base,banquetPercent:5,equipmentPrimary:base.equipmentPrimary+primary},false).primary);
  }
});

test("원본 요리를 판정할 수 없어도 장비 추정치로 기준을 바꾸지 않고 요리 증분만 반영한다",()=>{
  const p=attackFixture(1081393);
  const base=calculatePartTwo(p,p.gems);
  assert.equal(base.inferred,null);
  for(const food of ["skewer","specialSkewer","steak"] as const){
    const next=calculatePartTwo({...p,partTwo:{food}},p.gems);
    assert.ok(next.attack!>base.attack!);
    assert.equal(next.attackSource,"도핑 변경 추정");
  }
});
