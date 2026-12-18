import type {
  BudgetTier,
  CheckinResult,
  HobbyPlan,
  Skill,
} from "../data/hobby-types.ts";
import { getPreset } from "../data/presets.ts";

export type PlanSource = "preset" | "ai" | "fallback";

export interface CheckinRecord {
  result: CheckinResult;
  source: "ai" | "fallback";
  message: string;
  timestamp: string;
}

export interface PlanState {
  plan: HobbyPlan;
  source: PlanSource;
  checkedItemIds: string[];
  doneTaskIds: string[];
  skills: Skill[];
  streakDays: number;
  lastCheckinDate: string | null;
  lastCheckin: CheckinRecord | null;
  lastDeltas: Record<string, number>;
}

interface PersistedStore {
  version: 1;
  activeHobby: string;
  activeTier: BudgetTier;
  customHobbies: string[];
  plans: Record<string, PlanState>;
}

const STORAGE_KEY = "hobby-handbook-store-v1";

export const PRESET_HOBBIES = [
  "手冲咖啡",
  "街头摄影",
  "居家健身",
  "电吉他",
  "调酒",
] as const;

export const BUDGET_TIERS: BudgetTier[] = [200, 800, 2000];

export function getPlanKey(hobby: string, tier: BudgetTier): string {
  return `${hobby}::${tier}`;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getYesterdayLocalDateKey(date: Date = new Date()): string {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return getLocalDateKey(prev);
}

export function computeNextStreak(
  currentStreak: number,
  lastCheckinDate: string | null,
  today: string = getLocalDateKey(),
  yesterday: string = getYesterdayLocalDateKey(),
): number {
  if (lastCheckinDate === today) {
    return Math.max(1, currentStreak);
  }
  if (lastCheckinDate === yesterday) {
    return currentStreak + 1;
  }
  return 1;
}

export function createPlanState(plan: HobbyPlan, source: PlanSource): PlanState {
  return {
    plan: structuredClone(plan),
    source,
    checkedItemIds: [],
    doneTaskIds: [],
    skills: plan.skills.map((s) => ({ name: s.name, score: s.score })),
    streakDays: 0,
    lastCheckinDate: null,
    lastCheckin: null,
    lastDeltas: {},
  };
}

export function loadStore(): PersistedStore {
  const fallbackHobby = "手冲咖啡";
  const fallbackTier: BudgetTier = 800;
  const initialPreset = getPreset(fallbackHobby, fallbackTier)!;
  const defaultStore: PersistedStore = {
    version: 1,
    activeHobby: fallbackHobby,
    activeTier: fallbackTier,
    customHobbies: [],
    plans: {
      [getPlanKey(fallbackHobby, fallbackTier)]: createPlanState(initialPreset, "preset"),
    },
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStore;
    const parsed = JSON.parse(raw) as Partial<PersistedStore>;
    if (
      parsed?.version !== 1 ||
      typeof parsed.activeHobby !== "string" ||
      !BUDGET_TIERS.includes(parsed.activeTier as BudgetTier) ||
      typeof parsed.plans !== "object" ||
      parsed.plans === null
    ) {
      return defaultStore;
    }

    const activeKey = getPlanKey(parsed.activeHobby, parsed.activeTier as BudgetTier);
    if (!parsed.plans[activeKey]) {
      const preset = getPreset(parsed.activeHobby, parsed.activeTier as BudgetTier);
      if (preset) {
        parsed.plans[activeKey] = createPlanState(preset, "preset");
      } else {
        return defaultStore;
      }
    }

    return {
      version: 1,
      activeHobby: parsed.activeHobby,
      activeTier: parsed.activeTier as BudgetTier,
      customHobbies: Array.isArray(parsed.customHobbies)
        ? parsed.customHobbies.filter((h): h is string => typeof h === "string")
        : [],
      plans: parsed.plans,
    };
  } catch {
    return defaultStore;
  }
}

export function saveStore(store: PersistedStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota or private mode storage errors gracefully.
  }
}

export function applyCheckinToPlanState(
  state: PlanState,
  result: CheckinResult,
  source: "ai" | "fallback",
  message: string,
  nextStreakDays: number,
  today: string = getLocalDateKey(),
): PlanState {
  const deltaMap: Record<string, number> = {};
  for (const delta of result.deltas) {
    deltaMap[delta.name] = delta.add;
  }

  const updatedSkills = state.skills.map((skill) => {
    const add = deltaMap[skill.name] ?? 0;
    const nextScore = Math.min(100, Math.max(0, skill.score + add));
    return { name: skill.name, score: nextScore };
  });

  return {
    ...state,
    skills: updatedSkills,
    streakDays: nextStreakDays,
    lastCheckinDate: today,
    lastCheckin: {
      result,
      source,
      message,
      timestamp: new Date().toISOString(),
    },
    lastDeltas: deltaMap,
  };
}
