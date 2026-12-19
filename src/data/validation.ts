import type { BudgetTier, CheckinFeedback, CheckinResult, HobbyPlan, Skill } from "./hobby-types.ts";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

export function isBudgetTier(value: unknown): value is BudgetTier {
  return value === 200 || value === 800 || value === 2000;
}

export function areSkills(value: unknown, min = 0, max = 100): value is Skill[] {
  return Array.isArray(value) && value.length === 5
    && value.every((skill) => isRecord(skill) && hasText(skill.name) && isInteger(skill.score, min, max))
    && new Set(value.map((skill) => skill.name)).size === 5;
}

export function isHobbyPlan(value: unknown): value is HobbyPlan {
  return isRecord(value) && hasText(value.hobby) && isBudgetTier(value.budgetTier) && hasText(value.summary)
    && Array.isArray(value.items) && value.items.length >= 6 && value.items.length <= 8
    && value.items.every((item) => isRecord(item) && hasText(item.id) && hasText(item.name) && hasText(item.note)
      && (item.tag === "必买" || item.tag === "平替" || item.tag === "先别买")
      && isInteger(item.price, 0, Number.MAX_SAFE_INTEGER) && item.checked === false)
    && Array.isArray(value.stages) && value.stages.length === 3
    && value.stages.every((stage) => isRecord(stage) && hasText(stage.id) && hasText(stage.title) && hasText(stage.goal)
      && Array.isArray(stage.tasks) && stage.tasks.length >= 2 && stage.tasks.length <= 3
      && stage.tasks.every((task) => isRecord(task) && hasText(task.id) && hasText(task.text) && task.done === false))
    && areSkills(value.skills, 10, 25);
}

export function isCheckinResult(value: unknown): value is CheckinResult {
  return isRecord(value) && hasText(value.reason) && hasText(value.nextTip)
    && Array.isArray(value.deltas) && value.deltas.length <= 5
    && value.deltas.every((delta) => isRecord(delta) && hasText(delta.name) && isInteger(delta.add, 0, 12))
    && new Set(value.deltas.map((delta) => delta.name)).size === value.deltas.length
    && value.totalAdd === value.deltas.reduce((sum, delta) => sum + delta.add, 0);
}

export function isCheckinFeedback(value: unknown): value is CheckinFeedback {
  if (!isRecord(value) || !isCheckinResult(value)) return false;
  const { radarAfter } = value;
  return value.scoreDelta === value.totalAdd
    && hasText(value.highlight) && hasText(value.issue) && value.nextSingleAction === value.nextTip
    && isRecord(radarAfter) && Object.keys(radarAfter).length === value.deltas.length
    && value.deltas.every(({ name }) => Object.hasOwn(radarAfter, name) && isInteger(radarAfter[name], 0, 100));
}
