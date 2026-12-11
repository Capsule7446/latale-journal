import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import {
  AWAKENING_ATTEMPT_LIMIT,
  FAILURE_TEXT,
  compileAwakening,
  singleAttemptProbability,
  targetAttributes,
  targetsReachable,
  type AwakeningModel,
  type AwakeningTarget,
  type PoolCandidate,
  type TargetAttribute,
} from "../../simulation/awakening.ts";
import { AWAKEN_PARAMS, readInteger } from "../../routes.ts";
import { runAwakeningInWorker } from "../../simulation/client.ts";
import { PriceInput, usePrefersReducedMotion } from "../../simulation/PriceInput.tsx";
import { useRestoredResult } from "../../simulation/result-cache.ts";
import { kpiNumber, percentText, tableNumber } from "../../simulation/sim-format.ts";
import {
  DEFAULT_SIM_ROUNDS,
  HistogramCard,
  KpiRow,
  MaterialHead,
  ResultCaption,
  ResultHeading,
  ResultTable,
  RoundsCard,
  SimCard,
  SimHead,
  SimProgress,
  SimSelect,
} from "../../simulation/SimParts.tsx";
import type { TableRow } from "../../simulation/SimParts.tsx";
import { elyToRmb, useSimSettings } from "../../simulation/settings.ts";
import { histogram, summarize } from "../../simulation/stats.ts";
import type { Summary } from "../../simulation/stats.ts";
import { useMultiRun } from "../../simulation/use-multi-run.ts";
import type { AwakeningPartial } from "../../simulation/worker.ts";
import { formatCount } from "../shared/format";
import { Gate, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";

type Stage = RuleRows["equipmentAwakeningStages"];
type Pool = RuleRows["equipmentAwakeningPools"];
type Candidate = Pool["candidates"][number];

type Prepared =
  | { ok: true; model: AwakeningModel; pool: Pool }
  | { ok: false; reason: string };

function prepare(stage: Stage, pool: Pool | undefined): Prepared {
  if (!pool) return { ok: false, reason: "—" };
  const candidates: PoolCandidate[] = pool.candidates.map((c) => ({
    id: c.id,
    weight: c.weight,
    type: c.type,
    attributeId: c.attributeId,
    range: c.range,
  }));
  const compiled = compileAwakening(candidates, stage.countThresholdPercents);
  return compiled.ok
    ? { ok: true, model: compiled.model, pool }
    : { ok: false, reason: FAILURE_TEXT[compiled.reason] };
}

/** 指定词条一行：属性键与「最低数值」输入（空＝不限，按该词条可抽的下限算）。 */
interface TargetRow {
  attribute: string;
  text: string;
}

/** URL：`属性=数值;属性=数值`；没有 `awaken-targets` 时认旧的单条链接（`awaken-attr`／`awaken-value`）。 */
function readRows(params: URLSearchParams, known: ReadonlySet<string>): TargetRow[] {
  const rows: TargetRow[] = [];
  const text = params.get(AWAKEN_PARAMS.targets);
  const parts =
    text !== null
      ? text.split(";")
      : params.get(AWAKEN_PARAMS.attribute) !== null
        ? [`${params.get(AWAKEN_PARAMS.attribute)}=${params.get(AWAKEN_PARAMS.value) ?? ""}`]
        : [];
  for (const part of parts) {
    const at = part.indexOf("=");
    const attribute = at < 0 ? part : part.slice(0, at);
    if (known.has(attribute) && !rows.some((row) => row.attribute === attribute))
      rows.push({ attribute, text: at < 0 ? "" : part.slice(at + 1) });
  }
  return rows;
}
const writeRows = (rows: readonly TargetRow[]) => rows.map((row) => `${row.attribute}=${row.text}`).join(";");

const parseInteger = (text: string): number | null => {
  const trimmed = text.trim();
  return /^\d{1,9}$/.test(trimmed) ? Number(trimmed) : null;
};

const scale = (summary: Summary, factor: number): Summary => ({
  min: summary.min * factor,
  median: summary.median * factor,
  p90: summary.p90 * factor,
  max: summary.max * factor,
  mean: summary.mean * factor,
});

/**
 * 觉醒词条 · 洗练试算（原型 Z9CeQ7／P3BFK；design-fixes#114）：阶段由觉醒标签里的「洗练试算」带进来（`awaken-stage`）。
 * ① 指定词条（可添加多条，一次洗练里要同时出现）② 计算次数 ③ 结果。按配置推算的模型，不是服内概率。
 */
export function AwakeningSimulation({
  stages,
  nameOf,
}: {
  /** 已按 step 排序的阶段行。 */
  stages: readonly Stage[];
  nameOf: (candidate: Candidate) => string;
}) {
  const { manifest, params } = useTabEnv();
  const poolIds = useMemo(() => [...new Set(stages.map((s) => s.poolId))], [stages]);
  const pools = useRuleRowsByIds("equipmentAwakeningPools", poolIds, manifest);
  const stage = stages.find((s) => s.id === readInteger(params, AWAKEN_PARAMS.stage)) ?? stages[0];
  return (
    <section className="sx-page" data-testid="awakening-sim-page" data-awakening-sim>
      <SimHead title="觉醒词条 · 洗练试算" />
      <Gate result={pools} what="觉醒候选池">
        {(rows) => <Simulator stage={stage} pools={rows} nameOf={nameOf} />}
      </Gate>
    </section>
  );
}

function Simulator({
  stage,
  pools,
  nameOf,
}: {
  stage: Stage | undefined;
  pools: Map<number, Pool>;
  nameOf: (candidate: Candidate) => string;
}) {
  const prepared = useMemo(() => (stage ? prepare(stage, pools.get(stage.poolId)) : null), [stage, pools]);
  if (!stage || !prepared) return <p className="sx-foot">—</p>;
  return prepared.ok ? (
    <Form key={stage.id} stage={stage} model={prepared.model} pool={prepared.pool} nameOf={nameOf} />
  ) : (
    <p className="sx-foot" role="status" data-cannot-simulate>
      {prepared.reason}
    </p>
  );
}

interface Outcome {
  /** 阶段与全部指定词条；变了，结果就不属于当前选择。 */
  sig: string;
  stage: Stage;
  names: string;
  /** 每轮洗练次数；存成普通数组（结果会进 sessionStorage，类型化数组存不回来）。 */
  attempts: number[];
  limited: number;
  requested: number;
  stopped: boolean;
}

function Form({
  stage,
  model,
  pool,
  nameOf,
}: {
  stage: Stage;
  model: AwakeningModel;
  pool: Pool;
  nameOf: (candidate: Candidate) => string;
}) {
  const attributes = useMemo(() => targetAttributes(model), [model]);
  const candidateById = useMemo(() => new Map(pool.candidates.map((c) => [c.id, c])), [pool]);
  const named = useMemo(
    () => attributes.map((t) => ({ ...t, name: nameOf(candidateById.get(t.first.id)!) })),
    [attributes, candidateById, nameOf],
  );
  const byAttribute = useMemo(() => new Map(named.map((t) => [t.attribute, t])), [named]);
  const { params, update, item } = useTabEnv();
  const { settings } = useSimSettings();
  const reducedMotion = usePrefersReducedMotion();
  const [result, setResult] = useRestoredResult<Outcome>(`${item.id}:awakening`);
  const [rounds, setRounds] = useState<number>(DEFAULT_SIM_ROUNDS);
  const multi = useMultiRun<AwakeningPartial>();

  const known = useMemo(() => new Set(byAttribute.keys()), [byAttribute]);
  const read = readRows(params, known);
  const rows: TargetRow[] = read.length > 0 ? read : [{ attribute: named[0]!.attribute, text: "" }];
  const maxEntries = model.chances.length;

  // 每一行：最低数值留空＝不限（按该词条可抽的下限）；填了必须是整数、不超过可抽上限。
  const checked = rows.map((row) => {
    const info = byAttribute.get(row.attribute)!;
    const value = row.text.trim() === "" ? info.min : parseInteger(row.text);
    const problem =
      value === null ? "请填整数" : value > info.max ? `超过可抽上限 ${formatCount(info.max)}` : null;
    return { row, info, value, problem };
  });
  const problem = checked.find((entry) => entry.problem)?.problem ?? null;
  const targets: AwakeningTarget[] = checked.map((entry) => ({ attribute: entry.row.attribute, value: entry.value ?? 0 }));
  const reachable = problem === null && targetsReachable(model, targets);
  const blocked = problem ?? (reachable ? null : `一次洗练最多 ${maxEntries} 条`);
  const sig = JSON.stringify([stage.id, targets]);
  const names = checked.map((entry) => byAttribute.get(entry.row.attribute)!.name).join("、");
  // 单次概率：按模型精确计算，不是模拟估计。
  const chance = useMemo(() => (reachable ? singleAttemptProbability(model, targets) : null), [model, reachable, sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const setRows = (next: readonly TargetRow[]) =>
    update({ [AWAKEN_PARAMS.targets]: writeRows(next), [AWAKEN_PARAMS.attribute]: null, [AWAKEN_PARAMS.value]: null });
  const edit = (index: number, change: Partial<TargetRow>) =>
    setRows(rows.map((row, at) => (at === index ? { ...row, ...change } : row)));
  const free = named.filter((entry) => !rows.some((row) => row.attribute === entry.attribute));
  const add = () => {
    if (free.length > 0) setRows([...rows, { attribute: free[0]!.attribute, text: "" }]);
  };

  const run = async () => {
    if (blocked !== null) return;
    const count = rounds;
    const done = await multi.start((progress) =>
      runAwakeningInWorker(
        { candidates: [...model.candidates], thresholds: [...stage.countThresholdPercents], target: targets, rounds: count },
        progress,
      ),
    );
    if (!done) return;
    setResult({
      sig,
      stage,
      names,
      attempts: Array.from(done.attempts),
      limited: done.limited,
      requested: count,
      stopped: done.stopped === true,
    });
  };

  const running = multi.state.status === "running";
  const latest = multi.state.status === "running" ? multi.state.partial : undefined;
  const partial = running && !reducedMotion ? latest : undefined;
  const shown = result?.sig === sig && Array.isArray(result.attempts) ? result : null;
  const doneRounds = multi.state.status === "running" ? multi.state.done : 0;
  const totalRounds = multi.state.status === "running" ? multi.state.total : 0;

  return (
    <>
      <SimCard step={1} title="指定词条" testId="awakening-targets">
        <ul className="sx-target-list">
          {checked.map(({ row, info, problem: rowProblem }, index) => (
            <li key={row.attribute} className="sx-target-row" data-attribute={row.attribute}>
              <div className="sx-field">
                <span className="sx-label">词条</span>
                <SimSelect
                  label={`词条 ${index + 1}`}
                  testId="awakening-attribute"
                  value={row.attribute}
                  options={named
                    .filter((entry) => entry.attribute === row.attribute || free.includes(entry))
                    .map((entry) => ({ value: entry.attribute, label: entry.name }))}
                  onChange={(attribute) => edit(index, { attribute, text: "" })}
                />
              </div>
              <div className="sx-field">
                <span className="sx-label">最低数值</span>
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={`最低数值 ${index + 1}`}
                  data-testid="awakening-min"
                  placeholder={rangeText(info)}
                  value={row.text}
                  aria-invalid={rowProblem !== null}
                  onChange={(event) => edit(index, { text: event.target.value })}
                />
              </div>
              <button
                type="button"
                className="sx-icon-button"
                aria-label={`删除词条 ${index + 1}`}
                disabled={rows.length === 1}
                onClick={() => setRows(rows.filter((_, at) => at !== index))}
              >
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="sx-pill"
          data-testid="awakening-add"
          disabled={free.length === 0 || rows.length >= maxEntries}
          onClick={add}
        >
          添加词条
        </button>
      </SimCard>

      <RoundsCard
        step={2}
        rounds={rounds}
        onRounds={setRounds}
        running={running}
        canStart={blocked === null}
        onStart={() => void run()}
        onStop={multi.stop}
      />
      {blocked !== null && (
        <p className="sx-foot" role="alert" data-testid="sim-blocked">
          {blocked}
        </p>
      )}
      {multi.state.status === "error" && (
        <p className="sx-foot" role="alert" data-testid="sim-problem">
          {multi.state.message}
        </p>
      )}

      {(running || shown) && blocked === null && (
        <section className="sx-results" data-testid="awakening-result" aria-live="polite">
          <ResultHeading step={3} />
          {running && (
            <SimProgress
              done={doneRounds}
              total={totalRounds}
              text={`第 ${stage.step} 阶段 · ${names} · 已跑 ${formatCount(doneRounds)} / ${formatCount(totalRounds)} 轮${latest ? ` · 本轮 ${formatCount(latest.last)} 次` : ""}`}
            />
          )}
          {partial && partial.attempts.length > 0 && (
            <AwakeningResults
              stage={stage}
              attempts={partial.attempts}
              limited={partial.limited}
              chance={chance}
              caption={`第 ${stage.step} 阶段 · ${names} · ${formatCount(partial.attempts.length)} 轮`}
              elyPerRmb={settings.elyPerRmb}
              prices={settings.prices}
            />
          )}
          {!running && shown && (
            <AwakeningResults
              stage={shown.stage}
              attempts={shown.attempts}
              limited={shown.limited}
              chance={chance}
              caption={
                shown.stopped
                  ? `第 ${shown.stage.step} 阶段 · ${shown.names} · 已跑 ${formatCount(shown.attempts.length)} / ${formatCount(shown.requested)} 轮 · 已停止`
                  : `第 ${shown.stage.step} 阶段 · ${shown.names} · ${formatCount(shown.attempts.length)} 轮`
              }
              elyPerRmb={settings.elyPerRmb}
              prices={settings.prices}
            />
          )}
        </section>
      )}
    </>
  );
}

const rangeText = (info: TargetAttribute) => (info.min === info.max ? String(info.min) : `${info.min}～${info.max}`);

function AwakeningResults({
  stage,
  attempts,
  limited,
  chance,
  caption,
  prices,
  elyPerRmb,
}: {
  stage: Stage;
  attempts: ArrayLike<number>;
  limited: number;
  chance: number | null;
  caption: string;
  prices: Readonly<Record<string, number>>;
  elyPerRmb: number | null;
}) {
  const stats = useMemo(() => summarize(attempts), [attempts]);
  const buckets = useMemo(() => histogram(attempts, 20), [attempts]);

  // 每次洗练的材料 × 数量 + Ely；有材料没填单价就不给总值。
  const materials = stage.materials;
  const priced = materials.every((m) => m.item.id !== null && prices[String(m.item.id)] !== undefined);
  const perAttempt = priced
    ? stage.ely + materials.reduce((sum, m) => sum + prices[String(m.item.id!)]! * m.count, 0)
    : null;
  const rows: TableRow[] = materials.map((m) => {
    const key = m.item.id === null ? null : String(m.item.id);
    const price = key === null ? undefined : prices[key];
    return {
      key: `material-${m.slot}`,
      head: <MaterialHead item={m.item} />,
      stats: scale(stats, m.count),
      price: key === null ? "—" : <PriceInput id={key} label={`材料 ${key}`} />,
      value: price === undefined ? "—" : tableNumber(stats.mean * m.count * price),
    };
  });
  rows.push({ key: "ely", head: "Ely", stats: scale(stats, stage.ely), price: "—", value: tableNumber(stats.mean * stage.ely) });
  rows.push({
    key: "total",
    head: "总值",
    strong: true,
    stats: perAttempt === null ? null : scale(stats, perAttempt),
    price: "—",
    value: perAttempt === null ? "—" : tableNumber(stats.mean * perAttempt),
  });
  const rmb = perAttempt === null ? null : elyToRmb(perAttempt, elyPerRmb);
  rows.push({
    key: "rmb",
    head: "折合人民币",
    stats: rmb === null ? null : scale(stats, rmb),
    price: "—",
    value: rmb === null ? "—" : tableNumber(stats.mean * rmb),
  });
  const unpriced = materials.filter((m) => m.item.id === null || prices[String(m.item.id)] === undefined).length;
  return (
    <>
      <ResultCaption>{caption}</ResultCaption>
      <KpiRow
        title="洗练次数"
        testId="sim-kpis"
        items={[
          { value: kpiNumber(stats.mean), label: "平均", testId: "sim-average-attempts" },
          { value: kpiNumber(stats.median), label: "中位数" },
          { value: kpiNumber(stats.min), label: "下限" },
          { value: kpiNumber(stats.max), label: "上限" },
          { value: chance === null ? "—" : percentText(chance), label: "单次概率", testId: "sim-single-chance" },
        ]}
      />
      <HistogramCard
        title="次数分布"
        testId="sim-distribution"
        buckets={buckets}
        rounds={attempts.length}
        mean={stats.mean}
        median={stats.median}
        xLabel="洗练次数"
      />
      <ResultTable
        title="材料与 Ely"
        testId="sim-material-table"
        rows={rows}
        foot={unpriced > 0 ? `未定价 ${unpriced} 种` : undefined}
      />
      {limited > 0 && (
        <p className="sx-foot" data-testid="sim-limited">
          {formatCount(limited)} 轮达到 {formatCount(AWAKENING_ATTEMPT_LIMIT)} 次仍未命中，按 {formatCount(AWAKENING_ATTEMPT_LIMIT)} 次计
        </p>
      )}
    </>
  );
}
