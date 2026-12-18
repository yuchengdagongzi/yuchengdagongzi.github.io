import type {
  CheckinRequest,
  CheckinResponse,
  HobbyPlanResponse,
  HobbyRequest,
  PlanRequest,
} from "./data/hobby-types.ts";
import { isCheckinResult, isHobbyPlan, isRecord } from "./data/validation.ts";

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
): Promise<HobbyPlanResponse | CheckinResponse> {
  const timeout = AbortSignal.timeout(12_000);
  const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    const response = await fetch("/api/hobby", {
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
      if (request.mode === "plan" && isHobbyPlan(data)
        && data.hobby === request.hobby && data.budgetTier === request.budgetTier) {
        return { ok: true, source, data };
      }
      if (request.mode === "checkin" && isCheckinResult(data)
        && data.deltas.length === request.skills.length
        && data.deltas.every(({ name, add }) => {
          const skill = request.skills.find((item) => item.name === name);
          return skill !== undefined && skill.score + add <= 100;
        })) {
        return { ok: true, source, data };
      }
    }
    throw new Error("爱好服务返回了无法识别的数据");
  } catch (error) {
    if (timeout.aborted && !options?.signal?.aborted) {
      throw new Error("等待结果超时，请重试");
    }
    throw error;
  }
}
