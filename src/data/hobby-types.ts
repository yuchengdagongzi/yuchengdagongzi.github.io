export type BudgetTier = 200 | 800 | 2000;
export type ItemTag = "必买" | "平替" | "先别买";
export type Skill = { name: string; score: number };

export interface HobbyPlan {
  hobby: string;
  budgetTier: BudgetTier;
  summary: string;
  items: { id: string; name: string; tag: ItemTag; price: number; note: string; checked: false }[];
  stages: { id: string; title: string; goal: string; tasks: { id: string; text: string; done: false }[] }[];
  skills: Skill[];
}

export interface CheckinResult {
  deltas: { name: string; add: number }[];
  totalAdd: number;
  reason: string;
  nextTip: string;
}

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

export type HobbyRequest = PlanRequest | CheckinRequest;
export type HobbyPlanResponse = { ok: true; source: "ai" | "fallback"; data: HobbyPlan };
export type CheckinResponse = { ok: true; source: "ai" | "fallback"; data: CheckinResult };
