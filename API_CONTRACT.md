# 爱好进阶仪表盘 API

## 调用方式

同域前端请求 `POST /api/hobby`，发送 `Content-Type: application/json`。独立部署前端时，把地址换成后端站点的完整 URL。接口允许跨域，`OPTIONS /api/hobby` 返回 HTTP 200 和空响应体。

两种 POST 模式均返回 HTTP 200 和 `{ ok: true, source, data }`。`source: "ai"` 表示结果通过了服务端校验，`source: "fallback"` 表示使用本地数据或规则。两个来源用同一套渲染逻辑。上游请求的 8 秒时限包含读取响应体。浏览器断网、部署保护及 Vercel 网关拦截可能使请求无法到达函数，请在客户端保留上一份可用数据并处理网络错误。

## TypeScript 类型

合并源码后可直接从 `src/data/hobby-types.ts` 导入。以下定义也可以单独复制使用。

```ts
export type BudgetTier = 200 | 800 | 2000;
export type ItemTag = "必买" | "平替" | "先别买";
export type Skill = { name: string; score: number };

export interface PlanRequest {
  mode: "plan";
  hobby: string;
  budgetTier: BudgetTier;
}

export interface CheckinRequest {
  mode: "checkin";
  hobby: string;
  message: string;
  streakDays: number;
  completedItemsCount: number;
  completedTasksCount: number;
  skills: Skill[];
}

export interface HobbyPlan {
  hobby: string;
  budgetTier: BudgetTier;
  summary: string;
  items: {
    id: string;
    name: string;
    tag: ItemTag;
    price: number;
    note: string;
    checked: false;
  }[];
  stages: {
    id: string;
    title: string;
    goal: string;
    tasks: { id: string; text: string; done: false }[];
  }[];
  skills: Skill[];
}

export interface CheckinResult {
  deltas: { name: string; add: number }[];
  totalAdd: number;
  reason: string;
  nextTip: string;
}

export type HobbyRequest = PlanRequest | CheckinRequest;
export type HobbyPlanResponse = { ok: true; source: "ai" | "fallback"; data: HobbyPlan };
export type CheckinResponse = { ok: true; source: "ai" | "fallback"; data: CheckinResult };
```

## 生成计划 `plan`

```json
{"mode":"plan","hobby":"手冲咖啡","budgetTier":800}
```

示例响应

```json
{
  "ok": true,
  "source": "fallback",
  "data": {
    "hobby": "手冲咖啡",
    "budgetTier": 800,
    "summary": "先固定粉水比，再练稳定注水",
    "items": [
      {"id":"item-1","name":"滤杯","tag":"必买","price":48,"note":"选易冲洗款","checked":false},
      {"id":"item-2","name":"滤纸","tag":"必买","price":26,"note":"备同尺寸","checked":false},
      {"id":"item-3","name":"手摇磨豆机","tag":"必买","price":320,"note":"粗细可复现","checked":false},
      {"id":"item-4","name":"带计时电子秤","tag":"必买","price":78,"note":"称重同时计时","checked":false},
      {"id":"item-5","name":"细口手冲壶","tag":"必买","price":158,"note":"练细水流","checked":false},
      {"id":"item-6","name":"入门咖啡豆","tag":"必买","price":85,"note":"先挑中烘焙","checked":false}
    ],
    "stages": [
      {"id":"stage-1","title":"稳定一杯","goal":"复现同一份冲煮配方","tasks":[
        {"id":"task-1-1","text":"称量咖啡粉和水","done":false},
        {"id":"task-1-2","text":"记下总冲煮时间","done":false}
      ]},
      {"id":"stage-2","title":"单项对照","goal":"辨认一个变量带来的差异","tasks":[
        {"id":"task-2-1","text":"调整一次研磨粗细","done":false},
        {"id":"task-2-2","text":"对照两杯的酸苦","done":false}
      ]},
      {"id":"stage-3","title":"建立配方","goal":"写出可复用的个人配方","tasks":[
        {"id":"task-3-1","text":"冲三杯验证配方","done":false},
        {"id":"task-3-2","text":"记下常用豆的参数","done":false}
      ]}
    ],
    "skills": [
      {"name":"控水","score":18},
      {"name":"研磨","score":14},
      {"name":"配方","score":16},
      {"name":"品鉴","score":12},
      {"name":"复盘","score":15}
    ]
  }
}
```

- `hobby` 去掉首尾空白后需为 1–20 字。非法爱好名使用「手冲咖啡」兜底。预算只接受数字 `200 | 800 | 2000`，其他值使用 `800`。
- 返回 6–8 项装备、3 个阶段和 5 项初始技能。价格以人民币整数表示，预算合计取「必买」和「平替」。各条 ID 在单份计划内有效。重新生成计划时可将勾选进度与它所属的计划一起保存。
- 五套预设可在浏览器里同步读取。把下面代码放在 `src/` 下，`getPreset` 返回可独立修改的计划副本，未命中时返回 `undefined`。

```ts
import { getPreset } from "./data/presets";

const initialPlan = getPreset("手冲咖啡", 800);
```

## 提交打卡 `checkin`

```json
{
  "mode": "checkin",
  "hobby": "手冲咖啡",
  "message": "今天用三段注水冲了15g豆子，控水比昨天稳",
  "streakDays": 3,
  "completedItemsCount": 4,
  "completedTasksCount": 2,
  "skills": [{"name":"控水","score":20}]
}
```

示例响应

```json
{
  "ok": true,
  "source": "fallback",
  "data": {
    "deltas": [{"name":"控水","add":9}],
    "totalAdd": 9,
    "reason": "完成具体练习(+6) · 连续打卡3天(+3)",
    "nextTip": "保持其他参数，试一次匀速注水"
  }
}
```

- 提交当前计划的 5 个技能和当前分数。少于 5 个也可用。服务端从前 5 项保留有效、名称去重的维度，技能分须为 0–100 整数。以名称匹配 `deltas`，每项加 0–12 分，更新后最高 100 分。`totalAdd` 等于实际增量之和。
- `message` 去掉首尾空白后须为 1–200 字。空白或超长内容走零增量兜底。字数按 Unicode 码点计，文本中间的换行和控制字符无效。计数需要非负整数，非法值按 0 处理，最大按 10,000 计。
- 本地按具体练习匹配最多加 6 分，按连续天数最多加 5 分。`reason` 列出实际计入分数的依据，`nextTip` 给一个动作，最多 22 字。装备和任务完成数用于 AI 的上下文。
- 服务端不保存进度。一次成功打卡在客户端只应用一次增量。请求缺少可识别的模式时，例如 JSON 损坏、请求体超过 64 KiB 或模式拼错，服务端返回计划兜底，客户端应使用下方方法检查响应结构。

## 可复制的 fetch 封装

把代码放在 `src/hobby-api.ts`。如单独复制了上面的类型定义，调整导入路径即可。

```ts
import type {
  CheckinRequest, CheckinResponse, HobbyPlanResponse, HobbyRequest, PlanRequest,
} from "./data/hobby-types";

export function fetchHobby(request: PlanRequest): Promise<HobbyPlanResponse>;
export function fetchHobby(request: CheckinRequest): Promise<CheckinResponse>;
export async function fetchHobby(request: HobbyRequest): Promise<HobbyPlanResponse | CheckinResponse> {
  const response = await fetch("/api/hobby", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw new Error(`爱好服务暂不可用（${response.status}）`);

  const payload = await response.json();
  if (payload?.ok !== true || !["ai", "fallback"].includes(payload.source)
    || (request.mode === "plan" && !Array.isArray(payload.data?.stages))
    || (request.mode === "checkin" && !Array.isArray(payload.data?.deltas))) {
    throw new Error("爱好服务返回了无法识别的数据");
  }
  return payload;
}
```

```ts
const plan = await fetchHobby({ mode: "plan", hobby: "手冲咖啡", budgetTier: 800 });
const checkin = await fetchHobby({
  mode: "checkin",
  hobby: plan.data.hobby,
  message: "今天用三段注水冲了15g豆子，控水比昨天稳",
  streakDays: 3,
  completedItemsCount: 4,
  completedTasksCount: 2,
  skills: plan.data.skills,
});
const updatedSkills = plan.data.skills.map((skill) => ({
  ...skill,
  score: Math.min(100, skill.score + (checkin.data.deltas.find((d) => d.name === skill.name)?.add ?? 0)),
}));
```

## 合并、部署与测试

1. 把 `api/`、`src/data/` 下的两个文件和 `.env.example` 合并到 Vite 项目根目录的对应位置。将 `vercel.json` 的 `regions` 和 `functions["api/hobby.ts"]` 合并到现有配置。Vercel 会把根目录的 `api/hobby.ts` 部署为 Node.js 函数。保留项目已有的 Vite build 脚本。若 TypeScript 配置检查这些导入，给相应配置启用 `allowImportingTsExtensions` 和 `noEmit`。 [Vercel 的 Vite 集成](https://vercel.com/docs/frameworks/frontend/vite)
2. 在 Vercel 项目的 **Settings → Environment Variables** 中添加 `AI_API_KEY`、`AI_BASE_URL` 和 `AI_MODEL`，选择应用环境后重新部署。模板默认使用 DeepSeek 官方接口和 `deepseek-flash`。函数部署区域由 `vercel.json` 设置为香港 `hkg1`，也可把该值改成新加坡 `sin1`。密钥只填服务端环境变量。 [环境变量](https://vercel.com/docs/environment-variables) · [Function 区域](https://vercel.com/docs/functions/configuring-functions/region) · [DeepSeek 官方接口](https://api-docs.deepseek.com/zh-cn/)
3. 独立源码包使用 Node.js 24。运行 `npm ci`、`npm run build` 和 `npm run test:api`。源码包的 build 执行 TypeScript 检查，测试自动调用两个模式并启用模拟上游。对已运行的 Vercel 开发服务执行 `npm run test:api -- http://localhost:3000` 可验证实际路由。URL 也可以使用可访问的部署站点地址。
