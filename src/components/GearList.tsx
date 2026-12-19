import { useId } from "react";
import type { ConfiguredHobbyPlan, EquipmentItem, EquipmentStatus, EquipmentTier, ItemTag } from "../data/hobby-types.ts";
import { equipmentCost } from "../data/plan-config.ts";

interface GearListProps {
  plan: ConfiguredHobbyPlan;
  total: number;
  onToggleExpanded: (id: string) => void;
  onStatusChange: (id: string, status: EquipmentStatus) => void;
  onTierChange: (id: string, tier: EquipmentTier) => void;
  onUseBudgetOptions: () => void;
}

const TAG_CLASS: Record<ItemTag, string> = { 必买: "tag-must", 平替: "tag-alt", 先别买: "tag-skip" };
const STATUS_LABELS: Record<EquipmentStatus, string> = { todo: "待购买", bought: "已购买", owned_already: "我已有" };

function EquipmentRow({ item, expanded, onToggleExpanded, onStatusChange, onTierChange }: {
  item: EquipmentItem;
  expanded: boolean;
} & Pick<GearListProps, "onToggleExpanded" | "onStatusChange" | "onTierChange">) {
  const detailsId = useId();
  const checked = item.status !== "todo";
  return (
    <div className={`gear-entry ${expanded ? "is-open" : ""}`}>
      <div className={`gear-row ${checked ? "is-checked" : ""}`}>
        <input type="checkbox" className="native-check" checked={checked}
          aria-label={`${item.name}备齐`}
          onChange={() => onStatusChange(item.id, checked ? "todo" : "bought")}
        />
        <button type="button" className="gear-disclosure" aria-expanded={expanded} aria-controls={detailsId}
          onClick={() => onToggleExpanded(item.id)}>
          <span className="gear-title-line">
            <span className="gear-name">{item.name}</span>
            <span className={`item-tag ${TAG_CLASS[item.tag]}`}>{item.tag}</span>
          </span>
          <span className="gear-price">{item.status === "owned_already" ? "我已有 · ¥0" : `¥${item.price}`}</span>
          <span aria-hidden="true" className="gear-chevron">⌄</span>
        </button>
      </div>
      <div id={detailsId} hidden={!expanded} className="gear-details">
        <div><strong>购买建议 / 避坑提醒</strong><p>{item.desc}。{item.pitfallTip}</p></div>
        <fieldset>
          <legend>装备档位</legend>
          <div className="equipment-options">
            {item.tierOptions.map((option) => (
              <label key={option.tier} className="equipment-option">
                <input type="radio" name={`${detailsId}-tier`} checked={item.selectedTier === option.tier}
                  onChange={() => onTierChange(item.id, option.tier)} />
                <span>{option.label} · ¥{option.price}<small>{option.note}</small></span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>装备状态</legend>
          <div className="equipment-options">
            {(["todo", "bought", "owned_already"] as const).map((status) => (
              <label key={status} className="equipment-option">
                <input type="radio" name={`${detailsId}-status`} checked={item.status === status}
                  onChange={() => onStatusChange(item.id, status)} />
                <span>{STATUS_LABELS[status]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}

export function GearList({ plan, total, onUseBudgetOptions, ...handlers }: GearListProps) {
  const { items, maxBudget, expandedItemIds } = plan;
  const checkedCount = items.filter((item) => item.status !== "todo").length;
  const boughtTotal = items.filter((item) => item.status === "bought").reduce((sum, item) => sum + equipmentCost(item), 0);
  const hasCheaperOptions = items.some((item) => item.status === "todo" && item.tag !== "先别买" &&
    item.tierOptions.some((option) => option.tier === "budget" && option.price < item.price));
  return (
    <section className="panel gear-panel" aria-labelledby="gear-heading">
      <div className="panel-header">
        <h2 id="gear-heading">装备清单</h2>
        <div className="budget-summary">
          <div className="budget-numbers">
            <span>预计支出 <strong>¥{total}</strong> / ¥{maxBudget}</span>
            <span className="budget-checked">已备 {checkedCount}/{items.length} 件 · 已购买 ¥{boughtTotal}</span>
          </div>
          <progress className="budget-progress" max={maxBudget} value={Math.min(total, maxBudget)}
            aria-label={`预算使用 ${total} 元，上限 ${maxBudget} 元`} />
          <p className="budget-detail">「我已有」和待购买的「先别买」装备不计入支出。</p>
        </div>
      </div>
      <div className="gear-list">
        {items.map((item) => <EquipmentRow key={item.id} item={item}
          expanded={expandedItemIds.includes(item.id)} {...handlers} />)}
      </div>
      {total > maxBudget && (
        <div className="budget-replacement">
          <button type="button" className="secondary-btn" onClick={onUseBudgetOptions} disabled={!hasCheaperOptions}>
            一键替换为平替组合
          </button>
          {!hasCheaperOptions && <p>未购买的装备已无更低档位，仍超出 ¥{total - maxBudget}。</p>}
        </div>
      )}
    </section>
  );
}
