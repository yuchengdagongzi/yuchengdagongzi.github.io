export const config = { maxDuration: 30 };

import type { CheckinResponse, HobbyPlanResponse } from "../src/data/hobby-types.ts";
import { requestAI, sanitizeCheckin, sanitizePlan } from "./_lib/_ai.ts";
import { normalize } from "./_lib/_input.ts";
import { fallbackCheckin, fallbackPlan } from "./_lib/fallback.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
};
const maxBodyBytes = 64 * 1024;

async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return undefined;

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode()) as unknown;
      size += value.byteLength;
      if (size > maxBodyBytes) return undefined;
      body += decoder.decode(value, { stream: true });
    }
  } catch {
    return undefined;
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function json(body: HobbyPlanResponse | CheckinResponse): Response {
  return Response.json(body, { headers: corsHeaders, status: 200 });
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

    const body = request.method === "POST" ? await readBody(request) : undefined;
    const { input, eligible } = normalize(body);
    const modelData = eligible ? await requestAI(input) : undefined;
    if (input.mode === "checkin") {
      const ai = sanitizeCheckin(modelData, input);
      if (ai) return json({ ok: true, source: "ai", data: ai });
      return json({ ok: true, source: "fallback", data: fallbackCheckin(input) });
    }
    const ai = sanitizePlan(modelData, input);
    if (ai) return json({ ok: true, source: "ai", data: ai });
    return json({ ok: true, source: "fallback", data: fallbackPlan(input) });
  },
};
