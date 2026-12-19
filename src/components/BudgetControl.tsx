import type { BudgetRange, BudgetTier } from "../data/hobby-types.ts";
import { BUDGET_LIMIT, BUDGET_PRESETS } from "../data/plan-config.ts";

const PRESETS = [200, 800, 2000] as const;
// Give commonly selected budgets more room on the track.
const SLIDER_END = 2000;
const toPosition = (amount: number) => amount <= 2000 ? Math.round(amount / 2) : 1000 + Math.round((amount - 2000) / 8);
const toAmount = (position: number) => position <= 1000 ? position * 2 : 2000 + (position - 1000) * 8;

interface BudgetControlProps {
  range: BudgetRange;
  total: number;
  onChange: (range: BudgetRange) => void;
}

export function BudgetControl({ range, total, onChange }: BudgetControlProps) {
  const { minBudget, maxBudget } = range;
  const status = total > maxBudget ? "over" : total >= maxBudget * 0.9 ? "near" : "safe";
  const statusText = { over: "已超支", near: "接近上限", safe: "安全区内" }[status];
  const trackStart = toPosition(minBudget) / SLIDER_END * 100;
  const trackEnd = toPosition(maxBudget) / SLIDER_END * 100;

  function setBound(bound: "minBudget" | "maxBudget", value: number) {
    const amount = Number.isFinite(value) ? Math.round(value) : range[bound];
    const adjusted = bound === "minBudget"
      ? Math.max(0, Math.min(amount, maxBudget))
      : Math.min(BUDGET_LIMIT, Math.max(amount, minBudget, 1));
    if (adjusted !== range[bound]) onChange({ minBudget, maxBudget, [bound]: adjusted });
    return adjusted;
  }

  function usePreset(tier: BudgetTier) {
    onChange(BUDGET_PRESETS[tier]);
  }

  return (
    <section className="budget-control" aria-labelledby="budget-heading">
      <div className="budget-control-heading">
        <h2 id="budget-heading">预算区间</h2>
        <output className={`budget-status is-${status}`} aria-live="polite">
          {statusText} · 预计 ¥{total}{total < minBudget ? " · 低于下限" : ""}
        </output>
      </div>
      <div className="budget-track">
        <div className="budget-track-line" aria-hidden="true">
          <span style={{ left: `${trackStart}%`, width: `${trackEnd - trackStart}%` }} />
        </div>
        <input
          type="range" min={0} max={SLIDER_END} value={toPosition(minBudget)}
          aria-label="最低预算滑块" aria-valuetext={`${minBudget} 元`}
          className={minBudget >= BUDGET_LIMIT - 8 ? "is-front" : undefined}
          onChange={(event) => setBound("minBudget", toAmount(event.currentTarget.valueAsNumber))}
        />
        <input
          type="range" min={0} max={SLIDER_END} value={toPosition(maxBudget)}
          aria-label="最高预算滑块" aria-valuetext={`${maxBudget} 元`}
          className={minBudget < BUDGET_LIMIT - 8 ? "is-front" : undefined}
          onChange={(event) => setBound("maxBudget", toAmount(event.currentTarget.valueAsNumber))}
        />
      </div>
      <div className="budget-control-options">
        <div className="budget-amounts">
          <label>最低 ¥<input type="number" inputMode="numeric" min={0} max={maxBudget}
            key={`min-${minBudget}`} defaultValue={minBudget}
            onBlur={(event) => {
              const input = event.currentTarget;
              input.value = String(setBound("minBudget", input.valueAsNumber));
            }}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
          /></label>
          <label>最高 ¥<input type="number" inputMode="numeric" min={Math.max(1, minBudget)} max={BUDGET_LIMIT}
            key={`max-${maxBudget}`} defaultValue={maxBudget}
            onBlur={(event) => {
              const input = event.currentTarget;
              input.value = String(setBound("maxBudget", input.valueAsNumber));
            }}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
          /></label>
        </div>
        <div className="budget-radios" role="group" aria-label="预算快捷预设">
          {PRESETS.map((tier) => (
            <button key={tier} type="button" className="pill-btn" onClick={() => usePreset(tier)}
              aria-pressed={minBudget === BUDGET_PRESETS[tier].minBudget && maxBudget === tier}
            >¥{tier}</button>
          ))}
        </div>
      </div>
    </section>
  );
}
