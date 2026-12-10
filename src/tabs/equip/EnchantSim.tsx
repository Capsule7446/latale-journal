import { useEffect, useId, useMemo, useState } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { CheckLabel } from "../../components";
import { ENCHANT_PARAMS, readInteger, readRulePicks, writeRulePicks } from "../../routes.ts";
import { runEngineInWorker } from "../../simulation/client.ts";
import { SimHistory } from "../../simulation/History";
import { sharedHistoryStore } from "../../simulation/history-store.ts";
import { MultiResult } from "../../simulation/MultiResult";
import { PriceInput, usePrefersReducedMotion } from "../../simulation/PriceInput";
import { bonusText, multiSummary, settingsSignature } from "../../simulation/record.ts";
import { useRestoredResult } from "../../simulation/result-cache.ts";
import { SettingsPanel } from "../../simulation/SettingsPanel";
import { SimRunBar } from "../../simulation/SimRunBar";
import { DEFAULT_ROUNDS, useMultiRun } from "../../simulation/use-multi-run.ts";
import { elyToRmb, priceTable, totalBonus, useSimSettings } from "../../simulation/settings";
import { theoreticalAverage } from "../../simulation/theory.ts";
import {
  SOCKET_TOTAL_BUDGET,
  buildSimConfig,
  expectedOperations,
  runSocket,
} from "../../simulation/socket";
import type { SocketFailure, SocketResult } from "../../simulation/socket";
import { formatCount, formatPercentRange, templateName } from "../shared/format";
import { MaterialRow, keyRef } from "../shared/RecipeBlock";
import { useAllRuleRows, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";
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
import { SubBack } from "./sub-pages";

/* ---- 镶嵌试算子页（评审第六、八、九节；J#59）：词条由主页的属性行带进来 ---- */

type Option = RuleRows["enchantOptions"];

const SCHEME_LABELS = ["方案一", "方案二", "方案三", "方案四"];
const STATUS_LABEL = { completed: "完成", destroyed: "装备损坏", limit: "达到操作上限" } as const;
const FAILURE_LABEL: Record<SocketFailure, string> = {
  destroy: "装备损坏，本次结束",
  stay: "失败不损失，留在原级重试",
};

const levelLabel = (level: number) => (level === 0 ? "Lv.0 · 未镶嵌" : `Lv.${level}`);
const number1 = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
const number2 = (value: number) => formatCount(Math.round(value * 100) / 100);

/** 空白＝没填；非负整数＝数值；其他无效。 */
function parseValue(text: string): { kind: "empty" } | { kind: "value"; value: number } | { kind: "invalid" } {
  const trimmed = text.trim().replaceAll(",", "");
  if (trimmed === "") return { kind: "empty" };
  return /^\d+$/.test(trimmed) && Number.isSafeInteger(Number(trimmed))
    ? { kind: "value", value: Number(trimmed) }
    : { kind: "invalid" };
}

/** 右上角「非洗练／洗练」：洗练的规则与含义资料没有证实，先置灰，只有「非洗练」可选。 */
function ModeToggle() {
  return (
    <ToggleButtonGroup
      className="sim-mode"
      aria-label="洗练"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={["plain"]}
      data-testid="sim-mode"
    >
      <ToggleButton id="plain" className="sim-mode-option">
        非洗练
      </ToggleButton>
      <ToggleButton id="wash" className="sim-mode-option" isDisabled>
        洗练
      </ToggleButton>
    </ToggleButtonGroup>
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
  const single = result.rounds === 1 && !result.stopped;
  const status = stats.status.completed ? "completed" : stats.status.destroyed ? "destroyed" : "limit";
  const materialKeys = Object.keys(stats.materials);
  const total = stats.value !== null && stats.valueComplete ? stats.value.max : null;
  const rmb = total === null ? null : elyToRmb(total, elyPerRmb);
  return (
    <div className="sim-result" data-testid="enchant-sim-result" data-rounds={result.rounds}>
      <p className="muted" data-testid="sim-seed">
        种子 {String(result.seed)}
      </p>
      {stats.hitLimit && single && (
        <p className="sim-warning" role="status">
          有 {stats.status.limit} 轮达到单轮 10,000,000 次操作的上限后停止，这些轮没有完成。
        </p>
      )}
      {single ? (
        <>
          <dl className="requirements sim-single">
            <div>
              <dt>结果</dt>
              <dd data-testid="sim-status">
                {STATUS_LABEL[status]}
                {status === "completed" && ` · 最终 ${levelLabel(result.finalLevel.max)}`}
                {status === "destroyed" && ` · 损坏时在 ${levelLabel(result.finalLevel.max)}`}
              </dd>
            </div>
            <div>
              <dt>最终数值</dt>
              <dd data-testid="sim-value">
                {result.finalValue ? formatCount(result.finalValue.max) : "—"}
              </dd>
            </div>
            <div>
              <dt>操作次数</dt>
              <dd data-testid="sim-attempts">{formatCount(stats.attempts.max)}</dd>
            </div>
            <div>
              <dt>成功／失败</dt>
              <dd data-testid="sim-split">
                {formatCount(stats.successes.max)} ／ {formatCount(stats.attempts.max - stats.successes.max)}
              </dd>
            </div>
            <div>
              <dt>Ely</dt>
              <dd data-testid="sim-ely">{formatCount(stats.ely.max)}</dd>
            </div>
          </dl>
          {materialKeys.length > 0 && (
            <ul className="material-rows" data-testid="sim-materials">
              {materialKeys.map((key) => (
                <MaterialRow key={key} item={keyRef(key)} count={stats.materials[key]!.max} />
              ))}
            </ul>
          )}
          <dl className="requirements sim-single">
            <div>
              <dt>折算总值</dt>
              <dd data-testid="sim-total">{total === null ? "—" : `${formatCount(Math.round(total))} Ely`}</dd>
            </div>
            <div>
              <dt>折合人民币</dt>
              <dd data-testid="sim-rmb">{rmb === null ? "—" : `¥${rmb.toFixed(2)}`}</dd>
            </div>
          </dl>
          {result.log && (
            <details className="sim-log" data-testid="sim-log">
              <summary>操作日志</summary>
              <ol>
                {result.log.map((line) => (
                  <li key={line.level} data-level={line.level}>
                    {levelLabel(line.fromLevel)} → {levelLabel(line.level)} · 操作 {formatCount(line.attempts)} 次 ·{" "}
                    {line.outcome === "success" ? "成功" : line.outcome === "destroyed" ? "装备损坏" : "达到上限"}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      ) : (
        <MultiResult
          stats={stats}
          nameOf={nameOf}
          elyPerRmb={elyPerRmb}
          limitNote={`有 ${stats.status.limit} 轮达到单轮 10,000,000 次操作的上限后停止，这些轮没有完成。`}
          statusLine={
            <>
              {result.stopped
                ? `已停止 · 已跑 ${formatCount(result.rounds)} / ${formatCount(result.requested ?? result.rounds)} 轮`
                : `共 ${formatCount(result.rounds)} 轮`}
              ：完成 {formatCount(stats.status.completed)}、装备损坏 {formatCount(stats.status.destroyed)}
              {stats.status.limit > 0 && `、达到上限 ${formatCount(stats.status.limit)}`}
              。{levelLabel(startLevel)} 起步
            </>
          }
          extraRows={[
            { key: "level", label: "最终等级", summary: result.finalLevel },
            ...(result.finalValue
              ? [{ key: "value", label: "最终数值（完成的轮）", summary: result.finalValue }]
              : []),
          ]}
        />
      )}
      {result.target && (
        <p data-testid="sim-target">
          达到目标数值 {formatCount(result.target.value)} 的轮数：
          {formatCount(result.target.reached)} ／ {formatCount(result.target.of)}
        </p>
      )}
    </div>
  );
}

/**
 * 镶嵌试算：只开拼图块 Lv1～10 的普通规则。`operations`：已按装备 `_OptionType` 与已证系列筛过的规则。
 * 词条（属性组）由主页的属性行经 `enchant-group` 带进来；没带就取第一个。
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
  const { manifest, params, update, item } = useTabEnv();
  const chains = useMemo(() => buildChains(operations, options, series), [operations, options, series]);
  const bonusRows = useAllRuleRows("successRateBonusSources", manifest);
  const { settings, store } = useSimSettings();
  const reducedMotion = usePrefersReducedMotion();
  const ids = useId();
  // 单价当场填、不保存：进入试算（或换道具）时从空白开始。
  useEffect(() => store.clearPrices(), [item.id, store]);

  // 词条组、起点、目标、各级规则、材料方案、取值方式、失败后果都在 URL 里：分享链接与返回都能还原。
  const groupPick = readInteger(params, ENCHANT_PARAMS.group);
  const startPick = readInteger(params, ENCHANT_PARAMS.start);
  const targetPick = readInteger(params, ENCHANT_PARAMS.target);
  const rulePick = readRulePicks(params);
  const schemeParam = readInteger(params, ENCHANT_PARAMS.scheme);
  const scheme = schemeParam !== null && schemeParam < SCHEME_LABELS.length ? schemeParam : 0;
  const rateParam = params.get(ENCHANT_PARAMS.rate);
  const rate: RateMode = RATE_MODES.find(({ mode }) => mode === rateParam)?.mode ?? "min";
  const failure: SocketFailure = params.get(ENCHANT_PARAMS.fail) === "stay" ? "stay" : "destroy";
  const startText = params.get(ENCHANT_PARAMS.startValue) ?? "";
  const targetText = params.get(ENCHANT_PARAMS.targetValue) ?? "";
  const [rounds, setRounds] = useState<number>(DEFAULT_ROUNDS);
  const multi = useMultiRun();
  const [outcome, setOutcome] = useRestoredResult<{
    sig: string;
    settingsSig: string;
    result: SocketResult;
    startLevel: number;
  }>(`${item.id}:enchant`);
  const [problem, setProblem] = useState<string | null>(null);

  const chain: SimChain | undefined = chains.find((entry) => entry.group === groupPick) ?? chains[0];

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
    if (key.startsWith("hidden:")) return "非公开道具";
    const row = names.status === "ready" ? names.value.get(Number(key)) : undefined;
    return row?.name ?? `道具 #${key}`;
  };

  const head = (
    <div className="sub-head">
      <SubBack />
      <h3>试算</h3>
      {chain && <span className="sub-title">{templateName(chain.option.nameTemplate) ?? "—"}</span>}
      <ModeToggle />
    </div>
  );

  const starts = chain ? startLevels(chain) : [];
  const start = chain ? (startPick !== null && starts.includes(startPick) ? startPick : starts[0]!) : 0;
  const targets = chain ? reachableTargets(chain, start, rulePick) : [];
  const target = targetPick !== null && targets.includes(targetPick) ? targetPick : targets[0];
  const startParsed = parseValue(startText);
  const targetParsed = parseValue(targetText);
  const path = chain ? walk(chain, start, rulePick).filter((rule) => target !== undefined && rule.level <= target) : [];
  const alternatives = hasAlternatives(path, series);

  const built =
    !chain || target === undefined
      ? ({ ok: false, reason: "—" } as const)
      : startParsed.kind === "invalid" || targetParsed.kind === "invalid"
        ? ({ ok: false, reason: "数值请填非负整数" } as const)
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

  const bonus = bonusRows.status === "ready" ? totalBonus(bonusRows.value, "enchant", settings.bonuses) : null;
  const bonusFraction = bonus?.fraction ?? 0;

  const sig = built.ok ? JSON.stringify(built.plan) : "";
  const settingsSig = settingsSignature(settings);
  const theory = built.ok ? theoreticalAverage(buildSimConfig(built.plan, bonusFraction)) : null;

  if (!chain)
    return (
      <section className="sub-page" data-testid="enchant-sim-page">
        {head}
        <p className="muted" data-testid="enchant-sim-unavailable">
          —
        </p>
      </section>
    );

  /** 预计操作次数是否在一次能跑的范围内；不在就给出原因。 */
  const check = (count: number): string | null => {
    if (!built.ok) return null;
    const expected = expectedOperations(built.plan, bonusFraction);
    if (!Number.isFinite(expected)) return "取定的成功率为 0，留在原级重试永远不会成功";
    if (expected * count > SOCKET_TOTAL_BUDGET)
      return `预计要约 ${formatCount(Math.round(expected * count))} 次操作，超过一次能跑的范围，请减少轮数`;
    return null;
  };
  const record = (mode: "single" | "multi", count: number, summary: string) => {
    if (!built.ok || target === undefined) return;
    sharedHistoryStore().add(String(item.id), {
      scene: "enchant",
      mode,
      rounds: count,
      target: levelLabel(target),
      bonus: bonusText(bonus?.percentagePoints ?? 0),
      plan:
        `属性组 ${chain.group} · 规则 ${built.rules.map((rule) => rule.operation.id).join("、")}` +
        (alternatives ? ` · ${SCHEME_LABELS[scheme]}` : ""),
      summary,
    });
  };
  const runOnce = () => {
    if (!built.ok) return;
    multi.reset();
    const message = check(1);
    setProblem(message);
    if (message) return;
    try {
      const result = runSocket({ plan: built.plan, bonus: bonusFraction, rounds: 1, prices: priceTable(settings) });
      setOutcome({ sig, settingsSig, result, startLevel: start });
      const { stats } = result;
      const status = stats.status.completed ? "completed" : stats.status.destroyed ? "destroyed" : "limit";
      record(
        "single",
        1,
        `${STATUS_LABEL[status]} · 最终 ${levelLabel(result.finalLevel.max)} · 操作 ${formatCount(stats.attempts.max)} 次` +
          (stats.value && stats.valueComplete
            ? ` · 折算总值 ${formatCount(Math.round(stats.value.max))} Ely`
            : " · 折算总值：有材料未定价"),
      );
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  const runMany = async () => {
    if (!built.ok) return;
    const message = check(rounds);
    setProblem(message);
    if (message) return;
    const { plan } = built;
    const count = rounds;
    const prices = priceTable(settings);
    const done = await multi.start((progress) =>
      runEngineInWorker({ config: buildSimConfig(plan, bonusFraction), rounds: count, prices, socket: plan }, progress),
    );
    if (!done?.socket) return;
    const result: SocketResult = {
      seed: done.seed,
      rounds: done.stats.rounds,
      requested: count,
      ...(done.stopped ? { stopped: true } : {}),
      stats: done.stats,
      ...done.socket,
    };
    setOutcome({ sig, settingsSig, result, startLevel: start });
    record(
      "multi",
      done.stats.rounds,
      `完成 ${formatCount(done.stats.status.completed)}／损坏 ${formatCount(done.stats.status.destroyed)} · ${multiSummary(done.stats)}`,
    );
  };

  // 本次路线用到的材料（所选方案）：每种合计数量，单价当场填。
  const materialTotals = new Map<string, number>();
  if (built.ok)
    for (const stage of built.plan.stages)
      for (const [key, count] of Object.entries(stage.materials)) materialTotals.set(key, (materialTotals.get(key) ?? 0) + count);

  // 起点等级的初始范围（仅作参考）：取任一以该等级为结果的规则的结果词条。
  const startRange = [...chain.byFrom.values()].flat().find((rule) => rule.level === start)?.option.initialRange;

  const running = multi.state.status === "running";
  const live = multi.state.status === "running" && !reducedMotion ? multi.state.partial : undefined;
  const shown = outcome?.sig === sig ? outcome : null;
  const theoryRmb = (() => {
    if (!theory) return null;
    let priced = theory.ely;
    for (const [key, quantity] of Object.entries(theory.materials)) {
      const price = settings.prices[key];
      if (price === undefined) return null;
      priced += quantity * price;
    }
    const rmb = elyToRmb(priced, settings.elyPerRmb);
    return rmb === null ? null : `¥${rmb.toFixed(2)}`;
  })();

  return (
    <section className="sub-page" data-testid="enchant-sim-page">
      {head}
      <form className="sim-form" aria-label="镶嵌试算" onSubmit={(event) => event.preventDefault()}>
        <div className="sim-field">
          <label htmlFor={`${ids}-start`}>初始等级</label>
          <select
            id={`${ids}-start`}
            value={start}
            onChange={(event) => update({ [ENCHANT_PARAMS.start]: event.target.value, [ENCHANT_PARAMS.target]: null })}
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
            <label htmlFor={`${ids}-start-value`}>初始数值</label>
            <input
              id={`${ids}-start-value`}
              inputMode="numeric"
              autoComplete="off"
              placeholder="—"
              value={startText}
              aria-invalid={startParsed.kind === "invalid"}
              onChange={(event) => update({ [ENCHANT_PARAMS.startValue]: event.target.value || null })}
            />
            {startRange && (
              <span className="muted">
                {startRange.min}～{startRange.max}
              </span>
            )}
          </div>
        )}
        <div className="sim-field">
          <label htmlFor={`${ids}-target`}>目标等级</label>
          <select
            id={`${ids}-target`}
            value={target ?? ""}
            disabled={targets.length === 0}
            onChange={(event) => update({ [ENCHANT_PARAMS.target]: event.target.value })}
          >
            {targets.map((level) => (
              <option key={level} value={level}>
                {levelLabel(level)}
              </option>
            ))}
          </select>
        </div>
        <div className="sim-field">
          <label htmlFor={`${ids}-target-value`}>目标数值</label>
          <input
            id={`${ids}-target-value`}
            inputMode="numeric"
            autoComplete="off"
            placeholder="—"
            value={targetText}
            aria-invalid={targetParsed.kind === "invalid"}
            onChange={(event) => update({ [ENCHANT_PARAMS.targetValue]: event.target.value || null })}
          />
        </div>

        {[...chain.byFrom].map(([from, rules]) =>
          rules.length > 1 && path.some((rule) => rule.fromLevel === from) ? (
            <div className="sim-field" key={from}>
              <label htmlFor={`${ids}-rule-${from}`}>{levelLabel(from)} 起的规则</label>
              <select
                id={`${ids}-rule-${from}`}
                value={rulePick[from] ?? rules[0]!.operation.id}
                onChange={(event) =>
                  update({
                    [ENCHANT_PARAMS.rules]: writeRulePicks({ ...rulePick, [from]: Number(event.target.value) }),
                  })
                }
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
            <legend>材料方案</legend>
            {SCHEME_LABELS.slice(0, 2).map((label, index) => (
              <label className="check-label" key={label}>
                <input
                  type="radio"
                  name={`${ids}-scheme`}
                  checked={scheme === index}
                  onChange={() => update({ [ENCHANT_PARAMS.scheme]: index ? String(index) : null })}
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
              onChange={(event) =>
                update({ [ENCHANT_PARAMS.rate]: event.target.value === "min" ? null : event.target.value })
              }
            >
              {RATE_MODES.map(({ mode, label }) => (
                <option key={mode} value={mode}>
                  {label}
                </option>
              ))}
            </select>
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
                onChange={() => update({ [ENCHANT_PARAMS.fail]: kind === "destroy" ? null : kind })}
              />
              <span>{FAILURE_LABEL[kind]}</span>
            </label>
          ))}
        </fieldset>

        {/* 用镶嵌石补到 100% 是试算策略；补石的数据没证实，置灰写「—」。 */}
        <div className="bonus-disabled" data-testid="stone-fill">
          <CheckLabel checked={false} disabled onChange={() => {}}>
            用镶嵌晶石补到 100% · —
          </CheckLabel>
        </div>

        {built.ok && (
          <table className="rule-table sim-route" aria-label="本次路线">
            <thead>
              <tr>
                <th scope="col">升到</th>
                <th scope="col">成功率</th>
                <th scope="col">Ely</th>
                <th scope="col">材料</th>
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
                      · {formatPercentRange(
                        built.rules[index]!.operation.probabilityRange.min,
                        built.rules[index]!.operation.probabilityRange.max,
                      )}
                    </small>
                  </td>
                  <td>{formatCount(stage.ely)}</td>
                  <td>
                    {Object.keys(stage.materials).length === 0 ? (
                      "—"
                    ) : (
                      <ul className="material-rows">
                        {Object.entries(stage.materials).map(([key, count]) => (
                          <MaterialRow key={key} item={keyRef(key)} count={count} />
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {built.ok && materialTotals.size > 0 && (
          <table className="rule-table sim-material-table" data-testid="sim-material-table">
            <thead>
              <tr>
                <th scope="col">材料</th>
                <th scope="col">单价</th>
              </tr>
            </thead>
            <tbody>
              {[...materialTotals].map(([key, total]) => (
                <tr key={key} data-material={key}>
                  <th scope="row">
                    <ul className="material-rows">
                      <MaterialRow item={keyRef(key)} count={total} />
                    </ul>
                  </th>
                  <td>{key.startsWith("hidden:") ? "—" : <PriceInput id={key} label={nameOf(key)} />}</td>
                </tr>
              ))}
              <tr data-testid="sim-rmb-row">
                <th scope="row">折合人民币</th>
                <td>{theoryRmb ?? "—"}</td>
              </tr>
            </tbody>
          </table>
        )}

        {built.ok && (
          <dl className="fact-list" data-testid="sim-theory">
            <div>
              <dt>理论平均</dt>
              <dd data-testid="sim-theory-attempts">{theory ? `${number2(theory.attempts)} 次` : "—"}</dd>
            </div>
          </dl>
        )}

        {bonus && bonus.percentagePoints > 0 && (
          <p className="muted" data-testid="sim-bonus">
            成功率加成 +{number1(bonus.percentagePoints)}%
          </p>
        )}
        <SimRunBar
          canRun={built.ok}
          blocked={built.ok ? undefined : built.reason}
          rounds={rounds}
          onRounds={setRounds}
          run={multi.state}
          onSingle={runOnce}
          onMulti={() => void runMany()}
          onCancel={multi.cancel}
          onStop={multi.stop}
          multiLabel="开始计算"
        />
      </form>

      <div aria-live="polite">
        {problem && (
          <p className="sim-warning" role="alert">
            {problem}
          </p>
        )}
        {shown && outcome && outcome.settingsSig !== settingsSig && (
          <p className="muted" role="status" data-testid="sim-stale">
            —
          </p>
        )}
        {live && (
          <div data-testid="sim-live">
            <MultiResult
              stats={live}
              nameOf={nameOf}
              elyPerRmb={settings.elyPerRmb}
              statusLine={
                <>
                  已跑 {formatCount(live.rounds)} / {formatCount(rounds)} 轮
                </>
              }
            />
          </div>
        )}
        {!running && shown && (
          <Result
            result={shown.result}
            nameOf={nameOf}
            elyPerRmb={settings.elyPerRmb}
            startLevel={shown.startLevel}
          />
        )}
      </div>
      <SettingsPanel scene="enchant" bonusSources={bonusRows.status === "ready" ? bonusRows.value : []} />
      <SimHistory itemId={String(item.id)} />
    </section>
  );
}
