import type { CheckinFeedback, CheckinResult, Skill } from "./hobby-types.ts";

export function updatedSkills(skills: Skill[], deltas: CheckinResult["deltas"]): Skill[] {
  const gains = new Map(deltas.map(({ name, add }) => [name, add]));
  return skills.map(({ name, score }) => ({ name, score: Math.min(100, score + (gains.get(name) ?? 0)) }));
}

export function withCheckinFeedback(
  result: CheckinResult & Partial<Pick<CheckinFeedback, "highlight" | "issue">>,
  skills: Skill[],
  message: string,
): CheckinFeedback {
  const describedPractice = result.reason.includes("完成具体练习");
  return {
    ...result,
    scoreDelta: result.totalAdd,
    radarAfter: Object.fromEntries(updatedSkills(skills, result.deltas).map(({ name, score }) => [name, score])),
    highlight: result.highlight ?? (describedPractice ? "记录了可复盘的具体练习。" : message ? "留下了一条练习记录。" : "本次还没有练习记录。"),
    issue: result.issue ?? "仅凭这条记录无法判断动作是否稳定。下次记下一个能比较的细节。",
    nextSingleAction: result.nextTip,
  };
}

const hobbyTags = new Map<string, string[]>([
  ["手冲咖啡", ["注水", "研磨", "粉水比", "品鉴", "记录"]],
  ["街头摄影", ["构图", "用光", "抓拍", "选片", "观察"]],
  ["居家健身", ["深蹲", "俯卧撑", "拉伸", "耐力", "恢复"]],
  ["电吉他", ["节拍", "换弦", "和弦", "消音", "录音"]],
  ["调酒", ["量取", "控冰", "调味", "搅拌", "配方"]],
]);

export function checkinTagsFor(hobby: string, skills: Skill[]): string[] {
  return hobbyTags.get(hobby) ?? skills.map(({ name }) => name);
}
