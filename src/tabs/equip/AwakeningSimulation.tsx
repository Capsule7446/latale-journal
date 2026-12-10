import { useEffect, useId, useMemo, useState } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import {
  AWAKENING_ATTEMPT_LIMIT,
  FAILURE_TEXT,
  compileAwakening,
  simulateAwakening,
  targetAttributes,
  type AwakeningModel,
  type AwakeningRun,
  type PoolCandidate,
} from "../../simulation/awakening.ts";
import { AWAKEN_PARAMS, readInteger } from "../../routes.ts";
import { runAwakeningInWorker } from "../../simulation/client.ts";
import { Distribution } from "../../simulation/Distribution.tsx";
import { distributionOfAttempts } from "../../simulation/distribution.ts";
import type { DistributionResult } from "../../simulation/distribution.ts";
import { SimHistory } from "../../simulation/History.tsx";
import { sharedHistoryStore } from "../../simulation/history-store.ts";
import { SummaryTable } from "../../simulation/MultiResult.tsx";
import type { SummaryRow } from "../../simulation/MultiResult.tsx";
import { PriceInput } from "../../simulation/PriceInput.tsx";
import { settingsSignature } from "../../simulation/record.ts";
import { useRestoredResult } from "../../simulation/result-cache.ts";
import { createRng, randomSeed } from "../../simulation/rng.ts";
import type { Seed } from "../../simulation/rng.ts";
import { SettingsPanel } from "../../simulation/SettingsPanel.tsx";
import { SimRunBar } from "../../simulation/SimRunBar.tsx";
import { elyToRmb, isPriced, priceTable, useSimSettings } from "../../simulation/settings.ts";
import { summarize } from "../../simulation/stats.ts";
import type { Summary } from "../../simulation/stats.ts";
import { DEFAULT_ROUNDS, useMultiRun } from "../../simulation/use-multi-run.ts";
import { fillRange, fillTemplate, formatCount } from "../shared/format";
import { MaterialRow } from "../shared/RecipeBlock";
import { Gate, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";
import { SubBack } from "./sub-pages";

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

const parseInteger = (text: string): number | null => {
  const trimmed = text.trim();
  return /^-?\d+$/.test(trimmed) ? Number(trimmed) : null;
};

const money = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: 2 });

/**
 * 觉醒洗练试算子页（评审第八节；J#59）：阶段由觉醒标签里的「洗练试算」带进来（`awaken-stage`），
 * 页内没有选阶段；只剩 1 指定词条、2 计算次数、3 结果。按配置推算的模型，不是服内概率。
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
    <section className="sub-page awakening-sim" data-testid="awakening-sim-page" data-awakening-sim>
      <div className="sub-head">
        <SubBack />
        <h3>洗练试算</h3>
        {stage && <span className="sub-title">第 {stage.step} 阶段</span>}
      </div>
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
  if (!stage || !prepared) return <p className="muted">—</p>;
  return prepared.ok ? (
    <Form key={stage.id} stage={stage} model={prepared.model} pool={prepared.pool} nameOf={nameOf} />
  ) : (
    <p className="sim-cannot" role="status" data-cannot-simulate>
      {prepared.reason}
    </p>
  );
}

interface Common {
  /** 阶段、目标词条、目标数值；变了，结果就不属于当前选择。 */
  sig: string;
  /** 结果出来时的加成与单价；之后改了，结果不重算，只提示。 */
  settingsSig: string;
  seed: Seed;
  target: { name: string; value: number };
  /** 本次所选阶段，结果按它计费。 */
  stage: Stage;
}
type Outcome =
  | (Common & { kind: "single"; run: AwakeningRun })
  | (Common & {
      kind: "multi";
      /** 实际跑完的轮数（被停止时少于 `requested`）。 */
      rounds: number;
      requested: number;
      stopped: boolean;
      attempts: Summary;
      /** 达到单次上限仍未命中的轮数（这些轮按上限次数计入）。 */
      limited: number;
      distribution: DistributionResult;
    });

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
  const targets = useMemo(() => targetAttributes(model), [model]);
  const candidateById = useMemo(() => new Map(pool.candidates.map((c) => [c.id, c])), [pool]);
  const named = useMemo(
    () => targets.map((t) => ({ ...t, name: nameOf(candidateById.get(t.first.id)!) })),
    [targets, candidateById, nameOf],
  );
  const { params, update, item } = useTabEnv();
  const attribute = params.get(AWAKEN_PARAMS.attribute);
  const current = named.find((t) => t.attribute === attribute) ?? named[0]!;
  const draft = params.get(AWAKEN_PARAMS.value) ?? String(current.max);
  const [result, setResult] = useRestoredResult<Outcome>(`${item.id}:awakening`);
  const [rounds, setRounds] = useState<number>(DEFAULT_ROUNDS);
  const multi = useMultiRun();
  const { settings, store } = useSimSettings();
  const attributeId = useId();
  const valueId = useId();
  const hintId = useId();
  // 单价当场填、不保存：进入试算（或换道具）时从空白开始。
  useEffect(() => store.clearPrices(), [item.id, store]);

  const value = parseInteger(draft);
  const problem = value === null ? "请填整数" : value > current.max ? `超过可抽上限 ${current.max}` : null;

  const sig = JSON.stringify([stage.id, current.attribute, value]);
  const settingsSig = settingsSignature(settings);
  const record = (mode: "single" | "multi", count: number, summary: string) => {
    if (value === null) return;
    sharedHistoryStore().add(String(item.id), {
      scene: "awakening",
      mode,
      rounds: count,
      target: `${current.name} ≥ ${value}`,
      bonus: "无加成",
      plan: `第 ${stage.step} 阶段 · #${stage.id}`,
      summary,
    });
  };
  const start = () => {
    if (value === null || problem) return;
    multi.reset();
    const seed = randomSeed();
    const run = simulateAwakening(model, { attribute: current.attribute, value }, createRng(seed));
    setResult({ kind: "single", sig, settingsSig, run, seed, target: { name: current.name, value }, stage });
    const cost = costOf(stage, run.attempts, settings);
    record(
      "single",
      1,
      `${run.status === "hit" ? "命中" : "达到上限未命中"}，洗练 ${formatCount(run.attempts)} 次 · Ely ${formatCount(cost.ely)}` +
        (cost.total === null ? " · 折算总值：有材料未定价" : ` · 折算总值 ${money(cost.total)} Ely`),
    );
  };
  const startMany = async () => {
    if (value === null || problem) return;
    const count = rounds;
    const target = { attribute: current.attribute, value };
    const done = await multi.start((progress) =>
      runAwakeningInWorker(
        {
          candidates: [...model.candidates],
          thresholds: [...stage.countThresholdPercents],
          target,
          rounds: count,
        },
        progress,
      ),
    );
    if (!done) return;
    const distribution = distributionOfAttempts(
      done.attempts,
      {
        ely: stage.ely,
        materials: stage.materials.map((m) => ({
          key: m.item.id === null ? null : String(m.item.id),
          count: m.count,
        })),
      },
      priceTable(settings),
    );
    const attempts = summarize(done.attempts);
    const ran = done.attempts.length;
    setResult({
      kind: "multi",
      sig,
      settingsSig,
      seed: done.seed,
      target: { name: current.name, value },
      stage,
      rounds: ran,
      requested: count,
      stopped: done.stopped === true,
      attempts,
      limited: done.limited,
      distribution,
    });
    record(
      "multi",
      ran,
      `洗练次数 平均 ${money(attempts.mean)} · 中位数 ${formatCount(attempts.median)} · 90% 分位 ${formatCount(attempts.p90)} · 最多 ${formatCount(attempts.max)}` +
        (distribution.ok
          ? ` · 花费（${distribution.data.basis === "value" ? "折算总值" : "Ely，未含未定价材料"}）中位数 ${money(distribution.data.summary.median)}`
          : ""),
    );
  };

  return (
    <>
      <section className="sim-section" aria-labelledby={`${attributeId}-h`}>
        <h4 id={`${attributeId}-h`}>指定词条</h4>
        <div className="sim-field">
          <label htmlFor={attributeId}>目标词条</label>
          <select
            id={attributeId}
            value={current.attribute}
            onChange={(event) =>
              update({ [AWAKEN_PARAMS.attribute]: event.target.value, [AWAKEN_PARAMS.value]: null })
            }
          >
            {named.map((t) => (
              <option key={t.attribute} value={t.attribute}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="sim-field">
          <label htmlFor={valueId}>最低数值</label>
          <input
            id={valueId}
            inputMode="numeric"
            autoComplete="off"
            value={draft}
            aria-invalid={problem !== null}
            aria-describedby={hintId}
            onChange={(event) => update({ [AWAKEN_PARAMS.value]: event.target.value })}
          />
          <span id={hintId} className="muted">
            {problem ??
              fillRange(candidateById.get(current.first.id)?.rangeTemplate ?? null, current.min, current.max)}
          </span>
        </div>
      </section>

      <section className="sim-section" aria-label="材料">
        <table className="rule-table sim-material-table" data-testid="sim-material-table">
          <thead>
            <tr>
              <th scope="col">材料</th>
              <th scope="col">单价</th>
            </tr>
          </thead>
          <tbody>
            {stage.materials.map((material) => (
              <tr key={material.slot} data-material={material.item.id ?? ""}>
                <th scope="row">
                  <ul className="material-rows">
                    <MaterialRow item={material.item} count={material.count} />
                  </ul>
                </th>
                <td>
                  {material.item.id === null ? (
                    "—"
                  ) : (
                    <PriceInput id={String(material.item.id)} label={`材料 ${material.item.id}`} />
                  )}
                </td>
              </tr>
            ))}
            <tr data-testid="sim-ely-row">
              <th scope="row">每次 Ely</th>
              <td>{formatCount(stage.ely)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="sim-section" aria-label="计算次数">
        <SimRunBar
          canRun={problem === null}
          blocked={problem ?? undefined}
          rounds={rounds}
          onRounds={setRounds}
          run={multi.state}
          onSingle={start}
          onMulti={() => void startMany()}
          onCancel={multi.cancel}
          onStop={multi.stop}
          multiLabel="开始计算"
        />
      </section>

      {result?.sig === sig && result.settingsSig !== settingsSig && (
        <p className="muted" role="status" data-testid="sim-stale">
          —
        </p>
      )}
      {result?.sig === sig && result.kind === "single" && (
        <Result state={result} nameOf={nameOf} candidateById={candidateById} />
      )}
      {result?.sig === sig && result.kind === "multi" && multi.state.status !== "running" && (
        <MultiOutcome state={result} />
      )}
      <SettingsPanel scene="awakening" bonusSources={[]} />
      <SimHistory itemId={String(item.id)} />
    </>
  );
}

/** 一次洗练序列的花费：Ely 与折算总值（有材料没填单价则总值为 null，不按 0 计）。 */
function costOf(stage: Stage, attempts: number, settings: ReturnType<typeof useSimSettings>["settings"]) {
  const ely = stage.ely * attempts;
  let materialsValue = 0;
  let unpriced = false;
  for (const material of stage.materials) {
    const key = material.item.id === null ? null : String(material.item.id);
    if (key === null || !isPriced(settings, key)) unpriced = true;
    else materialsValue += settings.prices[key]! * material.count * attempts;
  }
  return { ely, total: unpriced ? null : ely + materialsValue };
}

const scale = (summary: Summary, factor: number): Summary => ({
  min: summary.min * factor,
  median: summary.median * factor,
  p90: summary.p90 * factor,
  max: summary.max * factor,
  mean: summary.mean * factor,
});

function MultiOutcome({ state }: { state: Extract<Outcome, { kind: "multi" }> }) {
  const { settings } = useSimSettings();
  const { stage, attempts, rounds, requested, stopped, limited, target } = state;
  const rows: SummaryRow[] = [
    { key: "attempts", label: "洗练次数", summary: attempts },
    { key: "ely", label: "Ely", summary: scale(attempts, stage.ely) },
    ...stage.materials.map((m) => ({
      key: `material-${m.slot}`,
      label: (
        <ul className="material-rows">
          <MaterialRow item={m.item} />
        </ul>
      ),
      summary: scale(attempts, m.count),
    })),
  ];
  // 平均一轮的折合人民币：每次洗练的 Ely 与材料按单价折算，乘平均洗练次数；有材料没填单价或没填比例写「—」。
  const perAttempt = costOf(stage, 1, settings).total;
  const rmb = perAttempt === null ? null : elyToRmb(perAttempt * attempts.mean, settings.elyPerRmb);
  return (
    <div className="sim-result" data-awakening-multi data-rounds={rounds}>
      <p data-testid="sim-status-counts">
        第 {stage.step} 阶段 · {target.name} ·{" "}
        {stopped ? `已跑 ${formatCount(rounds)} / ${formatCount(requested)} 轮 · 已停止` : `${formatCount(rounds)} 轮`}
      </p>
      <p className="muted" data-testid="sim-seed">
        种子 {String(state.seed)}
      </p>
      {limited > 0 && (
        <p className="sim-warning" role="status">
          有 {formatCount(limited)} 轮达到 {formatCount(AWAKENING_ATTEMPT_LIMIT)} 次上限仍未命中，这些轮按上限次数计入。
        </p>
      )}
      <dl className="fact-list" data-testid="sim-average">
        <div>
          <dt>平均</dt>
          <dd data-testid="sim-average-attempts">{money(attempts.mean)} 次</dd>
        </div>
        <div>
          <dt>折合人民币</dt>
          <dd data-testid="sim-rmb">{rmb === null ? "—" : `¥${rmb.toFixed(2)}`}</dd>
        </div>
      </dl>
      <SummaryTable rows={rows} />
      <Distribution result={state.distribution} elyPerRmb={settings.elyPerRmb} />
    </div>
  );
}

function Result({
  state,
  nameOf,
  candidateById,
}: {
  state: Extract<Outcome, { kind: "single" }>;
  nameOf: (candidate: Candidate) => string;
  candidateById: ReadonlyMap<number, Candidate>;
}) {
  const { run, seed, target, stage } = state;
  const { settings } = useSimSettings();
  const attempts = run.attempts;
  const cost = costOf(stage, attempts, settings);
  const rmb = cost.total === null ? null : elyToRmb(cost.total, settings.elyPerRmb);

  return (
    <div className="sim-result" role="status" aria-live="polite" data-awakening-result>
      <p data-result-status={run.status}>
        {run.status === "hit"
          ? `第 ${formatCount(attempts)} 次洗练出现目标：${target.name} ≥ ${target.value}`
          : `洗练 ${formatCount(attempts)} 次仍未出现目标（达到单次上限，已停止）`}
      </p>
      <dl className="fact-list">
        <div>
          <dt>阶段</dt>
          <dd>第 {stage.step} 阶段</dd>
        </div>
        <div>
          <dt>洗练次数</dt>
          <dd data-result-attempts>{formatCount(attempts)}</dd>
        </div>
        <div>
          <dt>Ely</dt>
          <dd data-result-ely>{formatCount(cost.ely)}</dd>
        </div>
        <div>
          <dt>折算总值</dt>
          <dd data-result-total>{cost.total === null ? "—" : `${money(cost.total)} Ely`}</dd>
        </div>
        <div>
          <dt>折合人民币</dt>
          <dd data-testid="sim-rmb">{rmb === null ? "—" : `¥${rmb.toFixed(2)}`}</dd>
        </div>
        <div>
          <dt>种子</dt>
          <dd data-testid="sim-seed">{String(seed)}</dd>
        </div>
      </dl>
      {stage.materials.length > 0 && (
        <ul className="material-rows" data-testid="sim-materials">
          {stage.materials.map((m) => (
            <MaterialRow key={m.slot} item={m.item} count={m.count * attempts} />
          ))}
        </ul>
      )}
      <h5>{run.status === "hit" ? "命中的这一次" : "最后一次"}</h5>
      {run.last.length === 0 ? (
        <p className="muted">—</p>
      ) : (
        <ol className="awakening-draw">
          {run.last.map((entry) => {
            const candidate = candidateById.get(entry.candidateId);
            return (
              <li key={entry.position} data-position={entry.position}>
                {candidate?.nameTemplate
                  ? fillTemplate(candidate.nameTemplate, [entry.value])
                  : `${candidate ? nameOf(candidate) : `属性 ${entry.attribute}`}：${entry.value}`}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
