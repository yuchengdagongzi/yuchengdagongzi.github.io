import { useEffect, useId, useRef, useState } from "react";
import { CheckinPanel } from "./components/CheckinPanel.tsx";
import { GearList } from "./components/GearList.tsx";
import { ProgressRing } from "./components/ProgressRing.tsx";
import { SkillRadar } from "./components/SkillRadar.tsx";
import { StageList } from "./components/StageList.tsx";
import type { BudgetTier } from "./data/hobby-types.ts";
import { getPreset } from "./data/presets.ts";
import { fetchHobby } from "./hobby-api.ts";
import { downloadProgress } from "./lib/export-progress.ts";
import {
  BUDGET_TIERS,
  PRESET_HOBBIES,
  applyCheckinToPlanState,
  computeNextStreak,
  createPlanState,
  currentStreak,
  getLocalDateKey,
  getPlanKey,
  loadStore,
  saveStore,
  type PlanSource,
  type PlanState,
} from "./lib/storage.ts";

const SOURCE_LABEL: Record<PlanSource, string> = {
  preset: "预设手册",
  ai: "AI 生成",
  fallback: "兜底方案",
};

function codePointLength(value: string): number {
  return [...value].length;
}

export function App() {
  const [store, setStore] = useState(() => loadStore());
  const [customInput, setCustomInput] = useState("");
  const [customTouched, setCustomTouched] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const [isLoadingPlan, setIsLoadingPlan] = useState(false);
  const [pendingPlanLabel, setPendingPlanLabel] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [failedPlanTarget, setFailedPlanTarget] = useState<{
    hobby: string;
    tier: BudgetTier;
  } | null>(null);

  const [isSubmittingCheckin, setIsSubmittingCheckin] = useState(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);
  const [canRetryCheckin, setCanRetryCheckin] = useState(false);
  const [checkinDrafts, setCheckinDrafts] = useState<Record<string, string>>({});

  const customInputId = useId();
  const customErrorId = useId();

  const activeKey = getPlanKey(store.activeHobby, store.activeTier);
  const activePlan: PlanState =
    store.plans[activeKey] ??
    createPlanState(getPreset("手冲咖啡", 800)!, "preset");

  const currentActiveKeyRef = useRef(activeKey);
  currentActiveKeyRef.current = activeKey;

  const planRequestSeqRef = useRef(0);
  const planAbortRef = useRef<AbortController | null>(null);
  const checkinAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    saveStore(store);
  }, [store]);

  useEffect(() => {
    return () => {
      planAbortRef.current?.abort();
      checkinAbortRef.current?.abort();
    };
  }, []);

  const allHobbies = [
    ...PRESET_HOBBIES,
    ...store.customHobbies.filter(
      (h) => !(PRESET_HOBBIES as readonly string[]).includes(h),
    ),
  ];
  const isFavorite = store.favoriteKeys.includes(activeKey);

  function toggleFavorite(key: string) {
    setStore((previous) => {
      const favoriteKeys = previous.favoriteKeys.includes(key)
        ? previous.favoriteKeys.filter((saved) => saved !== key)
        : [...previous.favoriteKeys, key];
      return { ...previous, favoriteKeys };
    });
  }

  function cancelPendingCheckin() {
    checkinAbortRef.current?.abort();
    checkinAbortRef.current = null;
    setIsSubmittingCheckin(false);
    setCheckinError(null);
    setCanRetryCheckin(false);
  }

  async function selectHobbyAndTier(hobby: string, tier: BudgetTier) {
    const targetKey = getPlanKey(hobby, tier);
    if (targetKey === activeKey && !isLoadingPlan) {
      return true;
    }

    setPlanError(null);
    setFailedPlanTarget(null);

    const existing = store.plans[targetKey];
    if (existing) {
      planRequestSeqRef.current += 1;
      planAbortRef.current?.abort();
      planAbortRef.current = null;
      setIsLoadingPlan(false);
      setPendingPlanLabel(null);
      cancelPendingCheckin();
      setStore((prev) => ({
        ...prev,
        activeHobby: hobby,
        activeTier: tier,
      }));
      return true;
    }

    const preset = getPreset(hobby, tier);
    if (preset) {
      planRequestSeqRef.current += 1;
      planAbortRef.current?.abort();
      planAbortRef.current = null;
      setIsLoadingPlan(false);
      setPendingPlanLabel(null);
      cancelPendingCheckin();
      setStore((prev) => ({
        ...prev,
        activeHobby: hobby,
        activeTier: tier,
        plans: {
          ...prev.plans,
          [targetKey]: createPlanState(preset, "preset"),
        },
      }));
      return true;
    }

    const seq = ++planRequestSeqRef.current;
    planAbortRef.current?.abort();
    const controller = new AbortController();
    planAbortRef.current = controller;

    setIsLoadingPlan(true);
    setPendingPlanLabel(`${hobby} · ¥${tier}`);

    try {
      const response = await fetchHobby(
        { mode: "plan", hobby, budgetTier: tier },
        { signal: controller.signal },
      );
      if (seq !== planRequestSeqRef.current) return false;

      cancelPendingCheckin();
      const newPlanState = createPlanState(response.data, response.source);
      setStore((prev) => {
        const nextCustomHobbies =
          (PRESET_HOBBIES as readonly string[]).includes(hobby) ||
          prev.customHobbies.includes(hobby)
            ? prev.customHobbies
            : [...prev.customHobbies, hobby];
        return {
          ...prev,
          activeHobby: hobby,
          activeTier: tier,
          customHobbies: nextCustomHobbies,
          plans: {
            ...prev.plans,
            [targetKey]: newPlanState,
          },
        };
      });
      setIsLoadingPlan(false);
      setPendingPlanLabel(null);
      setPlanError(null);
      setFailedPlanTarget(null);
      return true;
    } catch (err) {
      if (controller.signal.aborted || seq !== planRequestSeqRef.current) return false;
      setIsLoadingPlan(false);
      setPendingPlanLabel(null);
      setFailedPlanTarget({ hobby, tier });
      setPlanError(
        err instanceof Error
          ? `${err.message}，已保留当前计划。`
          : "生成计划失败，已保留当前计划。",
      );
      return false;
    }
  }

  function validateCustomHobby(raw: string): string | null {
    const trimmed = raw.trim();
    const len = codePointLength(trimmed);
    if (len === 0) return "请输入 1–20 字的爱好名称。";
    if (len > 20) return `已超出 ${len - 20} 字，请控制在 20 字以内。`;
    if (/[\u0000-\u001f\u007f]/.test(trimmed)) return "爱好名称不能包含控制字符。";
    return null;
  }

  async function submitCustomHobby(hobby: string, tier: BudgetTier) {
    if (await selectHobbyAndTier(hobby, tier)) {
      setCustomInput((current) => current.trim() === hobby ? "" : current);
    }
  }

  function handleCustomSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCustomTouched(true);
    const err = validateCustomHobby(customInput);
    if (err) {
      setCustomError(err);
      return;
    }
    setCustomError(null);
    const trimmed = customInput.trim();
    setCustomTouched(false);
    void submitCustomHobby(trimmed, store.activeTier);
  }

  function handleToggleItem(itemId: string) {
    setStore((prev) => {
      const key = getPlanKey(prev.activeHobby, prev.activeTier);
      const current = prev.plans[key];
      if (!current) return prev;
      const exists = current.checkedItemIds.includes(itemId);
      const checkedItemIds = exists
        ? current.checkedItemIds.filter((id) => id !== itemId)
        : [...current.checkedItemIds, itemId];
      return {
        ...prev,
        plans: {
          ...prev.plans,
          [key]: { ...current, checkedItemIds },
        },
      };
    });
  }

  function handleToggleTask(taskId: string) {
    setStore((prev) => {
      const key = getPlanKey(prev.activeHobby, prev.activeTier);
      const current = prev.plans[key];
      if (!current) return prev;
      const exists = current.doneTaskIds.includes(taskId);
      const doneTaskIds = exists
        ? current.doneTaskIds.filter((id) => id !== taskId)
        : [...current.doneTaskIds, taskId];
      return {
        ...prev,
        plans: {
          ...prev.plans,
          [key]: { ...current, doneTaskIds },
        },
      };
    });
  }

  async function handleSubmitCheckin(message: string) {
    if (checkinAbortRef.current) return;

    const targetKey = activeKey;
    const planSnapshot = activePlan;
    const today = getLocalDateKey();
    const alreadyCheckedIn = planSnapshot.lastCheckinDate === today;
    if (alreadyCheckedIn && planSnapshot.lastCheckin?.message === message) {
      setCanRetryCheckin(false);
      setCheckinError("这条练习已打卡。写一条新的练习记录再提交。");
      return;
    }
    const nextStreak = computeNextStreak(
      planSnapshot.streakDays,
      planSnapshot.lastCheckinDate,
      today,
    );

    const controller = new AbortController();
    checkinAbortRef.current = controller;

    setIsSubmittingCheckin(true);
    setCheckinError(null);
    setCanRetryCheckin(false);

    try {
      const response = await fetchHobby(
        {
          mode: "checkin",
          hobby: planSnapshot.plan.hobby,
          message,
          streakDays: alreadyCheckedIn ? 0 : nextStreak,
          completedItemsCount: planSnapshot.checkedItemIds.length,
          completedTasksCount: planSnapshot.doneTaskIds.length,
          skills: planSnapshot.skills,
        },
        { signal: controller.signal },
      );

      if (controller.signal.aborted || currentActiveKeyRef.current !== targetKey) {
        return;
      }

      setStore((prev) => {
        const current = prev.plans[targetKey];
        if (!current) return prev;
        const updated = applyCheckinToPlanState(
          current,
          response.data,
          response.source,
          message,
          nextStreak,
          today,
        );
        return {
          ...prev,
          plans: {
            ...prev.plans,
            [targetKey]: updated,
          },
        };
      });
      setIsSubmittingCheckin(false);
      setCanRetryCheckin(false);
      setCheckinError(null);
      setCheckinDrafts((drafts) => {
        if (drafts[targetKey]?.replace(/[\r\n]+/g, " ").trim() !== message) return drafts;
        const next = { ...drafts };
        delete next[targetKey];
        return next;
      });
    } catch (err) {
      if (controller.signal.aborted || currentActiveKeyRef.current !== targetKey) {
        return;
      }
      setIsSubmittingCheckin(false);
      setCanRetryCheckin(true);
      setCheckinError(
        err instanceof Error
          ? `${err.message}，当前分数与进度已保留。`
          : "打卡提交失败，请检查网络后重试。",
      );
    } finally {
      if (checkinAbortRef.current === controller) checkinAbortRef.current = null;
    }
  }

  const totalTasksCount = activePlan.plan.stages.reduce(
    (sum, s) => sum + s.tasks.length,
    0,
  );
  const totalCheckables = activePlan.plan.items.length + totalTasksCount;
  const completedCheckables =
    activePlan.checkedItemIds.length + activePlan.doneTaskIds.length;
  const progressPercent =
    totalCheckables > 0 ? (completedCheckables / totalCheckables) * 100 : 0;

  const averageScore =
    activePlan.skills.length > 0
      ? Math.round(
          activePlan.skills.reduce((sum, s) => sum + s.score, 0) /
            activePlan.skills.length,
        )
      : 0;

  const showCustomError = customTouched && customError !== null;

  return (
    <div className="backdrop-canvas">
      <div className="page-shell">
        <a href="#main-content" className="skip-link visually-hidden">
          跳到主要内容
        </a>

        <header className="glass-card handbook-header">
          <div className="header-top">
            <div className="title-inline">
              <h1>爱好进阶仪表盘</h1>
              <span className="title-sep" aria-hidden="true">·</span>
              <p className="plan-summary">{activePlan.plan.summary}</p>
            </div>

            <div className="header-right">
              <fieldset className="budget-fieldset">
                <legend className="visually-hidden">预算档位</legend>
                <div className="budget-radios">
                  {BUDGET_TIERS.map((tier) => {
                    const checked = store.activeTier === tier;
                    return (
                      <label
                        key={tier}
                        className={`budget-pill ${checked ? "is-active" : ""}`}
                      >
                        <input
                          type="radio"
                          name="budgetTier"
                          value={tier}
                          checked={checked}
                          onChange={() => void selectHobbyAndTier(store.activeHobby, tier)}
                          className="visually-hidden"
                        />
                        <span>¥{tier}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <span className="active-plan-pill">
                {activePlan.plan.hobby} · ¥{activePlan.plan.budgetTier}
              </span>
              <span className="source-tag">{SOURCE_LABEL[activePlan.source]}</span>
            </div>
          </div>

          <div className="controls-strip">
            <div className="hobby-pills" role="group" aria-label="选择爱好">
              {allHobbies.map((hobby) => {
                const isSelected = store.activeHobby === hobby;
                return (
                  <button
                    key={hobby}
                    type="button"
                    className={`pill-btn ${isSelected ? "is-active" : ""}`}
                    aria-pressed={isSelected}
                    onClick={() => void selectHobbyAndTier(hobby, store.activeTier)}
                  >
                    {hobby}
                  </button>
                );
              })}
            </div>

            <form
              className="custom-hobby-form"
              onSubmit={handleCustomSubmit}
              noValidate
            >
              <label htmlFor={customInputId} className="visually-hidden">
                自定义爱好（1–20 字）
              </label>
              <div className="custom-input-row">
                <input
                  id={customInputId}
                  name="customHobby"
                  type="text"
                  value={customInput}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCustomInput(next);
                    if (customError) setCustomError(validateCustomHobby(next));
                  }}
                  onBlur={() => {
                    if (customInput.length > 0) {
                      setCustomTouched(true);
                      setCustomError(validateCustomHobby(customInput));
                    }
                  }}
                  placeholder="自定义爱好（1–20字）"
                  aria-describedby={showCustomError ? customErrorId : undefined}
                  aria-invalid={showCustomError ? "true" : undefined}
                  enterKeyHint="go"
                />
                <button type="submit" className="secondary-btn">
                  生成
                </button>
              </div>
              {showCustomError && (
                <p id={customErrorId} className="field-error" role="alert">
                  {customError}
                </p>
              )}
            </form>
          </div>

          <div className="plan-library">
            <div className="plan-library-actions">
              <button
                type="button"
                className="secondary-btn"
                aria-label="收藏当前方案"
                aria-pressed={isFavorite}
                onClick={() => toggleFavorite(activeKey)}
              >
                {isFavorite ? "已收藏" : "收藏当前方案"}
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => downloadProgress(Object.values(store.plans))}
              >
                导出成长记录
              </button>
              <a className="mobile-checkin-link" href="#today-checkin">去今日打卡</a>
            </div>
            {store.favoriteKeys.length > 0 && (
              <div className="favorite-plans">
                <h2>我的收藏</h2>
                <ul aria-label="已收藏方案">
                  {store.favoriteKeys.map((key) => {
                    const { hobby, budgetTier } = store.plans[key].plan;
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          className="pill-btn"
                          aria-pressed={key === activeKey}
                          onClick={() => void selectHobbyAndTier(hobby, budgetTier)}
                        >
                          {hobby} · ¥{budgetTier}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          {isLoadingPlan && (
            <div className="loading-banner" role="status">
              <progress aria-label="正在生成自定义爱好计划" />
              <span>正在生成「{pendingPlanLabel}」练习计划，当前内容仍可操作</span>
            </div>
          )}

          {planError && (
            <div className="error-banner" role="alert">
              <p>{planError}</p>
              {failedPlanTarget && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() =>
                    void submitCustomHobby(
                      failedPlanTarget.hobby,
                      failedPlanTarget.tier,
                    )
                  }
                >
                  重试
                </button>
              )}
            </div>
          )}
        </header>

        <main id="main-content" tabIndex={-1} className="bento-grid">
          <div className="bento-col-gear">
            <GearList
              items={activePlan.plan.items}
              budgetTier={activePlan.plan.budgetTier}
              checkedItemIds={activePlan.checkedItemIds}
              onToggleItem={handleToggleItem}
            />
          </div>

          <div className="bento-col-checkin">
            <CheckinPanel
              key={activeKey}
              hobby={activePlan.plan.hobby}
              message={checkinDrafts[activeKey] ?? ""}
              onMessageChange={(message) => setCheckinDrafts((drafts) => ({
                ...drafts,
                [activeKey]: message,
              }))}
              streakDays={currentStreak(activePlan.streakDays, activePlan.lastCheckinDate)}
              checkedItemsCount={activePlan.checkedItemIds.length}
              totalItemsCount={activePlan.plan.items.length}
              doneTasksCount={activePlan.doneTaskIds.length}
              totalTasksCount={totalTasksCount}
              isSubmitting={isSubmittingCheckin}
              errorMessage={checkinError}
              lastCheckin={activePlan.lastCheckin}
              onSubmitCheckin={(msg) => void handleSubmitCheckin(msg)}
              canRetry={canRetryCheckin}
            />
          </div>

          <section className="panel insights-frame" aria-label="进阶总览">
            <ProgressRing
              percent={progressPercent}
              averageScore={averageScore}
              checkedItemsCount={activePlan.checkedItemIds.length}
              totalItemsCount={activePlan.plan.items.length}
              doneTasksCount={activePlan.doneTaskIds.length}
              totalTasksCount={totalTasksCount}
            />

            <div className="insights-bottom-row">
              <SkillRadar
                hobby={activePlan.plan.hobby}
                skills={activePlan.skills}
                lastDeltas={activePlan.lastDeltas}
              />

              <StageList
                stages={activePlan.plan.stages}
                doneTaskIds={activePlan.doneTaskIds}
                onToggleTask={handleToggleTask}
              />
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

export default App;
