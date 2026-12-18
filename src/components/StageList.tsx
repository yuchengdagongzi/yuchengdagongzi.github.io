import type { HobbyPlan } from "../data/hobby-types.ts";

interface StageListProps {
  stages: HobbyPlan["stages"];
  doneTaskIds: string[];
  onToggleTask: (taskId: string) => void;
}

export function StageList({
  stages,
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
          return (
            <article key={stage.id} className="stage-block">
              <div className="stage-header">
                <div className="stage-title-wrap">
                  <span className="stage-step">阶段 {index + 1}</span>
                  <h3 className="stage-title">{stage.title}</h3>
                </div>
                <span className="stage-count">
                  {completedInStage}/{stage.tasks.length}
                </span>
              </div>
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
            </article>
          );
        })}
      </div>
    </section>
  );
}
