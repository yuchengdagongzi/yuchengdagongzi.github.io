import { currentStreak, getLocalDateKey, getYesterdayLocalDateKey, type PlanState } from "./storage.ts";

export function formatProgress(plans: PlanState[], exportedAt: Date): string {
  const dateTime = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  const today = getLocalDateKey(exportedAt);
  const yesterday = getYesterdayLocalDateKey(exportedAt);
  const lines = ["我的爱好成长记录", `导出时间 ${dateTime.format(exportedAt)}`, ""];
  for (const state of plans) {
    const { plan, skills, checkedItemIds, doneTaskIds, checkins } = state;
    const completedItems = plan.items.filter(({ id }) => checkedItemIds.includes(id));
    const tasks = plan.stages.flatMap((stage) => stage.tasks);
    const completedTasks = tasks.filter(({ id }) => doneTaskIds.includes(id));
    lines.push(
      `【${plan.hobby} · ¥${plan.budgetTier}】`,
      `装备 ${completedItems.length}/${plan.items.length}${completedItems.length ? `　${completedItems.map(({ name }) => name).join("、")}` : ""}`,
      `练习 ${completedTasks.length}/${tasks.length}${completedTasks.length ? `　${completedTasks.map(({ text }) => text).join("、")}` : ""}`,
      `技能分 ${skills.map(({ name, score }) => `${name} ${score}`).join("、")}`,
      `连续打卡 ${currentStreak(state.streakDays, state.lastCheckinDate, today, yesterday)} 天`,
      `打卡记录 ${checkins.length} 条`,
    );
    for (const entry of checkins) {
      const { result } = entry;
      const gains = result.deltas.filter(({ add }) => add > 0).map(({ name, add }) => `${name} +${add}`);
      lines.push(
        `  ${dateTime.format(new Date(entry.timestamp))}  ${entry.source === "ai" ? "AI 评估" : "本地计分"}`,
        `  练习 ${entry.message}`,
        `  得分 +${result.totalAdd}${gains.length ? `（${gains.join("、")}）` : ""}`,
        `  依据 ${result.reason}`,
        `  下次建议 ${result.nextTip}`,
        "",
      );
    }
    lines.push("");
  }
  return lines.join("\r\n");
}

export function downloadProgress(plans: PlanState[]): void {
  const now = new Date();
  const blob = new Blob(["\uFEFF", formatProgress(plans, now)], { type: "text/plain;charset=utf-8" });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `爱好成长记录-${getLocalDateKey(now)}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1_000);
}
