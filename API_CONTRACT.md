# 知阶 API 联调

同域前端向 `POST /api/hobby` 发送 JSON。独立部署时使用后端的完整地址。`OPTIONS /api/hobby` 返回 HTTP 200，支持跨域预检。

成功响应使用 `{ ok: true, source: "ai" | "fallback", data }`。`ai` 表示模型结果通过校验，`fallback` 表示使用预设或本地规则。Vercel 请求上游模型的时限为 8 秒。客户端收到网关或者网络错误时保留当前方案与进度。

## 生成计划

```json
{"mode":"plan","hobby":"手冲咖啡","minBudget":200,"maxBudget":800}
```

- `hobby` 去掉首尾空白后为 1–20 字。无效名称使用「手冲咖啡」。
- 预算以人民币整数计，`0 ≤ minBudget ≤ maxBudget ≤ 10000`，最高预算至少 ¥1。服务端会修正无效范围。`minBudget` 是期望值，`maxBudget` 决定超支提示。低于目标下限时会额外标记。
- 响应 `data` 包含 `minBudget`、`maxBudget`、`items`、`currentStage` 和 `expandedItemIds`，还有原有的 `hobby`、`budgetTier`、`summary`、`stages`、`skills`。装备共 6–8 项，练习固定 3 阶段，技能固定 5 维。
- 旧版 `{ "mode":"plan", "hobby":"手冲咖啡", "budgetTier":800 }` 继续返回原计划结构。新版金额区间存在时优先使用区间，`budgetTier` 仍作为目录档位标识。
- 快捷预设为 ¥0–200、¥200–800 和 ¥800–2000。滑块和预设按钮在当前方案中调整上下限，装备档位由用户选择。选档后 `price` 等于当前选项的价格。
- 预计支出包含待购买的必买和平替以及已购买装备。「我已有」计入装备进度，支出为 ¥0。待购买的「先别买」暂不计入总价。达到上限的 90% 时提示「接近上限」。超支后的一键平替优先换掉能节省最多的待购买装备，已购买、已有和待购买的「先别买」保持现有选择。如果组合仍超上限，界面继续显示超支。
- 可选 `config` 支持提交同一方案的装备状态、档位和展开偏好，通过响应中存在的装备 ID 回填。ID 在该份方案内有效。配置随请求应用，函数为无状态。收藏、打卡历史和进度按方案保存在当前浏览器，切换爱好和刷新时恢复。旧存档中的已勾选装备会迁移为「已购买」。
- 新计划的 `currentStage` 为 `1`。客户端根据任务完成情况更新到第一个未完成阶段。全部完成时字段保留 `3`，三个阶段均显示完成。

共享类型可直接从 `src/data/hobby-types.ts` 导入。以下为新字段的独立定义。

```ts
type BudgetRange = { minBudget: number; maxBudget: number };
type EquipmentStatus = "todo" | "bought" | "owned_already";
type EquipmentTier = "budget" | "recommended" | "pro";
type StageNumber = 1 | 2 | 3;

interface EquipmentItem {
  id: string;
  name: string;
  price: number;
  tag: "必买" | "平替" | "先别买";
  desc: string;
  pitfallTip: string;
  status: EquipmentStatus;
  selectedTier: EquipmentTier;
  tierOptions: { tier: EquipmentTier; label: string; price: number; note: string }[];
  note: string;
  checked: false;
}

interface PlanConfiguration extends BudgetRange {
  expandedItemIds: string[];
  equipment: Record<string, Pick<EquipmentItem, "status" | "selectedTier">>;
}

interface RangePlanRequest extends BudgetRange {
  mode: "plan";
  hobby: string;
  config?: PlanConfiguration;
}
```

`note` 和 `checked` 是兼容字段。用 `status !== "todo"` 判断装备是否备齐。响应中的 `data.items[0]` 示例如下。

```json
{
  "id":"item-1",
  "name":"滤杯",
  "price":48,
  "tag":"必买",
  "desc":"选易冲洗款",
  "pitfallTip":"核对滤纸与滤杯的形状和尺寸。",
  "status":"todo",
  "selectedTier":"recommended",
  "tierOptions":[
    {"tier":"budget","label":"平替","price":31,"note":"优先选基础款或成色合适的二手，价格为估算。"},
    {"tier":"recommended","label":"推荐","price":48,"note":"选易冲洗款"},
    {"tier":"pro","label":"进阶","price":70,"note":"有明确升级需求再购入，价格为估算。"}
  ],
  "note":"选易冲洗款",
  "checked":false
}
```

## 提交打卡

```json
{
  "mode":"checkin",
  "hobby":"手冲咖啡",
  "message":"今天用三段注水冲了15g豆子，控水比昨天稳",
  "tags":["注水"],
  "streakDays":3,
  "completedItemsCount":4,
  "completedTasksCount":2,
  "skills":[{"name":"控水","score":20}]
}
```

```json
{
  "ok":true,
  "source":"fallback",
  "data":{
    "deltas":[{"name":"控水","add":9}],
    "totalAdd":9,
    "reason":"完成具体练习(+6) · 连续打卡3天(+3)",
    "nextTip":"保持其他参数，试一次匀速注水",
    "scoreDelta":9,
    "radarAfter":{"控水":29},
    "highlight":"记录了可复盘的具体练习。",
    "issue":"仅凭这条记录无法判断动作是否稳定。下次记下一个能比较的细节。",
    "nextSingleAction":"保持其他参数，试一次匀速注水"
  }
}
```

```ts
interface CheckinFeedback {
  scoreDelta: number;
  radarAfter: Record<string, number>;
  highlight: string;
  issue: string;
  nextSingleAction: string;
  deltas: { name: string; add: number }[];
  totalAdd: number;
  reason: string;
  nextTip: string;
}
```

- 提交当前技能分。接口从前 5 项保留名称不同且分数为 0–100 的有效维度。`radarAfter` 是更新后的绝对分数，单项增量 0–12 分，更新后最高 100 分。客户端用它更新雷达图。`scoreDelta` 等于 `totalAdd`。
- `message` 去掉首尾空白后须为 1–200 字。空白或过长内容返回零增量。可选 `tags` 最多 6 个，每个不超过 20 字。标签帮助识别练习主题，仍需输入练习记录。
- 三块反馈分别读 `highlight`、`issue` 和 `nextSingleAction`。历史用提交时间、原文、标签和 `deltas`，保存在对应方案中。
- 请求体超过 64 KiB、解析失败或模式不合法时，接口返回默认计划。客户端仍需检查实际响应形状。

## 前端调用

源码里的 `src/hobby-api.ts` 已提供类型重载和运行时校验。

```ts
import { fetchHobby } from "./hobby-api.ts";

const { data: plan } = await fetchHobby({
  mode: "plan", hobby: "手冲咖啡", minBudget: 200, maxBudget: 800,
});
const { data: feedback } = await fetchHobby({
  mode: "checkin",
  hobby: plan.hobby,
  message: "今天练了三段注水",
  tags: ["注水"],
  streakDays: 1,
  completedItemsCount: plan.items.filter(({ status }) => status !== "todo").length,
  completedTasksCount: 0,
  skills: plan.skills,
});
const skills = plan.skills.map(({ name }) => ({ name, score: feedback.radarAfter[name] }));
```

独立前端可以使用原生 `fetch`，发出的路径和请求体相同。

```ts
const response = await fetch("/api/hobby", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ mode: "plan", hobby: "手冲咖啡", minBudget: 200, maxBudget: 800 }),
});
if (!response.ok) throw new Error(`请求失败（${response.status}）`);
const result = await response.json();
if (result?.ok !== true || !["ai", "fallback"].includes(result.source)
  || !Array.isArray(result.data?.items) || typeof result.data?.maxBudget !== "number") {
  throw new Error("方案数据格式错误");
}
```

## 构建与验证

- Node.js 24 下运行 `npm ci` 和 `npm run dev`。本地 Vite 提供 `/api/hobby`，无 Key 时走规则。模型环境变量通过 `.env.example` 对照设置，只从服务端读取。
- DeepSeek 官方地址使用 `deepseek-flash`，由官方别名跟随新版 Flash。每次请求显式发送 `thinking: { type: "disabled" }`。其他 OpenAI 兼容地址可通过 `AI_MODEL` 指定模型。
- `npm run build` 生成 Vercel 前端产物。`npm run test:api` 测试接口和模拟上游；开发服务启动后可运行 `npm run test:api -- http://127.0.0.1:5173` 验证实际路由。
- `npm run build:pages` 生成 GitHub Pages 使用的 `dist-pages/`。在 `mugidaisuki.ccwu.cc` 上，自定义爱好和打卡请求 `https://zhijie-mugidaisuki.vercel.app/api/hobby`。网络故障、9 秒超时或响应无效时切回浏览器内的规则。用户切换方案时会取消旧请求。其他域名下的静态副本默认使用本地规则。
- 「导出成长记录」下载所有已打开方案的 TXT。「保存成长卡」把当前方案下载为 900 × 1350 PNG，包含爱好、预算区间、连续打卡天数、技能雷达图和已点亮装备。
