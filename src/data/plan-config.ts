import type {
  BudgetRange, BudgetTier, ConfiguredHobbyPlan, EquipmentItem, EquipmentStatus, EquipmentTier,
  HobbyPlan, StageNumber,
} from "./hobby-types.ts";
import { isHobbyPlan, isInteger, isRecord } from "./validation.ts";

export const BUDGET_LIMIT = 10_000;
export const BUDGET_PRESETS: Record<BudgetTier, BudgetRange> = {
  200: { minBudget: 0, maxBudget: 200 },
  800: { minBudget: 200, maxBudget: 800 },
  2000: { minBudget: 800, maxBudget: 2000 },
};

export function isBudgetRange(value: unknown): value is BudgetRange {
  return isRecord(value) && isInteger(value.minBudget, 0, BUDGET_LIMIT)
    && isInteger(value.maxBudget, Math.max(1, value.minBudget), BUDGET_LIMIT);
}

export function tierForBudget(maxBudget: number): BudgetTier {
  if (maxBudget <= 200) return 200;
  if (maxBudget <= 800) return 800;
  return 2000;
}

export function isEquipmentStatus(value: unknown): value is EquipmentStatus {
  return value === "todo" || value === "bought" || value === "owned_already";
}

export function isEquipmentTier(value: unknown): value is EquipmentTier {
  return value === "budget" || value === "recommended" || value === "pro";
}

export function isConfiguredHobbyPlan(value: unknown): value is ConfiguredHobbyPlan {
  if (!isHobbyPlan(value) || !isBudgetRange(value) || !isRecord(value)) return false;
  return isInteger(value.currentStage, 1, 3)
    && Array.isArray(value.expandedItemIds)
    && value.expandedItemIds.every((id) => value.items.some((item) => item.id === id))
    && value.items.every((item: unknown) => {
      if (!isRecord(item) || !isEquipmentStatus(item.status) || !isEquipmentTier(item.selectedTier)
        || typeof item.desc !== "string" || typeof item.pitfallTip !== "string"
        || !Array.isArray(item.tierOptions) || item.tierOptions.length !== 3) return false;
      const options = item.tierOptions;
      return options.every((option) => isRecord(option) && isEquipmentTier(option.tier)
        && typeof option.label === "string" && typeof option.note === "string"
        && isInteger(option.price, 0, Number.MAX_SAFE_INTEGER))
        && new Set(options.map((option) => option.tier)).size === 3
        && options.some((option) => option.tier === item.selectedTier && option.price === item.price);
    });
}

const purchaseTips: [RegExp, string][] = [
  [/滤杯|滤纸/, "核对滤纸与滤杯的形状和尺寸。"],
  [/磨豆机/, "选能复现刻度、拆开清洁的款式。"],
  [/相机|镜头/, "核对卡口，买二手先拍样张并检查镜片。"],
  [/哑铃|壶铃/, "从能稳定完成动作的重量起步。"],
  [/弹力带/, "先查阻力范围和带面裂纹。"],
  [/电吉他/, "试琴时逐品检查打品、旋钮杂音和琴颈。"],
  [/吉他音箱|音频接口/, "先确认可接耳机和现有线材。"],
  [/摇壶|量酒器/, "核对密封与刻度，优先选易清洗的款式。"],
];

function equipment(item: HobbyPlan["items"][number], saved: unknown, acquired: boolean): EquipmentItem {
  const state = isRecord(saved) ? saved : undefined;
  const status = isEquipmentStatus(state?.status) ? state.status : acquired ? "bought" : "todo";
  const selectedTier = isEquipmentTier(state?.selectedTier) ? state.selectedTier : "recommended";
  const tierOptions: EquipmentItem["tierOptions"] = [
    { tier: "budget", label: "平替", price: Math.round(item.price * 0.65), note: "优先选基础款或成色合适的二手，价格为估算。" },
    { tier: "recommended", label: "推荐", price: item.price, note: item.note },
    { tier: "pro", label: "进阶", price: Math.round(item.price * 1.45), note: "有明确升级需求再购入，价格为估算。" },
  ];
  return {
    ...item,
    price: tierOptions.find((option) => option.tier === selectedTier)!.price,
    desc: item.note,
    pitfallTip: item.tag === "先别买" ? "先用手头的工具试练，有明确需求再添置。"
      : purchaseTips.find(([pattern]) => pattern.test(item.name))?.[1] ?? "下单前核对尺寸、配件和耗材是否兼容。",
    status, selectedTier, tierOptions,
  };
}

export function configurePlan(
  plan: HobbyPlan,
  range: BudgetRange = BUDGET_PRESETS[plan.budgetTier],
  saved?: unknown,
  acquired: string[] = [],
): ConfiguredHobbyPlan {
  const config = isRecord(saved) ? saved : undefined;
  const preferences = isRecord(config?.equipment) ? config.equipment : undefined;
  const open = Array.isArray(config?.expandedItemIds) ? config.expandedItemIds : [];
  return {
    ...plan, minBudget: range.minBudget, maxBudget: range.maxBudget, currentStage: 1,
    items: plan.items.map((item) => equipment(item, preferences?.[item.id], acquired.includes(item.id))),
    expandedItemIds: plan.items.filter(({ id }) => open.includes(id)).map(({ id }) => id),
  };
}

export function selectEquipmentTier(item: EquipmentItem, tier: EquipmentTier): EquipmentItem {
  const option = item.tierOptions.find((entry) => entry.tier === tier);
  return option ? { ...item, selectedTier: tier, price: option.price } : item;
}

export function equipmentCost(item: EquipmentItem): number {
  if (item.status === "owned_already" || (item.tag === "先别买" && item.status === "todo")) return 0;
  return item.price;
}

export function totalEquipmentCost(items: EquipmentItem[]): number {
  return items.reduce((sum, item) => sum + equipmentCost(item), 0);
}

export function switchToBudgetOptions(items: EquipmentItem[], maxBudget: number): EquipmentItem[] {
  let total = totalEquipmentCost(items);
  const choices = items.filter((item) => item.status === "todo" && item.tag !== "先别买")
    .map((item) => {
      const replacement = selectEquipmentTier(item, "budget");
      return { replacement, savings: item.price - replacement.price };
    })
    .filter(({ savings }) => savings > 0)
    .sort((a, b) => b.savings - a.savings);
  const changed = new Map<string, EquipmentItem>();
  for (const { replacement, savings } of choices) {
    if (total <= maxBudget) break;
    changed.set(replacement.id, replacement);
    total -= savings;
  }
  return items.map((item) => changed.get(item.id) ?? item);
}

export function stageForTasks(stages: HobbyPlan["stages"], doneIds: string[]): StageNumber {
  const done = new Set(doneIds);
  const unfinished = stages.findIndex((stage) => stage.tasks.some(({ id }) => !done.has(id)));
  return unfinished === 0 ? 1 : unfinished === 1 ? 2 : 3;
}
