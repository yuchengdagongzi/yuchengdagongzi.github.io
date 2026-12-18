import type { Skill } from "../data/hobby-types.ts";

interface SkillRadarProps {
  hobby: string;
  skills: Skill[];
  lastDeltas: Record<string, number>;
}

const CENTER_X = 160;
const CENTER_Y = 150;
const MAX_RADIUS = 92;
const RINGS = [25, 50, 75, 100];

function polarPoint(index: number, total: number, value: number): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  const r = (Math.max(0, Math.min(100, value)) / 100) * MAX_RADIUS;
  return [CENTER_X + r * Math.cos(angle), CENTER_Y + r * Math.sin(angle)];
}

export function SkillRadar({ hobby, skills, lastDeltas }: SkillRadarProps) {
  const count = skills.length || 5;
  const polygonPoints = skills
    .map((skill, idx) => polarPoint(idx, count, skill.score).map((n) => n.toFixed(1)).join(","))
    .join(" ");

  const averageScore =
    skills.length > 0
      ? Math.round(skills.reduce((sum, s) => sum + s.score, 0) / skills.length)
      : 0;

  return (
    <section className="panel radar-panel" aria-labelledby="radar-heading">
      <div className="panel-header">
        <div>
          <h2 id="radar-heading">技能雷达</h2>
          <p className="panel-subtitle">{hobby} · 五维熟练度（满分 100）</p>
        </div>
        <div className="metric-pill" aria-label={`综合均分 ${averageScore}`}>
          均分 <strong>{averageScore}</strong>
        </div>
      </div>

      <figure className="radar-figure">
        <svg
          className="radar-svg"
          viewBox="0 0 320 300"
          role="img"
          aria-label={`${hobby}五维技能雷达图：${skills
            .map((s) => `${s.name}${s.score}分`)
            .join("，")}`}
        >
          {RINGS.map((ring) => {
            const pts = Array.from({ length: count }, (_, idx) =>
              polarPoint(idx, count, ring).map((n) => n.toFixed(1)).join(","),
            ).join(" ");
            return (
              <polygon
                key={ring}
                points={pts}
                className={ring === 100 ? "radar-grid-outer" : "radar-grid-ring"}
              />
            );
          })}

          {skills.map((skill, idx) => {
            const [x2, y2] = polarPoint(idx, count, 100);
            const [lx, ly] = polarPoint(idx, count, 122);
            const anchor =
              Math.abs(lx - CENTER_X) < 12 ? "middle" : lx > CENTER_X ? "start" : "end";
            return (
              <g key={skill.name}>
                <line
                  x1={CENTER_X}
                  y1={CENTER_Y}
                  x2={x2.toFixed(1)}
                  y2={y2.toFixed(1)}
                  className="radar-axis"
                />
                <text
                  x={lx.toFixed(1)}
                  y={ly.toFixed(1)}
                  textAnchor={anchor}
                  dominantBaseline="central"
                  className="radar-axis-label"
                >
                  {skill.name}
                </text>
              </g>
            );
          })}

          {skills.length > 0 && (
            <polygon points={polygonPoints} className="radar-area" />
          )}

          {skills.map((skill, idx) => {
            const [px, py] = polarPoint(idx, count, skill.score);
            return (
              <circle
                key={skill.name}
                cx={px.toFixed(1)}
                cy={py.toFixed(1)}
                r="4.2"
                className="radar-point"
              />
            );
          })}
        </svg>

        <figcaption className="visually-hidden">
          {skills.map((s) => `${s.name} ${s.score} 分`).join("；")}
        </figcaption>
      </figure>

      <div className="skill-list" role="region" aria-label="技能分值明细">
        {skills.map((skill) => {
          const delta = lastDeltas[skill.name] ?? 0;
          return (
            <div key={skill.name} className="skill-row">
              <span className="skill-name">{skill.name}</span>
              <div className="skill-bar-track" aria-hidden="true">
                <div
                  className="skill-bar-fill"
                  style={{ width: `${Math.min(100, Math.max(0, skill.score))}%` }}
                />
              </div>
              <span className="skill-score-group">
                <strong className="skill-score">{skill.score}</strong>
                {delta > 0 && <span className="skill-delta">+{delta}</span>}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
