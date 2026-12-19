import type { HobbyPlan, StageNumber } from "../data/hobby-types.ts";

interface StageListProps {
  stages: HobbyPlan["stages"];
  currentStage: StageNumber;
  doneTaskIds: string[];
  onToggleTask: (taskId: string) => void;
}

export function StageList({
  stages,
  currentStage,
  doneTaskIds,
  onToggleTask,
}: StageListProps) {
  const doneSet = new Set(doneTaskIds);

  return (
    <section className="glass-subcard stages-card" aria-labelledby="stages-heading">
      <div className="panel-header">
        <h2 id="stages-heading">三阶段练习路径</h2>
      </div>

      <div className="stages-stack">
        {stages.map((stage, index) => {
          const completedInStage = stage.tasks.filter((t) => doneSet.has(t.id)).length;
          const locked = index + 1 > currentStage;
          const complete = !locked && completedInStage === stage.tasks.length;
          const heading = (
            <div className="stage-header">
                <div className="stage-title-wrap">
                  <span className="stage-step">阶段 {index + 1}</span>
                  <h3 className="stage-title">{stage.title}</h3>
                </div>
                <span className="stage-count">
                  {locked ? "待解锁" : complete ? "✓ 已完成" : `当前 · ${completedInStage}/${stage.tasks.length}`}
                </span>
            </div>
          );
          if (locked) return <article key={stage.id} className="stage-block is-locked">
            {heading}<p className="stage-goal">完成上一阶段后解锁</p>
          </article>;
          const tasks = (
            <>
              <p className="stage-goal">{stage.goal}</p>
              <div className="task-list">
                {stage.tasks.map((task) => {
                  const isDone = doneSet.has(task.id);
                  return (
                    <label
                      key={task.id}
                      className={`task-row ${isDone ? "is-checked" : ""}`}
                    >
                      <input
                        type="checkbox"
                        className="native-check"
                        checked={isDone}
                        onChange={() => onToggleTask(task.id)}
                      />
                      <span className="task-text">{task.text}</span>
                    </label>
                  );
                })}
              </div>
            </>
          );
          return complete
            ? <details key={stage.id} className="stage-block is-complete"><summary>{heading}</summary>{tasks}</details>
            : <article key={stage.id} className="stage-block is-current" aria-current="step">{heading}{tasks}</article>;
        })}
      </div>
    </section>
  );
}
