import type {
  BudgetTier,
  CheckinFeedback,
  CheckinResult,
  ConfiguredHobbyPlan,
  HobbyPlan,
  Skill,
} from "../data/hobby-types.ts";
import { getPreset } from "../data/presets.ts";
import { configurePlan, isConfiguredHobbyPlan, stageForTasks } from "../data/plan-config.ts";
import { areSkills, isBudgetTier, isCheckinFeedback, isCheckinResult, isHobbyPlan, isInteger, isRecord } from "../data/validation.ts";

export type PlanSource = "preset" | "ai" | "fallback";

export interface CheckinRecord {
  result: CheckinResult & Partial<CheckinFeedback>;
  source: "ai" | "fallback";
  message: string;
  tags: string[];
  timestamp: string;
}

export interface PlanState {
  plan: ConfiguredHobbyPlan;
  source: PlanSource;
  doneTaskIds: string[];
  skills: Skill[];
  streakDays: number;
  lastCheckinDate: string | null;
  lastCheckin: CheckinRecord | null;
  checkins: CheckinRecord[];
  lastDeltas: Record<string, number>;
}

interface PersistedStore {
  version: 1;
  activeHobby: string;
  activeTier: BudgetTier;
  customHobbies: string[];
  favoriteKeys: string[];
  lastPlanKeys: Record<string, string>;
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
    plan: structuredClone(isConfiguredHobbyPlan(plan) ? plan : configurePlan(plan)),
    source,
    doneTaskIds: [],
    skills: plan.skills.map((s) => ({ name: s.name, score: s.score })),
    streakDays: 0,
    lastCheckinDate: null,
    lastCheckin: null,
    checkins: [],
    lastDeltas: {},
  };
}

function knownIds(value: unknown, known: string[]): string[] {
  if (!Array.isArray(value)) return [];
  return known.filter((id) => value.includes(id));
}

function readCheckinRecord(value: unknown): CheckinRecord | undefined {
  if (!isRecord(value) || !isCheckinResult(value.result)
    || (value.source !== "ai" && value.source !== "fallback")
    || typeof value.message !== "string" || typeof value.timestamp !== "string"
    || !Number.isFinite(Date.parse(value.timestamp))) return undefined;
  const { result, source, message, timestamp } = value;
  const tags = Array.isArray(value.tags)
    ? value.tags.filter((tag): tag is string => typeof tag === "string" && [...tag].length <= 20).slice(0, 6)
    : [];
  const { deltas, totalAdd, reason, nextTip } = result;
  return { result: isCheckinFeedback(result) ? result : { deltas, totalAdd, reason, nextTip }, source, message, timestamp, tags };
}

function readPlanState(value: unknown): PlanState | undefined {
  if (!isRecord(value) || !isHobbyPlan(value.plan)) return undefined;
  const { plan, source, skills, lastCheckin, lastDeltas } = value;
  const legacyChecked = knownIds(value.checkedItemIds, plan.items.map(({ id }) => id));
  const configured = isConfiguredHobbyPlan(plan) ? plan : configurePlan(plan, undefined, undefined, legacyChecked);
  const progress = createPlanState(configured, source === "ai" || source === "preset" ? source : "fallback");
  progress.doneTaskIds = knownIds(value.doneTaskIds, plan.stages.flatMap(({ tasks }) => tasks.map(({ id }) => id)));
  progress.plan.currentStage = stageForTasks(plan.stages, progress.doneTaskIds);
  if (areSkills(skills) && skills.every(({ name }, index) => name === plan.skills[index].name)) {
    progress.skills = skills;
  }
  if (typeof value.lastCheckinDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.lastCheckinDate)
    && isInteger(value.streakDays, 1, 10_000)) {
    progress.lastCheckinDate = value.lastCheckinDate;
    progress.streakDays = value.streakDays;
  }
  progress.checkins = Array.isArray(value.checkins)
    ? value.checkins.map(readCheckinRecord).filter((entry) => entry !== undefined) : [];
  const latest = readCheckinRecord(lastCheckin);
  // V1.0 only saved the latest entry. Preserve that entry in the new history.
  if (latest && !progress.checkins.some(
    (entry) => entry.timestamp === latest.timestamp && entry.message === latest.message,
  )) progress.checkins.push(latest);
  progress.lastCheckin = latest ?? progress.checkins.at(-1) ?? null;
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
    favoriteKeys: [],
    lastPlanKeys: { [fallbackHobby]: getPlanKey(fallbackHobby, fallbackTier) },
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

    const remembered = isRecord(parsed.lastPlanKeys)
      ? Object.entries(parsed.lastPlanKeys).filter(([hobby, key]) => typeof key === "string" && plans[key]?.plan?.hobby === hobby)
      : [];
    const lastPlanKeys = Object.fromEntries([
      ...Object.entries(plans).map(([key, state]) => [state.plan.hobby, key]),
      ...remembered,
    ]);
    return {
      version: 1,
      activeHobby,
      activeTier,
      customHobbies: [...new Set(Object.values(plans).map(({ plan }) => plan.hobby))]
        .filter((hobby) => !PRESET_HOBBIES.some((preset) => preset === hobby)),
      favoriteKeys: Array.isArray(parsed.favoriteKeys)
        ? [...new Set(parsed.favoriteKeys.filter(
          (key): key is string => typeof key === "string" && Object.hasOwn(plans, key),
        ))]
        : [],
      lastPlanKeys: { ...lastPlanKeys, [activeHobby]: getPlanKey(activeHobby, activeTier) },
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
  result: CheckinFeedback,
  source: "ai" | "fallback",
  message: string,
  tags: string[],
  nextStreakDays: number,
  today: string = getLocalDateKey(),
): PlanState {
  const deltaMap = Object.fromEntries(result.deltas.map(({ name, add }) => [name, add]));

  const updatedSkills = state.skills.map(({ name }) => ({ name, score: result.radarAfter[name] }));
  const checkin = { result, source, message, tags, timestamp: new Date().toISOString() };

  return {
    ...state,
    skills: updatedSkills,
    streakDays: nextStreakDays,
    lastCheckinDate: today,
    lastCheckin: checkin,
    checkins: [...state.checkins, checkin],
    lastDeltas: deltaMap,
  };
}
