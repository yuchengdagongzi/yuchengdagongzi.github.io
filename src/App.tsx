import { useEffect, useId, useRef, useState } from "react";
import { BudgetControl } from "./components/BudgetControl.tsx";
import { CheckinPanel } from "./components/CheckinPanel.tsx";
import { GearList } from "./components/GearList.tsx";
import { ProgressRing } from "./components/ProgressRing.tsx";
import { SkillRadar } from "./components/SkillRadar.tsx";
import { StageList } from "./components/StageList.tsx";
import type { BudgetRange, BudgetTier, EquipmentItem } from "./data/hobby-types.ts";
import { checkinTagsFor } from "./data/checkin.ts";
import { configurePlan, selectEquipmentTier, stageForTasks, switchToBudgetOptions, tierForBudget, totalEquipmentCost } from "./data/plan-config.ts";
import { getPreset } from "./data/presets.ts";
import { fetchHobby } from "./hobby-api.ts";
import { downloadGrowthCard, downloadProgress } from "./lib/export-progress.ts";
import {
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
    range: BudgetRange;
  } | null>(null);

  const [isSubmittingCheckin, setIsSubmittingCheckin] = useState(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);
  const [canRetryCheckin, setCanRetryCheckin] = useState(false);
  const [checkinDrafts, setCheckinDrafts] = useState<Record<string, string>>({});
  const [exportError, setExportError] = useState(false);

  const customInputId = useId();
  const customErrorId = useId();

  const activeKey = getPlanKey(store.activeHobby, store.activeTier);
  const activePlan: PlanState =
    store.plans[activeKey] ??
    createPlanState(getPreset("手冲咖啡", 800)!, "preset");
  const plan = activePlan.plan;
  const checkedItemsCount = plan.items.filter((item) => item.status !== "todo").length;
  const equipmentTotal = totalEquipmentCost(plan.items);
  const streakDays = currentStreak(activePlan.streakDays, activePlan.lastCheckinDate);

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

  async function selectHobby(hobby: string, range: BudgetRange = plan, savedKey?: string) {
    const tier = tierForBudget(range.maxBudget);
    const targetKey = savedKey ?? (Object.hasOwn(store.lastPlanKeys, hobby) ? store.lastPlanKeys[hobby] : getPlanKey(hobby, tier));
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
        activeTier: existing.plan.budgetTier,
        lastPlanKeys: { ...prev.lastPlanKeys, [hobby]: targetKey },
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
        lastPlanKeys: { ...prev.lastPlanKeys, [hobby]: targetKey },
        plans: {
          ...prev.plans,
          [targetKey]: createPlanState(configurePlan(preset, range), "preset"),
        },
      }));
      return true;
    }

    const seq = ++planRequestSeqRef.current;
    planAbortRef.current?.abort();
    const controller = new AbortController();
    planAbortRef.current = controller;

    setIsLoadingPlan(true);
    setPendingPlanLabel(`${hobby} · ¥${range.minBudget}–${range.maxBudget}`);

    try {
      const response = await fetchHobby(
        { mode: "plan", hobby, minBudget: range.minBudget, maxBudget: range.maxBudget },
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
          lastPlanKeys: { ...prev.lastPlanKeys, [hobby]: targetKey },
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
      setFailedPlanTarget({ hobby, range: { minBudget: range.minBudget, maxBudget: range.maxBudget } });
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

  async function submitCustomHobby(hobby: string, range: BudgetRange = plan) {
    if (await selectHobby(hobby, range)) {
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
    void submitCustomHobby(trimmed);
  }

  function updateActivePlan(update: (current: PlanState) => PlanState) {
    setStore((prev) => {
      const current = prev.plans[activeKey];
      if (!current) return prev;
      return { ...prev, plans: { ...prev.plans, [activeKey]: update(current) } };
    });
  }

  function updateEquipment(itemId: string, update: (item: EquipmentItem) => EquipmentItem) {
    updateActivePlan((current) => ({
      ...current,
      plan: { ...current.plan, items: current.plan.items.map((item) => item.id === itemId ? update(item) : item) },
    }));
  }

  function toggleEquipmentDetails(itemId: string) {
    updateActivePlan((current) => {
      const { expandedItemIds } = current.plan;
      const next = expandedItemIds.includes(itemId) ? expandedItemIds.filter((id) => id !== itemId) : [...expandedItemIds, itemId];
      return { ...current, plan: { ...current.plan, expandedItemIds: next } };
    });
  }

  function handleToggleTask(taskId: string) {
    updateActivePlan((current) => {
      const exists = current.doneTaskIds.includes(taskId);
      const doneTaskIds = exists
        ? current.doneTaskIds.filter((id) => id !== taskId)
        : [...current.doneTaskIds, taskId];
      return {
        ...current, doneTaskIds,
        plan: { ...current.plan, currentStage: stageForTasks(current.plan.stages, doneTaskIds) },
      };
    });
  }

  async function handleSubmitCheckin(message: string, tags: string[]) {
    if (checkinAbortRef.current) return false;

    const targetKey = activeKey;
    const planSnapshot = activePlan;
    const today = getLocalDateKey();
    const alreadyCheckedIn = planSnapshot.lastCheckinDate === today;
    if (alreadyCheckedIn && planSnapshot.lastCheckin?.message === message) {
      setCanRetryCheckin(false);
      setCheckinError("这条练习已打卡。写一条新的练习记录再提交。");
      return false;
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
          tags,
          streakDays: alreadyCheckedIn ? 0 : nextStreak,
          completedItemsCount: checkedItemsCount,
          completedTasksCount: planSnapshot.doneTaskIds.length,
          skills: planSnapshot.skills,
        },
        { signal: controller.signal },
      );

      if (controller.signal.aborted || currentActiveKeyRef.current !== targetKey) {
        return false;
      }

      setStore((prev) => {
        const current = prev.plans[targetKey];
        if (!current) return prev;
        const updated = applyCheckinToPlanState(
          current,
          response.data,
          response.source,
          message,
          tags,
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
      return true;
    } catch (err) {
      if (controller.signal.aborted || currentActiveKeyRef.current !== targetKey) {
        return false;
      }
      setIsSubmittingCheckin(false);
      setCanRetryCheckin(true);
      setCheckinError(
        err instanceof Error
          ? `${err.message}，当前分数与进度已保留。`
          : "打卡提交失败，请检查网络后重试。",
      );
      return false;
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
    checkedItemsCount + activePlan.doneTaskIds.length;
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
              <h1>知阶</h1>
              <span className="title-sep" aria-hidden="true">·</span>
              <p className="plan-summary">{activePlan.plan.summary}</p>
            </div>

            <div className="header-right">
              <span className="active-plan-pill">
                {plan.hobby} · ¥{plan.minBudget}–{plan.maxBudget}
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
                    onClick={() => void selectHobby(hobby)}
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

          <BudgetControl key={activeKey} range={plan} total={equipmentTotal}
            onChange={(range) => updateActivePlan((current) => ({
              ...current, plan: { ...current.plan, ...range },
            }))}
          />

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
              <button type="button" className="secondary-btn"
                onClick={() => {
                  setExportError(false);
                  void downloadGrowthCard(activePlan).catch(() => setExportError(true));
                }}>
                保存成长卡
              </button>
              <a className="mobile-checkin-link" href="#today-checkin">去今日打卡</a>
            </div>
            {exportError && <p className="field-error" role="alert">成长卡生成失败，可以重试或导出文字记录。</p>}
            {store.favoriteKeys.length > 0 && (
              <div className="favorite-plans">
                <h2>我的收藏</h2>
                <ul aria-label="已收藏方案">
                  {store.favoriteKeys.map((key) => {
                    const { hobby, minBudget, maxBudget } = store.plans[key].plan;
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          className="pill-btn"
                          aria-pressed={key === activeKey}
                          onClick={() => void selectHobby(hobby, plan, key)}
                        >
                          {hobby} · ¥{minBudget}–{maxBudget}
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
                      failedPlanTarget.range,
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
          <div key={activeKey} className="bento-col-gear">
            <GearList
              plan={plan} total={equipmentTotal} onToggleExpanded={toggleEquipmentDetails}
              onStatusChange={(id, status) => updateEquipment(id, (item) => ({ ...item, status }))}
              onTierChange={(id, tier) => updateEquipment(id, (item) => selectEquipmentTier(item, tier))}
              onUseBudgetOptions={() => updateActivePlan((current) => ({
                ...current,
                plan: { ...current.plan, items: switchToBudgetOptions(current.plan.items, current.plan.maxBudget) },
              }))}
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
              streakDays={streakDays}
              checkedItemsCount={checkedItemsCount}
              totalItemsCount={activePlan.plan.items.length}
              doneTasksCount={activePlan.doneTaskIds.length}
              totalTasksCount={totalTasksCount}
              isSubmitting={isSubmittingCheckin}
              errorMessage={checkinError}
              lastCheckin={activePlan.lastCheckin}
              history={activePlan.checkins}
              shortcutTags={checkinTagsFor(plan.hobby, plan.skills)}
              onSubmitCheckin={(message, tags) => handleSubmitCheckin(message, tags)}
              canRetry={canRetryCheckin}
            />
          </div>

          <section className="panel insights-frame" aria-label="进阶总览">
            <ProgressRing
              percent={progressPercent}
              averageScore={averageScore}
              checkedItemsCount={checkedItemsCount}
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
                key={activeKey}
                stages={activePlan.plan.stages}
                currentStage={plan.currentStage}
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
