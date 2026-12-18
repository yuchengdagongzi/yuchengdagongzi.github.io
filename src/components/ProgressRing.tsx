interface ProgressRingProps {
  percent: number;
  averageScore: number;
  checkedItemsCount: number;
  totalItemsCount: number;
  doneTasksCount: number;
  totalTasksCount: number;
}

export function ProgressRing({
  percent,
  averageScore,
  checkedItemsCount,
  totalItemsCount,
  doneTasksCount,
  totalTasksCount,
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="progress-hero">
      <div className="ring-wrapper">
        <svg
          className="ring-svg"
          viewBox="0 0 156 156"
          role="img"
          aria-label={`当前总进度 ${clamped}%`}
        >
          <defs>
            <linearGradient id="progressGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3de0ff" />
              <stop offset="100%" stopColor="#2563eb" />
            </linearGradient>
          </defs>
          <circle cx="78" cy="78" r={radius} className="ring-track" />
          <circle
            cx="78"
            cy="78"
            r={radius}
            className="ring-arc"
            stroke="url(#progressGlowGrad)"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="ring-center" aria-hidden="true">
          <span className="ring-label">总进度</span>
          <strong className="ring-value">{clamped}%</strong>
        </div>
      </div>

      <div className="hero-stats-row">
        <span className="hero-stat-pill">
          装备 <strong>{checkedItemsCount}/{totalItemsCount}</strong>
        </span>
        <span className="hero-stat-pill">
          练习 <strong>{doneTasksCount}/{totalTasksCount}</strong>
        </span>
        <span className="hero-stat-pill">
          均分 <strong>{averageScore}</strong>
        </span>
      </div>
    </div>
  );
}
