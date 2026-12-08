import { useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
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
import { settingsSignature } from "../../simulation/record.ts";
import { useRestoredResult } from "../../simulation/result-cache.ts";
import { createRng, randomSeed } from "../../simulation/rng.ts";
import type { Seed } from "../../simulation/rng.ts";
import { SettingsPanel } from "../../simulation/SettingsPanel.tsx";
import { SimRunBar } from "../../simulation/SimRunBar.tsx";
import { elyToRmb, isPriced, priceTable, useSimSettings, type PriceCandidate } from "../../simulation/settings.ts";
import { summarize } from "../../simulation/stats.ts";
import type { Summary } from "../../simulation/stats.ts";
import { DEFAULT_ROUNDS, useMultiRun } from "../../simulation/use-multi-run.ts";
import { fillRange, fillTemplate, formatCount } from "../shared/format";
import { Gate, ItemRefView, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";

type Stage = RuleRows["equipmentAwakeningStages"];
type Pool = RuleRows["equipmentAwakeningPools"];
type Candidate = Pool["candidates"][number];

/** 每一处模拟结果都带这句，不说成服内概率。 */
export const ESTIMATE_TAG = "推算，非官方";

const CANNOT = "不能模拟";

type Prepared =
  | { ok: true; model: AwakeningModel; pool: Pool }
  | { ok: false; reason: string };

function prepare(stage: Stage, pool: Pool | undefined): Prepared {
  if (!pool) return { ok: false, reason: `候选池 #${stage.poolId} 在资料中没有记录` };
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

function Estimate({ children }: { children?: ReactNode }) {
  return (
    <span className="sim-chip estimate-tag" data-estimate-tag>
      〔{children ?? ESTIMATE_TAG}〕
    </span>
  );
}

/**
 * 觉醒洗练模拟（J#11）：选阶段、目标词条、目标数值，按推算模型反复洗练直到命中。
 * 材料与 Ely 按所选阶段计（两阶段共用同一个池时也各算各的）。
 */
export function AwakeningSimulation({
  stages,
  nameOf,
}: {
  /** 已按 step 排序的阶段行。 */
  stages: readonly Stage[];
  nameOf: (candidate: Candidate) => string;
}) {
  const { manifest } = useTabEnv();
  const poolIds = useMemo(() => [...new Set(stages.map((s) => s.poolId))], [stages]);
  const pools = useRuleRowsByIds("equipmentAwakeningPools", poolIds, manifest);
  return (
    <section
      className="awakening-sim"
      aria-labelledby="awakening-sim-title"
      data-awakening-sim
    >
      <h4 id="awakening-sim-title">
        觉醒洗练模拟 <Estimate />
      </h4>
      <Gate result={pools} what="觉醒候选池">
        {(rows) => <Simulator stages={stages} pools={rows} nameOf={nameOf} />}
      </Gate>
    </section>
  );
}

function Simulator({
  stages,
  pools,
  nameOf,
}: {
  stages: readonly Stage[];
  pools: Map<number, Pool>;
  nameOf: (candidate: Candidate) => string;
}) {
  const { params, update } = useTabEnv();
  const stageId = readInteger(params, AWAKEN_PARAMS.stage);
  const stage = stages.find((s) => s.id === stageId) ?? stages[0];
  const prepared = useMemo(
    () => (stage ? prepare(stage, pools.get(stage.poolId)) : null),
    [stage, pools],
  );
  const stageSelectId = useId();

  if (!stage || !prepared) return <p className="muted">本件没有觉醒阶段，{CANNOT}。</p>;
  return (
    <>
      <p className="muted sim-note">
        按配置推算的模型：逐条依次判定，第 N 条成功率取该阶段条数门槛的第 N 个值，一条失败后面全失败；
        候选按权重不放回抽取，同属性不重复；数值在区间内等概率取整数。资料没有证实这套规则，
        结果不是服内概率，也不给整轮概率或平均费用。
      </p>
      <div className="sim-field">
        <label htmlFor={stageSelectId}>阶段</label>
        <select
          id={stageSelectId}
          value={stage.id}
          onChange={(event) =>
            update({
              [AWAKEN_PARAMS.stage]: event.target.value,
              [AWAKEN_PARAMS.attribute]: null,
              [AWAKEN_PARAMS.value]: null,
            })
          }
        >
          {stages.map((s) => (
            <option key={s.id} value={s.id}>
              第 {s.step} 阶段 · #{s.id}
            </option>
          ))}
        </select>
      </div>
      {prepared.ok ? (
        <Form key={stage.id} stage={stage} model={prepared.model} pool={prepared.pool} nameOf={nameOf} />
      ) : (
        <p className="sim-cannot" role="status" data-cannot-simulate>
          {CANNOT}：{prepared.reason}。
        </p>
      )}
    </>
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
      rounds: number;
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
  const { manifest } = useTabEnv();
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
  const { settings } = useSimSettings();
  const attributeId = useId();
  const valueId = useId();
  const hintId = useId();

  const value = parseInteger(draft);
  const problem =
    value === null
      ? "请填整数"
      : value > current.max
        ? `超过可抽上限 ${current.max}，不会出现`
        : null;

  const materialIds = useMemo(
    () => [...new Set(stage.materials.flatMap((m) => (m.item.id === null ? [] : [m.item.id])))],
    [stage],
  );
  const itemNames = useRuleRowsByIds("publicItems", materialIds, manifest);
  const priceCandidates: PriceCandidate[] = materialIds.map((id) => ({
    id: String(id),
    name:
      (itemNames.status === "ready" ? itemNames.value.get(id)?.name : null) ?? `道具 ${id}`,
  }));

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
      summary: `${summary}（${ESTIMATE_TAG}）`,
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
    setResult({
      kind: "multi",
      sig,
      settingsSig,
      seed: done.seed,
      target: { name: current.name, value },
      stage,
      rounds: count,
      attempts,
      limited: done.limited,
      distribution,
    });
    record(
      "multi",
      count,
      `洗练次数 中位数 ${formatCount(attempts.median)} · 90% 分位 ${formatCount(attempts.p90)} · 最多 ${formatCount(attempts.max)}` +
        (distribution.ok
          ? ` · 花费（${distribution.data.basis === "value" ? "折算总值" : "Ely，未含未定价材料"}）中位数 ${money(distribution.data.summary.median)}`
          : ""),
    );
  };

  return (
    <>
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
        <label htmlFor={valueId}>目标数值（至少）</label>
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
            `可抽范围 ${fillRange(
              candidateById.get(current.first.id)?.rangeTemplate ?? null,
              current.min,
              current.max,
            )}`}
        </span>
      </div>
      <p className="muted">
        每次洗练花费所选阶段的材料与 {formatCount(stage.ely)} Ely；抽到目标词条且数值不低于目标即停，
        最多 {formatCount(AWAKENING_ATTEMPT_LIMIT)} 次。
      </p>
      <SimRunBar
        canRun={problem === null}
        blocked={problem ?? undefined}
        rounds={rounds}
        onRounds={setRounds}
        run={multi.state}
        onSingle={start}
        onMulti={() => void startMany()}
        onCancel={multi.cancel}
        note={`模拟结果都是${ESTIMATE_TAG}。多次：每一轮洗练到命中（或到上限）为止，只给最少、中位数、90% 分位、最多，不给平均费用。`}
      />
      {result?.sig === sig && result.settingsSig !== settingsSig && (
        <p className="muted" role="status" data-testid="sim-stale">
          材料单价在这次结果之后改过：下面仍是按当时设置算的结果，重新模拟才会更新。
        </p>
      )}
      {result?.sig === sig && result.kind === "single" && (
        <Result state={result} nameOf={nameOf} candidateById={candidateById} />
      )}
      {result?.sig === sig && result.kind === "multi" && <MultiOutcome state={result} />}
      <SimHistory itemId={String(item.id)} />
      <details className="sim-settings-fold">
        <summary>材料单价与人民币比例</summary>
        <SettingsPanel scene="awakening" bonusSources={[]} materials={priceCandidates} />
      </details>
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
  const { stage, attempts, rounds, limited, target } = state;
  const rows: SummaryRow[] = [
    { key: "attempts", label: "洗练次数", summary: attempts },
    { key: "ely", label: "Ely", summary: scale(attempts, stage.ely) },
    ...stage.materials.map((m) => ({
      key: `material-${m.slot}`,
      label: <ItemRefView item={m.item} count={null} />,
      summary: scale(attempts, m.count),
    })),
  ];
  return (
    <div className="sim-result" data-awakening-multi data-rounds={rounds}>
      <h5>
        多次模拟结果 <Estimate />
      </h5>
      <p data-testid="sim-status-counts">
        共 {formatCount(rounds)} 轮，每轮洗练到出现目标（{target.name} ≥ {target.value}）为止。第 {stage.step} 阶段 · #
        {stage.id}，种子 {String(state.seed)}。
      </p>
      {limited > 0 && (
        <p className="sim-warning" role="status">
          有 {formatCount(limited)} 轮达到 {formatCount(AWAKENING_ATTEMPT_LIMIT)} 次上限仍未命中，这些轮按上限次数计入。
        </p>
      )}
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
  const ely = stage.ely * attempts;

  let materialsValue = 0;
  let unpriced = false;
  for (const material of stage.materials) {
    const key = material.item.id === null ? null : String(material.item.id);
    if (key === null || !isPriced(settings, key)) unpriced = true;
    else materialsValue += settings.prices[key]! * material.count * attempts;
  }
  const total = unpriced ? null : ely + materialsValue;
  const rmb = total === null ? null : elyToRmb(total, settings.elyPerRmb);

  return (
    <div className="sim-result" role="status" aria-live="polite" data-awakening-result>
      <h5>
        模拟结果 <Estimate />
      </h5>
      <p data-result-status={run.status}>
        {run.status === "hit"
          ? `第 ${formatCount(attempts)} 次洗练出现目标：${target.name} ≥ ${target.value}。`
          : `洗练 ${formatCount(attempts)} 次仍未出现目标（达到单次上限，已停止）。`}
      </p>
      <dl className="fact-list">
        <div>
          <dt>阶段</dt>
          <dd>
            第 {stage.step} 阶段 · #{stage.id}
          </dd>
        </div>
        <div>
          <dt>洗练次数</dt>
          <dd data-result-attempts>{formatCount(attempts)}</dd>
        </div>
        <div>
          <dt>材料用量</dt>
          <dd>
            {stage.materials.length === 0 ? (
              <span className="muted">无另投材料</span>
            ) : (
              <ul className="material-list">
                {stage.materials.map((m) => (
                  <li key={m.slot}>
                    <ItemRefView item={m.item} count={m.count * attempts} />
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
        <div>
          <dt>Ely</dt>
          <dd data-result-ely>{formatCount(ely)}</dd>
        </div>
        <div>
          <dt>按单价折算总值</dt>
          <dd data-result-total>
            {total === null ? (
              <span className="muted">未定价（有材料没填单价，不按 0 计）</span>
            ) : (
              <>
                {money(total)} Ely
                {settings.elyPerRmb === null ? (
                  <span className="muted">（未填比例，不折人民币）</span>
                ) : (
                  rmb !== null && <span> ≈ {money(rmb)} 元</span>
                )}
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>随机种子</dt>
          <dd>{seed}（同一种子重现同一结果）</dd>
        </div>
      </dl>
      <h5>
        {run.status === "hit" ? "命中的这一次" : "最后一次"}洗练 <Estimate />
      </h5>
      {run.last.length === 0 ? (
        <p className="muted">这一次没有抽出任何词条。</p>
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
