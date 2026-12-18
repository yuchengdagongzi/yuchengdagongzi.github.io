interface ProgressRingProps {
  percent: number;
  checkedItemsCount: number;
  totalItemsCount: number;
  doneTasksCount: number;
  totalTasksCount: number;
}

export function ProgressRing({
  percent,
  checkedItemsCount,
  totalItemsCount,
  doneTasksCount,
  totalTasksCount,
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <section className="glass-subcard progress-ring-card" aria-labelledby="progress-heading">
      <div className="subcard-header">
        <h2 id="progress-heading">总进度</h2>
        <span className="subcard-meta">
          装备 {checkedItemsCount}/{totalItemsCount} · 任务 {doneTasksCount}/{totalTasksCount}
        </span>
      </div>

      <div className="ring-wrapper">
        <svg
          className="ring-svg"
          viewBox="0 0 132 132"
          role="img"
          aria-label={`当前总进度 ${clamped}%`}
        >
          <defs>
            <linearGradient id="progressGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3de0ff" />
              <stop offset="100%" stopColor="#2563eb" />
            </linearGradient>
          </defs>
          <circle
            cx="66"
            cy="66"
            r={radius}
            className="ring-track"
          />
          <circle
            cx="66"
            cy="66"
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
    </section>
  );
}
