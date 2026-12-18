import { useId, useRef, useState } from "react";
import type { CheckinRecord } from "../lib/storage.ts";

interface CheckinPanelProps {
  hobby: string;
  streakDays: number;
  checkedItemsCount: number;
  totalItemsCount: number;
  doneTasksCount: number;
  totalTasksCount: number;
  isSubmitting: boolean;
  errorMessage: string | null;
  lastCheckin: CheckinRecord | null;
  onSubmitCheckin: (message: string) => void;
  onRetryCheckin: () => void;
}

function codePointLength(value: string): number {
  return [...value].length;
}

export function CheckinPanel({
  hobby,
  streakDays,
  checkedItemsCount,
  totalItemsCount,
  doneTasksCount,
  totalTasksCount,
  isSubmitting,
  errorMessage,
  lastCheckin,
  onSubmitCheckin,
  onRetryCheckin,
}: CheckinPanelProps) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  const [message, setMessage] = useState("");
  const [touched, setTouched] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const normalized = message.replace(/[\r\n]+/g, " ").trim();
  const charCount = codePointLength(normalized);

  function validate(raw: string): string | null {
    const clean = raw.replace(/[\r\n]+/g, " ").trim();
    const len = codePointLength(clean);
    if (len === 0) return "请写一句今天的练习记录（1–200 字）。";
    if (len > 200) return `已超出 ${len - 200} 字，请精简到 200 字以内。`;
    if (/[\p{Cc}]/u.test(clean)) return "请勿包含特殊控制字符。";
    return null;
  }

  function submitCurrent() {
    if (isSubmitting) return;
    setTouched(true);
    const err = validate(message);
    if (err) {
      setValidationError(err);
      inputRef.current?.focus();
      return;
    }
    setValidationError(null);
    onSubmitCheckin(normalized);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    submitCurrent();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submitCurrent();
    }
  }

  const showValidation = touched && validationError !== null;

  return (
    <section className="panel checkin-panel" aria-labelledby="checkin-heading">
      <div className="panel-header">
        <div>
          <h2 id="checkin-heading">今日打卡</h2>
          <p className="panel-subtitle">记录一次具体练习，系统会按动作与连续天数计分</p>
        </div>
        <div className="streak-badge" aria-label={`连续打卡 ${streakDays} 天`}>
          连续 <strong>{streakDays}</strong> 天
        </div>
      </div>

      <div className="progress-summary-row">
        <span>
          装备已备 <strong>{checkedItemsCount}</strong>/{totalItemsCount}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          练习已完成 <strong>{doneTasksCount}</strong>/{totalTasksCount}
        </span>
      </div>

      <form className="checkin-form" onSubmit={handleSubmit} noValidate>
        <div className="field-group">
          <div className="label-row">
            <label htmlFor={inputId}>今天的 {hobby} 练习记录</label>
            <span
              className={`char-counter ${charCount > 200 ? "is-over" : ""}`}
              aria-live="off"
            >
              {charCount}/200
            </span>
          </div>
          <p id={hintId} className="field-hint">
            例如：今天用三段注水冲了15g豆子，控水比昨天稳（1–200 字）
          </p>
          <textarea
            ref={inputRef}
            id={inputId}
            name="checkinMessage"
            rows={3}
            value={message}
            onChange={(e) => {
              const next = e.target.value;
              setMessage(next);
              if (validationError) {
                setValidationError(validate(next));
              }
            }}
            onBlur={() => {
              if (message.length > 0) {
                setTouched(true);
                setValidationError(validate(message));
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder="写下你今天练了什么、手感或遇到的问题…"
            aria-describedby={showValidation ? `${hintId} ${errorId}` : hintId}
            aria-invalid={showValidation ? "true" : undefined}
            enterKeyHint="send"
            required
          />
          {showValidation && (
            <p id={errorId} className="field-error" role="alert">
              {validationError}
            </p>
          )}
        </div>

        <div className="checkin-actions">
          <button
            type="submit"
            className="primary-btn"
            disabled={isSubmitting}
          >
            {isSubmitting ? "正在结算打卡…" : "提交今日打卡"}
          </button>
        </div>
      </form>

      {errorMessage && (
        <div className="error-banner" role="alert">
          <p>{errorMessage}</p>
          <button
            type="button"
            className="secondary-btn"
            onClick={onRetryCheckin}
            disabled={isSubmitting}
          >
            重试
          </button>
        </div>
      )}

      {lastCheckin && (
        <div className="checkin-result" aria-live="polite">
          <div className="checkin-result-header">
            <span className="checkin-total">本次 +{lastCheckin.result.totalAdd} 分</span>
            <span className="source-tag">
              {lastCheckin.source === "ai" ? "AI 评估" : "兜底计分"}
            </span>
          </div>
          <p className="checkin-reason">{lastCheckin.result.reason}</p>
          <div className="next-tip-box">
            <span className="next-tip-label">下次建议</span>
            <p className="next-tip-text">{lastCheckin.result.nextTip}</p>
          </div>
        </div>
      )}
    </section>
  );
}
