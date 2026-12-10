import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import type { RoutePlan } from "../../display-model.ts";
import { pickRecipe, readSimParams, simParamNames, writeRates } from "../../routes.ts";
import type { FailChoice, SimGroup } from "../../routes.ts";
import { SettingsPanel } from "../../simulation/SettingsPanel";
import {
  elyToRmb,
  parsePriceInput,
  priceTable,
  setPrice,
  totalBonus,
  useSimSettings,
} from "../../simulation/settings.ts";
import type { BonusRow } from "../../simulation/settings.ts";
import { ENHANCE_ATTEMPT_LIMIT, effectiveChance } from "../../simulation/engine.ts";
import { runEngineInWorker } from "../../simulation/client.ts";
import { SimHistory } from "../../simulation/History";
import { sharedHistoryStore } from "../../simulation/history-store.ts";
import { MultiResult } from "../../simulation/MultiResult";
import { bonusText, multiSummary, settingsSignature } from "../../simulation/record.ts";
import { useRestoredResult } from "../../simulation/result-cache.ts";
import type { Seed } from "../../simulation/rng.ts";
import { SimRunBar } from "../../simulation/SimRunBar";
import type { SeriesStats } from "../../simulation/stats.ts";
import { theoreticalAverage } from "../../simulation/theory.ts";
import { DEFAULT_ROUNDS, useMultiRun } from "../../simulation/use-multi-run.ts";
import { formatCount } from "../shared/format";
import { MaterialRow, recipeRateText } from "../shared/RecipeBlock";
import {
  Gate,
  itemRef,
  useAllRuleRows,
  useRuleRowsByIds,
  useTabEnv,
} from "../shared/rule-data";
import { useForgeRoute, useRefineRoute } from "./growth";
import type { AbyssCandidate, ForgeCandidate } from "./growth";
import {
  buildSimulation,
  forgeStageInput,
  refineStageInput,
  runSimulation,
  targetLabel,
  valueOfUsage,
} from "./forge-sim";
import type { StageInput } from "./forge-sim";
import { SubBack } from "./sub-pages";

/* ---- 试算子页：目标阶、各阶成功率、单价、结果（评审第八、九、十七节；J#58） ---- */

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

const END_LABEL = {
  completed: "到达目标阶",
  destroyed: "失败后得到路线外的道具，本次结束",
  limit: `到达 ${formatCount(ENHANCE_ATTEMPT_LIMIT)} 次上限，已停止`,
} as const;

type SingleRound = ReturnType<typeof runSimulation>;
/** 本次结果；sig 是路线与选择（不含加成、单价），settingsSig 是当时的加成与单价。 */
type Outcome =
  | { kind: "single"; sig: string; settingsSig: string; round: SingleRound }
  | {
      kind: "multi";
      sig: string;
      settingsSig: string;
      seed: Seed;
      stats: SeriesStats;
      requested: number;
      stopped: boolean;
    };

const materialName = (names: ReadonlyMap<number, string>, key: string) =>
  names.get(Number(key)) ?? (/^\d+$/.test(key) ? `道具 #${key}` : "非公开道具");
const keyRef = (key: string): ItemRef => (/^\d+$/.test(key) ? itemRef(Number(key)) : { id: null, state: "excluded" });

/** 开了「减少动效」：不播动画，计算中不刷新分布，直接显示最终结果。 */
function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/** 单价：当场填，不保存（只在内存里，刷新或换道具就清空）。 */
function PriceInput({ id, label }: { id: string; label: string }) {
  const { settings, store } = useSimSettings();
  const stored = settings.prices[id];
  const [draft, setDraft] = useState(stored === undefined ? "" : String(stored));
  useEffect(() => setDraft(stored === undefined ? "" : String(stored)), [stored]);
  const invalid = parsePriceInput(draft).kind === "invalid";
  return (
    <span className="price-input">
      <input
        aria-label={`${label} 单价`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="—"
        value={draft}
        aria-invalid={invalid}
        data-material={id}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          const next = parsePriceInput(text);
          if (next.kind === "clear") store.update((s) => setPrice(s, id, null));
          else if (next.kind === "value") store.update((s) => setPrice(s, id, next.value));
        }}
      />
      <span className="muted">Ely</span>
    </span>
  );
}

function SingleResult({
  round,
  materialKeys,
  names,
  hasEly,
}: {
  round: SingleRound;
  materialKeys: readonly string[];
  names: ReadonlyMap<number, string>;
  hasEly: boolean;
}) {
  const { settings } = useSimSettings();
  const usage = round.materials;
  const value = valueOfUsage(usage, settings.prices);
  const total = value.priced + (hasEly ? round.ely : 0);
  const rmb = value.complete ? elyToRmb(total, settings.elyPerRmb) : null;
  const usedKeys = materialKeys.filter((key) => (usage[key] ?? 0) > 0);
  return (
    <div className="sim-result" data-testid="sim-result" data-status={round.status}>
      <dl className="fact-list">
        <div><dt>总次数</dt><dd data-testid="sim-attempts">{formatCount(round.attempts)}</dd></div>
        <div><dt>成功</dt><dd data-testid="sim-successes">{formatCount(round.successes)}</dd></div>
        <div><dt>失败</dt><dd data-testid="sim-failures">{formatCount(round.failures)}</dd></div>
        <div><dt>结束</dt><dd>{END_LABEL[round.status]}</dd></div>
        <div>
          <dt>Ely</dt>
          <dd data-testid="sim-ely">{hasEly ? formatCount(round.ely) : "—"}</dd>
        </div>
      </dl>
      {usedKeys.length > 0 && (
        <ul className="material-rows" data-testid="sim-materials">
          {usedKeys.map((key) => (
            <li key={key} data-material={key} className="material-row">
              <MaterialRows1 itemKey={key} count={usage[key]!} />
            </li>
          ))}
        </ul>
      )}
      <dl className="fact-list" data-testid="sim-total">
        <div>
          <dt>折算总值</dt>
          <dd>{value.complete ? `${formatCount(total)} Ely` : "—"}</dd>
        </div>
        <div>
          <dt>折合人民币</dt>
          <dd>{rmb !== null ? `¥${rmb.toFixed(2)}` : "—"}</dd>
        </div>
      </dl>
      {!value.complete && (
        <p className="muted">未定价：{value.unpriced.map((key) => materialName(names, key)).join("、")}</p>
      )}
    </div>
  );
}

/** 一行材料（图标、名称链接、× N）的内联写法，用在 `li` 里。 */
function MaterialRows1({ itemKey, count }: { itemKey: string; count: number }) {
  return (
    <ul className="material-rows material-rows-inline">
      <MaterialRow item={keyRef(itemKey)} count={count} />
    </ul>
  );
}

function SimGroupView({
  group,
  plan,
  stages,
  names,
  bonus,
  hasEly,
}: {
  group: SimGroup;
  plan: RoutePlan<unknown>;
  stages: SimStage[];
  names: ReadonlyMap<number, string>;
  /** 成功率加成（0～1 小数）；燃练没有证实的加成，传 0。 */
  bonus: number;
  hasEly: boolean;
}) {
  const { params, update, item } = useTabEnv();
  const { settings } = useSimSettings();
  const reducedMotion = usePrefersReducedMotion();
  const paramNames = simParamNames(group);
  // 目标阶、所选方案、失败选择、区间内取值都在 URL 里：分享链接与返回都能还原。
  const { target: requested, picks, fail, percents } = readSimParams(params, group);
  const [outcome, setOutcome] = useRestoredResult<Outcome>(`${item.id}:${group}`);
  const [rounds, setRounds] = useState<number>(DEFAULT_ROUNDS);
  const multi = useMultiRun();

  const picked = stages.filter((stage) => stage.pickedId !== null);
  const targetInvalid = requested !== null && requested > picked.length;
  const target = requested !== null && !targetInvalid ? requested : null;
  const optionOf = (stage: SimStage) => stage.options.find((o) => o.recipeId === stage.pickedId);
  const inputs = picked.map((stage) => optionOf(stage)!.input);
  const build = target ? buildSimulation(inputs, target, { unset: fail, percents, bonus }) : null;
  // 加成属于设置，不进签名：改了加成，结果仍在，只提示它按运行时的设置算。
  const sig = build?.ok ? JSON.stringify([group, { ...build.config, bonus: 0 }]) : "";
  const settingsSig = settingsSignature(settings);
  const more = plan.end === "choose" || plan.end === "limit";
  const theory = useMemo(() => (build?.ok ? theoreticalAverage(build.config) : null), [build]);
  const certain = build?.ok === true && build.percents.every((p) => effectiveChance(p / 100, bonus) >= 1);

  const record = (mode: "single" | "multi", count: number, summary: string) => {
    if (!target) return;
    sharedHistoryStore().add(String(item.id), {
      scene: group,
      mode,
      rounds: count,
      target: `+${target}`,
      bonus: bonusText(bonus * 100),
      plan: `配方 ${picked.slice(0, target).map((stage) => `#${stage.pickedId}`).join("、")}`,
      summary,
    });
  };
  const runOnce = () => {
    if (!build?.ok) return;
    multi.reset();
    const round = runSimulation(build.config);
    setOutcome({ kind: "single", sig, settingsSig, round });
    const value = valueOfUsage(round.materials, settings.prices);
    record(
      "single",
      1,
      `${formatCount(round.attempts)} 次（成功 ${formatCount(round.successes)}／失败 ${formatCount(round.failures)}）` +
        (hasEly ? ` · ${formatCount(round.ely)} Ely` : "") +
        (value.complete
          ? ` · 折算总值 ${formatCount(value.priced + (hasEly ? round.ely : 0))} Ely`
          : " · 折算总值：有材料未定价"),
    );
  };
  const runMany = async () => {
    if (!build?.ok) return;
    const { config } = build;
    const prices = priceTable(settings);
    const count = rounds;
    const done = await multi.start((progress) => runEngineInWorker({ config, rounds: count, prices }, progress));
    if (!done) return;
    setOutcome({
      kind: "multi",
      sig,
      settingsSig,
      seed: done.seed,
      stats: done.stats,
      requested: count,
      stopped: done.stopped === true,
    });
    record("multi", done.stats.rounds, multiSummary(done.stats, hasEly));
  };

  const running = multi.state.status === "running";
  const live = multi.state.status === "running" && !reducedMotion ? multi.state.partial : undefined;
  const nameOf = (key: string) => materialName(names, key);
  const shown = outcome?.sig === sig ? outcome : null;

  const renderMulti = (stats: SeriesStats, stopped: boolean, requestedRounds: number, seed?: Seed) => (
    <MultiResult
      stats={stats}
      hasEly={hasEly}
      elyPerRmb={settings.elyPerRmb}
      nameOf={nameOf}
      statusLine={
        <>
          {stopped ? `已停止 · 已跑 ${formatCount(stats.rounds)} / ${formatCount(requestedRounds)} 轮` : `共 ${formatCount(stats.rounds)} 轮`}
          {`：${END_LABEL.completed} ${formatCount(stats.status.completed)}、${END_LABEL.destroyed} ${formatCount(stats.status.destroyed)}${stats.status.limit > 0 ? `、${END_LABEL.limit} ${formatCount(stats.status.limit)}` : ""}`}
          {seed !== undefined && `。种子 ${String(seed)}`}
        </>
      }
      limitNote={`有 ${formatCount(stats.status.limit)} 轮达到 ${formatCount(ENHANCE_ATTEMPT_LIMIT)} 次上限后停止，这些轮没有完成。`}
    />
  );

  return (
    <div className="sim-page" data-group={group}>
      <div className="sim-target">
        <label htmlFor={`${group}-target`}>目标阶</label>
        <select
          id={`${group}-target`}
          value={target ?? ""}
          onChange={(event) => update({ [paramNames.target]: event.target.value || null })}
        >
          <option value="">—</option>
          {picked.map((stage, index) => (
            <option key={stage.fromId} value={index + 1}>
              {targetLabel(index + 1, picked.length)} · {names.get(optionOf(stage)?.result?.id ?? -1) ?? "—"}
            </option>
          ))}
        </select>
        <span className="muted" data-testid={`${group}-stage-count`}>
          共 {picked.length} 阶{more ? "以上" : ""}
        </span>
      </div>
      {targetInvalid && (
        <p className="sim-warning" role="alert" data-testid="sim-target-error">
          目标阶须在 1～{picked.length} 之间
        </p>
      )}

      <table className="rule-table sim-stage-table" data-kind={group}>
        <thead>
          <tr>
            <th scope="col">阶</th>
            <th scope="col">目标道具</th>
            <th scope="col">成功率</th>
            {theory && <th scope="col">平均尝试次数</th>}
          </tr>
        </thead>
        <tbody>
          {stages.map((stage, index) => {
            const inRoute = target === null || index < target;
            return (
              <tr key={stage.fromId} data-stage={index + 1} data-in-route={inRoute}>
                <th scope="row">{index + 1}</th>
                <td>
                  <div className="sim-options">
                    {stage.options.map((option, ordinal) => {
                      const chosen = option.recipeId === stage.pickedId;
                      const range = option.input.range;
                      const percent = range
                        ? Math.min(range.max, Math.max(range.min, percents[option.recipeId] ?? range.min))
                        : null;
                      return (
                        <div className="sim-option" key={option.recipeId} data-recipe={option.recipeId} data-chosen={chosen}>
                          {stage.options.length > 1 && (
                            <label className="check-label">
                              <input
                                type="radio"
                                name={`${group}-stage-${index + 1}`}
                                checked={chosen}
                                onChange={() =>
                                  update({
                                    [paramNames.plan]: pickRecipe(
                                      picks,
                                      stage.options.map((o) => o.recipeId),
                                      option.recipeId,
                                    ),
                                  })
                                }
                              />
                              <span>方案 {ordinal + 1}</span>
                            </label>
                          )}
                          <ul className="material-rows">
                            <MaterialRow item={option.result} />
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </td>
                <td>
                  {stage.options.map((option) => {
                    const chosen = option.recipeId === stage.pickedId;
                    const range = option.input.range;
                    const percent = range
                      ? Math.min(range.max, Math.max(range.min, percents[option.recipeId] ?? range.min))
                      : null;
                    return (
                      <div className="sim-rate" key={option.recipeId} data-recipe={option.recipeId}>
                        <span data-probability={range ? "open" : "closed"}>{option.rate ?? "—"}</span>
                        {chosen && range && range.min < range.max && percent !== null && (
                          <input
                            aria-label={`取值（${range.min}～${range.max}%）`}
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
                        )}
                      </div>
                    );
                  })}
                </td>
                {theory && (
                  <td data-testid="stage-attempts">
                    {inRoute && target !== null && index < target
                      ? formatCount(Math.round((theory.attemptsPerStage[index] ?? 0) * 100) / 100)
                      : "—"}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {plan.end === "choose" && <p className="muted">—</p>}

      {target !== null && build && (
        <div className="sim-run" data-testid={`${group}-sim`} aria-live="polite">
          {!build.ok ? (
            <p className="sim-warning" role="status" data-testid="sim-blocked">
              第 {build.stage} 阶{build.reason}
            </p>
          ) : (
            <>
              {build.unsetStages.length > 0 && (
                <fieldset className="sim-fail">
                  <legend>第 {build.unsetStages.join("、")} 阶失败后</legend>
                  {(["stay", "restart"] as const).map((choice) => (
                    <label key={choice} className="check-label">
                      <input
                        type="radio"
                        name={`${group}-fail`}
                        checked={fail === (choice as FailChoice)}
                        onChange={() => update({ [paramNames.fail]: choice === "stay" ? null : choice })}
                      />
                      <span>{choice === "stay" ? "留在本阶" : "主件消失、从头再来"}</span>
                    </label>
                  ))}
                </fieldset>
              )}

              <table className="rule-table sim-material-table" data-testid="sim-material-table">
                <thead>
                  <tr>
                    <th scope="col">材料</th>
                    <th scope="col">{certain ? "数量" : "单价"}</th>
                  </tr>
                </thead>
                <tbody>
                  {build.materialKeys.map((key) => {
                    const total = build.config.stages.reduce((sum, stage) => sum + (stage.materials?.[key] ?? 0), 0);
                    return (
                      <tr key={key} data-material={key}>
                        <th scope="row">
                          <ul className="material-rows">
                            <MaterialRow item={keyRef(key)} count={certain ? total : null} />
                          </ul>
                        </th>
                        <td>{certain ? "—" : <PriceInput id={key} label={nameOf(key)} />}</td>
                      </tr>
                    );
                  })}
                  {!certain && (
                    <tr data-testid="sim-rmb-row">
                      <th scope="row">折合人民币</th>
                      <td>
                        {theory && theory.materials && valueOfUsage(theory.materials, settings.prices).complete
                          ? (() => {
                              const value = valueOfUsage(theory.materials, settings.prices);
                              const rmb = elyToRmb(value.priced + theory.ely, settings.elyPerRmb);
                              return rmb === null ? "—" : `¥${rmb.toFixed(2)}`;
                            })()
                          : "—"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {certain ? (
                <p className="muted" data-testid="sim-certain">
                  每阶都是 100%，不用计算
                </p>
              ) : (
                <>
                  {theory && (
                    <dl className="fact-list" data-testid="sim-theory">
                      <div>
                        <dt>理论平均</dt>
                        <dd data-testid="sim-theory-attempts">
                          {formatCount(Math.round(theory.attempts * 100) / 100)} 次
                        </dd>
                      </div>
                    </dl>
                  )}
                  <SimRunBar
                    canRun
                    rounds={rounds}
                    onRounds={setRounds}
                    run={multi.state}
                    onSingle={runOnce}
                    onMulti={() => void runMany()}
                    onCancel={multi.cancel}
                    onStop={multi.stop}
                    multiLabel="开始计算"
                  />
                  {shown && outcome && outcome.settingsSig !== settingsSig && (
                    <p className="muted" role="status" data-testid="sim-stale">
                      —
                    </p>
                  )}
                  {live && (
                    <div data-testid="sim-live">
                      {renderMulti(live, false, rounds)}
                    </div>
                  )}
                  {!running && shown?.kind === "single" && (
                    <SingleResult round={shown.round} materialKeys={build.materialKeys} names={names} hasEly={hasEly} />
                  )}
                  {!running && shown?.kind === "multi" &&
                    renderMulti(shown.stats, shown.stopped, shown.requested, shown.seed)}
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** 试算：一页里放强化／升阶路线（普通）与奈落燃练两组。 */
export function ForgeSim({ id, links }: { id: number; links: RuleRows["itemGrowthLinks"] }) {
  const { manifest, params } = useTabEnv();
  const { settings, store } = useSimSettings();
  // 单价当场填、不保存：进入试算（或换道具）时从空白开始。
  useEffect(() => store.clearPrices(), [id, store]);
  const forgeParams = readSimParams(params, "forge");
  const refineParams = readSimParams(params, "refine");
  const forge = useForgeRoute(id, forgeParams.picks, manifest);
  const refine = useRefineRoute(id, refineParams.picks, manifest);
  const bonusRows = useAllRuleRows("successRateBonusSources", manifest);
  const rows: BonusRow[] = bonusRows.status === "ready" ? bonusRows.value : [];

  const forgeStages = useMemo(
    () => (forge.status === "ready" ? simStages(forge.value, forgeOption) : []),
    [forge],
  );
  const refineStages = useMemo(
    () => (refine.status === "ready" ? simStages(refine.value, refineOption) : []),
    [refine],
  );

  // 名称：成品与材料都来自 publicItems；没有记录的保留编号。
  const wanted = useMemo(() => {
    const ids = new Set<number>();
    for (const stage of [...forgeStages, ...refineStages]) {
      for (const option of stage.options) {
        if (option.result?.id != null) ids.add(option.result.id);
        for (const { key } of option.input.materials) if (/^\d+$/.test(key)) ids.add(Number(key));
      }
    }
    return [...ids].sort((a, b) => a - b);
  }, [forgeStages, refineStages]);
  const nameRows = useRuleRowsByIds("publicItems", wanted, manifest);
  const names = useMemo(() => {
    const map = new Map<number, string>();
    if (nameRows.status === "ready") for (const [itemId, row] of nameRows.value) map.set(itemId, row.name);
    return map;
  }, [nameRows]);

  const bonus = totalBonus(rows, "forge", settings.bonuses);
  const hasForge = links.routes.length > 0;
  const hasRefining = links.refiningRecipeIds.length > 0;

  const heading = (title: string): ReactNode => <h4 className="sim-group-title">{title}</h4>;
  return (
    <section className="sub-page" data-testid="forge-sim-page">
      <div className="sub-head">
        <SubBack />
        <h3>试算</h3>
      </div>
      {hasForge && (
        <Gate result={forge} what="强化路线">
          {(plan) => (
            <section className="sim-group" data-testid="forge-group">
              {hasRefining && heading("强化与升阶")}
              <SimGroupView
                group="forge"
                plan={plan}
                stages={forgeStages}
                names={names}
                bonus={bonus.fraction}
                hasEly={false}
              />
            </section>
          )}
        </Gate>
      )}
      {hasRefining && (
        <Gate result={refine} what="奈落燃练路线">
          {(plan) => (
            <section className="sim-group" data-testid="refine-group">
              {heading("奈落燃练")}
              <SimGroupView group="refine" plan={plan} stages={refineStages} names={names} bonus={0} hasEly />
            </section>
          )}
        </Gate>
      )}
      {(hasForge || hasRefining) && (
        <SettingsPanel scene="forge" bonusSources={rows} />
      )}
      {(hasForge || hasRefining) && <SimHistory itemId={String(id)} />}
    </section>
  );
}
