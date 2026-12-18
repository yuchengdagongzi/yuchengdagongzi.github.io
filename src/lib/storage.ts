import type {
  BudgetTier,
  CheckinResult,
  HobbyPlan,
  Skill,
} from "../data/hobby-types.ts";
import { getPreset } from "../data/presets.ts";
import { areSkills, isBudgetTier, isCheckinResult, isHobbyPlan, isInteger, isRecord } from "../data/validation.ts";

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

export function currentStreak(
  streakDays: number,
  lastCheckinDate: string | null,
  today: string = getLocalDateKey(),
  yesterday: string = getYesterdayLocalDateKey(),
): number {
  return lastCheckinDate === today || lastCheckinDate === yesterday ? streakDays : 0;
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

function knownIds(value: unknown, known: string[]): string[] {
  if (!Array.isArray(value)) return [];
  return known.filter((id) => value.includes(id));
}

function readPlanState(value: unknown): PlanState | undefined {
  if (!isRecord(value) || !isHobbyPlan(value.plan)) return undefined;
  const { plan, source, skills, lastCheckin, lastDeltas } = value;
  const progress = createPlanState(plan, source === "ai" || source === "preset" ? source : "fallback");
  progress.checkedItemIds = knownIds(value.checkedItemIds, plan.items.map(({ id }) => id));
  progress.doneTaskIds = knownIds(value.doneTaskIds, plan.stages.flatMap(({ tasks }) => tasks.map(({ id }) => id)));
  if (areSkills(skills) && skills.every(({ name }, index) => name === plan.skills[index].name)) {
    progress.skills = skills;
  }
  if (typeof value.lastCheckinDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.lastCheckinDate)
    && isInteger(value.streakDays, 1, 10_000)) {
    progress.lastCheckinDate = value.lastCheckinDate;
    progress.streakDays = value.streakDays;
  }
  if (isRecord(lastCheckin) && isCheckinResult(lastCheckin.result)
    && (lastCheckin.source === "ai" || lastCheckin.source === "fallback")
    && typeof lastCheckin.message === "string" && typeof lastCheckin.timestamp === "string") {
    progress.lastCheckin = {
      result: lastCheckin.result, source: lastCheckin.source,
      message: lastCheckin.message, timestamp: lastCheckin.timestamp,
    };
  }
  if (isRecord(lastDeltas)) {
    progress.lastDeltas = Object.fromEntries(progress.skills.flatMap(({ name }) => {
      const add = lastDeltas[name];
      return isInteger(add, 0, 12) ? [[name, add]] : [];
    }));
  }
  return progress;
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
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) || parsed.version !== 1 || !isRecord(parsed.plans)
    ) {
      return defaultStore;
    }

    const plans = { ...defaultStore.plans };
    for (const [key, saved] of Object.entries(parsed.plans)) {
      const state = readPlanState(saved);
      if (state && key === getPlanKey(state.plan.hobby, state.plan.budgetTier)) plans[key] = state;
    }
    let activeHobby = typeof parsed.activeHobby === "string" ? parsed.activeHobby : fallbackHobby;
    let activeTier = isBudgetTier(parsed.activeTier) ? parsed.activeTier : fallbackTier;
    const activeKey = getPlanKey(activeHobby, activeTier);
    if (!plans[activeKey]) {
      const preset = getPreset(activeHobby, activeTier);
      if (preset) {
        plans[activeKey] = createPlanState(preset, "preset");
      } else {
        activeHobby = fallbackHobby;
        activeTier = fallbackTier;
      }
    }

    return {
      version: 1,
      activeHobby,
      activeTier,
      customHobbies: [...new Set(Object.values(plans).map(({ plan }) => plan.hobby))]
        .filter((hobby) => !PRESET_HOBBIES.some((preset) => preset === hobby)),
      plans,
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
  const deltaMap = Object.fromEntries(result.deltas.map(({ name, add }) => [name, add]));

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
