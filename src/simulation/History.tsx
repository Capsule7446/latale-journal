import { HISTORY_LIMIT, SCENE_LABEL, useItemHistory } from "./history-store.ts";
import type { HistoryStore } from "./history-store.ts";

const timeText = (at: number) =>
  new Date(at).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

/** 本件道具的模拟历史（强化、镶嵌、觉醒三个标签看到同一份）。 */
export function SimHistory({ itemId, store }: { itemId: string; store?: HistoryStore }) {
  const { entries, store: active } = useItemHistory(itemId, store);
  return (
    <section className="sim-history" aria-label="模拟历史" data-testid="sim-history">
      <div className="section-heading">
        <h4>
          历史记录 <small className="muted" data-testid="sim-history-count">{entries.length} / {HISTORY_LIMIT}</small>
        </h4>
        <button
          type="button"
          className="button"
          disabled={entries.length === 0}
          onClick={() => active.clear(itemId)}
        >
          清空历史
        </button>
      </div>
      <p className="muted">只存在此浏览器，本件道具最多 {HISTORY_LIMIT} 条，超过时丢最旧的。{!active.persisted() && "（本机存储不可用，仅本次页面有效）"}</p>
      {entries.length === 0 ? (
        <p className="muted" data-testid="sim-history-empty">还没有记录。</p>
      ) : (
        <ol className="history-list">
          {entries.map((entry) => (
            <li key={entry.id} data-scene={entry.scene} data-mode={entry.mode}>
              <div>
                <time dateTime={new Date(entry.at).toISOString()}>{timeText(entry.at)}</time>
                <strong> {SCENE_LABEL[entry.scene]}</strong>
                <span className="sim-chip">{entry.mode === "single" ? "单次" : `多次 ${entry.rounds.toLocaleString("zh-CN")} 轮`}</span>
              </div>
              <div>
                目标 {entry.target} · {entry.bonus} · {entry.plan}
              </div>
              <div className="muted">{entry.summary}</div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
