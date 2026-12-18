import { useId, useRef, useState } from "react";
import type { CheckinRecord } from "../lib/storage.ts";

interface CheckinPanelProps {
  hobby: string;
  message: string;
  onMessageChange: (message: string) => void;
  streakDays: number;
  checkedItemsCount: number;
  totalItemsCount: number;
  doneTasksCount: number;
  totalTasksCount: number;
  isSubmitting: boolean;
  errorMessage: string | null;
  lastCheckin: CheckinRecord | null;
  onSubmitCheckin: (message: string) => void;
  canRetry: boolean;
}

function codePointLength(value: string): number {
  return [...value].length;
}

export function CheckinPanel({
  hobby,
  message,
  onMessageChange,
  streakDays,
  checkedItemsCount,
  totalItemsCount,
  doneTasksCount,
  totalTasksCount,
  isSubmitting,
  errorMessage,
  lastCheckin,
  onSubmitCheckin,
  canRetry,
}: CheckinPanelProps) {
  const inputId = useId();
  const errorId = useId();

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
  const lastCheckinTime = lastCheckin ? new Date(lastCheckin.timestamp) : null;

  return (
    <div className="checkin-stack">
      <section id="today-checkin" tabIndex={-1} className="panel checkin-composer" aria-labelledby="checkin-heading">
        <div className="panel-header">
          <h2 id="checkin-heading">今日打卡</h2>
          <div className="streak-badge" aria-label={`连续打卡 ${streakDays} 天`}>
            连续 <strong>{streakDays}</strong> 天
          </div>
        </div>

        <form className="checkin-form" onSubmit={handleSubmit} noValidate>
          <div className="field-group">
            <div className="label-row">
              <label htmlFor={inputId}>{hobby}练习记录</label>
              <span
                className={`char-counter ${charCount > 200 ? "is-over" : ""}`}
                aria-live="off"
              >
                {charCount}/200
              </span>
            </div>
            <textarea
              ref={inputRef}
              id={inputId}
              name="checkinMessage"
              rows={3}
              value={message}
              onChange={(e) => {
                const next = e.target.value;
                onMessageChange(next);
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
              placeholder="例如：今天用三段注水冲了15g豆子，控水比昨天稳（1–200字）"
              aria-describedby={showValidation ? errorId : undefined}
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
              {isSubmitting ? "结算中…" : "打卡"}
            </button>
          </div>
        </form>

        {errorMessage && (
          <div className="error-banner" role="alert">
            <p>{errorMessage}</p>
            {canRetry && (
              <button
                type="button"
                className="secondary-btn"
                onClick={submitCurrent}
                disabled={isSubmitting}
              >
                重试
              </button>
            )}
          </div>
        )}
      </section>

      <section className="panel checkin-feedback-card" aria-label="打卡反馈" aria-live="polite">
        {lastCheckin ? (
          <>
            <div className="panel-header">
              <h2>评估反馈</h2>
              <span className="source-tag">
                {lastCheckin.source === "ai" ? "AI 评估" : "兜底计分"}
              </span>
            </div>

            <div className="feedback-score-hero">
              <strong className="feedback-score-big">+{lastCheckin.result.totalAdd} 分</strong>
              {lastCheckinTime && Number.isFinite(lastCheckinTime.getTime()) && (
                <time className="checkin-date" dateTime={lastCheckinTime.toISOString()}>
                  {lastCheckinTime.toLocaleDateString("zh-CN", { month: "long", day: "numeric" })}
                </time>
              )}
              <span className="feedback-message-quote">「{lastCheckin.message}」</span>
            </div>

            <p className="checkin-reason">{lastCheckin.result.reason}</p>

            <div className="next-tip-box">
              <span className="next-tip-label">下次建议</span>
              <p className="next-tip-text">{lastCheckin.result.nextTip}</p>
            </div>
          </>
        ) : (
          <div className="feedback-empty">
            <div className="panel-header">
              <h2>评估反馈</h2>
              <span className="source-tag">待打卡</span>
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
            <p className="feedback-placeholder">
              提交今日打卡后显示增量评分与下次建议
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
