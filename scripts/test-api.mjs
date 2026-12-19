import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { performance } from "node:perf_hooks";
import hobbyApi from "../api/hobby.ts";
import { HOBBY_PRESETS } from "../src/data/presets.ts";
import { isConfiguredHobbyPlan, switchToBudgetOptions, totalEquipmentCost } from "../src/data/plan-config.ts";

const plan = { mode: "plan", hobby: "手冲咖啡", budgetTier: 800 };
const checkin = {
  mode: "checkin", hobby: "手冲咖啡",
  message: "今天用三段注水冲了15g豆子，控水比昨天稳",
  streakDays: 3, completedItemsCount: 4, completedTasksCount: 2,
  skills: [{ name: "控水", score: 20 }, { name: "研磨", score: 14 }],
};
const json = { "Content-Type": "application/json" };
const target = process.argv[2];
const endpoint = target ? new URL("/api/hobby", target) : "http://localhost/api/hobby";
const send = target
  ? (init) => fetch(endpoint, { ...init, signal: AbortSignal.timeout(15_000) })
  : (init) => hobbyApi.fetch(new Request(endpoint, init));

async function post(body, source) {
  const response = await send({
    method: "POST", headers: json,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.ok(["ai", "fallback"].includes(payload.source));
  if (source) assert.equal(payload.source, source);
  return payload.data;
}

function textLength(value, max) {
  assert.equal(typeof value, "string");
  assert.ok([...value].length >= 1 && [...value].length <= max, JSON.stringify(value));
}

function assertPlan(data, hobby, tier) {
  assert.equal(data.hobby, hobby);
  assert.equal(data.budgetTier, tier);
  textLength(data.summary, 20);
  assert.ok(data.items.length >= 6 && data.items.length <= 8);
  assert.equal(new Set(data.items.map(({ id }) => id)).size, data.items.length);
  let purchaseTotal = 0;
  for (const item of data.items) {
    assert.equal(item.checked, false);
    assert.ok(["必买", "平替", "先别买"].includes(item.tag));
    assert.ok(Number.isInteger(item.price) && item.price >= 0);
    textLength(item.note, 12);
    if (item.tag !== "先别买") purchaseTotal += item.price;
  }
  assert.ok(purchaseTotal <= tier, `${hobby} ¥${tier} 预算超额`);
  assert.equal(data.stages.length, 3);
  for (const stage of data.stages) {
    textLength(stage.title, 10);
    textLength(stage.goal, 18);
    assert.ok(stage.tasks.length >= 2 && stage.tasks.length <= 3);
    for (const task of stage.tasks) {
      textLength(task.text, 15);
      assert.equal(task.done, false);
    }
  }
  assert.equal(data.skills.length, 5);
  for (const { name, score } of data.skills) {
    textLength(name, 20);
    assert.ok(Number.isInteger(score) && score >= 10 && score <= 25);
  }
}

function assertCheckin(data, skills) {
  assert.deepEqual(data.deltas.map(({ name }) => name), skills.map(({ name }) => name));
  for (const [index, { add }] of data.deltas.entries()) {
    assert.ok(Number.isInteger(add) && add >= 0 && add <= 12 && skills[index].score + add <= 100);
  }
  assert.equal(data.totalAdd, data.deltas.reduce((total, { add }) => total + add, 0));
  assert.equal(data.scoreDelta, data.totalAdd);
  assert.deepEqual(data.radarAfter, Object.fromEntries(skills.map(({ name, score }, index) => [name, score + data.deltas[index].add])));
  textLength(data.highlight, 60);
  textLength(data.issue, 60);
  assert.equal(data.nextSingleAction, data.nextTip);
  textLength(data.reason, 120);
  textLength(data.nextTip, 22);
}

const preflight = await send({
  method: "OPTIONS",
  headers: {
    Origin: "http://localhost:5173",
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "Content-Type",
  },
});
assert.equal(preflight.status, 200);
assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "*");
assert.match(preflight.headers.get("Access-Control-Allow-Methods"), /POST/);
assert.match(preflight.headers.get("Access-Control-Allow-Headers"), /Content-Type/i);
assert.equal(await preflight.text(), "");

if (target) {
  assertPlan(await post(plan), plan.hobby, plan.budgetTier);
  assert.ok(isConfiguredHobbyPlan(await post({ mode: "plan", hobby: plan.hobby, minBudget: 250, maxBudget: 720 })));
  assertCheckin(await post(checkin), checkin.skills);
  console.log("目标服务的 OPTIONS、plan 和 checkin 均通过。");
} else {
  await testLocally();
  await testOfficialFlash();
}

async function testLocally() {
  delete process.env.AI_API_KEY;
  for (const [hobby, tiers] of Object.entries(HOBBY_PRESETS)) {
    for (const budgetTier of [200, 800, 2000]) {
      const data = await post({ mode: "plan", hobby: ` ${hobby} `, budgetTier }, "fallback");
      assertPlan(data, hobby, budgetTier);
      assert.deepEqual(data, tiers[budgetTier]);
    }
    assert.notDeepEqual(tiers[200].items, tiers[800].items);
    assert.notDeepEqual(tiers[800].items, tiers[2000].items);
  }
  assertPlan(await post({ ...plan, hobby: "陶艺", budgetTier: "200" }, "fallback"), "陶艺", 800);
  assertPlan(await post('{"mode":', "fallback"), plan.hobby, 800);
  assertPlan(await post("x".repeat(66_000), "fallback"), plan.hobby, 800);
  assertPlan(await post({ ...plan, hobby: "陶".repeat(21) }, "fallback"), plan.hobby, 800);
  const range = { minBudget: 120, maxBudget: 640 };
  const rangeRequest = { mode: "plan", hobby: plan.hobby, ...range };
  const configuredPlan = await post(rangeRequest, "fallback");
  assert.ok(isConfiguredHobbyPlan(configuredPlan));
  assert.equal(configuredPlan.minBudget, 120);
  assert.equal(configuredPlan.maxBudget, 640);
  assert.equal(configuredPlan.currentStage, 1);
  const [first, second] = configuredPlan.items;
  const savedPlan = await post({ ...rangeRequest, config: {
    ...range, expandedItemIds: [first.id, "unknown"], equipment: {
      [first.id]: { status: "owned_already", selectedTier: "pro" },
      [second.id]: { status: "bought", selectedTier: "recommended" },
    },
  } }, "fallback");
  assert.ok(isConfiguredHobbyPlan(savedPlan));
  assert.deepEqual(savedPlan.expandedItemIds, [first.id]);
  assert.equal(savedPlan.items[0].status, "owned_already");
  assert.equal(savedPlan.items[0].selectedTier, "pro");
  assert.equal(totalEquipmentCost(configuredPlan.items) - totalEquipmentCost(savedPlan.items), first.price);
  const adjustedItems = switchToBudgetOptions(savedPlan.items, 200);
  assert.deepEqual(adjustedItems.slice(0, 2), savedPlan.items.slice(0, 2));
  assert.ok(totalEquipmentCost(adjustedItems) < totalEquipmentCost(savedPlan.items));
  const normalizedRange = await post({ ...rangeRequest, minBudget: 500, maxBudget: 200 }, "fallback");
  assert.equal(normalizedRange.minBudget, 200);
  assert.equal(normalizedRange.maxBudget, 200);

  const localCheckin = await post(checkin, "fallback");
  assertCheckin(localCheckin, checkin.skills);
  assert.deepEqual(localCheckin.deltas, [{ name: "控水", add: 9 }, { name: "研磨", add: 0 }]);
  assert.equal(localCheckin.reason, "完成具体练习(+6) · 连续打卡3天(+3)");
  assert.equal((await post({ ...checkin, message: "注".repeat(201) }, "fallback")).totalAdd, 0);
  const capped = { ...checkin, streakDays: 1_000, skills: [{ name: "控水", score: 99 }] };
  const cappedResult = await post(capped, "fallback");
  assertCheckin(cappedResult, capped.skills);
  assert.equal(cappedResult.totalAdd, 1);
  const skills = [...checkin.skills, { name: "配方", score: "20" }, checkin.skills[0],
    { name: "品鉴", score: 100 }, { name: "复盘", score: 0 }];
  assertCheckin(await post({ ...checkin, skills }, "fallback"), [...checkin.skills, skills[4]]);
  console.log("无 Key 兜底、15 套预设、输入校验和打卡计分通过。");

  const preset = HOBBY_PRESETS.手冲咖啡[800];
  const modelPlan = {
    summary: preset.summary,
    items: preset.items.map(({ name, tag, price, note }) => ({ name, tag, price, note })),
    stages: preset.stages.map(({ title, goal, tasks }) => ({
      title, goal, tasks: tasks.map(({ text }) => text),
    })),
    skills: preset.skills,
  };
  const modelCheckin = {
    deltas: [{ name: "研磨", add: 0 }, { name: "控水", add: 6 }],
    totalAdd: 999, reason: "完成注水练习(+6)", nextTip: "明天练一次匀速注水",
    highlight: "记下了注水步骤", issue: "缺少水流速度记录",
  };
  const fence = String.fromCharCode(96).repeat(3);
  let upstream = { content: `${fence}json\n${JSON.stringify(modelPlan)}\n${fence}` };
  const seen = [];
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    seen.push({
      url: request.url, auth: request.headers.authorization,
      body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
    });
    if (upstream.hang) {
      response.writeHead(200, json).write('{"choices":');
      return;
    }
    response.writeHead(upstream.status ?? 200, json);
    response.end(JSON.stringify({ choices: [{ message: { content: upstream.content } }] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  process.env.AI_API_KEY = "mock-key";
  process.env.AI_BASE_URL = `http://127.0.0.1:${server.address().port}/v1/`;
  process.env.AI_MODEL = "mock-chat";

  try {
    assert.deepEqual(await post(plan, "ai"), preset);
    upstream = { content: JSON.stringify(modelCheckin) };
    const ai = await post(checkin, "ai");
    assertCheckin(ai, checkin.skills);
    assert.equal(ai.totalAdd, 6);
    assert.equal(ai.highlight, modelCheckin.highlight);
    assert.equal(ai.issue, modelCheckin.issue);
    const { url, auth, body } = seen[0];
    assert.equal(url, "/v1/chat/completions");
    assert.equal(auth, "Bearer mock-key");
    assert.equal(body.model, "mock-chat");
    assert.equal(body.temperature, 0.4);
    assert.equal(body.max_tokens, 750);

    for (const content of [
      "这是一段非 JSON",
      JSON.stringify({ ...modelPlan, summary: "长".repeat(21) }),
      JSON.stringify({ ...modelPlan, items: [{ ...modelPlan.items[0], tag: "推荐" }, ...modelPlan.items.slice(1)] }),
      JSON.stringify({ ...modelPlan, skills: [{ name: "控水", score: "20" }, ...modelPlan.skills.slice(1)] }),
    ]) {
      upstream = { content };
      assert.deepEqual(await post(plan, "fallback"), preset);
    }
    for (const deltas of [
      [{ name: "研磨", add: 0 }, { name: "陌生技能", add: 6 }],
      [{ name: "研磨", add: 0 }, { name: "控水", add: 13 }],
    ]) {
      upstream = { content: JSON.stringify({ ...modelCheckin, deltas }) };
      assert.deepEqual(await post(checkin, "fallback"), localCheckin);
    }
    const callsBeforeInvalidInput = seen.length;
    await post({ ...checkin, message: "" }, "fallback");
    assert.equal(seen.length, callsBeforeInvalidInput);
    upstream = { status: 429 };
    assert.deepEqual(await post(plan, "fallback"), preset);

    upstream = { hang: true };
    const started = performance.now();
    assert.deepEqual(await post(checkin, "fallback"), localCheckin);
    const elapsed = Math.round(performance.now() - started);
    assert.ok(elapsed >= 7_500 && elapsed < 12_000, `timeout: ${elapsed} ms`);
    console.log(`模拟 AI 正常响应、JSON 清洗、上游错误和 8 秒超时通过（${elapsed} ms）。`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

async function testOfficialFlash() {
  const originalFetch = globalThis.fetch;
  const seen = [];
  process.env.AI_API_KEY = "mock-key";
  process.env.AI_BASE_URL = "https://api.deepseek.com/v1";
  process.env.AI_MODEL = "deepseek-chat";
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), body: JSON.parse(init.body) });
    return Response.json({ choices: [{ message: { content: "{}" } }] });
  };
  try {
    await post(plan, "fallback");
    await post(checkin, "fallback");
    assert.equal(seen.length, 2);
    for (const { url, body } of seen) {
      assert.equal(url, "https://api.deepseek.com/v1/chat/completions");
      assert.equal(body.model, "deepseek-flash");
      assert.deepEqual(body.thinking, { type: "disabled" });
      assert.deepEqual(body.response_format, { type: "json_object" });
    }
    console.log("DeepSeek 官方 Flash、关闭深度思考和 JSON 输出参数通过。");
  } finally {
    globalThis.fetch = originalFetch;
  }
}
