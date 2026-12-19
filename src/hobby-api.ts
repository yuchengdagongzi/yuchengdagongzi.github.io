import type {
  CheckinRequest,
  CheckinResponse,
  ConfiguredPlanResponse,
  HobbyPlanResponse,
  HobbyRequest,
  PlanRequest,
  RangePlanRequest,
} from "./data/hobby-types.ts";
import { fallbackCheckin, fallbackPlan } from "../api/_lib/fallback.ts";
import { normalize } from "../api/_lib/_input.ts";
import { withCheckinFeedback } from "./data/checkin.ts";
import { configurePlan, isConfiguredHobbyPlan } from "./data/plan-config.ts";
import { isCheckinFeedback, isHobbyPlan, isRecord } from "./data/validation.ts";

function localResponse(request: HobbyRequest): HobbyPlanResponse | ConfiguredPlanResponse | CheckinResponse {
  const { input } = normalize(request);
  if (input.mode === "checkin") {
    return { ok: true, source: "fallback", data: withCheckinFeedback(fallbackCheckin(input), input.skills, input.message) };
  }
  const plan = fallbackPlan(input);
  return { ok: true, source: "fallback", data: input.range ? configurePlan(plan, input.range, input.settings) : plan };
}

export function fetchHobby(
  request: RangePlanRequest,
  options?: { signal?: AbortSignal },
): Promise<ConfiguredPlanResponse>;
export function fetchHobby(
  request: PlanRequest,
  options?: { signal?: AbortSignal },
): Promise<HobbyPlanResponse>;
export function fetchHobby(
  request: CheckinRequest,
  options?: { signal?: AbortSignal },
): Promise<CheckinResponse>;
export async function fetchHobby(
  request: HobbyRequest,
  options?: { signal?: AbortSignal },
): Promise<HobbyPlanResponse | ConfiguredPlanResponse | CheckinResponse> {
  options?.signal?.throwIfAborted();
  const pages = import.meta.env.MODE === "github-pages";
  if (pages && location.hostname !== "mugidaisuki.ccwu.cc") return localResponse(request);
  const endpoint = pages ? "https://zhijie-mugidaisuki.vercel.app/api/hobby" : "/api/hobby";
  const timeout = AbortSignal.timeout(pages ? 9_000 : 12_000);
  const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
    if (!response.ok) {
      throw new Error(`爱好服务暂不可用（${response.status}）`);
    }

    const payload: unknown = await response.json();
    if (isRecord(payload) && payload.ok === true && (payload.source === "ai" || payload.source === "fallback")) {
      const { source, data } = payload;
      if (request.mode === "plan") {
        if ("minBudget" in request) {
          if (isConfiguredHobbyPlan(data) && data.hobby === request.hobby
            && data.minBudget === request.minBudget && data.maxBudget === request.maxBudget) return { ok: true, source, data };
        } else if (isHobbyPlan(data) && data.hobby === request.hobby && data.budgetTier === request.budgetTier) {
          return { ok: true, source, data };
        }
      }
      if (request.mode === "checkin" && isCheckinFeedback(data)
        && data.deltas.length === request.skills.length
        && data.deltas.every(({ name, add }) => {
          const skill = request.skills.find((item) => item.name === name);
          return skill !== undefined && skill.score + add <= 100 && data.radarAfter[name] === skill.score + add;
        })) {
        return { ok: true, source, data };
      }
    }
    throw new Error("爱好服务返回了无法识别的数据");
  } catch (error) {
    options?.signal?.throwIfAborted();
    if (pages) return localResponse(request);
    if (timeout.aborted) {
      throw new Error("等待结果超时，请重试");
    }
    throw error;
  }
}
