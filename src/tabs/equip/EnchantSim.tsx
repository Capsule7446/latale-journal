import { useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { CheckLabel } from "../../components";
import { SettingsPanel } from "../../simulation/SettingsPanel";
import {
  elyToRmb,
  isPriced,
  priceTable,
  totalBonus,
  useSimSettings,
} from "../../simulation/settings";
import {
  SOCKET_TOTAL_BUDGET,
  expectedOperations,
  runSocket,
} from "../../simulation/socket";
import type { SocketFailure, SocketResult } from "../../simulation/socket";
import type { Summary } from "../../simulation/stats";
import { formatCount, formatPercentRange, templateName } from "../shared/format";
import { Section, Unproven, useAllRuleRows, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";
import type { Operation, SeriesRow } from "./enchant-rules";
import {
  RATE_MODES,
  buildChains,
  buildPlan,
  hasAlternatives,
  hasRateRange,
  reachableTargets,
  startLevels,
  walk,
} from "./enchant-sim-plan";
import type { RateMode, SimChain } from "./enchant-sim-plan";

type Option = RuleRows["enchantOptions"];

const ROUND_CHOICES = [1, 100, 1_000, 10_000] as const;
const SCHEME_LABELS = ["方案一", "方案二", "方案三", "方案四"];
const STATUS_LABEL = { completed: "完成", destroyed: "装备损坏", limit: "达到操作上限" } as const;

const levelLabel = (level: number) => (level === 0 ? "Lv.0 · 未镶嵌" : `Lv.${level}`);
const number1 = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 1 });
const FAILURE_LABEL: Record<SocketFailure, ReactNode> = {
  destroy: (
    <>
      装备损坏，本次结束 <Unproven>未证，黑月做法</Unproven>
    </>
  ),
  stay: (
    <>
      失败不损失，留在原级重试 <Unproven>未证，按你选的算</Unproven>
    </>
  ),
};

/** 空白＝没填；非负整数＝数值；其他无效。 */
function parseValue(text: string): { kind: "empty" } | { kind: "value"; value: number } | { kind: "invalid" } {
  const trimmed = text.trim().replaceAll(",", "");
  if (trimmed === "") return { kind: "empty" };
  return /^\d+$/.test(trimmed) && Number.isSafeInteger(Number(trimmed))
    ? { kind: "value", value: Number(trimmed) }
    : { kind: "invalid" };
}

function SummaryTable({
  rows,
}: {
  rows: { label: ReactNode; summary: Summary; key: string }[];
}) {
  return (
    <table className="rule-table sim-result-table">
      <thead>
        <tr>
          <th scope="col">项目</th>
          <th scope="col">最少</th>
          <th scope="col">中位数</th>
          <th scope="col">90% 分位</th>
          <th scope="col">最多</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, summary, key }) => (
          <tr key={key} data-row={key}>
            <th scope="row">{label}</th>
            <td>{number1(summary.min)}</td>
            <td>{number1(summary.median)}</td>
            <td>{number1(summary.p90)}</td>
            <td>{number1(summary.max)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Result({
  result,
  nameOf,
  elyPerRmb,
  startLevel,
}: {
  result: SocketResult;
  nameOf: (key: string) => string;
  elyPerRmb: number | null;
  startLevel: number;
}) {
  const { stats } = result;
  const single = result.rounds === 1;
  const status = stats.status.completed
    ? "completed"
    : stats.status.destroyed
      ? "destroyed"
      : "limit";
  const materialKeys = Object.keys(stats.materials);
  const rmb = (ely: number) => {
    const value = elyToRmb(ely, elyPerRmb);
    return value === null ? null : `≈ ${number1(value)} 元`;
  };
  return (
    <div className="sim-result" data-testid="enchant-sim-result" data-rounds={result.rounds}>
      <p className="muted">
        〔按配置率模拟，不是服内概率〕种子 {String(result.seed)}（同一设置同一种子可复现）。
      </p>
      {stats.hitLimit && (
        <p className="sim-warning" role="status">
          有 {stats.status.limit} 轮达到单轮 10,000,000 次操作的上限后停止，这些轮没有完成。
        </p>
      )}
      {single ? (
        <dl className="requirements sim-single">
          <div>
            <dt>结果</dt>
            <dd data-testid="sim-status">
              {STATUS_LABEL[status]}
              {status === "completed" && ` · 最终 ${levelLabel(result.finalLevel.max)}`}
              {status === "destroyed" &&
                ` · 损坏时在 ${levelLabel(result.finalLevel.max)}（损坏前所在等级）`}
            </dd>
          </div>
          <div>
            <dt>最终数值</dt>
            <dd data-testid="sim-value">
              {result.finalValue
                ? formatCount(result.finalValue.max)
                : status === "completed"
                  ? "数值未知（没填初始数值）"
                  : "—"}
            </dd>
          </div>
          <div>
            <dt>操作次数</dt>
            <dd data-testid="sim-attempts">{formatCount(stats.attempts.max)}</dd>
          </div>
          <div>
            <dt>成功／失败</dt>
            <dd data-testid="sim-split">
              {formatCount(stats.successes.max)} ／{" "}
              {formatCount(stats.attempts.max - stats.successes.max)}
            </dd>
          </div>
          <div>
            <dt>Ely</dt>
            <dd data-testid="sim-ely">{formatCount(stats.ely.max)}</dd>
          </div>
          {materialKeys.map((key) => (
            <div key={key} data-material={key}>
              <dt>{nameOf(key)}</dt>
              <dd>{formatCount(stats.materials[key]!.max)}</dd>
            </div>
          ))}
          <div>
            <dt>折算总值</dt>
            <dd data-testid="sim-total">
              {stats.value === null
                ? "—"
                : stats.valueComplete
                  ? `${formatCount(Math.round(stats.value.max))} Ely${rmb(stats.value.max) ? ` ${rmb(stats.value.max)}` : ""}`
                  : "含未定价材料，总值不完整"}
            </dd>
          </div>
        </dl>
      ) : (
        <>
          <p data-testid="sim-status-counts">
            共 {formatCount(result.rounds)} 轮：完成 {formatCount(stats.status.completed)}、装备损坏{" "}
            {formatCount(stats.status.destroyed)}
            {stats.status.limit > 0 && `、达到上限 ${formatCount(stats.status.limit)}`}
            。{levelLabel(startLevel)} 起步。
          </p>
          <SummaryTable
            rows={[
              { key: "attempts", label: "操作次数", summary: stats.attempts },
              { key: "successes", label: "成功次数", summary: stats.successes },
              { key: "level", label: "最终等级", summary: result.finalLevel },
              ...(result.finalValue
                ? [{ key: "value", label: "最终数值（完成的轮）", summary: result.finalValue }]
                : []),
              { key: "ely", label: "Ely", summary: stats.ely },
              ...materialKeys.map((key) => ({
                key: `material-${key}`,
                label: nameOf(key),
                summary: stats.materials[key]!,
              })),
              ...(stats.value && stats.valueComplete
                ? [{ key: "total", label: "折算总值（Ely）", summary: stats.value }]
                : []),
            ]}
          />
          {stats.value && !stats.valueComplete && (
            <p className="muted" data-testid="sim-unpriced">
              折算总值未给：这些材料没填单价（不按 0 计）：
              {stats.unpriced.map(nameOf).join("、")}
            </p>
          )}
        </>
      )}
      {result.target && (
        <p data-testid="sim-target">
          达到目标数值 {formatCount(result.target.value)} 的轮数：
          {formatCount(result.target.reached)} ／ {formatCount(result.target.of)}（只数完成且数值可算的轮）。
        </p>
      )}
      {result.finalValue === null && result.stats.status.completed > 0 && (
        <p className="muted">没有填初始数值，数值保持未知，不算目标数值。</p>
      )}
    </div>
  );
}

/**
 * 镶嵌模拟：只开拼图块 Lv1～10 的普通规则。超级、降级、洗练、其他系列只列规则，不在这里模拟。
 * `operations`：已按装备 `_OptionType` 与已证系列筛过的规则。
 */
export function EnchantSim({
  operations,
  options,
  series,
}: {
  operations: readonly Operation[];
  options: ReadonlyMap<number, Option>;
  series: ReadonlyMap<number, SeriesRow>;
}) {
  const { manifest } = useTabEnv();
  const chains = useMemo(() => buildChains(operations, options, series), [operations, options, series]);
  const bonusRows = useAllRuleRows("successRateBonusSources", manifest);
  const { settings } = useSimSettings();
  const ids = useId();

  const [groupPick, setGroupPick] = useState<number | null>(null);
  const [startPick, setStartPick] = useState<number | null>(null);
  const [targetPick, setTargetPick] = useState<number | null>(null);
  const [rulePick, setRulePick] = useState<Record<number, number>>({});
  const [scheme, setScheme] = useState(0);
  const [rate, setRate] = useState<RateMode>("min");
  const [failure, setFailure] = useState<SocketFailure>("destroy");
  const [startText, setStartText] = useState("");
  const [targetText, setTargetText] = useState("");
  const [rounds, setRounds] = useState<number>(1);
  const [outcome, setOutcome] = useState<
    { kind: "result"; result: SocketResult; startLevel: number } | { kind: "error"; message: string } | null
  >(null);

  const chain: SimChain | undefined =
    chains.find((entry) => entry.group === groupPick) ?? chains[0];

  // 材料名称：当前属性组所有规则用到的公开道具。
  const itemIds = useMemo(() => {
    const found = new Set<number>();
    for (const list of chain?.byFrom.values() ?? [])
      for (const rule of list)
        for (const material of rule.operation.materials)
          if (material.item.id !== null) found.add(material.item.id);
    return [...found].sort((a, b) => a - b);
  }, [chain]);
  const names = useRuleRowsByIds("publicItems", itemIds, manifest);
  const nameOf = (key: string) => {
    if (key.startsWith("hidden:")) return `非公开道具（槽 ${key.slice(7)}）`;
    const row = names.status === "ready" ? names.value.get(Number(key)) : undefined;
    return row?.name ?? `道具 #${key}`;
  };

  if (!chain)
    return (
      <Section title="模拟" note="只模拟拼图块 Lv1～10 的普通规则。">
        <p className="muted" data-testid="enchant-sim-unavailable">
          本件没有可模拟的规则（没有已证系列里的普通添加／累加规则，或结果词条、概率区间不可用）；这不表示不能镶嵌。
        </p>
      </Section>
    );

  const starts = startLevels(chain);
  const start = startPick !== null && starts.includes(startPick) ? startPick : starts[0]!;
  const targets = reachableTargets(chain, start, rulePick);
  const target = targetPick !== null && targets.includes(targetPick) ? targetPick : targets[0];
  const startParsed = parseValue(startText);
  const targetParsed = parseValue(targetText);
  const path = walk(chain, start, rulePick).filter((rule) => target !== undefined && rule.level <= target);
  const alternatives = hasAlternatives(path, series);

  const built =
    target === undefined
      ? ({ ok: false, reason: "这个起点之后没有可模拟的规则。" } as const)
      : startParsed.kind === "invalid" || targetParsed.kind === "invalid"
        ? ({ ok: false, reason: "数值请填非负整数。" } as const)
        : buildPlan(chain, series, {
            start,
            target,
            pick: rulePick,
            scheme,
            rate,
            failure,
            startValue: startParsed.kind === "value" ? startParsed.value : null,
            targetValue: targetParsed.kind === "value" ? targetParsed.value : null,
          });

  const bonus =
    bonusRows.status === "ready" ? totalBonus(bonusRows.value, "enchant", settings.bonuses) : null;
  const bonusFraction = bonus?.fraction ?? 0;

  const run = () => {
    if (!built.ok) return;
    const expected = expectedOperations(built.plan, bonusFraction);
    if (!Number.isFinite(expected)) {
      setOutcome({ kind: "error", message: "取定的成功率为 0，留在原级重试永远不会成功。请换取值方式或选择装备损坏。" });
      return;
    }
    if (expected * rounds > SOCKET_TOTAL_BUDGET) {
      setOutcome({
        kind: "error",
        message: `预计要约 ${formatCount(Math.round(expected * rounds))} 次操作，超过一次能跑的范围，请减少轮数。`,
      });
      return;
    }
    try {
      setOutcome({
        kind: "result",
        startLevel: start,
        result: runSocket({
          plan: built.plan,
          bonus: bonusFraction,
          rounds,
          prices: priceTable(settings),
        }),
      });
    } catch (error) {
      setOutcome({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };

  const materialCandidates = useMemo(
    () => itemIds.map((id) => ({ id: String(id), name: nameOf(String(id)) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemIds, names],
  );
  // 起点等级的初始范围（仅作提示）：取任一以该等级为结果的规则的结果词条。
  const startRange = [...chain.byFrom.values()]
    .flat()
    .find((rule) => rule.level === start)?.option.initialRange;

  return (
    <Section
      title="模拟"
      note={
        <>
          只开拼图块 Lv1～10 的普通规则；其余系列、超级、降级、洗练只列规则。成功率是资料里的配置值，
          结果不是服内概率。
        </>
      }
    >
      <form
        className="sim-form"
        aria-label="镶嵌模拟"
        onSubmit={(event) => {
          event.preventDefault();
          run();
        }}
      >
        <div className="sim-field">
          <label htmlFor={`${ids}-group`}>词条</label>
          <select
            id={`${ids}-group`}
            value={chain.group}
            onChange={(event) => {
              setGroupPick(Number(event.target.value));
              setStartPick(null);
              setTargetPick(null);
              setRulePick({});
              setOutcome(null);
            }}
          >
            {chains.map((entry) => (
              <option key={entry.group} value={entry.group}>
                {templateName(entry.option.nameTemplate) ?? "名称未收录"} · 属性组 {entry.group}
              </option>
            ))}
          </select>
        </div>
        <div className="sim-field">
          <label htmlFor={`${ids}-start`}>初始等级</label>
          <select
            id={`${ids}-start`}
            value={start}
            onChange={(event) => {
              setStartPick(Number(event.target.value));
              setTargetPick(null);
              setOutcome(null);
            }}
          >
            {starts.map((level) => (
              <option key={level} value={level}>
                {levelLabel(level)}
              </option>
            ))}
          </select>
        </div>
        {start > 0 && (
          <div className="sim-field">
            <label htmlFor={`${ids}-start-value`}>初始数值（可不填）</label>
            <input
              id={`${ids}-start-value`}
              inputMode="numeric"
              autoComplete="off"
              placeholder="未填写"
              value={startText}
              aria-invalid={startParsed.kind === "invalid"}
              onChange={(event) => setStartText(event.target.value)}
            />
            <span className="muted">
              {startRange
                ? `该级初始范围 ${startRange.min}～${startRange.max}（仅作参考）。`
                : ""}
              不填则数值未知，不当 0 算。
            </span>
          </div>
        )}
        <div className="sim-field">
          <label htmlFor={`${ids}-target`}>目标等级</label>
          <select
            id={`${ids}-target`}
            value={target ?? ""}
            disabled={targets.length === 0}
            onChange={(event) => {
              setTargetPick(Number(event.target.value));
              setOutcome(null);
            }}
          >
            {targets.map((level) => (
              <option key={level} value={level}>
                {levelLabel(level)}
              </option>
            ))}
          </select>
        </div>
        <div className="sim-field">
          <label htmlFor={`${ids}-target-value`}>目标数值（可不填）</label>
          <input
            id={`${ids}-target-value`}
            inputMode="numeric"
            autoComplete="off"
            placeholder="未填写"
            value={targetText}
            aria-invalid={targetParsed.kind === "invalid"}
            onChange={(event) => setTargetText(event.target.value)}
          />
          <span className="muted">只统计完成的轮里数值达标的轮数；不会自动洗练。</span>
        </div>
        <div className="bonus-disabled">
          <CheckLabel checked={false} disabled onChange={() => {}}>
            洗练到目标数值 · 资料未接入（降级与洗练的游戏内含义未证）
          </CheckLabel>
        </div>

        {[...chain.byFrom].map(([from, rules]) =>
          rules.length > 1 && path.some((rule) => rule.fromLevel === from) ? (
            <div className="sim-field" key={from}>
              <label htmlFor={`${ids}-rule-${from}`}>
                {levelLabel(from)} 起有 {rules.length} 条规则
              </label>
              <select
                id={`${ids}-rule-${from}`}
                value={rulePick[from] ?? rules[0]!.operation.id}
                onChange={(event) => {
                  setRulePick({ ...rulePick, [from]: Number(event.target.value) });
                  setOutcome(null);
                }}
              >
                {rules.map((rule) => (
                  <option key={rule.operation.id} value={rule.operation.id}>
                    规则 {rule.operation.id}
                  </option>
                ))}
              </select>
            </div>
          ) : null,
        )}

        {alternatives && (
          <fieldset className="sim-fieldset" data-testid="scheme-choice">
            <legend>材料方案（二选一，只扣所选方案）</legend>
            {SCHEME_LABELS.slice(0, 2).map((label, index) => (
              <label className="check-label" key={label}>
                <input
                  type="radio"
                  name={`${ids}-scheme`}
                  checked={scheme === index}
                  onChange={() => {
                    setScheme(index);
                    setOutcome(null);
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        )}

        {hasRateRange(path) && (
          <div className="sim-field">
            <label htmlFor={`${ids}-rate`}>成功率取值</label>
            <select
              id={`${ids}-rate`}
              value={rate}
              onChange={(event) => {
                setRate(event.target.value as RateMode);
                setOutcome(null);
              }}
            >
              {RATE_MODES.map(({ mode, label }) => (
                <option key={mode} value={mode}>
                  {label}
                </option>
              ))}
            </select>
            <span className="muted">资料给的是区间，按你选的取值算。</span>
          </div>
        )}

        <fieldset className="sim-fieldset">
          <legend>失败后果</legend>
          {(["destroy", "stay"] as const).map((kind) => (
            <label className="check-label" key={kind}>
              <input
                type="radio"
                name={`${ids}-failure`}
                checked={failure === kind}
                onChange={() => {
                  setFailure(kind);
                  setOutcome(null);
                }}
              />
              <span>{FAILURE_LABEL[kind]}</span>
            </label>
          ))}
        </fieldset>

        <div className="sim-field">
          <label htmlFor={`${ids}-rounds`}>模拟轮数</label>
          <select
            id={`${ids}-rounds`}
            value={rounds}
            onChange={(event) => {
              setRounds(Number(event.target.value));
              setOutcome(null);
            }}
          >
            {ROUND_CHOICES.map((count) => (
              <option key={count} value={count}>
                {formatCount(count)}
              </option>
            ))}
          </select>
        </div>

        {built.ok && (
          <table className="rule-table sim-route" aria-label="本次路线">
            <thead>
              <tr>
                <th scope="col">升到</th>
                <th scope="col">取用成功率（加成前）</th>
                <th scope="col">Ely</th>
                <th scope="col">扣的材料</th>
              </tr>
            </thead>
            <tbody>
              {built.plan.stages.map((stage, index) => (
                <tr key={stage.level} data-stage={stage.level}>
                  <th scope="row">{levelLabel(stage.level)}</th>
                  <td>
                    {formatPercentRange(stage.chance * 100, stage.chance * 100)}
                    <small className="muted">
                      {" "}
                      · 区间{" "}
                      {formatPercentRange(
                        built.rules[index]!.operation.probabilityRange.min,
                        built.rules[index]!.operation.probabilityRange.max,
                      )}
                    </small>
                  </td>
                  <td>{formatCount(stage.ely)}</td>
                  <td>
                    {Object.entries(stage.materials).length === 0
                      ? "—"
                      : Object.entries(stage.materials)
                          .map(([key, count]) => `${nameOf(key)} × ${count}`)
                          .join("、")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {bonus && bonus.percentagePoints > 0 && (
          <p className="muted" data-testid="sim-bonus">
            已计入成功率加成 +{number1(bonus.percentagePoints)}%（来自下方设置；加成后超过 100% 按 100% 算）。
          </p>
        )}
        <div className="sim-actions">
          <button type="submit" className="button" disabled={!built.ok}>
            开始模拟
          </button>
          {!built.ok && <span className="muted">{built.reason}</span>}
        </div>
      </form>

      <div aria-live="polite">
        {outcome?.kind === "error" && (
          <p className="sim-warning" role="alert">
            {outcome.message}
          </p>
        )}
        {outcome?.kind === "result" && (
          <Result
            result={outcome.result}
            nameOf={nameOf}
            elyPerRmb={settings.elyPerRmb}
            startLevel={outcome.startLevel}
          />
        )}
      </div>

      <details className="sim-settings-details">
        <summary>模拟设置：成功率加成、材料单价、人民币兑 Ely</summary>
        <SettingsPanel
          scene="enchant"
          bonusSources={bonusRows.status === "ready" ? bonusRows.value : []}
          materials={materialCandidates}
        />
      </details>
      {materialCandidates.some((candidate) => !isPriced(settings, candidate.id)) && (
        <p className="muted">没填单价的材料显示“未定价”，折算总值不会把它当 0。</p>
      )}
    </Section>
  );
}
