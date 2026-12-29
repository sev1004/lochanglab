import { fixedSlotQuestion } from "../../src/domain/combat/consult-setting-question.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { mapCharacterResponse } from "../../src/domain/character/character-mapper.ts";
import { freeChanges } from "../../src/domain/combat/free-optimizer.ts";
import {
  bookLevels,
  statTransfer,
} from "../../src/domain/combat/consult-opportunity.ts";
import {
  settingCpmQuestion,
  settingAlternatives,
  checkedSettingEdit,
  checkedSlotComparison,
  cpmProfile,
  compareSettingCpm,
  type SettingSampler,
} from "../../src/domain/combat/consult-setting-cpm.ts";
import { raidCpmBasis } from "../../src/domain/combat/consult-raid-cpm.ts";
import { adviceBuild, chainSpeedConcern, consultChanges, massIntent, optimizeBookSlots } from "../../src/domain/combat/consult-build.ts";
import { statedCpm } from "../../src/domain/combat/consult-setting-question.ts";
import { settingCpmNote } from "../../src/domain/combat/consult-setting-cpm.ts";
import { parseSession } from "../../src/lib/consult-session.ts";
import { effectiveAttackSpeedChanged } from "../../src/domain/combat/consult-speed.ts";

test("연격 자동 손익분기점은 상담 공속의 상한 적용 후 변동에만 붙인다",()=>{
  assert.equal(effectiveAttackSpeedChanged(139.17,139.17),false);
  assert.equal(effectiveAttackSpeedChanged(139.17001,139.17),false);
  assert.equal(effectiveAttackSpeedChanged(140,140.63),false);
  assert.equal(effectiveAttackSpeedChanged(142,151),false);
  assert.equal(effectiveAttackSpeedChanged(139.17,140.63),true);
  assert.equal(effectiveAttackSpeedChanged(140.63,130.63),true);
  assert.equal(effectiveAttackSpeedChanged(NaN,139),false);
});

const profile = mapCharacterResponse({
  apiVersion: 11,
  profile: {
    Stats: [
      { Type: "기량", Value: "1179" },
      { Type: "신속", Value: "577" },
    ],
  },
  arkPassive: {
    Stats: [
      { Name: "기량", Point: 11 },
      { Name: "신속", Point: 5 },
    ],
  },
  engravings: {
    Effects: [
      { Name: "마나 효율 증가", Grade: "유물", Level: 4, EnhanceLevel: 1 },
      { Name: "저주받은 인형", Grade: "유물", Level: 4, EnhanceLevel: 7 },
    ],
  },
});
const changes = (level = 1) =>
  freeChanges(profile, new Set(), "절정", new Set(), {
    아드레날린: level,
    "질량 증가": 4,
  });
const move = { from: "기량", to: "신속", points: 1 };
for (const ending of [
  "8.5 CPM에서 어때?",
  "8.5 CPM 기준으로 어때?",
  "CPM이 8.5에서 8.3으로 내려가면?",
  "8.30에서 8.40 CPM으로 올리면?",
  "8.5 CPM이면?",
]) {
  test("조사와 CPM 문구가 특성 이동 방향을 바꾸지 않는다 · " + ending, () => {
    const q = "기량 1P를 신속으로 옮기면 " + ending;
    assert.deepEqual(statTransfer(q), move);
    assert.deepEqual(settingCpmQuestion(q)?.transfer, move);
  });
}
for (const [suffix, level] of [
  ["유물 1단계 슬롯 +1", 1],
  ["슬롯 +1 유물 1단계", 1],
  ["유물 4단계 슬롯 +1", 4],
  ["슬롯 +1 유각 2칸", 2],
  ["유각 3 슬롯 +1", 3],
  ["5장 읽었고 슬롯 +1", 1],
  ["유물 0단계, 슬롯 +1", 0],
  ["유각 한 칸 +1슬롯", 1],
  ["슬롯 +1, 유각 2단계", 2],
] as const) {
  test("각인서와 슬롯을 구분한다 · " + suffix, () => {
    const text = "마효증 대신 아드 " + suffix + "이면 최소 CPM?";
    const q = settingCpmQuestion(text)!;
    assert.deepEqual(bookLevels(text), { 아드레날린: level });
    assert.equal(q.slotLevel, 1);
    assert.equal(q.after, undefined);
    assert.equal(settingAlternatives(q, changes(level), profile).length, 1);
  });
}

test("현재 CPM과 예상 CPM 사이에 각인 교체가 있어도 전후를 나눠 읽는다", () => {
  for (const ending of ["8.3까지 떨어져도", "8.3 CPM으로 내려가면", "8.3으로 줄면"]) {
    const q = settingCpmQuestion("연격 적룡포 8.5 CPM인데 저받을 질증으로 바꾸고 "+ending+" 이득일까?")!;
    assert.deepEqual([q.before,q.after],[8.5,8.3]);
    const next = settingCpmQuestion("그럼 8.4면?",q.topic)!;
    assert.deepEqual([next.before,next.after],[8.5,8.4]);
  }
  assert.equal(settingCpmQuestion("저받 대신 질증 8.5 CPM인데 공속 130%까지 떨어지면?")?.before,undefined);
  assert.equal(settingCpmQuestion("저받 대신 질증 8.5 CPM인데 7초로 줄면?")?.before,undefined);
});

test("세 번째 질문은 직전의 명시한 기준을 따르고 탭을 옮겨도 유지한다", () => {
  const first = settingCpmQuestion("저받 대신 질증, CPM 8.2에서 8.0이면?")!;
  const second = settingCpmQuestion(
    "그럼 CPM이 8.5에서 8.3으로 내려가면?",
    first.topic,
  )!;
  const saved = parseSession(
    JSON.stringify({
      records: [
        {
          question: "그럼 CPM이 8.5에서 8.3으로 내려가면?",
          current: { dps: 1 },
          answer: "기존",
          cpmTopic: second.topic,
        },
      ],
    }),
  );
  const third = settingCpmQuestion("그럼 8.3이면?", saved.records[0].cpmTopic)!;
  assert.deepEqual([third.before, third.after], [8.5, 8.3]);
  assert.deepEqual(third.swapNames, first.swapNames);
});
test("서폿과 만찬은 마지막에 바꾼 조건별로 독립적으로 이어받는다", () => {
  let query = settingCpmQuestion("저받 대신 질증 최소 CPM은?")!;
  for (const [text, support, meal] of [
    ["그럼 8.3이면? 서폿 없이", false, true],
    ["그럼 8.4면?", false, true],
    ["만찬도 빼고", false, false],
    ["서폿은 다시 포함", true, false],
    ["그럼 8.3이면?", true, false],
    ["다시 일반 레이드 기준", true, true],
  ] as const) {
    query = settingCpmQuestion(text, query.topic)!;
    assert.deepEqual(query.topic.raid, { support, meal }, text);
  }
  assert.equal(
    settingCpmQuestion("창식이 대비 최소 CPM", query.topic),
    undefined,
  );
});

for (const [text, level, slot, rate] of [
  ["마효증 대신 아드 슬롯 +1 5장 읽었으면 최소 CPM은?", 1, 1, undefined],
  ["마효 대신 아드 유각 3 슬롯 +1 최소 CPM은?", 3, 1, undefined],
  ["마효증 대신 아드 슬롯 +1 10장이면 8.3 CPM?", 2, 1, 8.3],
  ["마효증 대신 아드 유각 2칸 슬롯 +1 8.45 CPM?", 2, 1, 8.45],
  ["마효증 대신 아드 유물 4단계 슬롯 +1 8.3 CPM이면?", 4, 1, 8.3],
] as const) {
  test("인접한 숫자와 단위를 분리한다 · " + text, () => {
    const q = settingCpmQuestion(text)!;
    assert.ok(!q.problem && !q.invalid);
    assert.deepEqual(
      [q.topic.levels.아드레날린, q.slotLevel, q.after],
      [level, slot, rate],
    );
  });
}

const signal = new AbortController().signal;
const sample: SettingSampler = (p) => ({
  fractional: true,
  target: 8.5,
  simulate: (rate) => ({
    dps: rate * 1e8 * (p.engravingDetails[0].name === "아드레날린" ? 1.02 : 1),
    effective: rate,
  }),
});
test("실제로 계산에 넣는 각인서, 슬롯과 두 특성의 원점수와 포인트를 대조한다", async () => {
  const text =
    "마효증을 아드 유각 1단계 슬롯 +1로 바꾸고 기량 1P 신속으로 옮기면 8.3 CPM에서?";
  const q = settingCpmQuestion(text)!;
  const [steps] = settingAlternatives(q, changes(), profile);
  const old = structuredClone(profile);
  const edited = checkedSettingEdit(q, profile, steps, {})!;
  assert.match(
    edited.label,
    /기량 −1P → 신속 \+1P \/ 마나 효율 증가 → 아드레날린 · 유물 1단계 \/ 슬롯 \+1/,
  );
  assert.deepEqual(
    edited.profile.arkPassive.stats?.map((x) => x.level),
    [10, 6],
  );
  assert.equal(edited.profile.partTwo?.swiftness, 677);
  assert.equal(edited.profile.partTwo?.prowess, 1079);
  assert.deepEqual(profile, old);
  const response = await compareSettingCpm(
    q,
    profile,
    changes(),
    {},
    sample,
    signal,
  );
  assert.equal(response.topic?.replacement, "아드레날린");
  assert.match(response.answer, /8\.30 CPM/);
  assert.doesNotMatch(response.answer, /가정했어요/);
  const next = settingCpmQuestion(
    "그럼 8.3이라면 서폿 버프 없이?",
    response.topic,
  )!;
  assert.deepEqual(next.topic.raid, { support: false, meal: true });
  assert.equal(next.after, 8.3);
  const retry = settingCpmQuestion("그럼 10장이면?", response.topic)!;
  assert.deepEqual(retry.topic.levels, { 아드레날린: 2 });
  assert.equal(retry.after, 8.3);
  assert.deepEqual(retry.transfer, move);
});

for (const [caseName, wrong] of [
  ["단계가 다른 대체안", changes(4)],
  [
    "특성 변경이 빠진 대체안",
    changes().map((c) =>
      c.group === "특성" ? { ...c, apply: () => profile } : c,
    ),
  ],
  [
    "각인 변경이 빠진 대체안",
    changes().map((c) =>
      c.group === "각인" ? { ...c, apply: () => profile } : c,
    ),
  ],
  [
    "공격력 계산에 쓰는 신속이 틀린 대체안",
    changes().map((c) =>
      c.group !== "특성"
        ? c
        : {
            ...c,
            apply: (p: typeof profile) => ({
              ...c.apply(p),
              partTwo: { swiftness: 1000 },
            }),
          },
    ),
  ],
] as const) {
  test("계산 조건이 다르면 안내를 중단한다 · " + caseName, async () => {
    const q = settingCpmQuestion(
      "마효증을 아드 유물 1단계 슬롯 +1로 바꾸고 기량 1P 신속으로 옮기면 몇 CPM부터 이득?",
    )!;
    const response = await compareSettingCpm(
      q,
      profile,
      wrong,
      {},
      sample,
      signal,
    );
    assert.equal(response.topic, undefined);
    assert.match(response.answer, /비교를 중단/);
    assert.doesNotMatch(response.answer, /첫 추월|변경 후/);
  });
}
for (const text of [
  "마효증 대신 아드 유물 5단계 8.5 CPM",
  "기량 12P 신속으로 옮기고 마효증 대신 아드면 최소 CPM?",
  "아드 대신 마효증이면 최소 CPM?",
  "마효증 대신 아드 슬롯 +7이면 몇 CPM?",
  "마효증 대신 아드 슬롯 +8이면 몇 CPM?",
  "기량 1~3P를 신속으로 옮기고 마효증 대신 아드 8.5 CPM",
  "마효증 대신 아드 -1 CPM이면?",
]) {
  test("불가능한 변경은 일부만 계산하지 않는다 · " + text, async () => {
    const q = settingCpmQuestion(text)!;
    const response = await compareSettingCpm(
      q,
      profile,
      changes(4),
      {},
      () => assert.fail("no sampler expected"),
      signal,
    );
    assert.equal(response.topic, undefined);
    assert.doesNotMatch(response.answer, /첫 추월|변경 후/);
  });
}
test("질문에서 제외한 서폿·만찬은 상담 복사본에서만 제거한다", () => {
  const p = {
    ...profile,
    partTwo: { banquetPercent: 5 },
    support: { ...profile.support } as NonNullable<typeof profile.support>,
  };
  const copy = cpmProfile(p, { support: false, meal: false });
  assert.equal(copy.support, undefined);
  assert.equal(copy.partTwo?.banquetPercent, 0);
  assert.ok(p.support);
  assert.equal(p.partTwo.banquetPercent, 5);
  assert.equal(cpmProfile(p, { support: true, meal: true }), p);
  assert.equal(
    cpmProfile(p, { support: true, meal: false }).support,
    p.support,
  );
  assert.equal(
    cpmProfile(p, { support: false, meal: true }).partTwo?.banquetPercent,
    5,
  );
});
test("다른 질문과 손상된 기록에 잘못된 CPM 조건을 이어 붙이지 않는다", () => {
  const first = settingCpmQuestion(
    "마효증 대신 아드 유물 1단계로 바꾸면 최소 CPM? 서폿 없이",
  )!;
  assert.equal(
    settingCpmQuestion("유성강천 쿨타임은?", first.topic),
    undefined,
  );
  assert.equal(
    settingCpmQuestion(
      "아드 5장 활성화야",
      "기량을 치명으로 옮기고 마효증 대신 아드 쓸까?",
    ),
    undefined,
  );
  assert.equal(
    settingCpmQuestion("창식이 대비 최소 CPM?", first.topic),
    undefined,
  );
  const independent = settingCpmQuestion(
    "저받 대신 질증 최소 CPM은?",
    first.topic,
  )!;
  assert.deepEqual(independent.topic.raid, { support: true, meal: true });
  assert.deepEqual(independent.topic.levels, {});
  for (const bad of [
    { before: 80 },
    { after: -1 },
    { slotLevel: 8 },
    { levels: { 아드레날린: 7 } },
    { raid: { support: "false", meal: true } },
  ]) {
    const records = [
      {
        question: "test",
        answer: "a",
        current: { dps: 1 },
        cpmTopic: { ...first.topic, ...bad },
      },
    ];
    assert.equal(
      parseSession(JSON.stringify({ records })).records[0].cpmTopic,
      undefined,
    );
  }
});

test("일반 상담에서 지정한 슬롯과 동시 변경만 GPT 후보로 넘긴다", () => {
  const equipped = profile.engravingDetails.map((e) => e.name);
  const pick = (text: string) => {
    const q = fixedSlotQuestion(text, equipped)!;
    return checkedSlotComparison(
      q,
      profile,
      changes(),
      {},
      "222",
      q.topic.raid,
      () => 100,
    );
  };
  const slot = pick("마효증 대신 아드 유각 1단계 슬롯 +1이면 이득?")!;
  assert.equal(slot.choices.length, 1);
  assert.equal(slot.choices[0].plan.changes[0].from, "마나 효율 증가");
  assert.equal(
    slot.choices[0].plan.profile.engravingDetails[0].enhanceLevel,
    1,
  );
  assert.equal(slot.choices[0].plan.profile.engravingDetails[0].level, 1);
  const pair = pick(
    "마효증 대신 아드 슬롯 +1 유물 1단계로 바꾸고 기량 1P를 신속으로 옮기면?",
  )!;
  assert.deepEqual(
    pair.choices.map((x) => x.plan.changes.map((c) => c.group)),
    [["특성", "각인"]],
  );
  assert.equal(pick("저받 대신 질증 슬롯 +1이면 이득?"), undefined);
  assert.equal(pick("마효증 대신 아드 슬롯 +7 유각 1단계면 이득?"), undefined);
  assert.equal(
    fixedSlotQuestion("아드 3중첩 마효 대신 슬롯 +1 어때?", equipped),
    undefined,
  );
  assert.equal(
    fixedSlotQuestion("저받과 마효증 슬롯 +1 배치", equipped),
    undefined,
  );
});


test("연격 일반 각인 추천은 질량 증가를 먼저 넣지 않고 비교 요청과 제외 요청을 구분한다", () => {
  const question = "각인 이게 최선이야? 배치도 알려줘";
  const chain = adviceBuild("절정","222",question);
  assert.equal(chain,"222");
  const candidates = changes(4);
  for (const text of [
    question, "더 센 거 없나?", "질량증가 안쓰는 기준으로 기량 신속 비율과 같이 다시 셋팅 알려줘",
    "질증은 빼줘", "질량 증가 없이 갈래", "질증 제외하고 알려줘",
  ]) {
    const filtered=consultChanges(candidates,profile,adviceBuild("절정","222",text),text,"222");
    assert.equal(filtered.some(c=>c.book==="질량 증가"),false);
    assert.ok(filtered.some(c=>c.book==="아드레날린"));
  }
  assert.equal(massIntent("질증 안 쓸래"),"exclude");
  assert.ok(consultChanges(candidates,profile,chain,"저받 대신 질증 비교").some(c=>c.book==="질량 증가"));
  assert.ok(consultChanges(candidates,profile,"333",question).some(c=>c.book==="질량 증가"));
  assert.ok(consultChanges(candidates,profile,"절제",question).some(c=>c.book==="질량 증가"));
});
test("공속 손실에 대한 이의는 미완성 교체 명령으로 처리하지 않는다", () => {
  const q = "질량증가 쓰면 공속 느려져서 cpm 하락되는데?";
  assert.equal(chainSpeedConcern(q),true);
  assert.equal(settingCpmQuestion(q,"각인 이게 최선이야? 배치도 알려줘"),undefined);
  assert.equal(settingCpmQuestion("질증 끼면 CPM 떨어질 텐데?",settingCpmQuestion("저받 대신 질증 6 CPM이면?")!.topic),undefined);
  assert.equal(chainSpeedConcern("질증 제외하고 공속 맞춰줘"),false);
  assert.ok(settingCpmQuestion("저받 대신 질증, CPM 하락해도 괜찮아?"));
});
test("연격은 질문에 쓴 현재 CPM, 같은 빌드의 전분, 수동 목표, 두 레이드 예시 순으로 기준을 고른다", () => {
  const report={build:"222" as const,seconds:300,rows:[{name:"적룡포",uses:"29",back:"",cool:""}]};
  assert.deepEqual(raidCpmBasis(),{source:"레이드 가정",rates:[5.5,6]});
  assert.deepEqual(raidCpmBasis(report,7),{source:"전분",rates:[5.8]});
  assert.deepEqual(raidCpmBasis(report,7,6.4),{source:"질문",rates:[6.4]});
  assert.deepEqual(raidCpmBasis({...report,build:"333"},8.5),{source:"직접 설정",rates:[8.5]});
  assert.deepEqual(raidCpmBasis({...report,seconds:0}).rates,[5.5,6]);
  assert.equal(statedCpm("적룡포 지금 6.1 CPM인데 각인 추천"),6.1);
  assert.equal(statedCpm("현재 CPM 5.8이면?"),5.8);
  assert.equal(statedCpm("연격 적룡포 CPM 6 기준으로 적기랑 비교해줘"),6);
  assert.equal(statedCpm("창식이 CPM 6 기준"),undefined);
  assert.equal(statedCpm("아드 6중첩이면 몇 CPM?"),undefined);
  assert.equal(statedCpm("질증으로 바꾼 뒤 5.6 CPM이면?"),undefined);
});
test("5.50과 6.00 각각 사이클을 다시 돌리고 이론 목표 8.50은 건드리지 않는다", async () => {
  const base={target:8.5,fractional:true,simulate:(n:number)=>({dps:1e8*n,effective:n})};
  const run={...base,simulate:(n:number)=>({dps:1e8*(n+(n<5.6?0.11:0.04)),effective:n})};
  const note=await settingCpmNote(base,run,signal);
  assert.match(note!,/5\.50 CPM → 변경 후 첫 추월 5\.40 CPM/);
  assert.match(note!,/6\.00 CPM → 변경 후 첫 추월 5\.97 CPM/);
  assert.doesNotMatch(note!,/8\.50/);
  assert.equal(base.target,8.5);
  const manual=await settingCpmNote({...base,manual:true},run,signal);
  assert.match(manual!,/직접 설정.*8\.50 CPM/);
  assert.doesNotMatch(manual!,/5\.50|6\.00/);
  const q=settingCpmQuestion("저받 대신 질증 최소 CPM?")!;
  const result=await compareSettingCpm(q,profile,changes(4),{},()=>base,signal);
  assert.match(result.answer,/레이드 가정 5\.50 \/ 6\.00 CPM/);
  assert.equal(result.dps,undefined);
  const custom=settingCpmQuestion("현재 6.4 CPM인데 저받 대신 질증 최소 CPM?")!;
  const next=await compareSettingCpm(custom,profile,changes(4),{},()=>base,signal);
  assert.equal(next.dps,6.4e8);
  assert.match(next.answer,/질문 6\.40 CPM/);
  assert.doesNotMatch(next.answer,/레이드 가정/);
});
test("각인을 교체한 뒤 최종 슬롯을 다시 계산하고 교체 전 슬롯을 중복 표시하지 않는다", async () => {
  const c=changes(4).find(c=>c.from==="마나 효율 증가" && c.book==="아드레날린")!;
  const current={profile:c.apply(profile),dps:100,changes:[c]};
  const result=await optimizeBookSlots(current,p=>p.engravingDetails.some(e=>e.name==="아드레날린"&&e.enhanceLevel===7)?110:100,signal);
  assert.equal(result.dps,110);
  assert.equal(result.changes.length,2);
  assert.doesNotMatch(result.changes[0].text,/슬롯/);
  assert.match(result.changes[1].text,/아드레날린 \+7/);
  assert.equal(profile.engravingDetails[0].name,"마나 효율 증가");
  assert.deepEqual(result.changes.reduce((p,c)=>c.apply(p),profile),result.profile);
});
