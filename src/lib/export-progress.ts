import { currentStreak, getLocalDateKey, getYesterdayLocalDateKey, type PlanState } from "./storage.ts";
import { radarPoint } from "./radar.ts";

export function formatProgress(plans: PlanState[], exportedAt: Date): string {
  const dateTime = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  const today = getLocalDateKey(exportedAt);
  const yesterday = getYesterdayLocalDateKey(exportedAt);
  const lines = ["知阶成长记录", `导出时间 ${dateTime.format(exportedAt)}`, ""];
  for (const state of plans) {
    const { plan, skills, doneTaskIds, checkins } = state;
    const completedItems = plan.items.filter(({ status }) => status !== "todo");
    const tasks = plan.stages.flatMap((stage) => stage.tasks);
    const completedTasks = tasks.filter(({ id }) => doneTaskIds.includes(id));
    lines.push(
      `【${plan.hobby} · ¥${plan.minBudget}–${plan.maxBudget}】`,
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
        ...(entry.tags.length ? [`  标签 ${entry.tags.join("、")}`] : []),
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
  saveDownload(blob, `知阶成长记录-${getLocalDateKey(now)}.txt`);
}

function saveDownload(blob: Blob, filename: string): void {
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1_000);
}

export async function downloadGrowthCard(state: PlanState): Promise<void> {
  const { plan, skills } = state;
  const equipped = plan.items.filter(({ status }) => status !== "todo");
  const now = new Date();
  const streak = currentStreak(state.streakDays, state.lastCheckinDate, getLocalDateKey(now), getYesterdayLocalDateKey(now));
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  await document.fonts.ready;

  function label(text: string, x: number, y: number, size: number, color = "#142438", maxWidth = 760) {
    ctx!.font = `${size >= 32 ? 700 : 500} ${size}px "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif`;
    ctx!.fillStyle = color;
    ctx!.fillText(text, x, y, maxWidth);
  }

  ctx.fillStyle = "#eef4fc";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#e0ecfc";
  ctx.fillRect(0, 0, canvas.width, 332);
  label("知阶 · 成长卡", 64, 84, 32, "#2355a7");
  label(plan.hobby, 64, 192, 66);
  label(`预算 ¥${plan.minBudget}–${plan.maxBudget}`, 64, 270, 33);
  label(`连续打卡 ${streak} 天`, 555, 270, 33, "#2355a7", 280);

  label("技能雷达", 64, 408, 36);
  const centerX = 450;
  const centerY = 676;
  const radius = 142;
  const point = (index: number, value: number) => radarPoint(index, skills.length, value, centerX, centerY, radius);
  function outline(points: [number, number][]) {
    ctx!.beginPath();
    points.forEach(([x, y], index) => index === 0 ? ctx!.moveTo(x, y) : ctx!.lineTo(x, y));
    ctx!.closePath();
  }
  ctx.strokeStyle = "#adbed8";
  ctx.lineWidth = 2;
  for (const scale of [25, 50, 75, 100]) {
    outline(skills.map((_, index) => point(index, scale)));
    ctx.stroke();
  }
  const skillPoints = skills.map(({ score }, index) => point(index, score));
  outline(skillPoints);
  ctx.strokeStyle = "#2563eb";
  ctx.fillStyle = "rgba(37, 99, 235, 0.24)";
  ctx.lineWidth = 4;
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = "center";
  skills.forEach(({ name, score }, index) => {
    const [x, y] = point(index, 147);
    label(`${name} ${score}`, x, y + 9, 26, "#173866", 235);
  });
  ctx.textAlign = "start";

  ctx.strokeStyle = "#bccde6";
  ctx.beginPath();
  ctx.moveTo(64, 932);
  ctx.lineTo(836, 932);
  ctx.stroke();
  label(`已点亮装备 ${equipped.length}/${plan.items.length}`, 64, 1010, 36);
  if (equipped.length === 0) label("还没有标记装备", 64, 1074, 28, "#3b536f");
  equipped.forEach(({ name }, index) => {
    label(`✓  ${name}`, 64 + index % 2 * 402, 1073 + Math.floor(index / 2) * 50, 28, "#2355a7", 360);
  });
  label(getLocalDateKey(now), 64, 1311, 24, "#526a86");
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((png) => png ? resolve(png) : reject(new Error("PNG conversion failed")), "image/png");
  });
  const safeName = plan.hobby.replace(/[<>:"/\\|?*]/g, "_");
  saveDownload(blob, `知阶-${safeName}-成长卡-${getLocalDateKey(now)}.png`);
}
