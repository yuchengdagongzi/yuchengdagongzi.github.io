import type { BudgetRange, BudgetTier, CheckinRequest, PlanRequest, Skill } from "../../src/data/hobby-types.ts";
import { BUDGET_LIMIT, isBudgetRange, tierForBudget } from "../../src/data/plan-config.ts";

export function record(value: unknown): Record<string, unknown> | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

export function shortText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed) || [...trimmed].length > max) return undefined;
  return trimmed;
}

export function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function budget(value: unknown): BudgetTier {
  if (value === 200 || value === 2000) return value;
  return 800;
}

function count(value: unknown): number {
  return integer(value, 0, Number.MAX_SAFE_INTEGER) ? Math.min(value, 10_000) : 0;
}

function readSkills(value: unknown): Skill[] {
  if (!Array.isArray(value)) return [];
  const skills: Skill[] = [];
  const names = new Set<string>();
  for (const entry of value.slice(0, 5)) {
    const skill = record(entry);
    const name = shortText(skill?.name, 20);
    if (!skill || !name || names.has(name) || !integer(skill.score, 0, 100)) continue;
    skills.push({ name, score: skill.score });
    names.add(name);
  }
  return skills;
}

export function normalize(body: unknown):
  | { input: PlanRequest & { range?: BudgetRange; settings?: unknown }; eligible: boolean }
  | { input: CheckinRequest; eligible: boolean } {
  const fields = record(body);
  const hobby = shortText(fields?.hobby, 20);
  if (fields?.mode === "checkin") {
    const message = shortText(fields.message, 200);
    const skills = readSkills(fields.skills);
    return {
      eligible: Boolean(hobby && message && skills.length),
      input: {
        mode: "checkin",
        hobby: hobby ?? "手冲咖啡",
        message: message ?? "",
        streakDays: count(fields.streakDays),
        completedItemsCount: count(fields.completedItemsCount),
        completedTasksCount: count(fields.completedTasksCount),
        skills,
        tags: Array.isArray(fields.tags) ? [...new Set(fields.tags.slice(0, 6).flatMap((tag) => {
          const label = shortText(tag, 20);
          return label ? [label] : [];
        }))] : [],
      },
    };
  }
  const hasRange = fields && ("minBudget" in fields || "maxBudget" in fields);
  const minBudget = integer(fields?.minBudget, 0, BUDGET_LIMIT) ? fields.minBudget : 0;
  const maxBudget = integer(fields?.maxBudget, 1, BUDGET_LIMIT) ? fields.maxBudget : budget(fields?.budgetTier);
  const range = hasRange ? { minBudget: Math.min(minBudget, maxBudget), maxBudget } : undefined;
  return {
    eligible: fields?.mode === "plan" && Boolean(hobby),
    input: {
      mode: "plan", hobby: hobby ?? "手冲咖啡", budgetTier: range ? tierForBudget(range.maxBudget) : budget(fields?.budgetTier),
      ...(range ? { range, settings: isBudgetRange(fields?.config) ? fields.config : undefined } : {}),
    },
  };
}
