import type {
  CheckinRequest,
  CheckinResponse,
  HobbyPlanResponse,
  HobbyRequest,
  PlanRequest,
} from "./data/hobby-types.ts";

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

    const payload = await response.json();
    if (
      payload?.ok !== true ||
      !["ai", "fallback"].includes(payload.source) ||
      (request.mode === "plan" && !Array.isArray(payload.data?.stages)) ||
      (request.mode === "checkin" && !Array.isArray(payload.data?.deltas))
    ) {
      throw new Error("爱好服务返回了无法识别的数据");
    }
    return payload;
  } catch (error) {
    if (timeout.aborted && !options?.signal?.aborted) {
      throw new Error("等待结果超时，请重试");
    }
    throw error;
  }
}
