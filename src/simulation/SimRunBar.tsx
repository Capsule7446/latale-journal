import { useId } from "react";
import { MULTI_ROUNDS } from "./use-multi-run.ts";
import type { RunState } from "./use-multi-run.ts";

const count = (value: number) => value.toLocaleString("zh-CN");

/**
 * 强化、镶嵌、觉醒共用的运行条：「模拟一次」、轮数 + 「模拟多次」、进度、停止。
 * 多次在后台计算。传了 `onStop`：计算中按钮写「停止」，停止后保留已跑的轮次（2026-12-10）；
 * 没传则仍是「取消」，取消后不出半截结果。
 */
export function SimRunBar({
  canRun,
  blocked,
  rounds,
  onRounds,
  run,
  onSingle,
  onMulti,
  onCancel,
  onStop,
  multiLabel = "模拟多次",
  note,
}: {
  canRun: boolean;
  /** 不能运行的原因，显示在按钮旁。 */
  blocked?: string;
  rounds: number;
  onRounds: (rounds: number) => void;
  run: RunState;
  onSingle: () => void;
  onMulti: () => void;
  onCancel: () => void;
  onStop?: () => void;
  multiLabel?: string;
  note?: string;
}) {
  const id = useId();
  const running = run.status === "running";
  const percent = running && run.total > 0 ? Math.floor((run.done / run.total) * 100) : 0;
  return (
    <div className="sim-run-bar" data-testid="sim-run-bar">
      <div className="sim-actions">
        <button type="button" className="button" disabled={!canRun || running} onClick={onSingle}>
          模拟一次
        </button>
        <span className="sim-multi">
          <label htmlFor={`${id}-rounds`}>轮数</label>
          <select
            id={`${id}-rounds`}
            value={rounds}
            disabled={running}
            onChange={(event) => onRounds(Number(event.target.value))}
          >
            {MULTI_ROUNDS.map((choice) => (
              <option key={choice} value={choice}>
                {count(choice)}
              </option>
            ))}
          </select>
          {onStop && running ? (
            <button type="button" className="button sim-stop" onClick={onStop}>
              停止
            </button>
          ) : (
            <button type="button" className="button" disabled={!canRun || running} onClick={onMulti}>
              {multiLabel}
            </button>
          )}
        </span>
        {!canRun && blocked && <span className="muted">{blocked}</span>}
      </div>
      {note && <p className="muted">{note}</p>}
      <div aria-live="polite" className="sim-run-state">
        {running && (
          <div className="sim-progress" data-testid="sim-progress">
            <progress
              aria-label="模拟进度"
              value={run.done}
              max={Math.max(1, run.total)}
            />
            <span data-testid="sim-progress-text">
              已完成 {count(run.done)} / {count(run.total)} 轮（{percent}%）
            </span>
            {!onStop && (
              <button type="button" className="button" onClick={onCancel}>
                取消
              </button>
            )}
          </div>
        )}
        {run.status === "cancelled" && (
          <p className="muted" role="status" data-testid="sim-cancelled">
            已取消，没有结果。
          </p>
        )}
        {run.status === "error" && (
          <p className="sim-warning" role="alert">
            {run.message}
          </p>
        )}
      </div>
    </div>
  );
}
