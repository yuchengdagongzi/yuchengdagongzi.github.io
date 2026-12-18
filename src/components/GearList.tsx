import type { BudgetTier, HobbyPlan, ItemTag } from "../data/hobby-types.ts";

interface GearListProps {
  items: HobbyPlan["items"];
  budgetTier: BudgetTier;
  checkedItemIds: string[];
  onToggleItem: (itemId: string) => void;
}

const TAG_CLASS: Record<ItemTag, string> = {
  必买: "tag-must",
  平替: "tag-alt",
  先别买: "tag-skip",
};

export function GearList({
  items,
  budgetTier,
  checkedItemIds,
  onToggleItem,
}: GearListProps) {
  const checkedSet = new Set(checkedItemIds);

  const plannedTotal = items
    .filter((item) => item.tag !== "先别买")
    .reduce((sum, item) => sum + item.price, 0);

  const checkedTotal = items
    .filter((item) => item.tag !== "先别买" && checkedSet.has(item.id))
    .reduce((sum, item) => sum + item.price, 0);

  const checkedCount = items.filter((item) => checkedSet.has(item.id)).length;

  return (
    <section className="panel gear-panel" aria-labelledby="gear-heading">
      <div className="panel-header">
        <h2 id="gear-heading">装备清单</h2>
        <div className="budget-summary">
          <div className="budget-numbers">
            <span>
              预计支出 <strong>¥{plannedTotal}</strong> / ¥{budgetTier}
            </span>
            <span className="budget-checked">
              已备 {checkedCount}/{items.length} 件（¥{checkedTotal}）
            </span>
          </div>
          <progress
            className="budget-progress"
            max={budgetTier}
            value={Math.min(budgetTier, plannedTotal)}
            aria-label={`预算使用 ${plannedTotal} 元，上限 ${budgetTier} 元`}
          />
          <p className="budget-detail">
            {plannedTotal <= budgetTier
              ? `预计剩余 ¥${budgetTier - plannedTotal}`
              : `超出预算 ¥${plannedTotal - budgetTier}`}，按必买和平替计算
          </p>
        </div>
      </div>

      <div className="gear-list">
        {items.map((item) => {
          const isChecked = checkedSet.has(item.id);
          return (
            <label
              key={item.id}
              className={`gear-row ${isChecked ? "is-checked" : ""}`}
            >
              <input
                type="checkbox"
                className="native-check"
                checked={isChecked}
                onChange={() => onToggleItem(item.id)}
              />
              <span className="gear-main">
                <span className="gear-title-line">
                  <span className="gear-name">{item.name}</span>
                  <span className={`item-tag ${TAG_CLASS[item.tag]}`}>
                    {item.tag}
                  </span>
                </span>
                <span className="gear-note">{item.note}</span>
              </span>
              <span className="gear-price">¥{item.price}</span>
            </label>
          );
        })}
      </div>
    </section>
  );
}
