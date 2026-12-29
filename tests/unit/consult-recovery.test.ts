import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { groundTransfer } from "../../src/lib/consult-analysis.ts";
import { measureCost,monthlyCost } from "../../src/lib/consult-cost.ts";
import { consultMemory,modelInput } from "../../src/lib/consult-focus.ts";
import {
  groundedRates, isAnalysisResult, plannedCpm, type Analysis,
} from "../../src/lib/consult-analysis.ts";
import { consultTransport } from "../../src/lib/consult-recovery.ts";
import {
  consultSummary,
  type HealthRow,
} from "../../src/lib/consult-health.ts";
import { simulatedRequest } from "../../src/lib/consult-request.ts";
import {
  validConsultation, planningPayload, consultPayload, statReportMarker,
  type Consultation,
} from "../../src/lib/glavier-consult.ts";
import { koreanDay } from "../../src/lib/usage.ts";
import { handle } from "../../workers/setting-advisor/index.ts";
import { UsageStats } from "../../workers/setting-advisor/usage.ts";

const host = "http://localhost";
const origin = "https://lochanglab.pages.dev";
const current = {
  dps: 2000000000,
  crit: 2.72,
  critDamage: 270,
  attackSpeed: 138.91,
  moveSpeed: 138.91,
  seconds: 43.5,
};
const req: Consultation = {
  question: "기량 1P를 신속으로 바꾸면 어때?",
  setup: ["기량 11P"],
  style: "절정",
  grid: "222",
  history: ["지난 질문", "직전 질문"],
  current,
  context: {
    configured: null,
    raidAssumption: "",
    timing: [],
    practice: [],
    candidates: [],
    preferences: "특화 유지",
    earlier: "이전 대화",
  },
  options: [
    { id: "c0", change: "기량 −1P → 신속 +1P", ...current, dps: 1980000000 },
  ],
};
const reply = {
  answer: "신속으로 바꾸면 DPS가 조금 내려가요.",
  picks: ["c0"],
  sources: [],
};
const tool = {
  scenarios: [
    { indices: [0], support: "current", critSynergy: -1, stacks: -1 },
  ],
};
const ok = () => Response.json(reply);
const bad = (error: string, status = 502) =>
  Response.json({ error }, { status });
function client(
  responses: Array<() => Response>,
  controller = new AbortController(),
  seconds = 125,
) {
  const sent: Consultation[] = [];
  const urls: string[] = [];
  const delay: number[] = [];
  const transport = consultTransport(
    host,
    controller.signal,
    () => {},
    async (url, init) => {
      urls.push(String(url));
      const payload = JSON.parse(String(init?.body));
      assert.ok(validConsultation(payload));
      sent.push(payload);
      return responses.shift()!();
    },
    async (ms) => {
      delay.push(ms);
    },
    Date.now() + seconds * 1000,
  );
  return { transport, sent, delay, urls };
}
test("한 질문의 첫 요청과 재시도, 계산 후 설명을 나눠서 집계한다", async()=>{
  const {transport,urls}=client([()=>bad("reference"),ok,ok]);
  await transport.request(req);
  await transport.request(req);
  assert.deepEqual(urls.map(u=>new URL(u).search),["","?step=retry","?step=continue"]);
});
test("루나 토큰 요금과 캐시, 사용량 누락, 부분 일수와 월말 예상",()=>{
  const usage={input_tokens:1000,output_tokens:200,input_tokens_details:{cached_tokens:400}};
  const paid=measureCost("gpt-6-luna",usage,"retry");
  assert.equal(paid.costNano,164000);
  assert.equal(paid.retryNano,paid.costNano);
  assert.equal(paid.questions,0);
  assert.equal(measureCost("gpt-6-luna",usage,null).questions,1);
  assert.equal(measureCost("gpt-6-luna",undefined,null).missing,1);
  assert.equal(measureCost("unknown",usage,null).missing,1);
  assert.equal(measureCost("gpt-6-luna",{...usage,input_tokens:300000},null).costNano,60078000);
  const first={...paid,day:"2026-12-28"},second={...paid,day:"2026-12-29"};
  assert.equal(monthlyCost([first],"2026-12-29").projection,null);
  assert.equal(monthlyCost([first,second],"2026-12-30").projection,4*paid.costNano);
  assert.equal(monthlyCost([first,{...second,missing:1}],"2026-12-30").projection,null);
  assert.equal(monthlyCost([first,second],"2027-01-01").total,0);
});
test("질문에 맞춰 출력 한도와 이전 대화, 특성 변경 목록을 제한한다",()=>{
  for(const [question,limit] of [["전환난무 적용돼?",1024],["신속 비교",2048],["세팅 점검",4096],["전체 비교 자세히",8192]] as const)
    assert.equal(consultPayload({...req,question,options:[]}).max_output_tokens,limit);
  const history=["아드 유각 5장만 보유","무관한 잡담",...Array.from({length:58},(_,i)=>"보석 "+i)];
  const memory=consultMemory("아드 유각 몇 장?",history);
  assert.deepEqual(memory.history,history.slice(-5));
  assert.match(memory.earlier,/5장/);
  assert.doesNotMatch(memory.earlier,/잡담/);
  const catalog=[...Array(45).fill("보석 10레벨"),"기량 → 신속"];
  const input=modelInput({...req,history,catalog});
  assert.deepEqual(input.catalog,[{index:45,change:catalog[45]}]);
  assert.equal(input.context?.preferences,req.context?.preferences);
  assert.equal(history.length,60);
  assert.equal(modelInput({...req,catalog,question:"신속 기량과 아드 각인을 같이"}).catalog?.length,46);
  const answer=JSON.parse(consultPayload({...req,question:"세팅 점검",options:[{...req.options[0],attackSpeed:140,moveSpeed:140}]}).input);
  assert.equal(answer.options[0].공이속목표140,"충족");
});
test("숫자와 출처를 임의 교정하지 않고 같은 조건으로 한 번만 재검증한다", async () => {
  for (const [response, retry] of [
    [() => Response.json({ ...reply, answer: "현재 DPS 99억" }), "metrics"],
    [() => Response.json({ ...reply, picks: ["c2"] }), "reference"],
    [() => new Response("<html>"), "invalid"],
    [() => bad("output_limit"), "answer_size"],
    [() => bad("incomplete"), "invalid"],
    [() => bad("metrics"), "metrics"],
  ] as const) {
    const { transport, sent } = client([response, ok]);
    assert.deepEqual(await transport.request(req), reply);
    assert.equal(transport.retried, true);
    assert.deepEqual(sent, [
      req,
      { ...req, context: { ...req.context, retry } },
    ]);
  }
  const { transport, sent } = client([
    () => bad("reference"),
    () => bad("metrics"),
    ok,
  ]);
  await assert.rejects(transport.request(req), /metrics/);
  assert.equal(sent.length, 2);
});
test("일시적인 연결·서버 오류만 지연 후 복구한다", async () => {
  for (const transient of [
    () => {
      throw new TypeError("fetch failed");
    },
    () => bad("network"),
    () => bad("provider_503"),
    () => bad("timeout", 504),
    () => new Response("upstream error", { status: 502 }),
  ]) {
    const { transport, delay, sent } = client([transient, ok]);
    assert.deepEqual(await transport.request(req), reply);
    assert.deepEqual(sent, [req, req]);
    assert.equal(delay.length, 1);
    assert.ok(delay[0] >= 600 && delay[0] <= 1000);
  }
  const { transport, delay } = client([
    () => new Response(null, { status: 503, headers: { "Retry-After": "2" } }),
    ok,
  ]);
  await transport.request(req);
  assert.deepEqual(delay, [2000]);
});
test("한도·인증·거절·취소·시간 부족은 재호출하지 않는다", async () => {
  for (const terminal of [
    () => bad("limit", 429),
    () => bad("quota", 429),
    () => bad("auth"),
    () => bad("provider_401"),
    () => bad("provider_400"),
    () => bad("disabled", 503),
    () => bad("input", 400),
    () => bad("size", 413),
    () => bad("refusal"),
    () => new Response("no", { status: 403 }),
    () =>
      new Response(null, { status: 503, headers: { "Retry-After": "3600" } }),
  ]) {
    const { transport, sent } = client([terminal, ok]);
    await assert.rejects(transport.request(req));
    assert.equal(sent.length, 1);
    assert.equal(transport.retried, false);
  }
  const { transport, sent } = client([() => bad("network"), ok], undefined, 7);
  await assert.rejects(transport.request(req), /network/);
  assert.equal(sent.length, 1);
  const abort = new AbortController();
  let calls = 0;
  const canceled = consultTransport(
    host,
    abort.signal,
    () => {},
    async () => {
      calls++;
      return bad("network");
    },
    async () => abort.abort(),
  );
  await assert.rejects(canceled.request(req), { name: "AbortError" });
  assert.equal(calls, 1);
});
test("도구 전후에 각각 한 번 복구하고 시뮬레이션과 과거 후보를 다시 사용하지 않는다", async () => {
  const data = { ...req, catalog: ["기량 −1P → 신속 +1P"] };
  const second = simulatedRequest(
    data,
    [{ ...req.options[0], dps: 1980000100 }],
    ["새 계산"],
  );
  const { transport, sent } = client([
    () => Response.json(tool),
    () => bad("network"),
    ok,
  ]);
  assert.deepEqual(await transport.request(data), tool);
  assert.deepEqual(await transport.request(second), reply);
  assert.deepEqual(sent, [data, second, second]);
  const first = client([
    () => bad("context_length"),
    () => Response.json(tool),
    () => bad("network"),
    ok,
  ]);
  assert.deepEqual(await first.transport.request(data), tool);
  assert.deepEqual(await first.transport.request(second), reply);
  assert.equal(first.sent.length, 4);
  for (const body of first.sent.slice(1)) {
    assert.deepEqual(body.history, ["직전 질문"]);
    assert.equal(body.context?.earlier, "");
    assert.equal(body.context?.preferences, "특화 유지");
  }
  assert.deepEqual(first.sent[2].options, second.options);
  assert.equal(req.history.length, 2);
});
test("서버 시도와 브라우저 최종 결과를 구분하며 관리자만 익명 합계를 읽는다", async () => {
  const db = new DatabaseSync(":memory:");
  const store = new UsageStats({
    storage: {
      sql: { exec: (s, ...a) => db.prepare(s).all(...a) },
      getAlarm: async () => 1,
      setAlarm: async () => {},
    },
  });
  const limiter = { limit: async () => ({ success: true }) };
  const env = {
    ALLOWED_ORIGINS: origin,
    ENABLED: "true",
    OPENAI_API_KEY: "fixture",
    PER_CLIENT: limiter,
    TOTAL: limiter,
    USAGE: { get: () => store, idFromName: String },
    USAGE_RATE: limiter,
    USAGE_TOKEN: "test",
  };
  const tasks: Promise<void>[] = [];
  const ctx = { waitUntil: (next: Promise<void>) => tasks.push(next) };
  const submit = (result: Response, data: Consultation = req) =>
    handle(
      new Request(host + "/v1/glavier-consult", {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
      env,
      async () => result,
      ctx,
    );
  const generated = (answer: string) =>
    Response.json({
      usage:{input_tokens:1000,output_tokens:200,input_tokens_details:{cached_tokens:400}},
      status: "completed",
      output: [
        {
          type: "message",
          content: [
            { type: "output_text", text: JSON.stringify({ ...reply, answer }) },
          ],
        },
      ],
    });
  const refused = await submit(
    Response.json({
      status: "completed",
      output: [{ type: "message", content: [{ type: "refusal" }] }],
    }),
  );
  assert.deepEqual(await refused.json(), { error: "refusal" });
  assert.equal((await submit(generated("현재 DPS 99억"))).status, 502);
  assert.equal((await submit(generated(reply.answer))).status, 200);
  const oversized = await submit(
    Response.json(
      { error: { code: "context_length_exceeded" } },
      { status: 400 },
    ),
  );
  assert.deepEqual(await oversized.json(), { error: "context_length" });
  const limited = await submit(new Response("limit", { status: 429 }));
  assert.equal(limited.status, 429);
  const simulated = await submit(
    Response.json({
      status: "completed",
      output: [
        {
          type: "function_call",
          name: "simulate_dps",
          arguments: JSON.stringify(tool),
        },
      ],
    }),
    { ...req, catalog: ["교체"] },
  );
  assert.equal(simulated.status, 200);
  await Promise.all(tasks);
  const read = (key: string, query = "?dashboard=1") =>
    handle(
      new Request(host + "/internal/usage" + query, {
        headers: { origin, Authorization: "Bearer " + key },
      }),
      env,
    );
  const day = koreanDay(Date.now());
  const id = crypto.randomUUID();
  const send = (action: string) => {
    const body = JSON.stringify({
      id,
      day,
      action,
      returning: false,
      seconds: 0,
    });
    return handle(
      new Request(host + "/v1/usage", {
        method: "POST",
        body,
        headers: { origin, "Content-Length": String(Buffer.byteLength(body)) },
      }),
      env,
    );
  };
  for (const k of ["reply", "metrics", "simulation", "unknown"])
    assert.equal((await send(k)).status, 400);
  for (const k of ["chat", "chat_recovered", "chat_fallback", "chat_failed"])
    assert.equal((await send(k)).status, 204);
  assert.equal((await read("no")).status, 403);
  const result = await (await read("test")).json();
  assert.deepEqual(result.costs,[{day,requests:6,questions:6,retries:0,missing:4,input:2000,cached:800,output:400,costNano:328000,retryNano:0}]);
  assert.equal(result.rows[0].chats, 2);
  assert.equal(result.rows[0].chatUsers, 1);
  assert.deepEqual(await (await read("test", "")).json(), result.rows);
  const stats = consultSummary(result.consult as HealthRow[]);
  assert.equal(stats.attempts, 6);
  assert.equal(stats.failed, 4);
  assert.equal(stats.reported, 4);
  assert.equal(stats.recovered, 1);
  assert.equal(stats.answered, 2);
  assert.equal(stats.missing, 1);
  assert.equal(stats.fallback, 1);
  const raw = JSON.stringify(db.prepare("SELECT * FROM consultStats").all());
  for (const value of [
    id,
    req.question,
    req.history[1],
    reply.answer,
    "fixture",
  ])
    assert.ok(!raw.includes(value));
  db.prepare("INSERT INTO consultStats VALUES('2020-01-01','reply',5)").run();
  await store.alarm();
  assert.equal(
    db.prepare("SELECT * FROM consultStats WHERE day='2020-01-01'").all()
      .length,
    0,
  );
  db.close();
  const response = await submit(generated(reply.answer));
  assert.equal(response.status, 200);
  await Promise.all(tasks);
});

const planning: Consultation = {
  ...req,
  planning: true,
  question: "저받 대신 질증 쓰면 공속 느려져서 CPM 떨어지는 거 아니야?",
  history: ["각인 이게 최선이야? 배치도 알려줘\n이전 추천 후보. 아직 적용하지 않음."],
  options: [],
  catalog: ["저주받은 인형 → 질량 증가"],
};
const concern: Analysis = {
  action: "tradeoff", mass: "compare", includeSlots: false,
  fromBook: "저주받은 인형", toBook: "질량 증가",
  fromStat: null, toStat: null, points: null,
  level: null, slot: null, before: null, after: null,
  support: null, meal: null, preset: null,
};

test("간결한 설명을 요청해도 명시한 특성 이동을 계산하고 부정 표현은 보존한다",()=>{
  const a:Analysis={...concern,action:"explain",fromBook:null,toBook:null};
  const q="연격 신속 3P를 기량으로 바꾸면 이론 DPS가 몇 % 오르지? 한 문장만 부탁해.";
  assert.deepEqual(groundTransfer(a,q),{...a,action:"compare",fromStat:"신속",toStat:"기량",points:3});
  assert.equal(groundTransfer(a,"신속 3P를 기량으로 옮기지 말고 딜 비교"),a);
  assert.equal(groundTransfer(concern,q),concern);
});
test("첫 요청에 반론 원문과 직전 문맥을 보존하고 설명 단계에서는 계산 도구를 닫는다", () => {
  assert.ok(validConsultation(planning));
  const payload = planningPayload(planning);
  const input = JSON.parse(payload.input);
  assert.equal(input.question, planning.question);
  assert.deepEqual(input.history, planning.history);
  assert.deepEqual(input.options, []);
  assert.deepEqual(input.catalog, [{index: 0, change: planning.catalog![0]}]);
  assert.deepEqual(payload.tools.map(t => t.name), ["request_analysis", "simulate_dps"]);
  assert.equal(payload.tool_choice, "required");
  assert.equal(payload.parallel_tool_calls, false);
  assert.equal(payload.store, false);
  assert.equal(plannedCpm(concern, {support:true, meal:true}, {}), undefined);
  const final = {...req, analysis: concern};
  assert.ok(validConsultation(final));
  assert.equal(consultPayload(final).tools, undefined);
  const simulation = simulatedRequest(planning, req.options, []);
  assert.ok(validConsultation(simulation));
  assert.equal(simulation.planning, undefined);
  assert.equal(consultPayload(simulation).tools, undefined);
  for (const bad of [
    {...planning, planning: false}, {...planning, options: req.options},
    {...planning, analysis: concern}, {...final, simulated: 0},
    {...final, catalog: []}, {...req, planning: true, options: []},
  ]) assert.equal(validConsultation(bad), false);
});

test("분석 도구는 허용된 계산과 범위만 전달하고 세팅 변경과 수치 주입을 거부한다", async () => {
  const limiter = {limit: async () => ({success: true})};
  const env = {
    ALLOWED_ORIGINS: origin, ENABLED: "true", OPENAI_API_KEY: "fixture",
    PER_CLIENT: limiter, TOTAL: limiter,
  };
  const fn = (args: unknown, name="request_analysis") =>
    ({type:"function_call", name, arguments: JSON.stringify(args)});
  const submit = (output: unknown[], data: Consultation = planning) => handle(
    new Request(host+"/v1/glavier-consult", {
      method:"POST", headers:{origin, "Content-Type":"application/json"},
      body:JSON.stringify(data),
    }), env, async () => Response.json({status:"completed",output}),
  );
  assert.deepEqual(await (await submit([fn(concern)])).json(), {analysis:concern});
  assert.deepEqual(await (await submit([fn(tool,"simulate_dps")])).json(), tool);
  for(const patch of [
    {dps: 123}, {apply:true}, {action:"apply"}, {slot:8}, {level:-1}, {level:1.5},
    {food:"무공"}, {banquet:"unknown"}, {food:2},
    {toBook:"미확인"}, {toBook:concern.fromBook}, {fromStat:"신속",points:3},
    {mass:"exclude"}, {before:5.555}, {after:11}, {preset:"222"}, {action:"preset"},
    {meal:"true"}, {support:undefined},
  ]){
    const args = {...concern,...patch};
    assert.equal(isAnalysisResult({analysis:args}),false);
    assert.equal((await submit([fn(args)])).status,502);
  }
  assert.equal((await submit([fn(concern),fn(tool,"simulate_dps")])).status,502);
  assert.equal((await submit([fn(concern,"apply")])).status,502);
  assert.equal((await submit([fn(concern)],req)).status,502);
  assert.equal((await submit([{type:"message",content:[{type:"output_text",text:JSON.stringify({...reply,picks:[]})}]}])).status,502);
});

test("구체적인 CPM 변화량과 동시 변경만 손익분기 계산기로 넘긴다", () => {
  const raid={support:true, meal:false};
  const a: Analysis={...concern,action:"cpm",before:6,after:5.7,slot:7,
    fromStat:"기량",toStat:"신속",points:2};
  const query=plannedCpm(a,raid,{"질량 증가":1});
  assert.deepEqual(query?.swapNames,["저주받은 인형","질량 증가"]);
  assert.deepEqual(query?.transfer,{from:"기량",to:"신속",points:2});
  assert.equal(query?.topic.before,6);
  assert.equal(query?.topic.after,5.7);
  assert.equal(query?.topic.slotLevel,7);
  assert.equal(query?.topic.levels["질량 증가"],1);
  assert.deepEqual(query?.topic.raid,raid);
  assert.equal(plannedCpm({...a,fromBook:null},raid,{}),undefined);
  assert.equal(plannedCpm({...a,points:null},raid,{}),undefined);
});

test("계획과 답변은 각각 한 번 복구하고 잘못된 계획이나 재계산을 답으로 받지 않는다", async () => {
  const good = () => Response.json({analysis:concern});
  const { transport, sent } = client([ok,good,good,ok]);
  assert.deepEqual(await transport.request(planning),{analysis:concern});
  assert.deepEqual(await transport.request({...req,analysis:concern}),reply);
  assert.equal(sent.length,4);
  assert.equal(sent[1].context?.retry,"invalid");
  assert.equal(sent[2].catalog,undefined);
  const next = client([good,() => bad("metrics"),ok]);
  await next.transport.request(planning);
  assert.deepEqual(await next.transport.request({...req,analysis:concern}),reply);
  assert.equal(next.sent.filter(r=>r.planning).length,1);
  assert.equal(next.sent.at(-1)?.context?.retry,"metrics");
});

test("이론 목표, 아드 중첩과 유물 단계가 실전 CPM으로 들어가지 않는다", () => {
  const a: Analysis = {...concern, action:"cpm", before:6, after:5.7};
  const noRate = {...a, before:null, after:null};
  assert.deepEqual(groundedRates(a, "아드 6중첩에 5.7% 오르는 거야?"), noRate);
  assert.deepEqual(groundedRates(a, "6P, 5.7초라면?"), noRate);
  assert.deepEqual(groundedRates({...a,before:8.5}, "그럼 얼마나 밀려도 돼?"), noRate);
  assert.deepEqual(groundedRates(a, "적룡포가 6에서 5.70까지 내려가면?"), a);
  assert.deepEqual(groundedRates(a, "그럼 5.7이면?", {
    context:"저받 대신 질증",before:6,levels:{},raid:{support:true,meal:true},
  }),a);
});

test("특성 비교표는 과거 영상의 별도 기록을 제외하고 실패한 해설만 한 번 재시도한다", async()=>{
  const report:Consultation={...req,question:"신속 3을 빼고 치명3 혹은 기량3, 적룡필살 미포함 사이클은?",
    context:{...req.context!,practice:[statReportMarker,"직접 비교표"]},
    options:[{...current,id:"c0",change:"신속 −3P → 기량 +3P"},{...current,id:"c1",change:"신속 −3P → 치명 +3P"}]};
  const payload=consultPayload(report);
  assert.deepEqual(JSON.parse(payload.input).notes,[]);
  assert.match(payload.instructions,/실전 판단/);
  const invalid=()=>Response.json({...reply,answer:"허수에서 6.45초였어요."});
  const {transport,sent}=client([invalid,invalid,ok]);
  await assert.rejects(transport.request(report),/metrics/);
  assert.equal(sent.length,2);
  assert.deepEqual(sent[1].options,report.options);
  assert.equal(sent[1].context?.retry,"metrics");
});
