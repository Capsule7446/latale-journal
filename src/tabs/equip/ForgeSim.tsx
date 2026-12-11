import { useEffect, useMemo, useState } from "react";
import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import type { RoutePlan } from "../../display-model.ts";
import { pickRecipe, readSimParams, simParamNames, writeRates } from "../../routes.ts";
import type { FailChoice, SimGroup } from "../../routes.ts";
import { BonusFields, bonusFraction, useBonusModel } from "../../simulation/BonusFields";
import { PriceInput, usePrefersReducedMotion } from "../../simulation/PriceInput";
import { DEFAULT_SIM_ROUNDS, AverageGrid, BarsCard, HistogramCard, KpiRow, MaterialHead, ResultCaption, ResultHeading, ResultTable, RoundsCard, SimCard, SimField, SimFold, SimHead, SimProgress, SimSelect } from "../../simulation/SimParts";
import type { TableRow } from "../../simulation/SimParts";
import { kpiNumber, tableNumber } from "../../simulation/sim-format.ts";
import { priceTable, useSimSettings } from "../../simulation/settings.ts";
import { runEngineInWorker } from "../../simulation/client.ts";
import { useRestoredResult } from "../../simulation/result-cache.ts";
import type { Seed } from "../../simulation/rng.ts";
import type { SeriesStats } from "../../simulation/stats.ts";
import { theoreticalAverage } from "../../simulation/theory.ts";
import { useMultiRun } from "../../simulation/use-multi-run.ts";
import { formatCount } from "../shared/format";
import { MaterialRow, keyRef, recipeRateText } from "../shared/RecipeBlock";
import { Gate, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";
import { useForgeRoute, useRefineRoute } from "./growth";
import type { AbyssCandidate, ForgeCandidate } from "./growth";
import { buildSimulation, forgeStageInput, refineStageInput } from "./forge-sim";
import type { StageInput } from "./forge-sim";

/* ---- 强化／升阶试算（原型 e3SF1；J#58、design-fixes#114）：①路线 ②成功率 ③强化晶石 ④计算次数，下面是结果 ---- */

type SimOption = { recipeId: number; result: ItemRef | null; rate: string | null; input: StageInput };
type SimStage = { fromId: number; options: SimOption[]; pickedId: number | null };

function forgeOption({ route, recipe }: ForgeCandidate, fromId: number): SimOption {
  return {
    recipeId: route.recipeId,
    result: recipe?.result ?? null,
    rate: recipe ? recipeRateText(recipe.probability) : null,
    input: forgeStageInput(route.recipeId, fromId, recipe),
  };
}
function refineOption({ recipeId, recipe }: AbyssCandidate, fromId: number): SimOption {
  return {
    recipeId,
    result: recipe?.result ?? null,
    rate: recipe ? `${recipe.basePercent}%` : null,
    input: refineStageInput(recipeId, fromId, recipe),
  };
}
function simStages<T>(plan: RoutePlan<T>, toOption: (data: T, fromId: number) => SimOption): SimStage[] {
  return plan.stages.map((stage) => ({
    fromId: stage.fromId,
    pickedId: stage.picked?.id ?? null,
    options: stage.options.map((option) => toOption(option.data, stage.fromId)),
  }));
}

/** 本次结果；sig 是路线与选择（不含加成、单价），换了路线结果就不再显示。 */
type Outcome = {
  sig: string;
  seed: Seed;
  stats: SeriesStats;
  requested: number;
  stopped: boolean;
  /** 本次跑的各阶标签（从起点到目标）。 */
  labels: string[];
  routeText: string;
  /** 跑的时候填的单价。 */
  prices: Record<string, number>;
};

const nameFrom = (names: ReadonlyMap<number, string>, id: number | null | undefined) =>
  (id != null ? names.get(id) : undefined) ?? "—";

/** 路线上的简称：保留「[觉醒]」这类前缀，后面只写和起点名字不同的部分（☆、★★…）。 */
function shortLabel(name: string, base: string): string {
  const tag = /^\[[^\]]+\]/.exec(name)?.[0] ?? "";
  if (base && name === base && tag) return tag;
  const stripped = base && name.startsWith(base) ? name.slice(base.length).trim() : "";
  if (stripped) return tag ? `${tag} ${stripped}` : stripped;
  return name;
}

function ForgeResults({
  stats,
  hasEly,
  theory,
  labels,
  materialKeys,
  caption,
  prices,
  runPrices,
}: {
  stats: SeriesStats;
  hasEly: boolean;
  theory: number | null;
  labels: readonly string[];
  materialKeys: readonly string[];
  caption: string;
  /** 现在填的单价。 */
  prices: Readonly<Record<string, number>>;
  /** 跑这一批时的单价：和现在不同，总值只给平均（其余分位要重新计算）。 */
  runPrices: Readonly<Record<string, number>>;
}) {
  const mean = stats.attempts.mean;
  const used = materialKeys.filter((key) => (stats.materials[key]?.max ?? 0) > 0);
  const allPriced = used.every((key) => prices[key] !== undefined);
  const liveMean = allPriced
    ? used.reduce((sum, key) => sum + stats.materials[key]!.mean * prices[key]!, 0) + (hasEly ? stats.ely.mean : 0)
    : null;
  const fresh = stats.value !== null && stats.valueComplete && used.every((key) => runPrices[key] === prices[key]);
  const rows: TableRow[] = materialKeys
    .filter((key) => stats.materials[key])
    .map((key) => {
      const summary = stats.materials[key]!;
      const price = prices[key];
      return {
        key: `material-${key}`,
        head: <MaterialHead item={keyRef(key)} />,
        stats: summary,
        price: <PriceInput id={key} label={key} />,
        value: price === undefined ? "—" : tableNumber(summary.mean * price),
      };
    });
  if (hasEly) rows.push({ key: "ely", head: "Ely", stats: stats.ely, price: "—", value: tableNumber(stats.ely.mean) });
  rows.push({
    key: "total",
    head: "总值",
    strong: true,
    stats: fresh ? stats.value : liveMean === null ? null : { min: NaN, median: NaN, p90: NaN, max: NaN, mean: liveMean },
    price: "—",
    value: liveMean === null ? "—" : tableNumber(liveMean),
  });
  const unfinished = [
    { label: "到达上限", count: stats.status.limit },
    { label: "中途结束", count: stats.status.destroyed },
  ].filter((entry) => entry.count > 0);
  return (
    <>
      <ResultCaption>{caption}</ResultCaption>
      <KpiRow
        title="总尝试次数"
        testId="sim-kpis"
        items={[
          { value: kpiNumber(mean), label: "平均", testId: "sim-mean" },
          { value: kpiNumber(stats.attempts.median), label: "中位数" },
          { value: kpiNumber(stats.attempts.min), label: "下限" },
          { value: kpiNumber(stats.attempts.max), label: "上限" },
          { value: theory === null ? "—" : kpiNumber(theory), label: "理论平均", testId: "sim-theory-attempts" },
        ]}
      />
      <AverageGrid
        testId="sim-averages"
        items={[
          { value: `${kpiNumber(stats.successes.mean)} 次`, label: "成功" },
          { value: `${kpiNumber(mean - stats.successes.mean)} 次`, label: "失败" },
          { value: `${kpiNumber(stats.downgrades.mean)} 次`, label: "降级" },
          ...unfinished.map((entry) => ({ value: `${formatCount(entry.count)} 轮`, label: entry.label })),
        ]}
      />
      <div className="sx-charts">
        <BarsCard
          title="各阶平均尝试次数"
          testId="sim-stage-bars"
          rows={labels.map((label, index) => ({ label, value: stats.stageAttempts[index] ?? 0 }))}
        />
        <HistogramCard
          title="总次数分布"
          testId="sim-distribution"
          buckets={stats.attemptBuckets}
          rounds={stats.rounds}
          mean={mean}
          median={stats.attempts.median}
          xLabel="总尝试次数"
        />
      </div>
      <ResultTable
        title="材料"
        testId="sim-material-table"
        rows={rows}
        foot={used.length > 0 && !allPriced ? `未定价 ${used.filter((key) => prices[key] === undefined).length} 种` : undefined}
      />
    </>
  );
}

function SimGroupView({
  group,
  plan,
  stages,
  names,
  bonus,
  hasEly,
  other,
  setOther,
}: {
  group: SimGroup;
  plan: RoutePlan<unknown>;
  stages: SimStage[];
  names: ReadonlyMap<number, string>;
  /** 成功率加成（0～1 小数）；燃练没有证实的加成，传 0。 */
  bonus: number;
  hasEly: boolean;
  other: string;
  setOther: (text: string) => void;
}) {
  const { params, update, item } = useTabEnv();
  const { settings } = useSimSettings();
  const reducedMotion = usePrefersReducedMotion();
  const paramNames = simParamNames(group);
  // 起点、目标阶、所选方案、失败选择、区间内取值都在 URL 里：分享链接与返回都能还原。
  const { target: requested, start: requestedStart, picks, fail, percents } = readSimParams(params, group);
  const [outcome, setOutcome] = useRestoredResult<Outcome>(`${item.id}:${group}`);
  const [rounds, setRounds] = useState<number>(DEFAULT_SIM_ROUNDS);
  const multi = useMultiRun();

  const picked = stages.filter((stage) => stage.pickedId !== null);
  // 目标默认最高阶；链接里的目标超出路线时按最高阶算。
  const target = picked.length === 0 ? null : Math.min(requested ?? picked.length, picked.length);
  const start = target === null ? 0 : Math.min(requestedStart, target - 1);
  const optionOf = (stage: SimStage) => stage.options.find((o) => o.recipeId === stage.pickedId);
  const route = target === null ? [] : picked.slice(start, target);
  const inputs = route.map((stage) => optionOf(stage)!.input);
  const build = target === null ? null : buildSimulation(inputs, inputs.length, { unset: fail, percents, bonus });
  // 加成属于设置，不进签名：改了加成，结果仍在，按运行时的设置算。
  const sig = build?.ok ? JSON.stringify([group, start, { ...build.config, bonus: 0 }]) : "";
  const more = plan.end === "choose" || plan.end === "limit";
  const theory = useMemo(() => (build?.ok ? theoreticalAverage(build.config) : null), [build]);
  const nameOfStage = (stage: SimStage) => nameFrom(names, optionOf(stage)?.result?.id);
  const baseName = names.get(picked[0]?.fromId ?? -1) ?? "";
  const labels = route.map((stage) => shortLabel(nameOfStage(stage), baseName));
  const startName = nameFrom(names, route[0]?.fromId);
  const targetName = route.length ? nameOfStage(route[route.length - 1]!) : "—";
  const routeText = `${shortLabel(startName, baseName)} → ${shortLabel(targetName, baseName)}`;

  const runMany = async () => {
    if (!build?.ok) return;
    const { config } = build;
    const prices = priceTable(settings);
    const count = rounds;
    const done = await multi.start((progress) => runEngineInWorker({ config, rounds: count, prices }, progress));
    if (!done) return;
    setOutcome({ sig, seed: done.seed, stats: done.stats, requested: count, stopped: done.stopped === true, labels, routeText, prices });
  };

  const running = multi.state.status === "running";
  const live = multi.state.status === "running" && !reducedMotion ? multi.state.partial : undefined;
  const shown = outcome?.sig === sig ? outcome : null;
  const caption = (count: number, stopped: boolean, requestedRounds: number, text: string) =>
    stopped ? `${text} · ${formatCount(count)} 轮 · 已停止 · 已跑 ${formatCount(count)} / ${formatCount(requestedRounds)} 轮` : `${text} · ${formatCount(count)} 轮`;

  const materialKeys = build?.ok ? build.materialKeys : [];
  const ruleRows = route.map((stage, index) => ({ stage, index: start + index, option: optionOf(stage)! }));
  // 配置区间里可取不同值的阶：由玩家取值（默认下限）。
  const ruledRanges = ruleRows.flatMap(({ index, option }) => {
    const range = option.input.range;
    if (!range || range.min >= range.max) return [];
    const percent = Math.min(range.max, Math.max(range.min, percents[option.recipeId] ?? range.min));
    return [{ index, option, range, percent }];
  });
  const chosenRates = build?.ok ? build.percents : [];
  const rateSummary =
    chosenRates.length > 0
      ? `${Math.min(...chosenRates)}%～${Math.max(...chosenRates)}%`
      : "—";
  const forked = stages.filter((stage) => stage.options.length > 1);

  const targetOptions = picked.slice(start).map((stage, offset) => ({
    value: String(start + offset + 1),
    label: nameOfStage(stage),
  }));
  const startOptions = picked.slice(0, target ?? 0).map((stage, index) => ({
    value: String(index),
    label: nameFrom(names, stage.fromId),
  }));

  return (
    <div className="sx-page" data-group={group}>
      <SimCard step={1} title="路线" testId={`${group}-route`}>
        <div className="sx-grid">
          <SimField label="起点">
            <SimSelect
              label="起点"
              testId={`${group}-start`}
              value={String(start)}
              disabled={startOptions.length === 0}
              options={startOptions.length ? startOptions : [{ value: "0", label: "—" }]}
              onChange={(value) => update({ [paramNames.start]: value === "0" ? null : value })}
            />
          </SimField>
          <SimField label="目标">
            <SimSelect
              label="目标"
              testId={`${group}-target`}
              value={String(target ?? "")}
              disabled={targetOptions.length === 0}
              options={targetOptions.length ? targetOptions : [{ value: "", label: "—" }]}
              onChange={(value) => update({ [paramNames.target]: Number(value) === picked.length ? null : value })}
            />
          </SimField>
          {forked.map((stage) => {
            const index = stages.indexOf(stage);
            return (
              <SimField key={stage.fromId} label={`第 ${index + 1} 阶方案`} wide>
                <SimSelect
                  label={`第 ${index + 1} 阶方案`}
                  testId={`${group}-plan-${index + 1}`}
                  value={String(stage.pickedId ?? "")}
                  options={[
                    ...(stage.pickedId === null ? [{ value: "", label: "—" }] : []),
                    ...stage.options.map((option) => ({
                      value: String(option.recipeId),
                      label: `${nameFrom(names, option.result?.id)} · ${option.rate ?? "—"}`,
                    })),
                  ]}
                  onChange={(value) =>
                    value &&
                    update({
                      [paramNames.plan]: pickRecipe(
                        picks,
                        stage.options.map((o) => o.recipeId),
                        Number(value),
                      ),
                    })
                  }
                />
              </SimField>
            );
          })}
          {build?.ok && build.unsetStages.length > 0 && (
            <SimField label={`第 ${build.unsetStages.map((n) => n + start).join("、")} 阶失败后`} wide>
              <div className="sx-radios" role="radiogroup" aria-label="失败后">
                {(["stay", "restart"] as const).map((choice) => (
                  <label key={choice}>
                    <input
                      type="radio"
                      name={`${group}-fail`}
                      checked={fail === (choice as FailChoice)}
                      onChange={() => update({ [paramNames.fail]: choice === "stay" ? null : choice })}
                    />
                    {choice === "stay" ? "留在本阶" : "主件消失、从头再来"}
                  </label>
                ))}
              </div>
            </SimField>
          )}
        </div>
        {more && (
          <p className="sx-foot" data-testid={`${group}-stage-count`}>
            共 {stages.length} 阶以上
          </p>
        )}
      </SimCard>

      <SimCard step={2} title="成功率" testId={`${group}-rate`}>
        {ruledRanges.length > 0 && (
          <div className="sx-grid" data-testid={`${group}-ranges`}>
            {ruledRanges.map(({ index, option, range, percent }) => (
              <SimField key={option.recipeId} label={`第 ${index + 1} 阶（${range.min}～${range.max}%）`}>
                <input
                  aria-label={`第 ${index + 1} 阶取值（${range.min}～${range.max}%）`}
                  type="number"
                  min={range.min}
                  max={range.max}
                  step="any"
                  value={percent}
                  onChange={(event) => {
                    const value = event.target.valueAsNumber;
                    update({
                      [paramNames.rate]: writeRates({
                        ...percents,
                        [option.recipeId]: Number.isFinite(value) ? value : range.min,
                      }),
                    });
                  }}
                />
              </SimField>
            ))}
          </div>
        )}
        {group === "forge" ? (
          <BonusSection other={other} setOther={setOther} />
        ) : (
          <div className="sx-total">
            <span>加成合计</span>
            <span>+0%</span>
          </div>
        )}
      </SimCard>

      <SimCard step={3} title="强化晶石" testId={`${group}-crystal`}>
        <div className="sx-radios" role="radiogroup" aria-label="强化晶石">
          <label>
            <input type="radio" name={`${group}-crystal`} checked readOnly />
            不用
          </label>
          <label data-disabled>
            <input type="radio" name={`${group}-crystal`} disabled />
            保证 100%
          </label>
          <label data-disabled>
            <input type="radio" name={`${group}-crystal`} disabled />
            每阶固定放
          </label>
        </div>
      </SimCard>

      <RoundsCard
        step={4}
        rounds={rounds}
        onRounds={setRounds}
        running={running}
        canStart={build?.ok === true}
        onStart={() => void runMany()}
        onStop={multi.stop}
      />
      {build && !build.ok && (
        <p className="sx-foot" role="status" data-testid="sim-blocked">
          第 {build.stage + start} 阶 · {build.reason}
        </p>
      )}

      {(running || shown) && (
        <section className="sx-results" data-testid={`${group}-sim`} aria-live="polite">
          <ResultHeading />
          <SimFold
            title="逐阶规则"
            testId="sim-rules"
            summary={`${routeText} · ${rateSummary} · ${route.length} 阶`}
          >
            <table className="sx-rules">
              <thead>
                <tr>
                  <th scope="col">阶</th>
                  <th scope="col">目标道具</th>
                  <th scope="col">成功率</th>
                  <th scope="col">平均尝试次数</th>
                </tr>
              </thead>
              <tbody>
                {ruleRows.map(({ stage, index, option }, offset) => {
                  const range = option.input.range;
                  return (
                    <tr key={stage.fromId} data-stage={index + 1}>
                      <th scope="row">{index + 1}</th>
                      <td>
                        <ul className="material-rows">
                          <MaterialRow item={option.result} />
                        </ul>
                      </td>
                      <td>
                        <span data-probability={range ? "open" : "closed"}>{option.rate ?? "—"}</span>
                      </td>
                      <td data-testid="stage-attempts">
                        {theory ? kpiNumber(Math.round((theory.attemptsPerStage[offset] ?? 0) * 100) / 100) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SimFold>
          {running && (
            <SimProgress
              done={multi.state.status === "running" ? multi.state.done : 0}
              total={multi.state.status === "running" ? multi.state.total : 0}
              text={`已跑 ${formatCount(multi.state.status === "running" ? multi.state.done : 0)} / ${formatCount(multi.state.status === "running" ? multi.state.total : 0)} 轮`}
            />
          )}
          {live && (
            <ForgeResults
              stats={live}
              hasEly={hasEly}
              theory={theory?.attempts ?? null}
              labels={labels}
              materialKeys={materialKeys}
              caption={caption(live.rounds, false, rounds, routeText)}
              prices={settings.prices}
              runPrices={settings.prices}
            />
          )}
          {!running && shown && (
            <ForgeResults
              stats={shown.stats}
              hasEly={hasEly}
              theory={theory?.attempts ?? null}
              labels={shown.labels}
              materialKeys={materialKeys}
              caption={caption(shown.stats.rounds, shown.stopped, shown.requested, shown.routeText)}
              prices={settings.prices}
              runPrices={shown.prices}
            />
          )}
        </section>
      )}
    </div>
  );
}

/** 强化的成功率加成：读设置里勾选的来源，「其他 %」只在本页。 */
function BonusSection({ other, setOther }: { other: string; setOther: (text: string) => void }) {
  const { manifest } = useTabEnv();
  const model = useBonusModel("forge", manifest);
  return <BonusFields scene="forge" model={model} other={other} onOther={setOther} />;
}

/** 试算：一页里放强化／升阶路线（普通）与奈落燃练两组。`kind` 是页面标题里的名字。 */
export function ForgeSim({
  id,
  links,
  kind = "强化",
}: {
  id: number;
  links: RuleRows["itemGrowthLinks"];
  kind?: "强化" | "升阶";
}) {
  const { manifest, params } = useTabEnv();
  const { store } = useSimSettings();
  const [other, setOther] = useState("0");
  // 单价当场填、不保存：进入试算（或换道具）时从空白开始。
  useEffect(() => store.clearPrices(), [id, store]);
  const forgeParams = readSimParams(params, "forge");
  const refineParams = readSimParams(params, "refine");
  const forge = useForgeRoute(id, forgeParams.picks, manifest);
  const refine = useRefineRoute(id, refineParams.picks, manifest);
  const bonusModel = useBonusModel("forge", manifest);

  const forgeStages = useMemo(
    () => (forge.status === "ready" ? simStages(forge.value, forgeOption) : []),
    [forge],
  );
  const refineStages = useMemo(
    () => (refine.status === "ready" ? simStages(refine.value, refineOption) : []),
    [refine],
  );

  // 名称：路线上的道具与材料都来自 publicItems。
  const wanted = useMemo(() => {
    const ids = new Set<number>([id]);
    for (const stage of [...forgeStages, ...refineStages]) {
      ids.add(stage.fromId);
      for (const option of stage.options) {
        if (option.result?.id != null) ids.add(option.result.id);
        for (const { key } of option.input.materials) if (/^\d+$/.test(key)) ids.add(Number(key));
      }
    }
    return [...ids].sort((a, b) => a - b);
  }, [forgeStages, refineStages, id]);
  const nameRows = useRuleRowsByIds("publicItems", wanted, manifest);
  const names = useMemo(() => {
    const map = new Map<number, string>();
    if (nameRows.status === "ready") for (const [itemId, row] of nameRows.value) map.set(itemId, row.name);
    return map;
  }, [nameRows]);

  const bonus = bonusFraction(bonusModel, other);
  const hasForge = links.routes.length > 0;
  const hasRefining = links.refiningRecipeIds.length > 0;

  return (
    <section className="sx-page" data-testid="forge-sim-page">
      <SimHead title={`${kind} · 试算`} />
      {hasForge && (
        <Gate result={forge} what="强化路线">
          {(plan) => (
            <section className="sim-group" data-testid="forge-group">
              <SimGroupView
                group="forge"
                plan={plan}
                stages={forgeStages}
                names={names}
                bonus={bonus}
                hasEly={false}
                other={other}
                setOther={setOther}
              />
            </section>
          )}
        </Gate>
      )}
      {hasRefining && (
        <Gate result={refine} what="奈落燃练路线">
          {(plan) => (
            <section className="sim-group" data-testid="refine-group">
              {hasForge && <h4 className="sx-group-title">奈落燃练</h4>}
              <SimGroupView
                group="refine"
                plan={plan}
                stages={refineStages}
                names={names}
                bonus={0}
                hasEly
                other={other}
                setOther={setOther}
              />
            </section>
          )}
        </Gate>
      )}
    </section>
  );
}
