export type BudgetTier = 200 | 800 | 2000;
export type ItemTag = "必买" | "平替" | "先别买";
export type Skill = { name: string; score: number };
export type BudgetRange = { minBudget: number; maxBudget: number };
export type EquipmentStatus = "todo" | "bought" | "owned_already";
export type EquipmentTier = "budget" | "recommended" | "pro";
export type StageNumber = 1 | 2 | 3;
export interface EquipmentOption {
  tier: EquipmentTier;
  label: string;
  price: number;
  note: string;
}
export type EquipmentPreference = Pick<EquipmentItem, "status" | "selectedTier">;
export interface PlanConfiguration extends BudgetRange {
  expandedItemIds: string[];
  equipment: Record<string, EquipmentPreference>;
}

export interface HobbyPlan {
  hobby: string;
  budgetTier: BudgetTier;
  summary: string;
  items: { id: string; name: string; tag: ItemTag; price: number; note: string; checked: false }[];
  stages: { id: string; title: string; goal: string; tasks: { id: string; text: string; done: false }[] }[];
  skills: Skill[];
}

export type EquipmentItem = HobbyPlan["items"][number] & {
  desc: string;
  pitfallTip: string;
  status: EquipmentStatus;
  selectedTier: EquipmentTier;
  tierOptions: EquipmentOption[];
};

export interface ConfiguredHobbyPlan extends Omit<HobbyPlan, "items">, BudgetRange {
  items: EquipmentItem[];
  currentStage: StageNumber;
  expandedItemIds: string[];
}

export interface CheckinResult {
  deltas: { name: string; add: number }[];
  totalAdd: number;
  reason: string;
  nextTip: string;
}

export interface CheckinFeedback extends CheckinResult {
  scoreDelta: number;
  radarAfter: Record<string, number>;
  highlight: string;
  issue: string;
  nextSingleAction: string;
}

export interface PlanRequest {
  mode: "plan";
  hobby: string;
  budgetTier: BudgetTier;
}

export interface RangePlanRequest extends BudgetRange {
  mode: "plan";
  hobby: string;
  config?: PlanConfiguration;
}

export interface CheckinRequest {
  mode: "checkin";
  hobby: string;
  message: string;
  streakDays: number;
  completedItemsCount: number;
  completedTasksCount: number;
  skills: Skill[];
  tags?: string[];
}

export type HobbyRequest = PlanRequest | RangePlanRequest | CheckinRequest;
export type HobbyPlanResponse = { ok: true; source: "ai" | "fallback"; data: HobbyPlan };
export type ConfiguredPlanResponse = { ok: true; source: "ai" | "fallback"; data: ConfiguredHobbyPlan };
export type CheckinResponse = { ok: true; source: "ai" | "fallback"; data: CheckinFeedback };
