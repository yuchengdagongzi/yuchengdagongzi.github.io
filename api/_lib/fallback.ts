import type { CheckinRequest, CheckinResult, HobbyPlan, PlanRequest } from "../../src/data/hobby-types.ts";
import { getPreset, makePlan } from "../../src/data/presets.ts";

export function fallbackPlan({ hobby, budgetTier }: PlanRequest): HobbyPlan {
  const preset = getPreset(hobby, budgetTier);
  if (preset) return preset;

  const budget = {
    200: { practice: 60, supplies: 50, safety: 35, storage: 20, name: "基础练习材料" },
    800: { practice: 260, supplies: 175, safety: 100, storage: 70, name: "入门练习套装" },
    2000: { practice: 750, supplies: 330, safety: 260, storage: 180, name: "耐用练习套装" },
  }[budgetTier];
  return makePlan(
    hobby, budgetTier, "先做一次小练习，再按需买装备",
    [
      [budget.name, "必买", budget.practice, "先核对爱好适用性"],
      ["备用耗材", "平替", budget.supplies, "先买一周的用量"],
      ["基础防护用品", "必买", budget.safety, "按活动风险选购"],
      ["便携收纳袋", "平替", budget.storage, "可用家中旧包"],
      ["练习记录本", "平替", 0, "用手机备忘录"],
      ["专业进阶工具", "先别买", budgetTier, "先找出真实需求"],
    ],
    [
      ["找到起点", "选定一项可独立完成的练习", ["找一个入门示范", "用现有工具尝试一次"]],
      ["重复练习", "同一项练习能稳定重复", ["连续练两次基本动作", "记录一个卡住的地方"]],
      ["回顾进度", "找出一个可衡量的进步点", ["回看两次练习记录", "给下周定一个小目标"]],
    ],
    [["基础知识", 16], ["工具使用", 15], ["动作熟练", 14], ["观察分析", 13], ["练习复盘", 12]],
  );
}

const skillKeywords = new Map<string, string[]>([
  ["控水", ["注水", "水流", "绕圈", "断水"]],
  ["研磨", ["磨豆", "刻度", "粗细", "颗粒"]],
  ["配方", ["粉水比", "克", "比例", "毫升"]],
  ["品鉴", ["酸苦", "风味", "香气", "回甘"]],
  ["复盘", ["记录", "对比", "复做"]],
  ["观察", ["街角", "观察", "主体"]],
  ["构图", ["取景", "角度", "留白", "构图"]],
  ["用光", ["逆光", "阴影", "光线", "日光"]],
  ["抓拍", ["抓拍", "快门", "瞬间"]],
  ["选片", ["选片", "筛选", "组照"]],
  ["动作控制", ["深蹲", "俯卧撑", "姿势", "髋"]],
  ["力量", ["负重", "哑铃", "重量", "俯卧撑"]],
  ["耐力", ["间歇", "有氧", "跑步", "分钟"]],
  ["活动度", ["拉伸", "活动度", "热身"]],
  ["恢复", ["睡眠", "休息", "放松"]],
  ["节奏", ["节拍", "四拍", "速度"]],
  ["拨弦", ["拨片", "换弦", "交替拨"]],
  ["按弦", ["和弦", "指法", "按弦"]],
  ["消音", ["杂音", "闷音", "净音"]],
  ["听辨", ["调音", "听辨", "音高", "录音"]],
  ["量取", ["量取", "刻度", "毫升", "量杯"]],
  ["调味", ["酸甜", "柠檬", "糖浆", "口感"]],
  ["控冰", ["融冰", "冰块", "冰量", "稀释"]],
  ["手法", ["摇壶", "摇匀", "搅拌", "过滤"]],
  ["基础知识", ["示范", "原理", "教程"]],
  ["工具使用", ["工具", "器材", "参数"]],
  ["动作熟练", ["重复", "动作", "手法"]],
  ["观察分析", ["发现", "观察", "对比"]],
  ["练习复盘", ["记录", "回顾", "复盘"]],
]);

const tips = new Map([
  ["手冲咖啡", "保持其他参数，试一次匀速注水"],
  ["街头摄影", "选一个街角，换三个角度取景"],
  ["居家健身", "用侧面录像检查一组徒手深蹲"],
  ["电吉他", "开节拍器慢速练一小节换弦"],
  ["调酒", "只改变糖浆量，重做一杯饮品"],
]);

const practiceVerb = /练|做|冲|拍|弹|录|调整|量取|拉伸|称|对比|记录|完成|摇|跑|搅拌/i;
const practiceDetail = /[0-9一二两三四五六七八九十]+\s*(?:克|毫升|组|次|分钟|秒|张|段|遍|杯|拍|g\b|ml\b|bpm\b)/i;
const negatedPractice = /没(?:有)?练|未练|没(?:有)?做|没(?:有)?完成|没有打卡|只想|下次再练/;

export function fallbackCheckin({ hobby, message, streakDays, skills, tags = [] }: CheckinRequest): CheckinResult {
  const searchable = [message, ...tags].join(" ").toLowerCase();
  const deltas = skills.map(({ name }) => ({ name, add: 0 }));
  const matched = skills.flatMap(({ name }, index) => {
    const terms = [name, ...(skillKeywords.get(name) ?? [])];
    return terms.some((term) => searchable.includes(term.toLowerCase())) ? [index] : [];
  });
  const all = skills.map((_, index) => index);
  const practice = message && !negatedPractice.test(message)
    && practiceVerb.test(message) && (matched.length > 0 || practiceDetail.test(message));

  function distribute(points: number, indices: number[]): number {
    let remaining = points;
    while (remaining > 0) {
      let progressed = false;
      for (const index of indices) {
        if (deltas[index].add >= 12 || skills[index].score + deltas[index].add >= 100) continue;
        deltas[index].add++;
        remaining--;
        progressed = true;
        if (!remaining) break;
      }
      if (!progressed) break;
    }
    return points - remaining;
  }

  const practiceAdd = practice ? distribute(6, matched.length ? matched : all) : 0;
  const streakOrder = [...matched, ...all.filter((index) => !matched.includes(index))];
  let streakAdd = 0;
  if (message) {
    const streakPoints = Math.min(5, streakDays);
    // Put streak points on the most relevant dimension first, up to its headroom.
    for (const index of streakOrder) {
      streakAdd += distribute(streakPoints - streakAdd, [index]);
      if (streakAdd >= streakPoints) break;
    }
  }

  const reasons = [];
  if (practiceAdd) reasons.push(`完成具体练习(+${practiceAdd})`);
  if (streakAdd) reasons.push(`连续打卡${streakDays}天(+${streakAdd})`);
  let reason = reasons.join(" · ");
  if (!reason) {
    if (!message) reason = "请填写1–200字的打卡内容";
    else if (!skills.length) reason = "缺少有效的技能维度";
    else if (skills.every(({ score }) => score === 100)) reason = "本次技能分已达上限";
    else reason = "本次未获得加分，可补充具体练习";
  }

  return {
    deltas,
    totalAdd: practiceAdd + streakAdd,
    reason,
    nextTip: tips.get(hobby) ?? "选一个基础动作，练一次并记录结果",
  };
}
